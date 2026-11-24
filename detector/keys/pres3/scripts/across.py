"""For each candidate door / passage place of places.py: the lines drawn across it (segments that lie within 0.30 m of
the place's line, run along it, and cover at least 60 % of the span a-b), by layer. From prims.pkl only.

  python -B across.py <prims.pkl>
"""
import math, pickle, sys, collections
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import places
D = pickle.load(open(sys.argv[1], 'rb'))
segs = []
for d in D['items']:
    if d['t'] == 'INSERT' or 'text' in d:
        continue
    for P in ([d['pts']] if 'pts' in d else d.get('loops', [])):
        if not P:
            continue
        PP = P + [P[0]] if (d.get('closed') or 'loops' in d) and len(P) > 2 else P
        for p, q in zip(PP, PP[1:]):
            segs.append((d['lay'], d['t'], d.get('lt'), p, q))
for pl in places.PLACES:
    if pl['line'] not in ('x', 'y'):
        continue
    at, a, b = pl['at'], min(pl['a'], pl['b']), max(pl['a'], pl['b'])
    span = b - a
    found = collections.Counter()
    for lay, t, lt, p, q in segs:
        if pl['line'] == 'y':
            if abs(p[1] - q[1]) > 0.01 or abs(p[1] - at) > 0.30:
                continue
            lo, hi = sorted((p[0], q[0])); off = p[1] - at
        else:
            if abs(p[0] - q[0]) > 0.01 or abs(p[0] - at) > 0.30:
                continue
            lo, hi = sorted((p[1], q[1])); off = p[0] - at
        cover = max(0.0, min(hi, b) - max(lo, a))
        if cover >= 0.6 * span:
            found[(lay, t, str(lt), round(off, 3), round(cover / span, 2))] += 1
    print(f"{pl['id']} ({pl['short']}) {pl['line']}={at} {a}..{b}")
    for k, n in sorted(found.items()):
        print(f"    {k[0]:12s} {k[1]:10s} lt={k[2]:14s} offset {k[3]:+.3f} covers {k[4]:.0%}  x{n}")
