import CoreImage.CIFilterBuiltins
import SwiftUI
import UniformTypeIdentifiers

/// A6.5. Authenticator-app two-step verification (TOTP).
///
/// The secret and the backup codes **never** touch disk, `UserDefaults`,
/// analytics or a log. They live in `@State` while the screen is open and
/// go when it closes. The one copy that leaves is the file the person saves
/// themselves with Save to Files.
struct TwoStepScreen: View {
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore

    @State private var gate = ReauthGate()
    @State private var state: SettingsAPI.TwoStepState?
    @State private var loading = true
    @State private var step: Step = .idle
    @State private var setup: SettingsAPI.TwoStepSetup?
    @State private var code = ""
    @State private var codes: [String] = []
    @State private var savedCodes = false
    @State private var busy = false
    @State private var error: String?
    @State private var confirmingDisable = false
    @State private var confirmingNewCodes = false
    @State private var exporting = false

    private enum Step { case idle, scan, confirm, codes }

    var body: some View {
        SettingsScaffold(title: "Two-step verification") {
            if loading && state == nil {
                ProgressView().padding(40)
            } else {
                switch step {
                case .idle: state?.enabled == true ? AnyView(onState) : AnyView(offState)
                case .scan: scanStep
                case .confirm: confirmStep
                case .codes: codesStep
                }
            }
        }
        .task { await load() }
        .reauthSheet(gate)
        .alert("Turn off two-step verification?", isPresented: $confirmingDisable) {
            Button("Turn off", role: .destructive) { Task { await disable() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("You'll only need your password to log in.")
        }
        .alert("Get new backup codes?", isPresented: $confirmingNewCodes) {
            Button("Get new codes") { Task { await newCodes() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Your old codes will stop working.")
        }
        .fileExporter(isPresented: $exporting,
                      document: BackupCodesDocument(text: codesFileText),
                      contentType: .plainText,
                      defaultFilename: "Lokips backup codes") { _ in }
    }

    // MARK: Off

    private var offState: some View {
        VStack(spacing: SettingsTheme.sectionSpacing) {
            SettingsIntro(text: "Ask for a code from an authenticator app when you log in on a new device.")
            SettingsPrimaryButton(title: "Set up", busy: busy) { Task { await startSetup() } }
            if let error {
                Text(error).font(.system(size: 13)).foregroundStyle(SettingsTheme.danger)
            }
        }
    }

    // MARK: On

    private var onState: some View {
        VStack(spacing: SettingsTheme.sectionSpacing) {
            SettingsGroupView(header: nil, footer: nil) {
                SettingsStaticRow(title: "Status") { SettingsValueText(text: "On") }
                SettingsDivider(inset: SettingsTheme.sideInset)
                SettingsStaticRow(title: "Backup codes",
                                  subtitle: "\(state?.backupCodesLeft ?? 0) left") {
                    SettingsSmallButton(title: "Get new codes", busy: busy) { confirmingNewCodes = true }
                }
            }
            SettingsGroupView(header: nil, footer: nil) {
                Button { confirmingDisable = true } label: {
                    SettingsStaticRow(title: "Turn off two-step verification",
                                      titleColor: SettingsTheme.danger)
                }
                .buttonStyle(SettingsPressStyle())
            }
        }
    }

    // MARK: Setup

    @ViewBuilder private var scanStep: some View {
        SettingsIntro(text: "Scan this QR code with an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.")
        if let url = setup?.otpauthUrl, let image = Self.qrImage(for: url) {
            Image(uiImage: image)
                .interpolation(.none)
                .resizable()
                .frame(width: 200, height: 200)
                .padding(10)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .accessibilityLabel("QR code for your authenticator app")
        }
        SettingsGroupView(header: nil, footer: nil) {
            SettingsStaticRow(title: "Can't scan it? Enter this key:",
                              subtitle: Self.grouped(setup?.secret ?? "")) {
                Button("Copy") { copyTemporarily(setup?.secret ?? "") }
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(SettingsTheme.accentText)
            }
        }
        SettingsPrimaryButton(title: "Continue") { step = .confirm }
    }

    @ViewBuilder private var confirmStep: some View {
        SettingsIntro(text: "Enter the 6-digit code from the app.")
        SettingsGroupView(header: nil, footer: nil) {
            SettingsField(label: "Code", error: error) {
                TextField("", text: $code)
                    .textContentType(.oneTimeCode)
                    .keyboardType(.numberPad)
            }
        }
        SettingsPrimaryButton(title: "Confirm", busy: busy, enabled: code.count >= 6) {
            Task { await confirm() }
        }
    }

    @ViewBuilder private var codesStep: some View {
        SettingsIntro(text: "Save your backup codes")
        SettingsGroupView(header: nil,
                          footer: "Each code works once, if you can't use your authenticator app.") {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                ForEach(codes, id: \.self) { code in
                    Text(code)
                        .font(.system(size: 15, design: .monospaced))
                        .foregroundStyle(SettingsTheme.textPrimary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.horizontal, SettingsTheme.sideInset)
            .padding(.vertical, 14)
            SettingsDivider(inset: SettingsTheme.sideInset)
            HStack(spacing: 20) {
                Button("Copy") { copyTemporarily(codes.joined(separator: "\n")) }
                Button("Save to Files") { exporting = true }
                Spacer()
            }
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(SettingsTheme.accentText)
            .padding(.horizontal, SettingsTheme.sideInset)
            .padding(.vertical, 12)
        }
        SettingsGroupView(header: nil, footer: nil) {
            Button { savedCodes.toggle() } label: {
                SettingsStaticRow(title: "I've saved my backup codes") {
                    Image(systemName: savedCodes ? "checkmark.square.fill" : "square")
                        .font(.system(size: 20))
                        .foregroundStyle(savedCodes ? SettingsTheme.accent : SettingsTheme.textSecondary)
                }
            }
            .buttonStyle(SettingsPressStyle())
        }
        SettingsPrimaryButton(title: "Done", enabled: savedCodes) {
            codes = []
            setup = nil
            step = .idle
            Task { await load() }
        }
    }

    private var codesFileText: String {
        "Lokips backup codes\n\n" + codes.joined(separator: "\n") + "\n"
    }

    // MARK: Work

    private func load() async {
        loading = true
        defer { loading = false }
        state = try? await store.api.twoStep()
        await store.refreshSummaries()
    }

    private func startSetup() async {
        busy = true
        error = nil
        defer { busy = false }
        await gate.run({
            setup = try await store.api.twoStepSetup()
            code = ""
            step = .scan
        }, onError: { _ in self.error = "Couldn't save. Try again." })
    }

    private func confirm() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            codes = try await store.api.twoStepConfirm(code: code).backupCodes
            code = ""
            savedCodes = false
            step = .codes
        } catch SettingsError.wrongSecret {
            error = "That code didn't work. Check the time on your phone and try again."
        } catch {
            self.error = "That code didn't work. Check the time on your phone and try again."
        }
    }

    private func newCodes() async {
        busy = true
        defer { busy = false }
        await gate.run({
            codes = try await store.api.twoStepNewBackupCodes().backupCodes
            savedCodes = false
            step = .codes
        }, onError: { _ in store.show(notice: "Couldn't save. Try again.") })
    }

    private func disable() async {
        busy = true
        defer { busy = false }
        await gate.run({
            try await store.api.twoStepDisable()
            await load()
        }, onError: { _ in store.show(notice: "Couldn't save. Try again.") })
    }

    /// A6.5: the key and the codes are cleared from the clipboard after 60
    /// seconds and never sync to another device.
    private func copyTemporarily(_ text: String) {
        UIPasteboard.general.setItems(
            [[UTType.plainText.identifier: text]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(60)]
        )
    }

    /// The key in groups of 4, so it can be typed.
    static func grouped(_ secret: String) -> String {
        stride(from: 0, to: secret.count, by: 4).map { offset -> String in
            let start = secret.index(secret.startIndex, offsetBy: offset)
            let end = secret.index(start, offsetBy: min(4, secret.count - offset))
            return String(secret[start..<end])
        }.joined(separator: " ")
    }

    static func qrImage(for text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)),
              let cg = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}

/// The plain-text file "Save to Files" writes. It exists only while the
/// export sheet is open.
struct BackupCodesDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.plainText] }
    var text: String

    init(text: String) { self.text = text }

    init(configuration: ReadConfiguration) throws {
        let data = configuration.file.regularFileContents ?? Data()
        text = String(data: data, encoding: .utf8) ?? ""
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: Data(text.utf8))
    }
}
