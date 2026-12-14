"""Which room and which wall face a saved finish belongs to, and which finishes every room shows (step FV, docs/fv/FV-DESIGN.md
FV-3.1, FV-3.3, FV-3.4; the main session, 14 Dec 2026). The twin of the viewer's packages/viewer/src/scene/match.ts: both pass
every case of fixtures/fv/finish-match.cases.json (rules M1 - M10 there; the arithmetic is the same in both, step by step).
Pure: plain dicts and lists in the JSON's names (a FinishSurfaces room: id, floor, name, o, h, faces[{at, n}]).

    name_words(name)                       M6: A-Z lower-cased, split at every ASCII character that is not a-z0-9
    rule_of(name, rules)                   M4, M7: the first rule one of whose words starts a word of the name; else the
                                           first rule without words (the default); None without one
    room_index_of(rooms, offset, floor, at)    M1: the first room of the floor holding at - offset (even-odd), -1 if none
    face_of(rooms, floor, at, n)           M2, M9: (room index, face index) of the nearest face key within 0.05 m whose
                                           normal is within 5 degrees, None if none
    match_finishes(rooms, offset, rules, finishes, known=None)   M1 - M10: {'rooms': {id: {floor, walls, ceiling}},
                                           'faces': {'<id>#<i>': key}, 'unmatched': {'rooms': [...], 'faces': [...]}}
"""
from __future__ import annotations

import math
import re
from collections.abc import Collection, Mapping, Sequence
from typing import Any

FACE_NEAR = 0.05
FACE_TURN_DEG = 5
EPS = 1e-9
_UPPER = re.compile(r'[A-Z]')
_SPLIT = re.compile('[^a-z0-9\u0080-\U0010ffff]+')


def name_words(name: str) -> list[str]:
    return [w for w in _SPLIT.split(_UPPER.sub(lambda m: m.group(0).lower(), name)) if w]


def rule_of(name: str, rules: Sequence[Mapping[str, Any]]) -> Mapping[str, Any] | None:
    words = name_words(name)
    for r in rules:
        if not r.get('words'):
            continue
        if any(isinstance(w, str) and w and any(x.startswith(w) for x in words) for w in r['words']):
            return r
    return next((r for r in rules if not r.get('words')), None)


def inside_ring(ring: Sequence[Sequence[float]], x: float, y: float) -> bool:
    c = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def room_index_of(rooms: Sequence[Mapping[str, Any]], offset: Sequence[float], floor: str, at: Sequence[float]) -> int:
    x, y = at[0] - offset[0], at[1] - offset[1]
    for i, r in enumerate(rooms):
        if r['floor'] == floor and inside_ring(r['o'], x, y) and not any(inside_ring(h, x, y) for h in r.get('h') or ()):
            return i
    return -1


def face_of(rooms: Sequence[Mapping[str, Any]], floor: str, at: Sequence[float], n: Sequence[float]) -> tuple[int, int] | None:
    ln = math.hypot(n[0], n[1])
    if not ln > 0:
        return None
    cos_max = math.cos(math.pi * FACE_TURN_DEG / 180) - EPS
    best: tuple[int, int] | None = None
    best_d = math.inf
    for ri, r in enumerate(rooms):
        if r['floor'] != floor:
            continue
        for fi, f in enumerate(r.get('faces') or ()):
            d = math.hypot(f['at'][0] - at[0], f['at'][1] - at[1])
            if d > FACE_NEAR + EPS:
                continue
            lf = math.hypot(f['n'][0], f['n'][1])
            if not lf > 0 or (f['n'][0] * n[0] + f['n'][1] * n[1]) / (lf * ln) < cos_max:
                continue
            if d < best_d:
                best, best_d = (ri, fi), d
    return best


def match_finishes(rooms: Sequence[Mapping[str, Any]], offset: Sequence[float], rules: Sequence[Mapping[str, Any]],
                   finishes: Mapping[str, Any] | None, known: Collection[str] | None = None) -> dict[str, Any]:
    def ok(k: Any) -> bool:
        return isinstance(k, str) and (known is None or k in known)

    shows: list[dict[str, str | None]] = []
    for r in rooms:
        row = rule_of(r.get('name') or '', rules) or {}
        shows.append({m: row.get(m) if ok(row.get(m)) else None for m in ('floor', 'walls', 'ceiling')})
    unmatched: dict[str, list[int]] = {'rooms': [], 'faces': []}
    for i, e in enumerate((finishes or {}).get('rooms') or ()):
        ri = room_index_of(rooms, offset, e['floor'], e['at'])
        if ri < 0:
            unmatched['rooms'].append(i)
            continue
        for member, own in (('floor', 'floorFinish'), ('walls', 'wallFinish'), ('ceiling', 'ceilingFinish')):
            if ok(e.get(own)):
                shows[ri][member] = e[own]
    faces: dict[str, str] = {}
    for i, e in enumerate((finishes or {}).get('faces') or ()):
        hit = face_of(rooms, e['floor'], e['at'], e['n'])
        if hit is None:
            unmatched['faces'].append(i)
            continue
        if ok(e.get('finish')):
            faces[f'{rooms[hit[0]]["id"]}#{hit[1]}'] = e['finish']
    return {'rooms': {r['id']: shows[i] for i, r in enumerate(rooms)}, 'faces': faces, 'unmatched': unmatched}
