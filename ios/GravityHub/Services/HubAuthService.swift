import Foundation
import GravityHubCore

enum HubAuthError: LocalizedError {
    case unreachable(String)
    case invalidToken
    case serverError(Int)

    var errorDescription: String? {
        switch self {
        case .unreachable(let host):
            return "Không kết nối được tới \(host). Hãy kiểm tra GravityHub trên máy tính đang chạy và cùng Wi-Fi hoặc Tunnel còn mở."
        case .invalidToken:
            return "Mã ghép nối không hợp lệ hoặc đã thay đổi. Hãy quét lại mã QR mới."
        case .serverError(let code):
            return "Máy chủ phản hồi lỗi HTTP \(code)."
        }
    }
}

enum HubAuthService {
    private static func makeSession() -> URLSession {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 10
        cfg.timeoutIntervalForResource = 15
        return URLSession(configuration: cfg)
    }

    static func verifyReachable(origin: URL) async throws {
        let url = origin.appendingPathComponent("healthz")
        var req = URLRequest(url: url)
        req.httpMethod = "GET"
        req.cachePolicy = .reloadIgnoringLocalCacheData

        let session = makeSession()
        defer { session.invalidateAndCancel() }
        do {
            let (_, response) = try await session.data(for: req)
            guard let http = response as? HTTPURLResponse else {
                throw HubAuthError.unreachable(origin.host ?? origin.absoluteString)
            }
            guard (200...299).contains(http.statusCode) else {
                throw HubAuthError.serverError(http.statusCode)
            }
        } catch let err as HubAuthError {
            throw err
        } catch {
            throw HubAuthError.unreachable(origin.host ?? origin.absoluteString)
        }
    }

    static func pair(origin: URL, token: String) async throws {
        let url = origin.appendingPathComponent("api/auth/pair")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONEncoder().encode(["token": token])

        let session = makeSession()
        defer { session.invalidateAndCancel() }
        do {
            let (_, response) = try await session.data(for: req)
            guard let http = response as? HTTPURLResponse else {
                throw HubAuthError.unreachable(origin.host ?? origin.absoluteString)
            }
            if http.statusCode == 401 || http.statusCode == 403 {
                throw HubAuthError.invalidToken
            }
            guard (200...299).contains(http.statusCode) else {
                throw HubAuthError.serverError(http.statusCode)
            }
        } catch let err as HubAuthError {
            throw err
        } catch {
            throw HubAuthError.unreachable(origin.host ?? origin.absoluteString)
        }
    }

    static func makeSessionCookie(origin: URL, token: String) -> HTTPCookie? {
        guard let host = origin.host else { return nil }
        var props: [HTTPCookiePropertyKey: Any] = [
            .name: "gravity_session",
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
