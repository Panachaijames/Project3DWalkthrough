"""The store in Supabase (work order SB, 14 Dec 2026; docs/hosting/SUPABASE-DESIGN.md section 9; record docs/contract-issues/SB.md).

Every test runs against FakeSupabase below: an in-memory Storage and PostgREST behind `httpx.MockTransport`, so nothing here
touches the network (the one live test at the end runs only with WT_SUPABASE_LIVE=1 and is never run by an agent). The fake
keeps what the real services do that the code depends on: Storage answers HTTP 400 with `statusCode` "409" for a name that
exists and 400 / "404" for a missing object, an object over `max_object` bytes is refused (as Free refuses over 50 MB), a
rows read gives at most `max_rows` rows, the table checks its columns, and every request must carry `apikey: <the key>`.
"""
from __future__ import annotations

import builtins
import hashlib
import json
import logging
import os
import re
import shutil
import threading
import time
import traceback
import urllib.parse
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from kit import BASE_URL, api_settings
from walkthrough_api.main import create_app
from walkthrough_api.models_upload import OfficeMapping
from walkthrough_api.settings import ConfigError, Settings
from walkthrough_api.store import supabase_sync as ss
from walkthrough_api.store.base import LibraryStore, NewProject, ShareRecord, Store
from walkthrough_api.store.local import LocalStore
from walkthrough_api.store.supabase_client import (Row, SupabaseClient, SupabaseDenied, SupabaseError, SupabaseNotFound,
                                                    SupabaseUnreachable, blob_names, quote_in_value, url_batches)
from walkthrough_api.store.supabase_sync import (DeleteGuardRefused, SyncedStore, SyncEngine, SyncError, UnsafeRowPath,
                                                 folder_is_empty, safe_rel, synced, walk_synced)

KEY = 'sb_secret_Test0123456789abcdefghijklmnopqrstuv'
URL = 'https://abcdefghijklmnop.supabase.co'
SHA_A = 'a' * 40


# ============================================================================================================ the fake Supabase
@dataclass
class Seen:
    method: str
    path: str
    query: str
    headers: dict[str, str]
    size: int
    raw_len: int


@dataclass
class Fault:
    method: str
    prefix: str
    times: int
    status: int | None = None
    exc: Exception | None = None
    body: str = '{}'
    delay: float = 0.0


def parse_in(value: str) -> list[str]:
    """The paths of a PostgREST `in.("a","b")` value: double-quoted items, a backslash escapes the next character."""
    assert value.startswith('in.(') and value.endswith(')'), value
    inner = value[4:-1]
    out: list[str] = []
    i = 0
    while i < len(inner):
        assert inner[i] == '"', inner[i:i + 20]
        i += 1
        cur: list[str] = []
        while True:
            c = inner[i]
            if c == '\\':
                cur.append(inner[i + 1])
                i += 2
            elif c == '"':
                i += 1
                break
            else:
                cur.append(c)
                i += 1
        out.append(''.join(cur))
        if i < len(inner):
            assert inner[i] == ',', inner[i:i + 20]
            i += 1
    return out


class FakeSupabase:
    def __init__(self, *, key: str = KEY, max_object: int | None = None, max_rows: int = 1000, bucket: bool = True,
                 table: bool = True, range_416: bool = False, max_list: int = 1000) -> None:
        self.key = key
        self.max_list = max_list
        self.objects: dict[str, bytes] = {}
        self.created: dict[str, datetime] = {}
        self.rows: dict[str, dict[str, Any]] = {}
        self.max_object = max_object
        self.max_rows = max_rows
        self.table_exists = table
        self.range_416 = range_416
        self.buckets: dict[str, dict[str, Any]] = {'walkthrough': {'id': 'walkthrough', 'name': 'walkthrough', 'public': False}} if bucket else {}
        self.seen: list[Seen] = []
        self.faults: list[Fault] = []
        self.mutex = threading.Lock()

    # -- wiring
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handle)

    def fail(self, method: str, prefix: str, times: int = 1_000_000, **kw: Any) -> None:
        self.faults.append(Fault(method, prefix, times, **kw))

    def heal(self) -> None:
        self.faults.clear()

    def count(self, method: str, prefix: str) -> int:
        return sum(1 for s in self.seen if s.method == method and s.path.startswith(prefix))

    def uploads(self) -> int:
        return self.count('POST', '/storage/v1/object/walkthrough/files/')

    def blob_names(self) -> set[str]:
        return {n for n in self.objects if n.startswith('files/')}

    # -- the requests
    def handle(self, request: httpx.Request) -> httpx.Response:
        fault: Fault | None = None
        with self.mutex:
            self.seen.append(Seen(request.method, request.url.path, request.url.query.decode(),
                                  {k.lower(): v for k, v in request.headers.items()}, len(request.content), len(request.url.raw_path)))
            for f in self.faults:
                if f.method in (request.method, '*') and request.url.path.startswith(f.prefix) and f.times > 0:
                    f.times -= 1
                    fault = f
                    break
        if fault is not None:
            if fault.delay:
                time.sleep(fault.delay)
            if fault.exc is not None:
                raise fault.exc
            if fault.status is not None:
                return httpx.Response(fault.status, text=fault.body)
        with self.mutex:
            if request.headers.get('apikey') != self.key:
                return httpx.Response(401, json={'message': 'Invalid API key'})
            return self.route(request)

    def route(self, request: httpx.Request) -> httpx.Response:
        path, method = request.url.path, request.method
        if path.startswith('/rest/v1/'):
            return self.rest(request)
        if path == '/storage/v1/bucket' and method == 'POST':
            body = json.loads(request.content)
            if body['id'] in self.buckets:
                return httpx.Response(400, json={'statusCode': '409', 'error': 'Duplicate', 'message': 'The resource already exists'})
            self.buckets[body['id']] = {'id': body['id'], 'name': body['name'], 'public': body.get('public', False)}
            return httpx.Response(200, json={'name': body['name']})
        m = re.fullmatch(r'/storage/v1/bucket/([^/]+)', path)
        if m and method == 'GET':
            info = self.buckets.get(m[1])
            return httpx.Response(200, json=info) if info else httpx.Response(400, json={'statusCode': '404', 'error': 'Bucket not found', 'message': 'Bucket not found'})
        m = re.fullmatch(r'/storage/v1/object/list/([^/]+)', path)
        if m and method == 'POST':
            body = json.loads(request.content)
            prefix = body['prefix'].rstrip('/') + '/'
            names = sorted(n[len(prefix):] for n in self.objects if n.startswith(prefix) and '/' not in n[len(prefix):])
            page = names[body['offset']:body['offset'] + min(body['limit'], self.max_list)]
            when = lambda n: self.created.get(prefix + n, datetime.now(UTC)).isoformat().replace('+00:00', 'Z')  # noqa: E731
            return httpx.Response(200, json=[{'name': n, 'id': str(uuid.uuid4()), 'created_at': when(n), 'updated_at': when(n),
                                              'metadata': {'size': len(self.objects[prefix + n])}} for n in page])
        m = re.fullmatch(r'/storage/v1/object/walkthrough', path)
        if m and method == 'DELETE':
            for name in json.loads(request.content)['prefixes']:
                self.objects.pop(name, None)
            return httpx.Response(200, json=[])
        m = re.fullmatch(r'/storage/v1/object/walkthrough/(.+)', path)
        if m:
            name = m[1]
            if method == 'POST':
                if name in self.objects:
                    return httpx.Response(400, json={'statusCode': '409', 'error': 'Duplicate', 'message': 'The resource already exists'})
                if self.max_object is not None and len(request.content) > self.max_object:
                    return httpx.Response(413, json={'statusCode': '413', 'error': 'Payload too large', 'message': 'The object exceeded the maximum allowed size'})
                self.objects[name] = request.content
                self.created.setdefault(name, datetime.now(UTC))
                return httpx.Response(200, json={'Key': f'walkthrough/{name}'})
            if method == 'GET':
                if name not in self.objects:
                    return httpx.Response(400, json={'statusCode': '404', 'error': 'not_found', 'message': 'Object not found'})
                return httpx.Response(200, content=self.objects[name])
        return httpx.Response(404, json={'message': f'no such route {method} {path}'})

    def rest(self, request: httpx.Request) -> httpx.Response:
        if not self.table_exists:
            return httpx.Response(404, json={'code': 'PGRST205', 'message': "Could not find the table 'public.wt_files' in the schema cache"})
        if request.method == 'GET':
            rows = [self.rows[p] for p in sorted(self.rows)]
            if request.url.params.get('limit'):
                rows = rows[:int(request.url.params['limit'])]
            start, stop = 0, len(rows)
            rng = request.headers.get('range')
            if rng:
                m = re.fullmatch(r'(\d+)-(\d+)', rng)
                assert m and request.headers.get('range-unit') == 'items', rng
                start, stop = int(m[1]), int(m[2]) + 1
            if self.range_416 and start >= len(rows) and start > 0:
                return httpx.Response(416, json={'code': 'PGRST103', 'message': 'Requested range not satisfiable'})
            page = rows[start:min(stop, start + self.max_rows)]
            partial = (start, start + len(page)) != (0, len(rows))
            return httpx.Response(206 if partial else 200, json=page)
        if request.method == 'POST':
            assert request.url.params.get('on_conflict') == 'path'
            assert request.headers.get('prefer') == 'resolution=merge-duplicates,return=minimal'
            batch = json.loads(request.content)
            for row in batch:
                if not (re.fullmatch(r'[0-9a-f]{40}', str(row.get('sha1'))) and isinstance(row.get('size'), int) and row['size'] >= 0
                        and isinstance(row.get('parts'), int) and row['parts'] >= 1 and isinstance(row.get('path'), str)):
                    return httpx.Response(400, json={'code': '23514', 'message': 'new row violates check constraint'})
            for row in batch:
                self.rows[row['path']] = {'updated_at': datetime.now(UTC).isoformat(), **row}
            return httpx.Response(201)
        if request.method == 'DELETE':
            assert request.headers.get('prefer') == 'return=minimal'
            for p in parse_in(request.url.params['path']):
                self.rows.pop(p, None)
            return httpx.Response(204)
        return httpx.Response(405)


