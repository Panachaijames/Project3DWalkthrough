"""O1: the door finder's second round on whole drawings (docs/doors/DESIGN.md DR-3.2, DR-3.6, DR-3.7, DR-3.8, DR-3.2.5;
DRA-8, DRA-9, DRA-10, DRA-17, DRA-18, DRA-19, DRA-20). Heavy: the drawings are built in this process, in module
fixtures that hold the machine run lock while they build (a heavy test holds it while it runs: the lock is not
re-entrant, so no test body builds).

* The synthetic door drawings (tools/doors/make-door-dxf.py, read by the app's reader):
  - DRA-9: "Not a door" (one SetAside per key of the card's ref, floorPast true, in one change): after the rebuild the
    card is gone and the opening count is the same (fill, lines-across, folded);
  - DRA-10: "Set aside the N lines across it" on lines-across (the card's ref.across, floorPast false, as the Set aside
    button): after the rebuild the door is found, by both finders.
* The real drawings with door finder 2 (fixtures/upload/settings/*-doors.json over the reference caches), beside the
  session's first-finder builds of the same drawings (*-rooms.json; conftest.py):
  - the house (DRA-17): no piece of plate north of the upper floor's east facade over 0.05 m2 any more (today 8); the
    ground floor's shower is a space of its own (1.8 m2); the first finder's build is today's (the rooms golden's rows);
  - the bank (DRA-19): one room-open note at Level 2's north stair, none with the first finder; with the owner's
    railing role (A-FLOR-HRAL-MBND railing, the Layers step's suggestion) the design expects one on Level 1 too; the
    model is BANK_NEW_RULE_SHA1 (OI's test_bank_new_draft_v2 expects it);
  - the Revit suite, layer 0 declared (DRA-18): its records equal detector/output_v2's (15 of 16 with one extra), the
    closings between the armchairs (today's 3, 4 and 5) and the 0.56 m bridge gone, today's closings 1, 2 and the 1.99 m
    doorway kept, no single-line flag on a furniture item, one loose-furniture flag; and first-run (not declared) and
    the owner's roles (the Layers step's suggestion: layer 0 other);
  - DRA-8: the door-symbol flags per floor of each against the design's bars (bank 0 / 0, house at most 2 / 1 check,
    the Revit suite 1 check (SR-03) and at most 2 info, the owner's roles 0 check and the note);
  - DRA-20: a "Not an opening" fix on the suite's passage 016 of a first-finder draft, built with door finder 2 (which
    no longer finds that passage: rule f) raises fix-unmatched; without it, no such flag.
  Printed for OI's note (run with -s): per floor the door-symbol cards (check / info), the loose-furniture items, the
  closings and the single-line flags, door finder 2 beside the first.
"""
from __future__ import annotations

import json

import pytest
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

import kit
import rooms_kit
from test_o1_helpers import build_plan, door_plan, door_settings, flags_by, set_aside
from test_r_rooms_golden import BANK_NEW_RULE_SHA1, PINS, summary
from test_u3_helpers import model_bytes, reader_cache, run_build, sha1, write_and_check
from walkthrough_builder import contracts, oslock
from walkthrough_builder import roles as RL
from walkthrough_builder.build import fixes as FX
from walkthrough_builder.build.bank import SLAB_EDGE
from walkthrough_builder.out import overlay as OV

pytestmark = pytest.mark.heavy


