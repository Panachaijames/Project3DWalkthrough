"""OI: the door finder's second round, the provisional references of door finder 2 (docs/doors/DESIGN.md DR-5
"Provisional goldens"; DR-6.2, step OI).

The five drawings built with door finder 2 (fixtures/upload/settings/<name>-doors.json: the `-rooms` settings plus
`options.openings: 'v2'`; the Revit suite also declares layer 0 as a wall layer that holds loose furniture) and written
by U4's write_outputs with the build's moment fixed at 9 Nov 2026 12:00 UTC (test_r_old_rule.write_fixed, no version
model to diff against), as test_r_rooms_golden.py does for the new rules with the first door finder. Pinned here:
  * the sha1s of model.json, stages.json, the top view, the Max script (fixed date) and the furniture CSV;
  * per floor the rooms golden's summary row (rooms, named rooms, plate0, the holes cut and their m2, the stairs you can
    climb that leave the floor) and the round's columns: the closings, the door-symbol cards (check / info, the floor
    note counted as info), the door symbols the finder listed (every role), the loose-furniture items and the notes on
    a stair with no door.

PROVISIONAL (18 Nov 2026, OI) until the sixth drawing (DR-7.9): door finder 2's rules were shaped on these drawings;
the next held-out drawing decides whether it stays the default, and a fix round after it moves these pins on purpose
(each move explained where it is made, as test_r_rooms_golden.py's PINS note does).

The whole module is marked `acceptance` (deselected unless WT_ACCEPTANCE=1, so a plain run skips nothing): the five
builds in this process, then each again in two CHILD processes with different PYTHONHASHSEED values, which must give the
same bytes and rows, and the pinned ones. Recording: WT_RECORD_DOORS_GOLDEN=1 writes the figures of the current builder to
<WT_TMP>/doors-golden.json (copied into PINS by hand; the test is not a recorder of its own pins).
"""
from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

import kit
import rooms_kit
from test_r_old_rule import write_fixed
from test_r_rooms_golden import BANK_NEW_RULE_SHA1
from test_r_rooms_golden import summary as rooms_summary
from test_u3_helpers import csv_bytes, run_build, sha1
from walkthrough_builder import oslock

pytestmark = pytest.mark.acceptance

NAMES = ('bank', 'house', 'suite', 'tower', 'suite-revit')
FILES = ('model.json', 'stages.json', 'topview.png', 'maxscript', 'furniture.csv')
#: the round's columns of a floor row, after the rooms golden's (rooms, named, plate, holes, holesArea, climb)
DOOR_COLUMNS = ('closings', 'doorSymbols', 'symbols', 'looseFurniture', 'stairNotes')

