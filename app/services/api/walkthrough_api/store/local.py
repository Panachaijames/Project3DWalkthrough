"""LocalStore: the files of DESIGN.md 9.1 under a root folder (app/data, or WALKTHROUGH_DATA_DIR).

    <root>/projects/<projectId>/meta.json
    <root>/projects/<projectId>/versions/<n>/{version.json, model.json, stages.json?, overrides.json?, assets/,
                                             downloads/, source/}
    versions/<n>/project-data.json (the BuildSettings an uploaded version was built with), versions/<n>/share.json (step H1:
    the version's client link, `{code, createdAt}`, absent while it is off), <root>/.staging/
    (stage() writes there); <root>/mappings/, <root>/.uploads/, projects/<id>/{project-settings.json, sources/,
    builds/}: the upload milestone's files (store/drafts.py, docs/upload/DESIGN.md U-4.1)
    <root>/.lock: the cross-process lock (store/filelock.py), an empty file
    <root>/library/{index.json, blobs/<sha1>}: the company furniture library (step FV, store/library.py)

meta.json and version.json are parsed into the records of store/base.py and cached by the file's mtime, size and id;
every write is atomic (temp file, then os.replace). A version folder is written whole into versions/.staging-<uuid>/ and
renamed into place (create_version, and the seed through stage_version / commit_version); versions are never edited in
place except overrides.json.

Deleting (12 Nov 2026, docs/contract-issues/DEL.md): a deleted version leaves meta.json and its folder keeps only
deleted.json (a tombstone, never listed, never read as a version), so its number is never given again; a deleted
project's folder is renamed to projects/.del-<8 hex> (skipped: not a project id) and removed.

Writers (heights saves, the seed's folder swap, create_version / create_project) take `exclusive()`: the process's
threading lock and the store's cross-process file lock, so a save the API acknowledged can never land in a version folder
the seed is replacing, and two saves never hand out the same revision. Readers take no lock: on Windows a read that meets
a file being replaced (or a replace that meets a reader) is retried for a moment (jsonio.retry_on_sharing), and what still
fails is a StoreError (500 store_error), never a bare traceback. Error messages name files relative to the store root.
"""
from __future__ import annotations

import hmac
import logging
import os
import re
import shutil
import threading
import time
import uuid
from collections.abc import Callable, Iterable, Iterator, Mapping
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Literal, TypeVar

from pydantic import BaseModel, ValidationError

from .. import builtmodel
from ..jsonio import (RASTER_MEDIA_TYPES, JsonError, atomic_write_bytes, dumps_pretty, iso_utc, loads_strict,
                      media_type_of, read_bytes, retry_on_sharing, sha1_hex)
from .base import (DELETED_VERSION_FILE, DELETED_VERSION_FORMAT, FILE_NAME_PATTERN, OVERRIDES_FORMAT, PROJECT_FORMAT,
                   PROJECT_ID_PATTERN, SHARE_FILE, BlobRef, BlobSource, HeightOverridesFile, NewProject, NotFound,
                   ProjectMeta, RevisionConflict, ShareRecord, StagedRef, StoreConflict, StoreError, StoreFileName,
                   UploadSessionFile, VersionDraft, VersionMeta)
from .drafts import DraftFiles, rmtree
from .filelock import store_file_lock
from .library import LibraryFiles

log = logging.getLogger('walkthrough_api.store')

R = TypeVar('R', bound=BaseModel)
_ID = re.compile(PROJECT_ID_PATTERN)
_NAME = re.compile(FILE_NAME_PATTERN)
_VERSION_FOLDER = re.compile(r'[1-9][0-9]{0,8}')          # versions/<n>/ (not .staging-*, .old-*)
#: a deleted project's folder while it is removed: short, so its deepest file stays within Windows' 259 characters
_TRASH_PREFIX = '.del-'
# a rebuilt version folder keeps these (DESIGN.md 9.1, 9.2); step H1: and the client link, so a re-seed does not end it
KEPT_ON_REBUILD = ('overrides.json', 'project-data.json', SHARE_FILE)

DOWNLOAD_MEDIA_TYPES = {
    '.ms': 'text/plain; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.json': 'application/json',
    '.html': 'text/html; charset=utf-8',
}


def download_media_type(name: str) -> str:
    return DOWNLOAD_MEDIA_TYPES.get(Path(name).suffix.lower(), 'application/octet-stream')


def is_project_id(value: object) -> bool:
    """^[a-z0-9][a-z0-9-]{1,62}$ over the WHOLE string (re.fullmatch: Python's `$` also matches before a final newline)."""
    return isinstance(value, str) and _ID.fullmatch(value) is not None


def safe_name(name: object) -> bool:
    """An asset / download / source file name: ^[A-Za-z0-9._-]+$ over the whole string (DESIGN.md 9.3), and not '.', '..'
    or a name ending in a dot (Windows drops trailing dots, so 'a.ms.' would open 'a.ms')."""
    return isinstance(name, str) and _NAME.fullmatch(name) is not None and not name.endswith('.')


def _rename_dir(src: Path, dst: Path, tries: int = 25) -> None:
    """os.replace for a folder, retried briefly: on Windows a file open in it (a download being served) blocks a rename."""
    for i in range(tries):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if i == tries - 1:
                raise
            time.sleep(0.2)


