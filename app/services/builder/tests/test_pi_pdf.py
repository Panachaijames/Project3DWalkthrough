"""Step PI (picture input), PI-1 stage B (18 Dec 2026): a PICTURE page of a PDF through the PDF path
(walkthrough_builder/pdf/: read.py marks it, picture_page.py decodes, reads and writes it, convert.py proposes its scale).

The synthetic plan picture of stage A (tools/pi/make-test-picture.py, made at test time; 800 x 560 px at 40 px a metre,
one JPEG on a 576 x 403.2 pt page) is listed as a picture page; it converts into the four PICTURE layers (walls as solid
hatches, floors and furniture as closed polylines, the line-work) with a known corner at its millimetres for two scales;
the conversion's notes are the reader's; the picture and pictures.json are written beside plan.dxf; the first reading
proposes the picture page and a scale from its furniture, the suggester the four roles. Redrawn: a quarter turn reads
turned; a slant, an undecodable picture, a picture too big, one with nothing to read and a blank page are refused, each
with its sentence. Then the worker for real (marker `worker`): prepare and build the synthetic page from its proposal.
ONE `acceptance` test runs the owner's picture PDF (`test 01.pdf`, PROJECT/.claude/scratch/pi/owner/ or WT_PI_OWNER)
through the worker at 1:220 with loose bounds measured on 18 Dec.
"""
from __future__ import annotations

import io
import json
import math
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

import ezdxf
import pytest
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject
from shapely.geometry import Point, Polygon, box

import kit
import test_u1_support as S
from test_fvr_pdf import NO_LAYERS_SENTENCE, unlayered_pdf
from walkthrough_builder import cache, jsonfile, suggest
from walkthrough_builder.pdf import layers as L
from walkthrough_builder.pdf import propose as P
from walkthrough_builder.pdf import read as R
from walkthrough_builder.pdf.convert import PdfStepError, convert_pdf

TOOL = kit.APP / 'tools' / 'pi' / 'make-test-picture.py'
OWNER = Path(os.environ.get('WT_PI_OWNER') or kit.PROJECT / '.claude' / 'scratch' / 'pi' / 'owner' / 'test 01.pdf')
PT = 0.72                                           # page points per pixel of the synthetic page (100 dpi)
PAGE = (576.0, 403.2)


def k_of(scale: int) -> float:
    return 25.4 / 72 * scale                        # drawing mm per page point at 1:scale


@pytest.fixture(scope='module')
def made(tmp_path_factory: pytest.TempPathFactory) -> Path:
    out = tmp_path_factory.mktemp('pi-pdf')
    r = subprocess.run([sys.executable, '-B', str(TOOL), '--out', str(out)], cwd=kit.APP, env=kit.child_env(),
                       capture_output=True, text=True, encoding='utf-8', timeout=120)
    assert r.returncode == 0, f'make-test-picture.py failed (exit {r.returncode}): {(r.stderr or r.stdout)[-600:]}'
    return out


@pytest.fixture(scope='module')
def pdf(made: Path) -> Path:
    return made / 'pi-plan.pdf'


def _convert(pdf: Path, out: Path, pages: list[int] | None = None, scale: int | None = None,
             name: str | None = None) -> dict:
    return convert_pdf(pdf, out, pages=pages, scale=scale, source={'sha1': 'a' * 40, 'name': name or pdf.name,
                                                                   'bytes': pdf.stat().st_size}, log=lambda _: None)


def _redrawn(src: Path, out: Path, matrix: str, size: tuple[float, float] = PAGE, data: bytes | None = None) -> Path:
    """The synthetic page with its picture drawn through `matrix` ('a b c d e f') on a page of `size`; `data` replaces
    the picture's stored bytes."""
    w = PdfWriter(clone_from=PdfReader(src))
    page = w.pages[0]
    name = next(iter(page['/Resources']['/XObject']))
    cs = page.get_contents()
    assert cs is not None
    cs.set_data(f'q {matrix} cm {name} Do Q'.encode())
    page.replace_contents(cs)
    page.mediabox = RectangleObject([0, 0, *size])
    if data is not None:
        page['/Resources']['/XObject'][name].get_object()._data = data
    with open(out, 'wb') as f:
        w.write(f)
    return out


def _picture_pdf(img: Image.Image, out: Path) -> Path:
    img.save(out, 'PDF', resolution=100.0, quality=85)
    return out


