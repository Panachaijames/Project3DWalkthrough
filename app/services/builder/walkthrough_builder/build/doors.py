"""The door finder's second round in the builder (docs/doors/DESIGN.md DR-3.1, DR-3.2, DR-3.6, DR-3.7; owner O1).

    v2(X) -> bool                         the build reads with door finder 2 (options.openings 'v2'); every effect of
                                          door finder 2 is gated on it, so a build with openings missing, null or 'v1'
                                          gives today's outputs byte for byte (DRA-2)
    after_detect(F, raw, res, X, log)     right after a floor's detection (build/__init__.py, before read_floor): the
                                          items rule (e) read as loose furniture lose the wall role in F['items'] and
                                          F['src'] (DR-3.7, "one classification"), and the floor's swing items go to
                                          X.floor_info for the network (DR-3.6)
    m4_swings(items, others=()) -> {id}   M4's swing test (DR-3.6's fallback: lines staff set aside, which the finder never
                                          sees, and every line when extras() failed)
    added_records(F, mine) -> (ops, rows, segments)   the openings staff added by hand (DR-3.2.6, question 2)
    answered(row, segments) -> bool       a door-symbol row an added opening covers (DR-3.2.1)
    on_single_line(row, lines) -> bool    a door-symbol row standing on a wall drawn as a single line (OR, R5-1)

Identity, not keys. Door finder 2 names items by the app reader's keys (`d['k']`), and DR-3.6 / DR-3.7 match them "by
key". Here they are matched by identity instead, which gives the same items wherever there are keys and also works on a
cache with none (the prototype's prims.pkl, which the reference tests read): detect() gives each listed item's position
in the floor's raw item list (the per-item reading, in cache order), and the per-item reading F['items'] is that list
deduped by items.signature (first kept), so position j is F['items'][reading_index(raw)[0][j]]. F['src'] (the whole-
subtree reading, a separate list under area boxes) is matched by the signature of the items found, which both readings
compute on the same scaled and shifted points.
"""
from __future__ import annotations

import math

from shapely.geometry import LineString, Point
from shapely.ops import unary_union
from shapely.strtree import STRtree

from . import items as I
from .bank import circle3, polys

#: the roles whose continuous lines are the wall network's drawn strips (network.BOUND_ROLES; DR-3.6 acts on these)
BOUND_ROLES = frozenset({'wall', 'column', 'glass', 'window', 'screen'})
#: M4's swing test (DR-3.6): the arc's radius and sweep, and its leaf: a straight line or a thin rectangle from the arc's
#: centre (within LEAF_HINGE) to one of its ends (within LEAF_TIP), as long as the radius within max(8 cm, 12 %)
SWING_R = (0.28, 2.0)
SWING_SWEEP = (20.0, 125.0)
LEAF_HINGE = 0.06
LEAF_TIP = 0.10
LEAF_LEN = (0.08, 0.12)
LEAF_THIN = 0.08            # m: every point of a leaf lies this close to its line (a line, or a rectangle 15 - 70 mm thick)
LEAF_TYPES = ('LINE', 'LWPOLYLINE', 'POLYLINE')
#: an added opening (DR-3.2.6): the wall it crosses is found within this of its segment's middle, across it ...
ADD_REACH = 0.3
#: ... and the wall's section is this deep at most
ADD_DEPTH = 0.6
ADD_SUBTYPE = 'added by hand'
#: a door-symbol row is answered when both ends of its span lie this close to an added opening's segment (DR-3.2.1)
ANSWER_REACH = 0.3
#: two lines run along each other within this many degrees (a sliding leaf's row and a door added beside it; a symbol's span
#: and a single wall line)
ALONG_DEG = 3.0
#: a door-symbol row stands on a single wall line within this of the line, across it (OR, R5-1)
LINE_REACH = 0.10


def v2(X) -> bool:
    """Does this build read with door finder 2 (BuildSettings.options.openings 'v2')?"""
    return (getattr(X, 'options', None) or {}).get('openings') == 'v2'


# ------------------------------------------------------------------------------------------- after a floor's detection
def reading_index(raw: list[dict]) -> tuple[list[int], int]:
    """Position in the floor's raw item list -> index in its per-item reading (items.floor_items: deduped by signature,
    the first kept, in order) -> (the map, the reading's length)."""
    seen: dict = {}
    out = []
    for d in raw:
        s = I.signature(d)
        j = seen.get(s)
        if j is None:
            j = seen[s] = len(seen)
        out.append(j)
    return out, len(seen)


def no_wall(roles: frozenset) -> frozenset:
    """An item's builder roles without the wall role: context, as an `other` layer is (DR-2.5, DR-3.7)."""
    rest = frozenset(roles) - {'wall'}
    return rest or frozenset({'other'})


