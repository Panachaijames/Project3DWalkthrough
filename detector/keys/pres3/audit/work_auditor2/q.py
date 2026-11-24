"""auditor2 helper: query the pres3 drawing cache (read only).

python -B q.py layers                       -> layer names, linetypes and item counts
python -B q.py box X0 Y0 X1 Y1 [LAYER ...]  -> every item touching the box (optionally only those layers)
python -B q.py inserts X0 Y0 X1 Y1          -> the INSERTs whose insert point lies in the box
"""
import pickle, sys, math
from collections import Counter

PKL = 'C:/Users/DWP2/AppData/Local/Temp/wt-h6/data/pres3/prims.pkl'


def load():
    with open(PKL, 'rb') as f:
        return pickle.load(f)


def pts_of(d):
    if 'pts' in d:
        return d['pts']
    if 'loops' in d:
        return [q for l in d['loops'] for q in l]
    if 'ins' in d:
        return [d['ins']]
    return []


def touches(d, box):
    x0, y0, x1, y1 = box
    P = pts_of(d)
    if not P:
        return False
    xs = [p[0] for p in P]; ys = [p[1] for p in P]
    return not (max(xs) < x0 or min(xs) > x1 or max(ys) < y0 or min(ys) > y1)


def fmt_pts(P, n=12):
    s = ' '.join(f'({p[0]:.4f},{p[1]:.4f})' for p in P[:n])
    if len(P) > n:
        s += f' ... +{len(P) - n} more; last ({P[-1][0]:.4f},{P[-1][1]:.4f})'
    return s


def describe(d):
    base = f"{d['t']:<10} lay={d['lay']:<28} dep={d['depth']} h={d['h']} path={d['path'][:90]}"
    if d['t'] == 'INSERT':
        return base + f" name={d['name']} ins=({d['ins'][0]:.4f},{d['ins'][1]:.4f}) rot={d['rot']} sx={d['sx']} sy={d['sy']}"
    if 'text' in d:
        return base + f" ins=({d['ins'][0]:.4f},{d['ins'][1]:.4f}) text={d['text'][:60]!r}"
    if 'loops' in d:
        return base + f" solid={d['solid']} pattern={d['pattern']} loops=" + ' | '.join(fmt_pts(l, 8) for l in d['loops'])
    return base + f" lt={d.get('lt')} closed={d.get('closed')} n={len(d['pts'])} pts=" + fmt_pts(d['pts'])


if __name__ == '__main__':
    D = load()
    items = D['items']
    cmd = sys.argv[1]
    if cmd == 'layers':
        c = Counter((d['lay'], d['t']) for d in items)
        lays = sorted(set(d['lay'] for d in items))
        for l in lays:
            print(f"{l:<40} lt={D['layers'].get(l)!s:<14} " + ', '.join(f'{t}:{n}' for (ll, t), n in sorted(c.items()) if ll == l))
    elif cmd == 'box':
        box = [float(v) for v in sys.argv[2:6]]
        only = sys.argv[6:]
        for d in items:
            if only and d['lay'] not in only:
                continue
            if d['t'] == 'INSERT':
                continue
            if touches(d, box):
                print(describe(d))
    elif cmd == 'inserts':
        box = [float(v) for v in sys.argv[2:6]]
        for d in items:
            if d['t'] == 'INSERT' and box[0] <= d['ins'][0] <= box[2] and box[1] <= d['ins'][1] <= box[3]:
                print(describe(d))
