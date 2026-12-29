"""Compact GTFS service-day timetables (times may exceed 24:00)."""
import collections
import datetime as dt


def seconds(value):
    h, m, s = map(int, value.split(":"))
    if h < 0 or not 0 <= m < 60 or not 0 <= s < 60:
        raise ValueError("Invalid GTFS time")
    return h * 3600 + m * 60 + s


def service_dates(rows, window=None):
    dates = collections.defaultdict(set)
    for row in rows("calendar.txt", True):
        start = dt.datetime.strptime(row["start_date"], "%Y%m%d").date()
        end = dt.datetime.strptime(row["end_date"], "%Y%m%d").date()
        if start > end or (window is None and (end - start).days > 366):
            raise ValueError("Unexpected calendar span")
        if window:
            start, end = max(start, window[0]), min(end, window[1])
        while start <= end:
            if row.get(start.strftime("%A").lower()) == "1":
                dates[row["service_id"]].add(start.isoformat())
            start += dt.timedelta(days=1)
    for row in rows("calendar_dates.txt", True):
        day = dt.datetime.strptime(row["date"], "%Y%m%d").date().isoformat()
        if window and not window[0].isoformat() <= day <= window[1].isoformat():
            continue
        if row["exception_type"] == "1":
            dates[row["service_id"]].add(day)
        elif row["exception_type"] == "2":
            dates[row["service_id"]].discard(day)
    return dates


def frequency_windows(rows):
    result = collections.defaultdict(list)
    for row in rows("frequencies.txt", True):
        start, end, headway = seconds(row["start_time"]), seconds(row["end_time"]), int(row["headway_secs"])
        if start >= end or headway <= 0:
            raise ValueError("Invalid frequency window")
        result[row["trip_id"]].append([start, end, headway, row.get("exact_times") == "1"])
    return result


def route_timetable(trips, events, windows, dates):
    # Group identical stop sequences, service, direction and headsign. A trip is
    # a departure vector aligned with the pattern's stops, null for no pickup.
    groups = {}
    for trip_id, trip in trips:
        service = trip.get("service_id")
        if not dates.get(service):
            continue
        ordered = sorted(events.get(trip_id, []))
        if not ordered:
            continue
        stop_ids = tuple(row[1] for row in ordered)
        key = (service, trip.get("direction_id") or "", trip.get("trip_headsign") or "", stop_ids)
        group = groups.setdefault(key, {"dates": sorted(dates[service]), "direction": key[1],
                                       "headsign": key[2], "stopIds": list(stop_ids), "departures": [], "frequencies": []})
        times = [row[2] if row[3] else None for row in ordered]
        if trip_id in windows:
            first = ordered[0][2]
            if first is None:
                raise ValueError("Frequency trip missing first departure")
            group["frequencies"].append({"offsets": [None if t is None else t - first for t in times],
                                          "windows": windows[trip_id]})
        else:
            group["departures"].append(times)
    return {"patterns": list(groups.values())}
