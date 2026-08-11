import Foundation

/// Structured professional details — the data behind each user's Corporate
/// View page and the "Professional Details" section of Edit Profile. Mirrors
/// `backend/src/routes/professional.routes.ts` (`ProfessionalSchema`).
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
    var certifications: [ProfessionalCertification] = []
    var achievements: [String] = []
    var portfolioUrl: String = ""
    var linkedinUrl: String = ""
    var githubUrl: String = ""

    enum CodingKeys: String, CodingKey {
        case currentRole, currentCompany, industry, yearsOfExperience, summary
        case experiences, education, skills, certifications, achievements
        case portfolioUrl, linkedinUrl, githubUrl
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
        certifications = try c.decodeIfPresent([ProfessionalCertification].self, forKey: .certifications) ?? []
        achievements = try c.decodeIfPresent([String].self, forKey: .achievements) ?? []
        portfolioUrl = try c.decodeIfPresent(String.self, forKey: .portfolioUrl) ?? ""
        linkedinUrl = try c.decodeIfPresent(String.self, forKey: .linkedinUrl) ?? ""
        githubUrl = try c.decodeIfPresent(String.self, forKey: .githubUrl) ?? ""
    }
}

/// One work-experience entry.
struct ProfessionalExperience: Codable, Hashable, Sendable {
    var company: String = ""
    var title: String = ""
    var startDate: String = ""
    var endDate: String = ""
    var location: String = ""
    var description: [String] = []
    var achievements: [String] = []

    enum CodingKeys: String, CodingKey {
        case company, title, startDate, endDate, location, description, achievements
    }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        company = try c.decodeIfPresent(String.self, forKey: .company) ?? ""
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        startDate = try c.decodeIfPresent(String.self, forKey: .startDate) ?? ""
        endDate = try c.decodeIfPresent(String.self, forKey: .endDate) ?? ""
        location = try c.decodeIfPresent(String.self, forKey: .location) ?? ""
        description = try c.decodeIfPresent([String].self, forKey: .description) ?? []
        achievements = try c.decodeIfPresent([String].self, forKey: .achievements) ?? []
    }
}

/// One education entry.
struct ProfessionalEducation: Codable, Hashable, Sendable {
    var institution: String = ""
    var degree: String = ""
    var fieldOfStudy: String = ""
    var startYear: String = ""
    var endYear: String = ""
    var grade: String = ""
    var location: String = ""

    enum CodingKeys: String, CodingKey {
        case institution, degree, fieldOfStudy, startYear, endYear, grade, location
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
    }
}

/// One certification entry.
struct ProfessionalCertification: Codable, Hashable, Sendable {
    var name: String = ""
    var issuer: String = ""
    var year: String = ""

    enum CodingKeys: String, CodingKey { case name, issuer, year }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        issuer = try c.decodeIfPresent(String.self, forKey: .issuer) ?? ""
        year = try c.decodeIfPresent(String.self, forKey: .year) ?? ""
    }
}

// MARK: - Envelopes

/// `GET /professional/me`.
struct MyProfessionalResponse: Decodable {
    let data: ProfessionalData
    var resumeUrl: String?
    var resumeName: String?
    var parsedAt: Int64?
    var parsingAvailable: Bool = false

    enum CodingKeys: String, CodingKey {
        case data, resumeUrl, resumeName, parsedAt, parsingAvailable
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data) ?? ProfessionalData()
        resumeUrl = try c.decodeIfPresent(String.self, forKey: .resumeUrl)
        resumeName = try c.decodeIfPresent(String.self, forKey: .resumeName)
        parsedAt = try c.decodeIfPresent(Int64.self, forKey: .parsedAt)
        parsingAvailable = try c.decodeIfPresent(Bool.self, forKey: .parsingAvailable) ?? false
    }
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

/// `POST /professional/me/resume` (multipart PDF). The parsed data is
/// returned for REVIEW, not saved — an explicit PUT /me commits it.
struct ResumeUploadResponse: Decodable {
    var ok: Bool = true
    var resumeUrl: String?
    var resumeName: String?
    var parsed: Bool = false
    var data: ProfessionalData?
    var message: String?

    enum CodingKeys: String, CodingKey {
        case ok, resumeUrl, resumeName, parsed, data, message
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        resumeUrl = try c.decodeIfPresent(String.self, forKey: .resumeUrl)
        resumeName = try c.decodeIfPresent(String.self, forKey: .resumeName)
        parsed = try c.decodeIfPresent(Bool.self, forKey: .parsed) ?? false
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data)
        message = try c.decodeIfPresent(String.self, forKey: .message)
    }
}

/// `POST /professional/me/resume/reparse` → `{ ok, parsed, data|null, message }`.
struct ResumeReparseResponse: Decodable {
    var ok: Bool = true
    var parsed: Bool = false
    var data: ProfessionalData?
    var message: String?

    enum CodingKeys: String, CodingKey { case ok, parsed, data, message }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        parsed = try c.decodeIfPresent(Bool.self, forKey: .parsed) ?? false
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data)
        message = try c.decodeIfPresent(String.self, forKey: .message)
    }
}

/// `GET /professional/:username` — public read for Corporate View.
struct PublicProfessionalResponse: Decodable {
    let data: ProfessionalData
    var updatedAt: Int64?

    enum CodingKeys: String, CodingKey { case data, updatedAt }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        data = try c.decodeIfPresent(ProfessionalData.self, forKey: .data) ?? ProfessionalData()
        updatedAt = try c.decodeIfPresent(Int64.self, forKey: .updatedAt)
    }
}
