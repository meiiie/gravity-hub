import GravityHubCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

struct ConnectView: View {
    @ObservedObject var model: HubSessionModel
    let isSheet: Bool

    private enum CloudField: Hashable {
        case displayName
        case email
        case password
    }

    @State private var manualLink = ""
    @State private var showingScanner = false
    @State private var showingCloudLogin = false
    @State private var cloudIsRegister = false
    @State private var showCloudPassword = false
    @State private var showCustomRelay = false
    @State private var cloudRelayOrigin = CloudAccountService.defaultRelayOrigin
    @State private var cloudEmail = ""
    @State private var cloudDisplayName = ""
    @State private var cloudPassword = ""
    @State private var editingHost: HostProfile?
    @State private var editNickname = ""
    @State private var editGroup = ""
    @State private var renamingCloudDevice: CloudDevice?
    @State private var cloudDeviceNewName = ""
    @FocusState private var focusedCloudField: CloudField?
    @Environment(\.dismiss) private var dismiss

    private let obsidianBg = Color(red: 17 / 255, green: 17 / 255, blue: 20 / 255)
    private let cardBg = Color(red: 23 / 255, green: 23 / 255, blue: 28 / 255)
    private let borderColor = Color.white.opacity(0.09)

    var body: some View {
        NavigationStack {
            ZStack {
                obsidianBg.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 20) {
                        headerSection
                        cloudSection
                        if !model.savedHosts.isEmpty {
                            savedHostsSection
                        }
                        directConnectSection
                        if let success = model.cloudSuccessMessage {
                            HStack(alignment: .top, spacing: 8) {
                                Image(systemName: "checkmark.circle.fill")
                                    .font(.footnote)
                                    .foregroundStyle(Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255))
                                Text(success)
                                    .font(.footnote)
                                    .foregroundStyle(Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(12)
                            .background(
                                Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255).opacity(0.12),
                                in: RoundedRectangle(cornerRadius: 12)
                            )
                        }
                        if let error = model.connectionError ?? model.cloudError {
                            HStack(alignment: .top, spacing: 8) {
                                Image(systemName: "exclamationmark.triangle.fill")
                                    .font(.footnote)
                                    .foregroundStyle(Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255))
                                Text(error)
                                    .font(.footnote)
                                    .foregroundStyle(Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(12)
                            .background(
                                Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255).opacity(0.12),
                                in: RoundedRectangle(cornerRadius: 12)
                            )
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, isSheet ? 16 : 36)
                    .padding(.bottom, 32)
                }
                .scrollDismissesKeyboard(.interactively)
                .refreshable {
                    await model.refreshCloudDevices()
                    await model.refreshFleetStatus()
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        Task {
                            await model.refreshCloudDevices()
                            await model.refreshFleetStatus()
                        }
                    } label: {
                        if model.isRefreshingCloud || model.isRefreshingFleet {
                            ProgressView().tint(.white)
                        } else {
                            Image(systemName: "arrow.clockwise")
                                .foregroundStyle(.white)
                        }
                    }
                    .accessibilityLabel("Làm mới danh sách máy tính")
                }
                if isSheet {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Đóng") { dismiss() }
                            .foregroundStyle(.white)
                    }
                }
            }
        }
        .preferredColorScheme(.dark)
        .onAppear {
            if !isSheet && model.cloudAccount == nil && model.savedHosts.isEmpty {
                showingCloudLogin = true
            }
        }
        .onChange(of: model.cloudAccount?.user.id) { _, newValue in
            if newValue != nil {
                cloudPassword = ""
                showCloudPassword = false
                focusedCloudField = nil
            }
        }
        .task {
            await model.refreshCloudDevices()
            await model.refreshFleetStatus()
        }
        .onChange(of: model.pendingCloudPairCode) { _, newValue in
            if newValue != nil && model.cloudAccount == nil {
                withAnimation(.easeOut(duration: 0.2)) {
                    showingCloudLogin = true
                }
            }
        }
        .sheet(isPresented: $showingScanner) {
            QRScannerSheet { scanned in
                if HubSessionModel.extractCloudPairCode(from: scanned) == nil {
                    manualLink = scanned
                }
                Task { await model.handleScannedQR(scanned) }
            }
        }
        .alert("Đặt tên máy / tài khoản", isPresented: Binding(
            get: { editingHost != nil },
            set: { if !$0 { editingHost = nil } }
        )) {
            TextField("Tên hiển thị (vd: PC Nhà · Pro)", text: $editNickname)
            TextField("Nhóm máy (vd: PC Nhà, VPS)", text: $editGroup)
            Button("Lưu") {
                if let host = editingHost {
                    model.updateHostMetadata(
                        host,
                        nickname: editNickname,
                        machineGroup: editGroup,
                        accentHex: nil
                    )
                }
                editingHost = nil
            }
            Button("Hủy", role: .cancel) { editingHost = nil }
        }
        .alert("Đổi tên máy tính Cloud", isPresented: Binding(
            get: { renamingCloudDevice != nil },
            set: { if !$0 { renamingCloudDevice = nil } }
        )) {
            TextField("Tên máy tính (vd: PC Nhà)", text: $cloudDeviceNewName)
            Button("Lưu") {
                if let dev = renamingCloudDevice {
                    let next = cloudDeviceNewName
                    Task { await model.renameCloudDevice(dev, newName: next) }
                }
                renamingCloudDevice = nil
            }
            Button("Hủy", role: .cancel) { renamingCloudDevice = nil }
        }
    }

    private func submitCloudAuth() {
        let trimmedEmail = cloudEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !model.isAuthenticatingCloud, !trimmedEmail.isEmpty, cloudPassword.count >= 8 else { return }
        focusedCloudField = nil
        Task {
            if cloudIsRegister {
                await model.registerCloud(
                    origin: cloudRelayOrigin,
                    email: trimmedEmail,
                    displayName: cloudDisplayName.trimmingCharacters(in: .whitespacesAndNewlines),
                    password: cloudPassword
                )
            } else {
                await model.signInCloud(
                    origin: cloudRelayOrigin,
                    email: trimmedEmail,
                    password: cloudPassword
                )
            }
        }
    }

    private func pasteAndConnectManualLink() {
        #if canImport(UIKit)
        guard let raw = UIPasteboard.general.string?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty else {
            return
        }
        manualLink = raw
        if raw.contains("://") || raw.contains("token=") {
            Task { await model.connect(rawInput: raw) }
        }
        #endif
    }

    private var headerSection: some View {
        VStack(spacing: 10) {
            ZStack {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(cardBg)
                    .overlay(
                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                            .strokeBorder(borderColor, lineWidth: 1)
                    )
                    .frame(width: 60, height: 60)
                Image("LaunchMark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 44, height: 44)
            }
            Text("NekoHub")
                .font(.title2.weight(.semibold))
                .foregroundStyle(.white)
            Text("Điều khiển toàn bộ máy tính của bạn từ một nơi (<50ms Warm Pool)")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(.bottom, 2)
    }

    // MARK: - NekoHub Cloud (Multi-Device Account)

    private var cloudSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let account = model.cloudAccount {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("NekoHub Cloud · \(account.user.displayName)")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(.white)
                        Text(account.user.email)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button("Đăng xuất") {
                        model.signOutCloud()
                    }
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                }
                .padding(.horizontal, 4)

                VStack(spacing: 0) {
                    if model.cloudDevices.isEmpty {
                        VStack(spacing: 8) {
                            Image(systemName: "desktopcomputer.and.arrow.down")
                                .font(.title3)
                                .foregroundStyle(.secondary)
                            Text("Chưa có máy tính nào trong tài khoản")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(.white)
                            Text("Mở \(account.relayOrigin) trên máy tính và dán lệnh 1 dòng — máy sẽ tự xuất hiện tại đây sau ~10 giây.")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(18)
                    } else {
                        ForEach(Array(model.cloudDevices.enumerated()), id: \.element.id) { index, device in
                            HStack(spacing: 8) {
                                Button {
                                    guard device.online else { return }
                                    model.openCloudDevice(device)
                                } label: {
                                    HStack(spacing: 12) {
                                        Circle()
                                            .fill(
                                                device.online
                                                    ? Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255)
                                                    : Color.secondary.opacity(0.45)
                                            )
                                            .frame(width: 9, height: 9)

                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(device.name)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.white)
                                                .lineLimit(1)
                                            Text("\(device.online ? "Trực tuyến" : "Ngoại tuyến") · \(device.os) (\(device.arch))")
                                                .font(.caption)
                                                .foregroundStyle(device.online ? .secondary : Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255))
                                        }
                                        Spacer()
                                        if model.activeCloudDevice?.id == device.id {
                                            Image(systemName: "checkmark.circle.fill")
                                                .foregroundStyle(Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255))
                                        } else if device.online {
                                            Image(systemName: "chevron.right")
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(.secondary)
                                        }
                                    }
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .opacity(device.online ? 1 : 0.6)

                                Menu {
                                    Button {
                                        renamingCloudDevice = device
                                        cloudDeviceNewName = device.name
                                    } label: {
                                        Label("Đổi tên máy tính", systemImage: "pencil")
                                    }
                                    Button(role: .destructive) {
                                        Task { await model.revokeCloudDevice(device) }
                                    } label: {
                                        Label("Gỡ khỏi tài khoản", systemImage: "trash")
                                    }
                                } label: {
                                    Image(systemName: "ellipsis.circle")
                                        .font(.system(size: 16))
                                        .foregroundStyle(.secondary)
                                        .padding(6)
                                }
                                .accessibilityLabel("Tùy chọn máy tính \(device.name)")
                            }
                            .padding(.horizontal, 14)
                            .padding(.vertical, 12)
                            .contextMenu {
                                Button {
                                    renamingCloudDevice = device
                                    cloudDeviceNewName = device.name
                                } label: {
                                    Label("Đổi tên máy tính", systemImage: "pencil")
                                }
                                Button(role: .destructive) {
                                    Task { await model.revokeCloudDevice(device) }
                                } label: {
                                    Label("Gỡ khỏi tài khoản", systemImage: "trash")
                                }
                            }

                            if index < model.cloudDevices.count - 1 {
                                Divider().overlay(borderColor)
                            }
                        }
                    }
                }
                .background(cardBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .strokeBorder(borderColor, lineWidth: 1)
                )

                Button {
                    showingScanner = true
                } label: {
                    HStack(spacing: 9) {
                        if model.isApprovingQR {
                            ProgressView().tint(Color(red: 14 / 255, green: 14 / 255, blue: 17 / 255))
                        } else {
                            Image(systemName: "qrcode.viewfinder")
                                .font(.system(size: 16, weight: .semibold))
                        }
                        Text(model.isApprovingQR ? "Đang ghép máy tính..." : "Quét mã QR để thêm máy tính")
                            .font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(Color(red: 14 / 255, green: 14 / 255, blue: 17 / 255))
                    .frame(maxWidth: .infinity)
                    .frame(height: 46)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .disabled(model.isApprovingQR)
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    Button {
                        withAnimation(.easeOut(duration: 0.2)) {
                            showingCloudLogin.toggle()
                        }
                    } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "icloud.fill")
                                .font(.system(size: 17, weight: .semibold))
                            Text("Đăng nhập NekoHub Cloud (Đa máy tính)")
                                .font(.body.weight(.semibold))
                            Spacer(minLength: 0)
                            Image(systemName: showingCloudLogin ? "chevron.up" : "chevron.down")
                                .font(.caption.weight(.semibold))
                                .opacity(0.6)
                        }
                        .padding(.horizontal, 16)
                        .foregroundStyle(Color(red: 14 / 255, green: 14 / 255, blue: 17 / 255))
                        .frame(maxWidth: .infinity)
                        .frame(height: 50)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }

                    if showingCloudLogin {
                        VStack(spacing: 11) {
                            Picker("", selection: $cloudIsRegister) {
                                Text("Đăng nhập").tag(false)
                                Text("Tạo tài khoản").tag(true)
                            }
                            .pickerStyle(.segmented)

                            if cloudIsRegister {
                                TextField("Tên hiển thị (vd: Hùng)", text: $cloudDisplayName)
                                    .textContentType(.name)
                                    .submitLabel(.next)
                                    .focused($focusedCloudField, equals: .displayName)
                                    .onSubmit { focusedCloudField = .email }
                                    .padding(11)
                                    .background(obsidianBg, in: RoundedRectangle(cornerRadius: 10))
                                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(borderColor, lineWidth: 1))
                            }

                            TextField("Email", text: $cloudEmail)
                                .textContentType(.username)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .keyboardType(.emailAddress)
                                .submitLabel(.next)
                                .focused($focusedCloudField, equals: .email)
                                .onSubmit { focusedCloudField = .password }
                                .padding(11)
                                .background(obsidianBg, in: RoundedRectangle(cornerRadius: 10))
                                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(borderColor, lineWidth: 1))

                            HStack(spacing: 8) {
                                Group {
                                    if showCloudPassword {
                                        TextField("Mật khẩu (tối thiểu 8 ký tự)", text: $cloudPassword)
                                            .textInputAutocapitalization(.never)
                                            .autocorrectionDisabled()
                                    } else {
                                        SecureField("Mật khẩu (tối thiểu 8 ký tự)", text: $cloudPassword)
                                    }
                                }
                                .textContentType(cloudIsRegister ? .newPassword : .password)
                                .submitLabel(.go)
                                .focused($focusedCloudField, equals: .password)
                                .onSubmit { submitCloudAuth() }

                                Button {
                                    showCloudPassword.toggle()
                                } label: {
                                    Image(systemName: showCloudPassword ? "eye.slash" : "eye")
                                        .font(.system(size: 15))
                                        .foregroundStyle(.secondary)
                                        .frame(width: 30, height: 30)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(showCloudPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu")
                            }
                            .padding(.leading, 11)
                            .padding(.trailing, 6)
                            .padding(.vertical, 8)
                            .background(obsidianBg, in: RoundedRectangle(cornerRadius: 10))
                            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(borderColor, lineWidth: 1))

                            if cloudIsRegister && cloudPassword.count >= 8 {
                                HStack(spacing: 5) {
                                    Image(systemName: "checkmark.circle.fill")
                                        .font(.caption2)
                                        .foregroundStyle(Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255))
                                    Text("Mật khẩu hợp lệ (\(cloudPassword.count) ký tự)")
                                        .font(.caption2)
                                        .foregroundStyle(Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255))
                                    Spacer()
                                }
                                .padding(.horizontal, 2)
                            }

                            Button {
                                submitCloudAuth()
                            } label: {
                                HStack(spacing: 8) {
                                    if model.isAuthenticatingCloud {
                                        ProgressView().tint(.white)
                                    }
                                    Text(cloudIsRegister ? "Tạo tài khoản Cloud" : "Đăng nhập Cloud")
                                        .font(.subheadline.weight(.semibold))
                                }
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .frame(height: 44)
                                .background(
                                    Color(red: 59 / 255, green: 130 / 255, blue: 246 / 255)
                                        .opacity(cloudEmail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || cloudPassword.count < 8 ? 0.45 : 1),
                                    in: RoundedRectangle(cornerRadius: 11, style: .continuous)
                                )
                            }
                            .disabled(model.isAuthenticatingCloud || cloudEmail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || cloudPassword.count < 8)

                            DisclosureGroup(isExpanded: $showCustomRelay) {
                                TextField("Relay URL", text: $cloudRelayOrigin)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .keyboardType(.URL)
                                    .font(.caption.monospaced())
                                    .foregroundStyle(.secondary)
                                    .padding(10)
                                    .background(obsidianBg, in: RoundedRectangle(cornerRadius: 10))
                                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(borderColor, lineWidth: 1))
                                    .padding(.top, 6)
                            } label: {
                                Text("Máy chủ Relay tùy chỉnh")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            .tint(.secondary)
                        }
                        .padding(14)
                        .background(cardBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .strokeBorder(borderColor, lineWidth: 1)
                        )
                    }
                }
            }
        }
    }

    // MARK: - Saved Direct Hosts (Self-Hosted / Private Tunnel)

    private var savedHostsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Máy kết nối trực tiếp (\(model.savedHosts.count))")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.secondary)
                Spacer()
                Text("LAN / Tunnel riêng")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 4)

            VStack(spacing: 0) {
                ForEach(Array(model.savedHosts.enumerated()), id: \.element.id) { index, host in
                    let snap = model.liveSnapshots[host.id]
                    let isOnline = snap?.online ?? false
                    HStack(spacing: 12) {
                        Button {
                            Task { await model.selectSavedHost(host) }
                        } label: {
                            HStack(spacing: 12) {
                                Circle()
                                    .fill(
                                        snap == nil
                                            ? Color.secondary.opacity(0.4)
                                            : isOnline
                                                ? Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255)
                                                : Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255)
                                    )
                                    .frame(width: 9, height: 9)

                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(spacing: 6) {
                                        Text(host.displayTitle)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(.white)
                                            .lineLimit(1)
                                        if let tier = snap?.tierName ?? host.tierBadge {
                                            Text(tier)
                                                .font(.caption2.weight(.medium))
                                                .foregroundStyle(Color(red: 96 / 255, green: 165 / 255, blue: 250 / 255))
                                                .padding(.horizontal, 6)
                                                .padding(.vertical, 2)
                                                .background(
                                                    Color(red: 96 / 255, green: 165 / 255, blue: 250 / 255).opacity(0.14),
                                                    in: Capsule()
                                                )
                                        }
                                    }

                                    HStack(spacing: 8) {
                                        Text(host.machineGroup ?? host.label)
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                            .lineLimit(1)
                                        if let snap, snap.online, let ms = snap.latencyMs {
                                            Text("\(ms)ms")
                                                .font(.caption2.monospacedDigit())
                                                .foregroundStyle(.secondary)
                                        } else if snap != nil {
                                            Text("Ngoại tuyến")
                                                .font(.caption2)
                                                .foregroundStyle(Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255))
                                        }
                                    }
                                }
                                Spacer()
                                if model.activeHost?.id == host.id && model.activeCloudDevice == nil {
                                    Image(systemName: "checkmark.circle.fill")
                                        .foregroundStyle(Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255))
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)

                        Menu {
                            Button("Đặt tên / Nhóm") {
                                editNickname = host.nickname ?? host.label
                                editGroup = host.machineGroup ?? ""
                                editingHost = host
                            }
                            Button("Xóa máy chủ", role: .destructive) {
                                model.removeHost(host)
                            }
                        } label: {
                            Image(systemName: "ellipsis.circle")
                                .font(.system(size: 16))
                                .foregroundStyle(.secondary)
                                .padding(6)
                        }
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)

                    if index < model.savedHosts.count - 1 {
                        Divider().overlay(borderColor)
                    }
                }
            }
            .background(cardBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(borderColor, lineWidth: 1)
            )
        }
    }

    // MARK: - Direct QR / Manual Pair Link (Self-Hosted)

    private var directConnectSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Kết nối cục bộ / Tự host (QR hoặc liên kết)")
                .font(.footnote.weight(.medium))
                .foregroundStyle(.secondary)
                .padding(.horizontal, 4)

            VStack(spacing: 10) {
                Button {
                    showingScanner = true
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "qrcode.viewfinder")
                            .font(.system(size: 16, weight: .semibold))
                        Text("Quét mã QR trên máy tính")
                            .font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 44)
                    .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                }
                .disabled(model.isConnecting)

                HStack(spacing: 8) {
                    TextField("https://your-hub.example.com/#token=...", text: $manualLink)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .submitLabel(.go)
                        .onSubmit {
                            let trimmed = manualLink.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !trimmed.isEmpty, !model.isConnecting else { return }
                            Task { await model.connect(rawInput: trimmed) }
                        }
                        .font(.system(size: 14, design: .monospaced))
                        .foregroundStyle(.white)

                    Button {
                        pasteAndConnectManualLink()
                    } label: {
                        Label("Dán", systemImage: "doc.on.clipboard")
                            .labelStyle(.titleAndIcon)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color(red: 96 / 255, green: 165 / 255, blue: 250 / 255))
                            .padding(.horizontal, 8)
                            .padding(.vertical, 6)
                            .background(Color(red: 96 / 255, green: 165 / 255, blue: 250 / 255).opacity(0.14), in: RoundedRectangle(cornerRadius: 7))
                    }
                    .buttonStyle(.plain)
                    .disabled(model.isConnecting)
                    .accessibilityLabel("Dán liên kết ghép nối từ bộ nhớ tạm")
                }
                .padding(.leading, 11)
                .padding(.trailing, 7)
                .padding(.vertical, 8)
                .background(obsidianBg, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                        .strokeBorder(borderColor, lineWidth: 1)
                )

                Button {
                    Task { await model.connect(rawInput: manualLink) }
                } label: {
                    HStack(spacing: 8) {
                        if model.isConnecting {
                            ProgressView().tint(.white)
                        }
                        Text(model.isConnecting ? "Đang kết nối..." : "Thêm & Kết nối trực tiếp")
                            .font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 42)
                    .background(
                        Color(red: 59 / 255, green: 130 / 255, blue: 246 / 255)
                            .opacity(manualLink.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.4 : 1),
                        in: RoundedRectangle(cornerRadius: 11, style: .continuous)
                    )
                }
                .disabled(model.isConnecting || manualLink.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding(14)
            .background(cardBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(borderColor, lineWidth: 1)
            )
        }
    }
}
