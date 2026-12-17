"""The record's `looks`, `views`, `finishes`, `light` and `lightKindEdits`: checked, saved, answered and carried (step FV,
docs/fv/FV-DESIGN.md FV-4 "Wall looks", FV-5 "Saved views", FV-3.4 "The record", FV-3.6 "Light" and FV-3.7 "Light fittings";
work orders M2a, 11 Dec 2026, M3b and M6a, 14 Dec 2026). Pure functions over plain dicts (a BuiltModel and the members'
JSON), no I/O, in the pattern of fv_choices (M1d): a strict check for the PUT, a lenient reader for everything else, and
the carry. They agree with the contract's `Looks`, `LookGroup`, `SavedView`, `Finishes`, `RoomFinish`, `FaceFinish`,
`LightSetting` and `LightKindEdit` (packages/viewer/src/contracts.ts).

`looks` = {<group>: '#rrggbb'}, the groups in this order: walls, glass, columns, lintels, slabs, railings, stairs. A colour is
what furniture_edits.colour_ok accepts: lower case, never the selection colour #ff2bd6. A group left out keeps the drawing's
own colour; `{}` is none.

`views` = a list in tour order, at most 50 (MAX_VIEWS), each a plain dict with the contract's JSON names:

    id        'v' + a whole number from 1 to 999,999,999 (no leading zero); unique in the list
    name      text, trimmed, 1 - 60 characters, no control character (furniture_edits.good_text: BE's rule); stored trimmed
    mode      'orbit' | 'walk' | 'ghost'
    floor     a floor key of the version's model
    floors    'all' or a floor key of the model
    at        [x, y, z] finite; |x| and |y| at most 10,000,000, z from -1000 to 1000
    yaw       finite, 0 <= yaw < 360 (degrees)            pitch   finite, -90 to 90 (degrees)
    target?   [x, y, z], as `at` (the Orbit point)        lens    12 to 85 (mm)
    eye?      0.8 to 2.2 (m)                              straight?   exactly true

Nothing is rounded or normalised (the viewer rounds what it sends): what passes is stored as it was sent, its members in
the order above. An optional member that is absent stays absent, and a null one is read as absent (never saved as null).

`finishes` (M3b) = {on: true, rooms?: [...], faces?: [...]}, at most 500 rooms and 1,000 faces, `rooms` and `faces` left out
when empty; an `on` that is not exactly true is no finishes (it cannot be `{}`: absent is off):

    room      floor   a floor key of the version (strict); a floor key's form (lenient: no model is read)
              at      [x, y] finite, |x| and |y| at most 10,000,000 (a point inside the room, drawing frame)
              floorFinish?, wallFinish?, ceilingFinish?   a key of the library's materials NOW (strict); the key's form
                      (lenient: a finish deleted since is kept, FV-3.4 rule M10 shows the name rule's); at least one present
    face      floor, at   as a room's; n   [x, y] finite, its length 0.9 - 1.1; finish   as a room's finish

    light (M3b) = {mode: 'day' | 'night', north: 0 <= north < 360, hour: 6 - 18 in whole quarters, shadows?: exactly true}

    canonical_looks(looks)           the PUT: strict. Every problem is collected; any problem is 422 invalid_furniture_edits
                                     with details {problems: the first 20, count}, the code and shape of fv_choices' and
                                     furniture_edits.canonical's. Returns the groups in order ({} = none)
    canonical_views(model, views)    the same for the list ([] = none); a sentence names the view: `views[3] (v4).floor: ...`
                                     (the position counts from 0)
    canonical_finishes(model, finishes, material_keys, kept_keys)   the same for the finishes against the version's floors and
                                     the library's finish keys (FVR, R1-3: and `kept_keys`, the keys the version's SAVED finishes
                                     already name, so a finish deleted from the library since does not block the save);
                                     `finishes.rooms[3].floor: ...` (0-based). None in, None out (the PUT's explicit null
                                     removes the member); the entries kept in the order sent, repeats allowed (rule M8)
    finish_keys_of(raw)              the finish keys a saved finishes member names, as every reader takes it (live_finishes)
    canonical_light(light)           the same for the light; None in, None out
    canonical_light_kind_edits(model, edits)   the same for the light fittings' kind edits (M6a, below); None in, None out
    live_looks(raw)                  every reader (the answer, the 412's details, the carry): lenient. Anything that is not a
                                     group, or whose colour does not pass, is dropped, never an error; canonical order
    live_views(model, raw)           lenient: not a list gives []; an entry failing any rule is dropped; a repeated id keeps
                                     the first; at most the first 50 that pass are kept
    live_finishes(raw)               lenient: not an object, an `on` that is not true or a member the contract lacks gives None;
                                     an entry failing its shape is dropped; the first 500 rooms and 1,000 faces that pass are kept
    live_light(raw)                  lenient: None unless every rule above holds
    live_light_kind_edits(raw, keys) lenient: the good members of each entry, an entry left empty (or of a key not in `keys`) dropped
    carry_scene(...)                 a new version's carry-over (FV-4 "carried as is", FV-5 "floors through floor_map",
                                     FV-3.4 finishes and light "kept as they are", FV-3.7 kind edits by kind key)

`lightKindEdits` (M6a; docs/contract-issues/FV5.md part 2, decision 5) = {<kind key>: {label?, colour?, z?, model?}}, the edits
staff make to the light fittings' kinds (packages/viewer/src/scene/fittings.ts; the viewer's `lightKindEditOf` and
`lightKindEditsOf` are the reference of the lenient reader, member by member):

    label     text, trimmed, 1 - 40 characters (UTF-16 units, as the viewer counts), no control character /[\x00-\x1f\x7f-\x9f]/
    colour    lower-case #rrggbb, never the selection colour #ff2bd6
    z         a finite number from 0 to 5000 (mm), not a bool: below the ceiling, or above the floor for a wall light
    model     'm' and 12 lower-case hex digits (a library model's key; checked for its form only, nothing draws it yet)

An entry with no member is dropped (an empty entry is not a problem). Strict (the PUT): a key that is not one of the version
model's `lightKinds` keys is refused (a model with no `lightKinds` refuses every key), so is an entry that is not an object, a
member the contract lacks and a member that fails its rule; a null member is read as absent; the entries are saved in the
order of the model's `lightKinds`, the members in the order above. Lenient: whatever is not good is dropped, with `keys` (the
model's) an entry of another key too; the input's order.

Both readers and the strict checks share each rule (one function per object): the lenient one drops what the strict one refuses,
the library's keys excepted. An object with a member the contract lacks is refused (strict) or not read (lenient), as a view.
"""
from __future__ import annotations

