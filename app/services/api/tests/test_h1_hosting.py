"""Putting the staff app online, the server's part (step H1, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, record
docs/contract-issues/H1.md): the shared staff password (auth.py, routes/session.py), the sign-in guard, a version's client link
(routes/share.py, versions/<n>/share.json) and the upload part size as a setting.

Sign-in is ON in most tests: the settings of `ON` (a PBKDF2 hash with 1,000 iterations, a 40-character secret, the cookie
without Secure because the TestClient speaks http). The first group shows that with no hash set the API is what it was.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import io
import logging
import re
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import BASE_URL, make_client, read_json
from walkthrough_api import auth as auth_mod
from walkthrough_api.auth import (BLOCK_SECONDS, COOKIE_NAME, SESSION_SECONDS, AuthGuard, hash_password, is_open, parse_hash,
                                  verify_password)
from walkthrough_api.bodyguard import BodyGuard, limit_for
from walkthrough_api.main import create_app
from walkthrough_api.settings import PART_BYTES, ConfigError, Settings
from walkthrough_api.store.base import ShareRecord
from walkthrough_api.store.local import KEPT_ON_REBUILD, LocalStore

MIB = 1024 * 1024
PASSWORD = 'correct horse battery staple'
SALT = bytes(range(16))
HASH = hash_password(PASSWORD, 1000, SALT)
OTHER_HASH = hash_password('another shared password', 1000, SALT)
SECRET = 'S' * 40
ON = {'staff_password_hash': HASH, 'session_secret': SECRET, 'cookie_secure': False}
API = '/api/projects'
V2 = f'{API}/bank-sampeng/versions/2'
HEIGHTS = f'{V2}/furniture-heights'
T0 = 1_800_000_000.0                                         # a fixed "now" for the tests that move the clock


def err(r, status: int, code: str) -> dict:
    assert r.status_code == status, (r.status_code, r.text[:300])
    body = r.json()
    assert set(body) == {'error'} and body['error']['code'] == code and body['error']['message'], body
    return body['error']


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def sign_in(c: TestClient, password: str = PASSWORD, xff: str | None = None):
    return c.post('/api/session', json={'password': password}, headers={'x-forwarded-for': xff} if xff else {})


def token_of(r) -> str:
    m = re.fullmatch(rf'{COOKIE_NAME}=([^;]+); .*', r.headers['set-cookie'])
    assert m, r.headers['set-cookie']
    return m.group(1)


def cookie(token: str) -> dict[str, str]:
    return {'cookie': f'{COOKIE_NAME}={token}'}


def anon(c: TestClient) -> TestClient:
    """Another browser on the same app: no cookie."""
    return TestClient(c.app, base_url=BASE_URL)


def clock(c: TestClient, now: float):
    """Fixes the app's clock (tokens and the throttle both read it); returns the cell to move it."""
    cell = [now]
    c.app.state.auth.clock = lambda: cell[0]
    return cell


@pytest.fixture
def on(data_copy: Path, template_file: Path):
    with make_client(data_copy, template_file, **ON) as c:
        yield c


@pytest.fixture
def signed(on: TestClient) -> TestClient:
    assert sign_in(on).status_code == 204
    return on


# ====================================================================================================== sign-in off
def test_with_no_hash_set_sign_in_is_off_and_nothing_changes(client: TestClient, data_copy: Path) -> None:
    assert client.app.state.auth.enabled is False
    assert not any(m.cls is AuthGuard for m in client.app.user_middleware)               # the stack is what it was
    assert [m.cls.__name__ for m in client.app.user_middleware] == ['TrustedHostMiddleware', 'BaseHTTPMiddleware',
                                                                    'CORSMiddleware', 'BodyGuard']
    assert client.get('/api/health').json() == {'status': 'ok', 'apiVersion': '0.1.0', 'projects': 4}
    assert len(client.get(API).json()['projects']) == 4
    assert client.get(f'{V2}/model').status_code == 200
    assert client.get(f'{V2}/downloads/max-script').status_code == 200
    assert client.get(f'{V2}/downloads/offline-html').status_code == 200
    assert client.put(HEIGHTS, json={'heights': {'table': 600}}).json()['revision'] == 1
    assert client.get('/api/library').status_code != 401                                 # a route of the FV scaffold, as before
    assert 'set-cookie' not in client.get(API).headers
    assert client.post('/api/uploads', json={'projectId': 'bank-sampeng', 'fileName': 'a.dxf', 'bytes': 9}).json()['partBytes'] == PART_BYTES
    assert client.delete(f'{API}/hotel-lobby').status_code == 204                      # a delete, no cookie


def test_the_session_routes_with_sign_in_off(client: TestClient) -> None:
    assert client.get('/api/session').json() == {'signInRequired': False, 'signedIn': True}
    r = client.post('/api/session', json={'password': 'anything'})
    assert r.status_code == 204 and 'set-cookie' not in r.headers and r.content == b''
    r = client.delete('/api/session')
    assert r.status_code == 204 and 'set-cookie' not in r.headers
    assert client.post('/api/session', json={}).status_code == 422                       # a body is still checked


def test_the_client_links_work_without_a_cookie_when_sign_in_is_off(client: TestClient) -> None:
    assert client.get(f'{V2}/share').json() == {'on': False}
    code = client.put(f'{V2}/share').json()['code']
    assert client.get(f'/api/share/{code}').content == client.get(f'{V2}/downloads/offline-html').content
    assert client.delete(f'{V2}/share').json() == {'on': False}
    err(client.get(f'/api/share/{code}'), 404, 'share_not_found')


