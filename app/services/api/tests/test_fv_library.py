"""Work order M1a (11 Dec 2026; docs/contract-issues/M1a.md, docs/fv/FV-DESIGN.md FV-2.2, FV-2.7): the company furniture-model
library on the server: the empty library, the blobs, createLibraryModel's checks, the entry, getLibraryBlob (copies and
textures only), putLibraryModel with If-Match, deleteLibraryModel and its blobs, knownFamilies, and that a read writes
nothing. The finishes' four routes are not in this file (work order M3a, 14 Dec 2026: test_fv_finishes_library.py; since then
the empty library lists the ten seeded finishes and the seven seeded name rules).

The test files are made by the fixture tools into WT_TMP (tools/fv/make-test-glb.mjs, make-test-fbx.mjs: never committed) and
by `make_glb` below, which writes a small valid GLB with the size, triangle count and faults a test asks for.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import struct
import subprocess
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from kit import APP, FIXTURES, RUN
from walkthrough_api.bodyguard import MIB
from walkthrough_api.library import finishes, glb, rules
from walkthrough_api.store import library as store_library
from walkthrough_api.store.base import LibraryRevisionConflict, NotFound
from walkthrough_api.store.local import LocalStore

LIB = '/api/library'
ISO = '20'                                                      # an ISO 8601 UTC stamp of this century starts with it


def sha1(data: bytes) -> str:
    return hashlib.sha1(data).hexdigest()


def err(r, status: int, code: str) -> dict:
    assert r.status_code == status, (r.status_code, r.text[:400])
    body = r.json()
    assert set(body) == {'error'} and body['error']['code'] == code and body['error']['message'], body
    return body['error']


# ---------------------------------------------------------------------------------------------------- test files
@pytest.fixture(scope='session')
def files() -> dict[str, bytes]:
    """The fixture tools' GLB and FBX files (chair-12k.glb, tiny.glb, the four refused GLBs, cube-2mat.fbx), made into WT_TMP."""
    node = shutil.which('node')
    assert node, 'node is needed to make the fixture files (tools/fv/make-test-glb.mjs)'
    out = RUN / 'fv-files'
    if out.exists():
        shutil.rmtree(out)
    for tool in ('make-test-glb.mjs', 'make-test-fbx.mjs'):
        subprocess.run([node, str(APP / 'tools' / 'fv' / tool), '--out', str(out)], cwd=APP, check=True, capture_output=True)
    return {p.name: p.read_bytes() for p in sorted(out.iterdir()) if p.suffix in ('.glb', '.fbx')}


def _pad(data: bytes, fill: bytes) -> bytes:
    return data + fill * ((4 - len(data) % 4) % 4)


def pack_glb(doc: dict, binary: bytes | None) -> bytes:
    text = _pad(json.dumps(doc).encode('utf-8'), b' ')
    parts = [struct.pack('<II', len(text), glb.JSON_CHUNK), text]
    if binary is not None:
        padded = _pad(binary, b'\0')
        parts += [struct.pack('<II', len(padded), glb.BIN_CHUNK), padded]
    body = b''.join(parts)
    return struct.pack('<4sII', b'glTF', 2, 12 + len(body)) + body


BOX = [(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4),
       (1, 5, 7), (1, 7, 3)]


def make_glb(size_mm: tuple[float, float, float] = (300.0, 300.0, 300.0), triangles: int = 12, *,
             edit: Callable[[dict], None] | None = None, image: tuple[bytes, str | None] | None = None,
             index_past_end: bool = False, binary: bool = True) -> bytes:
    """A valid GLB: one node, one mesh of `triangles` triangles over the 8 corners of a box of `size_mm` (x = width, y =
    height, z = depth), one material; with `image` (bytes, mimeType) an embedded texture; `edit` changes the JSON last."""
    w, h, d = (v / 1000 for v in size_mm)
    corners = [(x, y, z) for x in (0.0, w) for y in (0.0, h) for z in (0.0, d)]
    tris = (BOX + [(i % 8, (i * 3 + 1) % 8, (i * 5 + 2) % 8) for i in range(max(triangles - 12, 0))])[:triangles]
    index = [v for t in tris for v in t]
    if index_past_end:
        index[-1] = 8
    pos = struct.pack(f'<{3 * 8}f', *[c for corner in corners for c in corner])
    idx = _pad(struct.pack(f'<{len(index)}H', *index), b'\0')
    data = pos + idx
    views = [{'buffer': 0, 'byteOffset': 0, 'byteLength': len(pos)}, {'buffer': 0, 'byteOffset': len(pos), 'byteLength': len(index) * 2}]
    doc: dict[str, Any] = {
        'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': 'part'}],
        'meshes': [{'primitives': [{'attributes': {'POSITION': 0}, 'indices': 1, 'material': 0}]}],
        'materials': [{'pbrMetallicRoughness': {'baseColorFactor': [0.5, 0.5, 0.5, 1.0]}}],
        'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': 8, 'type': 'VEC3', 'min': [0, 0, 0], 'max': [w, h, d]},
                      {'bufferView': 1, 'componentType': 5123, 'count': len(index), 'type': 'SCALAR'}],
        'bufferViews': views, 'buffers': [{'byteLength': 0}]}
    if image is not None:
        pixels, mime = image
        views.append({'buffer': 0, 'byteOffset': len(data), 'byteLength': len(pixels)})
        data += _pad(pixels, b'\0')
        doc['images'] = [{'bufferView': 2, **({'mimeType': mime} if mime else {})}]
        doc['textures'] = [{'source': 0}]
        doc['materials'][0]['pbrMetallicRoughness']['baseColorTexture'] = {'index': 0}
    doc['buffers'][0]['byteLength'] = len(data)
    if edit is not None:
        edit(doc)
    return pack_glb(doc, data if binary else None)


PNG = glb.PNG_MAGIC + b'not a real picture, only its first bytes are read'
JPEG = glb.JPEG_MAGIC + b'\xe0 not a real picture either'
WEBP = b'RIFF\x24\x00\x00\x00WEBPVP8 '


