"""The Supabase client of the store in Supabase (docs/hosting/SUPABASE-DESIGN.md sections 3 and 4; work order SB, 14 Dec 2026).

One small class over httpx, nothing installed: the files' bytes go to Storage (a private bucket, objects named
`files/<sha1>`, or `files/<sha1>.p000`, `.p001` ... for a file in parts), and the list of synced files is one table of the
Data API (PostgREST), `wt_files(path, sha1, size, parts, updated_at)`.

    Storage   upload     POST   /storage/v1/object/<bucket>/<name>          (a name that exists is fine: same name = same bytes)
              download   GET    /storage/v1/object/<bucket>/<name>
              list       POST   /storage/v1/object/list/<bucket>            {prefix, limit, offset, sortBy}, paged
              delete     DELETE /storage/v1/object/<bucket>                 {prefixes: [...]}
              bucket     GET / POST /storage/v1/bucket[/<id>]               {id, name, public: false}
    Data API  rows read  GET    /rest/v1/<table>?select=...&order=path      Range-Unit: items + Range, paged
              upsert     POST   /rest/v1/<table>?on_conflict=path           Prefer: resolution=merge-duplicates,return=minimal
              delete     DELETE /rest/v1/<table>?path=in.("a","b")          each path double-quoted, escaped, URL-encoded, in batches

The only header that carries the credential is `apikey: <secret key>` (checked on 14 Dec: it works alone for both). Timeouts are
30 s. A network error, a timeout or a 5xx (and 429) is tried again, three tries in all with a back-off; 401, 402 and 403 are not
tried again and say plainly what they mean (the key, or a Free-plan quota). The secret key is never in a log line, an error
text, an exception message or a repr: every text that leaves this module goes through `scrub`, and an exception is re-raised
`from None` so no chained httpx error (which could name a request) is ever printed.
"""
from __future__ import annotations

import json
import logging
import re
import time
import urllib.parse
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

log = logging.getLogger('walkthrough_api.sync')

TIMEOUT_S = 30.0
TRIES = 3
#: the pause before the second and the third try
BACKOFF_S = (1.0, 3.0)
#: rows per page of a read (PostgREST's own cap, `max-rows`, is often 1000: a short page is never taken as the end)
ROWS_PAGE = 1000
#: objects per page of a list
LIST_PAGE = 1000
#: rows per upsert request: one request for a store of up to this many changed files (the design's one transaction)
UPSERT_BATCH = 1000
#: the encoded query of a delete stays well under 8 KB
MAX_QUERY_CHARS = 6000
#: objects per delete request
DELETE_BATCH = 100
#: the columns of a row, in the order the table has them
ROW_COLUMNS = ('path', 'sha1', 'size', 'parts', 'updated_at')

_SECRET_SHAPES = (re.compile(r'sb_secret_[A-Za-z0-9_\-]+'),
                  re.compile(r'eyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]*'))


