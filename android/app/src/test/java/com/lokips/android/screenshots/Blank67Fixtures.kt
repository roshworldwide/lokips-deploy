package com.lokips.android.screenshots

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalInspectionMode
import coil3.annotation.ExperimentalCoilApi
import coil3.asImage
import coil3.compose.AsyncImagePreviewHandler
import coil3.compose.LocalAsyncImagePreviewHandler
import com.lokips.android.core.common.ClipFrames
import com.lokips.android.data.model.ShareRecipient

/**
 * Stand-in media for the Blank 67 renders: a drawn 9:16 "clip frame" (seeded
 * into [ClipFrames], which is where the app takes a clip's still from) and a
 * drawn 4:5 "photo" served to Coil through its preview handler — so the
 * screenshots show media, overlays and box shapes rather than empty black.
 */
internal object Blank67Fixtures {
    const val CLIP_URL = "https://cdn.example/clips/sunset.mp4"
    const val PHOTO_URL = "https://cdn.example/photos/market.jpg"
    const val WIDE_URL = "https://cdn.example/photos/skyline.jpg"
    /** A clip from before `media_type` existed — a video only by its extension. */
    const val LEGACY_CLIP_URL = "https://cdn.example/clips/old.MOV"

    private fun scene(width: Int, height: Int, top: Int, bottom: Int, sun: Int): Bitmap {
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val sky = Paint().apply {
            shader = LinearGradient(0f, 0f, 0f, height.toFloat(), top, bottom, Shader.TileMode.CLAMP)
        }
        canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), sky)
        canvas.drawCircle(width * 0.5f, height * 0.42f, width * 0.16f, Paint().apply { color = sun; isAntiAlias = true })
        val ground = Paint().apply { color = 0xFF1B2838.toInt() }
        canvas.drawRect(0f, height * 0.72f, width.toFloat(), height.toFloat(), ground)
        return bmp
    }

    val clipFrame: Bitmap by lazy { scene(270, 480, 0xFFFF7E5F.toInt(), 0xFF6A3093.toInt(), 0xFFFFE29F.toInt()) }
    val photo: Bitmap by lazy { scene(400, 500, 0xFF4FACFE.toInt(), 0xFF00F2FE.toInt(), 0xFFFFF59D.toInt()) }
    val wide: Bitmap by lazy { scene(640, 360, 0xFF355C7D.toInt(), 0xFFC06C84.toInt(), 0xFFF8B195.toInt()) }

    fun seedFrames() {
        ClipFrames.put(CLIP_URL, clipFrame)
        ClipFrames.put(LEGACY_CLIP_URL, wide)
    }

    val people = listOf(
        ShareRecipient("r1", "Priya Menon", "priyam", isVerified = true, followsMe = true),
        ShareRecipient("r2", "Alex Johnson", "alexj", followsMe = true),
        ShareRecipient("r3", "Christy Flatley", "christy", isVerified = true, followsMe = true),
        ShareRecipient("r4", "Marcus Lee", "marcus"),
        ShareRecipient("r5", "Dana Whitfield", "danaw"),
        ShareRecipient("r6", "Omar Haddad", "omarh"),
        ShareRecipient("r7", "Lena Fischer", "lenaf"),
        ShareRecipient("r8", "Ravi Shankar", "ravis"),
    )

    /** Inspection mode (no ExoPlayer, no network) with the stand-in stills. */
    @OptIn(ExperimentalCoilApi::class)
    @Composable
    fun Media(content: @Composable () -> Unit) {
        seedFrames()
        val handler = AsyncImagePreviewHandler { request ->
            when (request.data) {
                PHOTO_URL -> photo.asImage()
                WIDE_URL -> wide.asImage()
                else -> null
            }
        }
        CompositionLocalProvider(
            LocalInspectionMode provides true,
            LocalAsyncImagePreviewHandler provides handler,
            content = content,
        )
    }
}
