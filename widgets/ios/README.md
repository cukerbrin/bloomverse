# BLOOMVERSE iPhone companion · BV-W-04

A fixture-only iOS 17+ SwiftUI app and WidgetKit extension. The home-screen gallery includes small and medium sizes. Both targets use the bilingual catalog in `../shared/catalog.json`. The extension bundles the four companion portraits and room illustrations from `../shared/art`.

## Build on a Mac

Use Xcode 16 or later with an iOS simulator and XcodeGen. From this directory:

```sh
xcodegen generate
open BloomverseWidgets.xcodeproj
xcodebuild -list -project BloomverseWidgets.xcodeproj
xcrun simctl list devices booted
xcodebuild -project BloomverseWidgets.xcodeproj -scheme BloomverseHost \
  -destination 'platform=iOS Simulator,id=BOOTED_SIMULATOR_UDID' \
  test CODE_SIGNING_ALLOWED=NO
```

Select the **BloomverseHost** scheme and run it to register the embedded extension. Simulator tests cover pure models and do not exercise the App Group. If the simulator reports that widget storage is unavailable, build and run with matching entitlements in Xcode instead of disabling signing for this manual check. For an iPhone build, set both targets to the same Apple team in Signing & Capabilities, choose team-owned bundle IDs with the extension ID beneath the host ID, and override the shared `BLOOMVERSE_APP_GROUP` build setting with an App Group enabled for both identifiers. Confirm both signed entitlements contain the same resolved group before testing. The committed identifier is a placeholder for the local fixture build.

## Manual acceptance on simulator and iPhone

1. Open BLOOMVERSE, create two differently named setups for the same companion, then add two widgets from the iOS Home Screen gallery. Edit each widget and select its own setup. Cover both sizes and all four companions.
2. Tap a widget and verify the matching setup opens in the app. Turn off Hourly phrases for one setup. Check it goes quiet after WidgetKit redraws, the second instance keeps its phrase, and the quiet state survives reopening and device restart. Record how long the previous OS-rendered snapshot stayed on screen.
3. With Airplane Mode on, verify the current phrase and portrait remain visible and observe a change after the next hourly boundary with the host closed. Test the next day, after sleep, while altering the clock and time zone, with EN/RU, VoiceOver, larger text and Reduce Motion.
4. Remove the named setup or disable the App Group in a fixture build. Verify the next render shows the setup prompt. Re-enable phrases in a valid setup and confirm the sequence restarts.

The first generated timeline anchors a new setup. While enabled, the provider supplies a current entry and 24 hourly boundaries and requests replenishment at the 23rd boundary. Re-enabling starts a new generation and anchors it at the toggle. Select a distinct named setup per instance. If two instances select one setup, they share its switch and schedule. The provider preserves the highest slot it has observed. WidgetKit can display a previously generated entry without invoking the provider, so the app cannot observe every display or guarantee that a system snapshot disappears immediately after a toggle or clock change. The illustrations are static.

Widget taps open fixture settings. Real garden pairing, signed-in plant links, account revocation and expiry, App Group provisioning, native build, tests, rendering and device acceptance remain unverified or out of this fixture slice. No live API, account data, network client, notification permissions, or care actions are used.
