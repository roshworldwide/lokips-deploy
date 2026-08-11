package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/** Mirrors `decorateCompany(...)` from `backend/src/routes/companies.routes.ts`. */
@Serializable
data class Company(
    val id: String,
    val ownerId: String,
    val name: String,
    val industry: String? = null,
    val size: String? = null,
    val country: String? = null,
    val city: String? = null,
    val address: String? = null,
    val tagline: String? = null,
    val description: String,
    val website: String? = null,
    val avatar: String? = null,
    val banner: String? = null,
    val createdAt: Long,
)

@Serializable
data class CompanyEnvelope(
    val company: Company,
)

@Serializable
data class CreateCompanyPayload(
    val name: String,
    val industry: String? = null,
    val size: String? = null,
    val country: String? = null,
    val city: String? = null,
    val address: String? = null,
    val contactEmail: String? = null,
    val tagline: String? = null,
    val description: String = "",
    val website: String? = null,
    val avatar: String? = null,
    val banner: String? = null,
)

@Serializable
data class UpdateCompanyPayload(
    val name: String? = null,
    val industry: String? = null,
    val size: String? = null,
    val country: String? = null,
    val city: String? = null,
    val address: String? = null,
    val tagline: String? = null,
    val description: String? = null,
    val website: String? = null,
    val avatar: String? = null,
    val banner: String? = null,
)
