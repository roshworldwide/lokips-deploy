package com.lokips.android.data.repository

import com.lokips.android.core.network.apiCall
import com.lokips.android.data.model.Company
import com.lokips.android.data.model.CreateCompanyPayload
import com.lokips.android.data.model.UpdateCompanyPayload
import com.lokips.android.data.remote.LokipsApi
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

/** `/companies/` — port of iOS `CompanyService`. */
@Singleton
class CompanyRepository @Inject constructor(
    private val api: LokipsApi,
    private val json: Json,
) {
    /** Backend enforces unique name (409 Conflict → [com.lokips.android.core.network.ApiError.Conflict]). */
    suspend fun create(payload: CreateCompanyPayload): Company =
        apiCall(json) { api.createCompany(payload).company }

    /** Companies owned by the signed-in user (up to 200; no cursor in v1). */
    suspend fun mine(): List<Company> =
        apiCall(json) { api.myCompanies().companies }

    suspend fun fetch(id: String): Company =
        apiCall(json) { api.fetchCompany(id).company }

    /** Owner only. */
    suspend fun update(id: String, payload: UpdateCompanyPayload): Company =
        apiCall(json) { api.updateCompany(id, payload).company }
}
