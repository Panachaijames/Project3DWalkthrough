"""Saved furniture heights (DESIGN.md 9.4, 10.2). Bodies: builder E.

PUT replaces the saved map: every key a kind of the model, every value an integer 10 - 5000; values equal to the model's
height are dropped (canonical); revision + 1; last write wins.

If-Match (fix step, review finding "adversarial" 3: two tabs erased each other's heights): a PUT that sends
`If-Match: "<revision>"` is applied only when the saved heights are still at that revision (0 = nothing saved yet); else
412 revision_conflict, `details: {revision, heights}` = what is saved now, so the staff app merges its own changes into
them and sends again. Without the header a PUT still replaces whatever is saved (last write wins). The header is read
from the request, not declared as a parameter: the frozen OpenAPI document and the generated client do not move.

Deleted furniture boxes (step BX, 16 Nov 2026; docs/boxes/DESIGN.md 3.2, docs/contract-issues/BX.md): the same file,
revision and If-Match carry `pieceEdits` (piece id -> {removed: true}). A PUT that sends `pieceEdits` replaces the saved
edits (after the heights' checks: every key a piece of the model, else 422 invalid_piece_edits with details.unknownIds
(the first 20) and details.count; `removed: false` / {} dropped; closed: what stands on a removed piece goes with it;
in the CSV order); a PUT without it keeps them. Every answer, and the 412's details when there are any, carries the
LIVE map (piece_edits.live), never an id the model lacks. The route texts are frozen and still speak of heights only.

Box editing and the 3ds Max round trip (step BE, 24 Nov 2026; docs/boxes/BE-DESIGN.md BE-7, docs/contract-issues/BE2.md):
the same PUT carries the whole furniture record: pieceEdits entries gain kind, name and place, and five keys join it
(kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes). A key sent replaces the saved one, a key left out keeps it;
the body rule: pieceEdits sent with none of the five (an older tab, or a tab whose edits are deletions only) sets and
clears `removed` only and keeps every other field and key. Checks: the heights first (422 invalid_heights; the keys of
added kinds are kinds too), BX's ids (422 invalid_piece_edits), then furniture_edits.canonical (422
invalid_furniture_edits, details {problems: the first 20, count}): kinds that exist, added kinds' keys and colours,
added ids `<floor>-<kind>-<n>` with n above 900, never one handed out before, floors, finite numbers, sizes, texts,
limits; then everything normalised, closed and ordered, and lastAdded the maximum of the saved one, the one sent and
every number in the record. A stale If-Match is answered 412 before those checks (the tab's 412 merge mends what another
save changed; the store checks the revision again under its lock). Every answer and the 412's details carry the live
record (furniture_edits.live), each new key only when it is not empty.

Model choices (step FV, M1d, 11 Dec 2026; docs/fv/FV-DESIGN.md FV-2.5, FV-2.7, docs/contract-issues/M1d.md): the same PUT
carries `modelChoices` (fv_choices.canonical_choices). Absent in the body: the saved choices are kept; a value replaces
them (an empty object: none). Checked after the record's checks against the record as it will stand (an added box or kind
sent in the same PUT counts): 422 invalid_furniture_edits with details {problems, count}, the code and shape of the
record's own. Every answer and the 412's details carry the live choices (fv_choices.live_choices) when there are any.

Looks and saved views (step FV, M2a, 11 Dec 2026; docs/fv/FV-DESIGN.md FV-4, FV-5, docs/contract-issues/M2a.md): the same PUT
carries `looks` (fv_scene.canonical_looks: a colour per group of structure) and `views` (fv_scene.canonical_views: at most 50,
each checked against the version's floors), after the record's and the choices' checks: 422 invalid_furniture_edits with
details {problems, count}. Absent in the body: the saved member stays; a value replaces it; `{}` / `[]`: the member is removed.
Every answer and the 412's details carry the live ones (fv_scene.live_looks, views.live_saved_views) when there are any.
A version WITHOUT furniture (404 no_furniture to every PUT before) takes a PUT that saves the scene only: it sends `looks`
or `views` (a `{}` / `[]` counts: it removes the member), `heights` is empty and every furniture member is empty or absent
(pieceEdits {}, the five step-BE keys empty, modelChoices absent or {}); it writes `looks` and `views` and touches no
furniture member. Any other body to such a version is still 404 no_furniture (a body with no scene member included: it would
save nothing). The GET and readMaxSend still answer 404 no_furniture for it (the version detail carries the saved `looks` and
`views`).

Finishes and light (step FV, M3b, 14 Dec 2026; docs/fv/FV-DESIGN.md FV-3.4, FV-3.6, docs/contract-issues/M3b.md): the same PUT
carries `finishes` (fv_scene.canonical_finishes) and `light` (fv_scene.canonical_light), after the looks and views, each its own
422 invalid_furniture_edits with details {problems, count}. They differ from the looks and the views in one rule, because
`Finishes` cannot be `{}` (`on` is required): left out of the body, the saved member stays; sent as an object, it replaces the
saved one; sent as an explicit JSON `null`, the member is REMOVED (finishes off, light back to "as built"). The finishes' finish
keys are checked against the library as it stands NOW (library/finishes.py `effective_lists`: the seeded finishes while no index
exists) and against the keys the version's SAVED finishes already name (FVR, R1-3: the record keeps a deleted finish's key,
so the tab's re-sent finishes never block a save; a key neither the library nor the saved record has is refused), and the
library is read only when the body sends finishes as an object; their floors against the version's. Every
answer and the 412's details carry the live ones (fv_scene.live_finishes, live_light) when there are any. A version WITHOUT
furniture takes a body whose only scene members are `finishes` and / or `light` too (an object or an explicit null).

Light fitting kinds (step FV, M6a, 14 Dec 2026; docs/fv/FV-DESIGN.md FV-3.4, FV-3.7, docs/contract-issues/FV5.md part 2 decision
5, docs/contract-issues/M6a.md): the same PUT carries `lightKindEdits` (fv_scene.canonical_light_kind_edits: kind key -> {label,
colour, z, model}), after the light, with the rule of `light`: left out of the body, the saved member stays; an object replaces
it (`{}`, or an object whose entries are all empty: the member is removed); an explicit JSON `null` removes it. It is checked
against the version's model: every key a kind of its `lightKinds` (a version without fittings refuses every key), 422
invalid_furniture_edits with details {problems, count}. Every answer and the 412's details carry the live ones
(fv_scene.live_light_kind_edits, against the model's lightKinds keys: never a kind the model lacks) when there are any. A
version WITHOUT furniture takes a body whose only scene member is `lightKindEdits` too (an object or an explicit null; its
model has no fittings then unless it was built with them).

`readMaxSend` reads a 3ds Max "Send to walkthrough" file against the version and answers what it would change; it writes
nothing (Apply goes through the PUT above with If-Match = the answer's revision). Its decorator is the scaffold BE0's;
its body is max_send.read (BE-10.4).
"""
from __future__ import annotations

