"""Work order M3a (14 Dec 2026; docs/contract-issues/M3a.md, docs/fv/FV-DESIGN.md FV-3.1, FV-3.8): the company library's finishes
on the server: the ten seeded finishes and seven seeded name rules (listed before any write, saved along with the first write
of any kind), createLibraryMaterial (the key, the trimmed name, every refusal, the texture's checks), putLibraryMaterial,
deleteLibraryMaterial (the name rules lose the key, the texture is swept unless another finish names it), putNameRules (each
refusal, the default row last, one word per word), and If-Match on all four.

The test pictures are made here (a PNG: signature, IHDR with its CRC, an IDAT of compressed rows, IEND; a JPEG: SOI, APP0, a
comment, the SOF, EOI): only their headers are read by the code under test, so nothing else is exact.
"""
from __future__ import annotations

import copy
import json
import re
import struct
import zlib
from pathlib import Path
from typing import Any

import pytest

from test_fv_library import LIB, Lib, blobs_on_disk, err, make_glb, sha1, snapshot
from walkthrough_api.bodyguard import MIB
from walkthrough_api.library import finishes
from walkthrough_api.models import LibraryMaterialBody

MATERIALS = f'{LIB}/materials'
RULES = f'{LIB}/name-rules'
STAMP = re.compile(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ')
OCTET = {'content-type': 'application/octet-stream'}

#: the work order's table, written out (the code's constants are checked against it)
SEEDED = [
    ('white-paint', 'White paint', '#f2f0eb', 0.9), ('warm-white-paint', 'Warm white paint', '#efe6d6', 0.9),
    ('light-concrete', 'Light concrete', '#c9c6bf', 0.85), ('grey-stone', 'Grey stone', '#9a9893', 0.6),
    ('beige-stone', 'Beige stone', '#d8cbb3', 0.6), ('oak', 'Oak', '#b48a5a', 0.55), ('walnut', 'Walnut', '#6b4a33', 0.5),
    ('grey-tile', 'Grey tile', '#a7aaa9', 0.35), ('white-tile', 'White tile', '#eef0ee', 0.3),
    ('grey-carpet', 'Grey carpet', '#85878a', 1.0),
]
SEEDED_RULES = [
    (['bath', 'toilet', 'wc', 'shower'], 'grey-tile', 'white-tile', 'white-paint'),
    (['kitchen', 'pantry'], 'grey-stone', 'white-tile', 'white-paint'),
    (['bed', 'bedroom'], 'oak', 'warm-white-paint', 'white-paint'),
    (['living', 'lounge', 'lobby', 'reception'], 'beige-stone', 'warm-white-paint', 'white-paint'),
    (['corridor', 'hall', 'lift'], 'grey-stone', 'white-paint', 'white-paint'),
    (['office', 'meeting', 'work'], 'grey-carpet', 'white-paint', 'white-paint'),
    ([], 'light-concrete', 'white-paint', 'white-paint'),
]


# ---------------------------------------------------------------------------------------------------- test pictures
def png(width: int = 64, height: int = 64, *, seed: int = 0, pad_to: int | None = None) -> bytes:
    """A PNG: the signature, IHDR (with its CRC), an IDAT of (at most two) compressed rows, IEND; `pad_to`: trailing zeros."""
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

    rows = b''.join(b'\x00' + bytes([(7 * r + seed) % 256]) * (3 * width) for r in range(min(height, 2)))
    data = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))
    return data + b'\0' * (pad_to - len(data)) if pad_to is not None else data


def jpeg(width: int = 64, height: int = 64, *, sof: int | None = 0xC0, seed: int = 0, tables: bool = False,
         pad_to: int | None = None) -> bytes:
    """A JPEG: SOI, APP0 (JFIF), a comment, optionally a DQT of its own, the SOF marker `sof` (None: left out), EOI."""
    app0 = b'\xff\xe0' + struct.pack('>H', 16) + b'JFIF\0' + bytes([1, 1, 0, 0, 1, 0, 1, 0, 0])
    text = f'seed {seed}'.encode()
    comment = b'\xff\xfe' + struct.pack('>H', 2 + len(text)) + text
    dqt = b'\xff\xdb' + struct.pack('>H', 67) + b'\0' + bytes(range(64)) if tables else b''
    frame = (bytes([0xFF, sof]) + struct.pack('>HBHH', 17, 8, height, width) + bytes([3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])
             if sof is not None else b'')
    data = b'\xff\xd8' + app0 + comment + dqt + frame + b'\xff\xd9'
    return data + b'\0' * (pad_to - len(data)) if pad_to is not None else data


def put_blob(client, data: bytes) -> str:
    sha = sha1(data)
    r = client.put(f'{LIB}/blobs/{sha}', content=data, headers=OCTET)
    assert r.status_code == 200, r.text
    return sha


def texture(client, data: bytes, media: str = 'image/png', *, width: float = 0.6, height: float = 0.6, put: bool = True,
            **over: Any) -> dict:
    """A body's texture member; the file is put first (put=False: it never is)."""
    sha = put_blob(client, data) if put else sha1(data)
    return {'sha1': sha, 'bytes': len(data), 'mediaType': media, 'width': width, 'height': height, **over}


def body(**over: Any) -> dict:
    return {'name': 'Marble', 'colour': '#d9d4cc', 'roughness': 0.4, **over}


def create(client, over: dict | None = None, **headers: str):
    return client.post(MATERIALS, json=body(**(over or {})), headers=headers)


def listed(client) -> dict:
    r = client.get(LIB)
    assert r.status_code == 200, r.text
    return r.json()


def problems_of(r) -> list[str]:
    e = err(r, 422, 'invalid_library_entry')
    assert e['details']['count'] == len(e['details']['problems']) <= 20
    return e['details']['problems']