# ============================================================================================================ helpers
def new_client(fake: FakeSupabase, sleeps: list[float] | None = None, key: str = KEY, **kw: Any) -> SupabaseClient:
    return SupabaseClient(URL, key, 'walkthrough', 'wt_files', transport=fake.transport(),
                          sleep=sleeps.append if sleeps is not None else (lambda s: None), **kw)


def new_engine(root: Path, fake: FakeSupabase, **kw: Any) -> SyncEngine:
    kw.setdefault('lock', None)
    return SyncEngine(root, new_client(fake), **kw)


def new_store(root: Path, fake: FakeSupabase, sleeps: list[float] | None = None, **kw: Any) -> SyncedStore:
    kw.setdefault('debounce_s', 0.02)
    kw.setdefault('retry_s', 0.05)
    kw.setdefault('full_every_s', 3600.0)
    return SyncedStore(root, new_client(fake, sleeps), **kw)


def put(root: Path, rel: str, data: bytes | None = None) -> bytes:
    data = data if data is not None else f'content of {rel}\n'.encode()
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data)
    return data


def snapshot(root: Path) -> dict[str, bytes]:
    return {rel: (root / rel).read_bytes() for rel, _ in walk_synced(root)}


SYNCED_FILES = [
    'projects/alpha-one/meta.json',
    'projects/alpha-one/project-settings.json',
    f'projects/alpha-one/sources/{SHA_A}/source.json',
    f'projects/alpha-one/sources/{SHA_A}/original.dwg',
    'projects/alpha-one/versions/1/version.json',
    'projects/alpha-one/versions/1/model.json',
    'projects/alpha-one/versions/1/overrides.json',
    'projects/alpha-one/versions/1/assets/topview.png',
    'projects/alpha-one/versions/2/deleted.json',
    'projects/beta-two/meta.json',
    'projects/beta-two/versions/1/version.json',
    'projects/beta-two/versions/1/downloads/plan.ms',
    f'library/blobs/{"b" * 40}',
    'library/index.json',
    'mappings/office-a.json',
]
EXCLUDED_FILES = [
    '.lock', '.staging/abc-file', '.staging/abc-file.part', '.uploads/u0123456789abcdef01234567/session.json',
    '.uploads/u0123456789abcdef01234567/part-00001', 'projects/alpha-one/builds/20261104T101500-0a1b2c/build.json',
    'projects/alpha-one/builds/20261104T101500-0a1b2c/runs/0001-prepare/log.txt', 'projects/.del-1a2b3c4d/meta.json',
    'projects/alpha-one/versions/.staging-0123/version.json', 'projects/alpha-one/versions/.old-0123/version.json',
    'projects/alpha-one/versions/1/.tmp-ab12cd34-overrides.json', 'projects/alpha-one/meta.json.tmp-1234',
    'projects/alpha-one/versions/1/x.part', '.sync/pull/projects/alpha-one/meta.json', 'notes.txt', 'projects/alpha-one/notes.txt',
]


def make_tree(root: Path) -> dict[str, bytes]:
    files = {rel: put(root, rel) for rel in SYNCED_FILES}
    for rel in EXCLUDED_FILES:
        put(root, rel)
    return files


# ============================================================================================================ the synced set
@pytest.mark.parametrize('rel,expected', [
    # copied (design section 2, every row of the table)
    ('projects/bank/meta.json', True), ('projects/bank/project-settings.json', True),
    (f'projects/bank/sources/{SHA_A}/original.dwg', True), (f'projects/bank/sources/{SHA_A}/source.json', True),
    ('projects/bank/versions/1/version.json', True), ('projects/bank/versions/1/model.json', True),
    ('projects/bank/versions/1/overrides.json', True), ('projects/bank/versions/1/share.json', True),
    ('projects/bank/versions/1/project-data.json', True), ('projects/bank/versions/2/assets/topview.png', True),
    ('projects/bank/versions/2/downloads/plan.max.ms', True), ('projects/bank/versions/2/source/carried-edits.json', True),
    ('projects/bank/versions/3/deleted.json', True),                           # a tombstone too
    ('projects/bank/versions/2/assets/plan.tmp.png', True),                    # a person's file name, not a temp file
    ('library/index.json', True), (f'library/blobs/{SHA_A}', True), ('mappings/office-a.json', True),
    # not copied
    ('.lock', False), ('.staging/abc', False), ('.uploads/u1/session.json', False),
    ('projects/bank/builds/20261104T101500-0a1b2c/build.json', False),
    ('projects/bank/builds/20261104T101500-0a1b2c/runs/0001-prepare/log.txt', False),
    ('projects/.del-12345678/meta.json', False), ('projects/bank/versions/.staging-ab/version.json', False),
    ('projects/bank/versions/.old-ab/version.json', False), ('projects/bank/versions/1/.tmp-ab12cd34-overrides.json', False),
    ('projects/bank/versions/1/overrides.json.tmp-77', False), ('projects/bank/versions/1/x.tmp', False),
    ('projects/bank/versions/1/x.part', False), ('projects/bank/meta.json.tmp-9', False), ('.sync/log.jsonl', False),
    ('notes.txt', False), ('projects/bank/notes.txt', False), ('library/other.json', False), ('library/blobs/a/b', False),
    ('mappings/sub/x.json', False), ('mappings/readme.txt', False), ('projects/Bad_ID/meta.json', False),
    ('projects/b/meta.json', False), ('projects/bank/versions/01/version.json', False),
    ('projects/bank/versions/x/version.json', False), ('projects/bank/versions/1', False), ('projects/bank/sources/x', False),
    ('../x', False), ('/abs/x', False), ('projects//meta.json', False), ('projects\\bank\\meta.json', False), ('', False),
])
def test_the_synced_set_table(rel: str, expected: bool) -> None:
    assert synced(rel) is expected


def test_the_walk_finds_exactly_the_synced_set(tmp_path: Path) -> None:
    files = make_tree(tmp_path)
    assert sorted(rel for rel, _ in walk_synced(tmp_path)) == sorted(files)
    assert all(synced(rel) for rel in files) and not any(synced(rel) for rel in EXCLUDED_FILES)


# ============================================================================================================ push and pull
def test_push_then_pull_into_an_empty_folder_gives_the_same_bytes(tmp_path: Path) -> None:
    fake = FakeSupabase()
    src, dst = tmp_path / 'src', tmp_path / 'dst'
    files = make_tree(src)
    result = new_engine(src, fake).push()
    assert sorted(result.added) == sorted(files) and not result.changed and not result.removed
    assert set(fake.rows) == set(files)
    assert all(r['parts'] == 1 and re.fullmatch(r'[0-9a-f]{40}', r['sha1']) for r in fake.rows.values())
    pulled = new_engine(dst, fake).pull_into()
    assert pulled.files == len(files)
    assert snapshot(dst) == files == snapshot(src)
    assert {p.name for p in dst.iterdir()} <= {'projects', 'library', 'mappings', '.sync'}
    assert not (dst / '.sync' / 'pull').exists()                      # the staging folder is gone


def test_the_seeded_store_round_trips_through_the_fake(data_copy: Path, tmp_path: Path) -> None:
    fake = FakeSupabase()
    want = snapshot(data_copy)
    assert len(want) > 40
    new_engine(data_copy, fake).push()
    assert set(fake.rows) == set(want)
    dst = tmp_path / 'restored'
    new_engine(dst, fake).pull_into()
    assert snapshot(dst) == want
    assert [p.id for p in LocalStore(dst).list_projects()] == [p.id for p in LocalStore(data_copy).list_projects()]
    assert new_engine(data_copy, fake).check()[0] == []                # check: nothing wrong


def test_a_second_push_with_nothing_changed_sends_nothing(tmp_path: Path) -> None:
    fake = FakeSupabase()
    make_tree(tmp_path)
    eng = new_engine(tmp_path, fake)
    eng.push()
    before = len(fake.seen)
    result = eng.push()
    assert not result.did_something and len(fake.seen) == before       # not even a request: rows are kept in memory


