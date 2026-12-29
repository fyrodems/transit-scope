"""Download official city GTFS archives at build time; a failed source never invents geometry."""
import concurrent.futures
import csv
import io
import zipfile
import datetime as dt
import re
from zoneinfo import ZoneInfo
import json
from pathlib import Path
import tempfile
import urllib.request
from importlib import import_module

import_gtfs = import_module("import-gtfs").import_gtfs
cities = json.loads(Path("src/transport/cities.json").read_text())
root = Path("dist/transport")

GZM_MIRROR = "https://github.com/TransportGZM-GTFS-mirror/TransportGZM-GTFS-extended-ver/releases/latest/download/TransportGZM-GTFS.zip"

def download(url, timeout=90):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "TransitScope (github.com/fyrodems/transit-scope)"}), timeout=timeout) as res:
        data = res.read(150_000_001)
        if len(data) > 150_000_000:
            raise ValueError("Oversized source")
        return data

def current_service(data, day=None):
    """Check service for today, rather than choosing an archive by version alone."""
    day = day or dt.datetime.now(ZoneInfo("Europe/Warsaw")).date()
    stamp = day.strftime("%Y%m%d")
    weekday = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")[day.weekday()]
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        def rows(name):
            if name in archive.namelist():
                with archive.open(name) as stream:
                    yield from csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig"))
        active = {r["service_id"] for r in rows("calendar.txt")
                  if r["start_date"] <= stamp <= r["end_date"] and r.get(weekday) == "1"}
        for r in rows("calendar_dates.txt"):
            if r["date"] == stamp:
                if r["exception_type"] == "1":
                    active.add(r["service_id"])
                elif r["exception_type"] == "2":
                    active.discard(r["service_id"])
        return bool(active)

def city_import(item):
    key, city = item
    if not city["feeds"]:
        return
    out = root / key
    networks = []
    for feed in city["feeds"]:
        try:
            url = feed["static"]
            archive_data = None
            attribution = [city["attribution"]]
            if key == "gzm":
                try:
                    items = json.loads(download(url, timeout=20))["result"]["resources"]
                    url = max((x for x in items if x["url"].lower().endswith(".zip")), key=lambda x: x["name"])["url"]
                    if not url.startswith("https://otwartedane.metropoliagzm.pl/"):
                        raise ValueError("Unexpected CKAN host")
                    archive_data = download(url, timeout=40)
                    if not current_service(archive_data):
                        raise ValueError("Official ZIP has no active service today")
                except Exception as exc:
                    print(f"::warning::GZM official static endpoint unavailable: {exc}; using attributed GTFS mirror", flush=True)
                    url = GZM_MIRROR
                    archive_data = download(url)
                    if not current_service(archive_data):
                        print("::warning::GZM mirror has no active service today; network will be marked stale", flush=True)
                    attribution.append("TransportGZM-GTFS-mirror (official ZTM archive mirror)")
            if key == "poznan":
                try:
                    page = download("https://www.ztm.poznan.pl/otwarte-dane/gtfsfiles/").decode()
                    today = dt.datetime.now(ZoneInfo("Europe/Warsaw")).strftime("%Y%m%d")
                    dates = set(re.findall(r"(\d{8})_(\d{8})\.zip", page))
                    candidates = sorted((a, b) for a, b in dates if a <= today <= b)
                    if candidates:
                        a, b = candidates[-1]
                        url += f"?file={a}_{b}.zip"
                except Exception as exc:
                    print(f"::warning::Poznań schedule index unavailable: {exc}")
            with tempfile.NamedTemporaryFile() as archive:
                archive.write(archive_data if archive_data is not None else download(url))
                archive.flush()
                import_gtfs(archive.name, out, url, attribution, namespace=feed["id"] + ":", source_terms=city["terms"])
                networks.append(json.loads((out / "network.json").read_text()))
        except Exception as exc:
            print(f"::warning::{key}/{feed['id']} GTFS import failed: {exc}", flush=True)
    if networks:
        result = networks[0]
        data = result["data"]
        if data["source"] != GZM_MIRROR:
            data["source"] = city["source"]
        for n in networks[1:]:
            data["stops"].extend(n["data"]["stops"])
            data["routes"].extend(n["data"]["routes"])
            data["validFrom"] = max(data["validFrom"], n["data"]["validFrom"]) if data["validFrom"] and n["data"]["validFrom"] else None
            data["validUntil"] = min(data["validUntil"], n["data"]["validUntil"]) if data["validUntil"] and n["data"]["validUntil"] else None
            if n["status"] != "available":
                result["status"] = "stale"
        if len(networks) != len(city["feeds"]):
            result["status"] = "stale"
        (out / "network.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    elif key == "krakow":
        raise RuntimeError("Default city's static network not available")

if __name__ == "__main__":
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        list(executor.map(city_import, cities.items()))
