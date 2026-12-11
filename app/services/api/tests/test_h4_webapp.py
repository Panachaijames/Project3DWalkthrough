"""The API serves the built screens too (the owner's PC-only set-up of 11 Dec 2026; walkthrough_api/webapp.py): one
address, no Vercel. WALKTHROUGH_WEB_DIR unset changes nothing; set, the screens' files, the app's own addresses and the
client links at /s/<code>, while every /api route answers as before and nothing outside the folder is ever sent."""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import BASE_URL, make_client
from test_h1_hosting import ON, PASSWORD, err, sign_in
from walkthrough_api.auth import is_open
from walkthrough_api.settings import ConfigError, Settings
from walkthrough_api.webapp import file_in

API = '/api/projects'
V2 = f'{API}/bank-sampeng/versions/2'
INDEX = b'<!doctype html><title>Walkthrough</title><div id="root"></div>'
SCRIPT = b'console.log("app")'


@pytest.fixture
def web(tmp_path: Path) -> Path:
    root = tmp_path / 'web'
    (root / 'assets').mkdir(parents=True)
    (root / 'index.html').write_bytes(INDEX)
    (root / 'assets' / 'index-abc123.js').write_bytes(SCRIPT)
    (root / 'assets' / 'index-abc123.css').write_bytes(b'body{}')
    (root / 'favicon.svg').write_bytes(b'<svg/>')
    (tmp_path / 'secret.txt').write_bytes(b'not for anyone')         # beside the folder: never served
    return root


@pytest.fixture
def served(data_copy: Path, template_file: Path, web: Path):
    with make_client(data_copy, template_file, web_dir=web) as c:
        yield c


@pytest.fixture
def served_on(data_copy: Path, template_file: Path, web: Path):
    with make_client(data_copy, template_file, web_dir=web, **ON) as c:
        yield c


def anon(c: TestClient) -> TestClient:
    return TestClient(c.app, base_url=BASE_URL)


# ====================================================================================================== off: as always
def test_unset_serves_no_screens(client: TestClient) -> None:
    assert client.app.state.settings.web_dir is None
    assert client.get('/').status_code == 404
    assert client.get('/s/' + 'a' * 32).status_code == 404
    assert client.get(API).status_code == 200


def test_the_setting(data_copy: Path, template_file: Path, web: Path, tmp_path: Path) -> None:
    s = Settings.from_env({'WALKTHROUGH_WEB_DIR': str(web)})
    assert s.web_dir == web.resolve()
    assert Settings.from_env({'WALKTHROUGH_WEB_DIR': '  '}).web_dir is None
    empty = tmp_path / 'empty'
    empty.mkdir()
    with pytest.raises(ConfigError, match='index.html'):
        Settings.from_env({'WALKTHROUGH_WEB_DIR': str(empty)})


# ====================================================================================================== the screens
def test_index_and_the_apps_own_addresses(served: TestClient) -> None:
    for path in ('/', '/index.html', '/projects', '/projects/bank-sampeng/v/2', '/sign-in', '/projects/x/v/1/check'):
        r = served.get(path)
        assert r.status_code == 200 and r.content == INDEX, path
        assert r.headers['content-type'] == 'text/html; charset=utf-8'
        assert r.headers['cache-control'] == 'no-cache'
        assert r.headers['x-frame-options'] == 'DENY' and r.headers['referrer-policy'] == 'same-origin'


def test_files_and_their_types(served: TestClient) -> None:
    r = served.get('/assets/index-abc123.js')
    assert r.status_code == 200 and r.content == SCRIPT
    assert r.headers['content-type'] == 'text/javascript; charset=utf-8'
    assert r.headers['cache-control'] == 'public, max-age=31536000, immutable'
    assert served.get('/assets/index-abc123.css').headers['content-type'] == 'text/css; charset=utf-8'
    r = served.get('/favicon.svg')
    assert r.headers['content-type'] == 'image/svg+xml' and r.headers['cache-control'] == 'no-cache'
    assert served.get('/assets/missing.js').status_code == 404                       # never a page for a script
    assert served.get('/missing.png').status_code == 404


def test_nothing_outside_the_folder(served: TestClient, web: Path) -> None:
    for path in ('/../secret.txt', '/%2e%2e/secret.txt', '/assets/../../secret.txt', '/assets/..%2f..%2fsecret.txt',
                 '/assets/%2e%2e/%2e%2e/secret.txt', '/..%5csecret.txt', '/assets%5c..%5c..%5csecret.txt',
                 '/C:/Windows/win.ini', '/%00index.html'):
        r = served.get(path)
        assert b'not for anyone' not in r.content, path
        assert r.status_code in (200, 404), (path, r.status_code)
    root = web.resolve()
    assert file_in(root, '../secret.txt') is None
    assert file_in(root, 'assets/../../secret.txt') is None
    assert file_in(root, 'assets\\..\\..\\secret.txt') is None
    assert file_in(root, 'C:/Windows/win.ini') is None
    assert file_in(root, '') is None and file_in(root, 'assets') is None             # a folder is not a file
    assert file_in(root, 'assets/index-abc123.js') == (root / 'assets' / 'index-abc123.js').resolve()


