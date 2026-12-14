"""BuildSettings -> the numbers the builder computes with (docs/upload/DESIGN.md U-10.4).

`float()` on every metre value read from the settings (levels, wall heights, slab thickness, the defaults, door and
window heights, offsets, pads, boxes, fix points) and `int()` on the mm furniture heights and bases, before any
arithmetic: the browser sends `0` for a typed `0.00` (JSON.stringify(0) is "0"), the bank's model bytes carry `0.0`,
`3.7` and `1.0`, and the prototype's R3 keeps an int an int, so without this the golden breaks. Missing optional parts
take the bank's defaults (U-10.4). The settings given are never changed: a coerced deep copy is returned.

The rooms milestone (docs/rooms/DESIGN.md R-1.2, R-6.2, R-12.4; owner R1): the three options `slabs`, `ceilings`,
`stairs`, a missing key filled with the OLD rule (contracts.OLD_RULES), so every settings document of before builds
exactly as it did; `floors[].ceilingHeight` (None: the default rule; read only with the new rule); the three new fix
lists `closings`, `rooms`, `stairs` kept (their points coerced, their choices checked, a missing choice = the plain
one), empty when missing; and a set-aside's `floorPast` as a bool (missing: false, the line still bounds the floor).

The door finder's second round (docs/doors/DESIGN.md DR-3.1, DR-3.2.6, DR-3.5, DR-3.7, DR-6.2; owner O1): the option
`openings` ('v1' | 'v2'), a missing or null one filled with the first finder (contracts.OLD_FINDER), so every settings
document of before builds with it, byte for byte; `wallsWithFurniture` kept as a list of layer names (empty when
missing); a room fix's `of` (RoomFixMemory) kept when given: its area a float, its names text, `c` a point, its source
text (missing or null: kept as it is, and the fix is not checked); and `fixes.addedOpenings` (AddedOpening) kept, its
points and heights coerced and its kind checked, the key written only when the list is not empty (C2-10: until this
round the six named lists were rebuilt and any other list was dropped without a word).
"""
from __future__ import annotations

import copy

from ..contracts import OLD_FINDER, OLD_LIGHTS, OLD_RULES
from .errors import BuildError

DEFAULTS = {'doorHead': 2.1, 'windowSill': 0.9, 'windowHead': 2.1, 'railingHeight': 1.1, 'slabThickness': 0.25,
            'singleLineHeight': 1.0}
FURNITURE = {'heights': {}, 'bases': {}, 'words': {}, 'skip': [], 'minSize': 0.08, 'minDepth': None, 'looseLayers': [],
             'pieceLayer': 'insert'}
OPTIONS = {'revitWallTypes': 'auto', 'parapets': 'auto', 'objectClosures': True, 'liftShafts': True, 'plinth': 'auto',
           'outlineWalls': 'off', 'offset': 'auto', **OLD_RULES, **OLD_FINDER, **OLD_LIGHTS}
#: step FV (FV-3.7): the light fittings are read only with options.lights 'read'; missing or null: none (today's build)
LIGHTS_VALUES = (None, 'read')
RULE_VALUES = {'slabs': ('closed-rooms', 'network'), 'ceilings': ('off', 'auto'), 'stairs': ('lines', 'climb'),
               'openings': ('v1', 'v2')}
#: an added opening's kinds (DR-3.2.6: passages are not cut)
ADDED_KINDS = ('door', 'window')
#: the choices of the new fixes (R-6.2): field -> (allowed, what a missing one means)
FIX_CHOICES = {'closings': {'use': (('line', 'none'), 'line')},
               'rooms': {'slab': (('auto', 'none', 'floor'), 'auto'), 'ceiling': (('auto', 'none'), 'auto')},
               'stairs': {'use': (('auto', 'lines', 'climb'), 'auto')}}


def _f(v, what):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise BuildError('bad_settings', f'{what} is not a number: {v!r}')
    return float(v)


def _opt_f(v, what):
    return None if v is None else _f(v, what)


def _vec(v, what):
    if not isinstance(v, (list, tuple)) or len(v) != 2:
        raise BuildError('bad_settings', f'{what} is not a point [x, y]')
    return [_f(v[0], what), _f(v[1], what)]


