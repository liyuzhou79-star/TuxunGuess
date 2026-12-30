# TuxunGuess R8 rules (manual pipeline, same route as Beta).
-dontobfuscate
# 0.10.73 emergency: device launch crash on the R8-optimized dex;
# local pipeline has no ART verification, so ship unoptimized first
# (shrink stays: -dontshrink fails on missing-class references the
# shrinker used to prune, proven in the first 0.10.73 build attempt).
-dontoptimize
-keep class com.tuxunguess.android.** { *; }
# WebView JS bridge: methods called from JS by name must survive.
-keepclassmembers class com.tuxunguess.android.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod
-dontwarn org.jetbrains.annotations.**
-dontwarn androidx.window.extensions.**
-dontwarn androidx.window.sidecar.**

# 0.10.78 manifest components are all com.tuxunguess (kept above);
# androidx FileProvider is no longer used at startup or anywhere.

# 0.10.81 device crash: ExceptionInInitializerError, Dispatchers.Main
# "Module with the Main dispatcher is missing". Root cause: the manual
# pipeline never copied META-INF/services from dependency jars into
# the APK, so ServiceLoader found no MainDispatcherFactory (and the
# jar's own consumer keep rules were never read: extract_pgconf only
# reads AARs). local-build.sh now merges META-INF/services; these
# keeps are the official kotlinx-coroutines-android consumer rules.
-keep class kotlinx.coroutines.android.AndroidDispatcherFactory { *; }
-keep class kotlinx.coroutines.android.AndroidExceptionPreHandler { *; }

# 0.10.83 device crash on 0.10.82: NoSuchMethodError
# LifecycleRetainedValuesStoreOwner.<init>() -- R8 shrank the class
# to PUBLIC ABSTRACT with no constructor and no members (verified in
# the 0.10.82 dex). It is instantiated reflectively through
# ViewModelProvider, so no direct <init> call roots it. The official
# consumer rule (-keepclassmembers class * extends ViewModel
# { <init>(); }, present via extract_pgconf) does not root the class
# itself, so in this pipeline the class was hollowed out anyway.
# Strong keeps: the class itself, plus every ViewModel subclass
# constructor (same reflective-instantiation family).
-keep class androidx.compose.ui.platform.LifecycleRetainedValuesStoreOwner { *; }
-keep class * extends androidx.lifecycle.ViewModel {
    <init>(...);
}
-keep class * extends androidx.lifecycle.AndroidViewModel {
    <init>(...);
}
