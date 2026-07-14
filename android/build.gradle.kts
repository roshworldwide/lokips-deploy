// Top-level build file. Plugins are declared here (apply false) so the version
// catalog resolves them once and the :app module applies what it needs.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.hilt) apply false
    // google-services is declared here so it's on the classpath, but the :app
    // module applies it CONDITIONALLY (only when google-services.json exists),
    // so the app builds and runs without Firebase configured.
    alias(libs.plugins.google.services) apply false
    alias(libs.plugins.roborazzi) apply false
}
