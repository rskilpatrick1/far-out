"""Exercise the actual Swift and WebKit app using a disposable macOS runner."""
import json
from pathlib import Path
import subprocess
import time

def sim(*args):
    return subprocess.check_output(["xcrun", "simctl", *args], text=True).strip()

app = "Sim/Build/Products/Debug-iphonesimulator/FarOut.app"
bundle = "com.rskilpatrick.farout"
devices = json.loads(sim("list", "devices", "available", "--json"))["devices"]
for family in ("iPhone", "iPad"):
    runtimes = sorted((k for k in devices if "iOS-" in k),
                      key=lambda k: tuple(map(int, k.split("iOS-")[1].split("-"))), reverse=True)
    device = next(d for runtime in runtimes
                  for d in devices[runtime] if d["name"].startswith(family))
    udid = device["udid"]
    print("Booting", device["name"], flush=True)
    sim("bootstatus", udid, "-b")
    try:
        sim("install", udid, app)
        sim("launch", udid, bundle, "--check-sky")
        container = Path(sim("get_app_container", udid, bundle, "data"))
        report = container / "Documents/probe.txt"
        for _ in range(120):
            if report.exists():
                break
            if _ == 3:
                sim("io", udid, "screenshot", f"checks/{family}-opening.png")
            time.sleep(1)
        result = report.read_text() if report.exists() else "No response from WebKit"
        print(family, result, flush=True)
        sim("io",udid,"screenshot",f"checks/{family}.png")
        if not result.startswith("OK "):
            print(sim("spawn",udid,"log","show","--last","3m","--style","compact","--predicate",'process == "FarOut"')[-3500:])
            raise SystemExit(1)
    finally:
        sim("shutdown",udid)
