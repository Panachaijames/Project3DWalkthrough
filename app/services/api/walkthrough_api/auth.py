"""The shared staff password, its session cookie and the guard in front of the API (step H1, 10 Dec 2026;
docs/hosting/HOSTING-PLAN.md, record docs/contract-issues/H1.md).

Hosted (docs/hosting/RUNBOOK.md, since 11 Dec: this PC alone, no Vercel), the server serves the screens and the API on one
address that a Tailscale Funnel carries to 127.0.0.1, so the browser sees one origin and the sign-in is a first-party cookie.
One password is shared by the staff (the owner's decision of 10 Dec). The API keeps no user
list: it holds a hash of the password and a secret that signs the cookie. **No hash set: sign-in is off**, no guard is
installed and the API is exactly what it was (a local `npm run dev`, every test).

* The hash: `pbkdf2_sha256$<iterations>$<salt>$<hash>` with salt and hash in base64url without padding, the hash 32 bytes of
  `hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, iterations)`. `python -m walkthrough_api.auth hash` makes one.
* The token (cookie `wt_session`): `v1.<issued, unix seconds>.<16 random bytes, base64url>.<hmac>`, the hmac being HMAC-SHA256
  over the first three parts (base64url, no padding) with the key session secret + password hash, so a new password ends every
  session. Valid for 12 hours from issue; compared with `hmac.compare_digest`. Nothing is kept on the server.
* The throttle (in memory: the API is one process): 5 wrong passwords in 10 minutes from one client (the first value of
  X-Forwarded-For when it is an address, else the socket peer) block that client for 10 minutes, and 30 wrong passwords in 10
  minutes from anyone block everyone for 10 minutes; a blocked sign-in answers 429 `too_many_tries` and is not checked at all,
  even with the right password. Sign-in attempts go one at a time, so a burst of parallel guesses cannot pass the limit.
* The guard (`AuthGuard`, a pure ASGI middleware like the body guard): every HTTP request needs a valid cookie except OPTIONS
  (CORS preflights), `GET`, `POST` and `DELETE /api/session`, `GET /api/health` and `GET /api/share/<code>` (a client's link).
  Anything else without one, including a path that is not under `/api/`, answers 401 `signin_required`; except when the API
  also serves the built screens (WALKTHROUGH_WEB_DIR, webapp.py): then a `GET` or `HEAD` outside `/api/` is open too (the
  screens' files and `/s/<code>`), FastAPI's `/docs`, `/redoc` and `/openapi.json` excepted. The password is never
  logged. The throttle trusts X-Forwarded-For because the screens' proxy (Vercel) sets it; a caller that reaches the tunnel's
  address directly can invent one, and only the global limit then holds.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import ipaddress
import json
import logging
import math
import re
import secrets
import sys
import threading
import time
from collections import deque
from collections.abc import Awaitable, Callable, Iterable, MutableMapping
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from .errors import ApiError, error_body

if TYPE_CHECKING:
    from .settings import Settings

log = logging.getLogger('walkthrough_api.auth')

COOKIE_NAME = 'wt_session'
COOKIE_PATH = '/api'
SESSION_SECONDS = 12 * 60 * 60
#: a token issued this far ahead of this clock is refused (a clock set back); behind the clock only SESSION_SECONDS counts
FUTURE_SKEW_SECONDS = 300

HASH_SCHEME = 'pbkdf2_sha256'
DEFAULT_ITERATIONS = 600_000
MAX_ITERATIONS = 10_000_000
MIN_SALT_BYTES = 8
HASH_BYTES = 32
MAX_PASSWORD_CHARS = 1000

CLIENT_LIMIT = 5
GLOBAL_LIMIT = 30
WINDOW_SECONDS = 600
BLOCK_SECONDS = 600

_B64URL = re.compile(r'[A-Za-z0-9_-]+')
_DIGITS = re.compile(r'[0-9]{1,12}')
_SHARE_PATH = re.compile(r'/api/share/[^/]+')


# ---------------------------------------------------------------------------------------------------- the hash
def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def _unb64(text: str, what: str) -> bytes:
    if not _B64URL.fullmatch(text):
        raise ValueError(f'the {what} is not base64url without padding')
    try:
        return base64.urlsafe_b64decode(text + '=' * (-len(text) % 4))
    except ValueError:
        raise ValueError(f'the {what} is not base64url without padding') from None


@dataclass(frozen=True)
class ParsedHash:
    iterations: int
    salt: bytes
    digest: bytes


def parse_hash(text: str) -> ParsedHash:
    """`pbkdf2_sha256$<iterations>$<salt>$<hash>`, else ValueError saying what is wrong (the settings turn it into a
    ConfigError)."""
    parts = text.split('$')
    if len(parts) != 4 or parts[0] != HASH_SCHEME:
        raise ValueError(f'expected {HASH_SCHEME}$<iterations>$<salt>$<hash>')
    if not (parts[1].isascii() and parts[1].isdigit()) or not 1 <= int(parts[1]) <= MAX_ITERATIONS:
        raise ValueError(f'the iteration count must be a whole number from 1 to {MAX_ITERATIONS:,}')
    salt = _unb64(parts[2], 'salt')
    digest = _unb64(parts[3], 'hash')
    if len(salt) < MIN_SALT_BYTES:
        raise ValueError(f'the salt must be at least {MIN_SALT_BYTES} bytes')
    if len(digest) != HASH_BYTES:
        raise ValueError(f'the hash must be {HASH_BYTES} bytes')
    return ParsedHash(int(parts[1]), salt, digest)


def hash_password(password: str, iterations: int = DEFAULT_ITERATIONS, salt: bytes | None = None) -> str:
    salt = secrets.token_bytes(16) if salt is None else salt
    digest = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, iterations)
    return f'{HASH_SCHEME}${iterations}${_b64(salt)}${_b64(digest)}'


def verify_password(password: str, parsed: ParsedHash) -> bool:
    # surrogatepass: a lone surrogate in a JSON string is a wrong password, not a crash
    got = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8', 'surrogatepass'), parsed.salt, parsed.iterations)
    return hmac.compare_digest(got, parsed.digest)


# ---------------------------------------------------------------------------------------------------- the throttle
class Throttle:
    """Wrong passwords counted per client and in all, over a sliding window; a limit reached blocks for BLOCK_SECONDS."""

    def __init__(self, clock: Callable[[], float]) -> None:
        self.clock = clock
        self._lock = threading.Lock()
        self._client: dict[str, deque[float]] = {}
        self._client_until: dict[str, float] = {}
        self._global: deque[float] = deque()
        self._global_until = 0.0

    def _prune(self, now: float) -> None:
        for q in (self._global, *self._client.values()):
            while q and now - q[0] >= WINDOW_SECONDS:
                q.popleft()
        for k in [k for k, q in self._client.items() if not q and self._client_until.get(k, 0.0) <= now]:
            del self._client[k]
        for k in [k for k, t in self._client_until.items() if t <= now]:
            del self._client_until[k]

    def wait(self, client: str) -> int | None:
        """Seconds until this client may try again, or None when it may try now."""
        with self._lock:
            now = self.clock()
            self._prune(now)
            until = max(self._global_until, self._client_until.get(client, 0.0))
            return max(1, math.ceil(until - now)) if until > now else None

    def failed(self, client: str) -> int:
        """Counts one wrong password; returns this client's count in the window."""
        with self._lock:
            now = self.clock()
            self._prune(now)
            q = self._client.setdefault(client, deque())
            q.append(now)
            self._global.append(now)
            if len(q) >= CLIENT_LIMIT:
                self._client_until[client] = now + BLOCK_SECONDS
            if len(self._global) >= GLOBAL_LIMIT:
                self._global_until = now + BLOCK_SECONDS
            return len(q)


