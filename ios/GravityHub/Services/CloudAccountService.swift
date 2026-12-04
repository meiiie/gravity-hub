import Foundation

struct CloudUser: Codable, Equatable {
    let id: String
    let email: String
    let displayName: String
}

struct CloudDevice: Codable, Identifiable, Equatable {
    let id: String
    let name: String
    let os: String
    let arch: String
    let version: String
    let online: Bool
}

struct CloudAccountState: Codable, Equatable {
    let relayOrigin: String
    let user: CloudUser
}

enum CloudAccountError: LocalizedError {
    case invalidOrigin
    case serverError(String)
    case decodingFailed

    var errorDescription: String? {
        switch self {
        case .invalidOrigin:
            return "Địa chỉ máy chủ NekoHub Cloud không hợp lệ."
        case .serverError(let msg):
            return msg
        case .decodingFailed:
            return "Phản hồi từ NekoHub Cloud không đúng định dạng."
        }
    }
}

enum CloudAccountService {
    static let defaultRelayOrigin = "https://nekohub.holilihu.online"
    static let sessionCookieName = "neko_relay_session"

    private static func makeSession() -> URLSession {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 12
        cfg.timeoutIntervalForResource = 18
        return URLSession(configuration: cfg)
    }

    private static func normalizedOrigin(_ raw: String) -> URL? {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while trimmed.hasSuffix("/") { trimmed.removeLast() }
        if !trimmed.contains("://") { trimmed = "https://\(trimmed)" }
        return URL(string: trimmed)
    }

    private struct AuthResponse: Decodable {
        let ok: Bool?
        let user: CloudUser?
        let sessionToken: String?
        let error: String?
    }

    private struct DevicesResponse: Decodable {
        let devices: [CloudDevice]?
        let error: String?
    }

    struct ApprovedCloudDevice: Decodable {
        let id: String
        let name: String
    }

    private struct ApproveResponse: Decodable {
        let ok: Bool?
        let device: ApprovedCloudDevice?
        let error: String?
    }

    static func approveDeviceCode(
        origin rawOrigin: String,
        sessionToken: String,
        code: String
    ) async throws -> ApprovedCloudDevice {
        guard let base = normalizedOrigin(rawOrigin) else {
            throw CloudAccountError.invalidOrigin
        }
        var req = URLRequest(url: base.appendingPathComponent("api/relay/device-codes/approve"))
        req.httpMethod = "POST"
        req.setValue("Bearer \(sessionToken)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONEncoder().encode(["code": code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()])

        let session = makeSession()
        defer { session.invalidateAndCancel() }
        let (data, resp) = try await session.data(for: req)
        let decoded = try? JSONDecoder().decode(ApproveResponse.self, from: data)
        if let http = resp as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw CloudAccountError.serverError(decoded?.error ?? "Mã QR không hợp lệ hoặc đã hết hạn (HTTP \(http.statusCode)).")
        }
        if let device = decoded?.device {
            return device
        }
        return ApprovedCloudDevice(id: "", name: "Máy tính")
    }

    static func login(
        origin rawOrigin: String,
        email: String,
        password: String
    ) async throws -> (CloudAccountState, String) {
        try await authenticate(
            origin: rawOrigin,
            path: "api/relay/auth/login",
            body: ["email": email, "password": password]
        )
    }

    static func register(
        origin rawOrigin: String,
        email: String,
        displayName: String,
        password: String
    ) async throws -> (CloudAccountState, String) {
        try await authenticate(
            origin: rawOrigin,
            path: "api/relay/auth/register",
            body: ["email": email, "displayName": displayName, "password": password]
        )
    }

