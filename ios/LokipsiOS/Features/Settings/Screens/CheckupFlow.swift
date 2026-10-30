import SwiftUI

/// A6.2. Four steps, then a summary. Every row saves as you go, so closing
/// early keeps what was changed — it just doesn't mark the checkup done.
struct CheckupFlow: View {
    /// `card` or `row` (D1).
    var from = "card"

    @Environment(SettingsStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var step = 0

    /// A6.2's rows, in this order, by their schema id.
    private static let steps: [(title: String, line: String, rows: [String])] = [
        ("Who can reach you", "Choose who can message you and see your drops and lists.",
         ["privacy.private_account", "drops.audience"]),
        ("Who can contact you", "Choose who can message you and mention you.",
         ["messages.who", "mentions.who", "messages.media_from_non_followers"]),
        ("How people find you", "Choose how people can find your profile.",
         ["privacy.find_by_email", "privacy.find_by_phone", "privacy.search_engines"]),
        ("Keep your account secure", "Make it harder for anyone else to get in.",
         ["two_step", "security.login_alerts"]),
    ]

    /// A step whose rows the server doesn't support is skipped entirely.
    private var liveSteps: [(title: String, line: String, rows: [SettingsRow])] {
        Self.steps.compactMap { step in
            let rows = step.rows.compactMap { store.schema.row(id: $0) }
                .filter { $0.id == "two_step" ? store.supported.contains("two_step") : store.isVisible($0) }
            return rows.isEmpty ? nil : (step.title, step.line, rows)
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: SettingsTheme.sectionSpacing) {
                        if step < liveSteps.count {
                            header(liveSteps[step])
                            SettingsGroupView(header: nil, footer: nil) {
                                let rows = liveSteps[step].rows
                                ForEach(Array(rows.enumerated()), id: \.element.id) { index, row in
                                    if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                                    if row.id == "two_step" {
                                        TwoStepCheckupRow()
                                    } else {
                                        SettingsRowView(row: row, from: "checkup")
                                    }
                                }
                            }
                        } else {
                            summary
                        }
                    }
                    .padding(.vertical, 16)
                }
                bottomBar
            }
            .background(SettingsTheme.pageBackground)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { dismiss() } label: { Image(systemName: "xmark") }
                        .accessibilityLabel("Close")
                }
            }
            // This flow has a `NavigationStack` of its own, so its
            // destinations need the store for the same reason the root's
            // do — being inside a view that has it is not enough.
            .navigationDestination(for: SettingsRoute.self) { route in
                checkupDestination(route).environment(store)
            }
        }
    }

    @ViewBuilder private func checkupDestination(_ route: SettingsRoute) -> some View {
        switch route {
        case .choice(let rowId, let from):
            if let row = store.schema.row(id: rowId) {
                ChoicePageView(row: row, from: from)
            } else {
                SettingsNotAvailableView()
            }
        case .screen(let name):
            SettingsScreen(name: name)
        case .page(let id, let highlight):
            if let page = store.schema.page(id) {
                SettingsPageView(page: page, highlight: highlight)
            } else {
                SettingsNotAvailableView()
            }
        }
    }

    private func header(_ step: (title: String, line: String, rows: [SettingsRow])) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Step \(self.step + 1) of \(liveSteps.count)")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(SettingsTheme.textSecondary)
            Text(step.title)
                .font(.system(size: 24, weight: .bold))
                .foregroundStyle(SettingsTheme.textPrimary)
            Text(step.line)
                .font(.system(size: 15))
                .foregroundStyle(SettingsTheme.textSecondary)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 20)
    }

    private var summary: some View {
        VStack(alignment: .leading, spacing: SettingsTheme.sectionSpacing) {
            VStack(alignment: .leading, spacing: 8) {
                Text("You're all set")
                    .font(.system(size: 24, weight: .bold))
                    .foregroundStyle(SettingsTheme.textPrimary)
                Text("You can change these any time in Settings & Privacy.")
                    .font(.system(size: 15))
                    .foregroundStyle(SettingsTheme.textSecondary)
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 20)

            SettingsGroupView(header: nil, footer: nil) {
                let rows = liveSteps.flatMap(\.rows)
                ForEach(Array(rows.enumerated()), id: \.element.id) { index, row in
                    if index > 0 { SettingsDivider(inset: SettingsTheme.sideInset) }
                    SettingsStaticRow(title: row.title ?? "") {
                        SettingsValueText(text: chosen(row))
                    }
                }
            }
        }
    }

    private func chosen(_ row: SettingsRow) -> String {
        if row.id == "two_step" { return (store.summaries.two_step ?? "off") == "on" ? "On" : "Off" }
        switch row.type {
        case .toggle: return store.bool(row.key ?? "") ? "On" : "Off"
        case .choice: return store.currentOption(row)?.label ?? ""
        default: return ""
        }
    }

    private var bottomBar: some View {
        HStack(spacing: 12) {
            if step > 0 {
                Button("Back") { step -= 1 }
                    .font(.system(size: 17))
                    .foregroundStyle(SettingsTheme.accentText)
            }
            Spacer(minLength: 0)
            Button(step < liveSteps.count ? "Next" : "Done") {
                if step < liveSteps.count {
                    step += 1
                } else {
                    Task { await finish() }
                }
            }
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 32)
            .frame(height: 50)
            .background(SettingsTheme.accent)
            .clipShape(Capsule())
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 12)
        .background(SettingsTheme.groupBackground)
    }

    /// The server stores its own time; the app only says "now" (C1.2).
    private func finish() async {
        SettingsTracking.checkupCompleted(from: from)
        await store.set("checkup.completed_at", .string("now"), from: "checkup")
        dismiss()
    }
}

/// A6.2: the checkup draws the Two-step row itself — "On", or a "Set up"
/// button that opens the real screen and comes back.
struct TwoStepCheckupRow: View {
    @Environment(SettingsStore.self) private var store

    var body: some View {
        SettingsStaticRow(title: "Two-step verification") {
            if (store.summaries.two_step ?? "off") == "on" {
                SettingsValueText(text: "On")
            } else {
                NavigationLink(value: SettingsRoute.screen("two_step")) {
                    Text("Set up")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 16)
                        .frame(height: 32)
                        .background(SettingsTheme.accent)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
    }
}
