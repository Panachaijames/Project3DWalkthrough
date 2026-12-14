"""The light fittings (step FV, docs/fv/FV-DESIGN.md FV-3.7; decisions docs/contract-issues/FV5.md part 2). Written by
the main session, 14 Dec 2026.

Read only with `BuildSettings.options.lights == 'read'` (contracts.NEW_LIGHTS), on the items of the layers whose STAFF role
is `light` (the builder role of such a layer is `other`, so the role is read from the settings' layer table itself).

* **An INSERT on a light layer is one fitting**; its kind from the block name's words (KIND_WORDS, first match wins), its
  place and size from what it draws, measured in its own turn (no drawing: its insertion point, 0.15 x 0.15 m). What it
  draws is not read again as loose items.
* **Loose items** (lines, arcs, circles, ellipses, polylines, splines; not inside a fitting): dashed linetypes are wiring and
  are skipped; the rest are grouped by touching bounds (3 cm). A group with a full circle or ellipse of at least 0.08 m: a
  downlight when the largest is up to 0.35 m, a ceiling light up to 1.2 m (larger: not a fitting). Else a closed rectangle
  at least 4 times as long as wide and at least 0.3 m long: a strip. Else nothing (lines alone are not fittings). A group
  wider than 2.5 m is split into its circles, each read by its own size.
* The counts are recorded as measured, never tuned to one drawing (detector/README.md's held-out rule).

Coordinates: drawing metres after the floor's alignment, as every reader of build/; model.assemble moves them into the
model frame and numbers them (finish()).
"""
from __future__ import annotations

import collections
import math
import re

from shapely.geometry import box as _box
from shapely.strtree import STRtree

from . import items as I

#: The kinds, in legend order: key -> (label, colour, mount, z mm). FV5.md part 2, decision 2.
KINDS = {
    'downlight': ('Downlights', '#fff1c8', 'ceiling', 0),
    'ceiling-light': ('Ceiling lights', '#ffe6a8', 'ceiling', 0),
    'pendant': ('Pendants', '#ffd98a', 'ceiling', 600),
    'chandelier': ('Chandeliers', '#ffcf6b', 'ceiling', 800),
    'wall-light': ('Wall lights', '#ffc58a', 'wall', 1800),
    'floor-lamp': ('Floor lamps', '#ffdca8', 'wall', 1500),
    'strip': ('Strip lights', '#eaf4ff', 'ceiling', 0),
    'spot': ('Spots', '#fff6dc', 'ceiling', 0),
    'light': ('Lights', '#fff0c4', 'ceiling', 0),
}
#: the size of a fitting that draws nothing of its own (m)
DEFAULT_SIZE = 0.15
#: loose items whose bounds come within this of each other are one group (m)
TOUCH = 0.03
#: a circle or ellipse smaller than this is a symbol, not a fitting (m)
MIN_ROUND = 0.08
#: the largest circle of a downlight, of a ceiling light (m)
DOWNLIGHT_MAX = 0.35
CEILING_MAX = 1.2
#: a group wider than this is split into its circles (m)
SPLIT_OVER = 2.5
#: a strip: a closed rectangle at least this many times as long as wide, and at least this long (m)
STRIP_RATIO = 4.0
STRIP_MIN = 0.3
#: the smallest side written (m): the model needs w, d > 0
MIN_SIDE = 0.01
ROUND_TYPES = ('CIRCLE', 'ELLIPSE')
DRAWN_TYPES = ('LINE', 'ARC', 'CIRCLE', 'ELLIPSE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE')


def on(X) -> bool:
    """Does this build read light fittings (BuildSettings.options.lights 'read')?"""
    return (getattr(X, 'options', None) or {}).get('lights') == 'read'


def light_layers(X) -> set[str]:
    """The layers staff marked `light` (exact names, as the settings list them)."""
    return {name for name, role in (X.settings.get('layers') or {}).items() if role == 'light'}


def kind_of_block(name: str) -> str:
    """A block name's kind by its words (FV-3.7): DOWN, DL: downlight; PEND: pendant; CHAND: chandelier; LAMP with FLOOR or
    STAND: floor lamp; WALL, SCONCE: wall light; STRIP, LINEAR, LED: strip; SPOT: spot; else light. Words are the name's
    runs of letters and digits, upper-cased; a long word counts when a word starts with it, DL and LED only whole."""
    words = [w for w in re.split(r'[^A-Z0-9]+', (name or '').upper()) if w]
    starts = lambda *p: any(w.startswith(x) for w in words for x in p)  # noqa: E731
    whole = lambda *p: any(w in p for w in words)  # noqa: E731
    if starts('DOWN') or whole('DL'):
        return 'downlight'
    if starts('PEND'):
        return 'pendant'
    if starts('CHAND'):
        return 'chandelier'
    if starts('LAMP') and starts('FLOOR', 'STAND'):
        return 'floor-lamp'
    if starts('WALL', 'SCONCE'):
        return 'wall-light'
    if starts('STRIP', 'LINEAR') or whole('LED'):
        return 'strip'
    if starts('SPOT'):
        return 'spot'
    return 'light'