# ====================================================================================================== settings
def test_the_settings_names_and_what_they_give(data_copy: Path, template_file: Path) -> None:
    s = Settings.from_env({})
    assert (s.sign_in_on, s.staff_password_hash, s.session_secret, s.cookie_secure, s.upload_part_bytes) == \
           (False, None, None, True, 8 * MIB)
    s = Settings.from_env({'WALKTHROUGH_STAFF_PASSWORD_HASH': f'  {HASH}\n', 'WALKTHROUGH_SESSION_SECRET': SECRET,
                           'WALKTHROUGH_COOKIE_SECURE': '0', 'WALKTHROUGH_UPLOAD_PART_BYTES': str(4 * MIB)})
    assert (s.sign_in_on, s.staff_password_hash, s.session_secret, s.cookie_secure, s.upload_part_bytes) == \
           (True, HASH, SECRET, False, 4 * MIB)
    assert Settings.from_env({'WALKTHROUGH_COOKIE_SECURE': '1', 'WALKTHROUGH_UPLOAD_PART_BYTES': ''}).cookie_secure is True
    assert HASH not in repr(s) and SECRET not in repr(s)                                       # never in a log line
    # an empty hash is no hash: sign-in off, and no secret is needed
    assert Settings.from_env({'WALKTHROUGH_STAFF_PASSWORD_HASH': '  '}).sign_in_on is False
    assert Settings.from_env({'WALKTHROUGH_SESSION_SECRET': 'short'}).sign_in_on is False


def test_the_api_refuses_to_start_with_a_setting_it_cannot_use() -> None:
    base = {'WALKTHROUGH_STAFF_PASSWORD_HASH': HASH}
    with pytest.raises(ConfigError, match='WALKTHROUGH_SESSION_SECRET must be at least 32 characters'):
        Settings.from_env(base)
    with pytest.raises(ConfigError, match='WALKTHROUGH_SESSION_SECRET'):
        Settings.from_env({**base, 'WALKTHROUGH_SESSION_SECRET': 'x' * 31})
    assert Settings.from_env({**base, 'WALKTHROUGH_SESSION_SECRET': 'x' * 32}).sign_in_on is True
    secret = {'WALKTHROUGH_SESSION_SECRET': SECRET}
    for bad in ('letmein', 'pbkdf2_sha1$1000$AAECAwQFBgcICQoLDA0ODw$' + HASH.split('$')[3], 'pbkdf2_sha256$0$a$b',
                'pbkdf2_sha256$x$AAECAwQFBgcICQoLDA0ODw$' + HASH.split('$')[3], HASH + '$more',
                'pbkdf2_sha256$1000$AAECAwQFBgcICQoLDA0ODw=$' + HASH.split('$')[3],         # padding is not allowed
                'pbkdf2_sha256$1000$AAEC$' + HASH.split('$')[3],                             # a 3-byte salt
                'pbkdf2_sha256$1000$AAECAwQFBgcICQoLDA0ODw$AAECAwQFBgcICQoLDA0ODw',         # a 16-byte hash
                'pbkdf2_sha256$99999999$AAECAwQFBgcICQoLDA0ODw$' + HASH.split('$')[3]):
        with pytest.raises(ConfigError, match='WALKTHROUGH_STAFF_PASSWORD_HASH is not a usable hash'):
            Settings.from_env({'WALKTHROUGH_STAFF_PASSWORD_HASH': bad, **secret})
    for value in ('yes', '2', 'true'):
        with pytest.raises(ConfigError, match='WALKTHROUGH_COOKIE_SECURE must be 1 or 0'):
            Settings.from_env({'WALKTHROUGH_COOKIE_SECURE': value})
    for value in (str(MIB - 1), str(8 * MIB + 1), '0', '-4', 'four', '4.5', '4MiB'):
        with pytest.raises(ConfigError, match='WALKTHROUGH_UPLOAD_PART_BYTES'):
            Settings.from_env({'WALKTHROUGH_UPLOAD_PART_BYTES': value})
    assert Settings.from_env({'WALKTHROUGH_UPLOAD_PART_BYTES': str(MIB)}).upload_part_bytes == MIB
    assert Settings.from_env({'WALKTHROUGH_UPLOAD_PART_BYTES': str(8 * MIB)}).upload_part_bytes == 8 * MIB
    # a Settings built directly is checked the same way
    with pytest.raises(ConfigError):
        Settings(data_dir=Path('.'), offline_template=Path('.'), cors_origins=(), staff_password_hash=HASH)
    with pytest.raises(ConfigError):
        Settings(data_dir=Path('.'), offline_template=Path('.'), cors_origins=(), upload_part_bytes=9 * MIB)


# ====================================================================================================== the hash
def test_the_hash_format_is_the_one_the_hosting_script_must_make() -> None:
    expected = 'pbkdf2_sha256$1000$' + b64(SALT) + '$' + b64(hashlib.pbkdf2_hmac('sha256', PASSWORD.encode('utf-8'), SALT, 1000))
    assert HASH == expected == 'pbkdf2_sha256$1000$AAECAwQFBgcICQoLDA0ODw$ppsXnjrdPB4KryJ6DrOqKqhkWrhv7PbKAMF1Eml8cZ4'
    p = parse_hash(HASH)
    assert (p.iterations, p.salt, len(p.digest)) == (1000, SALT, 32)
    assert verify_password(PASSWORD, p) and not verify_password(PASSWORD + ' ', p) and not verify_password('', p)
    assert not verify_password('\ud800', p)                                                      # a lone surrogate: wrong, no crash
    thai = 'p\u00e4ssw\u00f6rd \u0e44\u0e17\u0e22'
    assert hash_password(thai, 1000, SALT) == 'pbkdf2_sha256$1000$AAECAwQFBgcICQoLDA0ODw$jAOrb4lSD0aj5J80-sMFYYcSAZ3dlSvQ65Vg7dgfHW4'
    assert verify_password(thai, parse_hash(hash_password(thai, 1000)))
    fresh = hash_password('x')
    assert fresh.startswith('pbkdf2_sha256$600000$') and fresh != hash_password('x')            # a random salt each time


