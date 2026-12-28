# Far Out on TestFlight

## First build

Use the existing **Far Out – Explore the Sky** iOS record (English U.S., SKU `FAROUT-IOS-001`, bundle ID `com.rskilpatrick.farout`). The device name stays **Far Out**. Check TestFlight and the repository tags for the next unused build number before uploading.

The [beta copy](TestInformation.md) is ready to paste into App Store Connect. Supply the team's actual feedback email privately in App Store Connect. No app login is required. Start with an internal tester group. For an external beta, complete the extra review contact fields and submit for TestFlight review separately.

## One-time Apple setup

1. Verify [Apple Developer Program membership](https://developer.apple.com/account/). Have the Account Holder review and accept any outstanding agreements in [App Store Connect](https://appstoreconnect.apple.com/).
2. [Register an explicit App ID](https://developer.apple.com/account/resources/identifiers/list) for the bundle ID above. Far Out does not need iCloud, push notifications or sign-in capabilities.
3. In [Apps](https://appstoreconnect.apple.com/apps), choose **+ → New App** and create the record with the same ID. Apple documents [creating an app record](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app/) and [beta testing](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/).

## Sign and upload from Windows using GitHub

The public branch contains no Apple credentials. A normal push to `ios-app` builds and inspects an **unsigned** device archive. This is a build check only. Only a separate, explicitly approved beta tag can start the upload job.

1. In App Store Connect use **Users and Access → Integrations → App Store Connect API**. Use a Developer team key to upload. The workflow signs with an Apple Distribution certificate and a matching [App Store provisioning profile](https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/). [Apple’s API key guide](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/) explains how to create and revoke keys. A team key can cover other apps on the team. Use a dedicated key and the narrowest access that works.
2. In [GitHub → Settings → Environments](https://github.com/rskilpatrick1/far-out/settings/environments), open **testflight**. Check the owner review rule and the `farout-beta-*` **tag** rule before adding secrets. Use **Environment secrets** for these seven settings. Never put a private key in the repository, chat, an issue or a build log.

| Environment secret | Value |
| --- | --- |
| `APPLE_TEAM_ID` | Ten-character Team ID from Apple Developer membership details |
| `ASC_ISSUER_ID` | Issuer ID of the team API key |
| `ASC_KEY_ID` | Key ID of the team API key |
| `ASC_PRIVATE_KEY` | Original multiline contents of its downloaded .p8 file, including the header and footer |
| `IOS_DISTRIBUTION_P12` | Base64 of a password-protected PKCS#12 containing the Apple Distribution certificate and private key |
| `IOS_P12_PASSWORD` | Password for that PKCS#12 |
| `IOS_APP_PROFILE` | Base64 of the matching App Store Connect profile for the explicit bundle ID |

Renew the certificate and profile before expiration. The upload job imports the identity into a temporary macOS keychain and removes the keychain and installed profile after export. No signing credentials are used by the unsigned build.

3. Review the exact release commit, including its workflow and scripts. After approval, set the environment **variable** `TESTFLIGHT_APPROVED_SHA` to that commit's full SHA. This is separate from the seven secrets. The workflow checks the SHA and confirms the tag points to the public `ios-app` tip when building.
4. Only when an upload is authorized, create a new lightweight tag on that public revision. Use a new number for each attempt, including retries after failed uploads. Use an unused increasing integer for each later build, even when version 1.0 stays the same. Run the commands below in a checkout of the public repository. Replace the example number if Apple already has that build.

```sh
git fetch origin ios-app
git rev-parse origin/ios-app
# Compare this revision with the approved SHA before continuing.
git tag farout-beta-2 origin/ios-app
git push origin refs/tags/farout-beta-2
```

5. Review the tag and revision in GitHub Actions. Approve **testflight** only when ready to send the build. Xcode checks the archive again and signs and uploads on the hosted Mac. The key file is temporary. No signed IPA is published to GitHub. Clear the approved SHA after the run.
6. Wait for Apple's processing and check for compliance questions. Confirm the version and build under **TestFlight** before adding it to an internal group. Check any existing automatic distribution rules before uploading. No step here submits the app for public App Store release.

## Alternative with a Mac

With [Xcode 26 or later](https://developer.apple.com/support/upcoming-requirements/), open `ios/FarOut.xcodeproj`, select your Apple team and confirm automatic signing, version and build. Choose **Any iOS Device**, then **Product → Archive**. In Organizer validate the signed archive and use **Distribute App → App Store Connect** to upload. This route needs no GitHub secrets. Never commit signing files or team-specific changes.

## Checks and privacy

- Run `python3 tests/test_release.py` for the release controls. This uses a simulated exporter and makes no network requests.
- On a Mac, `python3 ios/release.py archive ios/build/FarOut.xcarchive --build 1` creates a fresh unsigned Release archive and checks its identifier, build, SDK, device families, icon, symbols, privacy manifest, permission text, notices, native debug instrumentation and embedded sky. Use the same command with `check` instead of `archive` to verify a prebuilt archive on disk.
- The current app includes no third-party encryption code and uses operating system services for secure connections. The project sets `ITSAppUsesNonExemptEncryption` to false. Revisit [Apple's encryption questions](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/) if this changes.
- Far Out has no advertising, analytics or account service. See [privacy details](../README.md#privacy). Apple handles TestFlight diagnostics and feedback separately. Verify the [device checklist](../README.md#verification) on hardware before wider testing.
