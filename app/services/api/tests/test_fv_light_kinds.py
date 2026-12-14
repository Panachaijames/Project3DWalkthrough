"""Step FV, work order M6a (docs/fv/FV-DESIGN.md FV-3.7 "Light fittings"; docs/contract-issues/FV5.md part 2, decisions 1 - 9;
docs/contract-issues/M6a.md): the API's side of the light fittings.

* the model's rules L1 - L6 (builtmodel.issues) against every case of fixtures/fv/lights-model.cases.json, the file the viewer's
  parseBuiltModel is held to as well;
* the record's `lightKindEdits`: fv_scene.canonical_light_kind_edits (strict, for the PUT), live_light_kind_edits (lenient: the
  same inputs as the viewer's test "the lenient read of lightKindEdits", plus the places where JavaScript and Python differ: the
  trim, the UTF-16 length), the PUT (an object replaces, null removes, absent keeps, 422 for a kind the model lacks), the answer
  and the 412's details, the version without furniture, the lazy model;
* the carry into a new version, by kind key;
* the offline check (a template older than the fittings refuses a model with `lights`);
* the new draft's option (`options.lights` 'read'), the stale test and BuildResultInfo.lights.
"""
from __future__ import annotations

import copy
import json
import math
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import APP, FIXTURES, make_client, read_json
from test_bx_piece_edits import add_version, new_store
from test_fv_carry import basement
from test_fv_scene import err, refused
from test_o2_finder import prepare_spec
from test_r5_rules import saved_v1
from test_u5_builds import new_project, ready, save_settings, start
from upkit import FakeJobRunner, load
from walkthrough_api import builtmodel, fv_scene, offline, views as views_module
from walkthrough_api.drafts import adopt, builds
from walkthrough_api.jsonio import dumps_compact, dumps_pretty, sha1_hex
from walkthrough_api.models_upload import NEW_LIGHTS, OLD_LIGHTS, BuildSettings
from walkthrough_api.store.local import LocalStore

P = '/api/projects'
V1 = f'{P}/carry/versions/1'
HEIGHTS = f'{V1}/furniture-heights'
INF = float('inf')
CASES = read_json(FIXTURES / 'fv' / 'lights-model.cases.json')
M1 = 'm0123456789ab'
GOOD = {'label': 'Recessed', 'colour': '#aabbcc', 'z': 120.0, 'model': M1}
OLD_TEMPLATE = ('<!doctype html><script>m.furnitureKinds;p.addedBoxes</script><meta content="__WTV_STAMP__">'
                '<script type="application/json" id="wtv-data">__WTV_DATA__</script>')


# ---------------------------------------------------------------------------------------------------- the models
@pytest.fixture
def bank() -> dict:
    return read_json(FIXTURES / 'models' / 'bank-v2.model.json')  # type: ignore[return-value]


def with_lights(bank: dict) -> dict:
    """The bank (floors L1 and L2) with the cases' fittings: downlight x2 (L1), pendant x1 (L2), two kinds."""
    return {**copy.deepcopy(bank), **copy.deepcopy(CASES['add'])}  # type: ignore[index]


@pytest.fixture
def lit(bank: dict) -> dict:
    return with_lights(bank)


def without_furniture(model: dict) -> dict:
    return {k: v for k, v in model.items() if k not in ('furniture', 'furnitureKinds')}


def only_downlights(model: dict) -> dict:
    """The fittings of `model` with the pendant and its kind gone (a new version without that kind)."""
    m = copy.deepcopy(model)
    m['lights'] = [x for x in m['lights'] if x['kind'] == 'downlight']
    m['lightKinds'] = [k for k in m['lightKinds'] if k['key'] == 'downlight']
    return m


def without_lights(model: dict) -> dict:
    return {k: v for k, v in model.items() if k not in ('lights', 'lightKinds')}


def lit_store_model(store: LocalStore) -> dict:
    return views_module.model_of(store, store.get_version('carry', 1))


def overrides_file(store: LocalStore, n: int = 1) -> Path:
    return store.version_dir('carry', n) / 'overrides.json'


@pytest.fixture
def lit_store(tmp_path: Path, lit: dict) -> LocalStore:
    store = new_store(tmp_path)
    assert add_version(store, lit) == 1
    return store


@pytest.fixture
def client(lit_store: LocalStore, template_file: Path) -> Iterator[TestClient]:
    with make_client(lit_store.root, template_file) as c:
        yield c


def put(client: TestClient, url: str = HEIGHTS, **members: Any) -> Any:
    return client.put(url, json={'heights': {}, **members})


# ====================================================================================================== 1. the model's rules
def _unescape(s: str) -> str:
    return s.replace('~1', '/').replace('~0', '~')


def _walk(doc: Any, pointer: str) -> tuple[Any, str]:
    parts = [_unescape(p) for p in pointer.split('/')[1:]]
    at = doc
    for p in parts[:-1]:
        at = at[int(p)] if isinstance(at, list) else at[p]
    return at, parts[-1]


def model_of_case(case: dict) -> dict:
    """The case's model as the file's `about` says: base + add, then remove (in order), then set (an index or key that is not
    there is added)."""
    m = {**read_json(APP / CASES['base']), **copy.deepcopy(CASES['add'])}  # type: ignore[index, call-overload]
    for pointer in case.get('remove', []):
        parent, key = _walk(m, pointer)
        if isinstance(parent, list):
            del parent[int(key)]
        else:
            del parent[key]
    for pointer, value in case.get('set', {}).items():
        parent, key = _walk(m, pointer)
        if isinstance(parent, list):
            if int(key) == len(parent):
                parent.append(value)
            else:
                parent[int(key)] = value
        else:
            parent[key] = value
    return m


def test_the_case_file_is_the_one_the_viewer_reads() -> None:
    assert CASES['format'] == 'walkthrough-lights-model-cases/1' and CASES['base'] == 'fixtures/models/bank-v2.model.json'  # type: ignore[index]
    assert len(CASES['cases']) == 17 and {c['kind'] for c in CASES['cases']} == {'schema', 'rules'}  # type: ignore[index]


@pytest.mark.parametrize('case', CASES['cases'], ids=[c['name'] for c in CASES['cases']])  # type: ignore[index]
def test_every_case_of_the_shared_file_gives_exactly_its_paths(case: dict) -> None:
    m = model_of_case(case)
    found = builtmodel.issues(m)
    assert sorted({i.path for i in found}) == sorted(case['expect']), [str(i) for i in found]
    if case['kind'] == 'schema':                                  # the schema speaks and the rules do not run
        assert builtmodel.schema_issues(m) == found and found
    else:                                                         # the schema takes the model; the rules are the parsers'
        assert builtmodel.schema_issues(m) == []
        assert builtmodel.rule_issues(m) == found
    if not case['expect']:
        assert builtmodel.validate(m) is m
    else:
        with pytest.raises(builtmodel.ModelInvalid) as caught:
            builtmodel.validate(m)
        assert {i.path for i in caught.value.issues} == set(case['expect'])


