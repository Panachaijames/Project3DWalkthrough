"""A plan that exists only as a PICTURE (a render or scan saved as an image, or an image saved as PDF): its walls, floors and
furniture read from the pixels (step PI, "picture input", stage A; 17 Dec 2026).

    read_picture(image: PIL.Image.Image) -> PictureRead

A pure function: no file is read or written. Everything it returns is in PIXEL coordinates of the image it was given:
x = column, y = row, both growing right and DOWN, the picture spanning [0, W] x [0, H] (the pixel (c, r) is the unit
square [c, c + 1] x [r, r + 1]). Stage B turns pixels into page points through the image's placement matrix, and points
into millimetres at the confirmed scale, exactly as the layered PDF's paths (`dxf.py`).

What is read (the rules; every size in pixels is derived from the picture itself, the constants below are named):

1. COLOURS. The picture's colour peaks: the 64-level-per-channel histogram's fullest bins, each gathering the pixels within
   +-8 levels of it, kept when that covers at least PEAK_SHARE of the picture. The PAPER is the lightest peak at least
   PAPER_MIN_GREY light (white assumed when there is none); the FILLS are the other peaks lighter than FILL_MIN_GREY of the
   paper (darker ones are ink). A pixel is of a colour when every channel is within its tolerance: FILL_TOL, or less when
   another peak is nearer (TOL_SHARE of the distance), so two fills or a fill and the paper never share a pixel.
2. STROKES. The thin line width is the commonest length of the runs of dark pixels (darker than half the paper's grey)
   along rows and columns, among those an opening with the OPEN_MIN disk removes (so solid walls never count); the
   OPENING disk is OPEN_MIN px across or 2 strokes + 1, whichever is more. (Lines drawn OPEN_MIN px thick or more, in a
   very big scan, are read as walls; such a picture is read reduced anyway above WORK_PIXELS.)
3. WALLS = solid dark regions: pixels darker than WALL_DARK of the paper's grey, opened with that disk (lettering,
   furniture outlines, door swings, hatch and dimension lines go: any part narrower than the disk in every direction);
   each part left is a wall or a column when it is at least MIN_WALL_DISKS disk areas, and either big (BIG_WALL_SHARE of the
   picture) or standing in plain surroundings: at most CLUTTER_MAX of the ring around it (one disk wide) is neither paper,
   nor a fill, nor wall. A plant (a soft grey halo and radiating strokes round a dark centre), lettering's blobs and the
   dark bits of a dense equipment drawing fail that test. The part's anti-aliased edge is given back (the pixels darker
   than half the paper's grey within 1 px), then traced (`picture_kit.trace`) and simplified by WALL_SIMPLIFY px.
4. FLOORS = the fills' regions. Each fill's mask, opened 3 x 3 (JPEG specks, slivers between close lines), in connected parts
   of MIN_AREA_SHARE of the picture or more (smaller parts are dropped), each part its own area. The areas grow by the
   disk's width into the pixels that are not paper (the lines between two fills, a wall's edge), one pixel at a time, so
   neighbouring areas meet on the drawn line between them and never overlap; then every region they enclose (furniture,
   lettering, columns: anything not reaching the picture's edge and not the paper outside the building) is filled with the
   area that borders it most, and so is the ground under a piece of furniture standing against a floor's edge (rule 5).
   Same-colour areas that touch are one area. Traced and simplified by AREA_SIMPLIFY px; holes stay only where another
   area lies inside.
5. FURNITURE = the paper-white shapes on the floors (a chair, table, sofa or counter is a white shape with a thin dark
   outline on a coloured floor); the outlines keep touching pieces apart. The paper-white pixels are opened with the disk
   first (a white channel narrower than the disk, between the two lines of a thin wall or a glazing line, joins nothing).
   A white part of furniture size that does not reach the picture's edge is a piece when ENCLOSED_MIN of it lies inside
   the floors, or when it stands AGAINST a floor: in the ring EDGE_RING disks wide round it, at least EDGE_FLOOR is floor
   and at least EDGE_CLOSED is floor, wall or other furniture-sized white (so at most the rest is open paper): a sofa in
   a corner, a booth or a banquette along a wall. White shapes outside the building (its ring is paper) and the white band
   of a glazing line (too narrow, or a strip) are not pieces. A shape is kept when it is at least MIN_FURN_DISKS disk
   areas, its rectangle's short side is at least one disk and it is not a STRIP (mean width under THIN_DISKS disks and
   longer than THIN_LONG times that); pieces are made solid (a ring of seats round a table is one piece with the table
   inside it, the inner one dropped) and a piece ringing a wall (a seat round a column) is dropped. A shape filling less than CUT_FILL of its
   minimum rotated rectangle (an L, a U, a curved counter) is cut by straight cuts (through its inner corners or across it)
   into pieces that fill their own rectangles better, at most CUT_DEPTH times deep, each cut leaving a gap, so the builder
   makes several boxes rather than none. Every two pieces stay at least MIN_GAP_M apart at the guessed scale (and
   MIN_GAP_PX), more than the builder's 1 cm clustering.
6. LINES = everything else darker than LINE_DARK of the lightest of the paper and fills (lettering, outlines, glazing,
   dimensions, plants, equipment), as the closed outlines of the strokes, simplified by LINE_SIMPLIFY px: for a layer the
   builder ignores, so the plan canvas shows the whole drawing.
7. THE SCALE GUESS. The compact furniture pieces (sides within CHAIR_ASPECT, filling CHAIR_FILL of their rectangle): the
   size most of them share (within CHAIR_SPREAD), with one stroke added for the outline, taken as a CHAIR_M chair; at
   least CHAIR_MIN pieces, else no guess.
Doors and glass are NOT read (the door finder needs true arcs): a gap between wall ends becomes a passage by the builder's
own rules. Walls drawn as two thin lines (not filled) are not read as walls (they stay in LINES).
"""
from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from PIL import Image
from shapely import STRtree
from shapely.affinity import scale as _scale
from shapely.geometry import LineString, Polygon
from shapely.geometry.polygon import orient

