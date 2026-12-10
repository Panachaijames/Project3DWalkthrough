import json, random
from pathlib import Path
from walkthrough_api import furniture_edits as fe, furniture_csv
d = json.load(open('packages/viewer/test/fixtures/furniture/effective.cases.json', encoding='utf-8'))
rng = random.Random(8122026)
out = []
for name in ('tiny', 'turned'):
    m = d['models'][name]
    off = m['offset']
    for _ in range(300):
        pe = {}
        for p in rng.sample(m['furniture'], rng.randint(1, len(m['furniture']))):
            x, y = p['x'] + off[0], p['y'] + off[1]
            w, dd, rot = p['w'], p['d'], p['rot']
            r = rng.random()
            if r < 0.3: rot += rng.choice([0, 180, 360, -180, 90, 270, 720])
            elif r < 0.6: rot = rng.choice([rng.uniform(-400, 800), round(rng.uniform(-400, 800), 2), 359.995, 359.996, 0.004, -0.004, 179.995, 180.005])
            elif r < 0.8: x += rng.uniform(-2, 2); y += rng.uniform(-2, 2); rot += rng.choice([0, 90, 180, 270, rng.uniform(0, 360)])
            else: w, dd = dd, w; rot += rng.choice([0, 90])
            pe[p['id']] = {'place': {'x': x, 'y': y, 'rot': rot, 'w': w, 'd': dd}}
        rec = {'pieceEdits': pe}
        got = fe.effective(m, rec)
        out.append({'model': name, 'record': rec, 'pieces': got['pieces'], 'csv': furniture_csv.derived_csv_text(m, got)})
json.dump(out, open('../.claude/scratch/fx/wo4/fuzz.json', 'w'))
print(len(out))
