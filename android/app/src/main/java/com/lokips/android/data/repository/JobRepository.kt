package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.ApplyJobPayload
import com.lokips.android.data.model.BuyJobCreditsPayload
import com.lokips.android.data.model.CreateJobPayload
import com.lokips.android.data.model.Job
import com.lokips.android.data.model.JobApplication
import com.lokips.android.data.model.JobApplicationRow
import com.lokips.android.data.model.JobApplicationStatus
import com.lokips.android.data.model.JobCreditKind
import com.lokips.android.data.model.JobCredits
import com.lokips.android.data.model.JobMode
import com.lokips.android.data.model.JobType
import com.lokips.android.data.model.OrderResponse
import com.lokips.android.data.model.UpdateApplicationStatusBody
import com.lokips.android.data.model.UpdateJobPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/jobs/` + `/me/{applications,job-credits}` — port of iOS `JobService`. */
@Singleton
class JobRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    suspend fun list(
        query: String? = null,
        mode: JobMode? = null,
        type: JobType? = null,
        publisherId: String? = null,
        limit: Int = 50,
    ): List<Job> =
        apiCall(json) {
            api.listJobs(
                query = query?.takeIf { it.isNotEmpty() },
                mode = mode?.wire,
                type = type?.wire,
                publisherId = publisherId,
                limit = limit,
            ).jobs
        }

    suspend fun fetch(id: String): Job =
        apiCall(json) { api.fetchJob(id).job }

    suspend fun create(payload: CreateJobPayload): Job =
        apiCall(json) { api.createJob(payload).job }

    suspend fun update(id: String, payload: UpdateJobPayload): Job =
        apiCall(json) { api.updateJob(id, payload).job }

    /** Publisher changes an applicant's status. */
    suspend fun updateApplicationStatus(
        jobId: String,
        applicantId: String,
        status: JobApplicationStatus,
    ) {
        apiCall(json) {
            api.updateJobApplicationStatus(jobId, applicantId, UpdateApplicationStatusBody(status.wire))
        }
    }

    suspend fun delete(id: String) {
        apiCall(json) { api.deleteJob(id) }
    }

    /** Spend one `hot_jobs_remaining` credit to mark a job hot for 7 days. */
    suspend fun promote(id: String) {
        apiCall(json) { api.promoteJob(id) }
    }

    // Applications

    /**
     * Apply to a job. `isHot:true` in the payload uses one hot-app credit.
     * A second application throws [com.lokips.android.core.network.ApiError.Conflict]
     * ("You have already applied to this job.") — one application per job, for
     * good: there is no withdraw counterpart any more.
     */
    suspend fun apply(id: String, payload: ApplyJobPayload) {
        apiCall(json) { api.applyToJob(id, payload) }
    }

    /** Applications received on a job (publisher only). */
    suspend fun applications(jobId: String): List<JobApplicationRow> =
        apiCall(json) { api.jobApplications(jobId).applications }

    /** What the signed-in user has applied to. */
    suspend fun myApplications(): List<JobApplication> =
        apiCall(json) { api.myJobApplications().applications }

    // Credits

    suspend fun credits(): JobCredits =
        apiCall(json) { api.jobCredits() }

    /**
     * Creates the credit-purchase order. In dev it settles immediately; in prod
     * the caller drives the returned order through [PaymentsRepository].
     */
    suspend fun buyCredits(kind: JobCreditKind, quantity: Int): OrderResponse =
        apiCall(json) { api.buyJobCredits(BuyJobCreditsPayload(kind, quantity)) }
}

/**
 * Backend query/body values for the job enums. Mirror the iOS `.rawValue`s
 * (== the `@SerialName`s in EnumTypes.kt). Kept local so this repo doesn't bind
 * to a particular `@Serializable`-accessor on the shared enums.
 */
private val JobMode.wire: String
    get() = when (this) {
        JobMode.REMOTE -> "remote"
        JobMode.HYBRID -> "hybrid"
        JobMode.ONSITE -> "onsite"
    }

private val JobType.wire: String
    get() = when (this) {
        JobType.FULL_TIME -> "full_time"
        JobType.PART_TIME -> "part_time"
        JobType.CONTRACT -> "contract"
        JobType.INTERNSHIP -> "internship"
    }

private val JobApplicationStatus.wire: String
    get() = when (this) {
        JobApplicationStatus.PENDING -> "pending"
        JobApplicationStatus.SHORTLISTED -> "shortlisted"
        JobApplicationStatus.REJECTED -> "rejected"
        JobApplicationStatus.ACCEPTED -> "accepted"
    }