    private static func authenticate(
        origin rawOrigin: String,
        path: String,
        body: [String: String]
    ) async throws -> (CloudAccountState, String) {
        guard let base = normalizedOrigin(rawOrigin) else {
            throw CloudAccountError.invalidOrigin
        }
        var req = URLRequest(url: base.appendingPathComponent(path))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONEncoder().encode(body)

        let session = makeSession()
        defer { session.invalidateAndCancel() }
        let (data, resp) = try await session.data(for: req)
        let decoded = try? JSONDecoder().decode(AuthResponse.self, from: data)
        if let http = resp as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw CloudAccountError.serverError(decoded?.error ?? "Lỗi đăng nhập (HTTP \(http.statusCode)).")
        }
        guard let user = decoded?.user, let token = decoded?.sessionToken, !token.isEmpty else {
            throw CloudAccountError.decodingFailed
        }
        return (CloudAccountState(relayOrigin: base.absoluteString, user: user), token)
    }

    static func fetchDevices(
        origin rawOrigin: String,
        sessionToken: String
    ) async throws -> [CloudDevice] {
        guard let base = normalizedOrigin(rawOrigin) else {
            throw CloudAccountError.invalidOrigin
        }
        var req = URLRequest(url: base.appendingPathComponent("api/relay/devices"))
        req.httpMethod = "GET"
        req.setValue("Bearer \(sessionToken)", forHTTPHeaderField: "Authorization")

        let session = makeSession()
        defer { session.invalidateAndCancel() }
        let (data, resp) = try await session.data(for: req)
        let decoded = try? JSONDecoder().decode(DevicesResponse.self, from: data)
        if let http = resp as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw CloudAccountError.serverError(decoded?.error ?? "Không tải được danh sách máy (HTTP \(http.statusCode)).")
        }
        return decoded?.devices ?? []
    }

    static func logout(origin rawOrigin: String, sessionToken: String) async {
        guard let base = normalizedOrigin(rawOrigin), !sessionToken.isEmpty else { return }
        var req = URLRequest(url: base.appendingPathComponent("api/relay/auth/logout"))
        req.httpMethod = "POST"
        req.setValue("Bearer \(sessionToken)", forHTTPHeaderField: "Authorization")
        let session = makeSession()
        defer { session.invalidateAndCancel() }
        _ = try? await session.data(for: req)
    }

    static func renameDevice(
        origin rawOrigin: String,
        sessionToken: String,
        deviceId: String,
        newName: String
    ) async throws {
        guard let base = normalizedOrigin(rawOrigin) else {
            throw CloudAccountError.invalidOrigin
        }
        var req = URLRequest(url: base.appendingPathComponent("api/relay/devices/\(deviceId)"))
        req.httpMethod = "PATCH"
        req.setValue("Bearer \(sessionToken)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONEncoder().encode(["name": newName])

        let session = makeSession()
        defer { session.invalidateAndCancel() }
        let (data, resp) = try await session.data(for: req)
        if let http = resp as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            let decoded = try? JSONDecoder().decode(AuthResponse.self, from: data)
            throw CloudAccountError.serverError(decoded?.error ?? "Không đổi được tên máy (HTTP \(http.statusCode)).")
        }
    }

    static func revokeDevice(
        origin rawOrigin: String,
        sessionToken: String,
        deviceId: String
    ) async throws {
        guard let base = normalizedOrigin(rawOrigin) else {
            throw CloudAccountError.invalidOrigin
        }
        var req = URLRequest(url: base.appendingPathComponent("api/relay/devices/\(deviceId)"))
        req.httpMethod = "DELETE"
        req.setValue("Bearer \(sessionToken)", forHTTPHeaderField: "Authorization")

        let session = makeSession()
        defer { session.invalidateAndCancel() }
        let (data, resp) = try await session.data(for: req)
        if let http = resp as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            let decoded = try? JSONDecoder().decode(AuthResponse.self, from: data)
            throw CloudAccountError.serverError(decoded?.error ?? "Không gỡ được máy (HTTP \(http.statusCode)).")
        }
    }

    static func deviceWorkspaceURL(relayOrigin: String, deviceId: String) -> URL? {
        guard let base = normalizedOrigin(relayOrigin) else { return nil }
        return URL(string: "\(base.absoluteString)/d/\(deviceId)/")
    }

    static func makeRelayCookie(origin: URL, token: String) -> HTTPCookie? {
        guard let host = origin.host else { return nil }
        var props: [HTTPCookiePropertyKey: Any] = [
            .name: sessionCookieName,
            .value: token,
            .domain: host,
            .path: "/",
            .expires: Date().addingTimeInterval(30 * 24 * 60 * 60),
        ]
        if origin.scheme?.lowercased() == "https" {
            props[.secure] = "TRUE"
        }
        return HTTPCookie(properties: props)
    }
}