class LocalStore(DraftFiles, LibraryFiles):
    def __init__(self, root: Path) -> None:
        self.root = Path(root)
        self._lock = threading.RLock()
        self._exclusive_depth = 0                  # exclusive() nesting in the thread that holds self._lock
        self._cache: dict[Path, tuple[tuple[int, int, int], Any]] = {}
        self._uploads_lock = threading.Lock()      # session.json rewrites after a part (two parts may arrive at once)

    # ------------------------------------------------------------------------------------------------ locking
    @contextmanager
    def exclusive(self) -> Iterator[None]:
        """The writers' lock: this process's threads one at a time, and the store's cross-process file lock (the seed in
        another process), re-entrant in the thread that holds it."""
        with self._lock:
            if self._exclusive_depth:
                self._exclusive_depth += 1
                try:
                    yield
                finally:
                    self._exclusive_depth -= 1
                return
            with store_file_lock(self.root):
                self._exclusive_depth = 1
                try:
                    yield
                finally:
                    self._exclusive_depth = 0

    # ------------------------------------------------------------------------------------------------ paths and reading
    @property
    def projects_dir(self) -> Path:
        return self.root / 'projects'

    @property
    def staging_dir(self) -> Path:
        return self.root / '.staging'

    def project_dir(self, project_id: str) -> Path:
        if not is_project_id(project_id):
            raise NotFound('project_not_found', f'no project {project_id!r}')
        return self.projects_dir / project_id

    def version_dir(self, project_id: str, n: int) -> Path:
        return self.project_dir(project_id) / 'versions' / str(int(n))

    def rel(self, path: Path) -> str:
        """A store file's name for messages: relative to the store root (no server paths in the API's answers)."""
        try:
            return Path(path).relative_to(self.root).as_posix()
        except ValueError:
            return Path(path).name

    def _stat(self, path: Path) -> os.stat_result:
        """os.stat, a sharing violation retried; FileNotFoundError passes through, a lasting PermissionError -> StoreError."""
        try:
            return retry_on_sharing(lambda: os.stat(path))
        except PermissionError as exc:
            raise StoreError(f'{self.rel(path)} could not be read: it is locked by another program ({exc.strerror})') from exc

    def _read(self, path: Path) -> bytes:
        """A file's bytes, a sharing violation retried; FileNotFoundError passes through, a lasting PermissionError ->
        StoreError."""
        try:
            return read_bytes(path)
        except PermissionError as exc:
            raise StoreError(f'{self.rel(path)} could not be read: it is locked by another program ({exc.strerror})') from exc
        except IsADirectoryError as exc:
            raise StoreError(f'{self.rel(path)} is a folder, not a file') from exc

    def _cached(self, path: Path, parse: Any) -> Any:
        """parse(bytes) of a file, cached by its mtime, size and id. The stat is taken before and after the read: a file
        replaced in between is parsed again next time rather than cached under the old stat. FileNotFoundError passes
        through."""
        st = self._stat(path)
        key = (st.st_mtime_ns, st.st_size, st.st_ino)
        hit = self._cache.get(path)
        if hit and hit[0] == key:
            return hit[1]
        data = self._read(path)
        value = parse(data)
        after = self._stat(path)
        if (after.st_mtime_ns, after.st_size, after.st_ino) == key:
            self._cache[path] = (key, value)
        return value

    def _record(self, path: Path, cls: type[R]) -> R:
        def parse(raw: bytes) -> R:
            try:
                return cls.model_validate(loads_strict(raw))
            except (JsonError, ValidationError) as exc:
                raise StoreError(f'{self.rel(path)}: not a valid {cls.__name__}: {exc}') from exc
        record: R = self._cached(path, parse)
        return record

    # ------------------------------------------------------------------------------------------------ projects, versions
    def list_projects(self) -> list[ProjectMeta]:
        """Every readable project. One whose meta.json is broken is left out (and logged), so one bad project never takes
        the list (or the health check) down with it."""
        if not self.projects_dir.is_dir():
            return []
        out = []
        for d in sorted(self.projects_dir.iterdir(), key=lambda p: p.name):
            if not (d.is_dir() and is_project_id(d.name)):
                continue
            try:
                out.append(self.get_project(d.name))
            except NotFound:
                continue                                   # a folder without meta.json (one being made, or rubbish)
            except StoreError as exc:
                log.warning('project %s left out of the list: %s', d.name, exc)
        return out

    def get_project(self, project_id: str) -> ProjectMeta:
        path = self.project_dir(project_id) / 'meta.json'
        try:
            meta = self._record(path, ProjectMeta)
        except FileNotFoundError:
            raise NotFound('project_not_found', f'no project {project_id!r}') from None
        if meta.id != project_id:
            raise StoreError(f'{self.rel(path)}: id {meta.id!r} in the folder of {project_id!r}')
        return meta

    def list_versions(self, project_id: str) -> list[VersionMeta]:
        return [self.get_version(project_id, n) for n in sorted(self.get_project(project_id).versions)]

    def get_version(self, project_id: str, n: int) -> VersionMeta:
        meta = self.get_project(project_id)
        if n not in meta.versions:
            raise self._no_version(project_id, n)
        path = self.version_dir(project_id, n) / 'version.json'
        try:
            version = self._record(path, VersionMeta)
        except FileNotFoundError:                # meta.json lists it, the disk does not have it: the store is broken
            raise StoreError(f'{self.rel(path)} is missing (meta.json of {project_id!r} lists version {n})') from None
        if version.project_id != project_id or version.version != n:
            raise StoreError(f'{self.rel(path)}: says {version.project_id} v{version.version}')
        return version

    def _no_version(self, project_id: str, n: int) -> NotFound:
        """version_not_found, saying so when the version was deleted (its folder holds the tombstone)."""
        if self.is_deleted_version(project_id, n):
            return NotFound('version_not_found', f'version {n} of {project_id!r} was deleted')
        return NotFound('version_not_found', f'project {project_id!r} has no version {n}')

    def is_deleted_version(self, project_id: str, n: int) -> bool:
        """versions/<n>/ is a deleted version's tombstone (deleted.json)."""
        try:
            return (self.version_dir(project_id, n) / DELETED_VERSION_FILE).is_file()
        except (NotFound, ValueError, OSError):
            return False

    def version_folder_numbers(self, project_id: str) -> list[int]:
        """Every numbered folder under versions/: the versions listed, the deleted ones (their tombstones) and any other
        left there. create_version numbers after the highest of these, so a number is never given twice."""
        d = self.project_dir(project_id) / 'versions'
        try:
            names = os.listdir(d)
        except (FileNotFoundError, NotADirectoryError):
            return []
        return sorted(int(name) for name in names if _VERSION_FOLDER.fullmatch(name) and (d / name).is_dir())

    # ------------------------------------------------------------------------------------------------ files
    def read_json_bytes(self, project_id: str, n: int, name: Literal['model.json', 'stages.json']) -> bytes:
        if name not in ('model.json', 'stages.json'):
            raise ValueError(f'read_json_bytes: {name!r} is neither model.json nor stages.json')
        self.get_version(project_id, n)
        path = self.version_dir(project_id, n) / name
        try:
            return self._read(path)
        except FileNotFoundError:
            if name == 'stages.json':
                raise NotFound('no_stages', f'{project_id} v{n} has no build replay') from None
            raise StoreError(f'{self.rel(path)} is missing') from None

    def read_file_bytes(self, project_id: str, n: int | None, name: StoreFileName, missing_ok: bool = False) -> bytes | None:
        if n is None:
            if name != 'meta.json':
                raise ValueError(f'read_file_bytes: {name!r} needs a version')
            self.get_project(project_id)
            path = self.project_dir(project_id) / 'meta.json'
        else:
            if name not in ('version.json', 'overrides.json', 'model.json', 'stages.json'):
                raise ValueError(f'read_file_bytes: {name!r} is not a version file')
            self.get_version(project_id, n)
            path = self.version_dir(project_id, n) / name
        try:
            return self._read(path)
        except FileNotFoundError:
            if missing_ok:
                return None
            raise NotFound('file_not_found', f'{project_id}{"" if n is None else f" v{n}"} has no {name}') from None

    def _asset_path(self, project_id: str, n: int, name: str) -> tuple[Path, Any]:
        if not safe_name(name):
            raise NotFound('asset_not_found', f'no asset {name!r}')
        version = self.get_version(project_id, n)
        meta = version.asset(name)
        path = self.version_dir(project_id, n) / 'assets' / name
        if meta is None or not path.is_file():
            raise NotFound('asset_not_found', f'{project_id} v{n} has no asset {name!r}')
        return path, meta

    def asset(self, project_id: str, n: int, name: str) -> BlobRef:
        path, meta = self._asset_path(project_id, n, name)
        return BlobRef(media_type=meta.media_type, size=self._stat(path).st_size, sha1=meta.sha1, path=path)

    def asset_bytes(self, project_id: str, n: int, name: str) -> bytes:
        path, _meta = self._asset_path(project_id, n, name)
        try:
            return self._read(path)
        except FileNotFoundError:
            raise NotFound('asset_not_found', f'{project_id} v{n} has no asset {name!r}') from None

    def download(self, project_id: str, n: int, name: str) -> BlobRef:
        if not safe_name(name):
            raise NotFound('download_not_found', f'no download {name!r}')
        self.get_version(project_id, n)
        path = self.version_dir(project_id, n) / 'downloads' / name
        try:
            sha1 = self._cached(path, sha1_hex)
            size = self._stat(path).st_size
        except FileNotFoundError:
            raise NotFound('download_not_found', f'{project_id} v{n} has no download {name!r}') from None
        return BlobRef(media_type=download_media_type(name), size=size, sha1=sha1, path=path)

    def download_bytes(self, project_id: str, n: int, name: str) -> bytes:
        """downloads/<name> as stored (step BX: the 3ds Max script is filtered for deleted boxes before it is sent)."""
        if not safe_name(name):
            raise NotFound('download_not_found', f'no download {name!r}')
        self.get_version(project_id, n)
        try:
            return self._read(self.version_dir(project_id, n) / 'downloads' / name)
        except FileNotFoundError:
            raise NotFound('download_not_found', f'{project_id} v{n} has no download {name!r}') from None

    # ------------------------------------------------------------------------------------------------ saved heights
    def read_overrides(self, project_id: str, n: int) -> HeightOverridesFile | None:
        self.get_version(project_id, n)
        path = self.version_dir(project_id, n) / 'overrides.json'
        try:
            return self._record(path, HeightOverridesFile)
        except FileNotFoundError:
            return None

    def write_overrides(self, project_id: str, n: int, heights: dict[str, int],
                        if_revision: int | None = None,
                        piece_edits: Mapping[str, Any] | None = None,
                        edits: Mapping[str, Any] | None = None,
                        fv: Mapping[str, Any] | None = None) -> HeightOverridesFile:
        """Replaces the saved map (revision + 1, atomic); the project's updatedAt follows a later save. With `if_revision`
        (the request's If-Match), RevisionConflict unless the saved heights are at that revision now (0: none saved).

        `piece_edits` (step BX, docs/boxes/DESIGN.md 3.1): None keeps the saved edits as they are; a map replaces them,
        each entry written by hand (so an optional field is never written as null): `removed` only when exactly true and,
        since step BE (docs/boxes/BE-DESIGN.md BE-3), `kind`, `name` and `place` (x, y, rot, w, d and `floor` only when
        given); an entry with nothing left is dropped. An empty map is no `pieceEdits` key at all.

        `edits` (step BE): None keeps the five keys kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes as they are
        saved; a mapping of those JSON names replaces all five (a key missing or empty: absent). The caller (the PUT, the
        carry) has already checked, closed and ordered the record against the model (furniture_edits.canonical / live);
        the store does not know the model.

        `fv` (step FV, M1d): the record's FV members, modelChoices, looks, finishes, light, lightKindEdits, views. None
        keeps every one as saved; a mapping of those JSON names replaces only the members it names (a value None or
        empty: the member is absent) and keeps the others as saved. So a heights save never drops a member it did not
        send. The caller has checked the values; the store writes them as given (a plain JSON copy)."""
        with self.exclusive():
            old = self.read_overrides(project_id, n)
            if if_revision is not None and (old.revision if old else 0) != if_revision:
                raise RevisionConflict(if_revision, old)
            if piece_edits is None:
                pieces = dict(old.piece_edits) if old is not None and old.piece_edits else None
            else:
                pieces = {str(pid): entry for pid, edit in piece_edits.items() if (entry := piece_entry(edit))} or None
            if edits is None:
                five = {f: getattr(old, f) for f in _FIVE.values()} if old is not None else {}
            else:
                five = {f: (json_copy(edits.get(k)) or None) for k, f in _FIVE.items()}
            members = {f: getattr(old, f) or None for f in _FV.values()} if old is not None else {}   # empty: absent
            if fv is not None:
                members.update({f: (json_copy(fv[k]) or None) for k, f in _FV.items() if k in fv})
            record = HeightOverridesFile(format=OVERRIDES_FORMAT, heights={k: int(v) for k, v in heights.items()},
                                         piece_edits=pieces, **five, **members, revision=(old.revision if old else 0) + 1,
                                         updated_at=iso_utc())
            path = self.version_dir(project_id, n) / 'overrides.json'
            atomic_write_bytes(path, dumps_pretty(record.to_json()))
            meta = self.get_project(project_id)
            if record.updated_at > meta.updated_at:
                self.write_project_meta(meta.model_copy(update={'updated_at': record.updated_at}))
            return record

    # ------------------------------------------------------------------------------------------------ writing (seed, next milestone)
    def write_project_meta(self, meta: ProjectMeta) -> None:
        path = self.project_dir(meta.id) / 'meta.json'
        data = dumps_pretty(meta.to_json())
        with self.exclusive():
            try:
                if self._read(path) == data:
                    return                                  # unchanged: keep the file (and its mtime) as it is
            except FileNotFoundError:
                pass
            atomic_write_bytes(path, data)

    def new_version_staging(self, project_id: str) -> Path:
        """An empty folder versions/.staging-<uuid>/ to write a whole version into (then commit_version)."""
        d = self.project_dir(project_id) / 'versions' / f'.staging-{uuid.uuid4().hex}'
        d.mkdir(parents=True)
        return d

    def commit_version(self, project_id: str, n: int, staging: Path, keep: Iterable[str] = KEPT_ON_REBUILD) -> None:
        """Rename a staged version folder to versions/<n>/. An existing folder is replaced, keeping the files named in
        `keep` (copied into the new folder before the swap, so it is whole the moment it appears). The copy and the swap
        happen under exclusive(): a heights save (any process) lands before the copy or after the swap, never between."""
        target = self.version_dir(project_id, n)
        with self.exclusive():
            if target.exists():
                for name in keep:
                    if (target / name).is_file() and not (staging / name).exists():
                        shutil.copy2(target / name, staging / name)
                trash = target.parent / f'.old-{uuid.uuid4().hex}'
                _rename_dir(target, trash)
                try:
                    _rename_dir(staging, target)
                except BaseException:
                    _rename_dir(trash, target)
                    raise
                # The new folder is in place: the old one is only rubbish now. A file still open in it on Windows must not
                # fail the commit (a leftover .old-* folder is never read: readers take versions/<digits>/ only).
                shutil.rmtree(trash, ignore_errors=True)
            else:
                _rename_dir(staging, target)

    def discard_staging(self, staging: Path) -> None:
        shutil.rmtree(staging, ignore_errors=True)

    def create_project(self, meta: NewProject) -> ProjectMeta:
        if not is_project_id(meta.id):
            raise ValueError(f'project id {meta.id!r} does not match {PROJECT_ID_PATTERN}')
        with self.exclusive():
            d = self.project_dir(meta.id)
            if (d / 'meta.json').exists():
                raise StoreConflict(f'project {meta.id!r} exists')
            now = iso_utc()
            record = ProjectMeta(format=PROJECT_FORMAT, id=meta.id, name=meta.name, short_name=meta.short_name,
                                 project_no=meta.project_no, source_kind=meta.source_kind, created_at=now, updated_at=now,
                                 latest_version=0, versions=[])
            (d / 'versions').mkdir(parents=True, exist_ok=True)
            self.write_project_meta(record)
            return record

    def stage(self, name: str, chunks: Iterable[bytes]) -> StagedRef:
        """Streams `chunks` to data/.staging/<key> (a .part file renamed when complete); the key names it in a draft."""
        safe = re.sub(r'[^A-Za-z0-9._-]+', '-', name or 'upload').strip('.-')[:64] or 'upload'
        key = f'{uuid.uuid4().hex}-{safe}'
        self.staging_dir.mkdir(parents=True, exist_ok=True)
        part = self.staging_dir / f'{key}.part'
        with open(part, 'wb') as f:
            for chunk in chunks:
                f.write(chunk)
        os.replace(part, self.staging_dir / key)
        return StagedRef(key)

    def staged_path(self, ref: StagedRef) -> Path:
        if not re.fullmatch(r'[0-9a-f]{32}-[A-Za-z0-9._-]{1,64}', ref.key):
            raise NotFound('staged_not_found', f'no staged file {ref.key!r}')
        path = self.staging_dir / ref.key
        if not path.is_file():
            raise NotFound('staged_not_found', f'no staged file {ref.key!r}')
        return path

    def _blob_bytes(self, src: BlobSource) -> bytes:
        return src if isinstance(src, bytes) else self.staged_path(src).read_bytes()

    def _place(self, src: BlobSource, dst: Path) -> bytes | None:
        """Writes bytes, or MOVES a staged file (it never passes through memory); returns the bytes when it had them."""
        dst.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(src, bytes):
            dst.write_bytes(src)
            return src
        os.replace(self.staged_path(src), dst)
        return None

    def create_version(self, project_id: str, draft: VersionDraft) -> VersionMeta:
        """DESIGN.md 9.5: validates the model (5.6) and the replay data, allocates n = latestVersion + 1 (since the deletes
        of 12 Nov: after the highest version folder, a deleted version's tombstone included; DEL.md), writes everything
        into versions/.staging-<uuid>/, renames it to versions/<n>/ (atomic), carries the previous saved heights for the
        kinds the new model still has (when asked), then updates meta.json last. The stamp is sha1(model.json)[:12].
        Assets are raster pictures only (PNG, JPEG, WebP, GIF by their bytes): an SVG or anything else is refused, so an
        asset URL can never serve a document that runs script in the staff app's origin.

        The upload milestone (docs/upload/DESIGN.md U-11.1): a `.ms` download whose line-2 stamp is not
        sha1(model.json)[:12] (seed.build.ms_stamp) is refused, checked AFTER the file-name checks; `project_data` (the
        BuildSettings the version was built with) is written as versions/<n>/project-data.json.

        The rooms milestone (docs/rooms/DESIGN.md R-12.2): version.json's `modelFormat` is 'built-model/2' when the
        model has the `stairways` key, else 'built-model/1' (builtmodel.model_format, through seed.build.version_record).
        The version's counts are unchanged: `rooms` still counts the drawn names (model.rooms).

        Step BX (docs/boxes/DESIGN.md 5.1): with `carry_overrides_from`, the old version's deleted boxes carry too, by
        fingerprint and one-to-one, never by bare id (piece_edits.carry); overrides.json (revision 1) is written when the
        carried heights or the carried edits are not empty, and source/carried-edits.json whenever the old version had
        edits (the name is reserved: a draft's own source file of that name is refused).

        Step BE (docs/boxes/BE-DESIGN.md BE-4): the carry runs whenever the old record holds any edit (pieceEdits,
        kindEdits, addedKinds or addedBoxes; furniture_edits.carry): kinds, names and places of the same boxes, the boxes
        added by hand (kept on their floor), the kinds they use, the counter; overrides.json is written when the heights
        or any carried part is not empty."""
        from .. import piece_edits                                    # noqa: PLC0415 (it imports the API's errors)
        from ..checks import validate_presentation, validate_replay   # noqa: PLC0415 (checks imports the seed's helpers)
        from ..seed.build import ms_stamp, version_record             # noqa: PLC0415

        model_raw = self._blob_bytes(draft.model_json)
        model = builtmodel.validate_bytes(model_raw)
        stages_raw = self._blob_bytes(draft.stages_json) if draft.stages_json is not None else None
        if stages_raw is not None:
            validate_replay(loads_strict(stages_raw), model)
        validate_presentation(draft.presentation, model)
        for group in (draft.assets, draft.downloads, draft.source):
            for name in group:
                if not safe_name(name):
                    raise ValueError(f'file name {name!r} does not match {FILE_NAME_PATTERN} (or is only dots / ends in a dot)')
        if piece_edits.CARRIED_FILE in draft.source:
            raise ValueError(f'source/{piece_edits.CARRIED_FILE} is the carried-edits record the store writes itself')
        stamp = sha1_hex(model_raw)[:12]
        for name, src in draft.downloads.items():
            if name.lower().endswith('.ms'):
                found = ms_stamp(self._blob_bytes(src))
                if found != stamp:
                    raise ValueError(f'{name}: line 2 says model data {found}, the model is {stamp} (U-11.1)')
        roles = asset_roles(model, draft.assets)
        with self.exclusive():
            meta = self.get_project(project_id)
            # after every number this project has ever had: a deleted version's folder (its tombstone) still counts, so a
            # number is never given to two versions (docs/contract-issues/DEL.md)
            n = max(meta.latest_version, *meta.versions, *self.version_folder_numbers(project_id), 0) + 1
            staging = self.new_version_staging(project_id)
            try:
                self._place(draft.model_json, staging / 'model.json')          # a staged file is moved into place
                if draft.stages_json is not None:
                    self._place(draft.stages_json, staging / 'stages.json')
                if (staging / 'model.json').read_bytes() != model_raw:
                    raise StoreError('the staged model changed while the version was written')
                assets = []
                for name, src in draft.assets.items():
                    dst = staging / 'assets' / name
                    self._place(src, dst)
                    data = dst.read_bytes()
                    media = media_type_of(data, name)
                    if media not in RASTER_MEDIA_TYPES:
                        raise ValueError(f'asset {name!r} is not a PNG, JPEG, WebP or GIF picture (by its bytes)')
                    role, floor, ref = roles[name]
                    assets.append({'name': name, 'role': role, 'floor': floor, 'mediaType': media,
                                   'bytes': len(data), 'sha1': sha1_hex(data), 'modelRef': ref})
                for folder, group in (('downloads', draft.downloads), ('source', draft.source)):
                    for name, src in group.items():
                        self._place(src, staging / folder / name)
                if draft.project_data is not None:
                    self._place(draft.project_data, staging / 'project-data.json')
                max_script = next((name for name in sorted(draft.downloads) if name.lower().endswith('.ms')), None)
                now = iso_utc()
                record = version_record(
                    project_id=project_id, n=n, label=draft.label, created_at=now, source_kind=draft.source_kind,
                    source_files=list(draft.source_files), model=model, model_sha1=sha1_hex(model_raw),
                    stamp=stamp, stamp_source='model.json', has_stages=stages_raw is not None,
                    assets=assets, max_script=max_script, presentation=draft.presentation, seed=None)
                (staging / 'version.json').write_bytes(dumps_pretty(record))
                if draft.carry_overrides_from is not None:
                    old = self.read_overrides(project_id, draft.carry_overrides_from)
                    carried = carry_heights(old.heights if old else {}, model)
                    parts: dict[str, Any] = {}
                    # step BE (BE-4): the carry runs whenever the old record holds any edit (deleted, re-kinded, named,
                    # moved or added boxes, kinds), not only deletions; step FV (M1d): or model choices
                    if old is not None and any(getattr(old, f) for f in _EDIT_FIELDS):
                        found = self.carry_furniture_edits(project_id, draft.carry_overrides_from, old, model)
                        if found is not None:
                            parts, record_of_carry = found
                            self._place(dumps_pretty(record_of_carry), staging / 'source' / piece_edits.CARRIED_FILE)
                    # step FV (M2a, M3b, M6a): the looks, the finishes, the light, the light kind edits and the saved views
                    # carry too, even when nothing else does (fv_scene.carry_scene)
                    scene: dict[str, Any] = {}
                    if old is not None and (old.looks or old.views or old.finishes or old.light or old.light_kind_edits):
                        scene = self.carry_scene(project_id, draft.carry_overrides_from, old, model)
                    heights = {**carried, **(parts.get('heights') or {})}
                    # written when a height or an edit carried (the counter alone is no edit: BX writes no file then)
                    if heights or any(parts.get(k) for k in ('pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes',
                                                             'modelChoices')) or scene:
                        (staging / 'overrides.json').write_bytes(dumps_pretty(HeightOverridesFile(
                            format=OVERRIDES_FORMAT, heights=heights, piece_edits=parts.get('pieceEdits') or None,
                            **{f: (json_copy(parts.get(k)) or None) for k, f in _FIVE.items()},
                            model_choices=json_copy(parts.get('modelChoices')) or None,
                            looks=json_copy(scene.get('looks')) or None, finishes=json_copy(scene.get('finishes')) or None,
                            light=json_copy(scene.get('light')) or None,
                            light_kind_edits=json_copy(scene.get('lightKindEdits')) or None,
                            views=json_copy(scene.get('views')) or None, revision=1, updated_at=now).to_json()))
                self.commit_version(project_id, n, staging, keep=())
            except BaseException:
                self.discard_staging(staging)
                raise
            self.write_project_meta(meta.model_copy(update={
                'latest_version': n, 'versions': sorted({*meta.versions, n}), 'updated_at': max(now, meta.updated_at)}))
            return self.get_version(project_id, n)

    def carry_piece_edits(self, project_id: str, n: int, saved: Any,
                          new_model: Mapping[str, Any]) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """Version n's saved piece edits carried into `new_model` (step BX, docs/boxes/DESIGN.md 5.1): (the new pieceEdits,
        the carried-edits.json record), or None when version n has no live edits. Version n's model is read as stored and
        checked against its modelSha1, as every route checks it (a model changed on disk: StoreError)."""
        from .. import piece_edits                                    # noqa: PLC0415 (it imports the API's errors)

        return piece_edits.carry_into(self.stored_model(project_id, n), saved, new_model, n)

    def carry_furniture_edits(self, project_id: str, n: int, saved: HeightOverridesFile,
                              new_model: Mapping[str, Any]) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """Version n's saved furniture record carried into `new_model` (step BE, docs/boxes/BE-DESIGN.md BE-4;
        furniture_edits.carry): (the new record's parts with the heights its carried added kinds bring, the
        carried-edits.json record), or None when version n's record holds no live edit. BX's result exactly for a record
        of deletions only."""
        from .. import furniture_edits                                # noqa: PLC0415 (it imports the API's errors)

        record = {'pieceEdits': saved.piece_edits, **{k: getattr(saved, f) for k, f in _FIVE.items()},
                  'modelChoices': saved.model_choices}
        return furniture_edits.carry(self.stored_model(project_id, n), record, new_model, n, saved.heights)

    def carry_scene(self, project_id: str, n: int, saved: HeightOverridesFile,
                    new_model: Mapping[str, Any]) -> dict[str, Any]:
        """Version n's saved looks, finishes, light, light kind edits and views carried into `new_model` (step FV, M2a, M3b and
        M6a, docs/fv/FV-DESIGN.md FV-3.4, FV-3.7, FV-4, FV-5; fv_scene.carry_scene): {'looks'?, 'finishes'?, 'light'?,
        'lightKindEdits'?, 'views'?}, each only when something carries. The looks, the finishes and the light are carried as they
        are (nothing is matched to a room of the new version here, and an entry that will not match is not listed anywhere: the
        panel lists it); the light kind edits by kind key, an entry kept when `new_model`'s lightKinds has the key and dropped
        otherwise (nothing is listed: no box is lost); the views and the finishes' entries go through the floor pairing the added
        boxes use (fv_scene.scene_floor_map: FVR, R1-2; a floor whose level was corrected is kept), a view or an entry whose
        floor has no pair (no floor of its stack left) dropped.
        Version n's model is read (as stored, checked against its modelSha1) only when it has views or finish entries: the
        others need none."""
        from .. import fv_scene                                       # noqa: PLC0415 (it imports the API's errors)

        f = saved.finishes if isinstance(saved.finishes, Mapping) else {}
        entries = bool(f.get('rooms')) or bool(f.get('faces'))
        old_model = self.stored_model(project_id, n) if saved.views or entries else None
        return fv_scene.carry_scene(old_model, saved.looks, saved.views, new_model, saved_finishes=saved.finishes,
                                    saved_light=saved.light, saved_light_kind_edits=saved.light_kind_edits)

    def stored_model(self, project_id: str, n: int) -> Any:
        """Version n's model.json, parsed strictly and checked against its modelSha1 (a model changed on disk:
        StoreError)."""
        version = self.get_version(project_id, n)
        path = self.version_dir(project_id, n) / 'model.json'
        raw = self.read_json_bytes(project_id, n, 'model.json')
        if sha1_hex(raw) != version.model_sha1:
            raise StoreError(f'{self.rel(path)} does not match the modelSha1 of its version.json (changed on disk?)')
        try:
            return loads_strict(raw)
        except JsonError as exc:
            raise StoreError(f'{self.rel(path)} is not strict JSON: {exc}') from exc

    # ------------------------------------------------------------------------------------------------ client links (step H1)
    def _share_path(self, project_id: str, n: int) -> Path:
        return self.version_dir(project_id, n) / SHARE_FILE

    def _read_share_file(self, path: Path) -> ShareRecord | None:
        """The link in a share.json; None when there is none or it cannot be read (logged: a broken link is no link)."""
        try:
            return self._record(path, ShareRecord)
        except (FileNotFoundError, NotADirectoryError):
            return None
        except StoreError as exc:
            log.warning('%s is ignored, the version has no client link: %s', self.rel(path), exc)
            return None

    def read_share(self, project_id: str, n: int) -> ShareRecord | None:
        self.get_version(project_id, n)
        return self._read_share_file(self._share_path(project_id, n))

    def put_share(self, project_id: str, n: int, record: ShareRecord) -> ShareRecord:
        with self.exclusive():
            self.get_version(project_id, n)
            path = self._share_path(project_id, n)
            existing = self._read_share_file(path)
            if existing is not None:
                return existing
            atomic_write_bytes(path, dumps_pretty(record.to_json()))
            return record

    def delete_share(self, project_id: str, n: int) -> None:
        with self.exclusive():
            self.get_version(project_id, n)
            path = self._share_path(project_id, n)
            try:
                retry_on_sharing(lambda: os.unlink(path))
            except FileNotFoundError:
                pass
            self._cache.pop(path, None)

    def find_share(self, code: str) -> tuple[str, int] | None:
        """The (project, version) whose link has this code: every version's share.json is looked at (the store is small),
        each code compared in constant time, so where the match lies shows in no timing."""
        want = code.encode('utf-8')
        found: tuple[str, int] | None = None
        for meta in self.list_projects():
            for n in meta.versions:
                record = self._read_share_file(self._share_path(meta.id, n))
                if record is not None and hmac.compare_digest(record.code.encode('utf-8'), want):
                    found = (meta.id, n)
        return found

    # ------------------------------------------------------------------------------------------------ deleting (DEL.md)
    def delete_version(self, project_id: str, n: int,
                       check: Callable[[ProjectMeta], None] | None = None) -> ProjectMeta:
        """Deletes version n (docs/contract-issues/DEL.md), under the writers' lock. `check(meta)` runs first (the API's
        409s). meta.json is written first: the version leaves every listing at once and latestVersion becomes the highest
        version left. Then versions/<n>/ is swapped (commit_version) for a folder holding only deleted.json, the
        tombstone that keeps the number taken (create_version). When the swap fails (a file of the version held open
        past the retries: PermissionError), meta.json is put back and nothing has changed. The project's only version is
        never deleted (StoreConflict: delete the project instead). Returns the new meta."""
        with self.exclusive():
            meta = self.get_project(project_id)
            if n not in meta.versions:
                raise self._no_version(project_id, n)
            if check is not None:
                check(meta)
            rest = sorted(v for v in meta.versions if v != n)
            if not rest:
                raise StoreConflict(f'v{n} is the only version of {project_id!r}: delete the project instead')
            try:
                gone: VersionMeta | None = self.get_version(project_id, n)
            except StoreError:                             # a broken version.json: it can still be deleted
                gone = None
            now = iso_utc()
            new = meta.model_copy(update={'versions': rest, 'latest_version': rest[-1],
                                          'updated_at': max(now, meta.updated_at)})
            self.write_project_meta(new)
            staging: Path | None = None
            try:
                staging = self.new_version_staging(project_id)
                (staging / DELETED_VERSION_FILE).write_bytes(dumps_pretty({
                    'format': DELETED_VERSION_FORMAT, 'version': n, 'label': gone.label if gone else None,
                    'stamp': gone.stamp if gone else None, 'deletedAt': now}))
                self.commit_version(project_id, n, staging, keep=())
            except BaseException:
                if staging is not None:
                    self.discard_staging(staging)
                self.write_project_meta(meta)              # the version is listed again, as it was
                raise
            return new

    def delete_project(self, project_id: str, check: Callable[[ProjectMeta], None] | None = None) -> None:
        """Removes the project's whole folder (docs/contract-issues/DEL.md): its versions, drafts and their runs, uploaded
        drawings, project settings. Under the writers' lock `check(meta)` runs (the API's 409s), then the folder is
        renamed to projects/.del-<8 hex>: it leaves every listing at once (no project id starts with a dot), and a
        project made later with the same id starts empty. A file open in it on Windows (a download being sent) blocks the
        rename: PermissionError after the retries, nothing changed. The renamed folder is then removed (what cannot be
        removed now stays as rubbish nobody reads; the next delete tries again), and the project's upload sessions go
        too. Shared things stay: the offices' memory (mappings/) and the converter's cache."""
        with self.exclusive():
            meta = self.get_project(project_id)            # project_not_found
            if check is not None:
                check(meta)
            trash = self.projects_dir / f'{_TRASH_PREFIX}{uuid.uuid4().hex[:8]}'
            _rename_dir(self.project_dir(project_id), trash)
        folder = self.project_dir(project_id)
        self._cache = {k: v for k, v in self._cache.items() if folder not in k.parents}
        self._drop_upload_sessions(project_id)
        for leftover in [trash, *(p for p in self.projects_dir.iterdir()
                                  if p.name.startswith(_TRASH_PREFIX) and p != trash and p.is_dir())]:
            try:
                rmtree(leftover)
            except OSError as exc:
                log.warning('the folder of a deleted project was not removed whole (%s): %s', self.rel(leftover), exc)

    def _drop_upload_sessions(self, project_id: str) -> None:
        """Removes the upload sessions (data/.uploads/<id>/) of a deleted project: a part sent later gets upload_not_found."""
        d = self.root / '.uploads'
        if not d.is_dir():
            return
        for s in d.iterdir():
            try:
                if self._record(s / 'session.json', UploadSessionFile).project_id == project_id:
                    rmtree(s)
            except (FileNotFoundError, NotADirectoryError, StoreError):
                continue
            except OSError as exc:
                log.warning('upload session %s of the deleted project %s was not removed: %s', s.name, project_id, exc)