def test_the_sentences_of_the_rules(lit: dict) -> None:
    """The issue's message is the viewer's (parse.ts), so an author reads the same words in either checker."""
    def messages(model: dict) -> dict[str, str]:
        return {i.path: i.message for i in builtmodel.rule_issues(model)}

    m = copy.deepcopy(lit)
    del m['lightKinds']
    assert messages(m)[''] == 'lights without lightKinds'
    m = copy.deepcopy(lit)
    del m['lights']
    assert messages(m)[''] == 'lightKinds without lights'
    m = copy.deepcopy(lit)
    m['lights'][1]['id'] = m['lights'][0]['id']
    m['lights'][2]['floor'] = 'L9'
    m['lights'][2]['kind'] = 'chandelier'
    m['lightKinds'][0]['count'] = 5
    m['lightKinds'].append({**m['lightKinds'][0], 'count': 99})
    assert messages(m) == {
        '/lights/1/id': "duplicate light id 'L1-downlight-001'", '/lights/2/floor': "no floor 'L9'",
        '/lights/2/kind': "kind 'chandelier' is not in lightKinds", '/lightKinds/0/count': 'count 5, but 2 fittings',
        '/lightKinds/1/count': 'count 1, but 0 fittings', '/lightKinds/2/key': "duplicate light kind 'downlight'"}


def test_the_rules_run_when_only_one_member_is_there_and_not_for_a_model_with_neither(lit: dict, bank: dict) -> None:
    assert builtmodel.rule_issues(bank) == []                      # a model of before: no light rule fires
    assert builtmodel.rule_issues(lit) == []
    only_kinds = {k: v for k, v in lit.items() if k != 'lights'}
    assert [i.path for i in builtmodel.rule_issues(only_kinds)] == ['', '/lightKinds/0/count', '/lightKinds/1/count']
    only_lights = {k: v for k, v in lit.items() if k != 'lightKinds'}               # L4 runs without lightKinds
    assert [i.path for i in builtmodel.rule_issues(only_lights)] == ['', '/lights/0/kind', '/lights/1/kind', '/lights/2/kind']


def test_a_version_with_fittings_is_stored_and_a_broken_one_is_refused(tmp_path: Path, lit: dict) -> None:
    store = new_store(tmp_path)
    assert add_version(store, lit) == 1
    assert store.get_version('carry', 1).counts.furniture == len(lit['furniture'])
    broken = copy.deepcopy(lit)
    broken['lightKinds'][0]['count'] = 3
    with pytest.raises(builtmodel.ModelInvalid, match='lightKinds/0/count'):
        add_version(store, broken)


# ====================================================================================================== 2. the strict reader (the PUT)
def strict(model: dict, value: Any) -> dict | None:
    return fv_scene.canonical_light_kind_edits(model, value)


def test_good_entries_are_stored_trimmed_with_their_members_and_the_kinds_in_the_models_order(lit: dict) -> None:
    sent = {'pendant': {'model': M1, 'z': 600, 'colour': '#abcdef', 'label': '  Pendants!  '},
            'downlight': {'z': 0, 'label': 'x'}}
    out = strict(lit, sent)
    assert out == {'downlight': {'label': 'x', 'z': 0}, 'pendant': {'label': 'Pendants!', 'colour': '#abcdef', 'z': 600,
                                                                    'model': M1}}
    assert list(out) == ['downlight', 'pendant']                                    # type: ignore[arg-type]
    assert list(out['pendant']) == ['label', 'colour', 'z', 'model']                # type: ignore[index]
    assert strict(lit, {'downlight': GOOD}) == {'downlight': GOOD}


def test_an_empty_entry_is_dropped_and_nothing_left_is_an_empty_object_and_none_in_is_none_out(lit: dict) -> None:
    assert strict(lit, {'downlight': {}, 'pendant': {'z': 5}}) == {'pendant': {'z': 5}}
    assert strict(lit, {'downlight': {}}) == {} and strict(lit, {}) == {}
    assert strict(lit, {'downlight': {'label': None, 'colour': None, 'z': None, 'model': None}}) == {}   # null: absent
    assert strict(lit, None) is None


@pytest.mark.parametrize('label', ['x', 'x' * 40, '  x  ', '\t x﻿', 'Wall lights', '　Lamp　', 'A​B'])
def test_labels_that_pass(lit: dict, label: str) -> None:
    out = strict(lit, {'downlight': {'label': label}})
    assert out is not None and out['downlight']['label'] == label.strip('\t\n\v\f\r  　﻿')


@pytest.mark.parametrize('label', ['', '   ', '\t\n', 'x' * 41, ' ' + 'x' * 41 + ' ', 'a\x07b', 'a\x00b', 'a\x1fb', 'a\x7fb',
                                   'a\x9fb', 'a\nb', 'Lamp\x1f', 'Lamp\x85', '\u001f', '\U0001F4A1' * 21, 5, True, ['x'], {'a': 1}])
def test_labels_that_are_refused(lit: dict, label: Any) -> None:
    details = refused(strict, lit, {'downlight': {'label': label}})
    assert details == {'problems': ['lightKindEdits.downlight.label: not a text of 1 - 40 characters without a control '
                                    'character'], 'count': 1}


@pytest.mark.parametrize('colour', ['#aabbcc', '#000000', '#ffffff', '#fff1c8'])
def test_colours_that_pass(lit: dict, colour: str) -> None:
    assert strict(lit, {'pendant': {'colour': colour}}) == {'pendant': {'colour': colour}}


@pytest.mark.parametrize('colour', ['#AABBCC', '#ff2bd6', 'aabbcc', '#aabbc', '#aabbcc0', '#aabbcg', 'red', '', ' #aabbcc',
                                    '#aabbcc\n', 7, True, ['#aabbcc'], {'a': 1}])
def test_colours_that_are_refused(lit: dict, colour: Any) -> None:
    details = refused(strict, lit, {'pendant': {'colour': colour}})
    assert details['count'] == 1 and details['problems'][0].startswith(
        'lightKindEdits.pendant.colour: not a colour #rrggbb in lower case')
    assert '#ff2bd6' in details['problems'][0]


@pytest.mark.parametrize('z', [0, 0.0, 1, 600, 5000, 5000.0, 0.5, 1234.567, 4999.999])
def test_heights_that_pass(lit: dict, z: Any) -> None:
    assert strict(lit, {'pendant': {'z': z}}) == {'pendant': {'z': z}}


@pytest.mark.parametrize('z', [-1, -0.001, 5001, 5000.001, 10 ** 400, -10 ** 400, math.nan, INF, -INF, True, False, '5', [5], {'a': 1}])
def test_heights_that_are_refused(lit: dict, z: Any) -> None:
    details = refused(strict, lit, {'pendant': {'z': z}})
    assert details == {'problems': ['lightKindEdits.pendant.z: not a number from 0 to 5,000 (mm)'], 'count': 1}


@pytest.mark.parametrize('model', [M1, 'mabcdef012345', 'm000000000000'])
def test_library_model_keys_that_pass(lit: dict, model: str) -> None:
    assert strict(lit, {'pendant': {'model': model}}) == {'pendant': {'model': model}}


