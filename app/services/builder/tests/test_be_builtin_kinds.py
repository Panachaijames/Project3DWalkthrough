"""The built-in furniture kinds (docs/boxes/BE-DESIGN.md BE-8.4, BE-10.2; the scaffold BE0, 24 Nov 2026): the vendored
furniture_kit.KINDS equals fixtures/boxes/builtin-kinds.json row for row, so the viewer's furniture/builtin.ts (checked
against the same file by a viewer test) offers exactly the builder's kinds as "Other kinds". The file is made by
tools/boxes/make-builtin-kinds.py; a change of the kit's table needs the file made again (and builtin.ts with it)."""
from __future__ import annotations

import json
import re

import kit
from walkthrough_builder.vendor.load import load

FILE = kit.FIXTURES / 'boxes' / 'builtin-kinds.json'
FIELDS = ('key', 'label', 'colour', 'height', 'base', 'onTop', 'support', 'blocks')


def test_the_fixture_is_the_kits_table() -> None:
    fk = load('furniture_kit')
    doc = json.loads(FILE.read_text(encoding='utf-8'))
    assert doc['format'] == 'walkthrough-builtin-kinds/1'
    assert doc['kinds'] == [{f: k[f] for f in FIELDS} for k in fk.KINDS]
    assert [list(k) for k in doc['kinds']] == [list(FIELDS)] * len(doc['kinds'])          # the same members, in order


def test_the_table_is_what_the_box_edits_rely_on() -> None:
    """22 kinds, keys of the generator's form (furniture_max.KIND_KEY, never the word none), lower-case #rrggbb colours that
    are not the selection's magenta, whole-mm heights 10 - 5000 and bases 0 - 5000 (an added kind's ranges, BE-3.4), and
    'other' (the kind of a box added on a layer the button does not know, BE-10.4 step 7)."""
    fm = load('furniture_max')
    kinds = json.loads(FILE.read_text(encoding='utf-8'))['kinds']
    keys = [k['key'] for k in kinds]
    assert len(kinds) == 22 and len(set(keys)) == 22 and 'other' in keys
    for k in kinds:
        assert fm.KIND_KEY.fullmatch(k['key']) and k['key'] != fm.NONE, k
        assert re.fullmatch(r'#[0-9a-f]{6}', k['colour']) and k['colour'] != '#ff2bd6', k
        assert isinstance(k['height'], int) and 10 <= k['height'] <= 5000, k
        assert isinstance(k['base'], int) and 0 <= k['base'] <= 5000, k
        assert all(isinstance(k[f], bool) for f in ('onTop', 'support', 'blocks')), k
        assert not (k['onTop'] and k['support']), k                                       # a support stands on nothing
    # the layer suffix each kind's boxes go on in 3ds Max (<PX>_<floor>_Furn_<Suffix>): one kind per suffix, so a Box made
    # on a furniture layer names exactly one kind
    suffixes = [fm.layer_suffix(k) for k in keys]
    assert len(set(suffixes)) == len(suffixes)
