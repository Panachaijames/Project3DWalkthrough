"""Step PV (18 Dec 2026): a vector PDF page with no layers (a CAD drawing printed through "Adobe PDF") is read by the
rules of a printed page (walkthrough_builder/pdf/printed.py) and builds by itself: nothing to set on the Layers step.

The synthetic printed page (`printed_pdf`, made here with the standard library, no layers, no text): two rooms of
about 4 x 4 m side by side, their 100 mm walls solid black fills cut into triangles (f*, as AutoCAD prints a solid
hatch), a 0.9 m door gap in the wall between them and one in the south wall (with its leaf and swing); a word inside a
room and a big title outside, each letter a filled outline (f*, several subpaths: the O has a hole), the word one path
of four subpaths; a white fill; a filled disc (a round table); line-work of several pen widths: a bed with its pillows,
two chairs, an overhead line printed as dash fragments, a dashed line, a dimension line with its ticks.

Unit tests of the rules and of the conversion; ONE `worker` test (the synthetic page through prepare and build); two
`acceptance` tests (the owner's two printed PDFs, PROJECT/.claude/scratch/pv/owner/ or WT_PV_OWNER=<folder>; a
missing file skips, or fails under WT_INTEGRATION=1).
"""
from __future__ import annotations

import math
import os
import re
from collections import Counter
from pathlib import Path

import ezdxf
import pytest
from shapely.geometry import Point

import kit
import test_u1_support as S
from test_fv_pdf_fixture import facts, made  # noqa: F401 (the module's fixtures, used by name)
from test_fvr_pdf import NO_BLOCKS_SENTENCE, NO_LAYERS_SENTENCE, pdf_of, stream, unlayered_pdf
from walkthrough_builder import cache, jsonfile, suggest
from walkthrough_builder.pdf import layers as L
from walkthrough_builder.pdf import printed as PV
from walkthrough_builder.pdf import read as R
from walkthrough_builder.pdf.convert import convert_pdf

OWNER_DIR = Path(os.environ.get('WT_PV_OWNER') or kit.PROJECT / '.claude' / 'scratch' / 'pv' / 'owner')
ORIGIN = (100.0, 150.0)                             # page points: the building's south-west corner


def pt_per_m(scale: int) -> float:
    return 72 / 25.4 * 1000 / scale


# ---------------------------------------------------------------------------------------------------- the synthetic page
WALLS = [(0, 0, 1.0, 0.1), (1.9, 0, 8.2, 0.1),     # south, with the entrance's 0.9 m gap at x 1.0 - 1.9
         (0, 4.1, 8.2, 4.2), (0, 0.1, 0.1, 4.1), (8.1, 0.1, 8.2, 4.1),
         (4.05, 0.1, 4.15, 1.6), (4.05, 2.5, 4.15, 4.1)]   # between the rooms, the 0.9 m door gap at y 1.6 - 2.5
ROOMS = [(0.1, 0.1, 4.05, 4.1), (4.15, 0.1, 8.1, 4.1)]
TITLE_BOX = (1.0, -2.2, 4.3, -1.2)                  # metres: the title's four letters, 1 m tall
S_ = 0.15                                           # a letter's stroke, as a share of its height
LETTERS = {
    'L': [[(0, 0), (0.6, 0), (0.6, S_), (S_, S_), (S_, 1), (0, 1)]],
    'T': [[(0.225, 0), (0.375, 0), (0.375, 1 - S_), (0.6, 1 - S_), (0.6, 1), (0, 1), (0, 1 - S_), (0.225, 1 - S_)]],
    'O': [[(0.15, 0), (0.45, 0), (0.6, 0.2), (0.6, 0.8), (0.45, 1), (0.15, 1), (0, 0.8), (0, 0.2)],
          [(0.2, S_), (0.4, S_), (0.45, 0.25), (0.45, 0.75), (0.4, 1 - S_), (0.2, 1 - S_), (S_, 0.75), (S_, 0.25)]],
    'E': [[(0, 0), (0.6, 0), (0.6, S_), (S_, S_), (S_, 0.425), (0.5, 0.425), (0.5, 0.575), (S_, 0.575), (S_, 1 - S_),
           (0.6, 1 - S_), (0.6, 1), (0, 1)]],
}


def printed_pdf(scale: int = 100, pages: int = 1) -> bytes:
    """The synthetic printed page at 1:scale (see the module's docstring), `pages` times."""
    content = printed_content(scale)
    kids = ' '.join(f'{3 + 2 * i} 0 R' for i in range(pages))
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>', f'<< /Type /Pages /Kids [{kids}] /Count {pages} >>'.encode()]
    for i in range(pages):
        objs += [f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents {4 + 2 * i} 0 R >>'.encode(),
                 stream(content)]
    return pdf_of(objs)


