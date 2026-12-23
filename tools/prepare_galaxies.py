"""Rebuild the files for everything past the stars: galaxies.csv, deep.csv, clusters.csv and oldest-light.png.

    pip install numpy pandas pillow astropy-healpix astropy certifi
    python3 tools/prepare_galaxies.py [folder to keep the downloads in]

About 65 MB is downloaded the first time. The README lists the sources. VizieR, the archive that holds most of
them, has mirrors; if one is down, set VIZIER to another, for example https://vizier.idia.ac.za.
"""

import io
import os
import re
import ssl
import sys
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

import certifi
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
KEEP = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "downloads"
VIZIER = os.environ.get("VIZIER", "https://vizier.cds.unistra.fr") + "/viz-bin/asu-tsv?"
SDSS = "https://skyserver.sdss.org/dr18/SkyServerWS/SearchTools/SqlSearch?format=csv&cmd="
H0, OM, OL, C = 67.66, 0.3111, 0.6889, 299792.458  # Planck 2018 with BAO
rng = np.random.default_rng(1)


def fetch(name, url):
    f = KEEP / name
    if not f.exists():
        KEEP.mkdir(parents=True, exist_ok=True)
        print("downloading", name)
        # Python from python.org on a Mac has no list of trusted sites of its own, so bring one
        trust = ssl.create_default_context(cafile=certifi.where())
        f.write_bytes(urllib.request.urlopen(url, timeout=600, context=trust).read())
    return f


def vizier(name, source, columns, **limits):
    """one VizieR table as text columns"""
    ask = [("-source", source), ("-out.max", "200000")] + [("-out", c) for c in columns] + list(limits.items())
    lines = fetch(name, VIZIER + urllib.parse.urlencode(ask)).read_text("utf-8", "replace").splitlines()
    lines = [x for x in lines if x.strip() and not x.startswith("#")]
    t = pd.read_csv(io.StringIO("\n".join(lines[:1] + lines[3:])), sep="\t", dtype=str)
    return t.apply(lambda c: c.str.strip()).replace("", np.nan)


def num(s):
    return pd.to_numeric(s, errors="coerce").to_numpy(float)


def sexagesimal(ra, dec):
    r = np.array([[float(x) for x in s.split()] for s in ra])
    d = np.array([[float(x) for x in s.lstrip("+-").split()] for s in dec])
    sign = np.where([s.startswith("-") for s in dec], -1, 1)
    return 15 * (r @ [1, 1 / 60, 1 / 3600]), sign * (d @ [1, 1 / 60, 1 / 3600])


def unit(ra, dec):
    a, d = np.radians(ra), np.radians(dec)
    return np.stack([np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)], 1)


def match(a, b, arcsec):
    """for each row of a, the nearest row of b within that many arcseconds, or -1"""
    out = np.full(len(a), -1)
    best = np.full(len(a), np.cos(np.radians(arcsec / 3600)))
    order = np.argsort(b[:, 2])
    z = b[order, 2]
    width = np.radians(arcsec / 3600) * 1.01
    lo, hi = np.searchsorted(z, a[:, 2] - width), np.searchsorted(z, a[:, 2] + width)
    for i in range(len(a)):
        if hi[i] > lo[i]:
            k = order[lo[i] : hi[i]]
            d = b[k] @ a[i]
            j = d.argmax()
            if d[j] > best[i]:
                out[i] = k[j]
    return out


def comoving(z):
    """distance today, in megaparsecs, to something seen at redshift z"""
    g = np.linspace(0, 8, 16001)
    e = 1 / np.sqrt(OM * (1 + g) ** 3 + OL)
    d = np.concatenate([[0], np.cumsum((e[1:] + e[:-1]) / 2 * np.diff(g))]) * C / H0
    return np.interp(z, g, d)


# ---------- galaxies within about 11 megaparsecs, with measured distances ----------
u = vizier(
    "near.tsv",
    "J/AJ/145/101/catalog",
    ["Name", "RAJ2000", "DEJ2000", "b/a", "KLum", "TT", "Dist", "A26", "i"],
)
u = u[u.Dist.notna() & (u.Name != "Milky Way")].reset_index(drop=True)
ra, dec = sexagesimal(u.RAJ2000, u.DEJ2000)
near = pd.DataFrame(
    dict(
        ra=ra,
        dec=dec,
        mpc=num(u.Dist),
        k=3.28 - 2.5 * num(u.KLum),
        type=num(u.TT),
        kpc=num(u.A26) / 2,
        inc=num(u.i),
        name=u.Name,
    )
)

