"""The layered PDF as a drawing (step FV, docs/fv/FV-DESIGN.md FV-6, FVA-20; walkthrough_builder/pdf/; the main session,
14 Dec 2026).

The synthetic file of FV0b (tools/fv/make-test-pdf.py, made at test time; its facts in pdf-facts.json) reads exactly: the
paths per layer and width class THROUGH the transform, the fills, the form object used twice, the room name through its
ToUnicode map, the scale text; the DXF puts each page at its place by page number in real millimetres; the first reading
proposes the pages that name rooms; the suggester's width rule; the refusals. Then the worker for real (marker `worker`,
nothing faked): a prepare proposes and reads, a page change reads again (the scan from its cache), the same choice again is
a cache hit, and a build from the proposal makes a model. The real test file `PROJECT/DH3 TYPE L_Show house.pdf` (not in
git; marker `acceptance`): the proposal is its two floor layouts, pages 8 and 9, at 1:100, and they build as two floors.
"""
from __future__ import annotations

import json
import math
import shutil
from collections import Counter, defaultdict
from pathlib import Path

import ezdxf
import pytest

import kit
import test_u1_support as S
from test_fv_pdf_fixture import facts, made  # noqa: F401 (the module's fixtures, used by name)
from walkthrough_builder import cache, jsonfile, suggest
from walkthrough_builder.pdf import dxf as D
from walkthrough_builder.pdf import layers as L
from walkthrough_builder.pdf import propose as P
from walkthrough_builder.pdf import read as R
from walkthrough_builder.pdf.convert import PdfStepError, convert_pdf

DH3 = kit.PROJECT / 'DH3 TYPE L_Show house.pdf'
MM = 25.4 / 72 * 100                                # mm per point at 1:100


@pytest.fixture(scope='module')
def pdf(made: Path) -> Path:  # noqa: F811
    return made / 'fv-plan.pdf'


def classes(page: R.Page) -> dict[str, dict[str, int]]:
    out: dict[str, Counter] = defaultdict(Counter)
    for p in page.paths:
        if p.width is not None:
            out[p.layer][f'{L.width_text(p.width)} pt'] += 1
    return {k: dict(v) for k, v in out.items()}


# ---------------------------------------------------------------------------------------------------- the reader
def test_the_synthetic_pages_read_exactly(pdf: Path, facts: dict) -> None:  # noqa: F811
    reader = R.open_pdf(pdf)
    assert R.format_version(reader) == facts['version'] and len(reader.pages) == facts['pageCount']
    for fp in facts['pages']:
        page = R.read_page(reader, fp['n'])
        assert page.size == (842.0, 595.0)
        # every width class as the facts say, through the transform (page 2 is drawn at half scale with doubled widths);
        # 0.18 pt reads as the 0.2 class (0.05 pt steps)
        want = {layer: {f'{L.width_text(float(k.split()[0]))} pt': n for k, n in ws.items()} for layer, ws in fp['paths'].items()}
        assert classes(page) == want
        fills = Counter(p.layer for p in page.paths if p.width is None)
        assert dict(fills) == fp['fills']
        assert sorted(t.text for t in page.texts) == sorted(fp['texts'])
        assert set(R.short_layer(n) for n in page.layers) <= set(L_.split('$0$')[1] for L_ in facts['layers'])
    p1 = R.read_page(reader, 1)
    living = next(t for t in p1.texts if t.text == 'LIVING')
    assert R.short_layer(living.layer) == 'A-AREA-IDEN' and living.height > 0
    # the outer wall rectangle where the facts put it (page points)
    x0, y0, w, h = facts['pages'][0]['outerWallPt']
    walls = [p for p in p1.paths if R.short_layer(p.layer) == 'A-WALL' and p.width and p.width > 0.5]
    corners = {(round(x, 3), round(y, 3)) for p in walls for pts, _ in p.subpaths for x, y in pts}
    assert {(x0, y0), (x0 + w, y0), (x0 + w, y0 + h), (x0, y0 + h)} <= corners
    # the door's swing is a curve: its chords bend
    door = [p for p in p1.paths if R.short_layer(p.layer) == 'A-DOOR']
    assert any(len(pts) == R.CURVE_CHORDS + 1 for p in door for pts, _ in p.subpaths)