def asset_roles(model: Mapping[str, Any], assets: Iterable[str]) -> dict[str, tuple[str, str | None, str | None]]:
    """name -> (role, floor, modelRef): 'topview.png' is the thumbnail; a plan picture carries the name of its floor's
    pictureFrame file (its last path part). Anything else is refused (an asset is one of the two)."""
    by_file = {Path(pf['file'].replace('\\', '/')).name: (key, pf['file'])
               for key, pf in (model.get('pictureFrame') or {}).items()}
    out: dict[str, tuple[str, str | None, str | None]] = {}
    for name in assets:
        if name == 'topview.png':
            out[name] = ('thumbnail', None, None)
        elif name in by_file:
            out[name] = ('plan-picture', by_file[name][0], by_file[name][1])
        else:
            raise ValueError(f'asset {name!r} is neither topview.png nor a pictureFrame file of the model')
    return out


def carry_heights(heights: Mapping[str, int], model: Mapping[str, Any]) -> dict[str, int]:
    """The saved heights a new version keeps: kinds the model still has, values that still differ from its heights."""
    kinds = {k['key']: k for k in model.get('furnitureKinds') or []}
    return {key: int(heights[key]) for key in kinds if key in heights and heights[key] != kinds[key]['height']}


def _removes(edit: Any) -> bool:
    """A piece edit that removes its piece: `removed` exactly true (a JSON object, or the API's PieceEdit)."""
    if isinstance(edit, Mapping):
        return edit.get('removed') is True
    return getattr(edit, 'removed', None) is True


