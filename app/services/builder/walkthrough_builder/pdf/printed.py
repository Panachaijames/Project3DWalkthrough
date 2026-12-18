"""The rules of a PRINTED page (step PV, 18 Dec 2026): a vector page with no layers, as a printer driver makes it
(AutoCAD through "Adobe PDF": no layers, no texts, every letter a filled shape, the walls' solid hatches cut into
triangles). Pure functions of a read page (`read.Page`, keep=True), page points throughout; numpy and shapely only.

    read_printed(page) -> Printed | None       the solid fills sorted into walls, lettering, filled furniture and marks;
                                               None when the page holds too little wall-like fill (the rules do not apply)
    guess_scale(pr) -> (N, evidence)           1:N from the door gaps and the thinnest walls, snapped to a usual scale
    floor_outline(pr, page, scale) -> [Polygon]  the plate: the walls and the line-work joined to them, gaps closed
    furniture(pr, page, scale, plates) -> [Polygon]  one outline per piece of furniture inside the plate

* **The solid fills** (`fill_pieces`): every filled path whose fill is dark (tone <= DARK) is a piece; a piece with three
  or four corners and some area is a HATCH PIECE (a solid hatch cut into triangles is made of them; a letter's outline is
  one piece of many corners). A piece with no area (two points, or a row of points: some producers paint a filled disc as
  hairline rows) counts as a thin strip. The pieces are merged where they touch: each merged shape is a COMPONENT,
  measured by its turned rectangle (long side, short side, the share of it filled).
* **The thinnest walls' thickness** w0: the components long enough to be walls (`_long`) opened by growing radii; w0 is
  twice the radius at which their area starts to go (THIN_SHARE of it gone). A letter's strokes are far thinner than a
  wall drawn at any usual scale, a title's are not, so the tests below do not rest on thickness alone.
* **The tests**, in order: a component under TINY_W0 w0^2 is a mark (an arrow head, a dot); a component that does not
  survive an opening by OPEN_W0 w0 (its strokes thinner than about two thirds of the thinnest wall) is lettering; small
  components standing in a row (their heights alike, the gaps under ROW_GAP of the height: a word; the thin letters count
  as members) are lettering - a row of hatch pieces only from ROW_HATCH_MIN members; a COMPACT component (at most
  COMPACT times as long as wide, filling COMPACT_RECT of its turned rectangle) is a column (a wall) when it is made of
  hatch pieces, else filled furniture (a round table, a desk top); any other component is a wall when it is made of
  hatch pieces or is longer than LONG_PT, else lettering.
* **When the rules apply**: the walls total at least MIN_WALL_W0 x w0 of length and one of them is longer than LONG_PT;
  else `read_printed` gives None and the page is written as any page without layers.
* **The scale** (`guess_scale`): the usual scales (USUAL_SCALES) at which w0 is a common partition (WALL_MM), and among
  them the one that makes the most gaps between wall ends (`gaps`) a door's width (DOOR_MM); a tie goes to the wall
  nearest WALL_TYPICAL_MM.
* **The floor** (`floor_outline`): the walls and the strokes joined to them (touching within TOUCH_M, link by link, within
  ZONE_M: frames, glass, door leaves; never a dimension line, which stands clear), closed by CLOSE_M (round, so diagonal
  gaps close too), its holes filled, opened by OPEN_M, its largest part and any other of PART_SHARE of its size.
* **The furniture** (`pieces`, `furniture`): the filled furniture inside the plate, and each group of touching strokes
  inside the plate standing clear of the walls (PIECE_BAND_M), of a piece's size; a group too big (pieces on a rug) or
  lanky (a curtain's line run past a desk) loses its longest line until it comes apart; a frame filling little of its
  rectangle (a door's leaf and swing) is left out; a piece inside another is a part of it; a frame round pieces (a rug)
  is left out, its pieces kept. Each outline is the convex hull of its lines.
* **The budget** (MAX_PAGE_PATHS ... MAX_TOTAL): a page holding more paths, dark fills, corners of them, stroke lines or
  fill shapes than the rules read in time is read as before (`TooBig`); one holding more stroke lines than
  MAX_FURNITURE_LINES keeps its walls and floor, its furniture is not looked for; once the chosen pages before it hold
  MAX_TOTAL pages at the limit (`share`), a page is read as before (`convert.py`).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

from .read import Page

DARK = 0.35                     # a fill this light or darker (0 black ... 1 white) is dark
EPS = 0.05                      # pt: pieces are merged when this close (a hatch's triangles touch; a disc's rows lie 0.06 apart)
SIMPLIFY = 0.02                 # pt: a component's outline is simplified by this
LONG_PT = 20.0                  # pt (7 mm of paper): a component this long is longer than any letter
COMPACT = 3.0                   # a component at most this many times as long as wide ...
COMPACT_RECT = 0.6              # ... filling this share of its turned rectangle is compact (a network fills far less)
THIN_SHARE = 0.05               # w0: the radius at which this share of the long components' area is gone
OPEN_W0 = 0.33                  # a component that does not survive an opening by this x w0 ...
SURVIVE = 0.3                   # ... keeping this share of its area is lettering (or a mark)
TINY_W0 = 1.5                   # a component under this x w0^2 is a mark
ROW_MAX_W0 = 14.0               # a letter is at most this x w0 across ...
ROW_MAX_PT = 30.0               # ... and this many points
ROW_GAP = 0.9                   # letters of a word: gaps under this share of the height
ROW_OVERLAP = 0.5               # ... their heights overlapping by this share of the smaller
ROW_MIN = 3                     # a row of letters has this many members ...
ROW_HATCH_MIN = 5               # ... or this many when most of its area is hatch pieces
HATCH_SHARE = 0.5               # a component with this share of its area from hatch pieces is made of hatch pieces
MIN_WALL_W0 = 60.0              # the rules apply from this many w0 of wall length ...

# the rules' budget (PV-A follow-up, 18 Dec 2026): the rules run inside the PDF's reading limits (300 s, 4096 MB for the
# whole reading: `job.DEFAULT_LIMITS['read']`), and a timeout there would fail a reading that used to pass. Past a budget
# the page is read as before (its lines by pen width, the NO_LAYERS note), never refused. Counted, not timed: a file
# always reads the same way. Measured on the office PC on the owner's two printed pages (15,500 - 16,000 paths, 2,871 -
# 3,937 dark fills of 20,500 - 24,867 corners, 243 - 292 fill shapes, 11,064 - 12,177 stroke lines; the rules 2.5 - 3.6 s,
# reading the page again 1 s) and on those pages copied side by side 2 - 20 times: about 3 - 4 s more a copy up to 12
# copies (33 s), growing faster beyond (20 copies: 147 s). A page at a limit is about six of the owner's pages: some 30 s
# of the rules and of its reading.
MAX_PAGE_PATHS = 100_000        # paths on the page (the scan's count, checked before the page is read again)
MAX_FILLS = 25_000              # its dark fills (checked before they are merged) ...
MAX_FILL_POINTS = 160_000       # ... their corners ...
MAX_LINES = 150_000             # ... and its stroke lines (the floor follows them; a path can hold many)
MAX_SHAPES = 2_500              # the fill shapes the dark fills merge into (checked before they are sorted)
MAX_FURNITURE_LINES = 80_000    # stroke lines past which the furniture is not looked for (the walls and floor still are)
MAX_TOTAL = 4.0                 # all the chosen printed pages together, in pages at the limit (`share`): a page past it is
                                # read as before


class TooBig(Exception):
    """A page past one of the rules' budgets: it is read as before."""

    def __init__(self, what: str, count: int, limit: int) -> None:
        super().__init__(f'{count:,} {what}, more than the {limit:,} read by the rules')
        self.what, self.count, self.limit = what, count, limit