def index_of(data: Path) -> dict:
    return json.loads((data / 'library' / 'index.json').read_text(encoding='utf-8'))


def rows(rules: list[dict]) -> list[tuple]:
    return [(r['words'], r.get('floor'), r.get('walls'), r.get('ceiling')) for r in rules]


# ---------------------------------------------------------------------------------------------------- the seeded defaults
def test_the_seeded_finishes_and_rules_are_listed_with_no_file_and_a_read_writes_nothing(client, data_copy: Path) -> None:
    before = snapshot(data_copy)
    d = listed(client)
    assert d['revision'] == 0 and d['updatedAt'] is None and d['models'] == []
    assert [(m['key'], m['name'], m['colour'], m['roughness']) for m in d['materials']] == SEEDED
    assert all(m['added'] == m['updated'] == '2026-12-14T00:00:00Z' and 'texture' not in m for m in d['materials'])
    assert all(list(m) == ['key', 'name', 'colour', 'roughness', 'added', 'updated'] for m in d['materials'])
    assert rows(d['nameRules']) == SEEDED_RULES and d['nameRules'][-1]['words'] == []
    assert listed(client) == d
    assert not (data_copy / 'library').exists() and snapshot(data_copy) == before
    # the constants are the table, every key is a MaterialKey, and the seeded rules pass the rules' own check
    keys = [m['key'] for m in d['materials']]
    assert [(m['key'], m['name'], m['colour'], m['roughness']) for m in finishes.SEEDED_MATERIALS] == SEEDED
    assert all(re.fullmatch(r'[a-z0-9][a-z0-9-]{0,39}', k) for k in keys) and len(set(keys)) == 10
    assert finishes.rules_problems(finishes.SEEDED_NAME_RULES, keys) == []
    assert all(re.fullmatch(r'#[0-9a-f]{6}', m['colour']) and 0 <= m['roughness'] <= 1 for m in d['materials'])


@pytest.mark.parametrize('first', ['model', 'finish', 'rules', 'delete'])
def test_the_first_write_of_any_kind_saves_the_seeded_defaults_along(client, data_copy: Path, first: str) -> None:
    d0 = listed(client)
    if first == 'model':
        lib = Lib(client, {})
        r = lib.create(lib.body(original=make_glb(triangles=30), piece=make_glb(triangles=12), close=make_glb(triangles=24)))
        assert r.status_code == 201, r.text
    elif first == 'finish':
        assert create(client).status_code == 201
    elif first == 'rules':
        assert client.put(RULES, json={'rules': [{'words': ['bath'], 'floor': 'oak'}, {'words': []}]}).status_code == 200
    else:
        assert client.delete(f'{MATERIALS}/walnut').status_code == 200
    saved = index_of(data_copy)
    assert saved['revision'] == 1 and listed(client)['revision'] == 1
    if first == 'finish':
        assert saved['materials'][:10] == d0['materials'] and [m['key'] for m in saved['materials']][10:] == ['marble']
    elif first == 'delete':
        assert saved['materials'] == [m for m in d0['materials'] if m['key'] != 'walnut']
    else:
        assert saved['materials'] == d0['materials']
    if first == 'rules':
        assert saved['nameRules'] == [{'words': ['bath'], 'floor': 'oak'}, {'words': []}]
    else:
        assert saved['nameRules'] == d0['nameRules']
    assert (saved['models'] != []) == (first == 'model')


def test_the_seeded_constants_are_never_changed_by_a_write(client) -> None:
    before = (copy.deepcopy(finishes.SEEDED_MATERIALS), copy.deepcopy(finishes.SEEDED_NAME_RULES))
    assert client.delete(f'{MATERIALS}/oak').status_code == 200                       # also takes oak out of the bedroom rule
    assert client.put(f'{MATERIALS}/grey-tile', json=body(name='Slate', colour='#444444')).status_code == 200
    assert (finishes.SEEDED_MATERIALS, finishes.SEEDED_NAME_RULES) == before
    assert [m['name'] for m in listed(client)['materials']][:8] == [
        'White paint', 'Warm white paint', 'Light concrete', 'Grey stone', 'Beige stone', 'Walnut', 'Slate', 'White tile']


# ---------------------------------------------------------------------------------------------------- createLibraryMaterial
def test_a_good_create_makes_the_finish_and_lists_it(client, data_copy: Path) -> None:
    r = create(client, {'name': '  Marble  '}, **{'If-Match': '"0"'})
    assert r.status_code == 201, r.text
    a = r.json()
    assert set(a) == {'revision', 'material'} and a['revision'] == 1
    m = a['material']
    assert list(m) == ['key', 'name', 'colour', 'roughness', 'added', 'updated']                  # no texture member when none
    assert (m['key'], m['name'], m['colour'], m['roughness']) == ('marble', 'Marble', '#d9d4cc', 0.4)
    assert STAMP.fullmatch(m['added']) and m['updated'] == m['added'] and m['added'] > '2026-12-14T00:00:00Z'
    d = listed(client)
    assert d['revision'] == 1 and d['updatedAt'] is not None and d['materials'][-1] == m and len(d['materials']) == 11
    assert index_of(data_copy)['materials'][-1] == m
    assert rows(d['nameRules']) == SEEDED_RULES                                             # the rules are as they were