import re
from typing import Any, cast

from fastapi import APIRouter, Depends, Request

from .. import furniture_edits, fv_choices, fv_scene, max_send, piece_edits, views
from ..deps import get_store
from ..errors import ApiError
from ..library import finishes as library_finishes
from ..models import HeightOverrides, HeightsUpdate, MaxSendAnswer, MaxSendRequest
from ..store.base import LibraryStore, RevisionConflict, Store
from .params import ProjectId, VersionNo, error, error_or_validation

router = APIRouter()

_IF_MATCH = re.compile(r'\s*(?:W/)?"?(\d{1,9})"?\s*')


def if_match_revision(request: Request) -> int | None:
    """The revision an If-Match header names ('"3"', 'W/"3"' or '3'), None without the header; anything else (a list,
    '*', not a number) cannot match a revision: 412."""
    raw = request.headers.get('if-match')
    if raw is None:
        return None
    m = _IF_MATCH.fullmatch(raw)
    if not m:
        raise ApiError(412, 'revision_conflict', f'If-Match {raw!r} does not name a revision of the saved heights')
    return int(m.group(1))


@router.get(
    '/api/projects/{projectId}/versions/{version}/furniture-heights',
    operation_id='getFurnitureHeights',
    tags=['furniture'],
    response_model=HeightOverrides,
    responses={404: error('project_not_found, version_not_found, no_furniture')},
    summary='Get the saved furniture heights',
    description="The kinds whose saved height differs from the model's ({} / 0 / null when nothing was saved).",
    response_description='The saved heights.',
)
def get_furniture_heights(project_id: ProjectId, version: VersionNo, store: Store = Depends(get_store)) -> HeightOverrides:
    v = store.get_version(project_id, version)
    if not views.has_furniture(v):
        raise views.no_furniture(v)
    # the model is read only when piece edits are saved (their live map is taken against it)
    return views.overrides_of(store.read_overrides(project_id, version), lambda: views.model_of(store, v))