from . import picture_kit as K

# ---------------------------------------------------------------------------------------------------- the constants
MAX_PIXELS = 40_000_000       # refused above this (about 6300 x 6300 px): a sentence, not minutes of work
WORK_PIXELS = 16_000_000      # a bigger picture is read reduced by a whole factor (box average), the outlines scaled back
MIN_SIDE = 32                 # px: a smaller picture holds nothing to read
PEAK_SHARE = 0.015            # a colour is a peak (paper or fill) when 1.5 % of the pixels lie within +-8 levels of it
SEED_SHARE = 0.002            # histogram bins (4 levels per channel) this full are tried as peaks
PAPER_MIN_GREY = 200          # the paper is the lightest peak at least this light (grey 0 - 255)
FILL_MIN_GREY = 0.40          # a fill is at least 40 % of the paper's grey (darker peaks are ink: walls, lettering)
FILL_TOL = 10                 # levels per channel: a pixel is of a colour within this ...
TOL_SHARE = 0.45              # ... or within 45 % of the distance to the nearest other peak, if that is less
WALL_DARK = 0.28              # walls: darker than 28 % of the paper's grey (about 71 on white paper)
OPEN_MIN = 5                  # px: the opening disk is at least 5 px across (strokes of 1 - 2 px and their anti-aliasing)
MIN_WALL_DISKS = 3            # a wall part is at least 3 disk areas (75 px2 for a 5 px disk)
BIG_WALL_SHARE = 0.0008       # a wall part this big (of the picture's pixels) is a wall wherever it stands
CLUTTER_MAX = 0.6             # a smaller part is a wall when at most 60 % of the ring round it is line-work or halo
WALL_SIMPLIFY = 1.0           # px: a straight face comes out as one edge (the pixel staircase and JPEG noise are under 1 px);
                              #     a curve keeps a vertex every sqrt(8 R) px (R = its radius), 1 px off the arc at most
MIN_AREA_SHARE = 0.0005       # a floor part is at least 0.05 % of the picture (about 640 px2 in 1472 x 872)
FLAT_MIN = 0.75               # ... and FLAT: 75 % of its pixels within half its tolerance of the colour (a soft shadow's
                              #     gradient spreads evenly over the tolerance: about 30 - 50 %; a flat fill 85 - 100 %)
AREA_SIMPLIFY = 1.0           # px, as the walls
MIN_FURN_DISKS = 2            # a furniture shape is at least 2 disk areas (50 px2 for a 5 px disk)
FURN_MAX_SHARE = 0.02         # a white part bigger than 2 % of the picture is paper (a bar counter is well under 1 %)
ENCLOSED_MIN = 0.9            # a white part this much inside the filled floors is a piece on the floor
EDGE_RING = 2                 # disks: the ring looked at beyond a white part (past its outline, a double one too) ...
EDGE_FLOOR = 0.02             # ... a part standing against a floor touches it: at least 2 % floor there (line-work left
                              #     out; a banquette segment between its neighbours and a wall has 4 %) ...
EDGE_CLOSED = 0.8             # ... and at least 80 % floor, wall or other furniture-sized white: at most 20 % paper
THIN_DISKS = 2.2              # a shape whose mean width (2 x area / perimeter) is under 2.2 disks ...
THIN_LONG = 6                 # ... and whose length is over 6 times that is a strip (glazing, a threshold between two
                              #     lines, a sofa's thin back drawn as a band)
FURN_SIMPLIFY = 0.5           # px: furniture keeps its shape closely (its boxes come from the rectangle anyway)
CUT_FILL = 0.75               # a shape filling less of its minimum rotated rectangle is cut ...
HULL_OK = 0.72                # ... when its convex hull fills less than this (the builder drops a hull under 0.70) ...
CUT_MIN_M = 1.2               # ... or it is longer than 1.2 m at the guessed scale (a U-shaped bar's box would fill its
CUT_LONG_DISKS = 8            #     middle), or than 8 disks without a guess; a small chair with a curved back stays whole
CUT_DEPTH = 4                 # at most 4 cuts deep (16 pieces from one shape)
CUT_TRIES = 24                # straight cuts tried across each axis besides those through inner corners
MIN_GAP_M = 0.02              # metres between two pieces at the guessed scale ...
MIN_GAP_PX = 0.75             # ... and at least this many pixels (the builder clusters shapes closer than 1 cm)
LINE_DARK = 0.75              # lines: darker than 75 % of the lightest of the paper and the fills
LINE_SIMPLIFY = 0.5           # px: lettering stays legible
LINE_MIN_AREA = 2.0           # px2: smaller specks of ink are dropped
CHAIR_M = 0.5                 # m: the commonest small piece is taken as a seat this wide (a stool is about 0.45 m, a
                              #    chair 0.45 - 0.6 m; the white inside the outline is the seat)
CHAIR_ASPECT = 1.6            # its rectangle's long side at most 1.6 times its short side
CHAIR_FILL = 0.6              # and it fills at least 60 % of the rectangle
CHAIR_SPREAD = 0.12           # pieces within +-12 % of one size are one kind
CHAIR_MIN = 5                 # at least this many pieces of the kind for a guess


class PictureError(ValueError):
    """A picture the reader will not read (too big), with a plain sentence."""


@dataclass
class PictureArea:
    polygon: Polygon
    colour: tuple[int, int, int]          # the fill's colour (RGB 0 - 255)
    name: str                             # a plain word for the colour ('beige', 'light grey' ...)
    pixels: int                           # its area in px2


