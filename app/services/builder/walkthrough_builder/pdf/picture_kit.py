"""Pixel tools of the picture reader (`picture.py`; step PI, stage A, 17 Dec 2026): numpy + Pillow + shapely + contourpy only
(the builder's venv has no scipy, scikit-image or OpenCV). Nothing here knows a drawing: `picture.py` holds the rules.

Copied and adapted from the hotel test's `PROJECT/hotel_test/src/picture_kit.py` (2 Nov 2026, read only): the square
`dilate` / `erode` by separable shifts and the idea of labelling connected parts through the runs of each row. Changed
here: the disk-shaped opening (a 45-degree wall survives as well as an upright one), the row runs merged row by row with
two pointers and the label picture written without a Python loop (pictures of a million pixels and more), and the outlines
traced with contourpy's filled contours (outer rings with their holes) instead of a union of pixel boxes.

Pixel coordinates everywhere: x = column, y = row, both growing right and DOWN; the pixel (c, r) is the unit square
[c, c + 1] x [r, r + 1], so a picture W x H spans [0, W] x [0, H] and a pixel's centre is (c + 0.5, r + 0.5).
"""
from __future__ import annotations

import math

import numpy as np
from contourpy import contour_generator
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.polygon import orient

# ---------------------------------------------------------------------------------------------------- morphology


def _shift_or(m: np.ndarray, r: int, axis: int) -> np.ndarray:
    out = m.copy()
    for d in range(1, r + 1):
        if axis == 0:
            out[d:, :] |= m[:-d, :]
            out[:-d, :] |= m[d:, :]
        else:
            out[:, d:] |= m[:, :-d]
            out[:, :-d] |= m[:, d:]
    return out


def dilate(m: np.ndarray, r: int) -> np.ndarray:
    """Square (2r + 1) dilation."""
    if r <= 0:
        return m.copy()
    return _shift_or(_shift_or(m, r, 0), r, 1)


def erode(m: np.ndarray, r: int) -> np.ndarray:
    """Square (2r + 1) erosion (beyond the picture's edge counts as set, so a band cut by the edge keeps its end)."""
    if r <= 0:
        return m.copy()
    p = np.pad(~m, r, constant_values=False)
    return ~dilate(p, r)[r:-r, r:-r]


def disk(diameter: int) -> list[tuple[int, int]]:
    """The (dy, dx) offsets of a digital disk `diameter` px across (odd): every offset within diameter / 2 of the centre."""
    rad = diameter / 2.0
    n = int(math.floor(rad))
    return [(dy, dx) for dy in range(-n, n + 1) for dx in range(-n, n + 1) if dy * dy + dx * dx <= rad * rad]


def erode_disk(m: np.ndarray, diameter: int) -> np.ndarray:
    """Erosion by a disk `diameter` px across (beyond the picture's edge counts as set)."""
    offs = disk(diameter)
    n = max(max(abs(dy), abs(dx)) for dy, dx in offs)
    if n == 0:
        return m.copy()
    H, W = m.shape
    p = np.pad(m, n, constant_values=True)
    out = np.ones_like(m)
    for dy, dx in offs:
        out &= p[n + dy:n + dy + H, n + dx:n + dx + W]
    return out


def dilate_disk(m: np.ndarray, diameter: int) -> np.ndarray:
    offs = disk(diameter)
    n = max(max(abs(dy), abs(dx)) for dy, dx in offs)
    if n == 0:
        return m.copy()
    H, W = m.shape
    p = np.pad(m, n, constant_values=False)
    out = np.zeros_like(m)
    for dy, dx in offs:
        out |= p[n + dy:n + dy + H, n + dx:n + dx + W]
    return out


def opening_disk(m: np.ndarray, diameter: int) -> np.ndarray:
    """Erode then dilate by a disk: every part narrower than `diameter` px, in any direction, goes."""
    return dilate_disk(erode_disk(m, diameter), diameter) & m


def grow_cross(m: np.ndarray) -> np.ndarray:
    """One step of 4-neighbour dilation."""
    out = m.copy()
    out[1:, :] |= m[:-1, :]
    out[:-1, :] |= m[1:, :]
    out[:, 1:] |= m[:, :-1]
    out[:, :-1] |= m[:, 1:]
    return out


# ---------------------------------------------------------------------------------------------------- connected parts


