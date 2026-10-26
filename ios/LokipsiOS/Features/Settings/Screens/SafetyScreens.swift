import PhotosUI
import SwiftUI
import UIKit

/// A6.17. Reports you filed in the last 90 days. No thumbnails of anyone
/// else's content, ever.
struct ReportsScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var reports: [SettingsAPI.FiledReport] = []
    @State private var loading = true

    var body: some View {
        SettingsScaffold(title: "Your reports") {
            if loading && reports.isEmpty {
                ProgressView().padding(40)
            } else if reports.isEmpty {
                SettingsEmptyText(text: "You haven't reported anything recently.")
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    ForEach(Array(reports.enumerated()), id: \.element.id) { index, report in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                        SettingsStaticRow(title: report.targetLabel ?? "Report",
                                          subtitle: subtitle(report)) {
                            SettingsPill(text: Self.statusLabel(report.status),
                                         color: Self.statusColor(report.status))
                        }
                    }
                }
            }
        }
        .task {
            loading = true
            defer { loading = false }
            reports = (try? await store.api.myReports()) ?? []
        }
    }

    private func subtitle(_ report: SettingsAPI.FiledReport) -> String? {
        var parts: [String] = []
        if let reason = report.reason, !reason.isEmpty { parts.append(reason) }
        if let day = SettingsFormat.day(report.createdAt) { parts.append(day) }
        if let outcome = report.outcome, !outcome.isEmpty { parts.append(outcome) }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    static func statusLabel(_ raw: String?) -> String {
        switch raw {
        case "in_review": return "In review"
        case "action_taken": return "Action taken"
        case "no_violation": return "No violation found"
        default: return "Received"
        }
    }

    static func statusColor(_ raw: String?) -> Color {
        switch raw {
        case "in_review": return SettingsTheme.accentText
        case "action_taken": return SettingsTheme.success
        default: return SettingsTheme.textSecondary
        }
    }
}

/// A6.18. Your standing, then warnings, removed content and limits, each
/// with an appeal while one is possible.
struct AccountStatusScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var status: SettingsAPI.AccountStatus?
    @State private var loading = true
    @State private var appealing: SettingsAPI.AccountStatus.Item?

    var body: some View {
        SettingsScaffold(title: "Account status") {
            if loading && status == nil {
                ProgressView().padding(40)
            } else {
                SettingsGroupView(header: "Your standing", footer: status?.explanation) {
                    HStack(spacing: 10) {
                        Circle().fill(standingColor).frame(width: 10, height: 10)
                        Text(standingTitle).font(.system(size: 17)).foregroundStyle(SettingsTheme.textPrimary)
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, SettingsTheme.sideInset)
                    .padding(.vertical, 14)
                    .accessibilityElement(children: .combine)
                }
                let items = status?.items ?? []
                if items.isEmpty {
                    SettingsEmptyText(text: "No warnings or removed content.")
                } else {
                    ForEach(items) { item in
                        SettingsGroupView(header: nil, footer: item.contentPreview) {
                            SettingsStaticRow(title: item.rule ?? Self.kindLabel(item.kind),
                                              subtitle: SettingsFormat.day(item.createdAt))
                            if item.appeal?.state == "available" {
                                SettingsDivider(inset: SettingsTheme.sideInset)
                                Button { appealing = item } label: {
                                    SettingsStaticRow(title: "Appeal", titleColor: SettingsTheme.accentText)
                                }
                                .buttonStyle(SettingsPressStyle())
                            } else if item.appeal?.state == "pending" {
                                SettingsDivider(inset: SettingsTheme.sideInset)
                                SettingsStaticRow(title: "Appeal sent")
                            }
                        }
                    }
                }
            }
        }
        .task { await load() }
        .sheet(item: $appealing) { item in
            AppealSheet(item: item) { await load() }.environment(store)
        }
    }

    private var standingTitle: String {
        switch status?.standing {
        case "limited": return "Some features are limited"
        case "at_risk": return "Your account is at risk"
        default: return "Good standing"
        }
    }

    private var standingColor: Color {
        switch status?.standing {
        case "limited": return SettingsTheme.textSecondary
        case "at_risk": return SettingsTheme.danger
        default: return SettingsTheme.success
        }
    }

    static func kindLabel(_ raw: String?) -> String {
        switch raw {
        case "removed_content": return "Removed content"
        case "feature_limit": return "Feature limit"
        default: return "Warning"
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        status = try? await store.api.accountStatus()
    }
}

/// A6.18's appeal: up to 1000 characters.
struct AppealSheet: View {
    let item: SettingsAPI.AccountStatus.Item
    let onSent: () async -> Void

