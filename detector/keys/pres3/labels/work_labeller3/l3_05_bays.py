"""Labeller 3, step 5: the curtain-wall facets. Every straight A-GLAZ-CURT line longer than 0.3 m is a pane face; two
faces 10 mm apart make one pane (its glass line is their middle). From each end of the glass line the script marches
outward along it until the line meets wall fill (A-WALL / S-COLS solid), up to 0.30 m: that gives the facet's ends at
the faces of the bounding wall material (mullion boxes between are passed over, as the spec's M5 asks). Also prints
what lies between the pane's end and the wall (mullion boxes on A-GLAZ-CWMG). Geometry only.

  python -B l3_05_bays.py
"""
import json, math, os, pickle
from pathlib import Path
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union

D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
polys = []
for d in D['items']:
    if d['t'] == 'HATCH' and d['lay'] in ('A-WALL', 'S-COLS', 'A-WALL-PATT') and d.get('solid'):
        for l in d['loops']:
            if len(l) >= 3:
                p = Polygon(l)
                polys.append(p if p.is_valid else p.buffer(0))
W = unary_union(polys)

faces = []
for d in D['items']:
    if d['lay'] != 'A-GLAZ-CURT' or d['t'] not in ('LINE', 'LWPOLYLINE'):
        continue
    P = d['pts']
    for a, b in zip(P, P[1:]):
        if math.dist(a, b) > 0.3:
            faces.append((a, b))
# pair faces 10 mm apart and parallel
used = set(); panes = []
for i, (a, b) in enumerate(faces):
    if i in used:
        continue
    u = ((b[0] - a[0]) / math.dist(a, b), (b[1] - a[1]) / math.dist(a, b))
    best = None
    for j, (c, e) in enumerate(faces):
        if j == i or j in used:
            continue
        v = ((e[0] - c[0]) / math.dist(c, e), (e[1] - c[1]) / math.dist(c, e))
        if abs(u[0] * v[1] - u[1] * v[0]) > 1e-3:
            continue
        dperp = abs((c[0] - a[0]) * -u[1] + (c[1] - a[1]) * u[0])
        if dperp > 0.02:
            continue
        # overlap along u
        s = sorted([(c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1], (e[0] - a[0]) * u[0] + (e[1] - a[1]) * u[1]])
        L = math.dist(a, b)
        if s[1] < 0.1 or s[0] > L - 0.1:
            continue
        best = (j, dperp, c, e); break
    if best is None:
        panes.append({'faces': [(a, b)], 'glass': (a, b), 'sep': None}); used.add(i); continue
    j, dperp, c, e = best
    used.add(i); used.add(j)
    # align c,e with a,b
    if math.dist(a, c) > math.dist(a, e):
        c, e = e, c
    g0 = ((a[0] + c[0]) / 2, (a[1] + c[1]) / 2); g1 = ((b[0] + e[0]) / 2, (b[1] + e[1]) / 2)
    panes.append({'faces': [(a, b), (c, e)], 'glass': (g0, g1), 'sep': dperp})


def march(p, u):
    for k in range(1, 301):
        q = (p[0] + u[0] * k * 0.001, p[1] + u[1] * k * 0.001)
        if W.contains(Point(q)):
            return q, k * 0.001
    return None, None


out = []
for n, pn in enumerate(panes):
    g0, g1 = pn['glass']
    L = math.dist(g0, g1)
    u = ((g1[0] - g0[0]) / L, (g1[1] - g0[1]) / L)
    A, da = march(g0, (-u[0], -u[1]))
    B, db = march(g1, u)
    ang = math.degrees(math.atan2(u[1], u[0]))
    rec = {'pane_from': [round(g0[0], 4), round(g0[1], 4)], 'pane_to': [round(g1[0], 4), round(g1[1], 4)], 'pane_len': round(L, 4),
           'angle': round(ang, 2), 'sep': None if pn['sep'] is None else round(pn['sep'], 4),
           'a': None if A is None else [round(A[0], 4), round(A[1], 4)], 'b': None if B is None else [round(B[0], 4), round(B[1], 4)],
           'beyond_a': da, 'beyond_b': db}
    if A and B:
        rec['width'] = round(math.dist(A, B), 4)
    out.append(rec)
out.sort(key=lambda r: (r['pane_from'][0] if r['pane_from'][0] > 152.5 else 0, r['pane_from'][1]))
for r in out:
    print(f"pane ({r['pane_from'][0]:.4f},{r['pane_from'][1]:.4f})-({r['pane_to'][0]:.4f},{r['pane_to'][1]:.4f}) len {r['pane_len']:.4f} ang {r['angle']:7.2f} sep {r['sep']}"
          f"  wall at a {r['a']} (+{r['beyond_a']})  b {r['b']} (+{r['beyond_b']})  width {r.get('width')}")
print(len(out), 'panes')
json.dump(out, open(Path(__file__).with_name('l3_05_bays.json'), 'w'), indent=1)
