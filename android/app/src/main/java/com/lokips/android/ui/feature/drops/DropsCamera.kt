package com.lokips.android.ui.feature.drops

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.FlashOff
import androidx.compose.material.icons.outlined.FlashOn
import androidx.compose.material.icons.outlined.FlipCameraAndroid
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.camera.video.Recording as CameraRecording

/** A shot waiting in the review. */
private class Shot(val file: File, val isVideo: Boolean)

/** Whether this phone has any camera at all; without one the composer leaves its Camera button out. */
internal fun hasCamera(context: Context): Boolean =
    context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)

/** Shots wait in the app cache (the `.drops` FileProvider shares it); the next camera open clears old ones. */
private const val SHOT_KEEP_MS = 24L * 60 * 60 * 1000

/**
 * The Drops composer's camera (CameraX), brought back after item 7 took the "Your media"
 * page and its camera tile away. Tap the shutter for a photo, hold it for a video
 * (starts after 300 ms, stops on release or at one 59 s drop segment). Flash, flip,
 * pinch to zoom; after the shot a review with **Retake** and **Use**. **Use** hands back a
 * `content://` Uri on the `.drops` FileProvider, which goes down the same path as a
 * system-picker pick (`DropComposer.add`), so MIME type, size and posting need nothing new.
 *
 * Drawn inline in the composer's dialog (no second window), so its Back handler must be
 * composed inside that dialog's content. The caller holds CAMERA already. RECORD_AUDIO is
 * asked on the first hold of the shutter (once); without it the clip is silent.
 *
 * Drops chrome is always dark: black canvas, white glyphs on the frosted dark circle, a
 * fixed red recording ring. Copied from `ui/feature/messages/MessageCamera.kt` rather than
 * shared: that file belongs to the chat and has a caption bar and a recipient built in.
 */
