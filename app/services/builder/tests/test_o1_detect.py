"""O1: door finder 2 through the builder's wrapper (docs/doors/DESIGN.md DR-2.8, DR-3.1, DR-3.2; DRA-6, DRA-8, DRA-12).
The one name of DRA-6's oracle test.

* DRA-6 (heavy). build/detect.py with finder 'v2' gives records equal to detector/output_v2/<name>_openings.json:
  - on the six reference caches (WT_REF, the prototype's prims.pkl, no item keys) with the upload fixtures' derived
    roles, as test_u3_detect.py does for the first finder. The symbol rows equal the script's, field by field, but for
    the rows on layers those settings ignore (the house's cabinet layer XR_L44$0$Layer7, mapped to ignore by
    house.json and read as context by detector/mappings/sukhumvit.json) and but for `keys` and `across`: the script names
    items by index, the wrapper by the app reader's key, which a prims.pkl item has not;
  - on the Revit suite read by the app's own reader (WT_REF_R0) with suite-revit-doors.json, layer 0 declared
    (suite_revit_openings.json) and not declared (suite_revit_first_run_openings.json): every record equal, the symbol
    rows equal with their keys naming the script's handles, 1,634 furniture items when declared and none when not.
    The swing items differ: the script's mapping (detector/mappings/suite_revit.json) ignores ten layers that the app's
    settings map as `other` (read as context, U-8.2), and with them read, ten more lines are a swing's leaf lines (62
    keys against 52 handles); with those layers set to ignore, the app's run gives the script's 52 exactly. Pinned here
    both ways (docs/doors/contract-issues/O1.md).
* DRA-8 at the detector (the bars per drawing, the overlay's own severity rule on the rows): bank 0 / 0, tower 0 / 0,
  old suite 0, house at most 2 check and 1 info card, the Revit suite 1 check (SR-03) and at most 2 info.
* DRA-12: a door finder 2 failure is the run's detect_failed and names the finder; a declared layer that is not wall is
  such a failure (ValueError, never SystemExit); an extras() error leaves the floor green with no rows and the error
  (test_extras_error_is_one_info_flag: through a whole build, one info flag).
* The first finder's result keeps exactly its keys.
"""
from __future__ import annotations

import json
import pickle

import pytest

import kit
from test_o1_helpers import build_plan, door_plan, door_settings, flags_by
from test_u3_helpers import reader_cache, settings, strip_floor
from walkthrough_builder import oslock
from walkthrough_builder.contracts import OLD_RULES
from walkthrough_builder import roles as R
from walkthrough_builder.build import BuildError
from walkthrough_builder.build import items as I
from walkthrough_builder.build.detect import detect
from walkthrough_builder.out import overlay as OV
from walkthrough_builder.vendor.load import load

OUTPUT_V2 = kit.PROJECT / 'detector' / 'output_v2'
CASES = [('bank', 'bank1', 0), ('bank', 'bank2', 1), ('house', 'sukhumvit', 0), ('suite', 'presidential', 0),
         ('tower', 'l29', 0), ('tower', 'l30', 1)]
#: records per reference cache (detector/output_v2: v1's, less the three passages rule (f) removes)
RECORDS = {'bank1': 24, 'bank2': 25, 'sukhumvit': 85, 'presidential': 25, 'l29': 30, 'l30': 33}
V1_KEYS = {'records', 'seconds', 'slow', 'frameRowsSkipped', 'swingsUnmatched', 'output'}
V2_KEYS = V1_KEYS | {'doorSymbols', 'swingItems', 'furnitureItems', 'looseFurniture', 'extrasError', '_swingAt', '_furnitureAt'}
#: the app's suite run against the script's (the module text): swing items, keys / handles
SUITE_SWINGS = {'app': 62, 'script': 52}


def oracle(name: str) -> dict:
    return json.loads((OUTPUT_V2 / f'{name}_openings.json').read_text(encoding='utf-8'))


def row_fields(r: dict) -> dict:
    return {k: v for k, v in r.items() if k not in ('keys', 'across', 'handles', 'answered')}


def flags_of(rows: list[dict], fl: str = 'L1') -> dict[str, int]:
    """The door-symbol flags the overlay raises for these rows (out/overlay.door_flags) -> {check, info}."""
    got = OV.door_flags(fl, {'doorSymbols': rows, 'looseFurniture': {'items': 0}})
    return {'check': sum(f['severity'] == 'check' for f in got), 'info': sum(f['severity'] == 'info' for f in got)}


