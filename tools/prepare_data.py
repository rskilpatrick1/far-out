"""Rebuild stars.csv and constellations.json from their public sources.

    pip install pandas
    python3 tools/prepare_data.py

Sources: HYG Database 4.1 (David Nash) and the Stellarium "modern" sky culture, both CC BY-SA 4.0.
Both are read from the projects' current versions, so a rebuild can differ slightly from the files here.
"""

import json
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
HYG = "https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv"
FIGURES = "https://raw.githubusercontent.com/Stellarium/stellarium/master/skycultures/modern/index.json"
d = pd.read_csv(HYG, low_memory=False)
G = dict(
    Alp="α",
    Bet="β",
    Gam="γ",
    Del="δ",
    Eps="ε",
    Zet="ζ",
    Eta="η",
    The="θ",
    Iot="ι",
    Kap="κ",
    Lam="λ",
    Mu="μ",
    Nu="ν",
    Xi="ξ",
    Omi="ο",
    Pi="π",
    Rho="ρ",
    Sig="σ",
    Tau="τ",
    Ups="υ",
    Phi="φ",
    Chi="χ",
    Psi="ψ",
    Ome="ω",
)
sup = str.maketrans("123456789", "¹²³⁴⁵⁶⁷⁸⁹")
cons = json.load(urllib.request.urlopen(FIGURES))["constellations"]
used = {h for c in cons for l in c["lines"] for h in l if isinstance(h, int)}
bad = d.dist >= 99999
keep = (~bad) | (d.mag <= 6.5) | d.hip.isin(used)
d = d[keep].copy()
bad = d.dist >= 99999
# bright stars with no usable parallax: put at 1000 pc along the right direction, flagged
f = 1000 / d.dist.where(bad)
for k in "xyz":
    d.loc[bad, k] = d[k] * f
d.loc[bad, "absmag"] = d.mag - 10
for k in ("vx", "vy", "vz"):
    d.loc[bad, k] = 0
d["est"] = np.where(bad, 1, 0)
d["pri"] = np.where(d.hip.isin(used), 0, 1)
d = d.sort_values(["pri", "mag"], kind="stable")


def nm(r):
    if isinstance(r.proper, str):
        return r.proper
    if isinstance(r.bayer, str) and isinstance(r.con, str):
        b = r.bayer.split("-")
        g = G.get(b[0], b[0])
        return g + (b[1].translate(sup) if len(b) > 1 else "") + " " + r.con
    if r.mag < 6.5 and r.flam == r.flam and isinstance(r.con, str):
        return f"{int(r.flam)} {r.con}"
    return ""


ci = d.ci.copy()
sp = d.spect.fillna("").str[0]
ci = ci.fillna(sp.map(dict(O=-0.3, B=-0.15, A=0.1, F=0.4, G=0.65, K=1.1, M=1.5))).fillna(0.65)
g = lambda v: ("%.5g" % v)
with open(ROOT / "stars.csv", "w", encoding="utf-8") as o:
    o.write("x,y,z,vx,vy,vz,absmag,ci,hip,name,assumed\n")
    for r, c in zip(d.itertuples(), ci):
        o.write(
            ",".join(
                [
                    g(r.x),
                    g(r.y),
                    g(r.z),
                    str(round(r.vx * 1e7)),
                    str(round(r.vy * 1e7)),
                    str(round(r.vz * 1e7)),
                    "%.2f" % r.absmag,
                    "%.2f" % c,
                    "" if r.hip != r.hip else str(int(r.hip)),
                    nm(r).replace(",", ""),
                    "1" if r.est else "",
                ]
            )
            + "\n"
        )
hips = set(d.hip.dropna().astype(int))
print("missing members", [h for h in used if h not in hips])
print("members w/o distance", d[(d.est == 1) & d.hip.isin(used)][["hip", "mag", "con"]].values.tolist())
out = []
for c in cons:
    ls = [[h for h in l if isinstance(h, int)] for l in c["lines"]]
    out.append(
        dict(
            id=c["id"].split()[-1],
            name=c["common_name"].get("native") or c["common_name"]["english"],
            en=c["common_name"]["english"],
            lines=ls,
        )
    )
out.sort(key=lambda c: c["name"])
open(ROOT / "constellations.json", "w", encoding="utf-8").write(
    "[\n" + ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in out) + "\n]\n"
)
print(
    len(d),
    "rows",
    int(d.est.sum()),
    "assumed; measured excl Sun",
    int((d.est == 0).sum()) - 1,
    "eye visible",
    int((d.mag <= 6.5).sum()),
)