def printed_content(scale: int = 100) -> bytes:
    """The synthetic printed page's content stream at 1:scale."""
    m = pt_per_m(scale)

    def P(x: float, y: float) -> str:
        return f'{ORIGIN[0] + x * m:.3f} {ORIGIN[1] + y * m:.3f}'

    def poly(pts: list[tuple[float, float]]) -> str:
        return f'{P(*pts[0])} m ' + ' '.join(f'{P(*q)} l' for q in pts[1:]) + ' h'
    out = ['0 g']
    for x0, y0, x1, y1 in WALLS:                     # each wall cut into 0.5 m pieces, each piece two triangles
        along = x1 - x0 >= y1 - y0
        n = max(1, math.ceil((x1 - x0 if along else y1 - y0) / 0.5))
        for i in range(n):
            if along:
                a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
                q = [(a, y0), (b, y0), (b, y1), (a, y1)]
            else:
                a, b = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n
                q = [(x0, a), (x1, a), (x1, b), (x0, b)]
            out.append(poly([q[0], q[1], q[2]]) + ' f*')
            out.append(poly([q[0], q[2], q[3]]) + ' f*')

    def word(text: str, x: float, y: float, h: float) -> list[list[list[tuple[float, float]]]]:
        return [[[(x + i * 0.9 * h + u * h, y + v * h) for u, v in ring] for ring in LETTERS[ch]] for i, ch in enumerate(text)]
    out.append(' '.join(poly(r) for g in word('LOTE', 0.6, 3.2, 0.3) for r in g) + ' f*')    # a word: one path
    for g in word('LOTE', TITLE_BOX[0], TITLE_BOX[1], 1.0):                                  # the title: a path a letter
        out.append(' '.join(poly(r) for r in g) + ' f*')
    out.append('1 g ' + poly([(5.0, 3.0), (6.0, 3.0), (6.0, 3.5), (5.0, 3.5)]) + ' f 0 g')   # a white fill
    cx, cy, r, k = 6.0, 1.2, 0.4, 0.5523                                                     # a filled disc: a round table
    out.append(f'{P(cx + r, cy)} m {P(cx + r, cy + k * r)} {P(cx + k * r, cy + r)} {P(cx, cy + r)} c '
               f'{P(cx - k * r, cy + r)} {P(cx - r, cy + k * r)} {P(cx - r, cy)} c '
               f'{P(cx - r, cy - k * r)} {P(cx - k * r, cy - r)} {P(cx, cy - r)} c '
               f'{P(cx + k * r, cy - r)} {P(cx + r, cy - k * r)} {P(cx + r, cy)} c h f')
    out.append('0.5 w ' + poly([(2.0, 0.6), (3.6, 0.6), (3.6, 2.6), (2.0, 2.6)]) + ' S '    # the bed, its headboard
               + f'{P(2.0, 2.5)} m {P(3.6, 2.5)} l S {P(2.0, 1.8)} m {P(3.6, 1.8)} l S')    # and its cover's fold
    out.append('0.25 w ' + poly([(2.2, 2.1), (2.7, 2.1), (2.7, 2.4), (2.2, 2.4)]) + ' S '   # its pillows
               + poly([(2.9, 2.1), (3.4, 2.1), (3.4, 2.4), (2.9, 2.4)]) + ' S')
    out.append('0.35 w ' + poly([(4.9, 0.9), (5.4, 0.9), (5.4, 1.4), (4.9, 1.4)]) + ' S '   # two chairs
               + poly([(6.6, 0.9), (7.1, 0.9), (7.1, 1.4), (6.6, 1.4)]) + ' S')
    out.append('0.25 w ' + f'{P(1.0, 0.1)} m {P(1.0, 1.0)} l S '                             # the entrance's leaf ...
               + f'{P(1.0, 1.0)} m {P(1.5, 1.0)} {P(1.9, 0.6)} {P(1.9, 0.1)} c S')          # ... and its swing
    out.append('0.18 w ' + ' '.join(f'{P(4.6 + i * 0.3, 2.4)} m {P(4.8 + i * 0.3, 2.4)} l S' for i in range(10)))
    out.append(f'[2 2] 0 d {P(4.5, 3.8)} m {P(7.5, 3.8)} l S [] 0 d')                         # a dashed line
    out.append(f'{P(0, -0.6)} m {P(8.2, -0.6)} l S ' + ' '.join(f'{P(x, -0.5)} m {P(x, -0.7)} l S' for x in (0, 4.1, 8.2)))
    return ('\n'.join(out) + '\n').encode('ascii')


@pytest.fixture(scope='module')
def page_pdf(tmp_path_factory: pytest.TempPathFactory) -> Path:
    p = tmp_path_factory.mktemp('pv') / 'printed.pdf'
    p.write_bytes(printed_pdf())
    return p