@pytest.mark.parametrize('model', ['M0123456789AB', 'm0123456789a', 'm0123456789abc', 'x0123456789ab', '0123456789ab', '', 'm0123456789ag',
                                   'm0123456789ab\n', 5, True, ['m0123456789ab']])
def test_library_model_keys_that_are_refused(lit: dict, model: Any) -> None:
    details = refused(strict, lit, {'pendant': {'model': model}})
    assert details == {'problems': ["lightKindEdits.pendant.model: not a library model's key ('m' and 12 lower-case hex "
                                    "digits)"], 'count': 1}


def test_a_key_that_is_not_a_kind_of_the_model_is_refused_and_a_model_without_fittings_refuses_every_key(lit: dict, bank: dict) -> None:
    details = refused(strict, lit, {'downlight': {'z': 1}, 'chandelier': {'z': 2}, 'Spot': {'z': 3}})
    assert details == {'problems': ['lightKindEdits (Spot): not a kind of light fitting of this version',
                                    'lightKindEdits (chandelier): not a kind of light fitting of this version'], 'count': 2}
    for model in (bank, {**bank, 'lights': [], 'lightKinds': []}):                    # no lightKinds, or an empty list
        details = refused(strict, model, {'downlight': {'z': 1}})
        assert details == {'problems': ['lightKindEdits (downlight): not a kind of light fitting of this version'], 'count': 1}
    assert refused(strict, bank, {'downlight': {}})['count'] == 1                      # the key is refused whatever its entry
    assert strict(bank, {}) == {} and strict(bank, None) is None                      # nothing sent: nothing refused


def test_the_shape_is_refused_and_every_problem_is_collected(lit: dict) -> None:
    for odd in ('x', 7, [], [('downlight', {})], True):
        assert refused(strict, lit, odd) == {'problems': ['lightKindEdits: not an object'], 'count': 1}
    for entry in (None, 'x', 5, [], [1]):
        assert refused(strict, lit, {'downlight': entry}) == {'problems': ['lightKindEdits.downlight: not an object'], 'count': 1}
    details = refused(strict, lit, {'downlight': {'label': '', 'colour': 'red', 'z': -1, 'model': 'x', 'glow': 1, 'a': 2},
                                    'pendant': {'z': 6000}, 'strip': {}})
    assert details['count'] == 8                                  # by key; in an entry: the members it lacks, then each member
    assert details['problems'] == [
        'lightKindEdits.downlight (a): not a member of a light kind edit',
        'lightKindEdits.downlight (glow): not a member of a light kind edit',
        'lightKindEdits.downlight.label: not a text of 1 - 40 characters without a control character',
        'lightKindEdits.downlight.colour: not a colour #rrggbb in lower case (or the selection colour #ff2bd6)',
        'lightKindEdits.downlight.z: not a number from 0 to 5,000 (mm)',
        "lightKindEdits.downlight.model: not a library model's key ('m' and 12 lower-case hex digits)",
        'lightKindEdits.pendant.z: not a number from 0 to 5,000 (mm)',
        'lightKindEdits (strip): not a kind of light fitting of this version']


def test_only_the_first_20_problems_are_listed_and_a_long_key_is_cut(lit: dict) -> None:
    entry = {f'm{n:02d}': 1 for n in range(25)}
    details = refused(strict, lit, {'downlight': entry})
    assert details['count'] == 25 and len(details['problems']) == 20
    assert details['problems'][0] == 'lightKindEdits.downlight (m00): not a member of a light kind edit'
    long = 'k' * 30 + '\x07'
    details = refused(strict, lit, {long: {}})
    assert details['problems'] == [f'lightKindEdits ({"k" * 20}...): not a kind of light fitting of this version']


def test_a_member_the_contract_lacks_is_a_problem_when_strict_and_dropped_when_lenient(lit: dict) -> None:
    details = refused(strict, lit, {'downlight': {'z': 5, 'glow': True}})
    assert details == {'problems': ['lightKindEdits.downlight (glow): not a member of a light kind edit'], 'count': 1}
    assert fv_scene.live_light_kind_edits({'downlight': {'z': 5, 'glow': True}}) == {'downlight': {'z': 5}}


# ====================================================================================================== 3. the lenient reader
live = fv_scene.live_light_kind_edits


def test_lenient_the_viewers_own_test_gives_the_same_answer() -> None:
    """The input and the output of packages/viewer/test/unit/scene/fittings.test.ts, "the lenient read of lightKindEdits"."""
    raw = {
        'downlight': {'label': '  Recessed  ', 'colour': '#aabbcc', 'z': 120, 'model': 'm0123456789ab', 'extra': 1},
        'pendant': {'label': '', 'colour': '#AABBCC', 'z': -1, 'model': 'x'},
        'strip': {'colour': '#ff2bd6', 'z': 5001},
        'spot': {'label': 'x' * 41},
        'wall': {'label': 'a\u0007b', 'z': 5000},
        'light': 'no',
    }
    assert live(raw) == {'downlight': {'label': 'Recessed', 'colour': '#aabbcc', 'z': 120, 'model': 'm0123456789ab'},
                         'wall': {'z': 5000}}
    assert live({'downlight': {'z': 1}, 'chandelier': {'z': 2}}, {'downlight'}) == {'downlight': {'z': 1}}
    for odd in (None, [], 'x', 3, True, [('downlight', {'z': 1})]):
        assert live(odd) == {}, odd
    assert list(live(raw)['downlight']) == ['label', 'colour', 'z', 'model']                # the contract's order


#: label -> what the viewer's lightLabel (JavaScript's trim, .length and the control test) gives, checked with node on 14 Dec
LABELS: list[tuple[str, str | None]] = [
    ('\t Recessed \n', 'Recessed'), (' Lamp ', 'Lamp'), ('﻿Lamp﻿', 'Lamp'), ('　Lamp　', 'Lamp'),
    (' Lamp ', 'Lamp'), ('\vLamp\f', 'Lamp'),
    ('Lamp\x1f', None), ('Lamp\x85', None), ('\x1f', None),               # Python's strip() would take these off; JavaScript's does not
    ('᠎Lamp', '᠎Lamp'), ('​Lamp​', '​Lamp​'),   # not whitespace to JavaScript
    ('\U0001F4A1' * 20, '\U0001F4A1' * 20), ('\U0001F4A1' * 21, None),    # 20 emoji are 40 UTF-16 units, 21 are 42
    ('ab\ud800', None),               # the one place the API differs from the viewer (which keeps it): UTF-8 cannot hold a lone surrogate
    ('x' * 40, 'x' * 40), ('x' * 41, None), ('a\x7fb', None), ('a\x90b', None), ('a\nb', None),
]


@pytest.mark.parametrize('label, kept', LABELS)
def test_lenient_labels_agree_with_the_viewer(label: str, kept: str | None) -> None:
    assert live({'k': {'label': label}}) == ({'k': {'label': kept}} if kept is not None else {})


@pytest.mark.parametrize('label, kept', LABELS)
def test_strict_labels_agree_with_the_lenient_ones(lit: dict, label: str, kept: str | None) -> None:
    if kept is None:
        refused(strict, lit, {'downlight': {'label': label}})
    else:
        assert strict(lit, {'downlight': {'label': label}}) == {'downlight': {'label': kept}}


