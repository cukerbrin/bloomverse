# BLOOMVERSE Android home-screen widget

BLOOMVERSE companion app for Android 8.0 and up. BLOOMVERSE in the launcher’s widget picker opens the native configuration screen. Pick one of the eleven named companions and save. Resize the widget horizontally for the landscape layout. Open the BLOOMVERSE app to edit the configuration. Use the launcher to remove a widget. The app uses the OS language and falls back to English.

The Android project packages the shared demo catalog and artwork directly from `../shared/`. Demo mode works offline. The app uses native controls and inexact non-wakeup alarms without notifications. Tapping a demo plant opens local settings.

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



## Connect a garden plant

Add a demo widget through the Android launcher first. Open BLOOMVERSE settings for that widget and paste the HTTPS link issued by the garden. Select **Review link** and verify the displayed origin (including any port) before choosing **Connect**. The app sends the one-time code as a JSON body to that origin’s widget API. Settings show the origin and a manual **Refresh access** action. Tapping a linked plant opens its HTTPS profile in the browser. Only the profile ID appears in the route, and the browser uses its ordinary sign-in flow. The BLOOMVERSE app remains the settings entry point.

Each widget holds its own authorization. The app encrypts the local binding with AES-GCM and a key in Android Keystore. The app requests the protocol directly over HTTPS, without redirects or browser cookies. It uses the shared character artwork and fixture lines for the linked avatar. The projection stores the personality, while the fixture catalog supplies one set of lines per avatar. Muting stays specific to the same widget.

**Forget link** removes the local binding immediately and attempts server revocation. If the server is unavailable, revoke the authorization in the garden. Removing the widget in the launcher removes its local binding. Unlink in the garden to remove any remaining server authorization. The app shows a neutral frame when verification returns 401, 403, 404 or 410, or when a projection has gone seven days without successful verification. A successful manual refresh can renew an expired projection if the server still authorizes this device. Android may delay updating the launcher’s current snapshot. Revocation is remote and becomes visible locally on the next manual check or once the projection expires. This build performs no scheduled network requests.

From this directory run the link-rule tests with JDK 17:

```sh
javac -d build/link-test src/main/java/org/bloomverse/widget/Hourly.java src/main/java/org/bloomverse/widget/LinkRules.java tests/LinkRulesTest.java
java -cp build/link-test org.bloomverse.widget.LinkRulesTest
```

For device QA, use a local test server with an HTTPS certificate trusted by the test device. Exercise claim, manual refresh, timeout, redirect refusal, revocation, expiration, offline forget, two independent bindings, and the profile handoff. Check that a redirected target receives no request and that copied or logged URLs carry neither the claim code nor a device token.
