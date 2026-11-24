"""Wall pieces of the pres3 cache: every solid-fill loop on A-WALL and S-COLS (any depth), with its box and its
thickness (the smaller side of an axis-aligned box; 'slanted' for others). From prims.pkl only.

  python -B walls.py <prims.pkl>
"""
import math, pickle, sys
D = pickle.load(open(sys.argv[1], 'rb'))
rows = []
for d in D['items']:
    if d['lay'] not in ('A-WALL', 'S-COLS', 'A-WALL-PATT') or d['t'] != 'HATCH':
        continue
    for l in d['loops']:
        xs = [p[0] for p in l]; ys = [p[1] for p in l]
        w, h = max(xs) - min(xs), max(ys) - min(ys)
        axis = all(abs(l[i][0] - l[i + 1][0]) < 1e-3 or abs(l[i][1] - l[i + 1][1]) < 1e-3 for i in range(len(l) - 1))
        rows.append((d['lay'], round(min(xs), 3), round(min(ys), 3), round(max(xs), 3), round(max(ys), 3),
                     round(w, 3), round(h, 3), axis, len(l), d['h'], d['depth']))
rows.sort(key=lambda r: (r[0], r[2], r[1]))
for r in rows:
    lay, x0, y0, x1, y1, w, h, axis, n, hh, dep = r
    kind = ('E-W' if w >= h else 'N-S') if axis else 'slanted'
    print(f"{lay:8s} d{dep} h={hh:5s} x {x0:8.3f}..{x1:8.3f}  y {y0:9.3f}..{y1:9.3f}  {w:6.3f} x {h:6.3f}  {kind:7s} n={n}")
print(len(rows), 'loops')
