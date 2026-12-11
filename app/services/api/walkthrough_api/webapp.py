"""The built screens served by the API itself (the owner's PC-only set-up of 11 Dec 2026: no Vercel; one address,
`https://<pc>.<tailnet>.ts.net`, given by Tailscale Funnel; docs/hosting/HOSTING-PLAN.md, RUNBOOK.md).

Installed only when WALKTHROUGH_WEB_DIR names the folder `npm run build:web` writes (`dist/web`); unset, the API serves
exactly what it always did. Installed last, after every API router, so every /api route answers first:

* `GET /s/<code>`: a client link, the same page as `GET /api/share/<code>` (routes/share.py), public; a link that is not
  there (404) or a walkthrough that cannot be built (503) gives the client a short page in words, not the API's JSON.
* Answers are gzip-compressed for a browser that asks (main.py adds Starlette's GZipMiddleware with the screens): the
  screens' script and a client's walkthrough page are 1.5-1.7 MB, about 0.35-0.5 MB compressed, through the tunnel.
* `GET /<anything not under /api/>`: the file of that name inside the folder when there is one (the hashed files under
  `assets/` kept a year by the browser, anything else checked every time), else `index.html` (the app's own router reads
  the address), except a name with an extension, which is a plain 404 (a missing script must not come back as a page).
* `GET /api/<an unknown path>`: the API's own 404, as before.

Nothing outside the folder is ever served: a name is taken apart on `/`, any `..`, `.`, empty part, backslash, colon or
NUL is refused, and the file found must lie inside the folder after every link is followed (`Path.resolve`). These routes
are not in the OpenAPI description (the API's contract is unchanged).

With sign-in on, the guard (auth.py) lets a `GET` or `HEAD` of any path outside `/api/` through without a cookie (the
screens are the same files for everyone and hold no data; the sign-in page is one of them), except FastAPI's own `/docs`,
`/redoc` and `/openapi.json`, which stay behind the sign-in. Every piece of data still comes through `/api/`.
"""
from __future__ import annotations

import logging
from html import escape
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse, Response

from .deps import get_settings, get_store
from .errors import ApiError
from .routes import share
from .settings import Settings
from .store.base import Store

log = logging.getLogger('walkthrough_api.webapp')

#: content types by extension: set here, not from the system's table (Windows' registry can say text/plain for .js, and a
#: browser refuses a module script served so)
TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.map': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.wasm': 'application/wasm',
    '.txt': 'text/plain; charset=utf-8',
}
PAGE_HEADERS = {
    'Cache-Control': 'no-cache',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
}
ASSET_HEADERS = {'Cache-Control': 'public, max-age=31536000, immutable'}
OTHER_HEADERS = {'Cache-Control': 'no-cache'}
#: FastAPI's own pages: they stay behind the sign-in even when the screens are served
DOCS_PATHS = frozenset({'/docs', '/docs/oauth2-redirect', '/redoc', '/openapi.json'})


def file_in(root: Path, name: str) -> Path | None:
    """The file `name` (a URL path without its leading slash) inside `root`, or None: no part may be empty, `.`, `..`,
    or hold a backslash, a colon or a NUL, and the resolved file must lie inside the resolved root."""
    if not name:
        return None
    parts = name.split('/')
    if any(p in ('', '.', '..') or '\\' in p or ':' in p or '\x00' in p for p in parts):
        return None
    candidate = root.joinpath(*parts)
    try:
        resolved = candidate.resolve(strict=True)
    except (OSError, RuntimeError):
        return None
    if not resolved.is_file() or not resolved.is_relative_to(root):
        return None
    return resolved


def _send(path: Path, headers: dict[str, str]) -> FileResponse:
    return FileResponse(path, media_type=TYPES.get(path.suffix.lower(), 'application/octet-stream'), headers=headers)


def client_page(status: int, title: str, text: str) -> HTMLResponse:
    """The short page a client sees when a link cannot be shown (the hosted walk-through of 11 Dec found the API's raw JSON
    there): fixed words only, nothing from the request."""
    body = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,'
            'initial-scale=1"><meta name="robots" content="noindex"><title>' + escape(title) + '</title><style>body{margin:0;'
            'min-height:100vh;display:grid;place-items:center;background:#eef0f2;color:#1f2933;font:16px/1.5 system-ui,'
            'sans-serif}main{max-width:32rem;padding:2rem}h1{font-size:1.25rem;margin:0 0 .5rem}</style></head><body><main>'
            '<h1>' + escape(title) + '</h1><p>' + escape(text) + '</p></main></body></html>')
    return HTMLResponse(body, status_code=status, headers={'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
                                                           'Referrer-Policy': 'no-referrer'})


def install_web(app: FastAPI, settings: Settings) -> None:
    """Adds the screens' routes (after every API router): see the module text. Call only with settings.web_dir set."""
    assert settings.web_dir is not None
    root = settings.web_dir.resolve()
    index = root / 'index.html'

    @app.api_route('/s/{code}', methods=['GET', 'HEAD'], include_in_schema=False)
    def client_link(code: str, store: Store = Depends(get_store), settings: Settings = Depends(get_settings)) -> Response:
        try:
            return share.get_shared_walkthrough(code, store=store, settings=settings)
        except ApiError as exc:                                   # a client sees a short page, never the API's JSON
            if exc.status == 404:
                return client_page(404, 'This link is not available',
                                   'It may have been switched off, or mistyped. Ask the person who sent it for a new link.')
            if exc.status == 503:
                log.warning('a client link could not be shown: %s', exc)
                return client_page(503, 'This walkthrough cannot be shown right now',
                                   'Please try again later, or tell the person who sent you the link.')
            raise

    @app.api_route('/{full_path:path}', methods=['GET', 'HEAD'], include_in_schema=False)
    def screens(full_path: str) -> Response:
        if full_path == 'api' or full_path.startswith('api/'):
            raise HTTPException(status_code=404)                  # the API's own 404 (its error handler), as before
        found = file_in(root, full_path)
        if found is not None:
            if found == index:
                return _send(index, PAGE_HEADERS)
            under_assets = found.relative_to(root).parts[0] == 'assets'
            return _send(found, ASSET_HEADERS if under_assets else OTHER_HEADERS)
        last = full_path.rsplit('/', 1)[-1]
        if '.' in last:                                           # a missing file with an extension: no page instead
            raise HTTPException(status_code=404)
        return _send(index, PAGE_HEADERS)                         # an address of the app: its router reads it