# ---------------------------------------------------------------------------------------------------- the helper
class Lib:
    """Puts files and makes bodies for createLibraryModel through the test client."""

    def __init__(self, client, files: dict[str, bytes]) -> None:
        self.client = client
        self.files = files

    def put(self, data: bytes) -> str:
        sha = sha1(data)
        r = self.client.put(f'{LIB}/blobs/{sha}', content=data, headers={'content-type': 'application/octet-stream'})
        assert r.status_code == 200, r.text
        return sha

    def ref(self, data: bytes, **extra: Any) -> dict:
        return {'sha1': self.put(data), 'bytes': len(data), **extra}

    def body(self, *, original: bytes | None = None, fmt: str = 'glb', piece: bytes | None = None, close: bytes | None = None,
             piece_tris: int = 12, close_tris: int = 24, **over: Any) -> dict:
        original = self.files['chair-12k.glb'] if original is None else original
        piece = self.files['tiny.glb'] if piece is None else piece
        close = make_glb(triangles=close_tris) if close is None else close
        body: dict[str, Any] = {
            'name': 'Mollie chair', 'kind': 'seat', 'families': ['Mollie'], 'origin': 'insertion', 'size': [300, 300, 300],
            'original': self.ref(original, format=fmt, name='Chair.glb' if fmt == 'glb' else 'Chair.fbx', triangles=12000),
            'copies': {'piece': self.ref(piece, triangles=piece_tris, budget=5000),
                       'close': self.ref(close, triangles=close_tris, budget=10000)},
            'check': {'piece': {'gapMm': 1.2, 'sizePct': 0.4, 'areaPct': 0.9, 'factor': 1},
                      'close': {'gapMm': 0.6, 'sizePct': 0.2, 'areaPct': 0.4, 'factor': 1}},
            'notes': ['exported in place: centred']}
        body.update(over)
        return body

    def create(self, body: dict, **headers: str):
        return self.client.post(f'{LIB}/models', json=body, headers=headers)

    def get(self) -> dict:
        r = self.client.get(LIB)
        assert r.status_code == 200, r.text
        return r.json()


@pytest.fixture
def lib(client, files) -> Lib:
    return Lib(client, files)


def blobs_on_disk(data: Path) -> set[str]:
    folder = data / 'library' / 'blobs'
    return {p.name for p in folder.iterdir()} if folder.is_dir() else set()


def snapshot(root: Path) -> list[tuple[str, int, int]]:
    out = []
    for folder, _dirs, names in os.walk(root):
        for n in names:
            p = Path(folder, n)
            st = p.stat()
            out.append((p.relative_to(root).as_posix(), st.st_size, st.st_mtime_ns))
    return sorted(out)


# ---------------------------------------------------------------------------------------------------- the rules
def test_the_kinds_are_the_22_builtin_kinds_and_the_family_form_is_the_one_form() -> None:
    kinds = json.loads((FIXTURES / 'boxes' / 'builtin-kinds.json').read_text(encoding='utf-8'))['kinds']
    assert set(rules.KIND_BUDGETS) == {k['key'] for k in kinds} and len(kinds) == 22
    assert rules.KIND_BUDGETS['seat'] == 5000 and rules.KIND_BUDGETS['table'] == 2000 and rules.KIND_BUDGETS['tv'] == 500
    assert rules.copy_limit('seat', 'piece', 1) == 5000 and rules.copy_limit('seat', 'close', 1) == 10000
    assert rules.copy_limit('table', 'close', 1.5) == 6000 and rules.copy_limit('tv', 'piece', 3) == 1500
    # the builder's and the staff app's rule: every run of white space removed, lower case
    assert rules.family_form('TF2092P') == rules.family_form('TF2092 P') == rules.family_form(' tf2092 p　') == 'tf2092p'
    assert rules.family_form('Mollie  Chair') == 'molliechair' and rules.family_form('') == ''


# ---------------------------------------------------------------------------------------------------- the empty library
def test_the_empty_library_is_listed_with_the_defaults_and_a_read_writes_nothing(client, data_copy: Path) -> None:
    before = snapshot(data_copy)
    r = client.get(LIB)
    assert r.status_code == 200
    d = r.json()
    assert d['format'] == 'walkthrough-library/1' and d['revision'] == 0 and d['updatedAt'] is None
    # M3a (14 Dec 2026): the defaults are the seeded finishes and name rules (they were two empty lists before)
    assert d['models'] == [] and d['materials'] == finishes.SEEDED_MATERIALS and d['nameRules'] == finishes.SEEDED_NAME_RULES
    assert isinstance(d['knownFamilies'], list)
    err(client.get(f'{LIB}/blobs/{"0" * 40}'), 404, 'blob_not_found')
    assert client.get(LIB).json() == d
    assert not (data_copy / 'library').exists()
    assert snapshot(data_copy) == before                       # no file made, none changed, by any of the reads


# ---------------------------------------------------------------------------------------------------- the blobs
def test_a_blob_whose_bytes_do_not_hash_to_its_path_is_refused_and_stores_nothing(client, data_copy: Path) -> None:
    data = b'some model bytes'
    e = err(client.put(f'{LIB}/blobs/{"a" * 40}', content=data), 422, 'blob_mismatch')
    assert sha1(data) in e['message']
    assert not (data_copy / 'library').exists()
    assert client.put(f'{LIB}/blobs/not-a-sha1', content=data).status_code == 422          # a malformed path: FastAPI's own 422


def test_a_blob_put_again_changes_nothing_and_says_so(client, data_copy: Path) -> None:
    data = bytes(range(256)) * 40
    sha = sha1(data)
    first = client.put(f'{LIB}/blobs/{sha}', content=data)
    assert first.status_code == 200 and first.json() == {'sha1': sha, 'bytes': len(data), 'created': True}
    path = data_copy / 'library' / 'blobs' / sha
    stamp = path.stat().st_mtime_ns
    second = client.put(f'{LIB}/blobs/{sha}', content=data)
    assert second.status_code == 200 and second.json() == {'sha1': sha, 'bytes': len(data), 'created': False}
    assert path.read_bytes() == data and path.stat().st_mtime_ns == stamp
    assert not list((data_copy / 'library' / 'blobs').glob('.tmp-*'))                  # atomic: no temp file left
    assert not (data_copy / 'library' / 'index.json').exists()                          # a blob alone makes no index


