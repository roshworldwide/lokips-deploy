import SwiftUI

/// Tabs, in the web app's order (`tabs` in App.tsx).
enum CVTab: String, CaseIterable {
    case experience, education, certifications, skills, projects, others
    var title: String { rawValue.capitalized }
}

struct CVExperience: Identifiable, Hashable {
    let id = UUID()
    var role: String
    var company: String
    var period: String        // "Aug 2026 – Present"
    var duration: String      // "1 yr 1 mo"
    var location: String
    var description: [String]
    var achievements: [String]
}

struct CVEducation: Identifiable, Hashable {
    let id = UUID()
    var institution: String
    var degree: String
    var years: String
    var location: String
    var grade: String
}

struct CVCertification: Identifiable, Hashable {
    let id = UUID()
    var name: String
    var issuer: String
    var year: String
}

struct CVLink: Hashable { let label: String; let url: String }

/// View model mapping Lokips API shapes into what the Corporate View page
/// renders — the native counterpart of `lokipsData.ts#fetchLokipsProfile`.
struct CVProfile {
    let name: String
    let handle: String
    let avatarURL: URL?
    let location: String
    let industry: String
    let role: String
    let company: String
    let isVerified: Bool
    let openToWork: Bool
    let isHiring: Bool
    let followers: Int
    let following: Int
    let topSkills: [String]
    let skills: [String]
    let experience: [CVExperience]
    let education: [CVEducation]
    let certifications: [CVCertification]
    let awards: [String]
    let website: String
    let linkedin: String
    let github: String
    let summary: String

    init(user: User, pro: ProfessionalData) {
        name = user.name
        handle = "@\(user.username)"
        avatarURL = URL(string: user.avatar ?? "")
        location = user.location ?? ""
        industry = pro.industry.isEmpty ? (user.industry ?? "") : pro.industry
        role = pro.currentRole.isEmpty ? (user.currentRole ?? "") : pro.currentRole
        company = pro.currentCompany.isEmpty ? (user.professionalCompany ?? "") : pro.currentCompany
        isVerified = user.isVerified
        openToWork = user.openToWork
        isHiring = user.isHiring
        followers = user.followers
        following = user.following
        let allSkills = pro.skills.isEmpty ? user.skills : pro.skills
        skills = allSkills
        topSkills = Array(allSkills.prefix(5))
        summary = pro.summary.isEmpty ? user.bio : pro.summary
        experience = pro.experiences.map {
            CVExperience(
                role: $0.title.isEmpty ? "Role" : $0.title,
                company: $0.company.isEmpty ? "Company" : $0.company,
                period: "\($0.startDate.isEmpty ? "—" : $0.startDate) – \($0.endDate.isEmpty ? "Present" : $0.endDate)",
                duration: CVProfile.humanDuration(start: $0.startDate, end: $0.endDate),
                location: $0.location,
                description: $0.description,
                achievements: $0.achievements
            )
        }
        education = pro.education.map {
            CVEducation(
                institution: $0.institution,
                degree: [$0.degree, $0.fieldOfStudy].filter { !$0.isEmpty }.joined(separator: ", "),
                years: [$0.startYear, $0.endYear].filter { !$0.isEmpty }.joined(separator: " – "),
                location: $0.location,
                grade: $0.grade
            )
        }
        certifications = pro.certifications.map {
            CVCertification(name: $0.name, issuer: $0.issuer, year: $0.year)
        }
        awards = pro.achievements
        website = pro.portfolioUrl.isEmpty ? (user.website ?? "") : pro.portfolioUrl
        linkedin = pro.linkedinUrl
        github = pro.githubUrl
    }

    var initial: String { String(name.prefix(1)).uppercased() }

    /// The header's "Currently Working" / "Hiring" line.
    var statusHeadline: String { isHiring ? "Hiring" : "Currently Working" }

    /// "Role @ Company", the web's exact separator.
    var roleLine: String {
        if role.isEmpty && company.isEmpty { return "" }
        if company.isEmpty { return role }
        if role.isEmpty { return company }
        return "\(role) @ \(company)"
    }

    var statusLabel: String? {
        if openToWork { return "OPEN TO WORK" }
        if isHiring { return "HIRING" }
        return nil
    }

    var statusBg: Color { isHiring ? Color(hex: 0x7C3AED) : Color(hex: 0x16A34A) }
    var ringColor: Color? { statusLabel == nil ? nil : statusBg }

    var links: [CVLink] {
        var out: [CVLink] = []
        if !website.isEmpty { out.append(.init(label: "Personal Website", url: website)) }
        if !linkedin.isEmpty { out.append(.init(label: "LinkedIn", url: linkedin)) }
        if !github.isEmpty { out.append(.init(label: "GitHub", url: github)) }
        return out
    }

    /// Total experience label for the Jaggu payload ("6+ years").
    var totalExperienceLabel: String {
        var months = 0
        for e in experience { months += CVProfile.months(in: e.duration) }
        let years = months / 12
        return years > 0 ? "\(years)+ years" : "\(months) months"
    }

    // MARK: - Duration

    /// "1 yr 1 mo" from two free-text dates. The professional document stores
    /// dates as typed strings ("2024", "Mar 2025", "2026-03"), so this parses
    /// leniently and returns "" when it cannot tell — the web hides the pill in
    /// that case rather than printing a wrong span.
    static func humanDuration(start: String, end: String) -> String {
        guard let from = parse(start) else { return "" }
        let to = end.trimmingCharacters(in: .whitespaces).isEmpty ? Date() : (parse(end) ?? Date())
        let comps = Calendar.current.dateComponents([.month], from: from, to: to)
        let months = max(comps.month ?? 0, 0)
        if months == 0 { return "<1 mo" }
        let y = months / 12, m = months % 12
        return [y > 0 ? "\(y) yr\(y > 1 ? "s" : "")" : "", m > 0 ? "\(m) mo\(m > 1 ? "s" : "")" : ""]
            .filter { !$0.isEmpty }.joined(separator: " ")
    }

    private static func months(in duration: String) -> Int {
        var total = 0
        let scanner = duration.lowercased()
        if let yr = firstNumber(in: scanner, before: "yr") { total += yr * 12 }
        if let mo = firstNumber(in: scanner, before: "mo") { total += mo }
        return total
    }

    private static func firstNumber(in text: String, before unit: String) -> Int? {
        guard let range = text.range(of: unit) else { return nil }
        let head = text[text.startIndex..<range.lowerBound]
        let digits = head.reversed().drop(while: { !$0.isNumber }).prefix(while: { $0.isNumber })
        return Int(String(digits.reversed()))
    }

    private static func parse(_ raw: String) -> Date? {
        let s = raw.trimmingCharacters(in: .whitespaces)
        guard !s.isEmpty else { return nil }
        for format in ["yyyy-MM-dd", "yyyy-MM", "MMM yyyy", "MMMM yyyy", "yyyy"] {
            let f = DateFormatter()
            f.locale = Locale(identifier: "en_US_POSIX")
            f.dateFormat = format
            if let d = f.date(from: s) { return d }
        }
        return nil
    }
}
