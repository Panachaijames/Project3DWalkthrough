"""The scaffold FV0's own checks (docs/fv/FV-DESIGN.md FV-8, FV-10.1; record docs/contract-issues/FV0.md): the twelve new
operations answer 501 until step FV3 writes them, the body guard's 64 MiB for library blobs, the new record members and
models (left out of an answer when empty), the upload contracts' additions, and the 3ds Max download unchanged with the
tracer. The old tests are not edited; the operation lists (test_openapi, test_smoke, test_routes) grew on purpose."""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from walkthrough_api import max_fv
from walkthrough_api.bodyguard import LIBRARY_BLOB_MAX, MAX_SEND_MAX, MIB, limit_for
from walkthrough_api.models import (
    FinishSurfaces, Finishes, HeightOverrides, HeightsUpdate, LightSetting, Looks, ModelChoices, Placements, SavedView,
)
from walkthrough_api.models_upload import (
    NEW_LIGHTS, OLD_LIGHTS, BuilderOptions, BuildResultInfo, ConversionReport, PdfPage, SourceSetting,
)
from walkthrough_api.store.base import HeightOverridesFile, SourceRecord

SHA = 'a' * 40
BODIES: dict[str, tuple[str, str, dict]] = {
    'listLibrary': ('GET', '/api/library', {}),
    'putLibraryBlob': ('PUT', f'/api/library/blobs/{SHA}', {'content': b'abc', 'headers': {'content-type': 'application/octet-stream'}}),
    'getLibraryBlob': ('GET', f'/api/library/blobs/{SHA}', {}),
    'createLibraryModel': ('POST', '/api/library/models', {'json': {
        'name': 'Mollie chair', 'kind': 'seat', 'families': ['Mollie'], 'origin': 'insertion', 'size': [600, 780, 600],
        'original': {'sha1': SHA, 'bytes': 10, 'format': 'glb', 'name': 'Chair.glb', 'triangles': 40000},
        'copies': {'piece': {'sha1': SHA, 'bytes': 5, 'triangles': 5000, 'budget': 5000},
                   'close': {'sha1': SHA, 'bytes': 9, 'triangles': 10000, 'budget': 10000}},
        'check': {'piece': {'gapMm': 1.0, 'sizePct': 0.5, 'areaPct': 1.0, 'factor': 1},
                  'close': {'gapMm': 0.5, 'sizePct': 0.2, 'areaPct': 0.5, 'factor': 1}}}}),
    'putLibraryModel': ('PUT', '/api/library/models/m0123456789ab', {'json': {'review': 'ok'}}),
    'deleteLibraryModel': ('DELETE', '/api/library/models/m0123456789ab', {}),
    'createLibraryMaterial': ('POST', '/api/library/materials', {'json': {'name': 'Oak', 'colour': '#a67b5b', 'roughness': 0.6}}),
    'putLibraryMaterial': ('PUT', '/api/library/materials/oak', {'json': {'name': 'Oak', 'colour': '#a67b5b', 'roughness': 0.6}}),
    'deleteLibraryMaterial': ('DELETE', '/api/library/materials/oak', {}),
    'putNameRules': ('PUT', '/api/library/name-rules', {'json': {'rules': [{'words': ['bath'], 'floor': 'grey-tile'}, {'words': []}]}}),
    'getPlacements': ('GET', '/api/projects/bank-sampeng/versions/2/placements', {}),
    'getFinishSurfaces': ('GET', '/api/projects/bank-sampeng/versions/2/finish-surfaces', {}),
}


#: the library's six model operations, written by work order M1a (11 Dec 2026; docs/contract-issues/M1a.md): they no longer
#: answer 501 (the four finishes operations and getFinishSurfaces still did)
BUILT_BY_M1A = {'listLibrary', 'putLibraryBlob', 'getLibraryBlob', 'createLibraryModel', 'putLibraryModel', 'deleteLibraryModel'}
#: the library's four finishes operations, written by work order M3a (14 Dec 2026; docs/contract-issues/M3a.md): they no longer
#: answer 501 either; test_fv_finishes_library.py answers for them (getFinishSurfaces: test_fv_surfaces.py)
BUILT_BY_M3A = {'createLibraryMaterial', 'putLibraryMaterial', 'deleteLibraryMaterial', 'putNameRules'}


