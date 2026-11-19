"""The detector wrapper (docs/upload/DESIGN.md U-10.7).

Per floor: the floor's items (the per-item reading, after set-aside) scaled to metres with `openings.scaled`, deduped with
`geomkit.dedupe`; `geomkit.role_matcher` of the DERIVED detector roles (roles.detector_layers: `other` and
`room-outline` layers are read as context, `ignore` and the non-detector roles dropped); `openings.Floor(
'<projectId>:<key>', items, layer_linetypes, roles, 1.0)`, `openings.detect_floor`, `openings.finish` -> records with
ids `<key>-NNN`, in drawing metres before any alignment shift (as the bank builder reads them). Both stdout and stderr
of the detector are captured into the run log; `slow` comes from `fl.T['total'] > openings.SLOW_FLOOR`; the
FRAME_ROWS_MAX warning (a whole detection rule skipped) is recognised by its fixed wording and recorded as
`frameRowsSkipped`. The swings that went to no opening are kept for the check screen.

The door finder's second round (docs/doors/DESIGN.md DR-2.8, DR-3.1, DR-6.2; owner O1): `finder='v2'` runs door finder 2
(`vendor/openings_v2.py`) on the same items in the same way, with its own role matcher (its input checks raise
ValueError, never SystemExit, DR-2.0) and the declared walls-with-furniture layers (`furniture_layers`, rule e). A failure
is the run's `detect_failed`, and its message names the finder ("door finder 2 failed on <floor>: <error>", C2-4). After
`finish`, `extras()` runs in a `try` of its own: on an error the floor goes on with no door-symbol rows, no swing items
(the network then tells swings by M4's test) and no furniture items (the declared layers stay walls in the builder), and
`extrasError` says why (one info flag, out/overlay.py). The result gains
  * `doorSymbols`: extras' symbolsUnmatched rows, their `keys` and `across` as the app reader's item keys (a cache with
    no keys, the prototype's prims.pkl, gives none: extras then names items by their index, which is no item key);
  * `swingItems`, `furnitureItems`: the item keys of extras' lists (the same rule);
  * `looseFurniture`: { declared: the layers, items: how many lost the wall role, layers: { layer: count }, keys,
    bbox: sheet m or None };
  * `extrasError`: None, or the error's text;
  * `_swingAt`, `_furnitureAt`: the same items as positions in `items` (the list given), for the builder's own lists
    (doors.after_detect: by identity, so a cache with no keys works too); `_swingAt` is None when extras failed.
`finder='v1'` (the default) is the code of before, untouched: its result has exactly the keys it had.

The end-of-round review's fixes (docs/doors/contract-issues/OR.md), door finder 2 only:
  * the layer names go to the role matcher as exact names (`exact_names`): geomkit reads a name holding * ? or [ as a
    pattern, so a wall layer 'A-WALL[1]' got no role, and declaring it as holding furniture failed the build (R1-3, R4-4);
  * an item drawn twice (geomkit.dedupe keeps the first copy) is named with every copy in a symbol row's keys and lines
    across (`twins`): "Not a door", "Set aside the N lines across it" and the card's Select then reach each copy, so the
    copy left over is not read in the next build in its place (R4-3);
  * `slow` counts extras()' time too (R4-7).
"""
from __future__ import annotations

import collections
import contextlib
import io
import re
import time
from collections.abc import Callable, Mapping
from pathlib import Path

from .. import roles as R
from ..vendor.load import load
from .errors import BuildError

FRAME_ROWS = re.compile(r'WARNING .*?: (\d+) small shapes stand against walls \(more than \d+\); frame-only sliding units '
                        r'are not looked for')
#: the finder's name in a message (C2-4)
FINDER_NAME = {'v1': 'the first door finder', 'v2': 'door finder 2'}