def coerce(settings: dict) -> dict:
    s = copy.deepcopy(settings)
    if not isinstance(s, dict):
        raise BuildError('bad_settings', 'the build settings are not an object')
    s['defaults'] = {k: _f({**DEFAULTS, **(s.get('defaults') or {})}[k], f'defaults.{k}') for k in DEFAULTS}
    fu = {**FURNITURE, **(s.get('furniture') or {})}
    for what in ('heights', 'bases'):
        out = {}
        for kind, v in (fu.get(what) or {}).items():
            if str(kind).startswith('_'):
                continue
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                raise BuildError('bad_settings', f'furniture.{what}.{kind} is not a number of mm: {v!r}')
            out[kind] = int(v)
        fu[what] = out
    fu['minSize'] = _f(fu['minSize'], 'furniture.minSize')
    fu['minDepth'] = _opt_f(fu.get('minDepth'), 'furniture.minDepth')
    fu['words'] = {k: list(v) for k, v in (fu.get('words') or {}).items() if not str(k).startswith('_')}
    fu['skip'] = list(fu.get('skip') or [])
    fu['looseLayers'] = list(fu.get('looseLayers') or [])
    s['furniture'] = fu
    op = {**OPTIONS, **(s.get('options') or {})}
    if op['offset'] != 'auto':
        op['offset'] = _vec(op['offset'], 'options.offset')
    if op.get('openings') is None:                         # null: the first finder, as a missing key (DR-3.1.1)
        op['openings'] = OLD_FINDER['openings']
    for k, allowed in RULE_VALUES.items():
        if op[k] not in allowed:
            raise BuildError('bad_settings', f'options.{k} is {op[k]!r}; it is one of {", ".join(allowed)}')
    if op['lights'] not in LIGHTS_VALUES:
        raise BuildError('bad_settings', f"options.lights is {op['lights']!r}; it is 'read' or null")
    if op['slabs'] == 'closed-rooms' and (op['ceilings'] != 'off' or op['stairs'] != 'lines'):
        raise BuildError('bad_settings', 'ceilings and climbable stairs need floor plates from the wall network')
    s['options'] = op
    s['wallsWithFurniture'] = _names(s.get('wallsWithFurniture'), 'wallsWithFurniture')
    s['vocabulary'] = dict(s.get('vocabulary') or {})
    floors = s.get('floors') or []
    for i, f in enumerate(floors):
        w = f'floors[{i}]'
        f['level'] = _f(f.get('level'), f'{w}.level')
        f['wallHeight'] = _f(f.get('wallHeight'), f'{w}.wallHeight')
        for k in ('slabThickness', 'doorHead', 'windowSill', 'windowHead'):
            f[k] = _opt_f(f.get(k), f'{w}.{k}')
        if op['slabs'] == 'network':                       # read only with the new rule (an old-rule floor is as before)
            f['ceilingHeight'] = _opt_f(f.get('ceilingHeight'), f'{w}.ceilingHeight')
        a = f.get('area') or {'kind': 'wholeFile'}
        if a.get('kind') == 'box':
            a = {'kind': 'box', 'bbox': [_f(v, f'{w}.area.bbox') for v in a['bbox']], 'pad': _f(a.get('pad', 0.0), f'{w}.area.pad'),
                 'match': a.get('match', 'all')}
        else:
            a = {'kind': 'wholeFile'}
        f['area'] = a
        al = f.get('align') or {'method': 'auto'}
        if al.get('method') == 'points':
            al = {'method': 'points', 'pairs': [[_vec(p, f'{w}.align.pairs'), _vec(q, f'{w}.align.pairs')] for p, q in al['pairs']]}
        f['align'] = al
    s['floors'] = floors
    fx = s.get('fixes') or {}
    for o in fx.get('openings') or []:
        o['a'], o['b'] = _vec(o['a'], 'fixes.openings.a'), _vec(o['b'], 'fixes.openings.b')
        o['head'], o['sill'] = _opt_f(o.get('head'), 'fixes.openings.head'), _opt_f(o.get('sill'), 'fixes.openings.sill')
    for o in fx.get('outlineEdges') or []:
        o['a'], o['b'] = _vec(o['a'], 'fixes.outlineEdges.a'), _vec(o['b'], 'fixes.outlineEdges.b')
    for o in fx.get('closings') or []:
        o['a'], o['b'] = _vec(o['a'], 'fixes.closings.a'), _vec(o['b'], 'fixes.closings.b')
    for o in fx.get('rooms') or []:
        o['at'] = _vec(o['at'], 'fixes.rooms.at')
        name = o.get('name')
        if name is not None and not isinstance(name, str):
            raise BuildError('bad_settings', f'fixes.rooms.name is not text: {name!r}')
        o['name'] = (name or '').strip() or None
        if o.get('of') is not None:                        # DR-3.5: what the fix was made for (kept only when given)
            o['of'] = _memory(o['of'])
    for o in fx.get('addedOpenings') or []:                # DR-3.2.6 (question 2)
        if not isinstance(o, dict):
            raise BuildError('bad_settings', 'fixes.addedOpenings holds something that is not an added opening')
        o['a'], o['b'] = _vec(o.get('a'), 'fixes.addedOpenings.a'), _vec(o.get('b'), 'fixes.addedOpenings.b')
        if o.get('kind') not in ADDED_KINDS:
            raise BuildError('bad_settings', f'fixes.addedOpenings.kind is {o.get("kind")!r}; it is one of '
                                             f'{", ".join(ADDED_KINDS)}')
        o['head'] = _opt_f(o.get('head'), 'fixes.addedOpenings.head')
        o['sill'] = _opt_f(o.get('sill'), 'fixes.addedOpenings.sill')
    for o in fx.get('stairs') or []:
        o['at'] = _vec(o['at'], 'fixes.stairs.at')
        o['bottom'] = _vec(o['bottom'], 'fixes.stairs.bottom') if o.get('bottom') is not None else None
    for kind, fields in FIX_CHOICES.items():
        for o in fx.get(kind) or []:
            for field, (allowed, default) in fields.items():
                v = o.get(field)
                if v is None:
                    v = default
                if v not in allowed:
                    raise BuildError('bad_settings', f'fixes.{kind}.{field} is {v!r}; it is one of {", ".join(allowed)}')
                o[field] = v
    for o in fx.get('setAside') or []:
        if isinstance(o, dict) and 'floorPast' in o:
            o['floorPast'] = bool(o['floorPast'])
    s['fixes'] = {'setAside': list(fx.get('setAside') or []), 'openings': list(fx.get('openings') or []),
                  'outlineEdges': list(fx.get('outlineEdges') or []),
                  'closings': list(fx.get('closings') or []), 'rooms': list(fx.get('rooms') or []),
                  'stairs': list(fx.get('stairs') or [])}
    if fx.get('addedOpenings'):                            # written only when there are some (DR-3.2.6)
        s['fixes']['addedOpenings'] = list(fx['addedOpenings'])
    return s


