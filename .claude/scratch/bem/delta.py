import json, sys, math
d = json.loads(open(sys.argv[1], encoding='utf-8-sig').read())
rows = {r['id']: r for r in d['rows']}
built_ids = set(d['point']['built'])
print('built list:', len(built_ids), 'rows:', len(rows), 'missing from the scene:', sorted(built_ids - set(rows)))
print('datum:', d.get('datum'), '| skipped:', d.get('skipped'))
n_changed = 0
for rid, r in sorted(rows.items()):
    b = [float(x) for x in r['built'].split()]
    bx, by, bz = b[9], b[10], b[11]
    bang = math.degrees(math.atan2(b[1], b[0]))
    tm = r['tm']
    ang = math.degrees(math.atan2(tm[0][1], tm[0][0]))
    dist = math.hypot(tm[3][0] - bx, tm[3][1] - by)
    dz = tm[3][2] - bz
    dang = (ang - bang + 180) % 360 - 180
    sx = math.hypot(*tm[0]); sy = math.hypot(*tm[1]); sz = math.hypot(*tm[2])
    dw = [round(r['wlh'][i] - b[12 + i], 4) for i in range(3)]
    if dist > 0.001 or abs(dz) > 0.001 or abs(dang) > 0.05 or any(abs(x) > 0.0005 for x in dw) or abs(sx - 1) > 1e-4 or abs(sy - 1) > 1e-4 or abs(sz - 1) > 1e-4 or r['name'] != r['builtName'] or r['floorProp'] != r['floorNow']:
        n_changed += 1
        print(f"{rid:18s} moved {dist:5.2f} m  dz {dz:+.2f}  turned {dang:+7.2f} deg  scale {sx:.3f} {sy:.3f} {sz:.3f}  size change {dw}  layer {r['layer']}  floor {r['floorProp']}->{r['floorNow']}  renamed {r['name'] != r['builtName']}")
print('rows that differ from their build mark:', n_changed)