def _by_layer(dxf: Path) -> dict[str, Counter]:
    got: dict[str, Counter] = {}
    for e in ezdxf.readfile(dxf).modelspace():
        got.setdefault(e.dxf.layer, Counter())[e.dxftype()] += 1
    return got


def _hatch_points(dxf: Path) -> list[tuple[float, float]]:
    pts = []
    for h in ezdxf.readfile(dxf).modelspace().query('HATCH'):
        for path in h.paths:
            pts += [(v[0], v[1]) for v in path.vertices]
    return pts


def _nearest(pts: list[tuple[float, float]], x: float, y: float) -> float:
    return min(math.hypot(px - x, py - y) for px, py in pts)


# ---------------------------------------------------------------------------------------------------- the page list
def test_the_scan_lists_a_picture_page(pdf: Path, tmp_path: Path) -> None:
    infos, _ = R.scan(R.open_pdf(pdf))
    assert infos == [{'n': 1, 'title': 'Picture 800 \u00d7 560 px', 'size': [576.0, 403.2], 'paths': 0, 'layers': 0,
                      'scaleText': ''}]
    assert P.is_picture(infos[0])
    turned = _redrawn(pdf, tmp_path / 'turned.pdf', '0 576 -403.2 0 403.2 0', size=(403.2, 576.0))
    assert R.scan(R.open_pdf(turned))[0][0]['title'] == 'Picture 560 \u00d7 800 px'


def test_the_proposal_takes_the_first_picture_page_unless_a_page_is_a_plan() -> None:
    pic = {'n': 2, 'title': 'Picture 1472 \u00d7 872 px', 'size': [552.0, 327.0], 'paths': 0, 'layers': 0, 'scaleText': ''}
    busy = {'n': 1, 'title': 'COVER', 'size': [842.0, 595.0], 'paths': 900, 'layers': 3, 'scaleText': ''}
    plan = {**busy, 'scaleText': '1:50'}
    third = {**pic, 'n': 3}
    assert P.propose_pages([busy, pic, third], [[], [], []]) == ([2], P.DEFAULT_SCALE)
    assert P.propose_pages([plan, pic], [[], []]) == ([1], 50)
    assert P.propose_pages([busy], [[]]) == ([1], P.DEFAULT_SCALE)          # no picture: the busiest page, as before


# ---------------------------------------------------------------------------------------------------- the conversion
@pytest.mark.parametrize('scale', [100, 50])
def test_the_page_converts_into_the_four_picture_layers(pdf: Path, tmp_path: Path, scale: int) -> None:
    got = _convert(pdf, tmp_path / 'out', pages=[1], scale=scale)
    assert got['pdf'] == {'pages': [1], 'scale': scale, 'proposed': False}
    layers = _by_layer(tmp_path / 'out' / 'plan.dxf')
    assert set(layers) == {L.PICTURE_WALL, L.PICTURE_AREA, L.PICTURE_FURNITURE, L.PICTURE_LINES}, layers
    assert layers[L.PICTURE_WALL] == Counter({'HATCH': 3})                  # the walls in one shape, the two columns
    assert layers[L.PICTURE_AREA] == Counter({'LWPOLYLINE': 2})
    assert layers[L.PICTURE_FURNITURE] == Counter({'LWPOLYLINE': 11})
    assert set(layers[L.PICTURE_LINES]) == {'LWPOLYLINE'} and layers[L.PICTURE_LINES]['LWPOLYLINE'] >= 20
    assert got['entities'] == sum(sum(c.values()) for c in layers.values())
    # the outer walls' top-left corner, the pixel corner (90, 90): page point (64.8, 403.2 - 64.8), at 1:scale
    k = k_of(scale)
    mm_px = PT * k
    assert _nearest(_hatch_points(tmp_path / 'out' / 'plan.dxf'), 90 * PT * k, (PAGE[1] - 90 * PT) * k) < 1.5 * mm_px
    # each floor outline over its room, the rooms' pixels at their millimetres
    doc = ezdxf.readfile(tmp_path / 'out' / 'plan.dxf')
    outlines = [Polygon([(v[0], v[1]) for v in e.get_points('xy')]) for e in doc.modelspace().query('LWPOLYLINE')
                if e.dxf.layer == L.PICTURE_AREA]
    assert all(e.closed for e in doc.modelspace().query('LWPOLYLINE'))
    for x0, y0, x1, y1 in ([100, 100, 400, 400], [410, 100, 700, 400]):
        room = box(x0 * PT * k, (PAGE[1] - y1 * PT) * k, x1 * PT * k, (PAGE[1] - y0 * PT) * k)
        best = max(outlines, key=lambda o: o.intersection(room).area)
        assert best.intersection(room).area / best.union(room).area > 0.9


