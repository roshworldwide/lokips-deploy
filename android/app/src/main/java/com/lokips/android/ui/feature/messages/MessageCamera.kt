package com.lokips.android.ui.feature.messages

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.net.Uri
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.FlashOff
import androidx.compose.material.icons.outlined.FlashOn
import androidx.compose.material.icons.outlined.FlipCameraAndroid
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import coil3.compose.AsyncImage
import com.lokips.android.data.model.voiceClock
import com.lokips.android.ui.feature.drops.DropsDialog
import com.lokips.android.ui.feature.drops.SegmentVideo
import com.lokips.android.ui.feature.search.cssText
import com.lokips.android.ui.theme.LokipsTheme
import java.io.File
import androidx.camera.video.Recording as CameraRecording

/**
 * A5 / B1.3 (CameraX): a full-screen camera with no sheet in front. Tap the shutter for a
 * photo, hold it for video (starts after 300 ms, stops on release or at 60 s). Flash, flip,
 * pinch to zoom, a Photos button for the picker, and after the shot a preview with a caption.
 * The caller has CAMERA already. The canvas is black and the glyphs white, as over any
 * camera; the recording ring and the send circle are the app's tokens.
 *
 * Photos are saved by CameraX (EXIF orientation set, mirrored for the selfie camera) and
 * come out upright, 2160 px at most, JPEG 80, no metadata when [ConversationViewModel.sendMedia]
 * runs them through [messagePhotoJpeg]. Video: 720p (HD, or the nearest quality), 30 fps.
 */
