"""Pack the page, fonts and data into one HTML file that opens with a double-click.

python3 tools/build_single_file.py        writes "Far Out.html" in this folder
"""

import base64
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "Far Out.html"
read = lambda name: (root / name).read_text(encoding="utf-8")

DATA = ("places.json", "cities.csv", "constellations.json", "stars.csv", "galaxies.csv", "deep.csv", "clusters.csv")
CODE = ("far.js", "planets.js", "sky.js")
IMAGE = "oldest-light.png"
html = read("index.html")
ios = "--ios" in sys.argv[2:]
# An offline file is self-contained. Installation is only offered over HTTPS.
html = re.sub(r"    <!-- app:head -->.*?<!-- /app:head -->\n", "", html, flags=re.S)


def font(match):
    data = base64.b64encode((root / match.group(1)).read_bytes()).decode()
    return f"url(data:font/woff2;base64,{data})"


html, fonts = re.subn(r'url\("?(fonts/[\w.-]+)"?\)', font, html)
data = "".join(f'<script type="text/plain" id="file-{name}">\n{read(name)}</script>\n' for name in DATA)
picture = base64.b64encode((root / IMAGE).read_bytes()).decode()
data += f'<script type="text/plain" id="file-{IMAGE}">data:image/png;base64,{picture}</script>\n'
for path in sorted((root / "planets").glob("*.jpg")):
    picture = base64.b64encode(path.read_bytes()).decode()
    data += f'<script type="text/plain" id="file-{path.stem}">data:image/jpeg;base64,{picture}</script>\n'
tag = "\n    ".join(f'<script src="{name}"></script>' for name in CODE)
if fonts != 2 or html.count(tag) != 1:
    sys.exit("index.html has changed: could not find the two fonts and the script tags")
if "</script" in "".join(map(read, CODE + DATA)):
    sys.exit("a file contains a closing script tag and cannot be packed")
def script(name):
    code = read(name)
    if ios and name == "sky.js":
        slot = "/* bundled device controls */"
        if code.count(slot) != 1:
            raise SystemExit("Missing device controls slot")
        code = code.replace(slot, read("ios/device.js"))
    return f"<script>\n{code}</script>\n"


if ios:
    html = html.replace("width=device-width,initial-scale=1", "width=device-width,initial-scale=1,viewport-fit=cover")
    html = html.replace(tag, read("ios/controls.html") + "\n" + tag)
html = html.replace(tag, data + "".join(script(name) for name in CODE))
out.write_text(html, encoding="utf-8")
print(f"wrote {out} ({out.stat().st_size / 1e6:.1f} MB)")
