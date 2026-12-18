"""The plan picture under the model (step PI, PI-3; 18 Dec 2026): a floor built from a PDF's PICTURE page gets
`model.pictureFrame[floor]` and its picture as an output file, so the saved version shows the picture under the model
(the viewer's "Plan picture" tick, packages/viewer/src/core/pictures.ts; the API passes the file as the floor's
plan-picture asset on Save, drafts/save.py).

    plan_pictures(result, ctx, log) -> {output name: bytes}     sets result['model']['pictureFrame'] when any floor has one

* **Where the pictures are**: the worker copies a PDF's `pictures.json` and the pictures it names from the conversion's
  cache entry into `<ctx tmpDir>/pictures/<source sha1>/` before the build child starts (job.py `copy_pictures`); no key
  of the context names them. `pictures.json` (pdf/picture_page.py `sidecar`): {format 'picture-pages/1', scale, pages:
  [{n, file, size [W, H], mmPerPx [sx, sy], topLeftMm [X, Y]}]}, drawing millimetres with y up: the pixel (px, py) lies at
  (X + px * sx, Y - py * sy); a PDF is read in millimetres, so a sheet metre is a drawing millimetre / 1000.
* **The page of a floor**: the picture whose rectangle (sheet m) overlaps the floor's area (its box + pad) most; under a
  `wholeFile` area, the first page; a box that meets no picture has none.
* **The frame**: the viewer puts the pixel (px, py) at model ((px - ox) / kx - offset x, -(py - oy) / ky - offset y);
  the build has sheet = model + toSheet (`floors_frame[floor].toSheet`, t). With the pixel at sheet ((X + px sx) / 1000,
  (Y - py sy) / 1000):
      kx = 1000 / sx,  ky = 1000 / sy,
      ox = (1000 t_x - X) / sx - kx * offset x,
      oy = (Y - 1000 t_y) / sy + ky * offset y,
  size = the file's [W, H], yDown true (proved against the built walls in tests/test_pi_plan_picture.py).
* **The file**: `plan-<i>.<jpg|png>`, i the floor's 1-based place in the model's floors (the store keys a plan picture by
  its file name, so no two floors share one), its bytes the sidecar picture's.
* Every other build is untouched: no pictures folder, no key, no file (the goldens stay byte for byte). A pictures.json
  that does not read, a picture missing or not of its listed size: no frame for that floor, one log line, the build goes
  on.
"""
from __future__ import annotations

import math
import re
from pathlib import Path
from typing import Any

from PIL import Image

from ..jsonfile import loads

FORMAT = 'picture-pages/1'
PICTURE_RE = re.compile(r'^picture-[0-9]{1,4}\.(jpg|png)$')
SHA1_RE = re.compile(r'^[0-9a-f]{40}$')
PLAN_NAME = 'plan-{i}.{ext}'                         # ^plan-[0-9]{1,3}\.(jpg|png)$ for up to 999 floors


class PictureFileError(ValueError):
    pass


def _num(v: Any) -> float | None:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(float(v)):
        return None
    return float(v)


def _pair(v: Any, positive: bool) -> tuple[float, float] | None:
    if not isinstance(v, list) or len(v) != 2:
        return None
    a, b = _num(v[0]), _num(v[1])
    if a is None or b is None or (positive and (a <= 0 or b <= 0)):
        return None
    return a, b


def read_pages(folder: Path) -> list[dict]:
    """The pages of `folder/pictures.json`, checked -> [{n, file, size (W, H), mm (sx, sy), top (X, Y)}]; raises
    PictureFileError with a short reason."""
    try:
        doc = loads((folder / 'pictures.json').read_bytes())
    except (OSError, ValueError) as exc:
        raise PictureFileError(f'pictures.json does not read ({type(exc).__name__})') from exc
    if not isinstance(doc, dict) or doc.get('format') != FORMAT or not isinstance(doc.get('pages'), list):
        raise PictureFileError(f'pictures.json is not {FORMAT}')
    out = []
    for p in doc['pages']:
        if not isinstance(p, dict):
            raise PictureFileError('pictures.json lists a page that is not a record')
        size, mm, top = p.get('size'), _pair(p.get('mmPerPx'), True), _pair(p.get('topLeftMm'), False)
        ok_size = (isinstance(size, list) and len(size) == 2
                   and all(isinstance(v, int) and not isinstance(v, bool) and v >= 1 for v in size))
        f = p.get('file')
        if not (isinstance(f, str) and PICTURE_RE.fullmatch(f)) or not ok_size or mm is None or top is None:
            raise PictureFileError('pictures.json lists a page it does not describe fully')
        out.append({'n': p.get('n'), 'file': f, 'size': (size[0], size[1]), 'mm': mm, 'top': top})
    if not out:
        raise PictureFileError('pictures.json lists no page')
    return out


