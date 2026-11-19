"""O1: the overlay's flags of the door finder's second round (docs/doors/DESIGN.md DR-3.1.5, DR-3.2, DR-3.5.3, DR-3.7,
DR-3.8; DRA-8, DRA-12, DRA-15, DRA-19), on report rows made by hand (out/overlay.py's functions; no build).

* door-symbol (DRA-8): one check card per door-role symbol at a wall (nearWall <= 0.10 m) and at no found opening
  (nearOpening > 0.15 m), a swing with a leaf, a sliding leaf or a folded chain; an info card for a swing with no leaf;
  a folded chain with why 'no-gap' is a check card whatever its nearWall (the main session's decision after OD's gate);
  one info note per floor for the door-role symbols in no wall (no marker, the union of their boxes, all their keys);
  nothing for a window, glass or no-role symbol, for one at a found opening, or for one an added opening answered.
  `ref` = { keys, a, b (the span), across (swing and folded cards only, never a sliding leaf's: OD deviation 4) }; the
  id is door-symbol:<floor>:<12 hex of kind, keys, at>.
* loose-furniture (DR-3.7) and the extras() error (detector-skipped, info; DR-3.1.5).
* room-fix-moved (DR-3.5.3): at the fix's point, ref { room, a }, the card's words.
* room-open 'stair room' (DR-3.8): an info note with the design's words.
* fix-unmatched for an opening added by hand that finds no wall (DR-3.2.6).
* With the first finder (a report with none of the round's keys) nothing new is raised.
The end-of-round review (docs/doors/contract-issues/OR.md) changed some words on purpose and added one rule: the folded
no-gap card points at the doorway's far end (R6-2), the floor note says why and how to answer (R5-2, R6-4), the stair
note's words are true to the viewer (R5-3), the added opening's note says how to draw it (R6-1), and a symbol on a
single wall line gets a card (R5-1). After OR's delta check (D-3), a card names "add a door here" only for a span of
0.3 - 7.0 m, as the web offers the button.
"""
from __future__ import annotations

import hashlib
import json
import math

from walkthrough_builder.out import overlay as OV


def row(kind='swing', role='door', leaf=True, near_wall=0.0, near_open=2.0, why='no-leaf', keys=('A1',), at=(5.6, 3.6),
        span=((5.0, 3.0), (5.0, 3.9)), across=(), answered=False, r=0.9, layer='A-DOOR') -> dict:
    return {'kind': kind, 'keys': list(keys), 'layer': layer, 'role': role, 'hinge': [5.0, 3.0] if kind == 'swing' else None,
            'closed': None, 'open': None, 'r': r, 'sweep': 90.0 if kind == 'swing' else None, 'leaf': leaf,
            'span': [list(span[0]), list(span[1])] if span else None, 'at': list(at),
            'bbox': [at[0] - 1.5, at[1] - 1.5, at[0] + 1.5, at[1] + 1.5], 'nearWall': near_wall, 'nearOpening': near_open,
            'across': list(across), 'why': why, 'answered': answered}


def report(rows=(), loose=None, extras_error=None) -> dict:
    det = {'seconds': 0.1, 'slow': False, 'frameRowsSkipped': None, 'records': 1}
    if extras_error:
        det['extrasError'] = extras_error
    return {'doorSymbols': list(rows), 'detector': det,
            'looseFurniture': loose or {'declared': [], 'items': 0, 'layers': {}, 'keys': [], 'bbox': None}}


def sev(flags) -> list[str]:
    return [f['severity'] for f in flags]


