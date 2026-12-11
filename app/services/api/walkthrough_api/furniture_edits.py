"""Box editing: the furniture record and its derived view (step BE, 24 Nov 2026; docs/boxes/BE-DESIGN.md BE-3, BE-4,
BE-7.1; record docs/contract-issues/BE2.md).

The record lives in overrides.json beside the saved heights (BX's file, revision, lock and If-Match): `pieceEdits`
(per model piece: removed, kind, name, place), `kindEdits`, `addedKinds`, `addedBoxes`, `lastAdded`, `maxScenes`.
Everything that shows furniture reads one derived view of model + record, so the viewer, the CSV, the 3ds Max rewriter,
the carry and the Send reader agree box for box. Pure functions over plain dicts (a BuiltModel and the record's JSON),
no I/O:

    effective(model, record)        the derived view {kinds, pieces} (BE-3.7): the rules R0 - R10 written out in
                                    packages/viewer/test/fixtures/furniture/effective.cases.json, which the viewer's
                                    effectiveFurniture passes too (test_be_effective.py reads the file)
    live(model, record)             what every reader answers and uses (GET, getVersion, the 412, the CSV, the 3ds Max
                                    script, the carry, the Send reader): the record read leniently (an entry that does
                                    not pass its check is dropped, never an error), normalised, closed and ordered. It
                                    also drops what the PUT would refuse, so the staff app is never handed an entry its
                                    next save is refused for (BX's principle)
    canonical(model, record, saved) the PUT (BE-7.1): the same reading, strictly: a fault is 422 invalid_furniture_edits
                                    (details: problems, the first 20, and count); the counter never goes down and an id
                                    or custom key is never handed out twice
    merge_body(sent, saved)         the PUT's body rule: pieceEdits without any of the five new keys (an older tab, or a
                                    tab whose edits are deletions only) sets and clears `removed` only
    carry(old_model, old_record, new_model, from_version)
                                    a new version's carry-over (BE-4), BX's result exactly for a record of deletions only

The record's JSON names are used throughout ('pieceEdits', 'kindEdits', ...). A place is in the DRAWING frame (model +
offset, as the CSV's x_m / y_m); the derived view's pieces are in the MODEL frame, as the model's own.
"""
from __future__ import annotations

import math
import re
import statistics
from collections import defaultdict
from collections.abc import Iterable, Mapping
from typing import Any

from . import piece_edits
from .errors import ApiError

RECORD_KEYS = ('pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded', 'maxScenes')
#: the five keys step BE added beside pieceEdits (BE-3.1): absent when empty, never null
NEW_KEYS = RECORD_KEYS[1:]
#: the members of the record that are edits (the carry runs, and the seed re-maps, when any of them is non-empty)
EDIT_KEYS = ('pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes')

MAGENTA = '#ff2bd6'                   # the selection colour: no kind may take it
HEX = re.compile(r'#[0-9a-f]{6}')
CONTROL = re.compile(r'[\x00-\x1f\x7f-\x9f]')
CUSTOM = re.compile(r'custom-([1-9][0-9]{0,5})')
KIND_KEY = re.compile(r'[a-z][a-z0-9]*(?:-[a-z0-9]+)*')
FLOOR_KEY = re.compile(r'[A-Za-z0-9_]{1,32}')
NUMBER = re.compile(r'[1-9][0-9]{0,8}')
SCENE_KEY = re.compile(r'[A-Za-z0-9_-]{1,64}')
LABEL_MAX, NAME_MAX = 40, 60
SIZE_MIN, SIZE_MAX = 0.01, 30.0
MIN_MM, MAX_MM, MAX_BASE_MM = 10, 5000, 5000
MAX_ADDED_KINDS, MAX_ADDED_BOXES = 40, 2000
MAX_SCENES, MAX_SCENE_ENTRIES = 8, 4000
FIRST_ADDED = 901                     # an added box's number: above 900 (furniture_max.py:432's rule for its own ids)
COUNTER_MAX = 999_999_999
OVERHANG = 0.10                       # furniture_kit.OVERHANG: an onTop piece stands on a support within 10 cm
APPROACH_NOTE = 'in the approach of '
MAX_PROBLEMS = 20
NOTE_BY_HAND, NOTE_IN_MAX = 'added by hand', 'added in 3ds Max'

_COLS = ('key', 'label', 'colour', 'height', 'base', 'onTop', 'support', 'blocks')
#: The 22 built-in kinds, legend order (the vendored furniture_kit.KINDS; fixtures/boxes/builtin-kinds.json, which
#: test_be_effective.py compares with this table). An added kind may take one of these keys when the model lacks it.
BUILTIN_KINDS: tuple[dict[str, Any], ...] = tuple(dict(zip(_COLS, row, strict=True)) for row in (
    ('atm', 'ATM / kiosk', '#c0392b', 1500, 0, False, False, True),
    ('computer', 'Computer / monitor', '#7b3fb5', 450, 0, True, False, True),
    ('printer', 'Printer / copier', '#8e8e8e', 300, 0, True, False, True),
    ('phone', 'Telephone', '#d1306a', 150, 0, True, False, True),
    ('tv', 'TV / wall screen', '#34408f', 600, 900, False, False, True),
    ('partition', 'Privacy screen / panel', '#4fb99f', 1200, 0, False, False, True),
    ('curtain', 'Curtain', '#c9a0dc', 2400, 0, False, False, False),
    ('lamp', 'Lamp', '#ffd23f', 500, 0, True, False, True),
    ('plant', 'Plant', '#2e9e4f', 600, 0, True, False, True),
    ('sanitary', 'Sanitary fitting', '#17a2a2', 850, 0, False, False, True),
    ('appliance', 'Appliance', '#b8860b', 900, 0, False, False, True),
    ('bed', 'Bed', '#e377c2', 500, 0, False, False, True),
    ('seat', 'Chair / stool', '#e07b00', 450, 0, False, False, True),
    ('sofa', 'Sofa / armchair', '#ffb347', 800, 0, False, False, True),
    ('seat-back', 'Seat back', '#fa8072', 800, 0, False, False, True),
    ('table', 'Table / desk', '#8a5a2b', 750, 0, False, True, True),
    ('coffee-table', 'Coffee / side table', '#c9a37a', 450, 0, False, True, True),
    ('bar-table', 'Bar table', '#5a3a1a', 1000, 0, False, True, True),
    ('counter', 'Counter top', '#a0522d', 850, 0, False, True, True),
    ('cabinet', 'Cabinet / casework', '#2f7fc1', 900, 0, False, True, True),
    ('tall-cabinet', 'Tall cabinet / wardrobe', '#1b4f8a', 2100, 0, False, False, True),
    ('other', 'Other furniture', '#6b6b6b', 750, 0, False, False, True),
))
BUILTIN = {k['key']: k for k in BUILTIN_KINDS}


# ---------------------------------------------------------------------------------------------------- numbers (R3, R4)
def finite(v: Any) -> bool:
    return isinstance(v, int | float) and not isinstance(v, bool) and math.isfinite(v)


