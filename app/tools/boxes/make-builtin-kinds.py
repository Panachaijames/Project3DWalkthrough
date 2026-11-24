"""The 22 built-in furniture kinds as a fixture (docs/boxes/BE-DESIGN.md BE-8.4, BE-10.2; the scaffold BE0, 24 Nov 2026).

    node tools/run-builder-py.mjs tools/boxes/make-builtin-kinds.py [--check]

Reads the vendored furniture_kit.KINDS (the builder's own table, read only) and writes fixtures/boxes/builtin-kinds.json:
the kinds in legend order with key, label, colour, height and base (whole mm), onTop, support, blocks. The viewer's
furniture/builtin.ts (step BE1) must hold the same rows (a viewer test reads this file), and
services/builder/tests/test_be_builtin_kinds.py checks KINDS against it, so the three can never drift apart unseen.
`--check` writes nothing and exits 1 when the file is not what the table gives.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'services' / 'builder'))
sys.dont_write_bytecode = True

from walkthrough_builder.vendor.load import load, path_of  # noqa: E402

OUT = APP / 'fixtures' / 'boxes' / 'builtin-kinds.json'
FIELDS = ('key', 'label', 'colour', 'height', 'base', 'onTop', 'support', 'blocks')


def text() -> str:
    fk = load('furniture_kit')
    src = path_of('furniture_kit')
    doc = {
        'format': 'walkthrough-builtin-kinds/1',
        'about': 'The built-in furniture kinds in legend order: furniture_kit.KINDS of the vendored kit, height and base in whole '
                 'mm (the office defaults). The staff app offers the ones a version does not use as "Other kinds"; choosing '
                 'one makes an addedKinds row from it (docs/boxes/BE-DESIGN.md BE-3.4, BE-8.4). Made by '
                 'tools/boxes/make-builtin-kinds.py; checked by services/builder/tests/test_be_builtin_kinds.py and by the '
                 "viewer's test of furniture/builtin.ts.",
        'source': f'services/builder/walkthrough_builder/vendor/furniture_kit.py (sha1 {hashlib.sha1(src.read_bytes()).hexdigest()})',
        'kinds': [{f: k[f] for f in FIELDS} for k in fk.KINDS],
    }
    rows = ',\n'.join('    ' + json.dumps(k, ensure_ascii=False) for k in doc['kinds'])
    head = {k: v for k, v in doc.items() if k != 'kinds'}
    body = json.dumps(head, indent=2, ensure_ascii=False)[:-2]
    return f'{body},\n  "kinds": [\n{rows}\n  ]\n}}\n'


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='fixtures/boxes/builtin-kinds.json from furniture_kit.KINDS')
    ap.add_argument('--check', action='store_true', help='write nothing; exit 1 when the file differs')
    a = ap.parse_args(argv)
    want = text()
    if a.check:
        ok = OUT.is_file() and OUT.read_text(encoding='utf-8') == want
        print(f'make-builtin-kinds: {OUT.name} {"is up to date" if ok else "differs"}')
        return 0 if ok else 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(want.encode('utf-8'))
    print(f'make-builtin-kinds: wrote {OUT} ({len(json.loads(want)["kinds"])} kinds)')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