def test_door_symbol_flags() -> None:
    """DRA-8's severity rule, row by row."""
    check = OV.door_flags('L1', report([row(leaf=True)]))
    assert sev(check) == ['check'] and check[0]['kind'] == 'door-symbol' and check[0]['title'] == 'A door symbol got no opening'
    assert sev(OV.door_flags('L1', report([row(leaf=False)]))) == ['info']
    assert sev(OV.door_flags('L1', report([row(kind='sliding leaf', why='no-gap', across=('W1', 'W2'))]))) == ['check']
    folded = OV.door_flags('L1', report([row(kind='folded leaves', why='no-gap', near_wall=0.364, span=((4.9, 5.2), (4.9, 4.5)))]))
    assert sev(folded) == ['check'] and folded[0]['title'] == 'A folded door got no opening', 'SR-03: a card'
    # OR (R6-2): the lines that close it stand at the doorway's far end, which Show takes in (the row's bbox)
    assert 'Line work at the far end of the doorway, beyond the folded leaves, may close it' in folded[0]['detail']
    assert 'select those lines, set them aside and rebuild' in folded[0]['detail']
    short = OV.door_flags('L1', report([row(kind='folded leaves', why='leaves-short', near_wall=0.364)]))
    assert sev(short) == ['info'] and short[0]['at'] is None, 'any other row 0.364 m off the wall: the floor note'
    assert OV.door_flags('L1', report([row(near_open=0.15)])) == [], 'it belongs to an opening that was found'
    assert sev(OV.door_flags('L1', report([row(near_open=0.151)]))) == ['check']
    assert sev(OV.door_flags('L1', report([row(near_open=None)]))) == ['check'], 'no opening on the floor at all'
    assert sev(OV.door_flags('L1', report([row(near_wall=0.10)]))) == ['check']
    for role in ('window', 'glass', 'none'):
        assert OV.door_flags('L1', report([row(role=role)])) == [], role
        assert OV.door_flags('L1', report([row(role=role, near_wall=0.8)])) == [], role
    assert OV.door_flags('L1', report([row(answered=True)])) == [], 'an added opening answered it'
    assert OV.door_flags('L1', report([row(answered=True, near_wall=0.8)])) == []
    # OR's delta check (D-3): "add a door here" only for a span a door added by hand can have, 0.3 - 7.0 m with the API's
    # half-millimetre slack, as the web offers the button (OR, R2-6); the card itself is raised as before
    tiny = OV.door_flags('L1', report([row(r=0.28, span=((5.0, 3.0), (5.0, 3.28)))]))
    assert sev(tiny) == ['check'] and tiny[0]['ref']['a'] == [5.0, 3.0] and tiny[0]['ref']['b'] == [5.0, 3.28]
    assert 'add a door here' not in tiny[0]['detail'] and tiny[0]['detail'].endswith('If it is not a door, set it aside.')
    across = OV.door_flags('L1', report([row(r=0.28, span=((5.0, 3.0), (5.0, 3.28)), across=('W1', 'W2'))]))[0]['detail']
    assert 'If it is a door, set aside the 2 lines across it. If it is not a door' in across
    for b, named in (((5.0, 3.2994), False), ((5.0, 3.2996), True), ((5.0, 3.3), True), ((12.0, 3.0), True),
                     ((12.0004, 3.0), True), ((12.0006, 3.0), False), ((5.0, 10.2), False)):
        card = OV.door_flags('L1', report([row(span=((5.0, 3.0), b))]))[0]
        assert ('add a door here' in card['detail']) is named, (b, math.dist((5.0, 3.0), b))


def test_the_cards_ref_marker_and_id() -> None:
    swing = OV.door_flags('L1', report([row(across=('W1', 'W2'))]))[0]
    assert swing['ref'] == {'keys': ['A1'], 'a': [5.0, 3.0], 'b': [5.0, 3.9], 'across': ['W1', 'W2']}
    assert swing['at'] == [5.6, 3.6] and swing['bbox'] == [4.1, 2.1, 7.1, 5.1]
    what = {'kind': 'swing', 'keys': ['A1'], 'at': [5.6, 3.6]}
    h = hashlib.sha1(json.dumps(what, sort_keys=True, ensure_ascii=False).encode('utf-8')).hexdigest()[:12]
    assert swing['id'] == f'door-symbol:L1:{h}'
    assert 'set aside the 2 lines across it or add a door here' in swing['detail']
    assert 'A-DOOR' in swing['detail'] and '0.90 m' in swing['detail'] and 'with a leaf' in swing['detail']
    undecided = OV.door_flags('L1', report([row(span=None, why='undecided')]))[0]
    assert undecided['ref'] == {'keys': ['A1'], 'across': []} and 'add a door here' not in undecided['detail']
    assert 'which way it closes cannot be told' in undecided['detail']
    leaf = OV.door_flags('L1', report([row(kind='sliding leaf', why='no-gap', across=('W1',))]))[0]
    assert 'across' not in leaf['ref'] and leaf['ref']['a'] == [5.0, 3.0], 'never "lines across" on a sliding leaf'
    assert leaf['title'] == 'A sliding door got no opening' and 'set aside the' not in leaf['detail']
    assert 'add a door here' not in leaf['detail'] and 'If it is not a door, set it aside.' in leaf['detail']


