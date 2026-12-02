import GravityHubCore
import SwiftUI
import UIKit
import WebKit

/// Hosts a warm pool of up to 3 WKWebView instances keyed by `HostProfile.id`
/// so switching between PC accounts, Laptop, and VPS takes <50ms without reload.
/// Hardened against iOS 17–27 WKWebView black-screen edge cases:
/// - Non-blocking `WKHTTPCookieStore.setCookie` with 350ms deadline + Cookie header fallback
/// - Automatic recovery on `webViewWebContentProcessDidTerminate`
/// - Post-commit `didFail` and HTTP 5xx main-frame error surfacing
struct HubWebView: UIViewRepresentable {
    let host: HostProfile
    let token: String?
    let reloadNonce: UUID
    let onOpenHostSwitcher: () -> Void
    let onThemeChanged: (String) -> Void
    let onLoadingChanged: (Bool) -> Void
    let onLoadError: (String?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            host: host,
            onOpenHostSwitcher: onOpenHostSwitcher,
            onThemeChanged: onThemeChanged,
            onLoadingChanged: onLoadingChanged,
            onLoadError: onLoadError
        )
    }

    func makeUIView(context: Context) -> UIView {
        let container = UIView(frame: .zero)
        let obsidian = UIColor(red: 17 / 255, green: 17 / 255, blue: 20 / 255, alpha: 1)
        container.backgroundColor = obsidian
        context.coordinator.container = container
        context.coordinator.activate(host: host, token: token, nonce: reloadNonce)
        return container
    }

    func updateUIView(_ container: UIView, context: Context) {
        context.coordinator.host = host
        context.coordinator.onOpenHostSwitcher = onOpenHostSwitcher
        context.coordinator.onThemeChanged = onThemeChanged
        context.coordinator.onLoadingChanged = onLoadingChanged
        context.coordinator.onLoadError = onLoadError
        context.coordinator.container = container
        context.coordinator.activate(host: host, token: token, nonce: reloadNonce)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        private static let maxWarmViews = 3

        var host: HostProfile
        var onOpenHostSwitcher: () -> Void
        var onThemeChanged: (String) -> Void
        var onLoadingChanged: (Bool) -> Void
        var onLoadError: (String?) -> Void
        weak var container: UIView?

        private var pool: [UUID: WKWebView] = [:]
        private var lruOrder: [UUID] = []
        private var loadedOrigins: [UUID: String] = [:]
        private var loadedNonces: [UUID: UUID] = [:]
        private var finishedHosts: Set<UUID> = []
        private var activeHostId: UUID?
        private var activeTokens: [UUID: String] = [:]

        init(
            host: HostProfile,
            onOpenHostSwitcher: @escaping () -> Void,
            onThemeChanged: @escaping (String) -> Void,
            onLoadingChanged: @escaping (Bool) -> Void,
            onLoadError: @escaping (String?) -> Void
        ) {
            self.host = host
            self.onOpenHostSwitcher = onOpenHostSwitcher
            self.onThemeChanged = onThemeChanged
            self.onLoadingChanged = onLoadingChanged
            self.onLoadError = onLoadError
        }

        func activate(host: HostProfile, token: String?, nonce: UUID) {
            guard let container else { return }
            let id = host.id
            activeHostId = id
            if let token { activeTokens[id] = token }

            let webView: WKWebView
            let isNew: Bool
            if let existing = pool[id] {
                webView = existing
                isNew = false
            } else {
                webView = buildWebView()
                webView.translatesAutoresizingMaskIntoConstraints = false
                container.addSubview(webView)
                NSLayoutConstraint.activate([
                    webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
                    webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
                    webView.topAnchor.constraint(equalTo: container.topAnchor),
                    webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
                ])
                pool[id] = webView
                isNew = true
            }

            // Update LRU order and evict oldest inactive warm view beyond pool cap
            lruOrder.removeAll { $0 == id }
            lruOrder.insert(id, at: 0)
            while lruOrder.count > Self.maxWarmViews {
                let evicted = lruOrder.removeLast()
                if let oldView = pool.removeValue(forKey: evicted) {
                    oldView.removeFromSuperview()
                }
                loadedOrigins.removeValue(forKey: evicted)
                loadedNonces.removeValue(forKey: evicted)
                finishedHosts.remove(evicted)
                activeTokens.removeValue(forKey: evicted)
            }

            for (vid, view) in pool {
                view.isHidden = (vid != id)
            }
            container.bringSubviewToFront(webView)

            let needsLoad = isNew
                || loadedOrigins[id] != host.origin
                || loadedNonces[id] != nonce
            if needsLoad {
                finishedHosts.remove(id)
                loadHost(host, token: token, nonce: nonce, into: webView)
            } else {
                let stillLoading = !finishedHosts.contains(id)
                DispatchQueue.main.async { [weak self] in
                    self?.onLoadError(nil)
                    self?.onLoadingChanged(stillLoading)
                }
            }
        }

        private func buildWebView() -> WKWebView {
            let config = WKWebViewConfiguration()
            config.allowsInlineMediaPlayback = true
            config.defaultWebpagePreferences.allowsContentJavaScript = true

            let controller = WKUserContentController()
            let bootstrapJS = """
            window.__GRAVITYHUB_NATIVE__ = Object.freeze({ platform: 'ios', version: '1.3.0', warmPool: true, brand: 'NekoHub' });
            """
            controller.addUserScript(
                WKUserScript(source: bootstrapJS, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            )
            controller.add(WeakBridgeProxy(target: self), name: "gravityHub")
            config.userContentController = controller

            let webView = WKWebView(frame: .zero, configuration: config)
            webView.navigationDelegate = self
            webView.uiDelegate = self
            webView.isOpaque = true
            let obsidian = UIColor(red: 17 / 255, green: 17 / 255, blue: 20 / 255, alpha: 1)
            webView.backgroundColor = obsidian
            webView.scrollView.backgroundColor = obsidian
            webView.scrollView.bounces = false
            webView.scrollView.isScrollEnabled = false
            webView.scrollView.contentInsetAdjustmentBehavior = .never
            webView.allowsBackForwardNavigationGestures = false
            return webView
        }

        func loadHost(_ host: HostProfile, token: String?, nonce: UUID, into webView: WKWebView) {
            loadedOrigins[host.id] = host.origin
            loadedNonces[host.id] = nonce
            guard let baseURL = host.url else { return }

            DispatchQueue.main.async { [weak self] in
                self?.onLoadError(nil)
                self?.onLoadingChanged(true)
            }

            var didStart = false
            let startNavigation: (Bool) -> Void = { [weak webView] cookieTimedOut in
                guard !didStart, let webView else { return }
                didStart = true

                var loadURL = baseURL
                if cookieTimedOut, let token, !token.isEmpty {
                    var comps = URLComponents(url: baseURL, resolvingAgainstBaseURL: false)
                    comps?.fragment = "token=\(token)"
                    if let fallbackURL = comps?.url {
                        loadURL = fallbackURL
                    }
                }
                var req = URLRequest(url: loadURL)
                req.cachePolicy = .reloadIgnoringLocalCacheData
                req.timeoutInterval = 20
                if let token, !token.isEmpty {
                    req.setValue("gravity_session=\(token)", forHTTPHeaderField: "Cookie")
                }
                webView.load(req)
            }

            if let token, let cookie = HubAuthService.makeSessionCookie(origin: baseURL, token: token) {
                // Guard against iOS WKHTTPCookieStore.setCookie hanging on a fresh detached WKWebView
                let timeoutWork = DispatchWorkItem {
                    startNavigation(true)
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: timeoutWork)
                webView.configuration.websiteDataStore.httpCookieStore.setCookie(cookie) {
                    DispatchQueue.main.async {
                        timeoutWork.cancel()
                        startNavigation(false)
                    }
                }
            } else {
                startNavigation(false)
            }
        }

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard message.name == "gravityHub",
                  let body = message.body as? [String: Any],
                  let type = body["type"] as? String
            else { return }

            DispatchQueue.main.async { [weak self] in
                switch type {
                case "haptic":
                    let kind = body["kind"] as? String ?? "light"
                    HapticService.fire(kind)
                case "notify":
                    let title = body["title"] as? String ?? "NekoHub"
                    let text = body["body"] as? String ?? ""
                    if UIApplication.shared.applicationState != .active || (body["force"] as? Bool == true) {
                        NotificationService.shared.postLocalNotification(title: title, body: text)
                    }
                case "copyText":
                    if let text = body["text"] as? String {
                        UIPasteboard.general.string = text
                    }
                case "theme":
                    if let theme = body["theme"] as? String {
                        let bg = theme == "light"
                            ? UIColor(red: 246 / 255, green: 246 / 255, blue: 248 / 255, alpha: 1)
                            : UIColor(red: 17 / 255, green: 17 / 255, blue: 20 / 255, alpha: 1)
                        UIView.animate(withDuration: 0.22) {
                            self?.container?.backgroundColor = bg
                            if let activeId = self?.activeHostId, let wv = self?.pool[activeId] {
                                wv.backgroundColor = bg
                                wv.scrollView.backgroundColor = bg
                            }
                        }
                        self?.onThemeChanged(theme)
                    }
                case "openHostSwitcher":
                    self?.onOpenHostSwitcher()
                default:
                    break
                }
            }
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
            guard let activeId = activeHostId, pool[activeId] === webView else { return }
            DispatchQueue.main.async { [weak self] in
                self?.onLoadError(nil)
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            guard let activeId = activeHostId, pool[activeId] === webView else { return }
            finishedHosts.insert(activeId)
            DispatchQueue.main.async { [weak self] in
                self?.onLoadError(nil)
                self?.onLoadingChanged(false)
            }
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            handleNavigationFailure(webView, error: error)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            handleNavigationFailure(webView, error: error)
        }

        private func handleNavigationFailure(_ webView: WKWebView, error: Error) {
            guard let activeId = activeHostId, pool[activeId] === webView else { return }
            let nsErr = error as NSError
            if nsErr.code == NSURLErrorCancelled { return }
            DispatchQueue.main.async { [weak self] in
                self?.onLoadingChanged(false)
                self?.onLoadError(error.localizedDescription)
            }
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            // Auto-recover from iOS WebContent process kill instead of leaving a dead black screen
            if let entry = pool.first(where: { $0.value === webView }) {
                finishedHosts.remove(entry.key)
                if entry.key == activeHostId {
                    DispatchQueue.main.async { [weak self] in
                        self?.onLoadingChanged(true)
                    }
                    let token = activeTokens[entry.key]
                    loadHost(host, token: token, nonce: UUID(), into: webView)
                }
            } else {
                webView.reload()
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationResponse: WKNavigationResponse,
            decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
        ) {
            if navigationResponse.isForMainFrame,
               let http = navigationResponse.response as? HTTPURLResponse,
               http.statusCode >= 500
            {
                if let activeId = activeHostId, pool[activeId] === webView {
                    DispatchQueue.main.async { [weak self] in
                        self?.onLoadingChanged(false)
                        self?.onLoadError("Máy chủ tạm phản hồi lỗi HTTP \(http.statusCode). Hãy thử kết nối lại.")
                    }
                }
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let targetURL = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            if navigationAction.navigationType == .linkActivated,
               let scheme = targetURL.scheme?.lowercased(),
               scheme == "http" || scheme == "https",
               let currentHost = host.url?.host?.lowercased(),
               targetURL.host?.lowercased() != currentHost
            {
                UIApplication.shared.open(targetURL)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if let url = navigationAction.request.url {
                UIApplication.shared.open(url)
            }
            return nil
        }
    }
}

private final class WeakBridgeProxy: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?

    init(target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        target?.userContentController(userContentController, didReceive: message)
    }
}
