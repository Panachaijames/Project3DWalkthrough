"""The 3ds Max oracle of box editing (docs/boxes/BE-DESIGN.md BE-10.2, BEA-11; the scaffold BE0, 24 Nov 2026).

    node tools/run-builder-py.mjs tools/boxes/make-max-oracle.py [scripts] [oracle] [--check]

Read-only use of the builder's code (the vendored generator furniture_max.py and the template out/maxscript.py); writes
only under fixtures/boxes/:

* `scripts`: fixtures/boxes/max-scripts/<profile>.ms, the bank's v2 model (fixtures/models/bank-v2.model.json) through
  today's generator with each MaxTexts profile (bank-27oct, hotel-2nov, upload), so the anchor test of the Send additions
  (services/api/tests/test_be_max_send_block.py) covers today's template without app/data.
* `oracle`: for each case of fixtures/boxes/max-cases.json, fixtures/boxes/max-oracle/<case>.json: the lines the vendored
  generator writes for the case's DERIVED kinds and pieces (written out in the case, copied from effective.cases.json:
  the builder never imports the API), and fixtures/boxes/max-oracle/<model>.ms, the case model's own script (the stored
  script the API's rewriter starts from). The generator cannot write box editing's names: a piece whose kind or floor
  changed would break its id rule (<floor>-<kind>-<nnn>), so the tool gives every piece the generator's own id
  (<floor>-<kind>-<n>, numbered per floor and kind in the list's order) and records the map (`ids`). The API's test
  (step BE2) compares, line by line, the kind, the floor index, the support's id (through `ids`) and kind, the centre,
  w, d, cos, sin, the corners, block, layer and handle with these lines, and the object name, the piece id and the
  family with the explicit strings of the case (`expect.objects`); the four arrays with `expect.arrays`; materials and
  spinners kind by kind.

With no part named, both are made. `--check` writes nothing and exits 1 when a file would change.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'services' / 'builder'))
sys.dont_write_bytecode = True

from walkthrough_builder.out.maxscript import load_profile, maxscript  # noqa: E402
from walkthrough_builder.vendor.load import load  # noqa: E402

BOXES = APP / 'fixtures' / 'boxes'
CASES = BOXES / 'max-cases.json'
ORACLE = BOXES / 'max-oracle'
SCRIPTS = BOXES / 'max-scripts'
BANK = APP / 'fixtures' / 'models' / 'bank-v2.model.json'
PROFILES = ('bank-27oct', 'hotel-2nov', 'upload')
DATE = '24 Nov 2026'                                     # the upload profile's build date (fixed: the bytes are pinned)
GEN_FIELDS = ('id', 'floor', 'kind', 'family', 'block', 'layer', 'handle', 'x', 'y', 'w', 'd', 'rot', 'on', 'approach', 'n',
              'note')


def profile_script(model_bytes: bytes, profile: str, sources: int) -> bytes:
    kw = {} if profile != 'upload' else {'date': DATE, 'sources': [{'kind': 'dwg', 'units': 'mm'}] * sources,
                                         'converter': {'name': 'libredwg', 'version': '0.14'}}
    return maxscript(model_bytes, load_profile(profile), **kw)


def scripts() -> dict[Path, bytes]:
    raw = BANK.read_bytes()
    sources = len(json.loads(raw)['source'])
    return {SCRIPTS / f'{p}.ms': profile_script(raw, p, sources) for p in PROFILES}


def full_model(m: dict) -> dict:
    """A case model (only what the derived view reads) with the members the template needs and no parts."""
    floors = [{'key': f['key'], 'name': f['name'], 'level': f['level'], 'wallHeight': f.get('wallHeight', 3.0)}
              for f in m['floors']]
    return {'project': m.get('project', m['photoName'].replace('_', ' ')), 'shortName': m.get('shortName', m['photoName']),
            'source': m.get('source', ['tiny.dwg']), 'units': 'm', 'offset': m['offset'], 'photoName': m['photoName'],
            'maxPrefix': m['maxPrefix'], 'floors': floors, 'railingHeight': 1.1, 'singleLineHeight': 1.0,
            'doorHeadDefault': 2.1, 'parts': [], 'stairs': {f['key']: {} for f in floors}, 'voids': {}, 'closures': {},
            'stairOutlines': {}, 'rooms': [], 'openings': [], 'probes': [], 'colliderSkins': {},
            'furnitureKinds': m['furnitureKinds'], 'furniture': m['furniture']}


def generator_ids(pieces: list[dict]) -> dict[str, str]:
    """The generator's own id for each piece, <floor>-<kind>-<n> numbered per floor and kind in the list's order."""
    seen: dict[tuple[str, str], int] = {}
    out = {}
    for p in pieces:
        k = (p['floor'], p['kind'])
        seen[k] = seen.get(k, 0) + 1
        out[p['id']] = f'{p["floor"]}-{p["kind"]}-{seen[k]:03d}'
    return out


def arrays_of(globals_text: str, px: str) -> dict[str, str]:
    out = {}
    for name in ('Keys', 'Layers', 'Bases', 'Heights', 'Floors'):
        m = re.search(rf'^global {px}_furn{name} = (#\(.*\))$', globals_text, re.M)
        out[name.lower()] = m.group(1) if m else None
    return out


def oracle() -> dict[Path, bytes]:
    fm = load('furniture_max')
    doc = json.loads(CASES.read_text(encoding='utf-8'))
    out: dict[Path, bytes] = {}
    for name, m in doc['models'].items():
        out[ORACLE / f'{name}.ms'] = profile_script(json.dumps(full_model(m)).encode('utf-8'), 'upload', 1)
    for case in doc['cases']:
        m = doc['models'][case['model']]
        px = m['maxPrefix']
        live = [p for p in case['pieces'] if not p.get('removed')]
        ids = generator_ids(live)
        pieces = [{**{f: p[f] for f in GEN_FIELDS}, 'id': ids[p['id']], 'on': ids.get(p['on']) if p['on'] else None}
                  for p in live]
        kinds = [{k: v for k, v in kd.items() if k != 'added'} for kd in case['kinds']]
        model = {**full_model(m), 'furnitureKinds': kinds, 'furniture': pieces}
        frags, problems = fm.fragments(model, px, model['floors'], f'{px}_levels', model['shortName'])
        if problems:
            raise SystemExit(f'make-max-oracle: case {case["name"]}: the generator refuses: {problems}')
        ui = frags['ui'].split('\n')
        record = {
            'format': 'walkthrough-max-oracle/1',
            'case': case['name'],
            'about': 'Lines of the vendored generator (furniture_max.fragments) for this case\'s derived kinds and live '
                     'pieces, the pieces under the generator\'s own ids (`ids`: piece id -> generator id). Made by '
                     'tools/boxes/make-max-oracle.py from fixtures/boxes/max-cases.json; do not edit.',
            'ids': ids,
            'calls': frags['calls'],
            'arrays': arrays_of(frags['globals'], px),
            'materials': [x for x in frags['functions'].split('\n') if x.startswith(f'    append {px}_furnMats ')],
            'spinners': [x for x in ui if x.startswith('        spinner fh')],
            'read': re.search(rf'^        {px}_furnHeights = (#\(.*\))$', frags['read'], re.M).group(1),
            'summary': frags['summary'],
        }
        out[ORACLE / f'{case["name"]}.json'] = (json.dumps(record, indent=2, ensure_ascii=False) + '\n').encode('utf-8')
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='the 3ds Max oracle and profile scripts of box editing')
    ap.add_argument('parts', nargs='*', help='scripts, oracle (default: both)')
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args(argv)
    parts = a.parts or ['scripts', 'oracle']
    if set(parts) - {'scripts', 'oracle'}:
        ap.error(f'unknown part(s): {", ".join(sorted(set(parts) - {"scripts", "oracle"}))}')
    files: dict[Path, bytes] = {}
    if 'scripts' in parts:
        files.update(scripts())
    if 'oracle' in parts:
        files.update(oracle())
    changed = [p for p, b in files.items() if not p.is_file() or p.read_bytes() != b]
    if a.check:
        for p in changed:
            print(f'make-max-oracle: {p.relative_to(APP)} differs')
        print(f'make-max-oracle: {len(files) - len(changed)} of {len(files)} files up to date')
        return 1 if changed else 0
    for p, b in files.items():
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b)
    print(f'make-max-oracle: wrote {len(files)} files ({len(changed)} changed) under {BOXES.relative_to(APP)}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
