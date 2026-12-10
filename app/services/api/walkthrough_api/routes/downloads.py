"""Downloads: the 3ds Max script, the furniture list CSV, the offline single HTML (DESIGN.md 10.2, 16). Bodies: builder E.

Attachment headers: `Content-Disposition: attachment; filename="<ascii>"; filename*=UTF-8''<encoded>`.

Deleted furniture boxes (step BX, docs/boxes/DESIGN.md 4): the CSV leaves out the rows of the live removed pieces; the 3ds
Max script, when any piece is removed, is the stored script without their furnBox lines and with one comment naming
their Max objects as line 3 (piece_edits.filter_max_script; the prefix is the version's model.maxPrefix), sent from
bytes; with nothing removed both are exactly as before (the script the same FileResponse). The offline file needs no
change: it embeds overrides.json as stored. The frozen route texts ("byte for byte as seeded") under-describe this.

Box editing and the 3ds Max round trip (step BE, docs/boxes/BE-DESIGN.md BE-5, BE-7.3; docs/contract-issues/BE2.md):
the 3ds Max script of a version with furniture always carries B, the Send to walkthrough additions
(max_send_block.add_send: constant for the version), then A, the saved record's edits (max_edits.rewrite: deleted boxes
as BX filters them, rewritten and added box lines, added kinds, colours, captions, the saved heights as the spinners'
start values); a stored script whose anchors are not there exactly once is 500 store_error. A version without furniture
(the bank's v1) gets the stored file as before. The CSV is the derived view's list (furniture_csv.record_csv_bytes: the
exact old path while the record holds nothing beyond deletions). The offline file: unchanged.

The rest of the first working version (step FV, docs/fv/FV-DESIGN.md FV-2.9, FV-3.8, FV-4; the scaffold FV0, 10 Dec 2026):
max_fv.rewrite is called after max_edits.rewrite, on a version with furniture, and on a version without furniture only when
its saved record holds a member the script reads (max_fv.wants). It is the identity until step FV6: every download stays byte
for byte as before, and a record with no FV member never reaches it. The route texts are frozen.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from .. import furniture_csv, max_edits, max_fv, max_send_block, offline, views
from ..deps import get_settings, get_store
from ..errors import ApiError
from ..settings import Settings
from ..store.base import Store, StoreError
from .params import ATTACHMENT_HEADERS, ProjectId, VersionNo, error

router = APIRouter()

_TEXT = {'type': 'string'}


@router.get(
    '/api/projects/{projectId}/versions/{version}/downloads/max-script',
    operation_id='downloadMaxScript',
    tags=['downloads'],
    response_class=Response,
    responses={
        200: {'content': {'text/plain': {'schema': _TEXT}}, 'headers': ATTACHMENT_HEADERS},
        404: error('project_not_found, version_not_found, no_max_script'),
    },
    summary='Download the 3ds Max script',
    description='The version\'s .ms script byte for byte as seeded (text/plain; charset=utf-8), as an attachment <file>.ms.',
    response_description='The 3ds Max script.',
)
def download_max_script(project_id: ProjectId, version: VersionNo, store: Store = Depends(get_store)) -> Response:
    v = store.get_version(project_id, version)
    name = v.downloads.max_script
    attachment = views.max_script_file_name(v)
    if not name or not attachment:
        raise ApiError(404, 'no_max_script', f'{project_id} v{version} has no 3ds Max script')
    if not views.has_furniture(v):
        # no furniture boxes (the bank's v1): the stored file, byte for byte; its attachment name carries the version. Step FV:
        # unless the saved record holds a member the script reads (looks, finishes): then the additions of max_fv
        saved = store.read_overrides(project_id, version)
        if not max_fv.wants(saved):
            return views.attachment_blob(store.download(project_id, version, name), attachment, views.MAX_SCRIPT_MEDIA)
        model = views.model_of(store, v)
        record = views.live_record(saved, model)
        data = max_fv.rewrite(store.download_bytes(project_id, version, name), model, record, saved, store=store,
                              project_id=project_id, version=version)
        return views.attachment_bytes(data, attachment, views.MAX_SCRIPT_MEDIA)
    # step BE: B, the Send additions, then A, the saved edits; transformed, never regenerated; the prefix is the
    # model's (never project-settings.json's)
    model = views.model_of(store, v)
    prefix = model.get('maxPrefix')
    if not isinstance(prefix, str) or not prefix:
        raise StoreError(f'the 3ds Max script does not match its model: {project_id} v{version} has no maxPrefix')
    try:
        data = max_send_block.add_send(store.download_bytes(project_id, version, name), prefix, project_id, version,
                                       v.model_sha1, v.stamp)
    except ValueError as exc:                                   # ScriptMismatch, or an identity without its pattern
        raise StoreError(f'the 3ds Max script does not match its model: {exc}') from exc
    saved = store.read_overrides(project_id, version)
    record = views.live_record(saved, model)
    data = max_edits.rewrite(data, model, record)
    data = max_fv.rewrite(data, model, record, saved, store=store, project_id=project_id, version=version)      # step FV: C
    return views.attachment_bytes(data, attachment, views.MAX_SCRIPT_MEDIA)


@router.get(
    '/api/projects/{projectId}/versions/{version}/downloads/furniture-csv',
    operation_id='downloadFurnitureCsv',
    tags=['downloads'],
    response_class=Response,
    responses={
        200: {'content': {'text/csv': {'schema': _TEXT}}, 'headers': ATTACHMENT_HEADERS},
        404: error('project_not_found, version_not_found, no_furniture'),
    },
    summary='Download the furniture list',
    description='BOM + the furniture list CSV with the saved heights (text/csv; charset=utf-8), as an attachment '
                '<photoName>_furniture_list.csv. With no saved heights it equals the prototype CSV byte for byte.',
    response_description='The furniture list.',
)
def download_furniture_csv(project_id: ProjectId, version: VersionNo, store: Store = Depends(get_store)) -> Response:
    v = store.get_version(project_id, version)
    if not views.has_furniture(v):
        raise views.no_furniture(v)
    model = views.model_of(store, v)
    saved = store.read_overrides(project_id, version)
    # step BE: the derived view's list (deleted boxes left out, every edit applied); nothing beyond deletions: as before
    data = furniture_csv.record_csv_bytes(model, views.record_json(saved))
    return views.attachment_bytes(data, furniture_csv.file_name(model), views.CSV_MEDIA)


@router.get(
    '/api/projects/{projectId}/versions/{version}/downloads/offline-html',
    operation_id='downloadOfflineHtml',
    tags=['downloads'],
    response_class=Response,
    responses={
        200: {'content': {'text/html': {'schema': _TEXT}}, 'headers': ATTACHMENT_HEADERS},
        404: error('project_not_found, version_not_found'),
        503: error('offline_template_missing: run npm run build:offline:template'),
    },
    summary='Download the offline viewer',
    description='The offline single HTML of the version with the saved heights (text/html; charset=utf-8), as an '
                'attachment <projectId>-v<n>.html. It opens from disk with no network.',
    response_description='The offline viewer.',
)
def download_offline_html(project_id: ProjectId, version: VersionNo, store: Store = Depends(get_store),
                          settings: Settings = Depends(get_settings)) -> Response:
    store.get_version(project_id, version)                              # 404s first
    if not settings.offline_template.is_file():
        # the template named relative to app/ (no server paths in an answer; fix step, first code review finding 7)
        raise ApiError(503, 'offline_template_missing',
                       f'the offline template {settings.display_path(settings.offline_template)} is not built: run npm run '
                       f'build:offline:template')
    try:
        template = views.read_template(settings.offline_template)
        offline.check_viewer(template)                  # a template older than box editing: 503 (the review BER, R4-2)
        page = offline.offline_html(store, project_id, version, template)
    except offline.OfflineTemplateError as exc:
        raise ApiError(503, 'offline_template_invalid', f'{exc}: rebuild it with npm run build:offline:template') from exc
    return views.attachment_bytes(page.encode('utf-8'), offline.file_name(project_id, version), views.HTML_MEDIA)