#: PROVISIONAL (OI, 18 Nov 2026): name -> {files: sha1 per FILES, floors: {key: row}}. Recorded with
#: WT_RECORD_DOORS_GOLDEN=1 in OI's one full run (%TEMP%/wt-oi/b/doors-golden.json, 11:42), from the builder of the
#: branch doors-round at 5ef995d (door finder 2 = drop 2 = drop 1, sha1 71f71477fed1); in that run each build again in
#: two child processes gave the same bytes and rows. Against the rooms golden's pins of the same drawings (the first
#: door finder, the `-rooms` settings):
#:   * bank: no file and no row moved: door finder 2 changes no record of the bank (the model is BANK_NEW_RULE_SHA1);
#:     its one new thing, the note on L2's north stair (stairNotes 1), is an overlay flag;
#:   * house: model.json 8d6e1e32.. -> eb77a440.., stages.json d0108e3c.. -> eaa72d57.., topview.png f0d77602.. ->
#:     438bbb14.., maxscript 24677869.. -> f4bf5872..; the CSV did not move. Ground: rule (f) drops the 0.8 m passage
#:     ground-030 in front of a window (passages 8 -> 7), so the reveal it closed is no longer floored (plate 507.7 ->
#:     507.2), and FID-2 makes the shower a space of its own (7.8 m2 -> 1.8 + 6.0; rooms 22 -> 23). Upper: FID-2, the
#:     slivers the swings closed north of the east facade go (plate 450.9 -> 447.2), four rooms get their swing sectors
#:     back (7.8 -> 8.3, 7.7 -> 8.2, 19.0 -> 20.1, 6.2 -> 7.6 m2) and a 1.1 m2 space goes (rooms 24 -> 23); the floor
#:     note of one door symbol in no wall (info 1);
#:   * old suite: nothing moved (door finder 2 changes no record of it and lists no door symbol);
#:   * tower: model.json 2bddcd47.. -> 193659a4.., stages.json f52a370f.. -> f169bfc0.., topview.png 2cfdccca.. ->
#:     371f5bb2.., maxscript 411ff667.. -> 5eaf4611..; the CSV did not move. Rule (f) drops the recess mouths L29-020
#:     (2.45 m) and L30-028 (passages 7 -> 6 and 12 -> 11); the 1.1 m2 recess behind L29-020 joins the room in front of
#:     it (28.9 -> 30.4 m2; L29 rooms 32 -> 31);
#:   * suite-revit (layer 0 declared as also holding loose furniture): every file moved: model.json 424cc8ca.. ->
#:     c06edb6f.., stages.json a809b35a.. -> 23dd9b0f.., topview.png 93a76b7b.. -> 7893d15a.., maxscript 719e517a.. ->
#:     36dfb134.., furniture.csv 97779927.. -> 775badec... Doors 14 -> 20 and passages 8 -> 2 (rules a, b, d, e and f:
#:     15 of the 16 keyed doorways, docs/doors/DESIGN.md DR-2); 1,634 items of layer 0 read as loose furniture, so wall
#:     parts 47 -> 21, single lines 42 -> 22, closings 7 -> 3, rooms 17 -> 16 (named 6 -> 7), plate 274.2 -> 272.2; one
#:     check card (SR-03's folded leaves) and the floor note. The CSV moved only in four pieces' notes: they stood "in
#:     the approach of" the first finder's false passages L1-003 and L1-014, which door finder 2 does not read.
#: Recorded again by OR (19 Nov 2026, %TEMP%/wt-or/fix/doors-golden.json; door finder 2 sha1 0b9b7f77f77a and OR's
#: builder fixes, docs/doors/contract-issues/OR.md): no file moved on any of the five; one row moved, the house's upper
#: floor, doorSymbols {check 0, info 1} -> {check 1, info 0}: its door on a partition drawn as one wall line is a card
#: with "Add a door here" now, not the floor note (R5-1). SR-03's row (the Revit suite) has a grown bbox and the house's
#: upper row no line across (the 2.6 m single line, R1-1), which no pinned figure counts.
PINS: dict = {
    'bank': {
        'files': {
            'model.json': 'a36e15351068532b33409240275d0d57a1d799fc',
            'stages.json': 'df479ab5cdf47b67b3e32a070513dc212d1a24cf',
            'topview.png': 'ac2960be115ede22b9790e793a7a61b9fb0b8e5d',
            'maxscript': 'dea40236177958bda9f8c43cf4c754f357c01886',
            'furniture.csv': '66f53fb2636e7f465a91c0708de22bc45a9fe6c6',
        },
        'floors': {
            'L1': {'rooms': 15, 'named': 9, 'plate': 235.8, 'holes': 1, 'holesArea': 3.17, 'climb': 1,
                   'closings': 0, 'doorSymbols': {'check': 0, 'info': 0}, 'symbols': 0, 'looseFurniture': 0, 'stairNotes': 0},
            'L2': {'rooms': 14, 'named': 9, 'plate': 300.4, 'holes': 4, 'holesArea': 15.84, 'climb': 0,
                   'closings': 0, 'doorSymbols': {'check': 0, 'info': 0}, 'symbols': 0, 'looseFurniture': 0, 'stairNotes': 1},
        },
    },
    'house': {
        'files': {
            'model.json': 'eb77a4404992a9ddec576b17ab3acfa32de9532d',
            'stages.json': 'eaa72d57d97b0efdbc935bae2825d320541de5ee',
            'topview.png': '438bbb1491cd988a784d46ac476ef03737acbfb0',
            'maxscript': 'f4bf587225dc5580861270f028fd5b7437c8275e',
            'furniture.csv': '5ebe79e4c341c9a4f3b53b4c55fe1867259e44f8',
        },
        'floors': {
            'ground': {'rooms': 23, 'named': 0, 'plate': 507.2, 'holes': 0, 'holesArea': 0, 'climb': 1,
                       'closings': 6, 'doorSymbols': {'check': 0, 'info': 0}, 'symbols': 1, 'looseFurniture': 0, 'stairNotes': 0},
            'upper': {'rooms': 23, 'named': 0, 'plate': 447.2, 'holes': 4, 'holesArea': 51.06, 'climb': 0,
                      'closings': 3, 'doorSymbols': {'check': 1, 'info': 0}, 'symbols': 6, 'looseFurniture': 0, 'stairNotes': 0},
        },
    },
    'suite': {
        'files': {
            'model.json': '61be67c32cf06ca005e12c2fe87e1213b876da58',
            'stages.json': '96d5858cbaf875a652070e866d1534881e31c8ce',
            'topview.png': '7224ebbc77f7237b7ffb1bafb78b0fc363f4e977',
            'maxscript': '0dee5ffcc855df4b920815f4f8861acac81e744f',
            'furniture.csv': 'f39f5f709f50a8dabb4cb4a70570322a17f9716c',
        },
        'floors': {
            'suite': {'rooms': 18, 'named': 14, 'plate': 471.1, 'holes': 0, 'holesArea': 0, 'climb': 0,
                      'closings': 4, 'doorSymbols': {'check': 0, 'info': 0}, 'symbols': 0, 'looseFurniture': 0, 'stairNotes': 0},
        },
    },
    'tower': {
        'files': {
            'model.json': '193659a42de27c31f464966864e17c9e73d6f445',
            'stages.json': 'f169bfc04c1496e517e8e3dbb8f7d396d79864be',
            'topview.png': '371f5bb20b29f1c80d9954ef1b8459619172f50d',
            'maxscript': '5eaf4611b07b8941ed09a2e4e735c9afa1f233a6',
            'furniture.csv': '8949ec63bd853622d29c453dd83ae2455a8b372b',
        },
        'floors': {
            'L29': {'rooms': 31, 'named': 0, 'plate': 848.7, 'holes': 4, 'holesArea': 11.99, 'climb': 1,
                    'closings': 5, 'doorSymbols': {'check': 0, 'info': 0}, 'symbols': 0, 'looseFurniture': 0, 'stairNotes': 0},
            'L30': {'rooms': 34, 'named': 0, 'plate': 739.8, 'holes': 6, 'holesArea': 39.91, 'climb': 0,
                    'closings': 2, 'doorSymbols': {'check': 0, 'info': 0}, 'symbols': 0, 'looseFurniture': 0, 'stairNotes': 0},
        },
    },
    'suite-revit': {
        'files': {
            'model.json': 'c06edb6fea43c3ba1c50bb1c0bf7184a3fa46c89',
            'stages.json': '23dd9b0fa9c6f8fb6a5d1a1f0ab6e3a5766bad0c',
            'topview.png': '7893d15a73ddb248023398de0555fa7b1cae022e',
            'maxscript': '36dfb13426ba02c601a013976154f1a16815c4f5',
            'furniture.csv': '775badeccf059de0163a5624bf7c4611602328e8',
        },
        'floors': {
            'L1': {'rooms': 16, 'named': 7, 'plate': 272.2, 'holes': 0, 'holesArea': 0, 'climb': 0,
                   'closings': 3, 'doorSymbols': {'check': 1, 'info': 1}, 'symbols': 3, 'looseFurniture': 1634, 'stairNotes': 0},
        },
    },
}


