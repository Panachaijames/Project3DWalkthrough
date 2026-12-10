"""WO-4 step B: adds the new cases (and the model `turned`) to effective.cases.json and rewrites R3, R4 and R10.
Expected values are written by hand from the rule (not by running the new code): the baseline is the no-edit view
(rule-independent), and the changed pieces are set below from my own arithmetic."""
import copy
import csv
import io
import json
import math
import sys

from walkthrough_api import furniture_csv, furniture_edits as fe

P = 'packages/viewer/test/fixtures/furniture/effective.cases.json'
text = open(P, encoding='utf-8', newline='').read()
doc = json.loads(text)
if any(c['name'].startswith('turn-plus-90-twice') for c in doc['cases']):
    sys.exit('already added')
tiny = doc['models']['tiny']
OFF = tiny['offset']
base0 = doc['cases'][0]['expect']          # no record: kinds, pieces, csv (rule-independent)

# ---------------------------------------------------------------- the second model
seat = next(k for k in tiny['furnitureKinds'] if k['key'] == 'seat')
table = next(k for k in tiny['furnitureKinds'] if k['key'] == 'table')
mk = lambda i, kind, fam, block, handle, x, y, w, d, rot: {   # noqa: E731
    'id': i, 'floor': 'L1', 'kind': kind, 'family': fam, 'block': block, 'layer': 'A-FURN', 'handle': handle,
    'x': x, 'y': y, 'w': w, 'd': d, 'rot': rot, 'on': None, 'approach': [], 'n': 1, 'note': ''}
turned = {
    'photoName': 'Turned_Office', 'maxPrefix': 'TU', 'offset': OFF,
    'floors': [{'key': 'L1', 'name': 'Level 1', 'level': 0}],
    'furnitureKinds': [{**seat, 'count': 2}, {**table, 'count': 1}],
    'furniture': [
        mk('L1-seat-001', 'seat', 'Task chair', 'CHAIR', 'T1', 2, 2, 0.6, 0.5, 30),
        mk('L1-seat-002', 'seat', 'Task chair', 'CHAIR', 'T2', 4, 2, 0.6, 0.5, 30),
        mk('L1-table-001', 'table', 'Desk 1600', 'DESK16', 'T3', 8, 2, 1.6, 0.8, 30),
    ],
}
turned_base = fe.effective(turned, {})                         # the no-edit view: rule-independent
turned_base_csv = furniture_csv.derived_csv_text(turned, turned_base)


# ---------------------------------------------------------------- helpers
def fixed(v, n):
    return f'{v:.{n}f}'


def fold(w, d, rot):
    turn = 90 if round(w * 1000) == round(d * 1000) else 180
    r = math.floor((rot % turn) * 100 + 0.5) / 100
    return 0.0 if r >= turn else r


def set_piece(pieces, pid, **kw):
    """The pieces with pid's members set (new flags go last, in the file's order); `approach` and `note` as the rule says."""
    out = copy.deepcopy(pieces)
    p = next(q for q in out if q['id'] == pid)
    flags = {k: kw.pop(k) for k in ('placed', 'follows') if k in kw}
    p.update(kw)
    for k, v in flags.items():
        p[k] = v
    return out


def csv_set(csv_text, pid, offset, **kw):
    """The list with pid's row changed: x, y (model frame), w, d, shown (the folded turn), in the 18 columns."""
    rows = csv_text.split('\r\n')
    for i, line in enumerate(rows):
        r = next(csv.reader([line]))
        if r and r[0] == pid:
            if 'x' in kw:
                r[8] = fixed(kw['x'] + offset[0], 3)
            if 'y' in kw:
                r[9] = fixed(kw['y'] + offset[1], 3)
            if 'w' in kw:
                r[10] = str(round(kw['w'] * 1000))
            if 'd' in kw:
                r[11] = str(round(kw['d'] * 1000))
            if 'shown' in kw:
                r[14] = fixed(kw['shown'], 1)
            if 'note' in kw:
                r[17] = kw['note']
            buf = io.StringIO()
            csv.writer(buf, lineterminator='').writerow(r)
            rows[i] = buf.getvalue()
            return '\r\n'.join(rows)
    raise KeyError(pid)