import math
import re
from collections.abc import Collection, Mapping
from typing import Any

from . import furniture_edits
from .errors import ApiError

LOOK_GROUPS = ('walls', 'glass', 'columns', 'lintels', 'slabs', 'railings', 'stairs')
MAX_VIEWS = 50
MAX_PROBLEMS = furniture_edits.MAX_PROBLEMS
NAME_MAX = furniture_edits.NAME_MAX                   # 60
MODES = ('orbit', 'walk', 'ghost')
VIEW_ID = re.compile(r'v[1-9][0-9]{0,8}')
XY_MAX, Z_MAX = 10_000_000, 1000
YAW_MAX = 360
PITCH_MAX = 90
LENS_MIN, LENS_MAX = 12, 85
EYE_MIN, EYE_MAX = 0.8, 2.2
SHOWN_ID = 20                                          # an id named in a sentence is cut to this many characters
#: a view's members in the contract's order (the order they are saved and answered in)
VIEW_MEMBERS = ('id', 'name', 'mode', 'floor', 'floors', 'at', 'yaw', 'pitch', 'target', 'lens', 'eye', 'straight')
_OPTIONAL = ('target', 'eye', 'straight')
# finishes and light (M3b)
MAX_ROOMS, MAX_FACES = 500, 1000
FINISH_SLOTS = ('floorFinish', 'wallFinish', 'ceilingFinish')
FINISHES_MEMBERS = ('on', 'rooms', 'faces')
ROOM_MEMBERS = ('floor', 'at', *FINISH_SLOTS)
FACE_MEMBERS = ('floor', 'at', 'n', 'finish')
N_LENGTH_MIN, N_LENGTH_MAX = 0.9, 1.1
MATERIAL_KEY = re.compile(r'[a-z0-9][a-z0-9-]{0,39}')       # the form of a library finish's key (routes/library.py MaterialKey)
LIGHT_MODES = ('day', 'night')
LIGHT_MEMBERS = ('mode', 'north', 'hour', 'shadows')
NORTH_MAX = 360
HOUR_MIN, HOUR_MAX = 6, 18
# light fittings' kind edits (M6a)
LIGHT_KIND_MEMBERS = ('label', 'colour', 'z', 'model')
LIGHT_LABEL_MAX, LIGHT_Z_MAX = 40, 5000
LIGHT_MODEL_KEY = re.compile(r'm[0-9a-f]{12}')              # a library model's key (the viewer's MODEL_KEY)
_CONTROL = re.compile(r'[\x00-\x1f\x7f-\x9f]')
#: What JavaScript's String.prototype.trim takes off (WhiteSpace and LineTerminator): not Python's str.strip() set, which
#: also takes \x1c-\x1f and \x85 (control characters the label rule refuses) and leaves \ufeff.
_JS_SPACE = ('\t\n\v\f\r \xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029'
             '\u202f\u205f\u3000\ufeff')


