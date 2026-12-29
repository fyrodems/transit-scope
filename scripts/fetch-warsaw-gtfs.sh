#!/usr/bin/env bash
# Approved community feed. An import failure must stop deployment, not replace
# a working production snapshot with an empty map.
set -euo pipefail
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
curl --fail --location --silent --show-error --retry 2 --retry-delay 4 --connect-timeout 20 --max-time 180 --max-filesize 150000000 \
  https://mkuran.pl/gtfs/warsaw.zip -o "$archive"
python3 scripts/import-gtfs.py "$archive" --source https://mkuran.pl/gtfs/warsaw.zip \
  --attribution 'Zarząd Transportu Miejskiego w Warszawie' \
  --attribution 'Mikołaj Kuranowski' \
  --attribution '© OpenStreetMap contributors (ODbL: bus geometry)' \
  --approved-warsaw-community
python3 scripts/verify-gtfs.py dist/transport
