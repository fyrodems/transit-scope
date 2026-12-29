"""Normalize a verified GTFS ZIP into static assets, without network or secrets.

Run only after documenting source terms, attribution and successful sampling.
The archive must be the complete licensed source; no inferred shapes.
"""
import argparse
import collections
import csv
import datetime as dt
import hashlib
import io
import json
from pathlib import Path
import zipfile
from zoneinfo import ZoneInfo
from timetable import seconds, service_dates, frequency_windows, route_timetable


def import_gtfs(archive, output, source, attribution, approved_warsaw_community=False, retrieved_at=None, namespace="", source_terms=None):
    retrieved_at = retrieved_at or dt.datetime.now(dt.timezone.utc)
    if approved_warsaw_community and source != "https://mkuran.pl/gtfs/warsaw.zip":
        raise ValueError("Unexpected community source")
    with zipfile.ZipFile(archive) as z:
        def rows(name, optional=False):
            if name not in z.namelist():
                if optional:
                    return
                raise ValueError(f"Missing GTFS file: {name}")
            info = z.getinfo(name)
            if info.file_size > 600_000_000:
                raise ValueError(f"Oversized GTFS member: {name}")
            with z.open(name) as handle:
                yield from csv.DictReader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""))

        agencies = list(rows("agency.txt"))
        if not agencies or any(a["agency_timezone"] != "Europe/Warsaw" for a in agencies):
            raise ValueError("Unexpected agency timezone")
        attribution_rows = list(rows("attributions.txt", True))
        extra = [r["organization_name"] for r in attribution_rows if r.get("organization_name")]
        feed_info = next(rows("feed_info.txt", True), {})
        version = feed_info.get("feed_version")
        created_at = None
        if version:
            try:
                source_time = dt.datetime.fromisoformat(version)
                if source_time.tzinfo is None:
                    source_time = source_time.replace(tzinfo=ZoneInfo("Europe/Warsaw"))
                created_at = source_time.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")
            except ValueError:
                pass
        if approved_warsaw_community:
            if not all(any(name.lower() in item.lower() for item in extra) for name in ("Zarząd Transportu Miejskiego", "Mikołaj Kuranowski", "OpenStreetMap", "ODbL")):
                raise ValueError("Expected publisher attributions missing")
            if not created_at or "Kuranowski" not in feed_info.get("feed_publisher_name", ""):
                raise ValueError("Missing or unexpected feed metadata")
        attributions = list(dict.fromkeys(attribution + extra))
        if not attributions:
            raise ValueError("Attribution required")
        def position(row, lon, lat):
            point = [round(float(row[lon]), 6), round(float(row[lat]), 6)]
            if not ((20 < point[0] < 23 and 51 < point[1] < 54) if not namespace else (13 < point[0] < 25 and 48 < point[1] < 56)):
                raise ValueError("Unexpected coordinates in transport feed")
            return point
        stops = {r["stop_id"]: {"id": r["stop_id"], "name": r["stop_name"], "position": position(r, "stop_lon", "stop_lat")}
                 for r in rows("stops.txt") if r.get("stop_lat") and r.get("stop_lon")}
        modes = {"0": "tram", "1": "metro", "2": "rail", "3": "bus"}
        def route_mode(raw):
            if raw in modes:
                return modes[raw]
            code = int(raw)
            if 700 <= code < 800 or 200 <= code < 300:
                return "bus"
            if 900 <= code < 1000:
                return "tram"
            if 100 <= code < 200:
                return "rail"
            if 400 <= code < 500 or code == 500 or code == 600:
                return "metro"
            return "other"
        routes = {r["route_id"]: {"id": hashlib.sha256((namespace + r["route_id"]).encode()).hexdigest()[:24],
                                "line": r.get("route_short_name") or r["route_id"],
                                "name": r.get("route_long_name") or r.get("route_short_name") or r["route_id"],
                                "mode": route_mode(r["route_type"])} for r in rows("routes.txt")}
        trips = {}
        trip_rows = collections.defaultdict(list)
        events = collections.defaultdict(list)
        shapes_by_route = collections.defaultdict(set)
        for r in rows("trips.txt"):
            route_id = r["route_id"]
            if route_id not in routes:
                raise ValueError("Unknown route in trips")
            trips[r["trip_id"]] = route_id
            trip_rows[route_id].append((r["trip_id"], r))
            if r.get("shape_id"):
                shapes_by_route[route_id].add(r["shape_id"])
        stop_ids = collections.defaultdict(set)
        for r in rows("stop_times.txt"):
            if r["trip_id"] not in trips or r["stop_id"] not in stops:
                raise ValueError("Unknown trip or stop in stop_times")
            stop_ids[trips[r["trip_id"]]].add(r["stop_id"])
            if r.get("stop_sequence"):
                departure = r.get("departure_time") or r.get("arrival_time")
                events[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], seconds(departure) if departure else None, r.get("pickup_type") != "1"))
        shapes = collections.defaultdict(list)
        for r in rows("shapes.txt", optional=bool(namespace)):
            shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), position(r, "shape_pt_lon", "shape_pt_lat")))
        if (not shapes and not namespace) or not routes or not stops or not trips:
            raise ValueError("Incomplete GTFS network")
        dates = []
        for r in rows("calendar.txt", True):
            dates.extend([r["start_date"], r["end_date"]])
        dates.extend(r["date"] for r in rows("calendar_dates.txt", True) if r["exception_type"] == "1")
        if not dates:
            raise ValueError("Service dates missing")
        valid_from, valid_until = (dt.datetime.strptime(d, "%Y%m%d").date().isoformat() for d in (min(dates), max(dates)))
        stop_modes = collections.defaultdict(set)
        for route_id, ids in stop_ids.items():
            for stop_id in ids:
                stop_modes[stop_id].add(routes[route_id]["mode"])
        for stop_id, stop in stops.items():
            stop["modes"] = sorted(stop_modes[stop_id])
        day = retrieved_at.astimezone(ZoneInfo("Europe/Warsaw")).date()
        active_dates = service_dates(rows, (day - dt.timedelta(days=1), day + dt.timedelta(days=45)) if namespace else None)
        if namespace:
            valid_from, valid_until = max(valid_from, (day - dt.timedelta(days=1)).isoformat()), min(valid_until, (day + dt.timedelta(days=45)).isoformat())
            if valid_from > valid_until:
                # The network remains usable for geometry, but the timetable is outside the importer horizon.
                valid_from, valid_until = None, None
        windows = frequency_windows(rows)
        route_output = {}
        for route_id, route in routes.items():
            shape_ids = shapes_by_route[route_id]
            if not namespace and any(s not in shapes for s in shape_ids):
                raise ValueError("Unknown geometry referenced by trip")
            route_output[route["id"]] = {**route, "stopIds": sorted(stop_ids[route_id]),
                "shapes": [[p for _, p in sorted(shapes[s])] for s in sorted(shape_ids) if s in shapes and len(shapes[s]) > 1]}
        if not namespace and not any(r["shapes"] for r in route_output.values()):
            raise ValueError("No usable route geometry")
        today = retrieved_at.astimezone(ZoneInfo("Europe/Warsaw")).date().isoformat()
        network = {"status": "available" if valid_from and valid_until and valid_from <= today <= valid_until else "stale", "data": {
            "source": source, "attribution": attributions, "retrievedAt": retrieved_at.isoformat().replace("+00:00", "Z"), "sourceCreatedAt": created_at,
            "feedVersion": version,
            "validFrom": valid_from, "validUntil": valid_until, "stops": list(stops.values()),
            "routes": sorted(routes.values(), key=lambda r: (r["mode"], r["line"]))}}
        if approved_warsaw_community:
            if network["status"] != "available":
                raise ValueError("GTFS service dates not current")
            network["data"]["sourceTerms"] = "https://www.ztm.waw.pl/pliki-do-pobrania/dane-rozkladowe/"
            network["data"]["geometryLicense"] = "https://opendatacommons.org/licenses/odbl/1-0/"
            network["data"]["busGeometryDownload"] = "/transport/bus-shapes.zip"
        if namespace:
            network["data"]["sourceTerms"] = source_terms
            for stop in network["data"]["stops"]:
                stop["id"] = namespace + stop["id"]
            for detail in route_output.values():
                detail["stopIds"] = [namespace + sid for sid in detail["stopIds"]]
        output = Path(output)
        (output / "routes").mkdir(parents=True, exist_ok=True)
        (output / "timetables").mkdir(parents=True, exist_ok=True)
        for route_id, route in routes.items():
            timetable = route_timetable(trip_rows[route_id], events, windows, active_dates)
            if namespace:
                for pattern in timetable["patterns"]:
                    pattern["stopIds"] = [namespace + sid for sid in pattern["stopIds"]]
            (output / "timetables" / f"{route['id']}.json").write_text(json.dumps(timetable, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        for route_id, data in route_output.items():
            (output / "routes" / f"{route_id}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        (output / "network.json").write_text(json.dumps(network, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        if approved_warsaw_community:
            # Release the normalized OSM-derived bus geometry in machine-readable form,
            # without assigning ODbL to the separate ZTM timetable/stop database.
            licensed = [{"id": r["id"], "shapes": r["shapes"]} for r in route_output.values() if r["mode"] == "bus" and r["shapes"]]
            notice = ("Bus geometry: © OpenStreetMap contributors, ODbL 1.0\n"
                      "License: https://opendatacommons.org/licenses/odbl/1-0/\n"
                      "Attribution: https://www.openstreetmap.org/copyright\n"
                      f"Source: {source} (GTFS by Mikołaj Kuranowski, data by ZTM Warszawa)\n"
                      f"Feed version: {version}\nRetrieved: {network['data']['retrievedAt']}\n"
                      "TransitScope normalized/re-rounded the coordinates and grouped shapes by hashed source route ID.\n"
                      "This archive contains bus geometries, not the complete ZTM timetable database.\n")
            with zipfile.ZipFile(output / "bus-shapes.zip", "w", compression=zipfile.ZIP_DEFLATED) as derived:
                derived.writestr("LICENSE.txt", notice)
                derived.writestr("bus-shapes.json", json.dumps(licensed, separators=(",", ":")))
            print(f"Source version: {version}; normalized ODbL bus geometries: {len(licensed)}")
        if namespace:
            (output / ("lookup-" + namespace.rstrip(":") + ".json")).write_text(json.dumps({"routes": {rid: [row["line"], row["mode"], row["id"]] for rid, row in routes.items()}, "trips": trips}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"Imported {len(stops)} stops, {len(routes)} routes, {len(shapes)} shapes; service {valid_from}–{valid_until}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    parser.add_argument("--source", required=True, help="Verified public source URL")
    parser.add_argument("--attribution", action="append", required=True)
    parser.add_argument("--output", default="dist/transport")
    parser.add_argument("--approved-warsaw-community", action="store_true")
    args = parser.parse_args()
    if not args.source.startswith("https://"):
        parser.error("HTTPS source required")
    import_gtfs(args.archive, args.output, args.source, args.attribution, args.approved_warsaw_community)