@pytest.mark.parametrize('name,stored,key', [
    ('Warm Oak!!', 'Warm Oak!!', 'warm-oak'),
    ('  Café  Noir ', 'Café  Noir', 'caf-noir'),
    ('A-b_c d', 'A-b_c d', 'a-b-c-d'),
    ('日本', '日本', 'finish-44da6bbc'),                                                       # no ASCII slug: FVR R1-4's key (sha1 of the name)
    ('!!!', '!!!', 'finish-9a7b006d'),                                                       # (was 'finish' for both before FVR)
    ('Oak', 'Oak', 'oak-2'),                                                              # the seeded oak holds 'oak'
    ('x' * 60, 'x' * 60, 'x' * 36),
    ('x' * 35 + '-' + 'y' * 10, 'x' * 35 + '-' + 'y' * 10, 'x' * 35),                        # cut to 36, then trimmed of '-'
])
def test_the_key_is_the_slug_of_the_name(client, name: str, stored: str, key: str) -> None:
    m = create(client, {'name': name}).json()['material']
    assert m['name'] == stored and m['key'] == key
    assert re.fullmatch(r'[a-z0-9][a-z0-9-]{0,39}', m['key'])
    assert client.put(f'{MATERIALS}/{key}', json=body(name='Again')).status_code == 200        # the key works in a path


def test_a_name_that_is_taken_gets_a_number(client) -> None:
    keys = [create(client, {'name': n}).json()['material']['key'] for n in ('Marble', 'marble', 'MARBLE ', 'Marble!')]
    assert keys == ['marble', 'marble-2', 'marble-3', 'marble-4']
    assert client.delete(f'{MATERIALS}/marble-2').status_code == 200
    assert create(client, {'name': 'marble'}).json()['material']['key'] == 'marble-2'          # the first free number
    d = listed(client)
    assert len({m['key'] for m in d['materials']}) == len(d['materials']) == 14
    # the keys the code makes stay inside MaterialKey for any number of repeats of a long name
    taken = {'a' * 36} | {f'{"a" * 36}-{i}' for i in range(2, 1000)}
    key = finishes.material_key('a' * 80, taken)
    assert key == 'a' * 35 + '-1000' and len(key) == 40 and re.fullmatch(r'[a-z0-9][a-z0-9-]{0,39}', key)
    assert finishes.material_key('Oak', []) == 'oak' and finishes.material_key('Oak', ['oak', 'oak-2']) == 'oak-3'


@pytest.mark.parametrize('over,fragment', [
    ({'name': ''}, 'name must be 1 to 60'),
    ({'name': '   '}, 'name must be 1 to 60'),
    ({'name': 'x' * 61}, 'name must be 1 to 60'),
    ({'name': 'a\x07b'}, 'control character'),
    ({'colour': 'red'}, 'colour must be #rrggbb in lower-case hex'),
    ({'colour': '#F2F0EB'}, 'colour must be #rrggbb in lower-case hex'),
    ({'colour': '#fff'}, 'colour must be #rrggbb in lower-case hex'),
    ({'colour': '#12345g'}, 'colour must be #rrggbb in lower-case hex'),
    ({'colour': '#f2f0eb '}, 'colour must be #rrggbb in lower-case hex'),
    ({'colour': '#f2f0eb\n'}, 'colour must be #rrggbb in lower-case hex'),
    ({'colour': ''}, 'colour must be #rrggbb in lower-case hex'),
    ({'colour': '#ff2bd6'}, 'is the selection colour'),
    ({'roughness': 1.01}, 'roughness must be a number from 0 to 1'),
    ({'roughness': -0.01}, 'roughness must be a number from 0 to 1'),
])
def test_create_and_put_refuse_each_field_that_breaks_a_rule_with_one_sentence(client, data_copy: Path, over: dict, fragment: str) -> None:
    found = problems_of(create(client, over))
    assert len(found) == 1 and fragment in found[0]
    assert problems_of(client.put(f'{MATERIALS}/oak', json=body(**over))) == found                # put: the same checks
    assert not (data_copy / 'library').exists()                                                   # refused: nothing saved


def test_the_limits_themselves_are_taken(client) -> None:
    for i, over in enumerate(({'name': 'n' * 60}, {'roughness': 0.0}, {'roughness': 1.0}, {'colour': '#000000'},
                              {'colour': '#ffffff'}, {'colour': '#ff2bd7'})):
        r = create(client, {'name': f'limit {i}', **over})
        assert r.status_code == 201, (over, r.text)


def test_every_problem_is_collected(client) -> None:
    found = problems_of(create(client, {'name': '', 'colour': '#FF2BD6', 'roughness': 5.0}))
    assert len(found) == 3 and 'name must be' in found[0] and 'colour must be' in found[1] and 'roughness' in found[2]
    tex = texture(client, png(seed=1), 'image/jpeg', width=0.0)
    found = problems_of(create(client, {'name': '', 'texture': tex}))
    assert len(found) == 3 and 'name must be' in found[0] and 'says image/jpeg' in found[1] and 'real width' in found[2]
    # the helper that the route calls, on a value the JSON of a request cannot carry
    nan = LibraryMaterialBody(name='x', colour='#aaaaaa', roughness=float('nan'))
    assert len(finishes.material_problems(nan, None)) == 1


# ---------------------------------------------------------------------------------------------------- the texture's checks
def refused_texture(client, tex: dict) -> list[str]:
    return problems_of(create(client, {'texture': tex}))


def test_a_texture_whose_file_is_not_stored_or_whose_sha1_is_not_a_sha1_is_refused(client, data_copy: Path) -> None:
    gone = texture(client, png(seed=1), put=False)
    assert refused_texture(client, gone) == ["the texture's file is not stored: put it with putLibraryBlob first"]
    assert refused_texture(client, {**gone, 'sha1': 'XYZ'}) == ["the texture's sha1 is not 40 lower-case hex characters"]
    assert refused_texture(client, {**gone, 'sha1': gone['sha1'].upper()}) == ["the texture's sha1 is not 40 lower-case hex characters"]
    assert not (data_copy / 'library').exists()


