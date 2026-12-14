"""Store records -> the API's models (DESIGN.md 10.3), and the HTTP details of the raw-file and download routes (10.1).

All URLs are root-relative (/api/...); the web app never builds API paths itself.
"""
from __future__ import annotations

from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi.responses import FileResponse, RedirectResponse, Response

from . import furniture_csv, furniture_edits, fv_choices, fv_scene, offline, piece_edits
from .errors import ApiError
from .jsonio import JsonError, loads_strict, read_bytes, sha1_hex
from .models import (AddedBox, AddedKind, AssetInfo, CarriedEdits, DownloadInfo, Finishes, FloorInfo, HeightOverrides,
                     KindEdit, LightKindEdit, LightSetting, Looks, MaxScene, ModelChoices, NotCarriedBox, PieceEdit,
                     ProjectDetail, ProjectSummary, SavedView, VersionCounts, VersionDetail, VersionDownloads, VersionSummary,
                     VersionUrls)
from .settings import Settings
from .store.base import BlobRef, HeightOverridesFile, NotFound, ProjectMeta, Store, StoreError, VersionMeta

MIN_MM, MAX_MM = 10, 5000          # a furniture height: whole mm, 10 - 5000 (DESIGN.md 13)
MAX_SCRIPT_MEDIA = 'text/plain; charset=utf-8'
CSV_MEDIA = 'text/csv; charset=utf-8'
HTML_MEDIA = 'text/html; charset=utf-8'


# ---------------------------------------------------------------------------------------------------- URLs
def project_url(project_id: str) -> str:
    return f'/api/projects/{project_id}'


def version_url(project_id: str, n: int) -> str:
    return f'{project_url(project_id)}/versions/{n}'


# ---------------------------------------------------------------------------------------------------- models
def floors_of(v: VersionMeta) -> list[FloorInfo]:
    return [FloorInfo(key=f.key, name=f.name, level=f.level) for f in v.floors]


def counts_of(v: VersionMeta) -> VersionCounts:
    c = v.counts
    return VersionCounts(floors=c.floors, parts=c.parts, openings=c.openings, furniture=c.furniture,
                         furniture_kinds=c.furniture_kinds, rooms=c.rooms)


def has_furniture(v: VersionMeta) -> bool:
    return v.downloads.furniture_csv


def project_summary_fields(store: Store, p: ProjectMeta) -> dict[str, Any]:
    latest = store.get_version(p.id, p.latest_version) if p.latest_version in p.versions else None
    return dict(
        id=p.id, name=p.name, short_name=p.short_name, project_no=p.project_no, source_kind=p.source_kind,
        floors=floors_of(latest) if latest else [],
        furniture_count=latest.counts.furniture if latest else 0,
        openings_count=latest.counts.openings if latest else 0,
        stamp=latest.stamp if latest else '',
        latest_version=p.latest_version, version_count=len(p.versions),
        created_at=p.created_at, updated_at=p.updated_at,
        thumbnail_url=f'{project_url(p.id)}/thumbnail' if latest and latest.thumbnail() else None,
        url=project_url(p.id),
    )


def project_summary(store: Store, p: ProjectMeta) -> ProjectSummary:
    return ProjectSummary(**project_summary_fields(store, p))


def project_detail(store: Store, p: ProjectMeta) -> ProjectDetail:
    return ProjectDetail(**project_summary_fields(store, p),
                         versions=[version_summary(v) for v in store.list_versions(p.id)])


def version_summary_fields(v: VersionMeta) -> dict[str, Any]:
    return dict(version=v.version, label=v.label, created_at=v.created_at, stamp=v.stamp, source_kind=v.source_kind,
                counts=counts_of(v), has_stages=v.has_stages, has_max_script=v.downloads.max_script is not None,
                has_furniture=has_furniture(v), url=version_url(v.project_id, v.version))


def version_summary(v: VersionMeta) -> VersionSummary:
    return VersionSummary(**version_summary_fields(v))


ModelSource = Mapping[str, Any] | Callable[[], Mapping[str, Any]]


