import Foundation

public struct HostProfile: Codable, Identifiable, Equatable, Hashable, Sendable {
    public let id: UUID
    public var label: String
    public var origin: String
    public var lastConnectedAt: Date
    public var nickname: String?
    public var machineGroup: String?
    public var accountEmail: String?
    public var tierBadge: String?
    public var accentHex: String?

    public init(
        id: UUID = UUID(),
        label: String,
        origin: String,
        lastConnectedAt: Date = Date(),
        nickname: String? = nil,
        machineGroup: String? = nil,
        accountEmail: String? = nil,
        tierBadge: String? = nil,
        accentHex: String? = nil
    ) {
        self.id = id
        self.label = label
        self.origin = origin.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        self.lastConnectedAt = lastConnectedAt
        self.nickname = nickname?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
        self.machineGroup = machineGroup?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
        self.accountEmail = accountEmail?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
        self.tierBadge = tierBadge?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
        self.accentHex = accentHex?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
    }

    public var displayTitle: String {
        nickname?.nonEmpty ?? label
    }

    public var isHTTPS: Bool {
        origin.lowercased().hasPrefix("https://")
    }

    public var url: URL? {
        URL(string: origin)
    }
}

private extension String {
    var nonEmpty: String? {
        isEmpty ? nil : self
    }
}

public enum HostProfileList {
    public static let maxHosts = 32

    public static func upsert(
        _ existing: [HostProfile],
        parsed: ParsedPairLink,
        now: Date = Date()
    ) -> (list: [HostProfile], active: HostProfile) {
        let normalizedOrigin = parsed.originString
        var updated = existing
        let active: HostProfile

        if let idx = updated.firstIndex(where: { $0.origin.caseInsensitiveCompare(normalizedOrigin) == .orderedSame }) {
            var item = updated.remove(at: idx)
            item.label = parsed.hostLabel
            item.origin = normalizedOrigin
            item.lastConnectedAt = now
            active = item
        } else {
            active = HostProfile(
                label: parsed.hostLabel,
                origin: normalizedOrigin,
                lastConnectedAt: now
            )
        }

        updated.insert(active, at: 0)
        if updated.count > maxHosts {
            updated = Array(updated.prefix(maxHosts))
        }
        return (updated, active)
    }

    public static func updateMetadata(
        _ existing: [HostProfile],
        id: UUID,
        nickname: String? = nil,
        machineGroup: String? = nil,
        accountEmail: String? = nil,
        tierBadge: String? = nil,
        accentHex: String? = nil
    ) -> [HostProfile] {
        existing.map { item in
            guard item.id == id else { return item }
            var copy = item
            if let nickname {
                copy.nickname = nickname.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
            }
            if let machineGroup {
                copy.machineGroup = machineGroup.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
            }
            if let accountEmail {
                copy.accountEmail = accountEmail.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
            }
            if let tierBadge {
                copy.tierBadge = tierBadge.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
            }
            if let accentHex {
                copy.accentHex = accentHex.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty
            }
            return copy
        }
    }

    public static func remove(_ existing: [HostProfile], id: UUID) -> [HostProfile] {
        existing.filter { $0.id != id }
    }
}
