import SwiftUI

/// Every `screen:` destination in the schema (A6), in one place.
///
/// Four of them aren't pushed at all: Phone, Password, Deactivate and
/// Delete are sheets today and stay sheets, because A6.1 says their steps
/// don't change and these four *are* their sheet. `SettingsRowView` presents
/// those directly; everything else lands here.
struct SettingsScreen: View {
    let name: String

    var body: some View {
        screen.task { SettingsTracking.pageViewed("screen:\(name)") }
    }

    @ViewBuilder private var screen: some View {
        switch name {
        case "edit_display_name": EditDisplayNameScreen()
        case "change_email": ChangeEmailScreen()
        case "two_step": TwoStepScreen()
        case "passkeys": PasskeysScreen()
        case "sessions": SessionsScreen()
        case "identities": IdentitiesScreen()
        case "plan": PlanScreen()
        case "verification": VerificationScreen()
        case "data_export": DataExportScreen()
        case "view_as": ViewAsScreen()
        case "muted_words": MutedWordsScreen()
        case "interests": InterestsScreen()
        case "storage": StorageScreen()
        case "reports": ReportsScreen()
        case "account_status": AccountStatusScreen()
        case "report_problem": ReportProblemScreen()
        case "grievance": GrievanceScreen()
        case "licences": LicencesScreen()
        case "contact_support": SupportView()
        default:
            if let list = PeopleListKind(screen: name) {
                PeopleListScreen(kind: list)
            } else {
                SettingsNotAvailableView()
            }
        }
    }
}

/// A route with no page, row or screen behind it — a schema newer than
/// this build, or an old deep link. Every lookup in the settings tree ends
/// here rather than in an empty view or a crash.
struct SettingsNotAvailableView: View {
    var body: some View {
        Text("This isn't available yet.")
            .font(.system(size: 17))
            .foregroundStyle(SettingsTheme.textSecondary)
            .multilineTextAlignment(.center)
            .padding(32)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(SettingsTheme.pageBackground)
            .navigationBarTitleDisplayMode(.inline)
            .accessibilityIdentifier("settings-not-available")
    }
}

// MARK: - Shared pieces

/// A settings screen that isn't a schema page: the same background, the
/// same 16 pt gutter, the same 24 pt between groups.
struct SettingsScaffold<Content: View>: View {
    let title: String
    @ViewBuilder let content: () -> Content

    var body: some View {
        ScrollView {
            VStack(spacing: SettingsTheme.sectionSpacing) { content() }
                .padding(.vertical, 16)
                .padding(.bottom, 32)
        }
        .background(SettingsTheme.pageBackground)
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// A line of explanation above a group.
struct SettingsIntro: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.system(size: 15))
            .foregroundStyle(SettingsTheme.textSecondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 20)
    }
}

/// A plain row inside a group on a hand-built screen: a title, an optional
/// line under it, and an optional value on the right.
struct SettingsStaticRow<Trailing: View>: View {
    let title: String
    var subtitle: String?
    var titleColor: Color = SettingsTheme.textPrimary
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 17)).foregroundStyle(titleColor)
                if let subtitle {
                    Text(subtitle)
                        .font(.system(size: 14))
                        .foregroundStyle(SettingsTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            trailing()
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 12)
        .frame(minHeight: SettingsTheme.rowMinHeight)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

extension SettingsStaticRow where Trailing == EmptyView {
    init(title: String, subtitle: String? = nil, titleColor: Color = SettingsTheme.textPrimary) {
        self.init(title: title, subtitle: subtitle, titleColor: titleColor) { EmptyView() }
    }
}

/// The value on the right of a hand-built row.
struct SettingsValueText: View {
    let text: String
    var body: some View {
        Text(text).font(.system(size: 15)).foregroundStyle(SettingsTheme.textSecondary)
    }
}

/// A3.3's primary button: `accent`, 50 high, full width.
struct SettingsPrimaryButton: View {
    let title: String
    var busy = false
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                if busy { ProgressView().tint(.white) } else { Text(title).font(.system(size: 17, weight: .semibold)) }
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(enabled && !busy ? SettingsTheme.accent : SettingsTheme.accent.opacity(0.4))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(!enabled || busy)
        .padding(.horizontal, SettingsTheme.sideInset)
    }
}

/// The small `accent` capsule A6.2 and A6.9 use inside a row.
struct SettingsSmallButton: View {
    let title: String
    var destructive = false
    var busy = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                if busy { ProgressView().tint(.white) } else { Text(title).font(.system(size: 15, weight: .semibold)) }
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .frame(height: 32)
            .background(destructive ? SettingsTheme.danger : SettingsTheme.accent)
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(busy)
    }
}

/// A field inside a group, with its own label above it.
struct SettingsField<Field: View>: View {
    let label: String
    var error: String?
    @ViewBuilder let field: () -> Field

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.system(size: 14)).foregroundStyle(SettingsTheme.textSecondary)
            field()
                .font(.system(size: 17))
                .foregroundStyle(SettingsTheme.textPrimary)
                .padding(.horizontal, 12)
                .frame(height: 44)
                .background(SettingsTheme.pageBackground)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            if let error {
                Text(error).font(.system(size: 13)).foregroundStyle(SettingsTheme.danger)
            }
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 14)
    }
}

/// An empty list or screen, in the settings palette.
struct SettingsEmptyText: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.system(size: 15))
            .foregroundStyle(SettingsTheme.textSecondary)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 32)
            .padding(.vertical, 40)
            .frame(maxWidth: .infinity)
    }
}

/// A status pill (A6.17's report states, A6.18's standing).
struct SettingsPill: View {
    let text: String
    let color: Color

    var body: some View {
        Text(text)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(color.opacity(0.12))
            .clipShape(Capsule())
    }
}
