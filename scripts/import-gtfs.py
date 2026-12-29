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


def import_gtfs(archive, output, source, attribution):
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
        extra = [r["organization_name"] for r in rows("attributions.txt", True) if r.get("organization_name")]
        attributions = list(dict.fromkeys(attribution + extra))
        if not attributions:
            raise ValueError("Attribution required")
        def position(row, lon, lat):
            point = [round(float(row[lon]), 6), round(float(row[lat]), 6)]
            if not (20 < point[0] < 23 and 51 < point[1] < 54):
                raise ValueError("Unexpected coordinates in Warsaw feed")
            return point
        stops = {r["stop_id"]: {"id": r["stop_id"], "name": r["stop_name"], "position": position(r, "stop_lon", "stop_lat")}
                 for r in rows("stops.txt") if r.get("stop_lat") and r.get("stop_lon")}
        modes = {"0": "tram", "1": "metro", "2": "rail", "3": "bus"}
        routes = {r["route_id"]: {"id": hashlib.sha256(r["route_id"].encode()).hexdigest()[:24],
                                "line": r.get("route_short_name") or r["route_id"],
                                "name": r.get("route_long_name") or r.get("route_short_name") or r["route_id"],
                                "mode": modes.get(r["route_type"], "other")} for r in rows("routes.txt")}
        trips = {}
        shapes_by_route = collections.defaultdict(set)
        for r in rows("trips.txt"):
            route_id = r["route_id"]
            if route_id not in routes:
                raise ValueError("Unknown route in trips")
            trips[r["trip_id"]] = route_id
            if r.get("shape_id"):
                shapes_by_route[route_id].add(r["shape_id"])
        stop_ids = collections.defaultdict(set)
        for r in rows("stop_times.txt"):
            if r["trip_id"] not in trips or r["stop_id"] not in stops:
                raise ValueError("Unknown trip or stop in stop_times")
            stop_ids[trips[r["trip_id"]]].add(r["stop_id"])
        shapes = collections.defaultdict(list)
        for r in rows("shapes.txt"):
            shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), position(r, "shape_pt_lon", "shape_pt_lat")))
        if not shapes or not routes or not stops or not trips:
            raise ValueError("Incomplete GTFS network")
        dates = []
        for r in rows("calendar.txt", True):
            dates.extend([r["start_date"], r["end_date"]])
        dates.extend(r["date"] for r in rows("calendar_dates.txt", True) if r["exception_type"] == "1")
        if not dates:
            raise ValueError("Service dates missing")
        valid_from, valid_until = (dt.datetime.strptime(d, "%Y%m%d").date().isoformat() for d in (min(dates), max(dates)))
        route_output = {}
        for route_id, route in routes.items():
            shape_ids = shapes_by_route[route_id]
            if any(s not in shapes for s in shape_ids):
                raise ValueError("Unknown geometry referenced by trip")
            route_output[route["id"]] = {**route, "stopIds": sorted(stop_ids[route_id]),
                "shapes": [[p for _, p in sorted(shapes[s])] for s in sorted(shape_ids) if len(shapes[s]) > 1]}
        if not any(r["shapes"] for r in route_output.values()):
            raise ValueError("No usable route geometry")
        now = dt.datetime.now(dt.timezone.utc)
        today = now.date().isoformat()
        network = {"status": "available" if valid_from <= today <= valid_until else "stale", "data": {
            "source": source, "attribution": attributions, "retrievedAt": now.isoformat().replace("+00:00", "Z"),
            "validFrom": valid_from, "validUntil": valid_until, "stops": list(stops.values()),
            "routes": sorted(routes.values(), key=lambda r: (r["mode"], r["line"]))}}
        output = Path(output)
        (output / "routes").mkdir(parents=True, exist_ok=True)
        for route_id, data in route_output.items():
            (output / "routes" / f"{route_id}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        (output / "network.json").write_text(json.dumps(network, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"Imported {len(stops)} stops, {len(routes)} routes, {len(shapes)} shapes; service {valid_from}–{valid_until}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    parser.add_argument("--source", required=True, help="Verified public source URL")
    parser.add_argument("--attribution", action="append", required=True)
    parser.add_argument("--output", default="dist/transport")
    args = parser.parse_args()
    if not args.source.startswith("https://"):
        parser.error("HTTPS source required")
    import_gtfs(args.archive, args.output, args.source, args.attribution)
