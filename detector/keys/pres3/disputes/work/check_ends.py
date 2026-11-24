"""A fourth check of the key's ends against the drawing's wall fills (held-out test step 4). It changes nothing.

  python -B check_ends.py [out.txt]        (default: check_ends_output.txt next to this file)

Needs OPENINGS_DATA = the work folder's data (drawing.json). Reads ../../pres3.json (the key) and prims.pkl from
$OPENINGS_DATA/pres3. No detector output is read and no detector code is run.

The wall material W is the union of every solid fill loop on A-WALL, A-WALL-PATT and S-COLS: in this drawing the walls are
those fills (spec M1; layer 0 only repeats them as outlines). For every key opening it prints:
  dA, dB    the distance from each end to W, on the opening's line (0 = the end lies on a fill face there)
  pastA/B   the distance to W from the points 2 cm past each end, on the line
  xA, xB    the same two tests across the wall's band: the distance to W from the cross-section of the wall at each end
  xpA, xpB  (a segment square to the opening, as long as the entry's wallThickness, at least 0.10 m), and from the
            cross-section 2 cm past each end. On the line they fail where the wall's centre line runs into a pocket slot,
            a frame notch or the cavity of a double wall; across the band the wall-end face is found beside it
  through   the length of the opening's line, less 1 cm at each end, that runs through W (0 = no fill between the ends)
  band      the same for the two lines 3 cm either side of the opening's line (fill anywhere across the opening's band)
An opening passes when xA, xB, xpA and xpB are all within 2 mm and nothing runs through.
The names of the expected exceptions are printed with them: doors in glass screens are measured by the leaf (M3); doors cut
by the crop end beyond it (M4); facets end at the faces of the bounding wall material, past the mullion boxes (M5).
Then every arc of radius 0.28-2.0 m on A-DOOR, A-DOOR-HDLN and layer 0 (door swings and the like) is tied to the nearest
key opening: the distance from its centre (the hinge) to the opening's segment.
"""
import json, math, os, pickle, sys
from pathlib import Path
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
KEYF = HERE.parents[1] / 'pres3.json'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'check_ends_output.txt'
D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
key = json.load(open(KEYF, encoding='utf-8'))

polys = []
for d in D['items']:
    if d['t'] == 'HATCH' and d.get('solid') and d['lay'] in ('A-WALL', 'A-WALL-PATT', 'S-COLS'):
        for lp in d.get('loops', []):
            if len(lp) >= 3:
                pg = Polygon(lp)
                if not pg.is_valid: pg = pg.buffer(0)
                if pg.area > 0: polys.append(pg)
W = unary_union(polys)

lines = []
P = lines.append
P(f'Check of the ends of keys/pres3/pres3.json against the wall fills (union of {len(polys)} solid loops on A-WALL, '
  f'A-WALL-PATT, S-COLS; area {W.area:.3f} m2)')
P('id     place  kind     opt  width   dA     dB     pastA  pastB  xA     xB     xpA    xpB    through band   result note')


def unit(a, b):
    L = math.dist(a, b); return ((b[0] - a[0]) / L, (b[1] - a[1]) / L), L


