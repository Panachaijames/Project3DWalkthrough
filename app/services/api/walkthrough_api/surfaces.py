"""The finish surfaces of a version (step FV, docs/fv/FV-DESIGN.md FV-3.3; the main session, 14 Dec 2026): per room (the
model's `spaces`), the floor, the ceiling and the wall faces that finishes apply to, computed once per model from its parts
and openings, cached by the model's sha1, served by getFinishSurfaces, drawn by the viewer, built by the 3ds Max additions and
embedded in the offline file. Plain Python, no shapely (the API never imports the builder). Format `finish-surfaces/1`
(contracts.ts FinishSurfaces):

    rooms[{id, floor, name, at, o, h, ceilingZ, faces[{at, n, a, b, pieces[[s0, s1, z0, z1]]}]}]

model frame (the parts' x, y) but for the keys `at` (drawing frame = model + offset, to the mm), which the saved finishes
are matched by (fv_finishes.py, the viewer's scene/match.ts).

1. **The room's key** `at`: its outline's centroid when that lies inside the room (inside `o`, in none of `h`), else the
   middle of the longest stretch of the line y = centroid's y that lies inside it.
2. **The ceiling** `ceilingZ` (metres above the floor's level): when the space has `ceiling` true and a ceiling part of its
   floor holds the room's key point, that part's underside z0 - 3 mm; else null.
3. **The faces**: each ring of the space (the outline, then the holes) is walked edge by edge. An edge runs along structure
   when its middle lies within 2 cm of the boundary of a wall-like part of the floor (WALL_KINDS: the looks' walls group,
   and columns and posts, whose faces in a room take the room's walls finish) and the point 5 cm outwards from the room is
   inside that part. Glass, panes, railings, door closings and open sides are not faces. Consecutive such edges whose
   directions differ by at most 2 degrees make one face: from the first edge's start `a` to the last one's end `b` (a ring
   is started where a face begins, so none is split at the ring's first vertex). Faces shorter than 5 cm are left out.
   `n` the inward normal of a -> b (to 0.001); `at` the face's middle 3 mm into the room (drawing frame, to the mm).
4. **The pieces** [s0, s1, z0, z1] (metres along a -> b; heights above the floor level, to the mm): from 0 to the ceiling
   (`ceilingZ`) or, without one, the floor's wall height; cut at each opening of the floor whose normal is within 10 degrees
   of the face's (either way) and whose centre lies within half its wall's thickness + 5 cm of the face line (the opening's
   point is on the wall's middle line: a reading of FV-3.3's "within 5 cm of the face line", docs/contract-issues/FV2.md)
   and over the face (its width overlapping 0 - L): a door or a passage is a full-height gap of its width; a window keeps
   the wall below its sill and above its head (sill default 0.9 m, head the model's doorHeadDefault). Pieces narrower or
   lower than 1 cm are dropped.

`surfaces_of(model)` is the pure computation; `cached(cache_dir, model_sha1, model)` reads or writes
<cache>/surfaces/<sha1>-<ALGORITHM>.json (compact JSON; a new ALGORITHM number when the rules change).
"""
from __future__ import annotations

import json
import math
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from .jsonio import atomic_write_bytes

SURFACES_FORMAT = 'finish-surfaces/1'
ALGORITHM = 1
WALL_KINDS = frozenset({'wall', 'sill', 'parapet', 'low', 'builtin', 'column', 'post'})
NEAR = 0.02
OUTWARDS = 0.05
MERGE_DEG = 2.0
INTO = 0.003
CEILING_GAP = 0.003
FACE_MIN = 0.05
OPENING_NEAR = 0.05
OPENING_TURN_DEG = 10.0
PIECE_MIN = 0.01
SILL_DEFAULT = 0.9
HEAD_DEFAULT = 2.1

Pt = tuple[float, float]


# ---------------------------------------------------------------------------------------------------- geometry
def _ring(raw: Any) -> list[Pt]:
    pts = [(float(p[0]), float(p[1])) for p in raw]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    return pts


