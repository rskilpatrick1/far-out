"""Offline tests for iOS release controls. No Apple account or network required."""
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

    def test_signing_options_and_key_lifetime(self):
        key = "-----BEGIN PRIVATE KEY-----\nTEST-ONLY\n-----END PRIVATE KEY-----"
        env = {"APPLE_TEAM_ID": "ABCDE12345", "ASC_KEY_ID": "ABCDE54321",
               "ASC_ISSUER_ID": "00000000-0000-0000-0000-000000000000", "ASC_PRIVATE_KEY": key}
        keys = []

        def inspect(args, **kwargs):
            self.assertTrue(kwargs["check"])
            self.assertNotIn("ASC_PRIVATE_KEY", os.environ)
            self.assertNotIn(key, str(args))
            private = args[args.index("-authenticationKeyPath") + 1]
            keys.append(private)
            self.assertTrue(private.is_absolute())
            self.assertEqual(private.read_text().strip(), key)
            opts = plistlib.loads(args[args.index("-exportOptionsPlist") + 1].read_bytes())
            self.assertEqual((opts["method"], opts["destination"]), ("app-store-connect", "upload"))
            self.assertTrue(opts["uploadSymbols"])
            self.assertFalse(opts["manageAppVersionAndBuildNumber"])
            raise subprocess.CalledProcessError(1, "simulated export failure")

        with patch.dict(os.environ, env), patch.object(subprocess, "run", side_effect=inspect):
            with self.assertRaises(subprocess.CalledProcessError):
                release.upload(Path("demo.xcarchive"))
        self.assertEqual(len(keys), 1)
        self.assertFalse(keys[0].exists())


if __name__ == "__main__":
    unittest.main()
