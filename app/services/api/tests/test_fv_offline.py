"""Step FV (docs/fv/FV-DESIGN.md FV-2.9, FVA-10; the main session, 11 Dec 2026): the offline file carries the library models
its boxes show (offline_models.py), and a client's link gives the same page.

The store is FV0b's fixture store (tools/fv/make-fv-store.mjs: the suite layout v1 with its source/pieces.json), copied per
test. Its 8 'Gruppo-19' tables (L1-table-001 .. 008) all have an INSERT (sx 10, sy -10: flip 'y').
"""
from __future__ import annotations

import base64
import json
import re
import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import TEMPLATE, make_client
from test_fv_library import Lib, make_glb, sha1
from test_fv_placements import fv_store  # noqa: F401 (the module's fixture, used by name)
from walkthrough_api import offline, offline_models

PROJECT, VERSION = 'presidential-suite-layout', 1
BASE = f'/api/projects/{PROJECT}/versions/{VERSION}'
OFFLINE = f'{BASE}/downloads/offline-html'
HEIGHTS = f'{BASE}/furniture-heights'
TABLES = [f'L1-table-{i:03d}' for i in range(1, 9)]
DATA = re.compile(r'<script type="application/json" id="wtv-data">(.*?)</script>', re.S)


@pytest.fixture
def fv(fv_store: Path, tmp_path: Path) -> Iterator[tuple[Path, TestClient, Path]]:  # noqa: F811
    """A private copy of the fixture store, a client of it and its template file (kit's hand-made one)."""
    data = tmp_path / 'fv-data'
    shutil.copytree(fv_store, data)
    template = tmp_path / 'viewer-template.html'
    template.write_bytes(TEMPLATE.encode('utf-8'))
    with make_client(data, template) as c:
        yield data, c, template


def page(client: TestClient, url: str = OFFLINE) -> str:
    r = client.get(url)
    assert r.status_code == 200, r.text[:400]
    return r.content.decode('utf-8')


def payload(html: str) -> dict:
    m = DATA.search(html)
    assert m, 'no data element'
    return json.loads(m.group(1))


def add_model(client: TestClient, *, families: list[str], name: str = 'Mollie table', kind: str = 'table',
              seed: int = 30, origin: str = 'insertion') -> dict:
    """A library model (its original made from `seed` triangles, so each call is another model)."""
    lib = Lib(client, {})
    body = lib.body(original=make_glb(triangles=seed), piece=make_glb(triangles=12), close=make_glb(triangles=24),
                    name=name, kind=kind, families=families, origin=origin)
    r = lib.create(body)
    assert r.status_code == 201, r.text
    return r.json()['model']


