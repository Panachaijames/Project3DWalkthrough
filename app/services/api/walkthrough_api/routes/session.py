"""Sign-in with the shared staff password (step H1, 10 Dec 2026; auth.py, docs/hosting/HOSTING-PLAN.md, record
docs/contract-issues/H1.md). Additive: three operations on `/api/session`, the only routes besides the health check and a
client's link that answer without the session cookie.

`signIn` answers 204 and sets the cookie `wt_session` (HttpOnly, SameSite=Strict, Path=/api, Max-Age 43200, Secure unless
WALKTHROUGH_COOKIE_SECURE=0); `getSession` says whether the server wants a sign-in and whether this browser has one;
`signOut` clears the cookie. With no staff password set (a local run) sign-in is off: `signIn` and `signOut` answer 204 with no
cookie and `getSession` says `{signInRequired: false, signedIn: true}`.

Each route takes the store dependency though it does not read it: test_routes.py pins that for every route.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response

from ..auth import Auth, client_key
from ..deps import get_auth, get_store
from ..models import SessionRequest, SessionState
from ..store.base import Store
from .params import error

router = APIRouter()


@router.post(
    '/api/session',
    operation_id='signIn',
    tags=['session'],
    status_code=204,
    response_class=Response,
    responses={
        401: error('wrong_password'),
        429: error('too_many_tries: 5 wrong passwords in 10 minutes from one place, or 30 in all, pause sign-in for 10 '
                   'minutes (details.retryAfterSeconds); the password is not checked meanwhile'),
    },
    summary='Sign in',
    description='Checks the shared staff password. Right: 204 and the session cookie wt_session (HttpOnly, SameSite=Strict, '
                'Path=/api, valid for 12 hours). Wrong: 401 wrong_password. While sign-in is switched off on the server '
                '(no staff password is set) this answers 204 with no cookie.',
    response_description='Signed in: the session cookie is set.',
)
def sign_in(body: SessionRequest, request: Request, store: Store = Depends(get_store),
            auth: Auth = Depends(get_auth)) -> Response:
    if not auth.enabled:
        return Response(status_code=204)
    token = auth.sign_in(client_key(request.scope.get('headers', []), request.scope.get('client')), body.password)
    return Response(status_code=204, headers={'Set-Cookie': auth.set_cookie(token)})


@router.get(
    '/api/session',
    operation_id='getSession',
    tags=['session'],
    response_model=SessionState,
    summary='Get the sign-in state',
    description='Whether the server asks for a sign-in (a staff password is set) and whether this browser has a valid '
                'session cookie. Answers without a cookie. While sign-in is off: signInRequired false, signedIn true.',
    response_description='The sign-in state.',
)
def get_session(request: Request, store: Store = Depends(get_store), auth: Auth = Depends(get_auth)) -> SessionState:
    return SessionState(sign_in_required=auth.enabled,
                        signed_in=(not auth.enabled) or auth.cookie_ok(request.scope.get('headers', [])))


@router.delete(
    '/api/session',
    operation_id='signOut',
    tags=['session'],
    status_code=204,
    response_class=Response,
    summary='Sign out',
    description='Clears the session cookie in this browser. Always 204, signed in or not. (A session also ends by itself 12 '
                'hours after sign-in, and when the server\'s staff password is changed.)',
    response_description='The session cookie is cleared.',
)
def sign_out(store: Store = Depends(get_store), auth: Auth = Depends(get_auth)) -> Response:
    if not auth.enabled:
        return Response(status_code=204)
    return Response(status_code=204, headers={'Set-Cookie': auth.clear_cookie()})
