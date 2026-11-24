"""Labeller 1 (pres3): the curtain-wall facets of the six bays, one entry per straight pane.

Every pane is two A-GLAZ-CURT lines 10 mm apart (plus two 10 mm end ticks). The facet's line is the midway line. At each
end, if a 50 x 100 mullion box (block 'Rectangular Mullion - 100X50', A-GLAZ-CWMG) stands between the pane's end and the
wall, its insert point lies 0.05 m beyond the pane's end on the facet's line, and the end is moved there (spec.json M5);
otherwise the pane's end lies on the face of an A-WALL corner wedge and is kept. Mirrored mullion inserts carry their
insert point with x negated in the cache (extrusion -Z), so both signs are tried. Writes facets.json beside this script.
"""
import json, math
from pathlib import Path
from load import items

panes = [d for d in items() if d['lay'] == 'A-GLAZ-CURT' and d['t'] == 'LINE']
mull = []
for d in items():
    if d['t'] == 'INSERT' and d['lay'] == 'A-GLAZ-CWMG' and '100X50' in d.get('name', ''):
        x, y = d['ins']
        mull.append((x, y)); mull.append((-x, y))

longs = []
for d in panes:
    (x0, y0), (x1, y1) = d['pts'][0], d['pts'][-1]
    L = math.hypot(x1 - x0, y1 - y0)
    if L > 0.3:
        longs.append(((x0, y0), (x1, y1), L))

# pair the long lines: same length and direction, 10 mm apart
used = set(); facets = []
for i, (a0, a1, La) in enumerate(longs):
    if i in used: continue
    ua = ((a1[0] - a0[0]) / La, (a1[1] - a0[1]) / La)
    for j, (b0, b1, Lb) in enumerate(longs):
        if j <= i or j in used or abs(La - Lb) > 0.002: continue
        ub = ((b1[0] - b0[0]) / Lb, (b1[1] - b0[1]) / Lb)
        if abs(ua[0] * ub[0] + ua[1] * ub[1]) < 0.999: continue
        if ua[0] * ub[0] + ua[1] * ub[1] < 0:
            b0, b1 = b1, b0
        if math.hypot(a0[0] - b0[0], a0[1] - b0[1]) > 0.012: continue
        used.update((i, j))
        p0 = ((a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2); p1 = ((a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2)
        facets.append((p0, p1, La, ua))
        break

out = []
for p0, p1, L, u in facets:
    ends = []
    for p, s in ((p0, -1), (p1, 1)):
        q = (p[0] + s * 0.05 * u[0], p[1] + s * 0.05 * u[1])
        hit = any(math.hypot(q[0] - m[0], q[1] - m[1]) < 0.005 for m in mull)
        ends.append((q if hit else p, hit))
    (a, ha), (b, hb) = ends
    if a[0] > b[0] + 1e-6 or (abs(a[0] - b[0]) < 1e-6 and a[1] > b[1]):
        (a, ha), (b, hb) = (b, hb), (a, ha)
    w = math.hypot(b[0] - a[0], b[1] - a[1])
    ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
    out.append({'a': [round(a[0], 4), round(a[1], 4)], 'b': [round(b[0], 4), round(b[1], 4)], 'width': round(w, 4),
                'pane': round(L, 4), 'mullion_a': ha, 'mullion_b': hb, 'angle': round(ang, 1),
                'pane_a': [round(min(p0, p1)[0], 4), round(min(p0, p1)[1], 4)], 'pane_b': [round(max(p0, p1)[0], 4), round(max(p0, p1)[1], 4)]})
out.sort(key=lambda f: (f['a'][0] > 153.0, round(f['a'][0], 1)))
for f in out:
    print(f)
print(len(out), 'facets')
Path(__file__).with_name('facets.json').write_text(json.dumps(out, indent=1))