def test_the_scan_lists_every_page(pdf: Path) -> None:
    infos, _ = R.scan(R.open_pdf(pdf))
    assert [i['n'] for i in infos] == [1, 2]
    assert infos[0] == {'n': 1, 'title': 'LIVING', 'size': [842.0, 595.0], 'paths': 108, 'layers': 5, 'scaleText': '1:100'}
    assert infos[1]['scaleText'] == '1:100' and infos[1]['paths'] == 84 and infos[1]['layers'] == 3


def test_scale_texts_and_titles() -> None:
    t = lambda s, h=1.0, y=0.0: R.PdfText(s, 0.0, y, h, 0.0, '')     # noqa: E731
    assert R.scale_text([t('SCALE 1 : 50'), t('1:50'), t('1:100')]) == '1:50'
    assert R.scale_text([t('1:5'), t('1:2000'), t('11:100'), t('1:100.5')]) is None
    assert R.title_of([t('small'), t('BIG', 5, 1), t('ALSO', 4.9, 0)]) == 'BIG ALSO'
    assert R.title_of([]) == ''


def test_what_cannot_be_read_is_refused_with_a_sentence(tmp_path: Path, pdf: Path) -> None:
    bad = tmp_path / 'notes.pdf'
    bad.write_bytes(b'just text\n')
    with pytest.raises(R.PdfError, match='not a PDF'):
        R.open_pdf(bad)
    broken = tmp_path / 'broken.pdf'
    broken.write_bytes(b'%PDF-1.7\n' + b'\x00' * 50)
    with pytest.raises(R.PdfError, match='cannot be read'):
        R.read_page(R.open_pdf(broken), 1)
    from pypdf import PdfWriter
    w = PdfWriter(clone_from=str(pdf))
    w.encrypt('secret', algorithm='RC4-128')
    locked = tmp_path / 'locked.pdf'
    with open(locked, 'wb') as f:
        w.write(f)
    with pytest.raises(R.PdfError, match='protected'):
        R.open_pdf(locked)


# ---------------------------------------------------------------------------------------------------- the DXF
def test_the_pages_go_side_by_side_in_millimetres_each_at_its_place(pdf: Path, tmp_path: Path, facts: dict) -> None:  # noqa: F811
    reader = R.open_pdf(pdf)
    out = D.write_dxf(reader, [2], 100, tmp_path / 'p2.dxf')
    x2 = (842 + D.GAP_PT) * MM                        # page 2 sits after page 1 and its gap, even when page 1 is not read
    assert out['pages'] == [{'n': 2, 'x0': round(x2, 1), 'width': round(842 * MM, 1), 'height': round(595 * MM, 1)}]
    doc = ezdxf.readfile(tmp_path / 'p2.dxf')
    assert doc.header['$INSUNITS'] == 4
    wall = 'A-WALL' + L.SEP + '0.7 pt'
    xs = [p[0] for e in doc.modelspace().query(f'LWPOLYLINE[layer=="{wall}"]') for p in e.get_points('xy')]
    x0, _, w, _ = facts['pages'][1]['outerWallPt']
    assert min(xs) == pytest.approx(x2 + x0 * MM, abs=1e-6) and max(xs) == pytest.approx(x2 + (x0 + w) * MM, abs=1e-6)
    both = D.write_dxf(reader, [1, 2], 100, tmp_path / 'both.dxf')
    assert both['pages'][1]['x0'] == out['pages'][0]['x0']
    names = {la.dxf.name for la in ezdxf.readfile(tmp_path / 'both.dxf').layers}
    assert {wall, 'A-WALL' + L.SEP + '0.2 pt', 'A-DOOR' + L.SEP + '0.35 pt', 'S-COLS' + L.SEP + 'fill', 'A-AREA-IDEN'} <= names
    texts = [e.dxf.text for e in ezdxf.readfile(tmp_path / 'both.dxf').modelspace().query('TEXT')]
    assert sorted(texts) == ['1:100', '1:100', 'LIVING']
    # a scale is a plain factor: 1:50 is half of 1:100 everywhere
    half = D.write_dxf(reader, [1, 2], 50, tmp_path / 'half.dxf')
    assert half['pages'][1]['x0'] == pytest.approx(both['pages'][1]['x0'] / 2, abs=0.1)