def live_edits(o: HeightOverridesFile | None, model: ModelSource | None) -> dict[str, dict[str, bool]]:
    """The saved piece edits as every reader sees them (step BX, piece_edits.live): model ids only, entries exactly
    {removed: true}, closed, in the CSV order. The model (or a function giving it: it is read only when something is
    saved) is needed only when the file has edits."""
    if o is None or not o.piece_edits:
        return {}
    m = model() if callable(model) else model
    if m is None:
        raise ValueError('live_edits: saved piece edits are read against the model, and none was given')
    return piece_edits.live(m, o.piece_edits)


def record_json(o: HeightOverridesFile | None) -> dict[str, Any]:
    """The stored record's members under their JSON names, as stored (step BE): heights and the six furniture keys
    (None when absent); step FV: and `modelChoices`, only when there are any (the other FV members are not furniture)."""
    if o is None:
        return {'heights': {}}
    raw = {'heights': dict(o.heights), 'pieceEdits': o.piece_edits, 'kindEdits': o.kind_edits,
           'addedKinds': o.added_kinds, 'addedBoxes': o.added_boxes, 'lastAdded': o.last_added,
           'maxScenes': o.max_scenes}
    if o.model_choices:
        raw['modelChoices'] = o.model_choices
    return raw


def live_record(o: HeightOverridesFile | None, model: ModelSource | None) -> dict[str, Any]:
    """The saved record as every reader takes it (step BE, furniture_edits.live: read leniently, normalised, closed and
    ordered; all six furniture keys, empty when none) with the heights as saved. The model (or a function giving it) is
    read only when the file has a furniture member."""
    raw = record_json(o)
    if not any(raw.get(k) for k in furniture_edits.RECORD_KEYS):
        return {'heights': raw['heights'], **furniture_edits.empty_record()}
    m = model() if callable(model) else model
    if m is None:
        raise ValueError('live_record: saved furniture edits are read against the model, and none was given')
    return {'heights': raw['heights'], **furniture_edits.live(m, raw)}


def once(model: ModelSource | None) -> ModelSource | None:
    """The same model source, a function giving it called at most once (the model's bytes are read and hashed by every
    call)."""
    if not callable(model):
        return model
    got: list[Mapping[str, Any]] = []

    def read() -> Mapping[str, Any]:
        if not got:
            got.append(model())
        return got[0]

    return read


def live_model_choices(o: HeightOverridesFile | None, rec: Mapping[str, Any], model: ModelSource | None
                       ) -> dict[str, dict[str, Any]] | None:
    """The saved model choices as every reader takes them (step FV, fv_choices.live_choices: an entry that no longer passes
    is dropped), against the live record `rec`; None when none are left. The model (or a function giving it) is read only
    when the file has choices."""
    if o is None or not o.model_choices:
        return None
    m = model() if callable(model) else model
    if m is None:
        raise ValueError('live_model_choices: saved model choices are read against the model, and none was given')
    return fv_choices.live_choices(m, rec, o.model_choices)


def live_saved_views(o: HeightOverridesFile | None, model: ModelSource | None) -> list[dict[str, Any]]:
    """The saved views as every reader takes them (step FV, fv_scene.live_views: a view that no longer passes against the
    model, a floor the version lacks included, is dropped); [] when none are left. The model (or a function giving it) is
    read only when the file has views (the looks need none: fv_scene.live_looks)."""
    if o is None or not o.views:
        return []
    m = model() if callable(model) else model
    if m is None:
        raise ValueError('live_saved_views: saved views are read against the model, and none was given')
    return fv_scene.live_views(m, o.views)


def live_saved_light_kind_edits(o: HeightOverridesFile | None, model: ModelSource | None) -> dict[str, dict[str, Any]]:
    """The saved light kind edits as every reader takes them (step FV, M6a, fv_scene.live_light_kind_edits against the
    model's `lightKinds` keys: a kind the model lacks, a rebuilt version's, is not answered, so a 412 merge never copies it
    into a PUT that would refuse it); {} when none are left. The model (or a function giving it) is read only when the file
    has the member."""
    if o is None or not o.light_kind_edits:
        return {}
    m = model() if callable(model) else model
    if m is None:
        raise ValueError('live_saved_light_kind_edits: saved light kind edits are read against the model, and none was given')
    return fv_scene.live_light_kind_edits(o.light_kind_edits, fv_scene.light_kind_keys(m))


