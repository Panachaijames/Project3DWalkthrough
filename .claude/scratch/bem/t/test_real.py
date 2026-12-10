"""Step BEM, first look: the 3D team's two real Send files (8 Dec 2026) read by the API's reader on the test store's
bank-sampeng v2 (the same model identity as the files). Prints only; asserts nothing but that the reader answers."""
from __future__ import annotations

import collections
import json
import os

from fastapi.testclient import TestClient

from test_be_max_send import read

IN = r'C:/Users/DWP2/Desktop/Project walkthrough/.claude/scratch/bem/in'


def show(client: TestClient, name: str) -> None:
    f = json.loads(open(os.path.join(IN, name), encoding='utf-8-sig').read())
    r = read(client, f)
    print('\n=====', name, '-> status', r.status_code)
    a = r.json()
    if r.status_code != 200:
        print(json.dumps(a, ensure_ascii=True)[:1500])
        return
    print('readAs:', a.get('readAs'))
    print('counts:', a.get('counts'))
    print('notes:')
    for n in a.get('notes', []):
        print('   -', n[:300])
    c = collections.Counter((x['group'], tuple(x['what'])) for x in a['rows'])
    print('rows by group/what:', dict(c))
    for x in a['rows']:
        if x['group'] != 'same':
            print('   ', x.get('id') or x.get('key'), '|', x['group'], x['what'], '|', x.get('detail'))
    print('heights:', a.get('heights'))
    p = a.get('proposed') or {}
    print('proposed keys:', sorted(p.keys()), '| pieceEdits:', json.dumps(p.get('pieceEdits'))[:600])


def test_first(client: TestClient) -> None:
    show(client, 'bank-sampeng_v2_send_20261208-1414.json')


def test_second(client: TestClient) -> None:
    show(client, 'bank-sampeng_v2_send_20261208-1427.json')
