"""Curtain-wall facets of the pres3 cache: every A-GLAZ-CURT line longer than 0.3 m (each pane is two such lines 10 mm
apart; one per pane is printed, the one nearer the room is not chosen), with its ends, length and direction; the
I-GLAZ-FULL shower panel. From prims.pkl only.

  python -B glass.py <prims.pkl>
"""
import math, pickle, sys
D = pickle.load(open(sys.argv[1], 'rb'))
items = D['items']
rows = []
for g in items:
    if g['lay'] == 'A-GLAZ-CURT' and g['t'] == 'LINE':
        (x0, y0), (x1, y1) = g['pts'][0], g['pts'][-1]
        if math.dist((x0, y0), (x1, y1)) < 0.3:
            continue
        if (x1, y1) < (x0, y0):
            x0, y0, x1, y1 = x1, y1, x0, y0
        rows.append((x0, y0, x1, y1))
rows.sort()
panes = []
for r in rows:
    mx, my = (r[0] + r[2]) / 2, (r[1] + r[3]) / 2
    if any(math.dist((mx, my), ((p[0] + p[2]) / 2, (p[1] + p[3]) / 2)) < 0.03 for p in panes):
        continue
    panes.append(r)
for x0, y0, x1, y1 in sorted(panes, key=lambda r: (round(-r[1] if r[0] < 152.5 else 0, 0), r[0])):
    print(f"pane ({x0:.3f}, {y0:.3f}) - ({x1:.3f}, {y1:.3f})  length {math.dist((x0, y0), (x1, y1)):.3f}  "
          f"angle {math.degrees(math.atan2(y1 - y0, x1 - x0)):6.1f}  mid ({(x0 + x1) / 2:.3f}, {(y0 + y1) / 2:.3f})")
print(len(panes), 'panes')
for d in items:
    if d['lay'] == 'XREF_PLAN_AR$0$I-GLAZ-FULL':
        print('I-GLAZ-FULL', d['t'], [(round(p[0], 3), round(p[1], 3)) for p in d['pts']])
