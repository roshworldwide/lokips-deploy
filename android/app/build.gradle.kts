import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
    alias(libs.plugins.roborazzi)
}

// Release signing is driven by a local, gitignored keystore.properties so the
// keystore path + passwords never touch version control. Without that file
// (e.g. a fresh checkout or CI without secrets) the release build stays
// unsigned rather than failing.
val keystorePropsFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply {
    if (keystorePropsFile.exists()) keystorePropsFile.inputStream().use { load(it) }
}

// versionCode lives here (not inline below) so `bundleRelease` can bump it
// without rewriting this build script. Keep the file committed — it's the
// counter of what has been uploaded to Play.
val versionPropsFile = file("version.properties")
val appVersionCode = Properties().apply {
    versionPropsFile.inputStream().use { load(it) }
}.getProperty("versionCode").trim().toInt()

android {
    namespace = "com.lokips.android"
    compileSdk = 36

    signingConfigs {
        if (keystorePropsFile.exists()) {
            create("release") {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    defaultConfig {
        applicationId = "com.lokips.app"
        minSdk = 24
        targetSdk = 36
        versionCode = appVersionCode
        versionName = "2.0.31"
        // Linked sign-ins (Settings): the WEB OAuth client id Google ID tokens are minted for; empty hides Connect Google.
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"${project.findProperty("GOOGLE_WEB_CLIENT_ID") ?: ""}\"")

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables { useSupportLibrary = true }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
            // Android emulator's alias for the host's localhost:4000.
            buildConfigField("String", "API_BASE_URL", "\"http://10.0.2.2:4000/api/v1\"")
            // Razorpay checkout is wired end-to-end (see core/payments). Against a
            // backend with PAYMENTS_ENABLED=false the order comes back already
            // `paid`, so the sheet is skipped and the flow still completes.
            buildConfigField("boolean", "PURCHASES_ENABLED", "true")
            // Drops (experimental): the Social bar's middle item. On by default,
            // like the backend's DROPS_ENABLED; false hides it.
            buildConfigField("boolean", "DROPS_ENABLED", "true")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            buildConfigField("String", "API_BASE_URL", "\"https://api.lokips.com/api/v1\"")
            buildConfigField("boolean", "PURCHASES_ENABLED", "true")
            // Drops ships on, as in debug. The backend's own DROPS_ENABLED
            // (default on) must be on too, or every load 404s into an empty screen.
            buildConfigField("boolean", "DROPS_ENABLED", "true")
            if (keystorePropsFile.exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // java.time / desugared APIs on minSdk 24.
        isCoreLibraryDesugaringEnabled = true
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    testOptions {
        unitTests {
            isReturnDefaultValues = true
            // Robolectric (Roborazzi screenshot tests) needs merged Android resources.
            isIncludeAndroidResources = true
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
    }
}

dependencies {
    // AndroidX core
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.core.splashscreen)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.security.crypto)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    // ProcessLifecycleOwner — "the app came back from the background" (feed reopen refresh)
    implementation(libs.androidx.lifecycle.process)
    implementation(libs.androidx.activity.compose)

    // Compose (BOM-managed versions)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    implementation(libs.androidx.navigation.compose)
    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)

    // DI
    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
    implementation(libs.androidx.hilt.navigation.compose)

    // Network / serialization / async
    implementation(libs.retrofit)
    implementation(libs.retrofit.serialization.converter)
    implementation(libs.okhttp)
    implementation(libs.okhttp.logging)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.datetime)

    // Images
    implementation(libs.coil.compose)
    implementation(libs.coil.network.okhttp)
    // Video first-frame posters (feed video cards)
    implementation(libs.coil.video)
    // Animated GIFs (the message GIF picker and the bubbles it sends)
    implementation(libs.coil.gif)

    // Passkeys (Settings > Passkeys): Credential Manager
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)

    // Video playback (Videos screen)
    implementation(libs.media3.exoplayer)
    implementation(libs.media3.ui)

    // In-app camera for chat (messages_composer_v2)
    implementation(libs.camerax.core)
    implementation(libs.camerax.camera2)
    implementation(libs.camerax.lifecycle)
    implementation(libs.camerax.video)
    implementation(libs.camerax.view)

    // Push (guarded — works only when google-services.json is present)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)

    // Payments — Razorpay native checkout (subscriptions + Work credits)
    implementation(libs.razorpay.checkout)

    // In-app updates — Play Core app-update (the launch prompt in core/update)
    implementation(libs.play.app.update)

    // Refer & User Fest: Play Integrity is the device check (C4), the install
    // referrer carries an invite code through a Play install (C3).
    implementation(libs.play.integrity)
    implementation(libs.install.referrer)

    // WorkManager — chat media uploads (work/MessageUploadWorker)
    implementation(libs.androidx.work.runtime.ktx)

    // Desugaring
    coreLibraryDesugaring(libs.desugar.jdk.libs)

    // Unit test
    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.turbine)
    testImplementation(libs.mockk)
    testImplementation(libs.okhttp.mockwebserver)
    // Screenshot tests (headless, no emulator)
    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.androidx.compose.ui.test.junit4)
    testImplementation(libs.robolectric)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)

    // Instrumented test
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.test.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
}

// Firebase is OPTIONAL for now: the google-services plugin hard-fails if applied
// without a google-services.json. Apply it only when the owner has dropped the
// file in (documented in PLAY_STORE_READINESS.md). The app guards FCM at runtime
// too, so it builds and runs fine without Firebase configured.
if (file("google-services.json").exists()) {
    pluginManager.apply("com.google.gms.google-services")
}

// Every `bundleRelease` leaves version.properties one ahead, so the next release
// bundle can never reuse a versionCode Play has already seen.
val bumpVersionCode = tasks.register("bumpVersionCode") {
    doLast {
        versionPropsFile.writeText("versionCode=${appVersionCode + 1}" + System.lineSeparator())
        logger.lifecycle("versionCode bumped: $appVersionCode -> ${appVersionCode + 1}")
    }
}
tasks.matching { it.name == "bundleRelease" }.configureEach { finalizedBy(bumpVersionCode) }
