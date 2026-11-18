"""The checks of BuildSettings that pydantic's types do not make (docs/upload/DESIGN.md U-13.2): floor keys unique and
^[A-Za-z0-9_]{1,32}$; levels strictly increasing; every floor's source among the sources; boxes with x0 < x1, y0 < y1;
heights 0.05 - 50 m; the naming patterns (photoName, maxPrefix, maxFileName, office); at most 5,000 layers, 20,000
set-asides and 5,000 other fixes; strings at most 500 characters; every source's units set once adopted.

putBuildSettings answers 422 invalid_settings with `details.issues` = these, and `check_file settings` prints them.
Written by step U5 (the scaffold left a stub). Beyond the list above, because each would break a later step rather than
be refused here: every number finite (a body's NaN or Infinity, which Python's JSON reader takes, could not be written
back), source sha1s unique and 40 hex, the vocabulary's patterns compile (the builder runs them), set-aside signatures
in their 12-hex form, sills below heads, furniture heights in whole-mm range, pads and sizes not negative.

Paths are JSON Pointers into the settings by their JSON (camelCase) names: /floors/1/level.

The rooms milestone (docs/rooms/DESIGN.md R-1.2, R-12.4, R-12.5; step R5): `slabs: 'closed-rooms'` with `ceilings: 'auto'`
or `stairs: 'climb'` is refused ("ceilings and climbable stairs need floor plates from the wall network"); a floor's
`ceilingHeight` is 0.5 - 20 m or null; the cap of 5,000 other fixes counts the closing, room and stair fixes too; a room
fix's name is at most 200 characters of one line of text (no control characters; null or blank: no name).

The door finder's second round (docs/doors/DESIGN.md DR-3.2.6, DR-3.5, DR-3.7, DR-6.2; step O2; the models carry the
types only): `wallsWithFurniture` names wall-role `layers` keys only, each once, at most 50; a room fix's memory `of`
has an area above 0 and at most 100,000 m2, its names exactly as the one names rule keeps them (`clean_names`, written
against fixtures/doors/room-names.cases.json: each name clean, none blank, at most 50), a finite centre and a source of
at most 64 characters; an added opening is on one of the floors, its two ends apart and 0.3 - 7.0 m wide (half a
millimetre either way: the web keeps sheet points to the millimetre), its head and sill as an opening fix's, and it
counts in the 5,000 other fixes. A units change cannot push a memory's area or an added opening's width out of range
(`scaled_issues`, checked by putBuildSettings after it rescales).
"""
from __future__ import annotations

import math
import re
from typing import Any, TypedDict

from .models_upload import AddedOpening, BuildSettings, FloorAlignPoints, FloorAreaBox, RoomFixMemory

FLOOR_KEY = re.compile(r'[A-Za-z0-9_]{1,32}')
PHOTO_NAME = re.compile(r'[A-Za-z0-9_.-]{1,64}')
MAX_PREFIX = re.compile(r'[A-Z]{2,4}')
MAX_FILE_NAME = re.compile(r'[A-Za-z0-9_.-]{1,60}\.ms')
OFFICE_ID = re.compile(r'[a-z0-9][a-z0-9-]{1,62}')
SHA1 = re.compile(r'[0-9a-f]{40}')
SIG = re.compile(r'[0-9a-f]{12}')

MAX_LAYERS = 5_000
MAX_SET_ASIDES = 20_000
MAX_OTHER_FIXES = 5_000
MAX_STRING = 500
MIN_HEIGHT, MAX_HEIGHT = 0.05, 50.0
MAX_LEVEL = 10_000.0
MAX_PAD = 100.0
MAX_ISSUES = 200
# the rooms milestone (R-12.4)
MIN_CEILING, MAX_CEILING = 0.5, 20.0
MAX_ROOM_NAME = 200
NEEDS_NETWORK = 'ceilings and climbable stairs need floor plates from the wall network'
_CONTROL = re.compile(r'[\x00-\x1f\x7f-\x9f]')
# the door finder's second round (DR-6.2)
MAX_DECLARED = 50                         # wallsWithFurniture
MAX_MEMORY_AREA = 100_000.0               # m2: 0 < RoomFix.of.area <= this
MAX_MEMORY_SOURCE = 64                    # characters of RoomFix.of.source (a sha1 is 40)
MAX_NAMES = 50                            # the names rule keeps the first 50 names
MIN_ADDED, MAX_ADDED = 0.3, 7.0           # m, an added opening's width (a to b)
ADDED_TOL = 0.0005                        # m: the web keeps sheet points to the millimetre
#: The names rule's whitespace (fixtures/doors/room-names.cases.json, step 2): Unicode White_Space without the control
#: characters, which step 1 has made spaces. Not U+FEFF or U+200B.
NAMES_WHITESPACE = (0x20, 0xA0, 0x1680, *range(0x2000, 0x200B), 0x2028, 0x2029, 0x202F, 0x205F, 0x3000)
_SPACES = re.compile('[' + ''.join(re.escape(chr(c)) for c in NAMES_WHITESPACE) + ']+')


