"use strict";
/* Far Out: a playable map of the real sky, out to the oldest light. Plain JavaScript and WebGL 2, no libraries.
   Distances are in parsecs unless a name says LY. far.js holds everything past the stars. */
{
  /* Where the page opens when the visitor's time zone is this one, or is unknown. Everyone else starts in the
     largest city in their own time zone, and anyone can choose a place, which this browser then remembers. */
  const HOME = { short: "Newport", full: "Newport, Rhode Island", lat: 41.49, lon: -71.31, tz: "America/New_York" };
  let PLACE = HOME, device = null;
  const TOTAL = 109608; /* rows in stars.csv, for the loading message */
  /* ---------- small helpers ---------- */
  const $ = (id) => document.getElementById(id);
  const LY = 3.26156,
    D2R = Math.PI / 180,
    NOW = new Date();
  const nowYear = NOW.getFullYear() + (NOW - new Date(NOW.getFullYear(), 0, 1)) / 3.15576e10;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len = (a) => Math.hypot(a[0], a[1], a[2]);
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const rot = (v, k, t) => {
    const c = Math.cos(t),
      s = Math.sin(t),
      x = cross(k, v),
      d = dot(k, v) * (1 - c);
    return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
  };
  const slerp = (a, b, t) => {
    const c = Math.max(-1, Math.min(1, dot(a, b)));
    if (c > 0.99999) return norm(b);
    let k = cross(a, b);
    if (len(k) < 1e-4) k = cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
    return norm(rot(a, norm(k), Math.acos(c) * t));
  };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
    ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const yearName = (y) => {
    y = Math.floor(y);
    return y > 0 ? (y >= 10000 ? fmt(y) : String(y)) : (1 - y >= 10000 ? fmt(1 - y) : String(1 - y)) + " BC";
  };
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

  /* ---------- stars ---------- */
  const CAP = 110000;
  const S = {
    n: 0,
    P: new Float32Array(CAP * 3),
    V: new Float32Array(CAP * 3),
    M: new Float32Array(CAP),
    CI: new Float32Array(CAP),
    C: new Uint8Array(CAP * 3),
    est: new Uint8Array(CAP),
    hip: new Int32Array(CAP),
    name: new Array(CAP),
    sol: -1,
  };
  const byHip = new Map(),
    byName = new Map();
  /* B-V colour to temperature, main-sequence calibration, interpolated */
  const TT = [
    [-0.32, 33000],
    [-0.3, 30500],
    [-0.278, 26000],
    [-0.215, 20600],
    [-0.178, 17000],
    [-0.156, 15700],
    [-0.109, 12500],
    [-0.07, 10700],
    [0, 9700],
    [0.074, 8840],
    [0.16, 8080],
    [0.294, 7220],
    [0.44, 6550],
    [0.53, 6180],
    [0.6, 5930],
    [0.65, 5772],
    [0.74, 5480],
    [0.816, 5270],
    [0.99, 4830],
    [1.134, 4440],
    [1.34, 4050],
    [1.42, 3850],
    [1.5, 3560],
    [1.63, 3210],
    [1.83, 3060],
    [2, 2810],
    [3, 2400],
  ];
  const temp = (ci, M) => {
    let t = TT[TT.length - 1][1];
    if (ci <= TT[0][0]) t = TT[0][1];
    else
      for (let i = 1; i < TT.length; i++)
        if (ci <= TT[i][0]) {
          const [a, p] = TT[i - 1],
            [b, q] = TT[i];
          t = p + ((q - p) * (ci - a)) / (b - a);
          break;
        }
    return M < -4
      ? Math.max(t, 3450)
      : M < 1.2 && ci > 1
        ? Math.max(t, ci < 1.5 ? 4700 - 1500 * (ci - 1) : ci < 1.7 ? 3950 - 1750 * (ci - 1.5) : 3500)
        : t;
  };
  /* bolometric correction, Flower 1996 as corrected by Torres 2010 */
  const BCf = (T) => {
    const x = Math.log10(T),
      p =
        x < 3.7
          ? [-19053.7291496456, 15514.4866764412, -4212.78819301717, 381.476328422343]
          : x < 3.9
            ? [-37051.0203809015, 38567.2629965804, -15065.1486316025, 2617.24637119416, -170.623810323864]
            : [
                -118115.450538963, 137145.973583929, -63623.3812100225, 14741.2923562646, -1705.87278406872,
                78.873172180499,
              ];
    return p.reduceRight((s, c) => s * x + c, 0);
  };
  const radius = (i) => {
    const T = temp(S.CI[i], S.M[i]),
      L = 10 ** (-0.4 * (S.M[i] + BCf(T) - 4.74));
    return Math.sqrt(L) * (5772 / T) ** 2;
  };
  const rgb = (T) => {
    const t = T / 100;
    let r, g, b;
    if (t <= 66) {
      r = 255;
      g = 99.47 * Math.log(t) - 161.12;
      b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
    } else {
      r = 329.7 * (t - 60) ** -0.1332;
      g = 288.12 * (t - 60) ** -0.0755;
      b = 255;
    }
    const a = (r + g + b) / 3,
      k = T < 5000 ? 2 : 1.6;
    return [r, g, b].map((v) => clamp(a + (v - a) * k, 30, 255));
  };
  const pos = (i, y) => {
    if (far.is(i)) return far.pos(i);
    const j = i * 3;
    return [S.P[j] + S.V[j] * y, S.P[j + 1] + S.V[j + 1] * y, S.P[j + 2] + S.V[j + 2] * y];
  };
  /* distance from the Sun today; every card, count and sound uses this, so they agree with the picture */
  const TODAY = nowYear - 2000;
  const distSun = (i) => len(pos(i, TODAY));
  /* fourteen names belong to two stars each, usually a close pair; those also show a catalog number */
  const twins = (i) => (S.name[i] && byName.get(S.name[i].toLowerCase())) || [i];
  const label = (i) =>
    far.is(i)
      ? far.nameOf(i)
      : i === S.sol
      ? "The Sun"
      : !S.name[i]
        ? S.hip[i]
          ? "HIP " + S.hip[i]
          : "Unnamed star"
        : twins(i).length < 2
          ? S.name[i]
          : `${S.name[i]} (${S.hip[i] ? "HIP " + S.hip[i] : "companion"})`;
  function addLine(t) {
    const f = t.split(",");
    if (f.length < 11 || f[0] === "x") return;
    const i = S.n,
      j = i * 3;
    if (i >= CAP) return;
    for (let k = 0; k < 3; k++) {
      S.P[j + k] = +f[k];
      S.V[j + k] = +f[k + 3] * 1e-7;
    }
    S.M[i] = +f[6];
    S.CI[i] = +f[7];
    S.hip[i] = +f[8] || 0;
    S.name[i] = f[9];
    S.est[i] = f[10] ? 1 : 0;
    const c = rgb(temp(S.CI[i], S.M[i]));
    S.C[j] = c[0];
    S.C[j + 1] = c[1];
    S.C[j + 2] = c[2];
    if (f[9] === "Sol") {
      S.sol = i;
      S.P[j] = S.P[j + 1] = S.P[j + 2] = 0;
    }
    if (S.hip[i] && !byHip.has(S.hip[i])) byHip.set(S.hip[i], i);
    if (f[9]) {
      const k = f[9].toLowerCase();
      if (byName.has(k)) byName.get(k).push(i);
      else byName.set(k, [i]);
    }
    S.n++;
  }

  /* ---------- where and when: 9 pm tonight at PLACE ---------- */
  let nine, dateText, sunAlt, ZEN, EAST, NORTH, planets;
  /* work out tonight's sky from the place and today's date there */
  function tonight(moment = null) {
    const read = (t) => {
      const p = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
          timeZone: PLACE.tz,
          year: "numeric",
          month: "numeric",
          day: "numeric",
          hour: "numeric",
          minute: "numeric",
          hourCycle: "h23",
        })
          .formatToParts(t)
          .map((x) => [x.type, +x.value]),
      );
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    };
    const d = new Date(read(new Date())),
      want = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 21);
    nine = want;
    for (let i = 0; i < 3; i++) nine += want - read(nine);
    if (moment !== null) nine = moment;
    planets = solarSystem.positions(nine);
    const days = nine / 864e5 + 2440587.5 - 2451545,
      LAT = PLACE.lat * D2R,
      lst = (280.46061837 + 360.98564736629 * days + PLACE.lon) * D2R;
    /* the catalog uses the sky's axes of the year 2000; undo Earth's slow wobble (precession) since then */
    const toJ2000 = (v) => {
      const T = days / 36525,
        a = (T / 3600) * D2R,
        ze = 2306.2181 * a,
        th = 2004.3109 * a,
        X = [0, 0, 1],
        Y = [0, 1, 0];
      return rot(rot(rot(v, X, -ze), Y, th), X, -ze);
    };
    ZEN = toJ2000([Math.cos(LAT) * Math.cos(lst), Math.cos(LAT) * Math.sin(lst), Math.sin(LAT)]);
    EAST = toJ2000([-Math.sin(lst), Math.cos(lst), 0]);
    NORTH = cross(ZEN, EAST);
    /* height of the Sun, to say so when the real sky would still be light */
    const g = (357.528 + 0.9856003 * days) * D2R,
      l = (280.46 + 0.9856474 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R,
      e = 23.439 * D2R,
      ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)),
      dec = Math.asin(Math.sin(e) * Math.sin(l));
    sunAlt = Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(lst - ra)) / D2R;
    dateText =
      new Date(nine).toLocaleDateString("en-US", {
        timeZone: PLACE.tz,
        month: "long",
        day: "numeric",
        year: "numeric",
      }) +
      (moment === null ? ", 9 pm" : " · Live") +
      (sunAlt > -0.8 ? ". The Sun is still up then, so these stars are behind the daylight" : "");
  }
  tonight();
  const alt = (d) => Math.asin(clamp(dot(d, ZEN), -1, 1)) / D2R,
    az = (d) => (Math.atan2(dot(d, EAST), dot(d, NORTH)) / D2R + 360) % 360;
  const compass = (a) =>
    ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(a / 45) % 8];

  /* ---------- camera ---------- */
  const cam = { p: [0, 0, 0], f: NORTH, U: ZEN, g: 1, rho: Math.PI / 2, fov: 72, y: nowYear - 2000 };
  let mode = "look",
    focus = null,
    vel = 0,
    hold = 0,
    W = 1,
    H = 1,
    DPR = 1,
    F = 1,
    moved = [0, 0, 0];
  const basis = () => {
    const r = norm(cross(cam.f, cam.U));
    return [r, cross(r, cam.f), cam.f];
  };
  let B = basis();
  const level = () => {
    cam.U = basis()[1];
  };

  /* Two independent animations: "view" moves and turns the camera, "earth" lifts off or lands.
   Steering by hand cancels only "view", so a take-off always finishes.
   Each journey also takes a number; when a newer journey or the person's hand takes over, the older one stops. */
  const runs = { view: 0, earth: 0 };
  let navId = 0,
    grounded = true,
    leaving = null;
  const takeOver = () => {
    runs.view++;
    navId++;
  };
  const journey = () => {
    takeOver();
    trip.on = false;
    const id = navId;
    return () => id === navId;
  };
  function tween(chan, ms, fn) {
    const id = ++runs[chan];
    if (calm) ms = Math.min(ms, 1);
    return new Promise((done) => {
      const t0 = performance.now();
      const step = () => {
        if (id !== runs[chan]) return done(false);
        const t = clamp((performance.now() - t0) / ms, 0, 1);
        fn(ease(t), t);
        if (t < 1) requestAnimationFrame(step);
        else done(true);
      };
      step();
    });
  }
  const onGround = () => grounded;
  /* point the camera along d; in space, carry "up" along so the view never flips over */
  function aim(d) {
    if (len(d) < 0.5) return;
    if (grounded) {
      cam.f = d;
      return;
    }
    const k = cross(cam.f, d),
      s = len(k);
    if (s > 1e-9) cam.U = rot(cam.U, mul(k, 1 / s), Math.atan2(s, dot(cam.f, d)));
    cam.f = d;
    cam.U = norm(add(cam.U, d, -dot(cam.U, d)));
  }
  /* roll the camera so that ref (normally the local zenith) is up, by the fraction e */
  function upright(e, ref = ZEN) {
    const u = add(ref, cam.f, -dot(ref, cam.f));
    if (len(u) > 0.05) cam.U = slerp(cam.U, norm(u), e);
  }
  function leave(ms = 2600) {
    if (cam.rho <= 0 && !grounded) return Promise.resolve(true);
    if (leaving) return leaving;
    level();
    grounded = false;
    const r0 = cam.rho,
      g0 = cam.g,
      f0 = cam.fov;
    const run = tween("earth", ms, (e, t) => {
      cam.g = g0 * (1 - clamp(t * 2.2, 0, 1));
      cam.rho = t < 1 ? r0 * (1 - e) ** 1.6 : 0;
      cam.fov = f0 + (58 - f0) * e;
    }).then((ok) => {
      if (leaving === run) leaving = null;
      return ok;
    });
    return (leaving = run);
  }
  function turnTo(target, ms = 1800, ref = null) {
    let d = add(target, cam.p, -1);
    if (len(d) < HERE) return Promise.resolve(true);
    d = norm(d);
    if (grounded && dot(d, ZEN) > 0.996) {
      const h = add(d, ZEN, -dot(d, ZEN)),
        k = len(h) > 1e-3 ? norm(h) : cam.f;
      d = norm(add(mul(norm(add(k, ZEN, -dot(k, ZEN))), 0.09), ZEN, 0.996));
    }
    const f0 = cam.f;
    return tween("view", ms, (e) => {
      aim(slerp(f0, d, e));
      if (ref) upright(e * e, ref);
    });
  }
  /* a long flight: speed grows with the distance already covered, then falls with the distance left */
  const glide = (k) => {
    const g = (x) => 1 / (1 + Math.exp(-x)),
      a = g(-k),
      b = g(k);
    return (t) => (g(k * (2 * t - 1)) - a) / (b - a);
  };
  function goTo(p1, look, ms) {
    const p0 = cam.p.slice(),
      f0 = cam.f,
      L = len(add(p1, p0, -1)),
      near = clamp(len(add(p1, look, -1)), 0.05, Math.max(0.05, L)),
      path = L > 2000 ? glide(Math.log(Math.max(L / near, 20))) : null;
    return tween("view", ms, (e, t) => {
      cam.p = t < 1 ? add(p0, add(p1, p0, -1), path ? path((e + t) / 2) : e) : p1.slice();
      aim(slerp(f0, norm(add(look, cam.p, -1)), ease(clamp(t * 1.7, 0, 1))));
    });
  }
  async function sideView(c, ms = 9000, ang = 84) {
    const OUT = 1.42,
      mine = journey(),
      C = conCentre(c),
      l = norm(C),
      R = len(C);
    setMode("look");
    setFocus(C, c.name);
    if (!(await leave()) || !mine()) return false;
    if (len(cam.p) > 1) {
      let ax = add(cam.U, l, -dot(cam.U, l));
      if (len(ax) < 0.05) ax = cross(l, Math.abs(l[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
      if (!(await goTo(add(C, rot(mul(l, -R * OUT), norm(ax), ang * D2R)), C, ms * 0.7)) || !mine()) return false;
    } else {
      cam.p = [0, 0, 0];
      if (!(await turnTo(C, 1200)) || !mine()) return false;
      const ax = basis()[1];
      if (
        !(await tween("view", ms, (e) => {
          cam.p = add(C, rot(mul(l, -R * (1 + (OUT - 1) * e)), ax, ang * D2R * e));
          aim(norm(add(C, cam.p, -1)));
        })) ||
        !mine()
      )
        return false;
    }
    setMode("orbit");
    return true;
  }
  async function earthView(c, ms = 5000, ref = ZEN) {
    const mine = journey(),
      C = conCentre(c),
      beyond = mul(norm(C), 2000);
    setMode("look");
    setFocus(C, c.name);
    if (grounded && alt(norm(C)) > 8) return turnTo(C, 1600);
    if (!(await leave()) || !mine()) return false;
    if (len(cam.p) > 0.01 && (!(await goTo([0, 0, 0], beyond, ms)) || !mine())) return false;
    cam.p = [0, 0, 0];
    return turnTo(beyond, 1200, ref);
  }
  /* where to stand to see something past the stars: tilted, from the side nearest the camera */
  function viewOf(i) {
    const p = pos(i),
      size = far.sizeOf(i) * 1e6,
      from = norm(add(len(cam.p) < 1 ? [0, 0, 0] : cam.p, p, -1));
    if (far.kind(i) !== "galaxy") return add(p, from, size * (far.kind(i) === "place" ? 3.4 : far.kind(i) === "cluster" ? 5 : 3.2));
    let n = far.normal(i);
    if (dot(n, from) < 0) n = mul(n, -1);
    const side = norm(add(from, n, -dot(from, n)));
    return add(p, norm(add(mul(n, 0.72), side, 0.7)), size * 3.3);
  }
  async function flyFar(i) {
    const mine = journey(),
      p = pos(i);
    setSphere(0);
    setFocus(p, label(i), i);
    if (!(await leave(1500)) || !mine()) return false;
    far.visit(i);
    const L = len(add(p, cam.p, -1));
    if (!(await goTo(viewOf(i), p, clamp(4200 + Math.log10(1 + L) * 520, 4200, 9500))) || !mine()) return false;
    setMode("orbit");
    tone(i);
    return true;
  }
  async function flyTo(i) {
    if (far.is(i)) return flyFar(i);
    const mine = journey();
    setFocus(pos(i, cam.y), label(i), i);
    if (!(await leave(1800)) || !mine()) return false;
    const s = pos(i, cam.y),
      d = clamp(10 * 10 ** ((-10.5 - S.M[i]) / 5), 0.003, 18),
      v = add(s, cam.p, -1),
      L = len(v),
      back = L > 1e-4 ? mul(v, 1 / L) : cam.f;
    setFocus(s, label(i), i);
    const end = add(s, add(mul(back, -d), basis()[1], d * 0.12));
    if (!(await goTo(end, s, clamp(2600 + Math.log10(1 + L) * 1600, 2600, 7500))) || !mine()) return false;
    setMode("orbit");
    tone(i);
    return true;
  }
  async function goHome() {
    tonight();
    star0 = pickStar0();
    const mine = journey();
    stopLoops();
    setSphere(0);
    setMode("look");
    focus = null;
    setYear(TODAY);
    if (
      len(cam.p) > 0.01 &&
      (!(await goTo([0, 0, 0], mul(norm(conCentre(star0)), 900), clamp(1800 + len(cam.p) * 8, 1800, len(cam.p) > 1e4 ? 8000 : 5000))) ||
        !mine())
    )
      return false;
    cam.p = [0, 0, 0];
    leaving = null;
    grounded = true;
    const g0 = cam.g,
      r0 = cam.rho,
      U0 = cam.U,
      v0 = cam.fov,
      f0 = cam.f,
      f1 = groundLook();
    tween("view", 2600, (e) => {
      cam.f = slerp(f0, f1, e);
    });
    if (
      await tween("earth", 2600, (e, t) => {
        cam.U = t < 1 ? slerp(U0, ZEN, e) : ZEN;
        cam.rho = r0 + (Math.PI / 2 - r0) * e;
        cam.g = g0 + (1 - g0) * clamp(t * 2 - 1, 0, 1);
        cam.fov = v0 + (72 - v0) * e;
      })
    ) {
      say(`${PLACE.short}, 9 pm tonight.`);
      return true;
    }
    return false;
  }
  /* ---------- the way out ----------
     On a trip the camera looks back toward home and only its distance changes, tenfold after tenfold.
     s is the distance as a power of ten in parsecs; goal is where it is heading; leg is a timed flight between stops. */
  const trip = { on: false, s: 0, goal: 0, leg: null, up: null, still: 0, sway: 1 };
  const FARTHEST = Math.log10(1.2e11 / LY),
    NEAREST = Math.log10(0.4 / LY);
  /* look at the Sun from nearby, and at the middle of the Milky Way from far away */
  const homeAim = (r) => mul(far.CENTRE, far.smooth(3.5, 4.6, Math.log10(Math.max(r, 1))));
  function startTrip() {
    if (trip.on) return;
    journey();
    yRun++;
    setYear(TODAY);
    const r = len(cam.p);
    trip.on = true;
    trip.leg = null;
    trip.up = null;
    trip.sway = 1;
    trip.s = trip.goal = Math.log10(Math.max(r, 1e-6));
    focus = { p: homeAim(r), n: "home", home: true };
    setMode("orbit");
    leave(1600);
  }
  /* fly to a stop; resolves true on arrival, false if something else takes over */
  function tripTo(stop, ms = 7000) {
    const { dir, up } = (H > W && stop.tall) || stop;
    startTrip();
    if (trip.leg) trip.leg.done(false);
    return new Promise((done) => {
      trip.goal = Math.log10(stop.view / LY);
      trip.leg = { ms: calm ? 1 : ms, t0: 0, s0: 0, e: 0, d0: null, dir, done };
      trip.up = up;
      trip.sway = stop.sway || 1;
    });
  }
  function stepTrip(t) {
    if (!trip.on) {
      if (trip.leg) {
        trip.leg.done(false);
        trip.leg = null;
      }
      return;
    }
    if (leaving) return;
    const o = add(cam.p, focus.p, -1),
      l = trip.leg;
    let d = len(o) > 1e-7 ? norm(o) : mul(cam.f, -1),
      turn = 1 - Math.exp(-dt * 0.25),
      end = false;
    if (l) {
      if (!l.t0) {
        l.t0 = t;
        l.s0 = Math.max(trip.s, -2.6);
        l.d0 = d;
      }
      const k = clamp((t - l.t0) / l.ms, 0, 1),
        e = (ease(k) + k * k * (3 - 2 * k)) / 2;
      trip.s = l.s0 + (trip.goal - l.s0) * e;
      if (l.dir && !l.hand) d = slerp(l.d0, l.dir, e);
      turn = e > 0.999 ? 1 : (e - l.e) / (1 - l.e);
      l.e = e;
      end = k >= 1;
    } else {
      const g = trip.goal - trip.s;
      trip.s = Math.max(trip.s, -2.6);
      trip.s += clamp(g * (calm ? 1 : 1 - Math.exp(-dt * 3.4)), calm ? -99 : -5 * dt, calm ? 99 : 5 * dt);
    }
    /* sway slowly while nothing else happens, so near things slide past far ones */
    trip.still = dragging ? 0 : trip.still + dt;
    if (!calm && !end && trip.still > 0.3) d = rot(d, cam.U, 0.017 * trip.sway * Math.cos((trip.still - 0.3) * 0.13) * dt);
    const r = 10 ** trip.s,
      a = homeAim(r);
    focus.p = a;
    cam.p = add(a, d, r);
    const f = norm(add(a, cam.p, -1));
    aim(dot(f, cam.f) > 0.9999 ? f : slerp(cam.f, f, 1 - Math.exp(-dt * 5)));
    if (trip.up && !(l && l.hand)) upright(turn, trip.up);
    if (end) {
      trip.leg = null;
      l.done(true);
    }
  }
  /* a well-known constellation that is well placed in this sky */
  function pickStar0() {
    const known = "Ori Sco Cyg Leo UMa Cru Cen Sgr Peg Tau Gem Aql Boo Vir And Cas Per".split(" ");
    const list = known.map((k) => cons.find((c) => c.id === k)).filter(Boolean);
    const off = (c) => Math.abs(alt(norm(conCentre(c))) - 45);
    return list.find((c) => off(c) < 27) || list.sort((a, b) => off(a) - off(b))[0];
  }
  const groundLook = () => {
    const d = norm(conCentre(star0)),
      h = norm(add(d, ZEN, -dot(d, ZEN))),
      a = clamp(alt(d) - 15, 12, 42) * D2R;
    return norm(add(mul(h, Math.cos(a)), ZEN, Math.sin(a)));
  };
  /* nearer than this (in parsecs) counts as standing on the spot */
  const HERE = 1e-5;
  const canOrbit = () => !!focus && len(add(cam.p, focus.p, -1)) > HERE;
  /* i: the number of the thing at p, when there is one */
  function setFocus(p, n, i = null) {
    focus = { p, n, i };
  }

  /* ---------- constellations ---------- */
  let cons = [],
    star0 = null,
    sel = null,
    allLines = true;
  function wireCons(list) {
    cons = list
      .map((c) => {
        const segs = [],
          ids = [];
        for (const l of c.lines)
          l.forEach((h, k) => {
            const i = byHip.get(h),
              b = byHip.get(l[k - 1]);
            if (i == null) return;
            if (!ids.includes(i)) ids.push(i);
            if (k && b != null) segs.push([b, i]);
          });
        return { ...c, segs, ids, lit: null, at: null, centre: null };
      })
      .filter((c) => c.ids.length);
  }
  function conCentre(c) {
    const y = cam.y;
    if (c.at === y) return c.centre;
    const ps = c.ids.map((i) => pos(i, y)),
      d = norm(ps.reduce((a, p) => add(a, norm(p)), [0, 0, 0]));
    const ds = c.ids
      .filter((i) => !S.est[i])
      .map((i) => len(pos(i, y)))
      .sort((a, b) => a - b);
    c.at = y;
    return (c.centre = mul(d, ds[ds.length >> 1] || 100));
  }

  /* ---------- sound ---------- */
  let ac = null,
    out = null,
    wet = null,
    chimes = null,
    soundOn = true;
  function initAudio() {
    if (ac) return void ac.resume();
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    ac = new A();
    ac.resume();
    out = ac.createGain();
    out.gain.value = soundOn ? 0.8 : 0;
    const cp = ac.createDynamicsCompressor();
    cp.threshold.value = -16;
    cp.ratio.value = 5;
    out.connect(cp).connect(ac.destination);
    const n = ac.sampleRate * 4.5,
      ir = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.45 * k);
        d[i] = lp * (1 - k) ** 3.2;
      }
    }
    wet = ac.createConvolver();
    wet.buffer = ir;
    const wg = ac.createGain();
    wg.gain.value = 0.9;
    wet.connect(wg).connect(out);
    chimes = noteBus();
    const pad = ac.createGain();
    pad.gain.value = 0.022;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320;
    pad.connect(lp);
    lp.connect(out);
    lp.connect(wet);
    for (const [f, g] of [
      [73.42, 1],
      [73.7, 0.8],
      [110, 0.6],
      [146.6, 0.35],
    ]) {
      const o = ac.createOscillator(),
        q = ac.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      q.gain.value = g;
      o.connect(q).connect(pad);
      o.start();
    }
    bed = makeBed(pad);
  }
  /* The background sound follows the distance from home: a low hum among the stars, deeper past the Milky Way,
     high glints among the galaxies, silence where no signal can reach, then the sound of the oldest light. */
  let bed = null;
  function makeBed(near) {
    const node = (to, v = 0) => {
      const g = ac.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    const osc = (f, type, to) => {
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(to);
      o.start();
      return o;
    };
    const low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 480;
    low.connect(out);
    low.connect(wet);
    const deep = node(low);
    for (const [f, g] of [
      /* most of this sits above 100 Hz, because phones and laptops cannot play much below that */
      [55, 0.35],
      [82.6, 0.3],
      [110, 0.8],
      [110.5, 0.7],
      [164.8, 0.45],
      [220.4, 0.3],
    ])
      osc(f, "triangle", node(deep, g));
    // The spiral arms introduce a slowly breathing fifth. The remote web
    // takes over with a glassier wash, leaving space for the oldest light.
    const spiral = node(wet);
    spiral.connect(out);
    for (const [i, hz] of [146.83, 220, 293.66, 440.6].entries()) {
      const partial = node(spiral, .36);
      osc(hz, "sine", partial);
      osc(.085 + .021 * i, "sine", node(partial.gain, .32));
    }
    const glint = node(wet);
    [587.33, 880, 1174.66, 1318.51, 1760].forEach((f, k) => {
      const g = node(glint, 0.5);
      osc(f, "sine", g);
      osc(0.043 + 0.017 * k, "sine", node(g.gain, 0.5));
    });
    /* The oldest light's own chord. Matter and light rang together before that light set out, and the rings left
       peaks at set sizes on the sky (Planck 2018 I, table 5: size and strength). Same ratios here, raised about 50 octaves. */
    const old = node(out);
    old.connect(wet);
    const n = ac.sampleRate * 6,
      noise = ac.createBuffer(1, n, ac.sampleRate),
      d = noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const hiss = ac.createBufferSource();
    hiss.buffer = noise;
    hiss.loop = true;
    for (const [l, p] of [
      [220.6, 5733],
      [538.1, 2586],
      [809.8, 2518],
      [1147.8, 1227],
      [1446.8, 799],
      [1779, 378],
      [2075, 227],
    ]) {
      const f = 73.42 * (l / 220.6),
        a = Math.sqrt(p / 5733),
        b = ac.createBiquadFilter();
      b.type = "bandpass";
      b.frequency.value = f;
      b.Q.value = 7;
      hiss.connect(b);
      b.connect(node(old, a * 3.2));
      osc(f, "sine", node(old, a * 0.12));
    }
    hiss.start();
    return { near, deep, spiral, glint, old };
  }
  function tuneBed() {
    if (!bed) return;
    const x = Math.log10(Math.max(len(cam.p), 1e-3)),
      k = far.smooth,
      hush = outOn ? 0 : 1 - 0.75 * k(9.35, 9.95, x),
      set = (g, v) => g.gain.setTargetAtTime(v, ac.currentTime, 0.35);
    set(bed.near, 0.022 * (1 - 0.8 * k(3, 5.5, x)) * hush);
    set(bed.deep, 0.03 * k(2.8, 5, x) * hush);
    set(bed.spiral, outOn ? 0 : 0.037 * k(3.25, 4.45, x) * (1 - k(5.6, 7.2, x)));
    set(bed.glint, 0.026 * k(6.2, 8, x) * hush);
    set(bed.old, 0.17 * k(10.22, 10.5, x));
  }
  // Each flight gets its own phrase. The measured oldest-light chord plays on its own.
  const score = {
    near: [
      [[0, [50, 57, 64], .059, 5.1], [4.1, [43, 54, 59, 62], .064, 5.7]],
      [[.42, 62, .13, -.14], [1.21, 69, .085, .16], [2.62, 66, .082, .08],
       [4.73, 59, .10, -.09], [5.28, 62, .083, -.33], [6.92, 69, .09, .22]],
      [[7.8, 78, .35]],
    ],
    eye: [
      [[0, [47, 54, 62, 64, 69], .073, 6.7], [5.2, [45, 52, 59, 62], .064, 5.9]],
      [[.52, 54, .086, -.21], [.93, 62, .082, .17], [1.54, 69, .09, -.07],
       [2.86, 76, .073, .31], [3.74, 73, .068, .14], [5.72, 64, .09, -.2],
       [6.58, 69, .084, .25], [8.2, 71, .076, -.24]],
      [[3.32, 81, -.45], [7, 76, .4]],
    ],
    milky: [
      [[0, [40, 52, 55, 62, 66], .063, 6.1], [4.8, [43, 50, 59, 66], .056, 5.7]],
      [[.63, 55, .085, -.14], [1.81, 62, .081, .13], [5.31, 59, .075, -.18], [6.85, 66, .072, .25]],
      [[1.19, 78, -.18], [2.37, 83, .41], [2.99, 81, -.44], [4.16, 76, .16], [5.79, 74, -.35], [7.8, 78, .43]],
    ],
    local: [
      [[0, [50, 57, 64], .054, 5.6], [4.7, [45, 52, 61, 66], .047, 5.8]],
      [[.92, 62, .082, -.08], [1.7, 69, .063, .22], [4.1, 76, .06, .21], [6.5, 73, .061, -.18]],
      [[3.22, 78, -.32], [7.68, 71, .4]],
    ],
    virgo: [
      [[.3, [47, 54, 57, 64], .062, 7.1]],
      [[.62, 59, .09, -.16], [2.26, 66, .073, .15], [3.04, 64, .071, -.14], [5.6, 62, .064, .19]],
      [[2.7, 81, -.27], [6.3, 78, .31]],
    ],
    web: [
      [[0, [43, 50, 59, 62], .059, 6], [4.2, [45, 52, 59, 64], .054, 5.2]],
      [[1.14, 62, .076, .11], [1.88, 69, .065, -.15], [4.63, 71, .069, .09], [6.52, 64, .06, -.22]],
      [[2.38, 78, .43], [3.07, 83, -.33], [5.68, 81, .18], [7.18, 76, -.4]],
    ],
    deep: [
      [[.4, [40, 52, 55, 62, 66], .051, 7.2], [6.1, [43, 50, 59, 66], .045, 6.1]],
      [[1.32, 55, .072, -.12], [3.55, 62, .059, .14], [7.4, 59, .06, -.13], [9.36, 66, .061, .12]],
      [[2.2, 78, .34], [5.7, 81, -.3], [8.4, 74, .32], [10.14, 78, -.25]],
    ],
    reach: [
      [[.2, [50, 57, 64], .042, 6.4]],
      [[1.12, 62, .065, -.08], [3.2, 69, .05, .18]],
      [[5.7, 76, -.3]],
    ],
    home: [
      [[.3, [50, 57, 64, 66], .053, 7]],
      [[1, 62, .087, -.14], [1.79, 69, .066, .16], [3.2, 66, .064, .08], [5.24, 62, .058, 0]],
      [],
    ],
  };

  let fadePhrase;
  function playPhrase(id) {
    fadePhrase?.();
    fadePhrase = null;
    if (!ac || !score[id]) return;
    const [chords, keys, glints] = score[id], bus = ac.createGain(), send = ac.createGain();
    const start = ac.currentTime + .04, voices = [];
    bus.gain.value = .68;
    bus.connect(out);
    send.gain.value = .58;
    bus.connect(send).connect(wet);
    fadePhrase = () => {
      const now = ac.currentTime;
      bus.gain.setTargetAtTime(0, now, .045);
      for (const voice of voices) voice.stop(now + .25);
    };
    function note(delay, pitch, level, pan, kind, duration) {
      const t = start + delay, hz = 440 * 2 ** ((pitch - 69) / 12);
      const voice = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
      if (voice.pan) voice.pan.value = pan;
      voice.connect(bus);
      const swell = kind === "swell", glass = kind === "glass";
      const parts = swell ? [[1, .56, 0], [1, .42, 5], [2, .24, -4], [3, .067, 2]]
        : glass ? [[1, 1, 0], [2, .28, 3], [3.997, .16, 0], [6.02, .045, 0]]
        : [[1, .9, 0], [1, .12, -6], [2, .32, 2], [3, .1, -2], [5.025, .04, 0]];
      for (const [ratio, weight, cents] of parts) {
        const o = ac.createOscillator(), e = ac.createGain();
        o.frequency.value = hz * ratio;
        o.detune.value = cents;
        const attack = swell ? duration * .34 : glass ? .07 : .022;
        const d = swell ? duration : duration / ratio ** .44;
        e.gain.setValueAtTime(0, t);
        e.gain.linearRampToValueAtTime(level * weight, t + attack);
        if (swell) {
          e.gain.linearRampToValueAtTime(level * weight * .72, t + .57 * d);
          e.gain.linearRampToValueAtTime(0, t + d);
        } else e.gain.exponentialRampToValueAtTime(.00002, t + d);
        o.connect(e).connect(voice);
        o.start(t);
        o.stop(t + d + .01);
        voices.push(o);
      }
    }
    for (const [t, pitches, v, d] of chords)
      pitches.forEach((n, i) => note(t + .16 * i, n, v * (i ? .53 : .87), [0, -.27, .26, -.17, .32][i], "swell", d));
    for (const [t, n, v, pan] of keys) note(t, n, v, pan, "key", 6.2);
    for (const [t, n, pan] of glints) {
      note(t, n, .037, pan, "glass", 5.3);
      note(t + .67, n, .009, -pan, "glass", 4.5);
    }
  }

  /* Interactive chimes can be stopped without interrupting the journey score. */
  function noteBus() {
    const b = ac.createGain(),
      s = ac.createGain();
    s.gain.value = 0.5;
    b.connect(out);
    b.connect(s).connect(wet);
    return b;
  }
  function silence() {
    if (!ac) return;
    chimes.gain.setTargetAtTime(0, ac.currentTime, 0.06);
    chimes = noteBus();
  }
  const SC = [0, 2, 4, 7, 9];
  const pitch = (i) => {
    const x = far.is(i) ? far.height(i) : clamp((3 - Math.log10(radius(i))) / 4, 0, 1),
      n = Math.round(x * (far.is(i) ? 17 : 21));
    return 73.42 * 2 ** ((12 * Math.floor(n / 5) + SC[n % 5]) / 12);
  };
  /* stars ring like bells; galaxies and clusters swell like strings */
  function tone(i, delay = 0, vol = 1, planet = null) {
    if (!ac || i < 0) return null;
    const away = !planet && far.is(i),
      t = ac.currentTime + Math.max(0, delay) + 0.01,
      f = planet ? 330 * Math.sqrt(12742 / planet.km) : pitch(i),
      T = planet ? 4500 : away ? 0 : temp(S.CI[i], S.M[i]),
      big = planet ? planet.km / 139822 : away ? 1 - far.height(i) : clamp(Math.log10(radius(i)) / 3, 0, 1);
    const kind = planet ? "planet" : away ? far.kind(i) : "star",
      crystal = kind === "deep",
      cluster = kind === "cluster";
    const dur = (crystal ? 3.8 : cluster ? 1.9 : away ? 2.6 : 1.6) + 3.4 * big,
      hot = clamp((T - 3000) / 17000, 0, 1),
      g = ac.createGain();
    const p = planet ? null : project(pos(i, cam.y)),
      pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    if (pan) pan.pan.value = p ? clamp((p[0] / W - 0.5) * 1.6, -0.9, 0.9) : 0;
    const v = 0.3 * vol * (1 + 0.5 * big);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + (away ? 0.05 + 0.12 * big : 0.006 + 0.03 * big));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // Keep the size-to-pitch mapping. Only the attack and overtone mix
    // change between local stars, clusters, galaxies, and distant sources.
    const partials = crystal
      ? [[1, .68, 1], [2.001, .46, .8], [3.995, .32, .65], [6.02, .14, .32]]
      : cluster
      ? [[1, .74, 1], [.994, .33, .9], [1.01, .28, .8], [2, .38, .6], [3, .17, .4]]
      : away
      ? [
          [1, 0.62, 1],
          [1.006, 0.5, 1],
          [2.003, 0.34, 0.85],
          [2.994, 0.2, 0.7],
          [4.01, 0.08, 0.5],
        ]
      : [
          [1, 1, 1],
          [2, 0.32 + 0.2 * big, 0.7],
          [3.01, 0.1 + 0.22 * hot, 0.4],
          [5.43, 0.03 + 0.12 * hot, 0.18],
        ];
    for (const [m, a, q] of partials) {
      if (f * m > 9000) continue;
      const o = ac.createOscillator(),
        e = ac.createGain();
      o.frequency.value = f * m;
      e.gain.setValueAtTime(a, t);
      e.gain.exponentialRampToValueAtTime(0.0004, t + dur * q);
      o.connect(e).connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    const n = pan ? g.connect(pan) : g;
    n.connect(chimes);
    return { t, g };
  }
  function hush(p) {
    if (!ac) return;
    for (const h of p.notes)
      if (h && h.t > ac.currentTime) {
        h.g.gain.cancelScheduledValues(0);
        h.g.gain.setValueAtTime(0, ac.currentTime);
      }
  }

  /* ---------- a constellation's light arriving ---------- */
  let pulses = [],
    rings = [];
  function pulse(c, loop, secs = 8, lead = 0.06, volume = 1) {
    const y = cam.y,
      m = c.ids
        .filter((i) => !S.est[i])
        .map((i) => ({ i, ly: len(add(pos(i, y), cam.p, -1)) * LY }))
        .sort((a, b) => a.ly - b.ly);
    if (!m.length) return;
    const a = m[0].ly,
      b = m[m.length - 1].ly,
      span = Math.max(b - a, 1),
      from = Math.max(0, a - span * 0.05),
      rate = (b - from) / secs;
    const p = { c, loop, secs, t0: performance.now() + lead * 1000, from, rate, m, k: 0, notes: [] },
      v = 1 / Math.sqrt(Math.max(1, m.length / 9));
    for (const x of m) {
      x.at = (x.ly - from) / rate;
      p.notes.push(tone(x.i, x.at + lead, v * volume));
    }
    c.lit = new Set();
    pulses.push(p);
    paintStop();
    return p;
  }
  function stopLoops() {
    for (const p of pulses) {
      hush(p);
      p.c.lit = null;
    }
    pulses = [];
    $("tick").textContent = "";
    paintLoop();
  }
  function stepPulses(t) {
    for (const p of pulses.slice()) {
      const s = (t - p.t0) / 1000;
      while (p.k < p.m.length && p.m[p.k].at <= s) {
        const x = p.m[p.k++];
        p.c.lit.add(x.i);
        if (s - x.at < 0.5) rings.push({ i: x.i, t, b: clamp(Math.log10(radius(x.i)) / 3, 0.15, 1) });
        p.last = x;
      }
      if (p === pulses[pulses.length - 1] && s >= 0 && s < p.secs + 0.4)
        $("tick").textContent =
          "After " +
          fmt(Math.min(p.from + s * p.rate, p.m[p.m.length - 1].ly)) +
          " years" +
          (p.last ? ": " + label(p.last.i) : "");
      if (s > p.secs + (p.loop ? 0.35 : 2.2)) {
        pulses.splice(pulses.indexOf(p), 1);
        if (p.loop) pulse(p.c, true, p.secs);
        else {
          if (!pulses.some((q) => q.c === p.c)) p.c.lit = null;
          $("tick").textContent = "";
          p.done && p.done();
        }
      }
    }
  }

  /* ---------- a flash of light sent from home tonight ----------
     Manual flashes play arrival tones. Past a few billion light-years, space stretches faster than the
     light can cross it, so the arrivals slow down and then stop. */
  let flare = null;
  function flareFrom(id) {
    if (id === "near")
      return [...Array(S.n).keys()].filter((i) => i !== S.sol && !S.est[i] && distSun(i) < 4.05);
    if (id === "eye") {
      const m = (i) => S.M[i] + 5 * Math.log10(distSun(i) / 10);
      return named
        .filter((i) => i !== S.sol && !S.est[i] && m(i) < 1.62)
        .sort((a, b) => m(a) - m(b))
        .slice(0, 24);
    }
    return far.members(id);
  }
  /* still: show the arrivals without drawing the expanding sphere */
  function sendFlash(id, secs = 8, still = false) {
    stopLoops();
    endFlash();
    const all = flareFrom(id).map((i) => ({ i, years: far.arrive(len(pos(i, TODAY)) / 1e6) }));
    const m = all.filter((x) => x.years < Infinity).sort((a, b) => a.years - b.years);
    if (!m.length) return Promise.resolve(false);
    const span = m[m.length - 1].years * 1.05,
      hit = m,
      v = 1.15 / Math.sqrt(Math.max(1, hit.length / 8));
    const p = { id, secs, span, m: hit, still, t0: performance.now() + 60, k: 0, notes: [], last: null };
    for (const x of hit) {
      x.at = (x.years / span) * secs;
      if (!outOn) p.notes.push(tone(x.i, x.at + 0.06, v));
    }
    flare = p;
    return new Promise((done) => {
      p.done = done;
    });
  }
  function endFlash(ok = false) {
    if (!flare) return;
    const p = flare;
    flare = null;
    hush(p);
    setSphere(0);
    $("tick").textContent = "";
    p.done(ok);
  }
  function stepFlash(t) {
    const p = flare;
    if (!p) return;
    const s = (t - p.t0) / 1000;
    if (s < 0) return;
    const years = (Math.min(s, p.secs) / p.secs) * p.span;
    if (!p.still) sphere = Math.max(far.reach(years) * 1e6, 1e-3);
    while (p.k < p.m.length && p.m[p.k].at <= s) {
      const x = p.m[p.k++];
      p.last = x;
      if (s - x.at < 0.5) rings.push({ i: x.i, t, b: 0.55 });
    }
    const i = p.last && p.last.i,
      n = !p.last ? "" : i >= far.DEEP && i < far.CLU && !far.D.name.has(i - far.DEEP) ? `a ${label(i).toLowerCase()} ${far.words(far.mpcOf(i) * LY * 1e6)} light-years away` : inWords(i);
    const end = p.id === "reach" ? Infinity : p.m[p.m.length - 1].years;
    $("tick").textContent = p.still
      ? n
      : s < p.secs || p.id !== "reach"
        ? `After ${far.words(clamp(years, 1, end))} years${n ? ": " + n : ""}`
        : "It will never pass this circle";
    if (s > p.secs + (p.id === "reach" ? 5 : 2.4)) endFlash(true);
  }

  /* ---------- drawing: WebGL2 ---------- */
  const gl = $("gl").getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  const ov = $("over"),
    cx = ov.getContext("2d");
  const prog = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const h = gl.createShader(t);
      gl.shaderSource(h, "#version 300 es\nprecision highp float;\n" + s);
      gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error("shader: " + gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error("program: " + gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name;
      u[n] = gl.getUniformLocation(p, n);
    }
    return { p, u };
  };
  let sky,
    st,
    vao,
    bufs,
    sent = 0;
  function initGL() {
    sent = 0;
    far.initGL(gl, prog);
    sky = prog(
      `out vec2 q;void main(){q=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3))[gl_VertexID];gl_Position=vec4(q,0,1);}`,
      `in vec2 q;out vec4 o;uniform vec3 uR,uU,uF,uUp,uE,uN;uniform vec2 uT;uniform float uG,uRho,uTime,uDim,uSh;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n3(p);p=p*2.03+1.7;a*=.5;}return s;}
void main(){vec3 d=normalize(uF+q.x*uT.x*uR+(q.y-uSh)*uT.y*uU);
const vec3 NG=vec3(-.86766,-.19808,.45598),GC=vec3(-.05488,-.87344,-.48384);
float b=asin(clamp(dot(d,NG),-1.,1.)),bul=exp(-(1.-dot(d,GC))*2.6),w=.13+.12*bul;
float mw=exp(-b*b/(w*w))*(.25+1.1*fb(d*5.+2.))*(.45+1.2*bul);
mw*=1.-.8*smoothstep(.36,.62,fb(d*7.+3.))*exp(-b*b/.009);mw*=.75+.5*n3(d*90.)*n3(d*210.)*2.;
// Directional dust stays fixed to the galactic plane as the camera turns.
float cloud=fb(d*13.+4.);
vec3 dust=mix(vec3(.13,.26,.55),vec3(.48,.30,.24),smoothstep(.25,.86,cloud+.24*bul));
vec3 c=vec3(.009,.016,.043)+mw*dust*(.7+1.3*cloud)*uDim;
c+=exp(-b*b/.19)*vec3(.012,.022,.062)*cloud*uDim;
float sa=dot(d,uUp),al=asin(clamp(sa,-1.,1.)),a=al+1.5707963;
float up=max(al,0.);
float air=.68+.5*n3(d*6.+1.);
c+=uG*(exp(-up*4.5)*vec3(.040,.105,.20)*air+exp(-up*20.)*vec3(.235,.089,.035));
if(uRho>.0005){
 if(a<uRho){vec3 sea=vec3(0);
  if(uG>.001){float dep=max(-al,.0015);vec3 hz=normalize(d-uUp*sa);float ds=min(1./tan(dep),160.);vec2 g=vec2(dot(hz,uE),dot(hz,uN))*ds;
   float wv=n3(vec3(g*5.,uTime*.55))*.6+n3(vec3(g*13.,uTime*.9+9.))*.4;float ff=smoothstep(.012,.09,dep);
   sea=mix(vec3(.036,.078,.135),vec3(.004,.010,.026),smoothstep(0.,.29,dep));
   sea*=1.+(wv-.5)*1.55*ff;
   sea+=exp(-dep*28.)*vec3(.17,.07,.028)*(.3+wv*wv);}
  c=mix(vec3(.004,.010,.014),sea,uG)+(1.-uG)*exp(-(uRho-a)*26.)*vec3(.05,.17,.20);}
 else c+=(1.-uG)*exp(-(a-uRho)*22.)*vec3(.06,.20,.23)*smoothstep(0.,.25,uRho);
 if(uG>.001){float zn=atan(dot(d,uE),dot(d,uN));float e=smoothstep(-.15,.55,cos(zn));float lh=(.006+.030*fb(vec3(zn*3.,1.,4.))+.010*n3(vec3(zn*26.,7.,2.)))*e;if(al<lh&&al>-.006*e-.0004)c=mix(c,vec3(.004,.011,.013),uG*step(.001,e));}
}
c+=(h(vec3(gl_FragCoord.xy,uTime))-.5)/255.;o=vec4(pow(max(c,0.),vec3(.86)),1);}`,
    );
    st = prog(
      `layout(location=0)in vec3 aP;layout(location=1)in vec3 aV;layout(location=2)in float aM;layout(location=3)in vec3 aC;
uniform vec3 uCam,uR,uU,uF,uUp,uDrift;uniform vec2 uK;uniform float uFocal;out vec2 vTrail;uniform float uY,uLim,uPx,uG,uRho,uMir,uTime,uSph,uSol,uSh;out vec3 vC;out float vA,vK;
void main(){vec3 w=aP+aV*uY,rel=w-uCam;float d=max(length(rel),1e-7);vec3 dir=rel/d;float sa=dot(dir,uUp),m=aM+2.171472*log(max(d,1e-6))-5.;
gl_Position=vec4(2,2,2,1);gl_PointSize=1.;vC=aC;vA=0.;vK=1.;vTrail=vec2(0);
if(gl_VertexID==int(uSol)&&length(uCam)<.004)return;
if(uRho>.0005&&acos(clamp(-sa,-1.,1.))<uRho)return;
m+=uG*.16*(1./(max(sa,0.)+.035)-1.);
float s=uLim-m;vec3 col=aC;
if(uSph>0.){if(length(w)<uSph&&gl_VertexID!=int(uSol)){col=mix(aC,vec3(1.,.50,.38),.8);s=max(s,2.6);}else s-=1.6;}
if(uMir>.5){if(m>2.6)return;dir-=2.*sa*uUp;s*=.62;}
if(s<=0.)return;
float z=dot(uF,dir);if(z<=.02)return;
gl_Position=vec4(dot(uR,dir)*uK.x,dot(uU,dir)*uK.y+uSh*z,0,z);
float core=min(.80+.27*s+.060*s*s,30.);vK=s>2.6?8.:3.;gl_PointSize=max(2.,core*uPx*vK);
// Short exposures traced from camera translation, clipped to keep the object legible.
if(uMir<.5&&s>1.5&&d>0.01){
 vec3 old=rel+uDrift;float depth=dot(old,uF);
 if(depth>0.){
  vec3 shift=old/depth-dir/z;
  vec2 delta=vec2(dot(shift,uR),-dot(shift,uU))*uFocal;
  float width=gl_PointSize/vK;
  vTrail=delta*min(1.,min(14.*uPx,2.4*width)/max(length(delta),.001))/width;
 }
}
float tw=1.+uG*.30*(1.-clamp(sa*1.3,0.,1.))*sin(uTime*(5.+fract(aM*37.)*7.)+aP.x*91.);
vC=col;vA=(.18+.95*smoothstep(0.,2.4,s))*smoothstep(0.,.25,s)*tw*(uMir>.5?.34:1.);}`,
      `in vec3 vC;in float vA,vK;in vec2 vTrail;out vec4 o;uniform float uMir;
void main(){
 vec2 p=(gl_PointCoord-.5)*vK;
 if(uMir>.5){p.x*=1.9;p.y*=.55;}
 float r2=dot(p,p),e=vK*.5;
 float I=exp(-r2*3.2),fade=1.-smoothstep(e*e*.02,e*e,r2);
 float hl=.16/(.33+r2)*fade*step(4.,vK);
 float rays=.13*exp(-min(abs(p.x),abs(p.y))*18.-r2*.18)*fade*step(4.,vK);
 float t=clamp(dot(p,vTrail)/max(dot(vTrail,vTrail),.001),0.,1.);
 vec2 offset=p-t*vTrail;
 float trail=.45*exp(-dot(offset,offset)*4.)*(1.-t)*smoothstep(.3,1.6,length(vTrail))*fade;
 vec3 c=mix(vC,vec3(1),clamp(I*I*.7,0.,1.))*I+vC*(hl+rays+trail);
 o=vec4(c*vA,1);
}`,
    );
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    bufs = [
      [S.P, 3, gl.FLOAT, false],
      [S.V, 3, gl.FLOAT, false],
      [S.M, 1, gl.FLOAT, false],
      [S.C, 3, gl.UNSIGNED_BYTE, true],
    ].map(([d, n, t, nz], i) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, d.byteLength, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, t, nz, 0, 0);
      return { b, d, n };
    });
  }
  let broken = false;
  const startGL = () => {
    try {
      initGL();
      broken = false;
    } catch (e) {
      console.error(e);
      broken = true;
      $("sub").textContent = "The graphics didn't start. Update the browser, or try a different one.";
    }
  };
  if (gl) {
    startGL();
    $("gl").addEventListener("webglcontextlost", (e) => e.preventDefault());
    $("gl").addEventListener("webglcontextrestored", () => {
      startGL();
      if (!broken) upload();
    });
  }
  function upload() {
    if (!gl || broken || gl.isContextLost() || S.n === sent) return;
    for (const { b, d, n } of bufs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferSubData(gl.ARRAY_BUFFER, sent * n * d.BYTES_PER_ELEMENT, d.subarray(sent * n, S.n * n));
    }
    sent = S.n;
  }
  function size() {
    W = Math.max(1, innerWidth);
    H = Math.max(1, innerHeight);
    DPR = Math.min(devicePixelRatio || 1, cap);
    for (const c of [$("gl"), ov]) {
      const scale = c === ov ? Math.max(1, DPR) : DPR;
      c.width = Math.max(1, Math.round(W * scale));
      c.height = Math.max(1, Math.round(H * scale));
    }
  }
  let cap = 2,
    CY = innerHeight / 2;
  size();
  addEventListener("resize", size);
  let sphere = 0,
    lightId = 0,
    lightNav = -1;
  const setSphere = (r) => {
    sphere = r;
    if (!r) lightId++;
  };
  /* faintest magnitude drawn (deeper from far away, or the whole neighbourhood would go dark), and how much the air dims a star at sin(altitude) = sa; the star shader uses the same rules */
  const lim = () => 8.6 - 1.7 * cam.g + clamp((60 - cam.fov) / 16, 0, 2.8) + 2.5 * far.smooth(2, 3, Math.log10(Math.max(len(cam.p), 1)));
  const haze = (sa) => cam.g * 0.16 * (1 / (Math.max(sa, 0) + 0.035) - 1);
  function draw(t) {
    const v = Math.tan((cam.fov * D2R) / 2) * (H > W ? 1.22 : 1);
    F = H / 2 / v;
    B = basis();
    {
      const k = !(H <= 520 && W >= 560) && !$("card").hidden ? $("card") : $("dock"),
        g = $("dock").hidden ? H / 2 : (k.getBoundingClientRect().top + H * 0.04) / 2 + H * 0.02;
      // Do not push an already high star behind the header when its card opens.
      const point = grounded && picked >= 0 ? project(pos(picked, cam.y)) : null;
      const top = point ? CY + 100 - point[1] : 0;
      CY += (Math.min(H / 2, Math.max(top, g)) - CY) * (calm ? 1 : Math.min(1, dt * 3));
    }
    const sh = 1 - CY / (H / 2);
    const tx = (v * W) / H;
    if (!gl || broken || gl.isContextLost()) return;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    const set = (p, m) => {
      gl.useProgram(p.p);
      for (const k in m) {
        const a = m[k],
          l = p.u[k];
        if (l == null) continue;
        Array.isArray(a) ? gl["uniform" + a.length + "fv"](l, a) : gl.uniform1f(l, a);
      }
    };
    const T = calm ? 0 : (t / 1000) % 4000;
    gl.disable(gl.BLEND);
    set(sky, {
      uR: B[0],
      uU: B[1],
      uF: B[2],
      uUp: ZEN,
      uE: EAST,
      uN: NORTH,
      uT: [tx, v],
      uG: cam.g,
      uRho: cam.rho,
      uTime: T,
      /* the painted Milky Way is only right near the Sun; farther out, far.js draws it in depth */
      uDim: (sphere ? 0.45 : 1) * (1 - far.milkyShows(len(cam.p) / 1e6)) * (len(cam.p) > 1e6 ? 0 : 1),
      uSh: sh,
    });
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const u = {
      uCam: cam.p,
      uDrift: calm || grounded ? [0, 0, 0] : mul(add(cam.p, prev, -1), Math.min(1, .035 / dt)),
      uFocal: F * DPR,
      uR: B[0],
      uU: B[1],
      uF: B[2],
      uUp: ZEN,
      uK: [1 / tx, 1 / v],
      uY: cam.y,
      uLim: lim(),
      uPx: DPR * clamp(H / 900, 0.8, 1.35),
      uG: cam.g,
      uRho: cam.rho,
      uMir: 0,
      uTime: T,
      /* once the stars shrink to a patch, a flash from home is about what lies beyond them */
      uSph: len(cam.p) < 6000 ? sphere : 0,
      uSol: S.sol,
      uSh: sh,
    };
    set(st, u);
    gl.drawArrays(gl.POINTS, 0, sent);
    if (cam.g > 0.05) {
      set(st, { uMir: 1, uPx: u.uPx * cam.g * 1.5 });
      gl.drawArrays(gl.POINTS, 0, Math.min(sent, 1500));
    }
    far.draw(farView(sh));
  }
  /* what far.js needs to know about the camera, for drawing and for picking */
  const farView = (sh = 1 - CY / (H / 2)) => ({
    cam: cam.p,
    R: B[0],
    U: B[1],
    F: B[2],
    K: [(F * 2) / W, (F * 2) / H],
    sh,
    up: ZEN,
    lim: lim(),
    g: cam.g,
    rho: cam.rho,
    px: DPR * clamp(H / 900, 0.8, 1.35),
    focal: F * DPR,
    sphere: sphere / 1e6,
    f: F,
    W,
    H,
    CY,
    hidden: cam.rho > 0 ? hidden : null,
  });
  function project(p) {
    const r = add(p, cam.p, -1),
      z = dot(r, B[2]);
    if (z <= 1e-6) return null;
    return [W / 2 + (dot(r, B[0]) / z) * F, CY - (dot(r, B[1]) / z) * F, z];
  }
  const hidden = (d) => cam.rho > 0.0005 && Math.acos(clamp(-dot(d, ZEN), -1, 1)) < cam.rho;

  /* ---------- drawing: lines, names, rings ---------- */
  let hover = -1,
    picked = -1,
    keep = [];
  const labelHits = [], patternHits = [];
  const patternAt = (x,y) => patternHits.find(({bounds:[l,t,r,b]}) => x>=l && x<=r && y>=t && y<=b);
  const planetHits = [];
  let targetPlanet = -1;
  const planetAt = (x,y) => planetHits.find(({bounds:[l,t,r,b]}) => x>=l && x<=r && y>=t && y<=b);
  function drawPlanets(text, boxes) {
    planetHits.length = 0;
    if (!grounded || cam.y !== TODAY || touring || outOn || sphere) return;
    for (const w of solarSystem.worlds) {
      const {dir} = planets[w.i];
      if (!dir || alt(dir) < 0) continue;
      const point = project(dir);
      if (!point) continue;
      const [x,y] = point, selected = w.i === targetPlanet;
      if (x<0 || x>W || y<0 || y>H) continue;
      const glow = cx.createRadialGradient(x,y,1,x,y,17);
      glow.addColorStop(0,w.color+"bb");
      glow.addColorStop(1,w.color+"00");
      cx.globalAlpha = 1;
      cx.fillStyle = glow;
      cx.fillRect(x-17,y-17,34,34);
      cx.beginPath();
      cx.arc(x,y,3.6,0,Math.PI*2);
      cx.fillStyle = w.color;
      cx.fill();
      cx.beginPath();
      cx.arc(x,y,selected ? 15 : 8,0,Math.PI*2);
      cx.lineWidth = selected ? 1.6 : 1;
      cx.strokeStyle = selected ? "#ffbb85" : w.color+"bc";
      cx.stroke();
      planetHits.push({i:w.i,bounds:[x-12,y-12,x+12,y+12]});
      const gap = selected ? 22 : 14;
      if (text(w.name,x+gap,y+5,"#ffcc9f",1,16,"left",gap))
        planetHits.push({i:w.i,bounds:boxes.at(-1)});
    }
  }
  const clear = () => {
    keep = ["intro", "cap", "tabs", "card", "skip", "top", ...(panel ? ["p-" + panel] : [])]
      .flatMap((id) => (id === "top" ? [$("where"), $("sub"), $("tr"), $("plc"), $("plc2")] : [$(id)]))
      .filter((e) => e.offsetParent !== null || e.getClientRects().length)
      .map((e) => {
        const r = e.getBoundingClientRect();
        return [r.left - 4, r.top - 4, r.right + 4, r.bottom + 4];
      })
      .filter((r) => r[2] - r[0] > 12);
  };
  const appMag = (i) => {
    const j = i * 3,
      y = cam.y,
      x = S.P[j] + S.V[j] * y - cam.p[0],
      q = S.P[j + 1] + S.V[j + 1] * y - cam.p[1],
      z = S.P[j + 2] + S.V[j + 2] * y - cam.p[2];
    return S.M[i] + 2.171472 * Math.log(Math.max(1e-6, Math.hypot(x, q, z))) - 5;
  };
  function overlay(t) {
    cx.setTransform(ov.width / W, 0, 0, ov.height / H, 0, 0);
    cx.clearRect(0, 0, W, H);
    cx.lineCap = "round";
    const [r, u, f] = B,
      view = (p) => {
        const q = add(p, cam.p, -1);
        return [dot(q, r), dot(q, u), dot(q, f)];
      };
    labelHits.length = 0;
    patternHits.length = 0;
    const boxes = keep.slice(),
      /* gap is how far x is from the thing being named, so a name that would run off the right edge can go on its left */
      text = (s, x, y, col, al, size = 15, align = "left", gap = 13) => {
        cx.font = size + "px Jost,Futura,sans-serif";
        const w = cx.measureText(s).width,
          X = align === "center" ? x - w / 2 : x + w > W - 6 ? x - 2 * gap - w : x;
        if (X < 0 && align !== "center") return false;
        for (const b of boxes) if (X < b[2] && X + w > b[0] && y - size < b[3] && y + 4 > b[1]) return false;
        boxes.push([X - 6, y - size, X + w + 6, y + 5]);
        cx.globalAlpha = al;
        /* a dark edge, so names stay readable over bright things */
        cx.strokeStyle = "#04090c";
        cx.lineWidth = 4;
        cx.lineJoin = "round";
        cx.globalAlpha = Math.min(1, al * 1.1) * 0.8;
        cx.strokeText(s, X, y);
        cx.globalAlpha = al;
        cx.fillStyle = col;
        cx.fillText(s, X, y);
        return true;
      };
    const D = len(cam.p),
      thin = (1 - 0.7 * far.smooth(2.2, 3, Math.log10(Math.max(D, 1)))) * (trip.on ? 1 - far.smooth(1.3, 2.3, Math.log10(Math.max(D, 1))) : 1);
    for (const c of D < 4000 ? cons : []) {
      const on = c === sel && !sphere,
        lit = c.lit;
      if (!on && !lit && (!allLines || !started)) continue;
      const P = new Map();
      for (const i of c.ids) {
        const p = pos(i, cam.y);
        P.set(i, hidden(norm(add(p, cam.p, -1))) ? null : view(p));
      }
      for (const [a, b] of c.segs) {
        let A = P.get(a),
          Z = P.get(b);
        if (!A || !Z) continue;
        const e = 1e-3 * Math.max(len(A), len(Z));
        if (A[2] < e && Z[2] < e) continue;
        if (A[2] < e || Z[2] < e) {
          const k = (e - A[2]) / (Z[2] - A[2]),
            m = [A[0] + (Z[0] - A[0]) * k, A[1] + (Z[1] - A[1]) * k, e];
          if (A[2] < e) A = m;
          else Z = m;
        }
        let x1 = W / 2 + (A[0] / A[2]) * F,
          y1 = CY - (A[1] / A[2]) * F,
          x2 = W / 2 + (Z[0] / Z[2]) * F,
          y2 = CY - (Z[1] / Z[2]) * F;
        const L = Math.hypot(x2 - x1, y2 - y1);
        if (L < 3 || L > 1e5) continue;
        const g = Math.min(7, L * 0.2) / L;
        const both = lit && lit.has(a) && lit.has(b);
        cx.globalAlpha = thin * (both ? 0.95 : on ? (lit ? 0.2 : 0.62) : sphere ? 0.05 : D > 1 ? 0.055 : 0.19);
        cx.strokeStyle = both ? "#fff4de" : on ? "#ffcca7" : "#a4caff";
        cx.lineWidth = both ? 1.8 : on ? 1.25 : 0.85;
        cx.beginPath();
        cx.moveTo(x1 + (x2 - x1) * g, y1 + (y2 - y1) * g);
        cx.lineTo(x2 - (x2 - x1) * g, y2 - (y2 - y1) * g);
        cx.stroke();
      }
    }
    /* flash rings */
    rings = rings.filter((q) => t - q.t < 1700);
    cx.globalCompositeOperation = "lighter";
    for (const q of rings) {
      const p = project(pos(q.i, cam.y));
      if (!p || p[0] < -80 || p[0] > W + 80) continue;
      const k = (t - q.t) / 1700,
        a = (1 - k) ** 2,
        j = q.i * 3,
        c = far.is(q.i) ? far.tint(q.i) : `${S.C[j]},${S.C[j + 1]},${S.C[j + 2]}`,
        R = 16 + 44 * q.b;
      const G = cx.createRadialGradient(p[0], p[1], 0, p[0], p[1], R);
      G.addColorStop(0, `rgba(${c},${0.85 * a})`);
      G.addColorStop(0.25, `rgba(${c},${0.3 * a})`);
      G.addColorStop(1, `rgba(${c},0)`);
      cx.globalAlpha = 1;
      cx.fillStyle = G;
      cx.fillRect(p[0] - R, p[1] - R, 2 * R, 2 * R);
      cx.strokeStyle = `rgba(${c},${0.8 * a})`;
      cx.lineWidth = 1.5;
      cx.beginPath();
      cx.arc(p[0], p[1], 6 + R * 1.5 * (1 - (1 - k) ** 3), 0, 7);
      cx.stroke();
    }
    cx.globalCompositeOperation = "source-over";
    /* sphere of light */
    if (sphere > 0 && D > sphere) {
      const p = project([0, 0, 0]);
      if (p) {
        const radius = F * Math.tan(Math.asin(sphere / D));
        if (radius < Math.max(W, H) * 2) {
          const haze = cx.createRadialGradient(p[0], p[1], 0, p[0], p[1], radius * 1.05);
          haze.addColorStop(0, "#ffa77905");
          haze.addColorStop(.8, "#ffa77913");
          haze.addColorStop(.95, "#ffbc8452");
          haze.addColorStop(1, "#ffbc8400");
          cx.globalAlpha = 1;
          cx.fillStyle = haze;
          cx.fillRect(0, 0, W, H);
        }
        cx.globalAlpha = 0.85;
        cx.strokeStyle = "#ffb689";
        cx.lineWidth = 1.5;
        cx.beginPath();
        cx.arc(p[0], p[1], radius, 0, 7);
        cx.stroke();
      }
    }
    /* as far as light sent tonight can ever get */
    if (trip.on && stopNow === far.STOPS.length - 2 && D > far.EDGE * 1.4e6 && D < far.EDGE * 6e6) {
      const p = project([0, 0, 0]);
      if (p) {
        cx.globalAlpha = clamp((D / far.EDGE / 1e6 - 1.4) * 3, 0, 1);
        cx.strokeStyle = "#ff9478";
        cx.lineWidth = 2;
        cx.setLineDash([5, 7]);
        cx.beginPath();
        cx.arc(p[0], p[1], F * Math.tan(Math.asin((far.EDGE * 1e6) / D)), 0, 7);
        cx.stroke();
        cx.setLineDash([]);
      }
    }
    /* names: rings first, then Sun, then bright stars */
    for (const q of rings.slice().reverse()) {
      const s = far.is(q.i) ? (far.named.includes(q.i) || q.i >= far.PLA ? label(q.i) : "") : S.name[q.i];
      if (!s) continue;
      const p = project(pos(q.i, cam.y));
      if (p) text(s, p[0] + 13, p[1] + 5, "#fff", 1 - (t - q.t) / 1700);
    }
    if (D > 0.004) {
      const p = project([0, 0, 0]);
      if (p && p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H) {
        cx.globalAlpha = 1;
        cx.strokeStyle = "#ff9478";
        cx.lineWidth = 1.5;
        cx.beginPath();
        cx.arc(p[0], p[1], 9, 0, 7);
        cx.stroke();
        text(D < 1.6e5 ? "Sun" : D < 3e7 ? "Milky Way" : "Home", p[0] + 15, p[1] + 5, "#ff9478", 1, 16);
      }
    }
    for (const i of [started ? hover : -1, picked]) {
      if (i < 0 || i === S.sol) continue;
      const p = project(pos(i, cam.y));
      if (!p || hidden(norm(add(pos(i, cam.y), cam.p, -1)))) continue;
      cx.globalAlpha = 0.9;
      cx.strokeStyle = "#fff";
      cx.lineWidth = 1.2;
      cx.beginPath();
      cx.arc(p[0], p[1], 11, 0, 7);
      cx.stroke();
      if (text(label(i), p[0] + 17, p[1] + 5, "#fff", 1, 16, "left", 17))
        labelHits.push({ i, bounds: boxes.at(-1) });
    }
    drawPlanets(text, boxes);
    const spots = [];
    for (const q of farNames) {
      if (q.i === picked || q.i === hover) continue;
      const p = project(q.p);
      if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
      if (q.i === -2 && !q.mid) {
        if (spots.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) < 80)) continue;
        spots.push(p);
      }
      if (grounded && hidden(norm(q.p))) continue;
      const gap = 12 + Math.min(120, (q.r / len(add(q.p, cam.p, -1))) * F * 0.7);
      q.mid ? text(q.s, p[0], p[1] + 5, "#a9c9cd", q.a, 14, "center") : text(q.s, p[0] + gap, p[1] + 5, "#d5e2e4", q.a, 15, "left", gap);
    }
    const c = [];
    /* on the way out, name the nearest stars at their stop, rather than bright ones far behind them */
    const close = trip.on && D > 3 && D < 40;
    for (const i of close ? nearest() : D < 4000 ? named : []) {
      let m = appMag(i);
      if (close) {
        c.push([distSun(i), i]);
        continue;
      }
      if (m < 2.3 && cam.g > 0) m += haze(dot(norm(add(pos(i, cam.y), cam.p, -1)), ZEN));
      if (m < 2.3 && i !== S.sol) c.push([m, i]);
    }
    // Guide the first tap toward the highlighted constellation when possible.
    const priority = (i) => !started && star0.ids.includes(i) ? 4 : 0;
    c.sort(([a, i], [b, j]) => (a - priority(i)) - (b - priority(j)));
    let n = 0;
    for (const [, i] of c) {
      if (n >= (started ? 12 : W < 600 ? 4 : 7)) break;
      const q = pos(i, cam.y);
      if (hidden(norm(add(q, cam.p, -1)))) continue;
      const p = project(q);
      if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
      if (i === picked || (started && i === hover)) continue;
      if (!started && (p[1] < 85 || p[1] > H * 0.78)) continue;
      const beacon = !started && n === 0;
      const gap = beacon ? 28 : 12;
      if (!text(label(i), p[0] + gap, p[1] + 5, beacon ? "#ffcea9" : "#dfebff", beacon ? 1 : close ? 0.85 : 0.73, 15, "left", gap)) continue;
      labelHits.push({ i, bounds: boxes.at(-1) });
      n++;
      if (beacon) {
        const phase = calm ? .3 : (t % 2600) / 2600;
        cx.strokeStyle = "#ffbf92";
        cx.lineWidth = 1.2;
        for (const [radius, alpha] of [[13, .8], [14 + phase * 14, .7 * (1 - phase)]]) {
          cx.globalAlpha = alpha;
          cx.beginPath();
          cx.arc(p[0], p[1], radius, 0, 2 * Math.PI);
          cx.stroke();
        }
      }
      if (close) {
        /* most of these are too dim to stand out, so show where each one is */
        cx.globalAlpha = 0.55;
        cx.strokeStyle = "#d5e2e4";
        cx.lineWidth = 1;
        cx.beginPath();
        cx.arc(p[0], p[1], 5, 0, 7);
        cx.stroke();
      }
    }
    if (started && D < 1)
      for (const k of cons) {
        if (k !== sel && !allLines) continue;
        const q = conCentre(k);
        if (hidden(norm(q))) continue;
        const p = project(q);
        if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
        if (text(k.name, p[0], p[1], "#a9c9cd", k === sel ? 0.9 : 0.52, k === sel ? 18 : 14, "center"))
          patternHits.push({ c: k, bounds: boxes.at(-1) });
      }
    cx.globalAlpha = 1;
  }
  let named = [],
    nearList = null;
  const nearest = () => (nearList ??= flareFrom("near").filter((i) => S.name[i]));
  /* Names worth showing past the stars, worked out a few times a second. Which kind depends on the distance from home. */
  let farNames = [];
  const armAt = (deg, r) => {
    /* a point in the Milky Way: degrees round from the Sun the way the galaxy turns, kiloparsecs from the centre */
    const a = deg * D2R,
      g90 = far.galactic(90, 0);
    return add(add(far.CENTRE, far.GC, -r * 1000 * Math.cos(a)), g90, r * 1000 * Math.sin(a));
  };
  const ARMS = [
    ["Perseus Arm", armAt(-24, 11.3)],
    ["Scutum-Centaurus Arm", armAt(-52, 7.1)],
    ["Sagittarius Arm", armAt(38, 5.95)],
    ["Outer Arm", armAt(42, 11.9)],
  ];
  function nameFar() {
    farNames = [];
    if (!far.ready) return;
    const D = len(cam.p),
      v = D / 1e6,
      put = (s, p, a = 0.72, mid = false, r = 0, i = -2) => farNames.push({ s, p, a, mid, r, i });
    if (D > 9e3 && D < 9e4) for (const [s, p] of ARMS) put(s, p, 0.8, true);
    if (D > 4e3 && D < 2.5e5) put("Center of the Milky Way", far.CENTRE, 0.8);
    /* names are drawn in this order and later ones give way, so the nearest cluster wins over one behind it */
    if (v > 9 && v < 900)
      for (const [L, q] of far.PLACES.map((q) => [len(add(mul(q.p, 1e6), cam.p, -1)), q]).sort((a, b) => a[0] - b[0]))
        if (L < 1.5 * D) put(q.name, mul(q.p, 1e6), 0.85); /* one far behind home would seem to name whatever is in front of it */
    if (v < 45) {
      const L = far.exposure(v, lim()),
        l = [];
      for (const i of far.named) {
        if (i >= far.DEEP) break;
        const k = i - far.GAL,
          x = far.G.P[k * 3] - cam.p[0] / 1e6,
          y = far.G.P[k * 3 + 1] - cam.p[1] / 1e6,
          z = far.G.P[k * 3 + 2] - cam.p[2] / 1e6,
          away = Math.hypot(x, y, z),
          m = far.G.K[k] + 5 * Math.log10(away) + 25;
        if (v > 0.3 && away > 1.5 * v) continue; /* far behind home, as below */
        if (m < L - (grounded ? 0.3 : 3.2)) l.push([m, i]);
      }
      l.sort((a, b) => a[0] - b[0]);
      for (const [, i] of l.slice(0, 14)) put(label(i).replace(/ \(.*\)$/, ""), pos(i), 0.72, false, far.sizeOf(i) * 1e6, i);
    }
    if (v > 60 && v < 700) put("Boötes Void", BOOTES, 0.5, true);
    if (v > 330 && v < 4500) put("Sloan Great Wall", WALL_SLOAN, 0.7);
    if (v > 700) for (const [k, s] of far.D.name) put(s === "MoM-z14" ? "MoM-z14, the farthest galaxy known" : s, far.pos(far.DEEP + k), 0.8);
  }
  const skyPoint = (ra, dec, mpc) => [
    Math.cos(dec * D2R) * Math.cos(ra * D2R) * mpc * 1e6,
    Math.cos(dec * D2R) * Math.sin(ra * D2R) * mpc * 1e6,
    Math.sin(dec * D2R) * mpc * 1e6,
  ];
  const BOOTES = skyPoint(222.5, 46, 215),
    WALL_SLOAN = skyPoint(195, 1.5, 325);

  /* ---------- flying past stars plays them ---------- */
  let lastPass = 0,
    prev = [0, 0, 0];
  function passBy(t) {
    const d = add(cam.p, prev, -1),
      L = len(d);
    moved = d;
    if (outOn || L < 0.02 || !ac || sphere || flare || t - lastPass < (len(cam.p) > 3000 ? 170 : 75)) {
      prev = cam.p.slice();
      return;
    }
    const k = mul(d, 1 / L),
      a = dot(prev, k),
      R = clamp(L * 2.2, 1.5, 9),
      R2 = R * R,
      P = S.P,
      V = S.V,
      Y = cam.y;
    let best = -1,
      bm = 6;
    if (len(cam.p) > 3000) {
      /* past the stars: the biggest galaxy near the path */
      const D2 = (len(cam.p) * 0.16) ** 2,
        G = far.G;
      for (let i = 0; i < G.n; i++) {
        const q = [G.P[i * 3] * 1e6 - prev[0], G.P[i * 3 + 1] * 1e6 - prev[1], G.P[i * 3 + 2] * 1e6 - prev[2]],
          z = dot(q, k);
        if (z < 0 || z > L || dot(q, q) - z * z > D2 || G.K[i] > bm) continue;
        bm = G.K[i];
        best = far.GAL + i;
      }
      if (best >= 0) {
        tone(best, 0, 0.3);
        lastPass = t;
      }
      prev = cam.p.slice();
      return;
    }
    for (let i = 0, j = 0; i < S.n; i++, j += 3) {
      const z = (P[j] + V[j] * Y) * k[0] + (P[j + 1] + V[j + 1] * Y) * k[1] + (P[j + 2] + V[j + 2] * Y) * k[2] - a;
      if (z < 0 || z > L) continue;
      const x = P[j] + V[j] * Y - prev[0] - k[0] * z,
        y = P[j + 1] + V[j + 1] * Y - prev[1] - k[1] * z,
        w = P[j + 2] + V[j + 2] * Y - prev[2] - k[2] * z;
      if (x * x + y * y + w * w < R2 && S.M[i] < bm) {
        bm = S.M[i];
        best = i;
      }
    }
    if (best >= 0 && best !== S.sol) {
      tone(best, 0, 0.42);
      lastPass = t;
    }
    prev = cam.p.slice();
  }

  /* ---------- picking ---------- */
  function pick(x, y, rad) {
    let best = -1,
      bs = 1e9;
    const L = lim(),
      [r, u, f] = B,
      c = cam.p,
      Y = cam.y,
      P = S.P,
      V = S.V;
    for (let i = 0, j = 0; i < S.n; i++, j += 3) {
      const a = P[j] + V[j] * Y - c[0],
        b = P[j + 1] + V[j + 1] * Y - c[1],
        e = P[j + 2] + V[j + 2] * Y - c[2],
        z = a * f[0] + b * f[1] + e * f[2];
      if (z <= 0) continue;
      const sx = W / 2 + ((a * r[0] + b * r[1] + e * r[2]) / z) * F - x;
      if (sx > rad || sx < -rad) continue;
      const sy = CY - ((a * u[0] + b * u[1] + e * u[2]) / z) * F - y;
      const q = Math.hypot(sx, sy);
      if (q > rad) continue;
      const D = Math.sqrt(a * a + b * b + e * e),
        sa = (a * ZEN[0] + b * ZEN[1] + e * ZEN[2]) / D,
        m = S.M[i] + 2.171472 * Math.log(D) - 5 + haze(sa);
      const lit = sphere > 0 && Math.hypot(a + c[0], b + c[1], e + c[2]) < sphere;
      if (i !== S.sol && !lit && m > L - (sphere > 0 ? 1.7 : 0.1)) continue;
      if (i === S.sol && D < 0.004) continue;
      if (cam.rho > 0 && hidden([a / D, b / D, e / D])) continue;
      const s = q + m * 2.6;
      if (s < bs) {
        bs = s;
        best = i;
      }
    }
    const [fs, fi] = far.pick(farView(), x, y, rad);
    return fi >= 0 && fs < bs ? fi : best;
  }

  /* ---------- interface ---------- */
  const say = (s) => {
    $("say").textContent = s;
  };
  const unsay = (s) => $("say").textContent === s && say("");
  let touring = false,
    tourId = 0,
    yRun = 0;
  const wait = (ms, id) => new Promise((r) => setTimeout(() => r(id === tourId), ms));
  function status() {
    const D = len(cam.p) * LY,
      v = (len(moved) * LY) / Math.max(0.004, dt),
      c = v * 31557600;
    if (!started) return;
    /* Past the nearby stars, or on the way out, the heading is the age of the light we see: a date that runs backward.
       At a stop it belongs to the thing worth seeing there; visiting something, to that thing. */
    /* on a trip, how far out along the way: the view turns from the Sun to the middle of the galaxy as it goes */
    const along = trip.on && D > 0.02 ? 10 ** trip.s * LY : D;
    const guest = !trip.on && focus && focus.i != null && len(add(cam.p, focus.p, -1)) < len(focus.p) * 0.5 ? focus.i : -1,
      dated = !onGround() && D > 0.02 && (trip.on || D > 3300),
      aim = Math.log10(guest >= 0 ? len(focus.p) * LY : trip.on ? lookAt(along) : Math.min(D, far.WALL * LY * 1e6));
    seen = !dated ? -0.4 : calm ? aim : seen + (aim - seen) * 0.6;
    const ly = 10 ** (Math.abs(aim - seen) < 0.002 ? aim : seen),
      ago = far.lightAge(ly / LY / 1e6);
    const head = onGround()
      ? (W < 560 ? PLACE.short : PLACE.full)
      : D < 0.02
        ? cam.rho > 0
          ? "Leaving Earth"
          : "At the Sun"
        : dated
          ? "Light from " + agoWords(ago)
          : `${D < 10 ? D.toFixed(1) : fmt(D)} light-years from the Sun`;
    if ($("where").textContent !== head) $("where").textContent = head;
    let s;
    if (onGround()) s = dateText;
    else if (dated) {
      const then = ago < 4100 ? "" : far.then(ago),
        howFar = `${ly < 10 ? ly.toFixed(1) : far.words(ly)} light-years away`,
        who = guest >= 0 ? inWords(guest) : trip.on && atStop && Math.abs(aim - seen) < 0.03 ? far.STOPS[stopNow].who : "";
      s = `${then ? `It set out ${then}, and` : "It"} reaches home tonight from ${who ? who + ", " + (ly > 1e9 ? "now " : "") : ly > 1e9 ? "a place now " : ""}${howFar}.`;
    } else if (c > 1e6 && !(mode === "orbit" && dragging)) s = `Moving at ${far.words(c)} times the speed of light`;
    else if (Math.abs(cam.y + 2000 - nowYear) > 100) s = "Year " + yearName(cam.y + 2000);
    else {
      const m = S.sol >= 0 ? 4.85 + 5 * Math.log10(Math.max(D / LY, 1e-6) / 10) : -26;
      s =
        D < 0.02
          ? "Drag to look around"
          : m < -1.4
            ? "From here the Sun outshines every star in our night sky"
            : m < 2
              ? "From here the Sun is one of the bright stars"
              : m < 6
                ? "From here the Sun is a faint star"
                : m < 9.5
                  ? "From here you'd need binoculars to see the Sun"
                  : "From here you'd need a telescope to see the Sun";
    }
    if ($("sub").textContent !== s) $("sub").textContent = s;
    if (!sliding) $("od").value = onGround() ? 0 : toSlider(along);
    const told = onGround() ? "Home" : `${atStop ? far.STOPS[stopNow].name + ". " : ""}${head}`;
    if ($("od").getAttribute("aria-valuetext") !== told) $("od").setAttribute("aria-valuetext", told);
    const near = far.STOPS.reduce((a, q, k) => (Math.abs(Math.log10(q.view / Math.max(D, 1))) < Math.abs(Math.log10(far.STOPS[a].view / Math.max(D, 1))) ? k : a), 0);
    if (near !== stopNow || atStop !== atOne(near, D) || landed !== onGround()) {
      stopNow = near;
      atStop = atOne(near, D);
      landed = onGround();
      paintStops();
    }
  }
  /* a name as it reads in the middle of a sentence */
  const inWords = (i) => {
    const n = label(i);
    if (/^(Quasar|Galaxy|Star cluster|Globular cluster|Open cluster|Unnamed star)$/i.test(n)) return "a " + n.toLowerCase().replace("unnamed star", "star with no name");
    return /(Galaxy|Cluster|Supercluster|Cloud|Wall|Dwarf|Pleiades|Hyades)\b/.test(n) && !/^(The|NGC|IC|M\d|\S+'s) ?/.test(n) ? "the " + n : n;
  };
  /* "1992", "about 975 BC", "2.5 million years ago" */
  const agoWords = (ago) =>
    ago < 1
      ? "less than a year ago"
      : ago < 4100
        ? (ago > 300 ? "about " : "") + (ago < nowYear && ago > nowYear - 1000 ? "the year " : "") + yearName(nowYear - ago)
        : far.words(ago) + " years ago";
  let seen = -0.4; /* log10 of the distance, in light-years, that the heading is about */
  /* The slider has one step per stop. Within a step, distance grows as a power of ten. Gives log10 of light-years. */
  const RUNGS = [-0.4, ...far.STOPS.map((q) => Math.log10(q.view))];
  const fromSlider = (v) => {
    const k = clamp(Math.floor(v), 0, RUNGS.length - 2);
    return RUNGS[k] + (RUNGS[k + 1] - RUNGS[k]) * (v - k);
  };
  const toSlider = (D) => {
    const l = Math.log10(Math.max(D, 0.4)),
      k = clamp(RUNGS.findLastIndex((r) => r <= l), 0, RUNGS.length - 2);
    return clamp(k + (l - RUNGS[k]) / (RUNGS[k + 1] - RUNGS[k]), 0, RUNGS.length - 1);
  };
  /* what the heading is about when the camera is this far out: from one stop's subject to the next one's */
  const LOOKS = [-0.4, ...far.STOPS.map((q) => Math.log10(q.look))];
  const lookAt = (D) => {
    const u = toSlider(D),
      v = Math.abs(u - Math.round(u)) < 0.04 ? Math.round(u) : u, /* at a stop, exactly its subject */
      k = clamp(Math.floor(v), 0, LOOKS.length - 2);
    return 10 ** (LOOKS[k] + (LOOKS[k + 1] - LOOKS[k]) * (v - k));
  };
  /* the stop nearest to where we are, and whether we are standing at it */
  let sliding = false,
    stopNow = 0,
    landed = null,
    atStop = false;
  const atOne = (k, D) => !onGround() && Math.abs(Math.log10(far.STOPS[k].view / Math.max(D, 1))) < 0.12;
  function paintStops() {
    [...$("marks").children].forEach((b, k) => b.setAttribute("aria-current", String(k ? k === stopNow + 1 && atStop : onGround())));
    const end = stopNow === far.STOPS.length - 1 && atStop;
    $("send").disabled = !(atStop && far.ready) || end;
    $("farther").disabled = $("allout").disabled = end;
    $("closer").disabled = onGround();
  }
  let cardYear = 0;
  function cardButtons() {
    const atSun = len(cam.p) < 0.01;
    $("csun").hidden = atSun;
    $("csun").textContent = len(cam.p) > 3e4 ? "Find home" : "Find the Sun";
    /* no "Fly there" for the place you are at */
    $("cgo").hidden = picked === S.sol ? atSun : !!focus && focus.i === picked && len(add(cam.p, focus.p, -1)) < Math.max(20, far.is(picked) ? far.sizeOf(picked) * 1e7 : 0);
  }
  function refreshCard() {
    if (picked < 0 || $("card").hidden) return;
    if (cardYear !== Math.floor(cam.y)) showCard(picked);
    else cardButtons();
  }
  function showCard(i) {
    if (picked !== i) {
      $("card").classList.remove("expanded");
      $("facts").textContent = "More details";
      $("facts").setAttribute("aria-expanded", "false");
      $("card").scrollTop = 0;
    }
    picked = i;
    cardYear = Math.floor(cam.y);
    const c = $("card"),
      b = $("cb");
    if (i < 0) {
      c.hidden = true;
      return;
    }
    c.hidden = false;
    $("cn").textContent = label(i);
    device?.card(i);
    b.textContent = "";
    const p = (s) => {
      const e = document.createElement("p");
      e.textContent = s;
      b.append(e);
    };
    if (far.is(i)) farCard(i, p);
    else if (i === S.sol) {
      p("Home. Every other star here is placed by its distance from this one.");
    } else {
      const ly = distSun(i) * LY,
        T = temp(S.CI[i], S.M[i]),
        R = radius(i);
      if (S.est[i]) p("Its distance has not been measured reliably, so its place here is a guess.");
      else
        p(
          `${ly < 20 ? ly.toFixed(1) : fmt(ly)} light-years from the Sun. The light we see tonight left it in ${ly > 30 ? "about " : ""}${yearName(nowYear - ly)}.`,
        );
      if (!S.est[i] && Math.abs(cam.y - TODAY) > 100) {
        const then = len(pos(i, cam.y)) * LY;
        p(
          `In the year ${yearName(cam.y + 2000)} it ${cam.y > TODAY ? "will be" : "was"} about ${then < 20 ? then.toFixed(1) : fmt(then)} light-years from the Sun.`,
        );
      }
      p(
        `${R >= 1.15 ? "About " + (R < 10 ? R.toFixed(1) : fmt(R > 100 ? Math.round(R / 10) * 10 : R)) + " times as wide as the Sun" : R <= 0.87 ? "About " + Math.round(R * 100) + "% as wide as the Sun" : "About the size of the Sun"}, near ${fmt(Math.round((T * 1.8 - 459.67) / 100) * 100)} °F at the surface.`,
      );
      const l = 10 ** (-0.4 * (S.M[i] - 4.85));
      p(
        l >= 2
          ? `Gives off ${fmt(l > 1000 ? Math.round(l / 100) * 100 : l)} times the Sun's visible light.`
          : l > 0.5
            ? "About as bright as the Sun."
            : `Gives off ${l < 0.001 ? "less than 0.1" : (l * 100).toFixed(l < 0.01 ? 2 : 0)}% of the Sun's visible light.`,
      );
    }
    // Keep the light travel time visible. The physical details are optional.
    const main = far.is(i) ? 2 : b.children.length > 3 ? 2 : 1;
    for (const para of [...b.children].slice(main)) para.className = "extra";
    $("facts").hidden = b.children.length <= main;
    const group = groupOf(i);
    $("object-kind").hidden = !!group;
    $("object-kind").textContent = objectType(i);
    $("see-pattern").hidden = !group;
    if (group) $("see-pattern").textContent = "Star in " + group.name + " · Show constellation";
    $("chear").textContent = far.is(i) ? "Hear it" : "Hear star";
    $("ensemble").hidden = !group;
    if (group) $("ensemble").textContent = "Play " + group.name;
    cardButtons();
  }
  const groupOf = (i) => i < 0 || far.is(i) ? null : sel?.ids.includes(i) ? sel : cons.find((c) => c.ids.includes(i));
  $("see-pattern").onclick = () => selectPattern(groupOf(picked));
  $("facts").onclick = () => {
    const expanded = $("card").classList.toggle("expanded");
    $("facts").textContent = expanded ? "Less detail" : "More details";
    $("facts").setAttribute("aria-expanded", expanded);
  };
  $("ensemble").onclick = () => {
    const c = groupOf(picked);
    if (!c) return;
    showCard(-1);
    stopMusic();
    tab("con");
    choose(c);
    $("flash").click();
  };
  function farCard(i, p) {
    const mpc = far.mpcOf(i),
      ly = mpc * LY * 1e6,
      ago = far.lightAge(mpc),
      then = far.then(ago),
      k = far.kind(i),
      lit = `The light we see tonight set out ${far.words(ago)} years ago${then ? ", " + then : ""}.`;
    if (k === "galaxy") {
      const T = far.typeOf(i),
        what = T > 90 ? "A galaxy" : T < -3 ? "An egg-shaped galaxy with few young stars" : T <= 0 ? "A smooth, disk-shaped galaxy" : T < 9 ? "A spiral galaxy" : "A small, irregular galaxy",
        w = 2 * far.sizeOf(i) * LY * 1e6;
      p(`${what}, ${far.words(ly)} light-years away.`);
      p(lit);
      p(`About ${far.words(w)} light-years across. The Milky Way is about 100,000.`);
    } else if (k === "deep") {
      p(far.quasar(i) ? "A quasar: a giant black hole pulling in gas, which glows brighter than a whole galaxy of stars." : far.nameOf(i) === "MoM-z14" ? "The farthest galaxy known in 2026, found with the James Webb telescope." : "A distant galaxy, mapped by a sky survey.");
      p(lit);
      p(
        `Space has stretched since then, so it is now ${far.words(ly)} light-years away. ${mpc > far.EDGE ? "A signal sent there tonight would never arrive." : `A signal sent there tonight would take ${far.words(far.arrive(mpc))} years.`}`,
      );
    } else if (k === "cluster") {
      p(`${far.globular(i) ? "A globular cluster: a ball of very old stars, often hundreds of thousands of them" : "An open cluster: stars born together that are still close"}, ${far.words(ly)} light-years away.`);
      p(ago < 4100 ? `The light we see tonight left it in about ${yearName(nowYear - ago)}.` : lit);
    } else {
      p(`A crowd of galaxies held together by their own gravity, ${far.words(ly)} light-years away.`);
      p(lit);
    }
  }
  const paintLoop = () => $("loop").setAttribute("aria-pressed", String(pulses.some((p) => p.loop && p.c === sel)));
  function setMode(m) {
    mode = m;
    $("orb").setAttribute("aria-pressed", String(m === "orbit"));
  }
  function choose(c) {
    sel = c;
    $("con-name").textContent = c.name;
    $("con").setAttribute("aria-label", "Change constellation, currently " + c.name);
    $("members").textContent = "Stars in " + c.name;
    device?.pattern(c);
    paintLoop();
  }
  function setYear(y) {
    cam.y = y;
    $("yr").value = clamp(y - (nowYear - 2000), -1e5, 1e5);
    $("yo").textContent = yearName(y + 2000);
  }
  const tabs = [...document.querySelectorAll("[data-p]")];
  let panel = "";
  function tab(p) {
    panel = p;
    if (p === "star") browse("");
    if (p !== "con") {
      $("con-views").hidden = true;
      $("views").setAttribute("aria-expanded","false");
    }
    for (const b of tabs) {
      const key = b.dataset.p, on = key === p;
      b.setAttribute("aria-pressed", on);
      b.setAttribute("aria-expanded", on);
      $("p-" + key).hidden = !on;
    }
    if (p !== "out") endFlash();
    if (p !== "light" && !flare) {
      $("msg").setAttribute("aria-live", "off");
      $("msg").textContent = "Try a birthday or an anniversary. The date stays on this device.";
      setSphere(0);
      if (navId === lightNav) takeOver();
    }
    if (p !== "time") {
      yRun++;
      setYear(TODAY);
    }
  }

  async function tour() {
    const id = ++tourId,
      c = star0,
      ok = () => id === tourId,
      P = (l = 9) =>
        new Promise((r) => {
          pulse(c, false, l).done = () => r(ok());
        });
    stopMusic();
    showCard(-1);
    $("dock").hidden = true;
    touring = true;
    if (!onGround() || dot(cam.f, groundLook()) < 0.98 || Math.abs(cam.fov - 72) > 2) {
      say("Returning to tonight’s sky.");
      if (!(await goHome()) || !ok()) return;
    }

    choose(c);
    const d = norm(conCentre(c));
    say(`${PLACE.short}, 9 pm tonight. ${c.name} is in the ${compass(az(d))}.`);
    if (!(await wait(4200, id))) return;
    say(`Suppose every star in ${c.name} flashed at the same moment. The nearest flashes would reach you first.`);
    if (!(await wait(4600, id))) return;
    if (!(await P())) return;
    say("That rhythm is the real distance to each star, sped up. Bigger stars play lower notes.");
    if (!(await wait(4600, id))) return;
    say("Now leave Earth and go around to the side.");
    if (!(await sideView(c, 11000)) || !ok()) return;
    say(`This is still ${c.name}. The shape only works from Earth.`);
    if (!(await wait(4600, id))) return;
    say("From here, the same flash plays a different rhythm.");
    if (!(await P())) return;
    const D = len(cam.p) * LY;
    say(`And that is the Sun, ${fmt(D)} light-years away. This map goes millions of times farther.`);
    setMode("look");
    journey();
    if (!(await turnTo([0, 0, 0], 2600)) || !ok()) return;
    if (!(await wait(4200, id))) return;
    await turnTo(focus.p, 2200);
    if (!ok()) return;
    setMode("orbit");
    endTour();
  }
  function endTour() {
    tourId++;
    touring = false;
    $("skip").hidden = true;
    $("dock").hidden = false;
    tab("");
    if (document.activeElement === $("skip") || document.activeElement === $("free"))
      $("tabs").firstElementChild.focus({ preventScroll: true });
    say("");
  }
  const TAP = matchMedia("(pointer:coarse)").matches ? "Tap" : "Click";
  $("hint").textContent = TAP + " any star to hear its light.";
  let started = false;
  function begin(how) {
    /* browsers allow sound only after a click or a key, so a visit that starts with a pinch gets it at the first of those */
    if (how !== "pinch") initAudio();
    started = true;
    $("intro").hidden = true;
    $("play").hidden = false;
    $("plc2").hidden = true;
    $("plc").hidden = $("home").hidden = $("time").hidden = false;
    if (how === "tour") {
      $("skip").textContent = "Skip the tour";
      $("skip").hidden = false;
      tour();
      $("skip").focus({ preventScroll: true });
      return;
    }
    choose(star0);
    endTour();
    if (how === "out") allOut();
    if (how === "free") tab("star");
  }

  $("start").onclick = () => !started && begin("out");
  $("tour").onclick = () => {
    tab("");
    begin("tour");
  };
  $("free").onclick = () => !started && begin("free");
  $("skip").onclick = () => {
    if (outOn) {
      stopOut();
      endFlash();
      takeOver();
      journey();
      return;
    }
    takeOver();
    stopLoops();
    rings = [];
    endTour();
  };
  $("snd").onclick = () => {
    soundOn = !soundOn;
    initAudio();
    if (out) out.gain.setTargetAtTime(soundOn ? 0.8 : 0, ac.currentTime, 0.05);
    $("snd").setAttribute("aria-pressed", soundOn);
    $("snd").title = soundOn ? "Mute" : "Turn sound on";
  };
  $("abt").onclick = () => {
    $("about").showModal();
    $("about").scrollTop = 0;
  };
  $("abx").onclick = () => $("about").close();
  $("cx").onclick = () => showCard(-1);
  $("cgo").onclick = () => {
    const i = picked;
    stopOut();
    endFlash();
    setSphere(0);
    i === S.sol
      ? goHome()
      : flyTo(i).then(() => {
          if (picked === i) showCard(i);
        });
  };
  $("chear").onclick = () => {
    tone(picked);
    rings.push({ i: picked, t: performance.now(), b: 0.6 });
  };
  $("csun").onclick = () => {
    stopOut();
    journey();
    setMode("look");
    turnTo([0, 0, 0]);
  };
  function selectPattern(c) {
    if (outOn || touring) return;
    showCard(-1);
    tab("con");
    choose(c);
    say(c.name + " · Constellation");
    earthView(c);
  }
  $("con").onclick = () => browse("cons");
  $("members").onclick = () => browse("members");
  $("views").onclick = () => {
    $("con-views").hidden = !$("con-views").hidden;
    $("views").setAttribute("aria-expanded",!$("con-views").hidden);
  };
  /* From outside the galaxy a constellation is a speck, and its light would take longer than the stars will last */
  const nearEnough = async () => {
    const n = stops;
    if (len(cam.p) < 3000) return true;
    say(`Back home, to hear ${sel.name}.`);
    return (await earthView(sel)) && n === stops;
  };
  const LOOPING = "Looping. Fly somewhere else and the rhythm changes. Loop a second constellation to add a layer.";
  /* Constellations and flashes play on whichever tool is open, so the button to stop them is outside the tools.
     The tour and the long flight have their own button. */
  let stops = 0;
  function stopMusic() {
    stops++;
    stopLoops();
    endFlash();
    silence();
    rings = [];
    unsay(LOOPING);
    unsay(FLASH);
    paintStop();
  }
  function paintStop() {
    const b = $("stop"),
      on = !touring && !outOn && (pulses.length > 0 || !!flare);
    if (b.hidden !== on) return;
    if (!on && document.activeElement === b)
      tabs.find((t) => t.getAttribute("aria-pressed") === "true").focus({ preventScroll: true });
    b.hidden = !on;
  }
  $("stop").onclick = stopMusic;
  $("flash").onclick = async () => {
    if (!(await nearEnough())) return;
    const old = pulses.find((p) => p.c === sel);
    if (old) {
      hush(old);
      pulses.splice(pulses.indexOf(old), 1);
      paintLoop();
    }
    pulse(sel, false);
  };
  $("loop").onclick = async () => {
    if (!(await nearEnough())) return;
    const old = pulses.filter((p) => p.c === sel),
      was = old.some((p) => p.loop);
    for (const p of old) {
      hush(p);
      pulses.splice(pulses.indexOf(p), 1);
    }
    sel.lit = null;
    if (!was) {
      pulse(sel, true);
      say(LOOPING);
    } else {
      $("tick").textContent = "";
      unsay(LOOPING);
      if (!pulses.length) silence();
    }
    paintLoop();
    paintStop();
  };
  $("side").onclick = () => {
    setSphere(0);
    say(`${sel.name} from the side.`);
    sideView(sel, 8000);
  };
  $("front").onclick = () => {
    setSphere(0);
    say(`${sel.name} from Earth.`);
    earthView(sel);
  };
  $("lines").onclick = () => {
    allLines = !allLines;
    $("lines").setAttribute("aria-pressed", allLines);
  };
  const NICK = {
    sun: "sol",
    "the sun": "sol",
    "north star": "polaris",
    "pole star": "polaris",
    "dog star": "sirius",
    "alpha centauri": "rigil kentaurus",
    "alpha cen": "rigil kentaurus",
    lmc: "large magellanic cloud",
    smc: "small magellanic cloud",
    m45: "pleiades",
    "seven sisters": "pleiades",
    "great andromeda galaxy": "andromeda galaxy",
    "hercules galaxy cluster": "hercules cluster",
    "coma": "coma cluster",
  };
  /* searches answered by a stop on the way out */
  const AT_STOP = {
    "milky way": 2,
    "milky way galaxy": 2,
    galaxy: 2,
    "bootes void": 5,
    "sloan great wall": 6,
    "oldest light": 8,
    "cosmic microwave background": 8,
    cmb: 8,
    "big bang": 8,
  };
  async function locateWorld(i) {
    if (!started) begin("planet");
    stopOut();
    stopMusic();
    showCard(-1);
    tab("");
    vel = hold = 0;
    const home = i === solarSystem.earth;
    targetPlanet = -1;
    if (home || !grounded || cam.g !== 1) {
      say("Returning to Earth.");
      if (!(await goHome()) || home || !grounded) return;
    }
    journey();
    setMode("look");
    cam.fov = 72;
    const dir = planets[i].dir;
    targetPlanet = i;
    say(solarSystem.worlds[i].name + " · " + Math.round(alt(dir)) + "° up in the " + compass(az(dir)) + " at 9 pm.");
    await turnTo(dir,1400);
  }
  function openWorld(i) {
    if ($("free").disabled || touring || outOn) return;
    solarSystem.open({
      at: k => planets[k], alt, direction: d => compass(az(d)), place: () => PLACE.short,
      locate: locateWorld, sound: () => soundOn,
      hear: w => {
        if (!soundOn) $("snd").click();
        initAudio();
        tone(S.sol,0,.78,w);
      },
    }, i);
  }
  $("planets").onclick = $("browse-planets").onclick = () => openWorld();
  const NEBULAS = /^((messier|m) ?(1|8|20|27|42|43|57|76|97)|.*\bnebula)$/;
  const PLACE_NAMES = new Map(
    far.PLACES.flatMap((q, k) => [
      [q.name.toLowerCase(), far.PLA + k],
      [q.name.toLowerCase().replace(/ (cluster|supercluster)$/, ""), far.PLA + k],
    ]),
  );
  const find = (name = $("q").value) => {
    let s = name.trim()
      .toLowerCase()
      .replace(/\u2019/g, "'").replace(/^the /,"");
    if (Object.hasOwn(NICK,s)) s = NICK[s];
    if (!s) return null;
    let i = s === "hercules cluster" ? PLACE_NAMES.get(s) : byName.get(s)?.[0];
    if (i == null) i = far.byName.get(s.replace(/^(m|ngc|ic)(\d)/, (_, a, b) => (a === "m" ? a : a + " ") + b));
    if (i == null) i = PLACE_NAMES.get(s) ?? PLACE_NAMES.get(s.replace(/ (cluster|supercluster)$/, ""));
    if (i == null) i = byHip.get(+s.replace(/^hip\s*/, ""));
    if (/^(messier|m|ngc|ic|hip) ?\d+$/.test(s)) return i ?? null; /* M1 is not the start of M100 */
    if (i == null) i = named.find((k) => S.name[k].toLowerCase().startsWith(s));
    if (i == null) i = far.named.find((k) => far.nameOf(k).toLowerCase().startsWith(s));
    return i;
  };
  const visit = (i) => {
    stopOut();
    yRun++;
    endFlash();
    setSphere(0);
    showCard(i);
    say("");
    flyTo(i).then(() => {
      if (picked === i) showCard(i);
    });
  };
  function selectObject(i) {
    tab("");
    if (i === S.sol) return $("home").click();
    visit(i);
    const other = far.is(i) ? null : twins(i).find((k) => k !== i);
    if (other != null && !/hip/i.test($("q").value) && !/^\d+$/.test($("q").value.trim()))
      say(
        `Two stars share the name ${S.name[i]}. ${S.hip[i] ? "This is HIP " + S.hip[i] + ". " : ""}${S.hip[other] ? `Search for HIP ${S.hip[other]} to see the other.` : "The other is its close companion."}`,
      );
  }

  /* One finder for whole patterns, individual objects and familiar nicknames. */
  const objectType = i => !far.is(i) ? "Star" : far.kind(i) === "place" ? "Galaxy cluster"
    : far.kind(i) === "cluster" ? "Star cluster" : far.kind(i) === "deep" && far.quasar(i) ? "Quasar" : "Galaxy";
  const patternNames = {
    Ori:"The Hunter", UMa:"Great Bear · Big Dipper", UMi:"Little Bear · Little Dipper",
    Cas:"The W shape", Sco:"Scorpion", Peg:"Winged horse", And:"Chained princess",
    Her:"The hero", Boo:"The herdsman",
  };
  const patternTitle = c => patternNames[c.id] || (c.name === c.en ? c.name : c.en);
  // Project the catalog lines onto each pattern's own patch of sky.
  function patternIcon(c) {
    const svg = $("browse-cons").querySelector("svg").cloneNode(false);
    const axis = norm(conCentre(c)), right = norm(cross(axis,[0,0,1])), up = cross(right,axis);
    const points = new Map(c.ids.map(i => {
      const d = norm(pos(i,cam.y));
      return [i,[dot(d,right), -dot(d,up)]];
    }));
    const scale = 11 / Math.max(.001,...Array.from(points.values(),p=>Math.hypot(...p)));
    const xy = i => points.get(i).map(x=>(14+x*scale).toFixed(2));
    const path = document.createElementNS(svg.namespaceURI,"path");
    path.setAttribute("d",c.segs.map(([a,b])=>"M"+xy(a)+"L"+xy(b)).join(""));
    path.setAttribute("stroke-width",".8");
    svg.append(path);
    for (const i of c.ids) {
      const dot = document.createElementNS(svg.namespaceURI,"circle"), [x,y] = xy(i);
      dot.setAttribute("cx",x);
      dot.setAttribute("cy",y);
      dot.setAttribute("r","1.1");
      dot.setAttribute("fill","currentColor");
      dot.setAttribute("stroke","none");
      svg.append(dot);
    }
    return svg;
  }
  const patternItem = c => ({
    kind:"cons", name:c.name, detail:c.name === patternTitle(c) ? "Constellation" : "Constellation · "+patternTitle(c), c,
    pick:()=>selectPattern(c),
  });
  const objectItem = (i,description) => ({
    kind:far.is(i) ? "galaxies" : "stars", name:label(i), detail:description || objectType(i),
    pick:()=>selectObject(i),
  });
  const planetItem = w => ({kind:"planets", name:w.name, detail:"Planet", pick:()=>openWorld(w.i)});
  const stopItem = (name,k,detail) => ({
    kind:"galaxies", name, detail, pick:()=>{tab("out"); goStop(k);},
  });
  let category = "", results = [];
  function listMatches(title,items) {
    results = items;
    $("match-title").textContent = title;
    const list = $("matches");
    list.replaceChildren();
    for (const item of items) {
      const b = document.createElement("button"), words = document.createElement("div"), sub = document.createElement("span");
      b.dataset.kind = item.kind;
      if (item.c) b.dataset.constellation = item.c.id;
      sub.textContent = item.detail;
      words.append(item.name,sub);
      b.append(item.c ? patternIcon(item.c) : $("browse-"+item.kind).querySelector("svg").cloneNode(true), words);
      b.onclick = item.pick;
      list.append(b);
    }
    list.scrollTop = 0;
  }
  const starDistance = i => S.est[i] ? "Distance uncertain" : (distSun(i)*LY).toLocaleString("en-US",{maximumFractionDigits:1})+" light-years away";
  function setCategory(key) {
    category = key;
    for (const b of $("browse").querySelectorAll("[aria-pressed]"))
      b.setAttribute("aria-pressed", b.id === "browse-"+(key === "members" ? "stars" : key));
    $("fly").hidden = true;
    $("flight-tools").setAttribute("aria-expanded","false");
  }
  function browse(key) {
    if (panel !== "star") tab("star");
    setCategory(key);
    $("q").value = "";
    say("");
    if (key === "stars") {
      const bright = flareFrom("eye").find(i=>alt(norm(pos(i,TODAY)))>10);
      const favorites = new Map();
      if (bright != null) favorites.set(bright,"A bright star above your horizon at 9 pm");
      for (const [name,why] of [
        ["polaris","The North Star"],["sirius","The brightest star in the night sky"],
        ["proxima centauri","Our nearest star beyond the Sun"],["betelgeuse","A red supergiant in Orion"],
        ["rigel","A blue star in Orion"],["vega","A bright star in the Lyre"],
      ]) {
        const i = byName.get(name)?.[0];
        if (i != null && !favorites.has(i)) favorites.set(i,why);
      }
      return listMatches("Pick a single star",Array.from(favorites,([i,why])=>objectItem(i,why)));
    }
    if (key === "members") {
      const ids = [...sel.ids].sort((a,b)=>Number(!!S.name[b])-Number(!!S.name[a]) || appMag(a)-appMag(b));
      return listMatches("Stars in "+sel.name,ids.map(i=>objectItem(i,starDistance(i))));
    }
    if (key === "cons") {
      const picks = [star0.id,"Ori","UMa","Cas","Cru","Cyg","Leo","Sco"];
      const ordered = [...new Set(picks.map(id=>cons.find(c=>c.id===id)))].filter(Boolean);
      listMatches("Pick a whole star pattern",ordered.map(patternItem));
      const all = document.createElement("button");
      all.textContent = "All "+cons.length+" constellations, A–Z";
      all.id = "all-cons";
      all.onclick = () => {
        listMatches("All constellations · A–Z",cons.map(patternItem));
        $("matches").firstElementChild.focus({preventScroll:true});
      };
      $("matches").append(all);
      return;
    }
    if (key === "galaxies") {
      const choices = [stopItem("Milky Way",2,"Our home galaxy")];
      for (const [name,why] of [["m31","Our large spiral neighbor"],["m51","Two galaxies interacting"],
        ["m104","A galaxy shaped like a hat"],["large magellanic cloud","A companion of the Milky Way"],["m33","A nearby spiral galaxy"]]) {
        const i = far.byName.get(name);
        if (i != null) choices.push(objectItem(i,why));
      }
      return listMatches(far.ready ? "Pick a galaxy" : farFailed ? "Galaxy catalog unavailable" : "Loading galaxies…",far.ready ? choices : []);
    }
    listMatches("",[]);
  }
  for (const key of ["stars","cons","galaxies"])
    $("browse-"+key).onclick = () => browse(category === key ? "" : key);
  $("flight-tools").onclick = () => {
    $("fly").hidden = !$("fly").hidden;
    $("flight-tools").setAttribute("aria-expanded",!$("fly").hidden);
  };
  function searchSky() {
    const q = plain($("q").value).replace(/^the /,"");
    setCategory("");
    say("");
    if (!q) return listMatches("",[]);
    if (q === "moon" || q === "pluto") return listMatches("The Moon and Pluto are left out of this map.",[]);
    if (NEBULAS.test(q)) return listMatches("That’s a cloud of gas. Try a star or constellation instead.",[]);
    const hits = [], seen = new Set();
    const addHit = (item, terms) => {
      const names = terms.map(plain);
      const rank = names.includes(q) ? 0 : names.some(s=>s.startsWith(q)) ? 1 : 2;
      if (rank === 2 && !names.some(s=>s.includes(q))) return;
      const key = item.kind+":"+item.name;
      if (!seen.has(key)) hits.push({...item,rank});
      seen.add(key);
    };
    for (const w of solarSystem.worlds) addHit(planetItem(w),[w.name]);
    for (const c of cons) addHit(patternItem(c),[c.name,c.en,patternTitle(c),...patternTitle(c).split(" · ")]);
    if (Object.hasOwn(AT_STOP,q)) addHit(stopItem(q==="milky way" ? "Milky Way" : far.STOPS[AT_STOP[q]].mark, AT_STOP[q],"Journey stop"),[q]);
    const direct = find();
    if (direct != null) {
      const exact = Object.hasOwn(NICK,q) || far.byName.has(q) || PLACE_NAMES.has(q) || /^(hip |hip|ngc |ngc|ic |ic|m|messier )?\d+$/.test(q);
      addHit(objectItem(direct),[label(direct),exact ? q : ""]);
    }
    for (const [alias,name] of Object.entries(NICK)) {
      const i = byName.get(name)?.[0] ?? far.byName.get(name);
      if (i!=null) addHit(objectItem(i),[alias,label(i)]);
    }
    // Keep catalog numbers exact. In particular, M1 must never send someone to M100.
    if (!/^(?:(?:hip|ngc|ic|m|messier) ?)?\d+$/.test(q))
      for (const collection of [named,far.named])
        for (const i of collection) {
          const name = label(i);
          if (plain(name).includes(q)) addHit(objectItem(i),[name]);
        }
    for (const [s,i] of PLACE_NAMES) addHit(objectItem(i),[s,label(i)]);
    hits.sort((a,b)=>a.rank-b.rank);
    const noMatch = "That one isn't in the catalogs. Try a category above.";
    listMatches(hits.length ? "Choose a match" : noMatch,hits.slice(0,8));
  }
  $("q").oninput = searchSky;
  $("qgo").onclick = () => {
    const q = plain($("q").value).replace(/^the /,"");
    if (!q) return $("q").focus();
    if (/^(planets?|solar system)$/.test(q)) return openWorld();
    if (/^stars?$/.test(q)) return browse("stars");
    if (/^constellations?$/.test(q)) return browse("cons");
    if (q === "galaxies") return browse("galaxies");
    searchSky();
    if (results.length === 1 || (results[0]?.rank === 0 && results[1]?.rank !== 0)) results[0].pick();
    else if (results.length) $("matches").firstElementChild.focus({preventScroll:true});
  };
  $("q").onkeydown = (e) => {
    if (e.key === "ArrowDown" && results.length) {
      e.preventDefault();
      $("matches").firstElementChild.focus();
    }
    if (e.key === "Enter") {
      // The new planet dialog focuses Close. Don't let this same Enter press activate it.
      e.preventDefault();
      $("qgo").click();
    }
  };
  $("matches").onkeydown = e => {
    if (!["ArrowDown","ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === "ArrowUp" ? e.target.previousElementSibling || $("q") : e.target.nextElementSibling;
    next?.focus();
  };
  $("rnd").onclick = () => {
    /* half the time a star, half the time something past the stars that has a proper name */
    const stars = named.filter((i) => i !== S.sol && !S.est[i] && S.name[i].length > 3 && !/ /.test(S.name[i])),
      others = far.named.filter((i) => i < far.CLU && /[A-Z][a-z]{3,}|^M\d|^3C/.test(label(i))),
      l = others.length && Math.random() < 0.5 ? others : stars;
    selectObject(l[Math.floor(Math.random() * l.length)]);
  };
  for (const [b, d] of [
    ["fw", 1],
    ["bk", -1],
  ]) {
    const e = $(b);
    e.onpointerdown = (v) => {
      e.setPointerCapture(v.pointerId);
      thrust(d);
    };
    e.onpointerup = e.onpointercancel = () => {
      hold = 0;
    };
    e.onkeydown = (v) => {
      if ((v.key === " " || v.key === "Enter") && !v.repeat) thrust(d);
    };
    e.onkeyup = e.onblur = () => {
      hold = 0;
    };
    e.oncontextmenu = (v) => v.preventDefault();
  }
  $("orb").onclick = () => {
    if (mode === "orbit") setMode("look");
    else {
      if (!canOrbit()) setFocus(conCentre(sel), sel.name);
      setMode("orbit");
      leave(1500);
      journey();
      turnTo(focus.p, 900);
    }
  };
  /* hand flying speeds up with the room around you: slow near something, fast in the open */
  const pace = () => {
    const D = len(cam.p),
      f = focus && !focus.home ? len(add(cam.p, focus.p, -1)) : D;
    return Math.max(1, Math.min(D, f) / 70);
  };
  function thrust(d) {
    stopOut();
    takeOver();
    trip.on = false;
    leave(1500);
    hold = d;
    initAudio();
  }
  async function timeView() {
    const c = cons.find((c) => c.id === "UMa");
    yRun++;
    choose(c);
    setSphere(0);
    say("The Big Dipper is part of Ursa Major. Move the slider to see it change.");
    leave(1400);
    await earthView(c, 3500, [0, 0, 1]); /* celestial north up, so the Dipper sits level */
  }
  $("yr").oninput = (e) => {
    yRun++;
    leave(900);
    cam.y = +e.target.value + (nowYear - 2000);
    $("yo").textContent = yearName(cam.y + 2000);
  };
  $("ynow").onclick = () => {
    yRun++;
    setYear(TODAY);
  };
  $("yplay").onclick = async () => {
    const id = ++yRun;
    if (!(await leave(900)) || id !== yRun) return;
    const t0 = performance.now(),
      n = nowYear - 2000;
    const s = () => {
      if (id !== yRun) return;
      const k = clamp((performance.now() - t0) / 14000, 0, 1);
      setYear(n - 1e5 + 2e5 * k);
      if (k < 1) requestAnimationFrame(s);
    };
    s();
  };
  // A civil date is a whole day, independent of the time zone or daylight saving.
  const localDate = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const dayMS = 86400000, yearMS = 365.25 * dayMS;
  const formatDay = (ms) => new Date(ms).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  function updateDateLimits() {
    const date = new Date();
    $("by").max = date.getFullYear();
    date.setDate(date.getDate() - 1);
    $("eventDate").max = localDate(date);
  }
  $("precision").onclick = () => {
    const exact = $("eventDate").hidden;
    const year = $("by"), date = $("eventDate");
    if (!exact && date.value) year.value = date.value.slice(0, 4);
    if (exact && date.value && +date.value.slice(0, 4) !== +year.value) date.value = "";
    year.hidden = year.disabled = exact;
    date.hidden = date.disabled = !exact;
    $("precision").textContent = exact ? "Year only" : "Exact date";
    $("dateLabel").htmlFor = exact ? date.id : year.id;
    (exact ? date : year).focus();
  };
  $("lightForm").onsubmit = (event) => {
    event.preventDefault();
    light();
  };
  function light() {
    const exact = !$("eventDate").hidden,
      y = +$("by").value,
      now = Date.parse(localDate(new Date())),
      start = exact ? $("eventDate").valueAsNumber
        : y === new Date().getFullYear() ? (Date.UTC(y, 0, 1) + now) / 2
        : Date.UTC(y, 6, 1),
      stamp = exact ? formatDay(start) : String(y),
      ly = (now - start) / yearMS,
      R = ly / LY;
    if (ly <= 0) {
      $("msg").textContent = "Choose a date before today so the light has time to travel.";
      return;
    }
    const id = ++lightId, mine = journey();
    lightNav = navId;
    stopLoops();
    yRun++;
    setYear(TODAY);
    showCard(-1);
    const stars = [];
    let b = -1, bd = Infinity;
    for (let i = 0; i < S.n; i++) {
      if (i === S.sol || S.est[i]) continue;
      const d = distSun(i);
      if (d < R) stars.push({ i, d });
      const m = S.M[i] + 5 * Math.log10(d / 10);
      const gap = Math.abs(d - R) + (/ [A-Z][a-z]{2}$/.test(S.name[i]) ? R * 0.03 : 0);
      if (m < 5.2 && S.name[i] && gap < bd) {
        bd = gap;
        b = i;
      }
    }
    stars.sort((a, b) => a.d - b.d);
    setMode("look");
    setSphere(Math.min(R, 1e-5));
    const distance = (years) => years < 1
      ? fmt(years * 365.25) + (Math.round(years * 365.25) === 1 ? " light-day" : " light-days")
      : (years < 100 ? years.toFixed(1) : fmt(years)) + " light-years";
    const msg = $("msg");
    msg.setAttribute("aria-live", "off");
    msg.textContent = "Watch the light spread from Earth.";
    say(`Light from ${stamp}  ·  ${distance(ly)} today`);
    const dir = len(cam.p) > 1 ? norm(cam.p) : mul(cam.f, -1);
    leave(1800)
      .then((ok) => ok && mine() && goTo(mul(dir, Math.max(R * (H > W ? 3.6 : 2.7), 0.008)), [0, 0, 0], 4200))
      .then((ok) => {
        if (ok && mine()) {
          setFocus([0, 0, 0], "Sun");
          setMode("orbit");
        }
      });
    const t0 = performance.now() + (calm ? 0 : 2600);
    let next = 0, last = -Infinity, lastNamed = "";
    const grow = () => {
      if (id !== lightId) return;
      const t = performance.now(),
        k = clamp((t - t0) / (calm ? 1 : 7000), 0, 1),
        r = Math.max(R * k, 1e-7);
      setSphere(r);
      if (k > 0 && (t - last >= 110 || k === 1)) {
        let hit = -1;
        while (next < stars.length && stars[next].d <= r) {
          const { i } = stars[next++];
          if (hit < 0 || S.M[i] < S.M[hit]) hit = i;
          if (S.name[i] && !/^[0-9]/.test(S.name[i]))
            lastNamed = label(i) + " at " + distance(distSun(i) * LY);
        }
        if (hit >= 0 && !calm) {
          tone(hit, 0, 0.38);
          rings.push({ i: hit, t, b: 0.46 });
        }
        const elapsed = start + (now - start) * k;
        msg.textContent = `${formatDay(elapsed)}  ·  ${distance(ly * k)}  ·  ${fmt(next)} ${next === 1 ? "star" : "stars"}` +
          (lastNamed ? "  ·  Passed " + lastNamed : "");
        last = t;
      }
      if (k < 1) requestAnimationFrame(grow);
      else report();
    };
    const report = () => {
      const n = stars.length;
      device?.light(distance(ly), n);
      msg.setAttribute("aria-live", "polite");
      msg.textContent = n
        ? `Your light has reached ${fmt(n)} ${n === 1 ? "star" : "stars"} in this catalog. `
        : "Your light hasn’t reached another star. The nearest is just over 4 light-years away. ";
      if (b < 0 || !n) return;
      const d = distSun(b) * LY,
        go = document.createElement("button");
      msg.append(`${label(b)} is ${distance(d)} away. Your light ${d < ly ? "passed it around" : "will reach it around"} ${yearName(new Date(start + d * yearMS).getUTCFullYear())}. `);
      const direction = norm(pos(b, TODAY)), elevation = alt(direction);
      if (elevation > 10)
        msg.append(`At 9 pm in ${PLACE.short}, look ${compass(az(direction))}, ${Math.round(elevation)}° up. `);
      go.textContent = "Fly to " + label(b);
      go.onclick = () => visit(b);
      msg.append(go);
    };
    grow();
  }
  /* ---------- the way out: slider, stops and the long flight ---------- */
  far.STOPS.forEach((q, k) => {
    const b = document.createElement("button");
    b.textContent = q.mark;
    b.style.setProperty("--at", ((k + 1) / far.STOPS.length) * 100 + "%");
    b.onclick = () => goStop(k);
    $("marks").append(b);
  });
  const TEXT = {
    near: () => {
      const l = flareFrom("near"),
        n = l.filter((i) => S.M[i] + 5 * Math.log10(distSun(i) / 10) < 6).length;
      return `The ${l.length} nearest stars in the catalog. Only ${n} are bright enough to see without a telescope.`;
    },
    eye: () => "Nearly every star you have ever seen with your own eyes is in this patch. Each one's light left in a different year. Look up and you see all those years at once.",
    milky: () => "The Milky Way, home to more than 100 billion stars. The glow is drawn from its measured shape. The dots are real star clusters.",
    local: () => "Andromeda is the farthest thing most people can see without a telescope. The small smudge is our own galaxy, with every star you have ever seen in it.",
    virgo: () => "Every dot is now a whole galaxy. The Virgo Cluster has more than a thousand of them, held together by gravity.",
    web: () => `${fmt(far.G.n)} real galaxies. They gather in clumps and threads, with huge empty spaces between.`,
    deep: () => "Two slices of sky, from a survey of a few million galaxies. Galaxies carry on past the sharp edges. Only this map stops there.",
    reach: () => "Light that leaves home tonight can never pass this circle, about 16.6 billion light-years out. Beyond it, space is stretching away too fast.",
    oldest: () => "The oldest light there is. It still arrives from every direction, and this pattern is a real map of it. The hum is the same pattern as sound.",
  };
  const FLASH = "A flash of light leaves home tonight. Each one sounds when the light arrives.";
  const GUIDED_FLASH = "A flash of light leaves home tonight. Watch the rings appear as it arrives.";
  const outReady = () => {
    if (far.ready) return true;
    say(farFailed ? "The galaxy catalogs didn't load. Reload the page to try again." : "The galaxies are still loading. Try again in a moment.");
    return false;
  };
  async function goStop(k, ms = 6500) {
    if (k > 1 && !outReady()) return false;
    stopOut();
    endFlash();
    showCard(-1);
    const q = far.STOPS[k];
    say("");
    if (!(await tripTo(q, ms))) return false;
    say(TEXT[q.id]());
    return true;
  }
  /* go to this place on the slider; 0 is home */
  function slideTo(v) {
    if (v > 2.3 && !outReady()) return;
    if (v <= 0.001) return void $("home").click();
    stopOut();
    startTrip();
    trip.goal = clamp(fromSlider(v) - Math.log10(LY), NEAREST, FARTHEST);
    trip.up = null;
    say("");
  }
  $("farther").onclick = () => {
    const D = Math.max(len(cam.p) * LY, 1),
      k = onGround() ? 0 : far.STOPS.findIndex((q) => q.view > D * 1.3);
    if (k >= 0) goStop(k);
  };
  $("closer").onclick = () => {
    const D = len(cam.p) * LY,
      k = far.STOPS.findLastIndex((q) => q.view < D / 1.3);
    k >= 0 ? goStop(k) : $("home").click();
  };
  const playStop = (k) => sendFlash(far.STOPS[k].id, far.STOPS[k].id === "reach" ? 11 : 8);
  $("send").onclick = () => {
    initAudio();
    const q = far.STOPS[stopNow];
    if (q.id !== "reach") say(FLASH);
    playStop(stopNow);
  };
  $("od").oninput = (e) => slideTo(Math.max(+e.target.value, 0.02));
  /* arrow keys move it a tenth of a stop, Page Up and Page Down a whole one */
  $("od").onkeydown = (e) => {
    const last = far.STOPS.length,
      by = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1, PageUp: 1, PageDown: -1, Home: -last, End: last }[e.key];
    if (!by) return;
    e.preventDefault();
    const at = onGround() ? 0 : toSlider(trip.on ? 10 ** trip.goal * LY : len(cam.p) * LY);
    slideTo(clamp(at + by, 0, last));
  };
  $("od").onpointerdown = () => (sliding = true);
  $("od").onpointerup = $("od").onpointercancel = $("od").onblur = () => (sliding = false);
  /* All nine stops in one flight, about three minutes, ending back on the ground.
     Anything else that moves the camera on purpose calls stopOut, which ends it and brings the controls back. */
  let outId = 0,
    outOn = false;
  function stopOut(clear = true) {
    if (trip.leg) {
      trip.goal = trip.s;
      trip.leg.done(false);
      trip.leg = null;
    }
    if (!outOn) return;
    outOn = false;
    fadePhrase?.();
    fadePhrase = null;
    outId++;
    endFlash();
    if (clear) say("");
    const had = document.activeElement === $("skip");
    $("skip").hidden = true;
    document.body.classList.remove("flight");
    if (had) $("allout").focus({ preventScroll: true });
  }
  async function allOut() {
    if (farFailed) return void outReady();
    initAudio();
    stopLoops();
    endFlash();
    silence();
    showCard(-1);
    stopOut();
    const id = ++outId,
      rest = (ms) => new Promise((r) => setTimeout(() => r(id === outId), ms));
    outOn = true;
    tab("out");
    $("skip").textContent = "Stop here";
    $("skip").hidden = false;
    document.body.classList.add("flight");
    $("skip").focus({ preventScroll: true });
    const D = len(cam.p) * LY,
      from = D < 1000 ? 0 : Math.max(0, far.STOPS.findIndex((q) => q.view > D * 1.3));
    /* for each stop: milliseconds to get there, to read, and then what happens */
    const PLAN = {
      near: [5200, 3600, () => (say(GUIDED_FLASH), sendFlash("near", 7))],
      eye: [6000, 8000],
      milky: [7500, 2600, () => sendFlash("milky", 5, true)],
      local: [7000, 4200, () => sendFlash("local", 4.5, true)],
      virgo: [6200, 2600, () => sendFlash("virgo", 5, true)],
      web: [6400, 3200, () => (say(GUIDED_FLASH), sendFlash("web", 7))],
      deep: [6400, 7000],
      reach: [6400, 5200, () => sendFlash("reach", 11)],
      oldest: [7600, 8500],
    };
    try {
      for (let k = from; k < far.STOPS.length; k++) {
        const q = far.STOPS[k],
          [fly, read, act] = PLAN[q.id];
        $("chapter").textContent = `${k + 1} / ${far.STOPS.length}   ·   ${q.name}`;
        say("");
        for (let n = 0; k > 1 && !far.ready && !farFailed && n < 100; n++) if (!(await rest(200))) return;
        if (k > 1 && !outReady()) return;
        playPhrase(q.id);
        if (!(await tripTo(q, fly)) || id !== outId) return;
        say(TEXT[q.id]());
        if (!(await rest(read))) return;
        if (act && (!(await act()) || id !== outId)) return;
      }
      say("Anyone, anywhere, would see a shell of light like this one around them.");
      if (!(await rest(7000))) return;
      say("");
      $("chapter").textContent = "Returning to Earth";
      playPhrase("home");
      if ((await goHome()) && id === outId)
        say(`${PLACE.short}, 9 pm tonight. Half of all that is above you now. The other half is under your feet.`);
    } finally {
      if (id === outId) stopOut(false);
    }
  }
  {
    const b = document.createElement("button");
    b.textContent = "Home";
    b.style.setProperty("--at", "0%");
    b.onclick = () => $("home").click();
    $("marks").prepend(b);
  }
  $("allout").onclick = allOut;
  $("home").onclick = () => {
    if (touring) $("skip").click();
    tab("");
    stopOut();
    yRun++;
    endFlash();
    showCard(-1);
    say("");
    goHome();
  };
  for (const b of tabs)
    b.onclick = () => {
      stopOut();
      say("");
      if (touring) $("skip").click();
      const key = b.dataset.p, cardOpen = picked >= 0;
      if (key !== "time") showCard(-1);
      tab(panel === key && !cardOpen ? "" : key);
      if (panel === "time") timeView();
      else yRun++;
    };

  /* pointer, wheel, keys */
  const pts = new Map();
  let dragging = false,
    travel = 0,
    pinch = 0;
  // A pinch across the opening text can put one finger on a button. Track both
  // fingers there, keeping ordinary one-finger button activation native.
  const skyPointer = (e) => e.target === ov || (!started && e.pointerType === "touch" && $("intro").contains(e.target));
  let multi = false;
  addEventListener("pointerdown", (e) => {
    if (!skyPointer(e)) return;
    if (e.target === ov) ov.setPointerCapture(e.pointerId);
    if (!pts.size) multi = false;
    else multi = true;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    travel = 0;
    pinch = 0;
    early = 0;
    if (!touring && started) {
      dragging = true;
      ov.classList.add("drag");
    }
  });
  addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId);
    if (!p) {
      if (e.target === ov && !touring && e.pointerType === "mouse") want = [e.clientX, e.clientY];
      return;
    }
    const dx = e.clientX - p[0],
      dy = e.clientY - p[1];
    p[0] = e.clientX;
    p[1] = e.clientY;
    travel += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) pinched((pinch - d) * 4);
      pinch = d;
      return;
    }
    if (touring || multi || e.target !== ov || travel < 5) return;
    if (!started) {
      if ($("free").disabled || travel < 10) return;
      begin("pinch");
      dragging = true;
      ov.classList.add("drag");
    }
    steer(-dx / F, dy / F);
  });
  // Pick in the original view, before the new controls can shift the projection.
  function pointAt(x, y, rad) {
    const hit = labelHits.find(({ bounds: [l, t, r, b] }) => x >= l && x <= r && y >= t && y <= b);
    return hit?.i ?? pick(x, y, rad);
  }
  function playPoint(x, y, rad) {
    const world = planetAt(x,y);
    if (world) return openWorld(world.i);
    const pattern = patternAt(x,y);
    if (pattern) return selectPattern(pattern.c);
    targetPlanet = -1;
    const first = !started, i = pointAt(x, y, rad);
    if (first && (i < 0 || $("free").disabled)) return;
    if (first) begin("star");
    if (outOn) $("skip").click();
    if (!panel && !pulses.length) say("");
    showCard(i);
    if (i < 0) return;
    tone(i);
    device?.tap();
    rings.push({ i, t: performance.now(), b: 0.6 });
    const c = groupOf(i);
    if (!first || !c) return;
    choose(c);
    // A short reply uses real visible members, ordered by their light travel times.
    const ids = c.ids.filter((j) => {
      if (j === i || S.est[j]) return false;
      const point = project(pos(j, cam.y));
      return point && point[0] > 0 && point[0] < W && point[1] > 0 && point[1] < H && !hidden(norm(pos(j, cam.y)));
    }).sort((a, b) => appMag(a) - appMag(b)).slice(0, 4);
    if (ids.length) pulse({ ...c, ids }, false, 2.4, 0.52, 0.38);
  }
  const up = (e) => {
    const had = pts.delete(e.pointerId);
    if (!pts.size) {
      dragging = false;
      ov.classList.remove("drag");
    }
    if (had && e.target === ov && e.type === "pointerup" && travel < 6 && !touring && !multi)
      playPoint(e.clientX, e.clientY, e.pointerType === "mouse" ? 14 : 26);
  };
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
  let want = null;
  function steer(x, y) {
    takeOver();
    if (trip.leg) trip.leg.hand = true;
    trip.still = 0;
    if (grounded) {
      const f = rot(cam.f, ZEN, -x),
        n = rot(f, norm(cross(f, ZEN)), y),
        s = dot(n, ZEN),
        was = dot(f, ZEN);
      cam.f = norm((s > 0.996 && s > was) || (s < -0.12 && s < was) ? f : n);
      return;
    }
    const orbiting = mode === "orbit" && canOrbit();
    let o = orbiting ? add(cam.p, focus.p, -1) : null;
    const spin = (axis, a) => {
      cam.f = norm(rot(cam.f, axis, a));
      cam.U = norm(rot(cam.U, axis, a));
      if (o) o = rot(o, axis, a);
    };
    if (orbiting) {
      spin(basis()[1], x * 2.2);
      spin(basis()[0], y * 2.2);
      cam.p = add(focus.p, o);
    } else {
      spin(basis()[1], -x);
      spin(basis()[0], y);
    }
  }
  let pulled = 0;
  function zoom(d) {
    if (grounded) {
      const wide = cam.fov > 87;
      cam.fov = clamp(cam.fov * Math.exp(d * 0.0009), 14, 88);
      /* the view is as wide as it goes: keep pulling back and you leave the ground */
      pulled = wide && d > 0 ? pulled + d : 0;
      if (pulled > 160) {
        pulled = 0;
        goStop(0, 5200);
        if (trip.leg) trip.leg.lift = true;
      }
      return;
    }
    if (trip.on) {
      if (trip.leg && trip.leg.lift && d > 0) return; /* still scrolling after lifting off */
      stopOut();
      trip.goal = clamp(trip.goal + d * 0.0011, NEAREST, FARTHEST);
      return;
    }
    takeOver();
    if (mode === "orbit" && canOrbit()) {
      const o = add(cam.p, focus.p, -1),
        l = len(o);
      if (l > 1e-6) cam.p = add(focus.p, mul(o, clamp(l * Math.exp(d * 0.0011), 0.002, l > 4000 ? 3.6e10 : Math.max(4000, l)) / l));
    } else vel = clamp(vel - d * 0.12, -160, 160);
  }
  for (const k of ["pointerdown", "click", "keydown"])
    addEventListener(k, () => started && (!ac || ac.state !== "running") && initAudio(), true);
  /* a pinch on the opening screen is the same as "Look around", once it is more than a brush of the fingers */
  let early = 0;
  function pinched(d) {
    if (touring) return;
    if (!started) {
      early += d;
      if ($("free").disabled || Math.abs(early) < 60) return;
      d = early;
      begin("pinch");
    }
    zoom(d);
  }
  ov.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const d = e.deltaMode ? e.deltaY * 30 : e.deltaY;
      /* Chrome, Edge and Firefox report a trackpad pinch as scrolling with Ctrl held, in steps an eighth the size of Safari's.
         A big step is a mouse wheel turned with Ctrl held, and stays as it is. */
      if (e.ctrlKey) pinched(Math.abs(d) < 50 ? d * 8 : d);
      else if (!touring && !$("free").disabled && d) {
        if (!started) begin("pinch");
        zoom(d);
      }
    },
    { passive: false },
  );
  /* Safari reports a trackpad pinch as gesture events, not as scrolling. Fingers on a touch screen are handled above. */
  let spread = 1;
  for (const k of ["gesturestart", "gesturechange", "gestureend"])
    ov.addEventListener(k, (e) => {
      e.preventDefault(); /* or the whole page is enlarged */
      if (k === "gesturestart") early = 0;
      if (k === "gesturechange" && !pts.size) pinched(-800 * Math.log(e.scale / spread));
      spread = k === "gesturechange" ? e.scale : 1;
    });
  const keys = {};
  addEventListener("keydown", (e) => {
    /* Escape stops the tour, the flight or the music, or closes the card */
    if (e.key === "Escape" && started && !document.querySelector("dialog[open]")) {
      if (!$("skip").hidden) $("skip").click();
      else if (!$("stop").hidden) stopMusic();
      else if (!$("card").hidden) showCard(-1);
      else if (panel) {
        tab("");
        say("");
      }
      return;
    }
    if (
      e.defaultPrevented || /INPUT|SELECT/.test(e.target.tagName) ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      !started ||
      touring ||
      document.querySelector("dialog[open]")
    )
      return;
    const k = e.key.toLowerCase();
    if (k === "w" || k === "s") {
      if (!keys[k]) thrust(k === "w" ? 1 : -1);
    } else if (!k.startsWith("arrow")) return;
    keys[k] = 1;
    e.preventDefault();
  });
  addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    keys[k] = 0;
    if (k === "w" || k === "s") hold = 0;
  });
  addEventListener("blur", () => {
    hold = 0;
    for (const k in keys) keys[k] = 0;
  });

  /* ---------- loop ---------- */
  let last = performance.now(),
    dt = 0.016,
    slow = 0,
    lastS = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    dt = clamp((t - last) / 1000, 0.001, 0.1);
    last = t;
    if (document.visibilityState === "visible") {
      slow = dt > 0.045 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 18 && cap > 0.7) {
        // Keep labels sharp while scaling back the WebGL layer on slow devices.
        cap = DPR > 1 ? 1 : 0.7;
        slow = 0;
        size();
      }
    }
    const kx = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0),
      ky = (keys.arrowup ? 1 : 0) - (keys.arrowdown ? 1 : 0);
    if (kx || ky) {
      steer(kx * dt * 0.9, ky * dt * 0.9);
    }
    if (hold) vel = clamp(vel + hold * dt * (14 + Math.abs(vel) * 1.1), -170, 170);
    else vel *= Math.exp(-dt * 2.6);
    if (Math.abs(vel) > 0.02 && cam.rho <= 0) {
      if (mode === "orbit" && hold) {
        setMode("look");
      }
      cam.p = add(cam.p, cam.f, vel * dt * pace());
    }
    if (len(cam.p) > 3.7e10) cam.p = mul(norm(cam.p), 3.7e10);
    stepTrip(performance.now());
    stepPulses(performance.now());
    stepFlash(performance.now());
    paintStop();
    draw(t);
    overlay(performance.now());
    if (started) passBy(t);
    if (len(moved) > 1e-4 && !want) {
      hover = -1;
      ov.classList.remove("hit");
    }
    if (want && !dragging) {
      const overLabel = planetAt(...want) || patternAt(...want);
      hover = overLabel ? -1 : pointAt(want[0], want[1], 12);
      ov.classList.toggle("hit", !!overLabel || hover >= 0);
      want = null;
    }
    if (t - lastS > 140) {
      status();
      nameFar();
      tuneBed();
      refreshCard();
      clear();
      lastS = t;
    }
  }

  /* ---------- load ---------- */
  /* the one-file version carries its data inside the page; otherwise load the files beside it */
  const get = async (n) => {
    const e = document.getElementById("file-" + n);
    return e ? new Response(e.textContent.trim() + "\n") : fetch(n);
  };

  /* ---------- choosing a place ---------- */
  let placeData = { regions: {}, alias: {}, zones: {} },
    cityRows = null;
  /* the saved place; the later keys are from before the page was renamed */
  const KEYS = ["far-out.place", "old-light.place", "the-real-sky.place"];
  const names = Intl.DisplayNames ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
  const countryName = (code) => {
    try {
      return names?.of(code) ?? code;
    } catch {
      return code;
    }
  };
  /* a time zone this browser knows, or a whole-hour one worked out from the longitude */
  const safeZone = (tz, lon) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      if (tz) return tz;
    } catch {
      /* fall through */
    }
    const h = Math.round(lon / 15);
    return h ? `Etc/GMT${h > 0 ? "-" : "+"}${Math.abs(h)}` : "Etc/GMT";
  };
  function makePlace([name, region, country, lat, lon], tz) {
    const r = placeData.regions[country]?.[region];
    const full = [name, r, r && /^(US|GB)$/.test(country) ? "" : countryName(country)].filter(Boolean).join(", ");
    return { short: name, full, lat: +lat, lon: +lon, tz: safeZone(tz, +lon) };
  }
  const validPlace = (p) =>
    p && typeof p.short === "string" && typeof p.full === "string" && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  function startPlace() {
    let p = null;
    try {
      p = JSON.parse(KEYS.map((k) => localStorage.getItem(k)).find(Boolean) ?? "null");
    } catch {
      /* storage is blocked or unreadable: use the time zone */
    }
    if (validPlace(p)) p = { ...p, tz: safeZone(p.tz, p.lon) };
    else {
      const here = Intl.DateTimeFormat().resolvedOptions().timeZone,
        tz = placeData.zones[here] ? here : placeData.alias[here];
      p = tz && tz !== HOME.tz ? makePlace(placeData.zones[tz], here) : HOME;
    }
    PLACE = p;
    tonight();
    cam.U = ZEN;
    paintPlace();
  }
  function paintPlace() {
    $("where").textContent = PLACE.full;
    $("home").title = `Back to ${PLACE.short}`;
    $("home").setAttribute("aria-label", $("home").title);
  }
  /* move to a new place; on the ground, the sky wheels round to its new position */
  function setPlace(p) {
    targetPlanet = -1;
    PLACE = p;
    try {
      localStorage.setItem(KEYS[0], JSON.stringify(p));
    } catch {
      /* not remembered, but it still works */
    }
    const Z0 = ZEN,
      moveGround = started && grounded && !calm;
    tonight();
    paintPlace();
    star0 = pickStar0();
    choose(star0);
    if (!started) {
      cam.U = ZEN;
      cam.f = groundLook();
      $("sub").textContent = dateText;
      return;
    }
    tab("");
    showCard(-1);
    say("");
    if (!moveGround) return void goHome();
    journey();
    stopLoops();
    const Z1 = ZEN,
      N1 = NORTH,
      f0 = cam.f,
      f1 = groundLook(),
      v0 = cam.fov;
    ZEN = Z0;
    tween("view", 3200, (e) => {
      cam.f = slerp(f0, f1, e);
    });
    tween("earth", 3200, (e, t) => {
      ZEN = t < 1 ? slerp(Z0, Z1, e) : Z1;
      const n = add(N1, ZEN, -dot(N1, ZEN));
      if (len(n) > 0.01) NORTH = norm(n);
      EAST = cross(NORTH, ZEN);
      cam.U = ZEN;
      cam.fov = v0 + (72 - v0) * e;
    }).then(
      (ok) =>
        ok && say(`${PLACE.short}, 9 pm tonight. ${star0.name} is in the ${compass(az(norm(conCentre(star0))))}.`),
    );
  }
  /* lower case, no accents or punctuation, so "Zurich" finds "Zürich" */
  const plain = (t) =>
    t
      .normalize("NFD")
      .replace(/[\u0300-\u036f'’.]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  async function loadCities() {
    if (cityRows) return;
    const res = await get("cities.csv");
    if (!res.ok) throw new Error("cities.csv " + res.status);
    const country = new Map();
    cityRows = (await res.text())
      .trim()
      .split("\n")
      .slice(1)
      .map((l) => {
        const f = l.split(","),
          key = plain(f[0]);
        if (!country.has(f[2]))
          country.set(f[2], plain(countryName(f[2]) + " " + f[2] + (f[2] === "GB" ? " uk" : "")));
        const area = f[1] ? plain((placeData.regions[f[2]]?.[f[1]] ?? "") + " " + f[1]) : "";
        return { f, key, city: key.split(" "), words: `${key} ${area} ${country.get(f[2])}`.split(" ") };
      });
  }
  /* every word typed must begin a word of the city, region or country, the first one a word of the city;
     exact names come first, then the larger cities */
  function searchCities(q) {
    const w = plain(q).split(" ").filter(Boolean),
      all = w.join(" ");
    if (all.length < 2 || !cityRows) return [];
    const exact = [],
      rest = [];
    for (const c of cityRows) {
      if (!c.city.some((x) => x.startsWith(w[0])) || !w.every((t) => c.words.some((x) => x.startsWith(t)))) continue;
      if (all === c.key || all.startsWith(c.key + " ")) exact.push(c);
      else if (rest.length < 8) rest.push(c);
      if (exact.length > 7) break;
    }
    return exact
      .sort((a, b) => b.key.length - a.key.length)
      .concat(rest)
      .slice(0, 6);
  }
  function showHits() {
    const box = $("hits"),
      q = $("city").value,
      list = searchCities(q);
    box.textContent = "";
    for (const c of list) {
      const p = makePlace(c.f, c.f[5]),
        b = document.createElement("button");
      b.textContent = p.full;
      b.onclick = () => pickPlace(p);
      box.append(b);
    }
    $("pmsg").textContent =
      cityRows && !list.length && plain(q).length > 1 ? "No city by that name. Try a larger one nearby." : "";
  }
  function pickPlace(p) {
    $("place").close();
    setPlace(p);
  }
  function openPlace() {
    $("place").showModal();
    $("pnow").textContent = `Showing ${PLACE.full}.`;
    $("pmsg").textContent = "";
    $("city").value = "";
    showHits();
    loadCities().then(
      showHits,
      () => ($("pmsg").textContent = "The city list didn't load. Reload the page to try again."),
    );
  }
  $("plc").onclick = $("plc2").onclick = openPlace;
  $("px").onclick = () => $("place").close();
  $("city").oninput = showHits;
  $("city").onkeydown = (e) => {
    if (e.key === "Enter") $("hits").firstChild?.click();
  };
  const policy = document.permissionsPolicy || document.featurePolicy;
  $("gps").hidden = !navigator.geolocation || policy?.allowsFeature?.("geolocation") === false;
  $("gps").onclick = () => {
    $("pmsg").textContent = "Waiting for your browser to share your location.";
    navigator.geolocation.getCurrentPosition(
      async (g) => {
        const lat = Math.round(g.coords.latitude * 100) / 100,
          lon = Math.round(g.coords.longitude * 100) / 100;
        await loadCities().catch(() => {});
        const at = (a, b) => [
          Math.cos(a * D2R) * Math.cos(b * D2R),
          Math.cos(a * D2R) * Math.sin(b * D2R),
          Math.sin(a * D2R),
        ];
        const me = at(lat, lon);
        let best = null,
          near60 = Math.cos(60 / 6371); /* within 60 km */
        for (const c of cityRows ?? []) {
          const d = dot(me, at(+c.f[3], +c.f[4]));
          if (d > near60) {
            near60 = d;
            best = c;
          }
        }
        const tz = safeZone(Intl.DateTimeFormat().resolvedOptions().timeZone, lon),
          near = best && makePlace(best.f, tz);
        const where = `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? "W" : "E"}`;
        if ($("place").open)
          pickPlace({ short: near ? near.short : "your location", full: near ? near.full : where, lat, lon, tz });
      },
      () => {
        $("pmsg").textContent = "Your browser didn't share your location. Search for your city instead.";
      },
      { timeout: 15000, maximumAge: 36e5 },
    );
  };
  /* left open overnight: move on to the new date */
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !star0) return;
    const was = nine;
    tonight();
    updateDateLimits();
    if (nine === was) return;
    if (!started) $("sub").textContent = dateText;
    if (grounded) cam.U = ZEN;
  });

  /* everything past the stars loads after the page is ready to use */
  let farFailed = false;
  async function loadFar() {
    const text = async (n) => {
      const r = await get(n);
      if (!r.ok) throw new Error(n + " " + r.status);
      return r.text();
    };
    try {
      const [g, d, c] = await Promise.all(["galaxies.csv", "deep.csv", "clusters.csv"].map(text));
      for (const step of [() => far.readGalaxies(g), () => far.readClusters(c), () => far.readDeep(d)]) {
        step();
        far.upload();
        await new Promise((r) => setTimeout(r));
      }
      const packed = $("file-oldest-light.png"),
        image = new Image();
      image.src = packed ? packed.textContent.trim() : "oldest-light.png";
      await image.decode();
      far.setOldest(image);
    } catch (e) {
      console.error(e);
      farFailed = true;
    }
    if (panel === "star") {
      if (category === "galaxies") browse("galaxies");
      else if ($("q").value) searchSky();
    }
    paintStops();
  }

  async function load() {
    if (!gl) {
      $("sub").textContent = "This page needs WebGL 2, which this browser doesn't offer.";
      return;
    }
    if (broken) return;
    placeData = await (await get("places.json")).json();
    startPlace();
    updateDateLimits();
    const list = await (await get("constellations.json")).json();
    const res = await get("stars.csv");
    if (!res.ok) throw new Error("stars.csv " + res.status);
    const rd = res.body.getReader(),
      de = new TextDecoder();
    let rest = "",
      ready = false;
    const prep = () => {
      ready = true;
      wireCons(list);
      star0 = pickStar0();
      cam.f = groundLook();
      choose(star0);
      setYear(cam.y);
      requestAnimationFrame(frame);
    };
    for (;;) {
      const { done, value } = await rd.read();
      rest += done ? de.decode() + "\n" : de.decode(value, { stream: true });
      const l = rest.split("\n");
      rest = l.pop();
      for (const x of l) addLine(x);
      upload();
      if (!ready && S.n > 9000) prep();
      if (!started) $("sub").textContent = `${fmt(S.n)} of ${fmt(TOTAL)} stars loaded`;
      if (done) break;
    }
    if (!ready) prep();
    for (let i = 0; i < S.n; i++) if (S.name[i]) named.push(i);
    if (!started) $("sub").textContent = dateText;
    $("planets").disabled = $("start").disabled = $("tour").disabled = $("free").disabled = false;
    loadFar();
  }
  /* bundled device controls */
  load().catch((e) => {
    console.error(e);
    $("sub").textContent =
      location.protocol === "file:"
        ? "Browsers block data files opened this way. Open the one-file version, or see the README."
        : "The star catalog didn't load. Reload the page to try again.";
  });
  /* for tests and for tinkering from the browser console */
  window.sky = {
    far,
    trip,
    tripTo,
    goStop,
    allOut,
    sendFlash,
    visit,
    label,
    find,
    get flare() {
      return flare;
    },
    get flying() {
      return outOn;
    },
    get names() {
      return farNames;
    },
    get bed() {
      return bed;
    },
    get nine() {
      return nine;
    },
    get sunAlt() {
      return sunAlt;
    },
    get place() {
      return PLACE;
    },
    get star0() {
      return star0;
    },
    setPlace,
    searchCities,
    makePlace,
    /* row number of a star, by name */
    id: (n) => byName.get(n.toLowerCase())?.[0],
    S,
    cam,
    byName,
    byHip,
    temp,
    radius,
    alt,
    az,
    norm,
    pos,
    pitch,
    appMag,
    conCentre,
    LY,
    setYear,
    pick,
    overlay,
    draw,
    basis,
    get cons() {
      return cons;
    },
    get pulses() {
      return pulses;
    },
    get audio() {
      return { ac, out };
    },
    get mode() {
      return mode;
    },
    get sphere() {
      return sphere;
    },
    get grounded() {
      return grounded;
    },
  };
}
