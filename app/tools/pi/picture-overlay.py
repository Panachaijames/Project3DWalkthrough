#!/usr/bin/env python3
"""Step PI (picture input), stage A: what the picture reader (`walkthrough_builder/pdf/picture.py`) reads, drawn over the picture.

    node tools/run-builder-py.mjs tools/pi/picture-overlay.py <pdf-or-image> --out <dir> [--page N]

* A PDF: the page's image XObject (pypdf + Pillow, any colour space to RGB; with several, the one of most pixels, and the
  tool says so); any other file is opened with Pillow.
* `read_picture` reads it; the tool writes into <dir>:
    overlay.png       the faded picture; walls filled red, floor areas tinted (one tint per fill colour), furniture outlined
                      blue, lines thin grey
    overlay-tl.png, overlay-tr.png, overlay-bl.png, overlay-br.png   its four quarters at twice the size
    read.json         the counts, the colours, the scale guess and its evidence, the notes, the run time
  and prints the counts, the guess and the notes.
Standard library and the builder venv's libraries only; writes nothing but <dir>.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'services' / 'builder'))
from walkthrough_builder.pdf.picture import read_picture  # noqa: E402

TINTS = [(255, 170, 60), (70, 140, 255), (60, 200, 90), (190, 90, 230), (0, 200, 210), (230, 80, 140), (150, 150, 40)]


def picture_of(path: Path, page: int) -> tuple[Image.Image, str]:
    if path.suffix.lower() != '.pdf':
        im = Image.open(path)
        im.load()
        return im, f'{path.name}: {im.size[0]} x {im.size[1]} px, mode {im.mode}'
    from pypdf import PdfReader
    reader = PdfReader(str(path))
    if not 1 <= page <= len(reader.pages):
        raise SystemExit(f'{path.name} has {len(reader.pages)} page(s): there is no page {page}.')
    imgs = list(reader.pages[page - 1].images)
    if not imgs:
        raise SystemExit(f'Page {page} of {path.name} holds no picture.')
    pics = [(i.image, i.name) for i in imgs]
    pics.sort(key=lambda t: -(t[0].size[0] * t[0].size[1]))
    im, name = pics[0]
    say = f'{path.name} page {page}: picture {name} {im.size[0]} x {im.size[1]} px, mode {im.mode}'
    if len(pics) > 1:
        say += f' (the largest of {len(pics)} pictures on the page)'
    return im, say


def _ring(coords, k: float) -> list[tuple[float, float]]:
    return [(x * k - 0.5, y * k - 0.5) for x, y in coords]


def draw(base: Image.Image, res, k: float) -> Image.Image:
    """The overlay at k times the picture's size."""
    W, H = base.size
    big = base.convert('RGB').resize((int(W * k), int(H * k)), Image.BICUBIC) if k != 1 else base.convert('RGB')
    faded = Image.blend(big, Image.new('RGB', big.size, (255, 255, 255)), 0.65).convert('RGBA')
    tint_of: dict[tuple[int, int, int], tuple[int, int, int]] = {}
    for ar in res.areas:
        tint_of.setdefault(ar.colour, TINTS[len(tint_of) % len(TINTS)])
    lay = Image.new('RGBA', faded.size, (0, 0, 0, 0))
    for ar in res.areas:
        one = Image.new('RGBA', faded.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(one)
        t = tint_of[ar.colour]
        d.polygon(_ring(ar.polygon.exterior.coords, k), fill=t + (95,), outline=t + (255,))
        for h in ar.polygon.interiors:
            d.polygon(_ring(h.coords, k), fill=(0, 0, 0, 0), outline=t + (255,))
        lay = Image.alpha_composite(lay, one)
    out = Image.alpha_composite(faded, lay)
    d = ImageDraw.Draw(out)
    lw = max(1, int(round(k * 0.5)))
    for p in res.lines:
        d.line(_ring(p.exterior.coords, k), fill=(110, 110, 110, 255), width=1)
        for h in p.interiors:
            d.line(_ring(h.coords, k), fill=(110, 110, 110, 255), width=1)
    wl = Image.new('RGBA', out.size, (0, 0, 0, 0))
    dw = ImageDraw.Draw(wl)
    for p in res.walls:
        dw.polygon(_ring(p.exterior.coords, k), fill=(225, 0, 0, 200), outline=(140, 0, 0, 255))
        for h in p.interiors:
            dw.polygon(_ring(h.coords, k), fill=(0, 0, 0, 0), outline=(140, 0, 0, 255))
    out = Image.alpha_composite(out, wl)
    d = ImageDraw.Draw(out)
    for p in res.furniture:
        d.line(_ring(p.exterior.coords, k), fill=(0, 60, 255, 255), width=lw + 1)
    for p in res.walls:                                                  # the wall vertices, to judge the simplification
        for x, y in _ring(p.exterior.coords, k):
            d.rectangle([x - 1, y - 1, x + 1, y + 1], fill=(255, 255, 0, 255))
    return out.convert('RGB')


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('source')
    ap.add_argument('--out', required=True)
    ap.add_argument('--page', type=int, default=1)
    args = ap.parse_args()
    src, out = Path(args.source), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    im, say = picture_of(src, args.page)
    t1 = time.time()
    res = read_picture(im)
    t2 = time.time()
    W, H = res.width, res.height
    base = im.convert('RGB') if im.mode in ('RGB', 'L', 'P', 'CMYK', 'RGBA') else im.convert('RGB')
    draw(base, res, 1).save(out / 'overlay.png')
    two = draw(base, res, 2)
    for name, (x0, y0, x1, y1) in {'tl': (0, 0, W // 2, H // 2), 'tr': (W // 2, 0, W, H // 2),
                                   'bl': (0, H // 2, W // 2, H), 'br': (W // 2, H // 2, W, H)}.items():
        two.crop((x0 * 2, y0 * 2, x1 * 2, y1 * 2)).save(out / f'overlay-{name}.png')
    wall_v = sum(len(p.exterior.coords) - 1 + sum(len(h.coords) - 1 for h in p.interiors) for p in res.walls)
    summary = {
        'source': say, 'seconds': {'extract': round(t1 - t0, 2), 'read': res.seconds, 'total': round(time.time() - t0, 2)},
        'size': [W, H], 'reducedBy': res.reduced_by, 'paper': res.paper, 'strokePx': res.stroke_px,
        'openingPx': res.opening_px, 'fills': res.fills,
        'walls': {'count': len(res.walls), 'vertices': wall_v, 'px2': [int(round(p.area)) for p in res.walls]},
        'areas': [{'name': a.name, 'colour': a.colour, 'px2': a.pixels, 'vertices': len(a.polygon.exterior.coords) - 1,
                   'holes': len(a.polygon.interiors)} for a in res.areas],
        'furniture': {'count': len(res.furniture)},
        'lines': {'count': len(res.lines), 'vertices': res.line_vertices},
        'pxPerMetreGuess': res.px_per_metre_guess, 'scaleEvidence': res.scale_evidence, 'stats': res.stats,
        'notes': res.notes,
    }
    (out / 'read.json').write_text(json.dumps(summary, indent=1, default=str), encoding='utf-8')
    print(say)
    print(f'read in {res.seconds} s (extract {t1 - t0:.2f} s); paper {res.paper}; stroke {res.stroke_px} px; '
          f'opening {res.opening_px} px')
    print(f'walls {len(res.walls)} ({wall_v} vertices); areas {len(res.areas)}; furniture {len(res.furniture)}; '
          f'lines {len(res.lines)} ({res.line_vertices} vertices)')
    for a in res.areas:
        print(f'  area {a.name} {a.colour}: {a.pixels} px2')
    print(f'scale guess: {res.px_per_metre_guess} px/m  {res.scale_evidence}')
    for n in res.notes:
        print(' -', n)
    print(f'wrote {out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