@pytest.fixture(scope='module')
def six(ref, tmp_path_factory) -> dict[str, dict]:
    """Door finder 2 through the wrapper on the six reference caches (the machine run lock held) -> per cache:
    { records, rows, swings, ignored (the layers its settings ignore), logs }."""
    tmp = tmp_path_factory.mktemp('o1-detect')
    out = {}
    with oslock.hold():
        for fixture, name, src in CASES:
            s = settings(fixture)
            sha = s['sources'][src]['sha1']
            fl = [f for f in s['floors'] if f['source'] == sha]
            D = pickle.loads((ref / 'proj' / 'detector' / name / 'prims.pkl').read_bytes())
            k = I.UNITS['mm']
            tag = I.tagger(fl, k)
            got = {'records': [], 'rows': [], 'swings': 0, 'logs': [], 'results': [], 'floors': {},
                   'ignored': {lay.upper() for lay in R.detector_layers(s['layers']).get('ignore', [])}}
            for f in fl:
                raw = [d for d in D['items'] if tag(d) == f['key']]
                res = detect(f['key'], f['name'], raw, k, D['layers'], s['layers'], 'proj', tmp, got['logs'].append,
                             finder='v2')
                assert all(r['floor'] == f'proj:{f["key"]}' and r['id'].startswith(f'{f["key"]}-') for r in res['records'])
                got['records'] += res['records']
                got['rows'] += res['doorSymbols']
                got['swings'] += len(res['_swingAt'])
                got['results'].append(res)
                got['floors'][f['key']] = res['doorSymbols']
            out[name] = got
        # the Layers step's suggestion (suggest.py) for the drawings with a DrawingRead: the house's, and the bank's L1
        for fixture, name, drawing in (('house', 'sukhumvit', 'sukhumvit'), ('bank', 'bank1', 'bank1')):
            s = settings(fixture)
            dr = json.loads((kit.UPLOAD_FIXTURES / 'drawing' / f'{drawing}.drawing.json').read_text(encoding='utf-8'))
            layers = suggested(dr)
            fl = [f for f in s['floors'] if f['source'] == s['sources'][0]['sha1']]
            D = pickle.loads((ref / 'proj' / 'detector' / name / 'prims.pkl').read_bytes())
            tag = I.tagger(fl, 1.0)
            out[f'{name}-suggested'] = {'floors': {
                f['key']: detect(f['key'], f['name'], [d for d in D['items'] if tag(d) == f['key']], 1.0, D['layers'], layers,
                                 'proj', tmp, lambda _m: None, finder='v2')['doorSymbols'] for f in fl}}
    return out


def suggested(drawing: dict) -> dict[str, str]:
    """BuildSettings.layers as the proposal makes them from the Layers step's suggestion (propose.py)."""
    from walkthrough_builder import contracts
    from walkthrough_builder import roles as RL
    sg = contracts.suggest([drawing], None)
    return {name: (v.get('role') if v.get('role') in RL.STAFF_ROLES else RL.DEFAULT_ROLE) for name, v in sg['layers'].items()}


@pytest.mark.heavy
@pytest.mark.parametrize('name', [c[1] for c in CASES])
def test_v2_records_equal_the_reference(six, name) -> None:
    got, ref = six[name], oracle(name)
    assert len(got['records']) == RECORDS[name]
    assert strip_floor(got['records']) == strip_floor(ref['openings'])
    theirs = [r for v in ref['floors'].values() for r in v['symbolsUnmatched']]
    kept = [r for r in theirs if r['layer'].upper() not in got['ignored']]     # the rows on layers the settings ignore
    assert [row_fields(r) for r in got['rows']] == [row_fields(r) for r in kept]
    assert all(r['keys'] == [] and r['across'] == [] for r in got['rows']), 'a prims.pkl item has no reader key'
    if len(kept) == len(theirs):
        assert got['swings'] == sum(len(v['swingItems']) for v in ref['floors'].values())
    for res in got['results']:
        assert set(res) == V2_KEYS and res['extrasError'] is None and res['furnitureItems'] == []
        assert res['looseFurniture'] == {'declared': [], 'items': 0, 'layers': {}, 'keys': [], 'bbox': None}


