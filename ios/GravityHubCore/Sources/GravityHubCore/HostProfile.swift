import Foundation

public struct HostProfile: Codable, Identifiable, Equatable, Hashable, Sendable {
    public let id: UUID
    public var label: String
    public var origin: String
    public var lastConnectedAt: Date

    public init(
        id: UUID = UUID(),
        label: String,
        origin: String,
        lastConnectedAt: Date = Date()
    ) {
        self.id = id
        self.label = label
        self.origin = origin.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        self.lastConnectedAt = lastConnectedAt
    }

    public var isHTTPS: Bool {
        origin.lowercased().hasPrefix("https://")
    }

    public var url: URL? {
        URL(string: origin)
    }
}

public enum HostProfileList {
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
        if updated.count > 8 {
            updated = Array(updated.prefix(8))
        }
        return (updated, active)
    }

    public static func remove(_ existing: [HostProfile], id: UUID) -> [HostProfile] {
        existing.filter { $0.id != id }
    }
}