def test_the_notes_are_the_reader_s_and_the_proposal_guesses_the_scale(pdf: Path, tmp_path: Path) -> None:
    _convert(pdf, tmp_path / 'given', pages=[1], scale=100)
    notes = jsonfile.read(tmp_path / 'given' / 'conversion.json')['notes']
    assert notes[0] == 'Read page 1 of 1 at 1:100.'
    assert notes[1].startswith('Read as a picture of 800 x 560 pixels: there are no lines or texts to read')
    assert any(n.startswith('Walls: 3 solid dark shapes') for n in notes), notes
    assert not any('is a guess' in n or n.startswith('Scale:') or 'A PDF has lines and texts only' in n for n in notes)
    # the first reading: the picture page, at a scale from its furniture (the true scale is about 1:98)
    got = _convert(pdf, tmp_path / 'first')
    N = got['pdf']['scale']
    assert got['pdf']['pages'] == [1] and got['pdf']['proposed'] and 90 <= N <= 115, got
    rep = jsonfile.read(tmp_path / 'first' / 'conversion.json')
    notes = rep['notes']
    assert notes[0] == (f'Read page 1 of 1 at 1:{N}: the first picture page. Tick the plan pages and confirm the scale on '
                        f'the Files step.')
    assert notes[-1].startswith(f'The scale 1:{N} is a guess from the furniture: 6 pieces of about ') and notes[-1].endswith(
        'taken as seats 0.5 m wide, about 38 pixels per metre. Confirm the scale on the Files step.'), notes[-1]
    assert rep['verdict'] == 'ok' and rep['pdf']['pages'][0]['title'] == 'Picture 800 \u00d7 560 px'
    code, out = S.check_file('conversion', tmp_path / 'first' / 'conversion.json')
    assert code == 0, out
    log = (tmp_path / 'first' / 'convert.log').read_text(encoding='utf-8')
    assert 'Page 1: a picture of 800 x 560 px (DCTDecode)' in log and '3 wall hatches, 2 floor outlines, 11 furniture' in log
    assert 'Beside the plan: pictures.json, picture-1.jpg.' in log


def test_a_picture_only_pdf_gets_no_no_layers_note_and_a_vector_page_beside_it_does(pdf: Path, tmp_path: Path) -> None:
    """A picture has no layers by nature: the "no layers" note (a printed vector PDF) is for the vector pages only. With an
    unlayered vector page chosen as well it comes after the no-blocks note and before the picture's own notes."""
    _convert(pdf, tmp_path / 'alone', pages=[1], scale=100)
    notes = jsonfile.read(tmp_path / 'alone' / 'conversion.json')['notes']
    assert not any('has no layers' in n for n in notes), notes
    assert 'No page read has layers.' not in (tmp_path / 'alone' / 'convert.log').read_text(encoding='utf-8')
    first = _convert(pdf, tmp_path / 'first')                                        # the first reading too
    assert first['pdf']['proposed'] and not any(
        'has no layers' in n for n in jsonfile.read(tmp_path / 'first' / 'conversion.json')['notes'])
    w = PdfWriter()
    w.append(PdfReader(pdf))
    w.append(PdfReader(io.BytesIO(unlayered_pdf())))
    both = tmp_path / 'both.pdf'
    with open(both, 'wb') as f:
        w.write(f)
    infos = R.scan(R.open_pdf(both))[0]
    assert [i['layers'] for i in infos] == [0, 0] and [P.is_picture(i) for i in infos] == [True, False]
    _convert(both, tmp_path / 'both-out', pages=[1, 2], scale=100)
    notes = jsonfile.read(tmp_path / 'both-out' / 'conversion.json')['notes']
    assert notes[0] == 'Read pages 1, 2 of 2 at 1:100.', notes[0]
    assert notes[1].startswith('A PDF has lines and texts only, no blocks') and notes[2] == NO_LAYERS_SENTENCE, notes[:3]
    assert notes[3].startswith('Read as a picture of 800 x 560 pixels'), notes[3]
    assert 'No page read has layers.' in (tmp_path / 'both-out' / 'convert.log').read_text(encoding='utf-8').splitlines()


