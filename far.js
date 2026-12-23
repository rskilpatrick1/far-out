"use strict";
/* Far Out, past the stars: the Milky Way from outside, star clusters, galaxies, quasars and the oldest light.
   sky.js loads this first and calls it. Distances here are in megaparsecs (one is 3.26 million light-years)
   unless a name says otherwise; sky.js works in parsecs. */
const far = (() => {
  const D2R = Math.PI / 180,
    MLY = 3.26156;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len = (a) => Math.hypot(a[0], a[1], a[2]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (ra, dec) => [
    Math.cos(dec * D2R) * Math.cos(ra * D2R),
    Math.cos(dec * D2R) * Math.sin(ra * D2R),
    Math.sin(dec * D2R),
  ];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
    smooth = (a, b, x) => {
      const t = clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
  /* a repeatable random number for thing number i */
  const hash = (i, k = 0) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  /* ---------- the expanding universe ----------
     Space stretches while light crosses it, so a distance and a travel time stop matching past a billion
     light-years or so. These tables convert between them, using the Planck satellite's 2018 results. */
  const H0 = 67.66,
    OM = 0.3111,
    OR = 9.1e-5,
    OL = 1 - OM - OR,
    AGE = 977.792 / H0 /* billions of years */,
    HUB = 299792.458 / H0;
  const past = { x: [0], t: [0], z: [0] },
    next = { x: [0], t: [0] };
  {
    const E = (a) => Math.sqrt(OR / a ** 4 + OM / a ** 3 + OL),
      dx = (l) => HUB / (Math.exp(l) * E(Math.exp(l))),
      dt = (l) => AGE / E(Math.exp(l));
    const walk = (o, end, n) => {
      let x = 0,
        t = 0;
      const h = end / n;
      for (let i = 1; i <= n; i++) {
        const a = (i - 1) * h,
          b = i * h,
          m = (a + b) / 2;
        x += (Math.abs(h) / 6) * (dx(a) + 4 * dx(m) + dx(b));
        t += (Math.abs(h) / 6) * (dt(a) + 4 * dt(m) + dt(b));
        o.x.push(x);
        o.t.push(t);
        if (o.z) o.z.push(Math.exp(-b) - 1);
      }
    };
    walk(past, -Math.log(1091), 2400);
    walk(next, 12, 1200);
  }
  const look = (from, to, v) => {
    let a = 0,
      b = from.length - 1;
    if (v >= from[b]) return to[b];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (from[m] <= v) a = m;
      else b = m;
    }
    return to[a] + ((to[b] - to[a]) * (v - from[a])) / (from[b] - from[a]);
  };
  const WALL = past.x[past.x.length - 1] /* where the oldest light we see set out */,
    EDGE = next.x[next.x.length - 1]; /* the farthest a signal sent today can ever get */
  /* years since light we see from this far away set out */
  const lightAge = (mpc) => (mpc < 1 ? mpc * MLY * 1e6 : look(past.x, past.t, mpc) * 1e9);
  /* years until light sent today arrives this far away, or Infinity */
  const arrive = (mpc) => (mpc < 1 ? mpc * MLY * 1e6 : mpc >= EDGE ? Infinity : look(next.x, next.t, mpc) * 1e9);
  /* how far light sent today has got after this many years */
  const reach = (years) => (years < 3e6 ? years / MLY / 1e6 : look(next.t, next.x, years / 1e9));
  const fromRedshift = (z) => look(past.z, past.x, z);

  /* ---------- what was happening on Earth ----------
     [from, to] in years ago. The README lists the sources. Gaps are left where nothing fits well. */
  const THEN = [
    [4100, 5200, "around the time the Great Pyramid was built"],
    [9000, 11700, "when people were first taking up farming"],
    [11700, 115000, "during the last ice age"],
    [115000, 3e5, "when our species was still new"],
    [3e5, 1e6, "before our species existed"],
    [1e6, 2.6e6, "when earlier humans were making simple stone tools"],
    [2.6e6, 4e6, "when our ancestors walked upright but still climbed trees"],
    [4e6, 6e6, "when our ancestors were first walking upright"],
    [6e6, 2.5e7, "when humans and chimpanzees still had the same ancestors"],
    [2.5e7, 4.8e7, "when mammals had taken over from the dinosaurs"],
    [4.8e7, 5.6e7, "when the ancestors of whales still walked on land"],
    [5.6e7, 6.6e7, "soon after the dinosaurs died out"],
    [6.6e7, 2.3e8, "when there were dinosaurs"],
    [2.3e8, 2.99e8, "before there were dinosaurs"],
    [2.99e8, 3.59e8, "when the forests that became coal were growing"],
    [3.59e8, 4.7e8, "when nearly every animal with a backbone was a fish"],
    [4.7e8, 5.4e8, "when life was nearly all in the sea"],
    [5.4e8, 2.4e9, "when nearly all life was too small to see"],
    [2.4e9, 4e9, "before Earth's air had oxygen in it"],
    [4e9, 4.54e9, "when Earth was newly formed"],
    [4.6e9, 1.33e10, "before the Sun and Earth existed"],
    [1.33e10, 1.365e10, "when the first galaxies were forming"],
    [1.365e10, 1.4e10, "before there were any stars"],
  ];
  const then = (years) => (THEN.find(([a, b]) => years >= a && years < b) || [0, 0, ""])[2];

  /* 2540000 becomes "2.5 million" */
  const words = (n) => {
    const three = (x) =>
      x >= 99.5 ? Math.round(x).toLocaleString("en-US") : x >= 9.95 ? String(Math.round(x)) : x.toFixed(1).replace(".0", "");
    if (n < 10) return n.toFixed(1);
    if (n < 995) return String(Math.round(n));
    if (n < 999500) {
      const p = 10 ** (Math.floor(Math.log10(n)) - 1);
      return (Math.round(n / p) * p).toLocaleString("en-US");
    }
    for (const [v, w] of [
      [1e18, " billion billion"],
      [1e15, " million billion"],
      [1e12, " trillion"],
      [1e9, " billion"],
    ])
      /* billions keep a decimal: 13.5 and 13.8 billion years ago are very different times */
      if (n >= v * 0.9995) return (n < 99.5 * v ? (n / v).toFixed(1).replace(".0", "") : three(n / v)) + w;
    return three(n / 1e6) + " million";
  };

  /* ---------- directions ---------- */
  const NGP = [-0.867666, -0.198076, 0.455984] /* north pole of the Milky Way */,
    GC = [-0.0548756, -0.873437, -0.483835] /* toward its centre */,
    G90 = [0.494109, -0.44483, 0.746982],
    R0 = 8.15; /* kiloparsecs from the Sun to the centre */
  const CENTRE = GC.map((v) => v * R0 * 1000); /* in parsecs */
  const galactic = (l, b) =>
    [0, 1, 2].map(
      (k) =>
        Math.cos(b * D2R) * (Math.cos(l * D2R) * GC[k] + Math.sin(l * D2R) * G90[k]) + Math.sin(b * D2R) * NGP[k],
    );

  /* ---------- catalogs ---------- */
  const GAL = 200000,
    DEEP = 300000,
    CLU = 500000,
    PLA = 600000;
  const G = { n: 0 },
    D = { n: 0 },
    C = { n: 0 };
  /* rich groups of galaxies; positions and distances are those of the groups in galaxies.csv */
  const PLACES = [
    ["Virgo Cluster", 187.7, 12.4, 16.3],
    ["Fornax Cluster", 54.6, -35.5, 19.7],
    ["Centaurus Cluster", 192.2, -41.3, 51.8],
    ["Hydra Cluster", 159.2, -27.5, 59.4],
    ["Norma Cluster", 243.6, -60.9, 74.8],
    ["Perseus Cluster", 50, 41.5, 78.2],
    ["Leo Cluster", 176.1, 19.8, 103],
    ["Coma Cluster", 194.9, 28, 109],
    ["Ophiuchus Cluster", 258.1, -23.4, 135],
    ["Hercules Cluster", 241.3, 17.7, 171],
    ["Shapley Supercluster", 202, -31.5, 225],
  ].map(([name, ra, dec, mpc]) => ({ name, p: unit(ra, dec).map((v) => v * mpc), mpc }));

  const rows = (text) => text.trim().split("\n").slice(1);
  const named = []; /* numbers of the things worth finding by name */
  const byName = new Map();
  const learn = (i, name) => {
    named.push(i);
    const put = (s) => {
      const k = s.toLowerCase();
      if (!byName.has(k)) byName.set(k, i);
    };
    put(name);
    put(name.replace(/ \(.*\)$/, ""));
    put(name.replace(/ (Galaxy|Cluster|Galaxies|Dwarf)( \(.*\))?$/, ""));
    const m = name.match(/\((.*)\)$/);
    if (m) put(m[1]);
    put((m ? m[1] : name).replace(/^M(\d)/, "Messier $1"));
  };

  /* second names, such as the NGC number of a galaxy better known as M51 */
  let also = [];
  const alias = () => {
    for (const [s, i] of also) if (!byName.has(s.toLowerCase())) byName.set(s.toLowerCase(), i);
    also = [];
  };
  function readGalaxies(text) {
    const R = rows(text),
      n = R.length;
    Object.assign(G, {
      P: new Float64Array(n * 3),
      K: new Float32Array(n),
      R: new Float32Array(n),
      T: new Float32Array(n),
      N: new Float32Array(n * 3),
      tile: new Uint8Array(n),
      name: new Array(n),
      d: new Float64Array(n),
    });
    R.forEach((line, i) => {
      const f = line.split(","),
        u = unit(+f[0], +f[1]),
        mpc = +f[2];
      for (let k = 0; k < 3; k++) G.P[i * 3 + k] = u[k] * mpc;
      G.d[i] = mpc;
      G.K[i] = +f[3];
      G.T[i] = f[4] === "" ? 99 : +f[4];
      G.R[i] = Math.max(+f[5], 0.1);
      G.name[i] = f[8];
      if (f[9]) also.push([f[9], GAL + i]);
      /* the tilt is measured; which way it leans often is not, so that part is chosen at random */
      const tilt = (f[6] === "" ? Math.acos(hash(i, 1)) / D2R : +f[6]) * D2R,
        pa = (f[7] === "" ? hash(i, 2) * 360 : +f[7]) * D2R;
      const E = [-Math.sin(+f[0] * D2R), Math.cos(+f[0] * D2R), 0],
        N = cross(u, E),
        a = [0, 1, 2].map((k) => Math.cos(pa) * N[k] + Math.sin(pa) * E[k]),
        b = cross(u, a),
        s = hash(i, 3) < 0.5 ? -1 : 1;
      for (let k = 0; k < 3; k++) G.N[i * 3 + k] = -Math.cos(tilt) * u[k] + s * Math.sin(tilt) * b[k];
      const t = G.T[i],
        h = hash(i, 4);
      G.tile[i] = G.name[i] === "Andromeda Galaxy (M31)" ? 9 :
        t === 99
          ? h < clamp((-G.K[i] - 22.5) / 5, 0.15, 0.6)
            ? 8
            : [0, 1, 2, 3, 4, 7][Math.floor(hash(i, 5) * 6)]
          : t <= -3.5
            ? 8
            : t <= 0
              ? 7
              : t <= 2
                ? 4
                : t <= 4
                  ? [0, 1, 0, 2][Math.floor(h * 4)]
                  : t <= 6
                    ? [2, 3, 1, 2][Math.floor(h * 4)]
                    : t <= 8
                      ? 5
                      : 6;
    });
    G.n = n;
    G.crowd = crowding(G.P, G.d, n);
    for (let i = 0; i < n; i++) if (!/^PGC|^\d/.test(G.name[i])) learn(GAL + i, G.name[i]);
    alias();
  }
  /* How crowded each galaxy's neighbourhood is, from 0 (alone) to 1 (in a cluster): neighbours within 4 megaparsecs,
     compared with the average that far from home, since surveys find fewer of the faint ones farther out. */
  function crowding(P, d, n) {
    const S = 4,
      cell = new Map(),
      key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512,
      at = (i) => [0, 1, 2].map((k) => Math.floor(P[i * 3 + k] / S)),
      near = new Float32Array(n),
      out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = key(...at(i));
      cell.has(k) ? cell.get(k).push(i) : cell.set(k, [i]);
    }
    const shell = [];
    for (let i = 0; i < n; i++) {
      const [x, y, z] = at(i);
      let c = 0;
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let e = -1; e < 2; e++) {
            const l = cell.get(key(x + a, y + b, z + e));
            if (l)
              for (const j of l)
                if ((P[i * 3] - P[j * 3]) ** 2 + (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[j * 3 + 2]) ** 2 < S * S) c++;
          }
      near[i] = c;
      const q = Math.min(60, Math.floor(d[i] / 10));
      (shell[q] = shell[q] || []).push(c);
    }
    const mid = [];
    for (let q = 0; q <= 60; q++) mid[q] = shell[q] ? shell[q].sort((a, b) => a - b)[shell[q].length >> 1] : 1;
    for (let i = 0; i < n; i++) out[i] = clamp(0.5 + 0.36 * Math.log2(near[i] / mid[Math.min(60, Math.floor(d[i] / 10))]), 0, 1);
    return out;
  }
  function readDeep(text) {
    const R = rows(text),
      n = R.length;
    Object.assign(D, {
      P: new Float32Array(n * 3),
      d: new Float32Array(n),
      z: new Float32Array(n),
      q: new Uint8Array(n),
      name: new Map(),
    });
    R.forEach((line, i) => {
      const f = line.split(","),
        u = unit(+f[0], +f[1]),
        mpc = fromRedshift(+f[2]);
      for (let k = 0; k < 3; k++) D.P[i * 3 + k] = u[k] * mpc;
      D.d[i] = mpc;
      D.z[i] = +f[2];
      D.q[i] = f[3] ? 1 : 0;
      if (f[4]) D.name.set(i, f[4]);
    });
    D.n = n;
    for (const [i, s] of D.name) learn(DEEP + i, s);
  }
  function readClusters(text) {
    const R = rows(text),
      n = R.length;
    Object.assign(C, { P: new Float64Array(n * 3), M: new Float32Array(n), g: new Uint8Array(n), name: new Array(n) });
    R.forEach((line, i) => {
      const f = line.split(",");
      for (let k = 0; k < 3; k++) C.P[i * 3 + k] = +f[k] / 1000;
      C.M[i] = +f[3];
      C.g[i] = f[4] === "g" ? 1 : 0;
      C.name[i] = f[5];
      if (f[6]) also.push([f[6], CLU + i]);
    });
    C.n = n;
    for (let i = 0; i < n; i++) if (C.name[i]) learn(CLU + i, C.name[i]);
    alias();
  }

  /* ---------- one numbering for everything ---------- */
  const is = (i) => i >= GAL;
  const kind = (i) => (i >= PLA ? "place" : i >= CLU ? "cluster" : i >= DEEP ? "deep" : "galaxy");
  /* position in megaparsecs, and in the parsecs sky.js uses */
  const at = (i) => {
    if (i >= PLA) return PLACES[i - PLA].p;
    const [o, j] = i >= CLU ? [C, i - CLU] : i >= DEEP ? [D, i - DEEP] : [G, i - GAL];
    return [o.P[j * 3], o.P[j * 3 + 1], o.P[j * 3 + 2]];
  };
  const pos = (i) => at(i).map((v) => v * 1e6);
  const mpcOf = (i) => len(at(i));
  const nameOf = (i) =>
    i >= PLA
      ? PLACES[i - PLA].name
      : i >= CLU
        ? C.name[i - CLU] || "Star cluster"
        : i >= DEEP
          ? D.name.get(i - DEEP) || (D.q[i - DEEP] ? "Quasar" : "Galaxy")
          : G.name[i - GAL];
  /* radius in megaparsecs, for deciding how near to stop */
  const sizeOf = (i) => (i >= PLA ? 1.6 : i >= CLU ? (C.g[i - CLU] ? 2.5e-5 : 4e-6) : i >= DEEP ? 0.03 : G.R[i - GAL] / 1000);
  const WARM = "255,214,170",
    COOL = "196,218,255";
  const tint = (i) =>
    i >= PLA ? WARM : i >= CLU ? (C.g[i - CLU] ? WARM : COOL) : i >= DEEP ? (D.q[i - DEEP] ? COOL : WARM) : G.tile[i - GAL] > 6 ? WARM : COOL;
  /* 0 for the biggest and lowest, 1 for the smallest and highest */
  const height = (i) =>
    i >= PLA
      ? clamp(0.1 + hash(i, 6) * 0.3, 0, 1)
      : i >= CLU
        ? clamp((C.M[i - CLU] + 10.5) / 6, 0, 1) * 0.6 + 0.4
        : i >= DEEP
          ? D.q[i - DEEP]
            ? 0.55 + 0.45 * hash(i, 6)
            : 0.2 + 0.5 * hash(i, 6)
          : clamp((G.K[i - GAL] + 26) / 12, 0, 1);

  /* ---------- the stops on the way out ----------
     view: how far from home to stand, in light-years. dir: which way to stand from home. */
  const tilt = (a, b, deg) => {
    const c = dot(a, b),
      p = b.map((v, k) => v - c * a[k]),
      l = len(p) || 1;
    return a.map((v, k) => v * Math.cos(deg * D2R) + (p[k] / l) * Math.sin(deg * D2R));
  };
  const SGP = unit(283.75, 15.71) /* square on to the sheet that most nearby galaxies lie in */,
    POLE = [0, 0, 1],
    OVER_M31 = unit(76, -26) /* leaning this way shows the most of Andromeda's face */;
  const toSun = GC.map((v) => -v);
  /* Stand so that something (at p) is on this side of home, a few degrees to one side. Gives which way to stand (dir)
     and which way is up, so it shows to the right on a wide screen and above on a tall one. */
  const beside = (p, around, deg, sway, tallDeg = deg, tallLean = 74) => {
    const l = len(p);
    const from = (deg, lean) => {
      const dir = tilt(p.map((v) => v / l), around, deg),
        c = dot(p, dir),
        off = p.map((v, k) => v - c * dir[k]),
        m = len(off),
        e = off.map((v) => v / m),
        n = cross(dir, e);
      return { dir, up: e.map((v, k) => v * Math.sin(lean * D2R) + n[k] * Math.cos(lean * D2R)) };
    };
    return { ...from(deg, 24), tall: from(tallDeg, tallLean), sway };
  };
  const ly = (mpc) => mpc * MLY * 1e6;
  const STOPS = [
    { id: "near", mark: "Nearest stars", name: "The nearest stars", view: 34, look: 13.2, up: NGP },
    { id: "eye", mark: "Stars you can see", name: "Every star you can see", view: 3000, look: 1000, dir: tilt(NGP, toSun, 48), up: NGP },
    { id: "milky", mark: "Milky Way", name: "The Milky Way", who: "the middle of the Milky Way", view: 118000, look: ly(R0 / 1000), dir: tilt(NGP, toSun, 47), up: NGP },
    { id: "local", mark: "Andromeda", name: "Andromeda", who: "Andromeda", view: 2.9e6, look: ly(0.78), ...beside(unit(10.685, 41.27).map((v) => v * 0.78), OVER_M31, 4, 0.12, 2, 62) },
    { id: "virgo", mark: "Virgo Cluster", name: "The Virgo Cluster", who: "the Virgo Cluster", view: 1e8, look: ly(16.3), ...beside(unit(187.7, 12.4).map((v) => v * 16.3), SGP, 15, 0.7) },
    { id: "web", mark: "Web of galaxies", name: "The web of galaxies", who: "the Coma Cluster", view: 7.5e8, look: ly(109), dir: tilt(SGP, NGP, 14), up: NGP },
    { id: "deep", mark: "Edge of the map", name: "The edge of the map", view: 6.6e9, look: 2.7e9, dir: tilt(POLE, unit(100, 0), 34), up: POLE },
    { id: "reach", mark: "Light's limit", name: "As far as light can go", view: 5.4e10, look: ly(EDGE), dir: tilt(POLE, unit(100, 0), 52), up: POLE },
    { id: "oldest", mark: "Oldest light", name: "The oldest light", view: 1.12e11, look: ly(WALL), dir: tilt(POLE, unit(100, 0), 66), up: POLE },
  ];

  /* ---------- drawing ---------- */
  const NOISE = `float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+1.7;a*=.5;}return s;}
`;
  const FULL = `out vec2 q;void main(){q=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3))[gl_VertexID];gl_Position=vec4(q,0,1);}`;
  const RAY = `uniform vec3 uR,uU,uF;uniform vec2 uK,uV;uniform float uSh;
vec3 ray(){vec2 n=gl_FragCoord.xy/uV*2.-1.;return normalize(uF+n.x/uK.x*uR+(n.y-uSh)/uK.y*uU);}
float dith(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
`;
  /* Pictures of galaxies seen face on, painted once at the start.
     red: old stars, green: young stars, blue: glowing gas, alpha: dust */
  const PAINT = `in vec2 q;out vec4 o;uniform vec4 uA,uB;
void main(){vec2 p=q*1.3;float r=length(p)+1e-4,a=atan(p.y,p.x),se=uB.x;
float w=fb(vec3(p*2.6,se))-.5,w2=fb(vec3(p*7.,se+4.))-.5;
float ph=uA.x*(a-log(r/.12)/uA.y)+w*uB.y+w2*uB.y*.5;
float wave=.5+.5*cos(ph),arm=pow(wave,uA.w);
arm=mix(arm,smoothstep(.45,.75,fb(vec3(p*4.5,se+9.)))*.9,uB.z);
float env=smoothstep(uA.z*.7,uA.z*1.25+.05,r)*exp(-r*r*1.9)*smoothstep(1.28,.95,r);
float clump=fb(vec3(p*15.,se+2.));
vec2 b=vec2(p.x,p.y*3.2);float bar=uA.z>.12?exp(-dot(b,b)/(uA.z*uA.z)*1.6)*.55:0.;
float old=exp(-r*3.4)*.55+bar+arm*env*.20;old*=smoothstep(1.28,.8,r);
float yng=(arm*(.10+1.9*clump*clump)+.05)*env;
float hii=smoothstep(.60,.78,n3(vec3(p*34.,se+6.)))*arm*env*smoothstep(.35,.6,clump);
float lane=pow(.5+.5*cos(ph+1.15),5.)*env*1.1+smoothstep(.5,.8,fb(vec3(p*9.,se+7.)))*env*.7;
if(uB.w>1.5){/* Andromeda: rings wound tight, the brightest a bit under half way out */
float q=r+w*.16+w2*.05+.035*sin(a-1.),rg=exp(-pow((q-.46)/.085,2.))+.55*exp(-pow((q-.66)/.10,2.))+.3*exp(-pow((q-.28)/.06,2.))+.28*exp(-pow((q-.88)/.12,2.));
rg=rg*(.35+.9*fb(vec3(p*5.,se+2.)))+.10*exp(-r*r*2.2);yng=rg*(.16+1.7*clump*clump)*.8;hii=smoothstep(.62,.80,n3(vec3(p*34.,se+6.)))*rg*.4;
old=(exp(-r*3.)*.66+exp(-r*r*2.4)*.10)*smoothstep(1.28,.6,r)+rg*.05;
lane=(exp(-pow((q-.385)/.045,2.))+.6*exp(-pow((q-.22)/.035,2.))+.4*exp(-pow((q-.58)/.05,2.)))*(.2+1.1*fb(vec3(p*9.,se+7.)))*.8;}
else if(uB.w>.5){/* the Magellanic Clouds and their like: a soft haze, a thick bar, a few brighter patches */
float e=exp(-r*r*3.4)*smoothstep(1.2,.5,r)*(.6+.8*fb(vec3(p*2.1,se)));vec2 k=vec2(p.x*.9+p.y*.25,p.y*3.-p.x*.4);
old=e*.42+exp(-dot(k,k)*3.2)*.30;yng=e*smoothstep(.30,.85,fb(vec3(p*4.2+w,se+3.)))*.62;hii=smoothstep(.70,.86,n3(vec3(p*13.,se)))*e*.22;lane=0.;}
if(uB.w<-.5){old=exp(-r*3.)*.62*smoothstep(1.28,.8,r);yng=0.;hii=0.;lane=0.;}
o=vec4(old,yng,hii,clamp(lane,0.,1.));}`;
  /* The Milky Way face on. Arm shapes: Reid et al. 2019, table 2; past the measured stretch each arm carries on at 11.5 degrees.
     x points from the centre to the Sun and y the way the galaxy turns, in kiloparsecs. */
  const PAINTMW = `in vec2 q;out vec4 o;
float armR(float b,vec4 k,vec2 lim){float e=.2035,x;
if(b<lim.x)x=-(lim.x-k.x)*k.z+(lim.x-b)*e;else if(b>lim.y)x=-(lim.y-k.x)*k.w-(b-lim.y)*e;else x=-(b-k.x)*(b<k.x?k.z:k.w);
return k.y*exp(x);}
vec2 arm(vec2 p,float r,float a,vec4 k,vec2 lim,float wd,float lo,float hi){float best=9.,s=0.;
for(int i=-3;i<=3;i++){float b=a+float(i)*6.2831853,R=armR(b,k,lim);if(R<lo||R>hi)continue;float d=(r-R);if(abs(d)<abs(best)){best=d;}}
float w=wd*(.75+.045*r);return vec2(exp(-best*best/(w*w)),exp(-pow((best+w*.95)/(w*.55),2.)));}
void main(){vec2 p=q*17.;float r=length(p)+1e-3,a=atan(p.y,p.x);const float g=.0174533;
vec2 wp=p+(vec2(fb(vec3(p*.45,1.)),fb(vec3(p*.45,8.)))-.5)*1.5+(vec2(fb(vec3(p*1.7,3.)),fb(vec3(p*1.7,5.)))-.5)*.55;
float wr=length(wp),wa=atan(wp.y,wp.x);
vec2 A=vec2(0);
#define ARM(bk,rk,pl,pg,l,u,w,lo,hi,k) {vec2 v=arm(wp,wr,wa,vec4(bk*g,rk,tan(pl*g),tan(pg*g)),vec2(l*g,u*g),w,lo,hi)*k;A=max(A,v);}
ARM(23.,4.91,14.1,12.1,0.,104.,.62,3.1,15.5,1.)
ARM(40.,8.87,10.3,8.7,-23.,115.,.62,3.1,16.,1.)
ARM(24.,6.04,17.1,1.,2.,97.,.52,3.1,15.,.8)
ARM(18.,4.46,-1.,19.5,5.,54.,.42,3.1,7.,.7)
ARM(18.,12.24,3.,9.4,-16.,71.,.75,8.,16.5,.65)
ARM(9.,8.26,11.4,11.4,-8.,34.,.34,7.3,9.4,.55)
float edge=smoothstep(16.5,12.,r),env=smoothstep(2.6,4.4,r)*exp(-r/7.5)*edge*1.9;
float cl=fb(vec3(p*1.5,2.));
float c=cos(.4887),s=sin(.4887);vec2 b=vec2(p.x*c+p.y*s,-p.x*s+p.y*c);
float bar=exp(-pow(abs(b.x)/4.3,3.)-pow(abs(b.y)/.95,2.))*.42;
float old=exp(-r/3.1)*.62+exp(-r/6.5)*.12+bar+A.x*env*.16;old*=edge;
float yng=(A.x*(.10+1.75*cl*cl)+.055+.10*cl*cl)*env;
float hii=smoothstep(.60,.80,n3(vec3(p*2.7,6.)))*A.x*A.x*env*smoothstep(.35,.6,cl);
float lane=A.y*env*.95+smoothstep(.48,.80,fb(vec3(p*.95,7.)))*env*.75;
o=vec4(old,yng,hii,clamp(lane,0.,1.));}`;
  const COL = `const vec3 OLD=vec3(1.,.80,.56),YNG=vec3(.56,.74,1.),HII=vec3(1.,.36,.46),RED=vec3(.9,1.25,1.7);
`;
  const MILKY =
    `out vec4 o;uniform sampler2D uM;uniform vec3 uC;uniform float uA;` +
    RAY +
    COL +
    `void main(){vec3 d=ray();if(abs(d.z)<1e-4)d.z=1e-4;float j=dith();vec3 T=vec3(1),L=vec3(0);
float B=dot(uC,d),q2=B*B-dot(uC,uC)+289.;if(q2<0.){o=vec4(0);return;}q2=sqrt(q2);
const float H=.62;float a=(-H-uC.z)/d.z,b=(H-uC.z)/d.z,t0=max(max(min(a,b),0.),-B-q2),t1=min(max(a,b),-B+q2);
if(t1>t0){const int N=30;float w=1.-smoothstep(1.,10.,t0);for(int i=0;i<N;i++){float u=(float(i)+j)/float(N);
vec3 p=uC+d*(t0+(t1-t0)*mix(u,u*u*u,w));float dt=(t1-t0)*mix(1.,3.*u*u,w)/float(N);
vec4 m=texture(uM,p.xy/34.+.5);float z=abs(p.z);
vec3 e=OLD*m.r*exp(-z/.30)*1.15+(YNG*m.g*2.6+HII*m.b*1.7)*exp(-z/.11)*1.7;
T*=exp(-RED*m.a*exp(-z/.10)*dt*2.3);L+=T*e*dt;}}
float bl=0.;{float c=cos(.4887),s=sin(.4887);float q3=B*B-dot(uC,uC)+36.;if(q3>0.){q3=sqrt(q3);float u0=max(-B-q3,0.),u1=-B+q3;if(u1>u0){float du=(u1-u0)/9.;
for(int i=0;i<9;i++){vec3 p=uC+d*(u0+(float(i)+j)*du);vec3 e=vec3((p.x*c+p.y*s)/1.55,(-p.x*s+p.y*c)/.72,p.z/.52);bl+=exp(-length(e)*1.15)*du;}}}}
L+=OLD*bl*.95*mix(T,vec3(1),.45);
/* turn the exposure down for a camera inside the galaxy or skimming it */
float ex=mix(.22,1.,smoothstep(1.,12.,max(abs(uC.z)*1.5,length(uC)-12.)));
L=1.-exp(-L*1.25*ex);o=vec4(L*uA,1);}`;
  const GALV = `layout(location=0)in vec3 aP;layout(location=1)in vec4 aS;layout(location=2)in vec4 aN;
uniform vec3 uCam,uR,uU,uF,uUp;uniform vec2 uK,uV;uniform vec3 uSlice;uniform float uSh,uLim,uPx,uFp,uG,uRho,uSph,uA,uView;
flat out vec3 vP,vN,vC;flat out vec4 vS;flat out float vA,vR,vW,vL;out vec2 vq;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec3 rel=aP-uCam;float d=max(length(rel),1e-9);vec3 dir=rel/d;
float R=aS.y*1e-3,sa=dot(dir,uUp),m=aS.x+2.171472*log(d)+25.;gl_Position=vec4(2,2,2,1);
vP=vec3(0);vN=aN.xyz;vS=aS;vA=0.;vR=0.;vW=1.;vL=0.;vq=c;vC=vec3(0);
if(uRho>.0005&&acos(clamp(-sa,-1.,1.))<uRho)return;
m+=uG*.16*(1./(max(sa,0.)+.035)-1.);float s=uLim-m,z=dot(uF,dir),r=length(aP);
vC=aS.z>6.5&&aS.z<8.5?vec3(1.,.82,.60):mix(vec3(.72,.84,1.),vec3(1.,.90,.76),aS.w);
if(uSph>0.){if(r<uSph){vC=mix(vC,vec3(1.,.50,.38),.75);float w=smoothstep(12.,120.,uView);s=max(s+mix(1.,.2,w),mix(2.2,1.1,w));}else s-=.9;}
if(s<=0.)return;
bool near=d<R*2.4;if(!near&&z<=.03)return;
float rp=R/d*uFp;vR=near?1.:smoothstep(2.2,7.,rp);
float core=min(.62+.22*s+.045*s*s,5.5)*uPx*mix(1.,.86,smoothstep(120.,330.,uView)),hp=max(core*3.2,rp*1.42/max(z*z,.12));
vW=core;vL=max(0.,log2(512./(2.6*max(rp,1.))));vP=-rel/R;vq=c*hp;
vA=uA*smoothstep(0.,1.6,s)*(.35+.65*smoothstep(0.,3.5,s))*mix(1.,.30,uG);
/* From far enough out to see the web: gold and bright where galaxies crowd, blue and dim where they are alone.
   As the whole map shrinks to a patch, show fewer of them so it does not burn out. */
float web=smoothstep(12.,120.,uView)*(1.-uG)*(1.-vR),keep=max(clamp(pow(330./uView,1.75),.012,1.),vR*1.5);
vC=mix(vC,mix(vec3(.34,.55,1.),vec3(1.,.80,.50),smoothstep(.30,.80,aN.w)),web*(1.-step(r,uSph)*.75));
vA*=mix(1.,mix(.26,.95,pow(aN.w,1.4)),web);
/* and the ones near a flat slice through home stand out, or the threads in front hide the threads behind */
float cut=smoothstep(90.,170.,uView)*(1.-uG)*(1.-vR);vA*=mix(1.,mix(2.6,.45,smoothstep(10.,34.,abs(dot(aP,uSlice)))),cut);
vA*=mix(1.,.45,(1.-smoothstep(.003,.03,uView))*(1.-uG)*vR);/* next to nearby stars, other galaxies are faint */
vA*=mix(1.,.55,smoothstep(120.,330.,uView)*(1.-vR))*smoothstep(keep,keep*.7,fract(aS.w*7.3));
gl_Position=near?vec4(c,0,1):vec4(vec2(dot(uR,dir)*uK.x,dot(uU,dir)*uK.y)/z+vec2(0,uSh)+c*hp/(uV*.5),0,1);}`;
  const GALF =
    `flat in vec3 vP,vN,vC;flat in vec4 vS;flat in float vA,vR,vW,vL;in vec2 vq;out vec4 o;uniform sampler2D uM;` +
    RAY +
    COL +
    `void main(){vec3 col=vec3(0);
if(vR<.99){float r2=dot(vq,vq)/(vW*vW);col+=(mix(vC,vec3(1),.35*exp(-r2*2.))*exp(-r2*1.5)+vC*.05/(.4+r2)*smoothstep(10.,1.,r2))*(1.-vR);}
if(vR>.01){vec3 n=normalize(vN),d=ray(),u=normalize(cross(n,abs(n.z)<.8?vec3(0,0,1):vec3(1,0,0))),v=cross(n,u);
vec3 c=vec3(dot(vP,u),dot(vP,v),dot(vP,n)),r=vec3(dot(d,u),dot(d,v),dot(d,n));if(abs(r.z)<1e-3)r.z=1e-3;
vec3 L=vec3(0),T=vec3(1);float j=dith(),ex=1.;
if(vS.z>7.5&&vS.z<8.5){float q=.62;vec3 ce=vec3(c.xy,c.z/q),re=vec3(r.xy,r.z/q);float k=length(re);re/=k;float al=dot(ce,re),b=sqrt(max(dot(ce,ce)-al*al,0.)+.0004);
if(dot(ce,ce)>1.7||al<0.)L=OLD*1.9*exp(-5.2*pow(b,.55))*smoothstep(1.4,.7,b);
}else{float B=dot(c,r),q2=B*B-dot(c,c)+1.69;if(q2>0.){q2=sqrt(q2);const float H=.13;ex=mix(.38,1.,smoothstep(.08,.6,abs(r.z)));/* edge-on, there is more to look through */
float a=(-H-c.z)/r.z,b=(H-c.z)/r.z,t0=max(max(min(a,b),0.),-B-q2),t1=min(max(a,b),-B+q2);vec2 tl=vec2(mod(vS.z,4.),floor(vS.z/4.));
float ro=vS.w*6.283,cs=cos(ro),sn=sin(ro);
if(t1>t0){int N=vL<1.?44:16;/* a big picture needs finer steps, or the middle shows a grid */float dt=(t1-t0)/float(N);for(int i=0;i<N;i++){vec3 p=c+r*(t0+(float(i)+j)*dt);
vec2 w=vec2(p.x*cs-p.y*sn,p.x*sn+p.y*cs)/2.6+.5;vec4 m=textureLod(uM,(tl+clamp(w,.01,.99))/vec2(4,3),vL);
float z=abs(p.z);vec3 e=OLD*m.r*exp(-z/.045)*7.+(YNG*m.g*2.4+HII*m.b*1.5)*exp(-z/.018)*16.;
T*=exp(-RED*m.a*exp(-z/.016)*dt*20.);L+=T*e*dt;}}
vec3 cb=vec3(c.xy,c.z/.7),rb=normalize(vec3(r.xy,r.z/.7));float ab=dot(cb,rb),bb=max(dot(cb,cb)-ab*ab,0.);
float bg=vS.z>3.5&&vS.z<4.5?.16:vS.z>8.5?.11:vS.z>6.5?.18:vS.z>4.5?.05:.10;L+=OLD*exp(-sqrt(bb+.0002)/bg*1.7)*.95*mix(T,vec3(1),.5);}}
L=1.-exp(-L*1.15*ex);col+=L*vR*1.05;}
o=vec4(col*vA,1);}`;
  const PTSV = `layout(location=0)in vec3 aP;layout(location=1)in vec4 aC;uniform vec3 uCam,uR,uU,uF;uniform vec2 uK;uniform float uSh,uPx,uA,uView,uSph,uDeep,uLim;
out vec3 vC;out float vA;
void main(){vec3 rel=aP-uCam;float d=max(length(rel),1e-12),r=length(aP);vec3 dir=rel/d;float z=dot(uF,dir);gl_Position=vec4(2,2,2,1);gl_PointSize=1.;vC=aC.rgb;vA=0.;
if(z<=.02)return;float x=uView/d,s,kf=1.;
if(uDeep>.5){s=clamp(pow(x,.75),.3,3.);float keep=aC.a>.5?clamp(pow(15000./uView,2.),.05,1.):clamp(pow(2300./uView,1.5),.03,1.);
vA=uA*(aC.a>.5?.8:.55)*min(1.,s);kf=smoothstep(keep,keep*.7,fract(sin(float(gl_VertexID)*12.9898)*43758.547));gl_PointSize=max(1.6,(aC.a>.5?2.6:2.)*sqrt(s)*uPx);}
else{s=clamp(aC.a*x,0.,4.);vA=uA*clamp(s,.0,1.);gl_PointSize=max(1.6,(1.4+1.5*s)*uPx);}
if(uSph>0.){if(r<uSph){vC=mix(vC,vec3(1.,.50,.38),.8);vA=max(vA,uA*.5)*1.35;}else vA*=.55;}
vA*=kf;
gl_Position=vec4(dot(uR,dir)*uK.x,dot(uU,dir)*uK.y+uSh*z,0,z);}`;
  const PTSF = `in vec3 vC;in float vA;out vec4 o;void main(){vec2 p=(gl_PointCoord-.5)*2.;float r=dot(p,p);o=vec4(vC*vA*exp(-r*2.6)*smoothstep(1.,.6,r),1);}`;
  /* the oldest light, as a shell around home; colours run from cooler (blue-green) to warmer (coral) */
  const OLDEST =
    `out vec4 o;uniform sampler2D uM;uniform vec3 uC;uniform float uA;` +
    RAY +
    `float tx(vec3 p){return textureLod(uM,vec2(atan(p.y,p.x)/6.2831853,acos(clamp(p.z,-1.,1.))/3.14159265),0.).r*2.-1.;}
vec3 pal(float t){t=clamp(t*1.5,-1.,1.);vec3 c=vec3(.030,.075,.088);return t<0.?mix(c,vec3(.012,.30,.36),pow(-t,1.1)):mix(c,vec3(.98,.46,.33),pow(t,1.15));}
void main(){vec3 d=ray();float B=dot(uC,d),q=B*B-dot(uC,uC)+1.;if(q<0.){o=vec4(0);return;}q=sqrt(q);float f=-B+q,n=-B-q;if(f<0.){o=vec4(0);return;}
vec3 c=pal(tx(normalize(uC+d*f)));if(n>0.){vec3 p=normalize(uC+d*n);float e=1.-abs(dot(d,p));c=c*.42+pal(tx(p))*(.16+.95*e*e*e);c+=vec3(.20,.42,.46)*pow(e,14.);}
o=vec4(c*uA+(dith()-.5)/255.,1);}`;

  let gl = null,
    P = {},
    B = {},
    TEX = {},
    oldestImage = null;
  /* each picture: arms, tan(pitch), bar length, sharpness; seed, wobble, patchiness, irregular (1) or smooth (-1) */
  const TILES = [
    [2, 0.31, 0.1, 2.6, 1, 1.5, 0.08, 0],
    [2, 0.26, 0.3, 2.8, 12, 1.4, 0.08, 0],
    [4, 0.33, 0.08, 2.2, 23, 2.6, 0.25, 0],
    [3, 0.36, 0.08, 1.5, 34, 4.2, 0.65, 0],
    [2, 0.15, 0.12, 1.7, 45, 1.2, 0.12, 0],
    [2, 0.42, 0.22, 1.7, 56, 3.4, 0.5, 0],
    [1, 0.4, 0.1, 1, 67, 1, 0, 1],
    [1, 0.4, 0.1, 1, 78, 1, 0, -1],
    null /* the number 8 means an egg-shaped galaxy, which needs no picture */,
    [2, 0.13, 0.05, 1.2, 89, 1, 0, 2],
  ];
  /* prog(vertex, fragment) compiles a program and lists its settings; see sky.js */
  function initGL(context, prog) {
    gl = context;
    P = {
      paint: prog(FULL, NOISE + PAINT),
      paintmw: prog(FULL, NOISE + PAINTMW),
      milky: prog(FULL, MILKY),
      gal: prog(GALV, GALF),
      pts: prog(PTSV, PTSF),
      oldest: prog(FULL, OLDEST),
    };
    B = {};
    const empty = gl.createVertexArray();
    B.empty = empty;
    const canvas = (w, h, draw) => {
      const t = gl.createTexture(),
        f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(empty);
      draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(f);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    TEX = {
      tiles: canvas(2048, 1536, () => {
        gl.useProgram(P.paint.p);
        TILES.forEach((v, i) => {
          if (!v) return;
          gl.viewport((i % 4) * 512, Math.floor(i / 4) * 512, 512, 512);
          gl.uniform4fv(P.paint.u.uA, v.slice(0, 4));
          gl.uniform4fv(P.paint.u.uB, v.slice(4));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        });
      }),
      milky: canvas(1024, 1024, () => {
        gl.useProgram(P.paintmw.p);
        gl.viewport(0, 0, 1024, 1024);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }),
    };
    upload();
    /* whatever was being visited needs its picture again */
    const seen = [guest, ballOf];
    guest = ballOf = -1;
    ballAt = null;
    for (const i of seen) if (i >= 0) visit(i);
  }
  const buffer = (data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const attr = (i, n, type, nz, every) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, type, nz, 0, 0);
    if (every) gl.vertexAttribDivisor(i, 1);
  };
  /* send whatever has loaded to the graphics card */
  function upload() {
    if (!gl || gl.isContextLost() || !P.gal) return;
    if (G.n && !B.gal) {
      const n = G.n,
        s = new Float32Array(n * 4),
        o = new Int8Array(n * 4);
      for (let i = 0; i < n; i++) {
        s.set([G.K[i], G.R[i], G.tile[i], hash(i, 7)], i * 4);
        for (let k = 0; k < 3; k++) o[i * 4 + k] = Math.round(G.N[i * 3 + k] * 127);
        o[i * 4 + 3] = Math.round(G.crowd[i] * 127);
      }
      B.gal = gl.createVertexArray();
      gl.bindVertexArray(B.gal);
      buffer(new Float32Array(G.P));
      attr(0, 3, gl.FLOAT, false, true);
      buffer(s);
      attr(1, 4, gl.FLOAT, false, true);
      buffer(o);
      attr(2, 4, gl.BYTE, true, true);
    }
    const points = (o, n, colour) => {
      const v = gl.createVertexArray(),
        c = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) c.set(colour(i), i * 4);
      gl.bindVertexArray(v);
      buffer(o.P instanceof Float32Array ? o.P : new Float32Array(o.P));
      attr(0, 3, gl.FLOAT, false);
      buffer(c);
      attr(1, 4, gl.UNSIGNED_BYTE, true);
      return v;
    };
    if (D.n && !B.deep)
      B.deep = points(D, D.n, (i) =>
        D.q[i] ? [150, 200, 255, 255] : [255, Math.round(218 - 60 * smooth(0.1, 0.8, D.z[i])), Math.round(170 - 80 * smooth(0.1, 0.8, D.z[i])), 0],
      );
    if (C.n && !B.clu)
      B.clu = points(C, C.n, (i) =>
        C.g[i]
          ? [255, 214, 160, clamp((-C.M[i] - 2) / 8, 0.12, 1) * 255]
          : [170, 205, 255, clamp((-C.M[i] - 0.3) / 9, 0.05, 0.5) * 255],
      );
    if (oldestImage && !TEX.oldest) {
      TEX.oldest = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, TEX.oldest);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, oldestImage);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  }

  /* Far galaxies and quasars are only points in the surveys. The one being visited gets a drawn body. */
  let guest = -1,
    ballOf = -1,
    ballAt = null;
  function visit(i) {
    if (!gl || i === guest) return;
    if (kind(i) === "cluster") return C.g[i - CLU] ? ball(i) : null; /* the stars of the open ones with names are in the star catalog */
    if (kind(i) !== "deep") return;
    guest = i;
    const u = at(i),
      l = len(u),
      n = [hash(i, 1) - 0.5, hash(i, 2) - 0.5, hash(i, 3) - 0.5],
      k = len(n) || 1;
    if (!B.guest) {
      B.guest = gl.createVertexArray();
      gl.bindVertexArray(B.guest);
      B.guestP = buffer(new Float32Array(3));
      attr(0, 3, gl.FLOAT, false, true);
      B.guestS = buffer(new Float32Array(4));
      attr(1, 4, gl.FLOAT, false, true);
      B.guestN = buffer(new Float32Array(4));
      attr(2, 4, gl.FLOAT, false, true);
    }
    const put = (b, v) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    };
    put(B.guestP, u);
    put(B.guestS, [-25.5, 30, l > 2500 || quasarAt(i) ? 8 : 7, hash(i, 7)]);
    put(B.guestN, [...n.map((v) => v / k), 0.5]);
  }
  /* a globular cluster, drawn as a ball of stars, crowded in the middle; only its place, kind and brightness are real */
  function ball(i) {
    const n = 6000,
      p = new Float32Array(n * 3),
      c = new Uint8Array(n * 4);
    ballOf = i;
    ballAt = at(i);
    for (let k = 0; k < n; k++) {
      const r = Math.min(5e-6 / Math.sqrt((0.004 + 0.996 * hash(k, 1)) ** (-2 / 3) - 0.999), 7e-5),
        z = hash(k, 2) * 2 - 1,
        a = hash(k, 3) * 2 * Math.PI,
        s = Math.sqrt(1 - z * z);
      p.set([ballAt[0] + r * s * Math.cos(a), ballAt[1] + r * s * Math.sin(a), ballAt[2] + r * z], k * 3);
      const h = hash(k, 4);
      c.set(h < 0.1 ? [170, 200, 255] : h < 0.3 ? [255, 170, 100] : [255, 226, 190], k * 4);
      c[k * 4 + 3] = 24 + 231 * hash(k, 5) ** 9;
    }
    if (!B.ball) {
      B.ball = gl.createVertexArray();
      gl.bindVertexArray(B.ball);
      B.ballP = buffer(p);
      attr(0, 3, gl.FLOAT, false);
      B.ballC = buffer(c);
      attr(1, 4, gl.UNSIGNED_BYTE, true);
    }
    for (const [b, d] of [[B.ballP, p], [B.ballC, c]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    }
    B.ballN = n;
  }
  const quasarAt = (i) => !!D.q[i - DEEP];

  /* how strongly each layer shows when standing this many megaparsecs from home */
  const milkyShows = (v) => smooth(-3.25, -2.0, Math.log10(Math.max(v, 1e-9))) * (1 - smooth(1.6, 2.4, Math.log10(Math.max(v, 1e-9))));
  const clustersShow = (v) => smooth(-3.3, -2.5, Math.log10(Math.max(v, 1e-9))) * (1 - smooth(-0.5, 0.3, Math.log10(Math.max(v, 1e-9))));
  const deepShows = (v) => smooth(2.4, 3.1, Math.log10(Math.max(v, 1e-9)));
  const oldestShows = (v) => smooth(3.6, 4.5, Math.log10(Math.max(v, 1e-9))) * (0.3 + 0.7 * smooth(0.85, 1.01, v / WALL));
  /* faintest galaxy drawn, as a magnitude in infrared light; the farther out, the longer the exposure */
  const exposure = (v, eye) =>
    Math.max(eye - 3, 5 * Math.log10(Math.max(v, 1e-6)) + 25 - 16.2 - 5.6 * smooth(0.3, 2.4, Math.log10(Math.max(v, 1e-6))));

  /* v: camera and screen, from sky.js. Everything is added as light, so the order does not matter. */
  function draw(v) {
    if (!gl || !P.gal) return;
    const cam = v.cam.map((x) => x / 1e6),
      view = Math.max(len(cam), 1e-9),
      W = gl.drawingBufferWidth,
      H = gl.drawingBufferHeight;
    const set = (p, m) => {
      gl.useProgram(p.p);
      for (const k in m) {
        const l = p.u[k];
        if (l == null) continue;
        Array.isArray(m[k]) ? gl["uniform" + m[k].length + "fv"](l, m[k]) : gl.uniform1f(l, m[k]);
      }
    };
    const base = { uR: v.R, uU: v.U, uF: v.F, uK: v.K, uV: [W, H], uSh: v.sh, uSph: v.sphere, uView: view, uPx: v.px, uCam: cam };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.activeTexture(gl.TEXTURE0);

    const old = TEX.oldest ? oldestShows(view) : 0;
    if (old > 0.002) {
      gl.bindVertexArray(B.empty);
      gl.bindTexture(gl.TEXTURE_2D, TEX.oldest);
      set(P.oldest, { ...base, uC: cam.map((x) => x / WALL), uA: old });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const deep = B.deep ? deepShows(view) : 0;
    if (deep > 0.002) {
      gl.bindVertexArray(B.deep);
      set(P.pts, { ...base, uA: deep * 0.9, uDeep: 1 });
      gl.drawArrays(gl.POINTS, 0, D.n);
    }
    if (B.gal) {
      gl.bindVertexArray(B.gal);
      gl.bindTexture(gl.TEXTURE_2D, TEX.tiles);
      set(P.gal, { ...base, uUp: v.up, uLim: exposure(view, v.lim), uFp: v.focal, uG: v.g, uRho: v.rho, uA: 1, uSlice: SGP });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, G.n);
      if (B.guest && guest >= 0 && len(at(guest).map((x, k) => x - cam[k])) < 12) {
        gl.bindVertexArray(B.guest);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      }
    }
    const mw = milkyShows(view);
    if (mw > 0.002) {
      /* the camera, in the galaxy's own axes and in kiloparsecs */
      const own = (p) => [-dot(p, GC), dot(p, G90), dot(p, NGP)],
        c = own(cam).map((x) => x * 1000);
      c[0] += R0;
      const away = len(c);
      /* draw only the part of the screen it covers */
      let box = [0, 0, W, H];
      if (away > 30) {
        const to = [0, 1, 2].map((k) => (GC[k] * R0) / 1000 - cam[k]),
          z = dot(to, v.F);
        if (z <= 0) box = null;
        else {
          const x = (dot(to, v.R) / z) * v.K[0],
            y = (dot(to, v.U) / z) * v.K[1] + v.sh,
            r = (19 / away) * v.focal * 1.25 + 4;
          const X = ((x + 1) / 2) * W,
            Y = ((y + 1) / 2) * H;
          box = [Math.max(0, X - r), Math.max(0, Y - r), Math.min(W, X + r), Math.min(H, Y + r)];
          if (box[2] <= box[0] || box[3] <= box[1]) box = null;
        }
      }
      if (box) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(box[0], box[1], box[2] - box[0], box[3] - box[1]);
        gl.bindVertexArray(B.empty);
        gl.bindTexture(gl.TEXTURE_2D, TEX.milky);
        const m = { ...base, uR: own(v.R), uU: own(v.U), uF: own(v.F), uC: c, uA: mw * (v.sphere ? 0.55 : 1) };
        set(P.milky, m);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
      }
    }
    const clu = B.clu ? clustersShow(view) : 0;
    if (clu > 0.002) {
      gl.bindVertexArray(B.clu);
      set(P.pts, { ...base, uA: clu * 0.9, uDeep: 0, uView: Math.max(view, 0.004) });
      gl.drawArrays(gl.POINTS, 0, C.n);
    }
    const near = ballAt && B.ball ? len(ballAt.map((x, k) => x - cam[k])) : 1;
    if (near < 0.002) {
      gl.bindVertexArray(B.ball);
      set(P.pts, { ...base, uA: 1 - smooth(0.0006, 0.002, near), uDeep: 0, uSph: 0, uView: 2.6e-4 });
      gl.drawArrays(gl.POINTS, 0, B.ballN);
    }
  }

  /* ---------- choosing something with the pointer ----------
     v is what draw() takes, plus the pointer's place (x, y) and reach (rad) in page pixels. Gives [score, number]. */
  function pick(v, x, y, rad) {
    const cam = v.cam.map((q) => q / 1e6),
      view = Math.max(len(cam), 1e-9),
      L = exposure(view, v.lim);
    let best = -1,
      bs = 1e9;
    const test = (P, n, base, score, grow) => {
      for (let i = 0, j = 0; i < n; i++, j += 3) {
        const a = P[j] - cam[0],
          b = P[j + 1] - cam[1],
          c = P[j + 2] - cam[2],
          z = a * v.F[0] + b * v.F[1] + c * v.F[2];
        if (z <= 0) continue;
        const sx = v.W / 2 + ((a * v.R[0] + b * v.R[1] + c * v.R[2]) / z) * v.f - x,
          sy = v.CY - ((a * v.U[0] + b * v.U[1] + c * v.U[2]) / z) * v.f - y,
          q = Math.hypot(sx, sy);
        if (q > rad + 160) continue;
        const d = Math.hypot(a, b, c),
          r = Math.min(160, grow ? ((G.R[i] / 1000) * 0.6 * v.f) / d : 0);
        if (q > rad + r) continue;
        const s = score(i, d);
        if (s === null) continue;
        if (v.hidden && v.hidden([a / d, b / d, c / d])) continue;
        const t = Math.max(0, q - r) + s;
        if (t < bs) {
          bs = t;
          best = base + i;
        }
      }
    };
    if (G.n)
      test(
        G.P,
        G.n,
        GAL,
        (i, d) => {
          const m = G.K[i] + 5 * Math.log10(d) + 25;
          return m > L - 0.4 ? null : (m - L) * 2.2 + 14;
        },
        true,
      );
    if (D.n && deepShows(view) > 0.3) test(D.P, D.n, DEEP, (i) => (D.name.has(i) ? 2 : D.q[i] ? 9 : 12), false);
    if (C.n && clustersShow(view) > 0.3) test(C.P, C.n, CLU, (i) => (C.name[i] ? 6 : null), false);
    return [bs, best];
  }

  /* ---------- what to play at each stop ---------- */
  function members(id) {
    const byDistance = (l) => l.sort((a, b) => mpcOf(a) - mpcOf(b));
    if (id === "milky")
      return byDistance(
        [...Array(C.n).keys()]
          .filter((i) => C.g[i])
          .sort((a, b) => C.M[a] - C.M[b])
          .slice(0, 26)
          .map((i) => CLU + i),
      );
    if (id === "local")
      return byDistance([...Array(G.n).keys()].filter((i) => G.d[i] < 1.25 && G.K[i] < -14.2).map((i) => GAL + i));
    if (id === "virgo")
      return byDistance(
        [...Array(G.n).keys()]
          .filter((i) => G.d[i] > 2 && G.d[i] < 22 && G.K[i] < -23.2 && !/^PGC/.test(G.name[i]))
          .slice(0, 28)
          .map((i) => GAL + i),
      );
    if (id === "web") return PLACES.map((_, i) => PLA + i);
    if (id === "deep") {
      const out = [];
      for (let i = 0; i < D.n && out.length < 26; i++) if (!D.q[i] && D.d[i] > 150 && D.d[i] < 1900 && hash(i, 8) < 0.0009) out.push(DEEP + i);
      return byDistance(out);
    }
    if (id === "reach") {
      /* a quasar about every 1.1 billion light-years, inside the line and past it, and the farthest galaxy known */
      const out = [];
      for (let g = 2.2; g < 27; g += 1.1) {
        const want = (g * 1000) / MLY;
        let b = -1,
          bd = 60;
        for (let i = 0; i < D.n; i++)
          if (D.q[i] && Math.abs(D.d[i] - want) < bd) {
            const s = Math.abs(D.d[i] - want) + (D.name.has(i) ? 0 : 30 * hash(i, 9));
            if (s < bd) {
              bd = s;
              b = i;
            }
          }
        if (b >= 0) out.push(DEEP + b);
      }
      for (const [i, s] of D.name) if (s === "MoM-z14") out.push(DEEP + i);
      return byDistance(out);
    }
    return [];
  }

  return {
    GAL, DEEP, CLU, PLA, WALL, EDGE, STOPS, PLACES, CENTRE, NGP, GC, G, D, C, named, byName,
    is, kind, pos, mpcOf, nameOf, sizeOf, tint, height, lightAge, arrive, reach, then, words, fromRedshift,
    readGalaxies, readDeep, readClusters, initGL, upload, draw, pick, members, milkyShows, oldestShows, exposure, galactic, smooth,
    setOldest(image) {
      oldestImage = image;
      upload();
    },
    normal: (i) => [0, 1, 2].map((k) => G.N[(i - GAL) * 3 + k]),
    typeOf: (i) => G.T[i - GAL],
    visit,
    quasar: quasarAt,
    globular: (i) => !!C.g[i - CLU],
    get ready() {
      return G.n > 0 && D.n > 0 && C.n > 0;
    },
  };
})();