def place(x, y, rot, w, d):
    return {'x': x, 'y': y, 'rot': rot, 'w': w, 'd': d}


cases = []


def add(name, why, model, record, kinds, pieces, csv_text):
    cases.append({'name': name, 'why': why, 'model': model, 'record': record,
                  'expect': {'kinds': kinds, 'pieces': pieces, 'csv': csv_text}})


K, PC, C = base0['kinds'], base0['pieces'], base0['csv']

# ---- 1. Turn +90 twice on a desk drawn at 90 (the desk's place holds 270); its computer keeps its side
# desk L1-table-002 drawn x 6 y 1 rot 90 (drawing frame 16, -4); computer L1-computer-002 drawn (6, 1.2) rot 90 = 0.2 m
# north of the desk's centre in the model frame. The desk's change of direction is 270 - 90 = +180: the computer's offset
# (0, 0.2) turns to (0, -0.2) and its own turn gains 180: (6, 0.8), rot 270, still on the desk's top.
p = set_piece(PC, 'L1-table-002', rot=270.0, x=6.0, y=1.0, placed=True)
p = set_piece(p, 'L1-computer-002', x=6.0, y=0.8, rot=270.0, follows='L1-table-002')
c = csv_set(C, 'L1-table-002', OFF, shown=fold(1.2, 0.6, 270))
c = csv_set(c, 'L1-computer-002', OFF, x=6.0, y=0.8, shown=fold(0.5, 0.2, 270))
add('turn-plus-90-twice-keeps-the-computer-on-its-side',
    'R3, R4, R6 rule 2a, R10 (WO-4 / F6): Turn +90 twice on a desk drawn at 90 stores its real turn 270 (before, the fold stored 90 = the '
    "model's, so the place vanished and the computer stayed put). The desk turned by +180 about its centre: its computer's offset turns "
    'by +180 (from 0.2 m north of the centre to 0.2 m south of it: it keeps its side of the desk) and its own turn gains 180 (270); it '
    'follows. The list folds the turns (rotation_deg 90.0 for both).',
    'tiny', {'pieceEdits': {'L1-table-002': {'place': place(16, -4, 270, 1.2, 0.6)}}}, K, p, c)

# ---- 2. An old record (a place saved by the folding rule) derives as before
p = set_piece(PC, 'L1-table-002', rot=0.0, x=6.0, y=1.0, placed=True)
p = set_piece(p, 'L1-computer-002', x=6.2, y=1.0, rot=0.0, follows='L1-table-002')
c = csv_set(C, 'L1-table-002', OFF, shown=0.0)
c = csv_set(c, 'L1-computer-002', OFF, x=6.2, y=1.0, shown=0.0)
add('old-folded-record-derives-as-before',
    'R3, R4, R6 rule 2a (WO-4 / F6, rule 5): a record saved before the change, where "Turn +90" on a desk drawn at 90 stored the folded '
    "0 (180 folded): the desk is placed at 0, its computer follows with the change -90 about the desk's centre (to 0.2 m east of it), rot 0. "
    'Pinned from the old code before the change: x, y, w, d are those, the turn the same modulo 180.',
    'tiny', {'pieceEdits': {'L1-table-002': {'place': place(16, -4, 0, 1.2, 0.6)}}}, K, p, c)

# ---- 3. normalise wraps into [0, 360)
p = set_piece(PC, 'L1-seat-002', x=7.0, y=0.2, rot=0.0, placed=True)           # 359.996 -> 360.00 -> 0
p = set_piece(p, 'L1-plant-001', x=5.0, y=3.0, rot=350.0, placed=True)          # -10 -> 350 (a square keeps it)
p = set_piece(p, 'L2-sofa-001', x=5.0, y=6.0, w=0.6, d=0.4, rot=30.0, placed=True)   # w 0.4 d 0.6 rot 300: swap, 390 -> 30
c = csv_set(C, 'L1-seat-002', OFF, x=7.0, shown=0.0)
c = csv_set(c, 'L1-plant-001', OFF, x=5.0, shown=fold(0.4, 0.4, 350))
c = csv_set(c, 'L2-sofa-001', OFF, y=6.0, w=0.6, d=0.4, shown=30.0)
add('normalise-wraps-the-turn-into-0-360',
    'R3 (WO-4 / F6): the turn is taken modulo 360 to 0.01: 359.996 gives 0 (360.00 is 0), -10 gives 350 (a square too: no fold), and '
    'w 0.4, d 0.6, rot 300 swap to w 0.6, d 0.4 with rot 390 = 30. The list folds what it writes (the square at 350 shows 80.0).',
    'tiny', {'pieceEdits': {
        'L1-seat-002': {'place': place(17, -4.8, 359.996, 0.6, 0.5)},
        'L1-plant-001': {'place': place(15, -2, -10, 0.4, 0.4)},
        'L2-sofa-001': {'place': place(15, 1, 300, 0.4, 0.6)}}}, K, p, c)

