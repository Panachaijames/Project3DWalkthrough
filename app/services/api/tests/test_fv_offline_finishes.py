"""The finishes an offline file carries (step FV, docs/fv/FV-DESIGN.md FV-3.8 "Offline"; offline_finishes.py; the main
session, 14 Dec 2026): nothing without finishes or a night light (today's bytes), the shown finishes and the name rules and
the surfaces with finishes on, a texture as a data: URL, the surfaces alone for a night light, nothing for a version
without rooms, and the template check."""
from __future__ import annotations

import base64
import json
import re
import shutil
import struct
import zlib
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import TEMPLATE, make_client
from test_fv_placements import fv_store  # noqa: F401 (the module's fixture, used by name)
from walkthrough_api import offline, surfaces

BANK, BANK_V = 'test-bank', 2
SUITE, SUITE_V = 'presidential-suite-layout', 1
DATA = re.compile(r'<script type="application/json" id="wtv-data">(.*?)</script>', re.S)
FIXTURES = Path(__file__).resolve().parents[3] / 'fixtures'


def base(project: str = BANK, n: int = BANK_V) -> str:
    return f'/api/projects/{project}/versions/{n}'


@pytest.fixture
def fv(fv_store: Path, tmp_path: Path) -> Iterator[tuple[Path, TestClient, Path]]:  # noqa: F811
    data = tmp_path / 'fv-data'
    shutil.copytree(fv_store, data)
    template = tmp_path / 'viewer-template.html'
    template.write_bytes(TEMPLATE.encode('utf-8'))
    with make_client(data, template) as c:
        yield data, c, template


def page(client: TestClient, project: str = BANK, n: int = BANK_V) -> str:
    r = client.get(f'{base(project, n)}/downloads/offline-html')
    assert r.status_code == 200, r.text[:400]
    return r.content.decode('utf-8')


def payload(html: str) -> dict:
    m = DATA.search(html)
    assert m, 'no data element'
    return json.loads(m.group(1))


def put(client: TestClient, project: str = BANK, n: int = BANK_V, **members: object) -> None:
    r = client.put(f'{base(project, n)}/furniture-heights', json={'heights': {}, **members})
    assert r.status_code == 200, r.text[:500]


def bank_model() -> dict:
    return json.loads((FIXTURES / 'fv' / 'versions' / 'test-bank-v2' / 'model.json').read_bytes())


def png(w: int = 2, h: int = 2) -> bytes:
    """A tiny valid PNG (grey)."""
    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body) & 0xffffffff)
    raw = b''.join(b'\x00' + b'\x80' * w for _ in range(h))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 0, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))


def test_without_finishes_or_a_night_light_the_file_is_todays(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    before = page(client)
    assert '"surfaces"' not in before and '"library"' not in before
    put(client, light={'mode': 'day', 'north': 30.0, 'hour': 9.0, 'shadows': True})   # daylight needs no rooms
    after = payload(page(client))
    assert 'surfaces' not in after and 'library' not in after and after['overrides']['light']['mode'] == 'day'


def test_finishes_on_carry_the_shown_finishes_the_rules_and_the_surfaces(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    put(client, finishes={'on': True})
    p = payload(page(client))
    assert p['surfaces'] == surfaces.surfaces_of(bank_model())
    lib = p['library']
    assert lib['models'] == []
    # the toilets take the bath row (grey tile, white tile), PANTRY the kitchen row and LIFT HALL the corridor row (grey stone),
    # the rest the default (light concrete); every wall and ceiling white paint but the white tile: in the library's order
    assert [m['key'] for m in lib['materials']] == ['white-paint', 'light-concrete', 'grey-stone', 'grey-tile', 'white-tile']
    assert lib['materials'][0] == {'key': 'white-paint', 'name': 'White paint', 'colour': '#f2f0eb', 'roughness': 0.9}
    assert len(lib['nameRules']) == 7 and lib['nameRules'][-1] == {'words': [], 'floor': 'light-concrete', 'walls': 'white-paint',
                                                                     'ceiling': 'white-paint'}
    # a room's own choice adds its finish; a finish no room shows stays out
    room = p['surfaces']['rooms'][0]
    put(client, finishes={'on': True, 'rooms': [{'floor': room['floor'], 'at': room['at'], 'floorFinish': 'walnut'}]})
    keys = [m['key'] for m in payload(page(client))['library']['materials']]
    assert 'walnut' in keys and 'oak' not in keys


def test_a_texture_travels_as_a_data_url(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    data = png()
    import hashlib
    sha = hashlib.sha1(data).hexdigest()
    assert client.put(f'/api/library/blobs/{sha}', content=data).status_code in (200, 201)
    lib = client.get('/api/library').json()
    body = {'name': 'Teak boards', 'colour': '#8a6a4a', 'roughness': 0.5,
            'texture': {'sha1': sha, 'bytes': len(data), 'mediaType': 'image/png', 'width': 0.6, 'height': 0.15}}
    r = client.post('/api/library/materials', json=body, headers={'If-Match': f'"{lib["revision"]}"'})
    assert r.status_code == 201, r.text[:400]
    key = r.json()['material']['key']
    room = surfaces.surfaces_of(bank_model())['rooms'][0]
    put(client, finishes={'on': True, 'rooms': [{'floor': room['floor'], 'at': room['at'], 'floorFinish': key}]})
    teak = next(m for m in payload(page(client))['library']['materials'] if m['key'] == key)
    assert teak['texture']['url'] == 'data:image/png;base64,' + base64.b64encode(data).decode('ascii')
    assert (teak['texture']['width'], teak['texture']['height']) == (0.6, 0.15)


def test_a_night_light_carries_the_surfaces_alone(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    put(client, light={'mode': 'night', 'north': 0.0, 'hour': 12.0})
    p = payload(page(client))
    assert p['surfaces']['format'] == 'finish-surfaces/1' and 'library' not in p


def test_a_version_without_rooms_carries_nothing_of_them(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    before = page(client, SUITE, SUITE_V)
    put(client, SUITE, SUITE_V, finishes={'on': True}, light={'mode': 'night', 'north': 0.0, 'hour': 12.0})
    p = payload(page(client, SUITE, SUITE_V))
    assert 'surfaces' not in p and 'library' not in p
    assert p['overrides']['finishes'] == {'on': True} and '"surfaces"' not in before


def test_a_template_older_than_the_finishes_is_refused_only_for_a_file_with_them(fv: tuple[Path, TestClient, Path]) -> None:
    data, _client, template = fv
    old = ('<!doctype html><script>m.furnitureKinds;p.addedBoxes;"furniture-models-tick"</script><meta content="__WTV_STAMP__">'
           '<script type="application/json" id="wtv-data">__WTV_DATA__</script>')
    template.write_text(old, encoding='utf-8')
    with make_client(data, template) as c:
        url = f'{base()}/downloads/offline-html'
        assert c.get(url).status_code == 200
        put(c, finishes={'on': True})
        r = c.get(url)
        assert r.status_code == 503 and 'before the finishes' in r.json()['error']['message']
        template.write_text(old.replace('"furniture-models-tick"', f'"furniture-models-tick";"{offline.VIEWER_OF_FINISHES}"'),
                            encoding='utf-8')
        assert c.get(url).status_code == 200


def test_the_word_the_check_looks_for_is_in_the_viewer() -> None:
    from kit import APP
    source = (APP / 'packages' / 'viewer' / 'src' / 'scene' / 'finishes.ts').read_text(encoding='utf-8')
    assert f"'{offline.VIEWER_OF_FINISHES}'" in source