def client_key(headers: Iterable[tuple[bytes, bytes]], peer: Any) -> str:
    """The first value of X-Forwarded-For when it is an address, else the socket peer."""
    for k, v in headers:
        if k == b'x-forwarded-for':
            first = v.decode('latin-1').split(',')[0].strip()
            try:
                return str(ipaddress.ip_address(first))
            except ValueError:
                break
    return str(peer[0]) if peer else 'unknown'


# ---------------------------------------------------------------------------------------------------- the session
class Auth:
    """The sign-in state of one app: the parsed hash, the signing key and the throttle. `enabled` is False without a hash."""

    def __init__(self, settings: Settings, clock: Callable[[], float] = time.time) -> None:
        self.clock = clock
        self.cookie_secure = settings.cookie_secure
        self.enabled = settings.sign_in_on
        self.throttle = Throttle(lambda: self.clock())
        self._login = threading.Lock()                      # sign-in attempts one at a time (see the module text)
        self._parsed: ParsedHash | None = None
        self._key = b''
        if self.enabled:
            assert settings.staff_password_hash and settings.session_secret
            self._parsed = parse_hash(settings.staff_password_hash)
            self._key = (settings.session_secret + settings.staff_password_hash).encode('utf-8')

    # ---- tokens
    def _sign(self, body: str) -> str:
        return _b64(hmac.new(self._key, body.encode('utf-8'), hashlib.sha256).digest())

    def issue(self) -> str:
        body = f'v1.{int(self.clock())}.{_b64(secrets.token_bytes(16))}'
        return f'{body}.{self._sign(body)}'

    def token_ok(self, token: str) -> bool:
        if not self.enabled:
            return True
        parts = token.split('.')
        if len(parts) != 4 or parts[0] != 'v1' or not _DIGITS.fullmatch(parts[1]) or not _B64URL.fullmatch(parts[2]) \
                or not _B64URL.fullmatch(parts[3]):
            return False
        if not hmac.compare_digest(self._sign('.'.join(parts[:3])).encode('ascii'), parts[3].encode('ascii')):
            return False
        age = self.clock() - int(parts[1])
        return -FUTURE_SKEW_SECONDS <= age < SESSION_SECONDS

    def cookie_ok(self, headers: Iterable[tuple[bytes, bytes]]) -> bool:
        """A valid wt_session cookie among the request's Cookie headers (any one of them, should a browser send two)."""
        for k, v in headers:
            if k != b'cookie':
                continue
            for piece in v.decode('latin-1').split(';'):
                name, _, value = piece.strip().partition('=')
                if name == COOKIE_NAME and self.token_ok(value.strip()):
                    return True
        return False

    def set_cookie(self, token: str) -> str:
        return f'{COOKIE_NAME}={token}; HttpOnly; SameSite=Strict; Path={COOKIE_PATH}; Max-Age={SESSION_SECONDS}' + \
               ('; Secure' if self.cookie_secure else '')

    def clear_cookie(self) -> str:
        return f'{COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path={COOKIE_PATH}; Max-Age=0; ' \
               f'Expires=Thu, 01 Jan 1970 00:00:00 GMT' + ('; Secure' if self.cookie_secure else '')

    # ---- sign-in
    def sign_in(self, client: str, password: str) -> str:
        """A new token for the right password; ApiError 429 too_many_tries while the client or everyone is blocked (the
        password is not even looked at), 401 wrong_password otherwise."""
        assert self._parsed is not None
        with self._login:
            wait = self.throttle.wait(client)
            if wait is not None:
                raise ApiError(429, 'too_many_tries',
                               f'too many wrong passwords: try again in about {max(1, math.ceil(wait / 60))} minute(s)',
                               {'retryAfterSeconds': wait})
            if not verify_password(password, self._parsed):
                count = self.throttle.failed(client)
                log.warning('a wrong staff password from %s (%d in the last %d minutes)', client, count, WINDOW_SECONDS // 60)
                raise ApiError(401, 'wrong_password', 'that password is not right')
            return self.issue()


# ---------------------------------------------------------------------------------------------------- the guard
Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]
ASGIApp = Callable[[Scope, Receive, Send], Awaitable[None]]


