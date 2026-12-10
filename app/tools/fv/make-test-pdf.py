#!/usr/bin/env python3
"""FV0b: the synthetic layered PDF of the PDF input's tests (docs/fv/FV-DESIGN.md FV-9.1, FV-6).

    node tools/run-builder-py.mjs tools/fv/make-test-pdf.py --out <dir>
        writes fv-plan.pdf and pdf-facts.json into <dir> (made at test time, never committed: fixtures/fv/made/ is
        ignored by app/.gitignore)
    node tools/run-builder-py.mjs tools/fv/make-test-pdf.py --check
        makes them twice into two temporary folders and compares them byte for byte (determinism)

Standard library only (struct, zlib, hashlib, json). The file is written byte by byte:

  * PDF 1.7 with a cross-reference STREAM (type 1 and 2 entries, PNG-up predictor) and ONE object stream that holds the
    catalogue, the page tree, both pages, the fonts and the five layers; stream objects stay in the file body.
  * five optional-content layers named like the real plotted file's (`fvplan.dwg$0$A-WALL`: `<drawing>$0$<layer>`):
    A-WALL, A-DOOR, S-COLS, A-AREA-IDEN, A-ANNO-TTLB; every drawing operator sits in a `/OC /MCn BDC ... EMC` block.
  * page 1 (842 x 595 pt, scale 1:100, so 1 pt = 35.2778 mm): a room's walls as an outer rectangle (`re`) and an inner path
    (`m l l l h`) at 0.7 pt, 96 short diagonal hatch lines in the wall band at 0.18 pt (the same layer, A-WALL), a door
    (leaf line and a Bezier quarter arc) at 0.35 pt on A-DOOR, two column symbols made by ONE form object (`Do` twice
    through `cm`) on S-COLS, the room name LIVING in a Type0 / Identity-H font through a ToUnicode map, and the text 1:100
    in Helvetica. Content stream Flate-coded.
  * page 2: a corridor drawn under `0.5 0 0 0.5 0 0 cm` with doubled coordinates and doubled line widths (1.4 and 0.36),
    so the widths THROUGH THE TRANSFORM are again 0.7 and 0.18 pt; a door; the text 1:100. Content stream NOT coded.
The text is for readers (ToUnicode); the fonts are not embedded and the glyph ids are arbitrary: a viewer shows nothing
sensible. Compressed streams hold stored (uncompressed) zlib blocks, so the bytes do not depend on the zlib build.
No dates, no random numbers: the same bytes on every run. pdf-facts.json records what is in the file.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import struct
import sys
import tempfile
import zlib
from pathlib import Path

NAME = 'fv-plan.pdf'
DRAWING = 'fvplan.dwg'
LAYERS = ['A-WALL', 'A-DOOR', 'S-COLS', 'A-AREA-IDEN', 'A-ANNO-TTLB']
SCALE = 100                                   # 1:100
MM_PER_PT = 25.4 / 72 * SCALE                 # real millimetres per PDF point at 1:100


def layer_name(short: str) -> str:
    return f'{DRAWING}$0${short}'


def zlib_stored(data: bytes) -> bytes:
    """A valid zlib stream of `data` made of stored blocks only (bytes fixed by the format, not by the zlib build)."""
    out = bytearray(b'\x78\x01')
    i = 0
    while True:
        n = min(65535, len(data) - i)
        last = 1 if i + n >= len(data) else 0
        out += bytes([last]) + struct.pack('<HH', n, n ^ 0xFFFF) + data[i:i + n]
        i += n
        if last:
            break
    out += struct.pack('>I', zlib.adler32(data) & 0xFFFFFFFF)
    return bytes(out)


def num(x: float) -> str:
    """A PDF number: at most 3 decimals, no trailing zeros."""
    s = f'{x:.3f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


class Canvas:
    """Collects content-stream lines and the facts about them (paths per layer and effective line width)."""

    def __init__(self, scale: float = 1.0) -> None:
        self.lines: list[str] = []
        self.scale = scale                      # the current `cm` scale, so that facts record the width THROUGH the transform
        self.layer: str | None = None
        self.paths: dict[str, dict[str, int]] = {}     # layer -> '<width> pt' -> stroked paths
        self.fills: dict[str, int] = {}
        self.arcs = 0
        self.texts: list[str] = []
        self.width = 1.0

    def raw(self, s: str) -> None:
        self.lines.append(s)

    def begin(self, prop: str, layer: str) -> None:
        self.layer = layer
        self.raw(f'/OC /{prop} BDC')

    def end(self) -> None:
        self.raw('EMC')
        self.layer = None

    def set_width(self, w: float) -> None:
        self.width = w
        self.raw(f'{num(w)} w')

    def _count(self, width_factor: float = 1.0) -> None:
        key = f'{num(self.width * self.scale * width_factor)} pt'
        d = self.paths.setdefault(self.layer or '', {})
        d[key] = d.get(key, 0) + 1

    def stroke(self, body: str) -> None:
        self.raw(f'{body} S')
        self._count()

    def fill_count(self, n: int = 1) -> None:
        self.fills[self.layer or ''] = self.fills.get(self.layer or '', 0) + n


def hatch_band(c: Canvas, k: float, x0: float, y0: float, x1: float, y1: float, thickness: float, step: float) -> int:
    """Short 45-degree lines across the wall band between the outer rectangle (x0,y0)-(x1,y1) and the inner one:
    bottom and top bands along x, left and right bands along y. One stroked path each. Returns how many."""
    n = 0
    t = thickness
    x = x0
    while x + t <= x1 + 1e-9:                                  # bottom and top
        c.stroke(f'{num(x * k)} {num(y0 * k)} m {num((x + t) * k)} {num((y0 + t) * k)} l')
        c.stroke(f'{num(x * k)} {num((y1 - t) * k)} m {num((x + t) * k)} {num(y1 * k)} l')
        n += 2
        x += step
    y = y0 + t
    while y + t <= y1 - t + 1e-9:                              # left and right (between the horizontal bands)
        c.stroke(f'{num(x0 * k)} {num(y * k)} m {num((x0 + t) * k)} {num((y + t) * k)} l')
        c.stroke(f'{num((x1 - t) * k)} {num(y * k)} m {num(x1 * k)} {num((y + t) * k)} l')
        n += 2
        y += step
    return n


def room(c: Canvas, k: float, x0: float, y0: float, w: float, h: float, t: float, hatch_width: float, wall_width: float) -> int:
    """The walls of one room at coordinates multiplied by k (k = 2 under a 0.5 cm), widths given as authored."""
    c.begin('MC0', layer_name('A-WALL'))
    c.set_width(wall_width)
    c.stroke(f'{num(x0 * k)} {num(y0 * k)} {num(w * k)} {num(h * k)} re')                       # outer wall: a rectangle
    ix0, iy0, ix1, iy1 = x0 + t, y0 + t, x0 + w - t, y0 + h - t
    c.stroke(f'{num(ix0 * k)} {num(iy0 * k)} m {num(ix1 * k)} {num(iy0 * k)} l {num(ix1 * k)} {num(iy1 * k)} l '
             f'{num(ix0 * k)} {num(iy1 * k)} l h')                                           # inner wall: a closed path
    c.set_width(hatch_width)
    n = hatch_band(c, k, x0, y0, x0 + w, y0 + h, t, t)
    c.end()
    return n


def door(c: Canvas, k: float, hx: float, hy: float, r: float, width: float) -> None:
    """A door: the leaf up from the hinge and a Bezier quarter arc to the right of it (centre = the hinge)."""
    kb = 0.5523 * r
    c.begin('MC1', layer_name('A-DOOR'))
    c.set_width(width)
    c.stroke(f'{num(hx * k)} {num(hy * k)} m {num(hx * k)} {num((hy + r) * k)} l')
    c.stroke(f'{num(hx * k)} {num((hy + r) * k)} m {num((hx + kb) * k)} {num((hy + r) * k)} {num((hx + r) * k)} {num((hy + kb) * k)} '
             f'{num((hx + r) * k)} {num(hy * k)} c')
    c.arcs += 1
    c.end()


def page1() -> tuple[bytes, dict]:
    c = Canvas()
    c.raw('q')
    c.raw('0 G')
    hatch = room(c, 1, 100, 150, 180, 120, 6, 0.18, 0.7)
    door(c, 1, 130, 156, 30, 0.35)
    c.begin('MC2', layer_name('S-COLS'))
    for x, y in ((150, 200), (230, 200)):
        c.raw(f'q 1 0 0 1 {x} {y} cm /Fm0 Do Q')
    c.end()
    c.begin('MC3', layer_name('A-AREA-IDEN'))
    c.raw('BT /F2 9 Tf 1 0 0 1 170 215 Tm <000100020003000200040005> Tj ET')
    c.texts.append('LIVING')
    c.end()
    c.begin('MC4', layer_name('A-ANNO-TTLB'))
    c.raw('BT /F1 7 Tf 1 0 0 1 100 120 Tm (1:100) Tj ET')
    c.texts.append('1:100')
    c.end()
    c.raw('Q')
    # what the form adds: per use 3 strokes at 0.35 pt (a box and two diagonals) and 1 fill; two uses
    c.paths.setdefault(layer_name('S-COLS'), {})['0.35 pt'] = 6
    c.fills[layer_name('S-COLS')] = 2
    facts = {'n': 1, 'hatchLines': hatch, 'paths': c.paths, 'fills': c.fills, 'doorArcs': c.arcs, 'formUses': 2, 'texts': c.texts,
             'outerWallPt': [100, 150, 180, 120], 'innerWallPt': [106, 156, 168, 108], 'wallThicknessPt': 6}
    return ('\n'.join(c.lines) + '\n').encode('ascii'), facts


def page2() -> tuple[bytes, dict]:
    c = Canvas(scale=0.5)
    c.raw('q')
    c.raw('0.5 0 0 0.5 0 0 cm')
    c.raw('0 G')
    # corridor 180 x 72 pt on the page, drawn at twice the size under the 0.5 scale; widths doubled too
    hatch = room(c, 2, 100, 150, 180, 72, 6, 0.36, 1.4)
    door(c, 2, 130, 156, 30, 0.7)
    c.begin('MC4', layer_name('A-ANNO-TTLB'))
    c.raw('BT /F1 14 Tf 1 0 0 1 200 240 Tm (1:100) Tj ET')
    c.texts.append('1:100')
    c.end()
    c.raw('Q')
    facts = {'n': 2, 'hatchLines': hatch, 'paths': c.paths, 'fills': c.fills, 'doorArcs': c.arcs, 'formUses': 0, 'texts': c.texts,
             'cm': [0.5, 0, 0, 0.5, 0, 0], 'outerWallPt': [100, 150, 180, 72], 'innerWallPt': [106, 156, 168, 60], 'wallThicknessPt': 6,
             'note': 'authored coordinates and widths are doubled under the 0.5 scale: the widths through the transform are 0.7, 0.18 and 0.35 pt'}
    return ('\n'.join(c.lines) + '\n').encode('ascii'), facts


FORM = b'0.35 w\n0 0 8 8 re S\n0 0 m 8 8 l S\n0 8 m 8 0 l S\n0.5 g\n2 2 4 4 re f\n'

TOUNICODE = b'''/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
5 beginbfchar
<0001> <004C>
<0002> <0049>
<0003> <0056>
<0004> <004E>
<0005> <0047>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end
'''


def build() -> tuple[bytes, dict]:
    p1, f1 = page1()
    p2, f2 = page2()
    # object numbers: 1 catalogue, 2 pages, 3-4 pages, 5 Helvetica, 6 Type0, 7 CIDFont, 8 descriptor, 9-13 layers (all in the
    # object stream 18); 14 content 1, 15 content 2, 16 ToUnicode, 17 form, 18 object stream, 19 cross-reference stream
    ocg = {name: 9 + i for i, name in enumerate(LAYERS)}
    props = ' '.join(f'/MC{i} {9 + i} 0 R' for i in range(len(LAYERS)))
    res = f'<< /Font << /F1 5 0 R /F2 6 0 R >> /Properties << {props} >> /XObject << /Fm0 17 0 R >> >>'
    ocg_refs = ' '.join(f'{n} 0 R' for n in ocg.values())
    compressed = [
        (1, f'<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [{ocg_refs}] /D << /Name (FV test plan) /Order [{ocg_refs}] '
            f'/ON [{ocg_refs}] /OFF [] >> >> >>'),
        (2, '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>'),
        (3, f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources {res} /Contents 14 0 R >>'),
        (4, f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources {res} /Contents 15 0 R >>'),
        (5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
        (6, '<< /Type /Font /Subtype /Type0 /BaseFont /FVTestSans /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 16 0 R >>'),
        (7, '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /FVTestSans /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) '
            '/Supplement 0 >> /FontDescriptor 8 0 R /DW 600 /CIDToGIDMap /Identity >>'),
        (8, '<< /Type /FontDescriptor /FontName /FVTestSans /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 800 '
            '/Descent -200 /CapHeight 700 /StemV 80 >>'),
    ] + [(ocg[n], f'<< /Type /OCG /Name ({layer_name(n)}) >>') for n in LAYERS]

    header = b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'
    body = bytearray(header)
    offsets: dict[int, int] = {}

    def stream_obj(n: int, dict_extra: str, data: bytes, flate: bool) -> None:
        payload = zlib_stored(data) if flate else data
        filt = ' /Filter /FlateDecode' if flate else ''
        offsets[n] = len(body)
        body.extend(f'{n} 0 obj\n<< {dict_extra}{filt} /Length {len(payload)} >>\nstream\n'.encode('ascii'))
        body.extend(payload)
        body.extend(b'\nendstream\nendobj\n')

    stream_obj(14, '', p1, True)
    stream_obj(15, '', p2, False)
    stream_obj(16, '', TOUNICODE, True)
    stream_obj(17, '/Type /XObject /Subtype /Form /BBox [0 0 8 8] /Resources << /ProcSet [/PDF] >>', FORM, True)

    # the object stream: "n1 off1 n2 off2 ..." then the bodies, offsets relative to /First
    bodies = [b.encode('ascii') for _, b in compressed]
    pairs, at = [], 0
    for (n, _), b in zip(compressed, bodies):
        pairs.append(f'{n} {at}')
        at += len(b) + 1
    head = (' '.join(pairs) + '\n').encode('ascii')
    objstm = head + b'\n'.join(bodies) + b'\n'
    stream_obj(18, f'/Type /ObjStm /N {len(compressed)} /First {len(head)}', objstm, True)

    # the cross-reference stream (object 19): W [1 4 2], PNG "up" predictor, 20 entries
    size = 20
    rows: list[bytes] = []
    xref_at = len(body)
    for n in range(size):
        if n == 0:
            rows.append(struct.pack('>BIH', 0, 0, 65535))
        elif n <= 13:
            rows.append(struct.pack('>BIH', 2, 18, n - 1))
        elif n == 19:
            rows.append(struct.pack('>BIH', 1, xref_at, 0))
        else:
            rows.append(struct.pack('>BIH', 1, offsets[n], 0))
    out, prev = bytearray(), bytes(7)
    for r in rows:
        out.append(2)
        out.extend(bytes((a - b) & 0xFF for a, b in zip(r, prev)))
        prev = r
    xref_data = zlib_stored(bytes(out))
    ident = '<' + b'FV-test-plan-0b1'.hex() + '>'
    body.extend((f'19 0 obj\n<< /Type /XRef /Size {size} /W [1 4 2] /Index [0 {size}] /Root 1 0 R /ID [{ident} {ident}] '
                 f'/Filter /FlateDecode /DecodeParms << /Columns 7 /Predictor 12 >> /Length {len(xref_data)} >>\nstream\n').encode('ascii'))
    body.extend(xref_data)
    body.extend(b'\nendstream\nendobj\n')
    body.extend(f'startxref\n{xref_at}\n%%EOF\n'.encode('ascii'))
    data = bytes(body)

    facts = {
        'file': NAME, 'bytes': len(data), 'sha1': hashlib.sha1(data).hexdigest(),
        'what': 'PDF 1.7, 2 pages, 5 optional-content layers, one object stream, a cross-reference stream, one form object, '
                'a Type0 / Identity-H font with ToUnicode, walls 0.7 pt, hatch 0.18 pt, a door arc',
        'version': '1.7', 'pageCount': 2, 'mediaBoxPt': [0, 0, 842, 595], 'objectStreams': 1, 'xrefStream': True, 'formObjects': 1,
        'layers': [layer_name(n) for n in LAYERS],
        'scale': {'text': '1:100', 'value': SCALE, 'mmPerPt': round(MM_PER_PT, 6)},
        'widthsPt': {'wall': 0.7, 'hatch': 0.18, 'door': 0.35},
        'texts': {'LIVING': 'page 1, through the ToUnicode map of font F2', '1:100': 'pages 1 and 2, Helvetica'},
        'pages': [f1, f2],
        'compressedObjects': [n for n, _ in compressed],
        'note': 'the fonts are not embedded and the glyph ids are arbitrary: the text is for readers, not for display',
    }
    return data, facts


def make_all(directory: Path) -> dict:
    directory.mkdir(parents=True, exist_ok=True)
    data, facts = build()
    (directory / NAME).write_bytes(data)
    (directory / 'pdf-facts.json').write_bytes((json.dumps({'format': 'fv-pdf-facts/1', 'files': [facts]}, indent=2) + '\n').encode('utf-8'))
    return facts


def tree(directory: Path) -> dict[str, bytes]:
    return {p.name: p.read_bytes() for p in sorted(directory.iterdir()) if p.is_file()}


def check() -> int:
    base = os.environ.get('WT_TMP')
    if base:
        Path(base).mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='fv-pdf-a-', dir=base) as a, tempfile.TemporaryDirectory(prefix='fv-pdf-b-', dir=base) as b:
        make_all(Path(a))
        make_all(Path(b))
        ta, tb = tree(Path(a)), tree(Path(b))
        bad = [n for n in sorted(set(ta) | set(tb)) if ta.get(n) != tb.get(n)]
        if bad:
            print(f'fv-pdf: DETERMINISM CHECK FAILED: {", ".join(bad)}')
            return 1
        print(f'fv-pdf: check ok ({len(ta)} files made twice, identical byte for byte)')
        return 0


def main() -> int:
    ap = argparse.ArgumentParser(description='Makes the synthetic layered PDF of the FV tests (no dates, no random numbers).')
    ap.add_argument('--out', type=Path, help='the folder to write fv-plan.pdf and pdf-facts.json into')
    ap.add_argument('--check', action='store_true', help='make it twice into temporary folders and compare byte for byte')
    a = ap.parse_args()
    if a.check:
        return check()
    if not a.out:
        print('make-test-pdf: give --out <dir>', file=sys.stderr)
        return 2
    f = make_all(a.out.resolve())
    print(f'make-test-pdf: {f["file"]}  {f["bytes"]} B  sha1 {f["sha1"][:12]}  {f["pageCount"]} pages, {len(f["layers"])} layers')
    print(f'make-test-pdf: wrote pdf-facts.json and {f["file"]} into {a.out.resolve()}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
