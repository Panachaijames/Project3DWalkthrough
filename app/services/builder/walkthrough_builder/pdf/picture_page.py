"""A PICTURE page of a PDF into the plan (step PI, PI-1 stage B; 18 Dec 2026): the image a page is (`read.picture_image`:
no painted path, no text, one image over half the page or more), decoded, turned as it is shown, read by `picture.py`,
and written into the DXF and beside it.

    load(reader, page, name) -> PicturePage        the image decoded (RGB, as shown) and where it lies on the page
    guess_scale(pp) -> int | None                  1:N from the reader's px-per-metre guess (20 - 1000), else None
    write(msp, pp, origin_pt, k) -> counts         the read into the DXF's four PICTURE layers
    sidecar(out_dir, pps, scale, origins) -> names the pictures and pictures.json beside plan.dxf
    notes(pp, scale, proposed, several) -> [sentence, ...]

* **Decoding**: a plain JPEG (/DCTDecode alone, DeviceRGB or DeviceGray, 8 bits, no /Decode) is opened by Pillow from the
  PDF's own bytes; its soft mask, when it has one, is decoded by pypdf and, when every pixel of it is opaque, changes
  nothing (Photoshop saves one so). Anything else goes through pypdf (pinned 6.14.2: /JPXDecode, /FlateDecode, masks ...)
  and is composited on white. What neither decodes is refused with a sentence (PdfError), as is a picture above
  picture.MAX_PIXELS (PictureError, before decoding) or one drawn at a slant (only upright, flipped or a quarter turn).
* **Where it lies**: the image's unit square through its transform gives its box on the shown page; the pixels are turned
  and flipped so that the picture's x runs right and its y down on the page: the pixel (px, py) (its corner, the picture
  reader's coordinates) lies at page point (x0 + px * sx, y1 - py * sy), sx and sy the points per pixel.
* **The layers** (`layers.PICTURE_LAYERS`, the same names on every page): PICTURE-WALL, one solid HATCH per wall polygon
  (its holes inner loops: the builder reads a hatch's loops even-odd); PICTURE-AREA, one closed LWPOLYLINE per floor
  area (its outer ring: an area inside another is its own polyline); PICTURE-FURNITURE, one closed LWPOLYLINE per piece;
  PICTURE-LINES, every ring of the stroke outlines as a closed LWPOLYLINE.
* **The sidecar** (for the 3D view's plan picture): `picture-<n>.jpg` (the PDF's own bytes when the picture is a plain
  JPEG shown upright) or `picture-<n>.png` (RGB), and `pictures.json` {format 'picture-pages/1', scale, pages: [{n, file,
  size [W, H], mmPerPx [sx, sy], topLeftMm [X, Y]}]}, drawing millimetres with y up: the pixel (px, py) lies at
  (X + px * sx, Y - py * sy). A picture over 4096 px on its long side is written reduced to 4096 (`picture-<n>.jpg`,
  JPEG quality 90; step PI, PI-3): size and mmPerPx are the file's. The worker keeps these files in the conversion's cache
  entry and hands them to the build, which writes the model's pictureFrame (out/planpicture.py).
"""
from __future__ import annotations

import io
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from shapely.geometry import Polygon

from .. import jsonfile
from . import layers as L
from . import picture as PIC
from .place import MM_PER_PT
from .read import SCALE_MAX, SCALE_MIN, Page, PdfError, PdfImage, image_box, picture_image

PLAIN_SPACES = ('/DeviceRGB', '/DeviceGray')
SKEW = 1e-6                                      # a transform's off-axis share still taken as upright (rounding)
# An area's outline is smoothed in drawing millimetres before it is written: the builder closes the cracks of its
# structure with a 5 cm mitred closing, and that cuts a room outline (a 2 cm strip) wherever the outline has a notch or
# a zigzag narrower than about 12 cm, the steps a picture's anti-aliased edge leaves; an outline cut so never closes
# into a room. Closing then opening by 8 cm (round) takes such notches away; 6 cm was not enough on the owner's file.
AREA_SMOOTH_MM = 80.0
AREA_SIMPLIFY_MM = 10.0
AREA_MIN_MM2 = 1e6                               # parts under 1 m2 are dropped (the builder ignores such outlines)
# The sidecar picture (the 3D view's plan picture, step PI, PI-3): at most 4096 px on its long side (a WebGL texture's
# common limit); a larger one is reduced and written as a JPEG.
SIDECAR_MAX_PX = 4096
SIDECAR_JPEG_QUALITY = 90