def test_layer_names_round_trip() -> None:
    assert L.path_layer('A-WALL', 0.7) == 'A-WALL · 0.7 pt' and L.path_layer('A-WALL', 0.18) == 'A-WALL · 0.2 pt'
    assert L.path_layer('X', 0.0) == 'X · 0 pt' and L.path_layer('X', None) == 'X · fill'
    assert L.path_layer('a/b:c', 1.1, dashed=True) == 'a_b_c · 1.1 pt dashed'
    assert L.split('A-WALL · 0.7 pt') == ('A-WALL', 0.7, False, False)
    assert L.split('A-WALL · 0.25 pt dashed') == ('A-WALL', 0.25, True, False)
    assert L.split('S-COLS · fill') == ('S-COLS', None, False, True)
    assert L.split('A-WALL') is None and L.split('A-WALL 0.7 pt') is None
    assert R.short_layer('18-0103-Legend.dwg$0$I-LITE') == 'I-LITE' and R.short_layer('x|A-WALL') == 'A-WALL'


# ---------------------------------------------------------------------------------------------------- the proposal
def test_the_proposal_takes_the_pages_that_name_rooms_once() -> None:
    infos = [{'n': n, 'paths': 100 * n, 'scaleText': s} for n, s in ((1, None), (2, '1:100'), (3, '1:100'), (4, '1:50'))]
    names = [[], ['LIVING', 'KITCHEN'], ['LIVING', 'KITCHEN'], ['BED 1', 'BATH']]
    assert P.propose_pages(infos, names) == ([2, 4], 50) or P.propose_pages(infos, names) == ([2, 4], 100)
    pages, scale = P.propose_pages(infos, names)
    assert pages == [2, 4] and scale in (50, 100)                  # a tie between the two scales: the smaller first
    # no page names rooms: the busiest page drawn at a plan's scale
    assert P.propose_pages(infos, [[], [], [], []]) == ([4], 50)
    assert P.propose_pages([{'n': 1, 'paths': 5, 'scaleText': None}], [[]]) == ([1], 100)


def test_two_or_more_pages_are_one_floor_each_at_the_page_s_place(pdf: Path, tmp_path: Path) -> None:
    """The proposal's floor boxes are the pages where the DXF writer put them (one rule, pdf/place.py)."""
    from walkthrough_builder import propose as PR
    infos, _ = R.scan(R.open_pdf(pdf))
    rep = {'source': {'sha1': 'c' * 40}, 'pdf': {'pages': infos}}
    src = {'sha1': 'c' * 40, 'name': 'fv-plan.pdf', 'kind': 'pdf', 'units': 'mm', 'pdf': {'pages': [2, 1], 'scale': 100}}
    floors = PR.guess_floors([src], {}, [rep])
    written = D.write_dxf(R.open_pdf(pdf), [1, 2], 100, tmp_path / 'p.dxf')['pages']
    assert [f['key'] for f in floors] == ['L1', 'L2'] and [f['level'] for f in floors] == [0.0, 3.0]
    b0, b1 = floors[0]['area']['bbox'], floors[1]['area']['bbox']
    assert floors[0]['align'] == {'method': 'auto'}
    assert floors[1]['align'] == {'method': 'points', 'pairs': [[[b0[0], b0[1]], [b1[0], b1[1]]], [[b0[2], b0[1]], [b1[2], b1[1]]]]}
    for f, page in zip(floors, written, strict=True):
        assert f['area']['kind'] == 'box' and f['area']['match'] == 'all' and f['area']['pad'] == 0.5
        x0, y0, x1, y1 = f['area']['bbox']
        assert (x0, y0) == (pytest.approx(page['x0'] / 1000, abs=1e-3), 0.0)
        assert (x1, y1) == (pytest.approx((page['x0'] + page['width']) / 1000, abs=1e-3), pytest.approx(page['height'] / 1000, abs=1e-3))
    # one page, a page the report does not list, or no report: the rules of before (one floor, the whole file)
    for pages, reports in (([1], [rep]), ([1, 3], [rep]), ([1, 2], [])):
        got = PR.guess_floors([{**src, 'pdf': {'pages': pages, 'scale': 100}}], {}, reports)
        assert [(f['key'], f['area']) for f in got] == [('L1', {'kind': 'wholeFile'})]
    # the notes say so
    settings = {'sources': [src], 'floors': floors}
    said = PR.notes(settings, [])
    assert said[0].startswith('The floors are a guess: one per page of fv-plan.pdf (pages 1, 2), each page laid on the first')
    assert said[1] == 'fv-plan.pdf: tick its plan pages and confirm the scale on the Files step.'


