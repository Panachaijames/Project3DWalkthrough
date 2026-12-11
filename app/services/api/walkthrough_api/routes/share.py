"""Client links (step H1, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, record docs/contract-issues/H1.md). Additive.

Each saved version can be given a public link: a long random code kept in `versions/<n>/share.json`, which opens the version's
client walkthrough (the offline single HTML, read only) at `/s/<code>` on the screens' site (the screens' proxy forwards it to
`GET /api/share/<code>`). Staff switch it on (`putShare`: a new code unless one is there), read it (`getShare`) and switch it
off (`deleteShare`: the code is removed; the next `putShare` gives a new one, so an old address never comes back). The public
page needs no sign-in, and is the offline download's own page (views.offline_page: the same refusals when the template is
stale) sent to be opened, not saved: with `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer` and `Cache-Control: private,
max-age=300`, changed on 11 Dec to `no-store`: a link switched off stops at once, also in a browser that opened it
before (the hosted walk-through showed a cached page for up to 5 minutes). An unknown code and a switched-off one are the
same 404.
"""
from __future__ import annotations

import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, Path
from fastapi.responses import Response

from .. import views
from ..deps import get_settings, get_store
from ..errors import ApiError
from ..jsonio import iso_utc
from ..models import ShareState
from ..settings import Settings
from ..store.base import SHARE_CODE, ShareRecord, Store
from .params import ProjectId, VersionNo, error

router = APIRouter()

ShareCode = Annotated[str, Path(alias='code', description="A client link's code (32 URL-safe characters).")]

#: the public page's headers: not indexed, no referrer sent on, never kept by the browser (no-store, 11 Dec)
PUBLIC_HEADERS = {
    'X-Robots-Tag': 'noindex',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',                                 # a link switched off stops at once (11 Dec)
}


def _state(record: ShareRecord | None) -> ShareState:
    return ShareState(on=record is not None, code=record.code if record is not None else None)


@router.get(
    '/api/projects/{projectId}/versions/{version}/share',
    operation_id='getShare',
    tags=['share'],
    response_model=ShareState,
    responses={404: error('project_not_found, version_not_found')},
    summary="Get a version's client link",
    description="Whether the version has a client link, and its code. The client opens /s/<code>.",
    response_description='The link: on with its code, or off.',
)
def get_share(project_id: ProjectId, version: VersionNo, store: Store = Depends(get_store)) -> ShareState:
    return _state(store.read_share(project_id, version))


@router.put(
    '/api/projects/{projectId}/versions/{version}/share',
    operation_id='putShare',
    tags=['share'],
    response_model=ShareState,
    responses={404: error('project_not_found, version_not_found')},
    summary="Switch on a version's client link",
    description='Gives the version a client link: a new random code when it has none, else the code it has (nothing '
                'changes). Anyone with the link can open the version\'s walkthrough, read only, until it is switched off.',
    response_description='The link, on, with its code.',
)
def put_share(project_id: ProjectId, version: VersionNo, store: Store = Depends(get_store)) -> ShareState:
    store.get_version(project_id, version)                                      # 404s first
    record = store.put_share(project_id, version, ShareRecord(code=secrets.token_urlsafe(24), created_at=iso_utc()))
    return _state(record)


@router.delete(
    '/api/projects/{projectId}/versions/{version}/share',
    operation_id='deleteShare',
    tags=['share'],
    response_model=ShareState,
    responses={404: error('project_not_found, version_not_found')},
    summary="Switch off a version's client link",
    description='Removes the version\'s client link: its address stops working at once (a browser that has the page keeps it '
                'for up to 5 minutes). Switching it on again gives a new code. Nothing happens when it was off.',
    response_description='The link, off.',
)
def delete_share(project_id: ProjectId, version: VersionNo, store: Store = Depends(get_store)) -> ShareState:
    store.delete_share(project_id, version)
    return ShareState(on=False)


@router.get(
    '/api/share/{code}',
    operation_id='getSharedWalkthrough',
    tags=['share'],
    response_class=Response,
    responses={
        200: {'content': {'text/html': {'schema': {'type': 'string'}}},
              'headers': {'X-Robots-Tag': {'description': 'noindex', 'schema': {'type': 'string'}},
                          'Referrer-Policy': {'description': 'no-referrer', 'schema': {'type': 'string'}},
                          'Cache-Control': {'description': 'no-store', 'schema': {'type': 'string'}}}},
        404: error('share_not_found: no such link, or it was switched off (the same answer for both)'),
        503: error('offline_template_missing, offline_template_invalid: the offline viewer is not built, or is older than '
                   'box editing (as the offline download refuses)'),
    },
    summary="Open a version's client walkthrough",
    description='Public, no sign-in: the offline single HTML of the version a client link points to, exactly as the offline '
                'download gives it (the saved heights and edits included), to be opened in the browser. Not indexed, no '
                'referrer, never kept by the browser (a link switched off stops at once).',
    response_description='The client walkthrough page.',
)
def get_shared_walkthrough(code: ShareCode, store: Store = Depends(get_store),
                           settings: Settings = Depends(get_settings)) -> Response:
    found = store.find_share(code) if SHARE_CODE.fullmatch(code) else None
    if found is None:
        raise ApiError(404, 'share_not_found', 'this link does not exist, or it has been switched off')
    page = views.offline_page(store, settings, found[0], found[1])
    return Response(content=page, media_type=views.HTML_MEDIA, headers=PUBLIC_HEADERS)
