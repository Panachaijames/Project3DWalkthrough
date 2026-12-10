"""WO-4: old records derive the same boxes. Loads HEAD's furniture_edits / furniture_csv / max_edits as 'old', runs random
records whose places were produced by the OLD normalise (so they are old-valid: turns in [0, 180) / [0, 90)) through old and
new, and compares: same boxes (x, y, w, d, floor, kind, on, flags) and the turn the same modulo the fold; the furniture list and the
3ds Max script byte for byte."""
import json
import math
import random
import subprocess
import sys
import types
from pathlib import Path

from walkthrough_api import furniture_csv as new_csv, furniture_edits as new_fe, max_edits as new_max

APP = Path.cwd()


def load(name):
    src = subprocess.check_output(['git', 'show', f'HEAD:app/services/api/walkthrough_api/{name}.py'], cwd=APP.parent)
    mod = types.ModuleType(f'walkthrough_api.{name}_old')
    mod.__package__ = 'walkthrough_api'
    sys.modules[mod.__name__] = mod
    exec(compile(src, f'old_{name}', 'exec'), mod.__dict__)
    return mod


old_fe = load('furniture_edits')
old_csv = load('furniture_csv')
# the old max_edits imports furniture_edits relatively: point it at the old one
src = subprocess.check_output(['git', 'show', 'HEAD:app/services/api/walkthrough_api/max_edits.py'], cwd=APP.parent).decode()
old_max = types.ModuleType('walkthrough_api.max_edits_old')
old_max.__package__ = 'walkthrough_api'
sys.modules[old_max.__name__] = old_max
src = src.replace('from . import furniture_edits, piece_edits', 'from . import piece_edits\nfrom . import furniture_edits_old as furniture_edits')
exec(compile(src, 'old_max_edits', 'exec'), old_max.__dict__)

cases = json.load(open('packages/viewer/test/fixtures/furniture/effective.cases.json', encoding='utf-8'))
models = {'tiny': cases['models']['tiny'], 'turned': cases['models']['turned']}
for name in ('bank-v2', 'hotel', 'house', 'mini'):
    models[name] = json.load(open(f'fixtures/models/{name}.model.json', encoding='utf-8'))
tiny_ms = (Path('fixtures/boxes/max-oracle/tiny.ms')).read_bytes()
from walkthrough_api import max_send_block  # noqa: E402
tiny_script = max_send_block.add_send(tiny_ms, 'TO', 'tiny-office', 1, 'a' * 40, 'a44831d5f42c')

rng = random.Random(20261208)
KEYS = ('id', 'floor', 'kind', 'x', 'y', 'w', 'd', 'on', 'approach', 'n', 'note', 'name', 'removed', 'added', 'placed', 'follows', 'copyOf')


def fold_of(p):
    return 90.0 if round(p['w'] * 1000) == round(p['d'] * 1000) else 180.0


def close_turn(a, b, fold):
    t = abs(a - b) % fold
    return min(t, fold - t) <= 0.011


def record_for(model):
    off = model.get('offset') or [0, 0]
    floors = [f['key'] for f in model['floors']]
    pe = {}
    pieces = model['furniture']
    for p in rng.sample(pieces, min(len(pieces), rng.randint(1, 6))):
        mode = rng.random()
        x, y = p['x'] + off[0], p['y'] + off[1]
        w, d, rot = p['w'], p['d'], p['rot']
        if mode < 0.25:                                    # its own place written back (fold-equivalent turn)
            rot = rot + rng.choice([0, 180, 360, -180])
        elif mode < 0.55:                                  # turned
            rot = rng.choice([rot + 90, rot - 90, rot + 180, rng.uniform(0, 400), rng.uniform(-300, 0), 0, 90, 135, 45])
        elif mode < 0.85:                                  # moved and turned
            x += rng.uniform(-3, 3); y += rng.uniform(-3, 3)
            rot = rng.choice([rot + 90, rot - 90, rot + 180, rng.uniform(0, 400), 0, 90])
        else:                                              # resized (sides the other way round now and then)
            w, d = d, w
        n = old_fe.normalise(x, y, rot, w, d)              # an old record holds what the old PUT stored
        if n is None:
            continue
        place = dict(n)
        if rng.random() < 0.15:
            place['floor'] = rng.choice(floors)
        pe[p['id']] = {'place': place}
    # sometimes give a follower the place the OLD code derives for it (a place equal to where it follows to)
    base = old_fe.effective(model, {'pieceEdits': pe})
    for q in base['pieces']:
        if q.get('follows') and rng.random() < 0.5:
            pe[q['id']] = {'place': old_fe.normalise(q['x'] + off[0], q['y'] + off[1], q['rot'], q['w'], q['d'])
                           | ({'floor': q['floor']} if q['floor'] != next(m['floor'] for m in model['furniture'] if m['id'] == q['id']) else {})}
    rec = {'pieceEdits': pe}
    if rng.random() < 0.3:
        rec['addedBoxes'] = [{'id': f'{floors[0]}-seat-901', 'floor': floors[0], 'kind': model['furnitureKinds'][0]['key'],
                              'x': rng.uniform(0, 5), 'y': rng.uniform(0, 5), 'rot': old_fe.normalise(0, 0, rng.uniform(0, 400), 0.6, 0.5)['rot'],
                              'w': 0.6, 'd': 0.5, 'by': 'app'}]
    return rec


bad = 0
flagdiff = []
N = 0
for name, model in models.items():
    for _ in range(400):
        rec = record_for(model)
        o = old_fe.effective(model, rec)
        try:
            nw = new_fe.effective(model, rec)
        except Exception as exc:  # noqa: BLE001
            print('NEW RAISED', name, exc); bad += 1; continue
        N += 1
        om = {p['id']: p for p in o['pieces']}
        nm = {p['id']: p for p in nw['pieces']}
        if list(om) != list(nm):
            print('ORDER', name); bad += 1; continue
        for pid, a in om.items():
            b = nm[pid]
            for k in KEYS:
                av, bv = a.get(k), b.get(k)
                if isinstance(av, float) or isinstance(bv, float):
                    if av is None or bv is None or abs(av - bv) > 1e-9:
                        flagdiff.append((name, pid, k, av, bv, rec['pieceEdits'].get(pid)))
                elif av != bv:
                    flagdiff.append((name, pid, k, av, bv, rec['pieceEdits'].get(pid)))
            if not close_turn(a['rot'], b['rot'], fold_of(a)):
                flagdiff.append((name, pid, 'rot', a['rot'], b['rot'], rec['pieceEdits'].get(pid)))
        # the furniture list byte for byte (only models with a place-free csv path: any)
        if old_csv.derived_csv_text(model, o) != new_csv.derived_csv_text(model, nw):
            flagdiff.append((name, '*', 'csv', None, None, rec))
        if name == 'tiny':
            live = {**new_fe.live(model, rec), 'heights': {}}
            if live['pieceEdits'] or live['addedBoxes']:
                try:
                    s_new = new_max.rewrite(tiny_script, model, live)
                    s_old = old_max.rewrite(tiny_script, model, {**old_fe.live(model, rec), 'heights': {}})
                except Exception as exc:  # noqa: BLE001
                    print('MAX raised', exc); continue
                if s_new != s_old:
                    flagdiff.append((name, '*', 'script', None, None, rec))
print('records', N, 'differences', len(flagdiff))
from collections import Counter
print(Counter((d[0], d[1], d[2]) for d in flagdiff))