# ---- 4. A place equal to the model's but turned by 180 is kept
p = set_piece(PC, 'L1-seat-002', x=6.0, y=0.2, rot=180.0, placed=True)
p = set_piece(p, 'L2-sofa-001', x=5.0, y=5.0, rot=180.0, placed=True)
c = csv_set(C, 'L1-seat-002', OFF, shown=0.0)
c = csv_set(c, 'L2-sofa-001', OFF, shown=0.0)
add('place-equal-to-model-but-turned-180-is-kept',
    'R2, R4 (WO-4 / F6): a place with the model\'s x, y, w, d but turned by 180 is not equal to the model\'s (R4 is modulo 360, not modulo '
    'the fold): it is kept (placed, rot 180); before, the fold made it equal and it was dropped. The list folds the turn (0.0).',
    'tiny', {'pieceEdits': {
        'L1-seat-002': {'place': place(16, -4.8, 180, 0.6, 0.5)},
        'L2-sofa-001': {'place': place(15, 0, 180, 2, 0.9)}}}, K, p, c)

# ---- 4b. ... and one equal modulo 360 is dropped (model 30, place 390)
tk = turned_base['kinds']
tp = turned_base['pieces']
p = set_piece(tp, 'L1-seat-002', x=4.0, y=2.0, rot=210.0, placed=True)
c = csv_set(turned_base_csv, 'L1-seat-002', OFF, shown=30.0)
add('place-equal-modulo-360-is-dropped-turned-180-is-kept',
    'R2, R4 (WO-4 / F6), model `turned` (its seats and desk drawn at 30): a place of the seat turned to 390 is the model\'s 30 modulo 360: '
    'no place (the seat stays as drawn, not placed); a place of the other seat turned to 210 (30 + 180) is kept (placed, rot 210). The list '
    'folds 210 to 30.0.',
    'turned', {'pieceEdits': {
        'L1-seat-001': {'place': place(12, -3, 390, 0.6, 0.5)},
        'L1-seat-002': {'place': place(14, -3, 210, 0.6, 0.5)}}}, tk, p, c)

# ---- 5. A square box keeps its turn
p = set_piece(PC, 'L1-plant-001', x=4.0, y=3.0, rot=135.0, placed=True)
c = csv_set(C, 'L1-plant-001', OFF, shown=fold(0.4, 0.4, 135))
add('square-box-keeps-its-turn',
    'R3, R4 (WO-4 / F6): a square box (w and d the same mm) keeps rot 135: no fold to [0, 90); the place differs from the model\'s 0 so it is '
    'kept. The list folds what it writes (45.0).',
    'tiny', {'pieceEdits': {'L1-plant-001': {'place': place(14, -2, 135, 0.4, 0.4)}}}, K, p, c)

# ---------------------------------------------------------------- write into the text
dumps = lambda o: json.dumps(o, ensure_ascii=False)   # noqa: E731


def case_text(c):
    rec = json.dumps(c['record'], indent=2, ensure_ascii=False).replace('\n', '\n      ')
    kinds = ',\n'.join('          ' + dumps(k) for k in c['expect']['kinds'])
    pieces = ',\n'.join('          ' + dumps(q) for q in c['expect']['pieces'])
    return (f'    {{\n      "name": {dumps(c["name"])},\n      "why": {dumps(c["why"])},\n      "model": {dumps(c["model"])},\n'
            f'      "record": {rec},\n      "expect": {{\n        "kinds": [\n{kinds}\n        ],\n        "pieces": [\n{pieces}\n'
            f'        ],\n        "csv": {dumps(c["expect"]["csv"])}\n      }}\n    }}')


