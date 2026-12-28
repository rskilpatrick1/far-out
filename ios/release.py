"""Build and inspect a device archive. Only 'upload' contacts Apple for signing."""
import argparse
import base64
from contextlib import contextmanager
from datetime import datetime, timezone
import os
from pathlib import Path
import plistlib
import re
import secrets
import shlex
import subprocess
import sys
import tempfile

IOS = Path(__file__).resolve().parent
ROOT = IOS.parent
BUNDLE = "com.rskilpatrick.farout"
VERSION = "1.0"


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def plist(path):
    with path.open("rb") as source:
        return plistlib.load(source)


def sky_file(out):
    subprocess.run([sys.executable, ROOT / "tools/build_single_file.py", out, "--ios"], check=True)


def check(archive, build):
    app = archive / "Products/Applications/FarOut.app"
    info = plist(app / "Info.plist")
    for name, expected in {
        "CFBundleIdentifier": BUNDLE, "CFBundleDisplayName": "Far Out",
        "CFBundleShortVersionString": VERSION, "CFBundleVersion": build,
        "CFBundleSupportedPlatforms": ["iPhoneOS"], "UIDeviceFamily": [1, 2],
        "DTPlatformName": "iphoneos", "MinimumOSVersion": "16.0",
    }.items():
        require(info.get(name) == expected, f"Unexpected {name}: {info.get(name)}")
    require(info.get("ITSAppUsesNonExemptEncryption") is False, "Check encryption declaration")
    require(int(info["DTXcode"]) >= 2600 and int(info["DTPlatformVersion"].split(".")[0]) >= 26,
            "Xcode 26 and the iOS 26 SDK or later are required")
    for name in ("NSLocationWhenInUseUsageDescription", "NSMotionUsageDescription"):
        require(info.get(name, "").strip(), f"Missing purpose for {name}")
    require(info["CFBundleIcons"]["CFBundlePrimaryIcon"]["CFBundleIconName"] == "AppIcon",
            "Missing primary app icon")
    require((app / "Assets.car").is_file(), "No compiled asset catalog")
    require(plist(app / "PrivacyInfo.xcprivacy") == plist(IOS / "App/PrivacyInfo.xcprivacy"),
            "Incorrect privacy manifest")
    for src, dest in [("fonts/OFL.txt", "Jost-OFL.txt"), ("LICENSE", "FarOut-LICENSE.txt")]:
        require((ROOT / src).read_text(encoding="utf-8") == (app / dest).read_text(encoding="utf-8"),
                f"Missing or stale attribution in {dest}")
    binary = app / "FarOut"
    symbols = archive / "dSYMs/FarOut.app.dSYM/Contents/Resources/DWARF/FarOut"
    require(binary.is_file() and symbols.is_file(), "Missing executable or release symbols")
    require(b"--check-sky" not in binary.read_bytes(), "Simulator instrumentation in native release")
    if sys.platform == "darwin":
        def uuids(file):
            lines = subprocess.check_output(["xcrun", "dwarfdump", "--uuid", file], text=True)
            return {line.split()[1] for line in lines.splitlines() if "(arm64)" in line}
        expected = uuids(binary)
        require(expected and expected == uuids(symbols), "Missing or mismatched arm64 crash symbols")
    with tempfile.TemporaryDirectory() as folder:
        fresh = Path(folder) / "Sky.html"
        sky_file(fresh)
        require(fresh.read_text(encoding="utf-8") == (app / "Sky.html").read_text(encoding="utf-8"),
                "Offline sky does not match this checkout")
    print(f"Verified device archive: {BUNDLE} {VERSION} ({build}), {info['DTSDKName']}")


def create_archive(archive, build):
    require(not archive.exists(), "Choose a new output path for this archive")
    archive.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        "xcodebuild", "-quiet", "-project", IOS / "FarOut.xcodeproj", "-scheme", "FarOut",
        "-configuration", "Release", "-destination", "generic/platform=iOS",
        "-archivePath", archive, "-derivedDataPath", archive.parent / "DerivedData",
        "CODE_SIGNING_ALLOWED=NO", "CODE_SIGNING_REQUIRED=NO", f"CURRENT_PROJECT_VERSION={build}",
        "archive",
    ], check=True)


def export_options(team):
    require(re.fullmatch(r"[A-Z0-9]{10}", team), "Invalid Apple development team ID")
    return dict(method="app-store-connect", destination="upload", teamID=team,
                uploadSymbols=True, manageAppVersionAndBuildNumber=False)


