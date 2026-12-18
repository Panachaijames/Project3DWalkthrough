"""Step PI (picture input), stage A (17 - 18 Dec 2026): the picture reader `walkthrough_builder.pdf.picture.read_picture`.

The synthetic plan picture is made first, into pytest's temp folder, by `tools/pi/make-test-picture.py` (Pillow and numpy;
never committed: `--out fixtures/pi/made` is the place for a copy by hand, which app/.gitignore must ignore). Its facts
(pi-facts.json) say what was drawn, in pixels: the reader must find the walls and the two columns, both floor areas meeting
in the door gap, every furniture piece within a pixel or two (the L-shaped counter cut into box-friendly pieces, the sofa
standing against the top wall found and the floor going on under it), and must not take the lettering or the plant for
walls. Then the blank picture, a white-floor scan (walls only), the size guard and the reduced reading of a big picture.

ONE `acceptance` test reads the owner's picture PDF (`test 01.pdf`, a bar and restaurant plan saved from Photoshop: one
JPEG of 1472 x 872 px; kept in PROJECT/.claude/scratch/pi/owner/, or WT_PI_OWNER) with loose bounds measured on 18 Dec;
it is skipped when the file is not there."""
from __future__ import annotations

import itertools
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

import kit
from walkthrough_builder.pdf import picture as P
from walkthrough_builder.pdf import picture_kit as K
from walkthrough_builder.pdf.picture import PictureError, PictureRead, read_picture

TOOL = kit.APP / 'tools' / 'pi' / 'make-test-picture.py'
OWNER = Path(os.environ.get('WT_PI_OWNER') or kit.PROJECT / '.claude' / 'scratch' / 'pi' / 'owner' / 'test 01.pdf')


