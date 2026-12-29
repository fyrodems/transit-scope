"""Download official Warsaw stop coordinates once per deployment; no keys in logs."""
import datetime as dt
import json
import os
from pathlib import Path
import time
import urllib.parse
import urllib.request

SOURCE = "https://api.um.warszawa.pl"
RESOURCE = "ab75c33d-3a26-4342-b36a-6e5fef0a3ac3"


def normalize(data):
    rows = data.get("result")
    if not isinstance(rows, list) or not rows:
        raise ValueError("Invalid stop response")
    stops = {}
    for row in rows:
        try:
            values = {v["key"]: v["value"] for v in row["values"]}
            lon, lat = float(values["dlug_geo"]), float(values["szer_geo"])
            name = values["nazwa_zespolu"]
            ident = f'{values["zespol"]}:{values["slupek"]}'
            if 20.4 < lon < 21.8 and 51.8 < lat < 53 and name:
                stops[ident] = {"id": ident, "name": name, "position": [lon, lat]}
        except (KeyError, TypeError, ValueError):
            continue
    if not stops:
        raise ValueError("No valid stop coordinates")
    return list(stops.values())


def main():
    key = os.environ.get("WARSAW_API_KEY")
    if not key:
        raise SystemExit("Missing Warsaw API secret")
    url = SOURCE + "/api/action/dbstore_get/?" + urllib.parse.urlencode({"id": RESOURCE, "apikey": key})
    for attempt in range(3):
        try:
            # Never log exception strings: a URL may include the credential.
            with urllib.request.urlopen(url, timeout=20) as response:
                data = json.loads(response.read(15_000_001))
            stops = normalize(data)
            break
        except Exception as error:
            reason = getattr(error, "reason", error)
            print(f"Official stop feed unavailable ({type(error).__name__}/{type(reason).__name__}, errno={getattr(reason, 'errno', None)}, HTTP={getattr(error, 'code', None)})")
            if attempt == 2 or getattr(error, "code", 0) in (401, 403, 429) or isinstance(error, ValueError):
                return 1
            time.sleep(8)
    retrieved = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    output = Path("dist/transport/network.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({"status": "available", "data": {
        "source": SOURCE, "attribution": ["Miasto Stołeczne Warszawa"], "retrievedAt": retrieved,
        "validFrom": None, "validUntil": None, "stops": stops, "routes": [],
    }}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Verified official stop response at {retrieved}: {len(stops)} stops; no route geometry")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
