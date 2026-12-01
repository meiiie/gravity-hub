import GravityHubCore
import SwiftUI
import UIKit
import WebKit

/// Hosts a warm pool of up to 3 WKWebView instances keyed by `HostProfile.id`
/// so switching between PC accounts, Laptop, and VPS takes <50ms without reload.
struct HubWebView: UIViewRepresentable {
    let host: HostProfile
    let token: String?
    let reloadNonce: UUID
    let onOpenHostSwitcher: () -> Void
    let onThemeChanged: (String) -> Void
    let onLoadError: (String?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            host: host,
            onOpenHostSwitcher: onOpenHostSwitcher,
            onThemeChanged: onThemeChanged,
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
        context.coordinator.onLoadError = onLoadError
        context.coordinator.container = container
        context.coordinator.activate(host: host, token: token, nonce: reloadNonce)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        private static let maxWarmViews = 3

        var host: HostProfile
        var onOpenHostSwitcher: () -> Void
        var onThemeChanged: (String) -> Void
        var onLoadError: (String?) -> Void
        weak var container: UIView?

        private var pool: [UUID: WKWebView] = [:]
        private var lruOrder: [UUID] = []
        private var loadedOrigins: [UUID: String] = [:]
        private var loadedNonces: [UUID: UUID] = [:]
        private var activeHostId: UUID?

        init(
            host: HostProfile,
            onOpenHostSwitcher: @escaping () -> Void,
            onThemeChanged: @escaping (String) -> Void,
            onLoadError: @escaping (String?) -> Void
        ) {
            self.host = host
            self.onOpenHostSwitcher = onOpenHostSwitcher
            self.onThemeChanged = onThemeChanged
            self.onLoadError = onLoadError
        }

        func activate(host: HostProfile, token: String?, nonce: UUID) {
            guard let container else { return }
            let id = host.id
            activeHostId = id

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
            }

            for (vid, view) in pool {
                view.isHidden = (vid != id)
            }
            container.bringSubviewToFront(webView)

            let needsLoad = isNew
                || loadedOrigins[id] != host.origin
                || loadedNonces[id] != nonce
            if needsLoad {
                loadHost(host, token: token, nonce: nonce, into: webView)
            } else {
                onLoadError(nil)
            }
        }

        private func buildWebView() -> WKWebView {
            let config = WKWebViewConfiguration()
            config.allowsInlineMediaPlayback = true
            config.defaultWebpagePreferences.allowsContentJavaScript = true

            let controller = WKUserContentController()
            let bootstrapJS = """
            window.__GRAVITYHUB_NATIVE__ = Object.freeze({ platform: 'ios', version: '0.2.0', warmPool: true });
            """
            controller.addUserScript(
                WKUserScript(source: bootstrapJS, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            )
            controller.add(WeakBridgeProxy(target: self), name: "gravityHub")
            config.userContentController = controller

            let webView = WKWebView(frame: .zero, configuration: config)
            webView.navigationDelegate = self
            webView.uiDelegate = self
            webView.isOpaque = false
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
            guard let url = host.url else { return }

            let beginLoad = {
                var req = URLRequest(url: url)
                req.cachePolicy = .reloadIgnoringLocalCacheData
                webView.load(req)
            }

            if let token, let cookie = HubAuthService.makeSessionCookie(origin: url, token: token) {
                webView.configuration.websiteDataStore.httpCookieStore.setCookie(cookie) {
                    DispatchQueue.main.async { beginLoad() }
                }
            } else {
                beginLoad()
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
                    let title = body["title"] as? String ?? "GravityHub"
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

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            guard let activeId = activeHostId, pool[activeId] === webView else { return }
            DispatchQueue.main.async { [weak self] in
                self?.onLoadError(nil)
            }
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            guard let activeId = activeHostId, pool[activeId] === webView else { return }
            let nsErr = error as NSError
            if nsErr.code == NSURLErrorCancelled { return }
            DispatchQueue.main.async { [weak self] in
                self?.onLoadError(error.localizedDescription)
            }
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