def test_a_blob_over_64_mib_is_refused_and_one_just_under_the_limit_is_taken(client, data_copy: Path) -> None:
    r = client.put(f'{LIB}/blobs/{"b" * 40}', content=b'x', headers={'content-length': str(64 * MIB + 1)})
    err(r, 413, 'body_too_large')
    assert not (data_copy / 'library').exists()
    big = b'\x5a' * (3 * MIB)                                                           # the guard's rule is 64 MiB, not 2
    assert client.put(f'{LIB}/blobs/{sha1(big)}', content=big).status_code == 200


# ---------------------------------------------------------------------------------------------------- the checks on create
def test_a_stale_if_match_is_a_412_before_anything_else(lib: Lib) -> None:
    body = lib.body()
    e = err(lib.create(body, **{'If-Match': '"4"'}), 412, 'revision_conflict')
    assert e['details'] == {'revision': 0}
    err(lib.create({**body, 'name': ''}, **{'If-Match': '"4"'}), 412, 'revision_conflict')      # not the 422 of its name
    err(lib.create(body, **{'If-Match': '*'}), 412, 'revision_conflict')
    assert lib.create(body, **{'If-Match': '"0"'}).status_code == 201                    # 0: no library saved yet


@pytest.mark.parametrize('over,fragment', [
    ({'name': ''}, 'name must be 1 to 60'),
    ({'name': '   '}, 'name must be 1 to 60'),
    ({'name': 'x' * 61}, 'name must be 1 to 60'),
    ({'name': 'a\nb'}, 'control character'),
    ({'kind': 'spaceship'}, 'is not one of the 22 kinds'),
    ({'families': ['Mollie', '  ']}, 'a family must be 1 to 200'),
    ({'size': [0, 300, 300]}, 'width must be between'),
    ({'size': [300, 300, 60000]}, 'depth must be between'),
])
def test_create_refuses_a_field_that_breaks_a_rule(lib: Lib, over: dict, fragment: str) -> None:
    e = err(lib.create(lib.body(**over)), 422, 'invalid_library_entry')
    assert fragment in ' '.join(e['details']['problems']) and e['details']['count'] == len(e['details']['problems'])
    assert lib.get()['models'] == []


def test_create_refuses_a_factor_that_is_not_1_1_5_2_or_3_and_a_name_of_exactly_60_is_fine(lib: Lib) -> None:
    body = lib.body()
    body['check']['piece']['factor'] = 2.5
    e = err(lib.create(body), 422, 'invalid_library_entry')
    assert 'factor must be 1, 1.5, 2 or 3' in e['details']['problems'][0]
    body['check']['piece']['factor'] = 1.5
    assert lib.create({**body, 'name': 'n' * 60}).status_code == 201


def test_create_refuses_a_file_that_was_not_put_and_a_size_that_is_not_the_claim(lib: Lib) -> None:
    body = lib.body()
    gone = {**body, 'original': {**body['original'], 'sha1': 'c' * 40}}
    e = err(lib.create(gone), 422, 'invalid_library_entry')
    assert 'the original (sha1 cccccccccccc...) was not put' in e['details']['problems'][0]
    wrong = lib.body()
    wrong['copies']['piece']['bytes'] += 1
    e = err(lib.create(wrong), 422, 'invalid_library_entry')
    assert 'the every-piece copy: the entry says' in e['details']['problems'][0] and 'stored file has' in e['details']['problems'][0]
    assert lib.get()['models'] == []


def test_create_refuses_a_copy_that_is_not_a_glb(lib: Lib, files: dict[str, bytes]) -> None:
    for data, fragment in ((files['refused-not-a-glb.glb'], "does not start with 'glTF'"),
                           (b'glTF\x02\x00\x00\x00', 'shorter than a GLB header'),
                           (struct.pack('<4sII', b'glTF', 1, 12), 'glTF version 1'),
                           (struct.pack('<4sII', b'glTF', 2, 99), 'header says 99 bytes'),
                           (make_glb(binary=False), 'no BIN chunk')):
        e = err(lib.create(lib.body(piece=data, piece_tris=12)), 422, 'invalid_library_entry')
        assert 'the every-piece copy is not a GLB file' in e['details']['problems'][0] and fragment in e['details']['problems'][0], data[:8]
    cut = make_glb(triangles=24)[:-8]                                                   # a chunk that runs past the end
    cut = cut[:8] + struct.pack('<I', len(cut)) + cut[12:]
    assert 'runs past the end' in err(lib.create(lib.body(close=cut)), 422, 'invalid_library_entry')['details']['problems'][0]


def test_create_refuses_what_a_glb_may_not_hold(lib: Lib, files: dict[str, bytes]) -> None:
    for name, fragment in (('refused-external-uri.glb', 'image 0 names a uri'), ('refused-external-buffer.glb', 'buffer 1 names a uri'),
                           ('refused-draco.glb', 'requires the extension KHR_draco_mesh_compression')):
        e = err(lib.create(lib.body(piece=files[name])), 422, 'invalid_library_entry')
        assert fragment in e['details']['problems'][0] and e['details']['problems'][0].startswith('the every-piece copy: '), name
    data_uri = make_glb(edit=lambda doc: doc['buffers'].append({'uri': 'data:application/octet-stream;base64,AAAA', 'byteLength': 3}))
    assert 'buffer 1 names a uri' in err(lib.create(lib.body(close=data_uri)), 422, 'invalid_library_entry')['details']['problems'][0]
    # an original GLB is held to the same two rules (no uri, no required extension)
    e = err(lib.create(lib.body(original=files['refused-external-uri.glb'])), 422, 'invalid_library_entry')
    assert e['details']['problems'][0].startswith('the original: image 0 names a uri')
    e = err(lib.create(lib.body(original=files['refused-not-a-glb.glb'])), 422, 'invalid_library_entry')
    assert 'the original is not a GLB file' in e['details']['problems'][0]
    assert lib.get()['models'] == []