# the standard list of names; its positions replace a few in the nearby catalog that are an arcminute or two out
o = pd.read_csv(
    fetch("openngc.csv", "https://raw.githubusercontent.com/mattiaverga/OpenNGC/master/database_files/NGC.csv"),
    sep=";",
    dtype=str,
)
# star clusters that have a number in Messier's list, as "NGC 6705": "M11"
MESSIER = {
    f"{r.Name[:-4].rstrip('0')} {int(r.Name[-4:])}": f"M{int(r.M)}"
    for r in o[o.M.notna() & o.Name.str.fullmatch(r"(NGC|IC)\d+")].itertuples()
}
o = o[o.Type.isin(["G", "GPair", "GTrpl"]) & o.RA.notna()].reset_index(drop=True)
ora, odec = sexagesimal(o.RA.str.replace(":", " "), o.Dec.str.replace(":", " "))
place = {n: i for i, n in enumerate(o.Name)}
for i, n in enumerate(near.name):
    k = re.fullmatch(r"(NGC|IC)(\d+)", n)
    k = place.get(f"{k[1]}{int(k[2]):04d}") if k else None
    if k is not None and unit(near.ra[[i]], near.dec[[i]])[0] @ unit(ora[[k]], odec[[k]])[0] > np.cos(np.radians(0.2)):
        near.loc[i, ["ra", "dec"]] = ora[k], odec[k]

# ---------- the 2MASS redshift survey, with galaxies in a group placed at the group's distance ----------
t = vizier(
    "groups.tsv",
    "J/AJ/149/171/table5",
    ["PGC", "MType", "Kmag", "Nest", "Nmb", "PGC1", "<Vcmba>", "Vcmba", "R2t", "_RA.icrs", "_DE.icrs"],
)
f = vizier("cosmicflows.tsv", "J/ApJ/944/94/groups", ["1PGC", "Dist"])
m = vizier("survey.tsv", "J/ApJS/199/26/table3", ["RAJ2000", "DEJ2000", "Riso", "b/a"])
v = np.where(np.isfinite(num(t["<Vcmba>"])), num(t["<Vcmba>"]), num(t.Vcmba))
hubble = v / H0
known = t.PGC1.map(dict(zip(f["1PGC"], num(f.Dist)))).to_numpy(float)
w = np.clip((v - 2000) / 3000, 0, 1)
w = np.where(np.isfinite(known), w * w * (3 - 2 * w), 1)
mpc = np.where(w < 1, np.nan_to_num(known) * (1 - w) + hubble * w, hubble)
# a group's own depth is not measured; give its members a spread like its width
many = num(t.Nmb) > 1
mpc = mpc + np.where(many, np.clip(rng.normal(size=len(t)), -2, 2) * np.nan_to_num(num(t.R2t)) * 0.45, 0)
web = pd.DataFrame(
    dict(ra=num(t["_RA.icrs"]), dec=num(t["_DE.icrs"]), mpc=mpc, type=num(t.MType), pgc=t.PGC, nest=t.Nest)
)
web["k"] = num(t.Kmag) - 5 * np.log10(np.maximum(mpc, 0.05) * 1e5)
size = match(unit(web.ra, web.dec), unit(num(m.RAJ2000), num(m.DEJ2000)), 6)
pick = lambda c: np.where(size >= 0, num(m[c])[size], np.nan)
web["kpc"] = 10 ** pick("Riso") * 1.5 * web.mpc / 206.265
ba = pick("b/a")
web["inc"] = np.degrees(np.arccos(np.sqrt(np.clip((ba**2 - 0.04) / 0.96, 0, 1))))
web = web[(web.mpc > 0.5) & np.isfinite(web.k)]
twin = match(unit(web.ra, web.dec), unit(near.ra, near.dec), 60)
web = web[(twin < 0) & (web.mpc > 3)].reset_index(drop=True)