def overrides_of(o: HeightOverridesFile | None, model: ModelSource | None = None) -> HeightOverrides:
    """The saved heights and (step BX) the live piece edits: `pieceEdits` is {} when none, never an id the model lacks
    (a 412 merge in the staff app would copy it into its next PUT, which would then fail every retry). Step BE: the
    whole live record (furniture_edits.live): entries with kind, name and place, and the five keys, each left out of the
    answer when empty (never a null). Step FV: `modelChoices` too (live_model_choices), absent when none; and `looks` and
    `views` (fv_scene.live_looks and live_saved_views), each absent when none is left; and (M3b) `finishes` and `light`
    (fv_scene.live_finishes and live_light; they need no model), absent when off or not read; and (M6a) `lightKindEdits`
    (live_saved_light_kind_edits, against the model's light kinds), absent when none is left. The model is read only when the
    file has a furniture member, model choices, views or light kind edits."""
    if o is None:
        return HeightOverrides(heights={}, piece_edits={}, revision=0, updated_at=None)
    model = once(model)
    rec = live_record(o, model)
    choices = live_model_choices(o, rec, model)
    looks = fv_scene.live_looks(o.looks)
    finishes = fv_scene.live_finishes(o.finishes)
    light = fv_scene.live_light(o.light)
    kind_edits = live_saved_light_kind_edits(o, model)
    saved_views = live_saved_views(o, model)
    return HeightOverrides(
        heights=dict(o.heights),
        piece_edits={pid: PieceEdit.model_validate(e) for pid, e in rec['pieceEdits'].items()},
        kind_edits={k: KindEdit.model_validate(e) for k, e in rec['kindEdits'].items()},
        added_kinds=[AddedKind.model_validate(a) for a in rec['addedKinds']],
        added_boxes=[AddedBox.model_validate(b) for b in rec['addedBoxes']],
        last_added=dict(rec['lastAdded']),
        max_scenes={k: MaxScene.model_validate(s) for k, s in rec['maxScenes'].items()},
        model_choices=ModelChoices.model_validate(choices) if choices else None,
        looks=Looks.model_validate(looks) if looks else None,
        finishes=Finishes.model_validate(finishes) if finishes is not None else None,
        light=LightSetting.model_validate(light) if light is not None else None,
        light_kind_edits={k: LightKindEdit.model_validate(e) for k, e in kind_edits.items()},
        views=[SavedView.model_validate(view) for view in saved_views],
        revision=o.revision, updated_at=o.updated_at)


def conflict_details(o: HeightOverridesFile | None, model: ModelSource) -> dict[str, Any]:
    """412 revision_conflict's details: what is saved now, {revision, heights, updatedAt}, plus `pieceEdits` (the live
    map) only when it is not empty (step BX; a store without edits answers exactly as before). Step BE: the whole live
    record, each of the five keys only when it is not empty, built by hand (never a null). Step FV: and `modelChoices`
    (the live choices) only when they are not empty; the staff tab's 412 merge reads it. And `looks` and `views` (the live
    ones: fv_scene.live_looks, live_saved_views) the same way, as plain JSON; and (M3b) `finishes` and `light` (the live
    ones: fv_scene.live_finishes, live_light) when there are any, and (M6a) `lightKindEdits` (live_saved_light_kind_edits), in
    the record's order (looks, finishes, light, lightKindEdits, views)."""
    rec = live_record(o, model)
    details: dict[str, Any] = {'revision': o.revision if o else 0, 'heights': dict(o.heights) if o else {},
                               'updatedAt': o.updated_at if o else None}
    for key in furniture_edits.RECORD_KEYS:
        if rec.get(key):
            details[key] = rec[key]
    choices = live_model_choices(o, rec, model)
    if choices:
        details['modelChoices'] = choices
    looks = fv_scene.live_looks(o.looks if o else None)
    if looks:
        details['looks'] = looks
    finishes = fv_scene.live_finishes(o.finishes if o else None)
    if finishes is not None:
        details['finishes'] = finishes
    light = fv_scene.live_light(o.light if o else None)
    if light is not None:
        details['light'] = light
    kind_edits = live_saved_light_kind_edits(o, model)
    if kind_edits:
        details['lightKindEdits'] = kind_edits
    saved_views = live_saved_views(o, model)
    if saved_views:
        details['views'] = saved_views
    return details