@dataclass
class PictureRead:
    width: int
    height: int
    walls: list[Polygon] = field(default_factory=list)
    areas: list[PictureArea] = field(default_factory=list)
    furniture: list[Polygon] = field(default_factory=list)
    lines: list[Polygon] = field(default_factory=list)
    px_per_metre_guess: float | None = None
    scale_evidence: dict[str, Any] | None = None
    notes: list[str] = field(default_factory=list)
    paper: tuple[int, int, int] | None = None
    fills: list[dict[str, Any]] = field(default_factory=list)
    stroke_px: float = 0.0
    opening_px: int = 0
    reduced_by: int = 1
    seconds: float = 0.0
    stats: dict[str, Any] = field(default_factory=dict)

    @property
    def line_vertices(self) -> int:
        return sum(len(p.exterior.coords) + sum(len(r.coords) for r in p.interiors) for p in self.lines)


# ---------------------------------------------------------------------------------------------------- colours


def colour_name(c: tuple[int, int, int]) -> str:
    """A plain word for a fill colour (for notes and layer names)."""
    r, g, b = (float(v) for v in c)
    mx, mn = max(r, g, b), min(r, g, b)
    light = (mx + mn) / 2
    sat = mx - mn
    if sat < 14:
        if light >= 225:
            return 'light grey'
        if light >= 150:
            return 'mid grey'
        return 'dark grey'
    if mx == r:
        hue = (60 * ((g - b) / sat)) % 360
    elif mx == g:
        hue = 60 * ((b - r) / sat) + 120
    else:
        hue = 60 * ((r - g) / sat) + 240
    if hue < 15 or hue >= 340:
        word = 'red' if sat > 60 else 'pink'
    elif hue < 45:
        word = 'beige' if sat < 60 and light > 170 else ('orange' if light > 110 else 'brown')
    elif hue < 70:
        word = 'cream' if sat < 60 and light > 170 else 'yellow'
    elif hue < 170:
        word = 'green'
    elif hue < 200:
        word = 'teal'
    elif hue < 260:
        word = 'blue'
    else:
        word = 'purple'
    if light >= 215 and word not in ('beige', 'cream'):
        word = 'light ' + word
    return word


def _grey(a: np.ndarray) -> np.ndarray:
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def _peaks(a: np.ndarray) -> list[dict[str, Any]]:
    """The colour peaks of an RGB uint8 picture, fullest first: [{'colour', 'share', 'grey'}]."""
    q = (a >> 2).astype(np.int32)
    key = (q[..., 0] << 12) | (q[..., 1] << 6) | q[..., 2]
    hist = np.bincount(key.ravel(), minlength=1 << 18).reshape(64, 64, 64)
    n = key.size
    flat = hist.ravel()
    order = np.argsort(flat, kind='stable')[::-1]
    seeds: list[tuple[int, int, int]] = []
    for idx in order[:400].tolist():
        if flat[idx] < SEED_SHARE * n:
            break
        s = (idx >> 12, (idx >> 6) & 63, idx & 63)
        if any(max(abs(s[0] - t[0]), abs(s[1] - t[1]), abs(s[2] - t[2])) <= 3 for t in seeds):
            continue
        seeds.append(s)
    out = []
    for r, g, b in seeds:
        r0, g0, b0 = max(r - 2, 0), max(g - 2, 0), max(b - 2, 0)
        sub = hist[r0:r + 3, g0:g + 3, b0:b + 3].astype(np.float64)
        mass = sub.sum()
        if mass < PEAK_SHARE * n:
            continue
        sel = (np.abs(q[..., 0] - r) <= 2) & (np.abs(q[..., 1] - g) <= 2) & (np.abs(q[..., 2] - b) <= 2)
        col = tuple(int(round(float(v))) for v in a[sel].mean(axis=0))      # the pixels' own mean (not the bins' centres)
        out.append({'colour': col, 'share': float(mass / n), 'grey': col[0] * 0.299 + col[1] * 0.587 + col[2] * 0.114})
    return out


def _near(a: np.ndarray, colour: tuple[int, int, int], tol: int) -> np.ndarray:
    c = np.asarray(colour, np.int16)
    return (np.abs(a.astype(np.int16) - c).max(axis=2) <= tol)


def _cdist(c1: tuple[int, int, int], c2: tuple[int, int, int]) -> int:
    return max(abs(int(x) - int(y)) for x, y in zip(c1, c2))


def _stroke(dark: np.ndarray) -> int:
    """The commonest run length (1 - 19 px) of dark pixels along rows and columns, among the dark pixels an opening with
    the OPEN_MIN disk removes: the thin strokes' width. Solid walls thicker than that disk do not count, however much of
    the picture they are (a scan with walls and little line-work would otherwise give the walls' thickness)."""
    thin = dark & ~K.opening_disk(dark, OPEN_MIN)
    counts = np.zeros(21, np.int64)
    for m in (thin, thin.T):
        _, s, e = K.runs(m)
        ln = e - s
        counts += np.bincount(np.clip(ln, 0, 20), minlength=21)[:21]
    counts[0] = 0
    counts[20] = 0
    return int(np.argmax(counts)) if counts.any() else 1


# ---------------------------------------------------------------------------------------------------- the picture


def to_rgb(image: Image.Image) -> Image.Image:
    """Any Pillow image -> RGB; transparency composited on white; 16-bit and float greys scaled to 8 bits."""
    mode = image.mode
    if mode in ('I', 'I;16', 'I;16B', 'I;16L', 'F'):
        arr = np.asarray(image, dtype=np.float64)
        hi = float(arr.max()) if arr.size else 1.0
        arr = np.clip(arr * (255.0 / (hi if hi > 255 else 255.0)), 0, 255).astype(np.uint8)
        return Image.fromarray(arr, 'L').convert('RGB')
    if mode in ('RGBA', 'LA', 'PA') or (mode == 'P' and 'transparency' in image.info):
        rgba = image.convert('RGBA')
        white = Image.new('RGBA', rgba.size, (255, 255, 255, 255))
        return Image.alpha_composite(white, rgba).convert('RGB')
    if mode == 'RGB':
        return image
    return image.convert('RGB')