def after_detect(F: dict, raw: list[dict], res: dict, X, log=None) -> dict:
    """A door finder 2 floor right after its detection (module text) -> what was done: { swings, furniture } (counts;
    swings None when extras() failed). Sets X.floor_info[key]['swingItems'] (the ids of the floor's items extras() read
    as swings and their leaves; None when it failed: the network then tells them by M4's test)."""
    key = F['cfg']['key']
    info = X.floor_info.setdefault(key, {'shift': F.get('shift') or (0.0, 0.0), 'aside': []})
    pos, n = reading_index(raw)
    items = F['items']
    if n != len(items):                                    # never seen: the two readings are the same items, deduped alike
        if log:
            log(f'{F["cfg"]["name"]}: door finder 2 listed items the builder cannot find ({n} read, {len(items)} kept): '
                f'its swing and furniture items are matched by key')
        by_key = {d.get('k'): d for d in items if d.get('k') is not None}
        at = lambda j: by_key.get(raw[j].get('k'))         # noqa: E731
    else:
        at = lambda j: items[pos[j]]                       # noqa: E731
    swing_at = res.get('_swingAt')
    if swing_at is None:
        info['swingItems'] = None
    else:
        info['swingItems'] = {id(d) for d in (at(j) for j in swing_at) if d is not None}
    furniture = [d for d in (at(j) for j in res.get('_furnitureAt') or []) if d is not None]
    sigs = set()
    for d in furniture:
        if 'wall' in d['roles']:
            d['roles'] = no_wall(d['roles'])
        sigs.add(I.signature(d))
    if sigs and F['src'] is not items:
        for d in F['src']:
            if 'wall' in d['roles'] and I.signature(d) in sigs:
                d['roles'] = no_wall(d['roles'])
    return {'swings': None if swing_at is None else len(info['swingItems']), 'furniture': len(furniture)}