# ---------- names, tilts and sizes ----------
COMMON = {
    "NGC0224": "Andromeda Galaxy",
    "NGC0598": "Triangulum Galaxy",
    "NGC0253": "Sculptor Galaxy",
    "NGC3031": "Bode's Galaxy",
    "NGC3034": "Cigar Galaxy",
    "NGC4594": "Sombrero Galaxy",
    "NGC5194": "Whirlpool Galaxy",
    "NGC5457": "Pinwheel Galaxy",
    "NGC5236": "Southern Pinwheel Galaxy",
    "NGC5055": "Sunflower Galaxy",
    "NGC4826": "Black Eye Galaxy",
    "NGC5128": "Centaurus A",
    "NGC4038": "Antennae Galaxies",
    "NGC4565": "Needle Galaxy",
    "NGC4631": "Whale Galaxy",
    "NGC6822": "Barnard's Galaxy",
    "NGC6946": "Fireworks Galaxy",
    "NGC1275": "Perseus A",
    "NGC1316": "Fornax A",
    "NGC3115": "Spindle Galaxy",
    "NGC4490": "Cocoon Galaxy",
    "NGC4486": "Virgo A",
}


def title(r):
    cat = ("NGC " if r.Name.startswith("NGC") else "IC ") + r.Name[3 if r.Name.startswith("NGC") else 2 :].lstrip("0")
    first = f"M{int(r.M)}" if isinstance(r.M, str) else cat
    return f"{COMMON[r.Name]} ({first})" if r.Name in COMMON else first


titles = [title(r) for r in o.itertuples()]
# the plain NGC number too, where the title does not show it, so a search for it works
numbers = [re.sub(r"^(NGC|IC)0*", r"\1 ", n) for n in o.Name]
numbers = ["" if n in t else n for n, t in zip(numbers, titles)]
g = pd.concat([near, web], ignore_index=True)
hit = match(unit(g.ra, g.dec), unit(ora, odec), 75)
# two entries can be close to one listed galaxy; the brighter keeps the name
seen = {}
for i in np.argsort(g.k.fillna(0).to_numpy()):
    if hit[i] >= 0 and seen.setdefault(hit[i], i) != i:
        hit[i] = -1
near_name = {"LMC": "Large Magellanic Cloud", "SMC": "Small Magellanic Cloud", "WLM": "WLM", "Phoenix": "Phoenix Dwarf"}
DWARFS = "Fornax Sculptor Carina Sextans Draco Leo Tucana Cetus Antlia Pegasus Aquarius".split()


SHORT = {
    "Sag dSph": "Sagittarius Dwarf",
    "Cas dSph": "Cassiopeia Dwarf",
    "Peg dSph": "Pegasus Dwarf Spheroidal",
    "LeoI": "Leo I Dwarf",
    "LeoII": "Leo II Dwarf",
    "LeoIV": "Leo IV Dwarf",
    "LeoA": "Leo A",
}


def plain(n):
    if not isinstance(n, str):
        return ""
    if n in near_name:
        return near_name[n]
    if n in SHORT:
        return SHORT[n]
    if n in DWARFS:
        return n + " Dwarf"
    n = re.sub(r"^Holm([IVX]+)$", r"Holmberg \1", n)
    n = re.sub(r"^Sex([AB])$", r"Sextans \1", n)
    n = re.sub(r"^(UGCA?|DDO|KK[HRS]?|KKSG|KDG|LeG|BTS|ESO|NGC|IC|AGC|VCC|MRK|Arp|HIZSS)0*(\d)", r"\1 \2", n)
    return n.replace(",", " ")


ids = web.pgc.reindex(range(-len(near), len(web))).reset_index(drop=True)
g["name"] = [
    titles[h] if h >= 0 else plain(n) if isinstance(n, str) else f"PGC {p}" for h, n, p in zip(hit, g.name, ids)
]
g["also"] = [numbers[h] if h >= 0 else "" for h in hit]
g["pa"] = np.where(hit >= 0, num(o.PosAng)[hit], np.nan)
across = np.where(hit >= 0, num(o.MajAx)[hit] / 2 * g.mpc * 0.29089, np.nan)
g["kpc"] = np.where((g.index >= len(near)) & np.isfinite(across), across, g.kpc)
# no measured size: use the usual size for the brightness
g["k"] = g.k.fillna(-14)
usual = 14 * 10 ** (-0.13 * (g.k + 23.5))
g["kpc"] = np.where(np.isfinite(g.kpc) & (g.kpc > usual / 5) & (g.kpc < usual * 5), g.kpc, usual)
g = g.sort_values(["k"], kind="stable")
first = g.name.isin(["Andromeda Galaxy (M31)", "Large Magellanic Cloud", "Small Magellanic Cloud"])
g = pd.concat([g[first], g[~first]])
s = lambda x, n: "" if not np.isfinite(x) else f"{x:.{n}f}".rstrip("0").rstrip(".") or "0"
with open(ROOT / "galaxies.csv", "w", encoding="utf-8") as out:
    out.write("ra,dec,mpc,absmag,type,radius_kpc,tilt,angle,name,also\n")
    for r in g.itertuples():
        n = 3 if r.mpc < 12 else 2
        t = "" if not np.isfinite(r.type) or r.type > 11 else f"{r.type:.0f}"
        out.write(
            f"{s(r.ra, n)},{s(r.dec, n)},{s(r.mpc, 3 if r.mpc < 12 else 1)},{s(r.k, 1)},{t},{s(r.kpc, 1)},"
            f"{s(r.inc, 0)},{s(r.pa, 0)},{r.name}{"," + r.also if r.also else ""}\n"
        )