@dataclass
class PicturePage:
    n: int
    image: Image.Image                           # RGB, as shown
    x0: float                                    # page points: the picture's left ...
    y1: float                                    # ... and top edge on the shown page
    sx: float                                    # page points per pixel, across ...
    sy: float                                    # ... and down
    jpeg: bytes | None                           # the PDF's own bytes, when a plain JPEG shown upright
    stored: str                                  # the filters, for the log ('DCTDecode')
    read: PIC.PictureRead | None = None
    seconds: float = 0.0                         # decoding

    @property
    def size(self) -> tuple[int, int]:
        return self.image.size


def _filters(xobj: Any) -> list[str]:
    f = xobj.get('/Filter')
    if f is None:
        return []
    if isinstance(f, (list, tuple)) or type(f).__name__ == 'ArrayObject':
        return [str(x) for x in f]
    return [str(f)]


def _decode_pypdf(xobj: Any) -> Image.Image:
    from pypdf.generic._image_xobject import _xobj_to_image  # noqa: PLC0415 - pinned 6.14.2; the page list never needs it
    _ext, _data, img = _xobj_to_image(xobj)
    if not isinstance(img, Image.Image):
        raise ValueError('no picture came out')
    img.load()
    return img


def _decode(img: PdfImage, n: int) -> tuple[Image.Image, bool]:
    """-> (RGB picture as stored, whether it is a plain JPEG: its own bytes show it exactly)."""
    x = img.xobj
    filters = _filters(x)
    try:
        plain = (filters == ['/DCTDecode'] and str(x.get('/ColorSpace')) in PLAIN_SPACES
                 and int(x.get('/BitsPerComponent') or 8) == 8 and x.get('/Decode') is None and x.get('/Mask') is None)
        if plain:
            im = Image.open(io.BytesIO(x._data))
            im.load()
            if im.mode not in ('RGB', 'L'):
                plain = False
            smask = x.get('/SMask')
            if plain and smask is not None:
                alpha = _decode_pypdf(smask.get_object())
                lo = alpha.convert('L').getextrema()[0]
                plain = lo == 255
            if plain:
                return im.convert('RGB'), True
        return PIC.to_rgb(_decode_pypdf(x)), False
    except (PdfError, PIC.PictureError):
        raise
    except Exception as exc:                                     # noqa: BLE001 - Pillow and pypdf raise many kinds
        how = '+'.join(f.lstrip('/') for f in filters) or 'unfiltered'
        raise PdfError(f'the picture on page {n} cannot be decoded ({how}: {type(exc).__name__}: {str(exc)[:100]})') from exc