def test_create_refuses_a_copy_whose_nodes_have_a_transform(lib: Lib, files: dict[str, bytes]) -> None:
    # the tool's chair: a Z-up root turned and moved, a mirrored armrest: fine as an original, never as a served copy
    e = err(lib.create(lib.body(piece=files['chair-12k.glb'], piece_tris=12000, kind='seat',
                                check={'piece': {'gapMm': 1, 'sizePct': 1, 'areaPct': 1, 'factor': 3},
                                       'close': {'gapMm': 1, 'sizePct': 1, 'areaPct': 1, 'factor': 1}})),
            422, 'invalid_library_entry')
    problems = e['details']['problems']
    assert any('node 0 (Chair root (Z-up)) has a transform' in p for p in problems)
    assert all(p.startswith('the every-piece copy: ') for p in problems)
    for edit in (lambda doc: doc['nodes'][0].update(translation=[0.0, 0.1, 0.0]),
                 lambda doc: doc['nodes'][0].update(scale=[-1.0, 1.0, 1.0]),
                 lambda doc: doc['nodes'][0].update(rotation=[0.0, 0.7071, 0.0, 0.7071]),
                 lambda doc: doc['nodes'][0].update(matrix=[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1])):
        e = err(lib.create(lib.body(close=make_glb(triangles=24, edit=edit))), 422, 'invalid_library_entry')
        assert 'has a transform' in e['details']['problems'][0]
    # identity written out is still identity
    ok = make_glb(triangles=24, edit=lambda doc: doc['nodes'][0].update(
        translation=[0, 0, 0], rotation=[0, 0, 0, 1], scale=[1, 1, 1], matrix=[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]))
    assert lib.create(lib.body(close=ok)).status_code == 201


def test_create_counts_the_triangles_from_the_accessors_and_holds_them_to_the_claim_and_the_budget(lib: Lib) -> None:
    # the claim: the file has 12 triangles, the entry says 13
    e = err(lib.create(lib.body(piece_tris=13)), 422, 'invalid_library_entry')
    assert e['details']['problems'] == ['the every-piece copy: the file has 12 triangles but the entry says 13']
    # a tv's every-piece copy may have 500 triangles (1,000 with factor 2, 1,500 with 3): 1,600 are too many even with factor 3
    heavy = make_glb(triangles=1600)
    body = lib.body(kind='tv', piece=heavy, piece_tris=1600, close=make_glb(triangles=24), size=[300, 300, 300])
    body['check']['piece']['factor'] = 3
    e = err(lib.create(body), 422, 'invalid_library_entry')
    assert e['details']['problems'] == ['the every-piece copy: the file has 1600 triangles: at most 1500 are allowed for this kind and detail']
    # 900 triangles pass with factor 2 (limit 1,000) and not with factor 1 (limit 500); the close-up has twice the number
    mid = make_glb(triangles=900)
    body = lib.body(kind='tv', piece=mid, piece_tris=900, close=mid, close_tris=900)
    body['check']['piece']['factor'] = 1
    e = err(lib.create(body), 422, 'invalid_library_entry')
    assert e['details']['problems'] == ['the every-piece copy: the file has 900 triangles: at most 500 are allowed for this kind and detail']
    body['check']['piece']['factor'] = 2
    assert lib.create(body).status_code == 201                                         # close-up: 900 <= 2 x 500 x 1
    # a strip and a fan count as n - 2, a mode of lines as none: read from the accessors
    assert glb.scene_meshes(_doc_of(make_glb(triangles=12)))[0] == 12
    assert glb.scene_meshes(_doc_of(make_glb(edit=lambda doc: doc['meshes'][0]['primitives'][0].update(mode=5))))[0] == 34
    assert glb.scene_meshes(_doc_of(make_glb(edit=lambda doc: doc['meshes'][0]['primitives'][0].update(mode=1))))[0] == 0


def _doc_of(data: bytes) -> dict:
    return glb.read_glb(data).doc


def test_an_instance_is_counted_every_time_it_is_placed(files: dict[str, bytes]) -> None:
    # the tool's chair has one armrest mesh under two nodes: 12,000 triangles with both counted
    triangles, used = glb.scene_meshes(_doc_of(files['chair-12k.glb']))
    assert triangles == 12000 and len(used) == 5
    twice = make_glb(edit=lambda doc: (doc['nodes'].append({'mesh': 0}), doc['scenes'][0]['nodes'].append(1)))
    assert glb.scene_meshes(_doc_of(twice))[0] == 24


def test_create_holds_the_bounds_to_the_size_within_two_per_cent(lib: Lib) -> None:
    e = err(lib.create(lib.body(size=[400, 300, 300])), 422, 'invalid_library_entry')
    assert 'its width (x) is 300 mm but the entry says 400 mm (2 % is allowed)' in e['details']['problems'][0]
    e = err(lib.create(lib.body(size=[300, 300, 330])), 422, 'invalid_library_entry')
    assert 'its depth (z) is 300 mm but the entry says 330 mm' in e['details']['problems'][0]
    assert lib.create(lib.body(size=[305.5, 294.5, 301.0])).status_code == 201         # 1.8 %, 1.8 %, 0.3 %
    tall = make_glb(size_mm=(500.0, 800.0, 450.0))
    assert lib.create(lib.body(original=make_glb(triangles=30), piece=tall, close=tall, piece_tris=12, close_tris=12,
                               size=[500, 800, 450], families=['Tall'])).status_code == 201
    # a swapped frame (h and d exchanged) is a real fault, not rounding
    swapped = lib.body(original=make_glb(triangles=31), piece=tall, close=tall, piece_tris=12, close_tris=12, size=[500, 450, 800],
                       families=['Swapped'])
    assert 'height (y)' in err(lib.create(swapped), 422, 'invalid_library_entry')['details']['problems'][0]