# ------------------------------------------------------------------------------------- the synthetic drawings (DRA-9, 10)
@pytest.fixture(scope='module')
def synthetic(tmp_path_factory) -> dict:
    """fill, lines-across and folded built with door finder 2; then each again with "Not a door" applied (the card's
    keys set aside, floorPast true), and lines-across with its lines across set aside, with each finder."""
    tmp = tmp_path_factory.mktemp('o1-plans')
    plans = {v: door_plan(v, tmp / v) for v in ('fill', 'lines-across', 'folded')}
    out = {'plans': plans, 'before': {}, 'not-a-door': {}, 'across': {}}
    with oslock.hold():
        for v, plan in plans.items():
            out['before'][v] = b = build_plan(plan, door_settings(plan), tmp / f'{v}-before')
            cards = flags_by(b['flags'], 'door-symbol')
            s = door_settings(plan)
            s['fixes']['setAside'] = set_aside(plan, cards[0]['ref']['keys'], floor_past=True) if cards else []
            out['not-a-door'][v] = build_plan(plan, s, tmp / f'{v}-not-a-door')
        plan = plans['lines-across']
        across = flags_by(out['before']['lines-across']['flags'], 'door-symbol')[0]['ref']['across']
        for finder in ('v2', 'v1'):
            s = door_settings(plan, finder)
            s['fixes']['setAside'] = set_aside(plan, across, floor_past=False)
            out['across'][finder] = build_plan(plan, s, tmp / f'across-{finder}')
    return out


def records(b: dict) -> list[tuple]:
    return [(o['record']['kind'], o['record']['subtype'], tuple(o['record']['a']), tuple(o['record']['b']))
            for o in b['res']['detector']['L1']]


def test_not_a_door_clears_the_flag(synthetic) -> None:
    """DRA-9: one SetAside per key of the card's ref, floorPast true; after the rebuild no card, the same openings."""
    for v in ('fill', 'lines-across', 'folded'):
        before, after = synthetic['before'][v], synthetic['not-a-door'][v]
        (card,) = flags_by(before['flags'], 'door-symbol')
        assert before['problems'] == after['problems'] == [], v
        assert not flags_by(after['flags'], 'door-symbol'), v
        assert len(after['res']['model']['openings']) == len(before['res']['model']['openings']), v
        assert after['res']['report']['floors']['L1']['doorSymbols'] == [], v
        rows = after['res']['report']['fixes']['setAside']
        assert [r['matchedBy'] for r in rows] == ['key'] * len(card['ref']['keys']), v
        assert all(f['floorPast'] is True for f in after['settings']['fixes']['setAside']), v


def test_lines_across_button(synthetic) -> None:
    """DRA-10: "Set aside the 2 lines across it" (floorPast false): the door is found, by both finders."""
    plan = synthetic['plans']['lines-across']
    before = synthetic['before']['lines-across']
    (card,) = flags_by(before['flags'], 'door-symbol')
    assert sorted(card['ref']['across']) == sorted(plan['items']['partition']['across'])
    assert 'set aside the 2 lines across it' in card['detail']
    want = ('door', 'hinged single', (5.0, 3.0), (5.0, 3.9))
    assert want not in records(before)
    for finder, b in synthetic['across'].items():
        assert b['problems'] == [] and want in records(b), finder
        assert all(f['floorPast'] is False for f in b['settings']['fixes']['setAside'])
    assert not flags_by(synthetic['across']['v2']['flags'], 'door-symbol')
    assert synthetic['across']['v2']['res']['report']['floors']['L1']['doorSymbols'] == []


# --------------------------------------------------------------------------------------------- the real drawings
def doors_settings(name: str) -> dict:
    return json.loads((rooms_kit.SETTINGS / f'{name}-doors.json').read_text(encoding='utf-8'))


def suggested_suite_roles() -> dict[str, str]:
    """The owner's draft roles of 12 Nov (layer 0 other): the Layers step's suggestion for the Revit suite."""
    dr = json.loads((reader_cache('suite-revit') / 'drawing.json').read_text(encoding='utf-8'))
    sg = contracts.suggest([dr], None)
    return {n: (v.get('role') if v.get('role') in RL.STAFF_ROLES else RL.DEFAULT_ROLE) for n, v in sg['layers'].items()}