def test_the_twelve_new_operations_answer_501_until_fv3(client) -> None:
    from test_openapi import FV_OPERATION_IDS
    assert set(BODIES) == FV_OPERATION_IDS
    for op, (method, url, kw) in BODIES.items():
        if op in BUILT_BY_M1A:                     # built by M1a (11 Dec 2026): test_fv_library.py answers for them
            continue
        if op in BUILT_BY_M3A:                     # built by M3a (14 Dec 2026): test_fv_finishes_library.py answers for them
            continue
        r = client.request(method, url, **kw)
        if op == 'getPlacements':                  # built by M1b (11 Dec 2026): a seeded version has no source/pieces.json
            assert r.status_code == 404 and r.json()['error']['code'] == 'no_placements', (op, r.status_code, r.text)
            continue
        if op == 'getFinishSurfaces':              # built by the main session (14 Dec 2026): a seeded version has no rooms
            assert r.status_code == 404 and r.json()['error']['code'] == 'no_rooms', (op, r.status_code, r.text)
            continue
        assert r.status_code == 501, (op, r.status_code, r.text)
        assert r.json() == {'error': {'code': 'not_implemented', 'message': f'{op} is not implemented yet', 'details': None}}, op


def test_a_malformed_body_or_path_is_still_a_422(client) -> None:
    assert client.put('/api/library/blobs/not-a-sha', content=b'x').status_code == 422
    assert client.get('/api/library/blobs/' + 'A' * 40).status_code == 422                  # lower case hex only
    assert client.post('/api/library/models', json={'name': 'x'}).status_code == 422
    assert client.put('/api/library/models/m0123456789ab', json={'review': 'maybe'}).status_code == 422
    assert client.put('/api/library/name-rules', json={'rules': [{'words': [], 'colour': 'red'}]}).status_code == 422


def test_the_body_guard_takes_64_mib_for_library_blobs_only() -> None:
    assert LIBRARY_BLOB_MAX == 64 * MIB
    assert limit_for('PUT', f'/api/library/blobs/{SHA}') == (64 * MIB, 'body_too_large')
    assert limit_for('PUT', f'/api/library/blobs/{SHA}/') == (64 * MIB, 'body_too_large')
    assert limit_for('GET', f'/api/library/blobs/{SHA}') is None
    assert limit_for('POST', '/api/library/models') == (2 * MIB, 'body_too_large')           # JSON bodies stay at 2 MiB
    assert limit_for('PUT', '/api/library/name-rules') == (2 * MIB, 'body_too_large')
    assert limit_for('POST', '/api/projects/p/versions/1/furniture-max-send') == (MAX_SEND_MAX, 'body_too_large')


def test_a_blob_over_64_mib_is_refused_before_it_is_read(client) -> None:
    r = client.put(f'/api/library/blobs/{SHA}', content=b'x', headers={'content-length': str(64 * MIB + 1)})
    assert r.status_code == 413 and r.json()['error']['code'] == 'body_too_large'


def test_the_records_new_members_are_left_out_of_an_answer_when_empty() -> None:
    empty = json.loads(HeightOverrides(heights={}, revision=0, updated_at=None).model_dump_json())
    assert empty == {'heights': {}, 'pieceEdits': {}, 'revision': 0, 'updatedAt': None}      # exactly the keys of before
    full = HeightOverrides(
        heights={}, revision=3, updated_at='2026-12-10T00:00:00Z',
        model_choices=ModelChoices(pieces={'L1-seat-001': 'box'}, flips={'L1-seat-002': True}),
        looks=Looks(walls='#d0c8b8'), finishes=Finishes(on=True), light=LightSetting(mode='day', north=15.0, hour=9.5),
        light_kind_edits={'downlight': {'z': 100.0}},
        views=[SavedView(id='v1', name='Lobby', mode='walk', floor='L1', floors='all', at=(1.0, 2.0, 1.6), yaw=10.0, pitch=0.0, lens=24.0)])
    d = json.loads(full.model_dump_json())
    assert d['modelChoices'] == {'pieces': {'L1-seat-001': 'box'}, 'flips': {'L1-seat-002': True}}
    assert d['looks'] == {'walls': '#d0c8b8'} and d['finishes'] == {'on': True}
    assert d['light'] == {'mode': 'day', 'north': 15.0, 'hour': 9.5}
    assert d['lightKindEdits'] == {'downlight': {'z': 100.0}}
    assert d['views'] == [{'id': 'v1', 'name': 'Lobby', 'mode': 'walk', 'floor': 'L1', 'floors': 'all', 'at': [1.0, 2.0, 1.6],
                           'yaw': 10.0, 'pitch': 0.0, 'lens': 24.0}]