def model_text(name, m):
    out = [f'    "{name}": {{', f'      "photoName": {dumps(m["photoName"])},', f'      "maxPrefix": {dumps(m["maxPrefix"])},',
           f'      "offset": {dumps(m["offset"])},', '      "floors": [',
           ',\n'.join('        ' + dumps(f) for f in m['floors']), '      ],', '      "furnitureKinds": [',
           ',\n'.join('        ' + dumps(k) for k in m['furnitureKinds']), '      ],', '      "furniture": [',
           ',\n'.join('        ' + dumps(q) for q in m['furniture']), '      ]', '    }']
    return '\n'.join(out)


# models: after tiny
anchor = '\n    }\n  },\n  "cases": ['
assert text.count(anchor) == 1
text = text.replace(anchor, '\n    },\n' + model_text('turned', turned) + '\n  },\n  "cases": [')
# cases: before the end
tail = '\n    }\n  ]\n}\n'
assert text.endswith(tail)
text = text[:-len(tail)] + '\n    },\n' + ',\n'.join(case_text(c) for c in cases) + '\n  ]\n}\n'

# rules
old = {r.split(' ')[0]: r for r in doc['rules']}
r3 = ("R3 normalisePlace, in the drawing frame: x, y, w, d rounded to the mm as floor(v * 1000 + 0.5) / 1000; when d > w they swap and "
      "rot gains 90; rot is then taken modulo 360 into [0, 360) (Python's %: a negative turn gains 360) and rounded to 0.01 as "
      "floor(v * 100 + 0.5) / 100 (a result of 360.00 is 0). There is NO fold: a place keeps its real turn, a square's too (135 stays 135, "
      "270 stays 270, -10 becomes 350). w and d must then lie in 0.01 - 30 m, else the place is ignored. A piece's place in the derived "
      "view is in the MODEL frame: x - offset[0], y - offset[1]. (Changed 8 Dec 2026, WO-4 / F6: before, the turn was folded into "
      "[0, 180), or [0, 90) when w and d are the same whole number of mm.)")
r4 = ("R4 Equal places: the same floor, x, y, w, d within 0.001 m, rot within 0.01 degree MODULO 360 (the smaller of |a - b| mod 360 and "
      "360 minus it). A place turned by 180 from the model's (by 90 for a square) is not equal to it: it is kept. (Changed 8 Dec 2026, "
      "WO-4 / F6: before, modulo the fold, 90 for a square, else 180.)")
r10_old_end = 'CRLF after every row.'
assert old['R3'].endswith('') and old['R10'].endswith(r10_old_end)
r10 = (old['R10'] + " rotation_deg is the box's turn FOLDED into [0, 180), or [0, 90) for a square (w and d the same whole number of mm), "
       "to 0.01, when the piece has a place of its own, follows its support or is an added box (the flags placed, follows, added); "
       "any other piece shows the model's turn as it is. So a place turned by 180 is written as the same place turned by 0, and every "
       "list made from a record saved before WO-4 is byte for byte what it was (WO-4 / F6).")
for key, new in (('R3', r3), ('R4', r4), ('R10', r10)):
    o = dumps(old[key])
    assert text.count(o) == 1, key
    text = text.replace(o, dumps(new))
# about
last_about = dumps(doc['about'][-1])
assert text.count(last_about) == 1
about_new = ("Grown by WO-4 (F6, 8 Dec 2026) from 56 to 62 cases (turn-plus-90-twice-keeps-the-computer-on-its-side ... square-box-keeps-its-turn) "
             "and a second model, `turned` (pieces drawn at 30): a place keeps its real turn in [0, 360) (R3), equal places are compared "
             "modulo 360 (R4), the list folds the turn it writes (R10). Their expected outputs were written by hand from the rule and read by "
             "both languages. Two older cases were changed on purpose because they pinned the fold (place-normalised, place-equal-to-model-is-none): "
             "see docs/contract-issues/FX.md, WO-4.")
text = text.replace(last_about, last_about + ',\n    ' + dumps(about_new))
open(P, 'w', encoding='utf-8', newline='').write(text)
json.loads(text)
print('cases', len(doc['cases']), '->', len(doc['cases']) + len(cases))
