"""The record's `modelChoices`: checked, saved, answered and carried (step FV, docs/fv/FV-DESIGN.md FV-2.5 and FV-2.7 "The
record"; work order M1d, 11 Dec 2026). Pure functions over plain dicts (a BuiltModel, the furniture record's JSON and the
choices' JSON), no I/O. They agree with the viewer's `canonicalChoices` (packages/viewer/src/furniture/effective.ts), which
sends exactly this form.

`modelChoices` = {pieces?, families?, kinds?, flips?}:

    pieces    piece id -> model key or 'box'. The id is one of this version's boxes: a model piece, or an added box of the
              record (a deleted one included)
    families  family key -> model key or 'box'. The key is 1 - 200 characters and already in the one family form
              (library.rules.family_form(key) == key). Families are not checked against the version: a choice may name a
              family the version lacks
    kinds     kind key -> model key or 'box'. The key is one of the record's derived kinds
    flips     piece id (as `pieces`) -> exactly true

A model key is `m` + 12 lower-case hex digits; whether the library has it is not checked (a key it lacks shows as a box).
The canonical form (saved and answered): each map with its keys in code-point order (Python's sorted on str), a map left out
when empty, the whole member left out (None) when every map is empty.

    canonical_choices(model, record, sent)   the PUT: strict. Any wrong entry is 422 invalid_furniture_edits with details
                                             {problems: the first 20, count}, the code and shape of furniture_edits.canonical,
                                             each sentence naming `modelChoices.<map>` and the key
    live_choices(model, record, saved)       every reader (the answer, the 412's details, the carry): lenient. A saved entry
                                             that no longer passes (an id gone from a later record, an odd value) is dropped,
                                             never an error
    carry_choices(...)                       a new version's carry-over (called from furniture_edits.carry, FV-2.5): `pieces`
                                             and `flips` follow their box, `families` by key, `kinds` by key when the kind
                                             exists (else dropped, no row)

`record` is the furniture record the choices are read against: the one being saved (so added boxes and added kinds sent in
the same PUT count) or the live saved one.
"""
from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from . import furniture_edits, piece_edits
from .errors import ApiError
from .library.rules import FAMILY_MAX, family_form

BOX = 'box'
MODEL_KEY = re.compile(r'm[0-9a-f]{12}')
MAPS = ('pieces', 'families', 'kinds', 'flips')
MAX_PROBLEMS = furniture_edits.MAX_PROBLEMS
SHOWN_KEY = 60                         # a key named in a sentence is cut to this many characters


def good_value(v: Any) -> bool:
    """A choice's value: a model key or 'box'."""
    return v == BOX or (isinstance(v, str) and MODEL_KEY.fullmatch(v) is not None)


def good_family(key: Any) -> bool:
    """A family key: 1 - 200 characters, already in the one family form."""
    return isinstance(key, str) and 1 <= len(key) <= FAMILY_MAX and family_form(key) == key


def box_ids(model: Mapping[str, Any], record: Any) -> set[str]:
    """The ids of this version's boxes: the model's pieces and the record's added boxes (a deleted one included)."""
    ids = {p['id'] for p in piece_edits.pieces_of(model)}
    boxes = record.get('addedBoxes') if isinstance(record, Mapping) else None
    if isinstance(boxes, list):
        ids.update(b['id'] for b in boxes if isinstance(b, Mapping) and isinstance(b.get('id'), str))
    return ids


def kind_set(model: Mapping[str, Any], record: Any) -> set[str]:
    """The keys of the record's derived kinds (the model's and the added ones that pass)."""
    return set(furniture_edits.kind_keys(model, record if isinstance(record, Mapping) else {}))


def _entries(raw: Any, name: str) -> Mapping[str, Any]:
    value = raw.get(name) if isinstance(raw, Mapping) else None
    return value if isinstance(value, Mapping) else {}


def _canonical(out: Mapping[str, Mapping[str, Any]]) -> dict[str, dict[str, Any]] | None:
    """The maps with their keys in code-point order, an empty map and an all-empty member left out."""
    done = {name: {k: out[name][k] for k in sorted(out[name])} for name in MAPS if out.get(name)}
    return done or None


def _shown(key: Any) -> str:
    text = key if isinstance(key, str) else repr(key)
    text = re.sub(r'[\x00-\x1f\x7f-\x9f]', '?', text)
    return text if len(text) <= SHOWN_KEY else text[:SHOWN_KEY] + '...'