def test_the_puts_new_members_keep_when_left_out_and_refuse_what_is_not_named() -> None:
    body = HeightsUpdate.model_validate({'heights': {}})
    assert (body.model_choices, body.looks, body.finishes, body.light, body.light_kind_edits, body.views) == (None,) * 6
    ok = HeightsUpdate.model_validate({'heights': {}, 'modelChoices': {'kinds': {'seat': 'm0123456789ab'}}, 'looks': {},
                                       'finishes': {'on': True, 'rooms': [{'floor': 'L1', 'at': [1, 2], 'wallFinish': 'oak'}]},
                                       'light': {'mode': 'night', 'north': 0.0, 'hour': 18.0, 'shadows': True}})
    assert ok.finishes is not None and ok.finishes.rooms is not None and ok.finishes.rooms[0].wall_finish == 'oak'
    for bad in ({'modelChoices': {'flips': {'a': False}}}, {'modelChoices': {'colour': 'x'}}, {'looks': {'roof': '#000000'}},
                {'light': {'mode': 'dusk', 'north': 0.0, 'hour': 6.0}}, {'light': {'mode': 'day', 'north': '5', 'hour': 6.0}},
                {'finishes': {'on': False}}, {'views': [{'id': 'v1'}]}):
        with pytest.raises(ValidationError):
            HeightsUpdate.model_validate({'heights': {}, **bad})


def test_the_version_answers_have_their_formats() -> None:
    p = Placements.model_validate({'format': 'model-placements/1', 'pieces': {'L1-seat-001': {'x': 1.0, 'y': 2.0, 'turn': 90.0, 'flip': 'x'}}})
    assert json.loads(p.model_dump_json())['pieces']['L1-seat-001'] == {'x': 1.0, 'y': 2.0, 'turn': 90.0, 'flip': 'x'}
    s = FinishSurfaces.model_validate({'format': 'finish-surfaces/1', 'rooms': [{
        'id': 'S1', 'floor': 'L1', 'name': 'Lobby', 'at': [1.0, 1.0], 'o': [[0, 0], [4, 0], [4, 3]], 'h': [], 'ceilingZ': None,
        'faces': [{'at': [2.0, 0.003], 'n': [0.0, 1.0], 'a': [0.0, 0.0], 'b': [4.0, 0.0], 'pieces': [[0.0, 4.0, 0.0, 3.0]]}]}]})
    assert json.loads(s.model_dump_json())['rooms'][0]['ceilingZ'] is None


