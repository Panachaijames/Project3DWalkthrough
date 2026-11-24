"""Labeller 1 (pres3): list every solid fill loop on A-WALL / S-COLS / A-WALL-PATT with its box, size and vertex count.

  python -B fills.py [x0,y0,x1,y1]
"""
import sys
from load import fills

box = None
if len(sys.argv) > 1:
    box = [float(v) for v in sys.argv[1].split(',')]
F = fills()
rows = []
for f in F:
    a, b, c, e = f['box']
    if box and not (a <= box[2] and c >= box[0] and b <= box[3] and e >= box[1]):
        continue
    rows.append((round(a, 3), round(b, 3), f))
rows.sort(key=lambda r: (r[0], r[1]))
print(len(rows), 'fill loops')
for _, _, f in rows:
    a, b, c, e = f['box']
    w, h = c - a, e - b
    print(f"{f['lay']:8} h={f['h']:>6} d={f['depth']} n={len(f['loop']):3}  x {a:.4f}..{c:.4f}  y {b:.4f}..{e:.4f}  "
          f"({w:.3f} x {h:.3f}) {('in ' + f['path'][:30]) if f['path'] else 'top'}")