print(len(g), "galaxies,", len(near), "of them near ones")

# ---------- far galaxies and quasars ----------
sql = lambda where: SDSS + urllib.parse.quote(f"select ra,dec,z from SpecObj where zWarning=0 and {where}")
# the archives return rows in no fixed order, so sort them: then the random samples below come out the same every time
read = lambda f: pd.read_csv(f, comment="#").sort_values(["ra", "dec", "z"], ignore_index=True)
slab = read(fetch("slab.csv", sql("class='GALAXY' and z between 0.02 and 0.2 and dec between -1.5 and 3.5")))
wide = read(fetch("wide.csv", sql("class='GALAXY' and z between 0.02 and 1.2 and fiberid % 40 = 7")))
qso = read(fetch("quasars-sdss.csv", sql("class='QSO' and z between 0.3 and 6.5 and fiberid % 20 = 7")))
q = vizier(
    "quasars.tsv",
    "VII/294/catalog",
    ["RAJ2000", "DEJ2000", "Name", "Type", "Rmag", "z"],
    Rmag="<18.6",
    z=">0.1",
)
q = pd.DataFrame(dict(ra=num(q.RAJ2000), dec=num(q.DEJ2000), z=num(q.z), mag=num(q.Rmag), name=q.Name, kind=q.Type))
q = q[q.kind.str.startswith("Q", na=False)].sort_values(["ra", "dec", "z"], ignore_index=True)
NAMED = {
    "3C 273": "3C 273",
    "3C 48": "3C 48",
    "3C 279": "3C 279",
    "S5 0014+81": "S5 0014+81",
}
q["name"] = q.name.where(q.name.isin(NAMED), "")
famous = q[q.name != ""]
q = pd.concat([famous, q[(q.name == "") & (q.mag < 18.1)]])
slab = slab[slab.z > 0.035]
slab = slab.sample(min(len(slab), 52000), random_state=1)
wide = wide[wide.z > 0.05]
wide = wide.sample(min(len(wide), 34000), random_state=1)
qso = qso.sample(min(len(qso), 12000), random_state=1)
q = pd.concat([famous, q[q.name == ""].sample(min(int((q.name == "").sum()), 20000), random_state=1)])
# the farthest galaxy with a confirmed distance, as of 2026: Naidu et al. 2026, z = 14.44
far = pd.DataFrame(dict(ra=[150.0933], dec=[2.2732], z=[14.44], name=["MoM-z14"]))
with open(ROOT / "deep.csv", "w", encoding="utf-8") as out:
    out.write("ra,dec,redshift,quasar,name\n")
    for table, flag in ((far, ""), (pd.concat([q, qso]), "1"), (pd.concat([slab, wide]), "")):
        for r in table.itertuples():
            n = getattr(r, "name", "")
            tail = f",{flag},{n}" if isinstance(n, str) and n else f",{flag}" if flag else ""
            out.write(f"{s(r.ra, 2)},{s(r.dec, 2)},{s(r.z, 4)}{tail}\n")
print(1 + len(q) + len(qso) + len(slab) + len(wide), "far objects,", len(q) + len(qso), "of them quasars")

