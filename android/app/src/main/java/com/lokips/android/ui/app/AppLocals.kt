package com.lokips.android.ui.app

import androidx.compose.runtime.staticCompositionLocalOf
import com.lokips.android.data.model.Post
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

/**
 * Opens the in-app Send screen for a post with media — what every post card's
 * Share does (feed, post page, profile, search, saved, hashtag; Blank 67 B6 /
 * P-c). Provided by MainScaffold around its NavHost, so any card anywhere in
 * the shell gets it without threading a callback through each screen. Null
 * outside the shell (previews, screenshot tests), where Share keeps the
 * system sheet — as a text-only post always does.
 */
val LocalSendPost = staticCompositionLocalOf<((Post) -> Unit)?> { null }