def area2(ring: Sequence[Pt]) -> float:
    """Twice the signed area (positive: counter-clockwise)."""
    s = 0.0
    for i in range(len(ring)):
        x0, y0 = ring[i - 1]
        x1, y1 = ring[i]
        s += x0 * y1 - x1 * y0
    return s


def inside(ring: Sequence[Pt], x: float, y: float) -> bool:
    """Even-odd (the same formula as fv_finishes.inside_ring)."""
    c = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def in_area(o: Sequence[Pt], holes: Sequence[Sequence[Pt]], x: float, y: float) -> bool:
    return inside(o, x, y) and not any(inside(h, x, y) for h in holes)


def _seg_dist(px: float, py: float, a: Pt, b: Pt) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    ll = dx * dx + dy * dy
    t = 0.0 if ll == 0 else max(0.0, min(1.0, ((px - a[0]) * dx + (py - a[1]) * dy) / ll))
    return math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))


def boundary_dist(rings: Sequence[Sequence[Pt]], x: float, y: float) -> float:
    best = math.inf
    for r in rings:
        for i in range(len(r)):
            d = _seg_dist(x, y, r[i - 1], r[i])
            if d < best:
                best = d
    return best


def centroid(ring: Sequence[Pt]) -> Pt:
    a = area2(ring)
    if a == 0:
        return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))
    cx = cy = 0.0
    for i in range(len(ring)):
        x0, y0 = ring[i - 1]
        x1, y1 = ring[i]
        k = x0 * y1 - x1 * y0
        cx += (x0 + x1) * k
        cy += (y0 + y1) * k
    return (cx / (3 * a), cy / (3 * a))


def key_point(o: Sequence[Pt], holes: Sequence[Sequence[Pt]]) -> Pt:
    """1: the centroid when inside, else the middle of the longest inside stretch of the centroid's horizontal line."""
    cx, cy = centroid(o)
    if in_area(o, holes, cx, cy):
        return (cx, cy)
    xs: list[float] = []
    for r in (o, *holes):
        for i in range(len(r)):
            (x0, y0), (x1, y1) = r[i - 1], r[i]
            if (y0 > cy) != (y1 > cy):
                xs.append(x0 + (cy - y0) * (x1 - x0) / (y1 - y0))
    xs.sort()
    best: Pt | None = None
    longest = -1.0
    for i in range(0, len(xs) - 1, 2):
        if xs[i + 1] - xs[i] > longest:
            longest = xs[i + 1] - xs[i]
            best = ((xs[i] + xs[i + 1]) / 2, cy)
    return best if best is not None else (cx, cy)


class _Part:
    __slots__ = ('o', 'h', 'box', 'z0')

    def __init__(self, p: Mapping[str, Any]) -> None:
        self.o = _ring(p['o'])
        self.h = [_ring(h) for h in p.get('h') or ()]
        xs = [q[0] for q in self.o]
        ys = [q[1] for q in self.o]
        self.box = (min(xs), min(ys), max(xs), max(ys))
        self.z0 = float(p.get('z0', 0.0))

    def near(self, x: float, y: float, m: float) -> bool:
        b = self.box
        return b[0] - m <= x <= b[2] + m and b[1] - m <= y <= b[3] + m

    def holds(self, x: float, y: float) -> bool:
        return self.near(x, y, 0.0) and in_area(self.o, self.h, x, y)


def _r(v: float, nd: int = 3) -> float:
    out = round(v, nd)
    return 0.0 if out == 0 else out


# ---------------------------------------------------------------------------------------------------- faces
def _along(walls: Sequence[_Part], a: Pt, b: Pt, inward: Pt) -> bool:
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    ox, oy = mx - inward[0] * OUTWARDS, my - inward[1] * OUTWARDS
    for w in walls:
        if not w.near(mx, my, OUTWARDS + NEAR):
            continue
        if boundary_dist((w.o, *w.h), mx, my) <= NEAR and in_area(w.o, w.h, ox, oy):
            return True
    return False


def _unit_left(a: Pt, b: Pt) -> Pt | None:
    dx, dy = b[0] - a[0], b[1] - a[1]
    ll = math.hypot(dx, dy)
    return None if ll == 0 else (-dy / ll, dx / ll)