# ---------- star clusters of the Milky Way ----------
h = vizier("globular.tsv", "VII/202/catalog", ["ID", "Name", "RAJ2000", "DEJ2000", "Rsun", "Vt"])
c = vizier("open.tsv", "J/A+A/673/A114/clusters", ["Name", "N", "dist50", "X", "Y", "Z", "CST"], Type="o")
GLOBULAR = {
    "NGC 104": "47 Tucanae",
    "NGC 5139": "Omega Centauri",
    "NGC 6205": "Hercules Globular Cluster (M13)",
}
rows = []
hra, hdec = sexagesimal(h.RAJ2000, h.DEJ2000)
xyz = unit(hra, hdec) * num(h.Rsun)[:, None]
for i, r in enumerate(h.itertuples()):
    if np.isfinite(xyz[i]).all():
        name = " ".join(r.ID.split())
        vt = num(h.Vt)[i]
        dm = 5 * np.log10(num(h.Rsun)[i] * 100)
        known = GLOBULAR.get(name) or MESSIER.get(name)
        rows.append([*xyz[i], vt - dm if np.isfinite(vt) else -6, "g", f"{known},{name}" if known else name])
# open clusters come in galactic coordinates about the galaxy's centre; turn them to the sky's axes about the Sun
A = np.array(
    [
        [-0.0548755604, -0.8734370902, -0.4838350155],
        [0.4941094279, -0.4448296300, 0.7469822445],
        [-0.8676661490, -0.1980763734, 0.4559837762],
    ]
)
good = (num(c.CST) > 5) & (num(c.dist50) < 6000)
p = np.stack([num(c.X) + 8122, num(c.Y), num(c.Z)], 1)[good] / 1000
p = p @ A
OPEN = {
    "Melotte 22": "Pleiades (M45)",
    "Melotte 25": "Hyades",
    "NGC 2632": "Beehive Cluster (M44)",
    "NGC 6705": "Wild Duck Cluster (M11)",
    "NGC 869": "Double Cluster",
}
for v, n, k in zip(p, c.Name[good].str.replace("_", " "), num(c.N)[good]):
    known = OPEN.get(n) or MESSIER.get(n)
    # the catalog gives no brightness for these, so the number of stars stands in for it
    rows.append([*v, -1.5 - 2 * np.log10(max(k, 10) / 50), "o", known + (f",{n}" if n in MESSIER else "") if known else ""])
with open(ROOT / "clusters.csv", "w", encoding="utf-8") as out:
    out.write("x,y,z,absmag,kind,name,also\n")
    for r in rows:
        out.write(f"{r[0]:.3f},{r[1]:.3f},{r[2]:.3f},{r[3]:.1f},{r[4]},{r[5]}\n")
print(len(rows), "star clusters,", sum(r[4] == "g" for r in rows), "of them globular")

# ---------- the oldest light: WMAP's nine-year map with the Milky Way's glow removed ----------
import astropy.units as units
from astropy.io import fits
from astropy_healpix import HEALPix
from PIL import Image

ilc = fetch("ilc.fits", "https://lambda.gsfc.nasa.gov/data/map/dr5/dfp/ilc/wmap_ilc_9yr_v5.fits")
sky = fits.open(ilc)[1]
temp = np.asarray(sky.data.field(0), float).ravel()
W, H = 1536, 768
# look up four points in each pixel of the picture and average them
lon = np.radians((np.arange(W * 2) + 0.5) / (W * 2) * 360)
lat = np.radians(90 - (np.arange(H * 2) + 0.5) / (H * 2) * 180)
LON, LAT = np.meshgrid(lon, lat)
# the picture is laid out in right ascension and declination, so turn each point to galactic axes to look it up
eq = np.stack([np.cos(LAT) * np.cos(LON), np.cos(LAT) * np.sin(LON), np.sin(LAT)], -1)
gal = eq @ A.T
grid = HEALPix(nside=sky.header["NSIDE"], order=sky.header["ORDERING"].strip().lower())
cell = grid.lonlat_to_healpix(
    np.arctan2(gal[..., 1], gal[..., 0]) * units.rad, np.arcsin(np.clip(gal[..., 2], -1, 1)) * units.rad
)
val = temp[cell].reshape(H, 2, W, 2).mean((1, 3))
val *= 1000 if np.abs(val).max() < 5 else 1  # to microkelvins
print("oldest light: spread", round(float(np.std(val))), "microkelvins")
Image.fromarray(np.uint8(np.clip(127.5 + val / 300 * 127.5, 0, 255))).save(ROOT / "oldest-light.png", optimize=True)
for n in ("galaxies.csv", "deep.csv", "clusters.csv", "oldest-light.png"):
    b = (ROOT / n).read_bytes()
    print(n, f"{len(b) / 1e6:.2f} MB, {len(zlib.compress(b)) / 1e6:.2f} MB compressed")