def _run_tool(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([sys.executable, '-B', str(TOOL), *args], cwd=kit.APP, env=kit.child_env(), capture_output=True,
                          text=True, encoding='utf-8', timeout=120)


@pytest.fixture(scope='module')
def made(tmp_path_factory: pytest.TempPathFactory) -> Path:
    out = tmp_path_factory.mktemp('pi-picture')
    r = _run_tool('--out', str(out))
    assert r.returncode == 0, f'make-test-picture.py failed (exit {r.returncode}): {(r.stderr or r.stdout)[-600:]}'
    for name in ('pi-plan.png', 'pi-plan.pdf', 'pi-facts.json'):
        assert (out / name).is_file(), name
    return out


@pytest.fixture(scope='module')
def facts(made: Path) -> dict:
    doc = json.loads((made / 'pi-facts.json').read_text(encoding='utf-8'))
    assert doc['format'] == 'pi-test-picture/1'
    return doc


@pytest.fixture(scope='module')
def res(made: Path) -> PictureRead:
    with Image.open(made / 'pi-plan.png') as im:
        im.load()
        return read_picture(im)


def _all_valid(r: PictureRead) -> None:
    for kind, ps in (('walls', r.walls), ('areas', [a.polygon for a in r.areas]), ('furniture', r.furniture),
                     ('lines', r.lines)):
        for p in ps:
            assert isinstance(p, Polygon) and p.is_valid and not p.is_empty and p.area > 0, (kind, p.wkt[:120])


def _iou(a, b) -> float:
    u = a.union(b).area
    return a.intersection(b).area / u if u else 0.0


def _drawn_walls(facts: dict):
    parts = [box(*r) for r in facts['walls']]
    for c in facts['columns']:
        parts.append(Point(*c['centre']).buffer(c['radius'], 64) if c['kind'] == 'round' else box(*c['rect']))
    return unary_union(parts)


# ---------------------------------------------------------------------------------------------------- the tool


def test_the_tool_makes_the_same_bytes_twice() -> None:
    r = _run_tool('--check')
    assert r.returncode == 0 and 'deterministic' in r.stdout, r.stdout + r.stderr


def test_the_pdf_holds_one_jpeg_on_one_page(made: Path, facts: dict) -> None:
    reader = PdfReader(made / 'pi-plan.pdf')
    assert len(reader.pages) == 1
    page = reader.pages[0]
    assert [round(float(v), 1) for v in page.mediabox[2:]] == [round(v, 1) for v in facts['pdf']['pagePt']]
    xobjects = page['/Resources']['/XObject']
    filters = [xobjects[k].get_object().get('/Filter') for k in xobjects]
    assert filters == ['/DCTDecode'], filters


# ---------------------------------------------------------------------------------------------------- the synthetic picture


def test_everything_read_is_a_valid_polygon_in_time(res: PictureRead) -> None:
    _all_valid(res)
    assert (res.width, res.height) == (800, 560)
    assert res.reduced_by == 1
    assert res.paper == (255, 255, 255)
    assert res.seconds < 10, res.seconds


def test_walls_and_columns(res: PictureRead, facts: dict) -> None:
    drawn = _drawn_walls(facts)
    read = unary_union(res.walls)
    # the outer walls with the middle one (a door gap and an entrance gap break no ring: one shape), and the two columns
    assert len(res.walls) == 3, [round(p.area) for p in res.walls]
    # within a pixel or so everywhere: the outline differs from the drawn one by less than 1 px along its length
    assert read.symmetric_difference(drawn).area <= 1.0 * drawn.length, (read.symmetric_difference(drawn).area, drawn.length)
    assert read.hausdorff_distance(drawn) <= 2.0
    for c in facts['columns']:
        shape = Point(*c['centre']).buffer(c['radius'], 64) if c['kind'] == 'round' else box(*c['rect'])
        got = [p for p in res.walls if p.distance(shape.centroid) < 1e-6 or p.contains(shape.centroid)]
        assert len(got) == 1, c
        assert got[0].centroid.distance(shape.centroid) <= 1.0, c
        assert abs(got[0].area - shape.area) <= 0.12 * shape.area, (c, got[0].area, shape.area)
    # the gaps stay open
    for gap in (facts['doorGap'], facts['entranceGap']):
        g = box(*gap).buffer(-1.5)
        assert read.intersection(g).area < 1.0, gap


def test_lettering_and_the_plant_are_not_walls(res: PictureRead, facts: dict) -> None:
    read = unary_union(res.walls)
    for t in facts['lettering']:
        assert read.intersection(box(*t['bbox'])).area == 0, t['text']
    plant = facts['plant']
    assert read.intersection(Point(*plant['centre']).buffer(plant['halo'])).area == 0
    assert res.stats['wallParts']['cluttered'] >= 1        # the plant's dark centre: big enough, but in a busy ring


def test_two_floor_areas_meet_in_the_door_gap(res: PictureRead, facts: dict) -> None:
    assert len(res.areas) == 2, [(a.name, a.pixels) for a in res.areas]
    D = res.opening_px
    by_room = {}
    for room in facts['rooms']:
        want = tuple(room['colour'])
        got = [a for a in res.areas if max(abs(x - y) for x, y in zip(a.colour, want)) <= 3]
        assert len(got) == 1, (room['name'], [a.colour for a in res.areas])
        a = got[0]
        by_room[room['name']] = a.polygon
        x0, y0, x1, y1 = room['rect']
        assert a.polygon.contains(box(x0 + 1, y0 + 1, x1 - 1, y1 - 1)), room['name']     # furniture, lettering filled
        assert box(x0 - D - 2, y0 - D - 2, x1 + D + 2, y1 + D + 2).contains(a.polygon), room['name']
        assert not a.polygon.interiors, room['name']
        assert a.pixels == round(a.polygon.area)
    assert {a.name for a in res.areas} == {'beige', 'light blue'}
    A, B = by_room['A'], by_room['B']
    assert A.distance(B) < 0.5                     # they meet on the threshold line ...
    assert A.intersection(B).area < 1.0            # ... and never overlap
    door = box(*facts['doorGap'])
    assert A.intersection(door).area > 50 and B.intersection(door).area > 50
    # the entrance gap is paper: neither area spills out through it
    assert A.intersection(box(200, 412, 250, 560)).area == 0


def test_the_floor_goes_on_under_the_sofa_against_the_wall(res: PictureRead, facts: dict) -> None:
    B = next(a.polygon for a in res.areas if a.name == 'light blue')
    sofa = next(f for f in facts['furniture'] if f['name'] == 'sofa')
    assert sofa['against']
    x0, y0, x1, y1 = sofa['outer']
    assert B.buffer(0.5).contains(box(x0, y0, x1, y1)), B.intersection(box(x0, y0, x1, y1)).area


def test_furniture_pieces(res: PictureRead, facts: dict) -> None:
    pieces = res.furniture
    for p in pieces:
        assert not p.interiors
    matched = []
    for f in facts['furniture']:
        if f['shape'] == 'L':
            continue
        want = Point(*f['centre']).buffer(f['radius'] - 1, 64) if f['shape'] == 'circle' else box(*f['whiteBounds'])
        best = max(pieces, key=lambda p: _iou(p, want))
        assert _iou(best, want) >= 0.85, (f['name'], _iou(best, want))
        assert best.hausdorff_distance(want) <= 1.5, (f['name'], best.hausdorff_distance(want))
        matched.append(best)
    assert len({id(p) for p in matched}) == len(matched)           # one piece each
    # the L-shaped counter: cut into pieces that each fill their rectangle (the builder makes boxes of them)
    L = next(f for f in facts['furniture'] if f['shape'] == 'L')
    l_outer = unary_union([box(*r) for r in L['outer']])
    l_pieces = [p for p in pieces if p.intersection(l_outer).area > 0.5 * p.area]
    assert len(l_pieces) >= 2, len(l_pieces)
    assert unary_union(l_pieces).area >= 0.85 * L['whitePx'], (unary_union(l_pieces).area, L['whitePx'])
    for p in l_pieces:
        fill, _long, _short, rect = K.fill_of_rectangle(p)
        assert fill >= P.CUT_FILL, fill
        assert p.convex_hull.area >= 0.70 * rect.area
    assert len(pieces) == len(matched) + len(l_pieces), len(pieces)
    # nothing else: every piece lies on a drawn one (not the lettering, the plant or the paper outside)
    drawn = unary_union([l_outer] + [Point(*f['centre']).buffer(f['radius'], 64) if f['shape'] == 'circle'
                                     else box(*f['outer']) for f in facts['furniture'] if f['shape'] != 'L']).buffer(1)
    for p in pieces:
        assert p.difference(drawn).area <= 0.05 * p.area, p.bounds
    # apart: more than the builder's 1 cm clustering at the guessed scale, and at least half a pixel
    gap = max(0.5, 0.01 * (res.px_per_metre_guess or 40))
    for a, b in itertools.combinations(pieces, 2):
        assert a.distance(b) >= gap, (a.bounds, b.bounds, a.distance(b))


def test_the_scale_guess(res: PictureRead, facts: dict) -> None:
    true = facts['pxPerMetre']
    assert res.px_per_metre_guess is not None
    assert 0.75 * true <= res.px_per_metre_guess <= 1.25 * true, res.px_per_metre_guess
    ev = res.scale_evidence
    assert ev['pieces'] >= P.CHAIR_MIN and ev['taken_as_m'] == P.CHAIR_M
    assert any('only a guess' in n for n in res.notes), res.notes


def test_lines_keep_the_lettering(res: PictureRead, facts: dict) -> None:
    lines = unary_union(res.lines)
    for t in facts['lettering']:
        assert lines.intersection(box(*t['bbox'])).area > 10, t['text']
    plant = facts['plant']
    assert lines.intersection(Point(*plant['centre']).buffer(plant['strokes'])).area > 10
    assert res.line_vertices < 5000, res.line_vertices


def test_the_pdf_reads_as_the_png(made: Path, res: PictureRead) -> None:
    page = PdfReader(made / 'pi-plan.pdf').pages[0]
    img = max(page.images, key=lambda i: i.image.size[0] * i.image.size[1]).image
    r = read_picture(img)
    _all_valid(r)
    assert (r.width, r.height) == (res.width, res.height)
    assert len(r.walls) == len(res.walls)
    assert len(r.areas) == len(res.areas)
    assert abs(len(r.furniture) - len(res.furniture)) <= 1, (len(r.furniture), len(res.furniture))
    assert r.px_per_metre_guess and abs(r.px_per_metre_guess - res.px_per_metre_guess) <= 0.1 * res.px_per_metre_guess
    assert unary_union(r.walls).symmetric_difference(unary_union(res.walls)).area <= 0.5 * unary_union(res.walls).length


# ---------------------------------------------------------------------------------------------------- other pictures


def test_a_blank_picture_reads_nothing() -> None:
    r = read_picture(Image.new('RGB', (300, 200), (255, 255, 255)))
    assert not (r.walls or r.areas or r.furniture or r.lines) and r.px_per_metre_guess is None
    assert any('blank' in n for n in r.notes), r.notes
    r = read_picture(Image.new('RGB', (20, 20), (0, 0, 0)))
    assert not (r.walls or r.areas or r.furniture or r.lines)
    assert any('nothing to read' in n for n in r.notes), r.notes


def _scan() -> Image.Image:
    """A white-floor scan: greyish paper with noise, black walls 8 px thick in a ring with a gap, thin lettering and a
    door swing."""
    rng = np.random.default_rng(7)
    a = np.empty((400, 600, 3), np.float32)
    a[:] = (236, 233, 226)
    a += rng.normal(0, 3, a.shape)
    m = np.zeros((400, 600), bool)
    m[60:340, 60:540] = True
    m[68:332, 68:532] = False
    m[332:340, 250:300] = False
    a[m] = (15, 15, 15)
    img = Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8), 'RGB')
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.load_default(size=18)
    except TypeError:
        font = ImageFont.load_default()
    d.text((200, 150), 'LIVING ROOM', fill=(60, 60, 60), font=font)
    d.arc([250, 290, 330, 370], 180, 270, fill=(60, 60, 60), width=1)
    d.line([(250, 330), (290, 330)], fill=(60, 60, 60), width=1)
    return img