class SettingsIssue(TypedDict):
    path: str          # JSON Pointer into the settings, e.g. /floors/1/level
    message: str       # a plain sentence


def _ptr(*parts: Any) -> str:
    return ''.join('/' + str(p).replace('~', '~0').replace('/', '~1') for p in parts)


class _Issues:
    def __init__(self) -> None:
        self.out: list[SettingsIssue] = []

    def add(self, path: str, message: str) -> None:
        if len(self.out) < MAX_ISSUES:
            self.out.append({'path': path, 'message': message})

    def height(self, value: float | None, path: str, what: str, low: float = MIN_HEIGHT, high: float = MAX_HEIGHT) -> None:
        if value is None or not math.isfinite(value):
            return                                       # null: the default; non-finite: reported by the walk
        if not low <= value <= high:
            self.add(path, f'{what} must be {low:g} - {high:g} m, not {value:g}')


def _walk(value: Any, path: str, issues: _Issues) -> None:
    """Every string at most 500 characters (object keys included), every number finite."""
    if isinstance(value, str):
        if len(value) > MAX_STRING:
            issues.add(path, f'a text of {len(value)} characters; at most {MAX_STRING} are taken')
    elif isinstance(value, float):
        if not math.isfinite(value):
            issues.add(path, 'must be a finite number')
    elif isinstance(value, dict):
        for k, v in value.items():
            if isinstance(k, str) and len(k) > MAX_STRING:
                issues.add(_ptr_join(path, k[:40] + '...'), f'a name of {len(k)} characters; at most {MAX_STRING} are taken')
            _walk(v, _ptr_join(path, k), issues)
    elif isinstance(value, list | tuple):
        for i, v in enumerate(value):
            _walk(v, _ptr_join(path, i), issues)


def _ptr_join(path: str, part: Any) -> str:
    return path + _ptr(part)


def _short(text: str, n: int = 60) -> str:
    """Drawing text (a layer or floor name) in a message: at most n characters of it."""
    return text if len(text) <= n else text[:n] + '...'


# ---------------------------------------------------------------------------------------------------- the names rule
def clean_name(name: str) -> str:
    """One name by the one names rule (docs/doors/DESIGN.md DR-3.5.6; fixtures/doors/room-names.cases.json, steps
    1 - 5): each control character a space, each run of whitespace one space, trimmed, cut to its first 200 code
    points, trimmed again. Python's len and slices count code points, as the rule does; no case change and no Unicode
    normalisation."""
    one = _SPACES.sub(' ', _CONTROL.sub(' ', name)).strip(' ')
    return one[:MAX_ROOM_NAME].rstrip(' ')


def clean_names(names: list[str]) -> list[str]:
    """A room's names by the rule (steps 1 - 6): each cleaned, the blank ones dropped, the first 50 kept in reading
    order, none merged. The rule changes nothing in names it made: `clean_names(clean_names(x)) == clean_names(x)`."""
    return [n for n in (clean_name(x) for x in names) if n][:MAX_NAMES]


def _names(names: list[str], at: str, issues: _Issues) -> None:
    """A room fix memory's names are exactly what the rule keeps (`clean_names(names) == names`): what the web writes
    passes, and anything else is refused with the reason."""
    if len(names) > MAX_NAMES:
        issues.add(at, f'{len(names)} names; at most {MAX_NAMES} are taken')
    for j, name in enumerate(names):
        if name and clean_name(name) == name:
            continue
        here = _ptr_join(at, j)
        if _CONTROL.search(name):
            issues.add(here, 'a room name is one line of plain text (no line breaks, tabs or control characters)')
        elif len(name) > MAX_ROOM_NAME:
            issues.add(here, f'a room name of {len(name)} characters; at most {MAX_ROOM_NAME} are taken')
        elif not clean_name(name):
            issues.add(here, 'a blank name: the names rule leaves it out')
        else:
            issues.add(here, 'a room name has single spaces, none at either end (the names rule)')