def doors_settings(name: str) -> dict:
    """fixtures/upload/settings/<name>-doors.json (bank, house, suite, tower, suite-revit): the new rules, door finder 2."""
    return json.loads((rooms_kit.SETTINGS / f'{name}-doors.json').read_text(encoding='utf-8'))


def doors_build(name: str, ref: Path, tmp: Path) -> dict:
    """One door finder 2 build of a reference drawing in this process (the caller holds the machine run lock) ->
    { name, settings, sources, res, project } (as rooms_kit.rooms_build, with the `-doors` settings)."""
    s = doors_settings(name)
    assert s['options'].get('openings') == 'v2', f'{name}-doors.json names door finder 2'
    sources = rooms_kit.rooms_sources(name, s, ref)
    res, _logs = run_build(s, sources, tmp / 'build', rooms_kit.ROOMS_BUILDS[name])
    return {'name': name, 'settings': s, 'sources': sources, 'res': res, 'project': rooms_kit.ROOMS_BUILDS[name]}


def rows(res: dict, flags: list[dict]) -> dict[str, dict]:
    """Per floor: the rooms golden's summary row and the round's columns (DOOR_COLUMNS)."""
    out = rooms_summary(res)
    for key, fl in res['report']['floors'].items():
        cards = [f for f in flags if f['floor'] == key and f['kind'] == 'door-symbol']
        out[key].update({
            'closings': len(fl['slab']['closings']),
            'doorSymbols': {'check': sum(f['severity'] == 'check' for f in cards),
                            'info': sum(f['severity'] == 'info' for f in cards)},
            'symbols': len(fl.get('doorSymbols') or []),
            'looseFurniture': int((fl.get('looseFurniture') or {}).get('items', 0)),
            'stairNotes': sum(1 for r in fl['rooms']['open'] if r.get('why') == 'stair room'),
        })
    return out