def test_the_floor_note() -> None:
    rows = [row(keys=('A1', 'A2'), near_wall=0.81, at=(10.0, 3.0)), row(keys=('B1',), near_wall=None, at=(20.0, 5.0)),
            row(keys=('C1',), near_wall=0.05), row(role='window', near_wall=0.9), row(near_wall=0.5, near_open=0.1)]
    got = OV.door_flags('L1', report(rows))
    assert sev(got) == ['check', 'info']
    note = got[1]
    assert note['title'] == '2 door symbols stand in no wall' and note['at'] is None
    # OR (R5-2, R6-4): why, and the three answers met on real drawings, the layer to set to wall said the right way round
    assert note['detail'] == ("2 door symbols stand in no wall: no wall is read where they stand (no leaf is drawn with the "
                              "arc). If they are doors whose wall is on a layer set to other or ignore, set that layer to "
                              "wall on the Layers step; if they are cabinets or fittings on a layer mapped as door, set that "
                              "layer to furniture; a symbol cut by the drawing's edge needs nothing.")
    assert note['ref'] == {'keys': ['A1', 'A2', 'B1']} and note['bbox'] == [8.5, 1.5, 21.5, 6.5]
    one = OV.door_flags('L1', report([row(near_wall=0.81, why='undecided')]))
    assert one[0]['title'] == '1 door symbol stands in no wall'
    assert one[0]['detail'].startswith('1 door symbol stands in no wall: no wall is read where it stands (which way it '
                                       'closes cannot be told). If it is a door whose wall')


def test_a_symbol_on_a_single_wall_line_gets_a_card() -> None:
    """OR (R5-1): a row the builder found standing on a single wall line (`atLine`) stands at a wall: a card, with Add a
    door here for a decided swing, instead of the floor note; its reason says why the finder read no wall there."""
    on_line = row(near_wall=0.302, why='leaves-short', leaf=True)
    on_line['atLine'] = True
    got = OV.door_flags('L1', report([on_line]))
    assert sev(got) == ['check'] and got[0]['at'] == [5.6, 3.6]
    assert 'it stands on a wall drawn as a single line, which the door finder reads as no wall' in got[0]['detail']
    assert 'add a door here' in got[0]['detail'] and got[0]['ref']['a'] == [5.0, 3.0]
    assert sev(OV.door_flags('L1', report([row(near_wall=0.302, why='leaves-short')]))) == ['info'], 'without it: the note'


def test_loose_furniture_and_the_extras_error() -> None:
    loose = {'declared': ['0'], 'items': 1634, 'layers': {'0': 1634}, 'keys': ['K1', 'K2'], 'bbox': [1, 2, 3, 4]}
    got = OV.door_flags('L1', report(loose=loose))
    assert len(got) == 1 and got[0]['kind'] == 'loose-furniture' and got[0]['severity'] == 'info'
    assert got[0]['title'] == 'Door finder 2 read 1,634 items of layer 0 as loose furniture, not walls'
    assert got[0]['ref'] == {'keys': ['K1', 'K2']} and got[0]['at'] is None and got[0]['bbox'] == [1, 2, 3, 4]
    err = OV.door_flags('L2', report(extras_error='RuntimeError: x'))
    assert [(f['kind'], f['severity'], f['title']) for f in err] == [('detector-skipped', 'info', 'Door symbols not listed on L2')]
    assert 'RuntimeError: x' in err[0]['detail'] and err[0]['ref'] == {}


def test_the_first_finder_raises_nothing_new() -> None:
    v1 = {'detector': {'seconds': 0.1, 'slow': False, 'frameRowsSkipped': None, 'records': 3}, 'singles': []}
    assert OV.door_flags('L1', v1) == []
    fixes = {'rooms': [{'floor': 'L1', 'at': [1, 2], 'slab': 'none'}], 'openings': []}
    assert OV.fix_flags(fixes, {'rooms': [{'fix': 0, 'matched': True}]}, {'L1'}) == []