@pytest.fixture(scope='module')
def suite(ref_r0, tmp_path_factory) -> dict[str, dict]:
    """Door finder 2 on the Revit suite read by the app's reader, layer 0 declared and not (the lock held)."""
    tmp = tmp_path_factory.mktemp('o1-detect-suite')
    s = settings('suite-revit-doors')
    D = pickle.loads((reader_cache('suite-revit') / 'items.pkl').read_bytes())
    f = s['floors'][0]
    k = I.UNITS[s['sources'][0]['units']]
    raw = [d for d in D['items'] if I.tagger(s['floors'], k)(d) == f['key']]
    out = {}
    with oslock.hold():
        for name, declared in (('suite_revit', s['wallsWithFurniture']), ('suite_revit_first_run', [])):
            logs: list[str] = []
            out[name] = detect(f['key'], f['name'], raw, k, D['layers'], s['layers'], 'proj', tmp, logs.append,
                               finder='v2', furniture_layers=declared)
            out[name]['logs'] = logs
        ign = {x.upper() for x in json.loads((kit.PROJECT / 'detector' / 'mappings' / 'suite_revit.json')
                                              .read_text(encoding='utf-8'))['layers'].get('ignore', [])}
        roles = {lay: ('ignore' if lay.upper() in ign else role) for lay, role in s['layers'].items()}
        out['script_roles'] = detect(f['key'], f['name'], raw, k, D['layers'], roles, 'proj', tmp, lambda _m: None,
                                     finder='v2', furniture_layers=s['wallsWithFurniture'])
        # the owner's draft roles (12 Nov, layer 0 = other) are the Layers step's suggestion for this drawing
        owner = suggested(json.loads((reader_cache('suite-revit') / 'drawing.json').read_text(encoding='utf-8')))
        assert owner.get('0') == 'other'
        out['owner'] = detect(f['key'], f['name'], raw, k, D['layers'], owner, 'proj', tmp, lambda _m: None, finder='v2')
    return out


@pytest.mark.heavy
@pytest.mark.parametrize('name', ['suite_revit', 'suite_revit_first_run'])
def test_v2_suite_from_the_apps_reader_both_mappings(suite, name) -> None:
    got, ref = suite[name], oracle(name)
    strip = lambda rs: [{k: v for k, v in r.items() if k not in ('id', 'floor')} for r in rs]  # noqa: E731
    assert strip(got['records']) == strip(ref['openings'])
    assert [r['id'] for r in got['records']] == [f'L1-{i:03d}' for i in range(1, len(ref['openings']) + 1)]
    theirs = list(ref['floors'].values())[0]
    assert [row_fields(r) for r in got['doorSymbols']] == [row_fields(r) for r in theirs['symbolsUnmatched']]
    for mine, them in zip(got['doorSymbols'], theirs['symbolsUnmatched']):    # reader keys name the script's handles
        assert [k.split('/')[0] for k in mine['keys']] == them['handles']
    assert len(got['furnitureItems']) == len(theirs['furnitureItems']) == (1634 if name == 'suite_revit' else 0)
    assert got['looseFurniture']['items'] == len(got['furnitureItems'])
    if name == 'suite_revit':
        assert got['looseFurniture']['layers'] == {'0': 1634} and got['looseFurniture']['declared'] == ['0']
        assert any('rule (e): 1634 wall-role items of 0' in m for m in got['logs'])
    assert len(got['swingItems']) == SUITE_SWINGS['app'] and len(theirs['swingItems']) == SUITE_SWINGS['script']
    assert {k.split('/')[0] for k in got['swingItems']} >= set(theirs['swingHandles'])


@pytest.mark.heavy
def test_v2_suite_swing_items_with_the_scripts_roles(suite) -> None:
    """The ten extra swing items come from the roles: with the layers the script's mapping ignores set to ignore, the
    app's run lists the script's swing items exactly (and the same records)."""
    got, ref = suite['script_roles'], oracle('suite_revit')
    theirs = list(ref['floors'].values())[0]
    assert len(got['swingItems']) == SUITE_SWINGS['script']
    assert sorted({k.split('/')[0] for k in got['swingItems']}) == sorted(set(theirs['swingHandles']))
    strip = lambda rs: [{k: v for k, v in r.items() if k not in ('id', 'floor')} for r in rs]  # noqa: E731
    assert strip(got['records']) == strip(ref['openings'])