def real_build(name: str, s: dict, ref, tmp) -> dict:
    sources = rooms_kit.rooms_sources(name, s, ref)
    project = rooms_kit.ROOMS_BUILDS[name]
    res, logs = run_build(s, sources, tmp / 'build', project)
    written, problems = write_and_check(res, s, sources, tmp / 'out', project)
    ov = json.loads(written['overlay.json'].read_bytes())
    return {'res': res, 'logs': logs, 'problems': problems, 'overlay': ov, 'flags': ov['flags'], 'settings': s}


@pytest.fixture(scope='module')
def v2(ref, ref_r0, suite_revit_rooms, tmp_path_factory) -> dict[str, dict]:
    """The real drawings built with door finder 2 (the lock held while they build)."""
    tmp = tmp_path_factory.mktemp('o1-drawings')
    v1_016 = next(o['record'] for o in suite_revit_rooms['res']['detector']['L1'] if o['record']['id'] == 'L1-016')
    cases = {'house': ('house', doors_settings('house')), 'bank': ('bank', doors_settings('bank'))}
    railing = doors_settings('bank')
    railing['layers']['A-FLOR-HRAL-MBND'] = 'railing'
    cases['bank-railing'] = ('bank', railing)
    cases['suite-declared'] = ('suite-revit', doors_settings('suite-revit'))
    first = doors_settings('suite-revit')
    del first['wallsWithFurniture']
    cases['suite-first'] = ('suite-revit', first)
    owner = doors_settings('suite-revit')
    owner['layers'] = suggested_suite_roles()
    del owner['wallsWithFurniture']
    cases['suite-owner'] = ('suite-revit', owner)
    fix016 = json.loads(json.dumps(first))
    fix016['fixes']['openings'] = [{'floor': 'L1', 'a': v1_016['a'], 'b': v1_016['b'], 'kind': 'none', 'head': None,
                                    'sill': None}]
    cases['suite-016'] = ('suite-revit', fix016)
    out = {}
    with oslock.hold():
        for case, (name, s) in cases.items():
            out[case] = real_build(name, s, ref, tmp / case)
        # OR (R5-1): the house's upper door on a one-line partition, added by hand on its span ("Add a door here")
        row = upper_line_door(out['house'])
        added = json.loads(json.dumps(doors_settings('house')))
        added['fixes']['addedOpenings'] = [{'floor': 'upper', 'a': row['span'][0], 'b': row['span'][1], 'kind': 'door',
                                            'head': None, 'sill': None}]
        out['house-added'] = real_build('house', added, ref, tmp / 'house-added')
    out['v1-016'] = v1_016
    return out


def upper_line_door(b: dict) -> dict:
    """The house's upper door that stands on a partition drawn as one wall line (R5-1: XR_L44 Plan$0$A-DOOR, hinge
    (83.08, 14.66), its 0.70 m span along the single line at x 83.07)."""
    (row,) = [r for r in b['res']['report']['floors']['upper']['doorSymbols'] if r['role'] == 'door']
    return row


def sheet_polys(res: dict, key: str, kinds) -> list[Polygon]:
    t = res['floors_frame'][key]['toSheet']
    return [Polygon([(x + t[0], y + t[1]) for x, y in p['o']], [[(x + t[0], y + t[1]) for x, y in h] for h in p.get('h') or []])
            for p in res['model']['parts'] if p['floor'] == key and p['kind'] in kinds]


def floor_counts(res: dict, flags: list[dict]) -> dict[str, dict]:
    out = {}
    for key, fl in res['report']['floors'].items():
        ds = [f for f in flags if f['floor'] == key and f['kind'] == 'door-symbol']
        out[key] = {'doorSymbol': {'check': sum(f['severity'] == 'check' for f in ds), 'info': sum(f['severity'] == 'info' for f in ds)},
                    'looseFurniture': (fl.get('looseFurniture') or {}).get('items', 0),
                    'closings': len(fl['slab']['closings']),
                    'singles': sum(1 for f in flags if f['floor'] == key and f['kind'] == 'single-line'),
                    'stairNotes': sum(1 for r in fl['rooms']['open'] if r.get('why') == 'stair room')}
    return out


