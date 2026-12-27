# Far Out for iPhone and iPad

Far Out opens to the night sky at 9 pm. Pinch to zoom, tap a star to hear it or open **Planets** to turn any of the eight globes. Open **Explore** to find a constellation, then select **Stars in…** to see its members. The sliders at the top open **Sky tools**.

- **Point at the sky** switches to the current time and uses the back of the device as a sight. Center a star or planet and tap **Identify & hear**. Tap **Done** to return to the 9 pm map. The view is approximate and magnetic interference can affect the heading. A device without a compatible compass can still explore by touch.
- **Save** keeps a favorite in Sky tools. Tap the name to revisit it or × to remove it. Sky tools also controls red night mode and haptics.
- **Your light** can create an image to share via the iOS share sheet. The card shows the estimated distance traveled and the number of stars reached in this catalog. That distance can give away the approximate age of the event. The input date and location are omitted.

## Build on a Mac

Download the **whole branch**. Keep the sky engine, data and tools next to this folder. Open `ios/FarOut.xcodeproj` in Xcode. Select the **FarOut** scheme and an iPhone or iPad simulator, then press Run. The deployment target is iOS 16. No package manager, local server, Apple account or network connection is needed for an installed simulator runtime.

Xcode runs `../tools/build_single_file.py` with `--ios` at build time. It combines the shared WebGL sky, local data, fonts and images with `controls.html` and `device.js`. Swift presents the resulting bundle resource in WKWebView, with Core Location, Core Motion, haptics and system sharing. The web app and its offline HTML export omit these controls. See the [sky map documentation](../README.md) for sources, accuracy and licenses.

## TestFlight

The [TestFlight setup guide](beta/TestFlight.md) covers Apple account setup, signing and release from Windows or a Mac. The [beta notes](beta/TestInformation.md) include the description, testing instructions and review notes. The unsigned device archive and the simulator app serve different purposes. Neither can be installed directly on an iPhone.

## Run on a device

In **FarOut → Signing & Capabilities**, select your own development team and enable automatic signing. The proposed identifier is `com.rskilpatrick.farout`. If your team needs another identifier, update both target configurations, the release checks, simulator script and documentation together. Select a paired device, enable Developer Mode if prompted and run the app. See [Apple’s device setup guide](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices). The project contains no signing credentials. For a [TestFlight beta](https://developer.apple.com/testflight/), use a registered app identifier, a distribution team and a matching App Store Connect record. Archive and validate a signed Release build in Xcode before uploading.

## Privacy

No camera, account, analytics or background location service is used. Far Out requests location only after an explicit action. The app rounds a single location fix to two decimal places. Live pointing uses it temporarily. A place chosen in the location picker, including **Use my location**, is remembered locally until replaced. Favorites, night mode and haptics are saved in the app’s settings file. Motion stops when you finish or the app enters the background. External credit links open separately when tapped.

## Verification

Run `python3 tests/test_ios.py` with Playwright and Chromium to exercise offline first-touch zoom, live mode with synthetic readings, permission denial, favorites and image sharing. This checks the JavaScript side of the bridge.

The branch workflow compiles an unsigned device Release build and a Debug simulator build. It runs `ios/simulator.py` on disposable simulators. Only a Debug simulator launched with `--check-sky` reports test results to the runner. The simulator archive runs on a compatible Mac simulator and cannot be installed on an iPhone. For a fresh launch on a booted simulator after extracting the artifact, use

```sh
ditto -x -k FarOut-Simulator.zip .
xcrun simctl install booted FarOut.app
xcrun simctl launch booted com.rskilpatrick.farout
```

Before distribution, test these on an iPhone and iPad.

1. Launch offline, pinch over the opening text before tapping and zoom back out. Rotate during exploration and while viewing a globe.
2. Decline location. Check that Done returns to the map and that choosing a city still works.
3. Allow access. Check the horizon and compass against known landmarks, in portrait and both landscape orientations. Identify a bright star, then background and reopen the app.
4. Save a constellation, star, galaxy and planet. Quit and reopen, revisit them, then remove one. Check red mode, sound, haptics and the native share sheet, including cancellation.