@pytest.mark.heavy
def test_door_symbol_flags_per_drawing(six, suite) -> None:
    """DRA-8's bars per floor at the detector (the overlay's severity rule on the wrapper's rows), with the fixture
    mappings and with the Layers step's suggestion: bank 0 / 0, tower 0 / 0, old suite 0, house at most 2 / 1 check,
    the Revit suite 1 check (SR-03) and at most 2 info; the owner's suite roles (the suggestion): 0 check and one note."""
    counts = {f'{name}:{key}': flags_of(rows, key) for name, got in six.items() for key, rows in got['floors'].items()}
    for name in ('suite_revit', 'suite_revit_first_run', 'owner'):
        counts[f'{name}:L1'] = flags_of(suite[name]['doorSymbols'])
    print('\ndoor-symbol flags at the detector per floor:', json.dumps(counts))
    for name in ('bank1:L1', 'bank2:L2', 'l29:L29', 'l30:L30', 'presidential:suite', 'bank1-suggested:L1'):
        assert counts[name] == {'check': 0, 'info': 0}, name
    for prefix in ('sukhumvit', 'sukhumvit-suggested'):
        assert counts[f'{prefix}:ground']['check'] <= 2 and counts[f'{prefix}:upper']['check'] <= 1, prefix
    for name in ('suite_revit', 'suite_revit_first_run'):
        assert counts[f'{name}:L1']['check'] == 1 and counts[f'{name}:L1']['info'] <= 2, name
        sr03 = [r for r in suite[name]['doorSymbols'] if r['kind'] == 'folded leaves']
        assert len(sr03) == 1 and sr03[0]['why'] == 'no-gap' and sr03[0]['nearWall'] > 0.10
    assert counts['owner:L1'] == {'check': 0, 'info': 1}
    note = [f for f in OV.door_flags('L1', {'doorSymbols': suite['owner']['doorSymbols']}) if f['at'] is None]
    print('the owner\'s roles, the note:', note[0]['title'])
    assert note[0]['title'].endswith('stand in no wall') and note[0]['ref']['keys']


# ------------------------------------------------------------------------------------------ failures (DRA-12)
def test_v2_error_names_the_finder(scratch) -> None:
    bad = [{'t': 'LINE', 'lay': 'A-WALL', 'depth': 0, 'path': '', 'h': 'L', 'pts': 'not points'}]
    with pytest.raises(BuildError) as e:
        detect('F1', 'Floor 1', bad, 1.0, {}, {'A-WALL': 'wall'}, 'p', scratch, print, finder='v2')
    assert e.value.code == 'detect_failed' and e.value.step == 'detect:F1'
    assert e.value.message.startswith('door finder 2 failed on Floor 1: ')
    with pytest.raises(BuildError) as e1:                                   # the first finder's words, as before
        detect('F1', 'Floor 1', bad, 1.0, {}, {'A-WALL': 'wall'}, 'p', scratch, print)
    assert e1.value.message.startswith('finding the doors and windows of Floor 1 failed: ')


def _wall_floor() -> list[dict]:
    return [{'t': 'HATCH', 'lay': 'A-WALL', 'depth': 0, 'path': '', 'h': 'W', 'k': 'W',
             'loops': [[[0.0, 0.0], [5.0, 0.0], [5.0, 0.2], [0.0, 0.2]]], 'solid': True, 'pattern': 'SOLID'},
            {'t': 'LINE', 'lay': 'I-FURN', 'depth': 0, 'path': '', 'h': 'F', 'k': 'F', 'pts': [[1.0, 1.0], [2.0, 1.0]]}]


def test_a_declared_layer_that_is_not_wall_is_detect_failed(scratch) -> None:
    """DR-2.0, DR-3.7: door finder 2 refuses it with ValueError, which the wrapper turns into detect_failed (a
    SystemExit would kill the step child before it writes its result)."""
    layers = {'A-WALL': 'wall', 'I-FURN': 'furniture'}
    with pytest.raises(BuildError) as e:
        detect('F1', 'Floor 1', _wall_floor(), 1.0, {}, layers, 'p', scratch, print, finder='v2',
               furniture_layers=['I-FURN'])
    assert e.value.code == 'detect_failed' and 'door finder 2 failed on Floor 1: ValueError' in e.value.message
    assert "'I-FURN' is not mapped as wall" in e.value.message
    ok = detect('F1', 'Floor 1', _wall_floor(), 1.0, {}, layers, 'p', scratch, print, finder='v2', furniture_layers=['A-WALL'])
    assert ok['extrasError'] is None and ok['looseFurniture']['declared'] == ['A-WALL']


