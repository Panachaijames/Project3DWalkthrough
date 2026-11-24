"""Labeller 1 (pres3): every arc (and circle-like flattened curve) of door size on any layer, fitted from the cache.

The cache flattens ARC items to point lists; the centre and radius are fitted from the first, middle and last points,
the sweep from the start and end angles. Prints layer, linetype, centre, radius, sweep, the two ends and the insert path.

  python -B arcs.py [--rmin 0.25] [--rmax 2.0]
"""
import math, sys
from load import items

args = sys.argv[1:]
rmin, rmax = 0.25, 2.0
if '--rmin' in args:
    i = args.index('--rmin'); rmin = float(args[i + 1])
if '--rmax' in args:
    i = args.index('--rmax'); rmax = float(args[i + 1])


def circ(p1, p2, p3):
    ax, ay = p1; bx, by = p2; cx, cy = p3
    d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    if abs(d) < 1e-12:
        return None
    ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    return ux, uy, math.hypot(ax - ux, ay - uy)


rows = []
for d in items():
    if d['t'] != 'ARC':
        continue
    P = d['pts']
    if len(P) < 3:
        continue
    c = circ(P[0], P[len(P) // 2], P[-1])
    if not c:
        continue
    ux, uy, r = c
    if not (rmin <= r <= rmax):
        continue
    sweep = 0.0
    for i in range(len(P) - 1):
        a0 = math.atan2(P[i][1] - uy, P[i][0] - ux); a1 = math.atan2(P[i + 1][1] - uy, P[i + 1][0] - ux)
        da = a1 - a0
        while da > math.pi: da -= 2 * math.pi
        while da < -math.pi: da += 2 * math.pi
        sweep += da
    rows.append((d['lay'], ux, uy, r, math.degrees(abs(sweep)), P[0], P[-1], d))
rows.sort(key=lambda r: (r[0], r[1], r[2]))
print(len(rows), f'arcs r {rmin}-{rmax}')
for lay, ux, uy, r, sw, p0, p1, d in rows:
    print(f"{lay:14} lt={d.get('lt',''):18} c ({ux:.4f},{uy:.4f}) r {r:.3f} sweep {sw:5.1f}  ends ({p0[0]:.4f},{p0[1]:.4f}) "
          f"({p1[0]:.4f},{p1[1]:.4f}) h={d['h']} {('in ' + d['path'][-40:]) if d.get('path') else 'top'}")
