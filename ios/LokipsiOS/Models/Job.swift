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
}

extension Job {
    /// Compact "Remote · San Francisco" header line.
    var locationLine: String {
        [mode?.rawValue.capitalized, location]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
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

/// Row in the publisher's "applications received" inbox.
struct JobApplicationRow: Codable, Identifiable, Hashable, Sendable {
    let applicantId: String
    var name: String
    var username: String
    var avatar: String?
    var status: JobApplicationStatus
    var isHot: Bool
    var coverNote: String?
    let appliedAt: Int64

    var id: String { applicantId }
}

struct JobApplicationListEnvelope: Decodable {
    let applications: [JobApplication]
}

struct JobApplicationRowListEnvelope: Decodable {
    let applications: [JobApplicationRow]
}

struct ApplyJobPayload: Encodable {
    var coverNote: String = ""
    var isHot: Bool = false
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
