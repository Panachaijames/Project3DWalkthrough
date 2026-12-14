"""The offline single HTML on request (DESIGN.md 16): template from settings.offline_template, each marker exactly once,
the stamp first, then str.split on __WTV_DATA__ (never a replace over the payload).

The payload is plain concatenation of the stored files' text, so that Node (packages/viewer/scripts/make-offline.mjs) and
Python give the same bytes:

    {"format":"walkthrough-offline/1","project":<meta.json>,"version":<version.json>,"model":<model.json>,
     "stages":<stages.json or null>,"pictures":{"<floor>":"data:<mediaType>;base64,<base64>",...},
     "overrides":<overrides.json or null>}

no line breaks added (each file's text as stored, its own trailing newline included, UTF-8); the plan pictures in the
model's floor order (the version's plan-picture assets); then every '<' becomes the six characters \\u003c, so the data
element can never be closed or commented out by drawing text (`</script>`, `<!--`). Assembly substitutes in the TEMPLATE
only: each marker must occur exactly once (else OfflineTemplateError), __WTV_STAMP__ is replaced by the 12-hex stamp, and
the stamped template is split on __WTV_DATA__ into two pieces: piece0 + payload + piece1. Python's str.replace would
rewrite every occurrence (a drawing name containing a marker's text included) and JavaScript's would expand $' $& $` $$;
splitting the template once avoids both.

Step FV (docs/fv/FV-DESIGN.md FV-2.9; the main session, 11 Dec 2026): after "overrides" the payload may end with
`,"library":{...}` and `,"placements":{...}` (offline_models.py: the library models the version's boxes show, their copies as
data: URLs, and those boxes' block placements), each only when not empty, so a version whose boxes show no library model
gives today's bytes (and make-offline.mjs, which knows no library, stays equal to this for such versions). A file that
carries models wants a template whose viewer shows them (check_viewer's `models`).

Step FV, light fittings (FV-3.7; M6a, 14 Dec 2026): the model's `lights` and `lightKindEdits` travel in the model and the
overrides as stored; a model with a non-empty `lights` wants a template whose viewer draws them (check_viewer's `fittings`).
"""
from __future__ import annotations

import base64
import json
import re
from collections.abc import Mapping
from typing import Any

from . import offline_finishes, offline_models
from .jsonio import JsonError, loads_strict, sha1_hex
from .store.base import NotFound, Store, StoreError

STAMP_MARKER = '__WTV_STAMP__'
DATA_MARKER = '__WTV_DATA__'
FORMAT = 'walkthrough-offline/1'
_STAMP = re.compile(r'[0-9a-f]{12}')
# The plan pictures' floor key and media type go into the payload as they are: the same checks as make-offline.mjs
# (FLOOR_KEY, MEDIA_TYPE), so a store file one side refuses is refused by the other too, and a damaged version.json can
# never give a page whose payload does not parse (fix step, first code review finding 16). fullmatch: whole strings.
_FLOOR_KEY = re.compile(r'[A-Za-z0-9_]{1,32}')
_MEDIA_TYPE = re.compile(r'[A-Za-z0-9.+-]+/[A-Za-z0-9.+-]+')


class OfflineTemplateError(ValueError):
    """The template does not have each marker exactly once."""


def check_template(template: str) -> None:
    for marker in (STAMP_MARKER, DATA_MARKER):
        n = template.count(marker)
        if n != 1:
            raise OfflineTemplateError(f'the offline template has {n} {marker} markers (exactly 1 expected)')


#: A word every viewer bundle of step BE (24 Nov 2026) holds: its offline entry passes the record's added boxes on. A
#: template that holds the viewer (`furnitureKinds`) but not this word was built before step BE (or BX): it would hand a
#: client a file without the deleted, renamed, moved or added boxes (the review BER, R4-2: the owner's dist/ template of
#: 12 Nov).
VIEWER_OF_BOX_EDITING = 'addedBoxes'


#: A word only the viewer of step FV1 (11 Dec 2026) holds: its model layer's "Models" tick (packages/viewer/src/models/
#: index.ts, `furniture-models-tick`). A template without it (built before FV1, the scaffold FV0's included) would show
#: boxes where the file's models stand.
VIEWER_OF_MODELS = 'furniture-models-tick'


