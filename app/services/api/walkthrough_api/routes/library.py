"""The company furniture library (step FV, docs/fv/FV-DESIGN.md FV-2.2, FV-2.7, FV-3.8): the models, the finishes and the
room-name rules, one library for every project and office. The decorators are the scaffold FV0's (frozen from then on: they
are apps/web/openapi.json and the generated client). The six model operations are written (work order M1a, 11 Dec 2026;
docs/contract-issues/M1a.md); the finishes' four (`createLibraryMaterial`, `putLibraryMaterial`, `deleteLibraryMaterial`,
`putNameRules`) are written by work order M3a (14 Dec 2026; docs/contract-issues/M3a.md). Each takes the store from the
dependency, as every route does (test_routes.py pins it); the library's side of it is `LibraryStore` (store/base.py,
implemented in store/library.py), its pure checks are in walkthrough_api/library/.

* `listLibrary`: the index as saved, or the defaults (revision 0, nothing is written by a GET) when there is no file yet: no
  models, the ten seeded finishes and the seven seeded name rules (library/finishes.py). The first write of any kind (a model
  too) saves them along. Also `knownFamilies`: each family of every project's latest version, with its kind and count, for
  the import's family proposal (library/known.py).
* `putLibraryBlob`: the raw bytes of a file (an original, a copy or a texture) at most 64 MiB (the body guard's own rule for
  these paths, bodyguard.py); the body's sha1 must equal the path (422 blob_mismatch); the same bytes again change nothing.
  `getLibraryBlob`: copies and textures only, as the saved index names them (an original or an unknown blob is 404), an
  immutable cache.
* The writes of the index take `If-Match: "<revision>"` (read from the request, as putFurnitureHeights: not a declared
  parameter) and answer 412 revision_conflict with the saved index's revision in `details.revision` when it is stale (before
  any other check); without the header the write is made against the revision read a moment before (a save that raced is
  worked again, so no entry is lost). Every answer carries the library's new revision.
* `createLibraryModel` checks what is cheap (each GLB parses, no external URI, no `extensionsRequired`, identity nodes,
  triangles counted from the accessors equal the claim and within the kind's budget times the factor, bounds within 2 % of
  `size`, textures as embedded JPEG or PNG, an FBX original by its header; library/glb.py) and refuses the same original twice
  (409 already_in_library, `details.key`) and a family that another model holds (409 family_taken, `details.holder`). Every
  other refusal is 422 invalid_library_entry with `details.problems` (the first 20) and `details.count`. It does not repeat the
  browser's geometric check.
* Deleting a model removes it from the index and, in the same locked save, the blobs no entry names any more.
* The finishes (library/finishes.py): `createLibraryMaterial` (201) makes the key from the name (a slug, '-2', '-3' ... when
  taken), stores the name trimmed and checks every field (name, colour '#rrggbb' lower case and not the selection colour,
  roughness 0 - 1, and a texture: stored, at most 2 MiB and 1,024 px, JPEG or PNG by its first bytes and as it says, its real
  size 0.01 - 100 m) with 422 invalid_library_entry, as the models do. `putLibraryMaterial` replaces name, colour, roughness and
  texture (404 material_not_found; key and `added` stay). `deleteLibraryMaterial` also takes the finish out of every name
  rule (the rule stays). `putNameRules` replaces the list: at most 30 rows, each row's words one word each (a-z, 0-9, letters
  outside ASCII), floor / walls / ceiling keys of the saved finishes, exactly one row without words and it is the last. A
  texture no entry names any more is swept in the same locked save, as a model's files are.
"""
from __future__ import annotations

import copy
import re
from collections.abc import Callable
from typing import Annotated, Any, cast

from fastapi import APIRouter, Body, Depends, Path, Request
from fastapi.responses import FileResponse, RedirectResponse, Response
from pydantic import ValidationError

from .. import views
from ..deps import get_store
from ..errors import ApiError
from ..jsonio import iso_utc, sha1_hex
from ..library import finishes, glb, rules
from ..library.known import known_families
from ..models import (
    LibraryBlobAnswer, LibraryIndex, LibraryMaterial, LibraryMaterialAnswer, LibraryMaterialBody, LibraryModel,
    LibraryModelAnswer, LibraryModelCreate, LibraryModelUpdate, LibraryRevision, NameRule, NameRulesBody,
)
from ..store.base import LIBRARY_FORMAT, LibraryIndexFile, LibraryRevisionConflict, LibraryStore, NotFound, Store, StoreError
from ..store.library import LibraryBlobMissing
from .params import NOT_MODIFIED, SHA1_PATTERN, error, error_or_validation

