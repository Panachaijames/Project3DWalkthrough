"""Labeller 3, step 1: every INSERT in the pres3 cache (any depth) with layer, name, insert point and rotation,
and every arc of door size (r 0.28-2.0 m) on any layer with its sweep. Geometry only, no detector code.

  python -B l3_01_inserts.py
"""
import math, os, pickle
from collections import Counter
from pathlib import Path

D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
items = D['items']

print('== INSERTs (name, layer, depth, ins, rot)')
rows = []
for d in items:
    if d['t'] != 'INSERT':
        continue
    rows.append((d['name'], d['lay'], d['depth'], d['ins'], d.get('rot'), d.get('sx'), d.get('sy'), d.get('path', '')))
skip = ('Mullion', 'System Panel', 'COLUMN', 'BED', 'CHAIR', 'SOFA', 'TABLE')
for r in sorted(rows, key=lambda r: (r[0], r[3][0])):
    name, lay, dep, ins, rot, sx, sy, path = r
    print(f"{lay:28s} d{dep} ({ins[0]:9.4f},{ins[1]:9.4f}) rot {rot if rot is None else round(rot, 3):>8} s {sx},{sy}  {name[:90]}")
print(len(rows), 'inserts')

print()
print('== arcs r 0.28-2.0 (layer, centre, r, start/end angle, sweep, linetype, path)')
for d in items:
    if d['t'] != 'ARC':
        continue
    P = d['pts']
    # fit circle through first, middle, last point
    (x1, y1), (x2, y2), (x3, y3) = P[0], P[len(P) // 2], P[-1]
    a = x1 * (y2 - y3) - y1 * (x2 - x3) + x2 * y3 - x3 * y2
    if abs(a) < 1e-12:
        continue
    b = (x1 * x1 + y1 * y1) * (y3 - y2) + (x2 * x2 + y2 * y2) * (y1 - y3) + (x3 * x3 + y3 * y3) * (y2 - y1)
    c = (x1 * x1 + y1 * y1) * (x2 - x3) + (x2 * x2 + y2 * y2) * (x3 - x1) + (x3 * x3 + y3 * y3) * (x1 - x2)
    cx, cy = -b / (2 * a), -c / (2 * a)
    r = math.hypot(x1 - cx, y1 - cy)
    if not (0.28 <= r <= 2.0):
        continue
    a0 = math.degrees(math.atan2(y1 - cy, x1 - cx)); a1 = math.degrees(math.atan2(y3 - cy, x3 - cx))
    # sweep along the polyline
    sw = 0.0
    for i in range(len(P) - 1):
        t0 = math.atan2(P[i][1] - cy, P[i][0] - cx); t1 = math.atan2(P[i + 1][1] - cy, P[i + 1][0] - cx)
        dt = t1 - t0
        while dt > math.pi: dt -= 2 * math.pi
        while dt < -math.pi: dt += 2 * math.pi
        sw += dt
    print(f"{d['lay']:26s} c ({cx:9.4f},{cy:9.4f}) r {r:.3f} from ({x1:.4f},{y1:.4f}) to ({x3:.4f},{y3:.4f}) sweep {math.degrees(sw):7.1f} lt={d.get('lt')} d{d['depth']} {d.get('path','')[-70:]}")