MEMBER_CASES: list[tuple[str, Any, bool]] = [
    ('colour', '#aabbcc', True), ('colour', '#AABBCC', False), ('colour', '#ff2bd6', False), ('colour', 'aabbcc', False),
    ('colour', 5, False), ('colour', '#aabbcc\n', False),
    ('z', 0, True), ('z', 5000, True), ('z', 5000.5, False), ('z', -0.0, True), ('z', -1, False), ('z', math.nan, False),
    ('z', INF, False), ('z', True, False), ('z', '1', False), ('z', 10 ** 400, False),
    ('model', 'm0123456789ab', True), ('model', 'M0123456789AB', False), ('model', 'm0123456789abc', False), ('model', 7, False),
    ('model', 'm0123456789ab\n', False), ('label', 'ok', True), ('label', 3, False),
]


@pytest.mark.parametrize('member, value, good', MEMBER_CASES)
def test_one_member_at_a_time_strict_takes_what_lenient_keeps(lit: dict, member: str, value: Any, good: bool) -> None:
    entry = {'downlight': {member: value}}
    assert (live(entry) == entry) is good
    if good:
        assert strict(lit, entry) == entry
    else:
        assert live(entry) == {}
        refused(strict, lit, entry)


def test_lenient_drops_a_bad_member_keeps_the_good_ones_and_drops_an_entry_left_empty() -> None:
    raw = {'a': {'label': '', 'z': 7}, 'b': {'label': '', 'z': -7}, 'c': {}, 'd': None, 'e': [1], 'f': {'z': None, 'colour': None}}
    assert live(raw) == {'a': {'z': 7}}
    assert live({'a': {'z': 1}, 'b': {'z': 2}}, set()) == {}                              # no key passes an empty set
    assert live({'a': {'z': 1}}, None) == {'a': {'z': 1}}


def test_lenient_keeps_the_numbers_as_they_are() -> None:
    out = live({'a': {'z': 120}, 'b': {'z': 120.5}, 'c': {'z': 5000}})
    assert out == {'a': {'z': 120}, 'b': {'z': 120.5}, 'c': {'z': 5000}} and isinstance(out['a']['z'], int)


def test_light_kind_keys_are_the_models_in_its_order(lit: dict, bank: dict) -> None:
    assert fv_scene.light_kind_keys(lit) == ['downlight', 'pendant']
    assert fv_scene.light_kind_keys(bank) == [] and fv_scene.light_kind_keys(None) == [] and fv_scene.light_kind_keys({'lightKinds': [{}, 5]}) == []


# ====================================================================================================== 4. the PUT, the answer, the 412
def saved_file(store: LocalStore) -> dict:
    return read_json(overrides_file(store))  # type: ignore[return-value]


def test_a_put_saves_the_edits_and_every_reader_shows_them(client: TestClient, lit_store: LocalStore, template_file: Path) -> None:
    r = put(client, lightKindEdits={'pendant': {'z': 700, 'colour': '#abcdef'}, 'downlight': {'label': '  Recessed ', 'z': 0}})
    assert r.status_code == 200, r.text[:600]
    body = r.json()
    want = {'downlight': {'label': 'Recessed', 'z': 0.0}, 'pendant': {'colour': '#abcdef', 'z': 700.0}}
    assert body['revision'] == 1 and body['lightKindEdits'] == want
    assert list(body['lightKindEdits']) == ['downlight', 'pendant'] and list(body['lightKindEdits']['pendant']) == ['colour', 'z']
    assert 'looks' not in body and 'light' not in body and body['heights'] == {} and body['pieceEdits'] == {}
    assert client.get(HEIGHTS).json() == body and client.get(V1).json()['overrides'] == body
    with make_client(lit_store.root, template_file) as fresh:
        assert fresh.get(HEIGHTS).json() == body
    raw = overrides_file(lit_store).read_bytes()
    saved = saved_file(lit_store)
    assert list(saved) == ['format', 'heights', 'lightKindEdits', 'revision', 'updatedAt'] and raw == dumps_pretty(saved)
    assert saved['lightKindEdits'] == want and 'null' not in json.dumps(saved)


def test_absent_keeps_an_object_replaces_and_null_removes(client: TestClient, lit_store: LocalStore) -> None:
    edits = {'downlight': {'label': 'Spots', 'z': 50}, 'pendant': {'model': M1}}
    assert put(client, lightKindEdits=edits, light={'mode': 'day', 'north': 1.0, 'hour': 9.0}).status_code == 200
    want = {'downlight': {'label': 'Spots', 'z': 50.0}, 'pendant': {'model': M1}}
    # absent: a heights-only save, a record save, a choices save, a looks / views / finishes / light save all keep it
    for body in ({'heights': {'table': 600}}, {'heights': {}, 'pieceEdits': {'L1-table-001': {'removed': True}}},
                 {'heights': {}, 'modelChoices': {'kinds': {'seat': 'box'}}}, {'heights': {}, 'looks': {'walls': '#112233'}},
                 {'heights': {}, 'light': {'mode': 'night', 'north': 2.0, 'hour': 7.0}},
                 {'heights': {}, 'finishes': {'on': True}}, {'heights': {}, 'finishes': None, 'light': None}):
        r = client.put(HEIGHTS, json=body)
        assert r.status_code == 200 and r.json()['lightKindEdits'] == want, body
        assert saved_file(lit_store)['lightKindEdits'] == want, body
    # an object replaces the whole member, not a merge
    r = put(client, lightKindEdits={'pendant': {'z': 9}})
    assert r.json()['lightKindEdits'] == {'pendant': {'z': 9.0}}
    assert saved_file(lit_store)['lightKindEdits'] == {'pendant': {'z': 9.0}}
    # an object of empty entries, and {}, remove it
    for none in ({'downlight': {}}, {}):
        assert put(client, lightKindEdits={'pendant': {'z': 9}}).status_code == 200
        r = put(client, lightKindEdits=none)
        assert r.status_code == 200 and 'lightKindEdits' not in r.json(), none
        assert 'lightKindEdits' not in saved_file(lit_store), none
    # an explicit null removes it, and only it
    assert put(client, lightKindEdits={'pendant': {'z': 9}}, looks={'walls': '#112233'}).status_code == 200
    r = client.put(HEIGHTS, json={'heights': {}, 'lightKindEdits': None})
    assert r.status_code == 200 and 'lightKindEdits' not in r.json() and r.json()['looks'] == {'walls': '#112233'}
    saved = saved_file(lit_store)
    assert 'lightKindEdits' not in saved and saved['looks'] == {'walls': '#112233'} and 'null' not in json.dumps(saved)
    assert 'lightKindEdits' not in client.get(HEIGHTS).json() and 'lightKindEdits' not in client.get(V1).json()['overrides']
    assert client.put(HEIGHTS, json={'heights': {}, 'lightKindEdits': None}).status_code == 200    # a null of what is not saved