def test_extras_error_leaves_the_floor_green(scratch, monkeypatch) -> None:
    op = load('openings_v2', openings_data=scratch)

    def broken(fl, ops):
        raise RuntimeError('listing broke')
    monkeypatch.setattr(op, 'extras', broken)
    logs: list[str] = []
    res = detect('F1', 'Floor 1', _wall_floor(), 1.0, {}, {'A-WALL': 'wall'}, 'p', scratch, logs.append, finder='v2',
                 furniture_layers=['A-WALL'])
    assert res['extrasError'] == 'RuntimeError: listing broke'
    assert res['doorSymbols'] == [] and res['swingItems'] == [] and res['furnitureItems'] == []
    assert res['_swingAt'] is None and res['_furnitureAt'] == []           # the network tells swings by M4's test
    assert any('the door symbols could not be listed' in m for m in logs)


def test_the_first_finders_result_keeps_its_keys(scratch) -> None:
    res = detect('F1', 'Floor 1', _wall_floor(), 1.0, {}, {'A-WALL': 'wall'}, 'p', scratch, lambda _m: None)
    assert set(res) == V1_KEYS
    res = detect('F1', 'Floor 1', _wall_floor(), 1.0, {}, {'A-WALL': 'wall'}, 'p', scratch, lambda _m: None, finder='v1')
    assert set(res) == V1_KEYS


def _listing_broke(fl, ops):
    raise RuntimeError('listing broke')


@pytest.fixture(scope='module')
def casement_broken(tmp_path_factory) -> dict:
    """make-door-dxf.py casement built with door finder 2 and extras() broken (the lock held while it builds)."""
    tmp = tmp_path_factory.mktemp('o1-extras')
    plan = door_plan('casement', tmp / 'dxf')
    op = load('openings_v2', openings_data=tmp)
    good = op.extras
    with oslock.hold(), pytest.MonkeyPatch.context() as mp:
        mp.setattr(op, 'extras', _listing_broke)
        b = build_plan(plan, door_settings(plan, 'v2'), tmp, 'o1-extras')
    assert op.extras is good
    return b


def test_extras_error_is_one_info_flag(casement_broken) -> None:
    """DRA-12: an extras() error leaves the run green with one info flag; the casement's sashes (on the window layer)
    are still left out of the floor, told by M4's swing test (make-door-dxf.py casement: today 81.0 m2, 80.4 without)."""
    b = casement_broken
    rep = b['res']['report']['floors']['L1']
    assert rep['detector']['extrasError'] == 'RuntimeError: listing broke'
    assert rep['doorSymbols'] == [] and rep['looseFurniture']['items'] == 0
    assert b['problems'] == []
    skipped = flags_by(b['flags'], 'detector-skipped')
    assert len(skipped) == 1 and skipped[0]['severity'] == 'info' and skipped[0]['title'] == 'Door symbols not listed on L1'
    assert 'listing broke' in skipped[0]['detail'] and skipped[0]['floor'] == 'L1'
    assert not flags_by(b['flags'], 'door-symbol')
    assert len(b['res']['model']['openings']) == 2                          # the run is green: the openings are built
    assert rep['slab']['plate'] == 80.4


@pytest.fixture(scope='module')
def fill_both_rules(tmp_path_factory) -> dict:
    """make-door-dxf.py fill with door finder 2 and A-WALL declared, built with each floor rule (the lock held)."""
    tmp = tmp_path_factory.mktemp('o1-rules')
    plan = door_plan('fill', tmp / 'dxf')
    out = {}
    with oslock.hold():
        for slabs in ('network', 'closed-rooms'):
            s = door_settings(plan, 'v2')
            if slabs == 'closed-rooms':
                s['options'].update(OLD_RULES)
            s['wallsWithFurniture'] = ['A-WALL']
            out[slabs] = build_plan(plan, s, tmp / slabs)
    return out


def test_the_rules_door_finder_2_brings_with_each_floor_rule(fill_both_rules) -> None:
    """DR-3.1.1: door finder 2 and its door-symbol cards with either floor rule; the declared walls-with-furniture
    layers (DR-3.7) only with the floors from the wall network (with the earlier one the tick changes nothing)."""
    net, old = fill_both_rules['network'], fill_both_rules['closed-rooms']
    assert net['problems'] == old['problems'] == []
    for b in (net, old):
        (card,) = flags_by(b['flags'], 'door-symbol')
        assert card['severity'] == 'info' and card['title'] == 'A door symbol got no opening'
    assert net['res']['report']['floors']['L1']['looseFurniture']['declared'] == ['A-WALL']
    assert old['res']['report']['floors']['L1']['looseFurniture']['declared'] == []
    assert any('the earlier floor rule ignores A-WALL' in m for m in old['logs'])
    assert 'slab' not in old['res']['report']['floors']['L1'], 'the earlier floor rule'
