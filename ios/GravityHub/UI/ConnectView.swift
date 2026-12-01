import GravityHubCore
import SwiftUI

struct ConnectView: View {
    @ObservedObject var model: HubSessionModel
    let isSheet: Bool

    @State private var manualLink = ""
    @State private var showingScanner = false
    @State private var editingHost: HostProfile?
    @State private var editNickname = ""
    @State private var editGroup = ""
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
                        primaryScanButton
                        if !model.savedHosts.isEmpty {
                            savedHostsSection
                        }
                        manualConnectSection
                        if let error = model.connectionError {
                            Text(error)
                                .font(.footnote)
                                .foregroundStyle(Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255))
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(12)
                                .background(
                                    Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255).opacity(0.12),
                                    in: RoundedRectangle(cornerRadius: 12)
                                )
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, isSheet ? 16 : 44)
                    .padding(.bottom, 32)
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if !model.savedHosts.isEmpty {
                    ToolbarItem(placement: .topBarLeading) {
                        Button {
                            Task { await model.refreshFleetStatus() }
                        } label: {
                            if model.isRefreshingFleet {
                                ProgressView().tint(.white)
                            } else {
                                Image(systemName: "arrow.clockwise")
                                    .foregroundStyle(.white)
                            }
                        }
                    }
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
        .task {
            await model.refreshFleetStatus()
        }
        .sheet(isPresented: $showingScanner) {
            QRScannerSheet { scanned in
                manualLink = scanned
                Task { await model.connect(rawInput: scanned) }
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
                Image(systemName: "arrowtriangle.up.fill")
                    .font(.system(size: 24, weight: .bold))
                    .foregroundStyle(.white)
            }
            Text("GravityHub Fleet")
                .font(.title2.weight(.semibold))
                .foregroundStyle(.white)
            Text("Chuyển nhanh giữa nhiều máy tính & tài khoản (<50ms với Warm Pool)")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(.bottom, 2)
    }

    private var primaryScanButton: some View {
        Button {
            showingScanner = true
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "qrcode.viewfinder")
                    .font(.system(size: 18, weight: .semibold))
                Text("Quét mã QR thêm máy / tài khoản")
                    .font(.body.weight(.semibold))
            }
            .foregroundStyle(Color(red: 14 / 255, green: 14 / 255, blue: 17 / 255))
            .frame(maxWidth: .infinity)
            .frame(height: 50)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .disabled(model.isConnecting)
    }

    private var savedHostsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Danh sách máy & tài khoản (\(model.savedHosts.count))")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.secondary)
                Spacer()
                Text("Chạm để chuyển tức thì")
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
                                        if let snap, snap.online {
                                            if snap.activeSessions > 0 {
                                                Text("\(snap.activeSessions) đang chạy")
                                                    .font(.caption2.weight(.medium))
                                                    .foregroundStyle(Color(red: 52 / 255, green: 211 / 255, blue: 153 / 255))
                                            }
                                            if let pct = snap.quota5hPct {
                                                Text("5h: \(pct)%")
                                                    .font(.caption2.monospacedDigit())
                                                    .foregroundStyle(.secondary)
                                            } else if let calls = snap.calls5h {
                                                Text("\(calls) lượt/5h")
                                                    .font(.caption2.monospacedDigit())
                                                    .foregroundStyle(.secondary)
                                            }
                                            if let ms = snap.latencyMs {
                                                Text("\(ms)ms")
                                                    .font(.caption2.monospacedDigit())
                                                    .foregroundStyle(.secondary)
                                            }
                                        } else if snap != nil {
                                            Text("Ngoại tuyến")
                                                .font(.caption2)
                                                .foregroundStyle(Color(red: 248 / 255, green: 113 / 255, blue: 113 / 255))
                                        }
                                    }
                                }
                                Spacer()
                                if model.activeHost?.id == host.id {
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

    private var manualConnectSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Hoặc dán liên kết ghép nối")
                .font(.footnote.weight(.medium))
                .foregroundStyle(.secondary)
                .padding(.horizontal, 4)

            VStack(spacing: 10) {
                TextField("https://hub2.holilihu.online/#token=...", text: $manualLink)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    .font(.system(size: 15, design: .monospaced))
                    .foregroundStyle(.white)
                    .padding(12)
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
                        Text(model.isConnecting ? "Đang kết nối..." : "Thêm & Kết nối")
                            .font(.subheadline.weight(.semibold))
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 44)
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