def test_the_null_is_in_the_models_fields_set_and_left_out_is_not() -> None:
    from walkthrough_api.models import HeightsUpdate
    assert 'light_kind_edits' in HeightsUpdate.model_validate({'heights': {}, 'lightKindEdits': None}).model_fields_set
    assert 'light_kind_edits' not in HeightsUpdate.model_validate({'heights': {}, 'looks': {}}).model_fields_set


def test_a_refused_put_names_the_problem_and_leaves_the_saved_file_untouched(client: TestClient, lit_store: LocalStore) -> None:
    assert put(client, lightKindEdits={'downlight': {'z': 100}}).status_code == 200
    before = overrides_file(lit_store).read_bytes()
    bad = [{'chandelier': {'z': 1}}, {'downlight': {'z': 5001}}, {'downlight': {'z': -1}}, {'downlight': {'label': 'x' * 41}},
           {'downlight': {'label': '  '}}, {'downlight': {'label': 'a\u0007'}}, {'downlight': {'colour': '#ff2bd6'}},
           {'downlight': {'colour': '#AABBCC'}}, {'downlight': {'model': 'nope'}}, {'downlight': {'z': 1}, 'strip': {'z': 1}}]
    for edits in bad:
        r = client.put(HEIGHTS, json={'heights': {'table': 600}, 'lightKindEdits': edits})
        e = err(r, 422, 'invalid_furniture_edits')
        assert e['details']['count'] >= 1 and e['message'].startswith('the light kind edits do not pass: '), edits
        assert overrides_file(lit_store).read_bytes() == before, edits
    e = err(put(client, lightKindEdits={'pendant': {'z': 5}, 'strip': {'z': 5}}), 422, 'invalid_furniture_edits')
    assert e['details'] == {'problems': ['lightKindEdits (strip): not a kind of light fitting of this version'], 'count': 1}
    assert client.get(HEIGHTS).json()['revision'] == 1


def test_a_version_without_fittings_refuses_every_key(tmp_path: Path, bank: dict, template_file: Path) -> None:
    store = new_store(tmp_path)
    add_version(store, bank)
    with make_client(store.root, template_file) as c:
        e = err(put(c, lightKindEdits={'downlight': {'z': 5}}), 422, 'invalid_furniture_edits')
        assert e['details'] == {'problems': ['lightKindEdits (downlight): not a kind of light fitting of this version'], 'count': 1}
        assert put(c, lightKindEdits={}).status_code == 200                      # nothing sent: nothing refused
        assert put(c, lightKindEdits=None).status_code == 200


def test_pydantic_refuses_what_the_contract_does_not_have(client: TestClient) -> None:
    for bad in ({'lightKindEdits': []}, {'lightKindEdits': 'x'}, {'lightKindEdits': {'downlight': 'x'}},
                {'lightKindEdits': {'downlight': {'z': '5'}}}, {'lightKindEdits': {'downlight': {'z': True}}},
                {'lightKindEdits': {'downlight': {'label': 5}}}, {'lightKindEdits': {'downlight': {'colour': 5}}},
                {'lightKindEdits': {'downlight': {'model': 5}}}, {'lightKindEdits': {'downlight': {'glow': 1}}}):
        r = put(client, **bad)
        assert r.status_code == 422 and 'detail' in r.json() and 'error' not in r.json(), (bad, r.text[:300])