def read_picture(image: Image.Image) -> PictureRead:
    """Reads a plan picture (see the module's rules) -> PictureRead in the image's pixel coordinates. Raises PictureError
    for a picture above MAX_PIXELS."""
    t0 = time.time()
    W0, H0 = image.size
    if W0 * H0 > MAX_PIXELS:
        raise PictureError(f'The picture is {W0} x {H0} pixels ({W0 * H0 / 1e6:.0f} megapixels): pictures above '
                           f'{MAX_PIXELS / 1e6:.0f} megapixels are not read. Save it smaller (about 4000 pixels across '
                           f'is plenty) and upload it again.')
    res = PictureRead(width=W0, height=H0)
    if W0 < MIN_SIDE or H0 < MIN_SIDE:
        res.notes.append(f'The picture is only {W0} x {H0} pixels: nothing to read.')
        res.seconds = round(time.time() - t0, 2)
        return res
    img = to_rgb(image)
    f = 1
    if W0 * H0 > WORK_PIXELS:
        f = int(math.ceil(math.sqrt(W0 * H0 / WORK_PIXELS)))
        img = img.reduce(f)
        res.reduced_by = f
    a = np.asarray(img, dtype=np.uint8)
    _read(a, res)
    if f > 1:
        res.walls = [_scale(p, f, f, origin=(0, 0)) for p in res.walls]
        res.furniture = [_scale(p, f, f, origin=(0, 0)) for p in res.furniture]
        res.lines = [_scale(p, f, f, origin=(0, 0)) for p in res.lines]
        for ar in res.areas:
            ar.polygon = _scale(ar.polygon, f, f, origin=(0, 0))
            ar.pixels = int(round(ar.polygon.area))
        if res.px_per_metre_guess:
            res.px_per_metre_guess = round(res.px_per_metre_guess * f, 1)
            if res.scale_evidence:
                res.scale_evidence['size_px'] = round(res.scale_evidence['size_px'] * f, 1)
                res.scale_evidence['px_per_metre'] = res.px_per_metre_guess
        res.stroke_px *= f
        res.opening_px *= f
        res.notes.insert(0, f'The picture is {W0} x {H0} pixels: it was read at 1/{f} of its size, which is plenty for walls, '
                            f'floors and furniture.')
    res.seconds = round(time.time() - t0, 2)
    return res


