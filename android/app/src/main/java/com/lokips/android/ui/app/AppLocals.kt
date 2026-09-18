package com.lokips.android.ui.app

import androidx.compose.runtime.staticCompositionLocalOf
import com.lokips.android.data.model.User
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore

val LocalFeedStore = staticCompositionLocalOf<FeedStore> {
    error("LocalFeedStore not provided")
}

val LocalCurrentUser = staticCompositionLocalOf<User?> { null }

val LocalAccountBlockStore = staticCompositionLocalOf<AccountBlockStore> {
    error("LocalAccountBlockStore not provided")
}
