"""The furniture list CSV (DESIGN.md 18.8): a port of furniture/furniture_kit.py csv_text, the same bytes, with the
saved heights applied.

The family list exactly as furniture/README.md describes it: the 18 columns, CRLF after every row (the last too), sorted by
floor (the model's order), kind (the kinds table's order), id. x_m, y_m are drawing coordinates (model x, y + offset,
3 decimals); sizes, heights and bases are whole mm rounded half up (floor(v + 0.5), JavaScript's Math.round); base_mm is
the resolved underside (a piece on a table stands at the table's top: the support's base + its height, one level, as the
kit); rotation_deg has 1 decimal; RFC 4180 quoting; never '-0.000'. `csv_text` has no byte-order mark: the download
(`csv_bytes`) puts EF BB BF in front, as furniture_kit.write_csv does.

The formula guard (docs/upload/DESIGN.md U-11.6, step U5; uploads bring other offices' block names): in the text
columns (id, level, kind, kind_label, family, block, layer, dxf_handle, on_top_of, note) a value starting with `=`, `+`,
`-`, `@`, TAB or CR gets a leading `'` before the RFC 4180 quoting, so a spreadsheet never reads it as a formula; the
number columns never change. The viewer's CSV (packages/viewer/src/furniture/logic.ts) applies the same rule. No text
field of the four seeded projects starts that way: their CSVs are byte for byte as before.

Deleted boxes (step BX, docs/boxes/DESIGN.md 4): `removed` (the live removed ids, piece_edits.live) leaves those rows
out; the support lookup still sees every piece, and the removed set is closed (what stands on a removed piece is
removed too), so every other row's base_mm and on_top_of are unchanged. None or empty: the exact old path.

Box editing (step BE, docs/boxes/BE-DESIGN.md BE-5.1): `derived_csv_text` writes the list from the derived view
(furniture_edits.effective: re-kinded, renamed, moved, following and added boxes), one row per live box in the list's
order, byte for byte the viewer's furnitureCsv on every case of effective.cases.json (rule R10); a trailing `name`
column only when a live box has a name (the formula guard covers it), so a list without names keeps its 18 columns.
`record_csv_bytes` is the download: a record holding nothing beyond deletions takes the exact old path above, so its
bytes are today's (the goldens).

Step FV (docs/fv/FV-DESIGN.md FV-2.9, rule R10m of fixtures/fv/csv-models.cases.json): when at least one live box shows a
library model (fv_models.shown_models), the list is the derived view's list, even for a record that holds only deletions or
nothing, with ONE more trailing column `model` (after `name` when that is there): the model's name for a box that shows one,
'' for the others; a text column, so the formula guard and the quoting cover it as they cover `name`. No box shows a model
(no library, or none of its models reached a box): exactly the bytes above. The viewer's furnitureCsv gives the same bytes.
"""
from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Set
from typing import Any

BOM = b'\xef\xbb\xbf'
CSV_COLUMNS = ('id', 'level', 'kind', 'kind_label', 'family', 'block', 'layer', 'dxf_handle', 'x_m', 'y_m', 'width_mm',
               'depth_mm', 'height_mm', 'base_mm', 'rotation_deg', 'on_top_of', 'merged', 'note')
TEXT_COLUMNS = frozenset({'id', 'level', 'kind', 'kind_label', 'family', 'block', 'layer', 'dxf_handle', 'on_top_of',
                          'note'})
_TEXT_AT = tuple(c in TEXT_COLUMNS for c in CSV_COLUMNS)
FORMULA_START = ('=', '+', '-', '@', '\t', '\r')


def guard(v: Any) -> str:
    """A text value a spreadsheet would take for a formula gets a leading ' (U-11.6)."""
    s = str(v)
    return "'" + s if s.startswith(FORMULA_START) else s


def field(v: Any) -> str:
    """RFC 4180: a field with a comma, a double quote, CR or LF goes in double quotes, inner quotes doubled."""
    s = str(v)
    return '"' + s.replace('"', '""') + '"' if any(ch in s for ch in ',"\r\n') else s


def fixed(v: float, nd: int) -> str:
    """Fixed notation (Python f'{v:.nf}'), never '-0.000'."""
    s = f'{v:.{nd}f}'
    return s[1:] if s.startswith('-') and not s.strip('-0.') else s