def test_the_picture_and_pictures_json_are_written_beside_the_plan(pdf: Path, tmp_path: Path) -> None:
    got = _convert(pdf, tmp_path / 'out', pages=[1], scale=100)
    out = tmp_path / 'out'
    assert got['pictures'] == ['pictures.json', 'picture-1.jpg']
    page = PdfReader(pdf).pages[0]
    stored = next(iter(page['/Resources']['/XObject'].values())).get_object()._data
    assert (out / 'picture-1.jpg').read_bytes() == stored                    # the PDF's own JPEG, as it is
    k = k_of(100)
    doc = jsonfile.read(out / 'pictures.json')
    assert doc == {'format': 'picture-pages/1', 'scale': 100,
                   'pages': [{'n': 1, 'file': 'picture-1.jpg', 'size': [800, 560],
                              'mmPerPx': [round(PT * k, 6), round(PT * k, 6)],
                              'topLeftMm': [0.0, round(PAGE[1] * k, 3)]}]}
    # the convention: the pixel (px, py) lies at (X + px * sx, Y - py * sy) - the walls' corner pixel (90, 90)
    (X, Y), (sx, sy) = doc['pages'][0]['topLeftMm'], doc['pages'][0]['mmPerPx']
    assert _nearest(_hatch_points(out / 'plan.dxf'), X + 90 * sx, Y - 90 * sy) < 1.5 * sx


def test_a_quarter_turned_picture_is_read_turned(pdf: Path, tmp_path: Path) -> None:
    # the picture's top edge along the page's left edge, its left edge along the bottom (a turn to the left)
    turned = _redrawn(pdf, tmp_path / 'turned.pdf', '0 576 -403.2 0 403.2 0', size=(403.2, 576.0))
    got = _convert(turned, tmp_path / 'out', pages=[1], scale=100)
    out = tmp_path / 'out'
    assert got['pictures'] == ['pictures.json', 'picture-1.png']             # turned: no longer its own bytes
    with Image.open(out / 'picture-1.png') as im:
        assert im.size == (560, 800) and im.mode == 'RGB'
        assert max(im.getpixel((95, 705))) < 60 and min(im.getpixel((300, 400))) > 150   # a wall corner; room A's floor
    assert _by_layer(out / 'plan.dxf')[L.PICTURE_WALL] == Counter({'HATCH': 3})
    k = k_of(100)
    assert _nearest(_hatch_points(out / 'plan.dxf'), 64.8 * k, 64.8 * k) < 1.5 * PT * k   # the pixel (90, 90), turned
    assert jsonfile.read(out / 'pictures.json')['pages'][0]['size'] == [560, 800]


# ---------------------------------------------------------------------------------------------------- the refusals
def test_a_picture_at_a_slant_or_that_cannot_be_decoded_is_refused(pdf: Path, tmp_path: Path) -> None:
    c, s = math.cos(math.radians(20)), math.sin(math.radians(20))
    a, b, cc, d = 576 * c, 576 * s, -403.2 * s, 403.2 * c
    e, f = 288 - (a + cc) / 2, 201.6 - (b + d) / 2
    slant = _redrawn(pdf, tmp_path / 'slant.pdf', f'{a:.3f} {b:.3f} {cc:.3f} {d:.3f} {e:.3f} {f:.3f}')
    with pytest.raises(PdfStepError) as err:
        _convert(slant, tmp_path / 'o1', pages=[1], scale=100)
    assert (err.value.code, str(err.value)) == ('convert_failed', 'Slant.pdf cannot be read: the picture on page 1 is '
                                                'drawn at a slant, not upright or a quarter turn: save the page again with '
                                                'the picture upright.')
    bad = _redrawn(pdf, tmp_path / 'bad.pdf', '576 0 0 403.2 0 0', data=b'not a JPEG at all')
    with pytest.raises(PdfStepError) as err:
        _convert(bad, tmp_path / 'o2')
    assert err.value.code == 'convert_failed'
    assert str(err.value).startswith('Bad.pdf cannot be read: the picture on page 1 cannot be decoded (DCTDecode: ')
    assert 'Traceback' not in str(err.value)


def test_a_picture_too_big_is_refused_before_it_is_decoded(tmp_path: Path) -> None:
    big = _picture_pdf(Image.new('L', (7000, 6000), 255), tmp_path / 'big.pdf')
    sentence = ('The picture on page 1 of big.pdf is 7000 \u00d7 6000 pixels (42 megapixels): pictures above 40 megapixels '
                'are not read. Save it smaller (about 4000 pixels across is plenty) and upload it again.')
    with pytest.raises(PdfStepError) as err:
        _convert(big, tmp_path / 'o1')
    assert (err.value.code, str(err.value)) == ('convert_failed', sentence)
    with pytest.raises(PdfStepError) as err:
        _convert(big, tmp_path / 'o2', pages=[1], scale=100)
    assert (err.value.code, str(err.value)) == ('bad_settings', sentence)