#: A word only the viewer of step FV2's finishes (14 Dec 2026) holds: the surfaces' format its reader checks
#: (packages/viewer/src/scene/finishes.ts surfacesOf). A template without it would draw no finish and no night lamp.
VIEWER_OF_FINISHES = 'finish-surfaces/1'


#: A word only the viewer of step FV2's light fittings (14 Dec 2026) holds: the legend's `data-fittings`
#: (packages/viewer/src/scene/fittings.ts FITTINGS_FORMAT). A template without it would show a model that has `lights`
#: without any fitting.
VIEWER_OF_FITTINGS = 'light-fittings/1'


def check_viewer(template: str, models: bool = False, finishes: bool = False, fittings: bool = False) -> None:
    """The template's viewer can show the furniture record (step BE), with `models` (the file carries library models,
    FV-2.9) the models (step FV1), with `finishes` (the file carries finish surfaces, FV-3.8) the finishes (step FV2), and
    with `fittings` (the model has light fittings, FV-3.7) the fittings (step FV2), else OfflineTemplateError. A template
    without the viewer's code (the tests' hand-made one) is not judged."""
    if 'furnitureKinds' not in template:
        return
    if VIEWER_OF_BOX_EDITING not in template:
        raise OfflineTemplateError('the offline template was built before box editing (it would leave out the deleted, '
                                   'renamed, moved and added boxes)')
    if models and VIEWER_OF_MODELS not in template:
        raise OfflineTemplateError('the offline template was built before the furniture models (it would show boxes '
                                   'where the models stand)')
    if finishes and VIEWER_OF_FINISHES not in template:
        raise OfflineTemplateError('the offline template was built before the finishes (it would show the rooms as built)')
    if fittings and VIEWER_OF_FITTINGS not in template:
        raise OfflineTemplateError('the offline template was built before the light fittings (it would show the rooms '
                                   'without them)')


def assemble(template: str, stamp: str, payload: str) -> str:
    """Markers checked once each, the stamp put in first, then split on the data marker: piece0 + payload + piece1."""
    check_template(template)
    if not _STAMP.fullmatch(stamp):
        raise ValueError(f'the stamp must be 12 hex characters, not {stamp!r}')
    stamped = template.replace(STAMP_MARKER, stamp)     # the template only: the payload is never searched or rewritten
    pieces = stamped.split(DATA_MARKER)
    if len(pieces) != 2:                                 # cannot happen after the check (a stamp is 12 hex)
        raise OfflineTemplateError(f'the stamped template splits into {len(pieces)} pieces on {DATA_MARKER}')
    return pieces[0] + payload + pieces[1]


def escape_payload(raw: str) -> str:
    """Every '<' as \\u003c (valid JSON: '<' can only occur inside strings). No '</script' and no '<!--' remain."""
    return raw.replace('<', '\\u003c')


def payload_text(meta: str, version: str, model: str, stages: str | None, pictures: list[tuple[str, str, bytes]],
                 overrides: str | None, library: str | None = None, placements: str | None = None,
                 surfaces: str | None = None) -> str:
    """The raw payload (before escaping): the files' text glued by plain concatenation. `pictures`: (floor, mediaType,
    bytes) in the model's floor order. Step FV: `library` and `placements` (JSON texts, offline_models.payload_parts) and
    `surfaces` (offline_finishes.parts) end it, each only when given."""
    pics = ','.join(f'{json.dumps(floor)}:"data:{media};base64,{base64.b64encode(data).decode("ascii")}"'
                    for floor, media, data in pictures)
    tail = ((f',"library":{library}' if library is not None else '')
            + (f',"placements":{placements}' if placements is not None else '')
            + (f',"surfaces":{surfaces}' if surfaces is not None else ''))
    return (f'{{"format":"{FORMAT}","project":{meta},"version":{version},"model":{model},'
            f'"stages":{stages if stages is not None else "null"},"pictures":{{{pics}}},'
            f'"overrides":{overrides if overrides is not None else "null"}{tail}}}')


def _json_text(data: bytes, what: str) -> tuple[str, Any]:
    """A stored JSON file: (its text exactly as stored, its own trailing newline included; the parsed value). It must be
    strict JSON, UTF-8 without a byte-order mark (DESIGN.md 9.1): make-offline.mjs refuses a file that does not parse, and
    so does this (StoreError, the API's 500 store_error), rather than putting it into a page that could not start."""
    try:
        value = loads_strict(data)
    except JsonError as exc:
        raise StoreError(f'{what} is not strict JSON (DESIGN.md 9.1): {exc}') from exc
    return data.decode('utf-8'), value