router = APIRouter()

_BINARY = {'type': 'string', 'format': 'binary'}
_BLOB_HEADERS = {
    'ETag': {'description': 'The quoted sha1 of the bytes.', 'schema': {'type': 'string'}},
    'Cache-Control': {'description': 'private, max-age=31536000, immutable: a blob never changes (its name is its sha1); '
                                     'private: staff files, kept out of shared caches.',
                      'schema': {'type': 'string'}},
}

BlobSha1 = Annotated[str, Path(alias='sha1', pattern=SHA1_PATTERN, description="The blob's sha1 (40 hex, lower case).")]
ModelKey = Annotated[str, Path(alias='key', pattern=r'^m[0-9a-f]{12}$', description="A library model's key: m + 12 hex.")]
MaterialKey = Annotated[str, Path(alias='key', pattern=r'^[a-z0-9][a-z0-9-]{0,39}$', description="A finish's key (a slug).")]
BlobBody = Annotated[bytes, Body(media_type='application/octet-stream',
                                 description='The bytes of the file (at most 64 MiB); their sha1 must equal the path.')]

_STALE = error_or_validation('invalid_library_entry (details.problems: the first 20, details.count)')

# ------------------------------------------------------------------------------------------------------ helpers (M1a)
_IF_MATCH = re.compile(r'\s*(?:W/)?"?(\d{1,9})"?\s*')
IMMUTABLE = 'private, max-age=31536000, immutable'                  # staff files: the browser's cache only (main session)
_COMMIT_TRIES = 8
#: what the library holds when nothing was ever saved: no models, the seeded finishes and name rules (M3a)
_Lists = tuple[list[Any], list[Any], list[Any]]


def _library(store: Store) -> LibraryStore:
    """The store's library side (the local store serves both protocols)."""
    return cast(LibraryStore, store)


def _defaults() -> _Lists:
    """Copies, so nothing a route does to its lists reaches the seeded constants."""
    return [], copy.deepcopy(finishes.SEEDED_MATERIALS), copy.deepcopy(finishes.SEEDED_NAME_RULES)


def _lists(lib: LibraryIndexFile | None) -> _Lists:
    """The saved lists, else the defaults. An index with no name rules was saved before the finishes existed (the code of
    11 Dec saved empty lists; since M3a putNameRules always keeps the default row and deleting a finish keeps the rows): it
    takes the seeded rules, and the seeded finishes when it has none (the main session, 14 Dec 2026)."""
    if lib is None:
        return _defaults()
    if not lib.name_rules:
        _, seeded_materials, seeded_rules = _defaults()
        return list(lib.models), list(lib.materials) or seeded_materials, seeded_rules
    return list(lib.models), list(lib.materials), list(lib.name_rules)


def _expected(request: Request) -> int | None:
    """The revision an If-Match header names ('"3"', 'W/"3"' or '3'), None without the header; anything else (a list, '*', not
    a number) cannot match a revision: 412."""
    raw = request.headers.get('if-match')
    if raw is None:
        return None
    m = _IF_MATCH.fullmatch(raw)
    if not m:
        raise ApiError(412, 'revision_conflict', f'If-Match {raw!r} does not name a revision of the library')
    return int(m.group(1))


def _conflict(current: int) -> ApiError:
    return ApiError(412, 'revision_conflict', f'the library is at revision {current}, not the one If-Match names: it was '
                                              f'changed elsewhere', {'revision': current})


def _check_revision(lib: LibraryStore, expected: int | None) -> None:
    """412 for a stale If-Match, before any other check (the store checks the revision again under its lock)."""
    if expected is None:
        return
    saved = lib.read_library()
    current = saved.revision if saved else 0
    if current != expected:
        raise _conflict(current)


def _refuse(problems: list[str]) -> ApiError:
    shown = problems[:20]
    message = shown[0] if len(problems) == 1 else f'{shown[0]} (and {len(problems) - 1} more: see details.problems)'
    return ApiError(422, 'invalid_library_entry', message, {'problems': shown, 'count': len(problems)})


