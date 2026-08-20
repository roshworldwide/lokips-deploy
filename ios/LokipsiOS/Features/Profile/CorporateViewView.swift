import SwiftUI

/// **Corporate View** — a person's structured professional profile, rendered
/// natively.
///
/// The web build ships this as a separate React app on
/// `corporateview.lokips.com/@{username}`, and `Profile.tsx` merely links out
/// to it (`ProfessionalDetailsDropdown`). Sending an iOS user to Safari for
/// their own CV is a poor trade, so this screen renders the same document in
/// the app and keeps the public link as a share affordance instead.
///
/// It composes exactly the two calls the web app makes — `GET /users/:username`
/// for identity and `GET /professional/:username` for the structured document
/// — and applies the same visibility rule: a locked profile or a blocking
/// owner yields "not available" rather than a half-populated page.
struct CorporateViewView: View {
    let username: String

    @Environment(\.openURL) private var openURL
    @State private var user: User?
    @State private var professional: ProfessionalData?
    @State private var isLoading = true
    @State private var failed = false
    @State private var copied = false

    private let users = UserService()
    private let service = ProfessionalService()

    /// Public URL of this profile — the same address the web app serves.
    private var shareURL: URL? {
        URL(string: "https://corporateview.lokips.com/@\(username)")
    }

    var body: some View {
        Group {
            if isLoading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if failed || user == nil {
                EmptyStateView(
                    systemImage: "person.crop.square",
                    title: "Profile not available",
                    message: "This Corporate View is private, or the account can't be reached.",
                    action: ("Try again", { Task { await load(force: true) } })
                )
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let user {
                content(user: user, pro: professional ?? ProfessionalData())
            }
        }
        .background(Color.lokipsBackground)
        .navigationTitle("Corporate View")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let shareURL {
                ToolbarItem(placement: .topBarTrailing) {
                    ShareLink(item: shareURL) { Image(systemName: "square.and.arrow.up") }
                }
            }
        }
        .task { await load() }
        .refreshable { await load(force: true) }
    }

    // MARK: - Content

    private func content(user: User, pro: ProfessionalData) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header(user: user, pro: pro)