def distribution_options(options, profile):
    team = options["teamID"]
    ent = profile["Entitlements"]
    require(profile.get("TeamIdentifier") == [team] and "iOS" in profile["Platform"],
            "Provisioning profile belongs to another team or platform")
    require(ent.get("application-identifier") == f"{team}.{BUNDLE}", "Wrong bundle ID in profile")
    require(not profile.get("ProvisionedDevices") and not profile.get("ProvisionsAllDevices")
            and not ent.get("get-task-allow") and ent.get("beta-reports-active") is True,
            "Expected an App Store distribution profile")
    require(profile["ExpirationDate"] > datetime.now(timezone.utc).replace(tzinfo=None),
            "Expired provisioning profile")
    uuid = profile["UUID"]
    require(re.fullmatch(r"[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", uuid),
            "Invalid profile UUID")
    options.update(signingStyle="manual", signingCertificate="Apple Distribution",
                   provisioningProfiles={BUNDLE: uuid})
    return uuid


@contextmanager
def distribution_identity(folder, options, credentials):
    p12, password, mobile = credentials
    require(all(credentials), "Missing Apple Distribution identity or profile")
    p12_file = folder / "Distribution.p12"
    profile_file = folder / "App.mobileprovision"
    p12_file.write_bytes(base64.b64decode(p12.strip(), validate=True))
    profile_file.write_bytes(base64.b64decode(mobile.strip(), validate=True))

    def security(*args):
        # Never include a failed command's arguments (including passwords) in logs.
        result = subprocess.run(["security", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        require(result.returncode == 0, f"macOS security {args[0]} failed")
        return result.stdout

    profile = plistlib.loads(security("cms", "-D", "-i", profile_file))
    uuid = distribution_options(options, profile)
    profiles = Path.home() / "Library/Developer/Xcode/UserData/Provisioning Profiles"
    profiles.mkdir(parents=True, exist_ok=True)
    installed = profiles / f"{uuid}.mobileprovision"
    keychain = folder / "Release.keychain-db"
    prior = shlex.split(security("list-keychains", "-d", "user").decode())
    session = secrets.token_hex(32)
    security("create-keychain", "-p", session, keychain)
    try:
        security("unlock-keychain", "-p", session, keychain)
        security("import", p12_file, "-P", password, "-T", "/usr/bin/codesign", "-k", keychain)
        security("set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", session, keychain)
        security("list-keychains", "-d", "user", "-s", keychain, *prior)
        identities = security("find-identity", "-v", "-p", "codesigning", keychain).decode()
        require("Apple Distribution:" in identities and options["teamID"] in identities,
                "Missing valid Apple Distribution signing identity")
        with installed.open("xb") as dest:
            dest.write(profile_file.read_bytes())
        try:
            yield
        finally:
            installed.unlink(missing_ok=True)
    finally:
        try:
            security("list-keychains", "-d", "user", "-s", *prior)
        finally:
            security("delete-keychain", keychain)


def upload(archive):
    options = export_options(os.environ.get("APPLE_TEAM_ID", ""))
    key_id = os.environ.get("ASC_KEY_ID", "")
    issuer = os.environ.get("ASC_ISSUER_ID", "")
    key = os.environ.pop("ASC_PRIVATE_KEY", "").strip()
    require(re.fullmatch(r"[A-Z0-9]{10}", key_id), "Invalid team API key ID")
    require(re.fullmatch(r"[\da-fA-F]{8}-(?:[\da-fA-F]{4}-){3}[\da-fA-F]{12}", issuer),
            "Invalid API issuer ID")
    require(key.startswith("-----BEGIN PRIVATE KEY-----") and key.endswith("-----END PRIVATE KEY-----"),
            "Missing App Store Connect private key")
    credentials = [os.environ.pop(name, "") for name in
                   ("IOS_DISTRIBUTION_P12", "IOS_P12_PASSWORD", "IOS_APP_PROFILE")]
    with tempfile.TemporaryDirectory() as folder, distribution_identity(Path(folder), options, credentials):
        auth = Path(folder).resolve() / f"AuthKey_{key_id}.p8"
        export = auth.parent / "ExportOptions.plist"
        auth.touch(mode=0o600)
        auth.write_text(key + "\n", encoding="utf-8")
        export.write_bytes(plistlib.dumps(options))
        subprocess.run([
            "xcodebuild", "-exportArchive", "-archivePath", archive,
            "-exportPath", auth.parent / "export", "-exportOptionsPlist", export,
            "-authenticationKeyPath", auth,
            "-authenticationKeyID", key_id, "-authenticationKeyIssuerID", issuer,
        ], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["archive", "check", "upload"])
    parser.add_argument("archive", type=Path)
    parser.add_argument("--build", required=True)
    args = parser.parse_args()
    require(re.fullmatch(r"[1-9][0-9]{0,3}", args.build), "Use a build number from 1 to 9999")
    archive = args.archive.resolve()
    require(archive.suffix == ".xcarchive", "Expected a .xcarchive directory")
    if args.action == "archive":
        create_archive(archive, args.build)
    check(archive, args.build)
    if args.action == "upload":
        upload(archive)


if __name__ == "__main__":
    main()