def _family_taken(held: list[tuple[str, dict[str, Any]]]) -> ApiError:
    family, holder = held[0]
    name, key = holder.get('name'), holder.get('key')
    return ApiError(409, 'family_taken',
                    f"the family '{family}' already belongs to the model '{name}' ({key}): a family belongs to at most one model",
                    {'family': family, 'holder': key, 'holderName': name,
                     'conflicts': [{'family': f, 'holder': m.get('key'), 'holderName': m.get('name')} for f, m in held]})


def _commit(lib: LibraryStore, expected: int | None,
            change: Callable[[list[Any], list[Any], list[Any]], tuple[_Lists, Any]]) -> tuple[int, Any]:
    """Reads the library, lets `change` make the new lists (it raises ApiError to refuse), and saves them against the
    revision it read. With If-Match a save that raced is a 412; without it the change is worked again on what is saved now
    (so a save of another tab is never lost). Returns the new revision and what `change` returned."""
    for _ in range(_COMMIT_TRIES):
        saved = lib.read_library()
        current = saved.revision if saved else 0
        if expected is not None and expected != current:
            raise _conflict(current)
        lists, result = change(*_lists(saved))
        try:
            record = lib.write_library(*lists, if_revision=current)
        except LibraryRevisionConflict as exc:
            if expected is not None:
                raise _conflict(exc.current.revision if exc.current else 0) from exc
            continue
        except LibraryBlobMissing as exc:
            raise _refuse([f'a file the entry names is not stored (sha1 {m[:12]}...): put it with putLibraryBlob first'
                           for m in exc.missing]) from exc
        return record.revision, result
    raise StoreError('the library was changed again and again while this save was made: try again')


def _entries(items: list[Any], cls: Any, what: str) -> list[Any]:
    out = []
    for i, item in enumerate(items):
        try:
            out.append(cls.model_validate(item))
        except ValidationError as exc:
            raise StoreError(f'library/index.json: {what} {i} is not valid: {str(exc)[:300]}') from exc
    return out


def _model_json(model: LibraryModel) -> dict[str, Any]:
    return cast(dict[str, Any], model.model_dump(mode='json', by_alias=True))


def _model_answer(entry: dict[str, Any]) -> LibraryModel:
    try:
        return LibraryModel.model_validate(entry)
    except ValidationError as exc:
        raise StoreError(f'library model {entry.get("key")} is not valid: {str(exc)[:300]}') from exc


def _material_entry(key: str, name: str, body: LibraryMaterialBody, added: Any, updated: str) -> dict[str, Any]:
    """The index JSON of a finish: the model's own dump, so the members and their order are the contract's."""
    try:
        material = LibraryMaterial(key=key, name=name, colour=body.colour, roughness=body.roughness, texture=body.texture,
                                   added=added, updated=updated)
    except ValidationError as exc:
        raise StoreError(f'library finish {key} is not valid: {str(exc)[:300]}') from exc
    return cast(dict[str, Any], material.model_dump(mode='json', by_alias=True))


def _material_answer(entry: dict[str, Any]) -> LibraryMaterial:
    try:
        return LibraryMaterial.model_validate(entry)
    except ValidationError as exc:
        raise StoreError(f'library finish {entry.get("key")} is not valid: {str(exc)[:300]}') from exc


def _material_checks(lib: LibraryStore, body: LibraryMaterialBody) -> None:
    """422 for every problem of a finish's fields; opens the texture's blob (when it names one) to check it."""
    data: bytes | None = None
    if body.texture is not None and rules.SHA1.fullmatch(body.texture.sha1):
        try:
            data = lib.library_blob_bytes(body.texture.sha1)
        except NotFound:
            data = None
    problems = finishes.material_problems(body, data)
    if problems:
        raise _refuse(problems)


