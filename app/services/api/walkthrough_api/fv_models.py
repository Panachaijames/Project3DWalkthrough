"""Which model every live furniture box shows and where it stands (step FV, docs/fv/FV-DESIGN.md FV-2.4, FV-2.5): the Python
twin of the viewer's packages/viewer/src/models/resolve.ts (`resolve`) and place.ts (`frame`), for the 3ds Max swap (FV6).
Both are held to fixtures/fv/choices.cases.json, rules R1 - R6 (tests/test_fv_choices.py here, test/unit/models/ there).
Written by the main session on 11 Dec 2026.

R1  For a live piece P the first that applies: (1) choices.pieces[P.id]; (2) choices.families[form(P.family)]; (3) the
    library model whose `families` hold P's family (by form; two models holding one form: the first in library order, Q1);
    (4) choices.kinds[P's effective kind]; (5) 'box'. A value 'box' is an answer: it stops the search.
R2  form(s) = every run of white space (str.split()) removed, lower case: the builder's family_form. A piece with no family
    has no family level.
R3  A chosen key the library lacks counts as 'box' where it is the answer (the next level is not tried) and is listed in
    `gone` (sorted), only there (Q5: not for a removed piece, an unknown id, an unused kind or a hidden level).
R4  Only live pieces are given (the caller leaves removed ones out and applies the record's changes first).
R5  The frame I = T(at) . R(turn) . diag(mx, my) in the DRAWING frame (the model frame plus `offset`). With a placement p:
    at0 = p's point for a model whose origin is 'insertion', the box's drawn centre for 'centre'; turn0 = p.turn (+ 180 for
    the variant 'turned180'); mx = -1 for flip 'x' or 'mirrorX', my = -1 for flip 'y' or 'mirrorY' (two cancel); mx once
    more for a staff flip (left-right: the front stays the front; FV1, 11 Dec 2026). No placement: at0 = the drawn centre, turn0 = the drawn turn, `by` 'box' (else 'insert').
    An INSERT point more than 0.5 m from the box's drawn footprint (the block's base point lies away from its drawing) is
    not used: at0 = the drawn centre, whatever the origin; turn and mirrors still come from the INSERT.
R6  A moved or turned box carries its model: delta = Tn - Td, at = N + R(delta) . (at0 - D), turn = turn0 + delta in
    [0, 360).

`shown_models` (11 Dec 2026, for the downloads of FV-2.9) applies R1 - R4 to a stored record: its live boxes and saved
choices as every reader takes them.
"""
from __future__ import annotations

import math
from collections.abc import Iterable, Mapping
from typing import Any, Literal, TypedDict

BOX = 'box'
#: How far (m) an INSERT point may lie from its box's drawn footprint and still be the model's point (R5).
OFF_DRAWING = 0.5


def family_form(name: str | None) -> str:
    """R2: the one form a family name is compared in (the builder's build/furniture.py family_form, the staff app's
    familyForm): every run of white space removed, lower case."""
    return ''.join((name or '').split()).lower()


def _get(obj: Any, name: str, default: Any = None) -> Any:
    """A member of a dict or of an object (the API's pydantic models), or `default`."""
    if isinstance(obj, Mapping):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _map(choices: Any, name: str) -> Mapping[str, Any]:
    value = _get(choices, name) if choices is not None else None
    return value if isinstance(value, Mapping) else {}


class Resolution(TypedDict):
    models: dict[str, str]
    gone: list[str]


def resolve(pieces: Iterable[Any], choices: Any, library: Iterable[Any]) -> Resolution:
    """R1 - R4. `pieces`: the live pieces (dicts or objects with `id`, `kind` (the effective kind) and `family`);
    `choices`: a modelChoices record (dict or ModelChoices) or None; `library`: the library's models in its order (with `key`
    and `families`). -> {'models': piece id -> model key or 'box', 'gone': the missing chosen keys, sorted}."""
    lib = list(library)
    keys = {_get(m, 'key') for m in lib}
    by_family: dict[str, str] = {}                     # form -> the first library model holding it (Q1)
    for m in lib:
        for f in _get(m, 'families') or ():
            form = family_form(f)
            if form and form not in by_family:
                by_family[form] = _get(m, 'key')
    families: dict[str, str] = {}                      # R2: the record's family keys taken in the form too
    for f, v in _map(choices, 'families').items():
        form = family_form(f)
        if form and form not in families:
            families[form] = v
    piece_choice = _map(choices, 'pieces')
    kind_choice = _map(choices, 'kinds')
    models: dict[str, str] = {}
    gone: set[str] = set()
    for p in pieces:
        pid, kind, form = _get(p, 'id'), _get(p, 'kind'), family_form(_get(p, 'family'))
        answer: str | None = None
        from_record = False                            # R3: only a chosen key can be missing
        if pid in piece_choice:
            answer, from_record = piece_choice[pid], True
        elif form and form in families:
            answer, from_record = families[form], True
        elif form and form in by_family:
            answer = by_family[form]
        elif kind in kind_choice:
            answer, from_record = kind_choice[kind], True
        if answer is None or answer == BOX:
            models[pid] = BOX
        elif from_record and answer not in keys:
            gone.add(answer)
            models[pid] = BOX
        else:
            models[pid] = answer
    return {'models': models, 'gone': sorted(gone)}


