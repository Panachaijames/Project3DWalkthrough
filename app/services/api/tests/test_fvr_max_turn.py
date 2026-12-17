"""The review FVR, R1-1 (14 Dec 2026): a file read back from 3ds Max keeps a box's real turn.

The 3ds Max script writes a turn folded into [0, 180) ([0, 90) for a square), while the app keeps a place's real turn in
[0, 360) since R1-6 (7e5e62c). Before the fix, taking 3ds Max's place copied its folded turn, so a chair staff had turned to
270 came back at 90 when the 3D team only moved it, and its library model faced backwards. Now the app's real turn is kept
and only 3ds Max's change within the fold is added (max_send.real_turn). Reproduced first by the review's probe
(.claude/scratch/fv/fvr/R1/t/test_r1_probe.py), which failed with "the real turn 270 was replaced by 90.0".
"""
from __future__ import annotations

import copy
import json
import math

import pytest

from kit import FIXTURES
from walkthrough_api.max_send import real_turn

URL = '/api/projects/bank-sampeng/versions'
SEND = FIXTURES / 'boxes' / 'max-send'
EMPTY5 = {'kindEdits': {}, 'addedKinds': [], 'addedBoxes': [], 'lastAdded': {}, 'maxScenes': {}}
CHAIR = 'L1-seat-004'                                   # drawn at 90; moved.json moves it 1 m east and 0.5 m north


def _save_place(client, rot: float) -> None:
    place = {'x': -2.147, 'y': 1.168, 'rot': rot, 'w': 0.613, 'd': 0.535}
    r = client.put(f'{URL}/2/furniture-heights', json={'heights': {}, 'pieceEdits': {CHAIR: {'place': place}}, **EMPTY5})
    assert r.status_code == 200, r.text[:300]
    assert r.json()['pieceEdits'][CHAIR]['place']['rot'] == rot


def _send(client, turn_deg: float | None = None) -> dict:
    f = json.loads((SEND / 'moved.json').read_text(encoding='utf-8'))
    if turn_deg is not None:                            # the chair turned in 3ds Max to `turn_deg` (its axes rows)
        f = copy.deepcopy(f)
        row = next(r for r in f['rows'] if r['id'] == CHAIR)
        c, s = math.cos(math.radians(turn_deg)), math.sin(math.radians(turn_deg))
        row['tm'][0] = [c, s, 0.0]
        row['tm'][1] = [-s, c, 0.0]
    r = client.post(f'{URL}/2/furniture-max-send', json={'file': f})
    assert r.status_code == 200, r.text[:300]
    return r.json()


def _row(answer: dict) -> dict:
    return next(x for x in answer['rows'] if x['id'] == CHAIR)


def test_a_box_only_moved_in_3ds_max_keeps_its_real_half_turn(client) -> None:
    _save_place(client, 270.0)                          # staff turned the chair by 180: the record keeps 270 (R1-6)
    a = _send(client)                                   # the script wrote 90; the team only moved it
    got = a['proposed']['pieceEdits'][CHAIR]['place']
    assert got['rot'] == 270.0
    assert (got['x'], got['y']) == (-1.147, 1.668)
    assert _row(a)['what'] == ['moved']


def test_a_turn_made_in_3ds_max_is_added_to_the_real_turn(client) -> None:
    _save_place(client, 270.0)
    a = _send(client, turn_deg=100.0)                   # the script wrote 90; the team turned it 10 degrees
    assert a['proposed']['pieceEdits'][CHAIR]['place']['rot'] == 280.0
    assert 'turned' in _row(a)['what']


def test_a_box_whose_turn_needs_no_fold_reads_as_before(client) -> None:
    a = _send(client)                                   # no edit in the app: the drawn turn 90, nothing folded
    assert a['proposed']['pieceEdits'][CHAIR]['place']['rot'] == 90.0
    a = _send(client, turn_deg=75.0)
    assert a['proposed']['pieceEdits'][CHAIR]['place']['rot'] == 75.0


@pytest.mark.parametrize(('app', 'mx', 'want'), [
    ((270.0, 0.6, 0.5), (90.0, 0.6, 0.5), 270.0),      # only folded apart: the app's turn exactly
    ((270.0, 0.6, 0.5), (90.2, 0.6, 0.5), 270.0),      # within the 0.5 degree tolerance: the app's exactly
    ((270.0, 0.6, 0.5), (100.0, 0.6, 0.5), 280.0),     # +10 in 3ds Max
    ((270.0, 0.6, 0.5), (80.0, 0.6, 0.5), 260.0),      # -10 in 3ds Max
    ((5.0, 0.6, 0.5), (175.0, 0.6, 0.5), 355.0),       # -10 across 0
    ((90.0, 0.8, 0.8), (0.0, 0.8, 0.8), 90.0),         # a square at 90 written as 0: kept
    ((90.0, 0.8, 0.8), (10.0, 0.8, 0.8), 100.0),       # a square turned +10
    ((200.0, 0.6, 0.5), (110.0, 0.6, 0.5), 290.0),     # a quarter turn in 3ds Max (not a fold): added
])
def test_real_turn(app, mx, want) -> None:
    pa = {'x': 0.0, 'y': 0.0, 'rot': app[0], 'w': app[1], 'd': app[2], 'floor': 'L1'}
    pm = {'x': 0.0, 'y': 0.0, 'rot': mx[0], 'w': mx[1], 'd': mx[2], 'floor': 'L1'}
    assert real_turn(pa, pm) == want
