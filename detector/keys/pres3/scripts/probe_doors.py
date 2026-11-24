"""Door symbols of the pres3 cache: door blocks, door-size arcs on every layer, door-layer lines. From prims.pkl only.

  python -B probe_doors.py <prims.pkl>
"""
import math, pickle, sys, collections
D = pickle.load(open(sys.argv[1], 'rb'))
items = D['items']


def pts(d):
    return d.get('pts') or [q for l in d.get('loops', []) for q in l]


print('== door-layer and layer-0 inserts (depth 0, and depth 1 in the base-building link):')
for d in items:
    if d['t'] == 'INSERT' and (d['lay'].startswith('A-DOOR') or d['lay'] == '0') and d['depth'] <= 1:
        own = (d['path'] + '>' if d['path'] else '') + d['name']
        geo = [g for g in items if g['h'] == d['h'] and g['path'] == own and g['t'] != 'INSERT']
        P = [p for g in geo for p in pts(g)]
        bb = (min(p[0] for p in P), min(p[1] for p in P), max(p[0] for p in P), max(p[1] for p in P)) if P else None
        print(f"  {d['lay']:12s} depth {d['depth']} ins ({d['ins'][0]:.3f}, {d['ins'][1]:.3f}) rot {d['rot']:.1f} "
              f"sx {d.get('sx')} sy {d.get('sy')} {d['name'][:70]}  geo {len(geo)} on {sorted(collections.Counter(g['lay'] for g in geo).items())} "
              f"bbox {tuple(round(v, 3) for v in bb) if bb else None}")

print('\n== arcs of r 0.28-2.0 m (any layer, any depth), with the arc ends:')
for d in items:
    if d['t'] == 'ARC':
        P = d['pts']
        # radius from the polyline: circumcircle of first, middle, last
        (x1, y1), (x2, y2), (x3, y3) = P[0], P[len(P) // 2], P[-1]
        a = x1 * (y2 - y3) - y1 * (x2 - x3) + x2 * y3 - x3 * y2
        if abs(a) < 1e-12:
            continue
        b = (x1 * x1 + y1 * y1) * (y3 - y2) + (x2 * x2 + y2 * y2) * (y1 - y3) + (x3 * x3 + y3 * y3) * (y2 - y1)
        c = (x1 * x1 + y1 * y1) * (x2 - x3) + (x2 * x2 + y2 * y2) * (x3 - x1) + (x3 * x3 + y3 * y3) * (x1 - x2)
        cx, cy = -b / (2 * a), -c / (2 * a)
        r = math.hypot(x1 - cx, y1 - cy)
        if not 0.28 <= r <= 2.0:
            continue
        # sweep from successive points
        sw = 0.0
        for i in range(len(P) - 1):
            t0 = math.atan2(P[i][1] - cy, P[i][0] - cx); t1 = math.atan2(P[i + 1][1] - cy, P[i + 1][0] - cx)
            dt = (t1 - t0 + math.pi) % (2 * math.pi) - math.pi
            sw += dt
        print(f"  {d['lay']:28s} d{d['depth']} lt {str(d.get('lt'))[:14]:14s} c ({cx:.3f}, {cy:.3f}) r {r:.3f} sweep {abs(math.degrees(sw)):.1f} "
              f"ends ({x1:.3f}, {y1:.3f}) ({x3:.3f}, {y3:.3f})  {d['path'][-60:]}")