def _read(a: np.ndarray, res: PictureRead) -> None:
    H, W = a.shape[:2]
    N = H * W
    grey = _grey(a.astype(np.float32))
    st = res.stats

    # 1. colours -------------------------------------------------------------------------------------------------------
    peaks = _peaks(a)
    light = [p for p in peaks if p['grey'] >= PAPER_MIN_GREY]
    paper = max(light, key=lambda p: p['grey']) if light else None
    paper_c = paper['colour'] if paper else (255, 255, 255)
    paper_g = paper['grey'] if paper else 255.0
    res.paper = paper_c
    fills = [p for p in peaks if p is not paper and p['grey'] >= FILL_MIN_GREY * paper_g]
    others = [p['colour'] for p in peaks]

    def tol_of(c: tuple[int, int, int]) -> int:
        d = [_cdist(c, o) for o in others if o != c]
        return int(min([FILL_TOL] + [math.floor(TOL_SHARE * x) for x in d if x > 0]))

    for p in fills:
        p['tol'] = tol_of(p['colour'])
        p['name'] = colour_name(p['colour'])
    paper_tol = tol_of(paper_c) if paper else FILL_TOL
    near_paper = _near(a, paper_c, paper_tol)
    near_fill = [(_near(a, p['colour'], p['tol'])) for p in fills]
    plain = near_paper.copy()
    for m in near_fill:
        plain |= m
    half = 0.5 * paper_g
    ink = grey < half
    st['peaks'] = [{'colour': p['colour'], 'share': round(p['share'], 4)} for p in peaks]

    if ink.mean() < 0.0002 and not fills:
        res.notes.append('The picture is blank: nothing dark and no coloured floors to read.')
        return

    # 2. strokes -------------------------------------------------------------------------------------------------------
    stroke = _stroke(ink)
    D = max(OPEN_MIN, 2 * stroke + 1)
    if D % 2 == 0:
        D += 1
    res.stroke_px = float(stroke)
    res.opening_px = D
    disk_area = math.pi * D * D / 4

    # 3. walls ---------------------------------------------------------------------------------------------------------
    dark = grey < WALL_DARK * paper_g
    opened = K.opening_disk(dark, D)
    lab, n = K.label(opened)
    sizes = np.bincount(lab.ravel(), minlength=n + 1)
    bb = K.boxes(lab, n)
    min_wall = MIN_WALL_DISKS * disk_area
    big_wall = BIG_WALL_SHARE * N
    keep_ids, dropped = [], {'small': 0, 'cluttered': 0}
    for k in range(1, n + 1):
        area = int(sizes[k])
        if area < min_wall:
            dropped['small'] += 1
            continue
        if area >= big_wall:
            keep_ids.append(k)
            continue
        x0, y0, x1, y1 = bb[k]
        m = D
        xa, ya, xb, yb = max(0, x0 - m - 1), max(0, y0 - m - 1), min(W, x1 + m + 1), min(H, y1 + m + 1)
        sub = lab[ya:yb, xa:xb] == k
        ring = K.dilate_disk(sub, 2 * D + 1) & ~K.dilate(sub, 1)
        busy = ring & ~plain[ya:yb, xa:xb] & ~opened[ya:yb, xa:xb]
        clutter = float(busy.sum()) / max(1, int(ring.sum()))
        if clutter <= CLUTTER_MAX:
            keep_ids.append(k)
        else:
            dropped['cluttered'] += 1
    keep = np.zeros(n + 1, bool)
    keep[keep_ids] = True
    kept = keep[lab]
    wall_mask = ink & K.dilate(kept, 1) | kept
    res.walls = K.trace(wall_mask, simplify=WALL_SIMPLIFY, min_area=min_wall)
    st['wallParts'] = {'opened': n, 'kept': len(keep_ids), **dropped}

    # 4. floors --------------------------------------------------------------------------------------------------------
    min_area = MIN_AREA_SHARE * N
    labels = np.zeros((H, W), np.int32)
    area_fill: list[dict[str, Any]] = []
    soft = 0
    for fi, m in enumerate(near_fill):
        mo = K.dilate(K.erode(m, 1), 1) & m
        fl, fn = K.label(mo)
        if fn == 0:
            continue
        fs = np.bincount(fl.ravel(), minlength=fn + 1)
        core = _near(a, fills[fi]['colour'], max(2, fills[fi]['tol'] // 2))
        fc = np.bincount(fl.ravel(), weights=core.ravel(), minlength=fn + 1)
        big = [k for k in range(1, fn + 1) if fs[k] >= min_area]
        ids = [k for k in big if fc[k] >= FLAT_MIN * fs[k]]
        soft += len(big) - len(ids)
        if not ids:
            continue
        lut = np.zeros(fn + 1, np.int32)
        for k in ids:
            area_fill.append(fills[fi])
            lut[k] = len(area_fill)
        got = lut[fl]
        labels = np.where((labels == 0) & (got > 0), got, labels)
    if area_fill:
        growable = ~near_paper
        for _ in range(D):
            free = (labels == 0) & growable
            if not free.any():
                break
            new = np.zeros_like(labels)
            for sl_to, sl_from in (((slice(1, None), slice(None)), (slice(None, -1), slice(None))),
                                   ((slice(None, -1), slice(None)), (slice(1, None), slice(None))),
                                   ((slice(None), slice(1, None)), (slice(None), slice(None, -1))),
                                   ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))):
                tgt = new[sl_to]
                src = labels[sl_from]
                put = (tgt == 0) & (src > 0) & free[sl_to]
                tgt[put] = src[put]
            labels = np.where(new > 0, new, labels)
        # parts of one colour that now touch (a thin line, a thin wall between them) are one area
        labels, area_fill = _merge_same(labels, area_fill)
        # the regions the areas enclose (furniture, lettering, columns): each filled with the area that borders it most.
        # The OUTSIDE is what reaches the picture's edge through gaps wider than two disks (so the white between the two
        # lines of a thin wall, which a sofa or a planter touches, does not make the sofa outside)
        free = labels == 0
        wide = 2 * D + 1
        ol, on = K.label(K.erode_disk(free, wide))
        if on:
            edge_ids = np.unique(np.concatenate([ol[0], ol[-1], ol[:, 0], ol[:, -1]]))
            edge_ids = edge_ids[edge_ids > 0]
            outside = K.dilate_disk(np.isin(ol, edge_ids), wide) & free
        else:
            outside = np.zeros_like(free)
        labels = _fill_regions(labels, free & ~outside, np.where(outside, len(area_fill) + 1, labels), len(area_fill) + 1)
    floors = labels > 0

    # 5. furniture (its white shapes; the floor goes on under a piece standing against the floor's edge) ---------------
    pieces: list[Polygon] = []
    fdrop = {'narrow': 0, 'strip': 0, 'roundWall': 0}
    white = np.zeros_like(floors)
    if area_fill:
        min_furn = MIN_FURN_DISKS * disk_area
        white, against, st['whiteParts'] = _white_pieces(near_paper, floors, wall_mask, D, min_furn)
        under = K.dilate(against, stroke + 1) & (labels == 0)
        labels = _fill_regions(labels, under, labels, -1)
        floors = labels > 0
    # the floors' outlines
    if area_fill:
        abb = K.boxes(labels, len(area_fill))
        for i, fill in enumerate(area_fill, start=1):
            x0, y0, x1, y1 = abb[i]
            if x1 <= x0:
                continue
            sub = labels[y0:y1, x0:x1] == i
            for p in K.trace(sub, origin=(int(x0), int(y0)), simplify=AREA_SIMPLIFY, min_area=min_area):
                res.areas.append(PictureArea(polygon=p, colour=fill['colour'], name=fill['name'], pixels=int(round(p.area))))
    st['softParts'] = soft
    res.fills = [{'colour': p['colour'], 'name': p['name'], 'share': round(p['share'], 4), 'tol': p['tol'],
                  'areas': sum(1 for ar in res.areas if ar.colour == p['colour'])} for p in fills]
    if res.areas:
        wall_tree = STRtree(res.walls) if res.walls else None
        for p in K.trace(white, simplify=FURN_SIMPLIFY, min_area=min_furn):
            fill_, long_, short_, _ = K.fill_of_rectangle(p)
            if short_ < D:
                fdrop['narrow'] += 1
                continue
            solid = Polygon(p.exterior)                          # what is drawn inside a piece is not a hole in it
            mean_w = 2 * solid.area / solid.length               # (a stage's white margin round its own drawing is
            if mean_w < THIN_DISKS * D and long_ > THIN_LONG * mean_w:   # one piece, not a strip)
                fdrop['strip'] += 1
                continue
            if wall_tree is not None and p.interiors:
                if any(solid.contains(res.walls[j].representative_point())
                       for j in wall_tree.query(solid).tolist()):
                    fdrop['roundWall'] += 1                      # a white margin drawn round a column or a wall
                    continue
            pieces.append(solid)
    st['furnitureDropped'] = fdrop
    # 7. the scale guess (before the cuts: the shapes as drawn) ---------------------------------------------------------
    _guess(pieces, stroke, res)
    ppm = res.px_per_metre_guess
    gap = max(MIN_GAP_PX, MIN_GAP_M * ppm) if ppm else max(MIN_GAP_PX, 1.0)
    cut_shapes, cut_pieces = 0, 0
    out: list[Polygon] = []
    long_cut = CUT_MIN_M * ppm if ppm else CUT_LONG_DISKS * D
    for p in pieces:
        fill_, long_, short_, rect = K.fill_of_rectangle(p)
        hull_fill = p.convex_hull.area / rect.area if rect.area else 0.0
        if fill_ < CUT_FILL and (hull_fill < HULL_OK or long_ > long_cut):
            parts = _cut(p, gap, D, MIN_FURN_DISKS * disk_area, CUT_DEPTH)
            if len(parts) > 1:
                cut_shapes += 1
                cut_pieces += len(parts)
            out += parts
        else:
            out.append(p)
    res.furniture = _keep_apart(_outermost(out), gap)
    st['furniture'] = {'shapes': len(pieces), 'cutShapes': cut_shapes, 'cutPieces': cut_pieces, 'gapPx': round(gap, 2),
                       'inside': len(out) - len(_outermost(out)),
                       'belowBuilderFill': sum(1 for p in res.furniture
                                               if p.convex_hull.area < 0.7 * p.minimum_rotated_rectangle.area)}

    # 6. lines ---------------------------------------------------------------------------------------------------------
    lightest = min([paper_g] + [p['grey'] for p in fills])
    line_mask = (grey < LINE_DARK * lightest) & ~K.dilate(wall_mask, 1)
    res.lines = K.trace(line_mask, simplify=LINE_SIMPLIFY, min_area=LINE_MIN_AREA)

    _notes(res, st, dropped)


