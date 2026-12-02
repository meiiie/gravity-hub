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
    @State private var isWebLoading = true
    @State private var slowLoadElapsed = false
    @State private var slowLoadTask: Task<Void, Never>?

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
                    onLoadingChanged: { loading in
                        withAnimation(.easeOut(duration: 0.2)) {
                            isWebLoading = loading
                        }
                        scheduleSlowLoadWatchdog(loading: loading)
                    },
                    onLoadError: { err in
                        model.webLoadError = err
                    }
                )
                .ignoresSafeArea(.container, edges: .bottom)

                if isWebLoading && model.webLoadError == nil {
                    brandedLoadingOverlay(hostLabel: host.displayTitle)
                        .transition(.opacity)
                }

                if let loadErr = model.webLoadError {
                    offlineOverlay(hostLabel: host.displayTitle, message: loadErr)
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

    private func scheduleSlowLoadWatchdog(loading: Bool) {
        slowLoadTask?.cancel()
        slowLoadTask = nil
        if !loading {
            slowLoadElapsed = false
            return
        }
        slowLoadElapsed = false
        slowLoadTask = Task {
            try? await Task.sleep(nanoseconds: 5_500_000_000)
            guard !Task.isCancelled else { return }
            await MainActor.run {
                if isWebLoading {
                    withAnimation(.easeOut(duration: 0.25)) {
                        slowLoadElapsed = true
                    }
                }
            }
        }
    }

    private func brandedLoadingOverlay(hostLabel: String) -> some View {
        ZStack {
            chromeBg.ignoresSafeArea()
            VStack(spacing: 16) {
                Image("LaunchMark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 72, height: 72)

                VStack(spacing: 6) {
                    Text("NekoHub")
                        .font(.headline.weight(.semibold))
                        .foregroundStyle(isLightTheme ? Color(red: 17 / 255, green: 17 / 255, blue: 20 / 255) : .white)

                    HStack(spacing: 8) {
                        ProgressView()
                            .controlSize(.small)
                            .tint(isLightTheme ? .secondary : .white.opacity(0.75))
                        Text("Đang kết nối \(hostLabel)…")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                if slowLoadElapsed {
                    VStack(spacing: 10) {
                        Button {
                            slowLoadElapsed = false
                            model.reloadActiveWebView()
                        } label: {
                            Text("Thử tải lại")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Color(red: 14 / 255, green: 14 / 255, blue: 17 / 255))
                                .frame(maxWidth: .infinity)
                                .frame(height: 44)
                                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                        }

                        Button {
                            model.showingHostSwitcher = true
                        } label: {
                            Text("Đổi máy chủ / Quét QR")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(isLightTheme ? Color.primary : Color.white)
                                .frame(maxWidth: .infinity)
                                .frame(height: 42)
                                .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                        }
                    }
                    .frame(maxWidth: 250)
                    .padding(.top, 10)
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
                }
            }
            .padding(24)
        }
    }

    private func offlineOverlay(hostLabel: String, message: String) -> some View {
        ZStack {
            Color(red: 17 / 255, green: 17 / 255, blue: 20 / 255).opacity(0.97).ignoresSafeArea()
            VStack(spacing: 16) {
                Image("LaunchMark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 64, height: 64)
                    .opacity(0.75)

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