@dataclass
class Comp:
    poly: Any                                   # shapely Polygon, page points
    paths: list[int]                            # the page's paths it is made of
    area: float = 0.0
    perim: float = 0.0
    length: float = 0.0                         # the turned rectangle's long side
    width: float = 0.0                          # ... and short side
    rect: float = 0.0                           # the share of that rectangle it fills
    elong: float = 0.0                          # P^2 / 4A (for the record: the tests use the turned rectangle)
    hatch: float = 0.0                          # the share of its area made of hatch pieces
    kind: str = ''                              # wall | lettering | furniture | mark
    why: str = ''


@dataclass
class Printed:
    n: int
    w0: float                                   # pt: the thinnest walls' thickness
    comps: list[Comp]
    walls: list[Any]                            # shapely Polygons: the wall components merged (page points)
    wall_paths: set[int] = field(default_factory=set)
    lettering_paths: set[int] = field(default_factory=set)      # lettering and marks: written on the lettering layer
    furniture_fills: list[Any] = field(default_factory=list)    # outlines of the filled furniture
    furniture_paths: set[int] = field(default_factory=set)
    counts: dict[str, int] = field(default_factory=dict)


# ------------------------------------------------------------------------------------------------------------- pieces
def fill_pieces(page: Page) -> list[tuple[int, Any, bool]]:
    """(path index, shapely geometry, hatch piece?) of every dark filled path: a polygon per subpath of 3+ points with
    area, a line otherwise (a strip once merged)."""
    from shapely.geometry import LineString, Polygon  # noqa: PLC0415
    from shapely.ops import unary_union  # noqa: PLC0415
    out = []
    for i, p in enumerate(page.paths):
        if not p.filled or p.tone is None or p.tone > DARK:
            continue
        geoms, corners = [], 0
        for pts, _closed in p.subpaths:
            q = list(dict.fromkeys(pts)) if len(pts) <= 5 else pts
            corners = max(corners, len(q))
            g = Polygon(pts) if len(pts) >= 3 else None
            if g is not None and not g.is_valid:
                g = g.buffer(0)
            if g is None or g.is_empty or g.area <= 1e-6:
                if len(pts) >= 2:
                    geoms.append(LineString(pts).buffer(EPS / 2))
                continue
            geoms.append(g)
        if not geoms:
            continue
        g = geoms[0] if len(geoms) == 1 else unary_union(geoms)
        hatch = len(p.subpaths) == 1 and 3 <= corners <= 4 and g.area > 1e-6 and g.geom_type == 'Polygon' and not p.curved
        out.append((i, g, hatch))
    return out


