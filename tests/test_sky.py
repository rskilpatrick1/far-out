"""Checks the astronomy against an independent library, then checks bugs that were fixed stay fixed.

pip install playwright ephem
playwright install chromium
python3 tests/test_sky.py            all of it
python3 tests/test_sky.py places     one part: places, map, music, button or welcome
"""

import datetime
import functools
import http.server
import math
import os
import sys
import threading
from pathlib import Path

import ephem
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
# draws without a graphics chip, so it runs anywhere; set GPU=1 to use the chip, which is much faster
SLOW = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
FLAGS = ["--enable-gpu", "--ignore-gpu-blocklist"] if os.environ.get("GPU") else SLOW
PARTS = sys.argv[1:] or ["places", "map", "music", "button", "welcome", "planets", "finder"]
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

    def fresh(start="#free", size=(900, 640), **options):
        page = browser.new_page(viewport={"width": size[0], "height": size[1]}, **options)
        page.on("pageerror", lambda e: check("no script errors", False, str(e)))
        page.goto(url)
        page.wait_for_function("!document.getElementById('start').disabled", timeout=60000)
        if start:
            page.click(start)
            page.wait_for_timeout(300)
        return page

    def drag(page, dx, dy, x=450, y=200):
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=5)
        page.mouse.up()

    def click_star(page):
        page.mouse.click(*page.evaluate(
            "(()=>{for(let y=70;y<innerHeight;y+=7)for(let x=20;x<innerWidth-20;x+=7)"
            "if(document.elementFromPoint(x,y).id==='over'&&sky.pick(x,y,8)>=0)return[x,y]})()"
        ))

    # true once nothing plays and the button to stop it is gone
    QUIET = "!sky.pulses.length&&!sky.flare&&document.getElementById('stop').hidden"

    if "finder" in PARTS:
        for width,height in [(320,568),(390,844),(740,360),(1280,800)]:
            page = fresh(size=(width,height), has_touch=True, is_mobile=width<900, reduced_motion="reduce")
            page.wait_for_function("sky.far.ready")
            assert page.is_visible("#p-star") and not page.is_visible("#fly")
            assert page.locator("#browse button").count()==4
            page.tap("#browse-stars")
            check(f"plain-language star choices at {width}", "North Star" in page.inner_text("#matches"))
            page.tap("#browse-cons")
            assert page.locator("#matches button").count()<=9
            assert page.locator("#matches [data-constellation=Ori] svg circle").count()>4
            assert page.evaluate("document.querySelector('#p-star').scrollWidth <= document.querySelector('#p-star').clientWidth")
            page.tap("[data-constellation=Ori]")
            assert page.inner_text("#con-name")=="Orion"
            page.tap("#members")
            page.locator("#matches button",has_text="Rigel").tap()
            assert "Rigel" in page.inner_text("#cn")
            page.tap("#see-pattern")
            check(f"Orion to Rigel and back at {width}",page.inner_text("#con-name")=="Orion" and page.is_visible("#flash"))
            page.tap("#con")
            page.tap("#all-cons")
            assert page.locator("#matches button").count()==88
            page.fill("#q","Big Dipper")
            page.press("#q","Enter")
            assert page.inner_text("#con-name")=="Ursa Major"
            page.tap("[data-p=star]")
            page.fill("#q","Andromeda")
            page.press("#q","Enter")
            check(f"ambiguous names offer both choices at {width}",page.is_visible("#matches [data-constellation=And]") and
                  page.is_visible("#matches [data-kind=galaxies]") and not page.is_visible("#card"))
            page.tap("#browse-galaxies")
            assert "Milky Way" in page.inner_text("#matches") and "Andromeda" in page.inner_text("#matches")
            page.fill("#q","North Star")
            page.press("#q","Enter")
            assert "Polaris" in page.inner_text("#cn")
            page.close()

    if "planets" in PARTS:
        page = fresh(None, (390, 844), has_touch=True, is_mobile=True, reduced_motion="reduce",
                     timezone_id="America/New_York")
        page.wait_for_function("sky.far.ready")
        names = page.evaluate("solarSystem.worlds.map(w=>w.name)")
        assert names == ["Mercury","Venus","Earth","Mars","Jupiter","Saturn","Uranus","Neptune"]
        worst = delay = 0
        for ms in [page.evaluate("sky.nine")] + [
            datetime.datetime(y,m,1,tzinfo=datetime.timezone.utc).timestamp()*1000
            for y in (2000,2026,2045) for m in (1,4,7,10)
        ]:
            instant = datetime.datetime.fromtimestamp(ms/1000, datetime.timezone.utc)
            positions = page.evaluate("t=>solarSystem.positions(t)", ms)
            for name, obj in zip(names, positions):
                if name == "Earth":
                    assert obj["dir"] is None and 480 < obj["seconds"] < 520
                    continue
                body = getattr(ephem,name)(instant)
                x,y,z = obj["dir"]
                observed = math.atan2(y,x), math.asin(z)
                worst = max(worst, math.degrees(ephem.separation(observed,(body.a_ra,body.a_dec))))
                delay = max(delay, abs(obj["seconds"] - body.earth_distance*499.005))
        check("planet directions match PyEphem", worst < .5, f"worst {worst:.3f} degrees")
        check("planet light times match PyEphem", delay < 15, f"worst {delay:.1f} seconds")
        page.tap("#planets")
        page.wait_for_function("document.querySelector('#globe').style.opacity==='1'")
        check("starts with Saturn", page.inner_text("#world-name") == "Saturn")
        for i,name in enumerate(names):
            page.tap(f'[data-index="{i}"]')
            page.wait_for_function("document.querySelector('#globe').style.opacity==='1'")
            assert page.inner_text("#world-name")==name
            assert page.inner_text("#world-light") and page.inner_text("#world-size")
            assert page.is_visible("#locate-world")==("below" not in page.inner_text("#world-sky"))
        page.tap("#world-sound")
        page.wait_for_function("sky.audio.ac?.state==='running'")
        page.keyboard.press("Escape")
        page.wait_for_selector("#solar",state="hidden")
        check("closing the globes restores the opening sky", page.is_visible("#intro"))
        page.tap("#free")
        # Choose a body above the horizon on the test date.
        j = page.evaluate("""() => solarSystem.positions(sky.nine).reduce((best,o,i) =>
          o.dir && sky.alt(o.dir)>best.alt ? {i,alt:sky.alt(o.dir)} : best, {i:-1,alt:0}).i""")
        if j >= 0:
            page.fill("#q",names[j])
            page.press("#q","Enter")
            assert page.inner_text("#world-name")==names[j]
            page.tap("#locate-world")
            page.wait_for_function("i=>sky.cam.f.reduce((v,x,k)=>v+x*solarSystem.positions(sky.nine)[i].dir[k],0)>.995",arg=j)
            page.wait_for_timeout(350)
            check("Find in sky points at the planet", names[j] in page.inner_text("#say"))
            if page.evaluate("sky.alt(sky.cam.f)") < 84:
                page.touchscreen.tap(195,422)
                page.wait_for_selector("#solar")
                check("the sky marker opens the matching globe",page.inner_text("#world-name")==names[j])
                page.tap("#solar-close")
        page.close()

    if "welcome" in PARTS:
        # Use a real, visible member of tonight's constellation. No setup click.
        for touch, size in [(True, (390, 844)), (False, (1200, 750))]:
            page = fresh(None, size, has_touch=touch, is_mobile=touch)
            page.wait_for_function("sky.far.ready")
            hit = page.evaluate("""() => {
              const [right, up, forward] = sky.basis();
              const dot = (a,b) => a.reduce((n,x,k) => n+x*b[k],0);
              const f = innerHeight/2/Math.tan(sky.cam.fov*Math.PI/360)/(innerHeight>innerWidth?1.22:1);
              for (const i of sky.star0.ids) {
                const p = sky.pos(i,sky.cam.y), z = dot(p,forward);
                const x = innerWidth/2 + f*dot(p,right)/z, y = innerHeight/2 - f*dot(p,up)/z;
                if (z>0 && y>90 && y<innerHeight*.6 && x>12 && x<innerWidth-12 &&
                    document.elementFromPoint(x,y).id==='over' && sky.pick(x,y,26)===i)
                  return [x,y,sky.label(i)];
              }
            }""")
            assert hit, "No visible opening constellation star"
            x, y, name = hit
            (page.touchscreen.tap if touch else page.mouse.click)(x, y)
            page.wait_for_function("sky.audio.ac?.state==='running' && !document.getElementById('card').hidden")
            check(f"first {'tap' if touch else 'click'} opens the right star and starts sound",
                  page.inner_text("#cn") == name and not page.is_visible("#intro"), name)
            check("four sky tools stay accessible", page.locator("#tabs button:visible").count() == 4)
            page.click("#ensemble")
            check("play the selected constellation directly", page.is_visible("#p-con") and page.is_visible("#stop"))
            page.click("#stop")
            page.click("#tour")
            check("guided listening can be started and skipped", page.is_visible("#skip") and not page.is_visible("#tabs"))
            page.click("#skip")
            check("skipping returns the navigation", page.is_visible("#tabs"))
            page.close()

        page = fresh(reduced_motion="reduce")
        page.click("[data-p=light]")
        page.click("#precision")
        page.fill("#eventDate", "2000-02-29")
        page.click("#bgo")
        page.wait_for_function("document.getElementById('msg').textContent.includes('reached')")
        expected = (datetime.date.today() - datetime.date(2000, 2, 29)).days / 365.25
        check("an exact leap-day date uses elapsed days", abs(page.evaluate("sky.sphere*sky.LY") - expected) < 1e-6)
        check("the date stays out of storage and the URL",
              page.evaluate("![location.href,JSON.stringify(localStorage),JSON.stringify(sessionStorage)].some(s=>s.includes('2000-02-29'))"))
        page.fill("#eventDate", "2999-01-01")
        check("future dates are rejected", not page.evaluate("document.getElementById('eventDate').checkValidity()"))
        page.click("[data-p=light]")
        check("closing Your light clears its sphere", not page.is_visible("#p-light") and page.evaluate("sky.sphere") == 0)
        page.close()

    if "places" in PARTS:
        # the sky is right, wherever the viewer is
        zones = {
            "America/New_York": "Newport",
            "Asia/Tokyo": "Tokyo",
            "Asia/Calcutta": "Mumbai",
            "Australia/Sydney": "Sydney",
        }
        for zone, city in zones.items():
            page = fresh(None, timezone_id=zone)
            named = page.inner_text("#where").startswith(city)
            check(f"a viewer in {zone} starts in {city}", page.evaluate("sky.place.short") == city and named)
            if city == "Tokyo":  # also check a place chosen by hand
                page.evaluate("sky.setPlace({short:'Quito',full:'Quito',lat:-0.22,lon:-78.5,tz:'America/Guayaquil'})")
            place = page.evaluate("sky.place")
            here = ephem.Observer()
            here.lat, here.lon, here.pressure = str(place["lat"]), str(place["lon"]), 0
            when = datetime.datetime.fromtimestamp(page.evaluate("sky.nine") / 1000, datetime.timezone.utc)
            here.date = when.strftime("%Y/%m/%d %H:%M:%S")
            worst = 0
            for name in ("Sirius", "Betelgeuse", "Rigel", "Capella", "Polaris", "Vega", "Deneb", "Procyon"):
                alt, az = page.evaluate(
                    "n=>{const d=sky.norm(sky.pos(sky.id(n),sky.cam.y));return[sky.alt(d),sky.az(d)]}", name
                )
                star = ephem.star(name)
                star.compute(here)
                worst = max(
                    worst, math.degrees(ephem.separation((math.radians(az), math.radians(alt)), (star.az, star.alt)))
                )
            check(f"star positions over {place['short']} agree with PyEphem", worst < 0.05, f"worst {worst:.3f} degrees")
            page.close()

        page = fresh()
        page.click("#plc")
        page.fill("#city", "sao paulo")
        page.wait_for_function("document.querySelector('#hits button')", timeout=20000)
        page.click("#hits button")
        page.wait_for_timeout(5000)
        level = page.evaluate("sky.alt(sky.norm(sky.cam.U))")
        check(
            "choosing a city moves there and lands level",
            page.evaluate("sky.place.short") == "São Paulo" and level > 89.9,
        )
        page.reload()
        page.wait_for_function("!document.getElementById('start').disabled", timeout=60000)
        check("the chosen city is remembered", page.evaluate("sky.place.short") == "São Paulo")
        page.close()

        page = fresh(None, geolocation={"latitude": 41.4712, "longitude": -71.3012}, permissions=["geolocation"])
        page.click("#plc2")
        page.click("#gps")
        page.wait_for_function("!document.getElementById('place').open", timeout=20000)
        check(
            "exact location is used, rounded and named",
            page.evaluate("[sky.place.short,sky.place.lat]") == ["Newport", 41.47],
        )
        page.close()

        page = browser.new_page()
        page.clock.set_fixed_time(datetime.datetime(2026, 12, 21, 20, tzinfo=datetime.timezone.utc))
        page.goto(url)
        page.wait_for_function("!document.getElementById('start').disabled", timeout=60000)
        first = page.inner_text("#sub")
        page.clock.set_fixed_time(datetime.datetime(2026, 12, 23, 20, tzinfo=datetime.timezone.utc))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        check("the date moves on by itself", "21" in first and "December 23" in page.inner_text("#sub"))
        page.close()

    if "map" in PARTS:
        page = fresh(None)
        ids = page.evaluate("[...document.querySelectorAll('[id]')].map(e=>e.id)")
        check("no two parts of the page share an id", len(ids) == len(set(ids)))
        check("all stars and constellations load", page.evaluate("[sky.S.n,sky.cons.length]") == [109608, 88])
        away = page.evaluate("sky.pos(sky.id('sirius'),0).reduce((a,x)=>a+x*x,0)**.5*sky.LY")
        check("Sirius is 8.6 light-years away", abs(away - 8.6) < 0.05, f"{away:.2f}")
        page.close()

        page = fresh()
        page.click("[data-p=con]")
        page.click("#views")
        page.click("#side")
        page.wait_for_timeout(700)
        drag(page, 60, 0)
        page.wait_for_timeout(3500)
        check("dragging during take-off does not strand you", page.evaluate("sky.cam.rho") == 0)
        page.close()

        page = fresh()
        page.click("[data-p=con]")
        page.click("#views")
        page.click("#lines")
        page.keyboard.down("w")
        page.wait_for_timeout(3000)
        page.keyboard.up("w")
        check("W flies after a button was clicked", page.evaluate("Math.hypot(...sky.cam.p)") > 0.5)
        page.close()

        page = fresh()
        page.click("[data-p=light]")
        page.fill("#by", "1700")
        page.click("#bgo")
        page.wait_for_timeout(3500)
        page.fill("#by", "1969")
        page.click("#bgo")
        drag(page, 60, 0)
        page.wait_for_function("document.getElementById('msg').textContent.includes('reached')", timeout=20000)
        years = page.evaluate("sky.sphere*sky.LY")
        check(
            "the newest birth year wins, even if you drag",
            years < 400 and "1969" in page.inner_text("#say"),
            f"{years:.1f} ly",
        )
        page.close()

        page = fresh()
        overhead = page.evaluate(
            "sky.cons.map(c=>[sky.alt(sky.norm(sky.conCentre(c))),c.id]).sort((a,b)=>b[0]-a[0])[0][1]"
        )
        page.click("[data-p=con]")
        page.click("#con")
        page.click("#all-cons")
        page.click(f'[data-constellation="{overhead}"]')
        page.wait_for_timeout(2600)
        before = page.evaluate("sky.alt(sky.cam.f)")
        for _ in range(4):
            drag(page, 0, -90, 450, 280)
        after = page.evaluate("sky.alt(sky.cam.f)")
        check("looking overhead does not jam the view", abs(after - before) > 25, f"{before:.0f} to {after:.0f} degrees")
        page.evaluate(
            "()=>{const e=document.getElementById('gl').getContext('webgl2').getExtension('WEBGL_lose_context');"
            "e.loseContext();setTimeout(()=>e.restoreContext(),300)}"
        )
        page.wait_for_timeout(1500)
        lost = page.evaluate("document.getElementById('gl').getContext('webgl2').isContextLost()")
        check("the picture comes back after a graphics reset", not lost)
        page.close()

        def visit(page, name):
            if not page.is_visible("#p-star"):
                page.click("[data-p=star]")
            page.fill("#q", name)
            page.click("#qgo")

        page = fresh()
        page.click("[data-p=time]")
        page.wait_for_timeout(700)
        visit(page, "Vega")
        page.wait_for_timeout(9500)
        gap = page.evaluate(
            "(()=>{const q=sky.pos(sky.id('vega'),sky.cam.y);return Math.hypot(...q.map((x,i)=>x-sky.cam.p[i]))})()"
        )
        check("the newest journey wins over Time", gap < 1, f"{gap:.3f} parsecs from Vega")
        page.click("[data-p=con]")
        page.click("#views")
        page.click("#front")
        page.wait_for_timeout(8000)
        check("Find the Sun is not offered at the Sun", not page.is_visible("#csun"))
        page.close()

        page = fresh()
        page.click("[data-p=light]")
        page.click("#bgo")
        page.wait_for_timeout(3300)
        page.click("[data-p=star]")
        page.wait_for_timeout(200)
        start = page.evaluate("[...sky.cam.p]")
        page.wait_for_timeout(3000)
        moved = page.evaluate("p=>Math.hypot(...sky.cam.p.map((x,i)=>x-p[i]))", start)
        check("leaving Your light stops its flight", moved < 0.5, f"{moved:.2f} parsecs")
        page.click("[data-p=light]")
        page.fill("#by", "1645")
        page.click("#bgo")
        page.wait_for_function("document.getElementById('msg').textContent.includes('reached')", timeout=30000)
        lit = page.evaluate(
            "(()=>{let n=0;for(let i=0;i<sky.S.n;i++)if(i!==sky.S.sol&&!sky.S.est[i]"
            "&&Math.hypot(...sky.pos(i,sky.cam.y))<sky.sphere)n++;return n})()"
        )
        check("the light count matches the stars lit", f"{lit:,} " in page.inner_text("#msg"), f"{lit:,}")
        page.click("[data-p=con]")
        page.click("#views")
        page.click("#front")
        page.wait_for_timeout(8500)
        page.click("[data-p=star]")
        page.click("#flight-tools")
        page.click("#orb")
        page.wait_for_timeout(1500)
        drag(page, 80, 20)
        size = page.evaluate("Math.hypot(...sky.cam.f)")
        check("orbiting at the Sun keeps a valid direction", abs(size - 1) < 1e-3, f"length {size:.4f}")
        page.close()

        page = fresh()
        dim = page.evaluate(
            "(()=>{const S=sky.S,c=sky.cam;for(let i=0;i<9000;i++){const q=sky.norm(sky.pos(i,c.y)),a=sky.alt(q);"
            "if(a>2&&a<6&&sky.appMag(i)>6&&sky.appMag(i)<6.8){c.f=q;return i}}})()"
        )
        page.wait_for_timeout(300)
        hit = page.evaluate(
            "i=>{for(let y=0;y<innerHeight;y+=6)for(let x=innerWidth/2-12;x<=innerWidth/2+12;x+=6)"
            "if(sky.pick(x,y,8)===i)return true;return false}",
            dim,
        )
        check("a star too dim to draw cannot be clicked", not hit)
        visit(page, "61 Cyg")
        check("paired stars offer both catalog entries",page.locator("#matches button").count()==2)
        page.locator("#matches button",has_text="HIP 104214").click()
        check("paired stars show their catalog number", "HIP 104214" in page.inner_text("#cn"))
        page.click("[data-p=time]")
        page.wait_for_timeout(600)
        page.evaluate("()=>{const e=document.getElementById('yr');e.value=100000;e.dispatchEvent(new Event('input'))}")
        page.wait_for_timeout(500)
        check("the star card follows the year", "In the year 102," in page.inner_text("#cb"))
        page.close()

        page = browser.new_page()
        source = (ROOT / "sky.js").read_text(encoding="utf-8")
        broken = source.replace("out vec2 q;void main(){", "out vec2 q;void main(){oops;")
        page.route("**/sky.js", lambda r: r.fulfill(body=broken, content_type="text/javascript"))
        page.goto(url)
        page.wait_for_timeout(1500)
        check("a graphics failure is explained", broken != source and "graphics didn't start" in page.inner_text("#sub"))
        page.close()

    if "music" in PARTS:
        # anything that plays can be stopped, from any tool, and the sound really stops
        level = (
            "ms=>new Promise(done=>{const{ac,out}=sky.audio,a=ac.createAnalyser(),f=new Float32Array(a.fftSize=4096);out.connect(a);let e=0,n=0;"
            "const id=setInterval(()=>{a.getFloatTimeDomainData(f);for(const x of f){e+=x*x;n++}},40);"
            "setTimeout(()=>{clearInterval(id);out.disconnect(a);done(10*Math.log10(e/n+1e-12))},ms)})"
        )

        page = fresh()
        page.click("[data-p=con]")
        check("there is nothing to stop before anything plays", page.evaluate(QUIET))
        page.wait_for_timeout(1500)
        hum = page.evaluate(level, 3600)
        page.click("#loop")
        page.wait_for_timeout(300)
        page.click("#con")
        page.click("#all-cons")
        page.click("[data-constellation=Lyr]")
        page.click("[data-p=star]")
        page.wait_for_timeout(1500)
        loud = page.evaluate(level, 3600)
        check("a loop can still be stopped after choosing another constellation and another tool", page.is_visible("#stop") and page.evaluate("sky.pulses.length") == 1)
        page.click("#stop")
        page.wait_for_timeout(1000)
        after = page.evaluate(level, 3600)
        check("Stop the music stops the loop", page.evaluate(QUIET) and "Looping" not in page.inner_text("#cap"))
        check("the notes stop sounding, and only the background hum is left", loud > hum + 5 and abs(after - hum) < 2, f"{hum:.0f} before, {loud:.0f} playing, {after:.0f} dB after")
        page.click("[data-p=con]")
        page.click("#loop")
        page.click("#loop")
        page.wait_for_timeout(200)
        check("pressing Loop again stops it too", page.evaluate(QUIET) and "Looping" not in page.inner_text("#cap"))
        page.click("#flash")
        click_star(page)
        page.wait_for_timeout(300)
        both = page.is_visible("#stop") and page.is_visible("#card")
        page.keyboard.press("Escape")
        page.wait_for_timeout(100)
        check("Escape stops the music and leaves the star card open", both and page.evaluate(QUIET) and page.is_visible("#card"))
        page.keyboard.press("Escape")
        check("and closes the card the next time", not page.is_visible("#card"))
        page.click("#flash")
        page.wait_for_timeout(300)
        shown = page.is_visible("#stop")
        page.wait_for_function(QUIET, timeout=14000)
        check("the button goes away by itself when a constellation finishes", shown)
        page.close()

    if "button" in PARTS:
        page = fresh()
        page.wait_for_function("sky.far.ready", timeout=60000)
        page.click("[data-p=out]")
        page.evaluate("()=>sky.goStop(2,300)")
        page.wait_for_function("!document.getElementById('send').disabled", timeout=20000)
        page.click("#send")
        page.wait_for_timeout(1200)
        shown = page.is_visible("#stop") and page.evaluate("sky.sphere") > 0
        page.click("#stop")
        page.wait_for_timeout(200)
        check("a flash from home can be stopped", shown and page.evaluate(QUIET) and page.evaluate("sky.sphere") == 0 and "flash" not in page.inner_text("#cap"))
        page.evaluate("()=>sky.goStop(0,300)")
        page.wait_for_timeout(1500)
        page.click("[data-p=con]")
        page.click("#loop")
        page.evaluate("()=>sky.goStop(3,300)")
        page.wait_for_timeout(1500)
        page.click("#flash")  # flies home first, then plays
        page.wait_for_timeout(300)
        coming = page.evaluate("Math.hypot(...sky.cam.p)") > 3000
        page.click("#stop")
        page.wait_for_function("Math.hypot(...sky.cam.p)<1&&!sky.trip.on", timeout=20000)
        page.wait_for_timeout(1800)
        check("music stopped on the way home does not start on arrival", coming and page.evaluate(QUIET))
        page.click("[data-p=out]")
        page.click("#allout")
        page.wait_for_function("!!sky.flare", timeout=30000)
        page.wait_for_timeout(200)
        check("the long flight shows one button to stop, not two", page.is_visible("#skip") and not page.is_visible("#stop"))
        page.close()

        # the button can be reached at every size, with the star card open
        for name, size in (("a small phone", (320, 568)), ("a phone", (390, 844)), ("a phone on its side", (844, 390)), ("a laptop", (1280, 800))):
            page = fresh(size=size)
            page.click("[data-p=con]")
            page.click("#loop")
            click_star(page)
            page.wait_for_timeout(1500)
            r = page.evaluate("(()=>{const e=document.getElementById('stop'),r=e.getBoundingClientRect();return[r.left,r.top,innerWidth-r.right,innerHeight-r.bottom,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e]})()")
            check(f"nothing covers the button to stop the music on {name}", r[4] and min(r[:4]) >= 0, str([round(x) for x in r[:4]]))
            page.close()
    browser.close()

print("\nAll checks passed." if not failed else f"\n{len(failed)} failed.")
raise SystemExit(bool(failed))
