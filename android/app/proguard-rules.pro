# ─── kotlinx.serialization ───────────────────────────────────────────────────
# Keep generated serializers so @Serializable models survive R8 minification.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.lokips.android.**$$serializer { *; }
-keepclassmembers class com.lokips.android.** {
    *** Companion;
}
-keepclasseswithmembers class com.lokips.android.** {
    kotlinx.serialization.KSerializer serializer(...);
}
# Enum @SerialName values (NotificationType, JobType, etc.) must survive.
-keepclassmembers enum com.lokips.android.** {
    <fields>;
    **[] $VALUES;
    public *;
}

# ─── Retrofit / OkHttp ───────────────────────────────────────────────────────
-keepattributes Signature, Exceptions, RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-keepclassmembers,allowshrinking,allowobfuscation interface * {
    @retrofit2.http.* <methods>;
}
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class retrofit2.Response
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation
-dontwarn org.codehaus.mojo.animal_sniffer.IgnoreJRERequirement
-dontwarn javax.annotation.**
-dontwarn okhttp3.**
-dontwarn okio.**

# ─── Coil ────────────────────────────────────────────────────────────────────
-dontwarn coil3.**

# ─── Firebase (guarded) ──────────────────────────────────────────────────────
-dontwarn com.google.firebase.**

# ─── Razorpay Checkout ───────────────────────────────────────────────────────
# Razorpay's published R8 rules, minus the ones already declared above
# (-keepattributes *Annotation*) and the ProGuard-only -optimizations directive,
# which R8 ignores.
#
# The SDK drives its sheet from a WebView and delivers the result by locating
# `onPayment*` on the host Activity reflectively, so both the SDK's own classes
# and MainActivity's callbacks have to survive minification — an obfuscated
# `onPaymentSuccess` means every payment silently reports nothing.
-keep class com.razorpay.** { *; }
-dontwarn com.razorpay.**
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclasseswithmembers class * {
    public void onPayment*(...);
}