def _page(pdf: Path) -> R.Page:
    return R.read_page(R.open_pdf(pdf), 1, keep=True)


def _convert(pdf: Path, out: Path, pages: list[int] | None = None, scale: int | None = None) -> dict:
    return convert_pdf(pdf, out, pages=pages, scale=scale, source={'sha1': 'a' * 40, 'name': pdf.name,
                                                                   'bytes': pdf.stat().st_size}, log=lambda _: None)


def _by_layer(dxf: Path) -> dict[str, Counter]:
    got: dict[str, Counter] = {}
    for e in ezdxf.readfile(dxf).modelspace():
        got.setdefault(e.dxf.layer, Counter())[e.dxftype()] += 1
    return got


def _to_m(scale: int):
    m = pt_per_m(scale)
    return lambda x, y: ((x - ORIGIN[0]) / m, (y - ORIGIN[1]) / m)


# ---------------------------------------------------------------------------------------------------- the reader
def _tone_pdf() -> bytes:
    """Six filled squares in six colours and spaces, one stroke, a q / Q and an even-odd fill with a curve."""
    content = '\n'.join([
        '0.2 g 10 10 m 20 10 l 20 20 l 10 20 l h f',
        '1 0 0 rg 30 10 m 40 10 l 40 20 l 30 20 l h f',
        '0 0 0 1 k 50 10 m 60 10 l 60 20 l 50 20 l h f',
        'q 1 g 70 10 m 80 10 l 80 20 l 70 20 l h f Q',
        '90 10 m 100 10 l 100 20 l 90 20 l h f',                        # after Q: 1 0 0 1 k again (black)
        '/C1 cs 1 1 1 scn 110 10 m 120 10 l 120 20 l 110 20 l h f',
        '/Pattern cs /P1 scn 130 10 m 140 10 l 140 20 l 130 20 l h f',
        '0 G 1 w 10 30 m 50 30 l S',
        '0 g 10 50 m 30 50 l 30 60 30 70 10 70 c h f*',
    ]).encode('ascii') + b'\n'
    return pdf_of([
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R /Resources << /ColorSpace << '
        b'/C1 [/ICCBased 5 0 R] >> >> >>',
        stream(content),
        stream(b'\0' * 8, '/N 3 '),
    ])


def test_the_reader_keeps_each_fill_s_tone_its_rule_and_its_curves(tmp_path: Path) -> None:
    pdf = tmp_path / 'tones.pdf'
    pdf.write_bytes(_tone_pdf())
    paths = _page(pdf).paths
    fills = [p for p in paths if p.filled]
    assert [p.tone for p in fills] == [0.2, 0.3, 0.0, 1.0, 0.0, 1.0, None, 0.0]
    assert [p.even_odd for p in fills] == [False] * 7 + [True]
    assert [p.curved for p in fills] == [False] * 7 + [True]
    stroke = [p for p in paths if not p.filled]
    assert len(stroke) == 1 and stroke[0].tone is None and not stroke[0].even_odd and not stroke[0].curved


def test_a_layered_pdf_reads_as_before_its_new_fields_at_their_defaults_but_for_its_fills(made: Path) -> None:  # noqa: F811
    page = _page(made / 'fv-plan.pdf')
    for p in page.paths:
        if not p.filled:
            assert p.tone is None and not p.even_odd
    assert R.PdfPath('a', 1.0, [], False, False) == R.PdfPath('a', 1.0, [], False, False, None, False, False)


# ---------------------------------------------------------------------------------------------------- the rules
def test_the_walls_are_read_from_the_black_fills_and_the_lettering_is_not(page_pdf: Path) -> None:
    page = _page(page_pdf)
    pr = PV.read_printed(page)
    assert pr is not None
    m = pt_per_m(100)
    assert abs(pr.w0 - 0.1 * m) < 0.15 * 0.1 * m, pr.w0                    # the thinnest walls: 100 mm
    walls = [i for i, p in enumerate(page.paths) if p.filled and p.tone == 0.0 and len(p.subpaths) == 1
             and len(p.subpaths[0][0]) == 3]
    assert pr.wall_paths == set(walls) and len(walls) == 2 * sum(
        max(1, math.ceil(max(x1 - x0, y1 - y0) / 0.5)) for x0, y0, x1, y1 in WALLS)
    to_m = _to_m(100)
    assert len(pr.walls) == 1                                               # the walls touch: one shape
    got = (*to_m(*pr.walls[0].bounds[:2]), *to_m(*pr.walls[0].bounds[2:]))
    assert all(abs(a - b) < 0.02 for a, b in zip(got, (0, 0, 8.2, 4.2), strict=True)), got
    glyphs = [i for i, p in enumerate(page.paths) if p.filled and p.even_odd and i not in walls]
    assert len(glyphs) == 5 and set(glyphs) <= pr.lettering_paths, (glyphs, pr.lettering_paths)
    disc = [i for i, p in enumerate(page.paths) if p.filled and p.curved]
    assert pr.furniture_paths == set(disc) and len(pr.furniture_fills) == 1
    white = [i for i, p in enumerate(page.paths) if p.filled and p.tone == 1.0]
    assert len(white) == 1 and not set(white) & (pr.wall_paths | pr.lettering_paths | pr.furniture_paths)
    assert pr.counts['wall'] == 1 and pr.counts['furniture'] == 1


