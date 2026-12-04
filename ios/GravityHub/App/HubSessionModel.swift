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

/// Unified active web destination — either a NekoHub Cloud Relay computer or a direct self-hosted host.
struct ActiveWebTarget: Equatable {
    let poolKey: String
    let displayTitle: String
    let url: URL
    let cookieName: String
    let cookieToken: String?
    let allowFragmentFallback: Bool
}

@MainActor
final class HubSessionModel: ObservableObject {
    private static let hostsKey = "gravityhub.savedHosts.v1"
    private static let activeIdKey = "gravityhub.activeHostId.v1"
    private static let cloudAccountKey = "nekohub.cloudAccount.v1"
    private static let activeCloudDeviceKey = "nekohub.activeCloudDevice.v1"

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

    // NekoHub Cloud (Model C) multi-device state
    @Published var cloudAccount: CloudAccountState?
    @Published var cloudDevices: [CloudDevice] = []
    @Published var activeCloudDevice: CloudDevice?
    @Published var isRefreshingCloud = false
    @Published var isAuthenticatingCloud = false
    @Published var isApprovingQR = false
    @Published var pendingCloudPairCode: String?
    @Published var cloudSuccessMessage: String?
    @Published var cloudError: String?

    var activeWebTarget: ActiveWebTarget? {
        if let device = activeCloudDevice,
           let account = cloudAccount,
           let url = CloudAccountService.deviceWorkspaceURL(
               relayOrigin: account.relayOrigin,
               deviceId: device.id
           )
        {
            return ActiveWebTarget(
                poolKey: "cloud:\(device.id)",
                displayTitle: device.name,
                url: url,
                cookieName: CloudAccountService.sessionCookieName,
                cookieToken: KeychainStore.loadCloudSessionToken(),
                allowFragmentFallback: false
            )
        }
        if let host = activeHost, let url = host.url {
            return ActiveWebTarget(
                poolKey: "direct:\(host.id.uuidString)",
                displayTitle: host.displayTitle,
                url: url,
                cookieName: "gravity_session",
                cookieToken: activeToken,
                allowFragmentFallback: true
            )
        }
        return nil
    }

    init() {
        loadPersistedState()
    }

    private func loadPersistedState() {
        let defaults = UserDefaults.standard
        if let data = defaults.data(forKey: Self.hostsKey),
           let decoded = try? JSONDecoder().decode([HostProfile].self, from: data)
        {
            savedHosts = decoded
        }
        if let data = defaults.data(forKey: Self.cloudAccountKey),
           let decoded = try? JSONDecoder().decode(CloudAccountState.self, from: data),
           KeychainStore.loadCloudSessionToken() != nil
        {
            cloudAccount = decoded
            if let devData = defaults.data(forKey: Self.activeCloudDeviceKey),
               let dev = try? JSONDecoder().decode(CloudDevice.self, from: devData)
            {
                activeCloudDevice = dev
            }
        }
        if activeCloudDevice == nil {
            if let idStr = defaults.string(forKey: Self.activeIdKey),
               let uuid = UUID(uuidString: idStr),
               let match = savedHosts.first(where: { $0.id == uuid })
            {
                activeHost = match
                activeToken = KeychainStore.loadToken(forHostId: match.id)
            } else if let first = savedHosts.first {
                activeHost = first
                activeToken = KeychainStore.loadToken(forHostId: first.id)
            }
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
        if let cloudAccount, let data = try? JSONEncoder().encode(cloudAccount) {
            defaults.set(data, forKey: Self.cloudAccountKey)
        } else {
            defaults.removeObject(forKey: Self.cloudAccountKey)
        }
        if let activeCloudDevice, let data = try? JSONEncoder().encode(activeCloudDevice) {
            defaults.set(data, forKey: Self.activeCloudDeviceKey)
        } else {
            defaults.removeObject(forKey: Self.activeCloudDeviceKey)
        }
    }

    // MARK: - NekoHub Cloud (Multi-Device)

    func signInCloud(origin: String, email: String, password: String) async {
        cloudError = nil
        isAuthenticatingCloud = true
        defer { isAuthenticatingCloud = false }
        do {
            let (account, token) = try await CloudAccountService.login(
                origin: origin,
                email: email,
                password: password
            )
            KeychainStore.saveCloudSessionToken(token)
            cloudAccount = account
            persistState()
            HapticService.fire("success")
            if let pending = pendingCloudPairCode {
                pendingCloudPairCode = nil
                await approveCloudPairCode(pending)
            } else {
                await refreshCloudDevices()
                if activeCloudDevice == nil, let firstOnline = cloudDevices.first(where: { $0.online }) {
                    openCloudDevice(firstOnline)
                }
            }
        } catch {
            cloudError = error.localizedDescription
            HapticService.fire("error")
        }
    }

    func registerCloud(origin: String, email: String, displayName: String, password: String) async {
        cloudError = nil
        isAuthenticatingCloud = true
        defer { isAuthenticatingCloud = false }
        do {
            let (account, token) = try await CloudAccountService.register(
                origin: origin,
                email: email,
                displayName: displayName,
                password: password
            )
            KeychainStore.saveCloudSessionToken(token)
            cloudAccount = account
            persistState()
            HapticService.fire("success")
            if let pending = pendingCloudPairCode {
                pendingCloudPairCode = nil
                await approveCloudPairCode(pending)
            } else {
                await refreshCloudDevices()
            }
        } catch {
            cloudError = error.localizedDescription
            HapticService.fire("error")
        }
    }

    func refreshCloudDevices() async {
        guard let account = cloudAccount,
              let token = KeychainStore.loadCloudSessionToken()
        else { return }
        isRefreshingCloud = true
        defer { isRefreshingCloud = false }
        do {
            let devices = try await CloudAccountService.fetchDevices(
                origin: account.relayOrigin,
                sessionToken: token
            )
            cloudDevices = devices
            cloudError = nil
            if let current = activeCloudDevice,
               let updated = devices.first(where: { $0.id == current.id })
            {
                activeCloudDevice = updated
                persistState()
            }
        } catch {
            cloudError = error.localizedDescription
        }
    }

    func openCloudDevice(_ device: CloudDevice) {
        activeCloudDevice = device
        activeHost = nil
        activeToken = nil
        webLoadError = nil
        showingHostSwitcher = false
        persistState()
        HapticService.fire("light")
        NotificationService.shared.requestAuthorizationIfNeeded()
    }

    static func extractCloudPairCode(from raw: String) -> String? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if let components = URLComponents(string: trimmed),
           let codeItem = components.queryItems?.first(where: { $0.name.lowercased() == "code" }),
           let val = codeItem.value?.trimmingCharacters(in: .whitespacesAndNewlines),
           !val.isEmpty
        {
            return val.uppercased()
        }
        let upper = trimmed.uppercased()
        if upper.hasPrefix("NEKO-") && upper.count >= 8 && upper.count <= 20 && !upper.contains(" ") {
            return upper
        }
        return nil
    }

