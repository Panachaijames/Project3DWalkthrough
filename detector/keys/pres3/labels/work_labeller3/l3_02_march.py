"""Labeller 3, step 2: walk every wall run end to end.

The wall solid W = union of every SOLID-fill loop on A-WALL, A-WALL-PATT and S-COLS (any depth). Each loop at least
40 mm thick is a wall piece: its long axis is the run's direction, its thickness the smaller side of its minimum
rotated rectangle. From each end of each piece the script marches along the axis in a band of 60 % of the piece's
thickness (centred on its centre line): it skips the material that continues the run, then measures the stretch with
no material up to 3.5 m (a GAP), or reports that no material comes within 3.5 m (an OPEN END). Gaps found from both
sides are merged. Output: l3_02_gaps.json and a table on stdout. Geometry only.

  python -B l3_02_march.py
"""
import json, math, os, pickle
from pathlib import Path
from shapely.geometry import Polygon, LineString, box
from shapely.ops import unary_union
from shapely import affinity

D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
LAYERS = ('A-WALL', 'A-WALL-PATT', 'S-COLS')
REACH = 3.5
EXT = (151.066, -117.775, 174.575, -104.699)

pieces = []
for d in D['items']:
    if d['t'] != 'HATCH' or d['lay'] not in LAYERS or not d.get('solid'):
        continue
    for k, l in enumerate(d['loops']):
        if len(l) < 3:
            continue
        p = Polygon(l)
        if not p.is_valid:
            p = p.buffer(0)
        if p.area < 1e-6:
            continue
        pieces.append({'lay': d['lay'], 'h': d['h'], 'loop': k, 'depth': d['depth'], 'poly': p})

W = unary_union([p['poly'] for p in pieces]).buffer(0.0005).buffer(-0.0005)
print(len(pieces), 'fill loops; W area', round(W.area, 3))


def rect_axes(p):
    r = p.minimum_rotated_rectangle
    c = list(r.exterior.coords)[:4]
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    if l1 >= l2:
        u = (e1[0] / l1, e1[1] / l1); L, t = l1, l2
    else:
        u = (e2[0] / l2, e2[1] / l2); L, t = l2, l1
    # canonical direction: +x, or +y for vertical
    if u[0] < -1e-9 or (abs(u[0]) < 1e-9 and u[1] < 0):
        u = (-u[0], -u[1])
    cx, cy = r.centroid.x, r.centroid.y
    return (cx, cy), u, L, t


def march(c, u, L, t, sign):
    """From the end at c + sign*L/2*u, march outward. Returns (s_gap_start, s_gap_end) measured from the piece's centre
    along sign*u, or (s_mat_end, None) for an open end."""
    n = (-u[1], u[0])
    half = 0.3 * t
    s0 = L / 2 - 0.01
    s1 = L / 2 + REACH
    # band polygon from s0 to s1 along sign*u, width 2*half about the centre line
    du = (sign * u[0], sign * u[1])
    pts = [(c[0] + du[0] * s0 + n[0] * half, c[1] + du[1] * s0 + n[1] * half),
           (c[0] + du[0] * s1 + n[0] * half, c[1] + du[1] * s1 + n[1] * half),
           (c[0] + du[0] * s1 - n[0] * half, c[1] + du[1] * s1 - n[1] * half),
           (c[0] + du[0] * s0 - n[0] * half, c[1] + du[1] * s0 - n[1] * half)]
    band = Polygon(pts)
    inter = band.intersection(W)
    geoms = [inter] if inter.geom_type == 'Polygon' else list(getattr(inter, 'geoms', []))
    iv = []
    for g in geoms:
        if g.is_empty or g.area < 1e-8:
            continue
        ss = [((x - c[0]) * du[0] + (y - c[1]) * du[1]) for x, y in g.exterior.coords]
        iv.append((min(ss), max(ss)))
    iv.sort()
    if not iv:
        return None
    cur = iv[0][1]
    if iv[0][0] > s0 + 0.002:
        cur = s0
    for a, b in iv[1:]:
        if a <= cur + 0.002:
            cur = max(cur, b)
        else:
            return (cur, a)
    return (cur, None)


gaps, opens = [], []
for i, pc in enumerate(pieces):
    c, u, L, t = rect_axes(pc['poly'])
    if t < 0.04 or L < 0.04:
        continue
    for sign in (1, -1):
        r = march(c, u, L, t, sign)
        if r is None:
            continue
        sa, sb = r
        du = (sign * u[0], sign * u[1])
        A = (c[0] + du[0] * sa, c[1] + du[1] * sa)
        if sb is None:
            opens.append({'piece': i, 'lay': pc['lay'], 'h': pc['h'], 'depth': pc['depth'], 't': round(t, 4),
                          'u': [round(u[0], 4), round(u[1], 4)], 'end': [round(A[0], 4), round(A[1], 4)]})
            continue
        B = (c[0] + du[0] * sb, c[1] + du[1] * sb)
        if sign < 0:
            A, B = B, A
        gaps.append({'piece': i, 'lay': pc['lay'], 'h': pc['h'], 'depth': pc['depth'], 't': round(t, 4),
                     'u': [round(u[0], 4), round(u[1], 4)],
                     'centre_line_through': [round(c[0], 4), round(c[1], 4)],
                     'a': [round(A[0], 4), round(A[1], 4)], 'b': [round(B[0], 4), round(B[1], 4)],
                     'width': round(math.hypot(B[0] - A[0], B[1] - A[1]), 4)})

# merge duplicates (same ends within 2 cm)
merged = []
for g in gaps:
    for m in merged:
        if (math.dist(g['a'], m['a']) < 0.02 and math.dist(g['b'], m['b']) < 0.02):
            m['found_from'].append(g['piece']); m['t_all'].append(g['t'])
            break
    else:
        merged.append(dict(g, found_from=[g['piece']], t_all=[g['t']]))
merged.sort(key=lambda g: (round(g['a'][1], 1), g['a'][0]))
for k, g in enumerate(merged):
    g['gid'] = f'G{k + 1:03d}'
    dirn = 'E-W' if abs(g['u'][0]) > 0.99 else ('N-S' if abs(g['u'][1]) > 0.99 else f"slant {math.degrees(math.atan2(g['u'][1], g['u'][0])):.1f}")
    g['dir'] = dirn
    print(f"{g['gid']} {dirn:11s} t {max(g['t_all']):.3f} a ({g['a'][0]:.4f},{g['a'][1]:.4f}) b ({g['b'][0]:.4f},{g['b'][1]:.4f}) w {g['width']:.4f}  from pieces {g['found_from']}")
print(len(merged), 'gaps')
om = []
for o in opens:
    if not any(math.dist(o['end'], m['end']) < 0.02 for m in om):
        om.append(o)
print()
for o in om:
    print(f"OPEN END t {o['t']:.3f} u {o['u']} at ({o['end'][0]:.4f},{o['end'][1]:.4f}) piece {o['piece']} {o['lay']} d{o['depth']}")
print(len(om), 'open ends')
json.dump({'gaps': merged, 'open_ends': om,
           'pieces': [{'i': i, 'lay': p['lay'], 'h': p['h'], 'loop': p['loop'], 'depth': p['depth'],
                       'bounds': [round(v, 4) for v in p['poly'].bounds]} for i, p in enumerate(pieces)]},
          open(Path(__file__).with_name('l3_02_gaps.json'), 'w'), indent=1)