@pytest.mark.parametrize('scale', [50, 100, 200])
def test_the_scale_is_guessed_from_the_door_gaps_and_the_thinnest_walls(tmp_path: Path, scale: int) -> None:
    pdf = tmp_path / f'printed-{scale}.pdf'
    pdf.write_bytes(printed_pdf(scale))
    pr = PV.read_printed(_page(pdf))
    assert pr is not None
    n, ev = PV.guess_scale(pr)
    assert n == scale and ev['cue'] == 'doors and walls' and ev['doors'] == 2 and ev['doorM'] == 0.9, ev
    assert 95 <= ev['wallMm'] <= 105, ev


def test_walls_that_fit_no_usual_scale_give_1_100_with_no_cue(page_pdf: Path) -> None:
    pr = PV.read_printed(_page(page_pdf))
    assert pr is not None
    pr.w0 = 40.0                                     # 14 mm of paper: a wall at no usual scale
    n, ev = PV.guess_scale(pr)
    assert n == 100 and ev['cue'] is None and ev['doors'] == 0 and ev['wallMm'] is None, ev


def test_the_floor_covers_both_rooms_and_not_the_title(page_pdf: Path) -> None:
    page = _page(page_pdf)
    pr = PV.read_printed(page)
    assert pr is not None
    plates = PV.floor_outline(pr, page, 100)
    assert len(plates) == 1
    m = pt_per_m(100)
    area = plates[0].area / m / m
    assert 33.5 <= area <= 35.0, area                                       # 8.2 x 4.2 m = 34.44 m2
    to_m = _to_m(100)
    for x0, y0, x1, y1 in ROOMS:
        assert plates[0].contains(Point(ORIGIN[0] + (x0 + x1) / 2 * m, ORIGIN[1] + (y0 + y1) / 2 * m))
    lo = to_m(*plates[0].bounds[:2])
    assert lo[1] > -0.05 and TITLE_BOX[3] < lo[1], lo                      # the title and the dimension line stay out


def test_the_furniture_is_the_disc_the_bed_and_the_chairs_not_the_door_the_dashes_or_the_pillows(page_pdf: Path) -> None:
    page = _page(page_pdf)
    pr = PV.read_printed(page)
    assert pr is not None
    plates = PV.floor_outline(pr, page, 100)
    got = PV.furniture(pr, page, 100, plates)
    to_m = _to_m(100)
    boxes = sorted(tuple(round(v, 1) for v in (*to_m(*g.bounds[:2]), *to_m(*g.bounds[2:]))) for g in got)
    assert boxes == [(2.0, 0.6, 3.6, 2.6), (4.9, 0.9, 5.4, 1.4), (5.6, 0.8, 6.4, 1.6), (6.6, 0.9, 7.1, 1.4)], boxes