@Composable
internal fun DropCamera(onUse: (Uri) -> Unit, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val executor = remember { ContextCompat.getMainExecutor(context) }
    val prefs = remember { context.getSharedPreferences("lokips_dropcam", Context.MODE_PRIVATE) }
    val dir = remember { File(context.cacheDir, "drops-camera").apply { mkdirs() } }
    val clipSeconds = DropRules.VIDEO_CHUNK_SECONDS.toInt()

    var lens by remember { mutableIntStateOf(CameraSelector.LENS_FACING_BACK) }
    var flashOn by remember { mutableStateOf(false) }
    var captured by remember { mutableStateOf<Shot?>(null) }
    var confirmDiscard by remember { mutableStateOf(false) }
    var seconds by remember { mutableIntStateOf(-1) } // -1: not recording
    var camera by remember { mutableStateOf<Camera?>(null) }
    var canVideo by remember { mutableStateOf(true) }
    var canFlip by remember { mutableStateOf(false) }
    var hinted by remember { mutableStateOf(prefs.getBoolean("captured", false)) }
    var askedAudio by remember { mutableStateOf(false) }
    var recording by remember { mutableStateOf<CameraRecording?>(null) }
    var used by remember { mutableStateOf(false) }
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

    LaunchedEffect(Unit) {
        withContext(Dispatchers.IO) {
            val cutoff = System.currentTimeMillis() - SHOT_KEEP_MS
            dir.listFiles()?.forEach { if (it.name.startsWith("drop-") && it.lastModified() < cutoff) it.delete() }
        }
    }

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
    // Leaving without using the shot: it is not kept.
    DisposableEffect(Unit) {
        onDispose {
            recording?.stop()
            if (!used) captured?.file?.delete()
        }
    }

    fun markCaptured() {
        hinted = true
        prefs.edit().putBoolean("captured", true).apply()
    }

    fun takePhoto() {
        val file = File(dir, "drop-${System.currentTimeMillis()}.jpg")
        val metadata = ImageCapture.Metadata().apply { isReversedHorizontal = lens == CameraSelector.LENS_FACING_FRONT }
        val options = ImageCapture.OutputFileOptions.Builder(file).setMetadata(metadata).build()
        imageCapture.takePicture(options, executor, object : ImageCapture.OnImageSavedCallback {
            override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                captured = Shot(file, isVideo = false)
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
        val file = File(dir, "drop-${System.currentTimeMillis()}.mp4")
        val output = FileOutputOptions.Builder(file).setDurationLimitMillis(clipSeconds * 1000L).build()
        var pending = recorder.prepareRecording(context, output)
        // Sound only when RECORD_AUDIO is granted; otherwise the clip is silent.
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
                    // The length limit ends the file cleanly, with this "error".
                    val ok = !event.hasError() || event.error == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED
                    if (ok && file.length() > 0) {
                        captured = Shot(file, isVideo = true)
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
    }

    // Back: out of the review first (asking), then the camera.
    BackHandler(onBack = { if (captured != null) confirmDiscard = true else onDismiss() })

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        // The viewfinder stays composed under the review, so its view is never re-attached.
        // Pinch to zoom; the buttons above sit on top and take their own touches first.
        Box(
            Modifier
                .fillMaxSize()
                .pointerInput(camera) {
                    detectTransformGestures { _, _, zoom, _ ->
                        // The review sits over this layer and the camera is unbound then.
                        if (captured != null) return@detectTransformGestures
                        val c = camera ?: return@detectTransformGestures
                        val state = c.cameraInfo.zoomState.value ?: return@detectTransformGestures
                        c.cameraControl.setZoomRatio((state.zoomRatio * zoom).coerceIn(state.minZoomRatio, state.maxZoomRatio))
                    }
                },
        ) { AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize()) }

        val shot = captured
        if (shot == null) {
            Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    CameraGlyph(Icons.Filled.Close, "Close", onClick = onDismiss)
                    Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                        if (seconds >= 0) {
                            val left = clipSeconds - seconds
                            Text(
                                if (left <= 10) "$left" else clock(seconds),
                                color = if (left <= 10) DropSheetPalette.Danger else Color.White,
                                fontSize = if (left <= 10) 20.sp else 16.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                    CameraGlyph(
                        if (flashOn) Icons.Outlined.FlashOn else Icons.Outlined.FlashOff,
                        if (flashOn) "Flash on" else "Flash off",
                        onClick = { flashOn = !flashOn },
                    )
                }
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
                    if (!hinted) {
                        Text(
                            "Tap for photo, hold for video",
                            color = Color.White,
                            fontSize = 14.sp,
                            modifier = Modifier.padding(bottom = 12.dp),
                        )
                    }
                }
                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.weight(1f))
                    Shutter(
                        progress = if (seconds < 0) 0f else seconds / clipSeconds.toFloat(),
                        recording = seconds >= 0,
                        modifier = Modifier.pointerInput(canVideo) {
                            awaitEachGesture {
                                awaitFirstDown()
                                // A tap is a photo; a hold past 300 ms is a video until the finger lifts.
                                val up = withTimeoutOrNull(300) { waitForUpOrCancellation() }
                                if (up != null) {
                                    takePhoto()
                                    return@awaitEachGesture
                                }
                                val micGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                                    PackageManager.PERMISSION_GRANTED
                                when {
                                    !canVideo -> {
                                        waitForUpOrCancellation()
                                        takePhoto()
                                    }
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
                            CameraGlyph(Icons.Outlined.FlipCameraAndroid, "Flip camera") {
                                lens = if (lens == CameraSelector.LENS_FACING_BACK) CameraSelector.LENS_FACING_FRONT else CameraSelector.LENS_FACING_BACK
                            }
                        }
                    }
                }
            }
        } else {
            // The review: the shot full screen (a video loops, with sound), Discard and Retake on top, Use below.
            Box(Modifier.fillMaxSize().background(Color.Black)) {
                val shotUri = Uri.fromFile(shot.file)
                if (shot.isVideo) {
                    SegmentVideo(
                        uri = shotUri,
                        startMs = 0,
                        playing = true,
                        onReady = {},
                        onEnded = {},
                        modifier = Modifier.fillMaxSize(),
                        loop = true,
                    )
                } else {
                    DropPhoto(shotUri, contentDescription = "Photo", modifier = Modifier.fillMaxSize())
                }
                Column(
                    Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        CameraGlyph(Icons.Filled.Close, "Discard", onClick = { confirmDiscard = true })
                        Box(Modifier.weight(1f))
                        Text(
                            "Retake",
                            color = Color.White,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .padding(end = 8.dp)
                                .frostedDark(CircleShape)
                                .clickable(role = Role.Button) { retake() }
                                .padding(horizontal = 16.dp, vertical = 10.dp)
                                .testTag("drops.camera.retake"),
                        )
                    }
                    Box(Modifier.weight(1f))
                    BlueButton(
                        text = if (shot.isVideo) "Use video" else "Use photo",
                        icon = null,
                        modifier = Modifier
                            .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 8.dp)
                            .widthIn(max = 320.dp)
                            .fillMaxWidth()
                            .testTag("drops.camera.use"),
                        onClick = {
                            used = true
                            onUse(FileProvider.getUriForFile(context, "${context.packageName}.drops", shot.file))
                        },
                    )
                }
            }
        }
    }

    if (confirmDiscard) {
        AlertDialog(
            onDismissRequest = { confirmDiscard = false },
            text = { Text(if (captured?.isVideo == true) "Discard video?" else "Discard photo?") },
            confirmButton = {
                TextButton(onClick = {
                    confirmDiscard = false
                    retake()
                    onDismiss()
                }) { Text("Discard", color = DropSheetPalette.Danger) }
            },
            dismissButton = { TextButton(onClick = { confirmDiscard = false }) { Text("Keep") } },
        )
    }
    if (failed) {
        AlertDialog(
            onDismissRequest = { failed = false },
            text = { Text("Couldn't take the photo. Try again.") },
            confirmButton = { TextButton(onClick = { failed = false }) { Text("Not now") } },
        )
    }
}

/** "0:07". */
private fun clock(seconds: Int): String = "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"

/** A 48 dp tap target holding a 44 dp frosted dark circle with a white outline glyph, readable over any camera picture. */
@Composable
private fun CameraGlyph(icon: ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .size(48.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(44.dp).frostedDark(CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(22.dp))
        }
    }
}

/** The shutter: a white ring and disc; while filming, a red ring fills around it over the clip. */
@Composable
private fun Shutter(progress: Float, recording: Boolean, modifier: Modifier) {
    val ring = DropSheetPalette.Danger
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
