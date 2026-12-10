"""The company furniture library (step FV, docs/fv/FV-DESIGN.md FV-2.2, FV-2.7, FV-3.8): the models, the finishes and the
room-name rules, one library for every project and office. The decorators are the scaffold FV0's (frozen from then on: they
are apps/web/openapi.json and the generated client); every body answers 501 not_implemented until step FV3 writes it
(`LibraryStore`, store/base.py; walkthrough_api/library/ is FV3's), exactly as readMaxSend did after BE0. Each takes the store
from the dependency, as every route does (test_routes.py pins it); the local store serves `LibraryStore` too, from FV3 on.

* `listLibrary`: the index as saved, or the built-in defaults (revision 0) when there is no file yet; nothing is written by a
  GET. Also `knownFamilies`: each family of every project's latest version, with its kind and count, for the import's family
  proposal.
* `putLibraryBlob`: the raw bytes of a file (an original, a copy or a texture) at most 64 MiB (the body guard's own rule for
  these paths, bodyguard.py); the body's sha1 must equal the path. `getLibraryBlob`: copies and textures only (an original or
  an unknown blob is 404), an immutable cache.
* The writes of the index take `If-Match: "<revision>"` (read from the request, as putFurnitureHeights: not a declared
  parameter) and answer 412 revision_conflict with the saved index's revision in `details` when it is stale; every answer
  carries the library's new `revision`.
* `createLibraryModel` checks what is cheap (each GLB parses, no external URI, no `extensionsRequired`, identity nodes,
  triangles within the budget times the factor, bounds within 2 % of `size`, textures as embedded JPEG or PNG, an FBX original
  by its header) and refuses a family that another model holds (409 family_taken, naming the holder) and the same original
  twice (409 already_in_library, naming the entry). It does not repeat the geometric check.
"""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Body, Depends, Path
from fastapi.responses import Response

from ..deps import get_store
from ..errors import not_implemented
from ..models import (
    LibraryBlobAnswer, LibraryIndex, LibraryMaterialAnswer, LibraryMaterialBody, LibraryModelAnswer, LibraryModelCreate,
    LibraryModelUpdate, LibraryRevision, NameRulesBody,
)
from ..store.base import Store
from .params import NOT_MODIFIED, SHA1_PATTERN, error, error_or_validation

router = APIRouter()

_BINARY = {'type': 'string', 'format': 'binary'}
_BLOB_HEADERS = {
    'ETag': {'description': 'The quoted sha1 of the bytes.', 'schema': {'type': 'string'}},
    'Cache-Control': {'description': 'public, max-age=31536000, immutable: a blob never changes (its name is its sha1).',
                      'schema': {'type': 'string'}},
}

BlobSha1 = Annotated[str, Path(alias='sha1', pattern=SHA1_PATTERN, description="The blob's sha1 (40 hex, lower case).")]
ModelKey = Annotated[str, Path(alias='key', pattern=r'^m[0-9a-f]{12}$', description="A library model's key: m + 12 hex.")]
MaterialKey = Annotated[str, Path(alias='key', pattern=r'^[a-z0-9][a-z0-9-]{0,39}$', description="A finish's key (a slug).")]
BlobBody = Annotated[bytes, Body(media_type='application/octet-stream',
                                 description='The bytes of the file (at most 64 MiB); their sha1 must equal the path.')]

_STALE = error_or_validation('invalid_library_entry (details.problems: the first 20, details.count)')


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
    raise not_implemented('listLibrary')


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
    raise not_implemented('putLibraryBlob')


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
def get_library_blob(sha1: BlobSha1, store: Store = Depends(get_store)) -> Response:
    raise not_implemented('getLibraryBlob')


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
def create_library_model(body: LibraryModelCreate, store: Store = Depends(get_store)) -> LibraryModelAnswer:
    raise not_implemented('createLibraryModel')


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
def put_library_model(key: ModelKey, body: LibraryModelUpdate, store: Store = Depends(get_store)) -> LibraryModelAnswer:
    raise not_implemented('putLibraryModel')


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
def delete_library_model(key: ModelKey, store: Store = Depends(get_store)) -> LibraryRevision:
    raise not_implemented('deleteLibraryModel')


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
def create_library_material(body: LibraryMaterialBody, store: Store = Depends(get_store)) -> LibraryMaterialAnswer:
    raise not_implemented('createLibraryMaterial')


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
def put_library_material(key: MaterialKey, body: LibraryMaterialBody, store: Store = Depends(get_store)) -> LibraryMaterialAnswer:
    raise not_implemented('putLibraryMaterial')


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
def delete_library_material(key: MaterialKey, store: Store = Depends(get_store)) -> LibraryRevision:
    raise not_implemented('deleteLibraryMaterial')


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
def put_name_rules(body: NameRulesBody, store: Store = Depends(get_store)) -> LibraryRevision:
    raise not_implemented('putNameRules')