_SHIFTS = (((slice(1, None), slice(None)), (slice(None, -1), slice(None))),
           ((slice(None), slice(1, None)), (slice(None), slice(None, -1))))
_SHIFTS4 = _SHIFTS + tuple((b, a) for a, b in _SHIFTS)


def _fill_regions(labels: np.ndarray, region: np.ndarray, ext: np.ndarray, out_id: int) -> np.ndarray:
    """Each connected part of `region` (pixels with no area) is given the label that borders it most (4-neighbours,
    counted in `ext`: the labels, with the outside marked out_id); a part bordered most by the outside, or by nothing,
    stays without an area. -> the new labels."""
    cu, ncu = K.label(region)
    if not ncu:
        return labels
    base = int(max(int(ext.max()), out_id, 0)) + 1
    keys = []
    for sa, sb in _SHIFTS4:
        c, lb = cu[sa], ext[sb]
        m = (c > 0) & (lb > 0)
        keys.append(c[m].astype(np.int64) * base + lb[m])
    allk = np.concatenate(keys)
    if not allk.size:
        return labels
    uk, cnt = np.unique(allk, return_counts=True)
    cid, lid = uk // base, uk % base
    best = np.zeros(ncu + 1, np.int64)
    bestc = np.zeros(ncu + 1, np.int64)
    for c_, l_, n_ in zip(cid.tolist(), lid.tolist(), cnt.tolist()):
        if n_ > bestc[c_]:
            bestc[c_], best[c_] = n_, l_
    best[best == out_id] = 0
    best[0] = 0
    return np.where(labels > 0, labels, best[cu]).astype(np.int32)


def _merge_same(labels: np.ndarray, fills: list[dict[str, Any]]) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """Area labels of one fill colour that touch (4-neighbours) become one label; -> (labels 1 ... m, their fills)."""
    n = len(fills)
    parent = list(range(n + 1))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for sa, sb in _SHIFTS:
        x, y = labels[sa], labels[sb]
        m = (x > 0) & (y > 0) & (x != y)
        if not m.any():
            continue
        pairs = np.unique(np.stack([x[m], y[m]], axis=1), axis=0)
        for i, j in pairs.tolist():
            if fills[i - 1]['colour'] == fills[j - 1]['colour']:
                a, b = find(i), find(j)
                if a != b:
                    parent[max(a, b)] = min(a, b)
    roots = sorted({find(i) for i in range(1, n + 1)})
    lut = np.zeros(n + 1, np.int32)
    new_of = {r: k + 1 for k, r in enumerate(roots)}
    for i in range(1, n + 1):
        lut[i] = new_of[find(i)]
    return lut[labels], [fills[r - 1] for r in roots]


# ---------------------------------------------------------------------------------------------------- furniture


