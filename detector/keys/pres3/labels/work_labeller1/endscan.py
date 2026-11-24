"""Labeller 1 (pres3): find every wall end and what it faces.

Union of all solid fills on A-WALL / S-COLS (the walls of this drawing). Every short edge (0.03-0.55 m) of the union's
outlines is read as a wall-end cap; a ray is cast from its middle along its outward normal, up to 3.0 m, to the next wall
fill or glass line (A-GLAZ-CURT, A-GLAZ-CWMG, the layer-0 glass screens, I-GLAZ-FULL). Prints the cap, its direction and
the distance and what it hits. Also prints, per cap, the door-layer items that lie in the strip in front of it.

  python -B endscan.py [x0,y0,x1,y1] [--max-gap 3.0]
"""
import math, sys
from shapely.geometry import Polygon, LineString, Point, box as sbox
from shapely.ops import unary_union
from load import fills, items, pts, bbox

args = sys.argv[1:]
maxgap = 3.0
if '--max-gap' in args:
    i = args.index('--max-gap'); maxgap = float(args[i + 1]); del args[i:i + 2]
win = [float(v) for v in args[0].split(',')] if args else None

polys = []
for f in fills(('A-WALL', 'S-COLS')):
    if len(f['loop']) < 3:
        continue
    p = Polygon(f['loop'])
    if not p.is_valid:
        p = p.buffer(0)
    if p.area < 1e-4:   # specks
        continue
    polys.append(p)
U = unary_union([p.buffer(0.0005, join_style=2) for p in polys]).buffer(-0.0005, join_style=2)
geoms = list(U.geoms) if hasattr(U, 'geoms') else [U]

glass_layers = {'A-GLAZ-CURT', 'A-GLAZ-CWMG', 'XREF_PLAN_AR$0$I-GLAZ-FULL'}
glass = []
for d in items():
    if d['lay'] in glass_layers and d['t'] in ('LINE', 'LWPOLYLINE') and len(d['pts']) >= 2:
        glass.append(LineString(d['pts']))
G = unary_union(glass) if glass else None

print(f'{len(polys)} fill polygons -> {len(geoms)} wall pieces after union')
rows = []
for gi, g in enumerate(geoms):
    for ring in [g.exterior] + list(g.interiors):
        c = list(ring.coords)
        # orientation: shapely exterior may be CW or CCW; get outward normal by testing a point
        for i in range(len(c) - 1):
            (x0, y0), (x1, y1) = c[i], c[i + 1]
            L = math.hypot(x1 - x0, y1 - y0)
            if not (0.03 <= L <= 0.55):
                continue
            mx, my = (x0 + x1) / 2, (y0 + y1) / 2
            if win and not (win[0] <= mx <= win[2] and win[1] <= my <= win[3]):
                continue
            nx, ny = (y1 - y0) / L, -(x1 - x0) / L
            if g.contains(Point(mx + nx * 0.002, my + ny * 0.002)):
                nx, ny = -nx, -ny
            ray = LineString([(mx + nx * 0.001, my + ny * 0.001), (mx + nx * maxgap, my + ny * maxgap)])
            best = None
            for gj, h in enumerate(geoms):
                if ray.intersects(h):
                    inter = ray.intersection(h)
                    dd = Point(mx, my).distance(inter)
                    if best is None or dd < best[0]:
                        best = (dd, 'wall', gj)
            if G is not None and ray.intersects(G):
                dd = Point(mx, my).distance(ray.intersection(G))
                if best is None or dd < best[0]:
                    best = (dd, 'glass', -1)
            rows.append((round(mx, 3), round(my, 3), L, nx, ny, best, gi))
rows.sort()
for mx, my, L, nx, ny, best, gi in rows:
    dirn = {(1, 0): 'E', (-1, 0): 'W', (0, 1): 'N', (0, -1): 'S'}.get((round(nx), round(ny)), f'({nx:.2f},{ny:.2f})')
    if best is None:
        hit = 'nothing within %.1f' % maxgap
    else:
        hit = f"{best[1]} at {best[0]:.4f}"
    print(f"cap mid ({mx:.4f},{my:.4f}) len {L:.3f} faces {dirn:12} -> {hit}")