def _polys(g) -> list:
    if g is None or g.is_empty:
        return []
    if g.geom_type == 'Polygon':
        return [g]
    return [p for x in getattr(g, 'geoms', []) for p in _polys(x)]


def components(pieces: list[tuple[int, Any, bool]]) -> list[Comp]:
    """The pieces merged where they touch (within EPS), each shape with the paths it is made of and its measures."""
    import shapely  # noqa: PLC0415
    from shapely.strtree import STRtree  # noqa: PLC0415
    if not pieces:
        return []
    geoms = [g for _, g, _ in pieces]
    grown = shapely.buffer(geoms, EPS / 2, quad_segs=2, join_style='mitre')
    merged = _polys(shapely.union_all(grown))
    tree = STRtree(merged)
    members: list[list[int]] = [[] for _ in merged]
    hatch_area = [0.0] * len(merged)
    for k, (i, g, h) in enumerate(pieces):
        hits = tree.query(grown[k], predicate='intersects')
        if len(hits) == 0:
            continue
        j = int(hits[0]) if len(hits) == 1 else int(max(hits, key=lambda h_: merged[int(h_)].intersection(grown[k]).area))
        members[j].append(i)
        if h:
            hatch_area[j] += g.area
    out = []
    for j, m in enumerate(merged):
        p = m.buffer(-EPS / 2, join_style='mitre')
        parts = _polys(p)
        if not parts:
            continue
        poly = parts[0] if len(parts) == 1 else shapely.union_all(parts)
        poly = poly.simplify(SIMPLIFY)                    # the triangles' shared edges leave many points in a line
        c = Comp(poly=poly, paths=sorted(members[j]))
        _measure(c, hatch_area[j])
        out.append(c)
    return out


def _measure(c: Comp, hatch_area: float) -> None:
    g = c.poly
    c.area, c.perim = g.area, g.length
    r = g.minimum_rotated_rectangle
    if r.geom_type == 'Polygon' and r.area > 0:
        xy = list(r.exterior.coords)
        a, b = math.dist(xy[0], xy[1]), math.dist(xy[1], xy[2])
        c.length, c.width, c.rect = max(a, b), min(a, b), g.area / r.area
    else:
        x0, y0, x1, y1 = g.bounds
        c.length, c.width = max(x1 - x0, y1 - y0), min(x1 - x0, y1 - y0)
    c.elong = c.perim ** 2 / (4 * c.area) if c.area > 0 else 1e9
    c.hatch = min(1.0, hatch_area / c.area) if c.area > 0 else 0.0


# ------------------------------------------------------------------------------------------------------------- thickness
def _opened(g, r: float):
    return g.buffer(-r, quad_segs=2, join_style='mitre').buffer(r, quad_segs=2, join_style='mitre')


def _compact(c: Comp) -> bool:
    return c.length <= COMPACT * c.width and c.rect >= COMPACT_RECT


def _long(c: Comp) -> bool:
    return c.length >= LONG_PT and not _compact(c)


def thinnest(comps: list[Comp]) -> float | None:
    """w0: twice the radius at which the long components start to lose their area (THIN_SHARE gone), in points."""
    import shapely  # noqa: PLC0415
    long_ = [c.poly for c in comps if _long(c)]
    if not long_:
        return None
    u = shapely.union_all(long_).simplify(SIMPLIFY)
    total = u.area
    if total <= 0:
        return None
    lo, hi = 0.02, 10.0
    if u.buffer(-lo).area <= 0:
        return None
    for _ in range(10):                                 # bisection on the radius (geometric)
        mid = math.sqrt(lo * hi)
        if _opened(u, mid).area >= (1 - THIN_SHARE) * total:
            lo = mid
        else:
            hi = mid
    return round(2 * lo, 3)


# ------------------------------------------------------------------------------------------------------------- rows
def _rows(cands: list[Comp]) -> set[int]:
    """Indices (into cands) of the components that stand in a row of letters, upright or a quarter turn."""
    found: set[int] = set()
    for axis in (0, 1):                                 # 0: rows run along x (heights in y); 1: along y
        boxes = []
        for c in cands:
            x0, y0, x1, y1 = c.poly.bounds
            a0, a1, h0, h1 = (x0, x1, y0, y1) if axis == 0 else (y0, y1, x0, x1)
            boxes.append((a0, a1, h0, h1))
        order = sorted(range(len(cands)), key=lambda i: boxes[i][0])
        parent = list(range(len(cands)))

        def find(i: int) -> int:
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i
        for oi, i in enumerate(order):
            a0, a1, h0, h1 = boxes[i]
            hi_ = h1 - h0
            for j in order[oi + 1:]:
                b0, b1, g0, g1 = boxes[j]
                hj = g1 - g0
                h = max(hi_, hj)
                if b0 - a1 > ROW_GAP * h:
                    if b0 - a1 > ROW_GAP * ROW_MAX_PT:
                        break
                    continue
                if min(hi_, hj) <= 0 or max(hi_, hj) > 2.5 * min(hi_, hj):
                    continue
                over = min(h1, g1) - max(h0, g0)
                if over < ROW_OVERLAP * min(hi_, hj):
                    continue
                if b0 - a1 < -0.3 * h and min(a1, b1) - max(a0, b0) > 0.5 * min(a1 - a0, b1 - b0):
                    continue                            # stacked across, not side by side
                parent[find(j)] = find(i)
        groups: dict[int, list[int]] = {}
        for i in range(len(cands)):
            groups.setdefault(find(i), []).append(i)
        for g in groups.values():
            if len(g) < ROW_MIN:
                continue
            area = sum(cands[i].area for i in g)
            hatch = sum(cands[i].area * cands[i].hatch for i in g)
            if hatch <= area / 3 or len(g) >= ROW_HATCH_MIN:
                found.update(g)
    return found