def v1_flags(b: dict) -> list[dict]:
    """The overlay's flags of a session build (the first finder), made as write_outputs makes them."""
    from test_u3_helpers import build_ctx
    return OV.overlay(b['res'], build_ctx(b['settings'], b['sources'], b['tmp'], b['project']))['flags']


def test_door_symbol_counts(v2, house_rooms, bank_rooms, suite_revit_rooms) -> None:
    """DRA-8 per floor, and the counts OI's note lists (door finder 2 beside the first)."""
    for case, b in v2.items():
        if case != 'v1-016':
            assert b['problems'] == [], case
    counts = {case: floor_counts(b['res'], b['flags']) for case, b in v2.items() if case != 'v1-016'}
    before = {name: floor_counts(b['res'], v1_flags(b)) for name, b in (('house', house_rooms), ('bank', bank_rooms),
                                                                            ('suite', suite_revit_rooms))}
    print('\nper floor, door finder 2:', json.dumps(counts))
    print('per floor, the first finder:', json.dumps(before))
    for key in ('L1', 'L2'):
        assert counts['bank'][key]['doorSymbol'] == {'check': 0, 'info': 0}, key
    assert counts['house']['ground']['doorSymbol']['check'] <= 2 and counts['house']['upper']['doorSymbol']['check'] <= 1
    for case in ('suite-declared', 'suite-first'):
        assert counts[case]['L1']['doorSymbol']['check'] == 1 and counts[case]['L1']['doorSymbol']['info'] <= 2, case
    assert counts['suite-owner']['L1']['doorSymbol'] == {'check': 0, 'info': 1}
    (note,) = flags_by(v2['suite-owner']['flags'], 'door-symbol')
    assert note['at'] is None and note['title'].endswith('stand in no wall') and note['ref']['keys']
    for name in ('house', 'bank', 'suite'):
        for key, c in before[name].items():
            assert c['doorSymbol'] == {'check': 0, 'info': 0} and c['looseFurniture'] == 0 and c['stairNotes'] == 0, (name, key)


def test_house_door_on_a_single_line(v2) -> None:
    """OR (R5-1): the house's upper door stands on a partition drawn as one wall line, which the detector's wall solid
    does not hold (nearWall 0.30 m). It gets a check card with "Add a door here" (no longer the floor note pointing at
    the Layers step), and the door added on its span is cut through the single-line wall item: the row is answered, no
    card is left, and no single wall part stands in the doorway."""
    row = upper_line_door(v2['house'])
    assert row['atLine'] is True and row['nearWall'] > 0.10 and row['across'] == []
    cards = [f for f in flags_by(v2['house']['flags'], 'door-symbol') if f['floor'] == 'upper']
    assert [(f['severity'], f['title'], f['at'] is not None) for f in cards] == [('check', 'A door symbol got no opening', True)]
    assert 'a wall drawn as a single line' in cards[0]['detail'] and 'add a door here' in cards[0]['detail']
    after = v2['house-added']
    assert after['problems'] == []
    assert after['res']['report']['fixes']['addedOpenings'] == [{'fix': 0, 'matched': 'upper-A01'}]
    upper = next(f for f in after['overlay']['floors'] if f['key'] == 'upper')
    (o,) = [x for x in upper['openings'] if x['id'] == 'upper-A01']
    assert o['kind'] == 'door' and o['fixed'] is True
    assert upper_line_door(after)['answered'] is True
    assert not [f for f in flags_by(after['flags'], 'door-symbol') if f['floor'] == 'upper']
    assert not [f for f in after['flags'] if f['kind'] == 'fix-unmatched']
    mid = ((row['span'][0][0] + row['span'][1][0]) / 2, (row['span'][0][1] + row['span'][1][1]) / 2)
    singles = lambda r: [p for p in sheet_polys(r, 'upper', ('single',)) if p.distance(Point(mid)) < 0.05]  # noqa: E731
    assert singles(v2['house']['res']), 'before: the single-line wall stands in the doorway'
    assert not singles(after['res']), 'after: the door is cut through it'


