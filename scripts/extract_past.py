"""Export anonymous past dances from local/old/data.xlsx to waggle-teacher/public/demo/example.json. No names are exported."""
import json, math, collections, openpyxl
wb = openpyxl.load_workbook('local/old/data.xlsx', data_only=True)
out, seen, why = [], set(), collections.Counter()
for ws in wb:
    rows = list(ws.iter_rows(values_only=True))
    if 'mean_duration.sec' not in rows[0]: continue
    h = {}
    for i, n in enumerate(rows[0]):
        if n: h[n] = i          # last duplicate wins (hour/min appear twice in 2023)
    num = lambda r, k: r[h[k]] if k in h and h[k] < len(r) and isinstance(r[h[k]], (int, float)) else None
    for r in rows[1:]:
        if r[0] == 'Example' or not num(r, 'mean_duration.sec'): continue
        dur, az, sd, mean = (num(r, k) for k in ('mean_duration.sec', 'azimuth', 'sd_angle', 'mean_angle'))
        lat, lon = num(r, 'lat'), num(r, 'lon')
        if az is None or mean is None or lat is None or lon is None: why['no azimuth/angle/location'] += 1; continue
        if not 0 <= az <= 360 or not 0 < dur < 15: why['out of range'] += 1; continue
        # The old sheet used an arithmetic mean of angles, which is wrong when runs straddle +-180.
        if sd is not None and sd > 40: why['angle spread > 40 deg (likely wrap error)'] += 1; continue
        key = (round(dur, 3), round(mean, 3))
        if key in seen: why['duplicate'] += 1; continue
        seen.add(key)
        ang = (mean - (num(r, 'skew') or 0) + 90) % 360
        year = num(r, 'year')
        out.append(dict(id=f'past-{len(out)+1}', lat=round(lat, 5), lon=round(lon, 5), year=str(int(year)) if year else '',
                        duration=round(dur, 3), heading=round((ang + az) % 360, 1)))
json.dump({'name': 'Example data, Ohio 2020 to 2024', 'dances': out, 'sites': [
    {'name': 'Example hive 1', 'lat': 40.775297, 'lon': -81.91998}, {'name': 'Example hive 2', 'lat': 40.768458, 'lon': -81.854434}]},
    open('waggle-teacher/public/demo/example.json', 'w'), separators=(',', ':'))
print(len(out), dict(why))
print(collections.Counter((o['lat'], o['lon']) for o in out), collections.Counter(o['year'] for o in out))
ds = sorted(o['duration'] for o in out); print(ds[0], ds[len(ds)//2], ds[-1])