def _bounds(points):
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return min(xs), min(ys), max(xs), max(ys)


def _insert_fitting(d, kids, key):
    """An INSERT -> a fitting: its drawing's bounds in its own turn (centre turned back into the drawing), else its
    insertion point and DEFAULT_SIZE."""
    rot = float(d.get('rot') or 0.0) % 360.0
    pts = [q for k in kids for q in I.drawn_points(k)]
    ox, oy = d['ins'][0], d['ins'][1]
    if pts:
        a = math.radians(-rot)
        ca, sa = math.cos(a), math.sin(a)
        local = [((x - ox) * ca - (y - oy) * sa, (x - ox) * sa + (y - oy) * ca) for x, y in pts]
        x0, y0, x1, y1 = _bounds(local)
        lx, ly = (x0 + x1) / 2, (y0 + y1) / 2
        b = math.radians(rot)
        x, y = ox + lx * math.cos(b) - ly * math.sin(b), oy + lx * math.sin(b) + ly * math.cos(b)
        w, dd = x1 - x0, y1 - y0
        if w < MIN_SIDE and dd < MIN_SIDE:
            w = dd = DEFAULT_SIZE
    else:
        x, y, w, dd = ox, oy, DEFAULT_SIZE, DEFAULT_SIZE
    return {'floor': key, 'kind': kind_of_block(d.get('name', '')), 'x': x, 'y': y, 'w': w, 'd': dd, 'rot': rot,
            'block': d.get('name', ''), 'layer': d['lay'], 'handle': d.get('h', ''), 'n': 1 + len(kids)}


def _round_size(d):
    """A full circle or ellipse -> its largest extent (m); else None."""
    if d['t'] not in ROUND_TYPES or not I.closed_ring(d):
        return None
    x0, y0, x1, y1 = _bounds(d['pts'])
    return max(x1 - x0, y1 - y0)


def _strip_box(d):
    """A closed rectangle at least STRIP_RATIO times as long as wide and STRIP_MIN long -> its box; else None."""
    ring = I.closed_ring(d)
    if not ring or d['t'] not in ('LWPOLYLINE', 'POLYLINE'):
        return None
    pts = ring[:-1] if math.dist(ring[0], ring[-1]) < 1e-3 else ring
    if len(pts) != 4:
        return None
    for i in range(4):                                   # right angles, within 1 degree
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % 4]
        u, v = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
        nu, nv = math.hypot(*u), math.hypot(*v)
        if nu < 1e-6 or nv < 1e-6 or abs(u[0] * v[0] + u[1] * v[1]) / (nu * nv) > math.sin(math.radians(1)):
            return None
    e1, e2 = math.dist(pts[0], pts[1]), math.dist(pts[1], pts[2])
    long_, short = max(e1, e2), min(e1, e2)
    if short < MIN_SIDE or long_ < STRIP_MIN or long_ < STRIP_RATIO * short:
        return None
    a, b = (pts[0], pts[1]) if e1 >= e2 else (pts[1], pts[2])
    rot = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180
    cx = sum(p[0] for p in pts) / 4
    cy = sum(p[1] for p in pts) / 4
    return {'x': cx, 'y': cy, 'w': long_, 'd': short, 'rot': rot}


