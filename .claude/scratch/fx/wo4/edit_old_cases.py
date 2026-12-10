import json, re
P = 'packages/viewer/test/fixtures/furniture/effective.cases.json'
t = open(P, encoding='utf-8', newline='').read()

def seg(name):
    a = t.index('"name": ' + json.dumps(name))
    b = t.index('\n    {\n      "name": ', a + 10) if '\n    {\n      "name": ' in t[a + 10:] else len(t)
    # next case start
    m = re.search(r'\n    \{\n      "name": ', t[a + 10:])
    b = a + 10 + m.start() if m else len(t)
    return a, b

def sub(name, old, new, count=1):
    global t
    a, b = seg(name)
    s = t[a:b]
    assert s.count(old) == count, (name, old, s.count(old))
    t = t[:a] + s.replace(old, new) + t[b:]

# 1. place-normalised: plant square rot 100 stays 100
sub('place-normalised', '"why": "R3: d > w swaps and adds 90; rot folded and rounded; a square folds to [0, 90); sizes rounded to the mm."',
    '"why": "R3: d > w swaps and adds 90; rot taken modulo 360 and rounded (370.004 gives 10); a square keeps its turn (100 stays 100: no fold; the list writes it folded, 10.0); sizes rounded to the mm."')
sub('place-normalised', '"family": "Potted plant", "block": "PLANT", "layer": "A-PLNT", "handle": "1A3", "x": 4.0, "y": 3.0, "w": 0.4, "d": 0.4, "rot": 10.0, "on": null, "approach": [], "n": 1, "note": "", "placed": true',
    '"family": "Potted plant", "block": "PLANT", "layer": "A-PLNT", "handle": "1A3", "x": 4.0, "y": 3.0, "w": 0.4, "d": 0.4, "rot": 100.0, "on": null, "approach": [], "n": 1, "note": "", "placed": true')
# 2. added-places-normalised
sub('added-places-normalised', '"why": "R3, R5: an added box\'s place is normalised as a place: sides swapped with +90, the turn folded (370 to 10 + 90 = 100; a square 100 to 10), to the mm and 0.01 degree."',
    '"why": "R3, R5: an added box\'s place is normalised as a place: sides swapped with +90, the turn modulo 360 (370.004 to 10 + 90 = 100; a square keeps its 100: no fold), to the mm and 0.01 degree. The list writes the square folded (10.0)."')
sub('added-places-normalised', '"id": "L2-plant-901", "floor": "L2", "kind": "plant", "family": "", "block": "", "layer": "", "handle": "", "x": 6.0, "y": 6.0, "w": 0.4, "d": 0.4, "rot": 10.0,',
    '"id": "L2-plant-901", "floor": "L2", "kind": "plant", "family": "", "block": "", "layer": "", "handle": "", "x": 6.0, "y": 6.0, "w": 0.4, "d": 0.4, "rot": 100.0,')
# 3. place-equal-to-model-is-none: the inputs that were equal only modulo the fold are now equal modulo 360
sub('place-equal-to-model-is-none', '"why": "R2, R4: a place within 1 mm and 0.01 degree of the model\'s (the square plant turned 90: the same box) is no place: not placed, approach kept."',
    '"why": "R2, R4: a place within 1 mm and 0.01 degree of the model\'s, the turn modulo 360 (the seat turned 360.004 and the square plant turned 360: the same box, the same turn) is no place: not placed, approach kept. A seat turned 180 or a square turned 90 is NOT equal any more (R4 is modulo 360 since WO-4 / F6): see place-equal-to-model-but-turned-180-is-kept and square-box-keeps-its-turn."')
a, b = seg('place-equal-to-model-is-none')
s = t[a:b]
e = s.index('"expect"')
head, rest = s[:e], s[e:]
old_seat = '"rot": 180,'
old_plant = '"rot": 90,'
assert head.count(old_seat) == 1 and head.count(old_plant) == 1, (head.count(old_seat), head.count(old_plant))
head = head.replace(old_seat, '"rot": 360.004,').replace(old_plant, '"rot": 360,')
t = t[:a] + head + rest + t[b:]
open(P, 'w', encoding='utf-8', newline='').write(t)
json.loads(t)
print('ok')
