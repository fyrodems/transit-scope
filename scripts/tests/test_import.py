import datetime as dt
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import zipfile


def module(name):
    path = Path(__file__).resolve().parents[1] / (name + ".py")
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


class ImportTests(unittest.TestCase):
    def test_current_service_rejects_future_schedule(self):
        check = module("fetch-city-gtfs").current_service
        def fixture(day, kind):
            data = io.BytesIO()
            with zipfile.ZipFile(data, "w") as archive:
                archive.writestr("calendar_dates.txt", f"service_id,date,exception_type\nsvc,{day},{kind}\n")
            return data.getvalue()
        today = dt.date(2026, 12, 29)
        self.assertTrue(check(fixture("20261229", "1"), today))
        self.assertFalse(check(fixture("20270109", "1"), today))
        self.assertFalse(check(fixture("20261229", "2"), today))

    def test_legacy_stops(self):
        normalize = module("import-legacy-stops").normalize
        row = dict(zespol="1001", slupek="01", nazwa_zespolu="Test", szer_geo="52.23", dlug_geo="21.01")
        result = normalize({"result": [{"values": [{"key": k, "value": v} for k, v in row.items()]}]})
        self.assertEqual(result, [{"id": "1001:01", "name": "Test", "position": [21.01, 52.23]}])
        with self.assertRaises(ValueError):
            normalize({"result": "unauthorized"})

    def test_gtfs_uses_source_shapes_and_stops(self):
        importer = module("import-gtfs")
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            with zipfile.ZipFile(root / "test.zip", "w") as archive:
                files = {
                    "agency.txt": "agency_timezone\nEurope/Warsaw\n",
                    "stops.txt": "stop_id,stop_name,stop_lat,stop_lon\ns1,Test stop,52.23,21.01\n",
                    "routes.txt": "route_id,route_short_name,route_long_name,route_type\nr1,TEST,Test route,3\n",
                    "trips.txt": "trip_id,route_id,shape_id,service_id,direction_id,trip_headsign\nt1,r1,p1,svc,0,Terminal\n",
                    "stop_times.txt": "trip_id,stop_id,stop_sequence,departure_time\nt1,s1,1,25:10:00\n",
                    "shapes.txt": "shape_id,shape_pt_sequence,shape_pt_lat,shape_pt_lon\np1,2,52.24,21.02\np1,1,52.23,21.01\n",
                    "calendar.txt": "service_id,start_date,end_date,monday,tuesday,wednesday,thursday,friday,saturday,sunday\nsvc,20261229,20270129,1,1,1,1,1,1,1\n",
                    "calendar_dates.txt": "service_id,date,exception_type\nsvc,20261230,2\n",
                    "feed_info.txt": "feed_publisher_name,feed_version\nMikołaj Kuranowski,2026-12-29 00:15:13\n",
                    "attributions.txt": "organization_name\nZarząd Transportu Miejskiego w Warszawie\nMikołaj Kuranowski\nOpenStreetMap contributors ODbL\n",
                }
                for name, content in files.items():
                    archive.writestr(name, content)
            importer.import_gtfs(root / "test.zip", root / "out", "https://example.test", ["Fixture"])
            network = json.loads((root / "out/network.json").read_text())
            route = network["data"]["routes"][0]
            detail = json.loads((root / f"out/routes/{route['id']}.json").read_text())
            self.assertEqual(detail["stopIds"], ["s1"])
            self.assertEqual(network["data"]["stops"][0]["modes"], ["bus"])
            schedule = json.loads((root / f"out/timetables/{route['id']}.json").read_text())
            pattern = schedule["patterns"][0]
            self.assertIn("2026-12-29", pattern["dates"])
            self.assertNotIn("2026-12-30", pattern["dates"])
            self.assertEqual(pattern["departures"], [[90600]])
            self.assertEqual(detail["shapes"], [[[21.01,52.23],[21.02,52.24]]])
            importer.import_gtfs(root / "test.zip", root / "licensed", "https://mkuran.pl/gtfs/warsaw.zip", ["Fixture"], True, dt.datetime(2026,12,29,tzinfo=dt.timezone.utc))
            licensed = json.loads((root / "licensed/network.json").read_text())["data"]
            self.assertEqual(licensed["sourceCreatedAt"], "2026-12-28T23:15:13Z")
            self.assertEqual(licensed["busGeometryDownload"], "/transport/bus-shapes.zip")
            with zipfile.ZipFile(root / "licensed/bus-shapes.zip") as archive:
                self.assertIn("ODbL", archive.read("LICENSE.txt").decode())
                self.assertEqual(json.loads(archive.read("bus-shapes.json"))[0]["shapes"], detail["shapes"])
            with self.assertRaises(ValueError):
                importer.import_gtfs(root / "test.zip", root / "invalid", "https://example.test", ["Fixture"], True)


if __name__ == "__main__":
    unittest.main()
