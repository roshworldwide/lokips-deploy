package com.lokips.android.core.common

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import com.lokips.android.store.DeviceSettings
import java.io.ByteArrayOutputStream
import kotlin.math.min

/** Decode → downscale to ≤[maxEdge]px long edge → JPEG (mirror of iOS uploadImage). Defaults follow the device's upload quality. */
object ImageUpload {
    fun resizeToJpegBytes(
        context: Context,
        uri: Uri,
        // Settings > Media and data > Upload quality: "High on Wi-Fi" is 4096 px at 90, on Wi-Fi only.
        maxEdge: Int = DeviceSettings.uploadMaxEdge(context),
        quality: Int = DeviceSettings.uploadJpegQuality(context),
    ): ByteArray? {
        val original = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } ?: return null
        val scale = min(1f, maxEdge.toFloat() / maxOf(original.width, original.height))
        val bitmap = if (scale < 1f) {
            Bitmap.createScaledBitmap(original, (original.width * scale).toInt(), (original.height * scale).toInt(), true)
        } else {
            original
        }
        return ByteArrayOutputStream().use { out ->
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
            out.toByteArray()
        }
    }
}
