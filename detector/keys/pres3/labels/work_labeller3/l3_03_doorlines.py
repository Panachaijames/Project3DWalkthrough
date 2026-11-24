"""Labeller 3, step 3: every item on a door layer (A-DOOR, A-DOOR-FRAM, A-DOOR-HDLN), clustered by place
(items whose boxes come within 0.15 m of each other join one cluster). For each cluster: its box, counts by layer and
type, the blocks it comes from, and the longest straight lines (leaves). Geometry only.

  python -B l3_03_doorlines.py
"""
import math, os, pickle
from collections import Counter, defaultdict
from pathlib import Path

D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
LAY = ('A-DOOR', 'A-DOOR-FRAM', 'A-DOOR-HDLN')
items = []
for d in D['items']:
    if d['lay'] not in LAY or d['t'] in ('INSERT', 'TEXT', 'MTEXT'):
        continue
    P = d.get('pts') or [q for l in d.get('loops', []) for q in l]
    if not P:
        continue
    xs = [p[0] for p in P]; ys = [p[1] for p in P]
    items.append((d, (min(xs), min(ys), max(xs), max(ys))))

# union-find clustering
par = list(range(len(items)))
def f(i):
    while par[i] != i:
        par[i] = par[par[i]]; i = par[i]
    return i
G = 0.15
for i in range(len(items)):
    bi = items[i][1]
    for j in range(i + 1, len(items)):
        bj = items[j][1]
        if bi[0] - G <= bj[2] and bj[0] - G <= bi[2] and bi[1] - G <= bj[3] and bj[1] - G <= bi[3]:
            par[f(i)] = f(j)
cl = defaultdict(list)
for i in range(len(items)):
    cl[f(i)].append(i)
rows = []
for k, idx in cl.items():
    bb = [min(items[i][1][0] for i in idx), min(items[i][1][1] for i in idx), max(items[i][1][2] for i in idx), max(items[i][1][3] for i in idx)]
    rows.append((bb, idx))
rows.sort(key=lambda r: (round(-r[0][3], 1), r[0][0]))
for n, (bb, idx) in enumerate(rows):
    c = Counter(f"{items[i][0]['lay']}:{items[i][0]['t']}" for i in idx)
    blocks = Counter((items[i][0].get('path') or '(top level)').split('>')[-1][:60] for i in idx)
    print(f"C{n + 1:02d} box x {bb[0]:.4f}..{bb[2]:.4f} y {bb[1]:.4f}..{bb[3]:.4f}  n={len(idx)}  {dict(c)}")
    print(f"     blocks {dict(blocks)}")
    segs = []
    for i in idx:
        d = items[i][0]
        if d['t'] == 'LINE' or (d['t'] == 'LWPOLYLINE'):
            P = d['pts']
            for a, b in zip(P, P[1:]):
                L = math.dist(a, b)
                if L > 0.3:
                    segs.append((L, d['lay'], d.get('lt'), a, b))
    segs.sort(reverse=True)
    for L, lay, lt, a, b in segs[:8]:
        print(f"     line {L:.3f} {lay} lt={lt} ({a[0]:.4f},{a[1]:.4f})-({b[0]:.4f},{b[1]:.4f})")
print(len(rows), 'clusters')
