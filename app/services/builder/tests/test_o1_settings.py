"""O1: the door finder option in the builder's settings (docs/doors/DESIGN.md DR-3.1, DR-3.2.6, DR-3.5, DR-3.7, DR-6.2;
DRA-2).

* The finder sets OLD_FINDER and NEW_FINDER are the same in all four places (both TypeScript copies, models_upload.py,
  walkthrough_builder/contracts.py), read with test_contracts.py's own regex form (O0's request: test_contracts.py is
  frozen and checks the rule sets only).
* `build/settings.py` coerce: `options.openings` missing or null is the first finder, 'v2' is kept, anything else is
  refused; `wallsWithFurniture`, a room fix's `of` and `fixes.addedOpenings` are kept (C2-10), coerced, and written only
  as given; the settings given are never changed.
* `propose.py`: every new draft gets door finder 2; a recipe's own `openings` is kept as it is.
* DRA-2 (heavy, the bank with bank-rooms.json): `openings` missing, null or 'v1' give byte-identical outputs (model,
  overlay, report less the detector's timings, stages, top view, Max script, CSV, and the other files), and they are
  today's: the bank's pinned new-rule outputs (test_r_rooms_golden.PINS, BANK_NEW_RULE_SHA1).
"""
from __future__ import annotations

import ast
import copy
import re

import pytest

import kit
import rooms_kit
from test_r_old_rule import FILES, output_sha1s, write_fixed
from test_r_rooms_golden import BANK_NEW_RULE_SHA1, PINS
from test_u3_helpers import plan_settings, run_build
from walkthrough_builder import contracts, oslock
from walkthrough_builder import propose as P
from walkthrough_builder.build import BuildError
from walkthrough_builder.build import settings as ST

SHA = 'a' * 40


# ------------------------------------------------------------------------------------------------ the finder sets
def test_the_finder_sets_are_the_same_in_all_four_places() -> None:
    assert contracts.OLD_FINDER == {'openings': 'v1'} and contracts.NEW_FINDER == {'openings': 'v2'}
    api = (kit.APP / 'services' / 'api' / 'walkthrough_api' / 'models_upload.py').read_text(encoding='utf-8')
    for name in ('OLD_FINDER', 'NEW_FINDER'):
        m = re.search(rf'^{name}: dict\[str, str\] = (\{{[^}}]*\}})', api, flags=re.M)
        assert m and ast.literal_eval(m.group(1)) == getattr(contracts, name), name
        for ts_file in (kit.APP / 'docs' / 'upload' / 'upload-contracts.ts', kit.APP / 'apps' / 'web' / 'src' / 'upload' / 'contracts.ts'):
            t = re.search(rf'^export const {name} = \{{([^}}]*)\}} as const;', ts_file.read_text(encoding='utf-8'), flags=re.M)
            assert t and dict(re.findall(r"(\w+): '([^']*)'", t.group(1))) == getattr(contracts, name), (name, ts_file.name)
    assert {k: ST.OPTIONS[k] for k in contracts.OLD_FINDER} == contracts.OLD_FINDER      # the builder fills the first
    assert {k: P.OPTIONS[k] for k in contracts.NEW_FINDER} == contracts.NEW_FINDER       # every new draft gets door finder 2
    assert {k: P.OPTIONS[k] for k in contracts.NEW_RULES} == contracts.NEW_RULES


# ------------------------------------------------------------------------------------------------------ coerce
def test_openings_missing_or_null_is_the_first_finder() -> None:
    s = plan_settings([SHA])
    assert 'openings' not in s['options']
    assert ST.coerce(s)['options']['openings'] == 'v1'
    for value, want in ((None, 'v1'), ('v1', 'v1'), ('v2', 'v2')):
        t = plan_settings([SHA])
        t['options']['openings'] = value
        assert ST.coerce(t)['options']['openings'] == want, value
        assert t['options']['openings'] == value, 'the settings given are never changed'
    for bad in ('v3', 'V2', 2, True, ''):
        t = plan_settings([SHA])
        t['options']['openings'] = bad
        with pytest.raises(BuildError) as e:
            ST.coerce(t)
        assert e.value.code == 'bad_settings' and 'options.openings' in e.value.message, bad


