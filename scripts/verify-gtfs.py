"""Validate the actual output of the approved Warsaw archive prior to deploying."""
import json
from pathlib import Path
import sys
import zipfile

root = Path(sys.argv[1])
network = json.loads((root / "network.json").read_text())
data = network["data"]
assert network["status"] == "available", "GTFS not current"
assert data["source"] == "https://mkuran.pl/gtfs/warsaw.zip"
assert data["sourceCreatedAt"] and data["feedVersion"], "Missing source timestamp"
assert len(data["stops"]) > 1000 and len(data["routes"]) > 100, "Unexpectedly small feed"
assert len({s["id"] for s in data["stops"]}) == len(data["stops"])
assert len({r["id"] for r in data["routes"]}) == len(data["routes"])
stops = {s["id"] for s in data["stops"]}
counts = {}
schedules = 0
for summary in data["routes"]:
    detail = json.loads((root / "routes" / f"{summary['id']}.json").read_text())
    assert detail["id"] == summary["id"]
    assert set(detail["stopIds"]).issubset(stops)
    schedule = json.loads((root / "timetables" / f"{summary['id']}.json").read_text())
    for pattern in schedule["patterns"]:
        assert pattern["dates"] and set(pattern["stopIds"]).issubset(stops)
        assert all(len(d) == len(pattern["stopIds"]) for d in pattern["departures"])
        assert all(len(f["offsets"]) == len(pattern["stopIds"]) for f in pattern["frequencies"])
    if schedule["patterns"]:
        schedules += 1
    if detail["shapes"]:
        counts[detail["mode"]] = counts.get(detail["mode"], 0) + 1
        assert all(len(shape) >= 2 for shape in detail["shapes"])
assert schedules > 100, "Missing real timetables"
assert counts.get("bus", 0) > 50 and counts.get("tram", 0) > 5
with zipfile.ZipFile(root / "bus-shapes.zip") as archive:
    assert archive.testzip() is None
    assert "LICENSE.txt" in archive.namelist()
    assert len(json.loads(archive.read("bus-shapes.json"))) == counts["bus"]
for path in root.rglob("*"):
    if path.is_file():
        assert path.stat().st_size <= 25 * 1024 * 1024, f"Worker asset too large: {path.name}"
print(f"Verified current Warsaw GTFS: {len(stops)} stops, {len(data['routes'])} routes; geometry by mode {counts}")