def figures(b: dict, tmp: Path) -> dict:
    """The pinned outputs of one door finder 2 build (U4's writer, the moment fixed) and its floor rows ->
    { files: {file: sha1}, floors: {key: row} }."""
    s = b['settings']
    written = write_fixed(b['res'], s, b['sources'], tmp, b['project'], None)
    data = written[s['project']['maxFileName']].read_bytes()
    assert b'9 Nov 2026' in data, 'the Max script carries the fixed date'
    flags = json.loads(written['overlay.json'].read_bytes())['flags']
    files = {'model.json': sha1(written['model.json'].read_bytes()), 'stages.json': sha1(written['stages.json'].read_bytes()),
             'topview.png': sha1(written['topview.png'].read_bytes()), 'maxscript': sha1(data),
             'furniture.csv': sha1(csv_bytes(b['res']['model']))}
    return {'files': files, 'floors': rows(b['res'], flags)}


@pytest.fixture(scope='module')
def golden(ref, ref_r0, tmp_path_factory) -> dict[str, dict]:
    """The five door finder 2 builds' pinned outputs and rows, each built and written with the machine run lock held."""
    tmp = tmp_path_factory.mktemp('doors-golden')
    out = {}
    for name in NAMES:
        with oslock.hold():
            out[name] = figures(doors_build(name, ref, tmp / name), tmp / name / 'written')
    return out


if os.environ.get('WT_RECORD_DOORS_GOLDEN') == '1':      # defined only then, so that a plain run has no skipped test
    def test_record_the_figures(golden) -> None:
        (kit.RUN / 'doors-golden.json').write_text(json.dumps(golden, indent=1), encoding='utf-8')


def test_the_pins_name_the_five_builds() -> None:
    assert tuple(PINS) == NAMES, 'the doors golden is not recorded yet (WT_RECORD_DOORS_GOLDEN=1, then copy into PINS)'
    for name, p in PINS.items():
        assert tuple(p['files']) == FILES and all(len(v) == 40 for v in p['files'].values()), name
        for key, row in p['floors'].items():
            assert all(c in row for c in DOOR_COLUMNS), (name, key)
    # door finder 2 changes no record of the bank and floors no swing there (O1.md 3.11): its model is the new-rule
    # bank's of the rooms golden and of the API's real-worker builds (BANK_NEW_RULE_SHA1)
    assert PINS['bank']['files']['model.json'] == BANK_NEW_RULE_SHA1


@pytest.mark.parametrize('name', NAMES)
def test_the_door_finder_2_outputs_are_the_pinned_ones(name: str, golden) -> None:
    got = golden[name]
    want = PINS.get(name, {}).get('files', {})
    moved = {k: (got['files'][k], want.get(k)) for k in FILES if got['files'][k] != want.get(k)}
    assert moved == {}, f'{name}: these door finder 2 outputs moved from the provisional references: {sorted(moved)}'


@pytest.mark.parametrize('name', NAMES)
def test_the_floor_rows(name: str, golden) -> None:
    assert golden[name]['floors'] == PINS.get(name, {}).get('floors')


CHILD = r'''
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import kit
import test_o_doors_golden as G
from walkthrough_builder import oslock
name, tmp = sys.argv[2], Path(sys.argv[3])
with oslock.hold():
    got = G.figures(G.doors_build(name, kit.REF, tmp), tmp / 'written')
print(json.dumps(got))
'''


def child_build(name: str, tmp: Path, hashseed: int) -> dict:
    tmp.mkdir(parents=True, exist_ok=True)
    p = kit.python_child(CHILD, str(Path(__file__).resolve().parent), name, str(tmp), hashseed=hashseed, cwd=kit.APP)
    out, err = p.communicate(timeout=3600)
    assert p.returncode == 0, f'the child build of {name} failed:\n{out[-2000:]}\n{err[-4000:]}'
    return json.loads(out.strip().splitlines()[-1])


@pytest.mark.parametrize('name', NAMES)
def test_built_in_two_processes_the_same_bytes(name: str, golden, tmp_path) -> None:
    """Two child processes with different PYTHONHASHSEED values (each takes the machine run lock itself; this test holds
    none) give the same model, CSV, stages, top view, Max script and floor rows as this process, and they are the pinned
    ones (as test_r_rooms_golden.py's two-process test, for door finder 2)."""
    one = child_build(name, tmp_path / 'one', 1)
    two = child_build(name, tmp_path / 'two', 4242)
    assert one == two, f'{name}: two processes gave different bytes or rows'
    assert one == golden[name], f'{name}: a child process gave other bytes or rows than this process'
    assert one['files'] == PINS.get(name, {}).get('files') and one['floors'] == PINS.get(name, {}).get('floors')