    @Environment(SettingsStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: SettingsTheme.sectionSpacing) {
                    SettingsGroupView(header: nil, footer: "\(text.count)/1000") {
                        TextEditor(text: $text)
                            .font(.system(size: 17))
                            .frame(minHeight: 160)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .scrollContentBackground(.hidden)
                    }
                    SettingsPrimaryButton(title: "Send", busy: busy, enabled: canSend) {
                        Task { await send() }
                    }
                }
                .padding(.vertical, 16)
            }
            .background(SettingsTheme.pageBackground)
            .navigationTitle("Appeal")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } } }
        }
    }

    private var canSend: Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return !trimmed.isEmpty && text.count <= 1000
    }

    private func send() async {
        busy = true
        defer { busy = false }
        do {
            try await store.api.appeal(itemId: item.id, text: text)
            let days = item.appeal?.reviewDays ?? 7
            store.show(notice: "Appeal sent. We'll review it within \(days) days.")
            await onSent()
            dismiss()
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }
}

/// A6.19. A category, what happened, an optional screenshot, and the
/// device details — always included and shown, so people know.
struct ReportProblemScreen: View {
    @Environment(SettingsStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var category = "not_working"
    @State private var description = ""
    @State private var pickedPhoto: PhotosPickerItem?
    @State private var screenshotName: String?
    @State private var screenshotKey: String?
    @State private var busy = false
    @State private var reference: String?

    private let categories = [
        ("not_working", "Something isn't working"),
        ("account", "Account and login"),
        ("drops", "Drops"),
        ("messages", "Messages"),
        ("payments", "Payments"),
        ("other", "Something else"),
    ]

    var body: some View {
        SettingsScaffold(title: "Report a problem") {
            if let reference {
                SettingsIntro(text: "Thanks. We've sent this to our support team. Reference \(reference).")
            } else {
                SettingsGroupView(header: "What's it about", footer: nil) {
                    ForEach(Array(categories.enumerated()), id: \.element.0) { index, option in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                        Button { category = option.0 } label: {
                            SettingsStaticRow(title: option.1) {
                                if category == option.0 {
                                    Image(systemName: "checkmark")
                                        .font(.system(size: 16, weight: .semibold))
                                        .foregroundStyle(SettingsTheme.accent)
                                }
                            }
                        }
                        .buttonStyle(SettingsPressStyle())
                        .accessibilityAddTraits(category == option.0 ? .isSelected : [])
                    }
                }

                SettingsGroupView(header: "What happened", footer: "\(description.count)/2000") {
                    TextEditor(text: $description)
                        .font(.system(size: 17))
                        .frame(minHeight: 140)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .scrollContentBackground(.hidden)
                }

                let screenshotRow = SettingsStaticRow(
                    title: screenshotName ?? "Add a screenshot (optional)",
                    titleColor: SettingsTheme.accentText
                )
                SettingsGroupView(header: nil, footer: nil) {
                    PhotosPicker(selection: $pickedPhoto, matching: .images) { screenshotRow }
                        .buttonStyle(SettingsPressStyle())
                }

                SettingsGroupView(header: "Device details",
                                  footer: "These are sent with your report.") {
                    SettingsStaticRow(title: Self.deviceLine)
                }

                SettingsPrimaryButton(title: "Send", busy: busy, enabled: canSend) {
                    Task { await send() }
                }
            }
        }
        .onChange(of: pickedPhoto) { _, item in
            Task { await upload(item) }
        }
    }

    private var canSend: Bool {
        let trimmed = description.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.count >= 10 && description.count <= 2000
    }

    static var deviceLine: String {
        "App \(BuildConfig.versionString) · iOS \(UIDevice.current.systemVersion) · \(hardwareName)"
    }

    /// The marketing-ish model identifier ("iPhone15,2"). The app has no
    /// model-name table and inventing one would be a list to maintain.
    static var hardwareName: String {
        var system = utsname()
        uname(&system)
        let mirror = Mirror(reflecting: system.machine)
        let identifier = mirror.children.reduce(into: "") { out, element in
            guard let value = element.value as? Int8, value != 0 else { return }
            out.append(Character(UnicodeScalar(UInt8(bitPattern: value))))
        }
        return identifier.isEmpty ? UIDevice.current.model : identifier
    }

    private func upload(_ item: PhotosPickerItem?) async {
        guard let item, let data = try? await item.loadTransferable(type: Data.self) else { return }
        screenshotName = "Screenshot added"
        let response = try? await HTTPClient.shared.upload(fileData: data,
                                                           filename: "screenshot.jpg",
                                                           mime: "image/jpeg")
        screenshotKey = response?.url
    }

    private func send() async {
        busy = true
        defer { busy = false }
        do {
            let receipt = try await store.api.reportProblem(
                category: category,
                description: description,
                screenshotKey: screenshotKey,
                appVersion: BuildConfig.versionString,
                platform: "ios",
                osVersion: UIDevice.current.systemVersion,
                device: Self.hardwareName
            )
            reference = receipt.reference
        } catch {
            store.show(notice: "Couldn't save. Try again.")
        }
    }
}

/// A6.20. Every detail comes from the server — the app never hard-codes
/// any of it.
struct GrievanceScreen: View {
    @Environment(SettingsStore.self) private var store
    @State private var officer: SettingsAPI.GrievanceOfficer?
    @State private var loading = true

