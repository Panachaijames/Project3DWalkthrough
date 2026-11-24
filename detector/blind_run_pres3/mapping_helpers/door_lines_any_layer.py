"""For each door-size swing arc on the door layers, list every layer that has a line along the leaf's closed (or open)
position, i.e. a line drawn across the doorway (extends blind_run_suite_revit/mapping_helpers/door_lines_on_0.py from
layer 0 to every layer).

Reads the drawing cache only (prims.pkl), never the detector's output.
Usage: python -B door_lines_any_layer.py <prims.pkl> [tolerance in m, default 0.04] [door layer,door layer,...]
"""
import collections, math, pickle, sys

TOL = float(sys.argv[2]) if len(sys.argv) > 2 else 0.04
DOOR = tuple((sys.argv[3] if len(sys.argv) > 3 else 'A-DOOR,A-DOOR-HDLN').split(','))


def circle3(p0, p1, p2):
    bx, by = p1[0] - p0[0], p1[1] - p0[1]
    cx, cy = p2[0] - p0[0], p2[1] - p0[1]
    d = 2 * (bx * cy - by * cx)
    if abs(d) < 1e-12: return None
    b2, c2 = bx * bx + by * by, cx * cx + cy * cy
    ux = (cy * b2 - by * c2) / d
    uy = (bx * c2 - cx * b2) / d
    return (p0[0] + ux, p0[1] + uy), math.hypot(ux, uy)


def cover(seg, line, tol=TOL, ang=3.0):
    (ax, ay), (bx, by) = seg
    L = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / L, (by - ay) / L
    (px, py), (qx, qy) = line
    l2 = math.hypot(qx - px, qy - py)
    if l2 < 1e-6: return 0.0
    if abs(ux * (qx - px) / l2 + uy * (qy - py) / l2) < math.cos(math.radians(ang)): return 0.0
    for x, y in ((px, py), (qx, qy)):
        if abs(-uy * (x - ax) + ux * (y - ay)) > tol: return 0.0
    s0, s1 = sorted(((px - ax) * ux + (py - ay) * uy, (qx - ax) * ux + (qy - ay) * uy))
    return max(0.0, min(L, s1) - max(0.0, s0)) / L


def main():
    D = pickle.load(open(sys.argv[1], 'rb'))
    by_layer = collections.defaultdict(list)
    for d in D['items']:
        if d['t'] in ('LINE', 'LWPOLYLINE', 'POLYLINE') and 'pts' in d:
            P = d['pts'] + ([d['pts'][0]] if d.get('closed') else [])
            by_layer[d['lay']] += list(zip(P, P[1:]))
        elif d['t'] == 'HATCH':
            for P in d.get('loops', []):
                if len(P) > 1: by_layer[d['lay'] + ' (fill edge)'] += list(zip(P + [P[0]], P[1:] + [P[0]]))
    rows = []
    for d in D['items']:
        if d['t'] != 'ARC' or d['lay'] not in DOOR or len(d.get('pts', [])) < 3: continue
        P = d['pts']
        c = circle3(P[0], P[len(P) // 2], P[-1])
        if not c: continue
        C, r = c
        if not 0.28 <= r <= 2.0: continue
        hits = []
        for k, end in enumerate((P[0], P[-1])):
            seg = (C, end)
            for lay, segs in by_layer.items():
                f = sum(cover(seg, s) for s in segs if min(s[0][0], s[1][0]) - TOL <= max(C[0], end[0]) and max(s[0][0], s[1][0]) + TOL >= min(C[0], end[0])
                        and min(s[0][1], s[1][1]) - TOL <= max(C[1], end[1]) and max(s[0][1], s[1][1]) + TOL >= min(C[1], end[1]))
                if f >= 0.8: hits.append(f'end{k}:{lay}={min(f, 9.99):.2f}')
        rows.append((round(C[0], 2), round(C[1], 2), round(r, 3), d['lay'], hits))
    print(f'door-size arcs on {DOOR}: {len(rows)}; per arc, the layers with a line along 80 % or more of the radius to either arc end'
          f' (within {TOL} m; 1.00 = one line along the whole leaf position)')
    for r in sorted(rows): print('  ', r)


if __name__ == '__main__':
    main()