def test_create_takes_a_texture_only_as_an_embedded_jpeg_or_png(lib: Lib) -> None:
    for i, image in enumerate(((PNG, 'image/png'), (JPEG, 'image/jpeg'), (PNG, None))):
        piece = make_glb(image=image)
        assert lib.create(lib.body(original=make_glb(triangles=40 + i), piece=piece, name=f'tex {i}',
                                   families=[f'tex-{i}'])).status_code == 201, image[1]
    for image, fragment in (((WEBP, 'image/webp'), 'not an embedded JPEG or PNG'), ((b'<svg xmlns=...>', 'image/png'), 'not an embedded JPEG or PNG'),
                            ((PNG, 'image/jpeg'), 'says image/jpeg but its bytes are image/png')):
        e = err(lib.create(lib.body(piece=make_glb(image=image))), 422, 'invalid_library_entry')
        assert fragment in e['details']['problems'][0], image


def test_create_refuses_a_broken_copy_geometry(lib: Lib) -> None:
    e = err(lib.create(lib.body(close=make_glb(triangles=24, index_past_end=True))), 422, 'invalid_library_entry')
    assert 'an index points past the last vertex' in e['details']['problems'][0]
    e = err(lib.create(lib.body(close=make_glb(triangles=24, edit=lambda doc: doc['accessors'][0].update(componentType=5123)))),
            422, 'invalid_library_entry')
    assert 'not three 32-bit floats' in e['details']['problems'][0]
    e = err(lib.create(lib.body(close=make_glb(triangles=24, edit=lambda doc: doc['accessors'][0].update(sparse={})))),
            422, 'invalid_library_entry')
    assert 'is sparse' in e['details']['problems'][0]
    e = err(lib.create(lib.body(close=make_glb(triangles=24, edit=lambda doc: doc['bufferViews'][1].update(byteLength=9999)))),
            422, 'invalid_library_entry')
    assert 'reads past the end of the file' in e['details']['problems'][0] or 'runs past' in e['details']['problems'][0]
    loop = make_glb(triangles=24, edit=lambda doc: (doc['nodes'][0].update(children=[1]), doc['nodes'].append({'children': [0]})))
    assert 'too many nodes' in err(lib.create(lib.body(close=loop)), 422, 'invalid_library_entry')['details']['problems'][0]


def test_an_fbx_original_is_taken_by_its_header_only(lib: Lib, files: dict[str, bytes]) -> None:
    binary = b'Kaydara FBX Binary  \x00\x1a\x00' + struct.pack('<I', 7400) + bytes(64)
    ascii_fbx = files['cube-2mat.fbx']
    for data in (binary, ascii_fbx):
        r = lib.create(lib.body(original=data, fmt='fbx', name=f'fbx {len(data)}', families=[f'fbx-{len(data)}']))
        assert r.status_code == 201, r.text
        assert r.json()['model']['original']['format'] == 'fbx'
    for data in (b'just some text, called .fbx', files['tiny.glb']):
        e = err(lib.create(lib.body(original=data, fmt='fbx')), 422, 'invalid_library_entry')
        assert e['details']['problems'][0].startswith('the original: it is not an FBX file')
    # the format must be the file's: an FBX that says glb is no GLB
    e = err(lib.create(lib.body(original=ascii_fbx, fmt='glb')), 422, 'invalid_library_entry')
    assert 'the original is not a GLB file' in e['details']['problems'][0]


# ---------------------------------------------------------------------------------------------------- a good create
def test_a_good_create_makes_the_entry_and_lists_it(lib: Lib, data_copy: Path, files: dict[str, bytes]) -> None:
    body = lib.body(families=['Mollie', 'TF2092 P', 'tf2092p'], name='  Mollie chair ')
    r = lib.create(body)
    assert r.status_code == 201, r.text
    answer = r.json()
    key = 'm' + sha1(files['chair-12k.glb'])[:12]
    m = answer['model']
    assert answer['revision'] == 1 and m['key'] == key
    assert m['name'] == 'Mollie chair' and m['kind'] == 'seat' and m['origin'] == 'insertion' and m['size'] == [300.0, 300.0, 300.0]
    assert m['families'] == ['Mollie', 'TF2092 P']                                       # a family twice in its one form: once
    assert m['review'] == 'new' and 'reviewNote' not in m and 'reviewedAt' not in m
    assert m['added'].startswith(ISO) and m['added'].endswith('Z') and m['updated'] == m['added']
    assert m['original'] == {'sha1': sha1(files['chair-12k.glb']), 'bytes': len(files['chair-12k.glb']), 'format': 'glb',
                             'name': 'Chair.glb', 'triangles': 12000}
    assert m['copies']['piece']['triangles'] == 12 and m['copies']['close']['triangles'] == 24 and m['notes'] == ['exported in place: centred']
    assert m['check']['piece'] == {'gapMm': 1.2, 'sizePct': 0.4, 'areaPct': 0.9, 'factor': 1.0}
    # the list shows it; the index and the three blobs are on disk
    listed = lib.get()
    assert listed['revision'] == 1 and listed['updatedAt'].startswith(ISO) and listed['models'] == [m]
    index = json.loads((data_copy / 'library' / 'index.json').read_text(encoding='utf-8'))
    assert list(index) == ['format', 'revision', 'updatedAt', 'models', 'materials', 'nameRules'] and index['models'] == [m]
    # M3a: the first write saves the seeded finishes and name rules along (two empty lists before)
    assert index['materials'] == finishes.SEEDED_MATERIALS and index['nameRules'] == finishes.SEEDED_NAME_RULES
    assert index['format'] == 'walkthrough-library/1'
    assert blobs_on_disk(data_copy) == {m['original']['sha1'], m['copies']['piece']['sha1'], m['copies']['close']['sha1']}
    assert not list((data_copy / 'library').rglob('.tmp-*'))


def test_the_same_original_twice_is_a_409_naming_the_entry(lib: Lib) -> None:
    first = lib.create(lib.body()).json()['model']
    e = err(lib.create(lib.body(name='Another name', families=['Elsewhere'])), 409, 'already_in_library')
    assert e['details'] == {'key': first['key'], 'name': 'Mollie chair'} and first['key'] in e['message'] and 'Mollie chair' in e['message']
    assert len(lib.get()['models']) == 1