def _file_problems(lib: LibraryStore, body: LibraryModelCreate) -> list[str]:
    """Opens the three files a new entry names and checks them (library/glb.py). Missing files, a size that is not the claim,
    an original that is not what its format says, copies that break a rule of FV-2.7."""
    problems: list[str] = []
    o = body.original
    try:
        data = lib.library_blob_bytes(o.sha1)
    except NotFound:
        problems.append(f'the original (sha1 {o.sha1[:12]}...) was not put: put the file with putLibraryBlob first')
    else:
        if len(data) != o.bytes:
            problems.append(f'the original: the entry says {o.bytes} bytes but the stored file has {len(data)}')
        if o.format == 'glb':
            try:
                problems.extend(f'the original: {p}' for p in glb.unsafe_problems(glb.read_glb(data)))
            except glb.GlbError as exc:
                problems.append(f'the original is not a GLB file: {exc}')
        elif (p := glb.fbx_problem(data)) is not None:
            problems.append(f'the original: {p}')
    for label, which, copy, check in (('the every-piece copy', 'piece', body.copies.piece, body.check.piece),
                                      ('the close-up copy', 'close', body.copies.close, body.check.close)):
        try:
            data = lib.library_blob_bytes(copy.sha1)
        except NotFound:
            problems.append(f'{label} (sha1 {copy.sha1[:12]}...) was not put: put the file with putLibraryBlob first')
            continue
        if len(data) != copy.bytes:
            problems.append(f'{label}: the entry says {copy.bytes} bytes but the stored file has {len(data)}')
        try:
            g = glb.read_glb(data)
        except glb.GlbError as exc:
            problems.append(f'{label} is not a GLB file: {exc}')
            continue
        found = glb.unsafe_problems(g)
        if not found:
            limit = rules.copy_limit(body.kind, which, check.factor)
            found, _facts = glb.copy_problems(g, size_mm=body.size, limit=limit, claimed=copy.triangles)
        problems.extend(f'{label}: {p}' for p in found)
    return problems


@router.get(
    '/api/library',
    operation_id='listLibrary',
    tags=['library'],
    response_model=LibraryIndex,
    summary='Get the furniture library',
    description='The company furniture library: the models, the finishes and the room-name rules, one for every project '
                'and office. With no library saved yet, the built-in defaults at revision 0 (nothing is written by a read). '
                "knownFamilies lists each furniture family of every project's latest version with its kind and count.",
    response_description='The library.',
)
def list_library(store: Store = Depends(get_store)) -> LibraryIndex:
    saved = _library(store).read_library()
    models, materials, name_rules = _lists(saved)
    return LibraryIndex(
        format=LIBRARY_FORMAT, revision=saved.revision if saved else 0, updated_at=saved.updated_at if saved else None,
        models=_entries(models, LibraryModel, 'model'), materials=_entries(materials, LibraryMaterial, 'finish'),
        name_rules=_entries(name_rules, NameRule, 'name rule'), known_families=known_families(store))


@router.put(
    '/api/library/blobs/{sha1}',
    operation_id='putLibraryBlob',
    tags=['library'],
    response_model=LibraryBlobAnswer,
    responses={
        411: error('length_required: a blob needs Content-Length (the body guard)'),
        413: error('body_too_large: above 64 MiB (the body guard)'),
        422: error_or_validation('blob_mismatch: the bytes do not hash to the sha1 in the path'),
    },
    summary='Put a library file',
    description='The bytes of one library file (an original model, a model copy or a texture; application/octet-stream), '
                "named by its sha1. Idempotent: the same bytes put again change nothing. The file belongs to no model until "
                'createLibraryModel or a finish names it.',
    response_description='The file as stored.',
)
def put_library_blob(sha1: BlobSha1, body: BlobBody, store: Store = Depends(get_store)) -> LibraryBlobAnswer:
    actual = sha1_hex(body)
    if actual != sha1:
        raise ApiError(422, 'blob_mismatch', f'the bytes hash to {actual}, not to the {sha1} in the path')
    lib = _library(store)
    created = not lib.has_library_blob(sha1)
    lib.put_library_blob(sha1, body)
    return LibraryBlobAnswer(sha1=sha1, bytes=len(body), created=created)