def _refuse(what: str, problems: list[str]) -> ApiError:
    shown = problems[:MAX_PROBLEMS]
    more = f' and {len(problems) - len(shown)} more' if len(problems) > len(shown) else ''
    return ApiError(422, 'invalid_furniture_edits', f'the {what} do not pass: ' + '; '.join(shown) + more,
                    {'problems': shown, 'count': len(problems)})


def _shown(v: Any) -> str:
    text = v if isinstance(v, str) else repr(v)
    text = text.encode('utf-8', 'replace').decode('utf-8')           # a lone surrogate (a JSON "\\ud800") cannot be answered
    text = re.sub(r'[\x00-\x1f\x7f-\x9f]', '?', text)
    return text if len(text) <= SHOWN_ID else text[:SHOWN_ID] + '...'


# ---------------------------------------------------------------------------------------------------- looks
def canonical_looks(looks: Any) -> dict[str, str]:
    """The PUT's looks, checked strictly (422 invalid_furniture_edits, details {problems: the first 20, count}): the
    groups of the seven only, each a colour as furniture_edits.colour_ok takes it. Returned with the groups in order;
    `{}` when none is sent (the caller saves nothing: the member is removed)."""
    if looks is None:
        return {}
    if not isinstance(looks, Mapping):
        raise _refuse('looks', ['looks: not an object'])
    problems = [f'looks ({_shown(name)}): not a group of structure ({", ".join(LOOK_GROUPS)})'
                for name in sorted((k for k in looks if k not in LOOK_GROUPS), key=str)]
    out: dict[str, str] = {}
    for group in LOOK_GROUPS:
        if group not in looks or looks[group] is None:
            continue
        if furniture_edits.colour_ok(looks[group]):
            out[group] = looks[group]
        else:
            problems.append(f'looks.{group}: not a colour #rrggbb in lower case (or the selection colour '
                            f'{furniture_edits.MAGENTA})')
    if problems:
        raise _refuse('looks', problems)
    return out


def live_looks(raw: Any) -> dict[str, str]:
    """The saved looks as every reader takes them: a member that is not an object gives {}; a key that is not one of the
    seven groups, or a value that is not a colour, is dropped; the groups in order."""
    if not isinstance(raw, Mapping):
        return {}
    return {g: raw[g] for g in LOOK_GROUPS if g in raw and furniture_edits.colour_ok(raw[g])}


# ---------------------------------------------------------------------------------------------------- views
def _in(v: Any, low: float, high: float, *, below: bool = False) -> bool:
    """A finite number from `low` to `high` (`high` excluded with below=True)."""
    return furniture_edits.finite(v) and low <= v and (v < high if below else v <= high)


def _point_ok(v: Any) -> bool:
    return (isinstance(v, list | tuple) and len(v) == 3 and _in(v[0], -XY_MAX, XY_MAX) and _in(v[1], -XY_MAX, XY_MAX)
            and _in(v[2], -Z_MAX, Z_MAX))


def _view(entry: Any, floors: set[str], where: str) -> tuple[dict[str, Any] | None, list[str]]:
    """One view checked against the rules: (the view as it is saved, []) or (None, its problems, each starting with
    `where`). Members the contract does not have are a problem, a null optional member is read as absent."""
    if not isinstance(entry, Mapping):
        return None, [f'{where}: not an object']
    problems: list[str] = []

    def fault(member: str, why: str) -> None:
        problems.append(f'{where}.{member}: {why}')

    for key in sorted((k for k in entry if k not in VIEW_MEMBERS), key=str):
        problems.append(f'{where} ({_shown(key)}): not a member of a view')
    out: dict[str, Any] = {}
    vid = entry.get('id')
    if not (isinstance(vid, str) and VIEW_ID.fullmatch(vid)):
        fault('id', "not 'v' and a whole number (v1, v2, ...)")
    else:
        out['id'] = vid
    name = furniture_edits.good_text(entry.get('name'), NAME_MAX)
    if name is None:
        fault('name', f'not a text of 1 - {NAME_MAX} characters without a control character')
    else:
        out['name'] = name
    mode = entry.get('mode')
    if not (isinstance(mode, str) and mode in MODES):
        fault('mode', f'not one of {", ".join(MODES)}')
    else:
        out['mode'] = mode
    floor = entry.get('floor')
    if not (isinstance(floor, str) and floor in floors):
        fault('floor', 'not a floor of this version')
    else:
        out['floor'] = floor
    on = entry.get('floors')
    if not (isinstance(on, str) and (on == 'all' or on in floors)):
        fault('floors', "not 'all' or a floor of this version")
    else:
        out['floors'] = on
    for member in ('at', 'target'):
        value = entry.get(member)
        if value is None and member in _OPTIONAL:
            continue
        if not _point_ok(value):
            fault(member, f'not three finite numbers (x and y within {XY_MAX:,}, z within {Z_MAX:,})')
        else:
            out[member] = list(value)
    for member, low, high, upper_open, why in (
            ('yaw', 0, YAW_MAX, True, 'not a number from 0 up to 360 degrees'),
            ('pitch', -PITCH_MAX, PITCH_MAX, False, 'not a number from -90 to 90 degrees'),
            ('lens', LENS_MIN, LENS_MAX, False, f'not a number from {LENS_MIN} to {LENS_MAX} mm'),
            ('eye', EYE_MIN, EYE_MAX, False, f'not a number from {EYE_MIN} to {EYE_MAX} m')):
        value = entry.get(member)
        if value is None and member in _OPTIONAL:
            continue
        if not _in(value, low, high, below=upper_open):
            fault(member, why)
        else:
            out[member] = value
    straight = entry.get('straight')
    if straight is not None:
        if straight is not True:
            fault('straight', 'the value must be true (or left out)')
        else:
            out['straight'] = True
    if problems:
        return None, problems
    return {m: out[m] for m in VIEW_MEMBERS if m in out}, []