def test_the_synthetic_file_converts_with_its_proposal(pdf: Path, tmp_path: Path) -> None:
    got = convert_pdf(pdf, tmp_path / 'out', pages=None, scale=None, source={'sha1': 'a' * 40, 'name': 'fv-plan.pdf',
                                                                             'bytes': pdf.stat().st_size},
                      scan_cache=tmp_path / 'scan.json', log=lambda _: None)
    assert got['pdf'] == {'pages': [1], 'scale': 100, 'proposed': True}
    rep = jsonfile.read(tmp_path / 'out' / 'conversion.json')
    assert rep['verdict'] == 'ok' and rep['converter'] is None and rep['source']['kind'] == 'pdf'
    assert rep['source']['formatVersion'] == '1.7' and [p['n'] for p in rep['pdf']['pages']] == [1, 2]
    assert rep['dxf']['sha1'] == cache.sha1_file(tmp_path / 'out' / 'plan.dxf') and rep['dxf']['insUnits'] == 4
    code, out = S.check_file('conversion', tmp_path / 'out' / 'conversion.json')
    assert code == 0, out
    with pytest.raises(PdfStepError, match='there is no page 3') as e:
        convert_pdf(pdf, tmp_path / 'o2', pages=[3], scale=100, source={'name': 'x'}, scan_cache=tmp_path / 'scan.json',
                    log=lambda _: None)
    assert e.value.code == 'bad_settings'
    from pypdf import PdfWriter
    w = PdfWriter()
    w.add_blank_page(842, 595)
    blank = tmp_path / 'scan.pdf'
    with open(blank, 'wb') as f:
        w.write(f)
    with pytest.raises(PdfStepError, match='Page 1 of scan.pdf holds no lines or texts') as e:
        convert_pdf(blank, tmp_path / 'o4', pages=None, scale=None, source={'name': 'scan.pdf'}, log=lambda _: None)
    assert e.value.code == 'convert_failed'
    with pytest.raises(PdfStepError, match='outside'):
        convert_pdf(pdf, tmp_path / 'o3', pages=[1], scale=5, source={'name': 'x'}, scan_cache=tmp_path / 'scan.json',
                    log=lambda _: None)


# ---------------------------------------------------------------------------------------------------- the width rule
def _layer(name: str, lines: int) -> dict:
    return {'name': name, 'items': lines, 'byType': {'LINE': lines}}


def test_thin_and_dashed_lines_on_a_wall_layer_are_suggested_ignore() -> None:
    sep = L.SEP
    drawing = {'layers': [_layer(f'A-WALL{sep}0.7 pt', 10), _layer(f'A-WALL{sep}0.35 pt', 10), _layer(f'A-WALL{sep}0.3 pt', 50),
                          _layer(f'A-WALL{sep}0.7 pt dashed', 4), _layer(f'A-WALL{sep}fill', 3),
                          _layer(f'I-DOOR{sep}0.1 pt', 5), _layer(f'S-COLS{sep}1.1 pt', 2), _layer(f'S-COLS{sep}0.25 pt', 9),
                          _layer('A-WALL', 3)]}
    got = {k: (v['role'], v['evidence'][-1]) for k, v in suggest.suggest([drawing], None)['layers'].items()}
    assert got[f'A-WALL{sep}0.7 pt'][0] == 'wall' and got[f'A-WALL{sep}0.35 pt'][0] == 'wall'     # half of 0.7 is kept
    assert got[f'A-WALL{sep}0.3 pt'] == ('ignore', 'thin lines on a wall layer: hatching? (0.3 pt; the widest lines of '
                                                   'A-WALL are 0.7 pt)')
    assert got[f'A-WALL{sep}0.7 pt dashed'] == ('ignore', 'dashed lines on a wall layer: hidden or overhead lines?')
    assert got[f'A-WALL{sep}fill'][0] == 'wall' and got['A-WALL'][0] == 'wall'
    assert got[f'I-DOOR{sep}0.1 pt'][0] == 'door'                                                 # not a wall-like name
    assert got[f'S-COLS{sep}0.25 pt'][0] == 'ignore' and got[f'S-COLS{sep}1.1 pt'][0] == 'column'
    # an office's memory wins over the rule
    office = {'id': 'o', 'name': 'Office', 'layers': {f'A-WALL{sep}0.3 pt': {'names': [f'A-WALL{sep}0.3 pt'], 'role': 'wall',
                                                                              'uses': 2}}}
    assert suggest.suggest([drawing], office)['layers'][f'A-WALL{sep}0.3 pt']['role'] == 'wall'


