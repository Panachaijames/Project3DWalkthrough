"""Print every vertex of the A-WALL / S-COLS solid-fill loops that touch a box (labeller 2's helper).
python -B loops.py x0,y0,x1,y1 [layers]"""
import os, pickle, sys
from pathlib import Path
x0, y0, x1, y1 = (float(v) for v in sys.argv[1].split(','))
lays = set((sys.argv[2] if len(sys.argv) > 2 else 'A-WALL,S-COLS').split(','))
D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
for d in D['items']:
    if d['lay'] not in lays or 'loops' not in d: continue
    for l in d['loops']:
        xs = [p[0] for p in l]; ys = [p[1] for p in l]
        if min(xs) <= x1 and max(xs) >= x0 and min(ys) <= y1 and max(ys) >= y0:
            print(d['lay'], d.get('h'), f'x {min(xs):.4f}..{max(xs):.4f} y {min(ys):.4f}..{max(ys):.4f}', ' '.join(f'({p[0]:.4f},{p[1]:.4f})' for p in l))
