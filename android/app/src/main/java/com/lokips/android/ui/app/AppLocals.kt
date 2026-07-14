package com.lokips.android.ui.app

import androidx.compose.runtime.staticCompositionLocalOf
import com.lokips.android.data.model.User
import com.lokips.android.store.AccountBlockStore
import com.lokips.android.store.FeedStore

/**
 * Environment-style injection mirroring iOS `@Environment(\.feedStore)` /
 * `\.authStore.user`. Provided once around the signed-in tree so feed composables
 * (PostCard, PostActionsBar, detail, …) read the single-source-of-truth store and
 * the current user without threading them through every call.
 */
val LocalFeedStore = staticCompositionLocalOf<FeedStore> {
    error("LocalFeedStore not provided")
}

val LocalCurrentUser = staticCompositionLocalOf<User?> { null }

val LocalAccountBlockStore = staticCompositionLocalOf<AccountBlockStore> {
    error("LocalAccountBlockStore not provided")
}
