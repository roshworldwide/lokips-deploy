import Foundation

/// Structured professional details — the data behind each user's Corporate
/// View page and the "Professional Details" section of Edit Profile. Mirrors
/// `backend/src/routes/professional.routes.ts` (`ProfessionalSchema`).
///
/// The backend schema is strict and `PUT /professional/me` REPLACES the whole
/// document: every key it accepts has to live here, or a save from iOS quietly
/// wipes whatever the web or Android client wrote into the fields we left out
/// (projects, languages, awards, the extra links…). Keep this field-for-field
/// with the Zod schema and Android's `Professional.kt`.
///
/// Every field decodes with a default: the backend merges `EMPTY_PROFESSIONAL`
/// server-side, but stored documents from older versions may omit keys.
struct ProfessionalData: Codable, Hashable, Sendable {
    var currentRole: String = ""
    var currentCompany: String = ""
    var industry: String = ""
    var yearsOfExperience: String = ""
    var summary: String = ""
    var experiences: [ProfessionalExperience] = []
    var education: [ProfessionalEducation] = []
    var skills: [String] = []
    var skillLevels: [ProfessionalSkillLevel] = []
    var certifications: [ProfessionalCertification] = []
    var projects: [ProfessionalProject] = []
    var languages: [ProfessionalLanguage] = []
    var awards: [ProfessionalAward] = []
    var achievements: [String] = []
    var portfolioUrl: String = ""
    var linkedinUrl: String = ""
    var githubUrl: String = ""
    var websiteUrl: String = ""
    var twitterUrl: String = ""
    var leetcodeUrl: String = ""
    var codeforcesUrl: String = ""
    var hackerrankUrl: String = ""
    var behanceUrl: String = ""
    var dribbbleUrl: String = ""

    enum CodingKeys: String, CodingKey {
        case currentRole, currentCompany, industry, yearsOfExperience, summary
        case experiences, education, skills, skillLevels, certifications
        case projects, languages, awards, achievements
        case portfolioUrl, linkedinUrl, githubUrl, websiteUrl, twitterUrl
        case leetcodeUrl, codeforcesUrl, hackerrankUrl, behanceUrl, dribbbleUrl
    }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        currentRole = try c.decodeIfPresent(String.self, forKey: .currentRole) ?? ""
        currentCompany = try c.decodeIfPresent(String.self, forKey: .currentCompany) ?? ""
        industry = try c.decodeIfPresent(String.self, forKey: .industry) ?? ""
        yearsOfExperience = try c.decodeIfPresent(String.self, forKey: .yearsOfExperience) ?? ""
        summary = try c.decodeIfPresent(String.self, forKey: .summary) ?? ""
        experiences = try c.decodeIfPresent([ProfessionalExperience].self, forKey: .experiences) ?? []
        education = try c.decodeIfPresent([ProfessionalEducation].self, forKey: .education) ?? []
        skills = try c.decodeIfPresent([String].self, forKey: .skills) ?? []
        skillLevels = try c.decodeIfPresent([ProfessionalSkillLevel].self, forKey: .skillLevels) ?? []
        certifications = try c.decodeIfPresent([ProfessionalCertification].self, forKey: .certifications) ?? []
        projects = try c.decodeIfPresent([ProfessionalProject].self, forKey: .projects) ?? []
        languages = try c.decodeIfPresent([ProfessionalLanguage].self, forKey: .languages) ?? []
        awards = try c.decodeIfPresent([ProfessionalAward].self, forKey: .awards) ?? []
        achievements = try c.decodeIfPresent([String].self, forKey: .achievements) ?? []
        portfolioUrl = try c.decodeIfPresent(String.self, forKey: .portfolioUrl) ?? ""
        linkedinUrl = try c.decodeIfPresent(String.self, forKey: .linkedinUrl) ?? ""
        githubUrl = try c.decodeIfPresent(String.self, forKey: .githubUrl) ?? ""
        websiteUrl = try c.decodeIfPresent(String.self, forKey: .websiteUrl) ?? ""
        twitterUrl = try c.decodeIfPresent(String.self, forKey: .twitterUrl) ?? ""
        leetcodeUrl = try c.decodeIfPresent(String.self, forKey: .leetcodeUrl) ?? ""
        codeforcesUrl = try c.decodeIfPresent(String.self, forKey: .codeforcesUrl) ?? ""
        hackerrankUrl = try c.decodeIfPresent(String.self, forKey: .hackerrankUrl) ?? ""
        behanceUrl = try c.decodeIfPresent(String.self, forKey: .behanceUrl) ?? ""
        dribbbleUrl = try c.decodeIfPresent(String.self, forKey: .dribbbleUrl) ?? ""
    }

    /// True when nothing has been filled in yet — the resume block opens
    /// expanded in that case (Android `initiallyExpanded`).
    var isEmpty: Bool {
        currentRole.isEmpty && currentCompany.isEmpty && industry.isEmpty
            && yearsOfExperience.isEmpty && summary.isEmpty
            && experiences.isEmpty && education.isEmpty && skills.isEmpty
            && certifications.isEmpty && projects.isEmpty && languages.isEmpty
            && awards.isEmpty && achievements.isEmpty
    }
}

