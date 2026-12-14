"""Settings from the environment (DESIGN.md 10.6).

WALKTHROUGH_DATA_DIR          the local store (default `data`)
WALKTHROUGH_OFFLINE_TEMPLATE  the built offline template (default `dist/offline-template/viewer-template.html`)
WALKTHROUGH_CORS_ORIGINS      comma-separated origins allowed by CORS (default: the dev and preview origins, 10.4)
WALKTHROUGH_ALLOWED_HOSTS     comma-separated Host names the API answers (default `127.0.0.1, localhost`; any port).
                              The API has no login yet, so a request for another name (a page that points its own name at
                              127.0.0.1: DNS rebinding) is refused with 400 before it reaches a route (fix step, review
                              finding "code" 7). `*` answers every name.

The upload milestone (docs/upload/DESIGN.md U-13.5; scaffold U0):
WALKTHROUGH_BUILDER_PYTHON    the builder's Python (default `services/builder/.venv/Scripts/python.exe`, U-10.1)
WALKTHROUGH_LIBREDWG_DIR      the vendored LibreDWG (default `vendor/libredwg-0.14-win64`, U-6.1)
WALKTHROUGH_CACHE_DIR         the derived-file cache (default `%LOCALAPPDATA%/walkthrough/cache`, U-4.2)
WALKTHROUGH_CACHE_MAX_GB      the cache's size cap (default 5)
WALKTHROUGH_UPLOAD_MAX_BYTES  the largest upload (default 300 MiB, U-5.1)
WALKTHROUGH_RUN_LOCK          the machine run lock (default `%TEMP%/walkthrough-run.lock`, U-3.5)
`createBuild` and `runBuild` answer 503 builder_missing when the builder Python or LibreDWG is not there.

Hosting (step H1, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, docs/contract-issues/H1.md), all optional:
WALKTHROUGH_STAFF_PASSWORD_HASH  the shared staff password's hash, `pbkdf2_sha256$<iterations>$<salt>$<hash>` (salt and hash
                              base64url without padding; `python -m walkthrough_api.auth hash` makes one). Unset: sign-in is
                              OFF and the API behaves as it always did (this PC's `npm run dev`, every test). Set: every
                              request but the sign-in, the health check and a client link needs the session cookie.
WALKTHROUGH_SESSION_SECRET    at least 32 characters; required when the hash is set (the API refuses to start without it)
WALKTHROUGH_COOKIE_SECURE     `1` (default: the cookie carries Secure) or `0` (http, the tests)
WALKTHROUGH_UPLOAD_PART_BYTES the upload part size, 1 MiB to 8 MiB (default 8 MiB); hosted 4 MiB: createUpload's partBytes and
                              the body guard's part limit follow it
WALKTHROUGH_WEB_DIR           the built screens (`npm run build:web` writes `dist/web`): set, the API also serves them and
                              the client links at `/s/<code>`, so one address does everything (the owner's PC-only set-up of
                              11 Dec, webapp.py); it must hold an index.html. Unset (the default): nothing changes.
The store in Supabase (work order SB, 14 Dec 2026; docs/hosting/SUPABASE-DESIGN.md), all optional:
WALKTHROUGH_STORE             `local` (default, unset or empty: the PC's folder only, as always) or `supabase` (the folder is a
                              working copy of the owner's Supabase project: every change is copied up, an empty folder is
                              filled from it first; store/supabase_sync.py)
SUPABASE_URL                  `https://<ref>.supabase.co`; required when the store is `supabase`
SUPABASE_SECRET_KEY           the project's secret key (`sb_secret_...`); required when the store is `supabase`; only in
                              app/hosting.env, never in a log, an error text or a repr
SUPABASE_BUCKET               the private bucket for the files' bytes (default `walkthrough`)
SUPABASE_TABLE                the table listing the synced files (default `wt_files`)
A setting that cannot be used stops the start with a ConfigError saying which and why.

Relative paths resolve against `app/` (two folders above services/api), whatever the working folder.
"""
from __future__ import annotations

import os
import re
import tempfile
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_CORS_ORIGINS = (
    'http://localhost:5710',
    'http://127.0.0.1:5710',
    'http://localhost:4710',
    'http://127.0.0.1:4710',
)
DEFAULT_ALLOWED_HOSTS = ('127.0.0.1', 'localhost')
DEFAULT_BUILDER_PYTHON = 'services/builder/.venv/Scripts/python.exe'
DEFAULT_LIBREDWG_DIR = 'vendor/libredwg-0.14-win64'
DEFAULT_CACHE_MAX_GB = 5.0
DEFAULT_UPLOAD_MAX_BYTES = 300 * 1024 * 1024
#: an upload part (U-5.1): every part but the last is exactly this (the default; WALKTHROUGH_UPLOAD_PART_BYTES changes it)
PART_BYTES = 8 * 1024 * 1024
MIN_PART_BYTES = 1024 * 1024
#: the session secret's shortest length when sign-in is on (WALKTHROUGH_SESSION_SECRET)
MIN_SESSION_SECRET = 32
#: WALKTHROUGH_STORE
STORE_KINDS = ('local', 'supabase')
DEFAULT_SUPABASE_BUCKET = 'walkthrough'
DEFAULT_SUPABASE_TABLE = 'wt_files'
_BUCKET_NAME = re.compile(r'[a-z0-9][a-z0-9_-]{1,62}')
_TABLE_NAME = re.compile(r'[A-Za-z_][A-Za-z0-9_]{0,62}')