def test_walls_with_furniture_are_kept() -> None:
    s = plan_settings([SHA])
    assert ST.coerce(s)['wallsWithFurniture'] == []                        # missing: none
    s['wallsWithFurniture'] = ['0', 'A-WALL']
    assert ST.coerce(s)['wallsWithFurniture'] == ['0', 'A-WALL']
    s['wallsWithFurniture'] = None
    assert ST.coerce(s)['wallsWithFurniture'] == []
    for bad in ('0', [0], [None], {'0': True}):
        t = plan_settings([SHA])
        t['wallsWithFurniture'] = bad
        with pytest.raises(BuildError) as e:
            ST.coerce(t)
        assert e.value.code == 'bad_settings', bad


def test_a_room_fixs_memory_is_kept_and_coerced() -> None:
    s = plan_settings([SHA])
    s['fixes']['rooms'] = [
        {'floor': 'F1', 'at': [1, 2], 'name': 'Bar', 'of': {'area': 18, 'names': ['BEDROOM 2'], 'c': [3, 4], 'source': 'b' * 40}},
        {'floor': 'F1', 'at': [1, 2], 'of': None},
        {'floor': 'F1', 'at': [1, 2]},
    ]
    c = ST.coerce(s)['fixes']['rooms']
    assert c[0]['of'] == {'area': 18.0, 'names': ['BEDROOM 2'], 'c': [3.0, 4.0], 'source': 'b' * 40}
    assert type(c[0]['of']['area']) is float and all(type(v) is float for v in c[0]['of']['c'])
    assert c[1]['of'] is None and 'of' not in c[2]                       # null kept, missing stays missing (R1's pins)
    assert s['fixes']['rooms'][0]['of']['area'] == 18 and type(s['fixes']['rooms'][0]['of']['area']) is int
    for bad in ({'area': '18', 'names': [], 'c': [0, 0], 'source': 'x'}, {'area': 1, 'names': 'A', 'c': [0, 0], 'source': 'x'},
                {'area': 1, 'names': [], 'c': [0], 'source': 'x'}, {'area': 1, 'names': [], 'c': [0, 0], 'source': None},
                {'area': 1, 'names': [3], 'c': [0, 0], 'source': 'x'}, 'BEDROOM'):
        t = plan_settings([SHA])
        t['fixes']['rooms'] = [{'floor': 'F1', 'at': [1, 2], 'of': bad}]
        with pytest.raises(BuildError) as e:
            ST.coerce(t)
        assert e.value.code == 'bad_settings', bad


def test_added_openings_are_kept() -> None:
    """C2-10: until this round coerce rebuilt `fixes` from six named lists and dropped any other list without a word."""
    s = plan_settings([SHA])
    assert 'addedOpenings' not in ST.coerce(s)['fixes']                    # written only when there are some
    s['fixes']['addedOpenings'] = []
    assert 'addedOpenings' not in ST.coerce(s)['fixes']
    s['fixes']['addedOpenings'] = [{'floor': 'F1', 'a': [5, 3], 'b': [5, 3.9], 'kind': 'door', 'head': 2, 'sill': None},
                                   {'floor': 'F1', 'a': [1, 0], 'b': [2, 0], 'kind': 'window', 'head': None, 'sill': 0.9}]
    c = ST.coerce(s)['fixes']['addedOpenings']
    assert c == [{'floor': 'F1', 'a': [5.0, 3.0], 'b': [5.0, 3.9], 'kind': 'door', 'head': 2.0, 'sill': None},
                 {'floor': 'F1', 'a': [1.0, 0.0], 'b': [2.0, 0.0], 'kind': 'window', 'head': None, 'sill': 0.9}]
    assert type(c[0]['a'][0]) is float and type(c[0]['head']) is float
    assert s['fixes']['addedOpenings'][0]['a'] == [5, 3], 'the settings given are never changed'
    for bad in ({'floor': 'F1', 'a': [5, 3], 'b': [5, 4], 'kind': 'passage', 'head': None, 'sill': None},
                {'floor': 'F1', 'a': [5, 3], 'b': [5, 4], 'kind': None, 'head': None, 'sill': None},
                {'floor': 'F1', 'a': [5], 'b': [5, 4], 'kind': 'door', 'head': None, 'sill': None},
                {'floor': 'F1', 'a': [5, 3], 'b': [5, 4], 'kind': 'door', 'head': '2.1', 'sill': None}, 'door'):
        t = plan_settings([SHA])
        t['fixes']['addedOpenings'] = [bad]
        with pytest.raises(BuildError) as e:
            ST.coerce(t)
        assert e.value.code == 'bad_settings', bad