EXPECT = {
    'glass': 'measured by the leaf in a glass screen (M3): an end at a hinge or a glass end, not at a fill',
    'crop': 'cut by the crop: b is the nominal end beyond the crop (M4)',
    'window': 'facet: ends at the bounding wall material past the mullion box or at a wedge (M5)',
}
rows = []
for o in key['openings']:
    a, b = o['a'], o['b']
    (ux, uy), L = unit(a, b)
    nx, ny = -uy, ux
    dA, dB = Point(a).distance(W), Point(b).distance(W)
    pa = Point(a[0] - 0.02 * ux, a[1] - 0.02 * uy).distance(W)
    pb = Point(b[0] + 0.02 * ux, b[1] + 0.02 * uy).distance(W)
    seg = LineString([(a[0] + 0.01 * ux, a[1] + 0.01 * uy), (b[0] - 0.01 * ux, b[1] - 0.01 * uy)])
    thr = seg.intersection(W).length
    band = max(LineString([(x + s * 0.03 * nx, y + s * 0.03 * ny) for x, y in seg.coords]).intersection(W).length
               for s in (-1, 1))
    h = max(o.get('wallThickness') or 0.10, 0.10) / 2

    def cross(p, off):
        cxp, cyp = p[0] + off * ux, p[1] + off * uy
        return LineString([(cxp - h * nx, cyp - h * ny), (cxp + h * nx, cyp + h * ny)]).distance(W)
    xA, xB, xpA, xpB = cross(a, 0), cross(b, 0), cross(a, -0.02), cross(b, 0.02)
    note = []
    if o.get('host') == 'glass': note.append(EXPECT['glass'])
    if max(a[0], b[0]) > 174.5754 + 1e-6: note.append(EXPECT['crop'])
    if o['kind'] == 'window': note.append(EXPECT['window'])
    online = dA <= 0.002 and dB <= 0.002 and pa <= 0.002 and pb <= 0.002
    ok = xA <= 0.002 and xB <= 0.002 and xpA <= 0.002 and xpB <= 0.002 and thr <= 1e-6
    if ok and not online: note.append("on the line the wall's centre runs into a pocket slot, a frame notch or a cavity")
    rows.append((o, dA, dB, pa, pb, thr, band, ok, note, xA, xB, xpA, xpB, online))
    P(f"{o['id']:6} {o.get('place', ''):6} {o['kind']:8} {'opt' if o.get('optional') else '   '}  {math.dist(a, b):6.4f} "
      f"{dA:6.4f} {dB:6.4f} {pa:6.4f} {pb:6.4f} {xA:6.4f} {xB:6.4f} {xpA:6.4f} {xpB:6.4f} {thr:6.4f}  {band:6.4f} "
      f"{'ok  ' if ok else 'LOOK'}   {'; '.join(note)}")

P('')
sc = [r for r in rows if not r[0].get('optional')]
P(f"scored openings: {len(sc)}; with a wall-end face at both ends and wall material 2 cm past both (across the band, "
  f"<= 2 mm) and no fill between the ends: {sum(1 for r in sc if r[7])}; of them on the line itself: "
  f"{sum(1 for r in sc if r[13])}")
for r in sc:
    if not r[7]: P(f"  LOOK {r[0]['id']} ({r[0].get('place')}): xA {r[9]:.4f} xB {r[10]:.4f} xpA {r[11]:.4f} xpB {r[12]:.4f} through {r[5]:.4f}")
op = [r for r in rows if r[0].get('optional')]
P(f"optional openings: {len(op)}; the same test passed by {sum(1 for r in op if r[7])}")
P(f"fill between the ends on any key opening's line: {sum(1 for r in rows if r[5] > 1e-6)}")


def circle(p, q, r):
    ax, ay = p; bx, by = q; cx, cy = r
    d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    if abs(d) < 1e-12: return None
    ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    return (ux, uy), math.dist((ux, uy), p)


P('')
P('Arcs of radius 0.28-2.0 m on A-DOOR, A-DOOR-HDLN and layer 0, each tied to the nearest key opening (hinge = centre):')
P('layer        r      sweep  centre                  nearest  place   distance  line type')
segs = [(o, LineString([o['a'], o['b']])) for o in key['openings']]
n_arcs, far = 0, []
for d in D['items']:
    if d['t'] != 'ARC' or d['lay'] not in ('A-DOOR', 'A-DOOR-HDLN', '0'): continue
    pts = d['pts']
    if len(pts) < 3: continue
    c = circle(pts[0], pts[len(pts) // 2], pts[-1])
    if not c: continue
    (cx, cy), r = c
    if not 0.28 <= r <= 2.0: continue
    a0 = math.atan2(pts[0][1] - cy, pts[0][0] - cx); a1 = math.atan2(pts[-1][1] - cy, pts[-1][0] - cx)
    sweep = abs(math.degrees((a1 - a0 + math.pi) % (2 * math.pi) - math.pi))
    o, s = min(segs, key=lambda t: t[1].distance(Point(cx, cy)))
    dist = s.distance(Point(cx, cy))
    n_arcs += 1
    if dist > 0.15: far.append((d['lay'], r, cx, cy, o['id'], dist))
    P(f"{d['lay']:12} {r:6.3f} {sweep:6.1f}  ({cx:9.4f},{cy:9.4f})  {o['id']:7}  {o.get('place', ''):6}  {dist:7.4f}   {d.get('lt', '')}")
P(f'{n_arcs} arcs; {n_arcs - len(far)} have their centre within 0.15 m of a key opening; the others:')
for f in far: P(f'  {f[0]} r {f[1]:.3f} centre ({f[2]:.4f},{f[3]:.4f}): nearest {f[4]} at {f[5]:.3f} m')

OUT.write_text('\n'.join(lines) + '\n', encoding='utf-8')
print('\n'.join(lines))