def test_a_texture_is_a_jpeg_or_png_by_its_bytes_and_as_it_says(client) -> None:
    pic = png(seed=2)
    assert refused_texture(client, texture(client, pic, 'image/jpeg')) == ['the texture says image/jpeg but its bytes are image/png']
    assert refused_texture(client, texture(client, jpeg(seed=2), 'image/png')) == ['the texture says image/png but its bytes are image/jpeg']
    sentence = "the texture's file is neither a JPEG nor a PNG picture (by its first bytes)"
    for not_a_picture in (b'GIF89a' + bytes(40), b'RIFF\x24\x00\x00\x00WEBPVP8 ', b'<svg xmlns="http://www.w3.org/2000/svg"/>', make_glb(),
                          b'\x89PNG\r\n\x1a'):
        assert refused_texture(client, texture(client, not_a_picture)) == [sentence], not_a_picture[:12]


def test_a_texture_says_its_own_size_in_bytes(client) -> None:
    pic = png(seed=3)
    found = refused_texture(client, texture(client, pic, bytes=len(pic) + 1))
    assert found == [f'the texture says {len(pic) + 1} bytes but the stored file has {len(pic)}']
    assert refused_texture(client, texture(client, jpeg(seed=3), 'image/jpeg', bytes=0))[0].startswith('the texture says 0 bytes')


def test_a_texture_is_at_most_2_mib_and_the_limit_itself_is_taken(client) -> None:
    assert 2 * MIB == 2_097_152
    big = png(8, 8, seed=4, pad_to=2 * MIB + 1)
    found = refused_texture(client, texture(client, big))
    assert found == ["the texture's file has 2,097,153 bytes: at most 2 MiB (2,097,152 bytes) are allowed"]
    exact = png(8, 8, seed=5, pad_to=2 * MIB)
    r = create(client, {'texture': texture(client, exact)})
    assert r.status_code == 201, r.text
    assert refused_texture(client, texture(client, jpeg(8, 8, seed=4, pad_to=2 * MIB + 1), 'image/jpeg')) == found


def test_a_texture_is_at_most_1024_px_on_its_long_side_read_from_the_header(client) -> None:
    for pic, media, w, h in ((png(1025, 8, seed=6), 'image/png', 1025, 8), (png(8, 1025, seed=6), 'image/png', 8, 1025),
                             (jpeg(2000, 100, seed=6), 'image/jpeg', 2000, 100), (jpeg(100, 1025, sof=0xC2, seed=6), 'image/jpeg', 100, 1025),
                             (jpeg(1030, 1030, sof=0xC1, seed=6, tables=True), 'image/jpeg', 1030, 1030)):
        assert refused_texture(client, texture(client, pic, media)) == [
            f'the texture is {w} x {h} px: at most 1,024 px on the long side are allowed'], (media, w, h)
    for i, (pic, media) in enumerate(((png(1024, 1024, seed=7), 'image/png'), (png(1, 1024, seed=7), 'image/png'),
                                      (jpeg(1024, 1, seed=7), 'image/jpeg'), (jpeg(1024, 1024, sof=0xC2, seed=7), 'image/jpeg'))):
        r = create(client, {'name': f'edge {i}', 'texture': texture(client, pic, media)})
        assert r.status_code == 201, (media, r.text)


def test_a_header_that_cannot_be_read_is_a_problem(client) -> None:
    whole = png(64, 64, seed=8)
    bad_png = (whole[:20], whole.replace(b'IHDR', b'IHDX', 1), png(0, 64, seed=8), png(64, 0, seed=8))
    for pic in bad_png:
        assert refused_texture(client, texture(client, pic)) == ["the texture's pixel size cannot be read from its PNG header"], pic[:24]
    plain = jpeg(64, 64, seed=8)
    cut = plain[:plain.index(b'\xff\xc0') + 6]                                                  # ends inside the SOF segment
    bad_jpeg = (jpeg(sof=None, seed=8), jpeg(sof=0xC3, seed=8), cut, jpeg(0, 64, seed=8), jpeg(64, 0, seed=8), plain[:3] + b'\x00' * 20)
    for pic in bad_jpeg:
        assert refused_texture(client, texture(client, pic, 'image/jpeg')) == [
            "the texture's pixel size cannot be read from its JPEG header"], pic[:24]


def test_a_textures_real_size_is_0_01_to_100_metres(client) -> None:
    pic = png(seed=9)
    assert refused_texture(client, texture(client, pic, width=0.0)) == ["the texture's real width must be between 0.01 and 100 metres"]
    assert refused_texture(client, texture(client, pic, height=0.009)) == ["the texture's real height must be between 0.01 and 100 metres"]
    assert refused_texture(client, texture(client, pic, width=100.01)) == ["the texture's real width must be between 0.01 and 100 metres"]
    assert len(refused_texture(client, texture(client, pic, width=-1.0, height=200.0))) == 2
    assert create(client, {'texture': texture(client, pic, width=0.01, height=100.0)}).status_code == 201