def carried_edits_of(store: Store, v: VersionMeta) -> CarriedEdits | None:
    """The version detail's `carriedEdits` (step BX; the main session's decision of 16 Nov, point 2): from
    versions/<n>/source/carried-edits.json, only when some deleted boxes did not carry over. Read leniently: a missing or
    odd record only leaves the note out."""
    try:
        path = store.version_file_path(v.project_id, v.version, f'source/{piece_edits.CARRIED_FILE}')
        note = piece_edits.carried_note(loads_strict(read_bytes(path)))
    except (OSError, JsonError, NotFound):
        return None
    if note is None:
        return None
    # step BE (BE-4): which edits did not carry (`what`), the edit as saved and the box "Apply my edit to it" would take
    return CarriedEdits(from_=note.from_version, not_carried=note.count,
                        boxes=[NotCarriedBox(kind=b['kind'], family=b['family'], floor=b['floor'], reason=b['reason'],
                                             new_id=b.get('newId'), what=b.get('what'), edit=b.get('edit'),
                                             candidate=b.get('candidate')) for b in note.boxes])


def max_script_file_name(v: VersionMeta) -> str | None:
    """The 3ds Max script's attachment name: the seeded file's name with the version, `Bangkok_Bank_Sampeng_v2.ms`, so two
    versions' scripts never land on the same name in a Downloads folder (the prototypes kept them apart by folder; the
    stored file and its bytes are unchanged, line 2 still carries the model-data stamp). Fix step, review finding
    "parity-revit-pictures" 1."""
    name = v.downloads.max_script
    if not name:
        return None
    p = Path(name)
    return f'{p.stem}_v{v.version}{p.suffix}'


def downloads_of(v: VersionMeta, model_photo_name: str) -> VersionDownloads:
    base = version_url(v.project_id, v.version) + '/downloads'
    max_script = max_script_file_name(v)
    return VersionDownloads(
        max_script=DownloadInfo(url=f'{base}/max-script', file_name=max_script, media_type=MAX_SCRIPT_MEDIA)
        if max_script else None,
        furniture_csv=DownloadInfo(url=f'{base}/furniture-csv', file_name=furniture_csv.file_name({'photoName': model_photo_name}),
                                   media_type=CSV_MEDIA) if has_furniture(v) else None,
        offline_html=DownloadInfo(url=f'{base}/offline-html', file_name=offline.file_name(v.project_id, v.version),
                                  media_type=HTML_MEDIA),
    )


def version_detail(store: Store, v: VersionMeta) -> VersionDetail:
    url = version_url(v.project_id, v.version)
    model = model_of(store, v)
    return VersionDetail(
        **version_summary_fields(v),
        project_id=v.project_id, model_sha1=v.model_sha1, stamp_source=v.stamp_source, floors=floors_of(v),
        urls=VersionUrls(model=f'{url}/model', stages=f'{url}/stages' if v.has_stages else None),
        assets=[AssetInfo(name=a.name, role=a.role, floor=a.floor, media_type=a.media_type, bytes=a.bytes, sha1=a.sha1,
                          url=f'{url}/assets/{a.name}') for a in v.assets],
        downloads=downloads_of(v, model['photoName']),
        presentation=v.presentation,
        overrides=overrides_of(store.read_overrides(v.project_id, v.version), model),
        carried_edits=carried_edits_of(store, v),
    )