def runs(m: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The runs of set pixels of each row: (rows, starts, ends), ends exclusive, in row-major order."""
    H, W = m.shape
    pad = np.zeros((H, W + 2), np.int8)
    pad[:, 1:-1] = m
    d = np.diff(pad, axis=1)
    rows, starts = np.nonzero(d == 1)
    _, ends = np.nonzero(d == -1)
    return rows, starts, ends


def label(m: np.ndarray) -> tuple[np.ndarray, int]:
    """The 8-connected parts of a mask -> (labels int32: 0 off the mask, 1 ... n in the order of each part's first pixel, n).
    Union-find over the row runs; the runs of two rows are paired with two pointers (closed intervals [s, e], e exclusive in
    pixels: touching diagonally counts)."""
    H, W = m.shape
    rows, ss, ee = runs(m)
    n = len(rows)
    if n == 0:
        return np.zeros((H, W), np.int32), 0
    parent = list(range(n))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    start = np.searchsorted(rows, np.arange(H + 1)).tolist()
    sl, el = ss.tolist(), ee.tolist()
    for row in range(1, H):
        i, iend = start[row], start[row + 1]
        j, jend = start[row - 1], start[row]
        while i < iend and j < jend:
            if sl[i] <= el[j] and sl[j] <= el[i]:
                a, b = find(i), find(j)
                if a != b:
                    if a < b:
                        parent[b] = a
                    else:
                        parent[a] = b
            if el[i] < el[j]:
                i += 1
            else:
                j += 1
    roots = np.fromiter((find(i) for i in range(n)), dtype=np.int64, count=n)
    uniq, ids = np.unique(roots, return_inverse=True)          # roots are the smallest run index: first-pixel order
    ids = ids.astype(np.int64) + 1
    flat = np.zeros(H * W + 1, np.int64)
    np.add.at(flat, rows * W + ss, ids)
    np.add.at(flat, rows * W + ee, -ids)
    lab = np.cumsum(flat[:-1]).reshape(H, W).astype(np.int32)
    return lab, int(len(uniq))


def boxes(lab: np.ndarray, n: int) -> np.ndarray:
    """The bounding box of each label 1 ... n: an (n + 1, 4) array of x0, y0, x1, y1 (exclusive), row 0 unused."""
    out = np.zeros((n + 1, 4), np.int64)
    if n == 0:
        return out
    ys, xs = np.nonzero(lab)
    ls = lab[ys, xs]
    out[:, 0] = lab.shape[1]
    out[:, 1] = lab.shape[0]
    np.minimum.at(out[:, 0], ls, xs)
    np.minimum.at(out[:, 1], ls, ys)
    np.maximum.at(out[:, 2], ls, xs + 1)
    np.maximum.at(out[:, 3], ls, ys + 1)
    return out


# ---------------------------------------------------------------------------------------------------- outlines


def polys_of(g) -> list[Polygon]:
    """A shapely geometry -> its polygons."""
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [p for x in getattr(g, 'geoms', []) for p in polys_of(x)]


def trace(mask: np.ndarray, origin: tuple[int, int] = (0, 0), simplify: float = 1.0, min_area: float = 0.0) -> list[Polygon]:
    """A mask -> its outlines as shapely polygons (holes kept) in pixel coordinates. contourpy's filled contour of the mask
    (padded by one off pixel) between 0.5 and 2 runs half-way between a set and an unset pixel's centres, i.e. on the
    pixel edges of an upright face, cutting a corner pixel in half; each outline is then simplified (Douglas-Peucker,
    topology kept) by `simplify` px, made valid, oriented (outer ring counter-clockwise in x right / y down terms) and
    kept when at least `min_area` px2. `origin` = the (x, y) of the mask's pixel (0, 0) in the picture."""
    if not mask.any():
        return []
    z = np.pad(mask, 1).astype(np.float64)
    cg = contour_generator(z=z, fill_type='OuterOffset')
    pts_list, offs_list = cg.filled(0.5, 2.0)
    ox, oy = origin[0] - 0.5, origin[1] - 0.5                  # grid point (j, i) of the padded mask = pixel centre (j - 1, i - 1)
    out: list[Polygon] = []
    for pts, offs in zip(pts_list, offs_list):
        rings = [pts[offs[k]:offs[k + 1]] + (ox, oy) for k in range(len(offs) - 1)]
        rings = [r for r in rings if len(r) >= 4]
        if not rings:
            continue
        p = Polygon(rings[0], rings[1:])
        if simplify > 0:
            p = p.simplify(simplify, preserve_topology=True)
        if not p.is_valid:
            p = p.buffer(0)
        for q in polys_of(p):
            if q.area >= min_area and q.area > 0:
                out.append(orient(q, 1.0))
    return out


def fill_of_rectangle(p: Polygon) -> tuple[float, float, float, Polygon]:
    """-> (share of its minimum rotated rectangle the polygon fills, the rectangle's long side, short side, the rectangle)."""
    r = p.minimum_rotated_rectangle
    if not isinstance(r, Polygon) or r.area <= 0:
        return 0.0, 0.0, 0.0, Polygon()
    c = list(r.exterior.coords)
    a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    return p.area / r.area, max(a, b), min(a, b), r


def as_multi(ps: list[Polygon]) -> MultiPolygon:
    return MultiPolygon(ps) if ps else MultiPolygon()
