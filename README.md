# Far Out

*Literally.*

A 3D map of the universe that you can fly through and play as an instrument. It holds 109,400 real stars, 5,053 star clusters and 159,760 galaxies and quasars, and it goes all the way out to the oldest light there is. Starlight is old by the time it reaches us, and its age sets the rhythm you hear. It runs in a web browser, with no installation and no account.

![The night sky over Newport, Rhode Island, with Orion's stars lighting up as they play](screenshot.png)

## What it does

- Opens on the sky at 9 pm tonight, wherever you are. It starts with a city in your time zone. You can switch to your exact location or pick from about 37,000 cities.
- Plays a note for any star you click. Big stars play low, small stars play high.
- Plays constellations. All the stars flash at once, and each note sounds when that light would reach you. Move, and the rhythm changes.
- Flies to any star, or around a constellation to see its real shape.
- Runs 100,000 years into the past or future.
- Shows how far light from any year has travelled.
- Goes all the way out, in one continuous flight of about three minutes: the nearest stars, the Milky Way, Andromeda, the Virgo Cluster, the web of galaxies, and the oldest light. At most stops you can send a flash of light from home and hear each thing as the light would reach it.
- Counts back through time as you go out: the heading is the year, or the age, of the light arriving tonight from that far away, with what was happening on Earth when it left.

## Run it

**On the web:** turn on GitHub Pages (Settings, Pages, deploy from the `main` branch, root folder). The page then runs at `https://YOUR-NAME.github.io/YOUR-REPOSITORY/`.

**On your computer:** browsers block data files opened by double-click, so start a small server in this folder and open http://localhost:8000:

    python3 -m http.server 8000

**As one file that opens with a double-click:**

    python3 tools/build_single_file.py

It needs a browser with WebGL 2, which current versions of Chrome, Edge, Firefox and Safari have.

## Controls

| Action | How |
| --- | --- |
| Look around | Drag, or the arrow keys |
| Zoom (on the ground) or fly (in space) | Scroll, or pinch. Zoom all the way out and keep going to leave Earth |
| Fly forward or back | W or S |
| Go any distance from home | The slider under "All the way out". With it selected, arrow keys move it, and Page Up and Page Down go one stop |
| Hear a star or galaxy | Click or tap it |
| Stop a flight or the tour | Escape, or the button on the screen |
| Stop the music | Escape, or "Stop the music" on the screen |

## Things to change

These are in `sky.js`, except `STOPS`, which is in `far.js`.

- `HOME`: where the page opens for viewers in US Eastern time, or when the time zone is unknown. Viewers in other time zones start in their zone's largest city.
- `SC`: the musical scale. `[0, 2, 4, 7, 9]` is major pentatonic. `[0, 3, 5, 7, 10]` is minor.
- `secs = 8` in `pulse`: how many seconds a constellation takes to play.
- `STOPS`: the stops on the way out, with how far away to stand and which way to look from. The captions are in `TEXT` in `sky.js`.

## How accurate it is

- **Measured:** positions, distances, motions, brightness and color, from the HYG catalog. Distances past about 1,000 light-years are uncertain. Another 207 stars have no reliable distance, so they sit at 3,262 light-years in the correct direction.
- **Estimated:** star size and temperature, worked out from color and brightness. Time travel moves each star in a straight line at its present speed.
- **Drawn:** the sea, the land and the Milky Way's glow. The Moon, planets and twilight are left out.
- **Checked:** the tests compare star positions with [PyEphem](https://rhodesmill.org/pyephem/). They agree to about 0.01 degrees. They compare galaxy distances and light travel times with [Astropy](https://www.astropy.org). They agree to about 0.02 percent.

Past the stars:

- **Measured:** the direction of every cluster, galaxy and quasar. The distance too, though how well varies: within about 10 percent for most of the nearest galaxies, and from redshift farther out, which smears dense clusters toward or away from us. Within a galaxy group, each member's depth is given a random spread like the group's width, because it is not measured. Size, tilt and type are real where a catalog has them.
- **A sample:** the galaxies past about 1.2 billion light-years are two thin slices and a light scattering from the Sloan survey. Sharp edges are where the sample stops.
- **Estimated:** the light travel times, worked out with the Planck satellite's 2018 results. Distances are where things are now, not where they were when the light left.
- **Stand-in:** open clusters have no brightness in their catalog, so the number of stars found in each sets how bright it is drawn.
- **Drawn:** the pictures of galaxies up close, the stars in globular clusters, and the Milky Way seen from outside, whose arms follow Reid and others (2019) on our side and are a guess on the far side. In the wide views, color shows crowding (gold is crowded, blue is lonely) and galaxies near one flat slice through home are drawn brighter.
- **Changed for the ear:** the hum of the oldest light keeps the spacing and strength of the first seven peaks Planck measured, raised about 50 octaves. The notes for galaxies are a choice; galaxies make no sound.
- **What was happening on Earth:** dates are from the Smithsonian's Human Origins pages (stone tools 2.6 million years ago, our species 300,000) and from Wikipedia's pages on the geologic periods, dinosaurs, whales, the last ice age and the Great Pyramid. `THEN` in `far.js` lists them.

## Privacy

The page collects nothing and contacts no other site. A birth year typed into it stays in the browser. So does a chosen place, which the browser remembers for next time. "Use my exact location" asks permission first, and the position is rounded to a hundredth of a degree (about a kilometer).

## Files

- `index.html`, `sky.js`, `far.js`: the page and the program, in plain JavaScript with no libraries. `far.js` draws everything past the stars.
- `stars.csv`: 109,608 rows: position in parsecs, motion in ten-millionths of a parsec per year, absolute magnitude, B−V color, Hipparcos number, name, and a 1 if the distance is assumed
- `galaxies.csv`: 43,763 galaxies: direction, distance in megaparsecs, absolute infrared magnitude, type, radius in kiloparsecs, tilt, angle, name, and a second name
- `deep.csv`: 115,997 farther galaxies and quasars: direction, redshift, a 1 for a quasar, name
- `clusters.csv`: 5,053 star clusters: position in kiloparsecs, absolute magnitude, g for globular or o for open, names
- `oldest-light.png`: the cosmic microwave background, turned to the sky's axes
- `cities.csv`, `places.json`: the city list, and the starting city for each time zone
- `constellations.json`: which stars each constellation joins, by Hipparcos number
- `tools/`: rebuilds the data files and packs the single-file version
- `tests/`: automated checks

## Credits and licenses

- Code: [MIT](LICENSE). It was written by Claude, Anthropic's AI model, at the repository owner's request.
- `stars.csv` is adapted from the [HYG Database](https://github.com/astronexus/HYG-Database) 4.1 by David Nash, and `constellations.json` from [Stellarium](https://github.com/Stellarium/stellarium)'s modern sky culture. Both sources are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and so are these two files. Changes: columns were selected and rounded, unusable distances were replaced as described above, and star names were combined into one column.
- `cities.csv` and `places.json` are adapted from [GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: places were selected by population, and coordinates were rounded.
- `galaxies.csv` combines the Updated Nearby Galaxy Catalog (Karachentsev and others 2013), galaxy groups (Tully 2015), Cosmicflows-4 (Tully and others 2023) and the 2MASS Redshift Survey (Huchra and others 2012) with names, sizes and angles from [OpenNGC](https://github.com/mattiaverga/OpenNGC) by Mattia Verga, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and so is this file. Changes: entries were matched and merged, distances were combined as described in `tools/prepare_galaxies.py`, and missing sizes were filled in from brightness.
- `deep.csv` is a sample of the [Sloan Digital Sky Survey](https://www.sdss.org) Data Release 18 and the Million Quasars catalog, version 8 (Flesch 2023), plus MoM-z14 (Naidu and others 2026).
- `clusters.csv` is adapted from Harris (1997) for globular clusters and Hunt and Reffert (2023) for open ones, with Messier numbers from OpenNGC.
- `oldest-light.png` is the nine-year WMAP internal linear combination map, from the NASA / WMAP Science Team by way of [LAMBDA](https://lambda.gsfc.nasa.gov).
- The Milky Way's arms follow Reid and others (2019, ApJ 885, 131). The expansion of space follows the Planck Collaboration (2018 results VI), and the sound of the oldest light uses the peaks in 2018 results I.
- Several of these catalogs were read through [VizieR](https://vizier.cds.unistra.fr), CDS, Strasbourg, France.
- Jost typeface: [SIL Open Font License](fonts/OFL.txt).