def test_a_picture_with_nothing_to_read_is_told_what_reads(tmp_path: Path) -> None:
    white = _picture_pdf(Image.new('RGB', (400, 300), (255, 255, 255)), tmp_path / 'white.pdf')
    with pytest.raises(PdfStepError) as err:
        _convert(white, tmp_path / 'o1')
    assert (err.value.code, str(err.value)) == (
        'convert_failed', 'Page 1 of white.pdf is a picture in which no walls and no floors could be read: a plan picture '
                          'is read by its colours: solid black or dark grey walls on a white or light background, ideally '
                          'with each floor a flat colour and the furniture drawn white on it.')


def test_a_blank_page_beside_a_picture_page_says_to_tick_other_pages(pdf: Path, tmp_path: Path) -> None:
    w = PdfWriter()
    w.add_blank_page(*PAGE)
    w.add_page(PdfReader(pdf).pages[0])
    two = tmp_path / 'two.pdf'
    with open(two, 'wb') as f:
        w.write(f)
    with pytest.raises(PdfStepError) as err:
        _convert(two, tmp_path / 'o1', pages=[1], scale=100)
    assert (err.value.code, str(err.value)) == ('bad_settings', 'Page 1 of two.pdf holds no lines or texts to read and no '
                                                                'picture: it is blank. Tick other pages.')
    got = _convert(two, tmp_path / 'o2')                                     # the first reading takes the picture page
    assert got['pdf']['pages'] == [2] and got['pictures'] == ['pictures.json', 'picture-2.jpg']


# ---------------------------------------------------------------------------------------------------- the roles
def test_the_picture_layers_are_proposed_their_roles_whatever_their_counts() -> None:
    def layer(name: str, by: dict) -> dict:
        return {'name': name, 'items': sum(by.values()), 'byType': by}
    drawing = {'layers': [layer(L.PICTURE_WALL, {'HATCH': 1}), layer(L.PICTURE_AREA, {'LWPOLYLINE': 900}),
                          layer(L.PICTURE_FURNITURE, {'LWPOLYLINE': 1}), layer(L.PICTURE_LINES, {'LWPOLYLINE': 4000})]}
    got = suggest.suggest([drawing], None)['layers']
    assert {k: v['role'] for k, v in got.items()} == {L.PICTURE_WALL: 'wall', L.PICTURE_AREA: 'room-outline',
                                                      L.PICTURE_FURNITURE: 'furniture', L.PICTURE_LINES: 'ignore'}
    for name, (role, why) in L.PICTURE_ROLES.items():
        assert got[name]['evidence'] == [why] and got[name]['role'] == role


# ---------------------------------------------------------------------------------------------------- the worker
def _source(pdf: Path) -> dict:
    return S.source(pdf, cache.sha1_file(pdf), kind='pdf', name=pdf.name)


def _run(tmp: Path, worker, run_dir: Path) -> dict:
    p = S.start_worker(run_dir, S.worker_env(None), tmp / 'logs')
    return S.wait_status(run_dir, worker, ('done', 'failed', 'cancelled', 'interrupted'), proc=p)


PICTURE_LAYERS = {L.PICTURE_WALL: 'wall', L.PICTURE_AREA: 'room-outline', L.PICTURE_FURNITURE: 'furniture',
                  L.PICTURE_LINES: 'ignore'}


def _prepare(tmp: Path, worker, pdf: Path) -> tuple[dict, dict, Path]:
    root = tmp / 'cache'
    src = _source(pdf)
    run_dir = S.make_run(tmp, 'prepare', [src], cache=root)
    rec = _run(tmp, worker, run_dir)
    assert rec['status'] == 'done', rec.get('error')
    proposal = jsonfile.read(run_dir / 'out' / 'proposed-settings.json')
    assert {k: v for k, v in proposal['layers'].items() if k.startswith('PICTURE-')} == PICTURE_LAYERS
    return src, proposal, root