def test_the_command_line_makes_a_hash(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr('sys.stdin', io.StringIO('a long enough shared password\n'))
    assert auth_mod.main(['hash', '--stdin', '--iterations', '1000']) == 0
    out = capsys.readouterr()
    line = out.out.strip()
    assert out.out == line + '\n' and out.err == '' and verify_password('a long enough shared password', parse_hash(line))
    monkeypatch.setattr('sys.stdin', io.StringIO('short\n'))
    assert auth_mod.main(['hash', '--stdin', '--iterations', '1000']) == 0
    assert 'warning' in capsys.readouterr().err
    monkeypatch.setattr('sys.stdin', io.StringIO('\n'))
    assert auth_mod.main(['hash', '--stdin']) == 1


# ====================================================================================================== the guard
PROTECTED = [('GET', API), ('GET', f'{V2}/model'), ('GET', f'{V2}/downloads/offline-html'), ('PUT', HEIGHTS),
             ('POST', '/api/uploads'), ('PUT', '/api/uploads/u' + '0' * 24 + '/parts/1'), ('GET', '/api/library'),
             ('DELETE', f'{API}/hotel-lobby'), ('GET', f'{V2}/share'), ('PUT', f'{V2}/share'), ('DELETE', f'{V2}/share'),
             ('POST', API), ('GET', '/openapi.json'), ('GET', '/docs'), ('GET', '/nowhere'),
             ('GET', '/api/session/'), ('GET', '/api/share'), ('GET', '/api/share/'), ('GET', '/api/share/a/b'),
             ('GET', '/api/health/'), ('POST', '/api/health'), ('PUT', '/api/session'), ('POST', '/api/share/abc'),
             ('DELETE', '/api/share/abc'), ('GET', '/api/session/x')]


def test_without_the_cookie_every_other_route_answers_401(on: TestClient, data_copy: Path) -> None:
    for method, url in PROTECTED:
        e = err(on.request(method, url, json={} if method in ('POST', 'PUT') else None), 401, 'signin_required')
        assert 'sign in' in e['message'] and e['details'] is None, (method, url)
    assert on.get(API).headers['cache-control'] == 'no-store'
    # nothing was done behind the 401: the heights were not saved, the project still stands, no link was made
    assert (data_copy / 'projects' / 'hotel-lobby').is_dir()
    assert not (data_copy / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'share.json').exists()
    assert not (data_copy / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'overrides.json').exists()


def test_the_open_requests_are_these_and_no_others() -> None:
    open_ = [('GET', '/api/session'), ('POST', '/api/session'), ('DELETE', '/api/session'), ('GET', '/api/health'),
             ('GET', '/api/share/' + 'a' * 32), ('GET', '/api/share/anything')]
    assert all(is_open(m, p) for m, p in open_)
    shut = [('PUT', '/api/session'), ('PATCH', '/api/session'), ('HEAD', '/api/session'), ('GET', '/api/session/'),
            ('POST', '/api/health'), ('GET', '/api/health/'), ('PUT', '/api/share/' + 'a' * 32), ('POST', '/api/share/x'),
            ('DELETE', '/api/share/x'), ('GET', '/api/share/'), ('GET', '/api/share/a/b'), ('GET', '/api/share'),
            ('GET', '/api/projects'), ('GET', '/api/sessions'), ('GET', '/api/session.json'), ('GET', '/openapi.json'),
            ('GET', '/s/' + 'a' * 32), ('GET', '/api/projects/x/versions/1/share')]
    assert not any(is_open(m, p) for m, p in shut)


def test_health_the_public_page_and_the_session_routes_need_no_cookie(on: TestClient) -> None:
    assert on.get('/api/health').json() == {'status': 'ok', 'apiVersion': '0.1.0', 'projects': 4}
    err(on.get('/api/share/' + 'A' * 32), 404, 'share_not_found')                              # not 401: the route answered
    assert on.get('/api/session').json() == {'signInRequired': True, 'signedIn': False}
    assert on.delete('/api/session').status_code == 204
    err(sign_in(on, 'wrong'), 401, 'wrong_password')                                          # a 401 of the route, not the guard


def test_options_passes_through_as_before(on: TestClient) -> None:
    pre = on.options(HEIGHTS, headers={'Origin': 'http://127.0.0.1:5710', 'Access-Control-Request-Method': 'PUT',
                                       'Access-Control-Request-Headers': 'content-type'})
    assert pre.status_code == 200 and pre.headers['access-control-allow-origin'] == 'http://127.0.0.1:5710'
    assert on.options(API).status_code == 405                                                  # a bare OPTIONS: the router's answer
    r = on.get(API, headers={'Origin': 'http://127.0.0.1:5710'})                              # the 401 carries the CORS header
    assert r.status_code == 401 and r.headers['access-control-allow-origin'] == 'http://127.0.0.1:5710'
    assert r.headers['x-content-type-options'] == 'nosniff'
    assert 'access-control-allow-origin' not in on.get(API, headers={'Origin': 'http://evil.example'}).headers


def test_the_guard_stands_outside_the_body_guard(on: TestClient) -> None:
    names = [m.cls for m in on.app.user_middleware]
    assert names.index(AuthGuard) == names.index(BodyGuard) - 1                               # just outside it, inside CORS
    # a part of 9 MiB for a caller not signed in: 401, not 413 (its body is never looked at)
    r = on.put('/api/uploads/u' + '0' * 24 + '/parts/1', content=b'x', headers={'content-length': str(9 * MIB)})
    err(r, 401, 'signin_required')
    assert r.headers['connection'] == 'close'


# ====================================================================================================== sign-in and the cookie
def test_a_wrong_password_is_401_and_sets_nothing(on: TestClient) -> None:
    for pw in ('wrong', '', PASSWORD.upper(), PASSWORD + '\n', 'x' * 1000):
        r = sign_in(on, pw)
        err(r, 401, 'wrong_password')
        assert 'set-cookie' not in r.headers
    assert on.post('/api/session', json={'password': 'x' * 1001}).status_code == 422          # too long: not even looked at
    assert on.post('/api/session', json={}).status_code == 422 and on.post('/api/session', content=b'').status_code == 422
    assert on.get(API).status_code == 401


def test_the_right_password_sets_the_cookie_with_its_flags(on: TestClient) -> None:
    r = sign_in(on)
    assert r.status_code == 204 and r.content == b''
    header = r.headers['set-cookie']
    token = token_of(r)
    assert header == f'wt_session={token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=43200'
    # v1.<issued unix>.<16 random bytes, base64url>.<hmac>, the hmac over the first three parts with secret + hash as the key
    v, issued, rnd, mac = token.split('.')
    assert v == 'v1' and re.fullmatch(r'[0-9]{10}', issued) and abs(int(issued) - on.app.state.auth.clock()) < 30
    assert re.fullmatch(r'[A-Za-z0-9_-]{22}', rnd) and re.fullmatch(r'[A-Za-z0-9_-]{43}', mac)
    key = (SECRET + HASH).encode('utf-8')
    assert mac == b64(hmac.new(key, f'{v}.{issued}.{rnd}'.encode('ascii'), hashlib.sha256).digest())
    assert sign_in(on).headers['set-cookie'] != header                                         # a new random part each time
    assert on.get(API).status_code == 200                                                      # the browser's jar sends it back


def test_the_cookie_carries_secure_unless_the_setting_says_not(data_copy: Path, template_file: Path) -> None:
    with make_client(data_copy, template_file, **{**ON, 'cookie_secure': True}) as c:
        r = sign_in(c)
        assert r.headers['set-cookie'] == f'wt_session={token_of(r)}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=43200; Secure'
        assert c.delete('/api/session').headers['set-cookie'] == \
               'wt_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure'
        assert c.get(API, headers=cookie(token_of(r))).status_code == 200                     # the server takes the cookie either way


def test_with_the_cookie_the_routes_answer(signed: TestClient, data_copy: Path) -> None:
    assert signed.get('/api/session').json() == {'signInRequired': True, 'signedIn': True}
    assert len(signed.get(API).json()['projects']) == 4
    assert signed.get(f'{V2}/downloads/max-script').status_code == 200
    assert signed.put(HEIGHTS, json={'heights': {'table': 600}}).json()['revision'] == 1
    assert signed.get('/api/library').status_code != 401                                      # through the guard to the route
    # the cookie's Path is /api: a browser never sends it to /docs or /openapi.json, which stay shut while sign-in is on
    assert signed.get('/openapi.json').status_code == 401 and signed.get('/docs').status_code == 401
    assert signed.delete('/api/projects/hotel-lobby').status_code == 204
    assert not (data_copy / 'projects' / 'hotel-lobby').exists()


def test_the_cookie_among_other_cookies(on: TestClient) -> None:
    token = token_of(sign_in(on))
    other = anon(on)
    for header in (f'a=1; wt_session={token}; b=2', f'wt_session={token};', f' wt_session={token} ', f'x=y;wt_session={token}'):
        assert other.get(API, headers={'cookie': header}).status_code == 200, header
    for header in (f'wt_session2={token}', f'WT_SESSION={token}', f'x_wt_session={token}', f'wt_session', f'{token}',
                   f'wt_session="{token}"', f'wt_session=;wt_session2={token}'):
        assert other.get(API, headers={'cookie': header}).status_code == 401, header
    assert other.get('/api/session', headers={'cookie': f'wt_session=junk; wt_session={token}'}).json()['signedIn'] is True


def test_a_token_that_was_changed_is_refused(on: TestClient, data_copy: Path, template_file: Path) -> None:
    token = token_of(sign_in(on))
    v, issued, rnd, mac = token.split('.')

    def flip(s: str) -> str:
        return s[:-1] + ('A' if s[-1] != 'A' else 'B')

    later = str(int(issued) + 1)
    bad = [flip(token), f'{v}.{issued}.{flip(rnd)}.{mac}', f'{v}.{later}.{rnd}.{mac}', f'v2.{issued}.{rnd}.{mac}',
           f'{v}.{issued}.{rnd}', f'{token}.x', f'{v}.{issued}.{rnd}.', f'{v}..{rnd}.{mac}', f'{v}.{issued}.{rnd}.{mac[:-1]}',
           f'{v}.{issued}.{rnd}.{mac}A', '', 'junk', '....', f'{v}.{issued}.{rnd}.{mac}\u00e9', f'{v}.\u0661{issued[1:]}.{rnd}.{mac}']
    for t in bad:
        header = {'cookie': f'{COOKIE_NAME}={t}'.encode('utf-8')}                                # raw bytes: some are not ASCII
        assert anon(on).get(API, headers=header).status_code == 401, t
        assert anon(on).get('/api/session', headers=header).json()['signedIn'] is False, t
    assert anon(on).get(API, headers=cookie(token)).status_code == 200                           # the original still works
    # a token signed by the secret alone (not secret + hash), and one from the same secret with another password's hash
    body = f'{v}.{issued}.{rnd}'
    assert anon(on).get(API, headers=cookie(f'{body}.{b64(hmac.new(SECRET.encode(), body.encode(), hashlib.sha256).digest())}')) \
        .status_code == 401
    with make_client(data_copy, template_file, **{**ON, 'staff_password_hash': OTHER_HASH}) as changed:
        assert changed.get(API, headers=cookie(token)).status_code == 401                        # the password changed: all end
        other = token_of(sign_in(changed, 'another shared password'))
        assert changed.get(API, headers=cookie(other)).status_code == 200
        assert anon(on).get(API, headers=cookie(other)).status_code == 401                       # and not the other way round
    with make_client(data_copy, template_file, **{**ON, 'session_secret': 'T' * 40}) as rekeyed:
        assert rekeyed.get(API, headers=cookie(token)).status_code == 401                        # a new secret ends them too


def test_a_session_lasts_12_hours_from_its_issue(on: TestClient) -> None:
    now = clock(on, T0)
    token = token_of(sign_in(on))
    assert token.split('.')[1] == str(int(T0))
    for age, ok in ((0, True), (3600, True), (SESSION_SECONDS - 1, True), (SESSION_SECONDS, False), (SESSION_SECONDS + 1, False),
                    (3 * SESSION_SECONDS, False)):
        now[0] = T0 + age
        assert anon(on).get(API, headers=cookie(token)).status_code == (200 if ok else 401), age
        assert anon(on).get('/api/session', headers=cookie(token)).json()['signedIn'] is ok, age
    now[0] = T0 + SESSION_SECONDS + 5                                                         # a new sign-in starts a new 12 hours
    fresh = token_of(sign_in(on))
    now[0] += SESSION_SECONDS - 1
    assert anon(on).get(API, headers=cookie(fresh)).status_code == 200


def test_a_token_from_the_future_is_refused_beyond_a_small_skew(on: TestClient) -> None:
    now = clock(on, T0 + 1000)
    token = token_of(sign_in(on))
    now[0] = T0 + 800                                                                         # the clock was set back 200 s
    assert anon(on).get(API, headers=cookie(token)).status_code == 200
    now[0] = T0 + 600                                                                         # 400 s: more than the 300 s of skew
    assert anon(on).get(API, headers=cookie(token)).status_code == 401


def test_sign_out_clears_the_cookie(on: TestClient) -> None:
    token = token_of(sign_in(on))
    assert on.get(API).status_code == 200
    r = on.delete('/api/session')
    assert r.status_code == 204 and r.content == b''
    assert r.headers['set-cookie'] == 'wt_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
    assert on.get(API).status_code == 401                                                     # the browser dropped it
    assert on.get('/api/session').json() == {'signInRequired': True, 'signedIn': False}
    assert anon(on).delete('/api/session').status_code == 204                                 # signed in or not
    # the session is a signed stamp, not a record on the server: signing out clears the browser's cookie only
    assert anon(on).get(API, headers=cookie(token)).status_code == 200


def test_the_password_is_never_logged(on: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.DEBUG):
        err(sign_in(on, 'hunter2-the-wrong-one', xff='203.0.113.9'), 401, 'wrong_password')
        sign_in(on)
    assert 'hunter2-the-wrong-one' not in caplog.text and PASSWORD not in caplog.text
    assert '203.0.113.9' in caplog.text and 'wrong staff password' in caplog.text


# ====================================================================================================== the throttle
def test_five_wrong_passwords_block_that_client_for_ten_minutes(on: TestClient) -> None:
    now = clock(on, T0)
    for i in range(5):
        err(sign_in(on, f'wrong {i}', xff='203.0.113.7'), 401, 'wrong_password')              # the 5th is still a wrong password
    e = err(sign_in(on, xff='203.0.113.7'), 429, 'too_many_tries')                              # now blocked, the right one too
    assert e['details'] == {'retryAfterSeconds': BLOCK_SECONDS} and 'minute' in e['message']
    err(sign_in(on, 'wrong', xff='203.0.113.7'), 429, 'too_many_tries')
    assert 'set-cookie' not in sign_in(on, xff='203.0.113.7').headers
    assert sign_in(on, xff='203.0.113.8').status_code == 204                                      # another place is not blocked
    assert on.get(API).status_code == 200
    now[0] = T0 + BLOCK_SECONDS - 1
    e = err(sign_in(on, xff='203.0.113.7'), 429, 'too_many_tries')
    assert e['details'] == {'retryAfterSeconds': 1}
    now[0] = T0 + BLOCK_SECONDS + 1
    assert sign_in(on, xff='203.0.113.7').status_code == 204                                      # the ten minutes are over
    for i in range(4):                                                                            # and its count started again
        err(sign_in(on, 'wrong', xff='203.0.113.7'), 401, 'wrong_password')
    assert sign_in(on, xff='203.0.113.7').status_code == 204


def test_wrong_passwords_older_than_ten_minutes_do_not_count(on: TestClient) -> None:
    now = clock(on, T0)
    for _ in range(4):
        err(sign_in(on, 'wrong', xff='198.51.100.1'), 401, 'wrong_password')
    now[0] = T0 + 601
    for _ in range(4):
        err(sign_in(on, 'wrong', xff='198.51.100.1'), 401, 'wrong_password')                   # four again, not eight
    err(sign_in(on, 'wrong', xff='198.51.100.1'), 401, 'wrong_password')                       # the fifth of this window
    err(sign_in(on, xff='198.51.100.1'), 429, 'too_many_tries')


def test_thirty_wrong_passwords_in_all_block_everyone(on: TestClient) -> None:
    now = clock(on, T0)
    for i in range(30):                                                                           # 30 places, one try each
        err(sign_in(on, 'wrong', xff=f'192.0.2.{i + 1}'), 401, 'wrong_password')
    e = err(sign_in(on, xff='192.0.2.200'), 429, 'too_many_tries')                              # a new place, the right password
    assert e['details'] == {'retryAfterSeconds': BLOCK_SECONDS}
    err(sign_in(on, xff='192.0.2.201'), 429, 'too_many_tries')
    err(sign_in(on), 429, 'too_many_tries')                                                      # and with no forwarding header
    assert on.get('/api/session').json()['signInRequired'] is True                              # the other routes still answer
    now[0] = T0 + BLOCK_SECONDS + 1
    assert sign_in(on, xff='192.0.2.200').status_code == 204


def test_twenty_nine_wrong_passwords_block_nobody(on: TestClient) -> None:
    clock(on, T0)
    for i in range(29):
        err(sign_in(on, 'wrong', xff=f'192.0.2.{i + 1}'), 401, 'wrong_password')
    assert sign_in(on, xff='192.0.2.150').status_code == 204


def test_the_client_is_the_first_forwarded_address_else_the_socket_peer(on: TestClient) -> None:
    clock(on, T0)
    for _ in range(5):                                                                            # the first value counts, not the rest
        err(sign_in(on, 'wrong', xff='203.0.113.50, 10.0.0.1, 10.0.0.2'), 401, 'wrong_password')
    err(sign_in(on, xff='203.0.113.50'), 429, 'too_many_tries')
    err(sign_in(on, xff=' 203.0.113.50 , 1.1.1.1'), 429, 'too_many_tries')
    assert sign_in(on, xff='10.0.0.1, 203.0.113.50').status_code == 204
    # IPv6 is read as an address, in one spelling
    for _ in range(5):
        err(sign_in(on, 'wrong', xff='2001:db8::1'), 401, 'wrong_password')
    err(sign_in(on, xff='2001:0db8:0000:0000:0000:0000:0000:0001'), 429, 'too_many_tries')
    # no header, or one that is not an address: the socket peer ('testclient' here) is the client, all five counted together
    for xff in (None, 'not-an-address', '999.1.1.1', 'a' * 500, ''):
        err(sign_in(on, 'wrong', xff=xff), 401, 'wrong_password')
    err(sign_in(on), 429, 'too_many_tries')
    assert anon(on).get('/api/session').json() == {'signInRequired': True, 'signedIn': False}


def test_a_blocked_sign_in_does_not_check_the_password(on: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    clock(on, T0)
    for _ in range(5):
        err(sign_in(on, 'wrong', xff='203.0.113.9'), 401, 'wrong_password')
    calls: list[str] = []
    real = auth_mod.verify_password
    monkeypatch.setattr(auth_mod, 'verify_password', lambda pw, p: calls.append(pw) or real(pw, p))
    err(sign_in(on, xff='203.0.113.9'), 429, 'too_many_tries')
    assert calls == []
    assert sign_in(on, xff='203.0.113.10').status_code == 204 and calls == [PASSWORD]


# ====================================================================================================== client links
def share_on(c: TestClient, url: str = V2) -> str:
    r = c.put(f'{url}/share')
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {'on', 'code'} and body['on'] is True and re.fullmatch(r'[A-Za-z0-9_-]{32}', body['code'])
    return body['code']


def test_a_link_is_switched_on_read_and_off(signed: TestClient, data_copy: Path) -> None:
    share_file = data_copy / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'share.json'
    r = signed.get(f'{V2}/share')
    assert r.status_code == 200 and r.json() == {'on': False} and 'code' not in r.text
    code = share_on(signed)
    assert signed.get(f'{V2}/share').json() == {'on': True, 'code': code}
    assert share_on(signed) == code                                                              # a second PUT changes nothing
    saved = read_json(share_file)
    assert set(saved) == {'code', 'createdAt'} and saved['code'] == code
    assert re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', saved['createdAt'])
    off = signed.delete(f'{V2}/share')
    assert off.status_code == 200 and off.json() == {'on': False}
    assert not share_file.exists() and signed.get(f'{V2}/share').json() == {'on': False}
    assert signed.delete(f'{V2}/share').json() == {'on': False}                                  # off already: nothing to do
    again = share_on(signed)
    assert again != code                                                                         # a new PUT gives a new code
    err(anon(signed).get(f'/api/share/{code}'), 404, 'share_not_found')                          # the old address stays dead
    assert anon(signed).get(f'/api/share/{again}').status_code == 200


def test_each_version_has_its_own_link(signed: TestClient) -> None:
    c1, c2 = share_on(signed, f'{API}/bank-sampeng/versions/1'), share_on(signed)
    assert c1 != c2
    pub = anon(signed)
    assert pub.get(f'/api/share/{c1}').content == signed.get(f'{API}/bank-sampeng/versions/1/downloads/offline-html').content
    assert pub.get(f'/api/share/{c2}').content == signed.get(f'{V2}/downloads/offline-html').content
    assert pub.get(f'/api/share/{c1}').content != pub.get(f'/api/share/{c2}').content
    signed.delete(f'{V2}/share')
    assert pub.get(f'/api/share/{c1}').status_code == 200 and pub.get(f'/api/share/{c2}').status_code == 404
    assert signed.get(f'{API}/bank-sampeng/versions/1/share').json() == {'on': True, 'code': c1}


def test_the_public_page_needs_no_cookie_and_is_the_offline_page(signed: TestClient) -> None:
    assert signed.put(HEIGHTS, json={'heights': {'table': 640}}).status_code == 200            # saved heights are in the page
    code = share_on(signed)
    public = anon(signed).get(f'/api/share/{code}')                                              # no cookie at all
    assert public.status_code == 200
    download = signed.get(f'{V2}/downloads/offline-html')
    assert public.content == download.content and b'"heights": {\n    "table": 640\n  }' in public.content
    h = public.headers
    assert h['content-type'] == 'text/html; charset=utf-8'
    assert h['x-robots-tag'] == 'noindex' and h['referrer-policy'] == 'no-referrer'
    assert h['cache-control'] == 'no-store' and h['x-content-type-options'] == 'nosniff'   # 11 Dec: was private, max-age=300
    assert 'content-disposition' not in h and 'content-security-policy' not in h and 'set-cookie' not in h   # opened, not saved
    assert download.headers['content-disposition'].startswith('attachment;')                    # (the download is unchanged)
    # a wrong or stale cookie changes nothing for the public page
    assert anon(signed).get(f'/api/share/{code}', headers={'cookie': 'wt_session=junk'}).content == download.content
    # edits made after the link was given show: the page is the version as it is saved now
    assert signed.put(HEIGHTS, json={'heights': {'table': 650}}).status_code == 200
    assert b'"table": 650' in anon(signed).get(f'/api/share/{code}').content


def test_an_unknown_or_switched_off_code_is_one_404(signed: TestClient) -> None:
    code = share_on(signed)
    signed.delete(f'{V2}/share')
    pub = anon(signed)
    switched_off = err(pub.get(f'/api/share/{code}'), 404, 'share_not_found')
    other = err(pub.get(f'/api/share/{"Z" * 32}'), 404, 'share_not_found')
    assert switched_off == other
    for odd in ('x', 'a' * 31, 'a' * 33, 'a' * 200, 'a b', 'a%00b', 'a.b', 'a' * 31 + '=', code[:-1], code + 'A'):
        r = pub.get(f'/api/share/{odd}')
        assert r.status_code == 404 and r.json() == {'error': other}, odd


def test_the_staff_side_of_a_link_needs_the_cookie_and_the_version(on: TestClient) -> None:
    for method in ('GET', 'PUT', 'DELETE'):
        err(on.request(method, f'{V2}/share'), 401, 'signin_required')
    sign_in(on)
    for method in ('GET', 'PUT', 'DELETE'):
        err(on.request(method, f'{API}/bank-sampeng/versions/9/share'), 404, 'version_not_found')
        err(on.request(method, f'{API}/no-such-project/versions/1/share'), 404, 'project_not_found')
        assert on.request(method, f'{API}/Not_A_Slug/versions/1/share').status_code == 422
        assert on.request(method, f'{API}/bank-sampeng/versions/0/share').status_code == 422


def test_a_stale_or_missing_template_is_refused_for_a_client_as_for_the_download(data_copy: Path, tmp_path: Path) -> None:
    stale = tmp_path / 'stale.html'
    stale.write_bytes(b'<html><meta name="model-data" content="__WTV_STAMP__"><script>var furnitureKinds;</script>'
                      b'<i id="wtv-data">__WTV_DATA__</i></html>')                              # a viewer without box editing
    for template, code in ((stale, 'offline_template_invalid'), (tmp_path / 'missing.html', 'offline_template_missing')):
        with make_client(data_copy, template, **ON) as c:
            sign_in(c)
            link = share_on(c)
            asked = err(c.get(f'{V2}/downloads/offline-html'), 503, code)
            assert err(anon(c).get(f'/api/share/{link}'), 503, code) == asked
            assert anon(c).get(f'/api/share/{link}').headers.get('x-robots-tag') is None        # no page, no page headers


def test_a_link_dies_with_its_version_and_its_project(signed: TestClient) -> None:
    v1 = share_on(signed, f'{API}/bank-sampeng/versions/1')
    hotel = share_on(signed, f'{API}/hotel-lobby/versions/1')
    pub = anon(signed)
    assert pub.get(f'/api/share/{v1}').status_code == 200 and pub.get(f'/api/share/{hotel}').status_code == 200
    assert signed.delete(f'{API}/bank-sampeng/versions/1').status_code == 204
    err(pub.get(f'/api/share/{v1}'), 404, 'share_not_found')
    assert signed.delete(f'{API}/hotel-lobby').status_code == 204
    err(pub.get(f'/api/share/{hotel}'), 404, 'share_not_found')


def test_the_store_keeps_links_through_a_rebuilt_folder_and_ignores_a_broken_file(data_copy: Path) -> None:
    store = LocalStore(data_copy)
    assert 'share.json' in KEPT_ON_REBUILD and KEPT_ON_REBUILD[:2] == ('overrides.json', 'project-data.json')
    code = 'k' * 32
    link = store.put_share('bank-sampeng', 2, ShareRecord(code=code, created_at='2026-12-10T00:00:00Z'))
    assert store.read_share('bank-sampeng', 2) == link and store.find_share(code) == ('bank-sampeng', 2)
    assert store.put_share('bank-sampeng', 2, ShareRecord(code='m' * 32, created_at='2026-12-10T01:00:00Z')) == link
    assert store.find_share('m' * 32) is None and store.find_share('k' * 31) is None and store.find_share('') is None
    # the seed's folder swap (commit_version) keeps the link
    vdir = store.version_dir('bank-sampeng', 2)
    staging = store.new_version_staging('bank-sampeng')
    for f in vdir.iterdir():
        if f.name != 'share.json':
            (shutil.copytree if f.is_dir() else shutil.copy2)(f, staging / f.name)
    store.commit_version('bank-sampeng', 2, staging, keep=KEPT_ON_REBUILD)
    assert read_json(vdir / 'share.json')['code'] == code and store.find_share(code) == ('bank-sampeng', 2)
    # a broken file is no link (logged), and a new PUT replaces it
    for text in ('not json', '{"code": "short", "createdAt": "t"}', '{"code": "' + 'a' * 32 + '"}',
                 '{"code": "' + 'a' * 32 + '", "createdAt": "t", "extra": 1}', '{"code": "' + 'a' * 31 + '!", "createdAt": "t"}'):
        (vdir / 'share.json').write_text(text, encoding='utf-8')
        assert store.read_share('bank-sampeng', 2) is None and store.find_share('a' * 32) is None, text
    fresh = store.put_share('bank-sampeng', 2, ShareRecord(code='n' * 32, created_at='2026-12-10T02:00:00Z'))
    assert fresh.code == 'n' * 32 and store.find_share('n' * 32) == ('bank-sampeng', 2)
    store.delete_share('bank-sampeng', 2)
    store.delete_share('bank-sampeng', 2)                                                         # twice: no error
    assert store.read_share('bank-sampeng', 2) is None and not (vdir / 'share.json').exists()


def test_a_code_must_be_32_url_safe_characters() -> None:
    for bad in ('', 'a' * 31, 'a' * 33, 'a' * 31 + '=', 'a' * 31 + '.', 'a' * 31 + ' ', 'a' * 31 + '\n', 'a' * 31 + '\u00e9'):
        with pytest.raises(ValueError):
            ShareRecord(code=bad, created_at='t')
    assert ShareRecord(code='A-z_0' * 6 + 'ab', created_at='t').code == 'A-z_0' * 6 + 'ab'


# ====================================================================================================== the part size
def test_the_part_size_setting_changes_the_session_and_the_body_guard(data_copy: Path, template_file: Path) -> None:
    with make_client(data_copy, template_file, upload_part_bytes=2 * MIB) as c:
        s = c.post('/api/uploads', json={'projectId': 'bank-sampeng', 'fileName': 'plan.dxf', 'bytes': 5 * MIB}).json()
        assert s['partBytes'] == 2 * MIB and s['parts'] == 3
        r = c.put(s['partUrls'][0], content=b'x' * (2 * MIB + 1))                                # over the part size: the guard
        assert r.status_code == 413 and r.json()['error']['code'] == 'part_too_large'
        assert c.put(s['partUrls'][0], content=b'x' * (2 * MIB)).status_code == 200              # exactly the part size
        assert c.put(s['partUrls'][1], content=b'x' * (2 * MIB)).status_code == 200
        assert c.put(s['partUrls'][2], content=b'x' * MIB).status_code == 200                    # the last one, the rest
        err(c.put(s['partUrls'][2], content=b'x' * (2 * MIB - 1)), 422, 'bad_part')              # under the guard, not its size
    with make_client(data_copy, template_file) as c:                                              # the default is today's 8 MiB
        s = c.post('/api/uploads', json={'projectId': 'bank-sampeng', 'fileName': 'plan.dxf', 'bytes': 9 * MIB}).json()
        assert s['partBytes'] == 8 * MIB and s['parts'] == 2
        r = c.put(s['partUrls'][0], content=b'x' * (8 * MIB + 1))
        assert r.status_code == 413 and r.json()['error']['code'] == 'part_too_large'
        assert c.put(s['partUrls'][0], content=b'x' * (4 * MIB)).status_code == 422             # 4 MiB is not a part here
    assert limit_for('PUT', '/api/uploads/u1/parts/1', 4 * MIB) == (4 * MIB, 'part_too_large')
    assert limit_for('PUT', '/api/uploads/u1/parts/1') == (8 * MIB, 'part_too_large')
    assert limit_for('PUT', f'{API}/p/builds/b/settings', 4 * MIB) == (8 * MIB, 'body_too_large')   # no other limit moves


def test_the_hosted_set_up_signs_in_and_uploads_in_4_mib_parts(data_copy: Path, template_file: Path) -> None:
    env = {'WALKTHROUGH_STAFF_PASSWORD_HASH': HASH, 'WALKTHROUGH_SESSION_SECRET': SECRET, 'WALKTHROUGH_COOKIE_SECURE': '0',
           'WALKTHROUGH_UPLOAD_PART_BYTES': str(4 * MIB), 'WALKTHROUGH_DATA_DIR': str(data_copy),
           'WALKTHROUGH_CACHE_DIR': str(data_copy.parent / 'cache'), 'WALKTHROUGH_OFFLINE_TEMPLATE': str(template_file)}
    app = create_app(Settings.from_env(env))
    with TestClient(app, base_url=BASE_URL) as c:
        assert c.post('/api/uploads', json={'projectId': 'bank-sampeng', 'fileName': 'a.dxf', 'bytes': 9}).status_code == 401
        assert sign_in(c).status_code == 204
        s = c.post('/api/uploads', json={'projectId': 'bank-sampeng', 'fileName': 'a.dxf', 'bytes': 9 * MIB}).json()
        assert s['partBytes'] == 4 * MIB and s['parts'] == 3
        assert c.put(s['partUrls'][0], content=b'x' * (4 * MIB + 1)).status_code == 413
        assert c.put(s['partUrls'][0], content=b'x' * (4 * MIB)).status_code == 200