class ConfigError(ValueError):
    """A setting that cannot be used: the API does not start, and the message says which one and why."""


def default_cache_dir() -> Path:
    base = os.environ.get('LOCALAPPDATA') or tempfile.gettempdir()
    return Path(base) / 'walkthrough' / 'cache'


def default_run_lock() -> Path:
    return Path(tempfile.gettempdir()) / 'walkthrough-run.lock'


def _resolve(value: str) -> Path:
    p = Path(value)
    return p if p.is_absolute() else (APP_ROOT / p).resolve()


def _names(value: str | None, default: tuple[str, ...]) -> tuple[str, ...]:
    return tuple(o.strip() for o in value.split(',') if o.strip()) if value else default


def _flag(value: str | None, name: str) -> bool:
    """'1' (the default when unset or empty) or '0'."""
    if value is None or value.strip() == '':
        return True
    if value.strip() in ('0', '1'):
        return value.strip() == '1'
    raise ConfigError(f'{name} must be 1 or 0, not {value!r}')


def _int(value: str | None, name: str, default: int) -> int:
    if value is None or value.strip() == '':
        return default
    try:
        return int(value.strip())
    except ValueError:
        raise ConfigError(f'{name} must be a whole number of bytes, not {value!r}') from None


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    offline_template: Path
    cors_origins: tuple[str, ...]
    allowed_hosts: tuple[str, ...] = DEFAULT_ALLOWED_HOSTS
    builder_python: Path = field(default_factory=lambda: _resolve(DEFAULT_BUILDER_PYTHON))
    libredwg_dir: Path = field(default_factory=lambda: _resolve(DEFAULT_LIBREDWG_DIR))
    cache_dir: Path = field(default_factory=default_cache_dir)
    cache_max_gb: float = DEFAULT_CACHE_MAX_GB
    upload_max_bytes: int = DEFAULT_UPLOAD_MAX_BYTES
    run_lock: Path = field(default_factory=default_run_lock)
    # step H1 (hosting): None = sign-in off, the API as it always was
    staff_password_hash: str | None = field(default=None, repr=False)
    session_secret: str | None = field(default=None, repr=False)
    cookie_secure: bool = True
    upload_part_bytes: int = PART_BYTES
    # the PC-only set-up (11 Dec): the built screens the API serves beside /api; None = it serves none (as always)
    web_dir: Path | None = None
    # the store in Supabase (work order SB, 14 Dec): 'local' = the PC's folder only, as always. The key is never in a repr.
    store: str = 'local'
    supabase_url: str | None = None
    supabase_secret_key: str | None = field(default=None, repr=False)
    supabase_bucket: str = DEFAULT_SUPABASE_BUCKET
    supabase_table: str = DEFAULT_SUPABASE_TABLE

    def __post_init__(self) -> None:
        from .auth import parse_hash                       # auth.py reads Settings only for typing: no import cycle
        if not MIN_PART_BYTES <= self.upload_part_bytes <= PART_BYTES:
            raise ConfigError(f'WALKTHROUGH_UPLOAD_PART_BYTES must be {MIN_PART_BYTES} to {PART_BYTES} bytes '
                              f'(1 to 8 MiB), not {self.upload_part_bytes}')
        if self.staff_password_hash:
            try:
                parse_hash(self.staff_password_hash)
            except ValueError as exc:
                raise ConfigError(f'WALKTHROUGH_STAFF_PASSWORD_HASH is not a usable hash: {exc}') from None
            if not self.session_secret or len(self.session_secret) < MIN_SESSION_SECRET:
                raise ConfigError(f'WALKTHROUGH_SESSION_SECRET must be at least {MIN_SESSION_SECRET} characters when '
                                  f'WALKTHROUGH_STAFF_PASSWORD_HASH is set (sign-in is on)')
        if self.web_dir is not None and not (self.web_dir / 'index.html').is_file():
            raise ConfigError(f'WALKTHROUGH_WEB_DIR has no index.html ({self.web_dir}): build the screens first '
                              f'(npm run build:web)')
        if self.store not in STORE_KINDS:
            raise ConfigError(f'WALKTHROUGH_STORE must be local or supabase, not {self.store!r}')
        if self.store == 'supabase':
            check_supabase_settings(self.supabase_url, self.supabase_secret_key, self.supabase_bucket, self.supabase_table,
                                    needs='WALKTHROUGH_STORE=supabase needs')

    @property
    def store_in_supabase(self) -> bool:
        """WALKTHROUGH_STORE=supabase: the data folder is a working copy of the owner's Supabase project."""
        return self.store == 'supabase'

    @property
    def sign_in_on(self) -> bool:
        """The shared staff password is set: the sign-in guard is on (auth.py)."""
        return bool(self.staff_password_hash)

    @staticmethod
    def display_path(path: Path) -> str:
        """A path for a message the API sends: relative to app/ when it lies inside it, else only its file name (the
        server's folders are not the caller's business)."""
        try:
            return Path(path).resolve().relative_to(APP_ROOT).as_posix()
        except ValueError:
            return Path(path).name

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> Settings:
        env = os.environ if env is None else env
        return cls(
            data_dir=_resolve(env.get('WALKTHROUGH_DATA_DIR') or 'data'),
            offline_template=_resolve(env.get('WALKTHROUGH_OFFLINE_TEMPLATE') or 'dist/offline-template/viewer-template.html'),
            cors_origins=_names(env.get('WALKTHROUGH_CORS_ORIGINS'), DEFAULT_CORS_ORIGINS),
            allowed_hosts=_names(env.get('WALKTHROUGH_ALLOWED_HOSTS'), DEFAULT_ALLOWED_HOSTS),
            builder_python=_resolve(env.get('WALKTHROUGH_BUILDER_PYTHON') or DEFAULT_BUILDER_PYTHON),
            libredwg_dir=_resolve(env.get('WALKTHROUGH_LIBREDWG_DIR') or DEFAULT_LIBREDWG_DIR),
            cache_dir=_resolve(env['WALKTHROUGH_CACHE_DIR']) if env.get('WALKTHROUGH_CACHE_DIR') else default_cache_dir(),
            cache_max_gb=float(env.get('WALKTHROUGH_CACHE_MAX_GB') or DEFAULT_CACHE_MAX_GB),
            upload_max_bytes=int(env.get('WALKTHROUGH_UPLOAD_MAX_BYTES') or DEFAULT_UPLOAD_MAX_BYTES),
            run_lock=_resolve(env['WALKTHROUGH_RUN_LOCK']) if env.get('WALKTHROUGH_RUN_LOCK') else default_run_lock(),
            staff_password_hash=(env.get('WALKTHROUGH_STAFF_PASSWORD_HASH') or '').strip() or None,
            session_secret=env.get('WALKTHROUGH_SESSION_SECRET') or None,
            cookie_secure=_flag(env.get('WALKTHROUGH_COOKIE_SECURE'), 'WALKTHROUGH_COOKIE_SECURE'),
            upload_part_bytes=_int(env.get('WALKTHROUGH_UPLOAD_PART_BYTES'), 'WALKTHROUGH_UPLOAD_PART_BYTES', PART_BYTES),
            web_dir=_resolve(env['WALKTHROUGH_WEB_DIR'].strip()) if (env.get('WALKTHROUGH_WEB_DIR') or '').strip() else None,
            store=(env.get('WALKTHROUGH_STORE') or '').strip().lower() or 'local',
            supabase_url=(env.get('SUPABASE_URL') or '').strip().rstrip('/') or None,
            supabase_secret_key=(env.get('SUPABASE_SECRET_KEY') or '').strip() or None,
            supabase_bucket=(env.get('SUPABASE_BUCKET') or '').strip() or DEFAULT_SUPABASE_BUCKET,
            supabase_table=(env.get('SUPABASE_TABLE') or '').strip() or DEFAULT_SUPABASE_TABLE,
        )


