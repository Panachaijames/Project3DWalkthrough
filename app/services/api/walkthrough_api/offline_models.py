"""The furniture models an offline file carries (step FV, docs/fv/FV-DESIGN.md FV-2.9; the main session, 11 Dec 2026).

Two new payload keys (offline.payload_text), each only when not empty, so a version whose boxes show no library model gives
today's bytes:

    "library"     {"models":[...],"materials":[],"nameRules":[]}: the library models the version's live boxes show, in the
                  library's order, as the viewer reads them (contracts.ts LibraryModelView): key, name, kind, families,
                  origin, size, and the copies as data: URLs (model/gltf-binary) with their triangles and bytes. Left out:
                  the original (it never leaves the office), the checks, the review state and the notes (staff texts).
                  `families` keeps only the families this version's live boxes have: the viewer's resolution needs no other,
                  and another project's block names stay out of a client's file. Finishes and name rules: [] until the
                  finishes (FV-3) write them.
    "placements"  {"<piece id>":{"x":..,"y":..,"turn":..,"flip"?,"variant"?},...}: getPlacements' answer, for the pieces that
                  show a model only (a version without source/pieces.json, or with one that does not read: none, and the
                  models stand by their boxes, as in the staff app without placements).

Which box shows which model: fv_models.shown_models (R1 - R4, the viewer's resolveModels) over the saved record and the
library as saved. A model whose every-piece copy is not stored is left out (its boxes show as boxes); a missing close-up copy
just leaves that copy out.

Above MODELS_MAX_BYTES (40 MiB) of copies (the shown models' every-piece and close-up copies, as stored) the close-up copies
are left out: the viewer then shows the every-piece copy up close too. The staff app's Downloads line says the size with the
same rule (apps/web lib/viewerLibrary.ts offlineModelsNote, from the viewer's FurnitureApi.modelFiles).
"""
from __future__ import annotations

import base64
import json
from collections.abc import Mapping
from typing import Any

from pydantic import ValidationError

from . import fv_models, placements
from .jsonio import read_bytes
from .models import LibraryCopy, LibraryModel
from .store.base import NotFound, Store, StoreError

#: Above this many bytes of model copies (every-piece and close-up together) the close-up copies are left out (FV-2.9).
MODELS_MAX_BYTES = 40 * 1024 * 1024
GLB_MEDIA = 'model/gltf-binary'


def library_models(store: Store) -> list[LibraryModel]:
    """The library's models as saved, in its order: an entry that does not read is left out (as the viewer leaves out what it
    cannot use), a key's first entry kept. [] for a store without a library side or with no library saved."""
    read = getattr(store, 'read_library', None)
    saved = read() if callable(read) else None
    out: list[LibraryModel] = []
    seen: set[str] = set()
    for raw in saved.models if saved is not None else []:
        try:
            m = LibraryModel.model_validate(raw)
        except ValidationError:
            continue
        if m.key not in seen:
            seen.add(m.key)
            out.append(m)
    return out


def _copy(data: bytes, copy: LibraryCopy) -> dict[str, Any]:
    return {'url': f'data:{GLB_MEDIA};base64,{base64.b64encode(data).decode("ascii")}', 'triangles': copy.triangles,
            'bytes': len(data)}


def placements_for(store: Store, project_id: str, n: int, model_raw: bytes, ids: set[str]) -> dict[str, Any]:
    """The block placements of these pieces (getPlacements' reading), {} when the version has none or they do not read
    (also the 3ds Max swap's, max_fv.py)."""
    try:
        data = read_bytes(store.version_file_path(project_id, n, placements.FILE))
        answer = placements.placements_of(data, placements.sheet_shifts(model_raw))
    except (FileNotFoundError, IsADirectoryError, NotADirectoryError, NotFound, StoreError):
        return {}
    return {pid: p.model_dump(mode='json', by_alias=True, exclude_none=True)
            for pid, p in answer.pieces.items() if pid in ids}


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def payload_parts(store: Store, project_id: str, n: int, model: Mapping[str, Any], model_raw: bytes,
                  record: Any, materials: list[Any] | None = None,
                  name_rules: list[Any] | None = None) -> tuple[str | None, str | None]:
    """(library JSON text or None, placements JSON text or None) of a version for its offline payload. `record` is the
    saved overrides.json (any shape, None without one). Step FV (FV-3.8): `materials` and `name_rules` are the finishes the
    file carries (offline_finishes.parts); with some, the library key is written even when no box shows a model."""
    finishes = {'materials': list(materials or []), 'nameRules': list(name_rules or [])}
    alone = _json({'models': [], **finishes}) if finishes['materials'] else None
    lib = library_models(store)
    shown = fv_models.shown_models(model, record, lib)
    if not shown['models']:
        return alone, None
    wanted = set(shown['models'].values())
    blobs = store                                                   # the local store serves the library's side too
    files: dict[str, tuple[bytes, bytes | None]] = {}
    for m in lib:
        if m.key not in wanted:
            continue
        try:
            piece = blobs.library_blob_bytes(m.copies.piece.sha1)  # type: ignore[attr-defined]
        except NotFound:
            continue                                                # not stored: its boxes show as boxes
        try:
            close: bytes | None = blobs.library_blob_bytes(m.copies.close.sha1)  # type: ignore[attr-defined]
        except NotFound:
            close = None
        files[m.key] = (piece, close)
    if not files:
        return alone, None
    close_out = sum(len(p) + len(c or b'') for p, c in files.values()) > MODELS_MAX_BYTES
    forms = {fv_models.family_form(p.get('family')) for p in shown['pieces']} - {''}
    views = []
    for m in lib:
        if m.key not in files:
            continue
        piece, close = files[m.key]
        copies: dict[str, Any] = {'piece': _copy(piece, m.copies.piece)}
        if close is not None and not close_out:
            copies['close'] = _copy(close, m.copies.close)
        views.append({'key': m.key, 'name': m.name, 'kind': m.kind,
                      'families': [f for f in m.families if fv_models.family_form(f) in forms],
                      'origin': m.origin, 'size': list(m.size), 'copies': copies})
    ids = {pid for pid, key in shown['models'].items() if key in files}
    placed = placements_for(store, project_id, n, model_raw, ids)
    return (_json({'models': views, **finishes}),
            _json(placed) if placed else None)
