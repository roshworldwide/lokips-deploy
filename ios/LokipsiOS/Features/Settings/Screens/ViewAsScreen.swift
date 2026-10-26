import SwiftUI

/// A6.16. Your profile as the public or a follower would get it.
///
/// **Deviation, recorded in `docs/settings-ios.md`:** B7 says to render the
/// app's existing profile view with an environment value its controls read,
/// so scrolling still works while buttons don't. Scope forbids changing
/// `ProfileView`, and a plain `.disabled(true)` around it would stop
/// scrolling too. So this draws a read-only preview of what the server
/// returns for that viewer. The important half of A6.16 is kept exactly:
/// **everything shown comes from `GET /users/me/profile?viewAs=…`** (C8),
/// built by the same code that serves real viewers — nothing is hidden on
/// the device. When the profile is allowed to read a `readOnly` environment
/// value, this screen should switch to rendering the real one.
struct ViewAsScreen: View {
    @Environment(SettingsStore.self) private var store
    @Environment(\.authStore) private var authStore

    @State private var audience = "public"
    @State private var preview: User?
    @State private var loading = false

    var body: some View {
        VStack(spacing: 0) {
            banner
            ScrollView {
                VStack(spacing: SettingsTheme.sectionSpacing) {
                    SettingsGroupView(header: nil, footer: nil) {
                        choice("The public", value: "public")
                        SettingsDivider(inset: SettingsTheme.sideInset)
                        choice("A follower", value: "follower")
                    }
                    if loading {
                        ProgressView().padding(40)
                    } else if let preview {
                        profile(preview)
                    } else {
                        SettingsEmptyText(text: "Couldn't load this preview.")
                    }
                }
                .padding(.vertical, 16)
            }
        }
        .background(SettingsTheme.pageBackground)
        .navigationTitle("View profile as")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private var banner: some View {
        HStack {
            Text(audience == "public" ? "Viewing as the public" : "Viewing as a follower")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
            Spacer()
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 12)
        .background(SettingsTheme.accent)
    }

    private func choice(_ label: String, value: String) -> some View {
        Button {
            audience = value
            Task { await load() }
        } label: {
            SettingsStaticRow(title: label) {
                if audience == value {
                    Image(systemName: "checkmark")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(SettingsTheme.accent)
                }
            }
        }
        .buttonStyle(SettingsPressStyle())
        .accessibilityAddTraits(audience == value ? .isSelected : [])
    }

    @ViewBuilder private func profile(_ user: User) -> some View {
        SettingsGroupView(header: nil, footer: nil) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    UserAvatar(name: user.name, imageURL: user.avatar, size: 56)
                    VStack(alignment: .leading, spacing: 2) {
                        NameWithBadges(text: user.name, isVerified: user.isVerified,
                                       plan: user.subscriptionTier, nameFont: .system(17, .semibold),
                                       color: SettingsTheme.textPrimary, userType: user.type)
                        Text("@\(user.username)")
                            .font(.system(size: 14))
                            .foregroundStyle(SettingsTheme.textSecondary)
                    }
                    Spacer(minLength: 0)
                }
                if !user.bio.isEmpty {
                    Text(user.bio)
                        .font(.system(size: 15))
                        .foregroundStyle(SettingsTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text("\(user.followers) followers · \(user.following) following")
                    .font(.system(size: 14))
                    .foregroundStyle(SettingsTheme.textSecondary)
            }
            .padding(SettingsTheme.sideInset)
            .accessibilityElement(children: .combine)
        }
        SettingsGroupView(header: "What they can see", footer: nil) {
            SettingsStaticRow(title: "Drop ring") {
                SettingsValueText(text: (user.dropsRing ?? "none") == "none" ? "Hidden" : "Shown")
            }
            SettingsDivider(inset: SettingsTheme.sideInset)
            SettingsStaticRow(title: "Posts") {
                SettingsValueText(text: user.isLocked ? "Hidden" : "Visible")
            }
        }
    }

    private func load() async {
        loading = true
        defer { loading = false }
        preview = try? await HTTPClient.shared.request(
            Endpoint(path: "/users/me/profile",
                     method: .GET,
                     query: [URLQueryItem(name: "viewAs", value: audience)]),
            as: User.self
        )
    }
}