def detect(key: str, floor_label: str, items: list[dict], k: float, layer_lt: Mapping, layers: Mapping[str, str],
           project_id: str, tmp: str | Path, log: Callable[[str], None], finder: str = 'v1',
           furniture_layers=()) -> dict:
    """`items`: the floor's cache items (prims frame, per-item reading, in cache order). -> {records, seconds, slow,
    frameRowsSkipped, swingsUnmatched, output} (and, with finder 'v2', the keys of the module text). MemoryError and
    RecursionError pass through (the step child exits 75)."""
    if finder == 'v2':
        return _detect_v2(key, floor_label, items, k, layer_lt, layers, project_id, tmp, log, furniture_layers)
    op = load('openings', openings_data=tmp)
    gk = load('geomkit')
    roles = gk.role_matcher(R.detector_layers(layers))
    name = f'{project_id}:{key}'
    buf = io.StringIO()
    t0 = time.perf_counter()
    try:
        its = gk.dedupe([op.scaled(d, k) for d in items])
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            fl = op.Floor(name, its, dict(layer_lt), roles, 1.0)
            ops = op.detect_floor(fl)
            recs = op.finish(fl, ops, name)
    except (MemoryError, RecursionError):
        raise
    except Exception as e:  # noqa: BLE001 - any detector failure is the run's detect_failed
        text = buf.getvalue().strip()
        if text:
            log(text)
        raise BuildError('detect_failed', f'finding the doors and windows of {floor_label} failed: '
                         f'{type(e).__name__}: {e}', step=f'detect:{key}') from e
    secs = time.perf_counter() - t0
    text = buf.getvalue()
    for line in text.splitlines():
        if line.strip():
            log(f'detector, {floor_label}: {line.strip()}')
    m = FRAME_ROWS.search(text)
    used = {id(h.p) for o in ops for h in o.get('swings', [])}
    unmatched = []
    for hyps in getattr(fl, 'swings', []):
        p = hyps[0].p
        if id(p) in used:
            continue
        c = p.arc['c']
        unmatched.append({'keys': [p.d['k']] if p.d.get('k') else [], 'at': [round(float(c[0]), 3), round(float(c[1]), 3)]})
    total = float(fl.T.get('total', secs))
    return {'records': recs, 'seconds': round(secs, 2), 'slow': total > op.SLOW_FLOOR,
            'frameRowsSkipped': int(m.group(1)) if m else None, 'swingsUnmatched': unmatched, 'output': text}


# ------------------------------------------------------------------------------------- door finder 2 (DR-2.8, DR-3.1)
def _detect_v2(key: str, floor_label: str, items: list[dict], k: float, layer_lt: Mapping, layers: Mapping[str, str],
               project_id: str, tmp: str | Path, log: Callable[[str], None], furniture_layers) -> dict:
    """detect() with door finder 2 (the module text)."""
    op = load('openings_v2', openings_data=tmp)
    gk = load('geomkit')
    name = f'{project_id}:{key}'
    declared = tuple(str(x) for x in (furniture_layers or ()))
    buf = io.StringIO()
    t0 = time.perf_counter()
    try:
        roles = op.role_matcher(exact_names(R.detector_layers(layers)))   # ValueError, never SystemExit (DR-2.0)
        scaled = [op.scaled(d, k) for d in items]
        its = gk.dedupe(scaled)
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            fl = op.Floor(name, its, dict(layer_lt), roles, 1.0)
            ops = op.detect_floor(fl, furniture_layers=declared)
            recs = op.finish(fl, ops, name)
    except (MemoryError, RecursionError):
        raise
    except Exception as e:  # noqa: BLE001 - any detector failure is the run's detect_failed, naming the finder (C2-4)
        text = buf.getvalue().strip()
        if text:
            log(text)
        raise BuildError('detect_failed', f'{FINDER_NAME["v2"]} failed on {floor_label}: {type(e).__name__}: {e}',
                         step=f'detect:{key}') from e
    extras, extras_error = None, None
    t_ex = time.perf_counter()
    try:                                                    # its own try (DR-3.1.5): the run goes on without the rows
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            extras = op.extras(fl, ops)
    except (MemoryError, RecursionError):
        raise
    except Exception as e:  # noqa: BLE001 - reported as one info flag, never a failed run
        extras_error = f'{type(e).__name__}: {e}'
    t_ex = time.perf_counter() - t_ex
    secs = time.perf_counter() - t0
    text = buf.getvalue()
    for line in text.splitlines():
        if line.strip():
            log(f'detector, {floor_label}: {line.strip()}')
    if extras_error:
        log(f'door finder 2, {floor_label}: the door symbols could not be listed ({extras_error}): no door-symbol rows, '
            f'swings told by their shape, declared layers kept as walls')
    m = FRAME_ROWS.search(text)
    used = {id(h.p) for o in ops for h in o.get('swings', [])}
    unmatched = []
    for hyps in getattr(fl, 'swings', []):
        p = hyps[0].p
        if id(p) in used:
            continue
        c = p.arc['c']
        unmatched.append({'keys': [p.d['k']] if p.d.get('k') else [], 'at': [round(float(c[0]), 3), round(float(c[1]), 3)]})
    total = float(fl.T.get('total', secs)) + t_ex           # extras() counts too (R4-7)
    out = {'records': recs, 'seconds': round(secs, 2), 'slow': total > op.SLOW_FLOOR,
           'frameRowsSkipped': int(m.group(1)) if m else None, 'swingsUnmatched': unmatched, 'output': text}
    out.update(_extras_of(extras, extras_error, scaled, its, declared, twins(scaled, gk.signature)))
    return out