def test_an_old_document_coerces_as_before() -> None:
    """A settings document of before the round (no key of it) gives the coerced settings of before plus the two filled
    defaults (openings 'v1', wallsWithFurniture []): nothing else is added."""
    s = plan_settings([SHA])
    s['fixes'].update(rooms=[{'floor': 'F1', 'at': [1, 2], 'name': 'Bar'}], closings=[{'floor': 'F1', 'a': [0, 1], 'b': [2, 3]}])
    c = ST.coerce(copy.deepcopy(s))
    assert set(c['fixes']) == {'setAside', 'openings', 'outlineEdges', 'closings', 'rooms', 'stairs'}
    assert c['fixes']['rooms'] == [{'floor': 'F1', 'at': [1.0, 2.0], 'name': 'Bar', 'slab': 'auto', 'ceiling': 'auto'}]
    assert set(c) - set(s) == {'wallsWithFurniture'} and c['wallsWithFurniture'] == []
    assert set(c['options']) - set(s['options']) >= {'openings'}


# ---------------------------------------------------------------------------------------------------- propose
def test_the_proposal_writes_door_finder_2_and_keeps_a_recipes_finder() -> None:
    spec = {'projectId': 'p', 'office': None, 'settings': None,
            'sources': [{'sha1': SHA, 'name': 'a.dwg', 'kind': 'dwg', 'path': 'x', 'units': None}]}
    dr = {'source': {'sha1': SHA, 'name': 'a.dwg'}, 'units': {'used': 'mm', 'verdict': 'agree'}, 'areas': [], 'blocks': [], 'layers': []}
    fresh = P.propose_settings(spec, [dr], {'layers': {}}, [], None)
    assert fresh['options']['openings'] == 'v2'
    for kept in ('v1', 'v2', None):
        again = P.propose_settings({**spec, 'settings': {'options': {**contracts.OLD_RULES, 'openings': kept}}}, [dr],
                                   {'layers': {}}, [], None)
        assert again['options']['openings'] == kept, kept
    before = {'options': {'plinth': 'off'}}                                  # a recipe of before the round: no key
    assert P.propose_settings({**spec, 'settings': before}, [dr], {'layers': {}}, [], None)['options']['openings'] == 'v2'


# ------------------------------------------------------------------------------------------- DRA-2 (heavy, bank)
@pytest.fixture(scope='module')
def bank_finders(bank_rooms, ref, tmp_path_factory) -> dict[str, dict]:
    """The bank's new-rule build with `openings` missing (the session's bank_rooms), null and 'v1', each written by U4's
    writer with the moment fixed -> { case: { files: sha1 per output, model: sha1 of model.json } }."""
    tmp = tmp_path_factory.mktemp('o1-dra2')
    out = {}
    with oslock.hold():
        b = bank_rooms
        assert 'openings' not in b['settings']['options']
        written = write_fixed(b['res'], b['settings'], b['sources'], tmp / 'missing', b['project'], None)
        out['missing'] = {'files': output_sha1s(b['res'], written, b['settings'])}
        for case, value in (('null', None), ('v1', 'v1')):
            s = rooms_kit.rooms_settings('bank')
            s['options']['openings'] = value
            sources = rooms_kit.rooms_sources('bank', s, ref)
            res, _logs = run_build(s, sources, tmp / case / 'build', rooms_kit.ROOMS_BUILDS['bank'])
            written = write_fixed(res, s, sources, tmp / case, rooms_kit.ROOMS_BUILDS['bank'], None)
            out[case] = {'files': output_sha1s(res, written, s), 'report': res['report']}
    return out


@pytest.mark.heavy
def test_missing_null_v1_same_outputs(bank_finders) -> None:
    """DRA-2: a build with `openings` missing, null or 'v1' gives the same bytes in every output, and they are today's."""
    want = bank_finders['missing']['files']
    assert tuple(want) == FILES
    for case in ('null', 'v1'):
        got = bank_finders[case]['files']
        moved = sorted(k for k in FILES if got[k] != want[k])
        assert moved == [], f'openings {case}: these outputs differ from the build with no key: {moved}'
    assert want['model.json'] == BANK_NEW_RULE_SHA1
    pins = PINS['bank']['files']
    assert {k: want[k] for k in ('model.json', 'stages.json', 'topview.png', 'maxscript', 'furniture.csv')} == pins
    for case in ('null', 'v1'):                                                # no key of the round in a v1 report
        rep = bank_finders[case]['report']
        assert 'addedOpenings' not in rep['fixes']
        for fl in rep['floors'].values():
            assert not ({'doorSymbols', 'looseFurniture'} & set(fl)) and 'extrasError' not in fl['detector']
