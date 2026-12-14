"""The store in Supabase: the sync engine, `SyncedStore` and the command (docs/hosting/SUPABASE-DESIGN.md; work order SB, 14 Dec 2026).

The PC keeps its folder (LocalStore, unchanged) as a working copy. `SyncedStore` is a LocalStore that, after every change, asks
for a push: a background thread waits one second for more changes, then copies the files that changed up to the owner's
Supabase project (store/supabase_client.py). A server that starts with an empty folder fills it from Supabase first. With
WALKTHROUGH_STORE unset none of this code runs (main.py imports it only for `supabase`).

How it is kept (design section 3)
    * a file's bytes are the object `files/<sha1>` of a private bucket (a file over 45 MiB: `files/<sha1>.p000`, `.p001` ...),
      so the same bytes are stored once and a name is never overwritten;
    * the table `wt_files(path, sha1, size, parts, updated_at)` lists the synced files: the rows are the truth, a pull takes
      exactly the rows;
    * a push: scan the folder, compare with the rows, upload the blobs Supabase lacks, THEN upsert the changed rows, THEN delete the
      removed rows. Those last two are two requests (a PostgREST upsert and a delete cannot share a transaction): a cut between
      them leaves rows of files that are gone (a pull may bring such a file back; the next push removes the row again), never a
      row without its blob. A push cut off before the rows changes nothing a pull sees (blobs without a row are only extra).

What is copied (`synced`): projects/<id>/{meta.json, project-settings.json, sources/**, versions/<n>/**}, library/{index.json,
blobs/*}, mappings/*.json. Not copied: .lock, .staging, .uploads, builds/** (a draft's run folders), .del-*, versions/.staging-*,
versions/.old-*, *.tmp*, *.part, .sync/ (this engine's own log). The 5-minute full push catches a file written by anything that
is not a store method (the seed, a file copied in by hand).

Which store methods ask for a push (`PUSH_AFTER`): every method of the Store and LibraryStore protocols whose name starts with
write_, create_, delete_, put_ or store_ (tests/test_supabase_store.py checks it from the protocols themselves), and, found by
reading local.py, `write_project_meta` and `commit_version` (LocalStore's own, called by the seed and inside create_version /
delete_version). The ones that touch only excluded folders (uploads, builds) ask too: the push then finds nothing and sends
nothing. The nine methods that hand out Paths (check_path, deepest_run_path, version_file_path, join_upload, source_path,
build_dir, run_dir, new_run_dir, and BlobRef.path of asset / download / library_blob) are written into only below builds/** and
.uploads/** (the worker's run folders, the joined upload: both excluded); store_source, which moves the joined upload into
sources/<sha1>/, asks for a push itself. docs/contract-issues/SB.md has the list.

The command: `python -m walkthrough_api.store.supabase_sync setup|status|push|pull|check|gc [--env-file F] [--data D]`.
Nothing here prints, logs or raises the secret key (every text passes SupabaseClient.scrub).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import os
import re
import shutil
import sys
import threading
import time
import uuid
from collections.abc import Callable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import AbstractContextManager, nullcontext
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import wraps
from pathlib import Path
from typing import Any, TypeVar

import httpx

from ..jsonio import iso_utc, retry_on_sharing, sha1_file, sha1_hex
from .base import LibraryStore, Store
from .local import LocalStore, is_project_id
from .supabase_client import Row, SupabaseClient, SupabaseError, SupabaseNotFound, blob_names

log = logging.getLogger('walkthrough_api.sync')
T = TypeVar('T')

MIB = 1024 * 1024
#: a file over this is stored in parts of this size (Free refuses an object over 50 MB; design section 3)
PART_BYTES = 45 * MIB
#: a changed file up to this is read and hashed while the store's lock is held; a bigger one is hashed after it is let go
SMALL_BYTES = 4 * MIB
#: uploads and downloads at a time (each holds at most one part in memory)
WORKERS = 4
#: a push waits this long for more changes, runs a full push this often, and tries again this often when Supabase cannot be reached
DEBOUNCE_S = 1.0
FULL_EVERY_S = 300.0
RETRY_S = 60.0
#: the shutdown push gets at most this long (main.py's lifespan)
SHUTDOWN_PUSH_S = 20.0
#: a file modified this recently is hashed again next time (its stamp may not have moved): the racy-file rule
RACY_NS = 2_000_000_000
SYNC_DIR = '.sync'
LOG_NAME = 'log.jsonl'
LOG_MAX_BYTES = MIB
LOG_PATHS = 200
#: the store's own scratch names: a folder holding only these has no data in it
SCRATCH_NAMES = frozenset({SYNC_DIR, '.lock', '.staging', '.uploads'})
#: the folders the synced set lives in
TOP_FOLDERS = ('projects', 'library', 'mappings')
#: the free plan's file storage
FREE_BYTES = 1000 * MIB
#: a Windows device name is never a file name
_RESERVED = frozenset({'CON', 'PRN', 'AUX', 'NUL', *(f'COM{i}' for i in range(1, 10)), *(f'LPT{i}' for i in range(1, 10))})
_VERSION_FOLDER = re.compile(r'[1-9][0-9]{0,8}')
_SHA1 = re.compile(r'[0-9a-f]{40}')
#: the names of the methods that ask for a push because of what they do, not their prefix (found by reading local.py)
EXTRA_PUSH_METHODS = ('write_project_meta', 'commit_version')
PUSH_PREFIXES = ('write_', 'create_', 'delete_', 'put_', 'store_')


class _ConsoleHandler(logging.Handler):
    """Prints the sync's own lines in the server's window (`sync: ...`): nothing configures logging in this API, and an INFO line
    would otherwise never be seen. The stream is looked up at each line (a test's capture replaces sys.stderr)."""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            print(f'sync: {record.getMessage()}', file=sys.stderr, flush=True)
        except Exception:                                         # noqa: BLE001 (a log line never breaks the store)
            pass


def _show_in_console() -> None:
    if not any(isinstance(h, _ConsoleHandler) for h in log.handlers):
        log.addHandler(_ConsoleHandler())
    if log.level == logging.NOTSET:
        log.setLevel(logging.INFO)


class SyncError(Exception):
    """The sync could not do what was asked; the message is plain and never holds the key."""


class DeleteGuardRefused(SyncError):
    """The push would remove more than half of the rows (or every row): the local copy looks emptied."""


class UnsafeRowPath(SyncError):
    """A row's path would leave the data folder (or is not a plain relative path): a pull never follows it."""


class PushCutOff(SyncError):
    """The push ran out of its time (the shutdown push); nothing a pull sees has changed."""


# ============================================================================================================ the synced set
_TMP_SUFFIX = re.compile(r'\.tmp-[0-9A-Za-z]+')


def _temporary(name: str) -> bool:
    """A temporary file of this app: jsonio.atomic_write_bytes' `.tmp-<random>-<name>`, an upload's `...<random>.tmp`, a staged
    `<key>.part`, and `<name>.tmp-<id>`. Narrower than the design's `*.tmp*` on purpose: a drawing or picture a person named
    `plan.tmp.png` is a real file and must be backed up."""
    return (name.startswith('.tmp-') or name.endswith(('.tmp', '.part')) or _TMP_SUFFIX.search(name) is not None)


def synced(rel: str) -> bool:
    """True when `rel` (a path relative to the data folder, `/` separators) belongs to the synced set (design section 2)."""
    if not isinstance(rel, str) or not rel or '\\' in rel or rel.startswith('/'):
        return False
    parts = rel.split('/')
    if any(p in ('', '.', '..') for p in parts):
        return False
    if any(p.startswith('.del-') or p in SCRATCH_NAMES or _temporary(p) for p in parts):
        return False
    top = parts[0]
    if top == 'projects':
        if len(parts) < 3 or not is_project_id(parts[1]):
            return False
        sub = parts[2]
        if len(parts) == 3:
            return sub in ('meta.json', 'project-settings.json')
        if sub == 'sources':
            return len(parts) >= 5                                # sources/<sha1>/original.* and source.json
        if sub == 'versions':
            return len(parts) >= 5 and _VERSION_FOLDER.fullmatch(parts[3]) is not None   # not .staging-*, not .old-*
        return False                                              # builds/** and anything else
    if top == 'library':
        return rel == 'library/index.json' or (len(parts) == 3 and parts[1] == 'blobs')
    if top == 'mappings':
        return len(parts) == 2 and parts[1].endswith('.json')
    return False


def safe_rel(path: object) -> str:
    """A row's path as a plain relative POSIX path, or UnsafePath: never absolute, never a drive letter, never `..`."""
    if not isinstance(path, str) or not path or len(path) > 400:
        raise UnsafeRowPath('a row has no usable path')
    bad = ('\\' in path or path.startswith('/') or ':' in path or any(ord(c) < 32 for c in path))
    parts = path.split('/')
    for p in parts:
        if p in ('', '.', '..') or p != p.strip() or p.endswith('.') or p.split('.')[0].upper() in _RESERVED:
            bad = True
    if bad:
        raise UnsafeRowPath(f'a row names a path that is not a plain place inside the data folder ({path[:80]!r}): '
                            f'the table was not written by this app, nothing was pulled')
    return path


def _prune_dir(rel: str) -> bool:
    """A folder the walk never enters (it cannot hold a synced file)."""
    parts = rel.split('/')
    name = parts[-1]
    if name.startswith('.') or _temporary(name):
        return True
    return parts[0] == 'projects' and len(parts) == 3 and name in ('builds',)


def walk_synced(root: Path) -> Iterator[tuple[str, os.stat_result]]:
    """(relative path, stat) of every file of the synced set under `root`, in name order."""
    def walk(path: Path, rel: str) -> Iterator[tuple[str, os.stat_result]]:
        try:
            with os.scandir(path) as it:
                entries = sorted(it, key=lambda e: e.name)
        except (FileNotFoundError, NotADirectoryError):
            return
        for e in entries:
            r = f'{rel}/{e.name}'
            try:
                if e.is_dir(follow_symlinks=False):
                    if not _prune_dir(r):
                        yield from walk(Path(e.path), r)
                elif e.is_file(follow_symlinks=False) and synced(r):
                    yield r, e.stat(follow_symlinks=False)
            except FileNotFoundError:
                continue                                          # gone while the walk ran
    for top in TOP_FOLDERS:
        yield from walk(Path(root) / top, top)


def folder_is_empty(root: Path) -> bool:
    """True when `root` is missing or holds only the store's scratch names (.lock, .sync, .staging, .uploads): no data."""
    try:
        names = os.listdir(root)
    except FileNotFoundError:
        return True
    except NotADirectoryError:
        return False
    return all(n in SCRATCH_NAMES for n in names)


# ============================================================================================================ the log
class SyncLog:
    """<data>/.sync/log.jsonl: one JSON line per push that did something or failed (not synced). Never the key; a log that
    cannot be written is skipped, never an error."""

    def __init__(self, path: Path, scrub: Callable[[object], str]) -> None:
        self.path = Path(path)
        self._scrub = scrub
        self._lock = threading.Lock()

    def write(self, entry: dict[str, Any]) -> None:
        try:
            line = self._scrub(json.dumps({'time': iso_utc(), **entry}, ensure_ascii=False))
            with self._lock:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                try:
                    if self.path.stat().st_size > LOG_MAX_BYTES:
                        os.replace(self.path, self.path.with_name(self.path.name + '.1'))
                except FileNotFoundError:
                    pass
                with open(self.path, 'a', encoding='utf-8', newline='\n') as f:
                    f.write(line + '\n')
        except (OSError, ValueError, TypeError):
            pass


# ============================================================================================================ scan and plan
@dataclass
class LocalFile:
    rel: str
    sha1: str
    size: int
    mtime_ns: int


@dataclass
class Scan:
    local: dict[str, LocalFile] = field(default_factory=dict)
    #: files that could not be read this round (open elsewhere, changed while read): neither added nor removed this time
    skipped: list[str] = field(default_factory=list)


@dataclass
class Plan:
    added: list[str]
    changed: list[str]
    removed: list[str]

    @property
    def empty(self) -> bool:
        return not (self.added or self.changed or self.removed)


@dataclass
class PushResult:
    added: list[str] = field(default_factory=list)
    changed: list[str] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    bytes_sent: int = 0
    skipped: list[str] = field(default_factory=list)
    #: a file changed while it was being sent: the push is asked for again at once
    again: bool = False
    #: path -> the sha1 its row held before this push, for the removed and the changed files (the log keeps it: with the
    #: blob kept 30 days, a removed or overwritten file can be got back; review FVR R6-7)
    previous: dict[str, str] = field(default_factory=dict)

    @property
    def did_something(self) -> bool:
        return bool(self.added or self.changed or self.removed)


@dataclass(frozen=True)
class PullResult:
    files: int
    bytes: int
    skipped: int = 0


def make_plan(rows: dict[str, Row], local: dict[str, LocalFile], skipped: Sequence[str] = ()) -> Plan:
    held = set(skipped)
    return Plan(
        added=sorted(p for p in local if p not in rows),
        changed=sorted(p for p, lf in local.items() if p in rows and (rows[p].sha1 != lf.sha1 or rows[p].size != lf.size)),
        removed=sorted(p for p in rows if p not in local and p not in held))


def _short(paths: Sequence[str]) -> list[str]:
    return list(paths[:LOG_PATHS])


def run_parallel(fn: Callable[[T], Any], items: Sequence[T], workers: int) -> list[Any]:
    """fn over items, `workers` at a time; the first error is raised (the ones not started yet are dropped)."""
    if workers <= 1 or len(items) <= 1:
        return [fn(i) for i in items]
    with ThreadPoolExecutor(max_workers=workers, thread_name_prefix='sync') as pool:
        futures = [pool.submit(fn, i) for i in items]
        try:
            return [f.result() for f in futures]
        except BaseException:
            for f in futures:
                f.cancel()
            raise


# ============================================================================================================ the engine
class SyncEngine:
    """Scan, push, pull, status, check and gc over one data folder and one SupabaseClient. `lock` makes the store's writers'
    lock (LocalStore.exclusive): the scan holds it only while it lists the folder and reads small files; without one (the
    command's pull) nothing is held."""

    def __init__(self, root: Path, client: SupabaseClient, *,
                 lock: Callable[[], AbstractContextManager[None]] | None = None, part_bytes: int = PART_BYTES,
                 small_bytes: int = SMALL_BYTES, workers: int = WORKERS) -> None:
        if part_bytes < 1:
            raise ValueError('part_bytes must be positive')
        self.root = Path(root)
        self.client = client
        self.part_bytes = part_bytes
        self.small_bytes = small_bytes
        self.workers = max(1, workers)
        self._lock = lock or nullcontext
        self._hashes: dict[str, tuple[int, int, str]] = {}
        self._rows: dict[str, Row] | None = None
        self._push_lock = threading.Lock()
        self._announced: list[str] = []
        self._announced_lock = threading.Lock()
        self._last_guard_text = ''
        self.log = SyncLog(self.root / SYNC_DIR / LOG_NAME, client.scrub)

    def __repr__(self) -> str:
        return f'SyncEngine(root={str(self.root)!r}, client={self.client!r})'

    def parts_for(self, size: int) -> int:
        return max(1, -(-size // self.part_bytes))

    # ------------------------------------------------------------------------------------------------ deliberate deletes
    def announce_deleted(self, prefix: str) -> None:
        """The store deleted everything under `prefix` on purpose (delete_project, delete_version, a library sweep): the
        delete guard does not count those rows. A wrong data folder announces nothing, so it is still refused."""
        with self._announced_lock:
            self._announced.append(prefix)

    # ------------------------------------------------------------------------------------------------ scan
    def scan(self) -> Scan:
        """The synced set of the folder as {path: LocalFile}. Under the store's lock only while the folder is listed and
        small files are read (a version is renamed into place whole, so no half version is ever seen); a big file is
        hashed after the lock is let go (sources and library blobs are never changed once stored)."""
        scan = Scan()
        big: list[tuple[str, os.stat_result]] = []
        with self._lock():
            for rel, st in walk_synced(self.root):
                cached = self._hashes.get(rel)
                if cached is not None and cached[0] == st.st_size and cached[1] == st.st_mtime_ns:
                    scan.local[rel] = LocalFile(rel, cached[2], st.st_size, st.st_mtime_ns)
                elif st.st_size > self.small_bytes:
                    big.append((rel, st))
                else:
                    try:
                        with open(self.root / rel, 'rb') as f:
                            data = f.read()
                    except FileNotFoundError:
                        continue
                    except OSError as exc:
                        scan.skipped.append(rel)
                        log.warning('%s is open in another program and is left for the next round (%s)', rel, exc.strerror)
                        continue
                    sha = sha1_hex(data)
                    self._remember(rel, st, sha)
                    scan.local[rel] = LocalFile(rel, sha, len(data), st.st_mtime_ns)
        for rel, st in big:
            path = self.root / rel
            try:
                sha = sha1_file(path)
                after = os.stat(path)
            except FileNotFoundError:
                continue
            except OSError as exc:
                scan.skipped.append(rel)
                log.warning('%s is open in another program and is left for the next round (%s)', rel, exc.strerror)
                continue
            if (after.st_size, after.st_mtime_ns) != (st.st_size, st.st_mtime_ns):
                scan.skipped.append(rel)                          # changed while it was read: the next round has it
                continue
            self._remember(rel, st, sha)
            scan.local[rel] = LocalFile(rel, sha, st.st_size, st.st_mtime_ns)
        for gone in [r for r in self._hashes if r not in scan.local and r not in scan.skipped]:
            del self._hashes[gone]
        return scan

    def _remember(self, rel: str, st: os.stat_result, sha: str) -> None:
        if time.time_ns() - st.st_mtime_ns > RACY_NS:             # a file modified a moment ago may change without its stamp moving
            self._hashes[rel] = (st.st_size, st.st_mtime_ns, sha)
        else:
            self._hashes.pop(rel, None)

    # ------------------------------------------------------------------------------------------------ rows
    def read_rows(self) -> dict[str, Row]:
        return {r.path: r for r in self.client.read_rows()}

    def _rows_for_push(self, refresh: bool) -> dict[str, Row]:
        if self._rows is None or refresh:
            self._rows = self.read_rows()
        return self._rows

    # ------------------------------------------------------------------------------------------------ push
    def push(self, *, allow_deletes: bool = False, refresh_rows: bool = False, deadline: float | None = None,
             trigger: str = 'push') -> PushResult:
        """One push (never two at once: a second caller waits). Raises DeleteGuardRefused, a SupabaseError, PushCutOff or an
        OSError; after any failure the next push reads the rows again."""
        with self._push_lock:
            try:
                result = self._push(allow_deletes, refresh_rows, deadline)
            except DeleteGuardRefused as exc:
                text = str(exc)
                if text != self._last_guard_text:                 # the same refusal every five minutes is logged once
                    self._last_guard_text = text
                    self.log.write({'event': 'push', 'trigger': trigger, 'ok': False, 'error': text, 'guard': True})
                raise
            except Exception as exc:
                self._rows = None
                self.log.write({'event': 'push', 'trigger': trigger, 'ok': False,
                                'error': f'{type(exc).__name__}: {self.client.scrub(exc)}'[:500]})
                raise
            self._last_guard_text = ''
            if result.did_something or result.skipped:
                self._log_result(result, trigger)
            return result

    def _log_result(self, result: PushResult, trigger: str) -> None:
        previous = {p: result.previous[p] for p in _short(sorted(result.previous))}
        self.log.write({'event': 'push', 'trigger': trigger, 'ok': True, 'added': _short(result.added),
                        'changed': _short(result.changed), 'removed': _short(result.removed),
                        'counts': [len(result.added), len(result.changed), len(result.removed)],
                        'bytes': result.bytes_sent, 'skipped': _short(result.skipped), 'previous': previous})

    @staticmethod
    def _check_time(deadline: float | None) -> None:
        if deadline is not None and time.monotonic() > deadline:
            raise PushCutOff('the push ran out of time (it goes on at the next start)')

    def _push(self, allow_deletes: bool, refresh_rows: bool, deadline: float | None) -> PushResult:
        rows = self._rows_for_push(refresh_rows)
        with self._announced_lock:
            announced = list(self._announced)
        scan = self.scan()
        plan = make_plan(rows, scan.local, scan.skipped)
        result = PushResult(skipped=list(scan.skipped))
        if plan.empty:
            self._forget(announced)
            return result
        if not allow_deletes:
            # the whole push waits, adds and changes too (the review's R6-6 asked for the deletes only): a wrong data folder
            # must not send its own files into the master copy either. The store's own deletes are not counted (announced).
            self._guard(plan, rows, announced)
        self._check_time(deadline)
        # 1. the blobs Supabase lacks (a failure here changes nothing a pull sees)
        todo = [scan.local[p] for p in plan.added + plan.changed]
        known = {r.sha1: r.parts for r in rows.values()}
        parts_of = {lf.sha1: known.get(lf.sha1) or self.parts_for(lf.size) for lf in todo}
        sent, unstable = self._upload_blobs(todo, known, parts_of, deadline)
        result.bytes_sent = sent
        good = [lf for lf in todo if lf.sha1 not in unstable]
        result.again = len(good) != len(todo)
        # 2. the rows: the upsert first (the new truth), then the delete
        self._check_time(deadline)
        result.previous = {p: rows[p].sha1 for p in plan.removed + plan.changed if p in rows}
        now = iso_utc()
        new_rows = [Row(lf.rel, lf.sha1, lf.size, parts_of[lf.sha1], now) for lf in good]
        if new_rows:
            self.client.upsert_rows(new_rows)
        if plan.removed:
            self.client.delete_rows(plan.removed)
        for row in new_rows:
            rows[row.path] = row
        for path in plan.removed:
            rows.pop(path, None)
        good_paths = {lf.rel for lf in good}
        result.added = [p for p in plan.added if p in good_paths]
        result.changed = [p for p in plan.changed if p in good_paths]
        result.removed = list(plan.removed)
        self._forget(announced)
        return result

    def _forget(self, announced: list[str]) -> None:
        with self._announced_lock:
            for prefix in announced:
                if prefix in self._announced:
                    self._announced.remove(prefix)

    def _guard(self, plan: Plan, rows: dict[str, Row], announced: Sequence[str]) -> None:
        """The delete guard (design section 4): a push that would remove more than half of the rows, or every row, is refused. The
        rows the store itself deleted on purpose (announce_deleted) are not counted."""
        unexplained = [p for p in plan.removed if not any(p.startswith(a) for a in announced)]
        if rows and unexplained and len(unexplained) * 2 > len(rows):
            raise DeleteGuardRefused(
                f'the local copy looks emptied: this push would remove {len(unexplained)} of the {len(rows)} files in '
                f'Supabase, and nothing was removed. If that is right (or the data folder is the wrong one: check '
                f'WALKTHROUGH_DATA_DIR), run: python -m walkthrough_api.store.supabase_sync push --allow-deletes')

    def _upload_blobs(self, todo: list[LocalFile], known: dict[str, int], parts_of: dict[str, int],
                      deadline: float | None) -> tuple[int, set[str]]:
        """Uploads the objects of `todo` that Supabase lacks. Returns (bytes sent, the sha1s that could not be sent because
        the file changed since the scan)."""
        wanted: dict[str, LocalFile] = {}
        for lf in todo:
            if lf.sha1 not in known:                              # a sha1 some row already has is there already
                wanted.setdefault(lf.sha1, lf)
        if not wanted:
            return 0, set()
        existing = {o.name: o.size for o in self.client.list_objects('files')}

        def one(lf: LocalFile) -> tuple[int, bool]:
            self._check_time(deadline)
            return self._upload_file(lf, blob_names(lf.sha1, parts_of[lf.sha1]), existing)
        sent = 0
        unstable: set[str] = set()
        for lf, (n, ok) in zip(wanted.values(), run_parallel(one, list(wanted.values()), self.workers), strict=True):
            sent += n
            if not ok:
                unstable.add(lf.sha1)
        return sent, unstable

    def _upload_file(self, lf: LocalFile, names: list[str], existing: dict[str, int | None]) -> tuple[int, bool]:
        """Uploads one file's objects. (bytes sent, True), or (0, False) when the file is not what the scan saw (it changed
        or went) and must wait for the next push: an object is only ever named after the bytes it holds."""
        path = self.root / lf.rel
        if len(names) == 1:
            if names[0] in existing and existing[names[0]] in (None, lf.size):
                return 0, True
            try:
                data = retry_on_sharing(path.read_bytes)
            except FileNotFoundError:
                return 0, False
            if sha1_hex(data) != lf.sha1:
                return 0, False
            if names[0] in existing:                              # there, but with the wrong size: replace it
                self.client.delete_objects([names[0]])
            self.client.upload(names[0], data)
            return len(data), True
        created: list[str] = []
        sent = 0
        total = 0
        h = hashlib.sha1()
        try:
            with open(path, 'rb') as f:
                for name in names:
                    chunk = f.read(self.part_bytes)
                    if not chunk:
                        break
                    total += len(chunk)
                    h.update(chunk)
                    if name in existing and existing[name] in (None, len(chunk)):
                        continue
                    if name in existing:
                        self.client.delete_objects([name])
                    self.client.upload(name, chunk)
                    created.append(name)
                    sent += len(chunk)
                tail = f.read(1)
        except FileNotFoundError:
            self.client.delete_objects(created)
            return 0, False
        if tail or total != lf.size or h.hexdigest() != lf.sha1:
            self.client.delete_objects(created)                   # the file changed while it was sent: take our parts back
            return 0, False
        return sent, True

    # ------------------------------------------------------------------------------------------------ pull
    def pull_into(self, target: Path | None = None, progress: Callable[[str], None] | None = None) -> PullResult:
        """Fills an EMPTY folder (missing, or holding only the store's scratch names) with every file of the table. Each file
        is downloaded to a temporary name, checked against its sha1 and size, and renamed in place, all inside
        <folder>/.sync/pull; only when every file is whole are the folders moved into the data folder, so a pull that stops
        half way leaves the folder empty. A row whose path would leave the folder stops the pull before anything is written."""
        target = Path(target) if target is not None else self.root
        if not folder_is_empty(target):
            names = sorted(n for n in os.listdir(target) if n not in SCRATCH_NAMES)
            raise SyncError(f'a pull fills an empty folder only, and {target} is not empty (it holds '
                            f'{", ".join(names[:5])}{" ..." if len(names) > 5 else ""})')
        rows = self.client.read_rows()
        kept: list[Row] = []
        skipped = 0
        for row in rows:
            safe_rel(row.path)                                    # UnsafeRowPath stops the pull
            if not _SHA1.fullmatch(row.sha1) or row.size < 0 or not 1 <= row.parts <= 100_000:
                raise SyncError(f'the row of {row.path[:80]} has a bad sha1, size or parts: nothing was pulled')
            if synced(row.path):
                kept.append(row)
            else:
                skipped += 1
        staging = target / SYNC_DIR / 'pull'
        shutil.rmtree(staging, ignore_errors=True)
        staging.mkdir(parents=True)
        done = [0]
        count_lock = threading.Lock()

        def fetch(row: Row) -> int:
            dest = staging.joinpath(*row.path.split('/'))
            if os.path.commonpath([os.path.abspath(staging), os.path.abspath(dest)]) != os.path.abspath(staging):
                raise UnsafeRowPath(f'a row names a path outside the data folder ({row.path[:80]!r}): nothing was pulled')
            dest.parent.mkdir(parents=True, exist_ok=True)
            size = self._download_file(row, dest)
            with count_lock:
                done[0] += 1
                if progress is not None and (done[0] % 20 == 0 or done[0] == len(kept)):
                    progress(f'pulled {done[0]} of {len(kept)} files')
            return size
        try:
            total = sum(run_parallel(fetch, kept, self.workers))
            for top in sorted(os.listdir(staging)):
                dst = target / top
                if dst.is_dir() and not os.listdir(dst):
                    os.rmdir(dst)
                retry_on_sharing(lambda top=top, dst=dst: os.replace(staging / top, dst))   # type: ignore[misc]
        except BaseException:
            shutil.rmtree(staging, ignore_errors=True)
            raise
        shutil.rmtree(staging, ignore_errors=True)
        self._rows = {r.path: r for r in kept}
        result = PullResult(files=len(kept), bytes=total, skipped=skipped)
        self.log.write({'event': 'pull', 'ok': True, 'files': result.files, 'bytes': result.bytes, 'skipped': skipped})
        return result

    def _download_file(self, row: Row, dest: Path) -> int:
        """One row's file into `dest` by a temporary name; sha1 and size checked; its parts joined in order."""
        temp = dest.with_name(f'{dest.name}.{uuid.uuid4().hex[:8]}.part')
        names = blob_names(row.sha1, row.parts)
        try:
            if len(names) == 1:
                self.client.download_to(names[0], temp)
            else:
                part_files = []
                try:
                    for i, name in enumerate(names):
                        pf = temp.with_name(f'{temp.name}.p{i:03d}')
                        part_files.append(pf)
                        self.client.download_to(name, pf)
                    with open(temp, 'wb') as out:
                        for pf in part_files:
                            with open(pf, 'rb') as src:
                                shutil.copyfileobj(src, out, 1 << 20)
                finally:
                    for pf in part_files:
                        try:
                            os.unlink(pf)
                        except OSError:
                            pass
            size = temp.stat().st_size
            if size != row.size or sha1_file(temp) != row.sha1:
                raise SyncError(f'{row.path}: the bytes stored in Supabase are not the file the table lists (size {size}, '
                                f'expected {row.size}, or the sha1 differs): nothing was pulled')
            retry_on_sharing(lambda: os.replace(temp, dest))
            return size
        finally:
            try:
                os.unlink(temp)
            except OSError:
                pass

    # ------------------------------------------------------------------------------------------------ status, check, gc
    def waiting(self, rows: dict[str, Row] | None = None) -> tuple[Plan, int]:
        """What a push would do now (nothing is sent) and the bytes it would send."""
        rows = self.read_rows() if rows is None else rows
        scan = self.scan()
        plan = make_plan(rows, scan.local, scan.skipped)
        have = {r.sha1 for r in rows.values()}
        size = sum(scan.local[p].size for p in plan.added + plan.changed if scan.local[p].sha1 not in have)
        return plan, size

    def status(self) -> dict[str, Any]:
        rows = self.read_rows()
        objects = self.client.list_objects('files')
        plan, size = self.waiting(rows)
        return {'rows': len(rows), 'row_bytes': sum(r.size for r in rows.values()), 'objects': len(objects),
                'object_bytes': sum(o.size or 0 for o in objects), 'added': len(plan.added), 'changed': len(plan.changed),
                'removed': len(plan.removed), 'wait_bytes': size}

    def check(self) -> tuple[list[str], list[str]]:
        """(problems, notes). Problems: a row whose blob is missing or the wrong size, a row path that is not a plain place, a
        difference between the folder and the rows. Notes: blobs no row uses (gc takes old ones away)."""
        rows = self.read_rows()
        objects = {o.name: o for o in self.client.list_objects('files')}
        problems: list[str] = []
        used: set[str] = set()
        for row in sorted(rows.values(), key=lambda r: r.path):
            try:
                safe_rel(row.path)
            except UnsafeRowPath as exc:
                problems.append(str(exc))
                continue
            names = blob_names(row.sha1, row.parts)
            used.update(names)
            missing = [n for n in names if n not in objects]
            if missing:
                problems.append(f'{row.path}: the object {missing[0]} is missing in Storage')
                continue
            sizes = [objects[n].size for n in names]
            if all(s is not None for s in sizes) and sum(s for s in sizes if s is not None) != row.size:
                problems.append(f'{row.path}: its objects hold {sum(s for s in sizes if s is not None)} bytes, the table says {row.size}')
        plan, _ = self.waiting(rows)
        for label, paths in (('on this PC and not in Supabase', plan.added), ('different here and in Supabase', plan.changed),
                             ('in Supabase and not on this PC', plan.removed)):
            if paths:
                problems.append(f'{len(paths)} file(s) {label}: {", ".join(paths[:5])}{" ..." if len(paths) > 5 else ""}')
        orphans = [o for n, o in objects.items() if n not in used]
        notes = []
        if orphans:
            notes.append(f'{len(orphans)} object(s) in Storage that no row uses ({sum(o.size or 0 for o in orphans)} bytes); '
                         f'gc removes the ones older than 30 days')
        return problems, notes

    def gc(self, days: int = 30, now: datetime | None = None) -> list[str]:
        """Removes the objects no row uses that are older than `days`; returns their names. Refuses when the table is empty
        (a wrong table must never make every object look unused)."""
        rows = self.read_rows()
        objects = self.client.list_objects('files')
        if not rows and objects:
            raise SyncError('the table has no rows but Storage has objects: gc will not remove everything (is SUPABASE_TABLE '
                            'the right one?)')
        used = {n for r in rows.values() for n in blob_names(r.sha1, r.parts)}
        cutoff = (now or datetime.now(UTC)) - timedelta(days=days)
        old = [o.name for o in objects if o.name not in used and o.created is not None and o.created < cutoff]
        if old:
            self.client.delete_objects(old)
        self.log.write({'event': 'gc', 'ok': True, 'removed': len(old), 'days': days})
        return old


# ============================================================================================================ the store
def protocol_methods() -> set[str]:
    """Every method name of the Store and LibraryStore protocols."""
    names: set[str] = set()
    for proto in (Store, LibraryStore):
        names.update(n for n, v in vars(proto).items() if callable(v) and not n.startswith('_'))
    return names


def push_after_methods() -> tuple[str, ...]:
    """The methods SyncedStore wraps: the protocols' write_ / create_ / delete_ / put_ / store_ methods, and the extras found
    by reading."""
    names = {n for n in protocol_methods() if n.startswith(PUSH_PREFIXES)}
    names.update(EXTRA_PUSH_METHODS)
    return tuple(sorted(n for n in names if hasattr(LocalStore, n)))


PUSH_AFTER = push_after_methods()

#: methods that delete files on purpose: the prefix (relative to the data folder) the delete guard does not count
_ANNOUNCE: dict[str, Callable[..., str]] = {
    'delete_project': lambda project_id, *a, **k: f'projects/{project_id}/',
    'delete_version': lambda project_id, n, *a, **k: f'projects/{project_id}/versions/{int(n)}/',
    'delete_share': lambda project_id, n, *a, **k: f'projects/{project_id}/versions/{int(n)}/share.json',
    'write_library': lambda *a, **k: 'library/blobs/',
    'commit_version': lambda project_id, n, *a, **k: f'projects/{project_id}/versions/{int(n)}/',
}


def _asks_for_push(name: str) -> Callable[..., Any]:
    base = getattr(LocalStore, name)
    announce = _ANNOUNCE.get(name)

    @wraps(base)
    def method(self: SyncedStore, *args: Any, **kwargs: Any) -> Any:
        result = base(self, *args, **kwargs)
        if announce is not None:
            try:
                self.engine.announce_deleted(announce(*args, **kwargs))
            except (TypeError, ValueError):
                pass
        self.request_push()                                       # only after it succeeded
        return result
    method._asks_for_push = True                                  # type: ignore[attr-defined]
    return method


class SyncedStore(LocalStore):
    """A LocalStore whose changes are copied up to Supabase (see the module text). Reading and writing are LocalStore's, as they
    were; the added work is `start()`, `stop()`, and a background thread that pushes."""

    def __init__(self, root: Path, client: SupabaseClient, *, part_bytes: int = PART_BYTES, workers: int = WORKERS,
                 debounce_s: float = DEBOUNCE_S, full_every_s: float = FULL_EVERY_S, retry_s: float = RETRY_S) -> None:
        super().__init__(root)
        self.engine = SyncEngine(self.root, client, lock=self.exclusive, part_bytes=part_bytes, workers=workers)
        self.debounce_s = debounce_s
        self.full_every_s = full_every_s
        self.retry_s = retry_s
        self.push_requests = 0                                    # how many times a change asked for a push
        self._cond = threading.Condition()
        self._pending_at: float | None = None
        self._retry_at: float | None = None
        self._pushing = False
        self._stopping = False
        self._started = False
        self._thread: threading.Thread | None = None
        self._last_note = ''

    def __repr__(self) -> str:
        return f'SyncedStore(root={str(self.root)!r}, client={self.engine.client!r})'

    # ------------------------------------------------------------------------------------------------ asking for a push
    def request_push(self) -> None:
        """A change was made: push in `debounce_s` (one push for the changes of that second; later ones wait for the next)."""
        with self._cond:
            self.push_requests += 1
            if self._pending_at is None:
                self._pending_at = time.monotonic() + self.debounce_s
            self._cond.notify_all()

    # ------------------------------------------------------------------------------------------------ start and stop
    def start(self) -> str:
        """The API's lifespan calls this once before anything is served. A folder with no data is filled from Supabase first
        (a pull that fails raises: there is nothing to serve); a folder with data is served at once and pushed in the
        background (the PC's copy wins). Returns 'pulled' or 'pushing'."""
        if self._started:
            return 'started'
        _show_in_console()
        if folder_is_empty(self.root):
            result = self.engine.pull_into()
            log.info('the empty data folder was filled from Supabase: %d files, %.1f MB', result.files, result.bytes / MIB)
            how = 'pulled'
        else:
            self.request_push()
            how = 'pushing'
            log.info('this PC\'s folder is the working copy: its files are sent to Supabase in the background')
        self._started = True
        self._thread = threading.Thread(target=self._loop, name='supabase-sync', daemon=True)
        self._thread.start()
        return how

    def stop(self, timeout: float = SHUTDOWN_PUSH_S) -> bool:
        """The last push, in at most `timeout` seconds in all (the API's lifespan). True when it finished. Never raises."""
        if not self._started:
            return True
        with self._cond:
            self._stopping = True
            self._cond.notify_all()
        done = threading.Event()

        def final() -> None:
            try:
                self._run_push('change', deadline=time.monotonic() + timeout, trigger='shutdown')
            finally:
                done.set()
        threading.Thread(target=final, name='supabase-sync-final', daemon=True).start()
        finished = done.wait(timeout)
        if not finished:
            log.warning('the last push at shutdown did not finish in %.0f s; it goes on at the next start', timeout)
        if self._thread is not None:
            self._thread.join(timeout=1.0)
        return finished

    def wait_idle(self, timeout: float = 10.0) -> bool:
        """Waits until no push is pending, running or being retried (tests, and the command)."""
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            with self._cond:
                if self._pending_at is None and self._retry_at is None and not self._pushing:
                    return True
            time.sleep(0.01)
        return False

    # ------------------------------------------------------------------------------------------------ the thread
    def _loop(self) -> None:
        next_full = time.monotonic() + self.full_every_s
        while True:
            with self._cond:
                while True:
                    if self._stopping:
                        return
                    now = time.monotonic()
                    if self._retry_at is not None:                # failing: only the minute's retry, not every change
                        due, why = self._retry_at, 'retry'
                    else:
                        due, why = next_full, 'full'
                        if self._pending_at is not None and self._pending_at <= due:
                            due, why = self._pending_at, 'change'
                    if due <= now:
                        break
                    self._cond.wait(due - now)
            self._run_push(why)
            if why == 'full':
                next_full = time.monotonic() + self.full_every_s

    def _run_push(self, why: str, deadline: float | None = None, trigger: str | None = None) -> bool:
        with self._cond:
            self._pending_at = None                               # a change asked for from now on is a new request
            self._retry_at = None
            self._pushing = True
        try:
            result = self.engine.push(refresh_rows=why != 'change', deadline=deadline, trigger=trigger or why)
        except DeleteGuardRefused as exc:
            self._note(str(exc))                            # waits for `push --allow-deletes`; no retry storm
            return False
        except Exception as exc:                                  # nothing the staff do may depend on it: never raise
            with self._cond:
                self._retry_at = time.monotonic() + self.retry_s
            self._note(f'a push failed ({type(exc).__name__}: {self.engine.client.scrub(exc)[:300]}); the changes are '
                       f'safe on this PC and it is tried again in {self.retry_s:.0f} s')
            return False
        finally:
            with self._cond:
                self._pushing = False
        self._last_note = ''
        if result.did_something:
            log.info('sent to Supabase: %d added, %d changed, %d removed (%.1f MB)', len(result.added), len(result.changed),
                     len(result.removed), result.bytes_sent / MIB)
        if result.again:
            self.request_push()
        return True

    def _note(self, text: str) -> None:
        if text != self._last_note:                               # the same complaint is printed once
            self._last_note = text
            log.warning('%s', text)


for _name in PUSH_AFTER:
    setattr(SyncedStore, _name, _asks_for_push(_name))
del _name


def make_synced_store(settings: Any, transport: httpx.BaseTransport | None = None, **options: Any) -> SyncedStore:
    """The store of `Settings` with WALKTHROUGH_STORE=supabase. `transport` and `options` (part_bytes, debounce_s ...) are for tests."""
    client = SupabaseClient(settings.supabase_url, settings.supabase_secret_key, settings.supabase_bucket,
                            settings.supabase_table, transport=transport)
    return SyncedStore(settings.data_dir, client, **options)


# ============================================================================================================ the command
def read_env_file(path: Path) -> dict[str, str]:
    """KEY=VALUE lines as tools/hosting/lib.mjs parseEnv reads them: comments and blank lines skipped, a BOM and CR ignored, the
    value is everything after the first =."""
    out: dict[str, str] = {}
    text = Path(path).read_text(encoding='utf-8').lstrip('﻿')
    for raw in text.split('\n'):
        line = raw.rstrip('\r')
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        eq = line.find('=')
        if eq <= 0:
            continue
        out[line[:eq].strip()] = line[eq + 1:]
    return out


def _mb(n: int) -> str:
    return f'{n / MIB:.1f} MB'


def _build(args: argparse.Namespace, transport: httpx.BaseTransport | None,
           sleep: Callable[[float], None] | None) -> tuple[SupabaseClient, Path]:
    from ..settings import APP_ROOT, DEFAULT_SUPABASE_BUCKET, DEFAULT_SUPABASE_TABLE, check_supabase_settings, ConfigError   # noqa: PLC0415
    env: dict[str, str] = dict(os.environ)
    if args.env_file:
        try:
            env.update(read_env_file(Path(args.env_file)))
        except OSError as exc:
            raise SyncError(f'the settings file {args.env_file} cannot be read ({exc.strerror})') from None
    url = (env.get('SUPABASE_URL') or '').strip().rstrip('/') or None
    key = (env.get('SUPABASE_SECRET_KEY') or '').strip() or None
    bucket = (env.get('SUPABASE_BUCKET') or '').strip() or DEFAULT_SUPABASE_BUCKET
    table = (env.get('SUPABASE_TABLE') or '').strip() or DEFAULT_SUPABASE_TABLE
    try:
        check_supabase_settings(url, key, bucket, table, needs='the command needs')
    except ConfigError as exc:
        raise SyncError(str(exc) + ' (give --env-file hosting.env)') from None
    assert url is not None and key is not None
    where = args.data or env.get('WALKTHROUGH_DATA_DIR') or 'data'
    root = Path(where) if Path(where).is_absolute() else (APP_ROOT / where).resolve()
    extra: dict[str, Any] = {'sleep': sleep} if sleep is not None else {}
    return SupabaseClient(url, key, bucket, table, transport=transport, **extra), root


def _setup(engine: SyncEngine, out: Callable[[str], None]) -> int:
    client = engine.client
    info = client.bucket_info()
    if info is None:
        client.create_bucket()
        out(f'setup: made the private bucket {client.bucket}')
    elif info.get('public'):
        out(f'setup: the bucket {client.bucket} is PUBLIC: in the Supabase dashboard (Storage) switch it to private, then run setup again')
        return 1
    else:
        out(f'setup: the private bucket {client.bucket} is there')
    try:
        client.table_reachable()
    except SupabaseNotFound:
        out(f'setup: the table {client.table} is not there. In the Supabase dashboard, SQL editor, paste and run '
            f'docs/hosting/supabase-setup.sql (once), then run setup again.')
        from ..settings import APP_ROOT                                       # noqa: PLC0415
        sql = APP_ROOT / 'docs' / 'hosting' / 'supabase-setup.sql'
        if sql.is_file():
            out('')
            out(sql.read_text(encoding='utf-8').rstrip())
        return 1
    out(f'setup: the table {client.table} answers with the secret key')
    out('setup: REMINDER: this command cannot see row level security through the Data API. In the dashboard (Table editor, '
        f'{client.table}) it must say "RLS enabled" and show no policy: supabase-setup.sql does that. Without it the table is '
        'open to anyone holding the publishable key.')
    return 0


def run_command(argv: Sequence[str] | None = None, *, out: Callable[[str], None] | None = None,
                transport: httpx.BaseTransport | None = None, sleep: Callable[[float], None] | None = None) -> int:
    """The command (see the module text). Returns the exit code: 0 done, 1 a problem found or the work refused, 2 usage."""
    say = out or (lambda line: print(line, flush=True))
    parser = argparse.ArgumentParser(prog='python -m walkthrough_api.store.supabase_sync',
                                     description="Copies the walkthrough store to and from the owner's Supabase project.")
    parser.add_argument('command', choices=['setup', 'status', 'push', 'pull', 'check', 'gc'])
    parser.add_argument('--env-file', help='the settings file (app/hosting.env): SUPABASE_URL, SUPABASE_SECRET_KEY ...')
    parser.add_argument('--data', help='the data folder (default WALKTHROUGH_DATA_DIR or app/data); pull: an EMPTY folder')
    parser.add_argument('--allow-deletes', action='store_true', help='push: let the push remove many files from Supabase')
    parser.add_argument('--days', type=int, default=30, help='gc: remove objects no row uses that are older than this (30)')
    try:
        args = parser.parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 2
    client: SupabaseClient | None = None
    try:
        client, root = _build(args, transport, sleep)
        engine = SyncEngine(root, client, lock=LocalStore(root).exclusive if args.command in ('push', 'status', 'check') else None)
        return _dispatch(args, engine, root, say)
    except (SyncError, SupabaseError) as exc:
        say(f'{args.command}: {client.scrub(exc) if client else exc}')
        return 1
    except Exception as exc:
        say(f'{args.command}: unexpected {type(exc).__name__}: {(client.scrub(exc) if client else str(exc))[:300]}')
        return 1
    finally:
        if client is not None:
            client.close()


def _dispatch(args: argparse.Namespace, engine: SyncEngine, root: Path, say: Callable[[str], None]) -> int:
    client = engine.client
    command = args.command
    if command == 'setup':
        return _setup(engine, say)
    if command == 'status':
        s = engine.status()
        say(f'status: {client.url} (bucket {client.bucket}, table {client.table}); working copy {root}')
        say(f'status: {s["rows"]} files listed ({_mb(s["row_bytes"])}); Storage holds {s["objects"]} objects ({_mb(s["object_bytes"])})')
        say(f'status: waiting to be pushed: {s["added"]} added, {s["changed"]} changed, {s["removed"]} removed ({_mb(s["wait_bytes"])} to send)')
        say(f'status: Free plan files: {_mb(s["object_bytes"])} of {_mb(FREE_BYTES)} ({s["object_bytes"] * 100 // FREE_BYTES} %)')
        return 0
    if command == 'push':
        try:
            r = engine.push(allow_deletes=args.allow_deletes, refresh_rows=True, trigger='command')
        except DeleteGuardRefused as exc:
            say(f'push: {exc}')
            return 1
        say(f'push: {len(r.added)} added, {len(r.changed)} changed, {len(r.removed)} removed, {_mb(r.bytes_sent)} sent'
            + (f'; {len(r.skipped)} left for the next round (open elsewhere)' if r.skipped else ''))
        return 0
    if command == 'pull':
        r2 = engine.pull_into(root, progress=lambda line: say(f'pull: {line}'))
        say(f'pull: {r2.files} files ({_mb(r2.bytes)}) written into {root}' + (f'; {r2.skipped} rows skipped (not files of this store)' if r2.skipped else ''))
        return 0
    if command == 'check':
        problems, notes = engine.check()
        for n in notes:
            say(f'check: note: {n}')
        for p in problems:
            say(f'check: PROBLEM: {p}')
        say('check: every file is in Supabase and the working copy equals the table' if not problems else f'check: {len(problems)} problem(s)')
        return 1 if problems else 0
    removed = engine.gc(days=args.days)
    say(f'gc: removed {len(removed)} object(s) no row uses that were older than {args.days} days')
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    return run_command(argv)


if __name__ == '__main__':
    sys.exit(main())
