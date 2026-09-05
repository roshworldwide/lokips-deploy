import Foundation

struct JobService {
    let client: HTTPClient

    init(client: HTTPClient = .shared) {
        self.client = client
    }

    // MARK: - Listings

    /// GET /jobs?q=&mode=&type=&publisherId=&limit=
    func list(
        query: String? = nil,
        mode: JobMode? = nil,
        type: JobType? = nil,
        publisherId: String? = nil,
        limit: Int = 50
    ) async throws -> [Job] {
        var items: [URLQueryItem] = [.init(name: "limit", value: String(limit))]
        if let query, !query.isEmpty { items.append(.init(name: "q", value: query)) }
        if let mode { items.append(.init(name: "mode", value: mode.rawValue)) }
        if let type { items.append(.init(name: "type", value: type.rawValue)) }
        if let publisherId { items.append(.init(name: "publisherId", value: publisherId)) }
        // Authed on purpose: the route is `optionalUser`, and the token is what
        // makes the server stamp each row with the viewer's own `hasApplied` /
        // `applicationStatus`. Signed out it degrades to the anonymous payload.
        let env = try await client.request(
            Endpoint(path: "/jobs", method: .GET, query: items),
            as: JobListEnvelope.self
        )
        return env.jobs
    }

    /// Authed for the same reason as `list` — `hasApplied` gates the Apply button.
    func fetch(_ id: String) async throws -> Job {
        let env = try await client.request(
            Endpoint(path: "/jobs/\(id)", method: .GET),
            as: JobEnvelope.self
        )
        return env.job
    }

    func create(_ payload: CreateJobPayload) async throws -> Job {
        let env = try await client.request(
            Endpoint(path: "/jobs", method: .POST, body: payload),
            as: JobEnvelope.self
        )
        return env.job
    }

    func update(_ id: String, _ payload: UpdateJobPayload) async throws -> Job {
        let env = try await client.request(
            Endpoint(path: "/jobs/\(id)", method: .PATCH, body: payload),
            as: JobEnvelope.self
        )
        return env.job
    }

    /// Publisher changes an applicant's status (PATCH /jobs/:id/applications/:applicantId).
    func updateApplicationStatus(jobId: String, applicantId: String, status: JobApplicationStatus) async throws {
        struct Body: Encodable { let status: String }
        try await client.request(
            Endpoint(path: "/jobs/\(jobId)/applications/\(applicantId)", method: .PATCH, body: Body(status: status.rawValue))
        )
    }

    func delete(_ id: String) async throws {
        try await client.request(Endpoint(path: "/jobs/\(id)", method: .DELETE))
    }

    /// Spend one `hot_jobs_remaining` credit to mark a job hot for 7 days.
    func promote(_ id: String) async throws {
        try await client.request(Endpoint(path: "/jobs/\(id)/promote", method: .POST))
        // Promoting a job spends a hot-job credit. `amount` is credits, not
        // currency — the purchase of credits happens on the web.
        await Analytics.shared.track(.hotJobPurchased, ["amount": .int(1)])
    }

    // MARK: - Applications

    /// Apply to a job. `isHot: true` uses one `hot_apps_remaining` credit.
    /// Throws `APIError.conflict` ("You have already applied to this job.") on a
    /// second attempt — one application per person per job, permanently.
    ///
    /// There is deliberately no `withdraw`: `DELETE /jobs/:id/apply` always
    /// 409s now ("Applications cannot be withdrawn once submitted."), because
    /// withdraw-then-reapply was the loophole around the duplicate guard.
    func apply(_ id: String, _ payload: ApplyJobPayload) async throws {
        try await client.request(
            Endpoint(path: "/jobs/\(id)/apply", method: .POST, body: payload)
        )
        await Analytics.shared.track(.jobApplied, [
            "job_id": .string(id),
            "is_hot": .bool(payload.isHot),
        ])
        // A hot application spends one credit; the spec tracks that separately
        // from the application itself.
        if payload.isHot {
            await Analytics.shared.track(.hotApplicationPurchased, ["amount": .int(1)])
        }
    }

    /// Applications received on a job. Publisher only.
    func applications(forJob id: String) async throws -> [JobApplicationRow] {
        let env = try await client.request(
            Endpoint(path: "/jobs/\(id)/applications", method: .GET),
            as: JobApplicationRowListEnvelope.self
        )
        return env.applications
    }

    /// "My applications" — what the signed-in user has applied to.
    func myApplications() async throws -> [JobApplication] {
        let env = try await client.request(
            Endpoint(path: "/me/applications", method: .GET),
            as: JobApplicationListEnvelope.self
        )
        return env.applications
    }

    // MARK: - Credits

    func credits() async throws -> JobCredits {
        try await client.request(
            Endpoint(path: "/me/job-credits", method: .GET),
            as: JobCredits.self
        )
    }

    /// Creates the credit-purchase order. In dev it settles immediately; in
    /// prod the caller drives the returned order through `PaymentsService`.
    func buyCredits(kind: JobCreditKind, quantity: Int) async throws -> OrderResponse {
        try await client.request(
            Endpoint(
                path: "/me/job-credits/buy",
                method: .POST,
                body: BuyJobCreditsPayload(kind: kind, quantity: quantity)
            ),
            as: OrderResponse.self
        )
    }
}