def upper_north_pieces(res: dict) -> list[float]:
    """The pieces of the house's upper plate (the slab less its 3 cm edge) over 0.05 m2 north of its east facade (the
    outer face of its walls and lintels east of x 107.5 m; the west wing reaches further north, x < 107.1 m)."""
    walls = [p for p in sheet_polys(res, 'upper', ('wall', 'lintel')) if p.bounds[0] > 107.5]
    facade = max(p.bounds[3] for p in walls)
    plate = unary_union(sheet_polys(res, 'upper', ('slab',))).buffer(-SLAB_EDGE, join_style='mitre')
    north = plate.intersection(box(107.1, facade, 1e4, 1e4))
    return sorted(round(p.area, 3) for p in getattr(north, 'geoms', [north]) if not p.is_empty and p.area > 0.05)


def test_house_swings(v2, house_rooms) -> None:
    """DRA-17: FID-2 on the house. The casement sashes and door leaves drawn on the window layer outside the upper
    floor's north facade no longer close slivers of floor; the ground floor's shower is a space of its own."""
    today, new = house_rooms['res'], v2['house']['res']
    assert summary(today) == PINS['house']['floors'], 'the first finder: today\'s build'
    assert len(upper_north_pieces(today)) == 8
    assert upper_north_pieces(new) == []
    fl = new['report']['floors']
    assert fl['upper']['slab']['plate'] == pytest.approx(447.5, abs=0.5) and today['report']['floors']['upper']['slab']['plate'] == 450.9
    def spaces(r):                                     # the ground floor's spaces in its sheet frame
        t = r['floors_frame']['ground']['toSheet']
        return [(s['area'], Polygon([(x + t[0], y + t[1]) for x, y in s['o']])) for s in r['model']['spaces']
                if s['floor'] == 'ground']
    shower = [g for a, g in spaces(new) if a == 1.8]
    assert len(shower) == 1, 'the shower is reported'
    host = [a for a, g in spaces(today) if g.buffer(0.05).contains(shower[0])]
    assert host == [7.8], 'today it was part of a 7.8 m2 space'
    assert fl['ground']['rooms']['spaces'] == today['report']['floors']['ground']['rooms']['spaces'] + 1


def test_bank_stair_note(v2, bank_rooms) -> None:
    """DRA-19: one room-open info at Level 2's north stair with door finder 2; none with the first."""
    notes = [f for f in v2['bank']['flags'] if f['kind'] == 'room-open' and f['title'] == OV.STAIR_NOTE_TITLE]
    assert [(f['floor'], f['severity']) for f in notes] == [('L2', 'info')]
    # OR (R5-3): "A stair's space has no door", and a double-click that works (in Orbit, on its floor)
    assert notes[0]['detail'].startswith('The ') and 'In Orbit, double-click its floor to walk there.' in notes[0]['detail']
    x, y = notes[0]['at']
    l2_walls = unary_union(sheet_polys(v2['bank']['res'], 'L2', ('wall',)))
    print('\nthe bank\'s stair note at', notes[0]['at'], 'L2 walls', [round(v, 2) for v in l2_walls.bounds])
    assert y >= l2_walls.bounds[3] - 1.5, 'on the north strip (outside the north facade)'
    for key, fl in bank_rooms['res']['report']['floors'].items():
        assert not any(r.get('why') == 'stair room' for r in fl['rooms']['open']), key
    assert sha1(model_bytes(v2['bank']['res']['model'])) == BANK_NEW_RULE_SHA1
    railing = floor_counts(v2['bank-railing']['res'], v2['bank-railing']['flags'])
    print('\nthe bank with A-FLOR-HRAL-MBND railing (the owner\'s role): stair notes per floor',
          {k: c['stairNotes'] for k, c in railing.items()})
    assert {k: c['stairNotes'] for k, c in railing.items()} == {'L1': 1, 'L2': 1}, 'DR-3.8: also one on Level 1'