def test_a_family_belongs_to_at_most_one_model_compared_in_its_one_form(lib: Lib, files: dict[str, bytes]) -> None:
    first = lib.create(lib.body(families=['TF2092 P', 'Mollie'])).json()['model']
    other = make_glb(triangles=31)
    for family in ('tf2092p', 'TF2092P', 'Tf 20 92 P'):
        e = err(lib.create(lib.body(original=other, families=['Free', family])), 409, 'family_taken')
        assert e['details']['holder'] == first['key'] and e['details']['holderName'] == 'Mollie chair'
        assert e['details']['family'] == family and first['key'] in e['message'] and 'Mollie chair' in e['message']
        assert e['details']['conflicts'] == [{'family': family, 'holder': first['key'], 'holderName': 'Mollie chair'}]
    assert len(lib.get()['models']) == 1
    ok = lib.create(lib.body(original=other, families=['Free']))
    assert ok.status_code == 201 and ok.json()['revision'] == 2


# ---------------------------------------------------------------------------------------------------- serving blobs
def test_a_copy_is_served_with_an_immutable_cache_and_an_original_never(lib: Lib, client, files: dict[str, bytes]) -> None:
    m = lib.create(lib.body()).json()['model']
    piece = m['copies']['piece']['sha1']
    r = client.get(f'{LIB}/blobs/{piece}')
    assert r.status_code == 200 and r.content == files['tiny.glb']
    assert r.headers['content-type'] == 'model/gltf-binary'
    assert r.headers['cache-control'] == 'private, max-age=31536000, immutable'
    assert r.headers['etag'] == f'"{piece}"' and int(r.headers['content-length']) == len(files['tiny.glb'])
    assert 'sandbox' in r.headers['content-security-policy']
    again = client.get(f'{LIB}/blobs/{piece}', headers={'If-None-Match': f'"{piece}"'})
    assert again.status_code == 304 and again.content == b'' and again.headers['cache-control'] == 'private, max-age=31536000, immutable'
    assert client.get(f'{LIB}/blobs/{piece}', headers={'If-None-Match': '"other"'}).status_code == 200
    assert client.get(f'{LIB}/blobs/{m["copies"]["close"]["sha1"]}').status_code == 200
    # the original is kept for 3ds Max and never served; neither is a blob nobody names, or one that was never put
    err(client.get(f'{LIB}/blobs/{m["original"]["sha1"]}'), 404, 'blob_not_found')
    err(client.get(f'{LIB}/blobs/{m["original"]["sha1"]}', headers={'If-None-Match': '*'}), 404, 'blob_not_found')
    orphan = lib.put(b'put but never named by a model')
    err(client.get(f'{LIB}/blobs/{orphan}'), 404, 'blob_not_found')
    err(client.get(f'{LIB}/blobs/{"1" * 40}'), 404, 'blob_not_found')


# ---------------------------------------------------------------------------------------------------- putLibraryModel
def test_put_changes_a_model_under_if_match_and_a_stale_one_is_a_412(lib: Lib, client) -> None:
    m = lib.create(lib.body(families=['Mollie'])).json()['model']
    url = f'{LIB}/models/{m["key"]}'
    r = client.put(url, json={'name': '  Mollie chair, oak ', 'review': 'ok', 'kind': 'sofa', 'families': ['Mollie', 'Mollie Arm']},
                   headers={'If-Match': '"1"'})
    assert r.status_code == 200, r.text
    a = r.json()
    assert a['revision'] == 2
    n = a['model']
    assert n['name'] == 'Mollie chair, oak' and n['review'] == 'ok' and n['kind'] == 'sofa' and n['families'] == ['Mollie', 'Mollie Arm']
    assert n['reviewedAt'].startswith(ISO) and n['updated'] >= m['updated'] and n['added'] == m['added'] and n['key'] == m['key']
    assert n['original'] == m['original'] and n['copies'] == m['copies']                   # what staff do not edit is kept
    assert lib.get()['models'] == [n] and lib.get()['revision'] == 2
    # the same If-Match again is stale now
    e = err(client.put(url, json={'review': 'flagged'}, headers={'If-Match': '"1"'}), 412, 'revision_conflict')
    assert e['details'] == {'revision': 2} and lib.get()['models'] == [n]
    err(client.put(url, json={'review': 'flagged'}, headers={'If-Match': 'W/"x"'}), 412, 'revision_conflict')
    # a flag with a sentence, then taken away; a member left out stays; no If-Match: the last write wins
    f = client.put(url, json={'review': 'flagged', 'reviewNote': '  legs look thin '}, headers={'If-Match': '"2"'}).json()['model']
    assert f['review'] == 'flagged' and f['reviewNote'] == 'legs look thin' and f['name'] == n['name']
    g = client.put(url, json={'reviewNote': ''}).json()['model']
    assert 'reviewNote' not in g and g['review'] == 'flagged' and g['reviewedAt'].startswith(ISO)
    h = client.put(url, json={'review': 'new'}).json()
    assert h['revision'] == 5 and h['model']['review'] == 'new' and 'reviewedAt' not in h['model']
    empty = client.put(url, json={}).json()                                                # keeps everything, still a save
    assert empty['revision'] == 6 and empty['model']['name'] == n['name']


def test_put_refuses_a_bad_value_an_unknown_model_and_a_family_another_model_holds(lib: Lib, client) -> None:
    a = lib.create(lib.body(families=['Mollie'])).json()['model']
    b = lib.create(lib.body(original=make_glb(triangles=33), name='Bar stool', kind='seat', families=['Stool'])).json()['model']
    url = f'{LIB}/models/{b["key"]}'
    for bad, fragment in (({'name': ''}, 'name must be 1 to 60'), ({'kind': 'chair'}, 'is not one of the 22 kinds'),
                          ({'families': ['']}, 'a family must be 1 to 200'), ({'reviewNote': 'x' * 501}, 'review note must be at most')):
        e = err(client.put(url, json=bad), 422, 'invalid_library_entry')
        assert fragment in e['details']['problems'][0], bad
    assert client.put(url, json={'review': 'maybe'}).status_code == 422                       # FastAPI's own 422
    e = err(client.put(url, json={'families': ['Stool', 'mollie']}), 409, 'family_taken')
    assert e['details']['holder'] == a['key'] and e['details']['family'] == 'mollie' and 'Mollie chair' in e['message']
    ok = client.put(url, json={'families': ['STOOL', 'Barstool']})                            # its own family, in another form: fine
    assert ok.status_code == 200 and ok.json()['model']['families'] == ['STOOL', 'Barstool']
    err(client.put(f'{LIB}/models/m000000000000', json={'name': 'x'}), 404, 'model_not_found')
    assert client.put(f'{LIB}/models/not-a-key', json={}).status_code == 422
    assert lib.get()['revision'] == 3 and len(lib.get()['models']) == 2