# ---------------------------------------------------------------------------------------------------- the worker
def _source(pdf: Path) -> dict:
    return S.source(pdf, cache.sha1_file(pdf), kind='pdf', name=pdf.name)


def _run(tmp: Path, worker, run_dir: Path) -> dict:
    p = S.start_worker(run_dir, S.worker_env(None), tmp / 'logs')
    return S.wait_status(run_dir, worker, ('done', 'failed', 'cancelled', 'interrupted'), proc=p)


@pytest.mark.worker
def test_the_worker_reads_proposes_rereads_and_builds_a_pdf(worker, tmp_path: Path, pdf: Path) -> None:
    root = tmp_path / 'cache'
    src = _source(pdf)
    run_dir = S.make_run(tmp_path, 'prepare', [src], cache=root)
    rec = _run(tmp_path, worker, run_dir)
    assert rec['status'] == 'done', rec.get('error')
    assert [s['name'] for s in rec['steps']] == ['convert:0', 'read:0', 'suggest']
    out = run_dir / 'out'
    conv = jsonfile.read(out / 'sources' / src['sha1'] / 'conversion.json')
    assert [p['n'] for p in conv['pdf']['pages']] == [1, 2] and conv['verdict'] == 'ok'
    proposal = jsonfile.read(out / 'proposed-settings.json')
    first = proposal['sources'][0]
    assert (first['kind'], first['units'], first['unitsConfirmed'], first['pdf']) == ('pdf', 'mm', False,
                                                                                       {'pages': [1], 'scale': 100})
    assert proposal['layers']['A-WALL' + L.SEP + '0.2 pt'] == 'ignore' and proposal['layers']['A-WALL' + L.SEP + '0.7 pt'] == 'wall'
    for kind, name in (('conversion', f'sources/{src["sha1"]}/conversion.json'), ('settings', 'proposed-settings.json')):
        code, text = S.check_file(kind, out / name)
        assert code == 0, (name, text)
    assert (root / src['sha1'] / 'pdf-scan-1.json').is_file()

    # staff tick page 2 too: a re-read of that file only, the scan read back from its cache (the choice travels in the
    # settings only, as the API writes it: JobSpecSource has no member for it)
    settings = json.loads(json.dumps(proposal))
    settings['sources'][0].update(pdf={'pages': [1, 2], 'scale': 100}, unitsConfirmed=True)
    again = S.make_run(tmp_path, 'prepare', [{**src, 'units': 'mm'}], cache=root,
                       run_id='0003-prepare', settings=settings, only=[src['sha1']])
    rec = _run(tmp_path, worker, again)
    assert rec['status'] == 'done', rec.get('error')
    assert [s['name'] for s in rec['steps']] == ['convert:0', 'read:0']
    assert any('read before' in m['text'] or 'Read pages 1, 2' in m['text'] for m in rec['messages']), rec['messages']
    drawing = jsonfile.read(again / 'out' / 'sources' / src['sha1'] / 'drawing.json')
    assert sum(1 for la in drawing['layers'] if la['name'].startswith('A-WALL')) >= 2
    # the same choice once more: a cache hit
    settings['sources'][0]['pdf'] = {'pages': [2, 1], 'scale': 100}
    third = S.make_run(tmp_path, 'prepare', [{**src, 'units': 'mm'}], cache=root,
                       run_id='0004-prepare', settings=settings, only=[src['sha1']])
    rec = _run(tmp_path, worker, third)
    assert rec['status'] == 'done', rec.get('error')
    assert {s['name']: s['note'] for s in rec['steps']}['convert:0'] == 'already read'

    # a build from the proposal (page 1). The synthetic room's walls are two closed rings: the builder reads a closed ring
    # on a wall layer wider than a thin wall as a room outline and leaves it out, for a DWG drawn so too (bank.read_floor;
    # the real plotted file builds its walls, test_dh3_builds_both_floors). The columns, the slab and the room's name come
    # through, at their places in real millimetres.
    build = S.make_run(tmp_path, 'build', [{**src, 'units': 'mm'}], cache=root, run_id='0005-build',
                       settings={**proposal, 'sources': [{**first, 'unitsConfirmed': True}]})
    rec = _run(tmp_path, worker, build)
    assert rec['status'] == 'done', rec.get('error')
    model = jsonfile.read(build / 'out' / 'model.json')
    assert [f['key'] for f in model['floors']] == ['L1'] and model['units'] == 'm'
    cols = [p for p in model['parts'] if p['kind'] == 'column']
    assert len(cols) == 2
    for c in cols:                                                          # the form object, 8 pt square
        xs, ys = [x for x, _ in c['o']], [y for _, y in c['o']]
        assert max(xs) - min(xs) == pytest.approx(8 * MM / 1000, abs=0.002) and max(ys) - min(ys) == pytest.approx(8 * MM / 1000, abs=0.002)
    assert [r['name'] for r in model['rooms']] == ['LIVING']
    report = jsonfile.read(build / 'out' / 'report.json')['summary']['floors']['L1']
    assert report['wallSources']['outlines'] == 2 and report['wallSources']['roomOutlinesLeftOut'] == 2
    for kind in ('model', 'stages'):
        code, text = S.check_file(kind, build / 'out' / f'{kind}.json', build / 'out' / 'model.json' if kind == 'stages' else None)
        assert code == 0, (kind, text)