def canonical_views(model: Mapping[str, Any], views: Any) -> list[dict[str, Any]]:
    """The PUT's views, checked strictly against the version's model (422 invalid_furniture_edits, details {problems: the
    first 20, count}): at most 50, every view passing the rules in the module's docstring, ids unique; the tour order as
    sent, names trimmed. `[]` when none is sent (the caller saves nothing: the member is removed)."""
    if views is None:
        return []
    if not isinstance(views, list | tuple):
        raise _refuse('views', ['views: not a list'])
    floors = set(furniture_edits.model_floors(model))
    problems: list[str] = []
    if len(views) > MAX_VIEWS:
        problems.append(f'views: more than {MAX_VIEWS} views ({len(views)})')
    out: list[dict[str, Any]] = []
    first_at: dict[str, int] = {}
    for i, entry in enumerate(views):
        vid = entry.get('id') if isinstance(entry, Mapping) else None
        where = f'views[{i}] ({_shown(vid)})' if isinstance(vid, str) else f'views[{i}]'
        view, found = _view(entry, floors, where)
        problems.extend(found)
        if view is None:
            continue
        if view['id'] in first_at:
            problems.append(f'{where}.id: not unique (views[{first_at[view["id"]]}] has it)')
            continue
        first_at[view['id']] = i
        out.append(view)
    if problems:
        raise _refuse('views', problems)
    return out


def live_views(model: Mapping[str, Any], raw: Any) -> list[dict[str, Any]]:
    """The saved views as every reader takes them: not a list gives []; a view failing any rule is dropped; a repeated id
    keeps the first; the first 50 that pass are kept, in the saved order."""
    if not isinstance(raw, list):
        return []
    floors = set(furniture_edits.model_floors(model))
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in raw:
        view, _ = _view(entry, floors, '')
        if view is None or view['id'] in seen:
            continue
        seen.add(view['id'])
        out.append(view)
        if len(out) == MAX_VIEWS:
            break
    return out


# ---------------------------------------------------------------------------------------------------- finishes
def _pair_ok(v: Any) -> bool:
    """[x, y]: two finite numbers, |x| and |y| at most 10,000,000."""
    return isinstance(v, list | tuple) and len(v) == 2 and _in(v[0], -XY_MAX, XY_MAX) and _in(v[1], -XY_MAX, XY_MAX)


def _normal_ok(v: Any) -> bool:
    """[x, y]: two finite numbers whose length is 0.9 - 1.1 (a face's inward normal, to 0.001)."""
    return (isinstance(v, list | tuple) and len(v) == 2 and furniture_edits.finite(v[0]) and furniture_edits.finite(v[1])
            and N_LENGTH_MIN <= math.hypot(v[0], v[1]) <= N_LENGTH_MAX)


def _finish_ok(v: Any, keys: Collection[str] | None) -> bool:
    """A finish key: one of the library's `keys` (strict), or only of a key's form (lenient: `keys` None)."""
    if not isinstance(v, str):
        return False
    return v in keys if keys is not None else bool(MATERIAL_KEY.fullmatch(v))