# ------------------------------------------------------------------------------------------------------------- the read
def classify(comps: list[Comp], w0: float) -> None:
    r = OPEN_W0 * w0
    small = []
    for c in comps:
        if c.area < TINY_W0 * w0 * w0:
            c.kind, c.why = 'mark', 'tiny'
            continue
        kept = _opened(c.poly, r).area / c.area if c.area > 0 else 0.0
        if kept < SURVIVE:
            c.kind, c.why = 'lettering', f'thin ({kept:.2f} kept)'
        if c.length <= min(ROW_MAX_W0 * w0, ROW_MAX_PT):
            small.append(c)                     # the thin letters too: a bolder letter among them is of their word
    for i in _rows(small):
        if not small[i].kind:
            small[i].kind, small[i].why = 'lettering', 'row'
    for c in comps:
        if c.kind:
            continue
        hatchy = c.hatch >= HATCH_SHARE
        if _compact(c):
            if hatchy:
                c.kind, c.why = 'wall', 'column'
            else:
                c.kind, c.why = 'furniture', 'compact fill'
        elif hatchy or c.length >= LONG_PT:
            c.kind, c.why = 'wall', 'long'
        else:
            c.kind, c.why = 'lettering', 'short, not hatch'


def _counts(page: Page) -> tuple[int, int, int]:
    """The page's dark fills, their corners and its stroke lines (as `stroke_lines` makes them, near enough)."""
    fills = points = lines = 0
    for p in page.paths:
        if p.filled and p.tone is not None and p.tone <= DARK:
            fills += 1
            points += sum(len(pts) for pts, _ in p.subpaths)
        if p.width is not None and not p.dashed:
            lines += sum(1 for pts, _ in p.subpaths if len(pts) >= 2)
    return fills, points, lines


def page_budget(page: Page) -> None:
    """TooBig when the page holds more dark fills, corners of them or stroke lines than the rules read in time."""
    fills, points, lines = _counts(page)
    for count, limit, what in ((fills, MAX_FILLS, 'solid fills'), (points, MAX_FILL_POINTS, 'corners of solid fills'),
                               (lines, MAX_LINES, 'stroke lines')):
        if count > limit:
            raise TooBig(what, count, limit)


def share(page: Page, paths: int) -> float:
    """How much of a page at the limit the page is: its largest share of MAX_PAGE_PATHS (`paths`, the scan's count),
    MAX_FILLS, MAX_FILL_POINTS and MAX_LINES (MAX_TOTAL counts these over the chosen pages)."""
    fills, points, lines = _counts(page)
    return max(paths / MAX_PAGE_PATHS, fills / MAX_FILLS, points / MAX_FILL_POINTS, lines / MAX_LINES)


def read_printed(page: Page) -> Printed | None:
    """The page's solid fills sorted (module doc), None when the rules do not apply; TooBig past the budget."""
    import shapely  # noqa: PLC0415
    page_budget(page)
    comps = components(fill_pieces(page))
    if len(comps) > MAX_SHAPES:
        raise TooBig('fill shapes', len(comps), MAX_SHAPES)
    w0 = thinnest(comps)
    if not w0:
        return None
    classify(comps, w0)
    walls = [c for c in comps if c.kind == 'wall']
    length = sum(c.area / max(w0, 1e-9) for c in walls)
    if length < MIN_WALL_W0 * w0 or not any(c.length >= LONG_PT for c in walls):
        return None
    pr = Printed(n=page.n, w0=w0, comps=comps, walls=_polys(shapely.union_all([c.poly for c in walls])))
    for c in comps:
        if c.kind == 'wall':
            pr.wall_paths.update(c.paths)
        elif c.kind == 'furniture':
            pr.furniture_fills.append(c.poly)
            pr.furniture_paths.update(c.paths)
        else:
            pr.lettering_paths.update(c.paths)
    taken = pr.wall_paths | pr.furniture_paths
    for i, p in enumerate(page.paths):                  # the dark pieces too thin to make a component: marks
        if p.filled and p.tone is not None and p.tone <= DARK and i not in taken:
            pr.lettering_paths.add(i)
    pr.counts = {k: sum(1 for c in comps if c.kind == k) for k in ('wall', 'lettering', 'furniture', 'mark')}
    return pr