/// One work-experience entry.
struct ProfessionalExperience: Codable, Hashable, Sendable, Identifiable {
    /// Stable row identity for SwiftUI.
    ///
    /// The editor's `ForEach`s keyed on `Array.indices`, so deleting a row left
    /// the removed row's bindings subscripting an index that no longer existed
    /// — `Fatal error: Index out of range`, reproduced by deleting a single
    /// Work Experience row. Identity has to belong to the element, not its
    /// position.
    ///
    /// Deliberately absent from `CodingKeys`: it is never encoded (the backend
    /// document schema is strict and would reject it) and never decoded, so a
    /// freshly-decoded row simply gets a new one.
    let id = UUID()

    var company: String = ""
    var title: String = ""
    var employmentType: String = ""
    var startDate: String = ""
    var endDate: String = ""
    var current: Bool = false
    var location: String = ""
    var description: [String] = []
    var achievements: [String] = []
    var technologies: [String] = []

    enum CodingKeys: String, CodingKey {
        case company, title, employmentType, startDate, endDate, current
        case location, description, achievements, technologies
    }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        company = try c.decodeIfPresent(String.self, forKey: .company) ?? ""
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        employmentType = try c.decodeIfPresent(String.self, forKey: .employmentType) ?? ""
        startDate = try c.decodeIfPresent(String.self, forKey: .startDate) ?? ""
        endDate = try c.decodeIfPresent(String.self, forKey: .endDate) ?? ""
        current = try c.decodeIfPresent(Bool.self, forKey: .current) ?? false
        location = try c.decodeIfPresent(String.self, forKey: .location) ?? ""
        description = try c.decodeIfPresent([String].self, forKey: .description) ?? []
        achievements = try c.decodeIfPresent([String].self, forKey: .achievements) ?? []
        technologies = try c.decodeIfPresent([String].self, forKey: .technologies) ?? []
    }
}

/// One education entry.
struct ProfessionalEducation: Codable, Hashable, Sendable, Identifiable {
    /// Stable row identity for SwiftUI.
    ///
    /// The editor's `ForEach`s keyed on `Array.indices`, so deleting a row left
    /// the removed row's bindings subscripting an index that no longer existed
    /// — `Fatal error: Index out of range`, reproduced by deleting a single
    /// Work Experience row. Identity has to belong to the element, not its
    /// position.
    ///
    /// Deliberately absent from `CodingKeys`: it is never encoded (the backend
    /// document schema is strict and would reject it) and never decoded, so a
    /// freshly-decoded row simply gets a new one.
    let id = UUID()

