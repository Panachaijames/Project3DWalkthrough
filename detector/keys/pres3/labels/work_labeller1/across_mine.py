"""Labeller 1 (pres3): for each opening of my list, every drawn item that crosses its a-b segment (ends trimmed by 0.03 m),
on any layer except furniture, fixtures and annotation layers. A check that the gap is a gap and of what lies across.

  python -B across_mine.py
"""
from shapely.geometry import LineString
from load import items
from make_list import OPENINGS

SKIP = ('I-FURN', 'ID-LOOSE', 'Q-', 'P-SANR', 'A-ANNO', 'Defpoints', 'S-GRID', 'XREF_PLAN_AR$0$I-TOIL', 'A-GENM-HDLN',
        'A-DETL-GENF', 'G-IMPT')
geo = []
for d in items():
    if d['t'] in ('INSERT', 'TEXT', 'MTEXT') or any(d['lay'].startswith(s) for s in SKIP):
        continue
    P = d.get('pts') or []
    if len(P) >= 2:
        geo.append((d, LineString(P)))
    for l in d.get('loops', []):
        if len(l) >= 2:
            geo.append((d, LineString(list(l) + [l[0]])))

for o in OPENINGS:
    a, b = o['a'], o['b']
    L = LineString([a, b])
    if L.length < 0.1:
        continue
    t0 = L.interpolate(0.03); t1 = L.interpolate(L.length - 0.03)
    S = LineString([t0, t1])
    hits = {}
    for d, g in geo:
        if g.intersects(S):
            k = (d['lay'], d['t'], d.get('lt', ''))
            hits[k] = hits.get(k, 0) + 1
    print(f"{o['id']:6} {o['kind']:8} {o['width']:.3f}  " + ('; '.join(f'{k[0]} {k[1]} {k[2]} x{v}' for k, v in sorted(hits.items())) or 'nothing'))