#: FastAPI's own pages, kept behind the sign-in even when the API serves the screens (webapp.py)
_DOCS_PATHS = frozenset({'/docs', '/docs/oauth2-redirect', '/redoc', '/openapi.json'})


def is_open(method: str, path: str, web: bool = False) -> bool:
    """The requests that need no cookie (OPTIONS is the guard's own rule). `web`: the API also serves the built screens
    (WALKTHROUGH_WEB_DIR, the PC-only set-up of 11 Dec): then a GET or HEAD of any path outside /api/ is open too (the
    screens' files and /s/<code>; they hold no data, and the sign-in page is one of them), FastAPI's docs excepted."""
    if path == '/api/session':
        return method in ('GET', 'POST', 'DELETE')
    if path == '/api/health':
        return method == 'GET'
    if web and method in ('GET', 'HEAD') and path != '/api' and not path.startswith('/api/') and path not in _DOCS_PATHS:
        return True
    return method == 'GET' and _SHARE_PATH.fullmatch(path) is not None


class AuthGuard:
    """Pure ASGI, between CORS and the body guard: CORS headers still go on its 401, and an upload's body is never read for
    a caller who is not signed in."""

    def __init__(self, app: ASGIApp, auth: Auth, web: bool = False) -> None:
        self.app = app
        self.auth = auth
        self.web = web                                      # the API also serves the screens (webapp.py)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope['type'] != 'http' or scope['method'] == 'OPTIONS' or is_open(scope['method'], scope['path'], self.web) \
                or self.auth.cookie_ok(scope.get('headers', [])):
            await self.app(scope, receive, send)
            return
        body = json.dumps(error_body('signin_required', 'sign in first: this request needs the staff password')).encode('utf-8')
        headers = [(b'content-type', b'application/json'), (b'content-length', str(len(body)).encode()),
                   (b'cache-control', b'no-store')]
        if scope['method'] not in ('GET', 'HEAD'):
            headers.append((b'connection', b'close'))        # a body this answer did not read
        await send({'type': 'http.response.start', 'status': 401, 'headers': headers})
        await send({'type': 'http.response.body', 'body': body})