def test_a_texture_that_passes_is_stored_with_the_finish_and_served_with_its_media_type(client, data_copy: Path) -> None:
    pic, photo = png(64, 32, seed=10), jpeg(300, 200, seed=10, tables=True)
    a = create(client, {'name': 'Plaster', 'texture': texture(client, pic, width=1.2, height=0.6)})
    b = create(client, {'name': 'Parquet', 'texture': texture(client, photo, 'image/jpeg', width=2.0, height=1.0)})
    assert a.status_code == b.status_code == 201, (a.text, b.text)
    ta, tb = a.json()['material']['texture'], b.json()['material']['texture']
    assert ta == {'sha1': sha1(pic), 'bytes': len(pic), 'mediaType': 'image/png', 'width': 1.2, 'height': 0.6}
    assert tb == {'sha1': sha1(photo), 'bytes': len(photo), 'mediaType': 'image/jpeg', 'width': 2.0, 'height': 1.0}
    assert list(index_of(data_copy)['materials'][-1]) == ['key', 'name', 'colour', 'roughness', 'texture', 'added', 'updated']
    assert blobs_on_disk(data_copy) == {sha1(pic), sha1(photo)}
    for data, media, tex in ((pic, 'image/png', ta), (photo, 'image/jpeg', tb)):
        r = client.get(f'{LIB}/blobs/{tex["sha1"]}')
        assert r.status_code == 200 and r.content == data and r.headers['content-type'] == media
        assert r.headers['cache-control'] == 'private, max-age=31536000, immutable' and r.headers['etag'] == f'"{tex["sha1"]}"'
        assert client.get(f'{LIB}/blobs/{tex["sha1"]}', headers={'If-None-Match': f'"{tex["sha1"]}"'}).status_code == 304
    # a picture put but named by no finish is not served
    loose = put_blob(client, png(seed=99))
    err(client.get(f'{LIB}/blobs/{loose}'), 404, 'blob_not_found')
    assert loose in blobs_on_disk(data_copy)


def test_a_texture_swept_between_the_check_and_the_save_is_a_422_and_never_a_dangling_finish(client, data_copy: Path) -> None:
    tex = texture(client, png(seed=11))
    store = client.app.state.store
    real = store.write_library

    def sweeping(models, materials, name_rules, if_revision=None):
        (data_copy / 'library' / 'blobs' / tex['sha1']).unlink()                                # a delete's sweep came first
        return real(models, materials, name_rules, if_revision=if_revision)

    store.write_library = sweeping                                                             # type: ignore[method-assign]
    found = problems_of(create(client, {'texture': tex}))
    assert 'is not stored' in found[0] and tex['sha1'][:12] in found[0]
    assert not (data_copy / 'library' / 'index.json').exists()


# ---------------------------------------------------------------------------------------------------- putLibraryMaterial
def test_put_replaces_the_whole_finish_and_keeps_its_key_and_added(client, data_copy: Path) -> None:
    first = create(client).json()['material']
    url = f'{MATERIALS}/{first["key"]}'
    tex = texture(client, png(seed=12), width=0.5, height=0.5)
    r = client.put(url, json={'name': '  Travertine ', 'colour': '#e0d6c2', 'roughness': 0.7, 'texture': tex}, headers={'If-Match': '"1"'})
    assert r.status_code == 200, r.text
    a = r.json()
    m = a['material']
    assert a['revision'] == 2 and set(a) == {'revision', 'material'}
    assert (m['key'], m['name'], m['colour'], m['roughness'], m['texture']) == ('marble', 'Travertine', '#e0d6c2', 0.7, tex)
    assert m['added'] == first['added'] and STAMP.fullmatch(m['updated']) and m['updated'] >= first['updated']
    assert listed(client)['materials'][-1] == m and len(listed(client)['materials']) == 11
    assert list(index_of(data_copy)['materials'][-1]) == ['key', 'name', 'colour', 'roughness', 'texture', 'added', 'updated']
    # a texture left out is none: the member goes, and the picture is swept (nothing names it)
    plain = client.put(url, json=body(name='Marble again')).json()
    assert plain['revision'] == 3 and 'texture' not in plain['material'] and plain['material']['added'] == first['added']
    assert blobs_on_disk(data_copy) == set()
    err(client.get(f'{LIB}/blobs/{tex["sha1"]}'), 404, 'blob_not_found')
    # no If-Match: the last write wins; the same body is still a save
    assert client.put(url, json=body(name='Marble again')).json()['revision'] == 4


def test_put_swaps_a_texture_and_sweeps_only_the_one_nothing_names_any_more(client, data_copy: Path) -> None:
    one, two = texture(client, png(seed=13)), texture(client, jpeg(seed=13), 'image/jpeg')
    key = create(client, {'texture': one}).json()['material']['key']
    other = create(client, {'name': 'Other', 'texture': one}).json()['material']['key']          # shares the first picture
    assert blobs_on_disk(data_copy) == {one['sha1'], two['sha1']}                                # the second is put, named by none yet
    assert client.put(f'{MATERIALS}/{key}', json=body(texture=two)).status_code == 200
    assert blobs_on_disk(data_copy) == {one['sha1'], two['sha1']}                                # 'Other' still names the first
    assert client.get(f'{LIB}/blobs/{one["sha1"]}').status_code == 200
    assert client.put(f'{MATERIALS}/{other}', json=body(texture=two)).status_code == 200
    assert blobs_on_disk(data_copy) == {two['sha1']}
    err(client.get(f'{LIB}/blobs/{one["sha1"]}'), 404, 'blob_not_found')


def test_put_refuses_an_unknown_finish_and_checks_the_body_first(client, data_copy: Path) -> None:
    err(client.put(f'{MATERIALS}/nope', json=body()), 404, 'material_not_found')
    assert 'nope' in err(client.put(f'{MATERIALS}/nope', json=body()), 404, 'material_not_found')['message']
    assert problems_of(client.put(f'{MATERIALS}/nope', json=body(name=''))) and not (data_copy / 'library').exists()   # 422 before 404
    assert client.put(f'{MATERIALS}/Not-A-Key', json=body()).status_code == 422                  # FastAPI's own, the path pattern
    assert client.put(f'{MATERIALS}/oak', json={'name': 'x'}).status_code == 422                 # the whole finish is the body


