"""Labeller 2: the curtain-wall facets of pres3, measured by the key's rule M5.
Each pane is two A-GLAZ-CURT lines 10 mm apart; the facet line is their centre line. At each end: if the pane's end
point lies on an A-WALL solid fill (a corner wedge or a wall piece), that is the end; otherwise the end is moved 0.05 m on
along the facet (over the 50 x 100 mullion box) and must then lie on an A-WALL fill. Prints a, b, the length and
what bounds each end.  python -B facets.py"""
import math, os, pickle
from pathlib import Path
from shapely.geometry import Point, Polygon
D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
items = D['items']
walls = []
for d in items:
    if d['lay'] in ('A-WALL', 'S-COLS') and 'loops' in d:
        for l in d['loops']:
            if len(l) >= 3:
                p = Polygon(l)
                if not p.is_valid: p = p.buffer(0)
                walls.append(p)
lines = []
for g in items:
    if g['lay'] == 'A-GLAZ-CURT' and g['t'] == 'LINE':
        p, q = g['pts'][0], g['pts'][-1]
        if math.dist(p, q) > 0.3:
            if (q[0], q[1]) < (p[0], p[1]): p, q = q, p
            lines.append((p, q))
used = set(); panes = []
for i, (p, q) in enumerate(lines):
    if i in used: continue
    for j, (r, s) in enumerate(lines):
        if j <= i or j in used: continue
        if abs(math.dist(p, q) - math.dist(r, s)) < 0.002 and 0.008 < math.dist(((p[0]+q[0])/2, (p[1]+q[1])/2), ((r[0]+s[0])/2, (r[1]+s[1])/2)) < 0.012:
            used |= {i, j}
            panes.append((((p[0]+r[0])/2, (p[1]+r[1])/2), ((q[0]+s[0])/2, (q[1]+s[1])/2)))
            break
def wall_dist(pt):
    P = Point(pt); return min(w.distance(P) for w in walls)
def end(pt, out):
    d0 = wall_dist(pt)
    if d0 < 0.001: return pt, 'pane end on the wall fill', d0
    p1 = (pt[0] + 0.05 * out[0], pt[1] + 0.05 * out[1])
    d1 = wall_dist(p1)
    return p1, f'pane end + 0.05 m mullion box (pane end {d0:.3f} m off the fill)', d1
panes.sort(key=lambda pq: (0 if pq[0][0] < 152.6 else 1, -pq[0][1] if pq[0][0] < 152.6 else pq[0][0]))
for p, q in panes:
    L = math.dist(p, q); u = ((q[0]-p[0])/L, (q[1]-p[1])/L)
    a, wa, da = end(p, (-u[0], -u[1])); b, wb, db = end(q, u)
    print(f"pane {L:.4f} angle {math.degrees(math.atan2(u[1], u[0])):6.1f}  a ({a[0]:.4f},{a[1]:.4f}) [{wa}; fill dist {da:.4f}]  "
          f"b ({b[0]:.4f},{b[1]:.4f}) [{wb}; fill dist {db:.4f}]  facet {math.dist(a, b):.4f}")
print(len(panes), 'panes')