    var institution: String = ""
    var degree: String = ""
    var fieldOfStudy: String = ""
    var startYear: String = ""
    var endYear: String = ""
    var grade: String = ""
    var location: String = ""
    var description: String = ""

    enum CodingKeys: String, CodingKey {
        case institution, degree, fieldOfStudy, startYear, endYear, grade, location, description
    }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        institution = try c.decodeIfPresent(String.self, forKey: .institution) ?? ""
        degree = try c.decodeIfPresent(String.self, forKey: .degree) ?? ""
        fieldOfStudy = try c.decodeIfPresent(String.self, forKey: .fieldOfStudy) ?? ""
        startYear = try c.decodeIfPresent(String.self, forKey: .startYear) ?? ""
        endYear = try c.decodeIfPresent(String.self, forKey: .endYear) ?? ""
        grade = try c.decodeIfPresent(String.self, forKey: .grade) ?? ""
        location = try c.decodeIfPresent(String.self, forKey: .location) ?? ""
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
    }
}

/// One certification entry.
struct ProfessionalCertification: Codable, Hashable, Sendable, Identifiable {
    /// Stable row identity for SwiftUI.
    ///
    /// The editor's `ForEach`s keyed on `Array.indices`, so deleting a row left
    /// the removed row's bindings subscripting an index that no longer existed
    /// — `Fatal error: Index out of range`, reproduced by deleting a single
    /// Work Experience row. Identity has to belong to the element, not its
    /// position.
    ///
    /// Deliberately absent from `CodingKeys`: it is never encoded (the backend
    /// document schema is strict and would reject it) and never decoded, so a
    /// freshly-decoded row simply gets a new one.
    let id = UUID()

    var name: String = ""
    var issuer: String = ""
    var year: String = ""
    var credentialId: String = ""
    var credentialUrl: String = ""
    var expiryDate: String = ""
    var noExpiry: Bool = true

    enum CodingKeys: String, CodingKey {
        case name, issuer, year, credentialId, credentialUrl, expiryDate, noExpiry
    }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        issuer = try c.decodeIfPresent(String.self, forKey: .issuer) ?? ""
        year = try c.decodeIfPresent(String.self, forKey: .year) ?? ""
        credentialId = try c.decodeIfPresent(String.self, forKey: .credentialId) ?? ""
        credentialUrl = try c.decodeIfPresent(String.self, forKey: .credentialUrl) ?? ""
        expiryDate = try c.decodeIfPresent(String.self, forKey: .expiryDate) ?? ""
        noExpiry = try c.decodeIfPresent(Bool.self, forKey: .noExpiry) ?? true
    }
}

/// A skill with a proficiency. Written by the resume parser; the form edits the
/// plain `skills` list (Android parity), so this rides along untouched — which
/// is exactly why it has to be modelled: a save that dropped it would erase it.
struct ProfessionalSkillLevel: Codable, Hashable, Sendable, Identifiable {
    /// Stable row identity for SwiftUI.
    ///
    /// The editor's `ForEach`s keyed on `Array.indices`, so deleting a row left
    /// the removed row's bindings subscripting an index that no longer existed
    /// — `Fatal error: Index out of range`, reproduced by deleting a single
    /// Work Experience row. Identity has to belong to the element, not its
    /// position.
    ///
    /// Deliberately absent from `CodingKeys`: it is never encoded (the backend
    /// document schema is strict and would reject it) and never decoded, so a
    /// freshly-decoded row simply gets a new one.
    let id = UUID()

    /// The backend rejects an empty `skill` — blank entries are filtered out
    /// before the PUT, never sent.
    var skill: String = ""
    /// Beginner · Intermediate · Advanced · Expert (backend enum).
    var proficiency: String = "Intermediate"

    /// The values the backend accepts — anything else is a 400 on save.
    static let proficiencies = ["Beginner", "Intermediate", "Advanced", "Expert"]