# ---------------------------------------------------------------------------------------------------- deleteLibraryModel
def test_delete_removes_the_entry_and_the_blobs_no_entry_names_any_more(lib: Lib, client, data_copy: Path, files: dict[str, bytes]) -> None:
    # two models share one copy file (the tool's tiny.glb); each has an original and a close-up of its own
    a = lib.create(lib.body(families=['Mollie'], close=make_glb(triangles=24))).json()['model']
    b = lib.create(lib.body(original=make_glb(triangles=34), name='Bar stool', families=['Stool'], close=make_glb(triangles=36),
                            close_tris=36)).json()['model']
    shared = a['copies']['piece']['sha1']
    assert b['copies']['piece']['sha1'] == shared and shared in blobs_on_disk(data_copy)
    orphan = lib.put(b'put for a model that is not made yet')
    assert len(blobs_on_disk(data_copy)) == 6                                             # 2 originals, 3 copies, the orphan
    stale = err(client.delete(f'{LIB}/models/{a["key"]}', headers={'If-Match': '"1"'}), 412, 'revision_conflict')
    assert stale['details'] == {'revision': 2} and len(lib.get()['models']) == 2
    r = client.delete(f'{LIB}/models/{a["key"]}', headers={'If-Match': '"2"'})
    assert r.status_code == 200 and r.json() == {'revision': 3}
    assert [m['key'] for m in lib.get()['models']] == [b['key']]
    gone = {a['original']['sha1'], a['copies']['close']['sha1']}
    assert not gone & blobs_on_disk(data_copy)                                            # a's own files are removed
    assert {shared, orphan, b['original']['sha1'], b['copies']['close']['sha1']} <= blobs_on_disk(data_copy)   # b's, and the orphan, stay
    assert client.get(f'{LIB}/blobs/{shared}').status_code == 200
    err(client.get(f'{LIB}/blobs/{a["copies"]["close"]["sha1"]}'), 404, 'blob_not_found')
    err(client.delete(f'{LIB}/models/{a["key"]}'), 404, 'model_not_found')
    assert client.delete(f'{LIB}/models/{b["key"]}').json() == {'revision': 4}            # no If-Match: taken as it is
    assert blobs_on_disk(data_copy) == {orphan}                                           # the shared copy goes with the last model
    assert lib.get()['models'] == [] and lib.get()['revision'] == 4
    # the same original can be added again after a delete
    assert lib.create(lib.body(families=['Mollie'], close=make_glb(triangles=24))).status_code == 201


# ---------------------------------------------------------------------------------------------------- saves that race
def test_a_save_that_raced_is_worked_again_without_if_match_and_a_412_with_it(lib: Lib, client) -> None:
    first = lib.create(lib.body(families=['Mollie'])).json()['model']
    store: LocalStore = client.app.state.store
    real = store.write_library
    raced: list[int] = []

    def racing(models, materials, name_rules, if_revision=None):
        if len(raced) < 1 + (1 if if_revision == 3 else 0):
            raced.append(1)                                                              # another tab saves first
            other = json.loads(json.dumps(first))
            other.update(key='m' + f'{len(raced):012x}', name=f'From another tab {len(raced)}', families=[f'Other {len(raced)}'])
            saved = store.read_library()
            real([*saved.models, other], materials, name_rules)
        return real(models, materials, name_rules, if_revision=if_revision)

    store.write_library = racing                                                         # type: ignore[method-assign]
    r = lib.create(lib.body(original=make_glb(triangles=35), name='Third', families=['Third']))
    assert r.status_code == 201 and r.json()['revision'] == 3                            # 1, the racer's 2, then this one
    assert [m['name'] for m in lib.get()['models']] == ['Mollie chair', 'From another tab 1', 'Third']   # nobody's entry lost
    e = err(lib.create(lib.body(original=make_glb(triangles=36), name='Fourth', families=['Fourth']), **{'If-Match': '"3"'}),
            412, 'revision_conflict')
    assert e['details'] == {'revision': 4} and len(lib.get()['models']) == 4             # with If-Match the racer wins
    assert 'Fourth' not in [m['name'] for m in lib.get()['models']]


def test_a_file_swept_between_the_check_and_the_save_is_a_422_and_never_a_dangling_entry(lib: Lib, client, data_copy: Path) -> None:
    body = lib.body()
    store: LocalStore = client.app.state.store
    real = store.write_library

    def sweeping(models, materials, name_rules, if_revision=None):
        (data_copy / 'library' / 'blobs' / body['copies']['piece']['sha1']).unlink()       # a delete's sweep came first
        return real(models, materials, name_rules, if_revision=if_revision)

    store.write_library = sweeping                                                       # type: ignore[method-assign]
    e = err(lib.create(body), 422, 'invalid_library_entry')
    assert 'is not stored' in e['details']['problems'][0] and body['copies']['piece']['sha1'][:12] in e['details']['problems'][0]
    assert lib.get()['models'] == [] and not (data_copy / 'library' / 'index.json').exists()


def test_a_damaged_index_or_a_missing_blob_is_a_plain_error_never_a_traceback(lib: Lib, client, data_copy: Path) -> None:
    m = lib.create(lib.body()).json()['model']
    (data_copy / 'library' / 'blobs' / m['copies']['piece']['sha1']).unlink()
    err(client.get(f'{LIB}/blobs/{m["copies"]["piece"]["sha1"]}'), 404, 'blob_not_found')     # named by the index, gone from disk
    index = data_copy / 'library' / 'index.json'
    saved = json.loads(index.read_text(encoding='utf-8'))
    saved['models'] = [{'key': 'm1'}]
    index.write_text(json.dumps(saved, indent=4) + '\n', encoding='utf-8')
    e = err(client.get(LIB), 500, 'store_error')
    assert 'library/index.json: model 0 is not valid' in e['message']
    index.write_text('this is not json', encoding='utf-8')
    assert 'library/index.json' in err(client.get(LIB), 500, 'store_error')['message']


