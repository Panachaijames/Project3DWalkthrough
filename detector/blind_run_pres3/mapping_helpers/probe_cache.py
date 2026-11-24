"""Small read-only queries on the drawing cache (prims.pkl, metres) used while writing the layer mapping of Pres-3.dwg.
Never reads the detector's output.

Usage: python -B probe_cache.py <prims.pkl> texts                       every text with its layer and place
       python -B probe_cache.py <prims.pkl> outside x0 y0 x1 y1          items with a point outside the box
       python -B probe_cache.py <prims.pkl> arcs [door layer,...]        door-size arcs (r 0.28-2 m, sweep 20-125 deg) off
                                                                         the door layers, and arc counts per layer
       python -B probe_cache.py <prims.pkl> items LAYER [LAYER ...]      every item of the layers with its points
"""
import collections, math, pickle, sys


def pts_of(d):
    return d.get('pts') or [q for l in d.get('loops', []) for q in l] or ([d['ins']] if 'ins' in d else [])


def circle3(p0, p1, p2):
    bx, by = p1[0] - p0[0], p1[1] - p0[1]
    cx, cy = p2[0] - p0[0], p2[1] - p0[1]
    d = 2 * (bx * cy - by * cx)
    if abs(d) < 1e-12: return None
    b2, c2 = bx * bx + by * by, cx * cx + cy * cy
    ux = (cy * b2 - by * c2) / d
    uy = (bx * c2 - cx * b2) / d
    return (p0[0] + ux, p0[1] + uy), math.hypot(ux, uy)


def main():
    D = pickle.load(open(sys.argv[1], 'rb'))
    cmd = sys.argv[2]
    if cmd == 'texts':
        for d in sorted((d for d in D['items'] if d.get('text')), key=lambda d: (-d['ins'][1], d['ins'][0])):
            print(f'{d["lay"][:30]:30} {d["t"]:6} ({d["ins"][0]:.2f}, {d["ins"][1]:.2f}) depth {d["depth"]}  {d["text"][:60]!r}')
    elif cmd == 'outside':
        x0, y0, x1, y1 = map(float, sys.argv[3:7])
        n = 0
        for d in D['items']:
            P = pts_of(d)
            if not P: continue
            xs = [p[0] for p in P]; ys = [p[1] for p in P]
            if min(xs) < x0 or max(xs) > x1 or min(ys) < y0 or max(ys) > y1:
                n += 1
                print(f'{d["t"]:10} {d["lay"][:28]:28} depth {d["depth"]} x {min(xs):.3f}..{max(xs):.3f} y {min(ys):.3f}..{max(ys):.3f} '
                      f'npts {len(P)} | {d["path"][:80]} | {d.get("text", "")[:30]} {d.get("name", "")[:40]}')
        print(f'items with a point outside x {x0}..{x1}, y {y0}..{y1}: {n}')
    elif cmd == 'arcs':
        door = tuple((sys.argv[3] if len(sys.argv) > 3 else 'A-DOOR,A-DOOR-HDLN').split(','))
        cnt = collections.Counter()
        for d in D['items']:
            if d['t'] != 'ARC' or len(d.get('pts', [])) < 3: continue
            P = d['pts']; c = circle3(P[0], P[len(P) // 2], P[-1])
            if not c: continue
            C, r = c
            a0 = math.atan2(P[0][1] - C[1], P[0][0] - C[0]); a1 = math.atan2(P[len(P) // 2][1] - C[1], P[len(P) // 2][0] - C[0])
            a2 = math.atan2(P[-1][1] - C[1], P[-1][0] - C[0])
            sw = math.degrees((a1 - a0) % (2 * math.pi)) + math.degrees((a2 - a1) % (2 * math.pi))
            if sw > 360: sw = 720 - sw
            size = 0.28 <= r <= 2.0 and 20 <= sw <= 125
            cnt[(d['lay'], 'door-size' if size else 'other')] += 1
            if size and d['lay'] not in door:
                print(f'{d["lay"]:28} centre ({C[0]:.2f}, {C[1]:.2f}) r {r:.3f} sweep {sw:.0f} lt {d.get("lt")} depth {d["depth"]} | {d["path"][:70]}')
        print()
        for k, v in sorted(cnt.items()): print(f'  {k[0]:30} {k[1]:10} {v}')
    elif cmd == 'items':
        want = set(sys.argv[3:])
        for d in D['items']:
            if d['lay'] in want:
                print(d['lay'], d['t'], 'closed' if d.get('closed') else '', d.get('lt', ''), 'depth', d['depth'],
                      [[round(a, 3) for a in p] for p in pts_of(d)][:16], d.get('text', ''))
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