    enum CodingKeys: String, CodingKey { case skill, proficiency }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        skill = try c.decodeIfPresent(String.self, forKey: .skill) ?? ""
        let raw = try c.decodeIfPresent(String.self, forKey: .proficiency) ?? "Intermediate"
        proficiency = Self.proficiencies.contains(raw) ? raw : "Intermediate"
    }
}

/// One portfolio project.
struct ProfessionalProject: Codable, Hashable, Sendable, Identifiable {
    /// Stable row identity for SwiftUI.
    ///
    /// The editor's `ForEach`s keyed on `Array.indices`, so deleting a row left
    /// the removed row's bindings subscripting an index that no longer existed
    /// — `Fatal error: Index out of range`, reproduced by deleting a single
    /// Work Experience row. Identity has to belong to the element, not its
    /// position.
    ///
    /// Deliberately absent from `CodingKeys`: it is never encoded (the backend
    /// document schema is strict and would reject it) and never decoded, so a
    /// freshly-decoded row simply gets a new one.
    let id = UUID()

    var title: String = ""
    var description: String = ""
    var technologies: [String] = []
    var githubUrl: String = ""
    var liveUrl: String = ""
    var imageUrl: String = ""
    var featured: Bool = false

    enum CodingKeys: String, CodingKey {
        case title, description, technologies, githubUrl, liveUrl, imageUrl, featured
    }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
        technologies = try c.decodeIfPresent([String].self, forKey: .technologies) ?? []
        githubUrl = try c.decodeIfPresent(String.self, forKey: .githubUrl) ?? ""
        liveUrl = try c.decodeIfPresent(String.self, forKey: .liveUrl) ?? ""
        imageUrl = try c.decodeIfPresent(String.self, forKey: .imageUrl) ?? ""
        featured = try c.decodeIfPresent(Bool.self, forKey: .featured) ?? false
    }
}

/// One spoken language.
struct ProfessionalLanguage: Codable, Hashable, Sendable, Identifiable {
    /// Stable row identity for SwiftUI.
    ///
    /// The editor's `ForEach`s keyed on `Array.indices`, so deleting a row left
    /// the removed row's bindings subscripting an index that no longer existed
    /// — `Fatal error: Index out of range`, reproduced by deleting a single
    /// Work Experience row. Identity has to belong to the element, not its
    /// position.
    ///
    /// Deliberately absent from `CodingKeys`: it is never encoded (the backend
    /// document schema is strict and would reject it) and never decoded, so a
    /// freshly-decoded row simply gets a new one.
    let id = UUID()

    var language: String = ""
    /// Native · Fluent · Professional · Intermediate · Beginner (backend enum).
    var proficiency: String = "Professional"

    /// The values the backend accepts — anything else is a 400 on save.
    static let proficiencies = ["Native", "Fluent", "Professional", "Intermediate", "Beginner"]

    enum CodingKeys: String, CodingKey { case language, proficiency }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        language = try c.decodeIfPresent(String.self, forKey: .language) ?? ""
        let raw = try c.decodeIfPresent(String.self, forKey: .proficiency) ?? "Professional"
        proficiency = Self.proficiencies.contains(raw) ? raw : "Professional"
    }
}

/// One award / honour.
struct ProfessionalAward: Codable, Hashable, Sendable, Identifiable {
    /// Stable row identity for SwiftUI.
    ///
    /// The editor's `ForEach`s keyed on `Array.indices`, so deleting a row left
    /// the removed row's bindings subscripting an index that no longer existed
    /// — `Fatal error: Index out of range`, reproduced by deleting a single
    /// Work Experience row. Identity has to belong to the element, not its
    /// position.
    ///
    /// Deliberately absent from `CodingKeys`: it is never encoded (the backend
    /// document schema is strict and would reject it) and never decoded, so a
    /// freshly-decoded row simply gets a new one.
    let id = UUID()