# ------------------------------------------------------------------------------------------------------------- the scale
USUAL_SCALES = (50, 75, 100, 125, 150, 200, 250, 300, 400, 500)
DOOR_MM = (700.0, 1050.0)       # a door's opening in the walls (a leaf of 0.7 - 1.0 m and its frame)
WALL_MM = (75.0, 150.0)         # the thinnest common walls (partitions), about ...
WALL_TYPICAL_MM = 100.0         # ... this thick
NO_CUE_SCALE = 100              # the scale when the walls fit no usual scale (propose.DEFAULT_SCALE)
GAP_REACH_W0 = 30.0             # a gap is looked for this many w0 in front of a wall end


def gaps(pr: Printed) -> list[float]:
    """The gaps in the wall network between a wall end and the wall facing it (a doorway, a window, a passage), in
    points, one per gap: an edge of a wall 0.6 - 5 w0 long with the wall behind it, a ray from its middle and from either
    side of it (0.3 of its length) hitting the walls within GAP_REACH_W0 x w0 at about the same distance, and wall on the
    far side."""
    import shapely  # noqa: PLC0415
    from shapely.geometry import LineString, Point  # noqa: PLC0415
    w0 = pr.w0
    W = shapely.union_all(pr.walls).simplify(SIMPLIFY * 2)
    if W.is_empty:
        return []
    shapely.prepare(W)
    B = W.boundary
    found: dict[tuple[int, int], float] = {}
    step = 0.05
    for poly in _polys(W):
        for ring in [poly.exterior, *poly.interiors]:
            cs = list(ring.coords)
            for a, b in zip(cs, cs[1:], strict=False):
                L = math.dist(a, b)
                if not 0.6 * w0 <= L <= 5 * w0:
                    continue
                ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
                nx, ny = uy, -ux
                m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                if W.contains(Point(m[0] + nx * step, m[1] + ny * step)):
                    nx, ny = -nx, -ny                   # the normal pointing away from the wall
                if not W.contains(Point(m[0] - nx * 2 * L, m[1] - ny * 2 * L)):
                    continue                            # no wall behind: not a wall's end
                hits = []
                for off in (-0.3, 0.0, 0.3):
                    o = (m[0] + ux * off * L + nx * step, m[1] + uy * off * L + ny * step)
                    x = LineString([o, (o[0] + nx * GAP_REACH_W0 * w0, o[1] + ny * GAP_REACH_W0 * w0)]).intersection(B)
                    if x.is_empty:
                        break
                    hits.append(min(Point(o).distance(g) for g in getattr(x, 'geoms', [x])) + step)
                if len(hits) < 3 or max(hits) - min(hits) > 0.3 * L:
                    continue
                g = hits[1]
                if g < 0.5 * w0 or not W.contains(Point(m[0] + nx * (g + L), m[1] + ny * (g + L))):
                    continue
                mid = (m[0] + nx * g / 2, m[1] + ny * g / 2)
                key = (round(mid[0] / (2 * w0)), round(mid[1] / (2 * w0)))
                found.setdefault(key, g)
    return sorted(found.values())


