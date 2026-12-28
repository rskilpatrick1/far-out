"""Offline tests for iOS release controls. No Apple account or network required."""
from datetime import datetime, timedelta
import importlib.util
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("release", ROOT / "ios/release.py")
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class ReleaseTests(unittest.TestCase):
    def test_project(self):
        project = (ROOT / "ios/FarOut.xcodeproj/project.pbxproj").read_text()
        self.assertEqual(project.count("PRODUCT_BUNDLE_IDENTIFIER = " + release.BUNDLE + ";"), 2)
        self.assertEqual(project.count("MARKETING_VERSION = " + release.VERSION + ";"), 2)
        info = release.plist(ROOT / "ios/App/Info.plist")
        self.assertIs(info["ITSAppUsesNonExemptEncryption"], False)
        self.assertIn("NSLocationWhenInUseUsageDescription", info)
        self.assertIn("NSMotionUsageDescription", info)
        self.assertNotIn("NSCameraUsageDescription", info)

    def test_reject_wrong_archive_before_signing(self):
        with tempfile.TemporaryDirectory() as root:
            archive = Path(root) / "Wrong.xcarchive"
            app = archive / "Products/Applications/FarOut.app"
            app.mkdir(parents=True)
            info = dict(CFBundleIdentifier=release.BUNDLE, CFBundleDisplayName="Far Out",
                        CFBundleShortVersionString=release.VERSION, CFBundleVersion="1",
                        CFBundleSupportedPlatforms=["iPhoneSimulator"])
            (app / "Info.plist").write_bytes(plistlib.dumps(info))
            with self.assertRaisesRegex(SystemExit, "CFBundleVersion"):
                release.check(archive, "2")
            with self.assertRaisesRegex(SystemExit, "CFBundleSupportedPlatforms"):
                release.check(archive, "1")

    def test_bad_build_never_invokes_xcode(self):
        with patch.object(subprocess, "run") as run:
            for bad in ("0", "01", "1.1", "10000", "-1", "a"):
                with patch.object(sys, "argv", ["release.py", "archive", "demo.xcarchive", "--build", bad]):
                    with self.assertRaises(SystemExit):
                        release.main()
            run.assert_not_called()

    def test_missing_credentials_fail_closed(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(subprocess, "run") as run:
            with self.assertRaises(SystemExit):
                release.upload(Path("demo.xcarchive"))
            run.assert_not_called()

    def test_archive_does_not_upload(self):
        with patch.object(sys, "argv", ["release.py", "archive", "demo.xcarchive", "--build", "5"]), \
             patch.object(release, "create_archive") as make, patch.object(release, "check") as check, \
             patch.object(release, "upload") as upload:
            release.main()
            make.assert_called_once()
            check.assert_called_once()
            upload.assert_not_called()

    def profile(self):
        return dict(TeamIdentifier=["ABCDE12345"], Platform=["iOS", "xrOS", "visionOS"],
                    ExpirationDate=datetime.now() + timedelta(days=30),
                    UUID="12345678-1234-1234-1234-123456789abc",
                    Entitlements={"application-identifier": "ABCDE12345." + release.BUNDLE,
                                  "beta-reports-active": True, "get-task-allow": False})

    def test_reject_wrong_distribution_profile(self):
        for change in (dict(TeamIdentifier=["WRONG12345"]), dict(Platform=["tvOS"]),
                       dict(ExpirationDate=datetime(2000, 1, 1)), dict(UUID="../../bad"),
                       dict(ProvisionedDevices=["device"]), dict(ProvisionsAllDevices=True),
                       dict(Entitlements={"application-identifier": "ABCDE12345.some.other.app"})):
            with self.subTest(change=change), self.assertRaises(SystemExit):
                release.distribution_options(release.export_options("ABCDE12345"), {**self.profile(), **change})
        for field, value in [("get-task-allow", True), ("beta-reports-active", False)]:
            profile = self.profile()
            profile["Entitlements"][field] = value
            with self.assertRaises(SystemExit):
                release.distribution_options(release.export_options("ABCDE12345"), profile)

    def test_signing_options_and_key_lifetime(self):
        key = "-----BEGIN PRIVATE KEY-----\nTEST-ONLY\n-----END PRIVATE KEY-----"
        env = {"APPLE_TEAM_ID": "ABCDE12345", "ASC_KEY_ID": "ABCDE54321",
               "ASC_ISSUER_ID": "00000000-0000-0000-0000-000000000000", "ASC_PRIVATE_KEY": key,
               "IOS_DISTRIBUTION_P12": "YWJj", "IOS_P12_PASSWORD": "example",
               "IOS_APP_PROFILE": "ZGVm"}
        keys, actions = [], []

        def inspect(args, **kwargs):
            for name in ("ASC_PRIVATE_KEY", "IOS_DISTRIBUTION_P12", "IOS_P12_PASSWORD", "IOS_APP_PROFILE"):
                self.assertNotIn(name, os.environ)
            if args[0] == "security":
                actions.append(args[1])
                replies = {"cms": plistlib.dumps(self.profile()),
                           "list-keychains": b'"/test/login.keychain-db"',
                           "find-identity": b'Apple Distribution: Test (ABCDE12345)'}
                return subprocess.CompletedProcess(args, 0, stdout=replies.get(args[1], b""))
            self.assertEqual(args[0], "xcodebuild")
            self.assertNotIn("-allowProvisioningUpdates", args)
            self.assertTrue(kwargs["check"])
            self.assertNotIn("ASC_PRIVATE_KEY", os.environ)
            self.assertNotIn(key, str(args))
            private = args[args.index("-authenticationKeyPath") + 1]
            keys.append(private)
            self.assertTrue(private.is_absolute())
            self.assertEqual(private.read_text().strip(), key)
            opts = plistlib.loads(args[args.index("-exportOptionsPlist") + 1].read_bytes())
            self.assertEqual((opts["method"], opts["destination"]), ("app-store-connect", "upload"))
            self.assertEqual(opts["signingStyle"], "manual")
            self.assertEqual(opts["provisioningProfiles"], {release.BUNDLE: self.profile()["UUID"]})
            self.assertEqual(opts["signingCertificate"], "Apple Distribution")
            self.assertTrue(opts["uploadSymbols"])
            self.assertFalse(opts["manageAppVersionAndBuildNumber"])
            raise subprocess.CalledProcessError(1, "simulated export failure")

        with tempfile.TemporaryDirectory() as home, patch.object(Path, "home", return_value=Path(home)), \
             patch.dict(os.environ, env), patch.object(subprocess, "run", side_effect=inspect):
            with self.assertRaises(subprocess.CalledProcessError):
                release.upload(Path("demo.xcarchive"))
            self.assertFalse(list(Path(home).rglob("*.mobileprovision")))
            self.assertIn("import", actions)
            self.assertEqual(actions[-1], "delete-keychain")
        self.assertEqual(len(keys), 1)
        self.assertFalse(keys[0].exists())


if __name__ == "__main__":
    unittest.main()