def check_supabase_settings(url: str | None, key: str | None, bucket: str, table: str, needs: str = 'this needs') -> None:
    """ConfigError (a plain message that names the setting, never the key's value) unless the four Supabase settings can be
    used. Settings.__post_init__ calls it when the store is `supabase`; the command of store/supabase_sync.py calls it too."""
    if not url:
        raise ConfigError(f'{needs} SUPABASE_URL (https://<project>.supabase.co) in app/hosting.env')
    if not key:
        raise ConfigError(f'{needs} SUPABASE_SECRET_KEY (the project\'s secret key, sb_secret_...) in app/hosting.env')
    if re.search(r'\s', key):
        raise ConfigError('SUPABASE_SECRET_KEY has a space or a line break in it: copy it again, whole and alone')
    if not _supabase_url_ok(url):
        raise ConfigError(f'SUPABASE_URL must be https://<project>.supabase.co (a plain address, no path), not {url!r}')
    if not _BUCKET_NAME.fullmatch(bucket):
        raise ConfigError(f'SUPABASE_BUCKET must be 2 to 63 lower-case letters, digits, - or _, not {bucket!r}')
    if not _TABLE_NAME.fullmatch(table):
        raise ConfigError(f'SUPABASE_TABLE must be a plain table name (letters, digits, _), not {table!r}')


def _supabase_url_ok(url: str) -> bool:
    """https://<host> with no path, query or user part (http only for this PC's own address, a test's fake)."""
    m = re.fullmatch(r'(https?)://([A-Za-z0-9.-]+)(:[0-9]{1,5})?', url)
    if m is None:
        return False
    return m.group(1) == 'https' or m.group(2) in ('127.0.0.1', 'localhost')