@router.get(
    '/api/library/blobs/{sha1}',
    operation_id='getLibraryBlob',
    tags=['library'],
    response_class=Response,
    responses={
        200: {'content': {'model/gltf-binary': {'schema': _BINARY}, 'image/jpeg': {'schema': _BINARY},
                          'image/png': {'schema': _BINARY}}, 'headers': _BLOB_HEADERS},
        304: NOT_MODIFIED,
        404: error('blob_not_found: no such file, or an original (originals are never served)'),
    },
    summary='Get a library file',
    description="A model copy or a texture, as stored. An original model file is never served: it stays in the library for "
                '3ds Max.',
    response_description='The file.',
)
def get_library_blob(sha1: BlobSha1, request: Request, store: Store = Depends(get_store)) -> Response:
    lib = _library(store)
    saved = lib.read_library()
    media = rules.served_blobs(*_lists(saved)[:2]).get(sha1)       # copies and textures; never an original
    if media is None:
        raise ApiError(404, 'blob_not_found', 'no such library file')
    tag = views.etag(sha1)
    headers = {'ETag': tag, 'Cache-Control': IMMUTABLE, **views.SANDBOX}
    if views.etag_matches(request.headers.get('if-none-match'), tag):
        return Response(status_code=304, headers=headers)
    blob = lib.library_blob(sha1)                                   # NotFound (404) when the file is gone
    if blob.url is not None:
        return RedirectResponse(blob.url, status_code=307, headers={'Cache-Control': IMMUTABLE})
    assert blob.path is not None
    return FileResponse(blob.path, media_type=media, headers=headers)


@router.post(
    '/api/library/models',
    operation_id='createLibraryModel',
    tags=['library'],
    status_code=201,
    response_model=LibraryModelAnswer,
    responses={
        409: error('already_in_library (details.key: the entry with the same original) or family_taken (details.holder: '
                   'the model that holds a family)'),
        412: error('revision_conflict: If-Match names an older revision (details.revision)'),
        422: _STALE,
    },
    summary='Add a model to the library',
    description='Makes the entry for a model whose original and two copies were put with putLibraryBlob: its key is m + the '
                "first 12 hex of the original's sha1, its review state 'new'. Checks what is cheap (the GLBs parse, the "
                'triangle counts and bounds match the claim); the geometric check was the browser\'s.',
    response_description='The new entry and the library\'s new revision.',
)
def create_library_model(body: LibraryModelCreate, request: Request, store: Store = Depends(get_store)) -> LibraryModelAnswer:
    lib = _library(store)
    expected = _expected(request)
    _check_revision(lib, expected)                                  # a stale If-Match first
    problems = rules.create_problems(body)
    if problems:
        raise _refuse(problems)
    problems = _file_problems(lib, body)
    if problems:
        raise _refuse(problems)
    name = rules.clean_name(body.name)[0]
    families = rules.clean_families(body.families)[0]
    key = rules.model_key(body.original.sha1)
    now = iso_utc()
    entry = _model_json(LibraryModel(
        key=key, name=name, kind=body.kind, families=families, origin=body.origin, size=body.size, original=body.original,
        copies=body.copies, check=body.check, notes=list(body.notes), review='new', added=now, updated=now))

    def change(models: list[Any], materials: list[Any], name_rules: list[Any]) -> tuple[_Lists, Any]:
        for m in models:
            original = m.get('original') if isinstance(m, dict) else None
            if isinstance(m, dict) and (m.get('key') == key or (isinstance(original, dict) and original.get('sha1') == body.original.sha1)):
                raise ApiError(409, 'already_in_library',
                               f"this original file is already in the library as '{m.get('name')}' ({m.get('key')})",
                               {'key': m.get('key'), 'name': m.get('name')})
        held = rules.family_holders(models, families)
        if held:
            raise _family_taken(held)
        return ([*models, entry], materials, name_rules), None

    revision, _ = _commit(lib, expected, change)
    return LibraryModelAnswer(revision=revision, model=_model_answer(entry))