def test_changes_are_added_changed_removed(tmp_path: Path) -> None:
    fake = FakeSupabase()
    make_tree(tmp_path)
    eng = new_engine(tmp_path, fake)
    eng.push()
    put(tmp_path, 'projects/alpha-one/meta.json', b'{"changed": true}\n')
    put(tmp_path, 'projects/alpha-one/versions/3/version.json')
    os.unlink(tmp_path / 'mappings/office-a.json')
    result = eng.push(refresh_rows=True)
    assert result.added == ['projects/alpha-one/versions/3/version.json']
    assert result.changed == ['projects/alpha-one/meta.json']
    assert result.removed == ['mappings/office-a.json']
    assert 'mappings/office-a.json' not in fake.rows
    assert fake.rows['projects/alpha-one/meta.json']['sha1'] == hashlib.sha1(b'{"changed": true}\n').hexdigest()


def test_the_same_bytes_are_stored_once(tmp_path: Path) -> None:
    fake = FakeSupabase()
    data = b'identical drawing bytes ' * 50
    for rel in (f'projects/alpha-one/sources/{SHA_A}/original.dwg', f'projects/beta-two/sources/{SHA_A}/original.dwg', f'library/blobs/{"c" * 40}'):
        put(tmp_path, rel, data)
    new_engine(tmp_path, fake).push()
    assert len(fake.rows) == 3 and len({r['sha1'] for r in fake.rows.values()}) == 1
    assert len(fake.blob_names()) == 1 and fake.uploads() == 1
    put(tmp_path, f'library/blobs/{"c" * 40}', data + b'!')           # one copy changes: a second blob, the first stays
    new_engine(tmp_path, fake).push()
    assert len(fake.blob_names()) == 2


def test_big_files_are_split_in_parts_and_joined_again(tmp_path: Path) -> None:
    fake = FakeSupabase(max_object=100)                              # as Free refuses an object over its limit
    src, dst = tmp_path / 'src', tmp_path / 'dst'
    big = bytes(range(256))                                          # 256 bytes: parts of 100, 100, 56
    exact, plus1 = b'x' * 100, b'y' * 101                            # one part; two parts
    files = {'projects/alpha-one/sources/' + SHA_A + '/original.dwg': put(src, 'projects/alpha-one/sources/' + SHA_A + '/original.dwg', big),
             'library/blobs/' + 'd' * 40: put(src, 'library/blobs/' + 'd' * 40, exact),
             'library/blobs/' + 'e' * 40: put(src, 'library/blobs/' + 'e' * 40, plus1)}
    new_engine(src, fake, part_bytes=100).push()
    parts = {p: fake.rows[p]['parts'] for p in files}
    assert sorted(parts.values()) == [1, 2, 3]
    big_sha = hashlib.sha1(big).hexdigest()
    assert {f'files/{big_sha}.p00{i}' for i in range(3)} <= fake.blob_names() and f'files/{big_sha}' not in fake.blob_names()
    assert f'files/{hashlib.sha1(exact).hexdigest()}' in fake.blob_names()          # exactly one part: the plain name
    assert all(len(v) <= 100 for v in fake.objects.values())
    assert blob_names(big_sha, 3) == [f'files/{big_sha}.p000', f'files/{big_sha}.p001', f'files/{big_sha}.p002']
    new_engine(dst, fake, part_bytes=100).pull_into()
    assert snapshot(dst) == files
    assert new_engine(src, fake, part_bytes=100).check()[0] == []


def test_the_default_part_size_is_45_mib() -> None:
    assert ss.PART_BYTES == 45 * 1024 * 1024
    eng = SyncEngine(Path('.'), new_client(FakeSupabase()))
    assert [eng.parts_for(n) for n in (0, 1, 45 * 1024 * 1024, 45 * 1024 * 1024 + 1, 300 * 1024 * 1024)] == [1, 1, 1, 2, 7]


def test_a_corrupt_blob_stops_the_pull_and_leaves_the_folder_empty(tmp_path: Path) -> None:
    fake = FakeSupabase(max_object=100)
    src, dst = tmp_path / 'src', tmp_path / 'dst'
    put(src, 'projects/alpha-one/meta.json')
    put(src, f'library/blobs/{"d" * 40}', bytes(range(250)))
    new_engine(src, fake, part_bytes=100).push()
    victim = next(n for n in fake.blob_names() if n.endswith('.p001'))
    fake.objects[victim] = b'z' * len(fake.objects[victim])           # same size, wrong bytes
    with pytest.raises(SyncError, match='not the file the table lists'):
        new_engine(dst, fake, part_bytes=100).pull_into()
    assert folder_is_empty(dst) and snapshot(dst) == {} and not (dst / '.sync' / 'pull').exists()
    del fake.objects[victim]                                          # a missing one
    with pytest.raises(SupabaseNotFound):
        new_engine(dst, fake, part_bytes=100).pull_into()
    assert folder_is_empty(dst)


# ============================================================================================================ a cut push
def test_a_push_cut_off_before_its_rows_changes_nothing_a_pull_sees(tmp_path: Path) -> None:
    fake = FakeSupabase()
    src, dst = tmp_path / 'src', tmp_path / 'dst'
    old = make_tree(src)
    eng = new_engine(src, fake)
    eng.push()
    put(src, 'projects/alpha-one/meta.json', b'{"new": 1}\n')
    put(src, 'projects/gamma-three/meta.json', b'{"added": 1}\n')
    os.unlink(src / 'projects/beta-two/meta.json')
    fake.fail('POST', '/rest/v1', exc=httpx.ConnectError('the network went away'))    # the blobs go up, the rows do not
    with pytest.raises(SupabaseUnreachable):
        eng.push()
    assert fake.uploads() > len(old) - 5                                              # the new blobs are there (only extra)
    seen = new_engine(tmp_path / 'dst', fake).pull_into()
    assert seen.files == len(old) and snapshot(dst) == old                            # a pull sees exactly the old state
    fake.heal()
    uploads = fake.uploads()
    result = eng.push()
    assert fake.uploads() == uploads                                                  # the blobs are not sent twice
    assert result.added == ['projects/gamma-three/meta.json'] and result.removed == ['projects/beta-two/meta.json']


def test_a_cut_between_the_upsert_and_the_delete_brings_a_removed_file_back_until_the_next_push(tmp_path: Path) -> None:
    fake = FakeSupabase()
    src, dst = tmp_path / 'src', tmp_path / 'dst'
    old = make_tree(src)
    eng = new_engine(src, fake)
    eng.push()
    os.unlink(src / 'mappings/office-a.json')
    put(src, 'projects/alpha-one/project-settings.json', b'{"changed": 2}\n')
    fake.fail('DELETE', '/rest/v1', exc=httpx.ConnectError('cut'))
    with pytest.raises(SupabaseUnreachable):
        eng.push()
    assert fake.count('POST', '/rest/v1') == 2 and fake.count('DELETE', '/rest/v1') == 3  # two requests, not one transaction
    assert 'mappings/office-a.json' in fake.rows                                         # the delete did not happen
    new_engine(dst, fake).pull_into()
    assert snapshot(dst)['mappings/office-a.json'] == old['mappings/office-a.json']      # a pull brings it back
    assert snapshot(dst)['projects/alpha-one/project-settings.json'] == b'{"changed": 2}\n'
    fake.heal()
    eng.push()
    assert 'mappings/office-a.json' not in fake.rows                                     # the next push removes the row again


# ============================================================================================================ the delete guard
@pytest.mark.parametrize('rows,removed,refused', [(10, 5, False), (10, 6, True), (10, 10, True), (1, 1, True), (3, 1, False), (3, 2, True)])
def test_the_delete_guard(tmp_path: Path, rows: int, removed: int, refused: bool) -> None:
    fake = FakeSupabase()
    for i in range(rows):
        put(tmp_path, f'projects/proj-{i:02d}/meta.json')
    eng = new_engine(tmp_path, fake)
    eng.push()
    for i in range(removed):
        os.unlink(tmp_path / f'projects/proj-{i:02d}/meta.json')
    if refused:
        with pytest.raises(DeleteGuardRefused, match='local copy looks emptied'):
            eng.push(refresh_rows=True)
        assert len(fake.rows) == rows                                                    # nothing was removed
        assert fake.count('DELETE', '/rest/v1') == 0
        assert eng.push(allow_deletes=True, refresh_rows=True).removed                   # --allow-deletes
        assert len(fake.rows) == rows - removed
    else:
        eng.push(refresh_rows=True)
        assert len(fake.rows) == rows - removed


def test_a_wrong_or_empty_data_folder_never_empties_supabase(tmp_path: Path) -> None:
    fake = FakeSupabase()
    for i in range(8):
        put(tmp_path / 'right', f'projects/proj-{i:02d}/meta.json')
    new_engine(tmp_path / 'right', fake).push()
    (tmp_path / 'empty').mkdir()
    put(tmp_path / 'other', 'projects/stranger-one/meta.json')                          # another store: one unrelated project
    for wrong in (tmp_path / 'empty', tmp_path / 'other', tmp_path / 'missing'):
        with pytest.raises(DeleteGuardRefused):
            new_engine(wrong, fake).push()
        assert len(fake.rows) == 8


