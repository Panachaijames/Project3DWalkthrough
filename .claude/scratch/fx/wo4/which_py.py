import json, sys
sys.path.insert(0, 'services/api/tests')
from walkthrough_api import furniture_csv, furniture_edits as fe
sys.path.insert(0, 'services/api/tests')
from test_be_effective import close
d = json.load(open('packages/viewer/test/fixtures/furniture/effective.cases.json', encoding='utf-8'))
bad = []
for c in d['cases']:
    m = d['models'][c['model']]
    got = fe.effective(m, c['record'])
    errs = close(got['kinds'], c['expect']['kinds'], 'k') + close(got['pieces'], c['expect']['pieces'], 'p')
    csvok = furniture_csv.derived_csv_text(m, got) == c['expect']['csv']
    if errs or not csvok:
        bad.append((c['name'], 'pieces' if errs else '', '' if csvok else 'csv'))
print(len(d['cases']), 'cases;', len(bad), 'fail')
for b in bad: print(b)
