"""The early drop for the 3D team (docs/boxes/BE-DESIGN.md BE-10.2, BE-16 item 5; the scaffold BE0, 24 Nov 2026): the
bank's version 2 script with the Send to walkthrough additions, and the draft of FOR_3D_TEAM.md.

    node tools/run-py.mjs tools/boxes/make-send-script.py [--out <dir>] [--docs]

The script is the bank's stored v2 script (fixtures/boxes/max-scripts/bank-27oct.ms: the bank v2 model through today's
generator, byte for byte the prototype's bank_test/Bangkok_Bank_Sampeng.ms) with max_send_block.add_send applied for
the identity the app gives that version (project bank-sampeng, version 2, the model's sha1 and stamp), exactly what the
app's download will be once step BE2 serves it with no edits saved. Before writing, the tool checks it as the anchor test
does: each anchor once in the stored script, the heights' read line twice, every stored line kept in order, the only
other lines the known additions, ASCII, CRLF, every function of the block defined once. Writes into --out (default
%TEMP%\\wt-be0\\for-3d-team): Bangkok_Bank_Sampeng_v2_SEND_TEST.ms and FOR_3D_TEAM.md (copied from
app/docs/boxes/for-3d-team/FOR_3D_TEAM.md, the draft BEI makes final); with --docs the script also goes into
app/docs/boxes/for-3d-team/ (BE-16 item 5: kept in the project). Exit 1 when a check fails (nothing is written then).
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'services' / 'api'))
sys.dont_write_bytecode = True

from walkthrough_api import max_send_block as msb  # noqa: E402

STORED = APP / 'fixtures' / 'boxes' / 'max-scripts' / 'bank-27oct.ms'
MODEL = APP / 'fixtures' / 'models' / 'bank-v2.model.json'
DOCS = APP / 'docs' / 'boxes' / 'for-3d-team'
NAME = 'Bangkok_Bank_Sampeng_v2_SEND_TEST.ms'
PROJECT, VERSION, PREFIX = 'bank-sampeng', 2, 'BB'
READ_LINE = '(fh1.value / 1000.0)'


def checks(stored: bytes, out: bytes, sha1: str, stamp: str) -> list[str]:
    """The early script's static checks; the problems found ([] when it is good)."""
    bad = []
    lines = stored.decode('ascii').split('\r\n')
    for anchor in (f'fn {PREFIX}_furnAll =', msb.FAP_LINE, f'createDialog {PREFIX}_UI'):
        if lines.count(anchor) != 1:
            bad.append(f'the anchor {anchor!r} is there {lines.count(anchor)} times')
    if sum(READ_LINE in x for x in lines) != 2:
        bad.append('the heights read line is not there twice')
    if not out.endswith(b'\r\n') or b'\n' in out.replace(b'\r\n', b'') or any(b > 127 for b in out):
        bad.append('the result is not ASCII with CRLF')
    new = out.decode('ascii', 'replace').split('\r\n')
    p, extra = 0, []
    for x in new:
        if p < len(lines) and x == lines[p]:
            p += 1
        else:
            extra.append(x)
    if p != len(lines):
        bad.append(f'a stored line is missing or moved (line {p + 1})')
    if extra != msb.added_lines(PREFIX, PROJECT, VERSION, sha1, stamp):
        bad.append('the added lines are not the known additions')
    for f in msb.FUNCTIONS:
        if len(re.findall(rf'^fn {PREFIX}_{f}( |\r?$)', out.decode('ascii', 'replace'), re.M)) != 1:
            bad.append(f'the function {PREFIX}_{f} is not defined exactly once')
    return bad


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='the Send to walkthrough test script for the 3D team')
    ap.add_argument('--out', type=Path, default=Path(os.environ.get('TEMP') or tempfile.gettempdir()) / 'wt-be0' / 'for-3d-team')
    ap.add_argument('--docs', action='store_true', help='also write the script into app/docs/boxes/for-3d-team/')
    a = ap.parse_args(argv)
    stored = STORED.read_bytes()
    sha1 = hashlib.sha1(MODEL.read_bytes()).hexdigest()
    m = re.search(rb'model data ([0-9a-f]{12})', stored.split(b'\r\n')[1])
    stamp = m.group(1).decode() if m else ''
    out = msb.add_send(stored, PREFIX, PROJECT, VERSION, sha1, stamp)
    problems = checks(stored, out, sha1, stamp)
    if problems:
        for x in problems:
            print(f'make-send-script: {x}', file=sys.stderr)
        return 1
    draft = (DOCS / 'FOR_3D_TEAM.md').read_bytes()
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / NAME).write_bytes(out)
    (a.out / 'FOR_3D_TEAM.md').write_bytes(draft)
    where = [a.out]
    if a.docs:
        DOCS.mkdir(parents=True, exist_ok=True)
        (DOCS / NAME).write_bytes(out)
        where.append(DOCS)
    added = len(out.split(b'\r\n')) - len(stored.split(b'\r\n'))
    print(f'make-send-script: {NAME}: {len(out)} bytes, {added} lines added to the stored script, sha1 '
          f'{hashlib.sha1(out).hexdigest()}; identity {PROJECT} v{VERSION} {sha1} {stamp}; checks passed')
    for w in where:
        print(f'make-send-script: wrote {w / NAME}' + (f' and {w / "FOR_3D_TEAM.md"}' if w == a.out else ''))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
