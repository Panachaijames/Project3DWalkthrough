"""Labeller 3, step 6: check every entry of ../labeller3.json against the wall solid W (A-WALL / A-WALL-PATT / S-COLS
solid fills): (1) no fill between a and b (sampled every 1 cm, across the line at offsets -0.03..+0.03 m, leaving 5 mm
at each end); (2) what lies 1 cm beyond each end, at offsets 0, +-0.03, +-0.07 m across the line (fill = 'W', glass
or nothing = '.'); (3) the opening's centre and width. Geometry only.

  python -B l3_06_check.py
"""
import json, math, os, pickle
from pathlib import Path
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union

HERE = Path(__file__).parent
D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
polys = []
for d in D['items']:
    if d['t'] == 'HATCH' and d['lay'] in ('A-WALL', 'S-COLS', 'A-WALL-PATT') and d.get('solid'):
        for l in d['loops']:
            if len(l) >= 3:
                p = Polygon(l)
                polys.append(p if p.is_valid else p.buffer(0))
W = unary_union(polys)
EXT = (151.066, -117.775, 174.575, -104.699)

L = json.load(open(HERE.parent / 'labeller3.json', encoding='utf-8'))
bad = 0
for e in L[1:]:
    a, b = e['a'], e['b']
    w = math.dist(a, b)
    u = ((b[0] - a[0]) / w, (b[1] - a[1]) / w); n = (-u[1], u[0])
    hits = 0; tot = 0
    for k in range(int(w * 100) + 1):
        s = min(max(k * 0.01, 0.005), w - 0.005)
        for off in (-0.03, -0.015, 0, 0.015, 0.03):
            q = (a[0] + u[0] * s + n[0] * off, a[1] + u[1] * s + n[1] * off)
            tot += 1
            if W.contains(Point(q)):
                hits += 1
    ends = []
    for P, sg in ((a, -1), (b, 1)):
        row = ''
        for off in (-0.07, -0.03, 0, 0.03, 0.07):
            q = (P[0] + u[0] * 0.01 * sg + n[0] * off, P[1] + u[1] * 0.01 * sg + n[1] * off)
            if not (EXT[0] - 0.001 <= q[0] <= EXT[2] + 0.001 and EXT[1] - 0.001 <= q[1] <= EXT[3] + 0.001):
                row += 'x'
            else:
                row += 'W' if W.contains(Point(q)) else '.'
        ends.append(row)
    flag = 'FILL INSIDE' if hits else 'clear'
    if hits:
        bad += 1
    print(f"{e['id']} {e.get('place', ''):6s} {e['kind']:8s} {'opt' if e.get('optional') else 'SCO'} w {w:.4f} (listed {e['width']:.4f})"
          f"  between a-b: {flag} ({hits}/{tot})  beyond a [{ends[0]}]  beyond b [{ends[1]}]")
print('entries with fill between their ends:', bad, '(x = outside the drawing)')
