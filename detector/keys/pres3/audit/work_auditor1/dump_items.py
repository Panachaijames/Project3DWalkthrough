"""Auditor 1 helper: dump the drawing cache items that touch a box.

  python -B inspect.py X0 Y0 X1 Y1 [--layers L1,L2] [--types T1,T2] [--full]

Reads $OPENINGS_DATA/pres3/prims.pkl (read only).
"""
import os, pickle, sys, math
from collections import Counter

DATA = os.environ.get('OPENINGS_DATA', 'C:/Users/DWP2/AppData/Local/Temp/wt-h6/data')
P = os.path.join(DATA, 'pres3', 'prims.pkl')


def load():
    with open(P, 'rb') as f:
        D = pickle.load(f)
    return D


def bbox(d):
    pts = []
    if 'pts' in d:
        pts = d['pts']
    elif 'loops' in d:
        for l in d['loops']:
            pts += l
    elif 'ins' in d:
        pts = [d['ins']]
    if not pts:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def touches(d, box):
    b = bbox(d)
    if b is None:
        return False
    x0, y0, x1, y1 = box
    return not (b[2] < x0 or b[0] > x1 or b[3] < y0 or b[1] > y1)


def fmt_pts(pts, n=12):
    s = ' '.join(f'({p[0]:.4f},{p[1]:.4f})' for p in pts[:n])
    if len(pts) > n:
        s += f' ... [{len(pts)} pts] last ({pts[-1][0]:.4f},{pts[-1][1]:.4f})'
    return s


def main():
    args = sys.argv[1:]
    box = [float(a) for a in args[:4]]
    layers = None; types = None; full = '--full' in args
    if '--layers' in args:
        layers = set(args[args.index('--layers') + 1].split(','))
    if '--types' in args:
        types = set(args[args.index('--types') + 1].split(','))
    D = load()
    items = D['items']
    out = []
    for i, d in enumerate(items):
        if layers and d['lay'] not in layers:
            continue
        if types and d['t'] not in types:
            continue
        if not touches(d, box):
            continue
        out.append((i, d))
    out.sort(key=lambda t: (t[1]['lay'], t[1]['t']))
    for i, d in out:
        head = f"#{i} {d['t']} lay={d['lay']} depth={d.get('depth')} path={d.get('path')} h={d.get('h')}"
        if d['t'] == 'INSERT':
            head += f" name={d.get('name')} ins=({d['ins'][0]:.4f},{d['ins'][1]:.4f}) rot={d.get('rot')} sx={d.get('sx')} sy={d.get('sy')}"
            print(head); continue
        if 'text' in d:
            head += f" ins=({d['ins'][0]:.4f},{d['ins'][1]:.4f}) text={d['text']!r}"
            print(head); continue
        if 'pts' in d:
            head += f" closed={d.get('closed')} lt={d.get('lt')} n={len(d['pts'])}"
            print(head)
            print('    ', fmt_pts(d['pts'], 200 if full else 12))
        elif 'loops' in d:
            head += f" solid={d.get('solid')} pattern={d.get('pattern')} nloops={len(d['loops'])}"
            print(head)
            for l in d['loops']:
                print('     loop:', fmt_pts(l, 200 if full else 16))
    print(f'-- {len(out)} items')


if __name__ == '__main__':
    main()