class Shown(TypedDict):
    models: dict[str, str]
    pieces: list[dict[str, Any]]


def shown_models(model: Mapping[str, Any], record: Any, library: Iterable[Any]) -> Shown:
    """Which library model each live box of a stored record shows (R1 - R4 over the record as every reader takes it), for
    the downloads (FV-2.9: the offline file, the furniture list): {'models': piece id -> model key, only the boxes that show
    a library model, in the furniture list's order; 'pieces': the live boxes (furniture_edits' derived view without the
    removed ones: id, effective kind, family, ...), [] when the library is empty}. `record` is the furniture record as
    stored (overrides.json, any shape: read leniently; its modelChoices through fv_choices.live_choices), `library` the
    library's models in its order (dicts or LibraryModel)."""
    from . import furniture_edits, fv_choices                       # noqa: PLC0415 (both import much of the API)
    lib = list(library)
    if not lib:
        return {'models': {}, 'pieces': []}
    rec = record if isinstance(record, Mapping) else {}
    live = furniture_edits.live(model, rec)
    pieces = [p for p in furniture_edits.effective(model, {**live, 'heights': {}})['pieces'] if not p.get('removed')]
    if not pieces:
        return {'models': {}, 'pieces': []}
    found = resolve(pieces, fv_choices.live_choices(model, live, rec.get('modelChoices')), lib)['models']
    return {'models': {p['id']: found[p['id']] for p in pieces if found.get(p['id'], BOX) != BOX}, 'pieces': pieces}


def wrap_turn(t: float) -> float:
    """A turn in degrees taken into [0, 360) (a negative turn gains 360; 360 is 0)."""
    r = t % 360.0
    return 0.0 if r >= 360.0 else r + 0.0


def insert_distance(drawn: Any, offset: tuple[float, float] | list[float], placement: Any) -> float:
    """How far (m) the INSERT point lies outside the box's drawn footprint (0 inside), drawing frame."""
    dx = float(_get(placement, 'x')) - (float(_get(drawn, 'x')) + float(offset[0]))
    dy = float(_get(placement, 'y')) - (float(_get(drawn, 'y')) + float(offset[1]))
    r = math.radians(float(_get(drawn, 'rot')))
    lx, ly = dx * math.cos(r) + dy * math.sin(r), -dx * math.sin(r) + dy * math.cos(r)
    return math.hypot(max(0.0, abs(lx) - float(_get(drawn, 'w')) / 2), max(0.0, abs(ly) - float(_get(drawn, 'd')) / 2))


class Frame(TypedDict):
    at: tuple[float, float]
    turn: float
    mx: Literal[1, -1]
    my: Literal[1, -1]
    by: Literal['insert', 'box']


def frame(drawn: Any, now: Any, offset: tuple[float, float] | list[float], placement: Any,
          origin: Literal['insertion', 'centre'], flipped: bool = False) -> Frame:
    """R5, R6: the frame the piece's model stands in. `drawn` and `now`: the box as drawn (x, y, rot, w, d) and as it
    stands (x, y, rot; x, y in the MODEL frame, rot degrees); `offset` the model's; `placement` the piece's (getPlacements: x, y in the DRAWING frame,
    turn, flip, variant) or None; `origin` the library model's; `flipped` the staff flip (choices.flips[id])."""
    ox, oy = float(offset[0]), float(offset[1])
    dx, dy = float(_get(drawn, 'x')) + ox, float(_get(drawn, 'y')) + oy      # D, drawing frame
    mx = my = 1
    if placement is not None:
        variant, flip = _get(placement, 'variant'), _get(placement, 'flip')
        on_drawing = insert_distance(drawn, offset, placement) <= OFF_DRAWING + 1e-9
        ax, ay = ((float(_get(placement, 'x')), float(_get(placement, 'y'))) if origin == 'insertion' and on_drawing
                  else (dx, dy))
        turn0 = float(_get(placement, 'turn')) + (180.0 if variant == 'turned180' else 0.0)
        if flip == 'x':
            mx = -mx
        if variant == 'mirrorX':
            mx = -mx
        if flip == 'y':
            my = -my
        if variant == 'mirrorY':
            my = -my
    else:
        ax, ay = dx, dy
        turn0 = float(_get(drawn, 'rot'))
    if flipped:                                                     # the staff flip: left-right, the front kept (FV1)
        mx = -mx
    delta = float(_get(now, 'rot')) - float(_get(drawn, 'rot'))             # R6
    nx, ny = float(_get(now, 'x')) + ox, float(_get(now, 'y')) + oy
    c, s = math.cos(math.radians(delta)), math.sin(math.radians(delta))
    rx, ry = ax - dx, ay - dy
    return {'at': (nx + c * rx - s * ry, ny + s * rx + c * ry), 'turn': wrap_turn(turn0 + delta),
            'mx': mx, 'my': my, 'by': 'insert' if placement is not None else 'box'}  # type: ignore[typeddict-item]
