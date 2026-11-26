import Foundation

public enum PairLinkError: Error, Equatable, LocalizedError {
    case empty
    case invalidURL
    case loopbackAddress

    public var errorDescription: String? {
        switch self {
        case .empty:
            return "Vui lòng nhập địa chỉ hoặc quét mã QR."
        case .invalidURL:
            return "Liên kết không hợp lệ. Hãy quét lại mã QR hoặc dán đúng link từ GravityHub."
        case .loopbackAddress:
            return "Địa chỉ 127.0.0.1 / localhost chỉ mở được trên máy tính. Hãy chọn Wi-Fi nội bộ hoặc link HTTPS Tunnel."
        }
    }
}

public struct ParsedPairLink: Equatable, Sendable {
    public let origin: URL
    public let token: String?
    public let hostLabel: String

    public init(origin: URL, token: String?, hostLabel: String) {
        self.origin = origin
        self.token = token
        self.hostLabel = hostLabel
    }

    public var originString: String {
        origin.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }
}

public enum PairLinkParser {
    public static func parse(_ rawInput: String) -> Result<ParsedPairLink, PairLinkError> {
        let trimmed = rawInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return .failure(.empty) }

        let candidate: String
        if trimmed.contains("://") {
            candidate = trimmed
        } else if looksLikePrivateLanHost(trimmed) {
            candidate = "http://\(trimmed)"
        } else {
            candidate = "https://\(trimmed)"
        }

        guard let components = URLComponents(string: candidate),
              let rawScheme = components.scheme?.lowercased(),
              rawScheme == "http" || rawScheme == "https",
              let host = components.host?.lowercased(),
              !host.isEmpty
        else {
            return .failure(.invalidURL)
        }

        if host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "0.0.0.0" {
            return .failure(.loopbackAddress)
        }

        var originComp = URLComponents()
        originComp.scheme = rawScheme
        originComp.host = host
        if let port = components.port {
            let isDefaultPort = (rawScheme == "http" && port == 80) || (rawScheme == "https" && port == 443)
            if !isDefaultPort {
                originComp.port = port
            }
        }
        guard let originURL = originComp.url else {
            return .failure(.invalidURL)
        }

        let token = extractToken(from: components)
        let label: String
        if let port = originComp.port {
            label = "\(host):\(port)"
        } else {
            label = host
        }

        return .success(ParsedPairLink(origin: originURL, token: token, hostLabel: label))
    }

    private static func extractToken(from components: URLComponents) -> String? {
        if let fragment = components.fragment {
            for pair in fragment.split(separator: "&") {
                let parts = pair.split(separator: "=", maxSplits: 1)
                if parts.count == 2, parts[0] == "token" {
                    let val = String(parts[1]).trimmingCharacters(in: .whitespacesAndNewlines)
                    if isValidHexToken(val) {
                        return val
                    }
                }
            }
        }
        if let items = components.queryItems {
            for item in items where item.name == "token" {
                if let val = item.value?.trimmingCharacters(in: .whitespacesAndNewlines),
                   isValidHexToken(val) {
                    return val
                }
            }
        }
        return nil
    }

    public static func isValidHexToken(_ value: String) -> Bool {
        guard value.count >= 16 else { return false }
        return value.unicodeScalars.allSatisfy { scalar in
            (scalar.value >= 48 && scalar.value <= 57)
                || (scalar.value >= 65 && scalar.value <= 70)
                || (scalar.value >= 97 && scalar.value <= 102)
        }
    }

    private static func looksLikePrivateLanHost(_ raw: String) -> Bool {
        let hostPart = raw.split(separator: "/", maxSplits: 1).first.map(String.init) ?? raw
        let hostOnly = hostPart.split(separator: ":", maxSplits: 1).first.map(String.init) ?? hostPart
        if hostOnly.hasPrefix("192.168.")
            || hostOnly.hasPrefix("10.")
            || hostOnly.hasPrefix("172.")
            || hostOnly.hasSuffix(".local")
        {
            return true
        }
        return false
    }
}
