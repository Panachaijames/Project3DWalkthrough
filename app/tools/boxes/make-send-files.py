"""The Send to walkthrough input files for the bank's v2 (docs/boxes/BE-DESIGN.md BE-11.1; the scaffold BE0, 24 Nov 2026).

    node tools/run-py.mjs tools/boxes/make-send-files.py [--check]

Writes fixtures/boxes/max-send/<file>.json (what the button would write) and fixtures/boxes/max-send/cases.json (each
case: what was done in 3ds Max, which files, the version page it is read on, the record the app holds first, and the
expected counts or refusal). Nobody has run the button in 3ds Max yet (BE-13 risk 1): these files are made by a model of
3ds Max written here, deterministically, from

* the bank's stored v2 script (fixtures/boxes/max-scripts/bank-27oct.ms): Build is modelled from its own furnBox lines,
  arrays and levels: one Box per line, its objectTransform [ca, sa, 0] [-sa, ca, 0] [0, 0, 1] [x, y, level + z0], width
  w, length d, height its kind's, the template's user properties and the Send additions' marks;
* the button's MAXScript itself (walkthrough_api/max_send_block.py): the file is written by filling the block's own JSON
  templates, so a change of the block changes these files when they are made again;
* 3ds Max's single precision: every transform and size value is stored as a 32-bit float, then printed with 5 decimals
  as formattedPrint does.

Edits are modelled on the objectTransform (the geometry's own frame): a move adds to row 4; a turn about the pivot
turns rows 1 - 3 and row 4 about the pivot; Scale in Local coordinates scales rows 1 - 3; a scale in the world (a
group's, or the Scale tool in World coordinates) scales the rows' components; Affect Pivot Only moves the pivot alone;
a copy (Shift+drag, Edit > Clone) copies the user properties and gets the next handle and the name with the next number;
"Update levels and heights" puts every object with <PX>_floor / <PX>_base at its level + base. Where 3ds Max may behave
otherwise is listed in docs/boxes/for-3d-team/FOR_3D_TEAM.md: the 3D team's own files (BEA-18) replace these as the
truth. `--check` writes nothing and exits 1 when a file would change.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import math
import re
import struct
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'services' / 'api'))
sys.dont_write_bytecode = True

from walkthrough_api import max_send_block as msb  # noqa: E402

STORED = APP / 'fixtures' / 'boxes' / 'max-scripts' / 'bank-27oct.ms'
MODEL = APP / 'fixtures' / 'models' / 'bank-v2.model.json'
OUT = APP / 'fixtures' / 'boxes' / 'max-send'
PX, PROJECT, VERSION = 'BB', 'bank-sampeng', 2
MAX_VERSION = '27000 2025'
SCENE_KEY = 'k5f3a9c2e1b7d4'                 # the scene key Build gives (fixed here; 3ds Max draws a random one)
COUNTS = ('moved', 'turned', 'resized', 'deleted', 'added', 'copies', 'otherFloor', 'conflicts', 'kept', 'follows',
          'notApplied', 'heights')


# ---------------------------------------------------------------------------------------------------- numbers as 3ds Max
def f32(v: float) -> float:
    return struct.unpack('f', struct.pack('f', v))[0]


def num(v: float | None) -> str:
    """formattedPrint (v as float) format:".5f", null when not finite (the block's wtNum)."""
    if v is None or not math.isfinite(v):
        return 'null'
    return '%.5f' % f32(v)


def p3(p) -> str:
    return '[' + ', '.join(num(c) for c in p) + ']'


def text(s) -> str:
    """The block's wtStr: null, or a quoted text with " and \\ escaped and anything outside printable ASCII as ?."""
    if s is None:
        return 'null'
    t = ''.join(c if 32 <= ord(c) <= 126 else '?' for c in str(s))
    return '"' + t.replace('\\', '\\\\').replace('"', '\\"') + '"'


def integer(v) -> str:
    return 'null' if v is None else str(int(v))


# ---------------------------------------------------------------------------------------------------- the block's templates
def templates() -> dict[str, str]:
    """The JSON templates of the Send block (format strings, unescaped), by their first key."""
    block = msb.SEND_BLOCK
    out = {}
    for m in re.finditer(r'\bformat "((?:[^"\\]|\\.)*)"', block):
        t = re.sub(r'\\(.)', lambda x: {'n': '\n', 't': '\t', 'r': '\r'}.get(x.group(1), x.group(1)), m.group(1))
        if t.startswith('{"'):
            first = t[2:t.index('"', 2)]
            if first == 'project':
                first = 'point' if '"sceneKey"' in t else 'script'
            out[first] = t
    return out


def fill(template: str, values: list[str]) -> str:
    parts = template.split('%')
    assert len(parts) == len(values) + 1, (template, len(values))
    return ''.join(p + v for p, v in zip(parts, values + [''], strict=True))


T = templates()


# ---------------------------------------------------------------------------------------------------- the scene
class Node:
    def __init__(self, handle: int, name: str, layer: str, w: float, l: float, h: float, tm: list[list[float]],
                 props: dict[str, str], cls: str = 'Box'):
        self.handle, self.name, self.layer, self.cls = handle, name, layer, cls
        self.w, self.l, self.h = w, l, h
        self.tm = [list(r) for r in tm]
        self.pivot = list(tm[3])
        self.props = dict(props)
        self.hidden = False

    def corners(self) -> list[list[float]]:
        r1, r2, r3, r4 = self.tm
        out = []
        for u in (-self.w / 2, self.w / 2):
            for v in (-self.l / 2, self.l / 2):
                for t in (0.0, self.h):
                    out.append([r4[i] + u * r1[i] + v * r2[i] + t * r3[i] for i in range(3)])
        return out

    def min_z(self) -> float:
        return min(c[2] for c in self.corners())


def parse_number(s: str) -> float:
    return float(s.strip('()'))


CALL = re.compile(r'^    BB_furnBox "([^"]*)" "([^"]*)" (\d+) "([^"]*)" "([^"]*)" "([^"]*)" \[([^,\]]+),([^\]]+)\] (\S+) (\S+) (\S+) '
                  r'(\S+) #\(.*\) "([^"]*)" "([^"]*)" "([^"]*)" "([^"]*)"$')


class Scene:
    """The bank built by its stored v2 script, and what 3ds Max does to it."""

    def __init__(self, script: bytes, marks: bool = True):
        lines = script.decode('ascii').split('\r\n')

        def arr(name: str) -> list[str]:
            line = next(x for x in lines if x.startswith(f'global BB_{name} = #('))
            return [x.strip().strip('"') for x in line[line.index('#(') + 2:-1].split(',')]
        self.floors = arr('furnFloors')
        self.keys = arr('furnKeys')
        self.layers = arr('furnLayers')
        self.bases = [parse_number(x) for x in arr('furnBases')]
        self.heights = [parse_number(x) for x in arr('furnHeights')]
        self.window_levels = [parse_number(x) for x in arr('levels')]
        self.nodes: list[Node] = []
        self.next_handle = 1001
        self.point: dict | None = None
        self.datum = [0.0, 0.0, 0.0]
        built = []
        for line in lines:
            m = CALL.match(line)
            if not m:
                continue
            kind, nm, fi, pid, sup, supk, cx, cy, w, d, ca, sa, fam, blk, lay, hnd = m.groups()
            ki = self.keys.index(kind)
            z0 = self.bases[ki] if supk == 'none' else self.bases[self.keys.index(supk)] + self.heights[self.keys.index(supk)]
            fi = int(fi)
            ca, sa = parse_number(ca), parse_number(sa)
            tm = [[ca, sa, 0.0], [-sa, ca, 0.0], [0.0, 0.0, 1.0],
                  [parse_number(cx), parse_number(cy), self.window_levels[fi - 1] + z0]]
            props = {'BB_furn': 'true', 'BB_furnKind': kind, 'BB_furnId': pid, 'BB_furnOn': sup, 'BB_furnOnKind': supk,
                     'BB_family': fam, 'BB_block': blk, 'BB_layer': lay, 'BB_handle': hnd, 'BB_floor': str(fi),
                     'BB_base': repr(round(z0, 6)), 'BB_follow': 'false', 'BB_check': 'ok'}
            node = Node(self.take_handle(), nm, f'BB_{self.floors[fi - 1]}_Furn_{self.layers[ki]}', parse_number(w),
                        parse_number(d), self.heights[ki], tm, props)
            self.nodes.append(node)
            built.append(pid)
        if marks:                                    # the block's wtMarkRun
            for n in self.nodes:
                n.props['BB_wtBuilt'] = self.mark(n)
                n.props['BB_wtName'] = 'n:' + n.name
            self.point = {'identity': [PROJECT, VERSION, SHA1, STAMP], 'sceneKey': SCENE_KEY, 'nextKey': 1,
                          'built': built}

    def take_handle(self) -> int:
        self.next_handle += 1
        return self.next_handle - 1

    @staticmethod
    def mark(n: Node) -> str:
        parts = [num(c) for r in n.tm for c in r] + [num(n.w), num(n.l), num(n.h)]
        return ' '.join(parts)

    # ---- what the team does
    def node(self, pid: str) -> Node:
        return next(n for n in self.nodes if n.props.get('BB_furnId') == pid and 'BB_wtKey' not in n.props)

    def by_name(self, name: str) -> Node:
        return next(n for n in self.nodes if n.name == name)

    def move(self, n: Node, dx: float, dy: float, dz: float = 0.0) -> None:
        for i, dv in enumerate((dx, dy, dz)):
            n.tm[3][i] += dv
            n.pivot[i] += dv

    def turn(self, n: Node, deg: float) -> None:
        """Rotate about Z through the node's pivot."""
        a = math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        for r in range(3):
            x, y = n.tm[r][0], n.tm[r][1]
            n.tm[r][0], n.tm[r][1] = c * x - s * y, s * x + c * y
        x, y = n.tm[3][0] - n.pivot[0], n.tm[3][1] - n.pivot[1]
        n.tm[3][0], n.tm[3][1] = n.pivot[0] + c * x - s * y, n.pivot[1] + s * x + c * y

    def tilt(self, n: Node, deg: float) -> None:
        """Rotate about the world X axis through the pivot."""
        a = math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        for r in range(3):
            y, z = n.tm[r][1], n.tm[r][2]
            n.tm[r][1], n.tm[r][2] = c * y - s * z, s * y + c * z
        y, z = n.tm[3][1] - n.pivot[1], n.tm[3][2] - n.pivot[2]
        n.tm[3][1], n.tm[3][2] = n.pivot[1] + c * y - s * z, n.pivot[2] + s * y + c * z

    def scale_local(self, n: Node, sx: float, sy: float, sz: float) -> None:
        for r, s in zip(range(3), (sx, sy, sz)):
            n.tm[r] = [v * s for v in n.tm[r]]

    def scale_world(self, nodes: list[Node], sx: float, sy: float, sz: float, about: list[float]) -> None:
        for n in nodes:
            for r in range(3):
                n.tm[r] = [n.tm[r][0] * sx, n.tm[r][1] * sy, n.tm[r][2] * sz]
            for vec in (n.tm[3], n.pivot):
                for i, s in enumerate((sx, sy, sz)):
                    vec[i] = about[i] + (vec[i] - about[i]) * s

    def resize(self, n: Node, w: float | None = None, l: float | None = None) -> None:
        n.w = n.w if w is None else w
        n.l = n.l if l is None else l

    def delete(self, n: Node) -> None:
        self.nodes.remove(n)

    def clone(self, n: Node, dx: float, dy: float) -> Node:
        m = re.match(r'^(.*?)(\d+)$', n.name)
        names = {x.name for x in self.nodes}
        base, k = (m.group(1), int(m.group(2))) if m else (n.name, 0)
        while True:
            k += 1
            name = f'{base}{k:03d}'
            if name not in names:
                break
        c = Node(self.take_handle(), name, n.layer, n.w, n.l, n.h, n.tm, n.props)
        c.pivot = list(n.pivot)
        self.nodes.append(c)
        self.move(c, dx, dy)
        return c

    def new_box(self, layer: str, x: float, y: float, z: float, w: float, l: float, h: float, name: str) -> Node:
        n = Node(self.take_handle(), name, layer, w, l, h, [[1.0, 0, 0], [0, 1.0, 0], [0, 0, 1.0], [x, y, z]], {})
        self.nodes.append(n)
        return n

    def update_levels(self) -> None:
        for n in self.nodes:
            if 'BB_floor' in n.props and 'BB_base' in n.props:
                fi = int(float(n.props['BB_floor']))
                dz = self.window_levels[fi - 1] + float(n.props['BB_base']) - n.pivot[2]
                self.move(n, 0.0, 0.0, dz)

    def set_kind_height(self, kind: str, mm: int) -> None:
        """"Apply furniture heights" with the kind's spinner at mm (a kind that holds nothing up)."""
        for n in self.nodes:
            if n.props.get('BB_furnKind') == kind and n.cls == 'Box':
                n.h = mm / 1000

    # ---- the button (the block's wtSendTo, step by step)
    def scene_levels(self) -> list[float]:
        levels = list(self.window_levels)
        for f in range(1, len(self.floors) + 1):
            votes: dict[int, int] = {}
            for n in self.nodes:
                if n.props.get('BB_floor') is not None and n.props.get('BB_base') is not None and int(float(n.props['BB_floor'])) == f:
                    mm = math.floor((f32(n.pivot[2]) - float(n.props['BB_base'])) * 1000 + 0.5)
                    votes[mm] = votes.get(mm, 0) + 1
            if votes:
                levels[f - 1] = max(votes.items(), key=lambda kv: kv[1])[0] / 1000
        return levels

    def send(self, sent_at: str, scene: str = 'bank_send_test.max', script_info=None) -> str:
        info = script_info or [PROJECT, VERSION, SHA1, STAMP]
        levels = self.scene_levels()
        rows = [n for n in self.nodes if 'BB_furnId' in n.props or 'BB_wtKey' in n.props
                or (n.cls == 'Box' and re.fullmatch(r'BB_.*_Furn_.*', n.layer, re.I))]
        skipped = [n for n in self.nodes if n.cls == 'Box' and n not in rows]
        made = self.point is None
        if made:
            self.point = {'identity': list(info), 'sceneKey': SCENE_KEY.replace('k5', 'k6'), 'nextKey': 1, 'built': []}
        key, nxt = self.point['sceneKey'], self.point['nextKey']

        def ident(n: Node) -> str:
            if 'BB_wtKey' in n.props:
                return 'k ' + n.props['BB_wtKey']
            return ('i ' + n.props['BB_furnId']) if 'BB_furnId' in n.props else ''
        ids = [ident(n) for n in rows]
        key_new = [False] * len(rows)
        order = sorted(f'{ids[r]}|{r + 1:07d}' for r in range(len(rows)) if ids[r])
        gi = 0
        while gi < len(order):
            g = order[gi][:-8]
            gj = gi + 1
            while gj < len(order) and order[gj][:-8] == g:
                gj += 1
            if gj - gi > 1:
                members = [int(order[e][-7:]) - 1 for e in range(gi, gj)]
                own = None
                for m in members:
                    rec = rows[m].props.get('BB_wtKeyName', rows[m].props.get('BB_wtName'))
                    if own is None and rec is not None and rec == 'n:' + rows[m].name:
                        own = m
                if own is None:
                    own = min(members, key=lambda m: rows[m].handle)
                for m in members:
                    if m != own:
                        rows[m].props.update({'BB_wtKey': f'{key}-{nxt}', 'BB_wtKeyName': 'n:' + rows[m].name,
                                              'BB_wtCopyOf': g[2:]})
                        nxt += 1
                        key_new[m] = True
            gi = gj
        for r in range(len(rows)):
            if not ids[r]:
                rows[r].props.update({'BB_wtKey': f'{key}-{nxt}', 'BB_wtKeyName': 'n:' + rows[r].name, 'BB_wtCopyOf': 'none'})
                nxt += 1
                key_new[r] = True
        self.point['nextKey'] = nxt
        floor_prop, floor_now = [], []
        for n in rows:
            fp = int(float(n.props['BB_floor'])) if 'BB_floor' in n.props else None
            zb = f32(n.min_z())
            fi, best = 0, None
            for lf in range(1, len(levels) + 1):
                if levels[lf - 1] <= zb + 0.05 and (best is None or levels[lf - 1] > best):
                    best, fi = levels[lf - 1], lf
            if fi > 0 and fi != fp:
                n.props['BB_floor'] = str(fi)
                n.props['BB_base'] = repr(f32(n.pivot[2]) - levels[fi - 1])
            floor_prop.append(fp)
            floor_now.append(fi if fi > 0 and fi != fp else fp)
        # the file
        pt = self.point
        built = ', '.join(text(i) for i in pt['built'])
        point = fill(T['point'], [text(pt['identity'][0]), integer(pt['identity'][1]), text(pt['identity'][2]),
                                  text(pt['identity'][3]), text(pt['sceneKey']), integer(pt['nextKey']), built,
                                  'true' if made else 'false'])
        script = fill(T['script'], [text(info[0]), integer(info[1]), text(info[2]), text(info[3])])
        lv = '[' + ', '.join(fill(T['floor'], [text(f), str(i + 1), num(levels[i])]) for i, f in enumerate(self.floors)) + ']'
        sk = '[' + ', '.join(fill(T['name'], [text(n.name), text(n.layer)]) for n in skipped) + ']'
        head = fill(T['format'], [text(msb.FORMAT), text(sent_at), text(scene), text(MAX_VERSION), text('meters'),
                                  text(PX), script, point, p3(self.datum) if self.datum else 'null', lv, sk])
        out = []
        for r, n in enumerate(rows):
            built_name = n.props.get('BB_wtName')
            cp = n.props.get('BB_wtCopyOf')
            out.append(fill(T['id'], [
                text(n.props.get('BB_furnId')), text(n.props.get('BB_wtKey')), 'true' if key_new[r] else 'false',
                text(None if cp in (None, 'none') else cp), str(n.handle), text(n.name),
                text(built_name[2:] if built_name and built_name.startswith('n:') else built_name), text(n.layer),
                text(n.cls), text(n.props.get('BB_family')), text(n.props.get('BB_furnKind')), integer(floor_prop[r]),
                integer(floor_now[r]), text(n.props.get('BB_wtBuilt')), p3(n.tm[0]), p3(n.tm[1]), p3(n.tm[2]),
                p3(n.tm[3]), '[' + ', '.join(num(v) for v in (n.w, n.l, n.h)) + ']' if n.cls == 'Box' else 'null',
                'null', 'true' if n.hidden else 'false']))
        return head + ',\n'.join(out) + '\n]}\n'


SHA1 = hashlib.sha1(MODEL.read_bytes()).hexdigest()
STAMP = re.search(rb'model data ([0-9a-f]{12})', STORED.read_bytes().split(b'\r\n')[1]).group(1).decode()


# ---------------------------------------------------------------------------------------------------- the cases
def counts(**kw: int) -> dict[str, int]:
    bad = set(kw) - set(COUNTS)
    assert not bad, bad
    return {k: kw.get(k, 0) for k in COUNTS}


def build_cases() -> tuple[dict[str, str], list[dict]]:
    script = STORED.read_bytes()
    files: dict[str, str] = {}
    cases: list[dict] = []
    t = iter(f'2026-11-25T{h:02d}:{m:02d}:00' for h in range(9, 18) for m in range(0, 60, 2))

    def case(name: str, did: str, expect: dict, file_names: list[str], **more) -> None:
        cases.append({'name': name, 'did': did, 'files': file_names, 'page': more.pop('page', VERSION), **more,
                      'expect': expect})

    def one(name: str, did: str, act, expect: dict, scene: Scene | None = None, **more) -> Scene:
        s = scene or Scene(script)
        act(s)
        files[f'{name}.json'] = s.send(next(t))
        case(name, did, expect, [f'{name}.json'], **more)
        return s

    # -- each change alone
    one('built', 'Built, then sent at once: nothing changed.', lambda s: None, {'counts': counts()})
    one('moved', 'L1-seat-004 moved 1.00 m in x and 0.50 m in y.', lambda s: s.move(s.node('L1-seat-004'), 1.0, 0.5),
        {'counts': counts(moved=1)})
    one('turned', 'L1-sofa-001 turned 90 degrees about its pivot (the middle of its base).',
        lambda s: s.turn(s.node('L1-sofa-001'), 90.0), {'counts': counts(turned=1)})
    one('resized-params', 'L1-cabinet-001 resized in the Modify panel: width 1.80 -> 2.00 m, length 0.32 -> 0.40 m.',
        lambda s: s.resize(s.node('L1-cabinet-001'), w=2.0, l=0.4), {'counts': counts(resized=1)})
    one('resized-scale', 'L1-cabinet-001 scaled with the Scale tool in Local coordinates: x 1.25 (the long side).',
        lambda s: s.scale_local(s.node('L1-cabinet-001'), 1.25, 1.0, 1.0), {'counts': counts(resized=1)})
    one('scaled-uniform-0.9', 'L1-seat-004 scaled uniformly to 90 %: not tilted (row 3 normalised is upright); its own '
        'height 0.405 m is a note.', lambda s: s.scale_local(s.node('L1-seat-004'), 0.9, 0.9, 0.9),
        {'counts': counts(resized=1), 'notes': ['its own height']})

    def pivot(s: Scene) -> None:
        n = s.node('L1-seat-004')
        n.pivot[0] += 0.5                                       # Affect Pivot Only: the pivot alone moves
        s.turn(n, 30.0)
    one('pivot-moved-turned', 'L1-seat-004: its pivot moved 0.50 m in x (Affect Pivot Only), then the box turned 30 degrees '
        'about it: the box moved and turned.', pivot, {'counts': counts(moved=1, turned=1)})

    def group(s: Scene) -> None:
        a, b = s.node('L1-seat-010'), s.node('L1-seat-020')
        c = [(a.tm[3][i] + b.tm[3][i]) / 2 for i in range(2)] + [0.0]
        s.scale_world([a, b], 1.2, 1.2, 1.2, c)
    one('group-scaled', 'L1-seat-010 and L1-seat-020 grouped, the group scaled uniformly 120 % about its centre: both moved '
        'and resized; their own heights are notes.', group, {'counts': counts(moved=2, resized=2), 'notes': ['its own height']})
    one('skewed', 'L1-seat-010 (turned 49.27 degrees) scaled 150 % along the world x axis: skewed, not applied.',
        lambda s: s.scale_world([s.node('L1-seat-010')], 1.5, 1.0, 1.0, s.node('L1-seat-010').pivot),
        {'counts': counts(notApplied=1), 'notes': ['skewed']})

    def uvw(s: Scene) -> None:
        n = s.node('L1-seat-020')
        s.move(n, 0.3, 0.0)                                     # a UVW Map modifier on top: the base object stays a Box
    one('uvw-map', 'L1-seat-020 got a UVW Map modifier and moved 0.30 m: the base object is still a Box (cls Box).', uvw,
        {'counts': counts(moved=1)})
    one('deleted', 'L1-seat-004 deleted.', lambda s: s.delete(s.node('L1-seat-004')), {'counts': counts(deleted=1)})

    def table_and_computer(s: Scene) -> None:
        s.delete(s.node('L1-table-005'))
        s.delete(s.node('L1-computer-001'))
    one('table-with-computer-deleted', 'L1-table-005 and the computer on it (L1-computer-001) both deleted.',
        table_and_computer, {'counts': counts(deleted=2)})
    one('table-deleted-computer-kept', 'L1-table-005 deleted, the computer on it (L1-computer-001) kept where it was: it '
        'stays (its own place), a follow row.', lambda s: s.delete(s.node('L1-table-005')),
        {'counts': counts(deleted=1, follows=1)})

    def table_with(s: Scene) -> None:
        for pid in ('L1-table-001', 'L1-computer-002', 'L1-phone-001'):
            s.move(s.node(pid), 0.6, -0.4)
    one('table-moved-with-computer', 'L1-table-001 moved (0.60, -0.40) with the computer and the phone on it: they follow '
        '(no place of their own), two follow rows.', table_with, {'counts': counts(moved=1, follows=2)})
    one('table-moved-without-computer', 'L1-table-001 moved (0.60, -0.40); the computer and the phone on it stayed: they '
        'keep their places (two follow rows "stays where it was").', lambda s: s.move(s.node('L1-table-001'), 0.6, -0.4),
        {'counts': counts(moved=1, follows=2)})

    def copied(s: Scene) -> None:
        n = s.node('L1-seat-004')
        s.clone(n, 1.0, 0.0)
        s.clone(n, 2.0, 0.0)
    one('copied-twice', 'L1-seat-004 copied twice (Shift+drag, 1.00 and 2.00 m away): two copies, keyed by this Send, '
        'named by 3ds Max.', copied, {'counts': counts(added=2, copies=2)})
    one('new-on-layer', 'A new Box made on layer BB_L1_Furn_Seat: a new chair, keyed by this Send.',
        lambda s: s.new_box('BB_L1_Furn_Seat', 2.0, 1.0, 0.0, 0.6, 0.6, 0.45, 'Box001'),
        {'counts': counts(added=1)})
    one('box-on-layer-0', 'A new Box made on layer 0: not read, named in skipped.',
        lambda s: s.new_box('0', 2.0, 1.0, 0.0, 0.6, 0.6, 0.45, 'Box001'), {'counts': counts(), 'notes': ['skipped']})
    one('to-level-2', 'L1-seat-004 moved up 3.70 m onto Level 2: the button sets its floor (2) and base; another floor.',
        lambda s: s.move(s.node('L1-seat-004'), 0.0, 0.0, 3.7), {'counts': counts(otherFloor=1)})
    one('tilted', 'L1-cabinet-001 tilted 5 degrees about x: not applied.', lambda s: s.tilt(s.node('L1-cabinet-001'), 5.0),
        {'counts': counts(notApplied=1), 'notes': ['tilted']})

    def mirrored(s: Scene) -> None:
        n = s.node('L1-sofa-001')
        s.scale_local(n, -1.0, 1.0, 1.0)                         # the Mirror tool along the box's own x
        s.move(n, 0.0, 0.5)
    one('mirrored', 'L1-sofa-001 mirrored (Mirror tool, its own x) and moved 0.50 m: applied (the move), the mirror noted.',
        mirrored, {'counts': counts(moved=1), 'notes': ['mirrored']})
    one('no-marks', 'A scene built before the button (no build marks, no point), L1-seat-004 moved 1.00 m: the Send made '
        'the point (madeBySend); read by the script\'s identity.', lambda s: s.move(s.node('L1-seat-004'), 1.0, 0.0),
        {'counts': counts(moved=1), 'readAs': {'version': 2, 'identity': 'script'}, 'notes': ['built before the button']},
        scene=Scene(script, marks=False))
    one('height-changed', 'The Chair / stool spinner set to 480 mm and "Apply furniture heights" pressed: every seat is '
        '0.48 m high; one height row (seat: 480 in 3ds Max, 450 in the app).', lambda s: s.set_kind_height('seat', 480),
        {'counts': counts(heights=1)})

    def whole(s: Scene) -> None:
        for n in s.nodes:
            s.move(n, 12.40, -3.10)                             # the hidden datum BB_ORIGIN_DWG stayed
    one('scene-moved', 'Every box moved by (12.40, -3.10) without the hidden datum: refused.', whole,
        {'refused': 'scene-moved', 'move': [12.4, -3.1]})

    # -- files whose identity or header is not the page's (made from the built file, edited as a person or another
    #    script would)
    built = files['built.json']
    files['later-version.json'] = Scene(script).send(next(t), script_info=[PROJECT, 3, SHA1, STAMP]).replace(
        f'"project": "{PROJECT}", "version": {VERSION}, "modelSha1": "{SHA1}"',
        f'"project": "{PROJECT}", "version": 3, "modelSha1": "{SHA1}"')
    case('later-version', 'A scene built with a version 3 script (the point and the script both say v3) read on v2: '
         'refused ("This file is from v3: open v3"); on a v3 made in the test from v2\'s files it is read.',
         {'refused': 'later-version', 'version': 3}, ['later-version.json'])
    s = Scene(script)
    s.move(s.node('L1-seat-004'), 1.0, 0.0)
    files['v2-scene-v3-script.json'] = s.send(next(t), script_info=[PROJECT, 3, SHA1, STAMP])
    case('v2-scene-v3-script', 'A scene built with v2\'s script, sent with v3\'s (the point says v2, the script v3), '
         'L1-seat-004 moved: read as v2 (the point wins); on a v3 page with the same model the ids are taken as they are.',
         {'counts': counts(moved=1), 'readAs': {'version': 2, 'identity': 'point'}}, ['v2-scene-v3-script.json'], page=3)
    for name, old, new, why in (
            ('other-project', f'"{PROJECT}"', '"hotel-lobby"', 'another project'),
            ('other-prefix', '"prefix": "BB"', '"prefix": "HL"', 'another model prefix'),
            ('units-cm', '"units": "meters"', '"units": "centimeters"', 'units not metres'),
            ('not-a-send-file', f'"format": "{msb.FORMAT}"', '"format": "walkthrough-max-send/9"', 'not a Send file')):
        files[f'{name}.json'] = built.replace(old, new)
        assert files[f'{name}.json'] != built
        case(name, f'The built file with {why} (edited by hand): refused.',
             {'refused' if name != 'not-a-send-file' else 'invalid': name}, [f'{name}.json'])

    # -- two Sends from one scene
    s = Scene(script)
    s.move(s.node('L1-seat-004'), 1.0, 0.0)
    files['second-send-1.json'] = s.send(next(t))
    s.move(s.node('L1-seat-004'), 0.0, 1.0)
    s.move(s.node('L1-seat-020'), -0.5, 0.0)
    files['second-send-2.json'] = s.send(next(t))
    case('second-send', 'Send 1: L1-seat-004 moved 1.00 m (applied). Send 2 from the same scene: L1-seat-004 moved again '
         '1.00 m and L1-seat-020 moved: two moves since the scene\'s base, no conflict.',
         {'counts': counts(moved=2)}, ['second-send-1.json', 'second-send-2.json'], apply=['second-send-1.json'])
    case('same-file-twice', 'moved.json applied, then read again: nothing would change.', {'counts': counts()},
         ['moved.json', 'moved.json'], apply=['moved.json'])

    s = Scene(script)
    s.clone(s.node('L1-seat-004'), 1.0, 0.0)
    files['copy-of-a-copy-1.json'] = s.send(next(t))
    first_copy = next(n for n in s.nodes if n.props.get('BB_wtKey') == f'{SCENE_KEY}-1')
    s.clone(first_copy, 1.0, 0.0)
    files['copy-of-a-copy-2.json'] = s.send(next(t))
    case('copy-of-a-copy', 'Send 1: L1-seat-004 copied (key -1, applied); then that copy copied: Send 2 has one new copy '
         'whose copyOf is the first copy\'s key.', {'counts': counts(added=1, copies=1)},
         ['copy-of-a-copy-1.json', 'copy-of-a-copy-2.json'], apply=['copy-of-a-copy-1.json'])

    s = Scene(script)
    s.new_box('BB_L1_Furn_Seat', 2.0, 1.0, 0.0, 0.6, 0.6, 0.45, 'Box001')
    files['max-box-deleted-1.json'] = s.send(next(t))
    s.delete(s.by_name('Box001'))
    files['max-box-deleted-2.json'] = s.send(next(t))
    case('max-box-deleted-after-apply', 'Send 1: a new Box on BB_L1_Furn_Seat (key -1, applied as an added box). Then it '
         'was deleted in 3ds Max: Send 2 deletes the added box.', {'counts': counts(deleted=1)},
         ['max-box-deleted-1.json', 'max-box-deleted-2.json'], apply=['max-box-deleted-1.json'])

    s = Scene(script)
    s.new_box('BB_L1_Furn_Seat', 2.0, 1.0, 0.0, 0.6, 0.6, 0.45, 'Box001')
    before = copy.deepcopy(s)
    files['not-saved-1.json'] = s.send(next(t))
    files['not-saved-2.json'] = before.send(next(t))            # the scene reopened as it was before Send 1
    case('scene-not-saved', 'Send 1: a new Box (key -1, applied). The scene was not saved: reopened as before Send 1 and '
         'sent again, the box gets key -1 again (keyNew) at the same place: it is the added box, nothing changes.',
         {'counts': counts()}, ['not-saved-1.json', 'not-saved-2.json'], apply=['not-saved-1.json'])
    s = Scene(script)
    before = copy.deepcopy(s)
    s.new_box('BB_L1_Furn_Seat', 2.0, 1.0, 0.0, 0.6, 0.6, 0.45, 'Box001')
    files['not-saved-other-1.json'] = s.send(next(t))
    before.new_box('BB_L1_Furn_Seat', 6.0, 4.0, 0.0, 0.5, 0.5, 0.45, 'Box001')
    files['not-saved-other-2.json'] = before.send(next(t))
    case('scene-not-saved-other-box', 'Send 1: a new Box at (2, 1) (key -1, applied). The scene was not saved: reopened '
         'without it, another Box made at (6, 4) and sent: it gets key -1 again (keyNew) but stands elsewhere: BE0 reads '
         'it as the added box deleted and a new box added (a keyNew key is not trusted alone: BE-10.4 step 7\'s place '
         'fallback); BE2 confirms.', {'counts': counts(deleted=1, added=1)},
         ['not-saved-other-1.json', 'not-saved-other-2.json'], apply=['not-saved-other-1.json'])

    # -- the app changed the same boxes (the record the app holds before the file is read)
    one('app-moved-max-deleted', 'The app moved L1-seat-004 (its record has a place); 3ds Max deleted it: a conflict.',
        lambda s: s.delete(s.node('L1-seat-004')), {'counts': counts(conflicts=1)},
        appRecord={'pieceEdits': {'L1-seat-004': {'place': {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613, 'd': 0.535}}}})
    one('app-deleted-max-moved', 'The app deleted L1-seat-010; 3ds Max moved it: a conflict.',
        lambda s: s.move(s.node('L1-seat-010'), 0.5, 0.0), {'counts': counts(conflicts=1)},
        appRecord={'pieceEdits': {'L1-seat-010': {'removed': True}}})
    one('app-moved-other-box', 'The app moved L1-seat-020; 3ds Max moved L1-seat-004: one change, one kept.',
        lambda s: s.move(s.node('L1-seat-004'), 1.0, 0.0), {'counts': counts(moved=1, kept=1)},
        appRecord={'pieceEdits': {'L1-seat-020': {'place': {'x': 2.337, 'y': -0.908, 'rot': 57.82, 'w': 0.4, 'd': 0.4}}}})

    # -- the same files on other pages (the test makes the version)
    case('from-v2-into-v3-same-drawing', 'moved.json read on a v3 made in the test from v2\'s files (the same drawing, a '
         'new version): the ids are mapped with BX\'s matcher; L1-seat-004 moved.', {'counts': counts(moved=1)},
         ['moved.json'], page=3, pageNote='v3 = v2\'s files saved again as a new version (the same model sha1)')
    case('from-v2-into-v3-shifted', 'moved.json read on a v3 made in the test from v2\'s model shifted 10 cm in x: a v2 '
         'file is mapped to v3 by the matcher, which fails for every box (10 cm > 10 mm): not applied, "not found in v3".',
         {'counts': counts(notApplied=1)}, ['moved.json'], page=3, pageNote='v3 = v2\'s model with every piece x + 0.10 m')
    return files, cases


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='the Send to walkthrough input files for the bank v2')
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args(argv)
    files, cases = build_cases()
    for name, body in files.items():
        json.loads(body)                                        # every file is JSON
    manifest = {
        'format': 'walkthrough-max-send-cases/1',
        'about': [
            'Send to walkthrough files for the bank\'s v2 (project bank-sampeng, model sha1 ' + SHA1 + ', prefix BB), '
            'made by tools/boxes/make-send-files.py from a model of 3ds Max (see its docstring), not by 3ds Max itself: the 3D '
            'team\'s own files (BEA-18) are the truth when they come. Written by the scaffold BE0 (24 Nov 2026): the inputs '
            'and their expected counts; the API step BE2 writes the full expected rows and proposed records in its tests '
            '(test_be_max_send.py) and may correct a count here, saying so in its note.',
            'Each case: `did` (what was done in 3ds Max), `files` (read in order; `apply`: the files whose answer was applied '
            'first, through the PUT, as staff would), `page` (the version the files are read on), `appRecord` (furniture edits '
            'the app holds before the first file, when any), `expect`: `counts` (the panel\'s summary, BE-2.9: per box and '
            'kind of change, against the scene\'s base: moved = centre moved more than 5 mm, turned = more than 0.5 degree, '
            'resized = w or d by more than 5 mm, deleted in 3ds Max, added = made or copied in 3ds Max, copies = of the added '
            'ones the copies, otherFloor = now on another floor, conflicts, kept = changed in the app only, follows = rows of '
            'what follows from the changes, notApplied, heights = kinds whose 3ds Max height differs), or `refused` / '
            '`invalid` (the 422 reason), and words its notes must hold.',
            'The scene: built by the bank\'s stored v2 script (fixtures/boxes/max-scripts/bank-27oct.ms), datum BB_ORIGIN_DWG '
            'at [0, 0, 0] (the drawing\'s own coordinates), scene key ' + SCENE_KEY + ' (a scene built before the button gets '
            + SCENE_KEY.replace('k5', 'k6') + ' from its Send), 3ds Max ' + MAX_VERSION + ', saved as bank_send_test.max.',
        ],
        'cases': cases,
    }
    files['cases.json'] = json.dumps(manifest, indent=2, ensure_ascii=False) + '\n'
    changed = [n for n, b in files.items() if not (OUT / n).is_file() or (OUT / n).read_bytes() != b.encode('utf-8')]
    if a.check:
        for n in changed:
            print(f'make-send-files: {n} differs')
        print(f'make-send-files: {len(files) - len(changed)} of {len(files)} files up to date')
        return 1 if changed else 0
    OUT.mkdir(parents=True, exist_ok=True)
    for n, b in files.items():
        (OUT / n).write_bytes(b.encode('utf-8'))
    print(f'make-send-files: wrote {len(files)} files ({len(changed)} changed) into {OUT.relative_to(APP)}; '
          f'{len(cases)} cases')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
