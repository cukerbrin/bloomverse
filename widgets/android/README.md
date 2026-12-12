# BLOOMVERSE Android home-screen widget

Offline BV-W-03 prototype for Android 8.0 and up. BLOOMVERSE in the launcher’s widget picker opens the native configuration screen. Pick Fred, Bella, Spike, or Monti and save. Resize the widget horizontally for the landscape layout. Tap the plant or open the BLOOMVERSE app to edit the configuration. Use the launcher to remove a widget. The app uses the OS language and falls back to English.

The Android project packages the shared demo catalog and artwork directly from `../shared/`. It has no network access, WebView, account linking, profile link, notifications, permission to wake the device for updates, or exact alarm permission. Tapping the plant opens its local settings until garden linking exists.

## Build and test

Use JDK 17, Gradle 8.11.1, and Android SDK Platform 35 with Build Tools 35.0.0. Point `ANDROID_HOME` to the SDK or set `sdk.dir` in Android Studio’s local.properties. From this directory run:

```sh
gradle assembleDebug
adb install -r build/outputs/apk/debug/BloomverseWidget-debug.apk
javac -d build/hourly-test src/main/java/org/bloomverse/widget/Hourly.java tests/HourlyTest.java
java -cp build/hourly-test org.bloomverse.widget.HourlyTest
```

Configuration is keyed by Android widget ID. Phrases start at slot zero and advance by elapsed UTC hours. A single inexact, non-wakeup RTC alarm serves the next deadline for all phrase-enabled widgets. The widget renders the latest slot on resume of delivery, skipping any missed slots. Android may delay it during idle or battery saving. Muting redraws the portrait immediately and cancels the pending alarm when there are no other active instances. Enabling again starts from slot zero. A backward clock adjustment preserves the last displayed slot. The boot receiver reconstructs the schedule from local settings after reboot.

Verify with two instances of the same plant. Mute one, resize both, change locale and restart the device. Check that the unmuted widget eventually advances and the muted widget keeps its portrait. Turn on battery saver and airplane mode and repeat. Test the same cases in two launchers and record OS-managed delays. Removing the final enabled instance should cancel the alarm.
