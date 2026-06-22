package com.lokips.android.core.di

import com.lokips.android.core.auth.EncryptedTokenStore
import com.lokips.android.core.auth.TokenStore
import com.lokips.android.core.common.AndroidHaptics
import com.lokips.android.core.common.Haptics
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
abstract class BindingsModule {

    /** Keeps the EncryptedSharedPreferences impl behind the [TokenStore] interface. */
    @Binds
    @Singleton
    abstract fun bindTokenStore(impl: EncryptedTokenStore): TokenStore

    @Binds
    @Singleton
    abstract fun bindHaptics(impl: AndroidHaptics): Haptics
}