def test_the_api_answers_as_before(served: TestClient, client: TestClient) -> None:
    assert served.get(API).json() == client.get(API).json()
    for path in ('/api/nothing-here', '/api', '/api/projects/bank-sampeng/versions/2/nothing'):
        a, b = served.get(path), client.get(path)
        assert (a.status_code, a.json()) == (b.status_code, b.json()), path
    assert served.get('/openapi.json').json() == client.get('/openapi.json').json()  # the contract is unchanged


def test_a_client_link_at_s(served: TestClient) -> None:
    code = served.put(f'{V2}/share').json()['code']
    page = served.get(f'/s/{code}')
    assert page.status_code == 200 and page.content == served.get(f'/api/share/{code}').content
    assert page.headers['x-robots-tag'] == 'noindex'
    assert page.headers['cache-control'] == 'no-store'                               # switched off = gone at once
    served.delete(f'{V2}/share')
    gone = served.get(f'/s/{code}')
    assert gone.status_code == 404 and gone.headers['content-type'].startswith('text/html')
    assert b'This link is not available' in gone.content and b'share_not_found' not in gone.content
    assert gone.headers['cache-control'] == 'no-store'
    assert served.get(f'/api/share/{code}').json()['error']['code'] == 'share_not_found'   # the API itself: JSON as before
    odd = served.get('/s/%3Cscript%3Ealert(1)%3Cb%3E')                               # nothing of the request is echoed
    assert odd.status_code == 404 and b'<script>' not in odd.content and b'alert' not in odd.content
    slash = served.get('/s/%3Cscript%3Ealert(1)%3C%2Fscript%3E')                       # a slash in it: an app address,
    assert slash.status_code == 200 and slash.content == INDEX                         # the page shell, nothing echoed


def test_a_client_sees_words_when_the_walkthrough_cannot_be_built(data_copy: Path, web: Path, tmp_path: Path) -> None:
    with make_client(data_copy, tmp_path / 'no-template.html', web_dir=web) as c:      # the offline template is missing
        code = c.put(f'{V2}/share').json()['code']
        r = c.get(f'/s/{code}')
        assert r.status_code == 503 and r.headers['content-type'].startswith('text/html')
        assert b'cannot be shown right now' in r.content and b'npm' not in r.content


def test_compressed_when_hosted(served: TestClient, client: TestClient) -> None:
    big = served.get('/', headers={'accept-encoding': 'gzip'})
    assert big.content == INDEX                                                       # small: sent as it is
    code = served.put(f'{V2}/share').json()['code']
    r = served.get(f'/s/{code}', headers={'accept-encoding': 'gzip'})
    assert r.headers.get('content-encoding') == 'gzip' and r.content.startswith(b'<!')  # the client decompresses it
    assert served.get(API, headers={'accept-encoding': 'gzip'}).json() == client.get(API).json()
    plain = client.get(f'{V2}/downloads/offline-html', headers={'accept-encoding': 'gzip'})
    assert 'content-encoding' not in plain.headers                                    # not hosted: as always


# ====================================================================================================== with sign-in on
def test_with_sign_in_the_screens_are_open_and_the_data_is_not(served_on: TestClient) -> None:
    a = anon(served_on)
    assert a.get('/').content == INDEX                                               # the sign-in page is one of them
    assert a.get('/projects/bank-sampeng/v/2').content == INDEX
    assert a.get('/assets/index-abc123.js').content == SCRIPT
    assert a.head('/').status_code == 200
    err(a.get(API), 401, 'signin_required')
    err(a.get(f'{V2}/model'), 401, 'signin_required')
    for path in ('/docs', '/redoc', '/openapi.json'):                                 # FastAPI's own pages stay closed
        err(a.get(path), 401, 'signin_required')
    err(a.post('/anything', json={}), 401, 'signin_required')                       # only GET and HEAD are open
    err(a.put('/', json={}), 401, 'signin_required')
    assert sign_in(served_on, PASSWORD).status_code == 204
    code = served_on.put(f'{V2}/share').json()['code']
    assert anon(served_on).get(f'/s/{code}').status_code == 200                       # a client needs no password


def test_the_guard_rule() -> None:
    assert is_open('GET', '/', web=True) and is_open('HEAD', '/assets/a.js', web=True) and is_open('GET', '/s/x', web=True)
    assert not is_open('GET', '/', web=False) and not is_open('GET', '/s/x', web=False)
    for path in ('/api', '/api/projects', '/docs', '/redoc', '/openapi.json', '/docs/oauth2-redirect'):
        assert not is_open('GET', path, web=True), path
    for method in ('POST', 'PUT', 'DELETE', 'PATCH'):
        assert not is_open(method, '/', web=True), method