def load(reader: Any, page: Page, name: str) -> PicturePage:
    """The picture page `page` (read with keep=True or False: only its images are used) decoded and placed."""
    img = picture_image(page)
    if img is None:
        raise PdfError(f'page {page.n} is not a picture page')
    W0, H0 = img.width, img.height
    if W0 * H0 > PIC.MAX_PIXELS:
        raise PIC.PictureError(f'The picture on page {page.n} of {name} is {W0} \u00d7 {H0} pixels ({W0 * H0 / 1e6:.0f} '
                               f'megapixels): pictures above {PIC.MAX_PIXELS / 1e6:.0f} megapixels are not read. Save it '
                               f'smaller (about 4000 pixels across is plenty) and upload it again.')
    a, b, c, d = img.matrix[:4]
    upright = abs(b) + abs(c) <= SKEW * (abs(a) + abs(d))
    quarter = abs(a) + abs(d) <= SKEW * (abs(b) + abs(c))
    if not (upright or quarter) or (abs(a) + abs(b) + abs(c) + abs(d)) == 0:
        raise PdfError(f'the picture on page {page.n} is drawn at a slant, not upright or a quarter turn: save the page again '
                       f'with the picture upright')
    t0 = time.time()
    rgb, plain = _decode(img, page.n)
    if rgb.size != (W0, H0):
        raise PdfError(f'the picture on page {page.n} decodes to {rgb.size[0]} \u00d7 {rgb.size[1]} pixels, not the '
                       f'{W0} \u00d7 {H0} it says')
    arr = np.asarray(rgb)
    turned = False
    if upright:
        if a < 0:
            arr, turned = arr[:, ::-1], True
        if d < 0:
            arr, turned = arr[::-1, :], True
    else:                                        # a quarter turn: the stored rows run across the shown page
        arr, turned = arr.transpose(1, 0, 2), True
        if c > 0:
            arr = arr[:, ::-1]
        if b > 0:
            arr = arr[::-1, :]
    shown = Image.fromarray(np.ascontiguousarray(arr), 'RGB') if turned else rgb
    x0, y0, x1, y1 = image_box(img)
    W, H = shown.size
    stored = '+'.join(f.lstrip('/') for f in _filters(img.xobj)) or 'unfiltered'
    return PicturePage(n=page.n, image=shown, x0=x0, y1=y1, sx=(x1 - x0) / W, sy=(y1 - y0) / H,
                       jpeg=bytes(img.xobj._data) if plain and not turned else None, stored=stored,
                       seconds=round(time.time() - t0, 2))


def guess_scale(pp: PicturePage) -> int | None:
    """1:N from the reader's guess: a metre is `ppm` pixels, sx points each, of paper at MM_PER_PT mm a point."""
    ppm = pp.read.px_per_metre_guess if pp.read is not None else None
    if not ppm:
        return None
    n = round(1000.0 / (ppm * pp.sx * MM_PER_PT))
    return int(min(SCALE_MAX, max(SCALE_MIN, n)))


def _ring(coords: Any, to_mm) -> list[tuple[float, float]]:
    pts = [to_mm(x, y) for x, y in coords]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts


def _smooth_area(poly: Polygon) -> list[Polygon]:
    """An area's outline in drawing millimetres, closed then opened by AREA_SMOOTH_MM (round) and simplified: its parts
    of AREA_MIN_MM2 or more, outer rings only; the outline as it is when nothing that big is left."""
    if not poly.is_valid:
        poly = poly.buffer(0)
    r, q = AREA_SMOOTH_MM, 4
    g = poly.buffer(r, join_style='round', quad_segs=q).buffer(-r, join_style='round', quad_segs=q)
    g = g.buffer(-r, join_style='round', quad_segs=q).buffer(r, join_style='round', quad_segs=q)
    parts = [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon) and p.area >= AREA_MIN_MM2]
    out = [Polygon(p.exterior).simplify(AREA_SIMPLIFY_MM) for p in parts]
    out = [p for p in out if isinstance(p, Polygon) and not p.is_empty]
    if out:
        return out
    return [p for p in getattr(poly, 'geoms', [poly]) if isinstance(p, Polygon) and not p.is_empty][:1] or []


def write(msp: Any, pp: PicturePage, origin_pt: float, k: float, layer) -> dict[str, int]:
    """The read of `pp` into the modelspace at millimetres (k mm a point); `layer(name)` makes a layer and gives its
    name. -> counts."""
    r = pp.read
    assert r is not None

    def to_mm(px: float, py: float) -> tuple[float, float]:
        return ((pp.x0 + px * pp.sx + origin_pt) * k, (pp.y1 - py * pp.sy) * k)

    n = {'entities': 0, 'walls': 0, 'areas': 0, 'furniture': 0, 'lines': 0, 'lineVertices': 0}
    wl = layer(L.PICTURE_WALL)
    for p in r.walls:
        h = msp.add_hatch(dxfattribs={'layer': wl})
        h.set_solid_fill(color=256, style=0)
        h.paths.add_polyline_path(_ring(p.exterior.coords, to_mm), is_closed=True, flags=1)
        for hole in p.interiors:
            h.paths.add_polyline_path(_ring(hole.coords, to_mm), is_closed=True, flags=0)
        n['walls'] += 1
    al = layer(L.PICTURE_AREA)
    for ar in r.areas:
        mm = Polygon(_ring(ar.polygon.exterior.coords, to_mm))
        for part in _smooth_area(mm):
            msp.add_lwpolyline(_ring(part.exterior.coords, lambda x, y: (x, y)), close=True, dxfattribs={'layer': al})
            n['areas'] += 1
    fl = layer(L.PICTURE_FURNITURE)
    for p in r.furniture:
        msp.add_lwpolyline(_ring(p.exterior.coords, to_mm), close=True, dxfattribs={'layer': fl})
        n['furniture'] += 1
    ll = layer(L.PICTURE_LINES)
    for p in r.lines:
        for ring in (p.exterior, *p.interiors):
            pts = _ring(ring.coords, to_mm)
            msp.add_lwpolyline(pts, close=True, dxfattribs={'layer': ll})
            n['lines'] += 1
            n['lineVertices'] += len(pts)
    n['entities'] = n['walls'] + n['areas'] + n['furniture'] + n['lines']
    return n