    var title: String = ""
    var organization: String = ""
    var year: String = ""
    var description: String = ""

    enum CodingKeys: String, CodingKey { case title, organization, year, description }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        organization = try c.decodeIfPresent(String.self, forKey: .organization) ?? ""
        year = try c.decodeIfPresent(String.self, forKey: .year) ?? ""
        description = try c.decodeIfPresent(String.self, forKey: .description) ?? ""
    }
}

// MARK: - Envelopes

/// `GET /professional/me`.
struct MyProfessionalResponse: Decodable {
    let data: ProfessionalData
    var resumeName: String?
    var parsedAt: Int64?
    var parsingAvailable: Bool = false
    /// Corporate View is live on the Lokips profile. Saving details does NOT
    /// set this — only the explicit switch does (Bapu, 12 Sep 2026).
    var published: Bool = false
    /// There is enough saved (resume, experience, education or skills) for
    /// publishing to be allowed at all.
    var canPublish: Bool = false

    enum CodingKeys: String, CodingKey {
        case data, resumeName, parsedAt, parsingAvailable, published, canPublish
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data) ?? ProfessionalData()
        resumeName = try c.decodeIfPresent(String.self, forKey: .resumeName)
        parsedAt = try c.decodeIfPresent(Int64.self, forKey: .parsedAt)
        parsingAvailable = try c.decodeIfPresent(Bool.self, forKey: .parsingAvailable) ?? false
        published = try c.decodeIfPresent(Bool.self, forKey: .published) ?? false
        canPublish = try c.decodeIfPresent(Bool.self, forKey: .canPublish) ?? false
    }
}

/// `PUT /professional/me/publish` → `{ ok, published }`.
struct PublishProfessionalResponse: Decodable {
    var ok: Bool = true
    var published: Bool = false

    enum CodingKeys: String, CodingKey { case ok, published }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        published = try c.decodeIfPresent(Bool.self, forKey: .published) ?? false
    }
}

/// Body for `PUT /professional/me/publish`.
struct PublishProfessionalBody: Encodable {
    let published: Bool
}

/// `PUT /professional/me` → `{ ok, data }`.
struct SaveProfessionalResponse: Decodable {
    var ok: Bool = true
    let data: ProfessionalData

    enum CodingKeys: String, CodingKey { case ok, data }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data) ?? ProfessionalData()
    }
}

/// `POST /professional/me/resume` — the file goes up (PDF, DOCX, text or an
/// image), the server extracts and AI-parses it, and the structured result
/// comes back FOR REVIEW. Nothing is saved: an explicit `PUT /me` commits it.
///
/// A file that couldn't be read is a 200 with `parsed: false` and a `message`
/// explaining why — not an error — so the form behind it stays usable by hand.
struct ResumeUploadResponse: Decodable {
    var ok: Bool = true
    var resumeName: String?
    var parsed: Bool = false
    var data: ProfessionalData?
    var message: String?

    enum CodingKeys: String, CodingKey { case ok, resumeName, parsed, data, message }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        resumeName = try c.decodeIfPresent(String.self, forKey: .resumeName)
        parsed = try c.decodeIfPresent(Bool.self, forKey: .parsed) ?? false
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data)
        message = try c.decodeIfPresent(String.self, forKey: .message)
    }
}

/// `GET /professional/:username` — public read for Corporate View.
struct PublicProfessionalResponse: Decodable {
    let data: ProfessionalData
    var updatedAt: Int64?
    /// True when the owner is private and the viewer doesn't follow them —
    /// `data` comes back empty rather than the request failing.
    var isLocked: Bool = false

    enum CodingKeys: String, CodingKey { case data, updatedAt, isLocked }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data) ?? ProfessionalData()
        updatedAt = try c.decodeIfPresent(Int64.self, forKey: .updatedAt)
        isLocked = try c.decodeIfPresent(Bool.self, forKey: .isLocked) ?? false
    }
}
