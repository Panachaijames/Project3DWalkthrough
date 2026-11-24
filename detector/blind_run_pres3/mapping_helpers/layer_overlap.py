"""How much of one layer's linework is drawn again on other layers (for deciding a layer's role).

For every straight segment of the items on layer A (lines, polyline edges, closed outlines, hatch loop edges), measure the
fraction of its length that lies within TOL of a parallel segment of any item on the layers B (glob patterns allowed). Prints
the totals and, merged into runs, the segments of A that are NOT drawn on B (position, length, item type, closed or open,
linetype), longest first. Reads the drawing cache only (prims.pkl, metres), never the detector's output.

Usage: python -B layer_overlap.py <prims.pkl> <layer A> <layer B pattern>[,<pattern>...] [--tol 0.02] [--min 0.05] [--box x0 y0 x1 y1]
"""
import fnmatch, math, pickle, sys
from collections import defaultdict


def segs_of(d):
    out = []
    polys = [d['pts']] if 'pts' in d else d.get('loops', [])
    for p in polys:
        if not p or len(p) < 2: continue
        closed = d.get('closed') or 'loops' in d
        P = p + [p[0]] if closed and len(p) > 2 else p
        for a, b in zip(P, P[1:]):
            if math.dist(a, b) > 1e-6: out.append((tuple(a), tuple(b)))
    return out


def covered(seg, cands, tol, ang=2.0):
    (ax, ay), (bx, by) = seg
    L = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / L, (by - ay) / L
    iv = []
    for (px, py), (qx, qy) in cands:
        l2 = math.hypot(qx - px, qy - py)
        if l2 < 1e-6: continue
        if abs(ux * (qx - px) / l2 + uy * (qy - py) / l2) < math.cos(math.radians(ang)): continue
        if abs(-uy * (px - ax) + ux * (py - ay)) > tol or abs(-uy * (qx - ax) + ux * (qy - ay)) > tol: continue
        s0, s1 = sorted(((px - ax) * ux + (py - ay) * uy, (qx - ax) * ux + (qy - ay) * uy))
        s0, s1 = max(0.0, s0), min(L, s1)
        if s1 > s0: iv.append((s0, s1))
    iv.sort()
    cov, cur0, cur1 = 0.0, None, None
    for s0, s1 in iv:
        if cur1 is None or s0 > cur1:
            if cur1 is not None: cov += cur1 - cur0
            cur0, cur1 = s0, s1
        else: cur1 = max(cur1, s1)
    if cur1 is not None: cov += cur1 - cur0
    return cov / L


def main():
    args = [a for a in sys.argv[1:]]
    tol, mn, box = 0.02, 0.05, None
    if '--tol' in args: i = args.index('--tol'); tol = float(args[i + 1]); del args[i:i + 2]
    if '--min' in args: i = args.index('--min'); mn = float(args[i + 1]); del args[i:i + 2]
    if '--box' in args: i = args.index('--box'); box = [float(v) for v in args[i + 1:i + 5]]; del args[i:i + 5]
    D = pickle.load(open(args[0], 'rb'))
    A = args[1]
    B = [p.upper() for p in args[2].split(',')]
    inb = lambda lay: any(fnmatch.fnmatchcase(lay.upper(), p) for p in B)
    grid = defaultdict(list)
    G = 0.5
    for d in D['items']:
        if inb(d['lay']) and d['lay'] != A:
            for s in segs_of(d):
                (ax, ay), (bx, by) = s
                for gx in range(math.floor(min(ax, bx) / G) - 1, math.floor(max(ax, bx) / G) + 2):
                    for gy in range(math.floor(min(ay, by) / G) - 1, math.floor(max(ay, by) / G) + 2):
                        grid[(gx, gy)].append(s)
    tot, cov_tot, unc = 0.0, 0.0, []
    for d in D['items']:
        if d['lay'] != A: continue
        for s in segs_of(d):
            (ax, ay), (bx, by) = s
            if box and not (box[0] <= min(ax, bx) and max(ax, bx) <= box[2] and box[1] <= min(ay, by) and max(ay, by) <= box[3]): continue
            L = math.dist(s[0], s[1])
            cands = set()
            for gx in range(math.floor(min(ax, bx) / G), math.floor(max(ax, bx) / G) + 1):
                for gy in range(math.floor(min(ay, by) / G), math.floor(max(ay, by) / G) + 1):
                    cands.update(grid.get((gx, gy), ()))
            f = covered(s, cands, tol) if cands else 0.0
            tot += L; cov_tot += f * L
            if (1 - f) * L >= mn: unc.append(((1 - f) * L, L, s, d['t'], d.get('closed') or 'loops' in d, d.get('lt', ''), d['depth']))
    print(f'layer {A!r}: {tot:.2f} m of segments, {cov_tot:.2f} m ({100 * cov_tot / max(tot, 1e-9):.0f} %) drawn again within {tol} m on {args[2]}')
    print(f'segments with {mn} m or more NOT drawn on {args[2]}: {len(unc)}, {sum(u[0] for u in unc):.2f} m')
    for u in sorted(unc, key=lambda u: -u[0])[:400]:
        (ax, ay), (bx, by) = u[2]
        print(f'  uncovered {u[0]:6.3f} of {u[1]:6.3f} m  ({ax:8.3f},{ay:9.3f})-({bx:8.3f},{by:9.3f})  {u[3]}{" closed" if u[4] else ""} lt={u[5]} depth={u[6]}')


if __name__ == '__main__':
    main()