def page_rect(page: dict) -> tuple[float, float, float, float]:
    """The picture's rectangle in sheet metres (x0, y0, x1, y1)."""
    (W, H), (sx, sy), (X, Y) = page['size'], page['mm'], page['top']
    return X / 1000.0, (Y - H * sy) / 1000.0, (X + W * sx) / 1000.0, Y / 1000.0


def choose_page(pages: list[dict], area: Any) -> dict | None:
    """The page whose rectangle overlaps the floor's area most (the first one on a tie); the first page for a whole-file
    area (or none given); None when a box meets no picture."""
    if not isinstance(area, dict) or area.get('kind') != 'box':
        return pages[0]
    try:
        x0, y0, x1, y1 = (float(v) for v in area['bbox'])
        pad = float(area.get('pad') or 0.0)
    except (KeyError, TypeError, ValueError):
        return pages[0]
    bx0, by0, bx1, by1 = min(x0, x1) - pad, min(y0, y1) - pad, max(x0, x1) + pad, max(y0, y1) + pad
    best, best_a = None, 0.0
    for p in pages:
        px0, py0, px1, py1 = page_rect(p)
        a = max(0.0, min(bx1, px1) - max(bx0, px0)) * max(0.0, min(by1, py1) - max(by0, py0))
        if a > best_a:
            best, best_a = p, a
    return best


def frame(page: dict, to_sheet: Any, offset: Any, file: str) -> dict:
    """model.pictureFrame for `page` (see the module text)."""
    (W, H), (sx, sy), (X, Y) = page['size'], page['mm'], page['top']
    tx, ty = float(to_sheet[0]), float(to_sheet[1])
    offx, offy = float(offset[0]), float(offset[1])
    kx, ky = 1000.0 / sx, 1000.0 / sy
    ox = (1000.0 * tx - X) / sx - kx * offx
    oy = (Y - 1000.0 * ty) / sy + ky * offy
    return {'file': file, 'size': [int(W), int(H)], 'pxPerMetreX': round(kx, 6), 'pxPerMetreY': round(ky, 6),
            'originPx': [round(ox, 3) + 0.0, round(oy, 3) + 0.0], 'yDown': True}


def plan_pictures(result: dict, ctx: dict, log) -> dict[str, bytes]:
    """The plan pictures of the floors built from a picture page: sets result['model']['pictureFrame'] (only when at
    least one floor has a picture) and returns their files {plan-<i>.<ext>: bytes} ({} for every other build)."""
    tmp = ctx.get('tmpDir')
    if not tmp:
        return {}
    base = Path(tmp) / 'pictures'
    if not base.is_dir():
        return {}
    model = result['model']
    frames_in = result.get('floors_frame') or {}
    pages_of: dict[str, list[dict] | PictureFileError] = {}
    frames: dict[str, dict] = {}
    files: dict[str, bytes] = {}
    for i, fl in enumerate(model['floors'], start=1):
        key = fl['key']
        fr = frames_in.get(key) or {}
        sha = fr.get('source')
        if not isinstance(sha, str) or not SHA1_RE.fullmatch(sha) or not (base / sha / 'pictures.json').is_file():
            continue
        folder = base / sha
        if sha not in pages_of:
            try:
                pages_of[sha] = read_pages(folder)
            except PictureFileError as exc:
                pages_of[sha] = exc
        pages = pages_of[sha]
        if isinstance(pages, PictureFileError):
            log(f'plan picture: floor {key} has none ({pages})')
            continue
        page = choose_page(pages, fr.get('area'))
        if page is None:
            log(f'plan picture: floor {key} has none (its area meets no picture page)')
            continue
        src = folder / page['file']
        try:
            with Image.open(src) as im:
                got = im.size
            data = src.read_bytes()
        except (OSError, ValueError) as exc:
            log(f'plan picture: floor {key} has none ({page["file"]} does not read: {type(exc).__name__})')
            continue
        if tuple(got) != tuple(page['size']):
            log(f'plan picture: floor {key} has none ({page["file"]} is {got[0]} x {got[1]} px, not the '
                f'{page["size"][0]} x {page["size"][1]} pictures.json says)')
            continue
        name = PLAN_NAME.format(i=i, ext=page['file'].rsplit('.', 1)[1])
        try:
            frames[key] = frame(page, fr['toSheet'], model['offset'], name)
        except (KeyError, TypeError, ValueError, IndexError) as exc:
            log(f'plan picture: floor {key} has none (no frame: {type(exc).__name__})')
            continue
        files[name] = data
        f = frames[key]
        log(f'plan picture: floor {key} from page {page["n"]} ({f["size"][0]} x {f["size"][1]} px, '
            f'{f["pxPerMetreX"]:.3f} x {f["pxPerMetreY"]:.3f} px a metre) as {name}')
    if frames:
        # beside the other per-floor keys, where the schema and the hotel's model have it (after doorHeadDefault)
        after = list(model)[list(model).index('doorHeadDefault') + 1:] if 'doorHeadDefault' in model else []
        rest = {k: model.pop(k) for k in after}
        rest.pop('pictureFrame', None)
        model['pictureFrame'] = frames
        model.update(rest)
    return files
