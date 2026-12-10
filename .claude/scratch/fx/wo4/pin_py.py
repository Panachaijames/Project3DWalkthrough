import json, sys
from walkthrough_api import furniture_edits as fe
d = json.load(open('packages/viewer/test/fixtures/furniture/effective.cases.json', encoding='utf-8'))
m = d['models']['tiny']
rec = {'pieceEdits': {'L1-table-002': {'place': {'x': 16, 'y': -4, 'rot': 0, 'w': 1.2, 'd': 0.6}}}}
got = fe.effective(m, rec)
for p in got['pieces']:
    if p['id'] in ('L1-table-002', 'L1-computer-002'):
        print(json.dumps(p, sort_keys=True))