# ---------------------------------------------------------------------------------------------------- the store's own rules
def test_the_store_checks_hashes_and_names_sweeps_blobs_and_wants_the_files_an_entry_names(tmp_path: Path) -> None:
    (tmp_path / 'data').mkdir()
    store = LocalStore(tmp_path / 'data')
    assert store.read_library() is None and not (tmp_path / 'data' / 'library').exists()
    with pytest.raises(ValueError):
        store.put_library_blob('a' * 40, b'not hashing to that')
    for bad in ('../x', 'A' * 40, 'abc'):
        with pytest.raises(NotFound):
            store.library_blob(bad)
        assert store.has_library_blob(bad) is False
    with pytest.raises(NotFound):
        store.library_blob('a' * 40)
    with pytest.raises(NotFound):
        store.library_blob_bytes('a' * 40)
    one, two = b'one', b'two'
    store.put_library_blob(sha1(one), one)
    store.put_library_blob(sha1(one), one)
    assert store.library_blob_bytes(sha1(one)) == one and store.library_blob(sha1(one)).size == 3 and store.has_library_blob(sha1(one))
    entry = {'key': 'm1', 'original': {'sha1': sha1(one)}, 'copies': {'piece': {'sha1': sha1(one)}, 'close': {'sha1': sha1(two)}}}
    with pytest.raises(store_library.LibraryBlobMissing) as missing:
        store.write_library([entry], [], [])                                              # two was never put
    assert missing.value.missing == [sha1(two)] and store.read_library() is None
    store.put_library_blob(sha1(two), two)
    saved = store.write_library([entry], [], [], if_revision=0)
    assert saved.revision == 1 and store.read_library() == saved
    with pytest.raises(LibraryRevisionConflict) as conflict:
        store.write_library([], [], [], if_revision=0)
    assert conflict.value.expected == 0 and conflict.value.current == saved
    kept = store.write_library([{**entry, 'copies': {'piece': {'sha1': sha1(one)}, 'close': {'sha1': sha1(one)}}}], [], [], if_revision=1)
    assert kept.revision == 2 and not store.has_library_blob(sha1(two)) and store.has_library_blob(sha1(one))   # two is swept
    texture = {'key': 'oak', 'texture': {'sha1': sha1(two), 'mediaType': 'image/png'}}
    with pytest.raises(store_library.LibraryBlobMissing):
        store.write_library(kept.models, [texture], [])                                   # a finish's texture must be stored too
    assert store.write_library([], [], []).revision == 3 and not store.has_library_blob(sha1(one))


# ---------------------------------------------------------------------------------------------------- knownFamilies
def test_known_families_come_from_every_projects_latest_version_and_nothing_is_written(client, data_copy: Path) -> None:
    rows: dict[str, list[tuple[str, str]]] = {}
    for meta_path in sorted((data_copy / 'projects').glob('*/meta.json')):
        meta = json.loads(meta_path.read_text(encoding='utf-8'))
        model_path = meta_path.parent / 'versions' / str(meta['latestVersion']) / 'model.json'
        for p in json.loads(model_path.read_text(encoding='utf-8')).get('furniture') or []:
            if p['family'].strip():
                rows.setdefault(rules.family_form(p['family']), []).append((p['family'], p['kind']))
    expected = {}
    for form, found in rows.items():
        kinds = Counter(k for _f, k in found)
        expected[form] = (len(found), min(kinds, key=lambda k: (-kinds[k], k)))
    assert len(expected) > 10                                                            # the seeded bank, suite, house and hotel
    before = snapshot(data_copy)
    known = client.get(LIB).json()['knownFamilies']
    assert {rules.family_form(k['family']): (k['count'], k['kind']) for k in known} == expected and len(known) == len(expected)
    assert all(set(k) == {'family', 'kind', 'count'} and k['family'] in {f for f, _k in rows[rules.family_form(k['family'])]} for k in known)
    assert [k['count'] for k in known] == sorted((k['count'] for k in known), reverse=True)
    assert client.get(LIB).json()['knownFamilies'] == known                              # the same again (the cached tallies)
    assert snapshot(data_copy) == before and not (data_copy / 'library').exists()


def test_known_families_take_the_most_frequent_kind_and_spelling_and_skip_a_broken_project(client, data_copy: Path) -> None:
    # a made-up latest version: 'TF 20' x2 and 'tf20' x1 (kinds table x2, other x1) joins the other projects' families
    path = data_copy / 'projects' / 'bank-sampeng' / 'versions' / '2'
    model = json.loads((path / 'model.json').read_text(encoding='utf-8'))
    piece = dict(model['furniture'][0])
    model['furniture'] = [{**piece, 'family': 'TF 20', 'kind': 'table'}, {**piece, 'family': 'TF 20', 'kind': 'table'},
                          {**piece, 'family': 'tf20', 'kind': 'other'}]
    raw = json.dumps(model, separators=(',', ':')).encode('utf-8') + b'\n'
    (path / 'model.json').write_bytes(raw)
    version = json.loads((path / 'version.json').read_text(encoding='utf-8'))
    version['modelSha1'] = sha1(raw)
    (path / 'version.json').write_text(json.dumps(version, indent=2) + '\n', encoding='utf-8')
    row = [k for k in client.get(LIB).json()['knownFamilies'] if rules.family_form(k['family']) == 'tf20']
    assert row == [{'family': 'TF 20', 'kind': 'table', 'count': 3}]
    # a broken project (its model.json no longer matches its version.json) is left out; the list still answers
    (path / 'model.json').write_bytes(raw.replace(b'TF 20', b'TF 21'))
    version['modelSha1'] = '0' * 40
    (path / 'version.json').write_text(json.dumps(version, indent=4) + '\n', encoding='utf-8')      # another size: not a stale cache
    r = client.get(LIB)
    assert r.status_code == 200 and not [k for k in r.json()['knownFamilies'] if rules.family_form(k['family']) in ('tf20', 'tf21')]