class SupabaseError(Exception):
    """Something Supabase would not do. `status` is the HTTP status when there was an answer. The message is plain and never
    holds the key."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


class SupabaseDenied(SupabaseError):
    """401, 402 or 403: the key, or a Free-plan quota. Never tried again."""


class SupabaseNotFound(SupabaseError):
    """404: an object, a bucket or the table is not there."""


class SupabaseUnreachable(SupabaseError):
    """The network failed, or Supabase answered 5xx / 429, in every try."""


class _Transient(Exception):
    """Inside a try: worth another try (network, 5xx, 429)."""


@dataclass(frozen=True)
class Row:
    """One row of the table: a synced file, `parts` objects (1: the plain name `files/<sha1>`)."""

    path: str
    sha1: str
    size: int
    parts: int = 1
    updated_at: str | None = None

    def as_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {'path': self.path, 'sha1': self.sha1, 'size': self.size, 'parts': self.parts}
        if self.updated_at is not None:
            out['updated_at'] = self.updated_at
        return out


@dataclass(frozen=True)
class ObjectInfo:
    """A Storage object as the list answers: its full name (`files/<sha1>`), size and creation time (a datetime or None)."""

    name: str
    size: int | None
    created: datetime | None


def blob_names(sha1: str, parts: int) -> list[str]:
    """The object names of a file: `files/<sha1>` for one, `files/<sha1>.p000` ... for more."""
    if parts <= 1:
        return [f'files/{sha1}']
    return [f'files/{sha1}.p{i:03d}' for i in range(parts)]


def quote_in_value(path: str) -> str:
    """One path as a PostgREST `in.(...)` list item: double-quoted, a backslash and a quote escaped with a backslash."""
    return '"' + path.replace('\\', '\\\\').replace('"', '\\"') + '"'


def parse_time(text: Any) -> datetime | None:
    if not isinstance(text, str) or not text:
        return None
    try:
        when = datetime.fromisoformat(text.replace('Z', '+00:00'))
    except ValueError:
        return None
    return when if when.tzinfo else when.replace(tzinfo=UTC)


def _json_or_none(text: str) -> Any:
    try:
        return json.loads(text)
    except ValueError:
        return None


class SupabaseClient:
    """See the module text. `transport` is for tests (httpx.MockTransport); `sleep` is the back-off's clock."""

    def __init__(self, url: str, secret_key: str, bucket: str = 'walkthrough', table: str = 'wt_files', *,
                 transport: httpx.BaseTransport | None = None, timeout: float = TIMEOUT_S, tries: int = TRIES,
                 backoff: Sequence[float] = BACKOFF_S, sleep: Callable[[float], None] = time.sleep) -> None:
        self.url = url.rstrip('/')
        self.bucket = bucket
        self.table = table
        self.tries = max(1, tries)
        self.backoff = tuple(backoff) or (0.0,)
        self._sleep = sleep
        self._secret = secret_key
        self._http = httpx.Client(headers={'apikey': secret_key}, timeout=timeout, transport=transport,
                                  follow_redirects=False)

    def __repr__(self) -> str:
        return f'SupabaseClient(url={self.url!r}, bucket={self.bucket!r}, table={self.table!r})'

    def close(self) -> None:
        self._http.close()

    # ------------------------------------------------------------------------------------------------ never the key
    def scrub(self, text: object) -> str:
        """`text` with the secret key (and anything shaped like one) replaced; every message that leaves this client has
        passed here."""
        out = str(text)
        if self._secret:
            out = out.replace(self._secret, '***')
        for shape in _SECRET_SHAPES:
            out = shape.sub('***', out)
        return out

    # ------------------------------------------------------------------------------------------------ requests
    def _problem(self, what: str, response: httpx.Response, body: str | None = None) -> SupabaseError:
        """The plain error for an answer that is not a success."""
        status = response.status_code
        text = self.scrub(body if body is not None else response.text)[:300]
        if status == 401:
            return SupabaseDenied(f'{what}: Supabase refused the key (401): SUPABASE_SECRET_KEY is wrong, revoked or '
                                  f'belongs to another project', status)
        if status == 402:
            return SupabaseDenied(f'{what}: Supabase says a quota of the Free plan is used up (402): the files stay on '
                                  f'this PC and are sent again later; look at the project\'s usage page', status)
        if status == 403:
            return SupabaseDenied(f'{what}: Supabase refused the request (403): the key is not allowed to do this (it '
                                  f'must be the secret key, not the publishable one)', status)
        if status == 404 or (status == 400 and _json_status(response.text) == 404):
            return SupabaseNotFound(f'{what}: not found (404)', 404)
        if status == 413:
            return SupabaseError(f'{what}: Supabase says the object is too big (413): the part size is above what the '
                                 f'project allows', status)
        return SupabaseError(f'{what}: Supabase answered {status}: {text}', status)

    def _retrying(self, what: str, attempt: Callable[[], Any]) -> Any:
        """Runs `attempt`, up to `tries` times with a back-off while it fails in a way that may pass (network, 5xx, 429)."""
        last = ''
        for i in range(self.tries):
            try:
                return attempt()
            except _Transient as exc:
                last = str(exc)
            except httpx.HTTPError as exc:                      # network, timeout, a broken answer; an OSError (a file that
                last = f'{type(exc).__name__}: {exc}'           # cannot be written) is not Supabase's fault and passes
            if i < self.tries - 1:
                self._sleep(self.backoff[min(i, len(self.backoff) - 1)])
        raise SupabaseUnreachable(f'{what}: Supabase could not be reached ({self.scrub(last)[:200]})') from None

    def _send(self, what: str, method: str, url: str, **kw: Any) -> httpx.Response:
        """One request, with the tries. 401, 402 and 403 raise SupabaseDenied at once; 5xx / 429 are tried again; any other
        answer is returned for the caller to judge."""
        def attempt() -> httpx.Response:
            response = self._http.request(method, url, **kw)
            if response.status_code in (401, 402, 403):
                raise self._problem(what, response)
            if response.status_code >= 500 or response.status_code == 429:
                raise _Transient(f'answered {response.status_code}')
            return response
        result: httpx.Response = self._retrying(what, attempt)
        return result

    def _require(self, what: str, response: httpx.Response, ok: Sequence[int] = (200, 201, 204)) -> httpx.Response:
        if response.status_code not in ok:
            raise self._problem(what, response)
        return response

    # ------------------------------------------------------------------------------------------------ Storage
    def _object_url(self, name: str) -> str:
        return f'{self.url}/storage/v1/object/{urllib.parse.quote(self.bucket, safe="")}/{urllib.parse.quote(name, safe="/")}'

    def upload(self, name: str, data: bytes) -> bool:
        """Stores `data` as the object `name`. True when it was new, False when the name was there already (a name made
        of the bytes' sha1 means the same bytes: nothing to do, and an object is never overwritten)."""
        what = f'upload of {name}'
        response = self._send(what, 'POST', self._object_url(name), content=data,
                              headers={'content-type': 'application/octet-stream', 'x-upsert': 'false'})
        if response.status_code == 409 or (response.status_code == 400 and _already_there(response.text)):
            return False
        self._require(what, response, (200, 201))
        return True

    def download(self, name: str) -> bytes:
        """An object's bytes (SupabaseNotFound when it is not there). For big objects use download_to."""
        what = f'download of {name}'
        response = self._send(what, 'GET', self._object_url(name))
        return self._require(what, response, (200,)).content

    def download_to(self, name: str, path: Path) -> int:
        """Streams an object into the file `path` (made or replaced; written from the start again on a new try) and
        returns its size. The bytes never sit in memory whole."""
        what = f'download of {name}'
        url = self._object_url(name)

        def attempt() -> int:
            size = 0
            with self._http.stream('GET', url) as response:
                if response.status_code in (401, 402, 403):
                    response.read()
                    raise self._problem(what, response)
                if response.status_code >= 500 or response.status_code == 429:
                    raise _Transient(f'answered {response.status_code}')
                if response.status_code != 200:
                    response.read()
                    raise self._problem(what, response)
                with open(path, 'wb') as f:
                    for chunk in response.iter_bytes(1 << 20):
                        f.write(chunk)
                        size += len(chunk)
            return size
        n: int = self._retrying(what, attempt)
        return n

    def list_objects(self, prefix: str = 'files') -> list[ObjectInfo]:
        """Every object under `prefix/` (one level), paged until an empty page (a short page is never taken as the end)."""
        out: list[ObjectInfo] = []
        offset = 0
        while True:
            body = {'prefix': prefix, 'limit': LIST_PAGE, 'offset': offset, 'sortBy': {'column': 'name', 'order': 'asc'}}
            what = f'list of {prefix}/'
            response = self._send(what, 'POST', f'{self.url}/storage/v1/object/list/{urllib.parse.quote(self.bucket, safe="")}',
                                  json=body)
            items = self._require(what, response, (200,)).json()
            if not isinstance(items, list):
                raise SupabaseError(f'{what}: Supabase answered something that is not a list')
            for item in items:
                if not isinstance(item, dict) or not isinstance(item.get('name'), str) or item.get('id') is None:
                    continue                                                    # a folder, or a placeholder
                meta = item.get('metadata') if isinstance(item.get('metadata'), dict) else {}
                size = meta.get('size')
                out.append(ObjectInfo(name=f'{prefix}/{item["name"]}' if prefix else item['name'],
                                      size=size if isinstance(size, int) and not isinstance(size, bool) else None,
                                      created=parse_time(item.get('created_at') or item.get('updated_at'))))
            if not items:                                   # the end is an empty page: a server may give fewer than LIST_PAGE
                return out
            offset += len(items)

    def delete_objects(self, names: Sequence[str]) -> None:
        for i in range(0, len(names), DELETE_BATCH):
            batch = list(names[i:i + DELETE_BATCH])
            what = f'delete of {len(batch)} objects'
            response = self._send(what, 'DELETE', f'{self.url}/storage/v1/object/{urllib.parse.quote(self.bucket, safe="")}',
                                  json={'prefixes': batch})
            self._require(what, response, (200, 204))

    def bucket_info(self) -> dict[str, Any] | None:
        """The bucket's record, or None when there is no such bucket."""
        what = f'reading the bucket {self.bucket}'
        response = self._send(what, 'GET', f'{self.url}/storage/v1/bucket/{urllib.parse.quote(self.bucket, safe="")}')
        if response.status_code == 404 or (response.status_code == 400 and _json_status(response.text) == 404):
            return None
        info = self._require(what, response, (200,)).json()
        return info if isinstance(info, dict) else {}

    def create_bucket(self) -> bool:
        """Makes the private bucket. True when made, False when it was there."""
        what = f'making the bucket {self.bucket}'
        response = self._send(what, 'POST', f'{self.url}/storage/v1/bucket',
                              json={'id': self.bucket, 'name': self.bucket, 'public': False})
        if response.status_code == 409 or (response.status_code == 400 and _already_there(response.text)):
            return False
        self._require(what, response, (200, 201))
        return True

    # ------------------------------------------------------------------------------------------------ the table
    def _table_url(self) -> str:
        return f'{self.url}/rest/v1/{urllib.parse.quote(self.table, safe="")}'

    def table_reachable(self) -> None:
        """One small read: SupabaseNotFound when the table is not there (the SQL was not run), else it answers."""
        what = f'reading the table {self.table}'
        response = self._send(what, 'GET', f'{self._table_url()}?select=path&limit=1')
        self._require(what, response, (200, 206))

    def read_rows(self) -> list[Row]:
        """Every row, paged with Range-Unit: items. A page is asked for ROWS_PAGE rows; the server may give fewer (its
        max rows), so the end is the first empty page (or a 416), never a short page."""
        what = f'reading the table {self.table}'
        rows: list[Row] = []
        offset = 0
        while True:
            response = self._send(what, 'GET', f'{self._table_url()}?select={",".join(ROW_COLUMNS)}&order=path.asc',
                                  headers={'Range-Unit': 'items', 'Range': f'{offset}-{offset + ROWS_PAGE - 1}',
                                           'Accept': 'application/json'})
            if response.status_code == 416:
                return rows
            items = self._require(what, response, (200, 206)).json()
            if not isinstance(items, list):
                raise SupabaseError(f'{what}: Supabase answered something that is not a list')
            if not items:
                return rows
            for item in items:
                rows.append(_row_of(item, what))
            offset += len(items)

    def upsert_rows(self, rows: Sequence[Row]) -> None:
        """Inserts or replaces rows by path: one request for up to UPSERT_BATCH rows (the design's single transaction)."""
        for i in range(0, len(rows), UPSERT_BATCH):
            batch = [r.as_json() for r in rows[i:i + UPSERT_BATCH]]
            what = f'saving {len(batch)} rows in {self.table}'
            response = self._send(what, 'POST', f'{self._table_url()}?on_conflict=path', json=batch,
                                  headers={'Prefer': 'resolution=merge-duplicates,return=minimal'})
            self._require(what, response, (200, 201, 204))

    def delete_rows(self, paths: Sequence[str]) -> None:
        """Removes the rows of `paths`, in batches whose URL stays short."""
        for batch in url_batches(paths):
            what = f'removing {len(batch)} rows from {self.table}'
            query = urllib.parse.quote(f'in.({",".join(quote_in_value(p) for p in batch)})', safe='')
            response = self._send(what, 'DELETE', f'{self._table_url()}?path={query}', headers={'Prefer': 'return=minimal'})
            self._require(what, response, (200, 204))