def test_a_version_whose_boxes_show_no_model_gives_todays_bytes(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    before = page(client)
    assert '"library"' not in before and '"placements"' not in before
    add_model(client, families=['Nothing in this drawing'])              # a library, but no box of this version shows it
    assert page(client) == before
    client.put(HEIGHTS, json={'heights': {}, 'modelChoices': {'kinds': {'seat': 'box'}}})
    after = page(client)
    assert '"library"' not in after and payload(after)['overrides']['modelChoices'] == {'kinds': {'seat': 'box'}}


def test_the_file_carries_only_the_shown_models_their_copies_and_those_boxes_placements(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    shown = add_model(client, families=['Mollie', 'GRUPPO-19'])           # the tables' family, in another spelling
    add_model(client, families=['Nothing in this drawing'], name='Unused', seed=36)
    p = payload(page(client))
    lib = p['library']
    assert list(p)[-2:] == ['library', 'placements'] and lib['materials'] == [] and lib['nameRules'] == []
    assert [m['key'] for m in lib['models']] == [shown['key']]
    m = lib['models'][0]
    assert set(m) == {'key', 'name', 'kind', 'families', 'origin', 'size', 'copies'}       # no original, checks, review, notes
    assert m['families'] == ['GRUPPO-19'] and m['name'] == 'Mollie table' and m['origin'] == 'insertion'
    assert m['size'] == [300.0, 300.0, 300.0] and m['kind'] == 'table'
    for which, tris in (('piece', 12), ('close', 24)):
        copy = m['copies'][which]
        head, b64 = copy['url'].split(',', 1)
        assert head == 'data:model/gltf-binary;base64'
        data = base64.b64decode(b64)
        assert sha1(data) == shown['copies'][which]['sha1'] and copy['bytes'] == len(data) and copy['triangles'] == tris
    assert sorted(p['placements']) == TABLES
    assert all(v['flip'] == 'y' and set(v) <= {'x', 'y', 'turn', 'flip', 'variant'} for v in p['placements'].values())


def test_choices_and_deleted_boxes_decide_which_boxes_carry_a_placement(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    shown = add_model(client, families=['Gruppo-19'])
    r = client.put(HEIGHTS, json={'heights': {}, 'pieceEdits': {'L1-table-001': {'removed': True}},
                                  'modelChoices': {'pieces': {'L1-table-002': 'box', 'L1-tv-001': shown['key']}}})
    assert r.status_code == 200, r.text
    p = payload(page(client))
    assert [m['key'] for m in p['library']['models']] == [shown['key']]
    assert sorted(p['placements']) == sorted(['L1-tv-001', *TABLES[2:]])                   # 001 deleted, 002 a box
    # every table a box, the TV still the model; a chosen key the library lacks shows the box
    client.put(HEIGHTS, json={'heights': {}, 'pieceEdits': {},
                              'modelChoices': {'families': {'gruppo-19': 'box'}, 'pieces': {'L1-tv-001': 'm0123456789ab'}}})
    assert '"library"' not in page(client)


def test_above_40_mb_the_close_up_copies_are_left_out(fv: tuple[Path, TestClient, Path], monkeypatch) -> None:
    _data, client, _template = fv
    add_model(client, families=['Gruppo-19'])
    assert set(payload(page(client))['library']['models'][0]['copies']) == {'piece', 'close'}
    monkeypatch.setattr(offline_models, 'MODELS_MAX_BYTES', 100)
    assert set(payload(page(client))['library']['models'][0]['copies']) == {'piece'}
    assert offline_models.MODELS_MAX_BYTES == 100 and 40 * 1024 * 1024 == 41943040


def test_a_name_cannot_close_the_data_element_and_a_missing_copy_shows_the_box(fv: tuple[Path, TestClient, Path]) -> None:
    data, client, _template = fv
    shown = add_model(client, families=['Gruppo-19'], name='</script><!-- x')
    html = page(client)
    assert html.count('</script>') == TEMPLATE.count('</script>') and '<!-- x' not in html
    assert payload(html)['library']['models'][0]['name'] == '</script><!-- x'
    (data / 'library' / 'blobs' / shown['copies']['piece']['sha1']).unlink()          # the every-piece copy is gone
    assert '"library"' not in page(client)


def test_a_template_older_than_the_models_is_refused_only_for_a_file_with_models(fv: tuple[Path, TestClient, Path]) -> None:
    data, client, template = fv
    old = ('<!doctype html><script>m.furnitureKinds;p.addedBoxes</script><meta content="__WTV_STAMP__">'
           '<script type="application/json" id="wtv-data">__WTV_DATA__</script>')
    template.write_text(old, encoding='utf-8')
    with make_client(data, template) as c:
        assert c.get(OFFLINE).status_code == 200                                         # no model shown: today's file
        add_model(c, families=['Gruppo-19'])
        r = c.get(OFFLINE)
        assert r.status_code == 503 and r.json()['error']['code'] == 'offline_template_invalid'
        assert 'before the furniture models' in r.json()['error']['message']
        assert 'npm run build:offline:template' in r.json()['error']['message']
        template.write_text(old.replace('p.addedBoxes', f'p.addedBoxes;"{offline.VIEWER_OF_MODELS}"'), encoding='utf-8')
        assert c.get(OFFLINE).status_code == 200


def test_a_clients_link_gives_the_same_page(fv: tuple[Path, TestClient, Path]) -> None:
    _data, client, _template = fv
    add_model(client, families=['Gruppo-19'])
    code = client.put(f'{BASE}/share').json()['code']
    assert page(client, f'/api/share/{code}') == page(client)


def test_the_word_the_check_looks_for_is_in_the_viewer() -> None:
    from kit import APP
    source = (APP / 'packages' / 'viewer' / 'src' / 'models' / 'index.ts').read_text(encoding='utf-8')
    assert f"'{offline.VIEWER_OF_MODELS}'" in source
