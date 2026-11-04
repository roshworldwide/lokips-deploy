package com.lokips.android.data.model

import kotlinx.serialization.Serializable

/**
 * One GIF from the message GIF picker (`GET /gifs/trending`, `/gifs/search`).
 * The backend proxies GIPHY so the key never ships in the app, and only ever
 * offers GIPHY's own media URLs: [url] is what a message stores and plays,
 * [previewUrl] is the smaller grid tile.
 */
@Serializable
data class Gif(
    val id: String,
    val title: String = "",
    val url: String,
    val width: Int = 0,
    val height: Int = 0,
    val previewUrl: String,
    val previewWidth: Int = 0,
    val previewHeight: Int = 0,
)

/** A page of GIFs; [nextOffset] is null on the last page. */
@Serializable
data class GifPage(val items: List<Gif> = emptyList(), val nextOffset: Int? = null)
