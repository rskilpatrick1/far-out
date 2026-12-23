"""Rebuild cities.csv and places.json from GeoNames (CC BY 4.0), by way of the geonamescache package.

    pip install geonamescache
    python3 tools/prepare_places.py

cities.csv: places with 15,000 people or more, or 5,000 or more in the United States, largest first.
places.json: the largest city in each time zone, older names for some time zones, and region names.
"""

import json
from pathlib import Path

import geonamescache

ROOT = Path(__file__).resolve().parent.parent
cache = geonamescache.GeonamesCache(min_city_population=5000)

US = {code: state["name"] for code, state in cache.get_us_states().items()}
US["DC"] = "District of Columbia"
CA = dict(
    AB="Alberta", BC="British Columbia", MB="Manitoba", NB="New Brunswick", NL="Newfoundland and Labrador",
    NS="Nova Scotia", ON="Ontario", PE="Prince Edward Island", QC="Quebec", SK="Saskatchewan", YT="Yukon",
    NT="Northwest Territories", NU="Nunavut",
)  # fmt: skip
CA_CODES = {
    "01": "AB", "02": "BC", "03": "MB", "04": "NB", "05": "NL", "07": "NS", "08": "ON", "09": "PE", "10": "QC",
    "11": "SK", "12": "YT", "13": "NT", "14": "NU",
}  # fmt: skip
AU = dict(
    ACT="Australian Capital Territory", NSW="New South Wales", NT="Northern Territory", QLD="Queensland",
    SA="South Australia", TAS="Tasmania", VIC="Victoria", WA="Western Australia",
)  # fmt: skip
AU_CODES = {"01": "ACT", "02": "NSW", "03": "NT", "04": "QLD", "05": "SA", "06": "TAS", "07": "VIC", "08": "WA"}
GB = dict(ENG="England", SCT="Scotland", WLS="Wales", NIR="Northern Ireland")
# names that some browsers still report for renamed time zones
ALIAS = {
    "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Rangoon": "Asia/Yangon",
    "Asia/Saigon": "Asia/Ho_Chi_Minh", "Europe/Kiev": "Europe/Kyiv", "Atlantic/Faeroe": "Atlantic/Faroe",
    "Africa/Asmera": "Africa/Asmara", "America/Godthab": "America/Nuuk",
    "America/Buenos_Aires": "America/Argentina/Buenos_Aires", "America/Catamarca": "America/Argentina/Catamarca",
    "America/Cordoba": "America/Argentina/Cordoba", "America/Jujuy": "America/Argentina/Jujuy",
    "America/Mendoza": "America/Argentina/Mendoza", "America/Indianapolis": "America/Indiana/Indianapolis",
    "America/Louisville": "America/Kentucky/Louisville",
}  # fmt: skip


def region(city):
    code, country = city["admin1code"], city["countrycode"]
    if country == "US":
        return code if code in US else ""
    if country == "CA":
        return CA_CODES.get(code, "")
    if country == "AU":
        return AU_CODES.get(code, "")
    return code if country == "GB" and code in GB else ""


rows, seen, zones = [], set(), {}
for city in sorted(cache.get_cities().values(), key=lambda c: (-c["population"], c["geonameid"])):
    if "(" in city["name"]:  # numbered districts such as "Zürich (Kreis 11)"
        continue
    name = city["name"].replace(",", "")
    row = [name, region(city), city["countrycode"], round(city["latitude"], 2), round(city["longitude"], 2)]
    zones.setdefault(city["timezone"], row)
    if city["population"] < (5000 if city["countrycode"] == "US" else 15000):
        continue
    # two places that would look identical in the list: keep the larger
    if tuple(row[:3]) in seen:
        continue
    seen.add(tuple(row[:3]))
    rows.append(row + [city["timezone"]])

with open(ROOT / "cities.csv", "w", encoding="utf-8") as out:
    out.write("name,region,country,lat,lon,timezone\n")
    out.writelines(",".join(map(str, row)) + "\n" for row in rows)
alias = {old: new for old, new in ALIAS.items() if new in zones}
with open(ROOT / "places.json", "w", encoding="utf-8") as out:
    out.write('{\n"regions":' + json.dumps(dict(US=US, CA=CA, AU=AU, GB=GB), ensure_ascii=False))
    out.write(',\n"alias":' + json.dumps(alias) + ',\n"zones":{\n')
    out.write(",\n".join(f"{json.dumps(z)}:{json.dumps(r, ensure_ascii=False)}" for z, r in sorted(zones.items())))
    out.write("\n}}\n")
print(len(rows), "cities,", len(zones), "time zones; aliases without a match:", set(ALIAS) - set(alias))