def _white_pieces(near_paper: np.ndarray, floors: np.ndarray, walls: np.ndarray, D: int,
                  min_furn: float) -> tuple[np.ndarray, np.ndarray, dict[str, int]]:
    """The furniture's white shapes (rule 5) -> (their mask, the mask of those standing against a floor, counts). The
    paper-white pixels are opened with the disk
    first, so a white channel narrower than the disk (between the two lines of a thin wall, a double outline, a glazing
    line) neither joins a piece to the paper outside nor counts as a piece. Every white part left (8-connected) of
    furniture size that does not reach the picture's edge and is at most FURN_MAX_SHARE of the picture is a piece when it
    lies inside the filled floors (ENCLOSED_MIN of its pixels), or when it stands AGAINST a floor: on the ring 1 to
    1 + EDGE_RING disks beyond it, leaving out line-work (what is neither floor, wall nor white), at least EDGE_FLOOR is
    floor and at least EDGE_CLOSED floor, wall or other white parts of furniture size (a sofa in a corner, a booth against
    a wall, the cushions of a sofa whose frame is open to the paper). White shapes out on the paper (no floor beside them:
    a rotunda's furniture, the kerbs of a road) and the paper itself are not furniture."""
    H, W = near_paper.shape
    wo = K.opening_disk(near_paper, D)
    wl, wn = K.label(wo)
    if wn == 0:
        return np.zeros_like(near_paper), np.zeros_like(near_paper), {'parts': 0}
    size = np.bincount(wl.ravel(), minlength=wn + 1)
    inside = np.bincount(wl.ravel(), weights=floors.ravel(), minlength=wn + 1)
    edge = np.unique(np.concatenate([wl[0], wl[-1], wl[:, 0], wl[:, -1]]))
    cand = (size >= min_furn) & (size <= FURN_MAX_SHARE * H * W)
    cand[edge] = False
    cand[0] = False
    enclosed = cand & (inside >= ENCLOSED_MIN * np.maximum(size, 1))
    cand_mask = cand[wl]
    paper = wo & ~cand_mask
    bb = K.boxes(wl, wn)
    r_out = 1 + EDGE_RING * D
    against = np.zeros(wn + 1, bool)
    for k in np.flatnonzero(cand & ~enclosed).tolist():
        x0, y0, x1, y1 = bb[k]
        xa, ya, xb, yb = max(0, x0 - r_out - 1), max(0, y0 - r_out - 1), min(W, x1 + r_out + 1), min(H, y1 + r_out + 1)
        sub = wl[ya:yb, xa:xb] == k
        ring = K.dilate(sub, r_out) & ~K.dilate(sub, 1)
        fl = ring & floors[ya:yb, xa:xb]
        wa = ring & walls[ya:yb, xa:xb] & ~fl
        ca = ring & cand_mask[ya:yb, xa:xb] & ~fl & ~wa
        pa = ring & paper[ya:yb, xa:xb] & ~fl & ~wa
        nf, nw, nc, npp = int(fl.sum()), int(wa.sum()), int(ca.sum()), int(pa.sum())
        n = nf + nw + nc + npp
        if n == 0:
            continue
        against[k] = nf >= EDGE_FLOOR * n and nf + nw + nc >= EDGE_CLOSED * n
    keep = enclosed | against
    # the thin white necks within a piece (round a piano drawn on a stage, between letters) given back: the kept parts
    # grown by the disk, within the white
    kept = keep[wl]
    gl, gn = K.label(near_paper & K.dilate_disk(kept, D))
    joined = np.zeros(gn + 1, bool)
    joined[np.unique(gl[kept])] = True
    joined[0] = False
    whole = (joined[gl] & ~(paper & ~kept)) | (near_paper & floors)          # inside the floors: every white pixel
    return whole, against[wl], {'parts': int(wn), 'candidates': int(cand.sum()), 'enclosed': int(enclosed.sum()),
                                    'against': int(against.sum())}


def _axes(p: Polygon) -> list[tuple[float, float]]:
    """The unit directions of the polygon's minimum rotated rectangle's two sides."""
    r = p.minimum_rotated_rectangle
    c = list(r.exterior.coords)
    out = []
    for k in (0, 1):
        dx, dy = c[k + 1][0] - c[k][0], c[k + 1][1] - c[k][1]
        ln = math.hypot(dx, dy)
        if ln > 0:
            out.append((dx / ln, dy / ln))
    return out


def _reflex(p: Polygon) -> list[tuple[float, float]]:
    """The inner corners (reflex vertices) of a polygon's outer ring."""
    q = orient(p, 1.0)
    pts = list(q.exterior.coords)[:-1]
    n = len(pts)
    out = []
    for i in range(n):
        ax, ay = pts[i - 1]
        bx, by = pts[i]
        cx, cy = pts[(i + 1) % n]
        cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx)
        if cross < 0:                      # counter-clockwise ring (positive area): a right turn is an inner corner
            out.append((bx, by))
    return out


def _score(parts: list[Polygon]) -> float:
    tot = sum(q.area for q in parts)
    return sum(q.area * K.fill_of_rectangle(q)[0] for q in parts) / tot if tot else 0.0


def _cut(p: Polygon, gap: float, min_short: float, min_area: float, depth: int) -> list[Polygon]:
    """A shape that fills its rectangle badly -> pieces that fill theirs better (the module's rule 5)."""
    fill0 = K.fill_of_rectangle(p)[0]
    if fill0 >= CUT_FILL or depth <= 0:
        return [p]
    best, best_parts = fill0 + 0.04, None
    span = max(p.bounds[2] - p.bounds[0], p.bounds[3] - p.bounds[1]) + 10
    corners = _reflex(p)
    mid = p.centroid
    for ux, uy in _axes(p):
        proj = [x * ux + y * uy for x, y in p.exterior.coords]
        lo, hi = min(proj), max(proj)
        across = -uy * mid.x + ux * mid.y                          # the centroid's place across the axis
        ts = [x * ux + y * uy for x, y in corners]
        ts += [lo + (hi - lo) * (k + 1) / (CUT_TRIES + 1) for k in range(CUT_TRIES)]
        for t in ts:
            if not lo + min_short <= t <= hi - min_short:
                continue
            cx, cy = ux * t - uy * across, uy * t + ux * across
            line = LineString([(cx - uy * span, cy + ux * span), (cx + uy * span, cy - ux * span)])
            strip = line.buffer(gap / 2, cap_style='flat')
            parts = [q for q in K.polys_of(p.difference(strip)) if q.area > 1.0]
            if len(parts) < 2:
                continue
            if any(q.area < min_area or K.fill_of_rectangle(q)[2] < min_short for q in parts):
                continue
            s = _score(parts)
            if s > best:
                best, best_parts = s, parts
    if best_parts is None:
        return [p]
    out = []
    for q in best_parts:
        out += _cut(q, gap, min_short, min_area, depth - 1)
    return out


