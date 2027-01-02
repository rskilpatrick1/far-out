"""Exercise the actual Swift and WebKit app using a disposable macOS runner."""
import json
from pathlib import Path
import subprocess
import sys
import time


def sim(*args, timeout=360):
    print("Running simctl", args[0])
    return subprocess.check_output(["xcrun", "simctl", *args], text=True, timeout=timeout).strip()


app = "FarOut.app"
bundle = "com.rskilpatrick.farout"
devices = json.loads(sim("list", "devices", "available", "--json"))["devices"]
runtimes = sorted((k for k in devices if "iOS-" in k),
                  key=lambda k: tuple(map(int, k.split("iOS-")[1].split("-"))), reverse=True)
sdk = subprocess.check_output(["xcrun", "--sdk", "iphonesimulator", "--show-sdk-version"], text=True)
runtimes.sort(key=lambda k: not k.endswith("iOS-" + sdk.strip().replace(".", "-")))
for family in sys.argv[1:] or ("iPhone", "iPad"):
    def matches(name):
        if family == "iPhone":
            return name in ("iPhone 16 Pro", "iPhone 16", "iPhone 17 Pro", "iPhone 17", "iPhone 15 Pro")
        return name.startswith("iPad") and "13-inch" in name

    runtime, device = next((r, d) for r in runtimes for d in devices[r]
                           if matches(d["name"]))
    udid = device["udid"]
    print("Booting", device["name"], runtime)
    try:
        sim("bootstatus", udid, "-b", timeout=720)
        sim("install", udid, app)
        container = Path(sim("get_app_container", udid, bundle, "data"))
        report = container / "Documents/probe.txt"
        before = report.stat().st_mtime_ns if report.exists() else None
        try:
            print(sim("launch", udid, bundle, "--check-sky"))
        except subprocess.CalledProcessError as error:
            if error.returncode != 3:
                raise
            # On a cold simulator SpringBoard may not be ready for opening apps.
            print("First launch exited. Retrying once after startup.")
            time.sleep(15)
            print(sim("launch", udid, bundle, "--check-sky"))
        result = "No response from WebKit"
        captured = set()
        for _ in range(720):
            if report.exists() and report.stat().st_mtime_ns != before:
                result = report.read_text()
                if not result.startswith("SHOT "):
                    break
                name = result.split()[1]
                if name not in captured:
                    assert name in ("01-sky", "02-saturn", "03-orion", "04-rigel", "05-light")
                    print("Capturing", name)
                    sim("io", udid, "screenshot", f"checks/{family}-{name}.png", timeout=420)
                    captured.add(name)
                    (report.parent / "captured.txt").write_text(name)
            time.sleep(1)
        print(family, result)
        assert len(captured) == 5, captured
        if not result.startswith("OK "):
            print(sim("spawn", udid, "log", "show", "--last", "3m", "--style",
                      "compact", "--predicate", 'process == "FarOut"', timeout=30)[-3500:])
            raise SystemExit(1)
    finally:
        # Log just the exception and termination codes from a failed launch.
        for report_path in (Path.home() / "Library/Logs/DiagnosticReports").glob("FarOut*.ips"):
            try:
                crash = json.loads(report_path.read_text().split("\n", 1)[1])
                print("FarOut", crash.get("exception"), crash.get("termination"))
            except (IndexError, ValueError):
                print("Unreadable simulator crash report")
        try:
            sim("shutdown", udid, timeout=90)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            print("::warning::Simulator cleanup on disposable runner:", error)
