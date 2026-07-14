package com.lokips.android.core.di

import javax.inject.Qualifier

/**
 * App-lifetime [kotlinx.coroutines.CoroutineScope] for the singleton stores
 * (polling loops, the unauthorized-event collector). Provided in AppModule.
 */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class ApplicationScope
