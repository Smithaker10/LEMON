# Add project specific ProGuard rules here.
# Preserve Capacitor bridge, plugins, and WebView JS interfaces
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
    @com.getcapacitor.PluginMethod <methods>;
}
-keep class com.lemon.app.** { *; }
-dontwarn com.getcapacitor.**
-dontwarn org.apache.cordova.**
-dontwarn com.facebook.**
-keepattributes SourceFile,LineNumberTable