def guess_scale(pr: Printed) -> tuple[int, dict[str, Any]]:
    """1:N, a usual scale, and its evidence {cue: 'doors and walls' | 'walls' | None, doors, doorM, wallMm, gaps}: the
    scale at which the most wall gaps are a door's width (DOOR_MM) among those at which the thinnest walls are WALL_MM
    thick; with no gap of a door's width at any of them, the one nearest a WALL_TYPICAL_MM thin wall. When the thinnest
    walls fit no usual scale, there is no cue: NO_CUE_SCALE (1:100), cue None."""
    from .place import MM_PER_PT  # noqa: PLC0415
    w0_mm = pr.w0 * MM_PER_PT                           # paper millimetres
    gs = gaps(pr)
    fit = [n for n in USUAL_SCALES if WALL_MM[0] <= w0_mm * n <= WALL_MM[1]]
    if not fit:
        return NO_CUE_SCALE, {'cue': None, 'doors': 0, 'doorM': None, 'wallMm': None, 'gaps': len(gs)}
    by_walls = WALL_TYPICAL_MM / w0_mm

    def doors(n: int) -> list[float]:
        return [g * MM_PER_PT * n for g in gs if DOOR_MM[0] <= g * MM_PER_PT * n <= DOOR_MM[1]]
    best = max(fit, key=lambda n: (len(doors(n)), -abs(math.log(n / by_walls))))
    found = doors(best)
    ev: dict[str, Any] = {'cue': 'doors and walls' if found else 'walls', 'doors': len(found),
                          'doorM': round(sorted(found)[len(found) // 2] / 1000, 2) if found else None,
                          'wallMm': round(w0_mm * best), 'gaps': len(gs)}
    return best, ev


# ------------------------------------------------------------------------------------------------------------- the floor
TOUCH_M = 0.03                  # m: a line this close to a wall, or to a line that touches one, touches it
ZONE_M = 3.0                    # m: lines are followed this far from the walls at most
CLOSE_M = 1.0                   # m: the floor closes gaps up to twice this (a double door, a bay's mouth)
OPEN_M = 0.3                    # m: ... then loses parts narrower than twice this (a line's stub)
PART_SHARE = 0.25               # a separate part of the floor is kept from this share of the largest
FLOOR_SIMPLIFY_M = 0.02
STRIP_M = 0.01                  # m: a joined line counts as a strip this wide each side


def _pt_per_m(scale: int) -> float:
    from .place import MM_PER_PT  # noqa: PLC0415
    return 1000.0 / (MM_PER_PT * scale)


def stroke_lines(page: Page) -> list[tuple[int, Any]]:
    """(path index, LineString) of every stroked subpath, dashed ones left out."""
    from shapely.geometry import LineString  # noqa: PLC0415
    out = []
    for i, p in enumerate(page.paths):
        if p.width is None or p.dashed:
            continue
        for pts, closed in p.subpaths:
            q = list(pts) + ([pts[0]] if closed and pts[0] != pts[-1] else [])
            if len(q) >= 2 and any(x != q[0] for x in q[1:]):
                out.append((i, LineString(q)))
    return out


def attached(pr: Printed, lines: list[tuple[int, Any]], scale: int) -> list[int]:
    """Indices into `lines` of the line-work joined to the walls: lines touching a wall (within TOUCH_M), and lines
    touching those, and so on, within ZONE_M of the walls (a window's frame and glass, a door's leaf; never a dimension
    line, which stands clear of the walls)."""
    import numpy as np  # noqa: PLC0415
    import shapely  # noqa: PLC0415
    from shapely.strtree import STRtree  # noqa: PLC0415
    if not lines or not pr.walls:
        return []
    ppm = _pt_per_m(scale)
    tol = TOUCH_M * ppm
    W = shapely.union_all(pr.walls)
    zone = W.buffer(ZONE_M * ppm, quad_segs=2)
    shapely.prepare(zone)
    geoms = np.asarray([g for _, g in lines], dtype=object)
    inzone = shapely.contains(zone, geoms)
    tree = STRtree(geoms)
    seed = set(int(j) for j in tree.query(W, predicate='dwithin', distance=tol)) & set(np.nonzero(inzone)[0].tolist())
    a, b = tree.query(geoms, predicate='dwithin', distance=tol)
    nbr: dict[int, list[int]] = {}
    for x, y in zip(a.tolist(), b.tolist(), strict=True):
        if x != y and inzone[x] and inzone[y]:
            nbr.setdefault(x, []).append(y)
    seen, todo = set(seed), list(seed)
    while todo:
        x = todo.pop()
        for y in nbr.get(x, ()):
            if y not in seen:
                seen.add(y)
                todo.append(y)
    return sorted(seen)


def floor_outline(pr: Printed, page: Page, scale: int, lines: list[tuple[int, Any]] | None = None) -> list[Any]:
    """The plate of a printed page (page points): the walls and the line-work joined to them, closed by CLOSE_M (the door
    gaps, a double door, a bay's mouth between its glass lines), its outer ring with the holes filled, opened by OPEN_M
    (the stubs of lines sticking out), the largest part and any other of PART_SHARE of its size."""
    import shapely  # noqa: PLC0415
    from shapely.geometry import Polygon  # noqa: PLC0415
    if not pr.walls:
        return []
    ppm = _pt_per_m(scale)
    lines = stroke_lines(page) if lines is None else lines
    joined = [lines[j][1] for j in attached(pr, lines, scale)]
    r = CLOSE_M * ppm
    # the closing (round: a mitred one leaves diagonal gaps open), each wall and line grown on its own (a line as a strip
    # of STRIP_M each side) and the growths joined: the same shape as growing their union, but GEOS grows one shape of
    # 100,000 corners very slowly (40 s against 2 s for five copies of the owner's page)
    grown = list(shapely.buffer(list(pr.walls), r, quad_segs=4))
    if joined:
        grown += list(shapely.buffer(joined, r + STRIP_M * ppm, quad_segs=4))
    C = shapely.union_all(grown).buffer(-r, quad_segs=4)
    filled = [Polygon(p.exterior) for p in _polys(C)]
    o = OPEN_M * ppm
    opened = _polys(shapely.union_all(filled).buffer(-o, join_style='mitre').buffer(o, join_style='mitre'))
    if not opened:
        return []
    top = max(p.area for p in opened)
    keep = [p for p in opened if p.area >= PART_SHARE * top]
    return [Polygon(p.exterior).simplify(FLOOR_SIMPLIFY_M * ppm) for p in sorted(keep, key=lambda p: -p.area)]


# ------------------------------------------------------------------------------------------------------------- the page
@dataclass
class PrintedPage:
    """A printed page read by the rules, ready to write: the read page, its read, the plate and the furniture outlines
    (page points), the scale's evidence when it was guessed, the seconds the rules took."""
    n: int
    page: Page
    read: Printed
    plates: list[Any] = field(default_factory=list)
    furniture: list[Any] = field(default_factory=list)
    guess: dict[str, Any] | None = None
    seconds: float = 0.0
    lines_left: int = 0                         # the page's stroke lines when the furniture was not looked for (budget)

    @property
    def taken(self) -> set[int]:
        """The page's paths the rules wrote in their own way (the walls as hatches, the filled furniture as outlines; with
        the furniture not looked for, its fills are written as before)."""
        return self.read.wall_paths | (set() if self.lines_left else self.read.furniture_paths)


def _ring(coords: Any, to_mm) -> list[tuple[float, float]]:
    pts = [to_mm(x, y) for x, y in coords]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts


def write(msp: Any, pp: PrintedPage, origin_pt: float, k: float, layer) -> dict[str, int]:
    """The rules' read of `pp` into the modelspace at millimetres (k mm a point; the page's lower left at x = origin_pt
    points): PRINTED-WALL one solid HATCH per wall polygon (its holes inner loops), PRINTED-FLOOR one closed LWPOLYLINE
    per plate, PRINTED-FURNITURE one closed LWPOLYLINE per piece. (The lettering goes on PRINTED-LETTERING path by path in
    dxf.write_dxf, as every path of a page is written.) -> counts."""
    from . import layers as L  # noqa: PLC0415

    def to_mm(x: float, y: float) -> tuple[float, float]:
        return ((x + origin_pt) * k, y * k)

    def shapes(ps: list[Any]) -> list[Any]:                 # polygons with an outline to write (none empty or flat)
        return [p for p in ps if p.geom_type == 'Polygon' and not p.is_empty and len(p.exterior.coords) >= 4]
    n = {'entities': 0, 'walls': 0, 'floors': 0, 'furniture': 0}
    walls, plates, pieces_ = shapes(pp.read.walls), shapes(pp.plates), shapes(pp.furniture)
    if walls:
        wl = layer(L.PRINTED_WALL)
        for p in walls:
            h = msp.add_hatch(dxfattribs={'layer': wl})
            h.set_solid_fill(color=256, style=0)
            h.paths.add_polyline_path(_ring(p.exterior.coords, to_mm), is_closed=True, flags=1)
            for hole in p.interiors:
                h.paths.add_polyline_path(_ring(hole.coords, to_mm), is_closed=True, flags=0)
            n['walls'] += 1
    if plates:
        fl = layer(L.PRINTED_FLOOR)
        for p in plates:
            msp.add_lwpolyline(_ring(p.exterior.coords, to_mm), close=True, dxfattribs={'layer': fl})
            n['floors'] += 1
    if pieces_:
        ul = layer(L.PRINTED_FURNITURE)
        for p in pieces_:
            msp.add_lwpolyline(_ring(p.exterior.coords, to_mm), close=True, dxfattribs={'layer': ul})
            n['furniture'] += 1
    n['entities'] = n['walls'] + n['floors'] + n['furniture']
    return n


# ------------------------------------------------------------------------------------------------------------- furniture
PIECE_JOIN_M = 0.02             # m: lines this close belong to one piece (a chair's seat, back and arms touch)
PIECE_NARROW_M = 0.25           # m: a piece is at least this wide (a basin, a lamp; an arrow or a dash is narrower) ...
PIECE_SHORT_M = 0.3             # ... and at least this long ...
PIECE_LONG_M = 4.5              # ... and at most this long (a corner sofa, a bed, a dining table; a rug is longer)
PIECE_BAND_M = 0.05             # m: a line this close to a wall is the wall's (a frame, a jamb, a door, glass, a fitted unit)
PIECE_WIDE_M = 2.4              # m: a group wider than this (or longer than PIECE_LONG_M) is several pieces on a rug ...
PEEL = 8                        # ... and loses its longest line (the rug's edge) up to this many times to come apart
PIECE_FULL = 0.65               # a group filling less of its turned rectangle, a straight line making half its length (a
                                # curtain's line run past a desk), loses that line too
STRAIGHT_M = 0.05               # m: a line this narrow is straight
DOOR_FULL = 0.7                 # a frame filling less than this share of its turned rectangle is a door's leaf and swing
                                # (or a folding door's leaves) standing clear of the wall
FRAME_SHARE = 1.3               # a piece whose lines are at most this share of its outline's length is only a frame
INSIDE_SHARE = 0.8              # a piece with this share of its outline inside another's is a part of it (a pillow)


def _pieces(cands: list[Any], tol: float) -> list[list[int]]:
    """Groups of the candidate lines that touch (within tol), each group sorted."""
    from shapely.strtree import STRtree  # noqa: PLC0415
    tree = STRtree(cands)
    a, b = tree.query(cands, predicate='dwithin', distance=tol)
    up = list(range(len(cands)))

    def find(x: int) -> int:
        while up[x] != x:
            up[x] = up[up[x]]
            x = up[x]
        return x
    for x, y in zip(a.tolist(), b.tolist(), strict=True):
        rx, ry = find(x), find(y)
        if rx != ry:
            up[max(rx, ry)] = min(rx, ry)
    groups: dict[int, list[int]] = {}
    for x in range(len(cands)):
        groups.setdefault(find(x), []).append(x)
    return sorted(groups.values())


@dataclass
class Piece:
    """A candidate piece of furniture (page points): its outline, the lines it is drawn with (0: a solid fill), whether it
    is only a frame (its lines run round its outline and no more), how much of its turned rectangle it fills."""
    outline: Any
    lines: int
    frame: bool
    full: float


def pieces(pr: Printed, page: Page, scale: int, plates: list[Any], lines: list[tuple[int, Any]] | None = None) -> list[Piece]:
    """Every candidate piece of a page: the filled furniture inside the plate, and each group of touching line-work
    (within PIECE_JOIN_M) inside the plate, clear of the walls by PIECE_BAND_M (the line-work at a wall is a door, glass, a
    frame or a fitted unit), PIECE_NARROW_M - PIECE_WIDE_M wide and PIECE_SHORT_M - PIECE_LONG_M long; a group bigger
    than that (pieces standing on a rug) loses its longest line up to PEEL times to come apart."""
    import shapely  # noqa: PLC0415
    from shapely.geometry import MultiLineString  # noqa: PLC0415
    if not plates:
        return []
    P = shapely.union_all(plates)
    shapely.prepare(P)
    out = [Piece(p, 0, False, 1.0) for p in pr.furniture_fills if P.intersects(p)]
    if not pr.walls:
        return out
    ppm = _pt_per_m(scale)
    lines = stroke_lines(page) if lines is None else lines
    W = shapely.union_all(pr.walls)
    shapely.prepare(W)
    band = PIECE_BAND_M * ppm
    cands = [g for _, g in lines if P.contains(g) and g.length <= 4 * PIECE_LONG_M * ppm and not W.dwithin(g, band)]
    if not cands:
        return out
    tol = PIECE_JOIN_M * ppm

    def sides(g: Any) -> tuple[float, float]:     # the narrow and long side of g's turned rectangle, metres
        r = g.minimum_rotated_rectangle
        if r.geom_type != 'Polygon':                                # lines in a row, or a point
            return 0.0, r.length / ppm
        xy = list(r.exterior.coords)
        s1 = ((xy[1][0] - xy[0][0]) ** 2 + (xy[1][1] - xy[0][1]) ** 2) ** 0.5
        s2 = ((xy[2][0] - xy[1][0]) ** 2 + (xy[2][1] - xy[1][1]) ** 2) ** 0.5
        return min(s1, s2) / ppm, max(s1, s2) / ppm

    def apart(grp: list[Any], depth: int) -> list[list[Any]]:   # a group too big, or lanky, its longest line peeled off
        if len(grp) < 2 or depth >= PEEL:
            return [grp]
        hull = MultiLineString(grp).convex_hull
        narrow, long = sides(hull)
        top = max(grp, key=lambda g: g.length)
        lanky = (hull.geom_type == 'Polygon' and hull.area < PIECE_FULL * hull.minimum_rotated_rectangle.area
                 and top.length / ppm > 0.5 * long and sides(top)[0] < STRAIGHT_M)
        if narrow <= PIECE_WIDE_M and long <= PIECE_LONG_M and not lanky:
            return [grp]
        rest = sorted(grp, key=lambda g: -g.length)[1:]
        return [q for sub in _pieces(rest, tol) for q in apart([rest[x] for x in sub], depth + 1)]
    for grp in (q for sub in _pieces(cands, tol) for q in apart([cands[x] for x in sub], 0)):
        gs = MultiLineString(grp)
        hull = gs.convex_hull
        if hull.geom_type != 'Polygon':
            continue
        narrow, long = sides(hull)
        if narrow < PIECE_NARROW_M or long < PIECE_SHORT_M or long > PIECE_LONG_M or narrow > PIECE_WIDE_M:
            continue
        out.append(Piece(hull.simplify(FLOOR_SIMPLIFY_M * ppm), len(grp), gs.length <= FRAME_SHARE * hull.length,
                         round(hull.area / hull.minimum_rotated_rectangle.area, 3)))
    return out


def furniture(pr: Printed, page: Page, scale: int, plates: list[Any], lines: list[tuple[int, Any]] | None = None) -> list[Any]:
    """One outline per piece of furniture (page points, largest first), from `pieces`: a door's leaf and swing standing
    clear of the wall (a frame under DOOR_FULL) is left out; a piece inside another (a pillow on a bed, a lamp on a table, a
    round table among its chairs) is a part of it; a bare frame round other pieces (a rug, a zone drawn round a group) is
    left out, its pieces kept."""
    ps = [p for p in pieces(pr, page, scale, plates, lines) if not (p.frame and p.full < DOOR_FULL)]
    order = sorted(range(len(ps)), key=lambda x: -ps[x].outline.area)

    def inside(x: int, y: int) -> bool:         # x mostly inside y (y the larger)
        a, b = ps[x].outline, ps[y].outline
        return a.area < b.area and a.intersection(b).area >= INSIDE_SHARE * a.area
    held = {y for y in order if ps[y].frame and any(inside(x, y) for x in order if x != y)}
    keep: list[int] = []
    for x in order:
        if x not in held and not any(inside(x, y) for y in keep):
            keep.append(x)
    return [ps[x].outline for x in keep]