def whole(v: float) -> int:
    """Whole mm, half up (JavaScript Math.round): 62.5 -> 63, 460.5 -> 461."""
    return int(math.floor(v + 0.5))


def csv_text(furniture: list[dict[str, Any]], kinds: list[dict[str, Any]], floors: list[Any], offset: list[float],
             heights: Mapping[str, float] | None = None, removed: Set[str] | None = None) -> str:
    """furniture_kit.csv_text, line for line: `heights` = {kind: mm} replaces the kinds' heights (the saved heights);
    `removed` (step BX) leaves the rows of those piece ids out."""
    floor_keys = [f['key'] if isinstance(f, dict) else f for f in floors]
    by = {k['key']: k for k in kinds}
    order = {k['key']: i for i, k in enumerate(kinds)}
    height = lambda kind: whole((heights or {}).get(kind, by[kind]['height']))   # noqa: E731
    ids = {p['id']: p for p in furniture}                        # every piece, removed or not (the supports' lookup)
    rows = [p for p in furniture if p['id'] not in removed] if removed else furniture
    lines = [','.join(CSV_COLUMNS)]
    for p in sorted(rows, key=lambda p: (floor_keys.index(p['floor']), order[p['kind']], p['id'])):
        k = by[p['kind']]
        base = by[ids[p['on']]['kind']]['base'] + height(ids[p['on']]['kind']) if p['on'] else k['base']
        row = [p['id'], p['floor'], p['kind'], k['label'], p['family'], p['block'], p['layer'], p['handle'],
               fixed(p['x'] + offset[0], 3), fixed(p['y'] + offset[1], 3), whole(p['w'] * 1000), whole(p['d'] * 1000),
               height(p['kind']), whole(base), fixed(p['rot'], 1), p['on'] or '', p['n'], p['note'] or '']
        lines.append(','.join(field(guard(v) if text else v) for v, text in zip(row, _TEXT_AT, strict=True)))
    return '\r\n'.join(lines) + '\r\n'


def model_csv_text(model: Mapping[str, Any], heights: Mapping[str, float] | None = None,
                   removed: Set[str] | None = None) -> str:
    """The list of a BuiltModel v1 (no BOM). A model without furniture has none: ValueError. Every piece removed: the
    header alone."""
    if not model.get('furniture'):
        raise ValueError('the model has no furniture')
    return csv_text(model['furniture'], model['furnitureKinds'], model['floors'], model.get('offset', [0, 0]), heights,
                    removed)


def csv_bytes(model: Mapping[str, Any], heights: Mapping[str, float] | None = None,
              removed: Set[str] | None = None) -> bytes:
    """The download: BOM + the list as UTF-8 (CRLF kept)."""
    return BOM + model_csv_text(model, heights, removed).encode('utf-8')


def file_name(model: Mapping[str, Any]) -> str:
    """`<photoName>_furniture_list.csv` (DESIGN.md 13)."""
    return f'{model["photoName"]}_furniture_list.csv'


# ---------------------------------------------------------------------------------------------------- step BE (BE-5.1)
NAME_COLUMN = 'name'
MODEL_COLUMN = 'model'                                              # step FV (FV-2.9): the library model a box shows