def ring_faces(ring: Sequence[Pt], room_left: bool, walls: Sequence[_Part]) -> list[tuple[Pt, Pt]]:
    """3: the faces of one ring, each (a, b) with the room on the left of a -> b when room_left, else on its right."""
    n = len(ring)
    if n < 2:
        return []
    edges = [(ring[i], ring[(i + 1) % n]) for i in range(n)]
    painted: list[bool] = []
    for a, b in edges:
        left = _unit_left(a, b)
        if left is None:
            painted.append(False)
            continue
        inward = left if room_left else (-left[0], -left[1])
        painted.append(_along(walls, a, b, inward))

    def same_line(i: int, j: int) -> bool:
        (a0, b0), (a1, b1) = edges[i], edges[j]
        t0 = math.atan2(b0[1] - a0[1], b0[0] - a0[0])
        t1 = math.atan2(b1[1] - a1[1], b1[0] - a1[0])
        d = abs((t1 - t0 + math.pi) % (2 * math.pi) - math.pi)
        return math.degrees(d) <= MERGE_DEG

    if not any(painted):
        return []
    # start where a face begins: an edge that is painted and does not continue the edge before it
    start = next((i for i in range(n) if painted[i] and not (painted[i - 1] and same_line(i - 1, i))), None)
    if start is None:                                    # one closed face all round (a round column): cut at the vertex 0
        start = 0
    faces: list[tuple[Pt, Pt]] = []
    i, seen = start, 0
    while seen < n:
        if not painted[i]:
            i, seen = (i + 1) % n, seen + 1
            continue
        a = edges[i][0]
        b = edges[i][1]
        j = i
        while seen + 1 < n and painted[(j + 1) % n] and same_line(j, (j + 1) % n) and (j + 1) % n != start:
            j = (j + 1) % n
            seen += 1
            b = edges[j][1]
        faces.append((a, b) if room_left else (b, a))
        i, seen = (j + 1) % n, seen + 1
    return faces


def _cut(pieces: list[list[float]], g0: float, g1: float, keep_below: float | None, keep_above: float | None) -> list[list[float]]:
    out: list[list[float]] = []
    for s0, s1, z0, z1 in pieces:
        if g1 <= s0 or g0 >= s1:
            out.append([s0, s1, z0, z1])
            continue
        if g0 > s0:
            out.append([s0, g0, z0, z1])
        if g1 < s1:
            out.append([g1, s1, z0, z1])
        c0, c1 = max(s0, g0), min(s1, g1)
        if keep_below is not None and keep_below > z0:
            out.append([c0, c1, z0, min(z1, keep_below)])
        if keep_above is not None and keep_above < z1:
            out.append([c0, c1, max(z0, keep_above), z1])
    return out


def face_pieces(a: Pt, b: Pt, top: float, openings: Sequence[Mapping[str, Any]], head_default: float) -> list[list[float]]:
    """4: the face's pieces, cut at its openings."""
    length = math.hypot(b[0] - a[0], b[1] - a[1])
    ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
    nx, ny = -uy, ux
    cos_max = math.cos(math.radians(OPENING_TURN_DEG))
    pieces: list[list[float]] = [[0.0, length, 0.0, top]]
    for op in openings:
        onx, ony = float(op.get('nx', 0.0)), float(op.get('ny', 0.0))
        ol = math.hypot(onx, ony)
        if ol == 0 or abs(onx * nx + ony * ny) / ol < cos_max:
            continue
        px, py = float(op['x']) - a[0], float(op['y']) - a[1]
        thick = op.get('wallThickness')
        reach = (float(thick) / 2 if isinstance(thick, int | float) and thick > 0 else 0.0) + OPENING_NEAR
        if abs(px * nx + py * ny) > reach:
            continue
        s = px * ux + py * uy
        half = float(op.get('width', 0.0)) / 2
        g0, g1 = s - half, s + half
        if g1 <= 0 or g0 >= length or half <= 0:
            continue
        if op.get('kind') == 'window':
            sill = op.get('sill')
            head = op.get('head')
            pieces = _cut(pieces, g0, g1, float(sill) if isinstance(sill, int | float) else SILL_DEFAULT,
                          float(head) if isinstance(head, int | float) else head_default)
        else:
            pieces = _cut(pieces, g0, g1, None, None)
    kept = []
    for s0, s1, z0, z1 in pieces:
        s0, s1 = max(0.0, s0), min(length, s1)
        if s1 - s0 >= PIECE_MIN and z1 - z0 >= PIECE_MIN:
            kept.append([_r(s0), _r(s1), _r(z0), _r(z1)])
    kept.sort(key=lambda p: (p[0], p[2]))
    return kept


