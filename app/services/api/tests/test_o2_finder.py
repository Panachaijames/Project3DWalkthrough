"""The door finder's option through the API, with the FakeJobRunner (docs/doors/DESIGN.md DR-3.1, DRA-3, DRA-5; step
O2): which door finder a new draft gets (every row of DR-3.1.2's table, from a saved version and from another build,
read on the raw stored file), old settings coming back with `openings: null` (not 'v1') and an open draft never
rewritten, a run made before the round not stale after a save that changes nothing, and BuildResultInfo.doorFinder (the
run's spec's finder; 'v1' when it names none; no result before a run)."""
from __future__ import annotations

import copy
import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import make_client
from test_u5_builds import bank_for, new_project, ready, save_settings, start
from upkit import FX, SHA1, FakeJobRunner, load
from walkthrough_api.drafts import builds
from walkthrough_api.drafts.adopt import RULE_KEYS, finder_for
from walkthrough_api.jsonio import dumps_pretty
from walkthrough_api.models_upload import NEW_FINDER, NEW_RULES, OLD_FINDER, OLD_RULES, BuildSettings

P = '/api/projects'
SAVE = {'label': 'door finder 2', 'carryHeights': True, 'rememberMapping': False}
MIXED = {'slabs': 'network', 'ceilings': 'off', 'stairs': 'climb'}           # a legal mix nobody proposes
ABSENT = 'absent'
#: The rule keys a raw settings file carries (DR-3.1.2's second column).
ROOMS: dict[str, dict[str, str]] = {
    'none': {},                          # written before the rooms milestone (10 Nov): none of the three keys
    'new': NEW_RULES,                    # slabs 'network'
    'old': OLD_RULES,                    # slabs 'closed-rooms': put back to the earlier way
    'mixed': MIXED,                      # slabs 'network'
    'stairs-only': {'stairs': 'lines'},  # carries the keys; its missing slabs key is the old rule, 'closed-rooms'
}


@pytest.fixture
def fake() -> FakeJobRunner:
    return FakeJobRunner()


@pytest.fixture
def api(data_copy: Path, template_file: Path, fake: FakeJobRunner) -> Iterator[TestClient]:
    with make_client(data_copy, template_file, jobs=fake) as c:
        yield c


def rules(settings: dict) -> dict:
    return {k: settings['options'][k] for k in RULE_KEYS}


def finder(settings: dict) -> str | None:
    return settings['options']['openings']


def prepare_spec(fake: FakeJobRunner) -> dict:
    """The settings the newest prepare was started with: revision 0, which createBuild chose."""
    run = next(p for p in reversed(fake.started) if p.name.endswith('-prepare'))
    return load(run / 'spec.json')['settings']


def settings_file(data: Path, b: dict) -> Path:
    return data / 'projects' / b['projectId'] / 'builds' / b['id'] / 'settings.json'


def as_stored(s: dict, rooms: str, openings: str | None) -> dict:
    """A settings document as some API wrote it: the rule keys of `rooms` and no other, and `openings` absent, null,
    'v1' or 'v2'."""
    s = copy.deepcopy(s)
    for k in (*RULE_KEYS, 'openings'):
        s['options'].pop(k, None)
    s['options'].update(ROOMS[rooms])
    if openings != ABSENT:
        s['options']['openings'] = openings
    return s


def without_the_round(s: dict) -> dict:
    """Settings as an API of before the door finder's second round wrote them: none of the round's members."""
    s = copy.deepcopy(s)
    s['options'].pop('openings', None)
    s.pop('wallsWithFurniture', None)
    s['fixes'].pop('addedOpenings', None)
    for fix in s['fixes'].get('rooms', []):
        fix.pop('of', None)
    return s


def room_fix(of: dict | None = None) -> dict:
    return {'floor': 'L1', 'at': [3.0, 4.0], 'name': 'Hall', 'slab': 'auto', 'ceiling': 'auto', 'of': of}