def _memory_area(area: float, at: str, issues: _Issues) -> None:
    if math.isfinite(area) and not 0 < area <= MAX_MEMORY_AREA:             # non-finite: reported by the walk
        shown = f'{area:,.0f}' if area > MAX_MEMORY_AREA else f'{area:g}'
        issues.add(at, f'a room fix remembers a room of {shown} m2 (more than 0 and at most {MAX_MEMORY_AREA:,.0f} m2 '
                       f'are taken)')


def _memory(of: RoomFixMemory, at: str, issues: _Issues) -> None:
    """What a room fix was made for (DR-3.5, L): area, names by the rule, source; its centre `c` is two finite numbers,
    as every number (the walk)."""
    _memory_area(of.area, at + '/area', issues)
    _names(of.names, at + '/names', issues)
    if len(of.source) > MAX_MEMORY_SOURCE:
        issues.add(at + '/source', f'a source of {len(of.source)} characters; at most {MAX_MEMORY_SOURCE} are taken')


def _added_width(op: AddedOpening, at: str, issues: _Issues) -> None:
    """An added opening's two ends are apart, and 0.3 - 7.0 m from each other (DR-3.2.6)."""
    (ax, ay), (bx, by) = op.a, op.b
    if not all(math.isfinite(v) for v in (ax, ay, bx, by)):
        return                                                               # reported by the walk
    if ax == bx and ay == by:
        issues.add(at + '/b', f'the two ends of an added {op.kind} are the same point')
        return
    width = math.hypot(bx - ax, by - ay)
    if not MIN_ADDED - ADDED_TOL <= width <= MAX_ADDED + ADDED_TOL:
        issues.add(at, f'an added {op.kind} is {width:.3f} m wide ({MIN_ADDED:g} - {MAX_ADDED:g} m are taken)')


