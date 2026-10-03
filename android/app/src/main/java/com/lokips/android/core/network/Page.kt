package com.lokips.android.core.network

/**
 * Cursor page — the domain shape repositories return for list endpoints, the
 * parallel of the iOS `(items:, nextCursor:)` tuples. The backend keys its list
 * envelopes per-resource (`{ posts, nextCursor }`, `{ replies, nextCursor }`, …);
 * each repository maps its `@Serializable` envelope down to this neutral type.
 *
 * [servedAt] is only set by the social feed: the server's clock when it built
 * the batch, which the "N new posts" check counts from.
 */
data class Page<T>(
    val items: List<T>,
    val nextCursor: String?,
    val servedAt: Long? = null,
) {
    val hasMore: Boolean get() = nextCursor != null
}