@Composable
internal fun MessageCameraScreen(
    recipientFirstName: String,
    onSend: (file: File, isVideo: Boolean, caption: String) -> Unit,
    onOpenPhotos: () -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val colors = LokipsTheme.colors
    val executor = remember { ContextCompat.getMainExecutor(context) }
    val prefs = remember { context.getSharedPreferences("lokips_msgcam", android.content.Context.MODE_PRIVATE) }
    val dir = remember { File(context.cacheDir, "drops-camera").apply { mkdirs() } }

    var lens by remember { mutableIntStateOf(CameraSelector.LENS_FACING_BACK) }
    var flashOn by remember { mutableStateOf(false) }
    var captured by remember { mutableStateOf<CapturedMedia?>(null) }
    var caption by remember { mutableStateOf("") }
    var confirmDiscard by remember { mutableStateOf(false) }
    var seconds by remember { mutableIntStateOf(-1) } // -1: not recording
    var camera by remember { mutableStateOf<Camera?>(null) }
    var canVideo by remember { mutableStateOf(true) }
    var canFlip by remember { mutableStateOf(false) }
    var hinted by remember { mutableStateOf(prefs.getBoolean("captured", false)) }
    var askedAudio by remember { mutableStateOf(false) }
    var recording by remember { mutableStateOf<CameraRecording?>(null) }
    var sent by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }

    val previewView = remember {
        // COMPATIBLE = a TextureView: the camera sits in a dialog window, where a SurfaceView punches a hole.
        PreviewView(context).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            scaleType = PreviewView.ScaleType.FILL_CENTER
        }
    }
    val imageCapture = remember { ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build() }
    val recorder = remember {
        Recorder.Builder()
            .setQualitySelector(QualitySelector.from(Quality.HD, FallbackStrategy.lowerQualityOrHigherThan(Quality.HD)))
            .build()
    }
    val videoCapture = remember { VideoCapture.withOutput(recorder) }
    val audioPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }

    val previewing = captured != null
    DisposableEffect(lens, previewing) {
        var provider: ProcessCameraProvider? = null
        if (!previewing) {
            val future = ProcessCameraProvider.getInstance(context)
            future.addListener({
                val p = future.get()
                provider = p
                p.unbindAll()
                var selector = CameraSelector.Builder().requireLensFacing(lens).build()
                val other = if (lens == CameraSelector.LENS_FACING_BACK) CameraSelector.LENS_FACING_FRONT else CameraSelector.LENS_FACING_BACK
                val otherSelector = CameraSelector.Builder().requireLensFacing(other).build()
                if (!p.hasCamera(selector) && p.hasCamera(otherSelector)) {
                    // A phone with only one camera: use what there is (this re-runs the effect once).
                    lens = other
                    selector = otherSelector
                }
                canFlip = p.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA) && p.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)
                val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
                // Three use cases need a LIMITED-or-better camera; on a LEGACY one fall back to photo only.
                camera = runCatching { p.bindToLifecycle(lifecycleOwner, selector, preview, imageCapture, videoCapture) }
                    .recoverCatching {
                        canVideo = false
                        p.unbindAll()
                        p.bindToLifecycle(lifecycleOwner, selector, preview, imageCapture)
                    }
                    .getOrNull()
            }, executor)
        }
        onDispose { provider?.unbindAll() }
    }
    LaunchedEffect(flashOn) {
        imageCapture.flashMode = if (flashOn) ImageCapture.FLASH_MODE_ON else ImageCapture.FLASH_MODE_OFF
    }
    // Leaving without sending: the shot is not kept.
    DisposableEffect(Unit) {
        onDispose {
            recording?.stop()
            if (!sent) captured?.file?.delete()
        }
    }

    fun markCaptured() {
        hinted = true
        prefs.edit().putBoolean("captured", true).apply()
    }

    fun takePhoto() {
        val file = File(dir, "message-${System.currentTimeMillis()}.jpg")
        val metadata = ImageCapture.Metadata().apply { isReversedHorizontal = lens == CameraSelector.LENS_FACING_FRONT }
        val options = ImageCapture.OutputFileOptions.Builder(file).setMetadata(metadata).build()
        imageCapture.takePicture(options, executor, object : ImageCapture.OnImageSavedCallback {
            override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                captured = CapturedMedia(file, isVideo = false)
                markCaptured()
            }

            override fun onError(exception: ImageCaptureException) {
                file.delete()
                failed = true
            }
        })
    }

    @SuppressLint("MissingPermission")
    fun startVideo() {
        val file = File(dir, "message-${System.currentTimeMillis()}.mp4")
        val output = FileOutputOptions.Builder(file).setDurationLimitMillis(MessageLimits.CAMERA_VIDEO_MAX_SEC * 1000L).build()
        var pending = recorder.prepareRecording(context, output)
        // Sound only when RECORD_AUDIO is granted (B1.3); otherwise the clip is silent.
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            pending = pending.withAudioEnabled()
        }
        if (flashOn) camera?.cameraControl?.enableTorch(true)
        seconds = 0
        recording = pending.start(executor) { event ->
            when (event) {
                is VideoRecordEvent.Status -> seconds = (event.recordingStats.recordedDurationNanos / 1_000_000_000L).toInt()
                is VideoRecordEvent.Finalize -> {
                    camera?.cameraControl?.enableTorch(false)
                    recording = null
                    seconds = -1
                    // The 60 s limit ends the file cleanly, with this "error".
                    val ok = !event.hasError() || event.error == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED
                    if (ok && file.length() > 0) {
                        captured = CapturedMedia(file, isVideo = true)
                        markCaptured()
                    } else {
                        file.delete()
                    }
                }
                else -> Unit
            }
        }
    }

    fun retake() {
        captured?.file?.delete()
        captured = null
        caption = ""
    }

    // Back or a tap outside: out of the preview first, then the camera (B1.3).
    DropsDialog(onDismiss = { if (captured != null) confirmDiscard = true else onDismiss() }) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            val shot = captured
            if (shot == null) {
                // Pinch to zoom; the buttons below sit on top and take their own touches first.
                Box(
                    Modifier
                        .fillMaxSize()
                        .pointerInput(camera) {
                            detectTransformGestures { _, _, zoom, _ ->
                                val c = camera ?: return@detectTransformGestures
                                val state = c.cameraInfo.zoomState.value ?: return@detectTransformGestures
                                c.cameraControl.setZoomRatio((state.zoomRatio * zoom).coerceIn(state.minZoomRatio, state.maxZoomRatio))
                            }
                        },
                ) { AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize()) }
                Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        RoundGlyph(Icons.Outlined.Close, "Close", onClick = onDismiss)
                        Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                            if (seconds >= 0) {
                                val left = MessageLimits.CAMERA_VIDEO_MAX_SEC - seconds
                                Text(
                                    if (left <= 10) "$left" else voiceClock(seconds.toDouble()),
                                    style = cssText(if (left <= 10) 20 else 16, 24f, FontWeight.SemiBold),
                                    color = if (left <= 10) colors.error else Color.White,
                                )
                            }
                        }
                        RoundGlyph(
                            if (flashOn) Icons.Outlined.FlashOn else Icons.Outlined.FlashOff,
                            if (flashOn) "Flash on" else "Flash off",
                        ) { flashOn = !flashOn }
                    }
                    Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
                        if (!hinted) {
                            Text(
                                "Tap for photo, hold for video",
                                style = cssText(14, 18f),
                                color = Color.White,
                                modifier = Modifier.padding(bottom = 12.dp),
                            )
                        }
                    }
                    Row(Modifier.fillMaxWidth().padding(horizontal = 5.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            RoundGlyph(Icons.Outlined.PhotoLibrary, "Photos") { onOpenPhotos() }
                        }
                        Shutter(
                            progress = if (seconds < 0) 0f else seconds / MessageLimits.CAMERA_VIDEO_MAX_SEC.toFloat(),
                            recording = seconds >= 0,
                            modifier = Modifier.pointerInput(canVideo) {
                                awaitEachGesture {
                                    awaitFirstDown()
                                    // A tap is a photo; a hold past 300 ms is a video until the finger lifts.
                                    val up = withTimeoutOrNull(300) { waitForUpOrCancellation() }
                                    if (up != null) { takePhoto(); return@awaitEachGesture }
                                    val micGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                                        PackageManager.PERMISSION_GRANTED
                                    when {
                                        !canVideo -> { waitForUpOrCancellation(); takePhoto() }
                                        // The first hold asks for the mic (once); hold again to film.
                                        !micGranted && !askedAudio -> {
                                            askedAudio = true
                                            audioPermission.launch(Manifest.permission.RECORD_AUDIO)
                                            waitForUpOrCancellation()
                                        }
                                        else -> {
                                            startVideo()
                                            waitForUpOrCancellation()
                                            recording?.stop()
                                        }
                                    }
                                }
                            },
                        )
                        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                            if (canFlip) {
                                RoundGlyph(Icons.Outlined.FlipCameraAndroid, "Flip camera") {
                                    lens = if (lens == CameraSelector.LENS_FACING_BACK) CameraSelector.LENS_FACING_FRONT else CameraSelector.LENS_FACING_BACK
                                }
                            }
                        }
                    }
                }
            } else {
                // The review: the shot full screen (a video loops with sound), ✕ and Retake on top, caption and send below.
                if (shot.isVideo) {
                    SegmentVideo(
                        uri = Uri.fromFile(shot.file),
                        startMs = 0,
                        playing = true,
                        onReady = {},
                        onEnded = {},
                        loop = true,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    AsyncImage(model = shot.file, contentDescription = "Photo", contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize())
                }
                Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        RoundGlyph(Icons.Outlined.Close, "Discard") { confirmDiscard = true }
                        Box(Modifier.weight(1f))
                        Text(
                            "Retake",
                            style = cssText(16, 20f, FontWeight.SemiBold),
                            color = Color.White,
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(Color.Black.copy(alpha = 0.45f))
                                .clickable(role = Role.Button) { retake() }
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                        )
                    }
                    Box(Modifier.weight(1f))
                    CaptionBar(
                        caption = caption,
                        onCaption = { caption = it.take(MessageLimits.CAPTION_MAX) },
                        recipientFirstName = recipientFirstName,
                        onSend = {
                            sent = true
                            onSend(shot.file, shot.isVideo, caption.trim())
                        },
                    )
                }
            }
        }
        if (confirmDiscard) {
            AlertDialog(
                onDismissRequest = { confirmDiscard = false },
                containerColor = colors.surface,
                text = { Text(if (captured?.isVideo == true) "Discard video?" else "Discard photo?") },
                confirmButton = {
                    TextButton(onClick = { confirmDiscard = false; retake(); onDismiss() }) { Text("Discard", color = colors.error) }
                },
                dismissButton = { TextButton(onClick = { confirmDiscard = false }) { Text("Keep") } },
            )
        }
        if (failed) {
            AlertDialog(
                onDismissRequest = { failed = false },
                containerColor = colors.surface,
                text = { Text("Couldn't take the photo. Try again.") },
                confirmButton = { TextButton(onClick = { failed = false }) { Text("Not now") } },
            )
        }
    }
}