@pytest.mark.worker
def test_the_worker_prepares_and_builds_a_picture_page(worker, tmp_path: Path, pdf: Path) -> None:
    src, proposal, root = _prepare(tmp_path, worker, pdf)
    first = proposal['sources'][0]
    assert first['kind'] == 'pdf' and first['pdf']['pages'] == [1] and 90 <= first['pdf']['scale'] <= 115, first
    build = S.make_run(tmp_path, 'build', [{**src, 'units': 'mm'}], cache=root, run_id='0002-build',
                       settings={**proposal, 'sources': [{**first, 'unitsConfirmed': True}]})
    rec = _run(tmp_path, worker, build)
    assert rec['status'] == 'done', rec.get('error')
    model = jsonfile.read(build / 'out' / 'model.json')
    kinds = Counter(p['kind'] for p in model['parts'])
    assert kinds['wall'] == 3 and kinds['slab'] == 1, kinds                 # the walls and the two columns, as fills
    # the two rooms from their outlines, each a floor of its own (300 x 300 and 290 x 300 px at about 26 mm a pixel)
    areas = sorted(s['area'] for s in model['spaces'])
    assert len(areas) == 2 and all(50 <= a <= 75 for a in areas), areas
    assert len(model['furniture']) >= 10
    report = jsonfile.read(build / 'out' / 'report.json')['summary']['floors']['L1']
    assert report['wallSources']['fills'] == 3
    floor = jsonfile.read(build / 'out' / 'report.json')['floors']['L1']
    assert floor['slab']['unfloored'] == [], floor['slab']['unfloored']
    for kind in ('model', 'stages'):
        code, text = S.check_file(kind, build / 'out' / f'{kind}.json', build / 'out' / 'model.json' if kind == 'stages' else None)
        assert code == 0, (kind, text)


@pytest.mark.acceptance
@pytest.mark.worker
def test_the_owners_picture_builds_at_1_220(worker, tmp_path: Path) -> None:
    """The owner's picture PDF through the worker: proposed as its one picture page at a guessed scale (1:244 on 18 Dec;
    its true scale is about 1:220), then read at 1:220 and built: the 15 dark shapes as walls (columns among them), the
    indoor bar, the outdoor bar and the kitchen each a floor of its own (18 Dec: 215.2, 160.4 and 21.2 + 17.7 m2 of 12
    spaces), well over 100 furniture boxes (227), no floor left without one."""
    if not OWNER.is_file():
        kit.missing_reference(f"the owner's picture ({OWNER}); WT_PI_OWNER=<file> points at it")
    src, proposal, root = _prepare(tmp_path, worker, OWNER)
    first = proposal['sources'][0]
    assert first['pdf']['pages'] == [1] and 200 <= first['pdf']['scale'] <= 300, first
    settings = json.loads(json.dumps(proposal))
    settings['sources'][0].update(pdf={'pages': [1], 'scale': 220}, unitsConfirmed=True)
    again = S.make_run(tmp_path, 'prepare', [{**src, 'units': 'mm'}], cache=root, run_id='0003-prepare',
                       settings=settings, only=[src['sha1']])
    rec = _run(tmp_path, worker, again)
    assert rec['status'] == 'done', rec.get('error')
    build = S.make_run(tmp_path, 'build', [{**src, 'units': 'mm'}], cache=root, run_id='0004-build', settings=settings)
    rec = _run(tmp_path, worker, build)
    assert rec['status'] == 'done', rec.get('error')
    model = jsonfile.read(build / 'out' / 'model.json')
    kinds = Counter(p['kind'] for p in model['parts'])
    assert kinds['wall'] == 15, kinds
    rep = jsonfile.read(build / 'out' / 'report.json')
    assert rep['summary']['floors']['L1']['wallSources']['fills'] == 15
    assert rep['floors']['L1']['slab']['unfloored'] == []
    assert len(model['furniture']) >= 150
    # a pixel of the picture (1472 x 872 px over 552 x 327 pt) at its place in the model, metres less the offset
    k = 25.4 / 72 * 220 / 1000
    ox, oy = model['offset']

    def space_at(px: float, py: float) -> dict:
        p = Point(px * 0.375 * k - ox, (327 - py * 0.375) * k - oy)
        hits = [s for s in model['spaces'] if Polygon(s['o']).contains(p)]
        assert len(hits) == 1, (px, py, [s['area'] for s in hits])
        return hits[0]
    assert 190 <= space_at(560, 560)['area'] <= 240                         # the indoor bar (beige)
    assert 140 <= space_at(780, 180)['area'] <= 180                         # the outdoor bar (light blue-grey)
    assert 10 <= space_at(1200, 520)['area'] <= 40                          # the show kitchen (green)
    flags = Counter(f['kind'] for f in jsonfile.read(build / 'out' / 'overlay.json')['flags'])
    assert 'slab-gap' not in flags, flags