@router.put(
    '/api/projects/{projectId}/versions/{version}/furniture-heights',
    operation_id='putFurnitureHeights',
    tags=['furniture'],
    response_model=HeightOverrides,
    responses={
        404: error('project_not_found, version_not_found, no_furniture'),
        422: {
            'description': 'invalid_heights (ErrorResponse; details.unknownKinds, details.outOfRange), or a malformed '
                           "request (FastAPI's HTTPValidationError).",
            'content': {'application/json': {'schema': {'anyOf': [
                {'$ref': '#/components/schemas/ErrorResponse'},
                {'$ref': '#/components/schemas/HTTPValidationError'},
            ]}}},
        },
    },
    summary='Save the furniture heights',
    description="Replaces the saved map. Every key must be a kind of the model and every value a whole number of mm, "
                "10 - 5000; values equal to the model's height are dropped; revision + 1; last write wins.",
    response_description='The saved heights after the change.',
)
def put_furniture_heights(project_id: ProjectId, version: VersionNo, body: HeightsUpdate, request: Request,
                          store: Store = Depends(get_store)) -> HeightOverrides:
    v = store.get_version(project_id, version)
    scene_only = not views.has_furniture(v)
    if scene_only and not scene_only_body(body):
        raise views.no_furniture(v)
    model = views.model_of(store, v)
    sent = sent_record(body)
    touched = any(sent.get(k) is not None for k in furniture_edits.RECORD_KEYS)
    expected = if_match_revision(request)                                            # a malformed If-Match: 412
    old = store.read_overrides(project_id, version)
    if expected is not None and (old.revision if old is not None else 0) != expected:
        # a stale If-Match is answered 412 before the record's checks (step BE; BE3's request, docs/contract-issues/
        # BE2.md): the tab's 412 merge mends what another save changed (an id minted in both tabs, an added kind taken
        # away), which a 422 against the newer record would not; the store checks the revision again under its lock
        stale = RevisionConflict(expected, old)
        raise ApiError(412, 'revision_conflict', str(stale), views.conflict_details(old, model))
    # the record to check: what was sent over the saved record as every reader takes it (an odd saved entry is
    # dropped there, so a save that does not touch it never fails on it), with the body rule
    kept = views.live_record(old, model) if old is not None else furniture_edits.empty_record()
    record = furniture_edits.merge_body(sent, kept)
    heights: dict[str, int] = {}
    if not scene_only:                                       # no furniture: no heights, no record to check
        kinds = furniture_edits.derived_kinds(model, record)
        heights = views.canonical_heights(model, body.heights, kinds)                # 422 invalid_heights
    pieces = five = None                                                             # left out: the saved record stays
    rec: dict[str, Any] = record                                                     # what the choices are checked against
    if touched and not scene_only:
        if body.piece_edits is not None:
            piece_edits.canonical(model, body.piece_edits)                           # 422 invalid_piece_edits (BX's ids)
        # 422 invalid_furniture_edits; with a current If-Match an added id or custom key the saved record once held is
        # taken back under its own number (the review BER, BE-GAPS 4 item 1: Ctrl+Z after a saved delete)
        rec = furniture_edits.canonical(model, record, views.record_json(old), reuse=expected is not None)
        pieces = rec['pieceEdits']
        five = {k: rec[k] for k in furniture_edits.NEW_KEYS}
    members: dict[str, Any] = {}                                                     # the FV members this PUT sends
    if body.model_choices is not None and not scene_only:
        # step FV (M1d): after the record's checks, against the record as it will stand (added boxes and kinds sent in
        # this PUT count); 422 invalid_furniture_edits; an empty object clears the choices
        members['modelChoices'] = fv_choices.canonical_choices(model, rec, _plain(body.model_choices))
    if body.looks is not None:
        # step FV (M2a): a colour per group of structure; {} removes the member
        members['looks'] = fv_scene.canonical_looks(_plain(body.looks)) or None
    if body.views is not None:
        # step FV (M2a): the saved views, against the version's floors; [] removes the member
        members['views'] = fv_scene.canonical_views(model, _plain(body.views)) or None
    if 'finishes' in body.model_fields_set:
        # step FV (M3b): an explicit null removes the member (finishes off); an object replaces it, its floors checked against
        # the version's and its finish keys against the library as it stands now (read only for an object) and the keys the
        # version's saved finishes already name (FVR, R1-3: a finish deleted from the library since stays in the record, so the
        # tab's re-sent finishes must not block every save; a new unknown key is still refused)
        members['finishes'] = None if body.finishes is None else fv_scene.canonical_finishes(
            model, _plain(body.finishes), library_finishes.material_keys(_library_lists(store)[1]),
            fv_scene.finish_keys_of(old.finishes if old is not None else None))
    if 'light' in body.model_fields_set:
        # step FV (M3b): an explicit null removes the member (the light is as built again); an object replaces it
        members['light'] = None if body.light is None else fv_scene.canonical_light(_plain(body.light))
    if 'light_kind_edits' in body.model_fields_set:
        # step FV (M6a): an explicit null removes the member; an object replaces it (an empty one, or one of empty entries:
        # removes it), its keys checked against the version model's lightKinds
        members['lightKindEdits'] = None if body.light_kind_edits is None else fv_scene.canonical_light_kind_edits(
            model, _plain(body.light_kind_edits)) or None
    fv = members or None                                                             # left out: the saved members stay
    try:
        saved = store.write_overrides(project_id, version, heights, if_revision=expected, piece_edits=pieces,
                                      edits=five, fv=fv)
    except RevisionConflict as exc:
        raise ApiError(412, 'revision_conflict', str(exc), views.conflict_details(exc.current, model)) from exc
    return views.overrides_of(saved, model)


