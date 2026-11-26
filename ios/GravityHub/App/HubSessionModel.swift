import Foundation
import GravityHubCore

@MainActor
final class HubSessionModel: ObservableObject {
    private static let hostsKey = "gravityhub.savedHosts.v1"
    private static let activeIdKey = "gravityhub.activeHostId.v1"

    @Published var savedHosts: [HostProfile] = []
    @Published var activeHost: HostProfile?
    @Published var activeToken: String?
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
    }

    func selectSavedHost(_ host: HostProfile) async {
        connectionError = nil
        guard let url = host.url else { return }
        isConnecting = true
        defer { isConnecting = false }

        let token = KeychainStore.loadToken(forHostId: host.id)
        do {
            if let token {
                try await HubAuthService.pair(origin: url, token: token)
            } else {
                try await HubAuthService.verifyReachable(origin: url)
            }
        } catch {
            connectionError = error.localizedDescription
            HapticService.fire("error")
            return
        }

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
        reloadNonce = UUID()
        HapticService.fire("success")
    }

    func removeHost(_ host: HostProfile) {
        KeychainStore.deleteToken(forHostId: host.id)
        savedHosts = HostProfileList.remove(savedHosts, id: host.id)
        if activeHost?.id == host.id {
            activeHost = savedHosts.first
            activeToken = activeHost.flatMap { KeychainStore.loadToken(forHostId: $0.id) }
            reloadNonce = UUID()
        }
        persistState()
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