def whole_number(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def r_mm(v: float) -> float:
    """To the mm, half up (floor(v * 1000 + 0.5) / 1000): the same number in TypeScript and Python."""
    return math.floor(v * 1000 + 0.5) / 1000 + 0.0


def r_deg(v: float) -> float:
    return math.floor(v * 100 + 0.5) / 100 + 0.0


def turn_of(rot: float) -> float:
    """R3's turn: rot taken modulo 360 into [0, 360), to 0.01 degree; a result of 360 is 0. A place keeps its real turn."""
    r = r_deg(rot % 360.0)
    return 0.0 if r >= 360.0 else r + 0.0


def fold(w: float, d: float, rot: float) -> float:
    """The writers' fold (R10: the furniture list and the 3ds Max script): a turn folded into [0, 180), or [0, 90) for a
    square (w and d the same whole number of mm), to 0.01 degree."""
    turn = 90.0 if round(w * 1000) == round(d * 1000) else 180.0
    r = r_deg(rot % turn)
    return 0.0 if r >= turn else r + 0.0


def normalise(x: Any, y: Any, rot: Any, w: Any, d: Any) -> dict[str, float] | None:
    """normalisePlace (R3): mm, the swap (w >= d, rot + 90), the turn modulo 360 (no fold), 0.01 degree; None when a number
    is not finite or a side is outside 0.01 - 30 m."""
    if not all(finite(v) for v in (x, y, rot, w, d)):
        return None
    x, y, w, d = r_mm(x), r_mm(y), r_mm(w), r_mm(d)
    if d > w:
        w, d, rot = d, w, rot + 90
    if not (SIZE_MIN <= d and w <= SIZE_MAX):
        return None
    return {'x': x, 'y': y, 'rot': turn_of(rot), 'w': w, 'd': d}


def same_place(a: Mapping[str, Any], b: Mapping[str, Any]) -> bool:
    """R4: the same floor; x, y, w, d within 1 mm; the turn within 0.01 degree modulo 360 (a place turned by 180 is a
    different place)."""
    if a['floor'] != b['floor']:
        return False
    if any(abs(a[k] - b[k]) > 0.001 + 1e-9 for k in ('x', 'y', 'w', 'd')):
        return False
    t = abs(a['rot'] - b['rot']) % 360.0
    return min(t, 360.0 - t) <= 0.01 + 1e-9


def gap(p: Mapping[str, Any], s: Mapping[str, Any]) -> float:
    """How far p's centre is from the oriented box s: 0 inside it, else the distance to its nearest edge or corner."""
    a = math.radians(s['rot'])
    dx, dy = p['x'] - s['x'], p['y'] - s['y']
    along = abs(dx * math.cos(a) + dy * math.sin(a)) - s['w'] / 2
    across = abs(-dx * math.sin(a) + dy * math.cos(a)) - s['d'] / 2
    return math.hypot(max(along, 0.0), max(across, 0.0))


def strip_approach(note: str) -> str:
    """The note without furniture_kit's approach sentence ('in the approach of ...' at the end, after '; ' or alone)."""
    return re.sub(f'(?:^|; ){re.escape(APPROACH_NOTE)}[^;]*$', '', note or '')


def good_text(v: Any, most: int) -> str | None:
    """A text trimmed to 1 - most characters without a control character, else None (R0)."""
    if not isinstance(v, str):
        return None
    t = v.strip()
    return t if 1 <= len(t) <= most and not CONTROL.search(t) else None


def colour_ok(v: Any) -> bool:
    return isinstance(v, str) and bool(HEX.fullmatch(v)) and v != MAGENTA


# ---------------------------------------------------------------------------------------------------- ids
def prefix_number(pid: str) -> tuple[str, int] | None:
    """('<floor>-<kind>', n) read from an id's text (the last '-' splits them), or None."""
    if not isinstance(pid, str):
        return None
    head, sep, tail = pid.rpartition('-')
    if not sep or not head or not tail.isdigit() or not tail.isascii():
        return None
    return head, int(tail)


def added_id_parts(pid: Any, floor_keys: Iterable[str]) -> tuple[str, str, int] | None:
    """(floor, kind, n) of an added box's id '<floor>-<kind>-<n>': the floor a key of the model, the kind a kind key's
    shape (the kind at creation, which may be gone since), n a whole number above 900; else None."""
    if not isinstance(pid, str):
        return None
    floors = sorted(set(floor_keys), key=len, reverse=True)
    for f in floors:
        if pid.startswith(f + '-'):
            rest = pid[len(f) + 1:]
            kind, sep, n = rest.rpartition('-')
            if sep and KIND_KEY.fullmatch(kind) and NUMBER.fullmatch(n) and int(n) >= FIRST_ADDED:
                return f, kind, int(n)
    return None


def split_id(pid: str, floor_keys: Iterable[str], kind_keys: Iterable[str]) -> tuple[str, str, str] | None:
    """(floor, kind, number text) of a piece id, found against the version's floor keys and kind keys (never by
    splitting on '-': kind keys hold hyphens; BE-5.2 A.2); a kind part that is no known key but has a kind key's shape
    is taken too (an added box's kind at creation)."""
    kinds = set(kind_keys)
    for f in sorted(set(floor_keys), key=len, reverse=True):
        if not pid.startswith(f + '-'):
            continue
        rest = pid[len(f) + 1:]
        for k in sorted(kinds, key=len, reverse=True):
            if rest.startswith(k + '-') and rest[len(k) + 1:].isdigit():
                return f, k, rest[len(k) + 1:]
        kind, sep, n = rest.rpartition('-')
        if sep and KIND_KEY.fullmatch(kind) and n.isdigit():
            return f, kind, n
    return None


def model_floors(model: Mapping[str, Any]) -> list[str]:
    return [f['key'] for f in model.get('floors') or [] if isinstance(f, Mapping) and isinstance(f.get('key'), str)]


def model_kinds(model: Mapping[str, Any]) -> list[dict[str, Any]]:
    return [k for k in model.get('furnitureKinds') or [] if isinstance(k, Mapping) and isinstance(k.get('key'), str)]


def offset_of(model: Mapping[str, Any]) -> tuple[float, float]:
    off = model.get('offset')
    if isinstance(off, list | tuple) and len(off) == 2 and all(finite(v) for v in off):
        return float(off[0]), float(off[1])
    return 0.0, 0.0


# ---------------------------------------------------------------------------------------------------- reading the record
class Faults(Exception):
    """canonical()'s faults, each a sentence (422 invalid_furniture_edits)."""

    def __init__(self, problems: list[str]) -> None:
        super().__init__('; '.join(problems))
        self.problems = problems


class _Read:
    """The record as read: the derived kinds and the record's members, each entry checked (R0 - R5)."""

    def __init__(self) -> None:
        self.kinds: list[dict[str, Any]] = []          # derived kinds (R1): model rows with edits, then added rows
        self.heights: dict[str, int] = {}               # the saved heights that pass (any derived kind)
        self.kind_edits: dict[str, dict[str, str]] = {}
        self.added_kinds: list[dict[str, Any]] = []
        self.piece_edits: dict[str, dict[str, Any]] = {}   # place: normalised, drawing frame, floor always set
        self.added_boxes: list[dict[str, Any]] = []
        self.last_added: dict[str, int] = {}
        self.max_scenes: dict[str, dict[str, Any]] = {}


def _mapping(v: Any) -> Mapping[str, Any]:
    return v if isinstance(v, Mapping) else {}


def _list(v: Any) -> list[Any]:
    return v if isinstance(v, list) else []


class _Reader:
    """Reads a record in one of three modes. 'view': R0 - R5 exactly (the derived view; the case file); 'live': the same
    and, besides, drops what the PUT would refuse (an added id of the wrong shape, a name too long ...), so nothing the
    staff app is handed fails its next save; 'strict': the PUT's checks, each fault a sentence in `problems`."""

    def __init__(self, model: Mapping[str, Any], mode: str) -> None:
        self.model = model
        self.mode = mode
        self.problems: list[str] = []
        self.floors = model_floors(model)
        self.pieces = piece_edits.pieces_of(model)
        self.ids = {p['id'] for p in self.pieces}

    # a fault: a problem when strict; else the entry (or member) is dropped
    def fault(self, text: str) -> None:
        if self.mode == 'strict':
            self.problems.append(text)

    def text(self, v: Any, most: int, where: str, required: bool = False) -> str | None:
        """A label or name: trimmed; empty is no edit (dropped; a fault only when required); too long or with a control
        character a fault (the view takes neither)."""
        if v is None:
            if required:
                self.fault(f'{where}: missing')
            return None
        if not isinstance(v, str):
            self.fault(f'{where}: not a text')
            return None
        t = v.strip()
        if not t:
            if required:
                self.fault(f'{where}: empty')
            return None
        if len(t) > most:
            self.fault(f'{where}: more than {most} characters')
            return None
        if CONTROL.search(t):
            self.fault(f'{where}: a control character')
            return None
        return t

    def read(self, record: Any) -> _Read:
        rec = _mapping(record)
        rd = _Read()
        self._kinds(rec, rd)
        self._pieces(rec, rd)
        self._added(rec, rd)
        if self.mode != 'view':
            self._counter(rec, rd)
            self._scenes(rec, rd)
        return rd

    # -------------------------------------------------------------------------------------------- R1 kinds
    def _kinds(self, rec: Mapping[str, Any], rd: _Read) -> None:
        strict = self.mode == 'strict'
        kinds = model_kinds(self.model)
        keys = {k['key'] for k in kinds}
        edits = rec.get('kindEdits')
        if edits is not None and not isinstance(edits, Mapping):
            self.fault('kindEdits: not an object')
        edits = _mapping(edits)
        for key in edits:
            if key not in keys:
                self.fault(f'kindEdits.{key}: not a kind of the model')
        for k in kinds:
            row = {f: k.get(f) for f in _COLS}
            e = edits.get(k['key'])
            if e is not None and not isinstance(e, Mapping):
                self.fault(f'kindEdits.{k["key"]}: not an object')
            if isinstance(e, Mapping):
                out: dict[str, str] = {}
                label = self.text(e.get('label'), LABEL_MAX, f'kindEdits.{k["key"]}.label')
                if label is not None:
                    row['label'] = label
                    if label != k.get('label'):
                        out['label'] = label
                col = e.get('colour')
                if col is not None:
                    if not isinstance(col, str) or not HEX.fullmatch(col):
                        self.fault(f'kindEdits.{k["key"]}.colour: {col!r} is not #rrggbb (lower case)')
                    elif col == MAGENTA:
                        self.fault(f'kindEdits.{k["key"]}.colour: {MAGENTA} is the selection colour')
                    else:
                        row['colour'] = col
                        if col != k.get('colour'):
                            out['colour'] = col
                for extra in set(e) - {'label', 'colour'}:
                    self.fault(f'kindEdits.{k["key"]}.{extra}: not a member of a kind edit')
                if out:
                    rd.kind_edits[k['key']] = out
            rd.kinds.append(row)
        added = rec.get('addedKinds')
        if added is not None and not isinstance(added, list):
            self.fault('addedKinds: not a list')
        added = _list(added)
        if len(added) > MAX_ADDED_KINDS:
            self.fault(f'addedKinds: {len(added)} kinds, at most {MAX_ADDED_KINDS}')
        seen = set(keys)
        for i, a in enumerate(added[:MAX_ADDED_KINDS] if not strict else added):
            where = f'addedKinds[{i}]'
            if not isinstance(a, Mapping):
                self.fault(f'{where}: not an object')
                continue
            key = a.get('key')
            if not isinstance(key, str) or not (CUSTOM.fullmatch(key) or key in BUILTIN):
                self.fault(f'{where}.key: {key!r} is neither custom-<n> nor a built-in kind')
                continue
            if key in seen:
                self.fault(f'{where}.key: {key} is a kind already' + (' of the model' if key in keys else ''))
                continue
            label = self.text(a.get('label'), LABEL_MAX, f'{where}.label', required=True)
            col = a.get('colour')
            ok = label is not None
            if not isinstance(col, str) or not HEX.fullmatch(col):
                self.fault(f'{where}.colour: {col!r} is not #rrggbb (lower case)')
                ok = False
            elif col == MAGENTA:
                self.fault(f'{where}.colour: {MAGENTA} is the selection colour')
                ok = False
            h, b = a.get('height'), a.get('base')
            if not (whole_number(h) and MIN_MM <= h <= MAX_MM):
                self.fault(f'{where}.height: {h!r} is not a whole number of mm, {MIN_MM} - {MAX_MM}')
                ok = False
            if not (whole_number(b) and 0 <= b <= MAX_BASE_MM):
                self.fault(f'{where}.base: {b!r} is not a whole number of mm, 0 - {MAX_BASE_MM}')
                ok = False
            flags = [a.get(f) for f in ('onTop', 'support', 'blocks')]
            if not all(isinstance(f, bool) for f in flags):
                self.fault(f'{where}: onTop, support and blocks must be true or false')
                ok = False
            if strict:
                for extra in set(a) - set(_COLS):
                    self.fault(f'{where}.{extra}: not a member of an added kind')
            if not ok:
                continue
            seen.add(key)
            row = {'key': key, 'label': label, 'colour': col, 'height': h, 'base': b, 'onTop': flags[0],
                   'support': flags[1], 'blocks': flags[2]}
            rd.added_kinds.append(dict(row))
            rd.kinds.append({**row, 'added': True})
        heights = _mapping(rec.get('heights'))
        for k in rd.kinds:
            v = heights.get(k['key'])
            if whole_number(v) and MIN_MM <= v <= MAX_MM:
                rd.heights[k['key']] = v
                k['height'] = v

    # -------------------------------------------------------------------------------------------- R2 piece edits
    def _place(self, pl: Any, own_floor: str, where: str) -> dict[str, Any] | None:
        if not isinstance(pl, Mapping):
            self.fault(f'{where}: not an object')
            return None
        fl = pl.get('floor')
        if fl is None:
            fl = own_floor
        if not isinstance(fl, str) or fl not in self.floors:
            self.fault(f'{where}.floor: {fl!r} is not a floor of the model')
            return None
        n = normalise(pl.get('x'), pl.get('y'), pl.get('rot'), pl.get('w'), pl.get('d'))
        if n is None:
            self.fault(f'{where}: x, y, rot, w, d must be finite numbers, the sides 0.01 - 30 m')
            return None
        if self.mode == 'strict':
            for extra in set(pl) - {'x', 'y', 'rot', 'w', 'd', 'floor'}:
                self.fault(f'{where}.{extra}: not a member of a place')
        return {**n, 'floor': fl}

    def _pieces(self, rec: Mapping[str, Any], rd: _Read) -> None:
        by = {k['key'] for k in rd.kinds}
        edits = rec.get('pieceEdits')
        if edits is not None and not isinstance(edits, Mapping):
            self.fault('pieceEdits: not an object')
        edits = _mapping(edits)
        for pid in edits:
            if pid not in self.ids:
                self.fault(f'pieceEdits.{pid}: not a furniture piece of the model')
        for p in self.pieces:
            e = edits.get(p['id'])
            if e is None:
                continue
            where = f'pieceEdits.{p["id"]}'
            if not isinstance(e, Mapping):
                self.fault(f'{where}: not an object')
                continue
            out: dict[str, Any] = {}
            if e.get('removed') is True:
                out['removed'] = True
            elif e.get('removed') not in (None, False):
                self.fault(f'{where}.removed: true or false')
            kind = e.get('kind')
            if kind is not None:
                if not isinstance(kind, str) or kind not in by:
                    self.fault(f'{where}.kind: {kind!r} is not a kind of the version')
                elif kind != p.get('kind'):
                    out['kind'] = kind
            name = self.text(e.get('name'), NAME_MAX, f'{where}.name')
            if name is not None:
                out['name'] = name
            if e.get('place') is not None:
                place = self._place(e.get('place'), p['floor'], f'{where}.place')
                if place is not None:
                    out['place'] = place
            if self.mode == 'strict':
                for extra in set(e) - {'removed', 'kind', 'name', 'place'}:
                    self.fault(f'{where}.{extra}: not a member of a piece edit')
            if out:
                rd.piece_edits[p['id']] = out

    # -------------------------------------------------------------------------------------------- R5 added boxes
    def _added(self, rec: Mapping[str, Any], rd: _Read) -> None:
        strict = self.mode == 'strict'
        by = {k['key'] for k in rd.kinds}
        added = rec.get('addedBoxes')
        if added is not None and not isinstance(added, list):
            self.fault('addedBoxes: not a list')
        added = _list(added)
        if len(added) > MAX_ADDED_BOXES:
            self.fault(f'addedBoxes: {len(added)} boxes, at most {MAX_ADDED_BOXES}')
        ids = set(self.ids)
        for i, a in enumerate(added[:MAX_ADDED_BOXES] if not strict else added):
            where = f'addedBoxes[{i}]'
            if not isinstance(a, Mapping):
                self.fault(f'{where}: not an object')
                continue
            aid = a.get('id')
            where = f'addedBoxes[{i}] ({aid})' if isinstance(aid, str) else where
            if not isinstance(aid, str) or not aid or CONTROL.search(aid):
                self.fault(f'{where}.id: not a text')
                continue
            if aid in ids:
                self.fault(f'{where}.id: {aid} is ' + ('a piece of the model' if aid in self.ids else 'there twice'))
                continue
            if self.mode != 'view' and added_id_parts(aid, self.floors) is None:
                self.fault(f'{where}.id: not <floor>-<kind>-<n> with a floor of the model and n above 900')
                continue
            fl, kind, by_ = a.get('floor'), a.get('kind'), a.get('by')
            ok = True
            if not (isinstance(fl, str) and fl in self.floors):
                self.fault(f'{where}.floor: {fl!r} is not a floor of the model')
                ok = False
            if not (isinstance(kind, str) and kind in by):
                self.fault(f'{where}.kind: {kind!r} is not a kind of the version')
                ok = False
            if by_ not in ('app', 'max'):
                self.fault(f"{where}.by: 'app' or 'max'")
                ok = False
            n = normalise(a.get('x'), a.get('y'), a.get('rot'), a.get('w'), a.get('d'))
            if n is None:
                self.fault(f'{where}: x, y, rot, w, d must be finite numbers, the sides 0.01 - 30 m')
                ok = False
            name = self.text(a.get('name'), NAME_MAX, f'{where}.name')     # a bad name: a fault; else only it goes
            box: dict[str, Any] = {'id': aid, 'floor': fl, 'kind': kind, **(n or {})}
            if name is not None:
                box['name'] = name
            for member in ('family', 'copyOf', 'maxKey'):
                v = a.get(member)
                if v is None:
                    continue
                if not isinstance(v, str) or (self.mode != 'view' and (CONTROL.search(v) or len(v) > 400)):
                    self.fault(f'{where}.{member}: not a text')          # a fault; else only the member goes
                    continue
                if v:
                    box[member] = v
            box['by'] = by_
            if strict:
                for extra in set(a) - {'id', 'floor', 'kind', 'x', 'y', 'rot', 'w', 'd', 'name', 'family', 'copyOf',
                                       'by', 'maxKey'}:
                    self.fault(f'{where}.{extra}: not a member of an added box')
            if not ok:
                continue
            ids.add(aid)
            rd.added_boxes.append({k: box[k] for k in ('id', 'floor', 'kind', 'x', 'y', 'rot', 'w', 'd', 'name', 'family',
                                                       'copyOf', 'by', 'maxKey') if k in box})

    # -------------------------------------------------------------------------------------------- the counter
    def _counter(self, rec: Mapping[str, Any], rd: _Read) -> None:
        last = rec.get('lastAdded')
        if last is not None and not isinstance(last, Mapping):
            self.fault('lastAdded: not an object')
        for key, n in _mapping(last).items():
            ok_key = key == 'custom' or (isinstance(key, str) and _counter_key(key, self.floors))
            if not ok_key:
                self.fault(f'lastAdded.{key}: not "custom" or <floor>-<kind>')
                continue
            if not (whole_number(n) and 0 <= n <= COUNTER_MAX):
                self.fault(f'lastAdded.{key}: {n!r} is not a whole number')
                continue
            rd.last_added[key] = n

    # -------------------------------------------------------------------------------------------- maxScenes
    def _scenes(self, rec: Mapping[str, Any], rd: _Read) -> None:
        scenes = rec.get('maxScenes')
        if scenes is not None and not isinstance(scenes, Mapping):
            self.fault('maxScenes: not an object')
        scenes = _mapping(scenes)
        if len(scenes) > MAX_SCENES:
            self.fault(f'maxScenes: {len(scenes)} scenes, at most {MAX_SCENES}')
        got: dict[str, dict[str, Any]] = {}
        for key, s in scenes.items():
            where = f'maxScenes.{key}'
            if not isinstance(key, str) or not SCENE_KEY.fullmatch(key):
                self.fault(f'{where}: not a scene key')
                continue
            if not isinstance(s, Mapping):
                self.fault(f'{where}: not an object')
                continue
            sent, boxes, gone, keys = s.get('sent'), s.get('boxes'), s.get('gone'), s.get('keys')
            ok = True
            if not isinstance(sent, str) or not sent or CONTROL.search(sent) or len(sent) > 40:
                self.fault(f'{where}.sent: not a time')
                ok = False
            if not isinstance(boxes, Mapping) or not isinstance(gone, list) or not isinstance(keys, Mapping):
                self.fault(f'{where}: boxes and keys must be objects, gone a list')
                continue
            if max(len(boxes), len(gone), len(keys)) > MAX_SCENE_ENTRIES:
                self.fault(f'{where}: more than {MAX_SCENE_ENTRIES} entries')
                ok = False
            out_boxes: dict[str, list[Any]] = {}
            for bid, v in boxes.items():
                place = (normalise(*v[:5]) if isinstance(v, list) and len(v) == 6 else None)
                if not isinstance(bid, str) or not bid or CONTROL.search(bid) or place is None \
                        or not (isinstance(v[5], str) and v[5] in self.floors):
                    self.fault(f'{where}.boxes.{bid}: not [x, y, rot, w, d, floor]')
                    ok = False
                    continue
                out_boxes[bid] = [place['x'], place['y'], place['rot'], place['w'], place['d'], v[5]]
            out_gone = [g for g in gone if isinstance(g, str) and g and not CONTROL.search(g)]
            if len(out_gone) != len(gone):
                self.fault(f'{where}.gone: not a list of ids')
                ok = False
            out_keys = {k: v for k, v in keys.items() if isinstance(k, str) and k and isinstance(v, str) and v
                        and not CONTROL.search(k) and not CONTROL.search(v)}
            if len(out_keys) != len(keys):
                self.fault(f'{where}.keys: not key -> id texts')
                ok = False
            if ok or self.mode != 'strict':
                if isinstance(sent, str) and sent and not CONTROL.search(sent) and len(sent) <= 40:
                    got[key] = {'sent': sent, 'boxes': dict(sorted(out_boxes.items())), 'gone': sorted(set(out_gone)),
                                'keys': dict(sorted(out_keys.items()))}
        # at most 8, the oldest `sent` dropped (BE-3.6); then oldest first
        ordered = sorted(got.items(), key=lambda kv: (kv[1]['sent'], kv[0]))
        rd.max_scenes = dict(ordered[-MAX_SCENES:])


def _counter_key(key: str, floors: Iterable[str]) -> bool:
    for f in floors:
        if key.startswith(f + '-') and KIND_KEY.fullmatch(key[len(f) + 1:]):
            return True
    return False


# ---------------------------------------------------------------------------------------------------- the derived view
class _Derived:
    """The derived view's working state: every piece (drawn and added) with its place, support, flags (model frame)."""

    def __init__(self, model: Mapping[str, Any], rd: _Read) -> None:
        self.model, self.rd = model, rd
        self.floors = model_floors(model)
        self.kinds = rd.kinds
        self.by = {k['key']: k for k in rd.kinds}
        self.out: list[dict[str, Any]] = []
        self.removed: set[str] = set()
        self._derive()

    def _derive(self) -> None:
        model, rd, by = self.model, self.rd, self.by
        ox, oy = offset_of(model)
        out = self.out
        removed0: set[str] = set()
        mod: dict[str, Mapping[str, Any]] = {}
        for p in piece_edits.pieces_of(model):
            mod[p['id']] = p
            q = dict(p)
            q['approach'] = list(p.get('approach') or [])
            e = rd.piece_edits.get(p['id']) or {}
            if e.get('removed') is True:
                removed0.add(p['id'])
            if 'kind' in e:
                q['kind'] = e['kind']
            if 'name' in e:
                q['name'] = e['name']
            q['_place'] = dict(e['place']) if 'place' in e else None
            q['_model'] = {'x': r_mm(p['x'] + ox), 'y': r_mm(p['y'] + oy), 'rot': p['rot'], 'w': p['w'], 'd': p['d'],
                           'floor': p['floor']}
            q['_drawn'] = True
            out.append(q)
        for a in rd.added_boxes:
            copy_of = a.get('copyOf') or None
            note = NOTE_BY_HAND if a['by'] == 'app' else (NOTE_IN_MAX + (f' (copy of {copy_of})' if copy_of else ''))
            q = {'id': a['id'], 'floor': a['floor'], 'kind': a['kind'], 'family': a.get('family') or '', 'block': '',
                 'layer': '', 'handle': '', 'x': 0.0, 'y': 0.0, 'w': a['w'], 'd': a['d'], 'rot': a['rot'], 'on': None,
                 'approach': [], 'n': 0, 'note': note, 'added': a['by'],
                 '_place': {'x': a['x'], 'y': a['y'], 'rot': a['rot'], 'w': a['w'], 'd': a['d'], 'floor': a['floor']},
                 '_model': None, '_drawn': False}
            if 'name' in a:
                q['name'] = a['name']
            if copy_of:
                q['copyOf'] = copy_of
            if 'maxKey' in a:
                q['_maxKey'] = a['maxKey']
            out.append(q)
        pid = {q['id']: q for q in out}
        self.pid = pid

        def put(q: dict[str, Any], pl: Mapping[str, Any]) -> None:
            q['x'], q['y'] = pl['x'] - ox, pl['y'] - oy
            q['w'], q['d'], q['rot'], q['floor'] = pl['w'], pl['d'], pl['rot'], pl['floor']

        def is_support(q: Mapping[str, Any]) -> bool:
            return bool(by[q['kind']]['support'])

        def is_ontop(q: Mapping[str, Any]) -> bool:
            return bool(by[q['kind']]['onTop'])

        def candidate(q: Mapping[str, Any]) -> dict[str, Any] | None:
            """A drawn onTop piece (not a support) whose model `on` names a piece of a support kind and whose model kind
            was onTop: it follows that support when it has no place of its own (R6 rule 2a)."""
            if not q['_drawn'] or not is_ontop(q) or is_support(q):
                return None
            m = mod[q['id']]
            s = pid.get(m.get('on')) if m.get('on') else None
            mk = by.get(m.get('kind'))
            return s if s is not None and is_support(s) and mk is not None and mk['onTop'] else None

        self.candidate = candidate
        # a place equal to the model's is no place; a follower's is compared with where it follows to; what is dropped
        # is kept aside (`_dropped`) for R6's kept places (below)
        for q in out:
            q['_dropped'] = None
            if q['_drawn'] and q['_place'] is not None and candidate(q) is None and same_place(q['_place'], q['_model']):
                q['_dropped'], q['_place'] = q['_place'], None
        for q in out:
            s = candidate(q)
            if s is not None and q['_place'] is not None:
                target = self.follow_place(q, s) if s['_place'] is not None else q['_model']
                if same_place(q['_place'], target):
                    q['_dropped'], q['_place'] = q['_place'], None
        for q in out:
            if q['_place'] is not None:
                put(q, q['_place'])

        def builder_rule(q: Mapping[str, Any], exclude: set[str]) -> str | None:
            best = None
            for s in out:
                if s is q or s['id'] in exclude or not is_support(s) or s['floor'] != q['floor']:
                    continue
                g = math.floor(gap(q, s) * 1e6 + 0.5) / 1e6
                key = (g, s['w'] * s['d'], s['id'])
                if best is None or key < best:
                    best = key
            return best[2] if best and best[0] <= OVERHANG else None

        rule: dict[str, Any] = {}
        for q in out:
            q['on'] = None
            if not is_ontop(q) or is_support(q):
                rule[q['id']] = 1
                continue
            if q['_drawn']:
                m = mod[q['id']]
                mon, mkind = m.get('on'), m.get('kind')
                s = candidate(q)
                if s is not None and q['_place'] is None:          # 2a: on its drawn support, following it
                    q['on'] = s['id']
                    rule[q['id']] = '2a'
                    if s['_place'] is not None:
                        put(q, self.follow_place(q, s))
                        q['follows'] = s['id']
                    continue
                if q['_place'] is None:
                    mk = by.get(mkind)
                    if mon is None or mk is None or not mk['onTop']:
                        rule[q['id']] = '2b'                       # 2b: stays as drawn, on nothing
                    else:
                        rule[q['id']] = '2c'                       # 2c: its support holds nothing now
                        q['on'] = builder_rule(q, set())
                    continue
            rule[q['id']] = 3                                      # 3: placed or added: the builder's rule
            q['on'] = builder_rule(q, set())
        # R6's kept places (BE2's reading for BE-10.4 step 11, a computer kept in 3ds Max while its desk was deleted
        # there; made general by the viewer step BE1 on 25 Nov, packages/viewer/src/furniture/effective.ts, and followed
        # here: docs/contract-issues/BE2.md): a place dropped above is kept after all when the support the piece stands on
        # without it (2a: its drawn support, placed or not; 2c: the builder's rule at its drawn place) is a removed piece:
        # without the place it would go with that support (R7), which a place of its own says it does not. It then takes
        # rule 3 at that place.
        for q in out:
            if q['_dropped'] is None or q['on'] is None or q['on'] not in removed0:
                continue
            q['_place'] = q['_dropped']
            q.pop('follows', None)
            put(q, q['_place'])
            rule[q['id']] = 3
            q['on'] = builder_rule(q, set())
        removed = set(removed0)
        for q in out:
            if q['_drawn'] and q['_place'] is None and q['on'] in removed0:
                removed.add(q['id'])
        for q in out:
            if q['id'] in removed:
                continue
            if rule[q['id']] == 3 or (q['on'] is not None and q['on'] in removed):
                q['on'] = builder_rule(q, removed) if is_ontop(q) and not is_support(q) else None
        for q in out:
            if q['id'] in removed:
                q['removed'] = True
            if q['_drawn'] and q['_place'] is not None:
                q['placed'] = True
            if q.get('placed') or q.get('follows') or not q['_drawn']:
                q['approach'] = []
                if q['_drawn']:
                    q['note'] = strip_approach(q.get('note') or '')
        korder = {k['key']: i for i, k in enumerate(self.kinds)}
        out.sort(key=lambda q: (self.floors.index(q['floor']), korder[q['kind']], q['id']))
        for k in self.kinds:
            k['count'] = sum(1 for q in out if q['kind'] == k['key'] and q['id'] not in removed)
        self.removed = removed
        self.rule = rule

    def follow_place(self, q: Mapping[str, Any], s: Mapping[str, Any]) -> dict[str, Any]:
        """q's model place carried by s's move (drawing frame, normalised), s placed."""
        m, sm, sp = q['_model'], s['_model'], s['_place']
        dlt = sp['rot'] - sm['rot']
        a = math.radians(dlt)
        rx, ry = m['x'] - sm['x'], m['y'] - sm['y']
        nx = sp['x'] + rx * math.cos(a) - ry * math.sin(a)
        ny = sp['y'] + rx * math.sin(a) + ry * math.cos(a)
        n = normalise(nx, ny, m['rot'] + dlt, m['w'], m['d'])
        assert n is not None
        return {**n, 'floor': sp['floor']}


PIECE_KEYS = ('id', 'floor', 'kind', 'family', 'block', 'layer', 'handle', 'x', 'y', 'w', 'd', 'rot', 'on', 'approach',
              'n', 'note')
FLAG_KEYS = ('removed', 'name', 'added', 'placed', 'follows', 'copyOf')
KIND_OUT = ('key', 'label', 'colour', 'height', 'base', 'onTop', 'support', 'blocks', 'count')


def _derived(model: Mapping[str, Any], record: Any, mode: str = 'view') -> _Derived:
    return _Derived(model, _Reader(model, mode).read(record))


def effective(model: Mapping[str, Any], record: Any) -> dict[str, list[dict[str, Any]]]:
    """The derived view of model + record (BE-3.7, rules R0 - R10 of effective.cases.json): {kinds, pieces}. Kinds: the
    model's in order with kindEdits, then the added ones (`added: true`), each with its effective height and its live
    count. Pieces: every drawn and added piece in the furniture list's order, removed ones included (`removed: true`),
    in the model frame, with the flags name, added, placed, follows, copyOf only when set."""
    return _format(_derived(model, record))


def _format(dv: _Derived) -> dict[str, list[dict[str, Any]]]:
    pieces = []
    for q in dv.out:
        r = {k: q.get(k) for k in PIECE_KEYS}
        for k in ('x', 'y'):
            r[k] = round(r[k], 9) + 0.0
        for k in FLAG_KEYS:
            if k in q:
                r[k] = q[k]
        pieces.append(r)
    kinds = []
    for k in dv.kinds:
        r = {f: k[f] for f in KIND_OUT}
        if k.get('added'):
            r['added'] = True
        kinds.append(r)
    return {'kinds': kinds, 'pieces': pieces}


# ---------------------------------------------------------------------------------------------------- the record out
def _record_of(model: Mapping[str, Any], dv: _Derived, rd: _Read, extra_counter: Mapping[str, int] | None = None
               ) -> dict[str, Any]:
    """The canonical record (JSON names, all six keys, empty when none): normalised, closed, ordered."""
    ox, oy = offset_of(model)
    pieces: dict[str, dict[str, Any]] = {}
    for q in dv.out:                                   # the furniture list's order (R9)
        if not q['_drawn']:
            continue
        e = rd.piece_edits.get(q['id']) or {}
        entry: dict[str, Any] = {}
        if q['id'] in dv.removed:                      # closed: what goes with a removed piece is removed too
            entry['removed'] = True
        if 'kind' in e:
            entry['kind'] = e['kind']
        if 'name' in e:
            entry['name'] = e['name']
        if q['_place'] is not None:
            pl = q['_place']
            place = {'x': pl['x'], 'y': pl['y'], 'rot': pl['rot'], 'w': pl['w'], 'd': pl['d']}
            if pl['floor'] != q['_model']['floor']:
                place['floor'] = pl['floor']
            entry['place'] = place
        if entry:
            pieces[q['id']] = entry
    kind_edits = {k['key']: rd.kind_edits[k['key']] for k in model_kinds(model) if k['key'] in rd.kind_edits}
    counter = dict(rd.last_added)
    for k, n in (extra_counter or {}).items():
        counter[k] = max(counter.get(k, 0), n)
    for k, n in numbers_in(model, rd.added_boxes, rd.added_kinds).items():
        counter[k] = max(counter.get(k, 0), n)
    return {'pieceEdits': pieces, 'kindEdits': kind_edits, 'addedKinds': [dict(a) for a in rd.added_kinds],
            'addedBoxes': [dict(b) for b in rd.added_boxes], 'lastAdded': dict(sorted(counter.items())),
            'maxScenes': {k: dict(v) for k, v in rd.max_scenes.items()}}


def numbers_in(model: Mapping[str, Any], added_boxes: Iterable[Mapping[str, Any]],
               added_kinds: Iterable[Mapping[str, Any]]) -> dict[str, int]:
    """Every number the counter must stay at or above: the added boxes' (by id text), the custom kinds', and the
    model's own ids above 900 (an added id must never equal one)."""
    out: dict[str, int] = {}
    for pid in [b.get('id') for b in added_boxes] + [p['id'] for p in piece_edits.pieces_of(model)]:
        pn = prefix_number(pid) if isinstance(pid, str) else None
        if pn and (pn[1] >= FIRST_ADDED or pid in {b.get('id') for b in added_boxes}):
            out[pn[0]] = max(out.get(pn[0], 0), pn[1])
    for a in added_kinds:
        m = CUSTOM.fullmatch(a.get('key') or '')
        if m:
            out['custom'] = max(out.get('custom', 0), int(m.group(1)))
    return out


def empty_record() -> dict[str, Any]:
    """The six furniture keys with nothing in them (what live() gives for a record without edits)."""
    return {'pieceEdits': {}, 'kindEdits': {}, 'addedKinds': [], 'addedBoxes': [], 'lastAdded': {}, 'maxScenes': {}}


def compact(record: Mapping[str, Any]) -> dict[str, Any]:
    """The record without its empty members (a file and an answer carry no empty key and no null)."""
    return {k: v for k, v in record.items() if v}


def has_edits(record: Any) -> bool:
    """The record holds an edit (pieceEdits, kindEdits, addedKinds or addedBoxes not empty)."""
    rec = _mapping(record)
    return any(rec.get(k) for k in EDIT_KEYS)


def deletions_only(record: Mapping[str, Any]) -> bool:
    """A record whose only edits are deletions (BX's record): every pieceEdits entry exactly {removed: true}, no
    kindEdits, addedKinds or addedBoxes (lastAdded and maxScenes change nothing that is shown)."""
    if any(record.get(k) for k in EDIT_KEYS[1:]):
        return False
    return all(isinstance(e, Mapping) and dict(e) == {'removed': True} for e in _mapping(record.get('pieceEdits')).values())


def live(model: Mapping[str, Any], record: Any) -> dict[str, Any]:
    """The record as every reader answers and uses it (BE-7.1): read leniently (an odd entry dropped, never an error;
    and what the PUT would refuse dropped too), normalised, closed and ordered. All six keys, empty when none."""
    rd = _Reader(model, 'live').read(record)
    return _record_of(model, _Derived(model, rd), rd)


def view_of_live(model: Mapping[str, Any], record: Any) -> dict[str, list[dict[str, Any]]]:
    """The derived view of a stored record as the server's readers take it: effective(model, live(record)) with the
    saved heights."""
    rec = _mapping(record)
    return effective(model, {**live(model, rec), 'heights': _mapping(rec.get('heights'))})


def canonical(model: Mapping[str, Any], record: Mapping[str, Any], saved: Any = None, reuse: bool = False
              ) -> dict[str, Any]:
    """The PUT's furniture edits (BE-7.1): checked strictly (422 invalid_furniture_edits, details {problems: the first
    20, count}), then normalised, closed and ordered; lastAdded = the maximum of the saved counter, the one sent and
    every number in the record. An added id or custom key at or below the saved counter for its prefix that is not
    already in the saved record is refused: an id is never handed out twice. `record` holds every key to save (merge_body
    first); `saved` is what is saved now (any shape: read leniently).

    `reuse` (the review BER's decision on BE-GAPS 4 item 1, BE1's way): the record was made over the saved record as it
    is now (a PUT whose If-Match names the saved revision, or the Send reader's proposal, applied with that If-Match), so
    such an id or key can only be one the tab or the file had: a box Ctrl+Z brought back, or one a 3ds Max file brings
    back. It is taken, under its own number (no model id, never twice in the record: the reader's checks). A stale tab
    meets the 412 first, and its merge mints a new number."""
    reader = _Reader(model, 'strict')
    rd = reader.read(record)
    problems = list(reader.problems)
    before = live(model, saved) if saved is not None else live(model, {})
    old_ids = {b['id'] for b in before['addedBoxes']}
    old_kinds = {a['key'] for a in before['addedKinds']}
    counter = before['lastAdded']
    for b in rd.added_boxes:
        pn = prefix_number(b['id'])
        if not reuse and b['id'] not in old_ids and pn and pn[1] <= counter.get(pn[0], 0):
            problems.append(f'addedBoxes ({b["id"]}): the number {pn[1]} was handed out before (lastAdded {pn[0]} = '
                            f'{counter[pn[0]]}): a new box takes a new number')
    for a in rd.added_kinds:
        m = CUSTOM.fullmatch(a['key'])
        if not reuse and m and a['key'] not in old_kinds and int(m.group(1)) <= counter.get('custom', 0):
            problems.append(f'addedKinds ({a["key"]}): the number {m.group(1)} was handed out before (lastAdded custom = '
                            f'{counter["custom"]}): a new kind takes a new number')
    if problems:
        shown = problems[:MAX_PROBLEMS]
        more = f' and {len(problems) - len(shown)} more' if len(problems) > len(shown) else ''
        raise ApiError(422, 'invalid_furniture_edits', 'the furniture edits do not pass: ' + '; '.join(shown) + more,
                       {'problems': shown, 'count': len(problems)})
    return _record_of(model, _Derived(model, rd), rd, extra_counter=counter)


def merge_body(sent: Mapping[str, Any], saved: Any) -> dict[str, Any]:
    """The PUT's record to check (BE-7.1): every key sent replaces the saved one, a key left out (None) keeps it. The
    body rule: a body with pieceEdits and none of the five new keys (an older tab, whose edits keep only `removed`; or
    a tab whose edits are deletions only) sets and clears `removed` only and keeps every other field and key."""
    old = _mapping(saved)
    out = {k: old.get(k) for k in RECORD_KEYS}
    sent_new = any(sent.get(k) is not None for k in NEW_KEYS)
    pe = sent.get('pieceEdits')
    if pe is not None and not sent_new:
        merged: dict[str, Any] = {}
        old_pe = _mapping(old.get('pieceEdits'))
        for pid, e in old_pe.items():
            if isinstance(e, Mapping):
                rest = {k: v for k, v in e.items() if k != 'removed'}
                if rest:
                    merged[pid] = rest
        for pid, e in pe.items():
            if isinstance(e, Mapping) and e.get('removed') is True:
                merged[pid] = {'removed': True, **merged.get(pid, {})}
        out['pieceEdits'] = merged
    elif pe is not None:
        out['pieceEdits'] = pe
    for k in NEW_KEYS:
        if sent.get(k) is not None:
            out[k] = sent[k]
    return out


def kind_keys(model: Mapping[str, Any], record: Any) -> list[str]:
    """The derived kinds' keys (the model's, then the added ones that pass): what heights may name."""
    rd = _Reader(model, 'live').read(record)
    return [k['key'] for k in rd.kinds]


def derived_kinds(model: Mapping[str, Any], record: Any) -> list[dict[str, Any]]:
    """The derived kinds as live() reads them (model rows with their edits, then the added rows; heights as saved)."""
    return _Reader(model, 'live').read(record).kinds




# ---------------------------------------------------------------------------------------------------- the carry (BE-4)
MOVED_DRAWING_MIN = 5                 # a floor with at least this many model pieces is judged for a moved drawing
CANDIDATE_M = 1.0                     # "Apply my edit to it": the one box of the same family within 1 m
TWIN_M, TWIN_SIZE_M = 0.10, 0.05      # an added box with a drawn box of its kind this close: both stay, a note


def _stacks(model: Mapping[str, Any]) -> dict[str, list[tuple[str, float]]]:
    out: dict[str, list[tuple[str, float]]] = defaultdict(list)
    for key, stack, level in piece_edits._floors(model):
        out[stack].append((key, level))
    return out


def added_floor_map(old_model: Mapping[str, Any], new_model: Mapping[str, Any]) -> dict[str, tuple[str, str | None]]:
    """Old floor key -> (new floor key, None or the note's reason) for the added boxes (BE-4): BX's floor_map; else the
    floor at the same position in the same stack when the stack's floor count is unchanged; else the nearest level in
    the same stack; a level that moved more than 10 mm is noted ("kept: level 3.700 -> 3.900"). An old floor whose stack
    has no floor left is absent (its added boxes are not kept)."""
    paired = piece_edits.floor_map(old_model, new_model)
    old_st, new_st = _stacks(old_model), _stacks(new_model)
    out: dict[str, tuple[str, str | None]] = {}
    for stack, old_floors in old_st.items():
        new_floors = new_st.get(stack) or []
        for i, (key, level) in enumerate(old_floors):
            if key in paired:
                out[key] = (paired[key], None)
                continue
            if not new_floors:
                continue
            if len(new_floors) == len(old_floors):
                g, glevel = new_floors[i]
            else:
                g, glevel = min(new_floors, key=lambda f: (abs(f[1] - level), f[1]))
            same = abs(glevel - level) <= piece_edits.LEVEL_TOL_M + 1e-9
            out[key] = (g, None if same else piece_edits.why_kept_level(level, glevel))
    return out


class _Matcher:
    """BX's fingerprint between two models (piece_edits.carry's: the floor by stack and level, the family, the MODEL
    place's centre, size and turn; never the kind, never an edited place)."""

    def __init__(self, old_model: Mapping[str, Any], new_model: Mapping[str, Any]) -> None:
        self.floors = piece_edits.floor_map(old_model, new_model)
        self.back = {g: f for f, g in self.floors.items()}
        self.old_off, self.new_off = piece_edits._offset(old_model), piece_edits._offset(new_model)
        self.old_by: dict[tuple[Any, Any], list[Mapping[str, Any]]] = defaultdict(list)
        self.new_by: dict[tuple[Any, Any], list[Mapping[str, Any]]] = defaultdict(list)
        for p in piece_edits.pieces_of(old_model):
            self.old_by[p.get('floor'), p.get('family')].append(p)
        for q in piece_edits.pieces_of(new_model):
            self.new_by[q.get('floor'), q.get('family')].append(q)

    def new_matches(self, p: Mapping[str, Any]) -> list[Mapping[str, Any]]:
        g = self.floors.get(p.get('floor'))
        if g is None:
            return []
        return [q for q in self.new_by.get((g, p.get('family')), [])
                if piece_edits._same_place(p, self.old_off, q, self.new_off)]

    def old_matches(self, q: Mapping[str, Any]) -> list[Mapping[str, Any]]:
        f = self.back.get(q.get('floor'))
        if f is None:
            return []
        return [p for p in self.old_by.get((f, q.get('family')), [])
                if piece_edits._same_place(p, self.old_off, q, self.new_off)]

    def match(self, p: Mapping[str, Any]) -> tuple[Mapping[str, Any] | None, str | None, list[Mapping[str, Any]]]:
        """(the one new piece P carries to, or None with BX's `why`; every new piece in P's place)."""
        if p.get('floor') not in self.floors:
            return None, piece_edits.WHY_FLOOR_CHANGED, []
        found = self.new_matches(p)
        if not found:
            return None, piece_edits.WHY_NO_MATCH, found
        if len(found) > 1:
            return None, f'{len(found)} matches', found
        olds = self.old_matches(found[0])
        if len(olds) > 1:
            return None, f'matches {len(olds)} old pieces', found
        return found[0], None, found

    def moved_floors(self, old_model: Mapping[str, Any]) -> dict[str, list[float]]:
        """Per paired floor where the drawing moved (it has at least 5 model pieces and fewer than half of them match a
        new piece by fingerprint): the measured shift [dx, dy], the median offset of same-family nearest pairs (drawing
        frame, to the mm), keyed by the OLD floor key. Nothing is moved by it (BE-4: a later step's)."""
        by_floor: dict[str, list[Mapping[str, Any]]] = defaultdict(list)
        for p in piece_edits.pieces_of(old_model):
            by_floor[p.get('floor')].append(p)
        out: dict[str, list[float]] = {}
        for f, g in self.floors.items():
            olds = by_floor.get(f) or []
            if len(olds) < MOVED_DRAWING_MIN or 2 * sum(1 for p in olds if self.new_matches(p)) >= len(olds):
                continue
            dxs: list[float] = []
            dys: list[float] = []
            for p in olds:
                x, y = p['x'] + self.old_off[0], p['y'] + self.old_off[1]
                cands = self.new_by.get((g, p.get('family'))) or []
                if not cands:
                    continue
                q = min(cands, key=lambda q: ((q['x'] + self.new_off[0] - x) ** 2 + (q['y'] + self.new_off[1] - y) ** 2,
                                              q['id']))
                dxs.append(q['x'] + self.new_off[0] - x)
                dys.append(q['y'] + self.new_off[1] - y)
            out[f] = [r_mm(statistics.median(dxs)), r_mm(statistics.median(dys))] if dxs else [0.0, 0.0]
        return out


def carry(old_model: Mapping[str, Any], old_record: Any, new_model: Mapping[str, Any], from_version: int,
          old_heights: Mapping[str, Any] | None = None) -> tuple[dict[str, Any], dict[str, Any]] | None:
    """A new version's carry-over (BE-4): (the new record's parts, its carried-edits.json), or None when the old record
    holds no edit (then no record is written). The parts: the six keys (maxScenes empty: never carried) and `heights`,
    the saved heights the carried added kinds bring (the caller adds carry_heights). A record of deletions only gives
    BX's result exactly (piece_edits.carry_into).

    Step FV (M1d, FV-2.5): the old record's `modelChoices` (read as every reader takes them) carry too, into the part
    `modelChoices` (left out when none carries): `pieces` and `flips` follow their box (fv_choices.carry_choices: through
    the same matcher as pieceEdits, an added box through the added-id map; a box not carried takes its choice away),
    `families` by key, `kinds` by key when the new version has the kind (else dropped: no box shows it, no row). A record
    with choices and no edit still carries when a choice carries; a record without choices gives what it did before, byte
    for byte."""
    from . import fv_choices                                          # noqa: PLC0415 (it imports this module)

    rec = live(old_model, old_record)
    choices = fv_choices.live_choices(old_model, rec, _mapping(old_record).get('modelChoices'))
    if not has_edits(rec) and not choices:
        return None
    if deletions_only(rec):
        found = piece_edits.carry_into(old_model, rec['pieceEdits'], new_model, from_version)
        if found is None and not choices:
            return None
        edits, record = found if found is not None else ({}, None)
        last = numbers_in(new_model, [], [])
        for k, v in rec['lastAdded'].items():
            last[k] = max(last.get(k, 0), v)
        parts = {**empty_record(), 'pieceEdits': edits, 'lastAdded': dict(sorted(last.items())), 'heights': {}}
        carried = fv_choices.carry_choices(old_model, rec, choices, new_model, parts, _Matcher(old_model, new_model),
                                           {}) if choices else None
        if record is None:
            if not carried:
                return None                              # choices only, and none of them carries: as a record of nothing
            record = {'format': piece_edits.CARRIED_FORMAT, 'from': from_version, 'carried': {}, 'cascaded': [],
                      'notCarried': []}
        if carried:
            parts['modelChoices'] = carried
        return parts, record
    return _Carry(old_model, rec, new_model, from_version, _mapping(old_heights), choices).run()


class _Carry:
    """BE-4's carry of a record with more than deletions (see carry())."""

    def __init__(self, old_model: Mapping[str, Any], rec: dict[str, Any], new_model: Mapping[str, Any],
                 from_version: int, heights: Mapping[str, Any], choices: Mapping[str, Any] | None = None) -> None:
        self.old_model, self.rec, self.new_model, self.src, self.heights = old_model, rec, new_model, from_version, heights
        self.choices = choices                           # step FV: the old record's live modelChoices
        self.m = _Matcher(old_model, new_model)
        self.old_dv = _Derived(old_model, _Reader(old_model, 'live').read({**rec, 'heights': heights}))
        self.old_kinds = {k['key']: k for k in self.old_dv.kinds}
        self.model_kinds_old = {k['key']: k for k in model_kinds(old_model)}
        self.new_kinds = {k['key']: k for k in model_kinds(new_model)}
        floors = piece_edits._labels(old_model)[0]
        self.labels = (floors, {k['key']: k['label'] for k in self.old_dv.kinds})
        self.rows: list[dict[str, Any]] = []
        self.rowed: set[str] = set()                     # old ids with a row
        self.unmatched: set[int] = set()                 # rows whose box was not found (candidates are looked for)
        self.claimed: set[str] = set()                   # new ids that took a carried edit
        self.added_ids: dict[str, str] = {}              # every added box carried: old id -> new id

    def kind_ok(self, key: str) -> bool:
        """The kind exists in the new version: a model kind, an added kind (carried when a carried box uses it), or a
        built-in kind the new model lacks (it becomes an added kind)."""
        return key in self.new_kinds or key in {a['key'] for a in self.rec['addedKinds']} or key in BUILTIN

    def row(self, p: Mapping[str, Any], why: str, edit: Mapping[str, Any] | None = None, what: list[str] | None = None,
            found: list[Mapping[str, Any]] | None = None, new_id: str | None = None) -> int:
        # the box as staff knew it in the old version: its derived kind (a re-kinded box by its new kind's label)
        q = self.old_dv.pid.get(p['id'])
        if q is not None and q.get('kind') != p.get('kind'):
            p = {**p, 'kind': q['kind']}
        r = piece_edits._row(p, why, self.labels, found)
        if new_id is not None:
            r['newId'] = new_id
        if what:
            r['what'] = list(what)
            r['edit'] = json_value(edit or {})
        self.rows.append(r)
        self.rowed.add(p['id'])
        return len(self.rows) - 1

    def run(self) -> tuple[dict[str, Any], dict[str, Any]]:
        rec, dv = self.rec, self.old_dv
        old_pieces = {p['id']: p for p in piece_edits.pieces_of(self.old_model)}
        removed = dv.removed
        # tops: removed pieces that did not go only with what they stood on (a follower of a removed piece is not one)
        followers = {q['id'] for q in dv.out if q['_drawn'] and q['_place'] is None and q['id'] in removed
                     and q['on'] in removed}
        carried: dict[str, str] = {}
        pieces: dict[str, dict[str, Any]] = {}
        for pid, e in rec['pieceEdits'].items():          # the old list's order
            p = old_pieces[pid]
            other = {k: v for k, v in e.items() if k != 'removed'}
            if pid in followers and not other:
                continue                                   # went with its support: BX's dependents, below
            what = [k for k in ('kind', 'name', 'place') if k in other]
            q, why, found = self.m.match(p)
            if q is None:
                if pid in followers:                       # its deletion is its support's; its own edits did not carry
                    self.unmatched.add(self.row(p, why or '', e, what, found))
                    continue
                i = self.row(p, why or '', e if what else None, what, found)
                if what:
                    self.unmatched.add(i)
                continue
            self.claimed.add(q['id'])
            entry: dict[str, Any] = {}
            lost: list[str] = []
            if pid in removed and pid not in followers:
                entry['removed'] = True
                carried[pid] = q['id']
            if 'kind' in other:
                if self.kind_ok(other['kind']):
                    entry['kind'] = other['kind']
                else:
                    lost.append('kind')
            if 'name' in other:
                entry['name'] = other['name']
            if 'place' in other:
                pl = dict(other['place'])
                if 'floor' in pl:
                    g = self.m.floors.get(pl['floor'])
                    if g is None:
                        lost.append('place')
                    else:
                        pl['floor'] = g
                        entry['place'] = pl
                else:
                    entry['place'] = pl
            if entry:
                pieces[q['id']] = entry
            if lost:
                self.row(p, piece_edits.WHY_KIND_GONE if lost == ['kind'] else piece_edits.WHY_FLOOR_CHANGED, e, lost,
                         new_id=q['id'])
        boxes, added_map, shift = self.added_boxes()
        self.candidates()                                  # before the kinds: a kind a candidate's edit names is used
        kind_edits, added_kinds, dropped, heights = self.kinds(pieces, boxes)
        last = dict(rec['lastAdded'])
        for k, v in numbers_in(self.new_model, boxes, added_kinds).items():
            last[k] = max(last.get(k, 0), v)
        new_rec = live(self.new_model, {'pieceEdits': pieces, 'kindEdits': kind_edits, 'addedKinds': added_kinds,
                                        'addedBoxes': boxes, 'lastAdded': last})
        new_dv = _Derived(self.new_model, _Reader(self.new_model, 'live').read(new_rec))
        tops_new = set(carried.values())
        cascaded = [q['id'] for q in new_dv.out if q['_drawn'] and q['id'] in new_dv.removed and q['id'] not in tops_new]
        # BX's dependents: an old follower whose deletion the new closure did not bring back
        for pid in rec['pieceEdits']:
            if pid not in followers or pid in self.rowed:
                continue
            p = old_pieces[pid]
            if p.get('floor') not in self.m.floors:
                self.row(p, piece_edits.WHY_FLOOR_CHANGED)
                continue
            found = self.m.new_matches(p)
            if not any(q['id'] in new_dv.removed for q in found):
                self.row(p, piece_edits.WHY_ON_A_DELETED_SUPPORT, found=found)
        carried_choices: dict[str, Any] | None = None
        if self.choices:                                   # step FV (FV-2.5): after the boxes and kinds, before the sort
            from . import fv_choices                       # noqa: PLC0415 (it imports this module)

            carried_choices = fv_choices.carry_choices(self.old_model, rec, self.choices, self.new_model, new_rec, self.m,
                                                       self.added_ids)
        rank = {q['id']: i for i, q in enumerate(dv.out)}
        order = sorted(range(len(self.rows)), key=lambda i: (rank.get(self.rows[i]['id'], len(rank)), i))
        self.rows = [self.rows[i] for i in order]
        record: dict[str, Any] = {'format': piece_edits.CARRIED_FORMAT, 'from': self.src, 'carried': carried,
                                  'cascaded': cascaded, 'notCarried': self.rows}
        if added_map:
            record['added'] = added_map
        if self.added_ids:
            # every added box carried, old id -> new id (the same id included): a 3ds Max file of the old version names
            # its added boxes by the old ids, and only these are the new version's (review R1-5)
            record['addedIds'] = dict(self.added_ids)
        if dropped:
            record['kindsDropped'] = dropped
        if shift:
            record['shift'] = shift
        parts = {**new_rec, 'maxScenes': {}, 'heights': heights}
        if carried_choices:
            parts['modelChoices'] = carried_choices
        return parts, record

    # -------------------------------------------------------------------------------------------- "Apply my edit to it"
    def candidates(self) -> None:
        """A row whose box was not found, with a kind, name or place edit, gets `candidate`: the one box of the new
        version of the same family within 1 m of the old model place on the paired floor that no carried edit and no
        other row claims."""
        old_off, new_off = self.m.old_off, self.m.new_off
        old_pieces = {p['id']: p for p in piece_edits.pieces_of(self.old_model)}
        wanted: dict[int, str] = {}
        for i in sorted(self.unmatched):
            r = self.rows[i]
            if not r.get('what'):
                continue
            p = old_pieces.get(r['id'])
            g = self.m.floors.get(r['floor'])
            if p is None or g is None:
                continue
            # a box the new drawing did not move (it matches an old piece by fingerprint) is that old piece, never the
            # edited box moved: only a box the new drawing moved or added is a candidate (review R1-7)
            near = [q['id'] for q in self.m.new_by.get((g, p.get('family')), [])
                    if math.hypot(q['x'] + new_off[0] - p['x'] - old_off[0], q['y'] + new_off[1] - p['y'] - old_off[1])
                    <= CANDIDATE_M + 1e-9 and q['id'] not in self.claimed and not self.m.old_matches(q)]
            if len(near) == 1:
                wanted[i] = near[0]
        taken = list(wanted.values())
        for i, qid in wanted.items():
            if taken.count(qid) == 1:
                self.rows[i]['candidate'] = qid

    # -------------------------------------------------------------------------------------------- added boxes
    def added_boxes(self) -> tuple[list[dict[str, Any]], dict[str, str], dict[str, list[float]]]:
        """Kept (plan 2.5) on their paired floor, same drawing-frame place; the id kept unless the new model or another
        added box has it or its floor part no longer names its floor's key (then re-minted from the counter: `added`);
        a moved drawing keeps the numbers; every kept box that should be checked gets a row ("kept: ...")."""
        afloors = added_floor_map(self.old_model, self.new_model)
        shift = self.m.moved_floors(self.old_model)
        old_floor_keys = model_floors(self.old_model)
        counter = dict(self.rec['lastAdded'])
        for k, v in numbers_in(self.new_model, [], []).items():
            counter[k] = max(counter.get(k, 0), v)
        taken = {p['id'] for p in piece_edits.pieces_of(self.new_model)}
        out: list[dict[str, Any]] = []
        added_map: dict[str, str] = {}
        new_off = self.m.new_off
        new_pieces = piece_edits.pieces_of(self.new_model)
        for b in self.rec['addedBoxes']:
            fake = {'id': b['id'], 'floor': b['floor'], 'kind': b['kind'], 'family': b.get('family') or ''}
            got = afloors.get(b['floor'])
            if got is None:
                self.row(fake, piece_edits.WHY_NO_FLOOR, b, ['added'])
                continue
            if not self.kind_ok(b['kind']):
                self.row(fake, piece_edits.WHY_KIND_GONE, b, ['added'])
                continue
            g, level_note = got
            parts = added_id_parts(b['id'], old_floor_keys)
            same_name = parts is not None and afloors.get(parts[0], (None, None))[0] == parts[0]
            new_id = b['id']
            if new_id in taken or parts is None or (not same_name and b['floor'] not in shift):
                prefix = f'{g}-{b["kind"]}'
                n = max(counter.get(prefix, 0), FIRST_ADDED - 1) + 1
                while f'{prefix}-{n}' in taken:
                    n += 1
                counter[prefix] = n
                new_id = f'{prefix}-{n}'
                added_map[b['id']] = new_id
            taken.add(new_id)
            self.added_ids[b['id']] = new_id
            out.append({**b, 'id': new_id, 'floor': g})
            note = None
            if b['floor'] in shift:
                note = piece_edits.WHY_KEPT_DRAWING_MOVED
            elif level_note is not None:
                note = level_note
            else:
                twin = [q['id'] for q in new_pieces
                        if q.get('floor') == g and q.get('kind') == b['kind']
                        and math.hypot(q['x'] + new_off[0] - b['x'], q['y'] + new_off[1] - b['y']) <= TWIN_M + 1e-9
                        and abs(q['w'] - b['w']) <= TWIN_SIZE_M + 1e-9 and abs(q['d'] - b['d']) <= TWIN_SIZE_M + 1e-9]
                if twin:
                    note = piece_edits.why_kept_near(twin[0])
            if note is not None:
                self.row(fake, note, b, ['added'], new_id=new_id)
        return out, added_map, shift

    # -------------------------------------------------------------------------------------------- kinds
    def kinds(self, pieces: Mapping[str, Any], boxes: list[dict[str, Any]]
              ) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]], dict[str, int]]:
        """kindEdits by key when the new model has the kind (or it became an added kind), else dropped and listed;
        added kinds carried when a carried box uses them (a built-in one the new model now has: its label and colour
        become kindEdits; one no box uses: dropped); a built-in model kind the new model lacks, still used: an added
        kind with its old label, colour, height and base; the saved heights of the carried added kinds."""
        rec = self.rec
        used = {e['kind'] for e in pieces.values() if 'kind' in e} | {b['kind'] for b in boxes}
        # the kind a row's edit names when the row has a candidate: "Apply my edit to it" needs that kind in the new
        # version (review R1-8)
        used |= {r['edit']['kind'] for r in self.rows if r.get('candidate') and isinstance(r.get('edit'), Mapping)
                 and isinstance(r['edit'].get('kind'), str) and self.kind_ok(r['edit']['kind'])}
        kind_edits: dict[str, Any] = {}
        dropped: list[dict[str, Any]] = []
        heights: dict[str, int] = {}
        added: list[dict[str, Any]] = []
        old_added = {a['key'] for a in rec['addedKinds']}
        for key, e in rec['kindEdits'].items():
            if key in self.new_kinds:
                kind_edits[key] = dict(e)
            elif not (key in BUILTIN and key in used):
                dropped.append({'key': key, 'label': self.old_kinds[key]['label'], 'why': 'not in the new drawing'})
        for a in rec['addedKinds']:
            key = a['key']
            if key in self.new_kinds:
                nk = self.new_kinds[key]
                ke = {c: a[c] for c in ('label', 'colour') if a[c] != nk.get(c)}
                if ke:
                    kind_edits[key] = {**ke, **kind_edits.get(key, {})}
                continue
            if key not in used:
                dropped.append({'key': key, 'label': a['label'], 'why': 'unused'})
                continue
            added.append(dict(a))
            h = self.heights.get(key)
            if whole_number(h) and MIN_MM <= h <= MAX_MM and h != a['height']:
                heights[key] = h
        builtin_order = list(BUILTIN)
        for key in sorted(used - set(self.new_kinds) - old_added, key=lambda k: builtin_order.index(k)
                          if k in builtin_order else len(builtin_order)):
            if key not in BUILTIN:
                continue                                   # not reachable: kind_ok refused it
            own = self.model_kinds_old.get(key) or BUILTIN[key]
            old = self.old_kinds.get(key) or BUILTIN[key]
            row = {'key': key, 'label': old['label'], 'colour': old['colour'],
                   'height': min(MAX_MM, max(MIN_MM, int(math.floor(own['height'] + 0.5)))),
                   'base': min(MAX_BASE_MM, max(0, int(math.floor(own['base'] + 0.5)))),
                   'onTop': bool(own['onTop']), 'support': bool(own['support']), 'blocks': bool(own['blocks'])}
            added.append(row)
            h = self.heights.get(key)
            if whole_number(h) and MIN_MM <= h <= MAX_MM and h != row['height']:
                heights[key] = h
        return kind_edits, added, dropped, heights


def json_value(v: Any) -> Any:
    """A plain JSON copy (dicts, lists and values) of a record member."""
    if isinstance(v, Mapping):
        return {str(k): json_value(x) for k, x in v.items()}
    if isinstance(v, list | tuple):
        return [json_value(x) for x in v]
    return v
