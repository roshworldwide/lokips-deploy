package com.lokips.android.core.di

import com.lokips.android.BuildConfig
import com.lokips.android.core.network.AuthInterceptor
import com.lokips.android.core.network.MaintenanceInterceptor
import com.lokips.android.core.network.UnauthorizedInterceptor
import com.lokips.android.core.network.UpdateRequiredInterceptor
import com.lokips.android.data.remote.LokipsApi
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.util.concurrent.TimeUnit
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {

    /**
     * Header a Retrofit method can set to raise the READ timeout for just that
     * call, in seconds — e.g. `@Headers("X-Read-Timeout: 180")`. Stripped before
     * the request leaves the device.
     *
     * Exists for the endpoints that do real work before answering (the AI
     * resume parse holds the response open for the whole model call): under the
     * global 30s limit they died with "The connection timed out" while the
     * backend was still mid-parse and about to succeed.
     */
    const val READ_TIMEOUT_HEADER = "X-Read-Timeout"

    private fun perRequestTimeoutInterceptor() = okhttp3.Interceptor { chain ->
        val request = chain.request()
        val seconds = request.header(READ_TIMEOUT_HEADER)?.toIntOrNull()
        if (seconds == null) {
            chain.proceed(request)
        } else {
            chain.withReadTimeout(seconds, TimeUnit.SECONDS)
                .proceed(request.newBuilder().removeHeader(READ_TIMEOUT_HEADER).build())
        }
    }

    @Provides
    @Singleton
    fun provideOkHttpClient(
        authInterceptor: AuthInterceptor,
        unauthorizedInterceptor: UnauthorizedInterceptor,
        maintenanceInterceptor: MaintenanceInterceptor,
        updateRequiredInterceptor: UpdateRequiredInterceptor,
    ): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .addInterceptor(authInterceptor)
            .addInterceptor(unauthorizedInterceptor)
            .addInterceptor(maintenanceInterceptor)
            .addInterceptor(updateRequiredInterceptor)
            .addInterceptor(perRequestTimeoutInterceptor())
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)

        if (BuildConfig.DEBUG) {
            builder.addInterceptor(
                HttpLoggingInterceptor().apply { level = HttpLoggingInterceptor.Level.BASIC },
            )
        }
        return builder.build()
    }

    @Provides
    @Singleton
    fun provideRetrofit(client: OkHttpClient, json: Json): Retrofit {
        val contentType = "application/json".toMediaType()
        // Base URL must end with "/" so the relative @GET("auth/me") paths resolve
        // under /api/v1/ (rather than dropping it).
        val base = BuildConfig.API_BASE_URL.let { if (it.endsWith("/")) it else "$it/" }
        return Retrofit.Builder()
            .baseUrl(base)
            .client(client)
            .addConverterFactory(json.asConverterFactory(contentType))
            .build()
    }

    @Provides
    @Singleton
    fun provideLokipsApi(retrofit: Retrofit): LokipsApi = retrofit.create(LokipsApi::class.java)
}