def picture_assets(version_meta: Mapping[str, Any], model: Mapping[str, Any]) -> list[tuple[str, str, str]]:
    """(floor, asset name, mediaType) of the version's plan pictures, in the model's floor order."""
    by_floor: dict[str, tuple[str, str]] = {}
    for a in version_meta.get('assets', []):
        if a.get('role') == 'plan-picture' and a.get('floor') is not None and a['floor'] not in by_floor:
            by_floor[a['floor']] = (a['name'], a['mediaType'])
    return [(f['key'], *by_floor[f['key']]) for f in model['floors'] if f['key'] in by_floor]


def build_payload(store: Store, project_id: str, n: int) -> tuple[str, str]:
    """(stamp, escaped payload) of a version, from the store's files as stored (with the current overrides.json).
    Store.read_file_bytes is the raw-text seam the payload needs (DESIGN.md 9.3 extension, docs/contract-issues/E.md)."""
    stamp, payload, _carried = _build(store, project_id, n)
    return stamp, payload


def _build(store: Store, project_id: str, n: int) -> tuple[str, str, tuple[bool, bool, bool]]:
    """build_payload's work, and whether the payload carries (library models, finish surfaces, light fittings) (step FV)."""
    where = f'{project_id} v{n}'
    meta, _ = _json_text(store.read_file_bytes(project_id, None, 'meta.json') or b'', f'{project_id} meta.json')
    version_text, version = _json_text(store.read_file_bytes(project_id, n, 'version.json') or b'', f'{where} version.json')
    model_raw = store.read_json_bytes(project_id, n, 'model.json')
    if sha1_hex(model_raw) != version.get('modelSha1'):       # the version's model, as every other route checks it
        raise StoreError(f'{where} model.json does not match the modelSha1 of its version.json (changed on disk?)')
    model_text, model = _json_text(model_raw, f'{where} model.json')
    try:                                                 # the file decides, as in make-offline.mjs
        stages: str | None = _json_text(store.read_json_bytes(project_id, n, 'stages.json'), f'{where} stages.json')[0]
    except NotFound:
        stages = None
    pictures = []
    for floor, name, media in picture_assets(version, model):
        if not isinstance(floor, str) or not _FLOOR_KEY.fullmatch(floor):
            raise StoreError(f'{where}: plan picture floor key {floor!r} is not a floor key')
        if not isinstance(media, str) or not _MEDIA_TYPE.fullmatch(media):
            raise StoreError(f'{where}: plan picture media type {media!r} is not a media type')
        try:                                             # the store's bytes (a URL-backed store reads its object)
            pictures.append((floor, media, store.asset_bytes(project_id, n, name)))
        except NotFound as exc:                          # version.json lists it, the store does not have it
            raise StoreError(f'{where}: the plan picture {name} listed in version.json is missing') from exc
    overrides_raw = store.read_file_bytes(project_id, n, 'overrides.json', missing_ok=True)
    overrides, record = _json_text(overrides_raw, f'{where} overrides.json') if overrides_raw is not None else (None, None)
    materials, name_rules, found = offline_finishes.parts(store, model, record)                    # step FV (FV-3.8)
    library, placed = offline_models.payload_parts(store, project_id, n, model, model_raw, record,   # step FV (FV-2.9)
                                                   materials, name_rules)
    surfaces_text = offline_models._json(found) if found is not None else None
    raw = payload_text(meta, version_text, model_text, stages, pictures, overrides, library, placed, surfaces_text)
    models = library is not None and not library.startswith('{"models":[]')   # its own text (offline_models._json)
    return version['stamp'], escape_payload(raw), (models, found is not None, bool(model.get('lights')))


def offline_html(store: Store, project_id: str, n: int, template: str) -> str:
    """The offline single HTML of a version (DESIGN.md 16), with the current saved heights. A file that carries library
    models, finish surfaces or light fittings (step FV) wants a template whose viewer shows them: else
    OfflineTemplateError."""
    check_template(template)
    stamp, payload, (models, finishes, fittings) = _build(store, project_id, n)
    if models or finishes or fittings:
        check_viewer(template, models=models, finishes=finishes, fittings=fittings)
    return assemble(template, stamp, payload)


def file_name(project_id: str, n: int) -> str:
    return f'{project_id}-v{n}.html'