# ---------------------------------------------------------------------------------------------------- the command line
def main(argv: list[str] | None = None) -> int:
    """`python -m walkthrough_api.auth hash [--iterations N] [--stdin]`: prints the line for WALKTHROUGH_STAFF_PASSWORD_HASH
    (and nothing else on stdout). The password is asked twice, or read as one line of stdin with --stdin."""
    parser = argparse.ArgumentParser(prog='python -m walkthrough_api.auth', description=__doc__.split('\n')[0])
    sub = parser.add_subparsers(dest='command', required=True)
    h = sub.add_parser('hash', help='hash the shared staff password')
    h.add_argument('--iterations', type=int, default=DEFAULT_ITERATIONS)
    h.add_argument('--stdin', action='store_true', help='read the password as one line of stdin (no prompt)')
    args = parser.parse_args(argv)
    if not 1 <= args.iterations <= MAX_ITERATIONS:
        print(f'--iterations must be 1 to {MAX_ITERATIONS:,}', file=sys.stderr)
        return 2
    if args.stdin:
        password = sys.stdin.readline().rstrip('\r\n')
    else:
        import getpass
        password = getpass.getpass('Staff password: ')
        if password != getpass.getpass('Again: '):
            print('the two passwords differ', file=sys.stderr)
            return 1
    if not password:
        print('the password is empty', file=sys.stderr)
        return 1
    if len(password) < 10:
        print('warning: a shared password under 10 characters is easy to guess', file=sys.stderr)
    print(hash_password(password, args.iterations))
    return 0


if __name__ == '__main__':
    sys.exit(main())
