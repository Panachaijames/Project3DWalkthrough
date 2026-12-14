"""The record's `looks` and `views`: checked, saved, answered and carried (step FV, docs/fv/FV-DESIGN.md FV-4 "Wall looks" and
FV-5 "Saved views"; work order M2a, 11 Dec 2026). Pure functions over plain dicts (a BuiltModel and the members' JSON), no
I/O, in the pattern of fv_choices (M1d): a strict check for the PUT, a lenient reader for everything else, and the carry.
They agree with the contract's `Looks`, `LookGroup` and `SavedView` (packages/viewer/src/contracts.ts).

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

    canonical_looks(looks)           the PUT: strict. Every problem is collected; any problem is 422 invalid_furniture_edits
                                     with details {problems: the first 20, count}, the code and shape of fv_choices' and
                                     furniture_edits.canonical's. Returns the groups in order ({} = none)
    canonical_views(model, views)    the same for the list ([] = none); a sentence names the view: `views[3] (v4).floor: ...`
                                     (the position counts from 0)
    live_looks(raw)                  every reader (the answer, the 412's details, the carry): lenient. Anything that is not a
                                     group, or whose colour does not pass, is dropped, never an error; canonical order
    live_views(model, raw)           lenient: not a list gives []; an entry failing any rule is dropped; a repeated id keeps
                                     the first; at most the first 50 that pass are kept
    carry_scene(...)                 a new version's carry-over (FV-4 "carried as is", FV-5 "floors through floor_map")
"""
from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from . import furniture_edits, piece_edits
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


def _refuse(what: str, problems: list[str]) -> ApiError:
    shown = problems[:MAX_PROBLEMS]
    more = f' and {len(problems) - len(shown)} more' if len(problems) > len(shown) else ''
    return ApiError(422, 'invalid_furniture_edits', f'the {what} do not pass: ' + '; '.join(shown) + more,
                    {'problems': shown, 'count': len(problems)})


def _shown(v: Any) -> str:
    text = v if isinstance(v, str) else repr(v)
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


# ---------------------------------------------------------------------------------------------------- the carry
def carry_scene(old_model: Mapping[str, Any] | None, saved_looks: Any, saved_views: Any,
                new_model: Mapping[str, Any]) -> dict[str, Any]:
    """The old version's looks and views carried into `new_model` (FV-4: looks as they are; FV-5: floors through
    piece_edits.floor_map). Returns the parts to save, {'looks'?: ..., 'views'?: ...}, each key only when not empty.

    `looks` are carried as they stand (live_looks). `views`: each live view's `floor` (and `floors`, unless 'all') is
    re-keyed to the new version's floor of the same stack and level; a view whose floor, or whose non-'all' floors, has no
    pair is dropped (decision of the main session, 11 Dec, docs/contract-issues/M2a.md: nothing is listed in
    carried-edits.json: a dropped view is a camera, not a box, and the staff app counts notCarried rows as boxes); the
    rest pass live_views against the new model. `old_model` is needed only when views are saved (None otherwise)."""
    out: dict[str, Any] = {}
    looks = live_looks(saved_looks)
    if looks:
        out['looks'] = looks
    if isinstance(saved_views, list) and saved_views and old_model is not None:
        pairs = piece_edits.floor_map(old_model, new_model)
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