def test_a_page_with_too_little_wall_like_fill_is_not_read_by_the_rules(tmp_path: Path) -> None:
    content = b'0 g 100 100 m 110 100 l 110 110 l 100 110 l h f\n2 w 100 100 m 500 100 l 500 400 l 100 400 l h S\n'
    pdf = tmp_path / 'dot.pdf'
    pdf.write_bytes(pdf_of([b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
                            b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R >>', stream(content)]))
    assert PV.read_printed(_page(pdf)) is None
    _convert(pdf, tmp_path / 'out')
    notes = jsonfile.read(tmp_path / 'out' / 'conversion.json')['notes']
    assert notes[1:] == [NO_BLOCKS_SENTENCE, NO_LAYERS_SENTENCE], notes
    assert not any(n.startswith('PRINTED-') for n in _by_layer(tmp_path / 'out' / 'plan.dxf'))


# ---------------------------------------------------------------------------------------------------- the conversion
NOTE_READ = re.compile(r'This PDF has no layers \(it was printed to PDF\), so it was read by its drawing: the walls from '
                       r'its solid black fills \(about (\d+) m of wall\), one floor under the walls\' outline \((\d+) m\u00b2\) '
                       r'and (\d+) furniture boxes from the shapes inside it\.$')
NOTE_CANNOT = ('A printed PDF does not say which lines are doors or glass, nor what the rooms are called (its lettering is '
               'drawn as shapes, not text): doors and windows are found from their line-work where it is clear, other gaps '
               'in the walls are left open, and the rooms have no names. The lettering is shown on the plan, not built.')
NOTE_SCALE = ('The scale 1:100 is a guess from the drawing: at 1:100, 2 gaps in the walls are a door\'s width (about 0.90 m) '
              'and the thinnest walls are about 100 mm thick. Correct it on the Files step, or with "Set the scale from a '
              'known length" on the Floors step: the plan\'s own dimension figures give such a length.')


def test_the_first_reading_writes_the_printed_layers_and_says_what_it_read(page_pdf: Path, tmp_path: Path) -> None:
    got = _convert(page_pdf, tmp_path / 'first')
    assert got['pdf'] == {'pages': [1], 'scale': 100, 'proposed': True}
    out = tmp_path / 'first'
    notes = jsonfile.read(out / 'conversion.json')['notes']
    assert notes[0] == ('Read page 1 of 1 at 1:100: the page with the most lines. Tick the plan pages and confirm the scale '
                        'on the Files step.')
    assert notes[1] == NO_BLOCKS_SENTENCE and NO_LAYERS_SENTENCE not in notes
    hit = NOTE_READ.match(notes[2])
    assert hit, notes[2]
    wall_m, floor_m2, boxes = map(int, hit.groups())
    assert 24 <= wall_m <= 30 and 33 <= floor_m2 <= 35 and boxes == 4, hit.groups()
    assert notes[3:] == [NOTE_CANNOT, NOTE_SCALE], notes[3:]
    layers = _by_layer(out / 'plan.dxf')
    assert layers[L.PRINTED_WALL] == Counter({'HATCH': 1})
    assert layers[L.PRINTED_FLOOR] == Counter({'LWPOLYLINE': 1})
    assert layers[L.PRINTED_FURNITURE] == Counter({'LWPOLYLINE': 4})
    assert sum(layers[L.PRINTED_LETTERING].values()) >= 5
    assert sum(layers['PDF · fill'].values()) == 1                         # the white fill alone, as it is
    assert {'PDF · 0.5 pt', 'PDF · 0.25 pt', 'PDF · 0.35 pt', 'PDF · 0.2 pt', 'PDF · 0.2 pt dashed'} <= set(layers)
    log = (out / 'convert.log').read_text(encoding='utf-8')
    assert 'No page read has layers.' in log and 'printed without layers, read by its drawing' in log
    assert 'the scale guessed 1:100 from doors and walls' in log
    code, text = S.check_file('conversion', out / 'conversion.json')
    assert code == 0, text


def test_staff_s_scale_is_never_overridden_and_no_guess_is_noted(page_pdf: Path, tmp_path: Path) -> None:
    got = _convert(page_pdf, tmp_path / 'chosen', pages=[1], scale=50)
    assert got['pdf']['scale'] == 50 and got['pdf']['proposed'] is False
    notes = jsonfile.read(tmp_path / 'chosen' / 'conversion.json')['notes']
    assert notes[0] == 'Read page 1 of 1 at 1:50.' and NOTE_READ.match(notes[2]) and notes[3] == NOTE_CANNOT
    assert len(notes) == 4 and not any('is a guess' in n for n in notes), notes


def test_a_no_layers_page_without_solid_fills_is_written_as_before(tmp_path: Path) -> None:
    pdf = tmp_path / 'box.pdf'
    pdf.write_bytes(unlayered_pdf())
    _convert(pdf, tmp_path / 'out', pages=[1], scale=100)
    notes = jsonfile.read(tmp_path / 'out' / 'conversion.json')['notes']
    assert notes == ['Read page 1 of 1 at 1:100.', NO_BLOCKS_SENTENCE, NO_LAYERS_SENTENCE]
    assert set(_by_layer(tmp_path / 'out' / 'plan.dxf')) == {'PDF · 2 pt'}


def test_a_layered_pdf_gets_no_printed_layer(made: Path, tmp_path: Path) -> None:  # noqa: F811
    _convert(made / 'fv-plan.pdf', tmp_path / 'out')
    notes = jsonfile.read(tmp_path / 'out' / 'conversion.json')['notes']
    assert not any(n.startswith('PRINTED-') for n in _by_layer(tmp_path / 'out' / 'plan.dxf'))
    assert not any('read by its drawing' in n or 'is a guess' in n for n in notes), notes


# ---------------------------------------------------------------------------------------------------- the budget
# PV-A follow-up: the rules' budget (printed.MAX_PAGE_PATHS ... MAX_TOTAL) tripped on the synthetic page by small limits
TOO_LARGE = re.compile(r'Page 1 was read as a PDF without layers, not by its drawing: it is too large to read that way in '
                       r'time \(([\d,]+) (.+), more than 1\)\.$')
NOTE_NO_FURNITURE = re.compile(r'This PDF has no layers \(it was printed to PDF\), so it was read by its drawing: the walls '
                               r'from its solid black fills \(about \d+ m of wall\), one floor under the walls\' outline '
                               r'\((\d+) m\u00b2\); the furniture was left out, as the page holds too many lines to look '
                               r'for it in time \((\d+)\)\.$')


@pytest.mark.parametrize(('limit', 'what'), [('MAX_PAGE_PATHS', 'lines and fills'), ('MAX_FILLS', 'solid fills'),
                                             ('MAX_FILL_POINTS', 'corners of solid fills'), ('MAX_LINES', 'stroke lines'),
                                             ('MAX_SHAPES', 'fill shapes')])
def test_a_page_past_the_budget_is_read_as_before_and_says_why(page_pdf: Path, tmp_path: Path,
                                                               monkeypatch: pytest.MonkeyPatch, limit: str, what: str) -> None:
    with monkeypatch.context() as mp:                   # the page as before: the rules find nothing to read
        mp.setattr(PV, 'read_printed', lambda page: None)
        _convert(page_pdf, tmp_path / 'before', pages=[1], scale=100)
    monkeypatch.setattr(PV, limit, 1)
    out = tmp_path / 'out'
    _convert(page_pdf, out, pages=[1], scale=100)
    notes = jsonfile.read(out / 'conversion.json')['notes']
    assert notes[:3] == ['Read page 1 of 1 at 1:100.', NO_BLOCKS_SENTENCE, NO_LAYERS_SENTENCE], notes
    hit = TOO_LARGE.match(notes[3])
    assert hit and hit.group(2) == what and len(notes) == 4, notes
    assert _by_layer(out / 'plan.dxf') == _by_layer(tmp_path / 'before' / 'plan.dxf')     # written as before
    assert not any(n.startswith('PRINTED-') for n in _by_layer(out / 'plan.dxf'))
    log = (out / 'convert.log').read_text(encoding='utf-8').splitlines()
    assert (f'Page 1 holds {hit.group(1)} {what}, more than the 1 read by the rules of a printed PDF in time: read as '
            f'before.') in log, log
    code, text = S.check_file('conversion', out / 'conversion.json')
    assert code == 0, text


def test_a_page_of_too_many_lines_keeps_its_walls_and_floor_and_leaves_its_furniture_out(
        page_pdf: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    lines = len(PV.stroke_lines(_page(page_pdf)))
    monkeypatch.setattr(PV, 'MAX_FURNITURE_LINES', lines - 1)
    out = tmp_path / 'first'
    got = _convert(page_pdf, out)
    assert got['pdf'] == {'pages': [1], 'scale': 100, 'proposed': True}          # the scale still guessed
    notes = jsonfile.read(out / 'conversion.json')['notes']
    assert notes[1] == NO_BLOCKS_SENTENCE and NO_LAYERS_SENTENCE not in notes
    hit = NOTE_NO_FURNITURE.match(notes[2])
    assert hit and 33 <= int(hit.group(1)) <= 35 and int(hit.group(2)) == lines, notes[2]
    assert notes[3:] == [NOTE_CANNOT, NOTE_SCALE], notes[3:]
    layers = _by_layer(out / 'plan.dxf')
    assert layers[L.PRINTED_WALL] == Counter({'HATCH': 1}) and layers[L.PRINTED_FLOOR] == Counter({'LWPOLYLINE': 1})
    assert L.PRINTED_FURNITURE not in layers
    assert sum(layers['PDF · fill'].values()) == 2                     # the white fill and the disc, written as before
    assert {'PDF · 0.5 pt', 'PDF · 0.35 pt'} <= set(layers)            # the bed's and the chairs' lines, as before
    log = (out / 'convert.log').read_text(encoding='utf-8')
    assert (f'Page 1 holds {lines} stroke lines, more than the {lines - 1} searched for furniture: its walls and floor are '
            f'read, its furniture is not looked for.') in log.splitlines(), log
    assert f'1 floor outlines, the furniture not looked for ({lines} stroke lines)' in log
    code, text = S.check_file('conversion', out / 'conversion.json')
    assert code == 0, text


def test_past_the_total_budget_the_pages_left_are_read_as_before(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    pdf = tmp_path / 'three.pdf'
    pdf.write_bytes(printed_pdf(pages=3))
    page = _page(pdf)
    share = PV.share(page, page.painted)
    assert 0 < share < 0.01                                              # the page is far inside the budget
    monkeypatch.setattr(PV, 'MAX_TOTAL', 2.5 * share)                    # room for two pages
    out = tmp_path / 'out'
    _convert(pdf, out, pages=[1, 2, 3], scale=100)
    notes = jsonfile.read(out / 'conversion.json')['notes']
    assert notes[:4] == ['Read pages 1, 2, 3 of 3 at 1:100.', NO_BLOCKS_SENTENCE, NO_LAYERS_SENTENCE,
                         'Page 3 was read as a PDF without layers, not by its drawing: the printed pages before it hold as '
                         'much as can be read that way in time.'], notes
    assert notes[4].startswith('Page 1: This PDF has no layers (it was printed to PDF), so it was read by its drawing')
    assert notes[6].startswith('Page 2: This PDF has no layers (it was printed to PDF), so it was read by its drawing')
    assert len(notes) == 8 and not any(n.startswith('Page 3: This PDF') for n in notes), notes
    layers = _by_layer(out / 'plan.dxf')
    assert layers[L.PRINTED_WALL] == Counter({'HATCH': 2}) and layers[L.PRINTED_FLOOR] == Counter({'LWPOLYLINE': 2})
    assert layers[L.PRINTED_FURNITURE] == Counter({'LWPOLYLINE': 8})
    log = (out / 'convert.log').read_text(encoding='utf-8').splitlines()
    assert any(x.startswith('Page 3: the printed pages before it hold as much as the rules of a printed PDF read in time (')
               and x.endswith('): read as before.') for x in log), log
    assert sum(x.startswith('Page ') and 'printed without layers, read by its drawing' in x for x in log) == 2
    code, text = S.check_file('conversion', out / 'conversion.json')
    assert code == 0, text


def test_the_budget_holds_the_owner_s_pages_far_inside() -> None:
    """The owner's two printed pages sit far inside every limit: at most 15,979 paths, 3,937 dark fills of 24,867
    corners, 12,177 stroke lines, 292 fill shapes (PV-A's measurements; the acceptance tests below read them)."""
    owner = {'MAX_PAGE_PATHS': 15_979, 'MAX_FILLS': 3_937, 'MAX_FILL_POINTS': 24_867, 'MAX_LINES': 12_177,
             'MAX_SHAPES': 292, 'MAX_FURNITURE_LINES': 12_177}
    assert all(getattr(PV, k) >= 6 * v for k, v in owner.items()), {k: getattr(PV, k) / v for k, v in owner.items()}
    assert PV.MAX_TOTAL >= 4 * max(v / getattr(PV, k) for k, v in owner.items() if k in (
        'MAX_PAGE_PATHS', 'MAX_FILLS', 'MAX_FILL_POINTS', 'MAX_LINES'))                  # many such pages together


# ---------------------------------------------------------------------------------------------------- the roles
def test_the_printed_layers_are_proposed_their_roles_whatever_their_counts() -> None:
    def layer(name: str, by: dict) -> dict:
        return {'name': name, 'items': sum(by.values()), 'byType': by}
    drawing = {'layers': [layer(L.PRINTED_WALL, {'HATCH': 1}), layer(L.PRINTED_FLOOR, {'LWPOLYLINE': 1}),
                          layer(L.PRINTED_FURNITURE, {'LWPOLYLINE': 300}), layer(L.PRINTED_LETTERING, {'HATCH': 4000}),
                          layer('PDF · 0.5 pt', {'LWPOLYLINE': 40})]}
    got = suggest.suggest([drawing], None)['layers']
    assert {k: v['role'] for k, v in got.items() if k.startswith('PRINTED-')} == {
        L.PRINTED_WALL: 'wall', L.PRINTED_FLOOR: 'room-outline', L.PRINTED_FURNITURE: 'furniture',
        L.PRINTED_LETTERING: 'ignore'}
    for name, (role, why) in L.PRINTED_ROLES.items():
        assert got[name]['evidence'] == [why] and got[name]['role'] == role
        assert L.named_role(name) == (role, why)
    assert L.named_role(L.PICTURE_WALL) == L.PICTURE_ROLES[L.PICTURE_WALL] and L.named_role('PDF · 0.5 pt') is None


# ---------------------------------------------------------------------------------------------------- the worker
def _run(tmp: Path, worker, run_dir: Path) -> dict:
    p = S.start_worker(run_dir, S.worker_env(None), tmp / 'logs')
    return S.wait_status(run_dir, worker, ('done', 'failed', 'cancelled', 'interrupted'), proc=p)


PRINTED_LAYERS = {L.PRINTED_WALL: 'wall', L.PRINTED_FLOOR: 'room-outline', L.PRINTED_FURNITURE: 'furniture',
                  L.PRINTED_LETTERING: 'ignore'}


def _prepare_and_build(tmp: Path, worker, pdf: Path) -> tuple[dict, Path, list[str]]:
    """Prepare, then build with the PROPOSED settings untouched (but the units confirmed, as staff's Next does) ->
    (the proposed source, the build's run folder, the prepare's conversion notes)."""
    root = tmp / 'cache'
    src = S.source(pdf, cache.sha1_file(pdf), kind='pdf', name=pdf.name)
    run_dir = S.make_run(tmp, 'prepare', [src], cache=root)
    rec = _run(tmp, worker, run_dir)
    assert rec['status'] == 'done', rec.get('error')
    proposal = jsonfile.read(run_dir / 'out' / 'proposed-settings.json')
    assert {k: v for k, v in proposal['layers'].items() if k.startswith('PRINTED-')} == PRINTED_LAYERS
    assert not [k for k, v in proposal['layers'].items() if v == 'wall' and k != L.PRINTED_WALL], proposal['layers']
    first = proposal['sources'][0]
    build = S.make_run(tmp, 'build', [{**src, 'units': 'mm'}], cache=root, run_id='0002-build',
                       settings={**proposal, 'sources': [{**first, 'unitsConfirmed': True}]})
    rec = _run(tmp, worker, build)
    assert rec['status'] == 'done', rec.get('error')
    notes = jsonfile.read(run_dir / 'out' / 'sources' / src['sha1'] / 'conversion.json')['notes']
    return first, build, notes


@pytest.mark.worker
def test_the_worker_prepares_and_builds_a_printed_page_by_itself(worker, tmp_path: Path, page_pdf: Path) -> None:
    first, build, notes = _prepare_and_build(tmp_path, worker, page_pdf)
    assert first['kind'] == 'pdf' and first['pdf']['pages'] == [1] and first['pdf']['scale'] == 100, first
    assert notes[3:] == [NOTE_CANNOT, NOTE_SCALE], notes
    model = jsonfile.read(build / 'out' / 'model.json')
    kinds = Counter(p['kind'] for p in model['parts'])
    assert kinds['wall'] >= 1 and kinds['slab'] == 1, kinds
    total = sum(s['area'] for s in model['spaces'])
    assert len(model['spaces']) == 2 and 28 <= total <= 34, [s['area'] for s in model['spaces']]   # the two rooms
    assert len(model['furniture']) == 4, [f['layer'] for f in model['furniture']]
    rep = jsonfile.read(build / 'out' / 'report.json')
    assert rep['summary']['floors']['L1']['wallSources']['fills'] >= 1
    assert rep['floors']['L1']['slab']['unfloored'] == [], rep['floors']['L1']['slab']['unfloored']
    for kind in ('model', 'stages'):
        code, text = S.check_file(kind, build / 'out' / f'{kind}.json', build / 'out' / 'model.json' if kind == 'stages' else None)
        assert code == 0, (kind, text)


OWNER_FILES = [('Pres 33 Model (1).pdf', 200), ('Pres-3 Model (2).pdf', 100)]


@pytest.mark.acceptance
@pytest.mark.worker
@pytest.mark.parametrize(('name', 'scale'), OWNER_FILES, ids=['pres-33', 'pres-3'])
def test_the_owners_printed_pdf_builds_by_itself(worker, tmp_path: Path, name: str, scale: int) -> None:
    """The owner's two PDFs printed from AutoCAD without layers (18 Dec: 'Level 1: its area holds nothing on a wall or
    column layer'), through the worker with the proposed settings: Pres 33 is drawn at 1:203 (its walls against the DWG
    of test2) and guessed 1:200; Pres-3 (2) was printed to fit the paper (1:106) and is guessed 1:100. On 18 Dec: 17 and
    13 wall parts from 18 wall hatches, 12 spaces each, plates 270.5 and 245.8 m2, 39 and 43 furniture boxes."""
    pdf = OWNER_DIR / name
    if not pdf.is_file():
        kit.missing_reference(f"the owner's printed PDF ({pdf}); WT_PV_OWNER=<folder> points at its folder")
    first, build, notes = _prepare_and_build(tmp_path, worker, pdf)
    assert first['pdf'] == {'pages': [1], 'scale': scale}, first['pdf']
    assert NO_LAYERS_SENTENCE not in notes and NOTE_READ.match(notes[2]) and notes[3] == NOTE_CANNOT, notes
    assert notes[4].startswith(f'The scale 1:{scale} is a guess from the drawing: at 1:{scale}, '), notes[4]
    model = jsonfile.read(build / 'out' / 'model.json')
    kinds = Counter(p['kind'] for p in model['parts'])
    assert kinds['wall'] >= 10 and kinds['slab'] == 1, kinds
    assert len(model['spaces']) >= 6 and len(model['furniture']) >= 20, (len(model['spaces']), len(model['furniture']))
    rep = jsonfile.read(build / 'out' / 'report.json')
    assert rep['summary']['floors']['L1']['wallSources']['fills'] >= 12
    slab = rep['floors']['L1']['slab']
    assert 200 <= slab['plate'] <= 320 and slab['unfloored'] == [], slab
