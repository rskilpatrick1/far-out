"""Exercise the real manifest, offline reload and update lifecycle under a project URL.

Run with python tests/test_install.py. Set CHROME to a local Chromium executable if needed.
"""
import functools
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Handler(http.server.SimpleHTTPRequestHandler):
    offline = False

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.offline:
            self.send_error(503)
            return
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            # Chrome cancels outstanding downloads when one file fails integrity.
            pass


def build(root):
    subprocess.run([sys.executable, root / "tools/build_web.py"], check=True)


def test(context, folder, url):
    errors = []
    context.on("weberror", lambda event: errors.append(str(event.error)))
    page = context.new_page()
    page.set_default_timeout(60000)
    page.goto(url)
    page.wait_for_function("window.sky?.far.ready && navigator.serviceWorker.controller")
    page.tap("#install")
    page.wait_for_function("document.querySelector('#offline-state').textContent.includes('Ready offline')")
    assert page.is_visible("#app-dialog")
    session = context.new_cdp_session(page)
    manifest = session.send("Page.getAppManifest")
    assert not manifest["errors"], manifest["errors"]
    assert json.loads(manifest["data"])["display"] == "standalone"
    problems = session.send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert not problems, problems
    print("OK  Chrome installability and offline readiness")
    page.tap("#app-close")
    page.evaluate("caches.open('unrelated-cache')")
    Handler.offline = True
    context.set_offline(True)
    page.reload()
    page.wait_for_function("window.sky?.far.ready")
    assert page.evaluate("sky.S.n") == 109608
    page.tap("#planets")
    page.tap('[data-index="2"]')
    page.wait_for_function("document.querySelector('#globe').style.opacity === '1'")
    assert page.inner_text("#world-name") == "Earth"
    page.tap("#solar-close")
    page.tap("#plc2")
    page.fill("#city", "Paris")
    page.wait_for_selector("#hits button")
    page.tap("#px")
    page.tap("#free")
    page.tap("[data-p=con]")
    page.tap("#flash")
    page.wait_for_function("sky.pulses.length && sky.audio.ac.state === 'running'")
    page.tap("#stop")
    print("OK  Offline planets, sky, deep space, city search and Web Audio")

    Handler.offline = False
    context.set_offline(False)
    html = folder / "index.html"
    html.write_text(html.read_text(encoding="utf-8").replace("<title>Far Out</title>", "<title>New sky</title>"),
                    encoding="utf-8", newline="\n")
    build(folder)
    # Simulate a deployment where one of the files does not match its declared contents.
    icon = folder / "icons/airwaves-512.png"
    original = icon.read_bytes()
    icon.write_bytes(b"partial")
    update = """async () => {
      const reg = await navigator.serviceWorker.ready;
      const changed = new Promise(resolve => reg.onupdatefound = () => {
        const worker = reg.installing;
        worker.onstatechange = () => {
          if (['installed','redundant'].includes(worker.state)) resolve(worker.state);
        };
      });
      await reg.update();
      return changed;
    }"""
    assert page.evaluate(update) == "redundant"
    page.reload()
    page.wait_for_function("window.sky?.far.ready")
    assert page.title() == "Far Out"
    print("OK  A failed update retains the working release")
    icon.write_bytes(original)
    assert page.evaluate(update) == "installed"
    assert page.title() == "Far Out"
    page.close()
    page = context.new_page()
    # Closing the last tab starts activation asynchronously. Wait outside the
    # app's scope so this test cannot reopen a client of the outgoing worker.
    page.goto(url + "../")
    page.wait_for_function("""async url => {
        const reg = await navigator.serviceWorker.getRegistration(url);
        return reg?.active?.state === "activated" && !reg.waiting && !reg.installing;
    }""", arg=url)
    page.goto(url)
    page.wait_for_function("window.sky?.far.ready")
    assert page.title() == "New sky"
    keys = page.evaluate("caches.keys()")
    assert "unrelated-cache" in keys and len([k for k in keys if k.startswith("far-out:")]) == 1
    assert not errors, errors
    print("OK  A complete update applies on reopen and preserves unrelated caches")


with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile, sync_playwright() as pw:
    folder = Path(tmp) / "far-out"
    shutil.copytree(ROOT, folder)
    handler = functools.partial(Handler, directory=tmp)
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        # Chrome reports in-incognito as an install blocker in an ephemeral browser context.
        browser = pw.chromium.launch_persistent_context(
            profile, executable_path=os.environ.get("CHROME") or None, headless=True,
            viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
            args=["--enable-gpu", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        try:
            test(browser, folder, f"http://127.0.0.1:{server.server_port}/far-out/")
        finally:
            browser.close()
            server.shutdown()