def test_a_label_with_a_lone_surrogate_is_a_422_and_not_a_500(client: TestClient, lit_store: LocalStore) -> None:
    raw = b'{"heights": {}, "lightKindEdits": {"downlight": {"label": "ab\\ud800"}}}'
    r = client.put(HEIGHTS, content=raw, headers={'Content-Type': 'application/json'})
    e = err(r, 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['lightKindEdits.downlight.label: not a text of 1 - 40 characters without a control character']
    assert not overrides_file(lit_store).exists()
    assert fv_scene.live_light_kind_edits({'downlight': {'label': 'ab\ud800', 'z': 3}}) == {'downlight': {'z': 3}}
    # a kind key with one is a problem that can be answered (the sentence shows a ?)
    raw = b'{"heights": {}, "lightKindEdits": {"ab\\ud800": {"z": 3}}}'
    e = err(client.put(HEIGHTS, content=raw, headers={'Content-Type': 'application/json'}), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['lightKindEdits (ab?): not a kind of light fitting of this version']


def test_a_number_that_is_not_finite_is_refused(client: TestClient, lit_store: LocalStore) -> None:
    for bad in ('NaN', 'Infinity', '-Infinity'):
        raw = json.dumps({'heights': {}, 'lightKindEdits': {'downlight': {'z': 1.5}}}).replace('1.5', bad)
        r = client.put(HEIGHTS, content=raw, headers={'Content-Type': 'application/json'})
        e = err(r, 422, 'invalid_furniture_edits')
        assert e['details']['problems'] == ['lightKindEdits.downlight.z: not a number from 0 to 5,000 (mm)']
    assert not overrides_file(lit_store).exists()


def test_the_checks_come_after_the_record_looks_views_finishes_and_light(client: TestClient) -> None:
    both = {'light': {'mode': 'day', 'north': 400.0, 'hour': 6.0}, 'lightKindEdits': {'strip': {'z': 5}}}
    assert 'light.north' in err(put(client, **both), 422, 'invalid_furniture_edits')['details']['problems'][0]
    del both['light']
    assert 'lightKindEdits (strip)' in err(put(client, **both), 422, 'invalid_furniture_edits')['details']['problems'][0]
    r = put(client, pieceEdits={'L1-seat-004': {'kind': 'no-such-kind'}}, kindEdits={}, addedKinds=[], addedBoxes=[], lastAdded={},
            maxScenes={}, lightKindEdits={'strip': {'z': 5}})
    e = err(r, 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 1 and 'pieceEdits' in e['details']['problems'][0]


def test_a_stale_if_match_is_answered_412_with_the_live_edits_in_its_details(client: TestClient, lit_store: LocalStore) -> None:
    assert put(client, lightKindEdits={'downlight': {'z': 100, 'label': 'Mine'}}, light={'mode': 'day', 'north': 1.0, 'hour': 9.0}
               ).status_code == 200
    r = client.put(HEIGHTS, json={'heights': {}, 'lightKindEdits': {'pendant': {'z': 1}}}, headers={'If-Match': '"0"'})
    e = err(r, 412, 'revision_conflict')
    assert e['details']['revision'] == 1 and e['details']['lightKindEdits'] == {'downlight': {'label': 'Mine', 'z': 100.0}}
    assert list(e['details']) == ['revision', 'heights', 'updatedAt', 'light', 'lightKindEdits']           # the record's order
    r = client.put(HEIGHTS, json={'heights': {}, 'lightKindEdits': {'pendant': {'z': 1}}}, headers={'If-Match': '"1"'})
    assert r.status_code == 200 and r.json()['revision'] == 2
    # no lightKindEdits saved: none in the details
    assert client.put(HEIGHTS, json={'heights': {}, 'lightKindEdits': None}).status_code == 200
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert 'lightKindEdits' not in e['details']


def test_a_hand_written_file_is_answered_by_the_models_kinds_and_its_good_members_and_kept_as_it_is(
        client: TestClient, lit_store: LocalStore, template_file: Path) -> None:
    hand = {'downlight': {'label': ' Hand ', 'z': 20, 'extra': 1}, 'chandelier': {'z': 5}, 'pendant': {'z': -4}, 'strip': 'no',
            'spot': {}}
    lit_store.write_overrides('carry', 1, {}, fv={'lightKindEdits': hand})
    assert saved_file(lit_store)['lightKindEdits'] == hand                        # the store writes what it is given
    body = client.get(HEIGHTS).json()
    assert body['lightKindEdits'] == {'downlight': {'label': 'Hand', 'z': 20.0}}
    assert client.get(V1).json()['overrides']['lightKindEdits'] == body['lightKindEdits']
    # a save that does not send it keeps the file's entry as it stands (odd members and kinds included)
    r = client.put(HEIGHTS, json={'heights': {'table': 600}})
    assert r.status_code == 200 and r.json()['lightKindEdits'] == body['lightKindEdits']
    assert saved_file(lit_store)['lightKindEdits'] == hand
    # every entry odd: nothing is answered and the member stays in the file
    lit_store.write_overrides('carry', 1, {}, fv={'lightKindEdits': {'chandelier': {'z': 5}, 'pendant': {'label': ''}}})
    with make_client(lit_store.root, template_file) as fresh:
        assert 'lightKindEdits' not in fresh.get(HEIGHTS).json() and 'lightKindEdits' not in fresh.get(V1).json()['overrides']
        details = err(fresh.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')['details']
        assert 'lightKindEdits' not in details


def test_a_light_kind_edit_alone_is_a_scene_member_of_a_version_without_furniture(tmp_path: Path, lit: dict, template_file: Path) -> None:
    store = new_store(tmp_path)
    add_version(store, without_furniture(lit))
    url = f'{P}/carry/versions/1/furniture-heights'
    with make_client(store.root, template_file) as c:
        assert c.get(V1).json()['hasFurniture'] is False
        assert c.get(url).status_code == 404                                    # the GET still answers no_furniture
        e = err(put(c, url), 404, 'no_furniture')                               # no scene member: nothing to save
        assert e['message']
        r = put(c, url, lightKindEdits={'pendant': {'label': 'Drops'}})
        assert r.status_code == 200, r.text[:400]
        assert r.json()['lightKindEdits'] == {'pendant': {'label': 'Drops'}}
        assert c.get(V1).json()['overrides']['lightKindEdits'] == {'pendant': {'label': 'Drops'}}
        assert saved_file(store)['lightKindEdits'] == {'pendant': {'label': 'Drops'}} and set(saved_file(store)) == {
            'format', 'heights', 'lightKindEdits', 'revision', 'updatedAt'}
        # with a furniture member or heights in the body it is still refused
        assert put(c, url, lightKindEdits={'pendant': {'z': 1}}, pieceEdits={'L1-table-001': {'removed': True}}).status_code == 404
        assert c.put(url, json={'heights': {'table': 600}, 'lightKindEdits': {'pendant': {'z': 1}}}).status_code == 404
        e = err(put(c, url, lightKindEdits={'chandelier': {'z': 1}}), 422, 'invalid_furniture_edits')       # the model's kinds count
        assert 'chandelier' in e['details']['problems'][0]
        r = c.put(url, json={'heights': {}, 'lightKindEdits': None})            # an explicit null removes it
        assert r.status_code == 200 and 'lightKindEdits' not in r.json()
        assert 'lightKindEdits' not in saved_file(store)


def test_the_model_is_read_only_when_the_file_has_light_kind_edits(lit_store: LocalStore) -> None:
    def boom() -> dict:
        raise AssertionError('the model was read')

    lit_store.write_overrides('carry', 1, {}, fv={'light': {'mode': 'day', 'north': 0.0, 'hour': 9.0}})
    saved = lit_store.read_overrides('carry', 1)
    assert views_module.overrides_of(saved, boom).light is not None
    assert views_module.conflict_details(saved, boom)['light']                            # type: ignore[arg-type]
    lit_store.write_overrides('carry', 1, {}, fv={'lightKindEdits': {'downlight': {'z': 5}}})
    saved = lit_store.read_overrides('carry', 1)
    with pytest.raises(AssertionError):
        views_module.overrides_of(saved, boom)
    with pytest.raises(ValueError, match='light kind edits'):
        views_module.overrides_of(saved, None)
    assert views_module.live_saved_light_kind_edits(saved, lit_store_model(lit_store)) == {'downlight': {'z': 5}}
    assert views_module.overrides_of(None, boom).light_kind_edits == {} and views_module.live_saved_light_kind_edits(None, None) == {}


# ====================================================================================================== 5. the carry, by kind key
def carried(tmp: Path, old: dict, new: dict, edits: dict | None, **record: Any) -> tuple[LocalStore, dict | None]:
    """v1 = old with the record (`edits` and what else `record` names), v2 = new saved with the carry tick: (store, v2's
    overrides.json or None)."""
    tmp.mkdir(parents=True, exist_ok=True)
    store = new_store(tmp)
    add_version(store, old)
    store.write_overrides('carry', 1, record.pop('heights', {}), fv={'lightKindEdits': edits, **record})
    assert add_version(store, new, carry=1) == 2
    path = overrides_file(store, 2)
    return store, read_json(path) if path.is_file() else None  # type: ignore[return-value]


def test_the_edits_are_carried_by_kind_key_with_the_same_drawing(tmp_path: Path, lit: dict) -> None:
    edits = {'pendant': {'z': 700, 'model': M1}, 'downlight': {'label': 'Recessed', 'colour': '#aabbcc'}}
    _, o = carried(tmp_path, lit, lit, edits)
    assert o is not None and o['lightKindEdits'] == {'pendant': {'z': 700, 'model': M1},
                                                     'downlight': {'label': 'Recessed', 'colour': '#aabbcc'}}
    assert list(o) == ['format', 'heights', 'lightKindEdits', 'revision', 'updatedAt'] and o['revision'] == 1


def test_a_record_with_only_edits_is_carried_and_nothing_else_is_listed(tmp_path: Path, lit: dict) -> None:
    store, o = carried(tmp_path, lit, lit, {'downlight': {'z': 5}})
    assert o is not None and o['lightKindEdits'] == {'downlight': {'z': 5}} and o['heights'] == {}
    assert not (store.version_dir('carry', 2) / 'source' / 'carried-edits.json').exists()       # a kind edit loses no box


def test_a_kind_the_new_version_lacks_is_dropped_without_a_row(tmp_path: Path, lit: dict) -> None:
    edits = {'pendant': {'z': 700}, 'downlight': {'z': 5}}
    store, o = carried(tmp_path, lit, only_downlights(lit), edits)
    assert o is not None and o['lightKindEdits'] == {'downlight': {'z': 5}}
    assert not (store.version_dir('carry', 2) / 'source' / 'carried-edits.json').exists()
    # every kind gone (a version with no fittings): nothing carries, and no overrides file is written for it
    store, o = carried(tmp_path / 'none', lit, without_lights(lit), edits)
    assert o is None and not overrides_file(store, 2).exists()
    # only the kinds the new version has: the new model's order is not the edits' (the edits keep their own order)
    renamed = copy.deepcopy(lit)
    for x in (*renamed['lights'], *renamed['lightKinds']):
        if x.get('key') == 'pendant' or x.get('kind') == 'pendant':
            x['key' if 'key' in x else 'kind'] = 'chandelier'
    assert builtmodel.issues(renamed) == []
    _, o = carried(tmp_path / 'renamed', lit, renamed, edits)
    assert o is not None and o['lightKindEdits'] == {'downlight': {'z': 5}}


def test_the_edits_carry_with_the_rest_of_the_record_and_when_the_floors_move(tmp_path: Path, lit: dict) -> None:
    moved = basement(lit)                                                   # the same fittings on floors that moved up one
    for x in moved['lights']:
        x['floor'] = {'L1': 'L2', 'L2': 'L3'}[x['floor']]
    assert builtmodel.issues(moved) == []
    _, o = carried(tmp_path, lit, moved, {'downlight': {'z': 5}}, looks={'walls': '#112233'}, light={'mode': 'day', 'north': 3.0, 'hour': 9.0},
                   heights={'table': 600})
    assert o is not None and o['lightKindEdits'] == {'downlight': {'z': 5}} and o['looks'] == {'walls': '#112233'}
    assert o['light'] == {'mode': 'day', 'north': 3.0, 'hour': 9.0} and o['heights'] == {'table': 600}
    assert list(o) == ['format', 'heights', 'looks', 'light', 'lightKindEdits', 'revision', 'updatedAt']


def test_the_carry_reads_leniently(tmp_path: Path, lit: dict) -> None:
    hand = {'downlight': {'label': '', 'z': 7, 'extra': 1}, 'pendant': {'z': -1}, 'strip': {'z': 1}, 'spot': 'no'}
    _, o = carried(tmp_path, lit, lit, hand)
    assert o is not None and o['lightKindEdits'] == {'downlight': {'z': 7}}
    _, o = carried(tmp_path / 'all-odd', lit, lit, {'pendant': {'z': -1}, 'strip': {'z': 1}})
    assert o is None                                                                      # nothing good: nothing carried


def test_carry_scene_by_itself(lit: dict, bank: dict) -> None:
    edits = {'downlight': {'z': 5}, 'pendant': {'label': 'P'}, 'chandelier': {'z': 1}}
    out = fv_scene.carry_scene(None, None, None, lit, saved_light_kind_edits=edits)
    assert out == {'lightKindEdits': {'downlight': {'z': 5}, 'pendant': {'label': 'P'}}}
    assert fv_scene.carry_scene(None, None, None, only_downlights(lit), saved_light_kind_edits=edits) == {
        'lightKindEdits': {'downlight': {'z': 5}}}
    assert fv_scene.carry_scene(None, None, None, bank, saved_light_kind_edits=edits) == {}
    assert fv_scene.carry_scene(None, None, None, lit) == {} and fv_scene.carry_scene(None, None, None, lit, saved_light_kind_edits={}) == {}
    # the others are carried as before and the new member is only added
    assert set(fv_scene.carry_scene(None, {'walls': '#112233'}, None, lit, saved_light={'mode': 'day', 'north': 0.0, 'hour': 9.0},
                                    saved_light_kind_edits=edits)) == {'looks', 'light', 'lightKindEdits'}


def test_a_record_without_edits_carries_exactly_as_before(tmp_path: Path, lit: dict) -> None:
    store, o = carried(tmp_path, lit, lit, None, looks={'walls': '#112233'})
    assert o is not None and 'lightKindEdits' not in o and list(o) == ['format', 'heights', 'looks', 'revision', 'updatedAt']
    store, o = carried(tmp_path / 'nothing', lit, lit, None)
    assert o is None


# ====================================================================================================== 6. the offline check
def test_check_viewer_refuses_a_template_older_than_the_fittings_only_when_asked() -> None:
    assert offline.VIEWER_OF_FITTINGS == 'light-fittings/1'
    offline.check_viewer(OLD_TEMPLATE)
    offline.check_viewer(OLD_TEMPLATE, models=False, finishes=False, fittings=False)
    with pytest.raises(offline.OfflineTemplateError, match=r'before the light fittings \('):
        offline.check_viewer(OLD_TEMPLATE, fittings=True)
    offline.check_viewer(OLD_TEMPLATE.replace('p.addedBoxes', f'p.addedBoxes;"{offline.VIEWER_OF_FITTINGS}"'), fittings=True)
    offline.check_viewer('<html>a hand-made template</html>', fittings=True)                  # no viewer's code: not judged
    # the older words are asked first
    with pytest.raises(offline.OfflineTemplateError, match='before the finishes'):
        offline.check_viewer(OLD_TEMPLATE, finishes=True, fittings=True)
    word = offline.VIEWER_OF_FITTINGS
    with pytest.raises(offline.OfflineTemplateError, match='before the furniture models'):
        offline.check_viewer(OLD_TEMPLATE.replace('p.addedBoxes', f'p.addedBoxes;"{word}"'), models=True, fittings=True)


def test_the_word_the_check_looks_for_is_in_the_viewer() -> None:
    source = (APP / 'packages' / 'viewer' / 'src' / 'scene' / 'fittings.ts').read_text(encoding='utf-8')
    assert f"FITTINGS_FORMAT = '{offline.VIEWER_OF_FITTINGS}'" in source


def test_a_model_with_fittings_refuses_a_template_without_the_word(tmp_path: Path, lit: dict, bank: dict, template_file: Path) -> None:
    store = new_store(tmp_path)
    add_version(store, lit)                                                  # v1: fittings
    add_version(store, bank)                                                 # v2: none
    template_file.write_text(OLD_TEMPLATE, encoding='utf-8')
    with make_client(store.root, template_file) as c:
        url = f'{P}/carry/versions/1/downloads/offline-html'
        r = c.get(url)
        assert r.status_code == 503 and r.json()['error']['code'] == 'offline_template_invalid'
        assert 'before the light fittings' in r.json()['error']['message']
        assert c.get(f'{P}/carry/versions/2/downloads/offline-html').status_code == 200    # no fittings: nothing is asked
        template_file.write_text(OLD_TEMPLATE.replace('p.addedBoxes', f'p.addedBoxes;"{offline.VIEWER_OF_FITTINGS}"'), encoding='utf-8')
        r = c.get(url)
        assert r.status_code == 200
        html = r.content.decode('utf-8')
        data = html.split('id="wtv-data">', 1)[1].split('</script>', 1)[0]
        payload = json.loads(data)
        assert len(payload['model']['lights']) == 3 and [k['key'] for k in payload['model']['lightKinds']] == ['downlight', 'pendant']
        # the saved edits travel in the overrides, as stored
        assert put(c, lightKindEdits={'pendant': {'z': 5}}).status_code == 200
        payload = json.loads(c.get(url).content.decode('utf-8').split('id="wtv-data">', 1)[1].split('</script>', 1)[0])
        assert payload['overrides']['lightKindEdits'] == {'pendant': {'z': 5.0}}


def test_an_empty_lights_list_asks_for_nothing(tmp_path: Path, bank: dict, template_file: Path) -> None:
    store = new_store(tmp_path)
    add_version(store, {**bank, 'lights': [], 'lightKinds': []})
    template_file.write_text(OLD_TEMPLATE, encoding='utf-8')
    with make_client(store.root, template_file) as c:
        assert c.get(f'{P}/carry/versions/1/downloads/offline-html').status_code == 200


# ====================================================================================================== 7. the new draft's option
def test_every_new_draft_reads_the_fittings(api_fake: tuple[TestClient, FakeJobRunner]) -> None:
    api, fake = api_fake
    assert adopt.OPTIONS['lights'] == 'read' and NEW_LIGHTS == {'lights': 'read'} and OLD_LIGHTS == {'lights': None}
    b = start(api, new_project(api))
    assert prepare_spec(fake)['options']['lights'] == 'read'                       # chosen at revision 0 ...
    assert b['settings']['options']['lights'] == 'read' and b['settingsRevision'] == 1   # ... and kept by the adoption


def test_a_recipe_without_the_key_gets_it_and_one_that_names_it_keeps_it() -> None:
    recipe = BuildSettings.model_validate(load(APP / 'fixtures' / 'upload' / 'settings' / 'bank.json')).model_dump(
        mode='json', by_alias=True)
    assert 'lights' not in recipe['options']                                      # a None `lights` is left out of a settings document
    frame = adopt.ProjectFrame(None, {}, None, None)
    assert adopt.recipe_settings(recipe, [], frame)['options']['lights'] == 'read'
    assert 'lights' not in recipe['options']                                      # the recipe given is not changed
    named = copy.deepcopy(recipe)
    named['options']['lights'] = 'read'
    assert adopt.recipe_settings(named, [], frame)['options']['lights'] == 'read'
    nulled = copy.deepcopy(recipe)
    nulled['options']['lights'] = None
    assert adopt.recipe_settings(nulled, [], frame)['options']['lights'] == 'read'
    # the other options go through as they were
    got = adopt.recipe_settings(recipe, [], frame)['options']
    assert {k: v for k, v in got.items() if k != 'lights'} == recipe['options']


@pytest.mark.parametrize('how', [{'sources': None}, {'sources': None, 'from': {'kind': 'version', 'version': 1}}],
                         ids=['latest', 'version-1'])
def test_a_draft_from_a_saved_version_reads_the_fittings_too(api_fake: tuple[TestClient, FakeJobRunner], data_copy: Path,
                                                             how: dict) -> None:
    api, fake = api_fake
    pid, recipe_file = saved_v1(api, data_copy)
    assert 'lights' not in load(recipe_file)['options']                           # v1's recipe names none
    r = api.post(f'{P}/{pid}/builds', json=how)
    assert r.status_code == 201, r.text[:400]
    assert prepare_spec(fake)['options']['lights'] == 'read' and r.json()['settings']['options']['lights'] == 'read'
    # a recipe that names 'read' keeps it, in the file and in the draft
    stored = load(recipe_file)
    stored['options']['lights'] = 'read'
    recipe_file.write_bytes(dumps_pretty(stored))
    r = api.post(f'{P}/{pid}/builds', json=how)
    assert r.status_code == 201 and r.json()['settings']['options']['lights'] == 'read'


def test_an_open_draft_and_a_settings_save_without_the_key_read_none(api_fake: tuple[TestClient, FakeJobRunner]) -> None:
    api, fake = api_fake
    b = ready(api)                                    # the bank's settings, saved by a tab that names no `lights` (before FV)
    assert 'lights' not in b['settings']['options']
    b = api.post(f'{b["url"]}/run', json={}).json()
    assert 'lights' not in load(fake.started[-1] / 'spec.json')['settings']['options']
    assert 'lights' not in b['result']                                            # no fittings: the member is left out
    assert b['result']['stale'] is False


# ====================================================================================================== 8. the stale test and the result
def test_a_run_and_its_settings_with_lights_read_are_equal_and_a_change_is_stale(api_fake: tuple[TestClient, FakeJobRunner]) -> None:
    api, fake = api_fake
    b = ready(api)
    s = copy.deepcopy(b['settings'])
    s['options']['lights'] = 'read'
    b = save_settings(api, b, s).json()
    b = api.post(f'{b["url"]}/run', json={}).json()
    assert load(fake.started[-1] / 'spec.json')['settings']['options']['lights'] == 'read'
    assert b['result']['stale'] is False
    d = save_settings(api, b, b['settings']).json()                                       # a save that changes nothing
    assert d['settingsRevision'] == b['settingsRevision'] + 1 and d['result']['stale'] is False
    off = copy.deepcopy(d['settings'])
    del off['options']['lights']
    d = save_settings(api, d, off).json()
    assert d['result']['stale'] is True                                                   # fittings off: the model would change
    d = save_settings(api, d, s).json()
    assert d['result']['stale'] is False
    # the recipe itself: both sides as the settings model dumps them (a None `lights` is left out of both)
    plain = BuildSettings.model_validate(off).model_dump(mode='json', by_alias=True)
    assert builds._recipe(plain) == builds._recipe(BuildSettings.model_validate(plain).model_dump(mode='json', by_alias=True))
    assert builds._recipe(plain) != builds._recipe(BuildSettings.model_validate(s).model_dump(mode='json', by_alias=True))


def run_with_model(fake: FakeJobRunner, max_name: str, model: dict) -> None:
    """The next build runs answer `model` (its Max script re-stamped: a run whose script names another model is refused)."""
    raw = dumps_compact(model)
    stamp = sha1_hex(raw)[:12].encode('ascii')
    fake.mutate['model.json'] = lambda _data: raw
    fake.mutate[max_name] = lambda data: re.sub(rb'\(model data [0-9a-f]{12}\)', b'(model data ' + stamp + b')', data, count=1)


def test_the_result_counts_the_fittings_when_the_model_has_some(api_fake: tuple[TestClient, FakeJobRunner], bank: dict) -> None:
    api, fake = api_fake
    b = ready(api)
    max_name = b['settings']['project']['maxFileName']
    run_with_model(fake, max_name, with_lights(bank))
    s = copy.deepcopy(b['settings'])
    s['options']['lights'] = 'read'
    b = save_settings(api, b, s).json()
    b = api.post(f'{b["url"]}/run', json={}).json()
    assert b['result'] is not None and b['result']['lights'] == 3, b.get('error') or b['result']
    assert b['result']['stale'] is False
    assert api.get(b['url']).json()['result']['lights'] == 3
    # an empty list and a model of before: the member is absent, never 0
    for model in ({**bank, 'lights': [], 'lightKinds': []}, bank):
        run_with_model(fake, max_name, model)
        b = api.post(f'{b["url"]}/run', json={}).json()
        assert b['result'] is not None and 'lights' not in b['result']


@pytest.fixture
def api_fake(data_copy: Path, template_file: Path) -> Iterator[tuple[TestClient, FakeJobRunner]]:
    fake = FakeJobRunner()
    with make_client(data_copy, template_file, jobs=fake) as c:
        yield c, fake
