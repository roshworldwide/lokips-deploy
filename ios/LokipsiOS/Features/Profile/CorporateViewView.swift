import SwiftUI

/// **Corporate View** — a person's structured professional profile, rendered
/// natively to match the standalone web app (`corporateview.lokips.com`)
/// rather than reinterpreting it in the Lokips app's own visual language.
///
/// Layout, spacing and colour are ported from `corporateview/src/App.tsx`:
/// a centred header card, the Jaggu AI ask panel, then a tab strip
/// (Experience · Education · Certifications · Skills · Projects · Others)
/// over card content, with experience cards drilling into a detail page.
/// Tokens live in `CV` — deliberately fixed hexes, because that page is
/// single-theme on the web.
///
/// Data comes from the same two calls the web app makes: `GET /users/:username`
/// for identity and `GET /professional/:username` for the document. A locked
/// profile or a blocking owner yields "not available" rather than a
/// half-populated page.
struct CorporateViewView: View {
    let username: String

    @Environment(\.openURL) private var openURL
    @State private var user: User?
    @State private var pro: ProfessionalData?
    @State private var isLoading = true
    @State private var failed = false
    @State private var tab: CVTab = .experience
    @State private var selectedExperience: CVExperience?
    @State private var showQR = false

    private let users = UserService()
    private let service = ProfessionalService()

    private var shareURL: URL? { URL(string: "https://corporateview.lokips.com/@\(username)") }

    var body: some View {
        ZStack {
            CV.page.ignoresSafeArea()
            if isLoading {
                ProgressView()
            } else if failed || user == nil {
                unavailable
            } else if let user {
                scroll(user: user, pro: pro ?? ProfessionalData())
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // Mirrors the web header: brand on the left, share on the right.
            ToolbarItem(placement: .principal) {
                HStack(spacing: 6) {
                    Image("LokipsLogo")
                        .resizable().scaledToFill()
                        .frame(width: 18, height: 18)
                        .clipShape(Circle())
                    Text("corporateview.lokips")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(CV.ink)
                }
            }
            if let shareURL {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showQR = true } label: {
                        Image(systemName: "qrcode").foregroundStyle(CV.ink)
                    }
                    .popover(isPresented: $showQR) {
                        CVQRPanel(name: user?.name ?? username,
                                  handle: "@\(username)",
                                  url: shareURL)
                            .presentationCompactAdaptation(.popover)
                    }
                }
            }
        }
        .toolbarBackground(CV.card, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task { await load() }
    }

    // MARK: - Shell

    private var unavailable: some View {
        VStack(spacing: 10) {
            Text("Profile not available")
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(CV.ink)
            Text("This Corporate View is private, or the account can't be reached.")
                .font(.system(size: 13))
                .foregroundStyle(CV.subtle)
                .multilineTextAlignment(.center)
            Button("Try again") { Task { await load(force: true) } }
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(CV.blue)
                .padding(.top, 4)
        }
        .padding(32)
    }

    @ViewBuilder
    private func scroll(user: User, pro: ProfessionalData) -> some View {
        let model = CVProfile(user: user, pro: pro)
        ScrollView {
            if let exp = selectedExperience {
                CVExperienceDetail(exp: exp, isCurrent: exp.id == model.experience.first?.id) {
                    withAnimation(.easeOut(duration: 0.2)) { selectedExperience = nil }
                }
                .padding(16)
            } else {
                VStack(spacing: 0) {
                    header(model)
                    CVJagguPanel(profile: model)
                        .padding(.top, 8)
                    tabStrip
                        .padding(.top, 32)
                    tabContent(model)
                        .padding(.top, 24)
                }
                .padding(16)
            }
        }
        .refreshable { await load(force: true) }
    }

    // MARK: - Header card