# ---------------------------------------------------------------------------------------------------- the model's furniture
_MODELS: dict[str, dict[str, Any]] = {}       # parsed models by the sha1 of their bytes; read-only


def model_bytes(store: Store, v: VersionMeta) -> bytes:
    """model.json as stored, checked against version.json's modelSha1: a model replaced or damaged on disk is a broken
    store (500 store_error on every route), never served or used as if it were the version's."""
    data = store.read_json_bytes(v.project_id, v.version, 'model.json')
    if sha1_hex(data) != v.model_sha1:
        raise StoreError(f'projects/{v.project_id}/versions/{v.version}/model.json does not match the modelSha1 of its '
                         f'version.json (changed on disk?)')
    return data


def model_of(store: Store, v: VersionMeta) -> dict[str, Any]:
    """The version's model, parsed strictly and cached by its bytes' sha1. A model that is not strict JSON, or lacks what
    the routes read (photoName, a furnitureKinds list), is a StoreError (500 store_error), like every other broken store
    file (fix step, review finding "code" 3)."""
    data = model_bytes(store, v)
    model = _MODELS.get(v.model_sha1)
    if model is None:
        where = f'projects/{v.project_id}/versions/{v.version}/model.json'
        try:
            parsed = loads_strict(data)
        except JsonError as exc:
            raise StoreError(f'{where} is not strict JSON: {exc}') from exc
        if not isinstance(parsed, dict) or not isinstance(parsed.get('photoName'), str):
            raise StoreError(f'{where} is not a BuiltModel (no photoName)')
        kinds = parsed.get('furnitureKinds', [])
        if not isinstance(kinds, list) or not all(isinstance(k, dict) and isinstance(k.get('key'), str) for k in kinds):
            raise StoreError(f'{where} is not a BuiltModel (furnitureKinds is not a list of kinds)')
        model = parsed
        if len(_MODELS) >= 32:
            _MODELS.clear()
        _MODELS[v.model_sha1] = model
    return model


def no_furniture(v: VersionMeta) -> ApiError:
    return ApiError(404, 'no_furniture', f'{v.project_id} v{v.version} has no furniture')


def canonical_heights(model: Mapping[str, Any], heights: Mapping[str, int],
                      kinds_list: list[Mapping[str, Any]] | None = None) -> dict[str, int]:
    """PUT semantics (DESIGN.md 10.2): every key a kind of the model, every value a whole mm 10 - 5000, else 422
    invalid_heights; values equal to the model's height are dropped; the kinds in the model's order. Step BE (BE-7.1):
    with `kinds_list` (the derived kinds, furniture_edits.derived_kinds: the model's, then the added ones, each with its
    own height) the keys of added kinds are taken too, and their order follows."""
    kinds = {k['key']: k for k in (kinds_list if kinds_list is not None else model.get('furnitureKinds') or [])}
    unknown = sorted(k for k in heights if k not in kinds)
    out_of_range = sorted(k for k, mm in heights.items() if k in kinds and not MIN_MM <= mm <= MAX_MM)
    if unknown or out_of_range:
        parts = []
        if unknown:
            parts.append('not a furniture kind of the model: ' + ', '.join(unknown))
        if out_of_range:
            parts.append(f'outside {MIN_MM} - {MAX_MM} mm: ' + ', '.join(f'{k} {heights[k]}' for k in out_of_range))
        raise ApiError(422, 'invalid_heights', '; '.join(parts), {'unknownKinds': unknown, 'outOfRange': out_of_range})
    return {key: int(heights[key]) for key in kinds if key in heights and heights[key] != kinds[key]['height']}


# ---------------------------------------------------------------------------------------------------- HTTP details
def etag(sha1: str) -> str:
    return f'"{sha1}"'


def etag_matches(if_none_match: str | None, tag: str) -> bool:
    """If-None-Match: '*', or a list of (weak or strong) tags compared by their opaque value."""
    if not if_none_match:
        return False
    value = if_none_match.strip()
    if value == '*':
        return True
    for t in value.split(','):
        t = t.strip()
        if t.startswith('W/'):
            t = t[2:]
        if t == tag:
            return True
    return False