/** A shot waiting in the review. */
internal class CapturedMedia(val file: File, val isVideo: Boolean)

/** A 48 dp round tap target with a white outline glyph over the picture. */
@Composable
private fun RoundGlyph(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .size(48.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, tint = Color.White, modifier = Modifier.size(26.dp)) }
}

/** The shutter: a white ring and disc; while filming, a red ring fills around it over the 60 s. */
@Composable
private fun Shutter(progress: Float, recording: Boolean, modifier: Modifier) {
    val ring = LokipsTheme.colors.error
    Box(modifier.size(84.dp).semantics { contentDescription = "Shutter. Tap for photo, hold for video" }, contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val stroke = 5.dp.toPx()
            val inset = stroke / 2
            val arc = Size(size.width - stroke, size.height - stroke)
            drawArc(color = Color.White, startAngle = 0f, sweepAngle = 360f, useCenter = false, topLeft = Offset(inset, inset), size = arc, style = Stroke(stroke))
            if (recording) {
                drawArc(color = ring, startAngle = -90f, sweepAngle = 360f * progress.coerceIn(0f, 1f), useCenter = false, topLeft = Offset(inset, inset), size = arc, style = Stroke(stroke))
            }
        }
        Box(Modifier.size(if (recording) 40.dp else 66.dp).clip(CircleShape).background(if (recording) ring else Color.White))
    }
}