def derived_csv_text(model: Mapping[str, Any], view: Mapping[str, Any], models: Mapping[str, str] | None = None) -> str:
    """The list of a derived view (furniture_edits.effective; rule R10 of effective.cases.json), no BOM: one row per live
    piece in the view's order; kind_label, height_mm and base_mm from the derived kinds (base_mm = the support's kind's
    base + its height when the piece stands on one); x_m, y_m in the drawing frame; an added box has empty block, layer
    and dxf_handle, merged 0 and its note ('added by hand', 'added in 3ds Max (copy of <id>)'); the trailing `name`
    column only when some live piece has a name ('' for the others). Step FV (R10m): `models` = {piece id: the name of the
    library model it shows}; when some live piece has one, a trailing `model` column follows (the model's name, '' for the
    others; a text column, guarded and quoted like `name`)."""
    from . import furniture_edits                                   # noqa: PLC0415 (the writers' fold, R10)
    off = model.get('offset') or [0, 0]
    by = {k['key']: k for k in view['kinds']}
    ids = {p['id']: p for p in view['pieces']}
    rows = [p for p in view['pieces'] if not p.get('removed')]
    named = any(p.get('name') for p in rows)
    shown = models or {}
    modelled = any(shown.get(p['id']) for p in rows)
    cols = (*CSV_COLUMNS, *((NAME_COLUMN,) if named else ()), *((MODEL_COLUMN,) if modelled else ()))
    text_at = tuple(c in TEXT_COLUMNS or c in (NAME_COLUMN, MODEL_COLUMN) for c in cols)
    lines = [','.join(cols)]
    for p in rows:
        k = by[p['kind']]
        if p['on']:
            s = by[ids[p['on']]['kind']]
            base = s['base'] + whole(s['height'])
        else:
            base = k['base']
        # R10: a placed, following or added box keeps its real turn in the view; the list writes it folded
        turn = (furniture_edits.fold(p['w'], p['d'], p['rot']) if p.get('placed') or p.get('follows') or p.get('added')
                else p['rot'])
        row = [p['id'], p['floor'], p['kind'], k['label'], p['family'], p['block'], p['layer'], p['handle'],
               fixed(p['x'] + off[0], 3), fixed(p['y'] + off[1], 3), whole(p['w'] * 1000), whole(p['d'] * 1000),
               whole(k['height']), whole(base), fixed(turn, 1), p['on'] or '', p['n'], p['note'] or '']
        if named:
            row.append(p.get('name') or '')
        if modelled:
            row.append(shown.get(p['id']) or '')
        lines.append(','.join(field(guard(v) if text else v) for v, text in zip(row, text_at, strict=True)))
    return '\r\n'.join(lines) + '\r\n'


def _member(obj: Any, name: str) -> Any:
    """A member of a dict or of an object (the API's pydantic models), or None."""
    return obj.get(name) if isinstance(obj, Mapping) else getattr(obj, name, None)


def _model_names(model: Mapping[str, Any], record: Mapping[str, Any], library: Iterable[Any]) -> dict[str, str]:
    """Step FV (FV-2.9): {piece id: the name of the library model it shows} for the live boxes that show one (the choices
    resolved by fv_models.shown_models); {} without a library or when no box shows a model."""
    from . import fv_models                                         # noqa: PLC0415 (it imports much of the API)
    lib = list(library)
    if not lib:
        return {}
    names: dict[str, str] = {}                                      # key -> name, a key's first entry (as the resolver's Q1)
    for m in lib:                                                   # dicts and LibraryModel objects alike
        key, name = _member(m, 'key'), _member(m, 'name')
        if isinstance(key, str) and isinstance(name, str) and name:
            names.setdefault(key, name)
    shown = fv_models.shown_models(model, record, lib)['models']
    return {pid: names[key] for pid, key in shown.items() if key in names}


def record_csv_bytes(model: Mapping[str, Any], record: Mapping[str, Any] | None, library: Iterable[Any] = ()) -> bytes:
    """The download with the saved record (heights and furniture edits, as stored: read through furniture_edits.live).
    Nothing beyond deletions: the exact old path (csv_bytes with the removed ids), so the bytes are today's; else the
    derived view's list. Step FV (R10m): `library` = the library's models in its order (dicts or LibraryModel); when a live
    box shows one, the derived view's list with the trailing `model` column, whatever the record holds. A model without
    furniture: ValueError."""
    from . import furniture_edits                                   # noqa: PLC0415 (furniture_edits imports the API's errors)
    if not model.get('furniture'):
        raise ValueError('the model has no furniture')
    rec = record or {}
    heights = rec.get('heights') if isinstance(rec.get('heights'), Mapping) else None
    live = furniture_edits.live(model, rec)
    names = _model_names(model, rec, library)
    if not names and furniture_edits.deletions_only(live):
        removed = {pid for pid, e in live['pieceEdits'].items() if e.get('removed') is True}
        return csv_bytes(model, heights or None, removed=removed or None)
    view = furniture_edits.effective(model, {**live, 'heights': heights or {}})
    return BOM + derived_csv_text(model, view, names).encode('utf-8')