def _entry(entry: Any, members: tuple[str, ...], what: str, floors: Collection[str] | None, keys: Collection[str] | None,
           where: str) -> tuple[dict[str, Any] | None, list[str]]:
    """One room or face entry (`members` tells which) checked: (the entry as saved, []) or (None, its problems, each
    starting with `where`). `floors` and `keys` None read leniently (a floor key's form, a finish key's form). A member the
    contract lacks is a problem; a null optional member is read as absent."""
    if not isinstance(entry, Mapping):
        return None, [f'{where}: not an object']
    problems: list[str] = []
    for key in sorted((k for k in entry if k not in members), key=str):
        problems.append(f'{where} ({_shown(key)}): not a member of a {what} entry')
    out: dict[str, Any] = {}
    floor = entry.get('floor')
    floor_ok = isinstance(floor, str) and (floor in floors if floors is not None
                                           else bool(furniture_edits.FLOOR_KEY.fullmatch(floor)))
    if not floor_ok:
        problems.append(f'{where}.floor: not a floor of this version')
    else:
        out['floor'] = floor
    if not _pair_ok(entry.get('at')):
        problems.append(f'{where}.at: not two finite numbers (x and y within {XY_MAX:,})')
    else:
        out['at'] = list(entry['at'])
    if what == 'face':
        if not _normal_ok(entry.get('n')):
            problems.append(f'{where}.n: not two numbers with a length from {N_LENGTH_MIN} to {N_LENGTH_MAX}')
        else:
            out['n'] = list(entry['n'])
        if not _finish_ok(entry.get('finish'), keys):
            problems.append(f'{where}.finish: not a finish of the library')
        else:
            out['finish'] = entry['finish']
    else:
        named = [slot for slot in FINISH_SLOTS if entry.get(slot) is not None]
        if not named:
            problems.append(f'{where}: names no finish: leave the entry out')
        for slot in named:
            if not _finish_ok(entry[slot], keys):
                problems.append(f'{where}.{slot}: not a finish of the library')
            else:
                out[slot] = entry[slot]
    if problems:
        return None, problems
    return {m: out[m] for m in members if m in out}, []


def _entries(raw: Any, members: tuple[str, ...], what: str, limit: int, label: str, floors: Collection[str] | None,
             keys: Collection[str] | None, problems: list[str] | None) -> list[dict[str, Any]]:
    """The valid entries of one list, in the order they stand. With `problems` (strict) every fault is collected, a list
    that is not a list or is over `limit` too; without it (lenient) an entry failing a rule is dropped and the first `limit`
    that pass are kept."""
    if raw is None:
        return []
    if not isinstance(raw, list | tuple):
        if problems is not None:
            problems.append(f'finishes.{label}: not a list')
        return []
    if problems is not None and len(raw) > limit:
        problems.append(f'finishes.{label}: more than {limit:,} {label} ({len(raw):,})')
    out: list[dict[str, Any]] = []
    for i, entry in enumerate(raw):
        found, why = _entry(entry, members, what, floors, keys, f'finishes.{label}[{i}]')
        if problems is not None:
            problems.extend(why)
        if found is not None:
            out.append(found)
            if problems is None and len(out) == limit:
                break
    return out


def finish_keys_of(raw: Any) -> set[str]:
    """The finish keys a SAVED finishes member names (rooms' floor, wall and ceiling finishes, faces' finishes), as every
    reader takes the member (live_finishes: an odd member or entry is passed over, a key of a deleted finish stays). The PUT
    keeps these beside the library's keys (FVR, R1-3)."""
    live = live_finishes(raw)
    if live is None:
        return set()
    keys = {room[slot] for room in live.get('rooms', ()) for slot in FINISH_SLOTS if slot in room}
    keys.update(face['finish'] for face in live.get('faces', ()))
    return keys


def canonical_finishes(model: Mapping[str, Any], finishes: Any, material_keys: Collection[str],
                       kept_keys: Collection[str] = ()) -> dict[str, Any] | None:
    """The PUT's finishes, checked strictly (422 invalid_furniture_edits, details {problems: the first 20, count}): `on`
    exactly true; at most 500 rooms and 1,000 faces; each room on a floor of the version's `model`, its `at` two finite
    numbers within 10,000,000, at least one finish and each finish one of `material_keys` (the library's finishes now) or of
    `kept_keys` (FVR, R1-3: the keys the version's saved finishes already name, which the record keeps when the finish is
    deleted from the library: GAPS 4.4, 4.9; a NEW unknown key is still refused);
    each face's `floor`, `at`, `n` (length 0.9 - 1.1) and `finish` the same way. Stored as sent in the contract's order,
    rooms and faces in the order sent (a room may be named twice: the later wins when shown, rule M8), `rooms` and `faces`
    left out when empty. None in is None out: the caller removes the member (an explicit null in the body)."""
    if finishes is None:
        return None
    if not isinstance(finishes, Mapping):
        raise _refuse('finishes', ['finishes: not an object'])
    problems = [f'finishes ({_shown(key)}): not a member of finishes' for key in
                sorted((k for k in finishes if k not in FINISHES_MEMBERS), key=str)]
    if finishes.get('on') is not True:
        problems.append('finishes.on: the value must be true')
    floors = set(furniture_edits.model_floors(model))
    keys = {*material_keys, *kept_keys}
    rooms = _entries(finishes.get('rooms'), ROOM_MEMBERS, 'room', MAX_ROOMS, 'rooms', floors, keys, problems)
    faces = _entries(finishes.get('faces'), FACE_MEMBERS, 'face', MAX_FACES, 'faces', floors, keys, problems)
    if problems:
        raise _refuse('finishes', problems)
    out: dict[str, Any] = {'on': True}
    if rooms:
        out['rooms'] = rooms
    if faces:
        out['faces'] = faces
    return out