def _names(v, what) -> list[str]:
    """A list of layer names (wallsWithFurniture), as text; missing or null: none."""
    if v is None:
        return []
    if not isinstance(v, (list, tuple)) or not all(isinstance(x, str) for x in v):
        raise BuildError('bad_settings', f'{what} is not a list of layer names')
    return [str(x) for x in v]


def _memory(of) -> dict:
    """RoomFix.of (RoomFixMemory, DR-3.5): {area, names, c, source} with the area a float, the names text, `c` a point
    (sheet m) and the source text. The API checks the values (settings_check); the builder only needs their types."""
    if not isinstance(of, dict):
        raise BuildError('bad_settings', 'fixes.rooms.of is not an object')
    names = of.get('names') or []
    if not isinstance(names, (list, tuple)) or not all(isinstance(n, str) for n in names):
        raise BuildError('bad_settings', 'fixes.rooms.of.names is not a list of names')
    source = of.get('source')
    if not isinstance(source, str):
        raise BuildError('bad_settings', f'fixes.rooms.of.source is not text: {source!r}')
    return {'area': _f(of.get('area'), 'fixes.rooms.of.area'), 'names': [str(n) for n in names],
            'c': _vec(of.get('c'), 'fixes.rooms.of.c'), 'source': source}


def check(s: dict, source_shas: set[str]) -> None:
    """What the builder needs to go on at all (the API checks the rest, settings_issues): floors, their sources, levels
    lowest first and strictly increasing, positive wall heights, unique keys."""
    floors = s['floors']
    if not floors:
        raise BuildError('no_floors', 'the settings have no floors: add one on the Floors step')
    seen = set()
    for i, f in enumerate(floors):
        if f['key'] in seen:
            raise BuildError('bad_settings', f'two floors have the key {f["key"]!r}')
        seen.add(f['key'])
        if f['source'] not in source_shas:
            raise BuildError('bad_settings', f'{f["name"]} has no drawing: pick its source on the Floors step')
        if f['wallHeight'] <= 0:
            raise BuildError('bad_settings', f'{f["name"]} has no wall height')
        if i and f['level'] <= floors[i - 1]['level']:
            raise BuildError('bad_settings', f'the floors must be listed lowest first with rising levels '
                             f'({floors[i - 1]["name"]} {floors[i - 1]["level"]:+.2f} m, {f["name"]} {f["level"]:+.2f} m)')
