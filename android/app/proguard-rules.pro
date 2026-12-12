# The page calls the bridge by name from JavaScript, so its methods must survive
# shrinking even though nothing in the Java sources calls them.
-keepclassmembers class com.tonymalak.fitnesscoach.** {
    @android.webkit.JavascriptInterface <methods>;
}