# ---------------------------------------------------------------------------------------------------- deleteLibraryMaterial
def test_delete_removes_the_finish_and_every_name_rule_loses_the_key(client, data_copy: Path) -> None:
    err(client.delete(f'{MATERIALS}/nope'), 404, 'material_not_found')
    assert not (data_copy / 'library').exists()                                                  # a refusal saves nothing
    r = client.delete(f'{MATERIALS}/grey-stone', headers={'If-Match': '"0"'})
    assert r.status_code == 200 and r.json() == {'revision': 1}
    d = listed(client)
    assert [m['key'] for m in d['materials']] == [k for k, *_ in SEEDED if k != 'grey-stone']
    assert len(d['nameRules']) == 7 and d['nameRules'][-1]['words'] == []                       # the rules stay, one member less
    want = [(w, None if f == 'grey-stone' else f, wl, c) for w, f, wl, c in SEEDED_RULES]
    assert rows(d['nameRules']) == want
    assert 'floor' not in d['nameRules'][1] and 'floor' not in d['nameRules'][4]                # kitchen and corridor: member gone
    assert index_of(data_copy)['nameRules'] == d['nameRules']
    err(client.delete(f'{MATERIALS}/grey-stone'), 404, 'material_not_found')
    # white-paint is the ceiling of all seven rules and the walls of three: every one of those members goes
    assert client.delete(f'{MATERIALS}/white-paint').json() == {'revision': 2}                   # no If-Match: taken as it is
    d = listed(client)
    assert all('ceiling' not in rule for rule in d['nameRules']) and d['nameRules'][4].get('walls') is None
    assert [r['words'] for r in d['nameRules']] == [w for w, *_ in SEEDED_RULES]


def test_delete_sweeps_a_texture_no_finish_names_and_keeps_one_another_finish_still_names(client, data_copy: Path) -> None:
    shared, alone = texture(client, png(seed=14)), texture(client, jpeg(seed=14), 'image/jpeg')
    a = create(client, {'name': 'A', 'texture': shared}).json()['material']['key']
    b = create(client, {'name': 'B', 'texture': shared}).json()['material']['key']
    c = create(client, {'name': 'C', 'texture': alone}).json()['material']['key']
    assert blobs_on_disk(data_copy) == {shared['sha1'], alone['sha1']}
    assert client.delete(f'{MATERIALS}/{c}').status_code == 200
    assert blobs_on_disk(data_copy) == {shared['sha1']}                                          # C's own picture goes
    assert client.delete(f'{MATERIALS}/{a}').status_code == 200
    assert blobs_on_disk(data_copy) == {shared['sha1']} and client.get(f'{LIB}/blobs/{shared["sha1"]}').status_code == 200
    assert client.delete(f'{MATERIALS}/{b}').status_code == 200
    assert blobs_on_disk(data_copy) == set()
    err(client.get(f'{LIB}/blobs/{shared["sha1"]}'), 404, 'blob_not_found')


def test_finishes_and_models_do_not_disturb_each_other(client, data_copy: Path) -> None:
    lib = Lib(client, {})
    m = lib.create(lib.body(original=make_glb(triangles=30), piece=make_glb(triangles=12), close=make_glb(triangles=24))).json()['model']
    tex = texture(client, png(seed=15))
    key = create(client, {'texture': tex}).json()['material']['key']
    assert client.put(RULES, json={'rules': [{'words': ['a'], 'floor': key}, {'words': []}]}).status_code == 200
    assert [x['key'] for x in listed(client)['models']] == [m['key']]
    assert client.delete(f'{LIB}/models/{m["key"]}').status_code == 200                         # a model's files go, the texture stays
    assert blobs_on_disk(data_copy) == {tex['sha1']}
    assert client.delete(f'{MATERIALS}/{key}').status_code == 200
    d = listed(client)
    assert d['models'] == [] and d['nameRules'] == [{'words': ['a']}, {'words': []}] and len(d['materials']) == 10
    assert blobs_on_disk(data_copy) == set()


# ---------------------------------------------------------------------------------------------------- putNameRules
def with_default(*rules: dict) -> dict:
    return {'rules': [*rules, {'words': []}]}


def test_put_name_rules_saves_the_rows_as_sent_with_the_words_trimmed(client, data_copy: Path) -> None:
    sent = {'rules': [{'words': [' bath ', 'wc2', 'ห้องน้ำ', 'café', 'École', '24'], 'floor': 'oak', 'walls': 'white-paint'},
                      {'words': ['x'], 'ceiling': 'grey-tile'}, {'words': ['y']}, {'words': [], 'ceiling': 'white-paint'}]}
    r = client.put(RULES, json=sent, headers={'If-Match': '"0"'})
    assert r.status_code == 200 and r.json() == {'revision': 1}
    want = [{'words': ['bath', 'wc2', 'ห้องน้ำ', 'café', 'École', '24'], 'floor': 'oak', 'walls': 'white-paint'},
            {'words': ['x'], 'ceiling': 'grey-tile'}, {'words': ['y']}, {'words': [], 'ceiling': 'white-paint'}]
    d = listed(client)
    assert d['nameRules'] == want and index_of(data_copy)['nameRules'] == want and d['revision'] == 1
    assert list(index_of(data_copy)['nameRules'][0]) == ['words', 'floor', 'walls']                # members absent when absent
    assert len(d['materials']) == 10                                                                # the finishes are untouched
    assert client.put(RULES, json={'rules': [{'words': []}]}).json() == {'revision': 2}           # the default alone, no finishes
    assert listed(client)['nameRules'] == [{'words': []}]


def test_put_name_rules_takes_a_new_finish_and_refuses_one_that_was_deleted(client) -> None:
    key = create(client, {'name': 'Terrazzo'}).json()['material']['key']
    assert client.put(RULES, json=with_default({'words': ['a'], 'floor': key})).status_code == 200
    assert client.delete(f'{MATERIALS}/{key}').status_code == 200
    assert listed(client)['nameRules'] == [{'words': ['a']}, {'words': []}]
    found = problems_of(client.put(RULES, json=with_default({'words': ['a'], 'floor': key})))
    assert found == [f"rule 0: the floor finish '{key}' is not a finish of the library"]