def sidecar(out_dir: Path, pps: list[PicturePage], scale: int, origins: list[float]) -> list[str]:
    """The pictures and pictures.json in `out_dir` -> the files' names (pictures.json last); [] for no picture.
    Step PI, PI-3: a picture longer than SIDECAR_MAX_PX on a side is written reduced to that (Pillow LANCZOS, JPEG quality
    SIDECAR_JPEG_QUALITY, `picture-<n>.jpg`); its size and mm per pixel describe the file written, its top left is the
    same."""
    if not pps:
        return []
    k = MM_PER_PT * scale
    names, pages = [], []
    for pp in sorted(pps, key=lambda p: p.n):
        W0, H0 = pp.size
        W, H = W0, H0
        if max(W0, H0) > SIDECAR_MAX_PX:
            f = SIDECAR_MAX_PX / max(W0, H0)
            W, H = max(1, min(SIDECAR_MAX_PX, round(W0 * f))), max(1, min(SIDECAR_MAX_PX, round(H0 * f)))
            name = f'picture-{pp.n}.jpg'
            pp.image.convert('RGB').resize((W, H), Image.LANCZOS).save(out_dir / name, 'JPEG',
                                                                        quality=SIDECAR_JPEG_QUALITY)
        elif pp.jpeg is not None:
            name = f'picture-{pp.n}.jpg'
            (out_dir / name).write_bytes(pp.jpeg)
        else:
            name = f'picture-{pp.n}.png'
            pp.image.save(out_dir / name, 'PNG')
        names.append(name)
        sx, sy = pp.sx * W0 / W, pp.sy * H0 / H          # page points per pixel OF THE FILE (the same when not reduced)
        pages.append({'n': pp.n, 'file': name, 'size': [W, H], 'mmPerPx': [round(sx * k, 6), round(sy * k, 6)],
                      'topLeftMm': [round((pp.x0 + origins[pp.n - 1]) * k, 3), round(pp.y1 * k, 3)]})
    jsonfile.write(out_dir / 'pictures.json', {'format': 'picture-pages/1', 'scale': int(scale), 'pages': pages})
    return names + ['pictures.json']


def notes(pp: PicturePage, scale: int, proposed: bool, several: bool) -> list[str]:
    """The reader's notes for staff, its own scale sentence replaced by the 1:N one (said only when N was proposed)."""
    r = pp.read
    assert r is not None
    head = f'Page {pp.n}: ' if several else ''
    out = [head + s for s in r.notes if not s.startswith('Scale:')]
    if proposed:
        ev = r.scale_evidence
        if ev:
            out.append(f'{head}The scale 1:{scale} is a guess from the furniture: {ev["pieces"]} pieces of about '
                       f'{ev["size_px"]:.0f} pixels (the commonest small furniture) taken as seats {ev["taken_as_m"]} m '
                       f'wide, about {ev["px_per_metre"]:.0f} pixels per metre. Confirm the scale on the Files step.')
        else:
            out.append(f'{head}The scale 1:{scale} is a guess: the picture has too little furniture to tell its size. '
                       f'Confirm the scale on the Files step.')
    return out
