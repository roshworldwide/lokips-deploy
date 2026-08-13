package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * Mirrors the job row returned by `backend/src/routes/jobs.routes.ts`.
 * `isHot` + `hotUntil` are managed via `POST /jobs/:id/promote` which
 * requires a hot-job credit.
 */
@Serializable
data class Job(
    val id: String,
    val publisherId: String,
    val title: String,
    val company: String? = null,
    val location: String? = null,
    val mode: JobMode? = null,
    val type: JobType? = null,
    val salary: String? = null,
    val experience: String? = null,
    val description: String,
    val skills: List<String>,
    val tags: List<String>,
    val isHot: Boolean = false,
    val hotUntil: Long? = null,
    val createdAt: Long,
    /**
     * Viewer state baked into every job payload by the backend's `decorateJob`
     * (`GET /jobs`, `GET /jobs/:id`, `POST /jobs`) for the signed-in reader. The
     * clients used to guess, so Apply stayed enabled on a job the user had
     * already applied to and the second submit died server-side
     * (client 2026-08-11: "it's allowing user to apply multiple times").
     */
    val hasApplied: Boolean = false,
    /** `pending` | `shortlisted` | `accepted` | `rejected`, null when not applied. */
    val applicationStatus: JobApplicationStatus? = null,
) {
    /** Compact "Remote · San Francisco" header line. */
    val locationLine: String
        get() = listOfNotNull(
            mode?.name?.lowercase()?.replaceFirstChar { it.uppercase() },
            location,
        )
            .filter { it.isNotEmpty() }
            .joinToString(" · ")

    /** "Applied" / "Applied · Shortlisted" — the non-interactive replacement for Apply. */
    val appliedLabel: String
        get() = when (applicationStatus) {
            null, JobApplicationStatus.PENDING -> "Applied"
            JobApplicationStatus.SHORTLISTED -> "Applied · Shortlisted"
            JobApplicationStatus.ACCEPTED -> "Applied · Accepted"
            JobApplicationStatus.REJECTED -> "Applied · Not selected"
        }
}

@Serializable
data class JobListEnvelope(
    val jobs: List<Job>,
)

@Serializable
data class JobEnvelope(
    val job: Job,
)

@Serializable
data class CreateJobPayload(
    val title: String,
    val company: String? = null,
    val location: String? = null,
    val mode: JobMode? = null,
    val type: JobType? = null,
    val salary: String? = null,
    val experience: String? = null,
    val description: String = "",
    val skills: List<String> = emptyList(),
    val tags: List<String> = emptyList(),
)

@Serializable
data class UpdateJobPayload(
    val title: String? = null,
    val company: String? = null,
    val location: String? = null,
    val mode: JobMode? = null,
    val type: JobType? = null,
    val salary: String? = null,
    val experience: String? = null,
    val description: String? = null,
    val skills: List<String>? = null,
    val tags: List<String>? = null,
)

// MARK: - Applications

/**
 * What a viewer sees when applying. The publisher's incoming list uses
 * [JobApplicationRow] (richer — includes applicant details).
 */
@Serializable
data class JobApplication(
    val jobId: String,
    val status: JobApplicationStatus,
    val isHot: Boolean = false,
    val appliedAt: Long,
) {
    val id: String get() = jobId
}

/**
 * Row in the publisher's "applications received" inbox. Carries the WHOLE
 * submitted form: the publisher opens a row as the application itself
 * (client 2026-08-11), so every answer has to travel with it.
 */
@Serializable
data class JobApplicationRow(
    val applicantId: String,
    val name: String,
    val username: String,
    val avatar: String? = null,
    val status: JobApplicationStatus,
    val isHot: Boolean = false,
    val coverNote: String? = null,
    val appliedAt: Long,
    // The submitted answers + applicant contact/profile details.
    val email: String? = null,
    val phone: String? = null,
    val currentRole: String? = null,
    val experience: String? = null,
    val expectedSalary: String? = null,
    val noticePeriod: String? = null,
    val whyInterested: String? = null,
    val applicantTagline: String? = null,
    val applicantLocation: String? = null,
) {
    val id: String get() = applicantId

    /** Inbox-row preview: the cover letter, else the (required) "why interested". */
    val notePreview: String?
        get() = coverNote?.takeIf { it.isNotBlank() } ?: whyInterested?.takeIf { it.isNotBlank() }
}

@Serializable
data class JobApplicationListEnvelope(
    val applications: List<JobApplication>,
)

@Serializable
data class JobApplicationRowListEnvelope(
    val applications: List<JobApplicationRow>,
)

/**
 * The whole apply form. Everything past [coverNote]/[isHot] used to be collected
 * by [com.lokips.android.ui.feature.jobs.ApplyJobContent] and thrown away — the
 * backend now persists all of it and shows it to the publisher, so it is sent.
 * Nulls are omitted on the wire (the injected Json sets `explicitNulls = false`),
 * which is what the endpoint's `.optional()` fields require — an explicit
 * `"phone": null` would be rejected.
 */
@Serializable
data class ApplyJobPayload(
    val coverNote: String = "",
    val isHot: Boolean = false,
    val phone: String? = null,
    val currentRole: String? = null,
    val experience: String? = null,
    val expectedSalary: String? = null,
    val noticePeriod: String? = null,
    val whyInterested: String? = null,
)

// MARK: - Job credits

/**
 * Mirrors `/me/job-credits`. `hotJobs` is the count of hot-promote credits;
 * `hotApps` is hot-apply credits. Prices fixed server-side (paisa) — we
 * surface them so the credits screen can show the price tag.
 */
@Serializable
data class JobCredits(
    val hotJobs: Int,
    val hotApps: Int,
    val prices: Prices,
) {
    @Serializable
    data class Prices(
        val hotJob: Int,   // paisa (₹499 = 49_900 in paisa, but backend stores ₹)
        val hotApp: Int,
    )
}

@Serializable
data class BuyJobCreditsPayload(
    val kind: JobCreditKind,
    val quantity: Int,
)
