"""LocalStore's part of the company furniture library (step FV, docs/fv/FV-DESIGN.md FV-2.2; work order M1a, 11 Dec 2026): a mixin
LocalStore inherits, as store/drafts.py is, so store/local.py keeps its own code as it was. It implements `LibraryStore`
(store/base.py):

    <root>/library/index.json            LibraryIndexFile: revision, updatedAt, models[], materials[], nameRules[]
    <root>/library/blobs/<sha1>          content-addressed files (originals, copies, textures), no extension

Folders and files are made when first written: a store that never saw a library has no `library/` folder, and a read writes
nothing. Every write takes `exclusive()` (the store's own lock, across processes too) and is atomic (jsonio.atomic_write_bytes).

* `write_library` replaces the three lists, revision + 1, and with `if_revision` refuses a stale one (LibraryRevisionConflict;
  0 is "no index file yet"). Under the same lock it takes care of the blobs: every blob an entry names that the saved index did
  not name must be stored already (else LibraryBlobMissing: a create that raced a delete), and after the index is replaced the
  blobs the saved index named and the new one does not are removed ("blobs no entry uses any more"). Only those: a file put
  for a model that is not made yet is never swept by another save.
* `put_library_blob` stores bytes under their sha1 (a blob that exists is left as it is); the route has checked the hash, the
  store checks it again.
"""
from __future__ import annotations

import copy
import logging
import os
import re
from contextlib import AbstractContextManager
from pathlib import Path
from typing import TYPE_CHECKING, Any

from ..jsonio import atomic_write_bytes, dumps_pretty, iso_utc, retry_on_sharing, sha1_hex
from ..library.rules import blob_refs
from .base import BlobRef, LibraryIndexFile, LibraryRevisionConflict, NotFound, StoreError

log = logging.getLogger('walkthrough_api.store')

_SHA1 = re.compile(r'[0-9a-f]{40}')
LIBRARY_DIR = 'library'
INDEX_FILE = 'index.json'


class LibraryBlobMissing(StoreError):
    """write_library was given an entry that names a blob which is not stored (never put, or swept by a save in between)."""

    def __init__(self, missing: list[str]) -> None:
        super().__init__(f'{len(missing)} library file(s) are not stored: {", ".join(m[:12] for m in missing[:5])}')
        self.missing = missing


class LibraryFiles:
    """The library's part of LocalStore (see the module text). Uses LocalStore's root, exclusive, _record, _read, _stat and
    DraftFiles' check_path."""

    root: Path

    if TYPE_CHECKING:
        def exclusive(self) -> AbstractContextManager[None]: ...
        def _record(self, path: Path, cls: Any) -> Any: ...
        def _read(self, path: Path) -> bytes: ...
        def _stat(self, path: Path) -> os.stat_result: ...
        def check_path(self, path: Path) -> Path: ...
        def rel(self, path: Path) -> str: ...

    @property
    def library_dir(self) -> Path:
        return self.root / LIBRARY_DIR

    def _blob_path(self, sha1: str) -> Path:
        if not isinstance(sha1, str) or _SHA1.fullmatch(sha1) is None:
            raise NotFound('blob_not_found', 'no such library file')
        return self.library_dir / 'blobs' / sha1

    # ------------------------------------------------------------------------------------------------ the index
    def read_library(self) -> LibraryIndexFile | None:
        """The saved index (cached by the file's stamp, as every record), None when there is no index file."""
        try:
            record: LibraryIndexFile = self._record(self.library_dir / INDEX_FILE, LibraryIndexFile)
        except FileNotFoundError:
            return None
        return record

    def write_library(self, models: list[Any], materials: list[Any], name_rules: list[Any],
                      if_revision: int | None = None) -> LibraryIndexFile:
        with self.exclusive():
            old = self.read_library()
            current = old.revision if old else 0
            if if_revision is not None and if_revision != current:
                raise LibraryRevisionConflict(if_revision, old)
            before = blob_refs(old.models, old.materials) if old else set()
            after = blob_refs(models, materials)
            missing = sorted(s for s in after - before if not self._blob_path(s).is_file())
            if missing:
                raise LibraryBlobMissing(missing)
            record = LibraryIndexFile(revision=current + 1, updated_at=iso_utc(), models=copy.deepcopy(models),
                                      materials=copy.deepcopy(materials), name_rules=copy.deepcopy(name_rules))
            path = self.library_dir / INDEX_FILE
            self.check_path(path)
            atomic_write_bytes(path, dumps_pretty(record.to_json()))
            for sha in sorted(before - after):
                self._sweep(sha)
            return record

    def _sweep(self, sha1: str) -> None:
        """Removes one blob no entry names any more. A file open elsewhere (a copy being served on Windows) stays: it is an
        orphan, harmless, and the next save that names it again finds it there."""
        try:
            retry_on_sharing(lambda: os.unlink(self._blob_path(sha1)))
        except FileNotFoundError:
            pass
        except OSError as exc:
            log.warning('library blob %s could not be removed: %s', sha1[:12], exc)

    # ------------------------------------------------------------------------------------------------ the blobs
    def put_library_blob(self, sha1: str, data: bytes) -> None:
        path = self._blob_path(sha1)
        if sha1_hex(data) != sha1:
            raise ValueError(f'put_library_blob: the bytes do not hash to {sha1}')
        with self.exclusive():
            if path.is_file():
                return
            self.check_path(path)
            atomic_write_bytes(path, data)

    def library_blob(self, sha1: str) -> BlobRef:
        path = self._blob_path(sha1)
        try:
            size = self._stat(path).st_size
        except FileNotFoundError:
            raise NotFound('blob_not_found', 'no such library file') from None
        return BlobRef(media_type='application/octet-stream', size=size, sha1=sha1, path=path)

    def library_blob_bytes(self, sha1: str) -> bytes:
        path = self._blob_path(sha1)
        try:
            return self._read(path)
        except FileNotFoundError:
            raise NotFound('blob_not_found', 'no such library file') from None

    def has_library_blob(self, sha1: str) -> bool:
        try:
            return self._blob_path(sha1).is_file()
        except NotFound:
            return False
