#!/usr/bin/env python3
"""Step PI (picture input), stage A: the synthetic plan PICTURE of the picture reader's tests (`services/builder/tests/
test_pi_picture.py`).

    node tools/run-builder-py.mjs tools/pi/make-test-picture.py --out <dir>
        writes pi-plan.png, pi-plan.pdf and pi-facts.json into <dir> (made at test time, never committed: the place for a
        copy in the app is fixtures/pi/made/, which app/.gitignore must ignore)
    node tools/run-builder-py.mjs tools/pi/make-test-picture.py --check
        makes them twice into two temporary folders and compares them byte for byte (determinism)

Pillow and numpy only. The picture (800 x 560 px, drawn at 40 px per metre) is what a render saved as a picture looks like:
  * white paper; two rooms side by side, each a FLAT FILL colour (room A beige 238 226 210, room B light blue 205 222 240);
  * solid black walls 10 px thick round both and between them; a door gap in the middle wall (the two fills meet on a 1 px
    threshold line) and an entrance gap in the bottom wall of room A (paper there);
  * a round column (18 px across) and a square one (16 px) in room B;
  * furniture as WHITE shapes with a 1 px dark outline: a table, a round table and an L-shaped counter in room A; six
    chairs (20 px outside, 18 px white: 0.45 m) in a row and a sofa standing AGAINST the top wall in room B (its white is not
    a hole in the fill: the wall closes it);
  * lettering (Pillow's bundled font at 22 px: strokes of 2 - 3 px) in both rooms and above the building, a thin dimension
    line with ticks and a figure below it;
  * a soft-shadowed PLANT in room B: a blurred grey halo on the fill, 24 thin radiating strokes and a dark centre 10 px across.
The PDF is one page holding the picture as a JPEG (Pillow's PDF writer, DCTDecode, quality 85) at 100 dpi (576 x 403.2 pt),
with no dates in it. pi-facts.json records what was drawn, in pixel coordinates (x right, y down; the pixel (c, r) is the
square [c, c + 1] x [r, r + 1]): rectangles as [x0, y0, x1, y1].
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 800, 560
PX_PER_M = 40
PAPER = (255, 255, 255)
ROOM_A = (238, 226, 210)
ROOM_B = (205, 222, 240)
INK = (0, 0, 0)
LINE = (30, 30, 30)
ROOMS = {'A': [100, 100, 400, 400], 'B': [410, 100, 700, 400]}
WALLS = [[90, 90, 710, 100], [90, 400, 200, 410], [250, 400, 710, 410], [90, 100, 100, 400], [700, 100, 710, 400],
         [400, 100, 410, 220], [400, 260, 410, 400]]
DOOR_GAP = [400, 220, 410, 260]
ENTRANCE_GAP = [200, 400, 250, 410]
ROUND_COLUMN = {'centre': [520, 330], 'radius': 9}
SQUARE_COLUMN = [625, 150, 641, 166]
PLANT = {'centre': [650, 345], 'halo': 26, 'strokes': 22, 'core': 5}
PDF_DPI = 100.0
JPEG_QUALITY = 85


def _mask_rect(r: list[int]) -> np.ndarray:
    m = np.zeros((H, W), bool)
    m[r[1]:r[3], r[0]:r[2]] = True
    return m


def _mask_draw(fn) -> np.ndarray:
    im = Image.new('L', (W, H), 0)
    fn(ImageDraw.Draw(im))
    return np.asarray(im) > 0


def _erode1(m: np.ndarray) -> np.ndarray:
    p = np.pad(m, 1, constant_values=False)
    out = m.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            out &= p[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]
    return out


def _furniture() -> list[dict]:
    """Each piece: its outer mask (outline included) and its facts."""
    out = []

    def rect(name: str, r: list[int], against: bool = False) -> None:
        out.append({'name': name, 'shape': 'rect', 'outer': r, 'against': against, 'mask': _mask_rect(r)})

    rect('table', [140, 140, 200, 170])
    c = (300, 160)
    out.append({'name': 'round table', 'shape': 'circle', 'centre': list(c), 'radius': 14, 'against': False,
                'mask': _mask_draw(lambda d: d.ellipse([c[0] - 14, c[1] - 14, c[0] + 13, c[1] + 13], fill=255))})
    leg1, leg2 = [130, 330, 230, 352], [130, 250, 152, 352]
    out.append({'name': 'L counter', 'shape': 'L', 'outer': [leg1, leg2], 'against': False,
                'mask': _mask_rect(leg1) | _mask_rect(leg2)})
    for k in range(6):
        x = 440 + 30 * k
        rect(f'chair {k + 1}', [x, 200, x + 20, 220])
    rect('sofa', [560, 100, 660, 126], against=True)
    return out


def _font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except (TypeError, OSError):
        return ImageFont.load_default()


def draw() -> tuple[Image.Image, dict]:
    a = np.zeros((H, W, 3), np.float32)
    a[:] = PAPER
    room_masks = {k: _mask_rect(r) for k, r in ROOMS.items()}
    a[room_masks['A']] = ROOM_A
    a[room_masks['B']] = ROOM_B
    # the door gap: the two fills meet on a 1 px threshold line
    a[DOOR_GAP[1]:DOOR_GAP[3], 400:405] = ROOM_A
    a[DOOR_GAP[1]:DOOR_GAP[3], 405:410] = ROOM_B
    a[DOOR_GAP[1]:DOOR_GAP[3], 405:406] = LINE
    # the plant's soft shadow: a blurred disk darkening the fill by up to 45 levels
    cx, cy = PLANT['centre']
    halo = Image.new('L', (W, H), 0)
    ImageDraw.Draw(halo).ellipse([cx - PLANT['halo'], cy - PLANT['halo'], cx + PLANT['halo'], cy + PLANT['halo']], fill=255)
    halo = np.asarray(halo.filter(ImageFilter.GaussianBlur(7)), np.float32) / 255.0
    a -= (45.0 * halo)[..., None]
    a = np.clip(a, 0, 255)
    # walls and columns
    wall = np.zeros((H, W), bool)
    for r in WALLS:
        wall |= _mask_rect(r)
    rc = ROUND_COLUMN
    col_round = _mask_draw(lambda d: d.ellipse([rc['centre'][0] - rc['radius'], rc['centre'][1] - rc['radius'],
                                                rc['centre'][0] + rc['radius'] - 1, rc['centre'][1] + rc['radius'] - 1],
                                               fill=255))
    col_square = _mask_rect(SQUARE_COLUMN)
    a[wall | col_round | col_square] = INK
    # furniture: white inside a 1 px outline
    pieces = _furniture()
    for p in pieces:
        inner = _erode1(p['mask'])
        a[p['mask']] = INK
        a[inner] = PAPER
        p['white'] = inner
    img = Image.fromarray(a.round().astype(np.uint8), 'RGB')
    d = ImageDraw.Draw(img)
    # the plant: thin radiating strokes and a dark centre
    for k in range(24):
        t = 2 * math.pi * k / 24
        d.line([(cx + 3 * math.cos(t), cy + 3 * math.sin(t)),
                (cx + PLANT['strokes'] * math.cos(t), cy + PLANT['strokes'] * math.sin(t))], fill=(40, 60, 40), width=1)
    core = PLANT['core']
    d.ellipse([cx - core, cy - core, cx + core - 1, cy + core - 1], fill=(10, 20, 10))
    # lettering and a dimension line
    font = _font(22)
    small = _font(14)
    texts = []
    for txt, xy, f in (('ROOM A', (220, 200), font), ('ROOM B', (440, 270), font), ('OFFICE PLAN', (300, 40), font),
                       ('15.50 M', (370, 478), small)):
        d.text(xy, txt, fill=LINE, font=f)
        texts.append({'text': txt, 'bbox': [int(v) for v in d.textbbox(xy, txt, font=f)]})
    d.line([(90, 470), (709, 470)], fill=LINE, width=1)
    for x in (90, 709):
        d.line([(x - 4, 474), (x + 4, 466)], fill=LINE, width=1)
        d.line([(x, 462), (x, 478)], fill=LINE, width=1)
    facts = {
        'format': 'pi-test-picture/1', 'size': [W, H], 'pxPerMetre': PX_PER_M, 'paper': list(PAPER),
        'rooms': [{'name': k, 'rect': r, 'colour': list(ROOM_A if k == 'A' else ROOM_B)} for k, r in ROOMS.items()],
        'walls': WALLS, 'doorGap': DOOR_GAP, 'entranceGap': ENTRANCE_GAP,
        'columns': [{'kind': 'round', 'centre': ROUND_COLUMN['centre'], 'radius': ROUND_COLUMN['radius']},
                    {'kind': 'square', 'rect': SQUARE_COLUMN}],
        'furniture': [{k: v for k, v in p.items() if k not in ('mask', 'white')} | {'whitePx': int(p['white'].sum()),
                       'whiteBounds': _bounds(p['white'])} for p in pieces],
        'chairWhitePx': 18,
        'lettering': texts,
        'plant': PLANT,
        'pdf': {'dpi': PDF_DPI, 'pagePt': [W * 72 / PDF_DPI, H * 72 / PDF_DPI], 'jpegQuality': JPEG_QUALITY},
    }
    return img, facts


def _bounds(m: np.ndarray) -> list[int]:
    ys, xs = np.nonzero(m)
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


def make(out: Path) -> list[Path]:
    out.mkdir(parents=True, exist_ok=True)
    img, facts = draw()
    png, pdf, js = out / 'pi-plan.png', out / 'pi-plan.pdf', out / 'pi-facts.json'
    img.save(png, 'PNG', optimize=False)
    img.save(pdf, 'PDF', resolution=PDF_DPI, quality=JPEG_QUALITY, creationDate=None, modDate=None)
    js.write_bytes((json.dumps(facts, indent=1) + '\n').encode('utf-8'))
    return [png, pdf, js]


def _sha1(p: Path) -> str:
    return hashlib.sha1(p.read_bytes()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--out')
    g.add_argument('--check', action='store_true')
    args = ap.parse_args()
    if args.out:
        for p in make(Path(args.out)):
            print(f'{p}  {p.stat().st_size} bytes  sha1 {_sha1(p)[:12]}')
        return 0
    with tempfile.TemporaryDirectory() as t1, tempfile.TemporaryDirectory() as t2:
        a, b = make(Path(t1)), make(Path(t2))
        bad = [x.name for x, y in zip(a, b) if x.read_bytes() != y.read_bytes()]
        for x in a:
            print(f'{x.name}  sha1 {_sha1(x)[:12]}')
    if bad:
        print('NOT deterministic: ' + ', '.join(bad))
        return 1
    print('deterministic: the same bytes twice')
    return 0


if __name__ == '__main__':
    sys.exit(main())