def test_the_stores_own_deletes_are_not_blocked_by_the_guard(tmp_path: Path) -> None:
    fake = FakeSupabase()
    store = new_store(tmp_path, fake)
    store.create_project(NewProject(id='big-one', name='Big', short_name='Big', source_kind='cad'))
    store.create_project(NewProject(id='small-one', name='Small', short_name='Small', source_kind='cad'))
    for i in range(12):
        put(tmp_path, f'projects/big-one/sources/{i:040x}/original.dwg', f'drawing {i}'.encode())
    store.engine.push()
    assert len(fake.rows) == 14
    store.delete_project('big-one')                                                      # 13 of 14 rows go, on purpose
    store.engine.push()
    assert set(fake.rows) == {'projects/small-one/meta.json'}
    put(tmp_path, 'projects/third-one/meta.json')
    for i in range(2):
        put(tmp_path, f'projects/third-one/sources/{i:040x}/original.dwg')
    store.engine.push()
    assert len(fake.rows) == 4
    shutil.rmtree(tmp_path / 'projects' / 'third-one')                                   # not through the store: the guard holds
    shutil.rmtree(tmp_path / 'projects' / 'small-one')
    with pytest.raises(DeleteGuardRefused):
        store.engine.push()


# ============================================================================================================ the store's methods
MUTATING = sorted({n for proto in (Store, LibraryStore) for n, v in vars(proto).items()
                   if callable(v) and n.startswith(ss.PUSH_PREFIXES)})
ASKS_BY_READING = ('write_project_meta', 'commit_version')                               # LocalStore's own (see SB.md)
READS = ('get_project', 'list_projects', 'read_overrides', 'asset', 'download', 'read_share', 'find_share', 'read_library',
         'library_blob', 'get_source', 'source_path', 'project_settings', 'list_offices', 'get_office', 'read_json_bytes', 'exclusive')
EXCLUDED_ONLY = ('stage', 'new_version_staging', 'discard_staging', 'join_upload', 'clean_uploads', 'new_run_dir', 'run_dir',
                 'build_dir', 'remove_run', 'remove_build_dir', 'check_path', 'deepest_run_path', 'version_file_path')


def test_every_mutating_method_of_both_protocols_is_wrapped() -> None:
    assert len(MUTATING) >= 17
    design = {'write_overrides', 'create_project', 'create_version', 'write_project_settings', 'write_office', 'store_source',
              'delete_project', 'delete_version', 'put_share', 'delete_share', 'write_library', 'put_library_blob'}
    assert design <= set(MUTATING)                                  # the design's own list is all found by the prefix rule
    for name in [*MUTATING, *ASKS_BY_READING]:
        assert getattr(getattr(SyncedStore, name), '_asks_for_push', False), f'{name} does not ask for a push'
        assert name in ss.PUSH_AFTER
    for name in READS:
        assert not getattr(getattr(SyncedStore, name), '_asks_for_push', False), name
    for name in EXCLUDED_ONLY:                                      # they touch only .staging, .uploads, builds/**: nothing to push
        assert not getattr(getattr(SyncedStore, name), '_asks_for_push', False), name
    assert ss.EXTRA_PUSH_METHODS == ASKS_BY_READING
    assert set(ss.PUSH_AFTER) == {*MUTATING, *ASKS_BY_READING}