def exact_names(table: Mapping[str, list[str]]) -> dict[str, list[str]]:
    """A detector role table of exact layer names -> the same with glob's special characters made literal
    (geomkit.role_matcher reads a name holding * ? or [ as an fnmatch pattern; AutoCAD layer names may hold them):
    'A-WALL[1]' -> 'A-WALL[[]1]' (R1-3, R4-4). Door finder 2 only: the first finder keeps today's reading."""
    return {role: [re.sub(r'([*?\[])', r'[\1]', n) for n in names] for role, names in table.items()}


def twins(scaled: list[dict], signature) -> dict[int, list[int]]:
    """geomkit.dedupe keeps the first of the items with one signature (an item drawn twice: a block inserted twice, a
    copy in place) -> {position of a kept item in `scaled`: [positions of every item with its signature]}, for the
    kept items that have copies only (R4-3)."""
    groups: dict = {}
    for j, d in enumerate(scaled):
        groups.setdefault(signature(d), []).append(j)
    return {js[0]: js for js in groups.values() if len(js) > 1}


def _extras_of(extras: dict | None, error: str | None, scaled: list[dict], its: list[dict], declared: tuple,
               twin: dict[int, list[int]] | None = None) -> dict:
    """extras() -> the result's door finder 2 keys (the module text). extras names an item by the app reader's key
    (`d['k']`), or, for an item with none, by its index in the floor's item list `its`; both are turned back into the
    item's position in the list detect() was given (`scaled` is that list, item for item) and into its reader key.
    `twin` (twins()): the copies dedupe left out of `its`; in a symbol row's `keys` and `across`, which staff set aside
    ("Not a door", "Set aside the N lines across it"), their keys follow the kept item's (R4-3). The positions, and the
    swing and furniture lists, stay the kept items' (the builder's per-item reading is deduped the same way)."""
    empty = {'declared': list(declared), 'items': 0, 'layers': {}, 'keys': [], 'bbox': None}
    if extras is None:
        return {'doorSymbols': [], 'swingItems': [], 'furnitureItems': [], 'looseFurniture': empty,
                'extrasError': error, '_swingAt': None, '_furnitureAt': []}
    pos_of = {id(d): j for j, d in enumerate(scaled)}
    by_key = {d['k']: pos_of[id(d)] for d in its if d.get('k') is not None}
    twin = twin or {}

    def resolve(names, copies: bool = False) -> tuple[list[str], list[int]]:
        keys, at = [], []
        for x in names or []:
            if isinstance(x, str):
                j, kk = by_key.get(x), x
            else:
                d = its[int(x)]
                j, kk = pos_of[id(d)], d.get('k')
            if j is not None:
                at.append(j)
            if kk is not None:
                keys.append(str(kk))
                if copies and j is not None:
                    keys += [str(scaled[c]['k']) for c in twin.get(j, ()) if c != j and scaled[c].get('k') is not None]
        return keys, at

    rows = []
    for r in extras.get('symbolsUnmatched') or []:
        rows.append({**r, 'keys': resolve(r.get('keys'), True)[0], 'across': resolve(r.get('across'), True)[0]})
    swing_keys, swing_at = resolve(extras.get('swingItems'))
    furn_keys, furn_at = resolve(extras.get('furnitureItems'))
    layers = collections.Counter(scaled[j]['lay'] for j in furn_at)
    pts = [q for j in furn_at for q in (scaled[j].get('pts') or [p for lp in scaled[j].get('loops') or [] for p in lp])]
    bbox = ([round(float(min(p[0] for p in pts)), 3), round(float(min(p[1] for p in pts)), 3),
             round(float(max(p[0] for p in pts)), 3), round(float(max(p[1] for p in pts)), 3)] if pts else None)
    loose = {'declared': list(declared), 'items': len(furn_at), 'layers': dict(sorted(layers.items())), 'keys': furn_keys,
             'bbox': bbox}
    return {'doorSymbols': rows, 'swingItems': swing_keys, 'furnitureItems': furn_keys, 'looseFurniture': loose,
            'extrasError': None, '_swingAt': sorted(set(swing_at)), '_furnitureAt': sorted(set(furn_at))}