@router.put(
    '/api/library/models/{key}',
    operation_id='putLibraryModel',
    tags=['library'],
    response_model=LibraryModelAnswer,
    responses={
        404: error('model_not_found'),
        409: error('family_taken (details.holder: the model that holds a family)'),
        412: error('revision_conflict: If-Match names an older revision (details.revision)'),
        422: _STALE,
    },
    summary='Change a library model',
    description='Changes the name, kind, families or review of a model (a member left out stays). A family belongs to at '
                'most one model. A model flagged for the 3D team stays usable.',
    response_description='The entry as saved and the library\'s new revision.',
)
def put_library_model(key: ModelKey, body: LibraryModelUpdate, request: Request,
                      store: Store = Depends(get_store)) -> LibraryModelAnswer:
    lib = _library(store)
    expected = _expected(request)
    _check_revision(lib, expected)                                  # a stale If-Match first
    problems: list[str] = []
    name = body.name
    families = body.families
    if name is not None:
        name, found = rules.clean_name(name)
        problems.extend(found)
    if body.kind is not None:
        problems.extend(rules.clean_kind(body.kind))
    if families is not None:
        families, found = rules.clean_families(families)
        problems.extend(found)
    note = body.review_note
    if note is not None:
        note = note.strip()
        if len(note) > rules.REVIEW_NOTE_MAX or rules.has_control(note):
            problems.append(f'the review note must be at most {rules.REVIEW_NOTE_MAX} characters with no control character')
    if problems:
        raise _refuse(problems)

    def change(models: list[Any], materials: list[Any], name_rules: list[Any]) -> tuple[_Lists, Any]:
        at = next((i for i, m in enumerate(models) if isinstance(m, dict) and m.get('key') == key), None)
        if at is None:
            raise ApiError(404, 'model_not_found', f'no model {key} in the library')
        if families is not None:
            held = rules.family_holders(models, families, own_key=key)
            if held:
                raise _family_taken(held)
        now = iso_utc()
        new = dict(models[at])
        if name is not None:
            new['name'] = name
        if body.kind is not None:
            new['kind'] = body.kind
        if families is not None:
            new['families'] = families
        if body.review is not None:
            new['review'] = body.review
            if body.review == 'new':
                new.pop('reviewedAt', None)
            else:
                new['reviewedAt'] = now
        if note is not None:
            if note:
                new['reviewNote'] = note
            else:
                new.pop('reviewNote', None)
        new['updated'] = now
        return ([*models[:at], new, *models[at + 1:]], materials, name_rules), new

    revision, entry = _commit(lib, expected, change)
    return LibraryModelAnswer(revision=revision, model=_model_answer(entry))


@router.delete(
    '/api/library/models/{key}',
    operation_id='deleteLibraryModel',
    tags=['library'],
    response_model=LibraryRevision,
    responses={
        404: error('model_not_found'),
        412: error('revision_conflict: If-Match names an older revision (details.revision)'),
    },
    summary='Delete a library model',
    description="Removes the model and its files from the library. A version's choice of a deleted model counts as the box "
                'and is listed on its page. Cannot be undone.',
    response_description="The library's new revision.",
)
def delete_library_model(key: ModelKey, request: Request, store: Store = Depends(get_store)) -> LibraryRevision:
    lib = _library(store)
    expected = _expected(request)

    def change(models: list[Any], materials: list[Any], name_rules: list[Any]) -> tuple[_Lists, Any]:
        if not any(isinstance(m, dict) and m.get('key') == key for m in models):
            raise ApiError(404, 'model_not_found', f'no model {key} in the library')
        return ([m for m in models if not (isinstance(m, dict) and m.get('key') == key)], materials, name_rules), None

    revision, _ = _commit(lib, expected, change)                    # the store sweeps the blobs no entry names any more
    return LibraryRevision(revision=revision)


@router.post(
    '/api/library/materials',
    operation_id='createLibraryMaterial',
    tags=['library'],
    status_code=201,
    response_model=LibraryMaterialAnswer,
    responses={
        412: error('revision_conflict: If-Match names an older revision (details.revision)'),
        422: _STALE,
    },
    summary='Add a finish to the library',
    description='A finish: a name, a colour, a roughness and optionally a photo texture (a JPEG or PNG put with '
                'putLibraryBlob, at most 2 MiB and 1,024 px) with its real size in metres.',
    response_description='The new finish and the library\'s new revision.',
)
def create_library_material(body: LibraryMaterialBody, request: Request,
                            store: Store = Depends(get_store)) -> LibraryMaterialAnswer:
    lib = _library(store)
    expected = _expected(request)
    _check_revision(lib, expected)                                  # a stale If-Match first
    _material_checks(lib, body)
    name = rules.clean_name(body.name)[0]
    now = iso_utc()

    def change(models: list[Any], materials: list[Any], name_rules: list[Any]) -> tuple[_Lists, Any]:
        taken = [m.get('key') for m in materials if isinstance(m, dict)]
        entry = _material_entry(finishes.material_key(name, taken), name, body, now, now)
        return (models, [*materials, entry], name_rules), entry

    revision, entry = _commit(lib, expected, change)
    return LibraryMaterialAnswer(revision=revision, material=_material_answer(entry))