@pytest.mark.parametrize('rules,expected', [
    ([], ['the rules need a last rule with no words, the default: the list is empty']),
    ([{'words': ['a']}], ['the last rule (rule 0) must have no words: it is the default']),
    ([{'words': []}, {'words': []}],
     ['rule 0 has no words but is not the last rule: only the last rule, the default, has none']),
    ([{'words': []}, {'words': ['a']}],
     ['rule 0 has no words but is not the last rule: only the last rule, the default, has none',
      'the last rule (rule 1) must have no words: it is the default']),
    ([{'words': [f'w{i}']} for i in range(30)] + [{'words': []}], ['there can be at most 30 rules (there are 31)']),
    ([{'words': [f'w{i}' for i in range(21)]}, {'words': []}], ['rule 0 has 21 words: at most 20 are allowed']),
    ([{'words': ['a', 'a']}, {'words': []}], ["rule 0: the word 'a' is there twice"]),
    ([{'words': ['a']}, {'words': ['b', ' b ']}, {'words': []}], ["rule 1: the word 'b' is there twice"]),
    ([{'words': ['a'], 'floor': 'marble', 'walls': 'oak', 'ceiling': 'x'}, {'words': ['b'], 'walls': 'nope'}, {'words': []}],
     ["rule 0: the floor finish 'marble' is not a finish of the library", "rule 0: the ceiling finish 'x' is not a finish of the library",
      "rule 1: the walls finish 'nope' is not a finish of the library"]),
    ([{'words': ['a', 'b c']}, {'words': ['', ' ', 'z' * 41]}, {'words': []}],
     ["rule 0: the word 'b c' must be ONE word of only a-z, 0-9 and letters outside ASCII (no space, capital letter or other ASCII character)",
      "rule 1: a word must be 1 to 40 characters (the word '' has 0)", "rule 1: a word must be 1 to 40 characters (the word '' has 0)",
      f"rule 1: a word must be 1 to 40 characters (the word {'z' * 30!r} has 41)"]),
])
def test_put_name_rules_refuses_each_fault_with_the_sentences_in_order(client, data_copy: Path, rules: list, expected: list) -> None:
    assert problems_of(client.put(RULES, json={'rules': rules})) == expected
    assert not (data_copy / 'library').exists()                                                   # refused: nothing saved


@pytest.mark.parametrize('word', ['Bath', 'BATH', 'bath room', 'bath-room', 'bath_room', 'bath/wc', 'bath.', 'bath,wc', "bath's", 'w\tc',
                                  'b\x00', 'b\x7f', '(bath)', 'bath\nroom', 'bath+'])
def test_a_word_is_one_word_of_a_to_z_digits_and_letters_outside_ascii(client, data_copy: Path, word: str) -> None:
    found = problems_of(client.put(RULES, json=with_default({'words': ['ok']}, {'words': ['fine', word]})))
    assert len(found) == 1 and found[0].startswith(f"rule 1: the word {word.strip()[:30]!r} must be ONE word of only a-z, 0-9"), found
    assert not (data_copy / 'library').exists()


def test_the_limits_of_the_rules_are_taken(client) -> None:
    thirty = [{'words': [f'w{i}'], 'floor': 'oak'} for i in range(29)] + [{'words': []}]
    assert client.put(RULES, json={'rules': thirty}).status_code == 200
    twenty = {'words': [f'w{i}' for i in range(20)]}
    forty = {'words': ['a' * 40]}
    assert client.put(RULES, json=with_default(twenty, forty)).status_code == 200
    assert [len(r['words']) for r in listed(client)['nameRules']] == [20, 1, 0]
    mixed = {'words': ['wc2', '24', 'a1b2', 'ห้องน้ำ', 'café', 'École', 'ß']}                        # letters outside ASCII, any case
    assert client.put(RULES, json=with_default(mixed)).status_code == 200


def test_put_name_rules_collects_all_its_problems(client) -> None:
    found = problems_of(client.put(RULES, json={'rules': [{'words': ['A'], 'floor': 'x'}, {'words': []}, {'words': ['b']}]}))
    assert len(found) == 4 and found[0].startswith("rule 0: the word 'A'") and found[1].startswith("rule 0: the floor finish 'x'")
    assert found[2].startswith('rule 1 has no words') and found[3].startswith('the last rule (rule 2)')
    # the helper's own contract: the input is never changed, and a trimmed copy comes back
    original = [{'words': [' a '], 'floor': 'oak'}]
    snapshot_before = copy.deepcopy(original)
    assert finishes.trimmed_rules(original) == [{'words': ['a'], 'floor': 'oak'}] and original == snapshot_before
    assert finishes.without_material(original, 'oak') == [{'words': [' a ']}] and original == snapshot_before


