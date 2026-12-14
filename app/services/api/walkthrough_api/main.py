"""The FastAPI app (DESIGN.md 10). `create_app(settings)` builds it; `app` is what uvicorn serves
(`node tools/run-api.mjs` runs `uvicorn walkthrough_api.main:app --host 127.0.0.1`).

Middleware, outermost first: the Host check (settings.allowed_hosts: a request for any other name, a DNS-rebinding page,
gets 400 before anything else), `X-Content-Type-Options: nosniff` on every answer (a stored file is never sniffed into
something that runs), CORS for the dev origins, then the body guard (docs/upload/DESIGN.md U-13.5: 411 / 413 before a
body is read). Fix step, review findings "code" 7 and 11. The upload milestone's scaffold U0 added the routers of
uploads, builds and offices, POST and DELETE to CORS, the body guard and `app.state.jobs` (the job runner behind
`deps.get_jobs`); step U5 made it the LocalJobRunner (jobs/local.py; a test passes its own runner) and added the start-up
work of docs/upload/DESIGN.md U-13.5: runs whose worker is gone marked interrupted (U-3.4), then the clean-up (U-4.1).
The start-up work runs in the app's lifespan, so `create_app()` alone (openapi_export, a TestClient used without
`with`) touches no store. Step FV (the scaffold FV0, 10 Dec 2026) added the router of `library` (the company furniture
library: docs/fv/FV-DESIGN.md FV-2.7); its model routes answer since step FV1 (work order M1a, 11 Dec 2026), its finish
routes since work order M3a (14 Dec 2026).

Step H1 (putting the staff app online, 10 Dec 2026; auth.py, docs/contract-issues/H1.md): the routers of `session` (sign-in
with the one shared staff password) and `share` (a version's client link), `app.state.auth`, the part size from the settings
for the body guard, and, only when WALKTHROUGH_STAFF_PASSWORD_HASH is set, the sign-in guard between CORS and the body guard.
Without the hash the middleware stack is exactly what it was.

The store in Supabase (work order SB, 14 Dec 2026; docs/hosting/SUPABASE-DESIGN.md): with WALKTHROUGH_STORE=supabase the store is a
`SyncedStore` (store/supabase_sync.py), a LocalStore whose changes are copied up to the owner's Supabase project. The lifespan
starts it (an empty data folder is filled from Supabase first; a pull that fails stops the start) and, when the server stops,
gives it at most 20 s for a last push. `create_app()` itself touches no network and starts no thread. WALKTHROUGH_STORE unset:
the LocalStore and the lifespan are exactly what they were (supabase_sync is not even imported).
"""
from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import API_VERSION
from .auth import Auth, AuthGuard
from .bodyguard import BodyGuard
from .drafts import cleanup
from .errors import install_error_handlers
from .jobs.base import JobRunner
from .jobs.local import LocalJobRunner
from .routes import builds, downloads, furniture, library, offices, projects, session, share, uploads, versions
from .settings import Settings
from .webapp import install_web
from .store.local import LocalStore


log = logging.getLogger('walkthrough_api.main')


#: the last push when the server stops (SUPABASE-DESIGN.md section 4)
SHUTDOWN_PUSH_S = 20.0


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    sync = getattr(app.state, 'sync', None)               # the SyncedStore with WALKTHROUGH_STORE=supabase, else None
    if sync is not None:
        await run_in_threadpool(sync.start)               # fills an empty folder first; a failed pull raises: nothing to serve
    try:
        cleanup.startup(app.state.store, app.state.jobs)
    except Exception:                                   # the API still starts; the next start or run cleans up
        log.exception('the start-up clean-up failed')
    try:
        yield
    finally:
        if sync is not None:
            await run_in_threadpool(sync.stop, SHUTDOWN_PUSH_S)


def create_app(settings: Settings | None = None, jobs: JobRunner | None = None, *,
               supabase_transport: Any = None) -> FastAPI:
    settings = settings or Settings.from_env()
    app = FastAPI(
        title='Walkthrough API',
        version=API_VERSION,
        description='Projects, versions, downloads and saved furniture heights for the walkthrough staff app '
                    '(app/docs/DESIGN.md section 10).',
        lifespan=lifespan,
    )
    app.state.settings = settings
    if settings.store_in_supabase:                        # work order SB: a LocalStore that copies every change to Supabase
        from .store.supabase_sync import make_synced_store   # noqa: PLC0415 (only this set-up imports it)
        app.state.sync = synced = make_synced_store(settings, transport=supabase_transport)
        app.state.store = synced
    else:
        app.state.sync = None
        app.state.store = LocalStore(settings.data_dir)
    app.state.jobs = jobs if jobs is not None else LocalJobRunner(settings)
    app.state.auth = auth = Auth(settings)
    install_error_handlers(app)
    app.add_middleware(BodyGuard, part_bytes=settings.upload_part_bytes)   # innermost: CORS headers still go on its 411 / 413
    if auth.enabled:                                      # step H1: a staff password is set; unset, no guard and nothing changes
        app.add_middleware(AuthGuard, auth=auth, web=settings.web_dir is not None)   # outside the body guard (an upload's body is not read for a caller
                                                          # who is not signed in), inside CORS (its 401 carries CORS headers)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=['GET', 'PUT', 'POST', 'DELETE'],
        allow_headers=['content-type', 'if-match'],
        expose_headers=['etag', 'x-model-stamp', 'content-disposition'],
    )

    @app.middleware('http')
    async def _nosniff(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        response = await call_next(request)
        response.headers.setdefault('X-Content-Type-Options', 'nosniff')
        return response

    if settings.web_dir is not None:                      # hosted (11 Dec): the screens and client pages go through a tunnel,
        app.add_middleware(GZipMiddleware, minimum_size=1024)   # gzip-compressed for a browser that asks (about a quarter)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(settings.allowed_hosts), www_redirect=False)
    for module in (projects, versions, downloads, furniture, uploads, builds, offices, library, session, share):
        app.include_router(module.router)
    if settings.web_dir is not None:                      # the PC-only set-up (11 Dec): the screens too, after every API route
        install_web(app, settings)
    return app


app = create_app()