# ----------------------------------------------------------------------------------------------- M4's swing test
def arc_reading(d: dict):
    """An ARC item -> (centre, radius, sweep in degrees, first end, last end), or None. The circle through its first,
    middle and last points; the sweep summed along its points (M4)."""
    p = d.get('pts') or []
    if d.get('t') != 'ARC' or len(p) < 3:
        return None
    c = circle3(tuple(p[0]), tuple(p[len(p) // 2]), tuple(p[-1]))
    if not c:
        return None
    (cx, cy), r = c
    prev = math.atan2(p[0][1] - cy, p[0][0] - cx)
    tot = 0.0
    for q in p[1:]:
        a = math.atan2(q[1] - cy, q[0] - cx)
        tot += (a - prev + math.pi) % (2 * math.pi) - math.pi
        prev = a
    return (cx, cy), r, abs(math.degrees(tot)), (float(p[0][0]), float(p[0][1])), (float(p[-1][0]), float(p[-1][1]))


def _leaf_of(d: dict, c, r: float, ends) -> bool:
    """Is item d a swing's leaf for the arc (centre c, radius r, ends): a straight line or a thin rectangle from the
    centre (a point within LEAF_HINGE) to one of the arc's ends (its far point within LEAF_TIP), as long as the radius
    within max(8 cm, 12 %)?"""
    pts = [(float(x), float(y)) for x, y in d['pts']]
    if not any(math.dist(q, c) <= LEAF_HINGE for q in pts):
        return False
    far = max(pts, key=lambda q: math.dist(q, c))
    L = math.dist(far, c)
    if L < 1e-6 or abs(L - r) > max(LEAF_LEN[0], LEAF_LEN[1] * r):
        return False
    if min(math.dist(far, e) for e in ends) > LEAF_TIP:
        return False
    ux, uy = (far[0] - c[0]) / L, (far[1] - c[1]) / L
    return all(abs((q[0] - c[0]) * uy - (q[1] - c[1]) * ux) <= LEAF_THIN for q in pts)


def m4_swings(items, others=()) -> set[int]:
    """M4's swing test (DR-3.6) -> the ids of the arcs among `items` read as door swings, and of their leaves (among
    `items` and `others`). An arc: an ARC item on a wall, column, glass, window or screen layer (the roles whose lines
    the network draws), continuous, r 0.28 - 2.0 m, sweep 20 - 125 degrees, with a leaf (_leaf_of)."""
    arcs = [d for d in items if d.get('t') == 'ARC' and (d['roles'] & BOUND_ROLES) and 'ignore' not in d['roles']
            and d.get('cont')]
    if not arcs:
        return set()
    pool = [d for d in list(items) + list(others)
            if d.get('t') in LEAF_TYPES and len(d.get('pts') or []) >= 2 and 'ignore' not in d['roles']]
    if not pool:
        return set()
    tree = STRtree([LineString(d['pts']) for d in pool])
    out: set[int] = set()
    for a in arcs:
        g = arc_reading(a)
        if g is None:
            continue
        c, r, sweep, e0, e1 = g
        if not (SWING_R[0] <= r <= SWING_R[1] and SWING_SWEEP[0] <= sweep <= SWING_SWEEP[1]):
            continue
        for k in sorted(int(i) for i in tree.query(Point(c).buffer(LEAF_HINGE))):
            d = pool[k]
            if d is a or not _leaf_of(d, c, r, (e0, e1)):
                continue
            out.add(id(a))
            out.add(id(d))
            break
    return out


# --------------------------------------------------------------------------------------- openings added by hand (Q2)
def wall_section(W, a, b):
    """The wall an added opening a-b crosses (DR-3.2.6): the section of the wall solid W through the segment's middle,
    perpendicular to it, ADD_DEPTH deep at most, holding the middle or found within ADD_REACH of it -> (the offset of
    its centre line from the segment along the left normal, its thickness), or None."""
    L = math.dist(a, b)
    if L < 0.01 or W is None or W.is_empty:
        return None
    ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
    nx, ny = -uy, ux
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    R = ADD_REACH + ADD_DEPTH + 0.05
    cut = LineString([(mx - nx * R, my - ny * R), (mx + nx * R, my + ny * R)]).intersection(W)
    cands = []
    for seg in _lines(cut):
        cs = list(seg.coords)
        s = sorted((q[0] - mx) * nx + (q[1] - my) * ny for q in (cs[0], cs[-1]))
        s0, s1 = s[0], s[-1]
        if s0 <= -R + 1e-6 or s1 >= R - 1e-6:              # runs on past the search: no section within reach
            continue
        t = s1 - s0
        if t < 0.01 or t > ADD_DEPTH + 1e-9:
            continue
        gap = 0.0 if s0 <= 0.0 <= s1 else min(abs(s0), abs(s1))
        if gap > ADD_REACH + 1e-9:
            continue
        cands.append((round(gap, 6), round(abs((s0 + s1) / 2), 6), s0, s1))
    if not cands:
        return None
    _gap, _off, s0, s1 = min(cands)
    return (s0 + s1) / 2, s1 - s0


def _lines(g) -> list:
    if g is None or g.is_empty:
        return []
    if g.geom_type == 'LineString':
        return [g]
    return [x for y in getattr(g, 'geoms', []) for x in _lines(y)]


def added_records(F: dict, mine: list[tuple[int, dict]]) -> tuple[list[dict], list[dict], list[tuple]]:
    """The openings staff added by hand on one floor (DR-3.2.6) -> (records for F['ops'] in the build frame, the report's
    fixes.addedOpenings rows { fix, matched: the opening's id or None }, the built ones' segments in the floor's sheet
    frame: each as built and as staff drew it, so a door-symbol row is answered by either: OR, R1-4). mine: [(index in
    fixes.addedOpenings, the fix)] of the floor, in order. Each is moved onto the centre line of the wall it crosses
    (wall_section on the floor's wall solid F['W'] with its single-line walls F['S'], 0.06 m thick: OR, R5-1) and cut as
    a door or a window, `<floor>-A<nn>` (nn: its place among the floor's added openings), with the fix's head and sill
    (else the builder's rule for any door or window: the names, the floor's, the drawing's or the project's); with no
    wall within reach it is not built."""
    key = F['cfg']['key']
    s = F.get('shift') or (0.0, 0.0)
    walls = [p for w in (F.get('W') or []) + (F.get('S') or []) for p in polys(w)]
    W = unary_union(walls) if walls else None
    ops, rows, segs = [], [], []
    for n, (fi, f) in enumerate(mine, 1):
        a = (float(f['a'][0]) + s[0], float(f['a'][1]) + s[1])
        b = (float(f['b'][0]) + s[0], float(f['b'][1]) + s[1])
        sec = wall_section(W, a, b)
        if sec is None:
            rows.append({'fix': fi, 'matched': None})
            continue
        off, t = sec
        L = math.dist(a, b)
        nx, ny = -(b[1] - a[1]) / L, (b[0] - a[0]) / L
        a2 = [a[0] + nx * off, a[1] + ny * off]
        b2 = [b[0] + nx * off, b[1] + ny * off]
        rec = {'id': f'{key}-A{n:02d}', 'kind': f['kind'], 'subtype': ADD_SUBTYPE, 'a': a2, 'b': b2,
               'width': round(L, 3), 'wallThickness': round(t, 3), 'host': 'wall', 'hinge': None, 'swing': None,
               'confidence': 1.0, 'evidence': [ADD_SUBTYPE], 'eitherKind': False, 'glazing': None, 'added': fi}
        if f.get('head') is not None:
            rec['_head'] = float(f['head'])
        if f.get('sill') is not None:
            rec['_sill'] = float(f['sill'])
        ops.append(rec)
        rows.append({'fix': fi, 'matched': rec['id']})
        segs.append(((a2[0] - s[0], a2[1] - s[1]), (b2[0] - s[0], b2[1] - s[1])))
        segs.append(((float(f['a'][0]), float(f['a'][1])), (float(f['b'][0]), float(f['b'][1]))))   # as drawn (R1-4)
    return ops, rows, segs


def _frame(a, b):
    """The unit direction and length of the segment a-b, or None when it has none."""
    L = math.dist(a, b)
    if L < 1e-6:
        return None
    return ((b[0] - a[0]) / L, (b[1] - a[1]) / L), L


def answered(row: dict, segs: list[tuple]) -> bool:
    """A door-symbol row is answered when an added opening covers its span: both span ends within ANSWER_REACH of its
    segment (DR-3.2.1; the floor's sheet frame; segs: each built added opening as built and as drawn, OR R1-4). A
    sliding leaf's span is the leaf, which a leaf parked in its pocket holds beside the doorway: its row is answered
    too by an added opening along the same wall line (ALONG_DEG, both its ends within ANSWER_REACH of the span's line)
    that overlaps the span or has an end within ANSWER_REACH of one of the span's ends (OR, R1-2)."""
    sp = row.get('span')
    if not sp or not segs:
        return False
    p, q = Point(sp[0]), Point(sp[1])
    if any(LineString([a, b]).distance(p) <= ANSWER_REACH and LineString([a, b]).distance(q) <= ANSWER_REACH
           for a, b in segs):
        return True
    fr = _frame(sp[0], sp[1]) if row.get('kind') == 'sliding leaf' else None
    if fr is None:
        return False
    (ux, uy), L = fr
    cos_along = math.cos(math.radians(ALONG_DEG))
    for a, b in segs:
        g = _frame(a, b)
        if g is None or abs(g[0][0] * ux + g[0][1] * uy) < cos_along:
            continue
        if max(abs((x[0] - sp[0][0]) * -uy + (x[1] - sp[0][1]) * ux) for x in (a, b)) > ANSWER_REACH:
            continue
        t = sorted((x[0] - sp[0][0]) * ux + (x[1] - sp[0][1]) * uy for x in (a, b))
        if min(t[1], L) - max(t[0], 0.0) > 0 or min(abs(x - y) for x in t for y in (0.0, L)) <= ANSWER_REACH:
            return True
    return False


def sheet_lines(lines, shift) -> list:
    """Lines of the build frame (a floor's single-line walls, bank.read_floor's `singles_src`) -> the floor's sheet frame
    (less its shift), where the detector's rows are."""
    sx, sy = shift or (0.0, 0.0)
    return [LineString([(x - sx, y - sy) for x, y in g.coords]) for g in lines or [] if not g.is_empty]


def on_single_line(row: dict, lines) -> bool:
    """Does a door-symbol row stand on a wall drawn as a single line (OR, R5-1)? Its span runs along one of the floor's
    single wall lines (`lines`: LineStrings in the floor's sheet frame; the builder's single-line items, which the
    detector's wall solid does not hold): parallel within ALONG_DEG, both span ends within LINE_REACH of the line, over
    half of the span or more. Such a symbol stands at a wall: it gets a card (out/overlay.py), not the floor note."""
    sp = row.get('span')
    fr = _frame(sp[0], sp[1]) if sp else None
    if fr is None or not lines:
        return False
    (ux, uy), L = fr
    cos_along = math.cos(math.radians(ALONG_DEG))
    for g in lines:
        cs = list(g.coords)
        for c, d in zip(cs, cs[1:]):
            h = _frame(c, d)
            if h is None or abs(h[0][0] * ux + h[0][1] * uy) < cos_along:
                continue
            (vx, vy), _l = h
            if max(abs((x[0] - c[0]) * -vy + (x[1] - c[1]) * vx) for x in sp) > LINE_REACH:
                continue
            t = sorted((x[0] - sp[0][0]) * ux + (x[1] - sp[0][1]) * uy for x in (c, d))
            if min(t[1], L) - max(t[0], 0.0) >= 0.5 * L:
                return True
    return False