    private func header(_ p: CVProfile) -> some View {
        VStack(spacing: 0) {
            // Avatar (+ status ring), status pill, name, handle, location
            ZStack {
                Circle().fill(CV.avatarBg)
                if let url = p.avatarURL {
                    CachedImage(url: url) { phase in
                        if case .success(let image) = phase {
                            image.resizable().scaledToFill()
                        } else {
                            Text(p.initial)
                                .font(.system(size: 34, weight: .heavy))
                                .foregroundStyle(.white)
                        }
                    }
                } else {
                    Text(p.initial)
                        .font(.system(size: 34, weight: .heavy))
                        .foregroundStyle(.white)
                }
            }
            .frame(width: 88, height: 88)
            .clipShape(Circle())
            .overlay {
                if let ring = p.ringColor {
                    Circle().stroke(ring, lineWidth: 3).padding(-3)
                }
            }
            .shadow(color: .black.opacity(0.15), radius: 12, y: 4)

            if let status = p.statusLabel {
                Text(status)
                    .font(.system(size: 11, weight: .bold))
                    .tracking(0.3)
                    .foregroundStyle(.white)
                    .padding(.horizontal, 14).padding(.vertical, 4)
                    .background(p.statusBg)
                    .clipShape(Capsule())
                    .padding(.top, 10)
            }

            HStack(spacing: 6) {
                Text(p.name)
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(CV.ink)
                if p.isVerified {
                    Image(systemName: "checkmark.seal.fill")
                        .font(.system(size: 18))
                        .foregroundStyle(CV.verified)
                }
            }
            .padding(.top, 14)

            Text(p.handle)
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(CV.subtle)
                .padding(.top, 2)

            if !p.location.isEmpty {
                Text(p.location)
                    .font(.system(size: 12))
                    .foregroundStyle(CV.faint)
                    .padding(.top, 2)
            }

            // Current Status / Industry — stacked with a hairline between, the
            // web's mobile breakpoint (the desktop layout puts them side by side).
            VStack(spacing: 16) {
                VStack(spacing: 0) {
                    CV.statLabel("Current Status")
                    Text(p.statusHeadline)
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(CV.ink)
                        .padding(.top, 6)
                    if !p.roleLine.isEmpty {
                        Text(p.roleLine)
                            .font(.system(size: 12))
                            .foregroundStyle(CV.muted)
                            .multilineTextAlignment(.center)
                            .padding(.top, 4)
                    }
                }
                if !p.industry.isEmpty {
                    Rectangle().fill(CV.cardBorder).frame(width: 48, height: 1)
                    VStack(spacing: 0) {
                        CV.statLabel("Industry")
                        Text(p.industry)
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(CV.ink)
                            .padding(.top, 6)
                    }
                }
            }
            .padding(.top, 20)

            // Followers / Following
            HStack(spacing: 0) {
                stat(p.followers, "Followers")
                Rectangle().fill(CV.statBorder).frame(width: 1)
                stat(p.following, "Following")
            }
            .fixedSize(horizontal: true, vertical: true)
            .background(CV.statBg)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(CV.statBorder, lineWidth: 1))
            .padding(.top, 24)

            if !p.topSkills.isEmpty {
                FlowLayout(spacing: 6) {
                    ForEach(p.topSkills, id: \.self) { skill in
                        Text(skill)
                            .font(.system(size: 11, weight: .medium))
                            .foregroundStyle(CV.body)
                            .padding(.horizontal, 10).padding(.vertical, 3)
                            .background(CV.card)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(CV.chipBorder, lineWidth: 1))
                    }
                }
                .padding(.top, 14)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 16)
        .padding(.top, 24).padding(.bottom, 28)
        .background(CV.card)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(CV.cardBorder, lineWidth: 1))
    }

    private func stat(_ value: Int, _ label: String) -> some View {
        VStack(spacing: 3) {
            Text("\(value)")
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(CV.ink)
            Text(label)
                .font(.system(size: 11))
                .foregroundStyle(CV.faint)
        }
        .padding(.horizontal, 28).padding(.vertical, 10)
    }

    // MARK: - Tabs

    private var tabStrip: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 4) {
                    ForEach(CVTab.allCases, id: \.self) { t in
                        Button { withAnimation(.easeOut(duration: 0.2)) { tab = t } } label: {
                            Text(t.title)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(tab == t ? CV.ink : CV.faint)
                                .padding(.horizontal, 12).padding(.vertical, 10)
                                .overlay(alignment: .bottom) {
                                    Rectangle()
                                        .fill(tab == t ? CV.ink : .clear)
                                        .frame(height: 2)
                                }
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            Rectangle().fill(CV.divider).frame(height: 1)
        }
    }

    @ViewBuilder
    private func tabContent(_ p: CVProfile) -> some View {
        switch tab {
        case .experience:
            if p.experience.isEmpty { empty("No experience added yet.") } else {
                VStack(spacing: 16) {
                    ForEach(Array(p.experience.enumerated()), id: \.element.id) { i, e in
                        CVExperienceCard(exp: e, isCurrent: i == 0) {
                            withAnimation(.easeOut(duration: 0.2)) { selectedExperience = e }
                        }
                    }
                }
            }
        case .education:
            if p.education.isEmpty { empty("No education added yet.") } else {
                VStack(spacing: 16) { ForEach(p.education) { CVEducationCard(item: $0) } }
            }
        case .certifications:
            if p.certifications.isEmpty { empty("No certifications added yet.") } else {
                VStack(spacing: 16) { ForEach(p.certifications) { CVCertificationCard(item: $0) } }
            }
        case .skills:
            if p.skills.isEmpty { empty("No skills added yet.") } else {
                cvCard {
                    FlowLayout(spacing: 8) {
                        ForEach(p.skills, id: \.self) { s in
                            Text(s)
                                .font(.system(size: 13, weight: .medium))
                                .foregroundStyle(CV.body)
                                .padding(.horizontal, 14).padding(.vertical, 8)
                                .background(CV.statBg)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                .overlay(RoundedRectangle(cornerRadius: 10).stroke(CV.chipBorder, lineWidth: 1))
                        }
                    }
                }
            }
        case .projects:
            // The web reads `professional.projects`, a key this API has never
            // returned — the tab is empty there too. Kept for parity.
            empty("No projects added yet.")
        case .others:
            othersTab(p)
        }
    }

    @ViewBuilder
    private func othersTab(_ p: CVProfile) -> some View {
        if p.website.isEmpty && p.awards.isEmpty && p.linkedin.isEmpty && p.github.isEmpty {
            empty("Nothing else added yet.")
        } else {
            VStack(spacing: 16) {
                if !p.website.isEmpty || !p.linkedin.isEmpty || !p.github.isEmpty {
                    cvCard {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Personal Website")
                                .font(.system(size: 17, weight: .bold))
                                .foregroundStyle(CV.ink)
                            ForEach(p.links, id: \.label) { link in
                                Button {
                                    let raw = link.url.hasPrefix("http") ? link.url : "https://\(link.url)"
                                    if let u = URL(string: raw) { openURL(u) }
                                } label: {
                                    HStack(spacing: 8) {
                                        Text(link.label).font(.system(size: 14, weight: .medium))
                                        Spacer(minLength: 0)
                                        Image(systemName: "arrow.up.right").font(.system(size: 11))
                                    }
                                    .foregroundStyle(CV.blue)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                if !p.awards.isEmpty {
                    cvCard {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Awards & Achievements")
                                .font(.system(size: 17, weight: .bold))
                                .foregroundStyle(CV.ink)
                            ForEach(p.awards, id: \.self) { a in
                                HStack(alignment: .top, spacing: 8) {
                                    Text("•").foregroundStyle(CV.faint)
                                    Text(a)
                                        .font(.system(size: 14))
                                        .foregroundStyle(CV.body)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private func empty(_ text: String) -> some View {
        Text(text)
            .font(.system(size: 13))
            .foregroundStyle(CV.faint)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 40)
    }

    // MARK: - Loading

    private func load(force: Bool = false) async {
        if !force && user != nil { return }
        isLoading = user == nil
        failed = false
        defer { isLoading = false }
        do {
            let fetched = try await users.byUsername(username)
            guard !fetched.isLocked, !fetched.hasBlockedYou else { failed = true; return }
            user = fetched
        } catch {
            failed = true
            return
        }
        pro = try? await service.byUsername(username).data
    }
}

/// Shared container for the tab content cards — white, 24pt radius, the web's
/// 1.5px border and soft double shadow.
@ViewBuilder
func cvCard<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
    content()
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(CV.card)
        .clipShape(RoundedRectangle(cornerRadius: 24))
        .overlay(RoundedRectangle(cornerRadius: 24).stroke(CV.tileBorder, lineWidth: 1.5))
        .shadow(color: .black.opacity(0.06), radius: 6, y: 2)
}
