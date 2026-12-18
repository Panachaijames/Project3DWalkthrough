"""Step PI (picture input), PI-3 (stage C, 18 Dec 2026): the plan picture of a PDF's PICTURE page carried from the
conversion through the cache into the build, where it becomes `model.pictureFrame` and a `plan-<i>.jpg|png` output.

* the sidecar picture is capped at 4096 px on its long side (pdf/picture_page.py `sidecar`): its size and mm per pixel
  describe the file written, a picture within the cap is written as before;
* the cache's conversion entry may hold `pictures.json` and `picture-<n>.jpg|png` (cache.py): committed, hit, a tampered
  or missing one is a miss, an entry without them is as before, eviction takes such an entry whole;
* out/planpicture.py: the page of a floor, the frame (checked against the viewer's own mapping, packages/viewer/src/core/
  pictures.ts), a pictures.json that does not read or a missing picture leaves the floor without a frame; the upload
  profile's 3ds Max script is the same with a pictureFrame but for its model-data stamp;
* the worker (marker `worker`): the synthetic picture PDF (tools/pi/make-test-picture.py) prepared and built gives the
  floor its frame and `plan-1.jpg` (the PDF's own JPEG bytes), and THE PROOF: the walls, the square and the round column
  the facts give in pixels, put through the frame as the viewer does, lie on the model's walls within a few centimetres;
  with the conversion trimmed from the cache the pages are read again for the picture; a vector PDF's build has no frame,
  no plan picture and is not read again;
* ONE `acceptance` test: the owner's picture PDF (`test 01.pdf`) at 1:220 has its frame and `plan-1.jpg` equal to the PDF's
  own JPEG.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import pytest
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject
from shapely.geometry import Polygon

import kit
import test_u1_support as S
from walkthrough_builder import cache, jsonfile
from walkthrough_builder.job import PDF_FOLDER, pdf_key
from walkthrough_builder.out import maxscript as ms
from walkthrough_builder.out import planpicture as PL
from walkthrough_builder.pdf import picture_page as PP
from walkthrough_builder.pdf.place import MM_PER_PT

PICTURE_TOOL = kit.APP / 'tools' / 'pi' / 'make-test-picture.py'
VECTOR_TOOL = kit.APP / 'tools' / 'fv' / 'make-test-pdf.py'
OWNER = Path(os.environ.get('WT_PI_OWNER') or kit.PROJECT / '.claude' / 'scratch' / 'pi' / 'owner' / 'test 01.pdf')
A = 'a' * 40
B = 'b' * 40
TOL_M = 0.05                                        # "within a few centimetres": 2 px of the synthetic page at 1:100


def _tool(tool: Path, out: Path) -> Path:
    r = subprocess.run([sys.executable, '-B', str(tool), '--out', str(out)], cwd=kit.APP, env=kit.child_env(),
                       capture_output=True, text=True, encoding='utf-8', timeout=120)
    assert r.returncode == 0, f'{tool.name} failed (exit {r.returncode}): {(r.stderr or r.stdout)[-600:]}'
    return out


@pytest.fixture(scope='module')
def picture_made(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return _tool(PICTURE_TOOL, tmp_path_factory.mktemp('pi3-picture'))


def pdf_jpeg(pdf: Path) -> bytes:
    """The stored bytes of the one picture on page 1 (its JPEG as the PDF holds it)."""
    page = PdfReader(pdf).pages[0]
    return next(iter(page['/Resources']['/XObject'].values())).get_object()._data


def viewer_xy(pf: dict, offset: list[float], px: float, py: float) -> tuple[float, float]:
    """packages/viewer/src/core/pictures.ts: the pixel (px, py) in model metres."""
    (ox, oy), kx, ky = pf['originPx'], pf['pxPerMetreX'], pf['pxPerMetreY']
    return (px - ox) / kx - offset[0], -(py - oy) / ky - offset[1]


# ---------------------------------------------------------------------------------------------------- C1: the cap
def _page(size: tuple[int, int], jpeg: bytes | None = None, dark: tuple[int, int, int, int] | None = None) -> PP.PicturePage:
    img = Image.new('RGB', size, (255, 255, 255))
    if dark:
        a = np.asarray(img).copy()
        a[dark[1]:dark[3], dark[0]:dark[2]] = 0
        img = Image.fromarray(a, 'RGB')
    return PP.PicturePage(n=1, image=img, x0=10.0, y1=500.0, sx=0.5, sy=0.25, jpeg=jpeg, stored='DCTDecode')


def test_a_picture_within_the_cap_is_written_as_before(tmp_path: Path) -> None:
    k = MM_PER_PT * 50
    own = b'\xff\xd8\xff\xe0 not decoded here'
    names = PP.sidecar(tmp_path, [_page((800, 600), jpeg=own)], 50, [100.0])
    assert names == ['picture-1.jpg', 'pictures.json']
    assert (tmp_path / 'picture-1.jpg').read_bytes() == own                 # the PDF's own bytes, as they are
    assert jsonfile.read(tmp_path / 'pictures.json')['pages'] == [
        {'n': 1, 'file': 'picture-1.jpg', 'size': [800, 600], 'mmPerPx': [round(0.5 * k, 6), round(0.25 * k, 6)],
         'topLeftMm': [round(110.0 * k, 3), round(500.0 * k, 3)]}]
    # exactly 4096 on the long side: not reduced (a PNG when the picture is not a plain JPEG)
    (tmp_path / 'b').mkdir()
    PP.sidecar(tmp_path / 'b', [_page((4096, 100))], 50, [0.0])
    doc = jsonfile.read(tmp_path / 'b' / 'pictures.json')['pages'][0]
    assert doc['file'] == 'picture-1.png' and doc['size'] == [4096, 100] and doc['mmPerPx'] == [round(0.5 * k, 6),
                                                                                               round(0.25 * k, 6)]
    with Image.open(tmp_path / 'b' / 'picture-1.png') as im:
        assert im.size == (4096, 100)


def test_a_picture_over_the_cap_is_reduced_and_described_as_written(tmp_path: Path) -> None:
    k = MM_PER_PT * 50
    pp = _page((5000, 2000), jpeg=b'\xff\xd8\xff own bytes', dark=(1000, 500, 2000, 1000))
    names = PP.sidecar(tmp_path, [pp], 50, [100.0])
    assert names == ['picture-1.jpg', 'pictures.json']
    page = jsonfile.read(tmp_path / 'pictures.json')['pages'][0]
    W, H = 4096, round(2000 * 4096 / 5000)
    assert page['size'] == [W, H] == [4096, 1638]
    sx, sy = 0.5 * 5000 / W, 0.25 * 2000 / H
    assert page['mmPerPx'] == [round(sx * k, 6), round(sy * k, 6)]
    assert page['topLeftMm'] == [round(110.0 * k, 3), round(500.0 * k, 3)]       # the same top left
    with Image.open(tmp_path / 'picture-1.jpg') as im:
        assert im.format == 'JPEG' and im.size == (W, H) and im.mode == 'RGB'
        a = np.asarray(im.convert('L'))
    # the dark square lies at the same millimetres through the file's own mm per pixel (within a pixel of the original)
    ys, xs = np.nonzero(a < 128)
    X, Y = page['topLeftMm']
    (mx, my) = page['mmPerPx']
    got = (X + (xs.min() * mx), Y - (ys.min() * my), X + ((xs.max() + 1) * mx), Y - ((ys.max() + 1) * my))
    want = (X + 1000 * 0.5 * k, Y - 500 * 0.25 * k, X + 2000 * 0.5 * k, Y - 1000 * 0.25 * k)
    for g, w in zip(got, want):
        assert abs(g - w) <= 1.5 * 0.5 * k, (got, want)


# ---------------------------------------------------------------------------------------------------- C2: the cache
def _conversion_files(work: Path, tag: bytes = b'x') -> dict[str, Path]:
    work.mkdir(parents=True, exist_ok=True)
    (work / 'plan.dxf').write_bytes(b'0\nSECTION\n' + tag)
    (work / 'convert.log').write_text('Read page 1.\n', encoding='utf-8')
    jsonfile.write(work / 'conversion.json', {'verdict': 'ok'})
    return {n: work / n for n in cache.CONVERSION_FILES}


def _extras(work: Path) -> dict[str, Path]:
    jsonfile.write(work / 'pictures.json', {'format': 'picture-pages/1', 'scale': 100, 'pages': []})
    (work / 'picture-1.jpg').write_bytes(b'\xff\xd8\xff' + b'j' * 300)
    return {'pictures.json': work / 'pictures.json', 'picture-1.jpg': work / 'picture-1.jpg'}


def test_a_conversion_entry_holds_the_pictures(tmp_path: Path) -> None:
    root = tmp_path / 'cache'
    work = tmp_path / 'work'
    d = cache.commit_conversion(root, A, PDF_FOLDER, _conversion_files(work), 'r1', extras=_extras(work))
    assert d == root / A / PDF_FOLDER and cache.conversion_entry(root, A, PDF_FOLDER) == d
    done = jsonfile.read(d / '.done')
    assert list(done['files']) == [*cache.CONVERSION_FILES, 'picture-1.jpg', 'pictures.json']
    assert not (work / 'picture-1.jpg').exists()                             # moved, as the others
    # a tampered picture (same size, other bytes) is a miss, so is a missing one
    pic = d / 'picture-1.jpg'
    good = pic.read_bytes()
    pic.write_bytes(good[:-1] + b'k')
    assert cache.conversion_entry(root, A, PDF_FOLDER) is None
    pic.write_bytes(good)
    assert cache.conversion_entry(root, A, PDF_FOLDER) == d
    pic.unlink()
    assert cache.conversion_entry(root, A, PDF_FOLDER) is None
    pic.write_bytes(good)
    # a .done that lists a name the cache does not take, or misses a required one, is a miss
    for files in ({**done['files'], '../x.jpg': done['files']['picture-1.jpg']},
                  {**done['files'], 'picture-1.jpeg': done['files']['picture-1.jpg']},
                  {k: v for k, v in done['files'].items() if k != 'plan.dxf'}):
        jsonfile.write(d / '.done', {**done, 'files': files})
        assert cache.conversion_entry(root, A, PDF_FOLDER) is None, files.keys()
    jsonfile.write(d / '.done', done)
    assert cache.conversion_entry(root, A, PDF_FOLDER) == d
    # extras the cache does not take are refused before anything moves
    w2 = tmp_path / 'w2'
    files2 = _conversion_files(w2)
    (w2 / 'evil.exe').write_bytes(b'MZ')
    for bad in ('evil.exe', 'picture-1.jpg\n', '../picture-1.jpg', 'picture-12345.jpg', 'pictures.json.bak'):
        with pytest.raises(ValueError):
            cache.commit_conversion(root, B, PDF_FOLDER, files2, 'r2', extras={bad: w2 / 'evil.exe'})
    assert (w2 / 'plan.dxf').exists() and not (root / B).exists()


def test_a_conversion_entry_without_pictures_is_as_before(tmp_path: Path) -> None:
    root = tmp_path / 'cache'
    d = cache.commit_conversion(root, A, 'libredwg-0.14', _conversion_files(tmp_path / 'w'), 'r1')
    done = jsonfile.read(d / '.done')
    assert list(done['files']) == list(cache.CONVERSION_FILES) and set(done) == {'format', 'files', 'at'}
    assert cache.conversion_entry(root, A, 'libredwg-0.14') == d
    d2 = cache.commit_conversion(root, B, 'libredwg-0.14', _conversion_files(tmp_path / 'w2'), 'r2', extras={})
    assert list(jsonfile.read(d2 / '.done')['files']) == list(cache.CONVERSION_FILES)
    # a complete entry with pictures replaces one without them (a later conversion of the same key)
    d3 = cache.commit_conversion(root, B, 'libredwg-0.14', _conversion_files(tmp_path / 'w3'), 'r3',
                                 extras=_extras(tmp_path / 'w3'))
    assert d3 == d2 and (d3 / 'pictures.json').is_file() and cache.conversion_entry(root, B, 'libredwg-0.14') == d3


def test_eviction_counts_and_removes_an_entry_with_pictures_whole(tmp_path: Path) -> None:
    root = tmp_path / 'cache'
    work = tmp_path / 'work'
    ex = _extras(work)
    (work / 'picture-1.jpg').write_bytes(b'\xff\xd8\xff' + b'j' * 600_000)
    d = cache.commit_conversion(root, A, PDF_FOLDER, _conversion_files(work), 'r1', extras=ex)
    old = time.time() - 3600
    os.utime(d / '.done', (old, old))
    e = cache.commit_conversion(root, B, PDF_FOLDER, _conversion_files(tmp_path / 'w2'), 'r2')
    sizes = {x['sha1']: x['bytes'] for x in cache.entries(root)}
    assert sizes[A] > 600_000 > sizes[B]                                     # the picture counts
    assert cache.evict(root, set(), (sizes[B] + 1000) / 1024 ** 3) == [A]
    assert not (root / A).exists() and cache.conversion_entry(root, B, PDF_FOLDER) == e


# ---------------------------------------------------------------------------------------------------- C4: the frame
PAGE = {'n': 1, 'file': 'picture-1.jpg', 'size': (1472, 872), 'mm': (0.375 * MM_PER_PT * 220, 0.375 * MM_PER_PT * 220),
        'top': (1234.5, 25_383.4)}


@pytest.mark.parametrize('to_sheet, offset', [((0.0, 0.0), (0.0, 0.0)), ((14.2, 7.9), (14.2, 7.9)),
                                              ((3.1, -2.2), (5.0, 7.5)), ((-40.0, 12.5), (-38.25, 11.0))])
def test_the_frame_puts_each_pixel_where_the_drawing_has_it(to_sheet: tuple, offset: tuple) -> None:
    """The algebra: a pixel through the frame as the viewer maps it = its drawing millimetres / 1000 - toSheet."""
    pf = PL.frame(PAGE, list(to_sheet), list(offset), 'plan-1.jpg')
    assert pf['file'] == 'plan-1.jpg' and pf['size'] == [1472, 872] and pf['yDown'] is True
    (X, Y), (sx, sy) = PAGE['top'], PAGE['mm']
    for px, py in ((0, 0), (1472, 872), (90.5, 811.25), (1000, 3)):
        want = ((X + px * sx) / 1000 - to_sheet[0], (Y - py * sy) / 1000 - to_sheet[1])
        got = viewer_xy(pf, list(offset), px, py)
        assert math.dist(got, want) < 5e-5, (px, py, got, want)               # originPx to 0.001 px: 0.015 mm


def test_the_page_of_a_floor_is_the_one_its_area_meets_most() -> None:
    p1 = {**PAGE, 'n': 1, 'top': (0.0, 30_000.0)}                           # x 0 .. 42.84 m, y 4.62 .. 30 m
    p2 = {**PAGE, 'n': 2, 'file': 'picture-2.png', 'top': (50_000.0, 30_000.0)}   # x 50 .. 92.84 m
    assert PL.page_rect(p1) == pytest.approx((0.0, 30 - 872 * PAGE['mm'][1] / 1000, 1472 * PAGE['mm'][0] / 1000, 30.0))
    assert PL.choose_page([p1, p2], {'kind': 'wholeFile'}) is p1
    assert PL.choose_page([p1, p2], None) is p1
    assert PL.choose_page([p1, p2], {'kind': 'box', 'bbox': [20, 20, 52, 25], 'pad': 0.0, 'match': 'all'}) is p1
    assert PL.choose_page([p1, p2], {'kind': 'box', 'bbox': [40, 20, 55, 25], 'pad': 0.0, 'match': 'all'}) is p2
    gap = {'kind': 'box', 'bbox': [43, 20, 49, 25], 'pad': 0.0, 'match': 'all'}     # between the two pictures
    assert PL.choose_page([p1, p2], gap) is None
    assert PL.choose_page([p1, p2], {**gap, 'pad': 1.5}) is p1                     # the pad counts: 1.34 against 0.5 m
    assert PL.choose_page([p1, p2], {'kind': 'box', 'bbox': [100, 0, 110, 5], 'pad': 1.0, 'match': 'any'}) is None


def _result(sha: str = A, area: dict | None = None) -> dict:
    model = {'floors': [{'key': 'G'}, {'key': 'L1'}], 'offset': [1.5, -2.0], 'doorHeadDefault': 2.1, 'parts': [],
             'stairs': {}}
    return {'model': model, 'floors_frame': {
        'G': {'source': B, 'toSheet': [1.5, -2.0], 'area': {'kind': 'wholeFile'}},
        'L1': {'source': sha, 'toSheet': [1.0, 1.0], 'area': area or {'kind': 'wholeFile'}}}}


def _sidecar(folder: Path, size: tuple[int, int] = (40, 30), fmt: str = 'JPEG') -> bytes:
    folder.mkdir(parents=True, exist_ok=True)
    name = 'picture-1.jpg' if fmt == 'JPEG' else 'picture-1.png'
    Image.new('RGB', size, (200, 10, 10)).save(folder / name, fmt)
    jsonfile.write(folder / 'pictures.json', {'format': 'picture-pages/1', 'scale': 100, 'pages': [
        {'n': 1, 'file': name, 'size': [40, 30], 'mmPerPx': [25.4, 25.4], 'topLeftMm': [0.0, 762.0]}]})
    return (folder / name).read_bytes()


def test_the_floor_of_a_picture_source_gets_its_frame_and_file(tmp_path: Path) -> None:
    data = _sidecar(tmp_path / 'pictures' / A, fmt='PNG')
    logs: list[str] = []
    res = _result()
    files = PL.plan_pictures(res, {'tmpDir': str(tmp_path)}, logs.append)
    assert files == {'plan-2.png': data}                                    # L1 is the model's second floor
    m = res['model']
    assert list(m) == ['floors', 'offset', 'doorHeadDefault', 'pictureFrame', 'parts', 'stairs']
    assert set(m['pictureFrame']) == {'L1'} and m['pictureFrame']['L1']['file'] == 'plan-2.png'
    assert m['pictureFrame']['L1'] == PL.frame({'size': (40, 30), 'mm': (25.4, 25.4), 'top': (0.0, 762.0)}, [1.0, 1.0],
                                               [1.5, -2.0], 'plan-2.png')
    assert len(logs) == 1 and logs[0].startswith('plan picture: floor L1 from page 1 (40 x 30 px')


def test_without_a_picture_nothing_changes(tmp_path: Path) -> None:
    res = _result()
    before = json.dumps(res, sort_keys=False)
    for ctx in ({'tmpDir': str(tmp_path)}, {}, {'tmpDir': str(tmp_path / 'none')}):
        assert PL.plan_pictures(res, ctx, lambda _: None) == {}
    (tmp_path / 'pictures' / B).mkdir(parents=True)                         # a folder without pictures.json
    assert PL.plan_pictures(res, {'tmpDir': str(tmp_path)}, lambda _: None) == {}
    assert json.dumps(res, sort_keys=False) == before and 'pictureFrame' not in res['model']


@pytest.mark.parametrize('spoil', ['not json', 'other format', 'bad page', 'missing file', 'other size', 'no overlap'])
def test_a_picture_that_does_not_read_leaves_the_floor_without_a_frame(tmp_path: Path, spoil: str) -> None:
    folder = tmp_path / 'pictures' / A
    _sidecar(folder)
    doc = jsonfile.read(folder / 'pictures.json')
    area = None
    if spoil == 'not json':
        (folder / 'pictures.json').write_bytes(b'{"format": ')
    elif spoil == 'other format':
        jsonfile.write(folder / 'pictures.json', {**doc, 'format': 'picture-pages/9'})
    elif spoil == 'bad page':
        doc['pages'][0]['file'] = '../model.json'
        jsonfile.write(folder / 'pictures.json', doc)
    elif spoil == 'missing file':
        (folder / 'picture-1.jpg').unlink()
    elif spoil == 'other size':
        Image.new('RGB', (41, 30)).save(folder / 'picture-1.jpg', 'JPEG')
    else:
        area = {'kind': 'box', 'bbox': [50, 50, 60, 60], 'pad': 0.5, 'match': 'all'}
    logs: list[str] = []
    res = _result(area=area)
    assert PL.plan_pictures(res, {'tmpDir': str(tmp_path)}, logs.append) == {}
    assert 'pictureFrame' not in res['model']
    assert len(logs) == 1 and logs[0].startswith('plan picture: floor L1 has none ('), logs


def test_the_upload_script_changes_only_its_stamp_with_a_picture_frame() -> None:
    raw = (kit.FIXTURES / 'models' / 'bank-v2.model.json').read_bytes()
    model = json.loads(raw)
    assert ms.load_profile('upload')['pictures'] is False
    key = model['floors'][0]['key']
    with_frame = dict(model)
    with_frame['pictureFrame'] = {key: PL.frame(PAGE, [3.1, -2.2], model['offset'], 'plan-1.jpg')}
    raw2 = json.dumps(with_frame, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    kw = {'date': '18 Dec 2026', 'sources': [{'kind': 'pdf', 'units': 'mm'}], 'converter': None}
    a = ms.maxscript(raw, ms.load_profile('upload'), **kw)
    b = ms.maxscript(raw2, ms.load_profile('upload'), **kw)
    sa, sb = ms_stamp(raw), ms_stamp(raw2)
    assert a != b and b'(model data ' + sb.encode() + b')' in b.split(b'\r\n')[1]
    assert b.replace(sb.encode(), sa.encode()) == a


def ms_stamp(raw: bytes) -> str:
    return hashlib.sha1(raw).hexdigest()[:12]


# ---------------------------------------------------------------------------------------------------- the worker
def _source(pdf: Path) -> dict:
    return S.source(pdf, cache.sha1_file(pdf), kind='pdf', name=pdf.name)


def _run(tmp: Path, worker, run_dir: Path) -> dict:
    p = S.start_worker(run_dir, S.worker_env(None), tmp / 'logs')
    return S.wait_status(run_dir, worker, ('done', 'failed', 'cancelled', 'interrupted'), proc=p)


def _prepare_and_build(tmp: Path, worker, pdf: Path, run: str = '02') -> tuple[dict, dict, Path, Path]:
    root = tmp / 'cache'
    src = _source(pdf)
    prep = S.make_run(tmp, 'prepare', [src], cache=root, run_id='0001-prepare')
    rec = _run(tmp, worker, prep)
    assert rec['status'] == 'done', rec.get('error')
    proposal = jsonfile.read(prep / 'out' / 'proposed-settings.json')
    first = proposal['sources'][0]
    settings = {**proposal, 'sources': [{**first, 'unitsConfirmed': True}]}
    build = S.make_run(tmp, 'build', [{**src, 'units': 'mm'}], cache=root, run_id=f'00{run}-build', settings=settings)
    rec = _run(tmp, worker, build)
    assert rec['status'] == 'done', rec.get('error')
    return src, settings, root, build


def _walls(model: dict, key: str) -> list[Polygon]:
    return [Polygon(p['o'], p.get('h') or []) for p in model['parts'] if p['kind'] == 'wall' and p['floor'] == key]


def _bbox_px(rects: list[list[int]]) -> tuple[float, float, float, float]:
    return (min(r[0] for r in rects), min(r[1] for r in rects), max(r[2] for r in rects), max(r[3] for r in rects))


def _with_margins(src: Path, out: Path) -> Path:
    """The synthetic page with its picture drawn 100 pt from the left and 50 pt from the bottom of a larger page (so
    the picture's top left is not the page's: originPx is not (0, H))."""
    w = PdfWriter(clone_from=PdfReader(src))
    page = w.pages[0]
    name = next(iter(page['/Resources']['/XObject']))
    cs = page.get_contents()
    assert cs is not None
    cs.set_data(f'q 576 0 0 403.2 100 50 cm {name} Do Q'.encode())
    page.replace_contents(cs)
    page.mediabox = RectangleObject([0, 0, 776, 553.2])
    with open(out, 'wb') as f:
        w.write(f)
    return out


def _prove(model: dict, key: str, facts: dict) -> None:
    """THE PROOF: what the facts draw in pixels, put through the frame as the viewer maps it, lies on the model's walls
    (the outer walls' box, the square column's box, the round column's centre and radius) within TOL_M. Measured on
    18 Dec: under 1 mm for the walls and the square column, 2 mm for the round column's centre."""
    pf = model['pictureFrame'][key]
    kx = pf['pxPerMetreX']
    walls = _walls(model, key)
    off = model['offset']
    x0, y0, x1, y1 = _bbox_px(facts['walls'])                                # the outer walls: 90, 90 .. 710, 410 px
    (ax, ay), (bx, by) = viewer_xy(pf, off, x0, y0), viewer_xy(pf, off, x1, y1)
    outer = max(walls, key=lambda w: w.area)
    gx0, gy0, gx1, gy1 = outer.bounds
    err = [abs(gx0 - ax), abs(gx1 - bx), abs(gy1 - ay), abs(gy0 - by)]       # y down in pixels, up in the model
    assert max(err) < TOL_M, (err, outer.bounds, (ax, by, bx, ay))
    sq = next(c['rect'] for c in facts['columns'] if c['kind'] == 'square')
    (cx0, cy0), (cx1, cy1) = viewer_xy(pf, off, sq[0], sq[1]), viewer_xy(pf, off, sq[2], sq[3])
    centre = ((cx0 + cx1) / 2, (cy0 + cy1) / 2)
    col = min(walls, key=lambda w: math.dist(w.centroid.coords[0], centre))
    gx0, gy0, gx1, gy1 = col.bounds
    err = [abs(gx0 - cx0), abs(gx1 - cx1), abs(gy1 - cy0), abs(gy0 - cy1)]
    assert max(err) < TOL_M, (err, col.bounds)
    rc = next(c for c in facts['columns'] if c['kind'] == 'round')
    centre = viewer_xy(pf, off, *rc['centre'])
    col = min(walls, key=lambda w: math.dist(w.centroid.coords[0], centre))
    assert math.dist(col.centroid.coords[0], centre) < TOL_M
    assert abs(math.sqrt(col.area / math.pi) - rc['radius'] / kx) < TOL_M


@pytest.mark.worker
@pytest.mark.parametrize('margins', [False, True], ids=['as-made', 'with-margins'])
def test_the_worker_lays_the_picture_under_the_model(worker, tmp_path: Path, picture_made: Path, margins: bool) -> None:
    pdf = picture_made / 'pi-plan.pdf'
    if margins:
        pdf = _with_margins(pdf, tmp_path / 'pi-plan-margins.pdf')
    facts = json.loads((picture_made / 'pi-facts.json').read_text(encoding='utf-8'))
    src, settings, root, build = _prepare_and_build(tmp_path, worker, pdf)
    choice = settings['sources'][0]['pdf']
    entry = root / pdf_key(src['sha1'], choice) / PDF_FOLDER
    assert list(jsonfile.read(entry / '.done')['files']) == [*cache.CONVERSION_FILES, 'picture-1.jpg', 'pictures.json']
    out = build / 'out'
    model = jsonfile.read(out / 'model.json')
    key = model['floors'][0]['key']
    assert set(model['pictureFrame']) == {key}
    pf = model['pictureFrame'][key]
    assert pf['file'] == 'plan-1.jpg' and pf['size'] == [800, 560] and pf['yDown'] is True
    kx = 1000 / (0.72 * MM_PER_PT * choice['scale'])                       # 0.72 pt a pixel (100 dpi)
    assert pf['pxPerMetreX'] == pytest.approx(kx, rel=1e-6) and pf['pxPerMetreY'] == pytest.approx(kx, rel=1e-6)
    # one floor (no sheet shift): the picture's top left at its page point, in pixels from the drawing's origin
    x0, top = (100.0, 50.0 + 403.2) if margins else (0.0, 403.2)
    assert pf['originPx'] == pytest.approx([-x0 / 0.72, top / 0.72], abs=0.01)
    assert sorted(p.name for p in out.iterdir() if p.name.startswith('plan-')) == ['plan-1.jpg']
    assert (out / 'plan-1.jpg').read_bytes() == pdf_jpeg(pdf) == (entry / 'picture-1.jpg').read_bytes()
    rec = S.read_job(build)
    assert 'plan-1.jpg' in rec['outputs']
    code, text = S.check_file('model', out / 'model.json')
    assert code == 0, text
    _prove(model, key, facts)
    if margins:
        return

    # the cache trimmed of the conversion while the read is kept: the pages are read again for the picture
    shutil.rmtree(entry)
    again = S.make_run(tmp_path, 'build', [{**src, 'units': 'mm'}], cache=root, run_id='0003-build', settings=settings)
    rec = _run(tmp_path, worker, again)
    assert rec['status'] == 'done', rec.get('error')
    assert any('read again for the plan picture' in m['text'] for m in rec['messages']), rec['messages']
    model2 = jsonfile.read(again / 'out' / 'model.json')
    assert model2['pictureFrame'] == model['pictureFrame']
    assert (again / 'out' / 'plan-1.jpg').read_bytes() == pdf_jpeg(pdf) and cache.conversion_entry(
        root, pdf_key(src['sha1'], choice), PDF_FOLDER) == entry


@pytest.mark.worker
def test_a_vector_pdf_build_has_no_plan_picture(worker, tmp_path: Path) -> None:
    pdf = _tool(VECTOR_TOOL, tmp_path / 'made') / 'fv-plan.pdf'
    src, settings, root, build = _prepare_and_build(tmp_path, worker, pdf)
    out = build / 'out'
    model = jsonfile.read(out / 'model.json')
    assert 'pictureFrame' not in model
    assert not [p.name for p in out.iterdir() if p.name.startswith('plan-')]
    assert not any('plan picture' in line for line in (out / 'build.log').read_text(encoding='utf-8').splitlines()) \
        if (out / 'build.log').is_file() else True
    entry =root / pdf_key(src['sha1'], settings['sources'][0]['pdf']) / PDF_FOLDER
    assert list(jsonfile.read(entry / '.done')['files']) == list(cache.CONVERSION_FILES)
    # the conversion trimmed from the cache: a vector PDF's build goes on from its cached read, not read again
    shutil.rmtree(entry)
    again = S.make_run(tmp_path, 'build', [{**src, 'units': 'mm'}], cache=root, run_id='0003-build', settings=settings)
    rec = _run(tmp_path, worker, again)
    assert rec['status'] == 'done', rec.get('error')
    assert not entry.exists() and not any('read again' in m['text'] for m in rec['messages'])
    assert (again / 'out' / 'model.json').read_bytes() == (out / 'model.json').read_bytes()


@pytest.mark.acceptance
@pytest.mark.worker
def test_the_owners_picture_lies_under_its_model_at_1_220(worker, tmp_path: Path) -> None:
    """The owner's picture PDF at 1:220 (as test_pi_pdf.py's acceptance test builds it): its floor has a frame, and
    plan-1.jpg is the PDF's own JPEG (1472 x 872 px, its soft mask all opaque)."""
    if not OWNER.is_file():
        kit.missing_reference(f"the owner's picture ({OWNER}); WT_PI_OWNER=<file> points at it")
    root = tmp_path / 'cache'
    src = _source(OWNER)
    prep = S.make_run(tmp_path, 'prepare', [src], cache=root, run_id='0001-prepare')
    rec = _run(tmp_path, worker, prep)
    assert rec['status'] == 'done', rec.get('error')
    settings = jsonfile.read(prep / 'out' / 'proposed-settings.json')
    settings['sources'][0].update(pdf={'pages': [1], 'scale': 220}, unitsConfirmed=True)
    build = S.make_run(tmp_path, 'build', [{**src, 'units': 'mm'}], cache=root, run_id='0002-build', settings=settings)
    rec = _run(tmp_path, worker, build)
    assert rec['status'] == 'done', rec.get('error')
    model = jsonfile.read(build / 'out' / 'model.json')
    key = model['floors'][0]['key']
    pf = model['pictureFrame'][key]
    kx = 1000 / (0.375 * MM_PER_PT * 220)                                    # 1472 px over 552 pt
    assert pf['file'] == 'plan-1.jpg' and pf['size'] == [1472, 872]
    assert pf['pxPerMetreX'] == pytest.approx(kx, rel=1e-4) and pf['pxPerMetreY'] == pytest.approx(kx, rel=1e-4)
    assert (build / 'out' / 'plan-1.jpg').read_bytes() == pdf_jpeg(OWNER)
    # the picture's corner pixels lie where the test of test_pi_pdf.py places a pixel (metres less the offset)
    k = MM_PER_PT * 220 / 1000
    ox, oy = model['offset']
    for px, py in ((0, 0), (560, 560), (1472, 872)):
        want = (px * 0.375 * k - ox, (327 - py * 0.375) * k - oy)
        assert math.dist(viewer_xy(pf, model['offset'], px, py), want) < 0.01
