import SwiftUI

@main
struct GravityHubApp: App {
    @StateObject private var model = HubSessionModel()

    init() {
        NotificationService.shared.configure()
    }

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
                .onOpenURL { url in
                    model.handleIncomingURL(url)
                }
        }
    }
}

private struct RootView: View {
    @ObservedObject var model: HubSessionModel
    @State private var isLightTheme = false

    private var chromeBg: Color {
        isLightTheme
            ? Color(red: 246 / 255, green: 246 / 255, blue: 248 / 255)
            : Color(red: 17 / 255, green: 17 / 255, blue: 20 / 255)
    }

    var body: some View {
        ZStack {
            chromeBg.ignoresSafeArea()

            if let host = model.activeHost {
                HubWebView(
                    host: host,
                    token: model.activeToken,
                    reloadNonce: model.reloadNonce,
                    onOpenHostSwitcher: {
                        model.showingHostSwitcher = true
                    },
                    onThemeChanged: { theme in
                        withAnimation(.easeOut(duration: 0.22)) {
                            isLightTheme = (theme == "light")
                        }
                    },
                    onLoadError: { err in
                        model.webLoadError = err
                    }
                )
                .ignoresSafeArea(.container, edges: .bottom)

                if let loadErr = model.webLoadError {
                    offlineOverlay(hostLabel: host.label, message: loadErr)
                }
            } else {
                ConnectView(model: model, isSheet: false)
            }
        }
        .preferredColorScheme(isLightTheme ? .light : .dark)
        .sheet(isPresented: $model.showingHostSwitcher) {
            ConnectView(model: model, isSheet: true)
        }
    }

    private func offlineOverlay(hostLabel: String, message: String) -> some View {
        ZStack {
            Color(red: 17 / 255, green: 17 / 255, blue: 20 / 255).opacity(0.96).ignoresSafeArea()
            VStack(spacing: 16) {
                Image(systemName: "wifi.exclamationmark")
                    .font(.system(size: 32))
                    .foregroundStyle(.secondary)
                Text("Không thể kết nối \(hostLabel)")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .lineLimit(3)
                    .padding(.horizontal, 24)

                VStack(spacing: 10) {
                    Button {
                        model.reloadActiveWebView()
                    } label: {
                        Text("Thử kết nối lại")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color(red: 14 / 255, green: 14 / 255, blue: 17 / 255))
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                    }

                    Button {
                        model.showingHostSwitcher = true
                    } label: {
                        Text("Quét QR / Đổi máy chủ")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .frame(height: 44)
                            .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                    }
                }
                .frame(maxWidth: 280)
                .padding(.top, 4)
            }
            .padding(24)
        }
    }
}