# =============================================================================================== DR-3.1.2 (DRA-3)
#: Every row of DR-3.1.2's table: (draft made from, rule keys in the raw file, `openings` in the raw file) -> (the
#: rules, the finder) revision 0 gets. 'absent' and null are one row of the table; both are run.
TABLE = [
    ('nothing', None, None, NEW_RULES, 'v2'),             # a new project: proposal, then adopt
    ('seeded', None, None, NEW_RULES, 'v2'),              # a seeded project: no recipe either
    *[(source, *row) for source in ('version', 'build') for row in [
        ('none', ABSENT, NEW_RULES, 'v2'), ('none', None, NEW_RULES, 'v2'),        # written before 10 Nov
        ('new', ABSENT, NEW_RULES, 'v2'), ('new', None, NEW_RULES, 'v2'),          # slabs 'network'
        ('mixed', None, MIXED, 'v2'),
        ('old', ABSENT, OLD_RULES, 'v1'), ('old', None, OLD_RULES, 'v1'),          # 'closed-rooms': 'v1' written
        ('stairs-only', None, OLD_RULES, 'v1'),
        ('old', 'v2', OLD_RULES, 'v2'), ('new', 'v1', NEW_RULES, 'v1'),            # any, 'v1' or 'v2': kept
        ('mixed', 'v1', MIXED, 'v1'), ('none', 'v1', NEW_RULES, 'v1'), ('none', 'v2', NEW_RULES, 'v2'),
    ]],
]


@pytest.mark.parametrize('source,rooms,openings,want_rules,want_finder', TABLE,
                         ids=[f'{s}-{r}-{"null" if o is None else o}' if r else s for s, r, o, *_ in TABLE])
def test_who_gets_v2(api: TestClient, fake: FakeJobRunner, data_copy: Path, source: str, rooms: str | None,
                     openings: str | None, want_rules: dict, want_finder: str) -> None:
    raw_file: Path | None = None
    if source in ('nothing', 'seeded'):
        n = start(api, new_project(api) if source == 'nothing' else 'bank-sampeng')
        build = load(data_copy / 'projects' / n['projectId'] / 'builds' / n['id'] / 'build.json')
        assert build['from'] == {'kind': 'none'}
    else:
        b = ready(api)
        pid = b['projectId']
        if source == 'version':
            b = api.post(f'{b["url"]}/run', json={}).json()
            assert api.post(f'{b["url"]}/save', json=SAVE).status_code == 201
            raw_file = data_copy / 'projects' / pid / 'versions' / '1' / 'project-data.json'
            raw_file.write_bytes(dumps_pretty(as_stored(load(raw_file), rooms, openings)))   # type: ignore[arg-type]
            body = {'sources': None, 'from': {'kind': 'version', 'version': 1}}
        else:
            raw_file = settings_file(data_copy, b)
            stored = load(raw_file)
            stored['settings'] = as_stored(stored['settings'], rooms, openings)              # type: ignore[arg-type]
            raw_file.write_bytes(dumps_pretty(stored))
            body = {'sources': None, 'from': {'kind': 'build', 'build': b['id']}}
        before = raw_file.read_bytes()
        r = api.post(f'{P}/{pid}/builds', json=body)
        assert r.status_code == 201, r.text[:400]
        n = r.json()
        assert raw_file.read_bytes() == before                    # the recipe is read, never rewritten
    zero = prepare_spec(fake)
    assert (rules(zero), finder(zero)) == (want_rules, want_finder)                      # chosen at revision 0 ...
    assert n['settingsRevision'] == 1
    assert (rules(n['settings']), finder(n['settings'])) == (want_rules, want_finder)    # ... and kept by the adoption
    # written out: the earlier way's 'v1' is in the new draft's file itself (C2-2), not left to a missing key
    assert load(settings_file(data_copy, n))['settings']['options']['openings'] == want_finder
    if raw_file is not None:                                     # a draft from a recipe is reviewed: its first build
        n = api.post(f'{n["url"]}/run', json={}).json()          # runs that finder
        assert load(fake.started[-1] / 'spec.json')['settings']['options']['openings'] == want_finder
        assert n['result']['doorFinder'] == want_finder


def test_a_new_draft_gets_finder_2_whatever_the_proposal_says(api: TestClient, fake: FakeJobRunner) -> None:
    proposal = load(FX / 'runs' / 'bank-prepare' / 'out' / 'proposed-settings.json')
    assert 'openings' not in proposal['options']                 # a worker of before the round proposes no finder

    def first_finder(data: bytes) -> bytes:
        p = json.loads(data)
        p['options'] = {**p['options'], **OLD_FINDER}
        return dumps_pretty(p)
    fake.mutate['proposed-settings.json'] = first_finder
    b = start(api, new_project(api))
    assert b['settingsRevision'] == 1 and finder(b['settings']) == 'v2' and rules(b['settings']) == NEW_RULES
    assert finder(prepare_spec(fake)) == 'v2'                    # revision 0 had it too (adopt.OPTIONS)