@pytest.mark.parametrize('name', [*MUTATING, *ASKS_BY_READING])
def test_a_method_asks_for_a_push_after_it_succeeds_and_not_when_it_fails(name: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    store = new_store(tmp_path / 'd', FakeSupabase())
    monkeypatch.setattr(LocalStore, name, lambda self, *a, **k: 'done')
    assert ss._asks_for_push(name)(store) == 'done'
    assert store.push_requests == 1 and store._pending_at is not None

    def boom(self: Any, *a: Any, **k: Any) -> None:
        raise RuntimeError('no')
    monkeypatch.setattr(LocalStore, name, boom)
    with pytest.raises(RuntimeError):
        ss._asks_for_push(name)(store)
    assert store.push_requests == 1


def test_real_changes_reach_supabase_within_a_second(data_copy: Path) -> None:
    fake = FakeSupabase()
    store = new_store(data_copy, fake)
    assert store.start() == 'pushing'
    assert store.wait_idle(20)
    assert set(fake.rows) == set(snapshot(data_copy))
    store.write_overrides('bank-sampeng', 2, {'chair': 480})
    assert store.wait_idle(10)
    path = 'projects/bank-sampeng/versions/2/overrides.json'
    assert fake.rows[path]['sha1'] == hashlib.sha1((data_copy / path).read_bytes()).hexdigest()
    code = 'Q' * 32
    store.put_share('bank-sampeng', 2, ShareRecord(code=code, created_at='2026-12-14T09:00:00Z'))
    assert store.wait_idle(10) and 'projects/bank-sampeng/versions/2/share.json' in fake.rows
    store.delete_share('bank-sampeng', 2)
    assert store.wait_idle(10) and 'projects/bank-sampeng/versions/2/share.json' not in fake.rows
    store.create_project(NewProject(id='new-one', name='New', short_name='New', source_kind='cad'))
    store.put_library_blob(hashlib.sha1(b'texture').hexdigest(), b'texture')
    assert store.wait_idle(10)
    assert 'projects/new-one/meta.json' in fake.rows and f'library/blobs/{hashlib.sha1(b"texture").hexdigest()}' in fake.rows
    store.delete_version('bank-sampeng', 1)
    assert store.wait_idle(10)
    assert 'projects/bank-sampeng/versions/1/deleted.json' in fake.rows and 'projects/bank-sampeng/versions/1/model.json' not in fake.rows
    assert store.stop()
    assert new_engine(data_copy, fake).check()[0] == []


# ============================================================================================================ the thread
def test_a_failed_push_is_retried(tmp_path: Path) -> None:
    fake = FakeSupabase()
    sleeps: list[float] = []
    put(tmp_path, 'projects/alpha-one/meta.json')
    fake.fail('POST', '/rest/v1', times=3, status=503)                # all three tries of the first rows request
    store = new_store(tmp_path, fake, sleeps)
    store.start()
    assert store.wait_idle(10)
    assert set(fake.rows) == {'projects/alpha-one/meta.json'}
    assert sleeps[:2] == [1.0, 3.0]                                   # the back-off between the tries
    lines = [json.loads(line) for line in (tmp_path / '.sync' / 'log.jsonl').read_text(encoding='utf-8').splitlines()]
    assert [line['ok'] for line in lines] == [False, True]
    assert '503' in lines[0]['error'] or 'could not be reached' in lines[0]['error']
    assert lines[1]['added'] == ['projects/alpha-one/meta.json']
    store.stop()


def test_nothing_the_staff_do_is_refused_while_supabase_is_down(tmp_path: Path) -> None:
    fake = FakeSupabase()
    fake.fail('*', '/', exc=httpx.ConnectError('no route to host'))
    put(tmp_path, 'projects/alpha-one/meta.json')
    store = new_store(tmp_path, fake)
    assert store.start() == 'pushing'
    meta = store.create_project(NewProject(id='made-offline', name='M', short_name='M', source_kind='cad'))
    assert meta.id == 'made-offline' and store.get_project('made-offline').name == 'M'
    store.write_project_meta(meta.model_copy(update={'name': 'Renamed'}))
    log = tmp_path / '.sync' / 'log.jsonl'
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline and (not log.exists() or log.read_text(encoding='utf-8').count('"ok": false') < 3):
        time.sleep(0.02)                                              # it keeps trying, once per retry period
    assert log.read_text(encoding='utf-8').count('"ok": false') >= 3
    assert store.get_project('made-offline').name == 'Renamed' and not fake.rows
    fake.heal()
    assert store.wait_idle(10) and 'projects/made-offline/meta.json' in fake.rows
    store.stop()


def test_changes_of_one_second_make_one_push(tmp_path: Path) -> None:
    fake = FakeSupabase()
    put(tmp_path, 'projects/alpha-one/meta.json')
    store = new_store(tmp_path, fake, debounce_s=0.5)
    store.start()
    assert store.wait_idle(10)
    before = fake.count('POST', '/rest/v1')
    for i in range(10):
        put(tmp_path, f'projects/alpha-one/sources/{i:040x}/original.dwg')
        store.request_push()
    assert store.wait_idle(10)
    assert fake.count('POST', '/rest/v1') - before == 1 and len(fake.rows) == 11
    store.stop()


def test_a_push_never_runs_twice_at_once(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeSupabase()
    put(tmp_path, 'projects/alpha-one/meta.json')
    store = new_store(tmp_path, fake, debounce_s=0.01)
    state = {'now': 0, 'peak': 0}
    guard = threading.Lock()
    original = store.engine._push

    def slow(*a: Any, **k: Any) -> Any:
        with guard:
            state['now'] += 1
            state['peak'] = max(state['peak'], state['now'])
        try:
            time.sleep(0.05)
            return original(*a, **k)
        finally:
            with guard:
                state['now'] -= 1
    monkeypatch.setattr(store.engine, '_push', slow)
    store.start()
    workers = [threading.Thread(target=store.engine.push) for _ in range(4)]
    for t in workers:
        t.start()
    for i in range(10):
        put(tmp_path, f'projects/alpha-one/sources/{i:040x}/original.dwg')
        store.request_push()
        time.sleep(0.01)
    for t in workers:
        t.join()
    assert store.wait_idle(10)
    assert state['peak'] == 1 and len(fake.rows) == 11
    store.stop()


def test_a_full_push_catches_a_file_no_method_wrote(tmp_path: Path) -> None:
    fake = FakeSupabase()
    put(tmp_path, 'projects/alpha-one/meta.json')
    store = new_store(tmp_path, fake, full_every_s=0.2)
    store.start()
    assert store.wait_idle(10)
    put(tmp_path, 'projects/alpha-one/versions/9/version.json')       # written by something that is not a store method (the seed)
    deadline = time.monotonic() + 10
    while 'projects/alpha-one/versions/9/version.json' not in fake.rows and time.monotonic() < deadline:
        time.sleep(0.05)
    assert 'projects/alpha-one/versions/9/version.json' in fake.rows
    store.stop()


def test_the_shutdown_push_sends_what_is_pending_and_is_bounded(tmp_path: Path) -> None:
    fake = FakeSupabase()
    put(tmp_path, 'projects/alpha-one/meta.json')
    store = new_store(tmp_path, fake, debounce_s=60.0)
    store.start()
    store.write_office(OfficeMapping.model_validate({'format': 'office-mapping/1', 'id': 'office-a', 'name': 'A',
                                                     'createdAt': '2026-12-14T09:00:00Z', 'updatedAt': '2026-12-14T09:00:00Z',
                                                     'layers': {}, 'furnitureWords': {}}))
    put(tmp_path, 'projects/alpha-one/versions/9/version.json')
    t0 = time.monotonic()
    assert store.stop(timeout=10.0) is True
    assert 'projects/alpha-one/versions/9/version.json' in fake.rows and 'mappings/office-a.json' in fake.rows
    # a Supabase that hangs: the stop waits at most its limit
    hung = FakeSupabase()
    hung.fail('*', '/', status=200, delay=3.0, body='[]')
    put(tmp_path / 'hung', 'projects/alpha-one/meta.json')
    slow = new_store(tmp_path / 'hung', hung, debounce_s=60.0)
    slow.start()
    t1 = time.monotonic()
    assert slow.stop(timeout=0.4) is False
    assert time.monotonic() - t1 < 2.5 and time.monotonic() - t0 < 20


def test_a_file_open_elsewhere_is_left_for_the_next_round(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeSupabase()
    files = make_tree(tmp_path)
    eng = new_engine(tmp_path, fake)
    eng.push()
    locked = 'projects/alpha-one/versions/1/model.json'
    put(tmp_path, locked, b'{"new": "model"}\n')
    put(tmp_path, 'projects/alpha-one/versions/4/version.json')
    real_open = builtins.open

    def open_(file: Any, *a: Any, **k: Any) -> Any:
        if str(file).replace('\\', '/').endswith(locked):
            raise PermissionError(13, 'The process cannot access the file because it is being used by another process')
        return real_open(file, *a, **k)
    monkeypatch.setattr(builtins, 'open', open_)
    result = eng.push()
    assert result.skipped == [locked] and result.added == ['projects/alpha-one/versions/4/version.json']
    assert not result.changed and not result.removed                  # neither a change nor a removal of the locked file
    assert fake.rows[locked]['sha1'] == hashlib.sha1(files[locked]).hexdigest()
    monkeypatch.undo()
    assert eng.push().changed == [locked]
    last = json.loads((tmp_path / '.sync' / 'log.jsonl').read_text(encoding='utf-8').splitlines()[-2])
    assert last['skipped'] == [locked]                                # the skip is in the log


def test_a_changed_file_of_the_same_size_is_seen_and_an_old_one_is_not_hashed_again(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    eng = new_engine(tmp_path, FakeSupabase())
    rel = 'projects/alpha-one/meta.json'
    put(tmp_path, rel, b'aaaa')
    assert eng.scan().local[rel].sha1 == hashlib.sha1(b'aaaa').hexdigest()
    put(tmp_path, rel, b'bbbb')                                       # same size, a moment later (the racy-file rule)
    assert eng.scan().local[rel].sha1 == hashlib.sha1(b'bbbb').hexdigest()
    old = time.time() - 60
    os.utime(tmp_path / rel, (old, old))
    eng.scan()
    calls: list[int] = []
    real = ss.sha1_hex
    monkeypatch.setattr(ss, 'sha1_hex', lambda data: calls.append(1) or real(data))
    eng.scan()
    eng.scan()
    assert calls == []                                                # an old file keeps its hash by (size, mtime)


def test_a_big_changed_file_is_hashed_outside_the_lock(tmp_path: Path) -> None:
    held: list[bool] = []
    state = {'inside': False}

    class Spy:
        def __enter__(self) -> None:
            state['inside'] = True

        def __exit__(self, *a: object) -> None:
            state['inside'] = False
    eng = new_engine(tmp_path, FakeSupabase(), lock=Spy, small_bytes=50)
    put(tmp_path, 'projects/alpha-one/meta.json', b'small')
    put(tmp_path, f'library/blobs/{"f" * 40}', b'B' * 500)
    real = ss.sha1_file

    def watching(path: Path) -> str:
        held.append(state['inside'])
        return real(path)
    ss.sha1_file = watching                                          # type: ignore[assignment]
    try:
        scan = eng.scan()
    finally:
        ss.sha1_file = real                                          # type: ignore[assignment]
    assert held == [False] and len(scan.local) == 2


# ============================================================================================================ start
def test_a_start_with_an_empty_folder_pulls_and_with_projects_pushes(data_copy: Path, tmp_path: Path) -> None:
    fake = FakeSupabase()
    want = snapshot(data_copy)
    new_engine(data_copy, fake).push()
    empty = tmp_path / 'fresh'
    empty.mkdir()
    store = new_store(empty, fake)
    gets = fake.count('GET', '/storage/')
    assert store.start() == 'pulled'
    assert snapshot(empty) == want and fake.count('GET', '/storage/') > gets
    assert store.list_projects() and store.wait_idle(5)
    assert fake.uploads() == len({hashlib.sha1(v).hexdigest() for v in want.values()})   # the pull uploaded nothing more
    store.stop()
    # a folder with projects is served at once and pushed in the background (no blob is downloaded)
    other = FakeSupabase()
    mine = new_store(data_copy, other)
    assert mine.start() == 'pushing'
    assert mine.wait_idle(20) and set(other.rows) == set(want)
    assert other.count('GET', '/storage/') == 0
    mine.stop()


def test_the_start_and_the_pushes_say_what_they_do_in_the_servers_window(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    fake = FakeSupabase()
    put(tmp_path / 'full', 'projects/alpha-one/meta.json')
    store = new_store(tmp_path / 'full', fake)
    store.start()
    assert store.wait_idle(10)
    store.stop()
    err = capsys.readouterr().err
    assert "sync: this PC's folder is the working copy" in err and 'sync: sent to Supabase: 1 added, 0 changed, 0 removed' in err
    (tmp_path / 'empty').mkdir()
    again = new_store(tmp_path / 'empty', fake)
    again.start()
    again.stop()
    assert 'sync: the empty data folder was filled from Supabase: 1 files' in capsys.readouterr().err


def test_a_failed_pull_stops_the_start(tmp_path: Path) -> None:
    fake = FakeSupabase(key='another-key')                           # the server's key is wrong: 401
    (tmp_path / 'fresh').mkdir()
    store = new_store(tmp_path / 'fresh', fake)
    with pytest.raises(SupabaseDenied, match='401'):
        store.start()
    assert store._thread is None and folder_is_empty(tmp_path / 'fresh')


def test_the_app_pulls_at_start_and_pushes_at_stop(data_copy: Path, tmp_path: Path, template_file: Path) -> None:
    fake = FakeSupabase()
    new_engine(data_copy, fake).push()
    empty = tmp_path / 'fresh'
    empty.mkdir()
    settings = api_settings(empty, template_file, store='supabase', supabase_url=URL, supabase_secret_key=KEY)
    app = create_app(settings, supabase_transport=fake.transport())
    assert isinstance(app.state.store, SyncedStore) and app.state.sync is app.state.store
    requests = len(fake.seen)
    assert app.state.store._thread is None                           # create_app alone starts no thread ...
    assert len(fake.seen) == requests                                # ... and touches no network
    with TestClient(app, base_url=BASE_URL) as c:
        listed = c.get('/api/projects').json()['projects']
        assert {p['id'] for p in listed} >= {'bank-sampeng', 'presidential-suite'}
        app.state.store.debounce_s = 60.0                            # so only the shutdown push can send the next change
        app.state.store.put_share('bank-sampeng', 2, ShareRecord(code='Z' * 32, created_at='2026-12-14T09:00:00Z'))
        assert 'projects/bank-sampeng/versions/2/share.json' not in fake.rows
    assert 'projects/bank-sampeng/versions/2/share.json' in fake.rows


def test_the_app_does_not_start_when_the_pull_fails(tmp_path: Path, template_file: Path) -> None:
    fake = FakeSupabase(key='another-key')
    (tmp_path / 'fresh').mkdir()
    settings = api_settings(tmp_path / 'fresh', template_file, store='supabase', supabase_url=URL, supabase_secret_key=KEY)
    with pytest.raises(SupabaseDenied) as info, TestClient(create_app(settings, supabase_transport=fake.transport()), base_url=BASE_URL):
        pass
    assert KEY not in str(info.value)


def test_unset_store_is_todays_local_store(data_copy: Path, template_file: Path) -> None:
    app = create_app(api_settings(data_copy, template_file))
    assert type(app.state.store) is LocalStore and app.state.sync is None
    with TestClient(app, base_url=BASE_URL) as c:
        assert c.get('/api/projects').status_code == 200


# ============================================================================================================ pull refusals
def test_a_pull_refuses_a_folder_that_is_not_empty(tmp_path: Path) -> None:
    fake = FakeSupabase()
    make_tree(tmp_path / 'src')
    new_engine(tmp_path / 'src', fake).push()
    dst = tmp_path / 'dst'
    mine = put(dst, 'projects/mine-one/meta.json', b'my own data\n')
    with pytest.raises(SyncError, match='fills an empty folder only'):
        new_engine(dst, fake).pull_into()
    assert snapshot(dst) == {'projects/mine-one/meta.json': mine}      # untouched
    put(tmp_path / 'notes', 'readme.txt')                              # any other file counts too
    with pytest.raises(SyncError, match='empty folder'):
        new_engine(tmp_path / 'notes', fake).pull_into()
    (tmp_path / 'scratch' / '.sync').mkdir(parents=True)               # only the store's scratch names: empty
    (tmp_path / 'scratch' / '.lock').write_bytes(b'')
    assert new_engine(tmp_path / 'scratch', fake).pull_into().files > 0


@pytest.mark.parametrize('bad', ['../escape.txt', '/etc/passwd', 'C:/Windows/evil.txt', 'c:evil', 'projects/../../escape.txt',
                                 'projects\\alpha-one\\meta.json', 'projects/alpha-one/./meta.json', 'projects/alpha-one/meta.json/..',
                                 'projects//alpha-one/meta.json', ' projects/alpha-one/meta.json', 'projects/alpha-one/sources/a:b/x',
                                 'projects/alpha-one/versions/1/CON', 'projects/alpha-one/versions/1/x.', '', 'a\x00b', '//server/share/x'])
def test_a_pull_refuses_a_row_path_that_escapes_the_folder(tmp_path: Path, bad: str) -> None:
    fake = FakeSupabase()
    src = tmp_path / 'src'
    make_tree(src)
    new_engine(src, fake).push()
    fake.rows[bad] = {'path': bad, 'sha1': SHA_A, 'size': 3, 'parts': 1, 'updated_at': '2026-12-14T00:00:00Z'}
    dst = tmp_path / 'inner' / 'dst'
    with pytest.raises(UnsafeRowPath):
        new_engine(dst, fake).pull_into()
    assert snapshot(dst) == {} and not (dst / 'projects').exists()     # nothing was written, in the folder or outside it
    assert not (tmp_path / 'escape.txt').exists() and not (tmp_path / 'inner' / 'escape.txt').exists()
    with pytest.raises(UnsafeRowPath):
        safe_rel(bad)


def test_rows_that_are_not_files_of_this_store_are_skipped_not_followed(tmp_path: Path) -> None:
    fake = FakeSupabase()
    src = tmp_path / 'src'
    files = make_tree(src)
    new_engine(src, fake).push()
    fake.rows['notes.txt'] = {'path': 'notes.txt', 'sha1': SHA_A, 'size': 3, 'parts': 1}   # safe, but not in the synced set
    res = new_engine(tmp_path / 'dst', fake).pull_into()
    assert res.skipped == 1 and snapshot(tmp_path / 'dst') == files and not (tmp_path / 'dst' / 'notes.txt').exists()


def test_check_gc_and_orphans(tmp_path: Path) -> None:
    fake = FakeSupabase()
    make_tree(tmp_path)
    eng = new_engine(tmp_path, fake)
    eng.push()
    assert eng.check() == ([], [])
    fake.objects['files/' + 'ab' * 20] = b'orphan, young'
    fake.objects['files/' + 'cd' * 20] = b'orphan, old'
    fake.created['files/' + 'cd' * 20] = datetime.now(UTC) - timedelta(days=45)
    problems, notes = eng.check()
    assert problems == [] and len(notes) == 1 and '2 object(s)' in notes[0]
    assert eng.gc(days=30) == ['files/' + 'cd' * 20]                  # only the old one: the undo window
    assert 'files/' + 'ab' * 20 in fake.objects and 'files/' + 'cd' * 20 not in fake.objects
    victim = next(iter(fake.blob_names() - {'files/' + 'ab' * 20}))
    del fake.objects[victim]
    os.unlink(tmp_path / 'mappings/office-a.json')
    problems, _ = eng.check()
    assert any('missing in Storage' in p for p in problems) and any('not in Supabase' in p or 'not on this PC' in p for p in problems)
    emptied = FakeSupabase()
    emptied.objects['files/' + 'ab' * 20] = b'x'
    with pytest.raises(SyncError, match='no rows'):
        new_engine(tmp_path, emptied).gc(days=0)


# ============================================================================================================ the log
def test_the_log_has_one_line_per_push_and_is_not_synced(tmp_path: Path) -> None:
    fake = FakeSupabase()
    make_tree(tmp_path)
    eng = new_engine(tmp_path, fake)
    eng.push()
    eng.push()                                                        # nothing to do: no line
    put(tmp_path, 'projects/alpha-one/meta.json', b'x\n')
    eng.push()
    lines = [json.loads(line) for line in (tmp_path / '.sync' / 'log.jsonl').read_text(encoding='utf-8').splitlines()]
    assert len(lines) == 2 and all(line['ok'] for line in lines)
    assert set(lines[0]) >= {'time', 'added', 'changed', 'removed', 'bytes', 'ok'} and len(lines[0]['added']) == len(SYNCED_FILES)
    assert lines[1]['changed'] == ['projects/alpha-one/meta.json'] and lines[1]['bytes'] == 2
    assert not synced('.sync/log.jsonl') and 'time' in lines[0]


def test_the_log_keeps_the_sha1_a_removed_or_changed_file_had(tmp_path: Path) -> None:
    """The review FVR, R6-7: the 30 days a removed blob is kept are of use only when the log says which blob a path had."""
    fake = FakeSupabase()
    make_tree(tmp_path)
    eng = new_engine(tmp_path, fake)
    eng.push()
    old_meta = hashlib.sha1((tmp_path / 'projects/alpha-one/meta.json').read_bytes()).hexdigest()
    gone = sorted(p for p in fake.rows if p.startswith('projects/') and p != 'projects/alpha-one/meta.json')[0]
    old_gone = fake.rows[gone]['sha1']
    put(tmp_path, 'projects/alpha-one/meta.json', b'changed\n')
    os.unlink(tmp_path / gone)
    eng.push()
    last = json.loads((tmp_path / '.sync' / 'log.jsonl').read_text(encoding='utf-8').splitlines()[-1])
    assert last['removed'] == [gone] and last['changed'] == ['projects/alpha-one/meta.json']
    assert last['previous'] == {gone: old_gone, 'projects/alpha-one/meta.json': old_meta}
    assert fake.objects.get(f'files/{old_gone}') is not None                    # the blob is still there to get back


# ============================================================================================================ the key
def texts_of(exc: BaseException) -> str:
    return '\n'.join([str(exc), repr(exc), ''.join(traceback.format_exception(exc)), str(getattr(exc, '__cause__', ''))])


@pytest.mark.parametrize('key', [KEY, 'plain-key-with-no-known-shape-0123456789abcdef'])
def test_the_key_is_in_no_error_exception_repr_log_or_output(tmp_path: Path, caplog: pytest.LogCaptureFixture, key: str) -> None:
    fake = FakeSupabase(key=key)
    leaks: list[str] = []
    for rule in (dict(exc=httpx.ConnectError(f'refused while sending apikey: {key}')),
                 dict(status=500, body=f'{{"hint": "{key}"}}'), dict(status=400, body=f'{{"message": "bad key {key}"}}'),
                 dict(exc=httpx.ReadTimeout(f'timed out for {key}'))):
        fake.heal()
        fake.fail('*', '/', **rule)
        client = new_client(fake, key=key)
        for call in (client.read_rows, lambda: client.upload('files/' + SHA_A, b'x'), lambda: client.download('files/' + SHA_A),
                     lambda: client.upsert_rows([Row('a', SHA_A, 1)]), lambda: client.delete_rows(['a']), client.list_objects):
            with pytest.raises(SupabaseError) as info:
                call()
            leaks.append(texts_of(info.value))
        assert key not in repr(client) and key not in str(client.__dict__.get('url'))
    # through the engine and the store: the log file and the logging module
    put(tmp_path, 'projects/alpha-one/meta.json')
    fake.heal()
    fake.fail('*', '/', exc=httpx.ConnectError(f'down: {key}'))
    store = SyncedStore(tmp_path, new_client(fake, key=key), debounce_s=0.01, retry_s=0.05, full_every_s=3600)
    with caplog.at_level(logging.DEBUG):
        store.start()
        time.sleep(0.4)
        store.stop(timeout=2.0)
    leaks.append(caplog.text)
    leaks.append((tmp_path / '.sync' / 'log.jsonl').read_text(encoding='utf-8'))
    leaks.extend([repr(store), repr(store.engine), repr(store.engine.client)])
    with pytest.raises(SupabaseUnreachable) as info:
        store.engine.push()
    leaks.append(texts_of(info.value))
    assert 'down' in leaks[-1] or 'reached' in leaks[-1]
    assert not [t for t in leaks if key in t], 'the key leaked'
    assert '***' in ''.join(leaks)                                    # it was there to hide


def test_the_key_never_appears_in_the_commands_output(tmp_path: Path) -> None:
    fake = FakeSupabase(table=False)
    env = tmp_path / 'hosting.env'
    env.write_text(f'SUPABASE_URL={URL}\nSUPABASE_SECRET_KEY={KEY}\nWALKTHROUGH_DATA_DIR={tmp_path / "data"}\n', encoding='utf-8')
    make_tree(tmp_path / 'data')
    out: list[str] = []
    for command in (['setup'], ['status'], ['push'], ['check'], ['gc'], ['pull', '--data', str(tmp_path / 'restore')], ['setup']):
        fake.heal()
        if command == ['setup'] and out:                              # the second setup: the key is refused
            fake.fail('*', '/', status=401, body=f'{{"message": "{KEY}"}}')
        run = ss.run_command([*command, '--env-file', str(env)], out=out.append, transport=fake.transport(), sleep=lambda s: None)
        assert run in (0, 1)
    fake.heal()
    fake.fail('*', '/', exc=httpx.ConnectError(f'{KEY}'))
    ss.run_command(['status', '--env-file', str(env)], out=out.append, transport=fake.transport(), sleep=lambda s: None)
    assert out and not [line for line in out if KEY in line]


# ============================================================================================================ settings
def test_supabase_without_the_url_or_the_key_stops_the_start_with_a_plain_message() -> None:
    for env, needle in [({'WALKTHROUGH_STORE': 'supabase', 'SUPABASE_SECRET_KEY': KEY}, 'SUPABASE_URL'),
                        ({'WALKTHROUGH_STORE': 'supabase', 'SUPABASE_URL': URL}, 'SUPABASE_SECRET_KEY'),
                        ({'WALKTHROUGH_STORE': 'supabase'}, 'SUPABASE_URL'),
                        ({'WALKTHROUGH_STORE': 'supabase', 'SUPABASE_URL': URL, 'SUPABASE_SECRET_KEY': '   '}, 'SUPABASE_SECRET_KEY')]:
        with pytest.raises(ConfigError) as info:
            Settings.from_env(env)
        assert needle in str(info.value) and KEY not in str(info.value) and 'WALKTHROUGH_STORE=supabase' in str(info.value)
    for bad_url in ('http://abcdefghijklmnop.supabase.co', 'https://x.supabase.co/rest/v1', 'abcdefghijklmnop.supabase.co', 'ftp://x.co'):
        with pytest.raises(ConfigError, match='SUPABASE_URL must be'):
            Settings.from_env({'WALKTHROUGH_STORE': 'supabase', 'SUPABASE_URL': bad_url, 'SUPABASE_SECRET_KEY': KEY})
    with pytest.raises(ConfigError) as info:
        Settings.from_env({'WALKTHROUGH_STORE': 'supabase', 'SUPABASE_URL': URL, 'SUPABASE_SECRET_KEY': 'two words'})
    assert 'two words' not in str(info.value) and 'SUPABASE_SECRET_KEY' in str(info.value)
    with pytest.raises(ConfigError, match='WALKTHROUGH_STORE must be local or supabase'):
        Settings.from_env({'WALKTHROUGH_STORE': 'cloud'})
    with pytest.raises(ConfigError, match='SUPABASE_BUCKET'):
        Settings.from_env({'WALKTHROUGH_STORE': 'supabase', 'SUPABASE_URL': URL, 'SUPABASE_SECRET_KEY': KEY, 'SUPABASE_BUCKET': 'Bad Name'})
    with pytest.raises(ConfigError, match='SUPABASE_TABLE'):
        Settings.from_env({'WALKTHROUGH_STORE': 'supabase', 'SUPABASE_URL': URL, 'SUPABASE_SECRET_KEY': KEY, 'SUPABASE_TABLE': 'a;drop table x'})
    with pytest.raises(ConfigError):
        Settings(data_dir=Path('.'), offline_template=Path('.'), cors_origins=(), store='supabase')


def test_the_settings_read_the_five_variables_and_default_to_local() -> None:
    s = Settings.from_env({})
    assert (s.store, s.supabase_url, s.supabase_secret_key, s.supabase_bucket, s.supabase_table) == ('local', None, None, 'walkthrough', 'wt_files')
    assert not s.store_in_supabase
    s = Settings.from_env({'WALKTHROUGH_STORE': ' Supabase ', 'SUPABASE_URL': URL + '/', 'SUPABASE_SECRET_KEY': KEY + '\r',
                           'SUPABASE_BUCKET': 'my-bucket', 'SUPABASE_TABLE': 'my_files'})
    assert s.store_in_supabase and s.supabase_url == URL and s.supabase_secret_key == KEY
    assert (s.supabase_bucket, s.supabase_table) == ('my-bucket', 'my_files')
    assert KEY not in repr(s) and KEY not in str(s)
    local = Settings.from_env({'SUPABASE_URL': URL, 'SUPABASE_SECRET_KEY': KEY})                # set but unused: the store stays local
    assert not local.store_in_supabase and KEY not in repr(local)


# ============================================================================================================ the client
def test_rows_are_read_in_pages_whatever_the_servers_max_rows(tmp_path: Path) -> None:
    fake = FakeSupabase(max_rows=7)
    for i in range(25):
        fake.rows[f'projects/p{i:03d}-x/meta.json'] = {'path': f'projects/p{i:03d}-x/meta.json', 'sha1': SHA_A, 'size': i, 'parts': 1}
    rows = new_client(fake).read_rows()
    assert [r.path for r in rows] == sorted(fake.rows) and len(rows) == 25
    gets = [s for s in fake.seen if s.method == 'GET']
    assert [s.headers['range'] for s in gets] == ['0-999', '7-1006', '14-1013', '21-1020', '25-1024']
    assert all(s.headers['range-unit'] == 'items' for s in gets)
    r416 = FakeSupabase(range_416=True)
    r416.rows['a/b'] = {'path': 'a/b', 'sha1': SHA_A, 'size': 1, 'parts': 1}
    assert len(new_client(r416).read_rows()) == 1                     # a 416 past the end is the end


def test_upsert_is_one_request_with_merge_duplicates_and_minimal_return() -> None:
    fake = FakeSupabase()
    client = new_client(fake)
    client.upsert_rows([Row(f'p/{i}', SHA_A, i, 1, '2026-12-14T00:00:00Z') for i in range(40)])
    assert fake.count('POST', '/rest/v1/wt_files') == 1 and len(fake.rows) == 40
    client.upsert_rows([Row('p/3', 'b' * 40, 99, 2, '2026-12-14T01:00:00Z')])
    assert fake.rows['p/3']['sha1'] == 'b' * 40 and len(fake.rows) == 40
    assert 'prefer' in fake.seen[0].headers and 'on_conflict=path' in fake.seen[0].query


NASTY = ['plain/path.json', 'with space/and"quote.json', 'back\\slash\\"both".json', 'comma,inside/(parens).json', 'percent%20/plus+sign.json',
         'unicode/\u0e44\u0e17\u0e22/\u65e5\u672c.json', "single'quote", 'in.(x)', 'a&b=c#d?e']


def test_delete_paths_are_quoted_escaped_and_encoded() -> None:
    fake = FakeSupabase()
    for p in [*NASTY, 'stays/here.json']:
        fake.rows[p] = {'path': p, 'sha1': SHA_A, 'size': 1, 'parts': 1}
    new_client(fake).delete_rows(NASTY)
    assert list(fake.rows) == ['stays/here.json']
    assert quote_in_value('a"b\\c') == '"a\\"b\\\\c"'
    query = fake.seen[0].query
    assert '"' not in query and ' ' not in query and '\\' not in query    # all of it percent-encoded


def test_delete_batches_keep_the_url_well_under_8_kb() -> None:
    fake = FakeSupabase()
    paths = [f'projects/some-long-project-name-{i:05d}/versions/12/downloads/a-rather-long-file-name-{i}.ms' for i in range(2000)]
    for p in paths:
        fake.rows[p] = {'path': p, 'sha1': SHA_A, 'size': 1, 'parts': 1}
    new_client(fake).delete_rows(paths)
    deletes = [s for s in fake.seen if s.method == 'DELETE']
    assert len(deletes) > 5 and max(s.raw_len for s in deletes) < 7000 and not fake.rows
    assert sum(len(b) for b in url_batches(paths)) == 2000
    assert url_batches(['x' * 9000]) == [['x' * 9000]]                 # a path too long for a batch goes alone, never lost


def test_storage_calls_and_their_answers() -> None:
    fake = FakeSupabase()
    client = new_client(fake)
    assert client.upload('files/' + SHA_A, b'bytes') is True
    assert client.upload('files/' + SHA_A, b'other') is False          # same name: there already, never overwritten
    assert fake.objects['files/' + SHA_A] == b'bytes'
    assert client.download('files/' + SHA_A) == b'bytes'
    with pytest.raises(SupabaseNotFound):
        client.download('files/' + 'b' * 40)
    assert [(o.name, o.size) for o in client.list_objects('files')] == [('files/' + SHA_A, 5)]
    for i in range(30):
        fake.objects[f'files/{i:040x}'] = b'x'
    assert len(client.list_objects('files')) == 31
    fake.max_list = 4                                                 # a server that gives fewer than asked: still all of them
    assert len(client.list_objects('files')) == 31
    fake.max_list = 1000
    client.delete_objects(['files/' + SHA_A, 'files/' + 'f' * 40])
    assert 'files/' + SHA_A not in fake.objects
    fake.buckets.clear()
    assert client.bucket_info() is None and client.create_bucket() is True and client.create_bucket() is False
    assert fake.buckets['walkthrough']['public'] is False and client.bucket_info()['public'] is False  # type: ignore[index]
    assert next(s for s in fake.seen if s.method == 'POST' and s.path == '/storage/v1/bucket').size > 0


def test_only_the_apikey_header_carries_the_key() -> None:
    fake = FakeSupabase()
    new_client(fake).read_rows()
    assert fake.seen[0].headers['apikey'] == KEY and 'authorization' not in fake.seen[0].headers
    with pytest.raises(SupabaseDenied):
        SupabaseClient(URL, 'wrong-key', transport=fake.transport()).read_rows()


@pytest.mark.parametrize('status,words', [(401, 'key'), (402, 'Free plan'), (403, 'secret key')])
def test_denied_answers_are_not_retried_and_say_what_they_mean(status: int, words: str) -> None:
    fake = FakeSupabase()
    fake.fail('*', '/', status=status)
    sleeps: list[float] = []
    with pytest.raises(SupabaseDenied) as info:
        new_client(fake, sleeps).upload('files/' + SHA_A, b'x')
    assert len(fake.seen) == 1 and sleeps == [] and info.value.status == status
    assert str(status) in str(info.value) and words in str(info.value)


def test_network_errors_and_5xx_are_tried_three_times_with_a_back_off() -> None:
    fake = FakeSupabase()
    sleeps: list[float] = []
    fake.fail('*', '/', status=503)
    with pytest.raises(SupabaseUnreachable, match='503'):
        new_client(fake, sleeps).read_rows()
    assert len(fake.seen) == 3 and sleeps == [1.0, 3.0]
    fake.heal()
    fake.seen.clear()
    fake.fail('*', '/', times=2, exc=httpx.ConnectError('flaky'))
    assert new_client(fake, sleeps).read_rows() == [] and len(fake.seen) == 3        # the third try works
    fake.heal()
    fake.seen.clear()
    fake.fail('*', '/', times=1, status=429)
    assert new_client(fake, sleeps).read_rows() == [] and len(fake.seen) == 2
    fake.heal()
    fake.seen.clear()
    fake.fail('*', '/', status=400, body='{"message": "bad request"}')
    with pytest.raises(SupabaseError, match='400') as info:
        new_client(fake, sleeps).read_rows()
    assert len(fake.seen) == 1 and not isinstance(info.value, (SupabaseUnreachable, SupabaseDenied))   # not retried


def test_the_timeout_is_30_seconds() -> None:
    assert new_client(FakeSupabase())._http.timeout == httpx.Timeout(30.0)


# ============================================================================================================ the command
def command_env(tmp_path: Path, data: Path | None = None) -> Path:
    env = tmp_path / 'hosting.env'
    lines = [f'SUPABASE_URL={URL}', f'SUPABASE_SECRET_KEY={KEY}', f'WALKTHROUGH_DATA_DIR={data or tmp_path / "data"}']
    env.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    return env


def command(argv: list[str], fake: FakeSupabase) -> tuple[int, list[str]]:
    out: list[str] = []
    code = ss.run_command(argv, out=out.append, transport=fake.transport(), sleep=lambda s: None)
    return code, out


def test_setup_makes_the_bucket_and_reminds_about_row_level_security(tmp_path: Path) -> None:
    fake = FakeSupabase(bucket=False)
    env = command_env(tmp_path)
    code, out = command(['setup', '--env-file', str(env)], fake)
    text = '\n'.join(out)
    assert code == 0 and 'made the private bucket walkthrough' in text and fake.buckets['walkthrough']['public'] is False
    assert 'answers with the secret key' in text and 'cannot see row level security' in text and 'RLS enabled' in text
    code, out = command(['setup', '--env-file', str(env)], fake)
    assert code == 0 and 'bucket walkthrough is there' in '\n'.join(out)
    fake.buckets['walkthrough']['public'] = True
    code, out = command(['setup', '--env-file', str(env)], fake)
    assert code == 1 and 'PUBLIC' in '\n'.join(out)
    missing = FakeSupabase(table=False)
    code, out = command(['setup', '--env-file', str(env)], missing)
    assert code == 1 and 'create table if not exists public.wt_files' in '\n'.join(out)      # prints the SQL


def test_status_push_check_pull_gc_through_the_command(tmp_path: Path) -> None:
    fake = FakeSupabase()
    data, restore = tmp_path / 'data', tmp_path / 'restore'
    files = make_tree(data)
    env = str(command_env(tmp_path, data))
    code, out = command(['status', '--env-file', env], fake)
    assert code == 0 and f'{len(files)} added' in '\n'.join(out)
    code, out = command(['push', '--env-file', env], fake)
    assert code == 0 and f'{len(files)} added, 0 changed, 0 removed' in out[-1]
    code, out = command(['check', '--env-file', env], fake)
    assert code == 0 and 'every file is in Supabase' in out[-1]
    code, out = command(['pull', '--data', str(restore), '--env-file', env], fake)
    assert code == 0 and snapshot(restore) == files
    code, out = command(['pull', '--data', str(restore), '--env-file', env], fake)           # not empty any more
    assert code == 1 and 'empty folder only' in out[-1]
    del fake.objects[next(iter(fake.blob_names()))]
    code, out = command(['check', '--env-file', env], fake)
    assert code == 1 and any('PROBLEM' in line for line in out)
    os.unlink(data / 'mappings/office-a.json')
    for p in list((data / 'projects').iterdir()):
        shutil.rmtree(p)
    code, out = command(['push', '--env-file', env], fake)                                    # the guard speaks through the command
    assert code == 1 and '--allow-deletes' in out[-1] and len(fake.rows) == len(files)
    code, out = command(['push', '--allow-deletes', '--env-file', env], fake)
    assert code == 0 and len(fake.rows) < len(files)
    code, out = command(['gc', '--days', '0', '--env-file', env], fake)
    assert code == 0 and out[-1].startswith('gc: removed')


def test_the_command_says_plainly_what_is_missing(tmp_path: Path) -> None:
    code, out = command(['status'], FakeSupabase())
    assert code == 1 and 'SUPABASE_URL' in out[-1] or 'SUPABASE_SECRET_KEY' in out[-1]
    code, out = command(['status', '--env-file', str(tmp_path / 'nope.env')], FakeSupabase())
    assert code == 1 and 'cannot be read' in out[-1]
    assert ss.run_command(['launch'], out=lambda s: None) == 2


# ============================================================================================================ live (never run by an agent)
@pytest.mark.skipif(os.environ.get('WT_SUPABASE_LIVE') != '1', reason="WT_SUPABASE_LIVE=1: the owner's own Supabase project, by the owner only")
def test_live_round_trip_under_its_own_prefix() -> None:
    """One real round trip against the owner's project (SUPABASE_URL and SUPABASE_SECRET_KEY in the environment): an object
    and a row under `test-<uuid>/`, read back, and both removed again. The code names no real path of the store."""
    prefix = f'test-{uuid.uuid4().hex}'
    client = SupabaseClient(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SECRET_KEY'],
                            os.environ.get('SUPABASE_BUCKET', 'walkthrough'), os.environ.get('SUPABASE_TABLE', 'wt_files'))
    name, row_path, data = f'{prefix}/object', f'{prefix}/row.json', b'live test bytes'
    try:
        assert client.upload(name, data) is True and client.upload(name, data) is False
        assert client.download(name) == data
        client.upsert_rows([Row(row_path, hashlib.sha1(data).hexdigest(), len(data), 1, datetime.now(UTC).isoformat())])
        assert row_path in {r.path for r in client.read_rows()}
    finally:
        client.delete_objects([name])
        client.delete_rows([row_path])
        client.close()
    assert row_path not in {r.path for r in new_live_rows(os.environ)}


def new_live_rows(env: Any) -> list[Row]:
    client = SupabaseClient(env['SUPABASE_URL'], env['SUPABASE_SECRET_KEY'], env.get('SUPABASE_BUCKET', 'walkthrough'),
                            env.get('SUPABASE_TABLE', 'wt_files'))
    try:
        return client.read_rows()
    finally:
        client.close()
