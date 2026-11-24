"""Auditor 1 helper: find gaps between facing wall ends (A-WALL solid fill, plus S-COLS fill) across the plan.

For every short edge of the wall-fill union (a candidate wall-end face), cast a ray from its midpoint outwards,
perpendicular to the edge, and report the distance to the next wall fill when it is between 0.3 and 3.0 m.
Prints candidate gaps, deduplicated, with the two faces.
"""
import os, pickle, math, sys
from shapely.geometry import Polygon, LineString, Point, MultiPolygon
from shapely.ops import unary_union

DATA = os.environ.get('OPENINGS_DATA', 'C:/Users/DWP2/AppData/Local/Temp/wt-h6/data')
D = pickle.load(open(os.path.join(DATA, 'pres3', 'prims.pkl'), 'rb'))
items = D['items']

polys = []
for d in items:
    if d['t'] == 'HATCH' and d.get('solid') and d['lay'] in ('A-WALL', 'S-COLS'):
        for l in d['loops']:
            if len(l) >= 3:
                p = Polygon(l)
                if not p.is_valid:
                    p = p.buffer(0)
                if p.area > 1e-6:
                    polys.append(p)
U = unary_union([p.buffer(0.0005) for p in polys]).buffer(-0.0005)
geoms = list(U.geoms) if isinstance(U, MultiPolygon) else [U]
print('wall-fill pieces:', len(geoms), file=sys.stderr)

MINW, MAXW = float(sys.argv[1]) if len(sys.argv) > 1 else 0.3, float(sys.argv[2]) if len(sys.argv) > 2 else 3.0
out = []
for g in geoms:
    rings = [g.exterior] + list(g.interiors)
    for ring in rings:
        cs = list(ring.coords)
        for a, b in zip(cs, cs[1:]):
            L = math.dist(a, b)
            if L < 0.04 or L > 0.62:
                continue
            mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            for nx, ny in ((-uy, ux), (uy, -ux)):
                # outward: a point just outside along the normal must not be inside the fill
                t = Point(mx + nx * 0.01, my + ny * 0.01)
                if U.contains(t):
                    continue
                ray = LineString([(mx + nx * 0.002, my + ny * 0.002), (mx + nx * MAXW, my + ny * MAXW)])
                hit = ray.intersection(U)
                if hit.is_empty:
                    continue
                dmin = None
                for hp in (hit.geoms if hasattr(hit, 'geoms') else [hit]):
                    for c in hp.coords:
                        dd = math.dist((mx, my), c)
                        if dd > 0.005 and (dmin is None or dd < dmin):
                            dmin = dd
                if dmin is None or dmin < MINW:
                    continue
                out.append((round(mx, 3), round(my, 3), round(mx + nx * dmin, 3), round(my + ny * dmin, 3), round(dmin, 3), round(L, 3)))
# dedupe: same pair of points in either order
seen = set()
res = []
for r in sorted(out, key=lambda r: (r[0], r[1])):
    k1 = (round(r[0], 2), round(r[1], 2), round(r[2], 2), round(r[3], 2))
    k2 = (round(r[2], 2), round(r[3], 2), round(r[0], 2), round(r[1], 2))
    if k1 in seen or k2 in seen:
        continue
    seen.add(k1)
    res.append(r)
for r in res:
    print('face (%.3f,%.3f) -> (%.3f,%.3f)  gap %.3f  face-len %.3f' % r)
print(len(res), 'candidates', file=sys.stderr)