def test_room_fix_moved() -> None:
    fixes = {'rooms': [{'floor': 'L1', 'at': [8.5, 2.0], 'name': None, 'slab': 'none', 'ceiling': 'auto',
                        'of': {'area': 17.1, 'names': ['BEDROOM 2'], 'c': [2.5, 2.0], 'source': 'a' * 40}},
                       {'floor': 'L1', 'at': [14.5, 2.0], 'slab': 'none'}]}
    moved = {'area': [17.1, 24.6], 'names': [['BEDROOM 2'], ['STORE']], 'to': [2.5, 2.0], 'room': 'L1-R002', 'lands': 'room',
             'centre': 6.0, 'why': ['area', 'names', 'centre']}
    rep = {'rooms': [{'fix': 0, 'matched': True, 'moved': moved}, {'fix': 1, 'matched': True}]}
    got = OV.fix_flags(fixes, rep, {'L1'})
    assert [(f['kind'], f['severity'], f['floor']) for f in got] == [('room-fix-moved', 'check', 'L1')]
    f = got[0]
    assert f['title'] == 'A room fix lands in a different room' and f['at'] == [8.5, 2.0]
    assert f['ref'] == {'room': 'L1-R002', 'a': [2.5, 2.0]}
    assert f['detail'] == ('Made for a room of 17.1 m² named BEDROOM 2; here it lands in a room of 24.6 m² named STORE (has '
                           'the drawing moved?). It is not applied until you keep it, move it or remove it.')
    unnamed = dict(moved, names=[[], []], to=None, room='L1-R003', centre=12.0, why=['centre'], area=[17.1, 17.1])
    g = OV.fix_flags(fixes, {'rooms': [{'fix': 0, 'matched': True, 'moved': unnamed}]}, {'L1'})[0]
    assert g['ref'] == {'room': 'L1-R003'} and 'centre is now 12.0 m away' in g['detail']
    assert g['detail'].endswith('until you keep it or remove it.')
    plate = dict(moved, room=None, lands='plate', to=None, names=[['BEDROOM 2'], []])
    h = OV.fix_flags(fixes, {'rooms': [{'fix': 0, 'matched': True, 'moved': plate}]}, {'L1'})[0]
    assert h['ref'] == {} and 'here it lands in 24.6 m² of floor in no room (has' in h['detail']


def test_stair_room_note() -> None:
    """DR-3.8: rooms.open's 'stair room' row -> one room-open info flag with the design's words (a v2 floor's report)."""
    rep = {'slab': {'plate': 300.0, 'unfloored': [], 'closings': [], 'holes': []},
           'rooms': {'open': [{'name': '', 'at': [3.0, 9.0], 'area': 4.5, 'why': 'stair room'}], 'several': []},
           'stairways': [], 'stairClash': []}
    got = OV.rooms_flags('L2', rep, {'spaces': []}, [], 'Level 2', lambda p: p)
    # OR (R5-3): words true to the viewer (its double-click walks in Orbit only; a stair kept as lines has only its floor)
    assert [(f['kind'], f['severity'], f['title']) for f in got] == [('room-open', 'info', "A stair's space has no door")]
    assert got[0]['detail'] == ('The 4.5 m² at this stair has no door or passage onto it: the drawing may be missing one. In '
                                'Orbit, double-click its floor to walk there.')
    assert got[0]['at'] == [3.0, 9.0] and got[0]['ref'] == {}


def test_an_added_opening_that_finds_no_wall() -> None:
    fixes = {'addedOpenings': [{'floor': 'L1', 'a': [5.0, 3.0], 'b': [5.0, 3.9], 'kind': 'door', 'head': None, 'sill': None},
                               {'floor': 'L1', 'a': [7.0, 5.0], 'b': [7.9, 5.0], 'kind': 'window', 'head': None, 'sill': None}]}
    rep = {'addedOpenings': [{'fix': 0, 'matched': 'L1-A01'}, {'fix': 1, 'matched': None}]}
    got = OV.fix_flags(fixes, rep, {'L1'})
    assert [(f['kind'], f['severity'], f['title']) for f in got] == [('fix-unmatched', 'check', 'An added opening finds no wall')]
    assert got[0]['ref'] == {'fix': 1, 'a': [7.0, 5.0], 'b': [7.9, 5.0]} and got[0]['at'] == [7.45, 5.0]
    assert got[0]['detail'].startswith('The window added by hand at (7.45, 5.00) finds no wall within 0.3 m')
    assert got[0]['detail'].endswith('Draw it along the wall, from one side of the opening to the other: the line is its '
                                     'width.'), 'OR (R6-1): how the builder reads the line'
