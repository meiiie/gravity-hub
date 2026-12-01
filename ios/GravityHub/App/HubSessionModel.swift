import Foundation
import GravityHubCore

struct NodeLiveSnapshot: Equatable {
    var online: Bool
    var latencyMs: Int?
    var activeSessions: Int
    var totalSessions: Int
    var tierName: String?
    var nodeLabel: String?
    var accountEmail: String?
    var availableProviders: Int
    var calls5h: Int?
    var quota5hPct: Int?
}

@MainActor
final class HubSessionModel: ObservableObject {
    private static let hostsKey = "gravityhub.savedHosts.v1"
    private static let activeIdKey = "gravityhub.activeHostId.v1"

    @Published var savedHosts: [HostProfile] = []
    @Published var activeHost: HostProfile?
    @Published var activeToken: String?
    @Published var liveSnapshots: [UUID: NodeLiveSnapshot] = [:]
    @Published var isRefreshingFleet = false
    @Published var showingHostSwitcher = false
    @Published var isConnecting = false
    @Published var connectionError: String?
    @Published var webLoadError: String?
    @Published var reloadNonce = UUID()

    init() {
        loadPersistedState()
    }

    private func loadPersistedState() {
        let defaults = UserDefaults.standard
        if let data = defaults.data(forKey: Self.hostsKey),
           let decoded = try? JSONDecoder().decode([HostProfile].self, from: data) {
            savedHosts = decoded
        }
        if let idStr = defaults.string(forKey: Self.activeIdKey),
           let uuid = UUID(uuidString: idStr),
           let match = savedHosts.first(where: { $0.id == uuid }) {
            activeHost = match
            activeToken = KeychainStore.loadToken(forHostId: match.id)
        } else if let first = savedHosts.first {
            activeHost = first
            activeToken = KeychainStore.loadToken(forHostId: first.id)
        }
    }

    private func persistState() {
        let defaults = UserDefaults.standard
        if let data = try? JSONEncoder().encode(savedHosts) {
            defaults.set(data, forKey: Self.hostsKey)
        }
        if let activeId = activeHost?.id.uuidString {
            defaults.set(activeId, forKey: Self.activeIdKey)
        } else {
            defaults.removeObject(forKey: Self.activeIdKey)
        }
    }

    func connect(rawInput: String) async {
        connectionError = nil
        let parsed: ParsedPairLink
        switch PairLinkParser.parse(rawInput) {
        case .success(let value):
            parsed = value
        case .failure(let err):
            connectionError = err.localizedDescription
            HapticService.fire("error")
            return
        }

        isConnecting = true
        defer { isConnecting = false }

        let existingHost = savedHosts.first {
            $0.origin.caseInsensitiveCompare(parsed.originString) == .orderedSame
        }
        let resolvedToken = parsed.token ?? existingHost.flatMap { KeychainStore.loadToken(forHostId: $0.id) }

        do {
            if let token = resolvedToken {
                try await HubAuthService.pair(origin: parsed.origin, token: token)
            } else {
                try await HubAuthService.verifyReachable(origin: parsed.origin)
            }
        } catch {
            connectionError = error.localizedDescription
            HapticService.fire("error")
            return
        }

        let (updatedList, chosen) = HostProfileList.upsert(savedHosts, parsed: parsed)
        savedHosts = updatedList
        activeHost = chosen
        activeToken = resolvedToken
        if let token = resolvedToken {
            KeychainStore.saveToken(token, forHostId: chosen.id)
        }
        persistState()

        webLoadError = nil
        showingHostSwitcher = false
        reloadNonce = UUID()
        HapticService.fire("success")
        NotificationService.shared.requestAuthorizationIfNeeded()
        Task { await refreshFleetStatus() }
    }

    func selectSavedHost(_ host: HostProfile) async {
        connectionError = nil
        let token = KeychainStore.loadToken(forHostId: host.id)
        var updated = savedHosts.filter { $0.id != host.id }
        var refreshed = host
        refreshed.lastConnectedAt = Date()
        updated.insert(refreshed, at: 0)
        savedHosts = updated
        activeHost = refreshed
        activeToken = token
        persistState()

        webLoadError = nil
        showingHostSwitcher = false
        HapticService.fire("light")
    }

    func updateHostMetadata(
        _ host: HostProfile,
        nickname: String?,
        machineGroup: String?,
        accentHex: String?
    ) {
        savedHosts = HostProfileList.updateMetadata(
            savedHosts,
            id: host.id,
            nickname: nickname,
            machineGroup: machineGroup,
            accentHex: accentHex
        )
        if activeHost?.id == host.id {
            activeHost = savedHosts.first { $0.id == host.id }
        }
        persistState()
    }

