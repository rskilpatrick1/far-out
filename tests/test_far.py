"""Checks everything past the stars: distances and light travel times, the catalogs, the controls and the long flight.

pip install playwright astropy scipy
playwright install chromium
python3 tests/test_far.py            all of it
python3 tests/test_far.py facts      one part: facts, controls, pinch or flight
"""

import functools
import http.server
import math
import os
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
# draws without a graphics chip, so it runs anywhere; set GPU=1 to use the chip, which is much faster
SLOW = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
FLAGS = ["--enable-gpu", "--ignore-gpu-blocklist"] if os.environ.get("GPU") else SLOW
PARTS = sys.argv[1:] or ["facts", "controls", "pinch", "flight"]
failed = []


def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name, detail)
    if not ok:
        failed.append(name)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/index.html"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=FLAGS)

    def fresh(start="#free", wait=True, size=(900, 640), **options):
        page = browser.new_page(viewport={"width": size[0], "height": size[1]}, **options)
        page.on("pageerror", lambda e: check("no script errors", False, str(e)))
        page.goto(url)
        page.wait_for_function("!document.getElementById('start').disabled", timeout=60000)
        if wait:
            page.wait_for_function("sky.far.ready", timeout=60000)
        if start:
            page.click(start)
            page.wait_for_timeout(300)
        return page

    def go(page, stop, ms=300):
        page.evaluate("([k,ms])=>sky.goStop(k,ms)", [stop, ms])
        page.wait_for_timeout(400)

    if "facts" in PARTS:
        import astropy.units as u
        from astropy.coordinates import SkyCoord
        from astropy.cosmology import Planck18

        page = fresh(None)
        worst = 0
        for z in (0.01, 0.1, 0.5, 1, 2, 4, 7, 14.44):
            mpc = page.evaluate("z=>sky.far.fromRedshift(z)", z)
            age = page.evaluate("d=>sky.far.lightAge(d)", mpc)
            worst = max(
                worst,
                abs(mpc / Planck18.comoving_distance(z).value - 1),
                abs(age / Planck18.lookback_time(z).to_value(u.yr) - 1),
            )
        check("distances and light travel times agree with astropy", worst < 0.004, f"worst {worst:.2%}")
        wall, age, edge = page.evaluate("[sky.far.WALL,sky.far.lightAge(sky.far.WALL),sky.far.EDGE]")
        check("the oldest light set out 13.8 billion years ago", abs(age / 1e9 - 13.8) < 0.05, f"{age / 1e9:.2f}")
        check("it set out from about 45 billion light-years away", abs(wall * 3.26156e-3 - 45.3) < 0.5)
        check("a flash sent tonight stops at about 16.6 billion light-years", abs(edge * 3.26156e-3 - 16.6) < 0.05)
        there = page.evaluate("[0.01,3,500,5000].map(d=>sky.far.reach(sky.far.arrive(d))/d)")
        check("arrival times and reach undo each other", all(abs(x - 1) < 0.01 for x in there))
        check("nothing past the limit is ever reached", page.evaluate("sky.far.arrive(sky.far.EDGE+1)") is None
              or page.evaluate("sky.far.arrive(sky.far.EDGE+1)===Infinity"))

        counts = page.evaluate("[sky.far.G.n,sky.far.D.n,sky.far.C.n,sky.far.D.q.reduce((a,b)=>a+b)]")
        check("every galaxy, quasar and cluster loads", counts == [43763, 115997, 5053, 29996], str(counts))
        text = page.inner_text("#intro") + page.evaluate("document.getElementById('about').textContent")
        check("the numbers in the text match the files", all(x in text for x in ("159,000", "43,763", "115,997")))

        # where well-known things are, against positions typed in from outside the catalogs
        known = {
            "Andromeda": (10.685, 41.269, 2.5),
            "Triangulum Galaxy": (23.462, 30.660, 2.8),
            "Large Magellanic Cloud": (80.894, -69.756, 0.16),
            "M87": (187.706, 12.391, 54),
            "Centaurus A": (201.365, -43.019, 12),
            "Coma Cluster": (194.95, 27.98, 330),
            "3C 273": (187.278, 2.052, 2400),
        }
        for name, (ra, dec, mly) in known.items():
            page.evaluate("n=>document.getElementById('q').value=n", name)
            x, y, z, label = page.evaluate("(()=>{const i=sky.find();return i==null?[0,0,0,'nothing']:[...sky.far.pos(i),sky.label(i)]})()")
            d = math.sqrt(x * x + y * y + z * z)
            if not d:
                check(f"{name} can be found", False)
                continue
            here = SkyCoord(math.degrees(math.atan2(y, x)) % 360, math.degrees(math.asin(z / d)), unit="deg")
            off = here.separation(SkyCoord(ra, dec, unit="deg")).deg
            far = d * 3.26156e-6 / mly
            check(f"{name} is in the right place", off < 0.6 and 0.8 < far < 1.25, f"{label}: {off:.2f} degrees off, {d * 3.26156e-6:.4g} million light-years")
        page.close()

    if "controls" in PARTS:
        page = fresh()
        page.click("[data-p=out]")
        page.evaluate("()=>{const e=document.getElementById('od');e.value=6;e.dispatchEvent(new Event('input'))}")
        page.wait_for_function("Math.hypot(...sky.cam.p)*sky.LY>6e8", timeout=30000)
        check("the slider flies out", "million years ago" in page.inner_text("#where"), page.inner_text("#where"))
        page.click("#closer")
        page.wait_for_function("!sky.trip.leg&&Math.hypot(...sky.cam.p)*sky.LY<1.3e8", timeout=30000)
        try:
            page.wait_for_function("['where','sub'].every(k=>document.getElementById(k).textContent.includes('53 million'))", timeout=15000)
        except Exception:
            pass
        check("Closer goes back one stop", "the Virgo Cluster" in page.inner_text("#sub"), page.inner_text("#sub"))
        check("the date and the distance agree", "53 million" in page.inner_text("#where") and "53 million" in page.inner_text("#sub"), page.inner_text("#where"))
        page.mouse.move(450, 200)
        page.mouse.wheel(0, 2000)
        page.wait_for_timeout(1500)
        far = page.evaluate("Math.hypot(...sky.cam.p)*sky.LY")
        check("scrolling carries on outward", far > 2e8, f"{far:.3g} light-years")
        go(page, 2, 1500)
        page.wait_for_function("!sky.trip.leg", timeout=30000)
        try:
            page.wait_for_function("document.getElementById('where').textContent.includes('27,000')", timeout=15000)
        except Exception:
            pass
        check("the middle of the Milky Way is 27,000 light-years away", "27,000 years ago" in page.inner_text("#where") and "27,000 light-years" in page.inner_text("#sub"), page.inner_text("#sub"))
        page.click("#home")
        page.wait_for_function("document.getElementById('where').textContent.startsWith('Newport')&&sky.cam.rho>1.5707&&sky.cam.g===1", timeout=60000)
        page.wait_for_timeout(300)
        level = page.evaluate("sky.alt(sky.norm(sky.cam.U))")
        check("the way back from the galaxies ends level on the ground", level > 89.9 and page.evaluate("Math.hypot(...sky.cam.p)") < 1e-4, f"{level:.1f}")

        page.click("[data-p=star]")
        page.fill("#q", "Andromeda")
        page.click("#qgo")
        page.locator("#matches button",has_text="Andromeda Galaxy").first.click()
        page.wait_for_function("/million light-years/.test(document.getElementById('cb').textContent)", timeout=10000)
        page.wait_for_timeout(12000)
        gap, size = page.evaluate("(()=>{const q=sky.far.pos(sky.far.GAL);return[Math.hypot(...q.map((x,i)=>x-sky.cam.p[i])),sky.far.sizeOf(sky.far.GAL)*1e6]})()")
        check("flying to Andromeda stops just outside it", size < gap < size * 12, f"{gap / size:.1f} times its radius away")
        page.click("[data-p=star]")
        page.fill("#q", "MoM-z14")
        page.click("#qgo")
        page.wait_for_timeout(13000)
        text = page.inner_text("#cb")
        there = page.inner_text("#where") + ". " + page.inner_text("#sub")
        check("the farthest galaxy can be visited", "billion" in text and "13.5 billion" in there and "MoM-z14" in there, there)
        check("no Fly there button for the place we are at", not page.is_visible("#cgo"))
        finite = page.evaluate("[...sky.cam.p,...sky.cam.f,...sky.cam.U].every(Number.isFinite)")
        check("the camera stays valid out there", finite)
        page.evaluate("()=>{const e=document.getElementById('gl').getContext('webgl2').getExtension('WEBGL_lose_context');e.loseContext();setTimeout(()=>e.restoreContext(),300)}")
        page.wait_for_timeout(2500)
        check("the galaxies come back after a graphics reset", not page.evaluate("document.getElementById('gl').getContext('webgl2').isContextLost()"))

        # what a search answers when it isn't a star or a galaxy
        page.click("[data-p=star]")
        page.fill("#q", "Mars")
        page.click("#qgo")
        check("searching for Mars opens its planet view", page.is_visible("#solar") and page.inner_text("#world-name") == "Mars")
        page.click("#solar-close")
        for word, answer in {"Pluto": "left out", "Orion Nebula": "cloud of gas", "M42": "cloud of gas", "zzz": "isn't in the catalogs"}.items():
            page.fill("#q", word)
            page.click("#qgo")
            check(f"searching for {word} gets an answer", answer in page.inner_text("#match-title"), page.inner_text("#match-title"))
        names = page.evaluate(
            "['LMC','M13','M11','M45','Hercules Cluster','M31','M100','M10'].map(n=>{document.getElementById('q').value=n;const i=sky.find();return i==null?'nothing':sky.label(i)})"
        )
        want = ["Large Magellanic Cloud", "Hercules Globular Cluster (M13)", "Wild Duck Cluster (M11)", "Pleiades", "Hercules Cluster", "Andromeda Galaxy", "M100", "M10"]
        check("short names and Messier numbers find the right thing", all(n.startswith(w) for n, w in zip(names, want)), str(names))
        page.close()

        # the slider from the keyboard
        page = fresh()
        page.click("[data-p=out]")
        page.focus("#od")
        page.keyboard.press("PageUp")
        page.keyboard.press("PageUp")
        page.wait_for_timeout(300)
        goal = page.evaluate("10**sky.trip.goal*sky.LY")
        check("Page Up moves the slider one stop at a time", 2500 < goal < 3500, f"{goal:.0f} light-years")
        page.keyboard.press("ArrowRight")
        check("an arrow key moves it a little", goal * 1.1 < page.evaluate("10**sky.trip.goal*sky.LY") < goal * 2)
        check("a screen reader hears a place or a date", len(page.get_attribute("#od", "aria-valuetext")) > 3, page.get_attribute("#od", "aria-valuetext"))
        page.close()

        # scrolling out from the ground
        page = fresh()
        page.mouse.move(450, 200)
        for _ in range(12):
            page.mouse.wheel(0, 200)
            page.wait_for_timeout(40)
        page.wait_for_function("Math.hypot(...sky.cam.p)*sky.LY>30", timeout=20000)
        check("scrolling out from the ground leaves Earth", True)
        page.close()

        # every button on the screen, on a phone held both ways and on a small laptop
        for name, size in {"a phone": (360, 640), "a phone on its side": (740, 360), "a small laptop": (1024, 600)}.items():
            page = fresh(None, size=size, has_touch=True)
            out = (
                "[...document.querySelectorAll('button,input,select')].filter(e=>{if(e.closest('dialog')||!e.checkVisibility({visibilityProperty:true}))return false;"
                "const r=e.getBoundingClientRect();return r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1}).map(e=>e.textContent||e.id)"
            )
            bad = {"start": page.evaluate(out)}
            page.click("#free")
            for tab in page.evaluate("[...document.querySelectorAll('[data-p]')].map(e=>e.dataset.p)"):
                page.click(f"[data-p={tab}]")
                page.wait_for_timeout(120)
                bad[tab] = page.evaluate(out)
            check(f"every button is on the screen on {name}", not any(bad.values()), str({k: v for k, v in bad.items() if v}))
            page.click("[data-p=star]")
            page.fill("#q", "Vega")
            page.click("#qgo")
            page.wait_for_timeout(300)
            clear = page.evaluate("document.getElementById('card').getBoundingClientRect().bottom<=document.getElementById('dock').getBoundingClientRect().top+1")
            check(f"the card leaves the controls uncovered on {name}", clear and page.is_visible("#card"))
            page.close()

        page = browser.new_page()
        page.route("**/deep.csv", lambda r: r.fulfill(status=404, body=""))
        page.goto(url)
        page.wait_for_function("!document.getElementById('start').disabled", timeout=60000)
        page.click("#free")
        page.wait_for_timeout(2500)
        page.click("[data-p=out]")
        page.click("#allout")
        check("a missing catalog is explained and the stars still work", "didn't load" in page.inner_text("#say") and page.evaluate("sky.S.n") > 1e5, page.inner_text("#say"))
        page.close()

    if "pinch" in PARTS:
        # a trackpad pinch, the way Safari reports it: spreading two fingers zooms in, closing them zooms out and leaves Earth
        pinch = (
            "(to,steps)=>{const o=document.getElementById('over');let kept=0;const send=(k,s)=>{const e=new Event(k,{cancelable:true,bubbles:true});e.scale=s;"
            "if(o.dispatchEvent(e))kept++};send('gesturestart',1);for(let i=1;i<=steps;i++)send('gesturechange',1+(to-1)*i/steps);send('gestureend',to);return[sky.cam.fov,kept]}"
        )
        page = fresh()
        wide = page.evaluate("sky.cam.fov")
        near, kept = page.evaluate(f"({pinch})(2,8)")
        back, _ = page.evaluate(f"({pinch})(.5,8)")
        check("pinching open on a trackpad in Safari zooms in, by the same amount as closing zooms out", near < wide * 0.7 and abs(back - wide) < 0.5, f"{wide:.0f} to {near:.0f} to {back:.0f} degrees")
        check("a pinch does not enlarge the whole page", kept == 0)
        for _ in range(3):
            page.evaluate(f"({pinch})(.4,8)")
        page.wait_for_function("Math.hypot(...sky.cam.p)*sky.LY>30", timeout=20000)
        check("pinching closed on the ground leaves Earth", True)
        page.close()

        # the same pinch zooms by the same amount in Chrome as in Safari, on the ground and beside a star
        def in_chrome(page, scale):
            page.context.new_cdp_session(page).send("Input.synthesizePinchGesture", dict(x=450, y=150, scaleFactor=scale, relativeSpeed=900, gestureSourceType="mouse"))
            page.wait_for_timeout(300)

        page = fresh()
        page.wait_for_timeout(500)
        in_chrome(page, 2)
        chrome = page.evaluate("sky.cam.fov")
        page.close()
        page = fresh()
        page.wait_for_timeout(500)
        page.evaluate(f"({pinch})(2,8)")
        safari = page.evaluate("sky.cam.fov")
        check("a trackpad pinch is as strong in Chrome as in Safari", abs(chrome - safari) < 1, f"{wide:.0f} to {chrome:.1f} and {safari:.1f} degrees")
        page.evaluate("()=>{const e=new WheelEvent('wheel',{deltaY:100,ctrlKey:true,bubbles:true,cancelable:true});document.getElementById('over').dispatchEvent(e)}")
        check("one click of a mouse wheel with Ctrl held is still a small step", 1.05 < page.evaluate("sky.cam.fov") / safari < 1.15)
        page.close()

        # a pinch on the opening screen starts "Look around" and zooms, whichever way the browser reports it; a brush of the fingers does not
        shut = "document.getElementById('intro').hidden"
        page = fresh(None)
        page.evaluate(f"({pinch})(1.03,4)")
        check("a brush of the fingers leaves the opening screen alone", not page.evaluate(shut) and abs(page.evaluate("sky.cam.fov") - wide) < 0.1)
        page.evaluate(f"({pinch})(1.6,8)")
        near = page.evaluate("sky.cam.fov")
        page.wait_for_timeout(600)
        check("a pinch on the opening screen in Safari zooms the sky", page.evaluate(shut) and near < wide * 0.8 and abs(page.evaluate("sky.cam.fov") - near) < 0.5, f"{wide:.0f} to {near:.0f} degrees")
        check("sound waits for the first click", page.evaluate("!sky.audio.ac"))
        page.click("[data-p=out]")
        page.click("#allout")
        page.wait_for_function("sky.audio.ac&&sky.audio.ac.state==='running'", timeout=5000)
        check("sound starts at the first click after a pinch", True)
        page.close()
        for how, size, touch in (("trackpad in Chrome", (1280, 800), False), ("touch screen", (390, 844), True)):
            page = fresh(None, size=size, has_touch=touch)
            r = page.evaluate("(()=>{const r=document.querySelector('#intro p:not(#tag)').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()")
            page.context.new_cdp_session(page).send("Input.synthesizePinchGesture", dict(x=r[0], y=r[1], scaleFactor=1.8, relativeSpeed=900, gestureSourceType="touch" if touch else "mouse"))
            page.wait_for_function("sky.cam.fov<70", timeout=5000)
            check(f"a pinch over the opening text zooms the sky, on a {how}", page.evaluate(shut) and page.evaluate("visualViewport.scale") == 1)
            page.close()

    if "flight" in PARTS:
        page = fresh()
        page.click("[data-p=out]")
        go(page, 3, 1500)
        page.wait_for_function("!document.getElementById('send').disabled", timeout=20000)
        page.click("#send")
        check("manual flashes play arrival tones", page.evaluate("sky.flare.notes.some(Boolean)"))
        page.wait_for_timeout(3000)
        ball = page.evaluate("sky.sphere")
        page.wait_for_timeout(1500)
        check("a flash from home spreads", page.evaluate("sky.sphere") > ball > 0)
        check("it says how long the light has taken", "After" in page.inner_text("#tick"), page.inner_text("#tick"))
        page.wait_for_function("!sky.flare", timeout=20000)
        go(page, 7, 1500)
        page.wait_for_function("!document.getElementById('send').disabled", timeout=20000)
        page.click("#send")
        page.wait_for_function("document.getElementById('tick').textContent.includes('never')", timeout=30000)
        ball = page.evaluate("sky.sphere/1e6/sky.far.EDGE")
        check("a flash slows down and stops at the limit", 0.97 < ball <= 1, f"{ball:.1%} of the limit")
        page.close()

        # the whole flight, on a clock that runs four times faster
        page = browser.new_page(viewport={"width": 900, "height": 640})
        page.on("pageerror", lambda e: check("no script errors", False, str(e)))
        page.add_init_script(
            "{const st=setTimeout,now=performance.now.bind(performance),raf=requestAnimationFrame;"
            "window.setTimeout=(f,ms,...a)=>st(f,ms/4,...a);performance.now=()=>now()*4;"
            "window.requestAnimationFrame=f=>raf(t=>f(t*4))}"
        )
        page.goto(url)
        page.wait_for_function("window.sky&&sky.far.ready", timeout=60000)
        page.click("#free")
        page.evaluate("()=>{window.seen=[];const w=document.getElementById('say');new MutationObserver(()=>seen.push(w.textContent)).observe(w,{childList:true})}")
        page.click("[data-p=out]")
        page.click("#allout")
        page.wait_for_timeout(500)
        check("the long flight hides the other controls", not page.is_visible("#tabs") and page.is_visible("#skip"))
        page.wait_for_function("seen.some(s=>s.includes('oldest light there is'))", timeout=150000)
        page.wait_for_function("seen.some(s=>s.includes('under your feet'))", timeout=60000)
        level = page.evaluate("sky.alt(sky.norm(sky.cam.U))")
        check("the long flight reaches the oldest light and lands level at home", level > 89.9)
        check("the controls come back afterwards", page.is_visible("#tabs") and not page.is_visible("#skip"))
        page.click("#allout")
        page.wait_for_timeout(1000)
        page.click("#skip")
        page.wait_for_timeout(400)
        a = page.evaluate("[...sky.cam.p]")
        page.wait_for_timeout(1500)
        b = page.evaluate("p=>Math.hypot(...sky.cam.p.map((x,i)=>x-p[i]))/Math.hypot(...p)", a)
        check("Stop here stops the flight", b < 0.2 and not page.evaluate("sky.flying"), f"moved {b:.1%}")
        page.close()

        # other ways to end it: each must stop the flight, bring the controls back and leave nothing playing
        page = fresh("#start")
        check("the first button starts the flight", page.evaluate("sky.flying") and page.is_visible("#skip"))

        def ended(how):
            page.wait_for_timeout(700)
            check(f"{how} ends the flight", not page.evaluate("sky.flying||!!sky.flare") and page.is_visible("#tabs") and not page.is_visible("#skip"))

        page.wait_for_function("!!sky.flare", timeout=30000)
        check("guided flashes keep the arrivals without scheduling tones",
              page.evaluate("sky.flare.m.length > 0 && sky.flare.notes.length === 0"))
        page.wait_for_function("sky.sphere > 0 && sky.flare?.k > 0", timeout=15000)
        page.keyboard.press("Escape")
        ended("Escape during a flash")
        page.evaluate("() => { sky.sendFlash('near'); }")
        check("arrival tones return after leaving the journey", page.evaluate("sky.flare.notes.some(Boolean)"))
        page.click("#allout")
        page.wait_for_timeout(1200)
        page.keyboard.down("w")
        page.wait_for_timeout(200)
        page.keyboard.up("w")
        ended("flying by hand")
        page.click("#allout")
        page.wait_for_timeout(800)
        page.evaluate("()=>sky.visit(sky.id('Vega'))")
        ended("flying to a star")
        page.wait_for_timeout(9000)
        near = page.evaluate("(()=>{const q=sky.pos(sky.id('Vega'),sky.cam.y);return Math.hypot(...q.map((x,i)=>x-sky.cam.p[i]))})()")
        check("and the flight does not pull the camera back", near < 5, f"{near:.2f} parsecs from Vega")
        page.close()
    browser.close()

print("\nAll checks passed." if not failed else f"\n{len(failed)} failed.")
raise SystemExit(bool(failed))