def _groups(loose):
    """Loose items -> groups (lists of indices) of items whose bounds come within TOUCH of each other."""
    bxs = [_bounds(d['pts']) for d in loose]
    tree = STRtree([_box(*b) for b in bxs])
    parent = list(range(len(loose)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, b in enumerate(bxs):
        for j in tree.query(_box(b[0] - TOUCH, b[1] - TOUCH, b[2] + TOUCH, b[3] + TOUCH)):
            j = int(j)
            if j > i:
                ri, rj = find(i), find(j)
                if ri != rj:
                    parent[max(ri, rj)] = min(ri, rj)
    out = collections.defaultdict(list)
    for i in range(len(loose)):
        out[find(i)].append(i)
    return [sorted(g) for _, g in sorted(out.items())]


def _round_fitting(d, size, key, n):
    x0, y0, x1, y1 = _bounds(d['pts'])
    return {'floor': key, 'kind': 'downlight' if size <= DOWNLIGHT_MAX else 'ceiling-light',
            'x': (x0 + x1) / 2, 'y': (y0 + y1) / 2, 'w': x1 - x0, 'd': y1 - y0, 'rot': 0.0,
            'block': '', 'layer': d['lay'], 'handle': d.get('h', ''), 'n': n}


def fittings_of(F, X) -> tuple[list[dict], dict]:
    """One floor -> (fittings in drawing metres, what was read: inserts, loose items, dashed items skipped, groups, groups
    that are no fitting). Empty when no layer is marked `light`."""
    layers = light_layers(X)
    report = {'inserts': 0, 'loose': 0, 'dashed': 0, 'groups': 0, 'notFittings': 0}
    if not layers:
        return [], report
    items, key, layer_lt = F['src'], F['cfg']['key'], F.get('layer_lt') or {}
    out, loose = [], []
    i = 0
    while i < len(items):
        d = items[i]
        if d['t'] == 'INSERT' and d['lay'] in layers and 'ins' in d:
            kids, j = I.drawn_inside(items, i)
            out.append(_insert_fitting(d, kids, key))
            report['inserts'] += 1
            i = j
            continue
        if d['lay'] in layers and d['t'] in DRAWN_TYPES and len(d.get('pts') or []) > 1:
            if not I.is_continuous(I.linetype(d, layer_lt)):
                report['dashed'] += 1
            else:
                loose.append(d)
        i += 1
    report['loose'] = len(loose)
    if not loose:
        return out, report
    for g in _groups(loose):
        report['groups'] += 1
        mine = [loose[k] for k in g]
        x0, y0, x1, y1 = _bounds([q for d in mine for q in d['pts']])
        rounds = [(s, d) for d in mine for s in [_round_size(d)] if s is not None and MIN_ROUND <= s <= CEILING_MAX]
        if max(x1 - x0, y1 - y0) > SPLIT_OVER:
            if rounds:
                out += [_round_fitting(d, s, key, 1) for s, d in rounds]
            else:
                report['notFittings'] += 1
            continue
        if rounds:
            s, d = max(rounds, key=lambda r: (r[0], r[1].get('h', '')))
            out.append({**_round_fitting(d, s, key, len(mine)), 'x': (x0 + x1) / 2, 'y': (y0 + y1) / 2,
                        'w': x1 - x0, 'd': y1 - y0})
            continue
        strips = [(b, d) for d in mine for b in [_strip_box(d)] if b]
        if strips:
            b, d = max(strips, key=lambda r: (r[0]['w'], r[1].get('h', '')))
            out.append({'floor': key, 'kind': 'strip', **b, 'block': '', 'layer': d['lay'], 'handle': d.get('h', ''),
                        'n': len(mine)})
            continue
        report['notFittings'] += 1
    return out, report


def finish(fits: list[dict], floor_keys: list[str], cx: float, cy: float) -> tuple[list[dict], list[dict]]:
    """Fittings in drawing metres -> (`lights`, `lightKinds`) of the model: moved into the model frame, rounded to the mm,
    sorted by floor (the model's order), kind (KINDS order), x, y; ids `<floor>-<kind>-<nnn>`; the kinds read, in order."""
    order = {k: i for i, k in enumerate(floor_keys)}
    kinds = list(KINDS)
    r3 = lambda v: round(v + 0.0, 3)  # noqa: E731
    rows = []
    for f in fits:
        rows.append({'floor': f['floor'], 'kind': f['kind'], 'x': r3(f['x'] - cx), 'y': r3(f['y'] - cy),
                     'w': r3(max(f['w'], MIN_SIDE)), 'd': r3(max(f['d'], MIN_SIDE)), 'rot': round(f['rot'] % 360.0, 1) % 360.0,
                     'block': f['block'], 'layer': f['layer'], 'handle': f['handle'], 'n': int(f['n'])})
    rows.sort(key=lambda r: (order.get(r['floor'], len(order)), kinds.index(r['kind']), r['x'], r['y'], r['handle']))
    lights, seq = [], collections.Counter()
    for r in rows:
        seq[(r['floor'], r['kind'])] += 1
        lights.append({'id': f"{r['floor']}-{r['kind']}-{seq[(r['floor'], r['kind'])]:03d}", **r})
    count = collections.Counter(r['kind'] for r in rows)
    light_kinds = [{'key': k, 'label': v[0], 'colour': v[1], 'mount': v[2], 'z': v[3], 'count': count[k]}
                   for k, v in KINDS.items() if count[k]]
    return lights, light_kinds