                // Summary falls back to the profile bio, mirroring the web
                // app's "about" resolution, so the section is never an empty
                // card when only one of the two is filled in.
                let about = pro.summary.isEmpty ? user.bio : pro.summary
                if !about.isEmpty {
                    section("About") {
                        Text(about)
                            .font(LokipsFont.sans(15))
                            .foregroundStyle(.lokipsInk)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                if !pro.experiences.isEmpty {
                    section("Experience") {
                        VStack(alignment: .leading, spacing: 16) {
                            ForEach(Array(pro.experiences.enumerated()), id: \.offset) { _, exp in
                                experienceRow(exp)
                            }
                        }
                    }
                }

                if !pro.education.isEmpty {
                    section("Education") {
                        VStack(alignment: .leading, spacing: 14) {
                            ForEach(Array(pro.education.enumerated()), id: \.offset) { _, ed in
                                educationRow(ed)
                            }
                        }
                    }
                }

                let skills = pro.skills.isEmpty ? user.skills : pro.skills
                if !skills.isEmpty {
                    section("Skills") {
                        FlowLayout(spacing: 8) { ForEach(skills, id: \.self) { chip($0) } }
                    }
                }

                if !pro.certifications.isEmpty {
                    section("Certifications") {
                        VStack(alignment: .leading, spacing: 12) {
                            ForEach(Array(pro.certifications.enumerated()), id: \.offset) { _, c in
                                certificationRow(c)
                            }
                        }
                    }
                }

                if !pro.achievements.isEmpty {
                    section("Awards & Achievements") {
                        VStack(alignment: .leading, spacing: 8) {
                            ForEach(pro.achievements, id: \.self) { bullet($0) }
                        }
                    }
                }

                let links = professionalLinks(user: user, pro: pro)
                if !links.isEmpty {
                    section("Links") {
                        VStack(alignment: .leading, spacing: 10) {
                            ForEach(links, id: \.label) { linkRow($0) }
                        }
                    }
                }

                shareCard
            }
            .padding(20)
        }
    }

    // MARK: - Header

    private func header(user: User, pro: ProfessionalData) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 14) {
                CachedImage(url: URL(string: user.avatar ?? "")) { phase in
                    switch phase {
                    case .success(let image): image.resizable().scaledToFill()
                    default: avatarPlaceholder(user.name)
                    }
                }
                .frame(width: 76, height: 76)
                .clipShape(Circle())
                .overlay(Circle().stroke(Color.lokipsBorder, lineWidth: 1))

                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 6) {
                        Text(user.name)
                            .font(LokipsFont.sans(22, .bold))
                            .foregroundStyle(.lokipsInk)
                        if user.isVerified {
                            Image(systemName: "checkmark.seal.fill")
                                .font(.system(size: 15))
                                .foregroundStyle(Color.lokipsBlue)
                        }
                    }
                    Text("@\(user.username)")
                        .font(LokipsFont.sans(14))
                        .foregroundStyle(.lokipsMuted)

                    if user.openToWork || user.isHiring {
                        HStack(spacing: 6) {
                            if user.openToWork { pill("Open to Work", .lokipsSuccess) }
                            if user.isHiring { pill("Hiring", Color.purple) }
                        }
                        .padding(.top, 2)
                    }
                }
                Spacer(minLength: 0)
            }

            // Role line: the professional document wins over the thinner
            // profile fields, matching what the web page prints.
            let role = pro.currentRole.isEmpty ? (user.currentRole ?? "") : pro.currentRole
            let company = pro.currentCompany.isEmpty ? (user.professionalCompany ?? "") : pro.currentCompany
            if !role.isEmpty || !company.isEmpty {
                Text([role, company].filter { !$0.isEmpty }.joined(separator: " at "))
                    .font(LokipsFont.sans(16, .semibold))
                    .foregroundStyle(.lokipsInk)
            }

            FlowLayout(spacing: 10) {
                let industry = pro.industry.isEmpty ? (user.industry ?? "") : pro.industry
                if !industry.isEmpty { meta("🏢 " + industry) }
                if !pro.yearsOfExperience.isEmpty { meta("⏳ \(pro.yearsOfExperience)") }
                if let location = user.location, !location.isEmpty { meta("📍 " + location) }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    // MARK: - Rows

    private func experienceRow(_ exp: ProfessionalExperience) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(exp.title.isEmpty ? "Role" : exp.title)
                .font(LokipsFont.sans(16, .semibold))
                .foregroundStyle(.lokipsInk)
            Text(exp.company).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            let period = [exp.startDate, exp.endDate.isEmpty ? "Present" : exp.endDate]
                .filter { !$0.isEmpty }.joined(separator: " – ")
            let sub = [period, exp.location].filter { !$0.isEmpty }.joined(separator: " · ")
            if !sub.isEmpty {
                Text(sub).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
            if !exp.description.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(exp.description, id: \.self) { bullet($0) }
                }
                .padding(.top, 4)
            }
            if !exp.achievements.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(exp.achievements, id: \.self) { bullet($0) }
                }
                .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func educationRow(_ ed: ProfessionalEducation) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(ed.institution.isEmpty ? "Institution" : ed.institution)
                .font(LokipsFont.sans(16, .semibold))
                .foregroundStyle(.lokipsInk)
            let degree = [ed.degree, ed.fieldOfStudy].filter { !$0.isEmpty }.joined(separator: ", ")
            if !degree.isEmpty {
                Text(degree).font(LokipsFont.sans(14)).foregroundStyle(.lokipsInk)
            }
            let years = [ed.startYear, ed.endYear].filter { !$0.isEmpty }.joined(separator: " – ")
            let sub = [years, ed.location, ed.grade.isEmpty ? "" : "Grade: \(ed.grade)"]
                .filter { !$0.isEmpty }.joined(separator: " · ")
            if !sub.isEmpty {
                Text(sub).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func certificationRow(_ c: ProfessionalCertification) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(c.name.isEmpty ? "Certification" : c.name)
                .font(LokipsFont.sans(15, .semibold))
                .foregroundStyle(.lokipsInk)
            let sub = [c.issuer, c.year].filter { !$0.isEmpty }.joined(separator: " · ")
            if !sub.isEmpty {
                Text(sub).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private struct ProLink { let label: String; let url: String; let icon: String }

    private func professionalLinks(user: User, pro: ProfessionalData) -> [ProLink] {
        var out: [ProLink] = []
        let website = pro.portfolioUrl.isEmpty ? (user.website ?? "") : pro.portfolioUrl
        if !website.isEmpty { out.append(.init(label: "Personal Website", url: website, icon: "globe")) }
        if !pro.linkedinUrl.isEmpty { out.append(.init(label: "LinkedIn", url: pro.linkedinUrl, icon: "link")) }
        if !pro.githubUrl.isEmpty { out.append(.init(label: "GitHub", url: pro.githubUrl, icon: "chevron.left.forwardslash.chevron.right")) }
        return out
    }

    private func linkRow(_ link: ProLink) -> some View {
        Button {
            // Bare domains ("acme.com") are not valid URLs until schemed.
            let raw = link.url.hasPrefix("http") ? link.url : "https://\(link.url)"
            if let url = URL(string: raw) { openURL(url) }
        } label: {
            HStack(spacing: 8) {
                Image(systemName: link.icon).font(.system(size: 13))
                Text(link.label).font(LokipsFont.sans(15, .medium))
                Spacer(minLength: 0)
                Image(systemName: "arrow.up.right").font(.system(size: 12))
            }
            .foregroundStyle(Color.lokipsBlue)
        }
        .buttonStyle(.plain)
    }

    // MARK: - Share

    private var shareCard: some View {
        VStack(spacing: 10) {
            Text("Share this Corporate View")
                .font(LokipsFont.sans(14, .semibold))
                .foregroundStyle(.lokipsInk)
            if let shareURL {
                Text(shareURL.absoluteString)
                    .font(LokipsFont.sans(12))
                    .foregroundStyle(.lokipsMuted)
                    .lineLimit(1)
                    .truncationMode(.middle)
                Button {
                    UIPasteboard.general.string = shareURL.absoluteString
                    copied = true
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 1_600_000_000)
                        copied = false
                    }
                } label: {
                    Text(copied ? "Link copied" : "Copy link")
                        .font(LokipsFont.sans(14, .semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 18).padding(.vertical, 9)
                        .background(copied ? Color.lokipsSuccess : Color.lokipsBlue)
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    // MARK: - Building blocks

    private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title)
                .font(LokipsFont.sans(17, .bold))
                .foregroundStyle(.lokipsInk)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.lokipsSurface)
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.lokipsBorder, lineWidth: 1))
    }

    private func bullet(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Text("•").font(LokipsFont.sans(14)).foregroundStyle(.lokipsMuted)
            Text(text)
                .font(LokipsFont.sans(14))
                .foregroundStyle(.lokipsInk)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func chip(_ text: String) -> some View {
        Text(text)
            .font(LokipsFont.sans(13, .medium))
            .foregroundStyle(.lokipsInk)
            .padding(.horizontal, 10).padding(.vertical, 6)
            .background(Color.lokipsHover)
            .clipShape(Capsule())
    }

    private func pill(_ text: String, _ color: Color) -> some View {
        Text(text)
            .font(LokipsFont.sans(11, .semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(color.opacity(0.14))
            .clipShape(Capsule())
    }

    private func meta(_ text: String) -> some View {
        Text(text).font(LokipsFont.sans(13)).foregroundStyle(.lokipsMuted)
    }

    private func avatarPlaceholder(_ name: String) -> some View {
        ZStack {
            Color.lokipsHover
            Text(String(name.prefix(1)).uppercased())
                .font(LokipsFont.sans(28, .bold))
                .foregroundStyle(.lokipsMuted)
        }
    }

    // MARK: - Loading

    private func load(force: Bool = false) async {
        if !force && user != nil { return }
        isLoading = user == nil
        failed = false
        defer { isLoading = false }

        // Identity is required; the professional document is optional — a user
        // who has not filled it in still gets a valid, if sparse, page.
        do {
            let fetched = try await users.byUsername(username)
            guard !fetched.isLocked, !fetched.hasBlockedYou else {
                failed = true
                return
            }
            user = fetched
        } catch {
            failed = true
            return
        }
        professional = try? await service.byUsername(username).data
    }
}
