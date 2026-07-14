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
) {
    /** Compact "Remote · San Francisco" header line. */
    val locationLine: String
        get() = listOfNotNull(
            mode?.name?.lowercase()?.replaceFirstChar { it.uppercase() },
            location,
        )
            .filter { it.isNotEmpty() }
            .joinToString(" · ")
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

/** Row in the publisher's "applications received" inbox. */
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
) {
    val id: String get() = applicantId
}

@Serializable
data class JobApplicationListEnvelope(
    val applications: List<JobApplication>,
)

@Serializable
data class JobApplicationRowListEnvelope(
    val applications: List<JobApplicationRow>,
)

@Serializable
data class ApplyJobPayload(
    val coverNote: String = "",
    val isHot: Boolean = false,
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