def live_finishes(raw: Any) -> dict[str, Any] | None:
    """The saved finishes as every reader takes them: not an object, an `on` that is not exactly true or a member the
    contract lacks gives None; a `rooms` or `faces` that is not a list is none; an entry failing its shape is dropped (a floor
    key of the right form, `at` and `n` in range, at least one finish of a key's form: NOT the library check, so a finish
    deleted since is kept and shown by the name rule, rule M10); the first 500 rooms and 1,000 faces that pass are kept.
    {'on': True} alone is finishes on with no choice of its own."""
    if not isinstance(raw, Mapping) or raw.get('on') is not True or any(k not in FINISHES_MEMBERS for k in raw):
        return None
    out: dict[str, Any] = {'on': True}
    rooms = _entries(raw.get('rooms'), ROOM_MEMBERS, 'room', MAX_ROOMS, 'rooms', None, None, None)
    faces = _entries(raw.get('faces'), FACE_MEMBERS, 'face', MAX_FACES, 'faces', None, None, None)
    if rooms:
        out['rooms'] = rooms
    if faces:
        out['faces'] = faces
    return out


# ---------------------------------------------------------------------------------------------------- light
def _light(raw: Any) -> tuple[dict[str, Any] | None, list[str]]:
    """The light checked: (the light as saved, []) or (None, its problems, each starting with `light`)."""
    if not isinstance(raw, Mapping):
        return None, ['light: not an object']
    problems = [f'light ({_shown(key)}): not a member of the light' for key in
                sorted((k for k in raw if k not in LIGHT_MEMBERS), key=str)]
    out: dict[str, Any] = {}
    mode = raw.get('mode')
    if not (isinstance(mode, str) and mode in LIGHT_MODES):
        problems.append(f'light.mode: not one of {", ".join(LIGHT_MODES)}')
    else:
        out['mode'] = mode
    north = raw.get('north')
    if not _in(north, 0, NORTH_MAX, below=True):
        problems.append(f'light.north: not a number from 0 up to {NORTH_MAX} degrees')
    else:
        out['north'] = north
    hour = raw.get('hour')
    if not (_in(hour, HOUR_MIN, HOUR_MAX) and float(hour * 4).is_integer()):
        problems.append(f'light.hour: not a number from {HOUR_MIN} to {HOUR_MAX} in whole quarters of an hour')
    else:
        out['hour'] = hour
    shadows = raw.get('shadows')
    if shadows is not None:
        if shadows is not True:
            problems.append('light.shadows: the value must be true (or left out)')
        else:
            out['shadows'] = True
    if problems:
        return None, problems
    return {m: out[m] for m in LIGHT_MEMBERS if m in out}, []


def canonical_light(light: Any) -> dict[str, Any] | None:
    """The PUT's light, checked strictly (422 invalid_furniture_edits, details {problems: the first 20, count}): mode day or
    night, north finite and from 0 up to 360, hour from 6 to 18 in whole quarters, shadows exactly true or left out. Stored as
    sent in the contract's order. None in is None out: the caller removes the member (an explicit null: back to "as built")."""
    if light is None:
        return None
    saved, problems = _light(light)
    if saved is None:
        raise _refuse('light values', problems)
    return saved


def live_light(raw: Any) -> dict[str, Any] | None:
    """The saved light as every reader takes it: None unless every rule of canonical_light holds."""
    return _light(raw)[0]


# ---------------------------------------------------------------------------------------------------- light fittings' kinds
def light_kind_keys(model: Mapping[str, Any] | None) -> list[str]:
    """The keys of the model's `lightKinds`, in the model's order ([] when it has none: a model without fittings)."""
    if not isinstance(model, Mapping):
        return []
    return [k['key'] for k in model.get('lightKinds') or [] if isinstance(k, Mapping) and isinstance(k.get('key'), str)]


def _lone_surrogate(text: str) -> bool:
    try:
        text.encode('utf-8')
    except UnicodeEncodeError:
        return True
    return False