    func handleScannedQR(_ raw: String) async {
        cloudError = nil
        connectionError = nil
        cloudSuccessMessage = nil

        if let code = Self.extractCloudPairCode(from: raw) {
            if cloudAccount != nil {
                await approveCloudPairCode(code)
            } else {
                pendingCloudPairCode = code
                cloudSuccessMessage = "Đã quét mã \(code) — hãy đăng nhập NekoHub Cloud để hoàn tất ghép máy."
                HapticService.fire("light")
            }
            return
        }

        await connect(rawInput: raw)
    }

    func approveCloudPairCode(_ code: String) async {
        guard let account = cloudAccount,
              let token = KeychainStore.loadCloudSessionToken()
        else {
            pendingCloudPairCode = code
            return
        }
        cloudError = nil
        cloudSuccessMessage = nil
        isApprovingQR = true
        defer { isApprovingQR = false }
        do {
            let approved = try await CloudAccountService.approveDeviceCode(
                origin: account.relayOrigin,
                sessionToken: token,
                code: code
            )
            cloudSuccessMessage = "Đã ghép máy \"\(approved.name)\" vào tài khoản! Đang chờ máy trực tuyến..."
            HapticService.fire("success")
            await refreshCloudDevices()
            for _ in 0..<5 {
                try? await Task.sleep(nanoseconds: 1_500_000_000)
                await refreshCloudDevices()
                if let onlineMatch = cloudDevices.first(where: {
                    (!approved.id.isEmpty && $0.id == approved.id && $0.online)
                        || ($0.name == approved.name && $0.online)
                }) {
                    cloudSuccessMessage = nil
                    openCloudDevice(onlineMatch)
                    return
                }
            }
        } catch {
            cloudError = error.localizedDescription
            HapticService.fire("error")
        }
    }

    func renameCloudDevice(_ device: CloudDevice, newName: String) async {
        let trimmed = newName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let account = cloudAccount,
              let token = KeychainStore.loadCloudSessionToken()
        else { return }
        do {
            try await CloudAccountService.renameDevice(
                origin: account.relayOrigin,
                sessionToken: token,
                deviceId: device.id,
                newName: trimmed
            )
            HapticService.fire("success")
            await refreshCloudDevices()
        } catch {
            cloudError = error.localizedDescription
            HapticService.fire("error")
        }
    }

    func revokeCloudDevice(_ device: CloudDevice) async {
        guard let account = cloudAccount,
              let token = KeychainStore.loadCloudSessionToken()
        else { return }
        do {
            try await CloudAccountService.revokeDevice(
                origin: account.relayOrigin,
                sessionToken: token,
                deviceId: device.id
            )
            if activeCloudDevice?.id == device.id {
                activeCloudDevice = nil
                persistState()
            }
            HapticService.fire("success")
            await refreshCloudDevices()
        } catch {
            cloudError = error.localizedDescription
            HapticService.fire("error")
        }
    }

    func signOutCloud() {
        let origin = cloudAccount?.relayOrigin
        let token = KeychainStore.loadCloudSessionToken()
        KeychainStore.deleteCloudSessionToken()
        cloudAccount = nil
        cloudDevices = []
        activeCloudDevice = nil
        cloudError = nil
        if let first = savedHosts.first {
            activeHost = first
            activeToken = KeychainStore.loadToken(forHostId: first.id)
        }
        persistState()
        if let origin, let token {
            Task.detached {
                await CloudAccountService.logout(origin: origin, sessionToken: token)
            }
        }
    }

    // MARK: - Direct Self-Hosted Hosts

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
        activeCloudDevice = nil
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
        activeCloudDevice = nil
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
        defer { session.invalidateAndCancel() }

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
               let firstPool = pools.first
            {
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
        // Supports nekohub://pair?url=... and gravityhub://pair?url=...
        guard let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        if let encodedTarget = comps.queryItems?.first(where: { $0.name == "url" })?.value {
            Task { await connect(rawInput: encodedTarget) }
        }
    }
}