    func removeHost(_ host: HostProfile) {
        KeychainStore.deleteToken(forHostId: host.id)
        liveSnapshots.removeValue(forKey: host.id)
        savedHosts = HostProfileList.remove(savedHosts, id: host.id)
        if activeHost?.id == host.id {
            activeHost = savedHosts.first
            activeToken = activeHost.flatMap { KeychainStore.loadToken(forHostId: $0.id) }
            reloadNonce = UUID()
        }
        persistState()
    }

    func refreshFleetStatus() async {
        guard !savedHosts.isEmpty else { return }
        isRefreshingFleet = true
        defer { isRefreshingFleet = false }

        let hosts = savedHosts
        await withTaskGroup(of: (UUID, NodeLiveSnapshot).self) { group in
            for host in hosts {
                let token = KeychainStore.loadToken(forHostId: host.id)
                group.addTask {
                    let snap = await Self.probeHost(host: host, token: token)
                    return (host.id, snap)
                }
            }
            for await (id, snap) in group {
                liveSnapshots[id] = snap
                if snap.online {
                    savedHosts = HostProfileList.updateMetadata(
                        savedHosts,
                        id: id,
                        accountEmail: snap.accountEmail,
                        tierBadge: snap.tierName
                    )
                }
            }
        }
        persistState()
    }

    private static func probeHost(host: HostProfile, token: String?) async -> NodeLiveSnapshot {
        guard let origin = host.url else {
            return NodeLiveSnapshot(online: false, latencyMs: nil, activeSessions: 0, totalSessions: 0, tierName: nil, nodeLabel: nil, accountEmail: nil, availableProviders: 0, calls5h: nil, quota5hPct: nil)
        }
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 3.5
        cfg.timeoutIntervalForResource = 4.0
        let session = URLSession(configuration: cfg)

        var req = URLRequest(url: origin.appendingPathComponent("api/health"))
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        let start = Date()
        do {
            let (data, resp) = try await session.data(for: req)
            guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode),
                  let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
            else {
                return NodeLiveSnapshot(online: false, latencyMs: nil, activeSessions: 0, totalSessions: 0, tierName: nil, nodeLabel: nil, accountEmail: nil, availableProviders: 0, calls5h: nil, quota5hPct: nil)
            }
            let latencyMs = Int(Date().timeIntervalSince(start) * 1000)
            let activeSessions = json["activeSessions"] as? Int ?? 0
            let totalSessions = json["totalSessions"] as? Int ?? 0
            let tierName = (json["accountTier"] as? [String: Any])?["name"] as? String
            let nodeLabel = json["nodeLabel"] as? String
            let accountEmail = json["accountEmail"] as? String
            let providers = (json["providers"] as? [[String: Any]])?.filter { ($0["available"] as? Bool) == true }.count ?? 1

            var calls5h: Int?
            var quota5hPct: Int?
            var ureq = URLRequest(url: origin.appendingPathComponent("api/usage"))
            if let token { ureq.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
            if let (udata, uresp) = try? await session.data(for: ureq),
               let uhttp = uresp as? HTTPURLResponse, (200..<300).contains(uhttp.statusCode),
               let ujson = try? JSONSerialization.jsonObject(with: udata) as? [String: Any],
               let pools = ujson["pools"] as? [[String: Any]],
               let firstPool = pools.first {
                calls5h = firstPool["calls5h"] as? Int
                quota5hPct = firstPool["quotaPct5h"] as? Int
            }

            return NodeLiveSnapshot(
                online: true,
                latencyMs: latencyMs,
                activeSessions: activeSessions,
                totalSessions: totalSessions,
                tierName: tierName,
                nodeLabel: nodeLabel,
                accountEmail: accountEmail,
                availableProviders: providers,
                calls5h: calls5h,
                quota5hPct: quota5hPct
            )
        } catch {
            return NodeLiveSnapshot(online: false, latencyMs: nil, activeSessions: 0, totalSessions: 0, tierName: nil, nodeLabel: nil, accountEmail: nil, availableProviders: 0, calls5h: nil, quota5hPct: nil)
        }
    }

    func reloadActiveWebView() {
        webLoadError = nil
        reloadNonce = UUID()
    }

    func handleIncomingURL(_ url: URL) {
        // Supports gravityhub://pair?url=https%3A%2F%2F...%2F%23token%3D...
        guard let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        if let encodedTarget = comps.queryItems?.first(where: { $0.name == "url" })?.value {
            Task { await connect(rawInput: encodedTarget) }
        }
    }
}