def _utf16_length(text: str) -> int:
    """The length JavaScript's `.length` gives (UTF-16 code units; a lone surrogate counts as one)."""
    return len(text.encode('utf-16-le', 'surrogatepass')) // 2


def _light_label(v: Any) -> str | None:
    """A kind's label as kept: trimmed (as JavaScript does), 1 - 40 characters, no control character; None otherwise. One
    place differs from the viewer's lightLabel on purpose: a lone surrogate (a JSON "\\ud800") is no text, because the file
    and the answer are UTF-8 and cannot hold it (it would be a 500, as a view's name with one is); the viewer keeps it."""
    if not isinstance(v, str) or _lone_surrogate(v):
        return None
    t = v.strip(_JS_SPACE)
    return t if 1 <= _utf16_length(t) <= LIGHT_LABEL_MAX and not _CONTROL.search(t) else None


def _light_z_ok(v: Any) -> bool:
    """A finite number from 0 to 5000 (not a bool); a whole number too large for a float is simply out of range."""
    if isinstance(v, bool) or not isinstance(v, int | float):
        return False
    return 0 <= v <= LIGHT_Z_MAX if isinstance(v, int) else math.isfinite(v) and 0 <= v <= LIGHT_Z_MAX


def _light_kind_edit(entry: Mapping[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    """The good members of one kind's edit, in the contract's order, and the faults by member (a null member is absent)."""
    out: dict[str, Any] = {}
    faults: dict[str, str] = {}
    for member in LIGHT_KIND_MEMBERS:
        v = entry.get(member)
        if v is None:
            continue
        if member == 'label':
            label = _light_label(v)
            if label is None:
                faults[member] = f'not a text of 1 - {LIGHT_LABEL_MAX} characters without a control character'
            else:
                out[member] = label
        elif member == 'colour':
            if furniture_edits.colour_ok(v):
                out[member] = v
            else:
                faults[member] = f'not a colour #rrggbb in lower case (or the selection colour {furniture_edits.MAGENTA})'
        elif member == 'z':
            if _light_z_ok(v):
                out[member] = v
            else:
                faults[member] = f'not a number from 0 to {LIGHT_Z_MAX:,} (mm)'
        elif isinstance(v, str) and LIGHT_MODEL_KEY.fullmatch(v):
            out[member] = v
        else:
            faults[member] = "not a library model's key ('m' and 12 lower-case hex digits)"
    return out, faults


def canonical_light_kind_edits(model: Mapping[str, Any], edits: Any) -> dict[str, dict[str, Any]] | None:
    """The PUT's light-fitting kind edits, checked strictly (422 invalid_furniture_edits, details {problems: the first 20,
    count}): an object of kind key -> entry; each key one of the `model`'s `lightKinds` keys (a model without fittings refuses
    every key); each entry an object whose members are label, colour, z and model only, each good as the module text says. An
    entry left with no member is dropped (not a problem). Saved in the order of the model's kinds, the members in the
    contract's order, as sent otherwise (the label trimmed). `{}` when every entry is empty (the caller saves nothing: the
    member is removed); None in is None out (an explicit null in the body removes the member)."""
    if edits is None:
        return None
    if not isinstance(edits, Mapping):
        raise _refuse('light kind edits', ['lightKindEdits: not an object'])
    known = light_kind_keys(model)
    problems: list[str] = []
    kept: dict[str, dict[str, Any]] = {}
    for key in sorted(edits, key=str):
        where = f'lightKindEdits.{_shown(key)}'
        if key not in known:
            problems.append(f'lightKindEdits ({_shown(key)}): not a kind of light fitting of this version')
            continue
        entry = edits[key]
        if not isinstance(entry, Mapping):
            problems.append(f'{where}: not an object')
            continue
        problems.extend(f'{where} ({_shown(m)}): not a member of a light kind edit'
                        for m in sorted((m for m in entry if m not in LIGHT_KIND_MEMBERS), key=str))
        good, faults = _light_kind_edit(entry)
        problems.extend(f'{where}.{member}: {why}' for member, why in faults.items())
        if good:
            kept[key] = good
    if problems:
        raise _refuse('light kind edits', problems)
    return {k: kept[k] for k in known if k in kept}


def live_light_kind_edits(raw: Any, keys: Collection[str] | None = None) -> dict[str, dict[str, Any]]:
    """The saved light kind edits as every reader takes them (the viewer's lightKindEditsOf): not an object gives {}; an
    entry that is not an object is dropped; a member that is not good (or that the contract lacks) is dropped; an entry left
    with no member is dropped; with `keys` (the model's lightKinds keys) so is an entry of another key. The input's order."""
    if not isinstance(raw, Mapping):
        return {}
    out: dict[str, dict[str, Any]] = {}
    for key, entry in raw.items():
        if (keys is not None and key not in keys) or not isinstance(entry, Mapping):
            continue
        good, _ = _light_kind_edit(entry)
        if good:
            out[key] = good
    return out


# ---------------------------------------------------------------------------------------------------- the carry
def scene_floor_map(old_model: Mapping[str, Any], new_model: Mapping[str, Any]) -> dict[str, str]:
    """Old floor key -> new floor key for the finish entries and saved views a new version carries: the pairing of the added
    boxes (furniture_edits.added_floor_map; FVR, R1-2), without its level note. A floor with no floor of its stack left is
    absent."""
    return {old: new for old, (new, _note) in furniture_edits.added_floor_map(old_model, new_model).items()}


def carry_scene(old_model: Mapping[str, Any] | None, saved_looks: Any, saved_views: Any,
                new_model: Mapping[str, Any], *, saved_finishes: Any = None, saved_light: Any = None,
                saved_light_kind_edits: Any = None) -> dict[str, Any]:
    """The old version's looks, finishes, light, light kind edits and views carried into `new_model` (FV-4: looks as they
    are; FV-3.4: finishes and light as they are; FV-3.7: kind edits by kind key, kept when `new_model`'s lightKinds has the
    key; FV-5: views' floors through the floor pairing of the boxes, see below). Returns the parts to save,
    {'looks'?, 'finishes'?, 'light'?, 'lightKindEdits'?, 'views'?}, each key only when not empty.

    `looks` are carried as they stand (live_looks). `finishes` and `light` too (live_finishes, live_light; M3b): the light
    as it is; the finishes' entries keep their points, their floors re-keyed through the floor pairing (below) (an entry whose
    floor has no pair is dropped; with no old model the keys stay), nothing is matched to a room of `new_model` here (the
    viewer and the panel do that, rules M1 - M10 of finish-match.cases.json), and an entry that will not match is NOT listed
    in carried-edits.json (the main session's decision: the panel lists unmatched entries). `views`: each live view's `floor`
    (and `floors`, unless 'all') is re-keyed through the same pairing; a view whose floor, or whose non-'all' floors, has no
    pair is dropped (decision of the main session, 11 Dec, docs/contract-issues/M2a.md: nothing is listed in
    carried-edits.json: a dropped view is a camera, not a box, and the staff app counts notCarried rows as boxes); the
    rest pass live_views against the new model. `old_model` is needed only when views are saved (None otherwise).

    The floor pairing is the one of the added boxes (furniture_edits.added_floor_map; FVR, R1-2): a floor of the same stack and
    level within 10 mm (piece_edits.floor_map), else the floor at the same position of the same stack, else the nearest level
    of the stack. A floor whose level was corrected therefore keeps its finish entries and views as its boxes are kept; only a
    floor with no floor of its stack left in `new_model` has no pair. A saved view's `at` and `target` are z above its floor's
    level, so a level change moves the view with its floor and the numbers are carried as they are."""
    out: dict[str, Any] = {}
    looks = live_looks(saved_looks)
    if looks:
        out['looks'] = looks
    finishes = live_finishes(saved_finishes)
    if finishes is not None and old_model is not None:
        # the entries' floors through the boxes' pairing as the views' (main session, 14 Dec: a key names another floor after
        # a floor is added in front; FVR, R1-2: a floor whose level was corrected stays paired); an entry whose floor has no
        # pair is dropped, so it can never match a room of another floor that took its key. Points are kept: the viewer and
        # the panel match them (rules M1 - M10).
        pairs = scene_floor_map(old_model, new_model)
        for label in ('rooms', 'faces'):
            if label in finishes:
                kept = [{**e, 'floor': pairs[e['floor']]} for e in finishes[label] if e['floor'] in pairs]
                if kept:
                    finishes[label] = kept
                else:
                    del finishes[label]
    if finishes is not None:
        out['finishes'] = finishes
    light = live_light(saved_light)
    if light is not None:
        out['light'] = light
    kind_edits = live_light_kind_edits(saved_light_kind_edits, light_kind_keys(new_model))   # by kind key; the edit as it is
    if kind_edits:
        out['lightKindEdits'] = kind_edits
    if isinstance(saved_views, list) and saved_views and old_model is not None:
        pairs = scene_floor_map(old_model, new_model)
        mapped: list[dict[str, Any]] = []
        for view in live_views(old_model, saved_views):
            floor = pairs.get(view['floor'])
            floors = view['floors'] if view['floors'] == 'all' else pairs.get(view['floors'])
            if floor is not None and floors is not None:
                mapped.append({**view, 'floor': floor, 'floors': floors})
        views = live_views(new_model, mapped)
        if views:
            out['views'] = views
    return out