def _outermost(ps: list[Polygon]) -> list[Polygon]:
    """The pieces not lying inside another piece (a piano drawn on a stage: the builder would cluster them anyway)."""
    if len(ps) < 2:
        return ps
    tree = STRtree(ps)
    out = []
    for i, p in enumerate(ps):
        pt = p.representative_point()
        if any(j != i and ps[j].area > p.area and ps[j].contains(pt) for j in tree.query(pt).tolist()):
            continue
        out.append(p)
    return out


def _keep_apart(ps: list[Polygon], gap: float) -> list[Polygon]:
    """Two pieces closer than `gap` (the simplification may bring them nearer than the drawn outline) are each shrunk
    by the shortfall's half."""
    if len(ps) < 2:
        return ps
    tree = STRtree(ps)
    shrink = [0.0] * len(ps)
    for i, p in enumerate(ps):
        for j in tree.query(p.buffer(gap)).tolist():
            if j <= i:
                continue
            d = p.distance(ps[j])
            if d < gap:
                need = (gap - d) / 2 + 0.01
                shrink[i] = max(shrink[i], need)
                shrink[j] = max(shrink[j], need)
    out = []
    for p, s in zip(ps, shrink):
        if s > 0:
            q = p.buffer(-s, join_style='mitre')
            qs = [x for x in K.polys_of(q) if x.area > 1.0]
            if qs:
                out.append(max(qs, key=lambda x: x.area))
                continue
        out.append(p)
    return out


def _guess(pieces: list[Polygon], stroke: int, res: PictureRead) -> None:
    sizes = []
    for p in pieces:
        fill_, long_, short_, _ = K.fill_of_rectangle(p)
        if short_ > 0 and long_ / short_ <= CHAIR_ASPECT and fill_ >= CHAIR_FILL:
            sizes.append((long_ + short_) / 2 + stroke)
    if len(sizes) < CHAIR_MIN:
        return
    s = np.sort(np.asarray(sizes))
    best_n, best_i = 0, 0
    for i, v in enumerate(s):
        k = int(np.searchsorted(s, v * (1 + 2 * CHAIR_SPREAD), side='right')) - i
        if k > best_n:
            best_n, best_i = k, i
    grp = s[best_i:best_i + best_n]
    if best_n < CHAIR_MIN:
        return
    size = float(np.median(grp))
    ppm = size / CHAIR_M
    res.px_per_metre_guess = round(ppm, 1)
    res.scale_evidence = {'pieces': int(best_n), 'of': len(sizes), 'size_px': round(size, 1), 'taken_as_m': CHAIR_M,
                          'px_per_metre': round(ppm, 1),
                          'range_px': [round(float(grp[0]), 1), round(float(grp[-1]), 1)]}


# ---------------------------------------------------------------------------------------------------- notes


def _notes(res: PictureRead, st: dict[str, Any], dropped: dict[str, int]) -> None:
    n = res.notes
    n.append(f'Read as a picture of {res.width} x {res.height} pixels: there are no lines or texts to read, so the walls, '
             f'floors and furniture were traced from its colours.')
    left = dropped['small'] + dropped['cluttered']
    if res.walls:
        n.append(f'Walls: {len(res.walls)} solid dark shape{"s" if len(res.walls) != 1 else ""} (walls and columns)'
                 + (f'; {left} small dark mark{"s" if left != 1 else ""} (plants, lettering, equipment) left out.' if left else '.'))
    else:
        n.append('Walls: no solid dark walls found. Walls drawn as two thin lines are not read from a picture.')
    if res.fills:
        parts = [f'{f["name"]} ({f["areas"]} area{"s" if f["areas"] != 1 else ""})' for f in res.fills if f['areas']]
        if parts:
            n.append(f'Floors: {len(res.areas)} area{"s" if len(res.areas) != 1 else ""} in {len(parts)} fill colour'
                     f'{"s" if len(parts) != 1 else ""}: ' + ', '.join(parts) + '. White is taken as paper (outside).')
        else:
            n.append('Floors: the fill colours cover no area big enough to be a floor.')
    else:
        n.append('Floors: the picture has no flat fill colours, so no floor areas or furniture were read (white is paper).')
    fu = st.get('furniture', {})
    if res.furniture:
        cut = (f'; {fu["cutShapes"]} long or bent shape{"s" if fu["cutShapes"] != 1 else ""} cut into {fu["cutPieces"]} '
               f'pieces so each can be a box' if fu.get('cutShapes') else '')
        n.append(f'Furniture: {len(res.furniture)} white shape{"s" if len(res.furniture) != 1 else ""} on the floors{cut}.')
    elif res.areas:
        n.append('Furniture: no white shapes on the floors.')
    ev = res.scale_evidence
    if ev:
        n.append(f'Scale: only a guess, about {ev["px_per_metre"]:.0f} pixels per metre: {ev["pieces"]} pieces of about '
                 f'{ev["size_px"]:.0f} pixels (the commonest small furniture) taken as seats {ev["taken_as_m"]} m wide. '
                 f'Set the true scale: click two points a known distance apart.')
    else:
        n.append('Scale: no guess (too little furniture to go by): set it by clicking two points a known distance apart.')
    n.append('Doors and glass cannot be read from a picture: gaps between wall ends become passages.')
    if res.lines:
        n.append('Lettering, outlines and the other lines are kept on a layer the builder ignores, so the plan shows the '
                 'whole drawing.')
