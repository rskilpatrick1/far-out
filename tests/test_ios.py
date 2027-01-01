"""Check the bundled iOS sky with a fake Swift bridge in a fresh Chromium profile.
Run python3 tests/test_ios.py with Playwright installed. For the native app see ios/simulator.py.
"""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
flags = ["--enable-gpu"] if os.environ.get("GPU") else ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
with TemporaryDirectory() as folder, sync_playwright() as pw:
    html = Path(folder) / "Sky.html"
    subprocess.run([sys.executable, ROOT / "tools/build_single_file.py", html, "--ios"], check=True)
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME") or None,
                                 args=[*flags, "--ignore-gpu-blocklist"])
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True,
                            is_mobile=True, reduced_motion="reduce", offline=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""
        window.messages = [];
        window.webkit = {messageHandlers:{farOut:{postMessage(m) {
            messages.push(structuredClone(m));
            if (m.action === 'settings') sessionStorage.saved = JSON.stringify(m.state);
            if (m.action === 'ready') setTimeout(() =>
                FarOutDevice.receive('state', JSON.parse(sessionStorage.saved || '{}')), 0);
        }}}};
    """)
    evaluate = page.evaluate

    def start():
        page.goto(html.as_uri())
        page.wait_for_function("window.sky?.far.ready && !document.querySelector('#free').disabled")
        assert evaluate("messages.map(m=>m.action)") == ["ready"]

    def tap(selector):
        page.locator(selector).tap()

    start()
    page.context.new_cdp_session(page).send("Input.synthesizePinchGesture", dict(
        x=190, y=370, scaleFactor=1.8, relativeSpeed=900, gestureSourceType="touch"))
    page.wait_for_function("sky.cam.fov < 70")
    assert evaluate("visualViewport.scale === 1 && document.querySelector('#intro').hidden")
    print("Pinch zooms the offline sky on first touch")

    start()
    original = evaluate("[sky.nine, sky.place, sky.cam.f, sky.cam.fov, JSON.stringify(localStorage)]")
    tap("#point")
    assert evaluate("messages.at(-1).action") == "point"
    evaluate("FarOutDevice.receive('error',{message:'Location unavailable'})")
    assert page.inner_text("#live-output") == "Location unavailable"
    tap("#end-live")
    tap("#point")
    evaluate("""FarOutDevice.receive('point',{lat:-33.87,lon:151.21});
        FarOutDevice.receive('attitude',{forward:[0,-.8,.6],up:[0,.6,.8]})""")
    assert evaluate("Math.abs(sky.nine-Date.now())<15000 && sky.place.lat===-33.87")
    assert evaluate("Math.abs(sky.alt(sky.cam.f)-36.87)<.01 && Math.abs(sky.az(sky.cam.f)-90)<.01")
    tap("#identify")
    evaluate("FarOutDevice.receive('pause',{})")
    assert evaluate("messages.at(-1).action==='stop' && document.querySelector('#live').hidden")
    assert original == evaluate("[sky.nine, sky.place, sky.cam.f, sky.cam.fov, JSON.stringify(localStorage)]")
    evaluate("FarOutDevice.receive('resume',{})")
    print("Denied access, synthetic pointing, background stop and 9 pm restoration passed")

    tap("#planets")
    tap("#save-world")
    tap("#solar-close")
    tap("#free")
    tap("#browse-cons")
    tap('[data-constellation="Ori"]')
    tap("#save-pattern")
    tap("#members")
    tap('#matches button:has-text("Rigel")')
    tap("#save-card")
    tap("#ios-tools")
    for name, path in (("Support", "support.html"), ("Privacy policy", "privacy.html")):
        link = page.get_by_role("link", name=name, exact=True)
        assert link.is_visible() and link.get_attribute("href") == "https://rskilpatrick1.github.io/far-out/" + path
        assert link.bounding_box()["height"] >= 44
    tap("#night")
    tap("#haptics")
    assert evaluate("JSON.parse(sessionStorage.saved).favorites.map(f=>f.name)") == ["Rigel","Orion","Saturn"]
    start()
    tap("#ios-tools")
    assert evaluate("document.documentElement.classList.contains('night')")
    assert page.locator("#haptics").get_attribute("aria-pressed") == "false"
    tap("#night")
    tap("#favorite-2")
    assert page.inner_text("#world-name") == "Saturn"
    tap("#solar-close")
    tap("#ios-tools")
    tap("#favorite-1")
    assert page.inner_text("#members") == "Stars in Orion"
    tap("#ios-tools")
    tap("#favorite-0")
    page.locator("#save-card").wait_for()
    assert page.inner_text("#cn") == "Rigel"
    tap("#ios-tools")
    tap("#remove-1")
    assert evaluate("JSON.parse(sessionStorage.saved).favorites.length") == 2
    tap("#tools-x")
    print("Favorites and sky tools restored from simulated native storage")

    tap("[data-p=light]")
    tap("#bgo")
    tap("#share-light")
    assert evaluate("""messages.some(m=> m.action==='share' && m.png.startsWith('iVBOR') &&
                       Object.keys(m).length===2)""")
    assert not errors, errors
    print("Sharing sent only a PNG to the bridge. All checks passed.")
    browser.close()
