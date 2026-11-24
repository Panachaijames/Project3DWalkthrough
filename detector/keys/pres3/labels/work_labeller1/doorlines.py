"""Labeller 1 (pres3): dump every item on the door layers (A-DOOR, A-DOOR-FRAM, A-DOOR-HDLN) and every INSERT with a
door-like or glass-like name, sorted by position, so that each can be tied to a wall gap.

  python -B doorlines.py [x0,y0,x1,y1]
"""
import math, sys
from load import items, pts, bbox

win = [float(v) for v in sys.argv[1].split(',')] if len(sys.argv) > 1 else None
DOOR = {'A-DOOR', 'A-DOOR-FRAM', 'A-DOOR-HDLN'}
rows = []
for d in items():
    P = pts(d)
    if not P:
        continue
    a, b, c, e = bbox(P)
    if win and not (a <= win[2] and c >= win[0] and b <= win[3] and e >= win[1]):
        continue
    if d['t'] == 'INSERT':
        n = d.get('name', '')
        if any(k in n.upper() for k in ('DOOR', 'SLID', 'SWING', 'GLAZ', 'SHOWER', 'D1-', 'FOLD', 'WINDOW', 'PANEL', 'MULLION')):
            rows.append((a, b, f"INSERT {d['lay']:12} {n[:70]} ins ({d['ins'][0]:.4f},{d['ins'][1]:.4f}) rot {d.get('rot')} "
                                 f"sx {d.get('sx')} sy {d.get('sy')} depth {d['depth']}"))
        continue
    if d['lay'] not in DOOR:
        continue
    L = sum(math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) for i in range(len(P) - 1))
    s = ' '.join(f'({p[0]:.4f},{p[1]:.4f})' for p in P) if len(P) <= 4 else f'{len(P)} pts'
    rows.append((a, b, f"{d['t']:10} {d['lay']:12} lt={d.get('lt',''):16} len {L:.3f} x {a:.4f}..{c:.4f} y {b:.4f}..{e:.4f} {s} "
                       f"h={d['h']} d={d['depth']}"))
rows.sort()
print(len(rows), 'rows')
for a, b, s in rows:
    print(s)