def _library_lists(store: Store) -> library_finishes.Lists:
    """The library's three lists as they stand now (library/finishes.py `effective_lists`, the routes' own rule): the saved
    index's, or the defaults while no index file exists. Read only by a PUT that sends finishes (step FV, M3b)."""
    return library_finishes.effective_lists(cast(LibraryStore, store).read_library())


def scene_only_body(body: HeightsUpdate) -> bool:
    """A body a version without furniture takes (step FV, M2a, M3b, M6a): it sends `looks` or `views` (a `{}` / `[]` removes
    the member), or `finishes`, `light` or `lightKindEdits` (an object, or an explicit null that removes it), `heights` is
    empty and every furniture member is empty or left out (pieceEdits {}, kindEdits {}, addedKinds [], addedBoxes [],
    lastAdded {}, maxScenes {}, modelChoices absent or with no entry), so it saves the scene members only. A body that sends
    none of them would save nothing: it keeps the 404 (test_routes.test_no_furniture)."""
    sends_scene = (body.looks is not None or body.views is not None or 'finishes' in body.model_fields_set
                   or 'light' in body.model_fields_set or 'light_kind_edits' in body.model_fields_set)
    if body.heights or not sends_scene:
        return False
    if any(value for value in sent_record(body).values()):
        return False
    return body.model_choices is None or not any(_plain(body.model_choices).values())


def sent_record(body: HeightsUpdate) -> dict[str, Any]:
    """The furniture members a PUT sent, under their JSON names, as plain values (None: left out, keep the saved)."""
    out: dict[str, Any] = {}
    for key, attr in (('pieceEdits', 'piece_edits'), ('kindEdits', 'kind_edits'), ('addedKinds', 'added_kinds'),
                      ('addedBoxes', 'added_boxes'), ('lastAdded', 'last_added'), ('maxScenes', 'max_scenes')):
        value = getattr(body, attr)
        out[key] = None if value is None else _plain(value)
    return out


def _plain(v: Any) -> Any:
    """A request member as plain JSON values (pydantic models dumped by their JSON names, None members left out)."""
    if hasattr(v, 'model_dump'):
        return {k: _plain(x) for k, x in v.model_dump(by_alias=True, exclude_none=True).items()}
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    if isinstance(v, list | tuple):
        return [_plain(x) for x in v]
    return v


@router.post(
    '/api/projects/{projectId}/versions/{version}/furniture-max-send',
    operation_id='readMaxSend',
    tags=['furniture'],
    response_model=MaxSendAnswer,
    responses={
        404: error('project_not_found, version_not_found, no_furniture'),
        422: error_or_validation("invalid_max_send (details.reason: not a Send file, a field missing or of the wrong "
                                 'type, a number not finite) or max_send_refused (details.reason, details.version: '
                                 'another project, another model prefix, units not metres, a version that does not '
                                 'exist, a model that matches no version, a file of a later version, a scene moved as a '
                                 "whole, a scene whose boxes are not the named version's)"),
    },
    summary='Read a 3ds Max Send to walkthrough file',
    description="Reads a file written by the 3ds Max script's Send to walkthrough button against this version and its "
                'saved furniture record, and answers what applying it would change: the rows (conflicts, changes, what '
                'follows from them, kept, not applied), the heights per kind, notes and the whole record to save '
                '(proposed). Nothing is written: Apply saves proposed through putFurnitureHeights with If-Match = '
                'revision.',
    response_description='What the file would change, worked against the saved record at revision.',
)
def read_max_send(project_id: ProjectId, version: VersionNo, body: MaxSendRequest,
                  store: Store = Depends(get_store)) -> MaxSendAnswer:
    v = store.get_version(project_id, version)
    if not views.has_furniture(v):
        raise views.no_furniture(v)
    return max_send.answer(store, v, body)