#: step BE's five record keys: JSON name -> HeightOverridesFile attribute
_FIVE = {'kindEdits': 'kind_edits', 'addedKinds': 'added_kinds', 'addedBoxes': 'added_boxes', 'lastAdded': 'last_added',
         'maxScenes': 'max_scenes'}
#: step FV's six record members (FV-2.5, FV-3.4, FV-4, FV-5): JSON name -> HeightOverridesFile attribute
_FV = {'modelChoices': 'model_choices', 'looks': 'looks', 'finishes': 'finishes', 'light': 'light',
       'lightKindEdits': 'light_kind_edits', 'views': 'views'}
#: the record fields that are edits: the carry runs when any of them is not empty (BE-4's gate; step FV: model choices too)
_EDIT_FIELDS = ('piece_edits', 'kind_edits', 'added_kinds', 'added_boxes', 'model_choices')
_PLACE = ('x', 'y', 'rot', 'w', 'd')


def _member(edit: Any, name: str) -> Any:
    return edit.get(name) if isinstance(edit, Mapping) else getattr(edit, name, None)


def piece_entry(edit: Any) -> dict[str, Any] | None:
    """One pieceEdits entry as written (a JSON object or the API's PieceEdit; step BX, extended by step BE): `removed`
    only when exactly true, `kind` and `name` when texts, `place` {x, y, rot, w, d[, floor]} when it has its five numbers;
    never a null. None when nothing is left."""
    out: dict[str, Any] = {}
    if _removes(edit):
        out['removed'] = True
    for name in ('kind', 'name'):
        v = _member(edit, name)
        if isinstance(v, str) and v:
            out[name] = v
    pl = _member(edit, 'place')
    if pl is not None:
        nums = {k: _member(pl, k) for k in _PLACE}
        if all(isinstance(v, int | float) and not isinstance(v, bool) for v in nums.values()):
            place = {k: float(v) for k, v in nums.items()}
            floor = _member(pl, 'floor')
            if isinstance(floor, str) and floor:
                place['floor'] = floor
            out['place'] = place
    return out or None


def json_copy(v: Any) -> Any:
    """A plain JSON copy (dicts, lists, texts, numbers, booleans) of a record member, so a caller's later change cannot
    reach the stored record."""
    if isinstance(v, Mapping):
        return {str(k): json_copy(x) for k, x in v.items()}
    if isinstance(v, list | tuple):
        return [json_copy(x) for x in v]
    return v
