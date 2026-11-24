"""Labeller 3, step 4: straight pieces on layer 0, I-DIMS, A-DETL, A-FLOR, E-LITE-EQPM, A-WALL (lines) and the glass
layers that do NOT lie on the boundary of the A-WALL / S-COLS fills (more than 6 mm from it), longer than 0.25 m, and
inside the suite or the corridor (x 151-175, y -117.8 to -104.6). Grouped by layer and printed with position and
linetype, so walls drawn without fill, screens, leaves and lines across openings can be read. Geometry only.

  python -B l3_04_offfill.py [layer,layer,...]
"""
import math, os, pickle, sys
from pathlib import Path
from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union

D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
WANT = sys.argv[1].split(',') if len(sys.argv) > 1 else ['0', 'I-DIMS', 'A-DETL', 'A-FLOR', 'A-WALL', 'XREF_PLAN_AR$0$I-GLAZ-FULL']
polys = []
for d in D['items']:
    if d['t'] == 'HATCH' and d['lay'] in ('A-WALL', 'S-COLS', 'A-WALL-PATT') and d.get('solid'):
        for l in d['loops']:
            if len(l) >= 3:
                p = Polygon(l)
                polys.append(p if p.is_valid else p.buffer(0))
W = unary_union(polys)
Wb = W.boundary.buffer(0.006)
Wi = W.buffer(-0.006)

out = []
for d in D['items']:
    if d['lay'] not in WANT or d['t'] not in ('LINE', 'LWPOLYLINE'):
        continue
    P = d['pts']
    segs = list(zip(P, P[1:]))
    if d.get('closed') and len(P) > 2:
        segs.append((P[-1], P[0]))
    for a, b in segs:
        L = math.dist(a, b)
        if L < 0.25:
            continue
        if not (151 <= min(a[0], b[0]) and max(a[0], b[0]) <= 175.0 and -117.8 <= min(a[1], b[1]) and max(a[1], b[1]) <= -104.6):
            continue
        s = LineString([a, b])
        off = s.difference(Wb)
        if off.length < 0.05:
            continue  # on the fill boundary
        inside = s.intersection(Wi).length
        out.append((d['lay'], d['t'], d.get('lt'), d['h'], d['depth'], L, a, b, off.length, inside, (d.get('path') or '')[-50:]))
out.sort(key=lambda r: (r[0], round(min(r[6][1], r[7][1]), 2), min(r[6][0], r[7][0])))
for r in out:
    lay, t, lt, h, dep, L, a, b, offl, ins, path = r
    print(f"{lay:10s} {t:10s} h={h:5s} d{dep} lt={str(lt)[:14]:14s} L {L:6.3f} ({a[0]:.4f},{a[1]:.4f})-({b[0]:.4f},{b[1]:.4f}) off-boundary {offl:.3f} inside-fill {ins:.3f} {path}")
print(len(out), 'pieces')
