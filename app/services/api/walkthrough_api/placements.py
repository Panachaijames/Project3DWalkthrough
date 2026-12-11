"""getPlacements' reader (step FV, M1b, 11 Dec 2026; docs/fv/FV-DESIGN.md FV-2.4, FV-2.7; record docs/contract-issues/M1b.md).

`versions/<n>/source/pieces.json` (FurniturePlacements, `furniture-placements/1`, written by the builder at build time) holds each
furniture piece's own block placement. This module turns it into the answer `model-placements/1`: per piece id the INSERT's
insertion point in the DRAWING FRAME (metres to the mm), its turn in [0, 360) to 0.01 degree, `flip` and `variant`.

* **The frame.** The drawing frame is the model's frame plus the model's `offset` (the frame of the CSV's x_m / y_m and of
  PiecePlace; BE-DESIGN, `furniture/effective.ts`). The builder writes `ins` in SHEET metres (the contract's words:
  `build/furniture.py` `placements()` takes the floor's alignment shift back off), and sheet = model + offset + the floor's
  `sheetShift` (contracts.ts, `FloorInfo.sheetShift`; absent in model.json when it is zero). So the drawing frame is
  `ins - sheetShift` of the piece's floor. Both fixture versions (test-bank v2, the suite layout v1) have no sheet shift, where
  `ins` already is model + offset (test_fv_placements.py checks every piece); a floor drawn beside another on one sheet, or
  aligned to the first floor by its grid, has one, and then the plain `ins` would be off by it. `sheet_shifts` reads them
  from the version's model.json.
* `turn` is the INSERT's own `rot` (a shift does not turn anything). When BOTH scale factors are negative the INSERT is a 180
  degree turn, not a mirror (diag(-1, -1) = R(180)), so 180 is added to the turn and no `flip` is given. (Never seen in a built
  drawing yet: the suite's eight mirrored inserts are sx 10, sy -10.)
* `flip` is 'x' when only sx is negative, 'y' when only sy is negative; a missing or zero factor counts as positive. The sizes
  of the factors are not served (the model is placed at its own size).
* `variant` is `drawnVariant` when it is 'mirrorX', 'mirrorY' or 'turned180'; 'same', null and a family of one say nothing.
  `turned180` is NOT folded into `turn`: FV-2.4's frame adds the 180 itself, from the variant.
* A piece with no INSERT (loose lines: `ins` null) is left out; so the viewer places it by its box.

The file is the builder's own record, checked again by the API when a draft is saved; a stored file that is not one is the store's
fault (500 store_error), as for any other broken store file. Nothing here is cached but the floors' shifts, by the sha1 of the
model.json bytes (the pieces file is read and checked each time: about 70 KB for 170 pieces).
"""
from __future__ import annotations

import threading
from collections.abc import Mapping

from pydantic import ValidationError

from .jsonio import JsonError, loads_strict, sha1_hex
from .models import Placement, Placements
from .models_upload import FurniturePiece, FurniturePlacements
from .store.base import StoreError

#: The file, relative to the version's folder.
FILE = 'source/pieces.json'
FORMAT = 'model-placements/1'
_VARIANTS = ('mirrorX', 'mirrorY', 'turned180')
Shift = tuple[float, float]
NO_SHIFT: Shift = (0.0, 0.0)

_SHIFTS: dict[str, dict[str, Shift]] = {}           # sha1 of model.json -> floor key -> sheetShift (only the non-zero ones)
_SHIFTS_MAX = 32
_LOCK = threading.Lock()


def _number(v: object) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def sheet_shifts(model_bytes: bytes) -> dict[str, Shift]:
    """Floor key -> `sheetShift` of a version's model.json (BuiltModel `floors[].sheetShift`, [dx, dy], absent when zero), for the
    floors that have one. Cached by the sha1 of the bytes. StoreError when the bytes are not JSON; anything else odd (no
    floors, a shift that is not two numbers) is left out as if the floor had none."""
    key = sha1_hex(model_bytes)
    with _LOCK:
        hit = _SHIFTS.get(key)
    if hit is not None:
        return hit
    try:
        model = loads_strict(model_bytes)
    except JsonError as exc:
        raise StoreError(f'model.json is not strict JSON: {exc}') from exc
    out: dict[str, Shift] = {}
    for floor in (model.get('floors') if isinstance(model, dict) else None) or []:
        shift = floor.get('sheetShift') if isinstance(floor, dict) else None
        if isinstance(floor, dict) and isinstance(floor.get('key'), str) and isinstance(shift, list) and len(shift) == 2 \
                and all(_number(v) for v in shift) and (shift[0] or shift[1]):
            out[floor['key']] = (float(shift[0]), float(shift[1]))
    with _LOCK:
        if len(_SHIFTS) >= _SHIFTS_MAX:
            _SHIFTS.pop(next(iter(_SHIFTS)), None)
        _SHIFTS[key] = out
    return out


def placement_of(piece: FurniturePiece, shift: Shift = NO_SHIFT) -> Placement | None:
    """One piece's placement, or None for a piece with no INSERT. `shift`: its floor's sheetShift (see the module's text)."""
    if piece.ins is None:
        return None
    sx, sy = piece.sx or 0.0, piece.sy or 0.0
    turn = piece.rot or 0.0
    flip: str | None = None
    if sx < 0 and sy < 0:
        turn += 180.0                       # both axes mirrored = a half turn
    elif sx < 0:
        flip = 'x'
    elif sy < 0:
        flip = 'y'
    turn = round(turn % 360.0, 2)
    if turn >= 360.0:                       # 359.996 rounds up to 360.0
        turn = 0.0
    return Placement(x=round(piece.ins[0] - shift[0], 3) + 0.0, y=round(piece.ins[1] - shift[1], 3) + 0.0, turn=turn + 0.0,
                     flip=flip,                                                   # type: ignore[arg-type]
                     variant=piece.drawn_variant if piece.drawn_variant in _VARIANTS else None)  # type: ignore[arg-type]


def placements_of(data: bytes, shifts: Mapping[str, Shift] | None = None) -> Placements:
    """`source/pieces.json`'s bytes -> the answer; `shifts` = `sheet_shifts(model.json)` (none: no floor is shifted).
    StoreError when the bytes are not a furniture-placements/1 file."""
    try:
        record = FurniturePlacements.model_validate(loads_strict(data))
    except (JsonError, ValidationError) as exc:
        raise StoreError(f'{FILE} is not a furniture-placements/1 file: {str(exc).splitlines()[0] if str(exc) else type(exc).__name__}') from exc
    shifts = shifts or {}
    pieces: dict[str, Placement] = {}
    for piece in record.pieces:
        place = placement_of(piece, shifts.get(piece.floor, NO_SHIFT))
        if place is not None:
            pieces[piece.id] = place
    return Placements(format=FORMAT, pieces=pieces)  # type: ignore[arg-type]