@pytest.mark.parametrize('raw,want', [
    (None, NEW_FINDER), ('not a document', NEW_FINDER), ({}, NEW_FINDER), ({'options': None}, NEW_FINDER),
    ({'options': {}}, NEW_FINDER), ({'options': {'openings': None}}, NEW_FINDER),
    ({'options': {'openings': 'v3'}}, NEW_FINDER),                        # not a finder: as if absent
    ({'options': {'slabs': 'network'}}, NEW_FINDER), ({'options': {'slabs': 'closed-rooms'}}, OLD_FINDER),
    ({'options': {'ceilings': 'off'}}, OLD_FINDER), ({'options': {**NEW_RULES, 'openings': 'v1'}}, OLD_FINDER),
    ({'options': {**OLD_RULES, 'openings': 'v2'}}, NEW_FINDER), ({'options': {'openings': 'v1'}}, OLD_FINDER),
], ids=['none', 'text', 'empty', 'options-null', 'no-keys', 'null', 'v3', 'network', 'closed-rooms', 'ceilings-only',
        'new-v1', 'old-v2', 'only-v1'])
def test_finder_for_reads_the_raw_file(raw: object, want: dict) -> None:
    assert finder_for(raw) == want


# =============================================================================================== old settings (DRA-3)
def test_old_settings_come_back_null(api: TestClient, fake: FakeJobRunner, data_copy: Path) -> None:
    b = start(api, new_project(api))
    assert finder(b['settings']) == 'v2'                                     # a new draft
    s = bank_for(b)                                                         # the upload milestone's fixture ...
    s['fixes']['rooms'] = [{'floor': 'L1', 'at': [1.0, 2.0], 'name': 'Hall', 'slab': 'auto', 'ceiling': 'auto'}]
    assert 'openings' not in s['options'] and 'wallsWithFurniture' not in s and 'addedOpenings' not in s['fixes']
    r = save_settings(api, b, s)                                            # ... with none of the round's members
    assert r.status_code == 200, r.text[:400]
    got = r.json()['settings']
    assert got['options']['openings'] is None                              # null, not 'v1' (DRA-3)
    assert got['wallsWithFurniture'] == [] and got['fixes']['addedOpenings'] == []
    assert [x['of'] for x in got['fixes']['rooms']] == [None]
    stored = load(settings_file(data_copy, r.json()))['settings']
    assert stored == got and 'openings' in stored['options']                # written out with null at the save
    # a run of it names no finder, and its result says the first one
    b = api.post(f'{r.json()["url"]}/run', json={}).json()
    assert load(fake.started[-1] / 'spec.json')['settings']['options']['openings'] is None
    assert b['result']['doorFinder'] == 'v1'
    # the saved versions' recipes of 9 Nov and the rooms milestone's fixtures read the same way; the round's name v2
    for name in ('recipes/house', 'recipes/suite', 'recipes/tower', 'recipes/suite-revit', 'bank', 'bank-rooms',
                 'suite-revit-rooms', 'bank-doors', 'suite-revit-doors'):
        raw = json.loads((FX / 'settings' / f'{name}.json').read_bytes())
        s = BuildSettings.model_validate(raw).model_dump(mode='json', by_alias=True)
        assert s['options']['openings'] == ('v2' if name.endswith('-doors') else None), name
        assert ('openings' in raw['options']) is name.endswith('-doors'), name


def test_an_open_draft_is_never_rewritten(api: TestClient, fake: FakeJobRunner, data_copy: Path) -> None:
    """DR-3.1.2: an open draft of before the round is never rewritten. With no key it builds the first finder."""
    b = ready(api)
    path = settings_file(data_copy, b)
    stored = load(path)
    stored['settings'] = without_the_round(stored['settings'])
    path.write_bytes(dumps_pretty(stored))
    before = path.read_bytes()
    d = api.get(b['url']).json()
    assert finder(d['settings']) is None and d['settings']['wallsWithFurniture'] == []
    d = api.post(f'{b["url"]}/run', json={}).json()
    assert d['result']['doorFinder'] == 'v1'
    assert load(fake.started[-1] / 'spec.json')['settings']['options']['openings'] is None
    api.get(b['url'])
    assert path.read_bytes() == before                                      # read, built: never rewritten


