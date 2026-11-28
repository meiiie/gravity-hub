import GravityHubCore
import SwiftUI
import UIKit
import WebKit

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

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let controller = WKUserContentController()
        let bootstrapJS = """
        window.__GRAVITYHUB_NATIVE__ = Object.freeze({ platform: 'ios', version: '0.1.0' });
        """
        controller.addUserScript(
            WKUserScript(source: bootstrapJS, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )
        controller.add(WeakBridgeProxy(target: context.coordinator), name: "gravityHub")
        config.userContentController = controller

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        context.coordinator.webView = webView
        webView.isOpaque = false
        let obsidian = UIColor(red: 17 / 255, green: 17 / 255, blue: 20 / 255, alpha: 1)
        webView.backgroundColor = obsidian
        webView.scrollView.backgroundColor = obsidian
        webView.scrollView.bounces = false
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = false

        context.coordinator.loadHost(host, token: token, nonce: reloadNonce, into: webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.host = host
        context.coordinator.onOpenHostSwitcher = onOpenHostSwitcher
        context.coordinator.onThemeChanged = onThemeChanged
        context.coordinator.onLoadError = onLoadError
        if context.coordinator.lastLoadedNonce != reloadNonce
            || context.coordinator.lastLoadedOrigin != host.origin
        {
            context.coordinator.loadHost(host, token: token, nonce: reloadNonce, into: webView)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        var host: HostProfile
        var onOpenHostSwitcher: () -> Void
        var onThemeChanged: (String) -> Void
        var onLoadError: (String?) -> Void
        var lastLoadedOrigin: String?
        var lastLoadedNonce: UUID?
        weak var webView: WKWebView?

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

        func loadHost(_ host: HostProfile, token: String?, nonce: UUID, into webView: WKWebView) {
            lastLoadedOrigin = host.origin
            lastLoadedNonce = nonce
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
                            self?.webView?.backgroundColor = bg
                            self?.webView?.scrollView.backgroundColor = bg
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
            DispatchQueue.main.async { [weak self] in
                self?.onLoadError(nil)
            }
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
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