@router.put(
    '/api/library/materials/{key}',
    operation_id='putLibraryMaterial',
    tags=['library'],
    response_model=LibraryMaterialAnswer,
    responses={
        404: error('material_not_found'),
        412: error('revision_conflict: If-Match names an older revision (details.revision)'),
        422: _STALE,
    },
    summary='Change a finish',
    description='Replaces the whole finish (name, colour, roughness, texture).',
    response_description='The finish as saved and the library\'s new revision.',
)
def put_library_material(key: MaterialKey, body: LibraryMaterialBody, request: Request,
                         store: Store = Depends(get_store)) -> LibraryMaterialAnswer:
    lib = _library(store)
    expected = _expected(request)
    _check_revision(lib, expected)                                  # a stale If-Match first
    _material_checks(lib, body)
    name = rules.clean_name(body.name)[0]

    def change(models: list[Any], materials: list[Any], name_rules: list[Any]) -> tuple[_Lists, Any]:
        at = next((i for i, m in enumerate(materials) if isinstance(m, dict) and m.get('key') == key), None)
        if at is None:
            raise ApiError(404, 'material_not_found', f'no finish {key} in the library')
        new = _material_entry(key, name, body, materials[at].get('added'), iso_utc())       # the whole finish; key and added stay
        return (models, [*materials[:at], new, *materials[at + 1:]], name_rules), new

    revision, entry = _commit(lib, expected, change)                # the store sweeps a texture no entry names any more
    return LibraryMaterialAnswer(revision=revision, material=_material_answer(entry))


@router.delete(
    '/api/library/materials/{key}',
    operation_id='deleteLibraryMaterial',
    tags=['library'],
    response_model=LibraryRevision,
    responses={
        404: error('material_not_found'),
        412: error('revision_conflict: If-Match names an older revision (details.revision)'),
    },
    summary='Delete a finish',
    description="Removes the finish. A room that used it takes its name rule's finish again; a name rule that used it is "
                'left without one for that surface. Cannot be undone.',
    response_description="The library's new revision.",
)
def delete_library_material(key: MaterialKey, request: Request, store: Store = Depends(get_store)) -> LibraryRevision:
    lib = _library(store)
    expected = _expected(request)

    def change(models: list[Any], materials: list[Any], name_rules: list[Any]) -> tuple[_Lists, Any]:
        if not any(isinstance(m, dict) and m.get('key') == key for m in materials):
            raise ApiError(404, 'material_not_found', f'no finish {key} in the library')
        kept = [m for m in materials if not (isinstance(m, dict) and m.get('key') == key)]
        return (models, kept, finishes.without_material(name_rules, key)), None

    revision, _ = _commit(lib, expected, change)                    # the store sweeps a texture no entry names any more
    return LibraryRevision(revision=revision)


@router.put(
    '/api/library/name-rules',
    operation_id='putNameRules',
    tags=['library'],
    response_model=LibraryRevision,
    responses={
        412: error('revision_conflict: If-Match names an older revision (details.revision)'),
        422: _STALE,
    },
    summary='Replace the room-name rules',
    description='The rows of words that give a room its finishes by its name (bathroom: tiles; bedroom: wood ...). Replaces '
                'the whole list; the last row, with no words, is the default.',
    response_description="The library's new revision.",
)
def put_name_rules(body: NameRulesBody, request: Request, store: Store = Depends(get_store)) -> LibraryRevision:
    lib = _library(store)
    expected = _expected(request)
    sent = [cast(dict[str, Any], rule.model_dump(mode='json', by_alias=True)) for rule in body.rules]

    def change(models: list[Any], materials: list[Any], name_rules: list[Any]) -> tuple[_Lists, Any]:
        keys = [m.get('key') for m in materials if isinstance(m, dict)]       # a stale If-Match was refused before this runs
        problems = finishes.rules_problems(sent, keys)
        if problems:
            raise _refuse(problems)
        return (models, materials, finishes.trimmed_rules(sent)), None

    revision, _ = _commit(lib, expected, change)
    return LibraryRevision(revision=revision)