# =============================================================================================== stale (DRA-5)
def test_run_before_round_not_stale(api: TestClient, fake: FakeJobRunner, data_copy: Path) -> None:
    b = ready(api)
    s = copy.deepcopy(b['settings'])
    s['fixes']['rooms'] = [room_fix()]
    b = save_settings(api, b, s).json()
    b = api.post(f'{b["url"]}/run', json={}).json()
    assert b['result']['stale'] is False
    # the run as an API of before the round started it: its spec has none of the round's members
    run = fake.started[-1]
    spec = load(run / 'spec.json')
    spec['settings'] = without_the_round(spec['settings'])
    (run / 'spec.json').write_bytes(dumps_pretty(spec))
    d = api.get(b['url']).json()
    assert d['result']['stale'] is False and d['result']['doorFinder'] == 'v1'
    # a save that changes nothing: a new revision, the same recipe (DRA-5)
    d = save_settings(api, d, d['settings']).json()
    assert d['settingsRevision'] == b['settingsRevision'] + 1 and d['result']['stale'] is False
    # each real change of the round's members makes it stale, and going back does not. An explicit 'v1' is a change
    # too: it builds as null does, but a version saved with it hands 'v1' to its next draft (DR-3.1.2)
    memory = {'area': 18.5, 'names': ['Hall'], 'c': [3.0, 4.0], 'source': SHA1}
    added = {'floor': 'L1', 'a': [1.0, 2.0], 'b': [1.9, 2.0], 'kind': 'door', 'head': None, 'sill': None}
    for change in (lambda x: x['options'].update(openings='v2'), lambda x: x['options'].update(openings='v1'),
                   lambda x: x.update(wallsWithFurniture=['A-WALL']),
                   lambda x: x['fixes']['rooms'][0].update(of=memory),
                   lambda x: x['fixes'].update(addedOpenings=[added])):
        changed = copy.deepcopy(d['settings'])
        change(changed)
        e = save_settings(api, d, changed)
        assert e.status_code == 200, e.text[:400]
        assert e.json()['result']['stale'] is True, changed
        d = save_settings(api, e.json(), d['settings']).json()
        assert d['result']['stale'] is False
    # and Save takes the run: the version's recipe is the run's own, as it ran
    r = api.post(f'{d["url"]}/save', json=SAVE)
    assert r.status_code == 201, r.text[:400]
    recipe = load(data_copy / 'projects' / d['projectId'] / 'versions' / '1' / 'project-data.json')
    assert 'openings' not in recipe['options'] and 'wallsWithFurniture' not in recipe


def test_recipe_drops_only_the_defaults() -> None:
    s = BuildSettings.model_validate(load(FX / 'settings' / 'bank-rooms.json')).model_dump(mode='json', by_alias=True)
    memory = {'area': 18.5, 'names': ['Hall'], 'c': [3.0, 4.0], 'source': SHA1}
    s['fixes']['rooms'] = [room_fix(), room_fix(memory)]
    given = copy.deepcopy(s)
    r = builds._recipe(s)
    assert s == given                                            # not changed (a run's spec is a cached record)
    assert 'office' not in r and 'openings' not in r['options'] and 'wallsWithFurniture' not in r
    assert 'addedOpenings' not in r['fixes'] and 'of' not in r['fixes']['rooms'][0]
    assert r['fixes']['rooms'][1]['of'] == memory and r['options'] == {k: v for k, v in s['options'].items()
                                                                       if k != 'openings'}
    named = {**s, 'options': {**s['options'], 'openings': 'v1'}, 'wallsWithFurniture': ['A-WALL'],
             'fixes': {**s['fixes'], 'addedOpenings': [{'floor': 'L1', 'a': [1.0, 2.0], 'b': [1.9, 2.0],
                                                        'kind': 'door', 'head': None, 'sill': None}]}}
    r = builds._recipe(named)
    assert r['options']['openings'] == 'v1' and r['wallsWithFurniture'] == ['A-WALL'] and r['fixes']['addedOpenings']
    plain = {**s, 'fixes': {**s['fixes'], 'rooms': [room_fix()]}}            # every member of the round at its default
    assert builds._recipe(without_the_round(plain)) == builds._recipe(plain)


# =============================================================================================== doorFinder
def test_door_finder_in_the_result(api: TestClient, fake: FakeJobRunner) -> None:
    b = ready(api)                                               # bank.json: names no finder
    assert b['result'] is None                                   # no run: no result, so no doorFinder
    b = api.post(f'{b["url"]}/run', json={}).json()
    assert b['result']['doorFinder'] == 'v1'
    for value in ('v2', 'v1', None, 'v2'):
        s = copy.deepcopy(b['settings'])
        s['options']['openings'] = value
        b = save_settings(api, b, s).json()
        b = api.post(f'{b["url"]}/run', json={}).json()
        assert b['result']['doorFinder'] == (value or 'v1') and b['result']['stale'] is False
    # the last run's spec as an API of before the round wrote it (no key): the first finder
    run = fake.started[-1]
    spec = load(run / 'spec.json')
    spec['settings'] = without_the_round(spec['settings'])
    (run / 'spec.json').write_bytes(dumps_pretty(spec))
    d = api.get(b['url']).json()
    assert d['result']['doorFinder'] == 'v1' and finder(d['settings']) == 'v2'   # the web says the next build differs