# ---------------------------------------------------------------------------------------------------- the PUT (strict)
def canonical_choices(model: Mapping[str, Any], record: Any, sent: Any) -> dict[str, dict[str, Any]] | None:
    """The PUT's modelChoices, checked strictly (422 invalid_furniture_edits, details {problems: the first 20, count}), in
    the canonical form (None when nothing is chosen). `record` is the furniture record being saved."""
    raw = sent if isinstance(sent, Mapping) else {}
    ids, kinds = box_ids(model, record), kind_set(model, record)
    problems: list[str] = []
    out: dict[str, dict[str, Any]] = {}
    for name in sorted(k for k in raw if k not in MAPS):
        problems.append(f'modelChoices ({_shown(name)}): not a member of the model choices (pieces, families, kinds, flips)')
    for name in MAPS:
        entries = raw.get(name)
        if entries is None:
            continue
        if not isinstance(entries, Mapping):
            problems.append(f'modelChoices.{name}: not an object')
            continue
        kept: dict[str, Any] = {}
        for key in sorted(entries, key=str):
            value = entries[key]
            where = f'modelChoices.{name} ({_shown(key)})'
            ok = True
            if name == 'families':
                if not isinstance(key, str) or not 1 <= len(key) <= FAMILY_MAX:
                    problems.append(f'{where}: the key must be 1 - {FAMILY_MAX} characters')
                    ok = False
                elif family_form(key) != key:
                    problems.append(f'{where}: the key is not in the family form (white space removed, lower case): '
                                    f'{_shown(family_form(key))}')
                    ok = False
            elif name == 'kinds':
                if key not in kinds:
                    problems.append(f'{where}: not a furniture kind of this version')
                    ok = False
            elif key not in ids:                                                 # pieces and flips
                problems.append(f'{where}: not a box of this version')
                ok = False
            if name == 'flips':
                if value is not True:
                    problems.append(f'{where}: the value must be true')
                    ok = False
            elif not good_value(value):
                problems.append(f"{where}: the value must be a model key (m and 12 hex digits) or 'box'")
                ok = False
            if ok:
                kept[key] = value
        out[name] = kept
    if problems:
        shown = problems[:MAX_PROBLEMS]
        more = f' and {len(problems) - len(shown)} more' if len(problems) > len(shown) else ''
        raise ApiError(422, 'invalid_furniture_edits', 'the model choices do not pass: ' + '; '.join(shown) + more,
                       {'problems': shown, 'count': len(problems)})
    return _canonical(out)


# ---------------------------------------------------------------------------------------------------- readers (lenient)
def live_choices(model: Mapping[str, Any], record: Any, saved: Any) -> dict[str, dict[str, Any]] | None:
    """The saved choices as every reader takes them: what the PUT would refuse is dropped (an id the record no longer has,
    a kind it lacks, a family key not in its form, an odd value), never an error; canonical order; None when nothing is
    left. `record` is the live saved record (or the one being carried into)."""
    if not isinstance(saved, Mapping) or not any(saved.get(name) for name in MAPS):
        return None
    ids, kinds = box_ids(model, record), kind_set(model, record)
    out: dict[str, dict[str, Any]] = {}
    for name in MAPS:
        kept: dict[str, Any] = {}
        for key, value in _entries(saved, name).items():
            if name == 'families':
                key_ok = good_family(key)
            elif name == 'kinds':
                key_ok = key in kinds
            else:
                key_ok = key in ids
            value_ok = value is True if name == 'flips' else good_value(value)
            if key_ok and value_ok:
                kept[key] = value
        out[name] = kept
    return _canonical(out)


# ---------------------------------------------------------------------------------------------------- the carry (FV-2.5)
def carry_choices(old_model: Mapping[str, Any], old_record: Any, choices: Mapping[str, Any], new_model: Mapping[str, Any],
                  new_record: Any, matcher: Any, added_ids: Mapping[str, str]) -> dict[str, dict[str, Any]] | None:
    """The old version's live choices carried into the new version, canonical (None when none carried).

    `pieces` and `flips` follow their box exactly as pieceEdits and addedBoxes do: a model piece through `matcher` (the
    carry's fingerprint, furniture_edits._Matcher: one new piece or none), an added box through `added_ids` (old id -> new id
    of every added box that was carried); a box that is not carried takes its choice away with it. `families` are carried
    by key as they are. `kinds` by key when the kind is one of the new record's derived kinds; a kind the new version lacks
    is dropped without a notCarried row (the main session, 11 Dec, docs/contract-issues/M1d.md: no box of the new version
    has that kind, so nothing shown changes; a row would need a `what` word the contract lacks, and the staff app counts
    notCarried rows as boxes). `old_record` / `new_record` are the live records; the carried choices pass live_choices
    against the new one."""
    old_pieces = {p['id']: p for p in piece_edits.pieces_of(old_model)}
    out: dict[str, dict[str, Any]] = {name: {} for name in MAPS}
    for name in ('pieces', 'flips'):
        for pid, value in _entries(choices, name).items():
            if pid in old_pieces:
                q = matcher.match(old_pieces[pid])[0]
                new_id = q['id'] if q is not None else None
            else:
                new_id = added_ids.get(pid)
            if new_id is not None:
                out[name].setdefault(new_id, value)
    out['families'] = dict(_entries(choices, 'families'))
    new_kinds = kind_set(new_model, new_record)
    out['kinds'] = {key: value for key, value in _entries(choices, 'kinds').items() if key in new_kinds}
    return live_choices(new_model, new_record, _canonical(out))