def url_batches(paths: Sequence[str], max_chars: int = MAX_QUERY_CHARS) -> list[list[str]]:
    """`paths` in batches whose URL-encoded `in.(...)` value is at most `max_chars` long (a path longer than that goes alone)."""
    batches: list[list[str]] = []
    current: list[str] = []
    size = 0
    for p in paths:
        item = len(urllib.parse.quote(quote_in_value(p), safe='')) + 3          # + the encoded comma
        if current and size + item > max_chars:
            batches.append(current)
            current, size = [], 0
        current.append(p)
        size += item
    if current:
        batches.append(current)
    return batches


def _row_of(item: Any, what: str) -> Row:
    if not isinstance(item, dict):
        raise SupabaseError(f'{what}: a row is not an object')
    try:
        return Row(path=str(item['path']), sha1=str(item['sha1']), size=int(item['size']), parts=int(item.get('parts') or 1),
                   updated_at=item.get('updated_at') if isinstance(item.get('updated_at'), str) else None)
    except (KeyError, TypeError, ValueError):
        raise SupabaseError(f'{what}: a row is missing a column or has a wrong one (is the table the one of '
                            f'docs/hosting/supabase-setup.sql?)') from None


def _json_status(text: str) -> int | None:
    """Storage reports some answers as HTTP 400 with `statusCode` "404" / "409" in the body."""
    body = _json_or_none(text)
    if isinstance(body, dict):
        try:
            return int(body.get('statusCode'))                              # type: ignore[arg-type]
        except (TypeError, ValueError):
            return None
    return None


def _already_there(text: str) -> bool:
    if _json_status(text) == 409:
        return True
    lowered = text.lower()
    return 'already exists' in lowered or 'duplicate' in lowered