def test_a_white_floor_scan_reads_walls_only() -> None:
    r = read_picture(_scan())
    _all_valid(r)
    assert len(r.walls) == 1, [round(p.area) for p in r.walls]
    ring = box(60, 60, 540, 340).difference(box(68, 68, 532, 332)).difference(box(250, 332, 300, 340))
    assert _iou(r.walls[0], ring) >= 0.85, _iou(r.walls[0], ring)
    assert not r.areas and not r.furniture and r.px_per_metre_guess is None
    assert any('no flat fill colours' in n for n in r.notes), r.notes
    assert r.lines                                          # the lettering and the door swing


def test_a_picture_too_big_is_refused_in_a_sentence() -> None:
    big = Image.new('1', (8000, 5001))
    with pytest.raises(PictureError, match='megapixels are not read'):
        read_picture(big)


def test_a_big_picture_is_read_reduced(made: Path, facts: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(P, 'WORK_PIXELS', 120_000)          # the 800 x 560 picture (448 000 px) is read at half size
    with Image.open(made / 'pi-plan.png') as im:
        im.load()
        r = read_picture(im)
    _all_valid(r)
    assert r.reduced_by == 2 and (r.width, r.height) == (800, 560)
    assert any('1/2 of its size' in n for n in r.notes), r.notes
    # in the full picture's pixels: the walls' ring within 2 reduced pixels, the round column where it was drawn (at half
    # size the square column, 8 px, is under MIN_WALL_DISKS once the opening has rounded its corners: left out)
    ring = unary_union([box(*w) for w in facts['walls']])
    big = max(r.walls, key=lambda p: p.area)
    assert big.hausdorff_distance(ring) <= 4.0, big.hausdorff_distance(ring)
    rc = next(c for c in facts['columns'] if c['kind'] == 'round')
    assert any(p.centroid.distance(Point(*rc['centre'])) <= 2.0 for p in r.walls)
    assert len(r.areas) == 2
    assert all(abs(a.polygon.area - a.pixels) <= 1 for a in r.areas)


# ---------------------------------------------------------------------------------------------------- the owner's picture


@pytest.mark.acceptance
def test_the_owners_picture() -> None:
    if not OWNER.is_file():
        pytest.skip(f"the owner's picture is not there ({OWNER}); WT_PI_OWNER=<file> points at it")
    page = PdfReader(OWNER).pages[0]
    img = max(page.images, key=lambda i: i.image.size[0] * i.image.size[1]).image
    assert img.size == (1472, 872)
    r = read_picture(img)
    _all_valid(r)
    # measured 18 Dec: 15 walls, 8 areas (beige, light grey x 3, mid grey x 4), 232 pieces, 2756 lines (27 806 vertices),
    # 31.0 px/m (the true scale is about 34.4), 2.6 s
    assert r.seconds < 30, r.seconds
    assert min(r.paper) >= 250
    assert 10 <= len(r.walls) <= 20, len(r.walls)
    assert 5 <= len(r.areas) <= 12, len(r.areas)
    assert {a.name for a in r.areas} == {'beige', 'light grey', 'mid grey'}, {a.name for a in r.areas}
    assert max(a.pixels for a in r.areas if a.name == 'beige') >= 200_000
    assert max(a.pixels for a in r.areas if a.name == 'light grey') >= 150_000
    assert 170 <= len(r.furniture) <= 300, len(r.furniture)
    assert r.px_per_metre_guess is not None and 25 <= r.px_per_metre_guess <= 50, r.px_per_metre_guess
    assert r.line_vertices < 100_000, r.line_vertices