# ---------------------------------------------------------------------------------------------------- If-Match, revisions
def test_each_of_the_four_takes_if_match_and_a_stale_one_is_a_412_before_anything_else(client, data_copy: Path) -> None:
    stale = {'If-Match': '"4"'}
    cases = (client.post(MATERIALS, json=body(name=''), headers=stale),                           # not the 422 of its name
             client.put(f'{MATERIALS}/oak', json=body(name=''), headers=stale),
             client.put(f'{MATERIALS}/nope', json=body(), headers=stale),                         # not the 404
             client.delete(f'{MATERIALS}/nope', headers=stale),
             client.put(RULES, json={'rules': []}, headers=stale))                                # not the 422 of its list
    for r in cases:
        assert err(r, 412, 'revision_conflict')['details'] == {'revision': 0}
    err(client.post(MATERIALS, json=body(), headers={'If-Match': '*'}), 412, 'revision_conflict')
    assert not (data_copy / 'library').exists()
    # the matching revision goes through, and each write is revision + 1
    r = client.post(MATERIALS, json=body(), headers={'If-Match': '"0"'})
    assert r.status_code == 201 and r.json()['revision'] == 1
    r = client.put(f'{MATERIALS}/oak', json=body(name='Oak 2'), headers={'If-Match': '"1"'})
    assert r.status_code == 200 and r.json()['revision'] == 2
    r = client.put(RULES, json=with_default({'words': ['a']}), headers={'If-Match': '"2"'})
    assert r.status_code == 200 and r.json() == {'revision': 3}
    r = client.delete(f'{MATERIALS}/marble', headers={'If-Match': 'W/"3"'})
    assert r.status_code == 200 and r.json() == {'revision': 4}
    for r in (client.post(MATERIALS, json=body(), headers={'If-Match': '"3"'}),
              client.put(f'{MATERIALS}/oak', json=body(), headers={'If-Match': '"3"'}),
              client.delete(f'{MATERIALS}/oak', headers={'If-Match': '"3"'}),
              client.put(RULES, json=with_default(), headers={'If-Match': '"3"'})):
        assert err(r, 412, 'revision_conflict')['details'] == {'revision': 4}
    d = listed(client)
    assert d['revision'] == 4 and [m['name'] for m in d['materials']][5] == 'Oak 2' and 'marble' not in [m['key'] for m in d['materials']]
    assert d['nameRules'] == [{'words': ['a']}, {'words': []}]


def test_a_save_that_raced_is_worked_again_without_if_match_and_a_412_with_it(client) -> None:
    assert create(client, {'name': 'First'}).status_code == 201
    store = client.app.state.store
    real = store.write_library
    raced: list[int] = []

    def racing(models, materials, name_rules, if_revision=None):
        if not raced:
            raced.append(1)                                                                     # another tab saves first
            saved = store.read_library()
            other = {**saved.materials[-1], 'key': f'from-tab-{len(raced)}', 'name': 'From another tab'}
            real(models, [*saved.materials, other], name_rules)
        return real(models, materials, name_rules, if_revision=if_revision)

    store.write_library = racing                                                               # type: ignore[method-assign]
    r = create(client, {'name': 'Second'})
    assert r.status_code == 201 and r.json()['revision'] == 3                                   # 1, the racer's 2, then this one
    assert [m['name'] for m in listed(client)['materials']][-3:] == ['First', 'From another tab', 'Second']   # nobody's finish lost
    raced.clear()
    e = err(create(client, {'name': 'Third'}, **{'If-Match': '"3"'}), 412, 'revision_conflict')
    assert e['details'] == {'revision': 4} and 'Third' not in [m['name'] for m in listed(client)['materials']]


# ---------------------------------------------------------------------------------------------------- the pure helpers
def test_the_picture_headers_are_walked_segment_by_segment() -> None:
    assert finishes.image_size(png(300, 200), 'image/png') == (300, 200)
    assert finishes.image_size(jpeg(300, 200), 'image/jpeg') == (300, 200)
    assert finishes.image_size(jpeg(301, 201, tables=True, sof=0xC1), 'image/jpeg') == (301, 201)
    assert finishes.image_size(jpeg(302, 202, sof=0xC2), 'image/jpeg') == (302, 202)
    # fill bytes before a marker, and a restart marker without a length, are walked over
    plain = jpeg(64, 48)
    filled = plain[:2] + b'\xff\xff' + plain[2:]
    assert finishes.image_size(filled, 'image/jpeg') == (64, 48)
    at = plain.index(b'\xff\xe0')
    assert finishes.image_size(plain[:at] + b'\xff\xd0' + plain[at:], 'image/jpeg') == (64, 48)
    # a start of scan, an end of image, a length of 0 or 1 before any SOF: no size
    assert finishes.image_size(plain[:2] + b'\xff\xda\x00\x08' + bytes(8) + plain[2:], 'image/jpeg') is None
    assert finishes.image_size(plain[:2] + b'\xff\xe0\x00\x01' + plain[2:], 'image/jpeg') is None
    assert finishes.image_size(b'\xff\xd8\xff', 'image/jpeg') is None and finishes.image_size(b'', 'image/png') is None
    assert finishes.image_size(png(), 'image/webp') is None


def test_an_index_saved_before_the_finishes_takes_the_seeded_ones(client, data_copy) -> None:
    """The main session, 14 Dec 2026: an index the code of 11 Dec saved (empty finishes and rules) shows the seeded ones, and
    the next write saves them along; the models stay."""
    from walkthrough_api.library import finishes as F
    lib = data_copy / 'library'
    lib.mkdir(parents=True, exist_ok=True)
    (lib / 'index.json').write_text(json.dumps({'format': 'walkthrough-library/1', 'revision': 3,
                                                'updatedAt': '2026-12-11T00:00:00Z', 'models': [], 'materials': [],
                                                'nameRules': []}), encoding='utf-8')
    d = client.get('/api/library').json()
    assert d['revision'] == 3 and [m['key'] for m in d['materials']] == [m['key'] for m in F.SEEDED_MATERIALS]
    assert d['nameRules'] == F.SEEDED_NAME_RULES
    r = client.put('/api/library/name-rules', json={'rules': [{'words': [], 'floor': 'oak'}]}, headers={'If-Match': '"3"'})
    assert r.status_code == 200, r.text
    saved = json.loads((lib / 'index.json').read_text(encoding='utf-8'))
    assert [m['key'] for m in saved['materials']] == [m['key'] for m in F.SEEDED_MATERIALS]
    assert saved['nameRules'] == [{'words': [], 'floor': 'oak'}]
