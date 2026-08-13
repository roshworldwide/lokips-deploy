import Foundation

/// Mirrors the job row returned by `backend/src/routes/jobs.routes.ts`.
/// `isHot` + `hotUntil` are managed via `POST /jobs/:id/promote` which
/// requires a hot-job credit.
struct Job: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let publisherId: String
    var title: String
    var company: String?
    var location: String?
    var mode: JobMode?
    var type: JobType?
    var salary: String?
    var experience: String?
    var description: String
    var skills: [String]
    var tags: [String]
    var isHot: Bool
    var hotUntil: Int64?
    var createdAt: Int64
    /// Whether the REQUESTING viewer already applied — server-computed from the
    /// bearer token on `GET /jobs`, `GET /jobs/:id` and `POST /jobs`. This is
    /// what gates the Apply affordance; without it the button stayed live on a
    /// job the user had already applied to and the second submit died on the
    /// server's duplicate guard (client 2026-08-11).
    var hasApplied: Bool = false
    /// The viewer's own application status when `hasApplied` — nil otherwise.
    var applicationStatus: JobApplicationStatus?

    enum CodingKeys: String, CodingKey {
        case id, publisherId, title, company, location, mode, type, salary
        case experience, description, skills, tags, isHot, hotUntil, createdAt
        case hasApplied, applicationStatus
    }
}

extension Job {
    /// Custom decode so the viewer-state fields (added later, and omitted for
    /// anonymous requests) fall back to "not applied" instead of failing the
    /// whole payload.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        publisherId = try c.decode(String.self, forKey: .publisherId)
        title = try c.decode(String.self, forKey: .title)
        company = try c.decodeIfPresent(String.self, forKey: .company)
        location = try c.decodeIfPresent(String.self, forKey: .location)
        mode = try c.decodeIfPresent(JobMode.self, forKey: .mode)
        type = try c.decodeIfPresent(JobType.self, forKey: .type)
        salary = try c.decodeIfPresent(String.self, forKey: .salary)
        experience = try c.decodeIfPresent(String.self, forKey: .experience)
        description = try c.decode(String.self, forKey: .description)
        skills = try c.decodeIfPresent([String].self, forKey: .skills) ?? []
        tags = try c.decodeIfPresent([String].self, forKey: .tags) ?? []
        isHot = try c.decodeIfPresent(Bool.self, forKey: .isHot) ?? false
        hotUntil = try c.decodeIfPresent(Int64.self, forKey: .hotUntil)
        createdAt = try c.decode(Int64.self, forKey: .createdAt)
        hasApplied = try c.decodeIfPresent(Bool.self, forKey: .hasApplied) ?? false
        applicationStatus = try c.decodeIfPresent(JobApplicationStatus.self, forKey: .applicationStatus)
    }

    /// Compact "Remote · San Francisco" header line.
    var locationLine: String {
        [mode?.rawValue.capitalized, location]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    /// Copy for the non-interactive applied state: "Applied", or
    /// "Applied · Shortlisted" once the publisher has actioned it. nil when the
    /// viewer hasn't applied (the Apply button shows instead).
    ///
    /// Its own switch rather than `status.label` on purpose: this string is
    /// APPLICANT-facing, so a rejection reads "Not selected" — "Rejected" is the
    /// publisher's word, not something to say back to the candidate in a button
    /// (mirrors Android `Job.appliedLabel` / web `appliedStateLabel()`).
    var appliedLabel: String? {
        guard hasApplied else { return nil }
        switch applicationStatus {
        case .shortlisted: return "Applied · Shortlisted"
        case .accepted: return "Applied · Accepted"
        case .rejected: return "Applied · Not selected"
        case .pending, nil: return "Applied"
        }
    }
}

extension JobApplicationStatus {
    /// Title-case display name ("Shortlisted"), PUBLISHER-facing — it labels the
    /// status pill on an incoming application. The applicant sees
    /// `Job.appliedLabel` (and ManageWorkView's own "⏳ Under Review" badge).
    var label: String {
        switch self {
        case .pending: return "Pending"
        case .shortlisted: return "Shortlisted"
        case .accepted: return "Accepted"
        case .rejected: return "Rejected"
        }
    }
}

struct JobListEnvelope: Decodable {
    let jobs: [Job]
}

struct JobEnvelope: Decodable {
    let job: Job
}

struct CreateJobPayload: Encodable {
    let title: String
    var company: String?
    var location: String?
    var mode: JobMode?
    var type: JobType?
    var salary: String?
    var experience: String?
    var description: String = ""
    var skills: [String] = []
    var tags: [String] = []
}

struct UpdateJobPayload: Encodable {
    var title: String?
    var company: String?
    var location: String?
    var mode: JobMode?
    var type: JobType?
    var salary: String?
    var experience: String?
    var description: String?
    var skills: [String]?
    var tags: [String]?
}

// MARK: - Applications

/// What a viewer sees when applying. The publisher's incoming list uses
/// `JobApplicationRow` (richer — includes applicant details).
struct JobApplication: Codable, Identifiable, Hashable, Sendable {
    let jobId: String
    var status: JobApplicationStatus
    var isHot: Bool
    let appliedAt: Int64

    var id: String { jobId }
}

/// Row in the publisher's "applications received" inbox. Carries the WHOLE
/// submitted form (migration 025 gave the answers columns) because the
/// publisher opens the row as the application itself — `JobApplicationDetailView`
/// renders every field below.
struct JobApplicationRow: Codable, Identifiable, Hashable, Sendable {
    let applicantId: String
    var name: String
    var username: String
    var avatar: String?
    var status: JobApplicationStatus
    var isHot: Bool
    var coverNote: String?
    let appliedAt: Int64
    // The submitted answers + applicant contact/profile details.
    var email: String?
    var phone: String?
    var currentRole: String?
    var experience: String?
    var expectedSalary: String?
    var noticePeriod: String?
    var whyInterested: String?
    var applicantTagline: String?
    var applicantLocation: String?

    var id: String { applicantId }
}

struct JobApplicationListEnvelope: Decodable {
    let applications: [JobApplication]
}

struct JobApplicationRowListEnvelope: Decodable {
    let applications: [JobApplicationRow]
}

/// `POST /jobs/:id/apply` body. Everything past `coverNote`/`isHot` used to be
/// collected by the apply form and thrown away; the backend persists all of it
/// now, and the publisher's application view reads it back. nil fields are
/// omitted (the schema is `.strict()`, but every extra key is optional).
struct ApplyJobPayload: Encodable {
    var coverNote: String = ""
    var isHot: Bool = false
    var phone: String?
    var currentRole: String?
    var experience: String?
    var expectedSalary: String?
    var noticePeriod: String?
    var whyInterested: String?
}

// MARK: - Job credits

/// Mirrors `/me/job-credits`. `hotJobs` is the count of hot-promote credits;
/// `hotApps` is hot-apply credits. Prices fixed server-side (paisa) — we
/// surface them so the credits screen can show the price tag.
struct JobCredits: Codable, Hashable, Sendable {
    let hotJobs: Int
    let hotApps: Int
    let prices: Prices

    struct Prices: Codable, Hashable, Sendable {
        let hotJob: Int   // paisa (₹499 = 49_900 in paisa, but backend stores ₹)
        let hotApp: Int
    }
}

struct BuyJobCreditsPayload: Encodable {
    let kind: JobCreditKind
    let quantity: Int
}