def raw_headers(sha1: str, extra: Mapping[str, str] | None = None) -> dict[str, str]:
    return {'ETag': etag(sha1), 'Cache-Control': 'no-cache', **(extra or {})}


def not_modified(sha1: str, extra: Mapping[str, str] | None = None) -> Response:
    return Response(status_code=304, headers=raw_headers(sha1, extra))


def raw_bytes(data: bytes, media_type: str, sha1: str, if_none_match: str | None,
              extra: Mapping[str, str] | None = None) -> Response:
    if etag_matches(if_none_match, etag(sha1)):
        return not_modified(sha1, extra)
    return Response(content=data, media_type=media_type, headers=raw_headers(sha1, extra))


#: Stored files (assets, downloads) opened as a page of their own run nothing: whatever a file turns out to be, the API's
#: origin (the staff app's, through the dev and preview proxy) never runs script from it (with nosniff, main.py).
SANDBOX = {'Content-Security-Policy': 'sandbox'}


def raw_blob(blob: BlobRef, if_none_match: str | None) -> Response:
    """A stored file as it is: FileResponse for the local store, a 307 to a signed URL for an object store (later)."""
    if etag_matches(if_none_match, etag(blob.sha1)):
        return not_modified(blob.sha1)
    if blob.url is not None:
        return RedirectResponse(blob.url, status_code=307, headers={'Cache-Control': 'no-cache'})
    assert blob.path is not None
    return FileResponse(blob.path, media_type=blob.media_type, headers=raw_headers(blob.sha1, SANDBOX))


def content_disposition(file_name: str) -> str:
    """attachment; filename="<ascii>"; filename*=UTF-8''<encoded> (RFC 6266 / 5987)."""
    ascii_name = ''.join(c if 0x20 <= ord(c) < 0x7F and c not in '"\\' else '_' for c in file_name)
    return f'attachment; filename="{ascii_name}"; filename*=UTF-8\'\'{quote(file_name, safe="")}'


def attachment_headers(file_name: str) -> dict[str, str]:
    return {'Content-Disposition': content_disposition(file_name), 'Cache-Control': 'no-cache', **SANDBOX}


def attachment_blob(blob: BlobRef, file_name: str, media_type: str) -> Response:
    if blob.url is not None:
        return RedirectResponse(blob.url, status_code=307)
    assert blob.path is not None
    return FileResponse(blob.path, media_type=media_type, headers=attachment_headers(file_name))


def attachment_bytes(data: bytes, file_name: str, media_type: str) -> Response:
    return Response(content=data, media_type=media_type, headers=attachment_headers(file_name))


def read_template(path: Path) -> str:
    """The built offline template, as stored (bytes decoded: no newline translation)."""
    return path.read_bytes().decode('utf-8')


def offline_page(store: Store, settings: Settings, project_id: str, version: int) -> bytes:
    """The version's offline single HTML (DESIGN.md 16) with the saved heights, UTF-8, and the refusals of its download:
    404 for the project or version first, 503 offline_template_missing, 503 offline_template_invalid (a template older than
    box editing too, and one older than the furniture models for a file that carries models: step FV). The download (downloadOfflineHtml) and a client's link (getSharedWalkthrough, step H1) both come
    through here, so a client is never given what the download would refuse."""
    store.get_version(project_id, version)                              # 404s first
    if not settings.offline_template.is_file():
        # the template named relative to app/ (no server paths in an answer; fix step, first code review finding 7)
        raise ApiError(503, 'offline_template_missing',
                       f'the offline template {settings.display_path(settings.offline_template)} is not built: run npm run '
                       f'build:offline:template')
    try:
        template = read_template(settings.offline_template)
        offline.check_viewer(template)                  # a template older than box editing: 503 (the review BER, R4-2)
        page = offline.offline_html(store, project_id, version, template)
    except offline.OfflineTemplateError as exc:
        raise ApiError(503, 'offline_template_invalid', f'{exc}: rebuild it with npm run build:offline:template') from exc
    return page.encode('utf-8')
