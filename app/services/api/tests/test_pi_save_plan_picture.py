"""Step PI (picture input), PI-3 (18 Dec 2026): saveBuild passes the plan pictures a build wrote for its picture floors
as the version's plan-picture assets (drafts/save.py `plan_picture_assets`), through the API with the FakeJobRunner.

The bank's build run answers with a model.json that has a pictureFrame (and the Max script's stamp to match it); the test
writes the picture into the run's out folder as the builder would (`plan-<i>.jpg|png`). Saved: one asset per floor whose
file is there, role plan-picture, its floor and modelRef, served as stored. A missing file saves without it (the model
keeps its frame); a frame naming `../x.png`, `topview.png`, a file in a sub-folder or a file that is not a picture adds
nothing."""
from __future__ import annotations

import hashlib
import json
import struct
import zlib
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import make_client
from test_u5_builds import ready
from upkit import FX, FakeJobRunner, fixture_source, load

P = '/api/projects'
SAVE = {'label': '18 Dec 2026: built from a plan picture', 'carryHeights': False, 'rememberMapping': False}


def tiny_png(w: int = 4, h: int = 3) -> bytes:
    """A real PNG (standard library only: the API's venv has no Pillow)."""
    raw = b''.join(b'\x00' + bytes((200, 30, 30)) * w for _ in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))


def frame(file: str) -> dict:
    return {'file': file, 'size': [4, 3], 'pxPerMetreX': 37.855845, 'pxPerMetreY': 37.855845,
            'originPx': [-138.889, 629.444], 'yDown': True}


@pytest.fixture
def fake() -> FakeJobRunner:
    return FakeJobRunner()


@pytest.fixture
def api(data_copy: Path, template_file: Path, fake: FakeJobRunner) -> Iterator[TestClient]:
    with make_client(data_copy, template_file, jobs=fake) as c:
        yield c


def bank_model() -> bytes:
    folder = FX / 'runs' / 'bank-build'
    return fixture_source(folder, load(folder / 'run.json')['outputs']['model.json']).read_bytes()


def built_with_frames(api: TestClient, fake: FakeJobRunner, data_copy: Path, files: list[str]) -> tuple[dict, Path, dict]:
    """A finished build whose model gives its floors, in order, the frames naming `files` -> (build, out folder,
    pictureFrame)."""
    raw = bank_model()
    model = json.loads(raw)
    keys = [f['key'] for f in model['floors']]
    frames = {k: frame(f) for k, f in zip(keys, files)}
    model['pictureFrame'] = frames
    new = json.dumps(model, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    old_stamp, new_stamp = hashlib.sha1(raw).hexdigest()[:12], hashlib.sha1(new).hexdigest()[:12]
    b = ready(api)
    ms = b['settings']['project']['maxFileName']
    fake.mutate['model.json'] = lambda _data: new
    fake.mutate[ms] = lambda data: data.replace(old_stamp.encode('ascii'), new_stamp.encode('ascii'))
    r = api.post(f'{b["url"]}/run', json={})
    assert r.status_code == 202 and r.json()['result'] is not None, r.text[:400]
    b = r.json()
    out = data_copy / 'projects' / b['projectId'] / 'builds' / b['id'] / 'runs' / b['result']['runId'] / 'out'
    assert json.loads((out / 'model.json').read_bytes())['pictureFrame'] == frames
    return b, out, frames


def saved_assets(api: TestClient, data_copy: Path, b: dict) -> tuple[int, list[dict]]:
    r = api.post(f'{b["url"]}/save', json=SAVE)
    assert r.status_code == 201, r.text[:400]
    v = r.json()['version']
    return v, load(data_copy / 'projects' / b['projectId'] / 'versions' / str(v) / 'version.json')['assets']


def test_a_plan_picture_is_saved_as_its_floor_s_asset(api: TestClient, fake: FakeJobRunner, data_copy: Path) -> None:
    b, out, frames = built_with_frames(api, fake, data_copy, ['plan-1.png', 'plan-2.jpg'])
    png = tiny_png()
    (out / 'plan-1.png').write_bytes(png)                                   # floor 2's picture is not there
    v, assets = saved_assets(api, data_copy, b)
    key1 = next(iter(frames))
    by_name = {a['name']: a for a in assets}
    assert sorted(by_name) == ['plan-1.png', 'topview.png']
    a = by_name['plan-1.png']
    assert (a['role'], a['floor'], a['modelRef'], a['mediaType'], a['bytes'], a['sha1']) == (
        'plan-picture', key1, 'plan-1.png', 'image/png', len(png), hashlib.sha1(png).hexdigest())
    assert by_name['topview.png']['role'] == 'thumbnail'
    r = api.get(f'{P}/{b["projectId"]}/versions/{v}/assets/plan-1.png')
    assert r.status_code == 200 and r.content == png and r.headers['content-type'].startswith('image/png')
    assert api.get(f'{P}/{b["projectId"]}/versions/{v}/assets/plan-2.jpg').status_code == 404
    model = json.loads(api.get(f'{P}/{b["projectId"]}/versions/{v}/model').content)
    assert model['pictureFrame'] == frames                                  # the model keeps both frames


def test_a_missing_plan_picture_saves_without_it(api: TestClient, fake: FakeJobRunner, data_copy: Path) -> None:
    b, _out, frames = built_with_frames(api, fake, data_copy, ['plan-1.jpg'])
    v, assets = saved_assets(api, data_copy, b)
    assert [a['name'] for a in assets] == ['topview.png']
    model = json.loads(api.get(f'{P}/{b["projectId"]}/versions/{v}/model').content)
    assert model['pictureFrame'] == frames


@pytest.mark.parametrize('files', [['../x.png', 'topview.png'], ['sub/plan-2.png', 'plan-1.png']],
                         ids=['outside-and-thumbnail', 'sub-folder-and-not-a-picture'])
def test_a_frame_naming_another_file_adds_nothing(api: TestClient, fake: FakeJobRunner, data_copy: Path,
                                                  files: list[str]) -> None:
    b, out, frames = built_with_frames(api, fake, data_copy, files)
    png = tiny_png()
    (out.parent / 'x.png').write_bytes(png)                                 # beside the out folder: never taken
    (out / 'x.png').write_bytes(png)
    (out / 'sub').mkdir()
    (out / 'sub' / 'plan-2.png').write_bytes(png)
    (out / 'plan-2.png').write_bytes(png)
    (out / 'plan-1.png').write_bytes(b'<svg xmlns="http://www.w3.org/2000/svg"/>')   # named .png, not a picture
    topview = (out / 'topview.png').read_bytes()
    v, assets = saved_assets(api, data_copy, b)
    assert [(a['name'], a['role']) for a in assets] == [('topview.png', 'thumbnail')]
    vdir = data_copy / 'projects' / b['projectId'] / 'versions' / str(v)
    assert sorted(p.name for p in (vdir / 'assets').iterdir()) == ['topview.png']
    assert (vdir / 'assets' / 'topview.png').read_bytes() == topview
    assert json.loads((vdir / 'model.json').read_bytes())['pictureFrame'] == frames