def test_the_upload_contracts_additions() -> None:
    assert OLD_LIGHTS == {'lights': None} and NEW_LIGHTS == {'lights': 'read'}
    s = SourceSetting.model_validate({'sha1': SHA, 'name': 'show.pdf', 'kind': 'pdf', 'units': None, 'unitsConfirmed': False})
    assert 'pdf' not in json.loads(s.model_dump_json())                                      # left out when None
    s = SourceSetting.model_validate({'sha1': SHA, 'name': 'show.pdf', 'kind': 'pdf', 'units': 'mm', 'unitsConfirmed': True,
                                      'pdf': {'pages': [9, 10], 'scale': 100}})
    assert json.loads(s.model_dump_json())['pdf'] == {'pages': [9, 10], 'scale': 100.0}
    base = {'revitWallTypes': 'auto', 'parapets': 'auto', 'objectClosures': True, 'liftShafts': True, 'plinth': 'auto',
            'outlineWalls': 'off', 'offset': 'auto'}
    assert 'lights' not in json.loads(BuilderOptions.model_validate(base).model_dump_json())
    assert json.loads(BuilderOptions.model_validate({**base, 'lights': 'read'}).model_dump_json())['lights'] == 'read'
    with pytest.raises(ValidationError):
        BuilderOptions.model_validate({**base, 'lights': 'all'})
    assert 'lights' in BuildResultInfo.model_fields and 'pdf' in ConversionReport.model_fields
    page = PdfPage.model_validate({'n': 9, 'title': 'LEVEL 1', 'size': [841.9, 595.3], 'paths': 85000, 'layers': 30, 'scaleText': '1:100'})
    assert page.scale_text == '1:100'
    SourceRecord.model_validate({'sha1': SHA, 'name': 'a.pdf', 'bytes': 1, 'kind': 'pdf', 'formatVersion': '1.7',
                                 'uploadedAt': '2026-12-10T00:00:00Z', 'file': 'original.pdf'})


def test_the_overrides_record_takes_the_new_keys_and_a_file_without_them_keeps_its_bytes() -> None:
    old = HeightOverridesFile(heights={'table': 640}, revision=1, updated_at='2026-12-10T00:00:00Z')
    assert list(old.to_json()) == ['format', 'heights', 'revision', 'updatedAt']
    new = HeightOverridesFile(heights={}, model_choices={'kinds': {'seat': 'box'}}, looks={'walls': '#ffffff'}, finishes={'on': True},
                              light={'mode': 'day', 'north': 0, 'hour': 12}, light_kind_edits={'x': {}}, views=[{'id': 'v1'}],
                              revision=2, updated_at='2026-12-10T00:00:00Z')
    assert list(new.to_json()) == ['format', 'heights', 'modelChoices', 'looks', 'finishes', 'light', 'lightKindEdits', 'views',
                                   'revision', 'updatedAt']


def test_max_fv_is_the_identity_and_wants_nothing_without_an_fv_member() -> None:
    script = b'-- a script\r\n(\r\n)\r\n'
    assert max_fv.rewrite(script, {}, {}) is script
    assert max_fv.wants(None) is False
    assert max_fv.wants(HeightOverridesFile(heights={}, revision=1, updated_at='t')) is False
    assert max_fv.wants(HeightOverridesFile(heights={}, looks={'walls': '#ffffff'}, revision=1, updated_at='t')) is True
    assert max_fv.wants(HeightOverridesFile(heights={}, light={'mode': 'day', 'north': 0, 'hour': 12}, revision=1, updated_at='t')) is False


def _put_overrides(data: Path, project: str, version: int, extra: dict) -> None:
    path = data / 'projects' / project / 'versions' / str(version) / 'overrides.json'
    rec = {'format': 'walkthrough-overrides/1', 'heights': {}, **extra, 'revision': 1, 'updatedAt': '2026-12-10T00:00:00Z'}
    path.write_text(json.dumps(rec, indent=2) + '\n', encoding='utf-8')


def test_the_3ds_max_download_is_unchanged_with_the_tracer(client, data_copy: Path) -> None:
    """A version with furniture and one without, each with and without an FV member saved: the same bytes."""
    for project, version in (('bank-sampeng', 2), ('bank-sampeng', 1)):
        url = f'/api/projects/{project}/versions/{version}/downloads/max-script'
        before = client.get(url)
        assert before.status_code == 200
        # the looks reach the script since FV2 (14 Dec 2026, docs/contract-issues/FV2.md): test_fv_max.py answers for them;
        # the members that still leave it unchanged stay here
        _put_overrides(data_copy, project, version, {'modelChoices': {'kinds': {'seat': 'box'}}, 'finishes': {'on': True}})
        after = client.get(url)
        assert after.status_code == 200 and after.content == before.content, (project, version)
        assert after.headers['content-disposition'] == before.headers['content-disposition']