def settings_issues(settings: BuildSettings, *, adopted: bool = True) -> list[SettingsIssue]:
    """Every issue of `settings` (empty: they can be saved). `adopted` is false for revision-0 settings, whose sources
    may still have units null (U-3.3)."""
    issues = _Issues()
    s = settings
    _walk(s.model_dump(mode='python', by_alias=True), '', issues)

    # ---- office and naming
    if s.office is not None and not OFFICE_ID.fullmatch(s.office):
        issues.add('/office', 'an office id is 2 - 63 lower-case letters, digits and hyphens, starting with a letter or '
                              'digit')
    p = s.project
    if not p.name.strip():
        issues.add('/project/name', 'the project needs a name')
    if not p.short_name.strip():
        issues.add('/project/shortName', 'the project needs a short name')
    if not PHOTO_NAME.fullmatch(p.photo_name):
        issues.add('/project/photoName', 'the photo name is 1 - 64 letters, digits, dots, hyphens and underscores')
    if not MAX_PREFIX.fullmatch(p.max_prefix):
        issues.add('/project/maxPrefix', 'the 3ds Max prefix is 2 - 4 capital letters')
    if not MAX_FILE_NAME.fullmatch(p.max_file_name):
        issues.add('/project/maxFileName', 'the 3ds Max file name is 1 - 60 letters, digits, dots, hyphens and '
                                           'underscores, then .ms')

    # ---- sources
    seen_sources: set[str] = set()
    for i, src in enumerate(s.sources):
        if not SHA1.fullmatch(src.sha1):
            issues.add(_ptr('sources', i, 'sha1'), 'a source is named by its sha1: 40 lower-case hex characters')
        elif src.sha1 in seen_sources:
            issues.add(_ptr('sources', i, 'sha1'), 'this source is listed twice')
        seen_sources.add(src.sha1)
        if not src.name.strip():
            issues.add(_ptr('sources', i, 'name'), 'a source needs its file name')
        if adopted and src.units is None:
            issues.add(_ptr('sources', i, 'units'), f'the units of {src.name} are not set')

    # ---- layers
    if len(s.layers) > MAX_LAYERS:
        issues.add('/layers', f'{len(s.layers)} layers; at most {MAX_LAYERS:,} are taken')
    for name in s.layers:
        if not name:
            issues.add(_ptr('layers', name), 'a layer name cannot be empty')

    # ---- the wall layers that also hold loose furniture (the door finder's second round, DR-3.7, question 1)
    declared = s.walls_with_furniture
    if len(declared) > MAX_DECLARED:
        issues.add('/wallsWithFurniture', f'{len(declared)} layers that also hold loose furniture; at most '
                                          f'{MAX_DECLARED} are taken')
    seen_declared: set[str] = set()
    for i, name in enumerate(declared):
        at = _ptr('wallsWithFurniture', i)
        if name in seen_declared:
            issues.add(at, f'the layer {_short(name)} is listed twice')
        elif s.layers.get(name) != 'wall':
            issues.add(at, f'the layer {_short(name)} is not a wall layer: only a wall layer can also hold loose '
                           f'furniture')
        seen_declared.add(name)

    # ---- floors
    keys: set[str] = set()
    last_level: float | None = None
    for i, f in enumerate(s.floors):
        at = _ptr('floors', i)
        if not FLOOR_KEY.fullmatch(f.key):
            issues.add(at + '/key', 'a floor key is 1 - 32 letters, digits and underscores')
        elif f.key in keys:
            issues.add(at + '/key', f'the floor key {f.key} is used twice')
        keys.add(f.key)
        if not f.name.strip():
            issues.add(at + '/name', 'the floor needs a name')
        if f.source not in seen_sources:
            issues.add(at + '/source', 'the floor\'s file is not one of the build\'s files')
        if isinstance(f.area, FloorAreaBox):
            x0, y0, x1, y1 = f.area.bbox
            if all(math.isfinite(v) for v in (x0, y0, x1, y1)) and not (x0 < x1 and y0 < y1):
                issues.add(at + '/area/bbox', 'a box runs from its lower-left corner to its upper-right: x0 < x1 and '
                                              'y0 < y1')
            if math.isfinite(f.area.pad) and not 0 <= f.area.pad <= MAX_PAD:
                issues.add(at + '/area/pad', f'the pad must be 0 - {MAX_PAD:g} m')
        if math.isfinite(f.level):
            if abs(f.level) > MAX_LEVEL:
                issues.add(at + '/level', f'a level must lie within {MAX_LEVEL:,.0f} m of the datum')
            if last_level is not None and not f.level > last_level:
                issues.add(at + '/level', 'floors are listed lowest first: each level must be above the one before')
            last_level = f.level
        issues.height(f.wall_height, at + '/wallHeight', 'a wall height')
        issues.height(f.slab_thickness, at + '/slabThickness', 'a slab thickness')
        issues.height(f.door_head, at + '/doorHead', 'a door head')
        issues.height(f.window_head, at + '/windowHead', 'a window head')
        issues.height(f.window_sill, at + '/windowSill', 'a window sill', low=0.0)
        if f.window_sill is not None and f.window_head is not None and f.window_sill >= f.window_head:
            issues.add(at + '/windowSill', 'the window sill must be below the window head')
        issues.height(f.ceiling_height, at + '/ceilingHeight', 'a ceiling height', low=MIN_CEILING, high=MAX_CEILING)
        if isinstance(f.align, FloorAlignPoints):
            for j, pair in enumerate(f.align.pairs):
                for k, point in enumerate(pair):
                    if not all(math.isfinite(v) for v in point):
                        issues.add(at + _ptr('align', 'pairs', j, k), 'a point needs two finite numbers')

    # ---- defaults
    d = s.defaults
    issues.height(d.door_head, '/defaults/doorHead', 'the door head')
    issues.height(d.window_head, '/defaults/windowHead', 'the window head')
    issues.height(d.window_sill, '/defaults/windowSill', 'the window sill', low=0.0)
    issues.height(d.railing_height, '/defaults/railingHeight', 'the railing height')
    issues.height(d.slab_thickness, '/defaults/slabThickness', 'the slab thickness')
    issues.height(d.single_line_height, '/defaults/singleLineHeight', 'the single-line height')
    if math.isfinite(d.window_sill) and math.isfinite(d.window_head) and d.window_sill >= d.window_head:
        issues.add('/defaults/windowSill', 'the window sill must be below the window head')

    # ---- furniture
    fu = s.furniture
    for kind, mm in fu.heights.items():
        if math.isfinite(mm) and not 10 <= mm <= 5000:
            issues.add(_ptr('furniture', 'heights', kind), 'a furniture height is 10 - 5,000 mm')
    for kind, mm in fu.bases.items():
        if math.isfinite(mm) and not 0 <= mm <= 5000:
            issues.add(_ptr('furniture', 'bases', kind), 'a furniture base is 0 - 5,000 mm')
    if math.isfinite(fu.min_size) and not 0 <= fu.min_size <= 10:
        issues.add('/furniture/minSize', 'the smallest piece is 0 - 10 m')
    if fu.min_depth is not None and math.isfinite(fu.min_depth) and not 0 <= fu.min_depth <= 10:
        issues.add('/furniture/minDepth', 'the smallest depth is 0 - 10 m')

    # ---- the rooms milestone's options: ceilings and climbable stairs only with the plates from the wall network
    o = s.options
    if o.slabs == 'closed-rooms':
        if o.ceilings != 'off':
            issues.add('/options/ceilings', f'{NEEDS_NETWORK}: ceilings {o.ceilings!r} needs slabs \'network\', not '
                                            f'{o.slabs!r}')
        if o.stairs != 'lines':
            issues.add('/options/stairs', f'{NEEDS_NETWORK}: stairs {o.stairs!r} needs slabs \'network\', not '
                                          f'{o.slabs!r}')

    # ---- vocabulary: the builder runs these patterns
    for key, pattern in s.vocabulary.items():
        try:
            re.compile(pattern, re.IGNORECASE)
        except re.error as exc:
            issues.add(_ptr('vocabulary', key), f'not a pattern the builder can use: {exc}')

    # ---- fixes
    fx = s.fixes
    if len(fx.set_aside) > MAX_SET_ASIDES:
        issues.add('/fixes/setAside', f'{len(fx.set_aside):,} items set aside; at most {MAX_SET_ASIDES:,} are taken: set '
                                      'aside whole blocks instead')
    else:
        for i, ref in enumerate(fx.set_aside):
            at = _ptr('fixes', 'setAside', i)
            if not ref.key:
                issues.add(at + '/key', 'an item set aside needs its key')
            if not SIG.fullmatch(ref.sig):
                issues.add(at + '/sig', 'a signature is 12 hex characters')
            if ref.rsig and not SIG.fullmatch(ref.rsig):
                issues.add(at + '/rsig', 'a relative signature is 12 hex characters or empty')
    others = (len(fx.openings) + len(fx.outline_edges) + len(fx.closings) + len(fx.rooms) + len(fx.stairs)
              + len(fx.added_openings))                                    # the door finder's second round counts these
    if others > MAX_OTHER_FIXES:
        what = 'opening, outline, closing, room and stair fixes' + (' and added openings' if fx.added_openings else '')
        issues.add('/fixes', f'{others:,} {what}; at most {MAX_OTHER_FIXES:,} are taken')
    for i, op in enumerate(fx.openings):
        at = _ptr('fixes', 'openings', i)
        issues.height(op.head, at + '/head', 'an opening head')
        issues.height(op.sill, at + '/sill', 'an opening sill', low=0.0)
        if op.head is not None and op.sill is not None and op.sill >= op.head:
            issues.add(at + '/sill', 'the sill must be below the head')
    # the door finder's second round (DR-3.2.6, question 2): a door or window added by hand
    for i, added in enumerate(fx.added_openings):
        at = _ptr('fixes', 'addedOpenings', i)
        if added.floor not in keys:
            issues.add(at + '/floor', f'the floor {_short(added.floor)} of an added {added.kind} is not one of the '
                                      f'floors')
        _added_width(added, at, issues)
        issues.height(added.head, at + '/head', 'an opening head')
        issues.height(added.sill, at + '/sill', 'an opening sill', low=0.0)
        if added.head is not None and added.sill is not None and added.sill >= added.head:
            issues.add(at + '/sill', 'the sill must be below the head')
    for i, room in enumerate(fx.rooms):
        name = room.name
        if name is not None:
            at = _ptr('fixes', 'rooms', i, 'name')
            if len(name) > MAX_ROOM_NAME:
                issues.add(at, f'a room name of {len(name)} characters; at most {MAX_ROOM_NAME} are taken')
            elif _CONTROL.search(name):
                issues.add(at, 'a room name is one line of plain text (no line breaks, tabs or control characters)')
        if room.of is not None:                                             # the door finder's second round (L)
            _memory(room.of, _ptr('fixes', 'rooms', i, 'of'), issues)
    return issues.out


def scaled_issues(settings: BuildSettings) -> list[SettingsIssue]:
    """The limits of the door finder's second round that a units change can break: a room fix memory's area and an
    added opening's width (step O2). putBuildSettings checks the settings it is given, then rescales them for a units
    change (drafts/adopt.rescale); it checks these again on the rescaled settings and refuses the change when one is
    out of range, because the save that would put the units back carries the same fix and would be refused for it."""
    issues = _Issues()
    for i, room in enumerate(settings.fixes.rooms):
        if room.of is not None:
            _memory_area(room.of.area, _ptr('fixes', 'rooms', i, 'of', 'area'), issues)
    for i, added in enumerate(settings.fixes.added_openings):
        _added_width(added, _ptr('fixes', 'addedOpenings', i), issues)
    return issues.out
