package com.lokips.android.core.di

import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.serialization.json.Json
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    /**
     * The one shared JSON codec. Mirrors the tolerances iOS relies on:
     * - ignoreUnknownKeys: backend may add fields the app doesn't model.
     * - coerceInputValues: unknown enum values fall back to a default (e.g.
     *   NotificationType.UNKNOWN) instead of throwing.
     * - explicitNulls = false: unset optional payload fields aren't sent (matches
     *   iOS optional-encoding for PATCH /users/me etc.).
     */
    @Provides
    @Singleton
    fun provideJson(): Json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        explicitNulls = false
        isLenient = true
    }

    /** App-lifetime scope for the singleton stores' polling loops + event collectors. */
    @Provides
    @Singleton
    @ApplicationScope
    fun provideApplicationScope(): CoroutineScope =
        CoroutineScope(SupervisorJob() + Dispatchers.Default)
}