def test_suite_declared(v2, suite_revit_rooms) -> None:
    """DRA-18: layer 0 declared as also holding loose furniture."""
    b, today = v2['suite-declared'], suite_revit_rooms['res']
    ref = json.loads((kit.PROJECT / 'detector' / 'output_v2' / 'suite_revit_openings.json').read_text(encoding='utf-8'))
    strip = lambda rs: [{k: v for k, v in r.items() if k not in ('id', 'floor')} for r in rs]  # noqa: E731
    assert strip([o['record'] for o in b['res']['detector']['L1']]) == strip(ref['openings']), '15 of 16, one extra'
    was = today['report']['floors']['L1']['slab']['closings']
    now = b['res']['report']['floors']['L1']['slab']['closings']
    print('\nthe suite\'s closings, the first finder:', json.dumps(was))
    print('the suite\'s closings, layer 0 declared:', json.dumps(now))
    same = lambda c, d: max(abs(c['a'][0] - d['a'][0]), abs(c['a'][1] - d['a'][1]), abs(c['b'][0] - d['b'][0]),  # noqa: E731
                            abs(c['b'][1] - d['b'][1])) <= 0.005
    assert len(was) == 7 and was[6]['kind'] == 'bridge' and abs(was[6]['width'] - 0.555) < 0.01
    gone = [was[2], was[3], was[4], was[6]]                                    # between the armchairs, and the bridge
    kept = [was[0], was[1], was[5]]
    assert not any(same(c, d) for c in gone for d in now)
    assert all(any(same(c, d) for d in now) for c in kept)
    new = [d for d in now if not any(same(c, d) for c in was)]
    print('new closings:', json.dumps(new))
    lf = b['res']['report']['floors']['L1']['looseFurniture']
    assert lf['items'] == 1634 and lf['layers'] == {'0': 1634} and lf['declared'] == ['0']
    (flag,) = flags_by(b['flags'], 'loose-furniture')
    assert flag['severity'] == 'info' and len(flag['ref']['keys']) == 1634
    furniture = set(lf['keys'])
    singles = flags_by(b['flags'], 'single-line')
    assert not any(set(f['ref'].get('keys') or []) & furniture for f in singles), 'no single line on a furniture item'
    assert len(singles) < sum(1 for f in v1_flags(suite_revit_rooms) if f['kind'] == 'single-line')


def test_unmatched_opening_fix_after_v2(v2, suite_revit_rooms) -> None:
    """DRA-20: the first finder's passage 016 (the mouth in front of SR-15) takes a "Not an opening" fix; door finder 2
    finds no such passage (rule f), so the fix matches nothing and says so; without the fix there is no such flag."""
    rec = v2['v1-016']
    assert rec['kind'] == 'passage'
    v1_records = [o['record'] for o in suite_revit_rooms['res']['detector']['L1']]
    fix = v2['suite-016']['settings']['fixes']['openings'][0]
    assert FX.match_openings(v1_records, [(0, fix)]) == {0: v1_records.index(rec)}, 'the first finder: it matches'
    b = v2['suite-016']
    assert b['res']['report']['fixes']['openings'] == [{'fix': 0, 'matched': None}]
    flags = [f for f in flags_by(b['flags'], 'fix-unmatched') if f['title'] == 'An opening fix matches no opening']
    assert len(flags) == 1 and flags[0]['ref'] == {'fix': 0}
    assert not [f for f in flags_by(v2['suite-first']['flags'], 'fix-unmatched')]