    var body: some View {
        SettingsScaffold(title: "Grievance Officer") {
            if loading && officer == nil {
                ProgressView().padding(40)
            } else if let officer {
                SettingsGroupView(header: nil, footer: promise(officer)) {
                    if let name = officer.name {
                        SettingsStaticRow(title: "Name") { SettingsValueText(text: name) }
                        SettingsDivider(inset: SettingsTheme.sideInset)
                    }
                    if let designation = officer.designation {
                        SettingsStaticRow(title: "Designation") { SettingsValueText(text: designation) }
                        SettingsDivider(inset: SettingsTheme.sideInset)
                    }
                    if let email = officer.email, let url = SettingsLinks.mail(email) {
                        Button { SettingsLinks.openExternally(url) } label: {
                            SettingsStaticRow(title: "Email", titleColor: SettingsTheme.accentText) {
                                SettingsValueText(text: email)
                            }
                        }
                        .buttonStyle(SettingsPressStyle())
                        SettingsDivider(inset: SettingsTheme.sideInset)
                    }
                    if let address = officer.address {
                        SettingsStaticRow(title: "Address", subtitle: address)
                    }
                }
                SettingsIntro(text: "You can also contact us through Report a problem or Contact support.")
            } else {
                SettingsEmptyText(text: "Couldn't load these details.")
            }
        }
        .task {
            loading = true
            defer { loading = false }
            officer = try? await store.api.grievanceOfficer()
        }
    }

    private func promise(_ officer: SettingsAPI.GrievanceOfficer) -> String? {
        guard let hours = officer.acknowledgeHours, let days = officer.resolveDays else { return nil }
        return "We acknowledge complaints within \(hours) hours and resolve them within \(days) days."
    }
}

/// A6.21. Built from `Licences.json`, which `scripts/licences.sh` writes at
/// build time from `Package.resolved` and each package's LICENSE file.
struct LicencesScreen: View {
    struct Entry: Decodable, Identifiable, Sendable {
        let name: String
        let version: String?
        let licence: String?
        let text: String?
        var id: String { name }
    }

    @State private var entries: [Entry] = []

    var body: some View {
        SettingsScaffold(title: "Open-source licences") {
            if entries.isEmpty {
                SettingsEmptyText(text: "No licence information is bundled with this build.")
            } else {
                SettingsGroupView(header: nil, footer: nil) {
                    ForEach(Array(entries.enumerated()), id: \.element.id) { index, entry in
                        if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                        NavigationLink {
                            LicenceTextScreen(entry: entry)
                        } label: {
                            SettingsStaticRow(title: entry.name, subtitle: entry.version) {
                                HStack(spacing: 8) {
                                    if let licence = entry.licence { SettingsValueText(text: licence) }
                                    Image(systemName: "chevron.right")
                                        .font(.system(size: 13, weight: .semibold))
                                        .foregroundStyle(SettingsTheme.textSecondary)
                                }
                            }
                        }
                        .buttonStyle(SettingsPressStyle())
                    }
                }
            }
        }
        .task { entries = Self.load() }
    }

    static func load() -> [Entry] {
        guard let url = Bundle.main.url(forResource: "Licences", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let entries = try? JSONDecoder().decode([Entry].self, from: data) else { return [] }
        return entries.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }
}

struct LicenceTextScreen: View {
    let entry: LicencesScreen.Entry

    var body: some View {
        ScrollView {
            Text(entry.text ?? "")
                .font(.system(size: 13, design: .monospaced))
                .foregroundStyle(SettingsTheme.textPrimary)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(SettingsTheme.sideInset)
        }
        .background(SettingsTheme.pageBackground)
        .navigationTitle(entry.name)
        .navigationBarTitleDisplayMode(.inline)
    }
}