@pytest.mark.acceptance
@pytest.mark.worker
def test_dh3_builds_both_floors(worker, tmp_path: Path) -> None:
    """The real plotted file through the worker: its proposal (pages 8 and 9 at 1:100, side by side on one sheet) gives
    one floor per page (one source, two plan areas: propose.guess_floors), and the build makes walls, glass, openings and
    named rooms on both (page 8 alone, 14 Dec: 72 walls, 51 glass, 43 openings, 26 rooms)."""
    if not DH3.is_file():
        kit.missing_reference(f'{DH3.name}')
    root = tmp_path / 'cache'
    src = _source(DH3)
    prep = S.make_run(tmp_path, 'prepare', [src], cache=root)
    rec = _run(tmp_path, worker, prep)
    assert rec['status'] == 'done', rec.get('error')
    proposal = jsonfile.read(prep / 'out' / 'proposed-settings.json')
    assert proposal['sources'][0]['pdf'] == {'pages': [8, 9], 'scale': 100}
    assert [(f['key'], f['area']['kind']) for f in proposal['floors']] == [('L1', 'box'), ('L2', 'box')]
    proposal['sources'][0]['unitsConfirmed'] = True
    build = S.make_run(tmp_path, 'build', [{**src, 'units': 'mm'}], cache=root, settings=proposal)
    rec = _run(tmp_path, worker, build)
    assert rec['status'] == 'done', rec.get('error')
    model = jsonfile.read(build / 'out' / 'model.json')
    for key in ('L1', 'L2'):
        parts = Counter(p['kind'] for p in model['parts'] if p['floor'] == key)
        assert parts['wall'] >= 30 and parts['glass'] >= 10, (key, parts)
        assert sum(1 for r in model['rooms'] if r['floor'] == key and r['name']) >= 8, key
    assert len(model['openings']) >= 40


@pytest.mark.acceptance
@pytest.mark.heavy
def test_dh3_proposes_its_two_floor_layouts(tmp_path: Path) -> None:
    if not DH3.is_file():
        kit.missing_reference(f'{DH3.name}')
    got = convert_pdf(DH3, tmp_path / 'out', pages=None, scale=None, source={'sha1': 'b' * 40, 'name': DH3.name,
                                                                             'bytes': DH3.stat().st_size},
                      scan_cache=tmp_path / 'scan.json', log=lambda _: None)
    assert got['pdf'] == {'pages': [8, 9], 'scale': 100, 'proposed': True}
    reader = R.open_pdf(DH3)
    page = R.read_page(reader, 8)
    wall = {L.width_text(p.width) for p in page.paths if R.short_layer(p.layer) == 'A-WALL' and p.width is not None}
    assert wall == {'0', '0.1', '0.7'}                                          # page 8's A-WALL classes (14 Dec)
    assert 'LIVING' in ' '.join(t.text for t in page.texts) or len(P.room_names(page)) >= 20
    assert math.isclose(R.page_size(reader.pages[7])[0], 1191.0, abs_tol=1)
    shutil.rmtree(tmp_path / 'out', ignore_errors=True)