# ---------------------------------------------------------------------------------------------------- the model
def surfaces_of(model: Mapping[str, Any]) -> dict[str, Any]:
    """The finish surfaces of a model (the module's rules 1 - 4); rooms in the model's order of `spaces`."""
    off = model.get('offset') or (0.0, 0.0)
    ox, oy = float(off[0]), float(off[1])
    floors = {f['key']: f for f in model.get('floors') or ()}
    head_default = model.get('doorHeadDefault')
    head_default = float(head_default) if isinstance(head_default, int | float) else HEAD_DEFAULT
    walls: dict[str, list[_Part]] = {}
    ceilings: dict[str, list[_Part]] = {}
    for p in model.get('parts') or ():
        if p.get('kind') in WALL_KINDS:
            walls.setdefault(p['floor'], []).append(_Part(p))
        elif p.get('kind') == 'ceiling':
            ceilings.setdefault(p['floor'], []).append(_Part(p))
    openings: dict[str, list[Mapping[str, Any]]] = {}
    for op in model.get('openings') or ():
        openings.setdefault(op.get('floor'), []).append(op)
    rooms = []
    for sp in model.get('spaces') or ():
        fk = sp['floor']
        o = _ring(sp['o'])
        holes = [_ring(h) for h in sp.get('h') or ()]
        if len(o) < 3:
            continue
        kx, ky = key_point(o, holes)
        ceiling_z = None
        if sp.get('ceiling', True):
            part = next((c for c in ceilings.get(fk, ()) if c.holds(kx, ky)), None)
            if part is not None:
                ceiling_z = _r(part.z0 - CEILING_GAP)
        floor = floors.get(fk) or {}
        top = ceiling_z if ceiling_z is not None else float(floor.get('wallHeight', 3.0))
        faces = []
        ccw = area2(o) > 0
        for ring, room_left in ((o, ccw), *((h, area2(h) < 0) for h in holes)):
            for a, b in ring_faces(ring, room_left, walls.get(fk, ())):
                length = math.hypot(b[0] - a[0], b[1] - a[1])
                if length < FACE_MIN:
                    continue
                nx, ny = -(b[1] - a[1]) / length, (b[0] - a[0]) / length        # left of a -> b: into the room
                mx, my = (a[0] + b[0]) / 2 + nx * INTO, (a[1] + b[1]) / 2 + ny * INTO
                faces.append({'at': [_r(mx + ox), _r(my + oy)], 'n': [_r(nx), _r(ny)], 'a': [a[0], a[1]],
                              'b': [b[0], b[1]], 'pieces': face_pieces(a, b, top, openings.get(fk, ()), head_default)})
        rooms.append({'id': sp['id'], 'floor': fk, 'name': sp.get('name') or '', 'at': [_r(kx + ox), _r(ky + oy)],
                      'o': [list(p) for p in o], 'h': [[list(p) for p in h] for h in holes], 'ceilingZ': ceiling_z,
                      'faces': faces})
    return {'format': SURFACES_FORMAT, 'rooms': rooms}


def cached_bytes(cache_dir: Path, model_sha1: str, model: Mapping[str, Any]) -> bytes:
    """The surfaces as compact JSON bytes, read from or written to <cache_dir>/surfaces/<sha1>-<ALGORITHM>.json."""
    path = Path(cache_dir) / 'surfaces' / f'{model_sha1}-{ALGORITHM}.json'
    try:
        return path.read_bytes()
    except OSError:
        pass
    data = json.dumps(surfaces_of(model), separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        atomic_write_bytes(path, data)
    except OSError:
        pass                                             # a cache that cannot be written is computed again next time
    return data
