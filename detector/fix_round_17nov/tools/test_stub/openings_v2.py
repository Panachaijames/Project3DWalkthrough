"""A stand-in for openings_v2.py, for testing the gate tools only: it has no door rules of its own.

It offers the shared interface of DR-2.8 on top of the first door finder: every function and constant of openings.py
(loaded by path from the file the environment variable GATE_STUB_V1 names), plus RULES, RULE_CONSTANTS,
detect_floor(fl, furniture_layers=()), extras(fl, ops) with rows as DR-2.8's table, input checks that raise ValueError,
and a run() whose output has a 'floors' block. Like v2, it sits beside byte copies of geomkit.py and tools/prims.py
and imports them by plain name. With no break switched on its records are v1's exactly.

Deliberate breaks (environment variable GATE_STUB_BREAK, comma-separated), to prove that the tools catch them:
  records    on every floor the first record is dropped, the next moved 2 mm along its wall, the first hinge flipped:
             run_gate must fail (changes not on the exceptions list)
  unstable   with rule b on, on a floor lying more than STUB_FAR from the origin the first door is dropped: the
             untransformed runs are v1's exactly (run_gate passes with --bounds baseline), stress must fail on the
             move variants
  slow       detect_floor sleeps as long again as the detection took: the speed check must fail
  rows       extras() rows lose their 'why' and get a 1 m bbox: the row check must fail
Rule-gated constants (for the sweep): STUB_MIN_PASSAGE (rule f: passages narrower than it are dropped; 0.60 drops
nothing on the eight floors, x1.2 drops the 0.67-0.71 m ones), STUB_FAR (rule b, the unstable break's distance) and
STUB_UNUSED (rule a, read by nothing: a flat sweep).
"""
import importlib.util, json, math, os, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
for up in [HERE] + list(HERE.parents):
    if (up / 'tools' / 'prims.py').exists():
        sys.path.insert(0, str(up / 'tools')); break
sys.path.insert(0, str(HERE))
import prims                                   # noqa: E402  (as openings.py: by plain name)
import geomkit as _gk                          # noqa: E402
from geomkit import *                          # noqa: E402,F401,F403

_V1_PATH = os.environ.get('GATE_STUB_V1')
if not _V1_PATH:
    raise ImportError('the gate stand-in needs GATE_STUB_V1 = the path of the first door finder (openings.py)')
_spec = importlib.util.spec_from_file_location(f'_gate_stub_v1_{os.getpid()}_{id(HERE)}', _V1_PATH)
_v1 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_v1)                  # it finds prims and geomkit (ours) in sys.modules
for _k, _v in vars(_v1).items():
    if not _k.startswith('__') and _k not in ('HERE', 'prims'): globals()[_k] = _v

RULES = set('abcdef')
STUB_UNUSED = 1.0              # rule a: read by nothing (a flat sweep)
STUB_FAR = 50000.0             # m, rule b: the unstable break's distance from the origin
STUB_MIN_PASSAGE = 0.60        # m, rule f: passages narrower than this are dropped (the narrowest on the eight floors is 0.671)
RULE_CONSTANTS = {'a': ('STUB_UNUSED',), 'b': ('STUB_FAR',), 'f': ('STUB_MIN_PASSAGE',)}


def _breaks():
    return {x.strip() for x in os.environ.get('GATE_STUB_BREAK', '').split(',') if x.strip()}


def role_matcher(layer_roles):
    try:
        return _gk.role_matcher(layer_roles)
    except SystemExit as e:
        raise ValueError(str(e)) from None


def area_tagger(areas):
    try:
        return _v1.area_tagger(areas)
    except SystemExit as e:
        raise ValueError(str(e)) from None


def detect_floor(fl, furniture_layers=()):
    for lay in tuple(furniture_layers):
        if not any('wall' in p.roles for p in fl.P if p.lay == lay):
            raise ValueError(f'walls with furniture: layer {lay!r} is not a wall-role layer')
    _v1.FRAME_ROWS_MAX, _v1.SLOW_FLOOR = FRAME_ROWS_MAX, SLOW_FLOOR      # v1's code reads its own globals
    t0 = time.perf_counter()
    ops = _v1.detect_floor(fl)
    if 'slow' in _breaks(): time.sleep(time.perf_counter() - t0)
    return ops


def _renumber(recs, floor_name):
    for k, o in enumerate(recs, 1): o['id'] = f"{floor_name.split(':')[-1]}-{k:03d}"
    return recs


def finish(fl, ops, floor_name):
    recs = _v1.finish(fl, ops, floor_name)
    br = _breaks()
    if 'f' in RULES:
        keep = [o for o in recs if not (o['kind'] == 'passage' and o['width'] < STUB_MIN_PASSAGE)]
        if len(keep) != len(recs): recs = _renumber(keep, floor_name)
    if 'records' in br and len(recs) >= 3:
        recs = recs[1:]
        o = recs[0]
        u = unit(sub(o['b'], o['a']))
        o['a'] = [round(o['a'][0] + 0.002 * u[0], 4), round(o['a'][1] + 0.002 * u[1], 4)]
        o['width'] = round(math.dist(o['a'], o['b']), 3)
        h = next((q for q in recs if q['hinge']), None)
        if h: h['hinge'] = 'b' if h['hinge'] == 'a' else 'a'
        recs = _renumber(recs, floor_name)
    if 'unstable' in br and 'b' in RULES and any(max(abs(v) for v in o['a']) > STUB_FAR for o in recs):
        d = next((k for k, o in enumerate(recs) if o['kind'] == 'door'), None)
        if d is not None: recs = _renumber(recs[:d] + recs[d + 1:], floor_name)
    return recs


def _key(p):
    return p.d.get('k', p.i)


def _role(p):
    for r in ('door', 'window', 'glass'):
        if r in p.roles: return r
    return 'none'


def _seg_dist(p, a, b):
    ab = sub(b, a); L2 = dot(ab, ab)
    t = 0.0 if L2 < 1e-12 else max(0.0, min(1.0, dot(sub(p, a), ab) / L2))
    return math.dist(p, add(a, mul(ab, t)))


def extras(fl, ops):
    """Door symbols no opening used (swings only, in this stand-in), the swing items, no furniture items."""
    used = {id(h.p) for o in ops for h in o.get('swings', [])}
    openings = [(o['a'], o['b']) for o in ops if o['kind'] in ('door', 'window')]
    rows, swing_items = [], []
    for hyps in getattr(fl, 'swings', []):
        p = hyps[0].p
        leafy = any(h.leaf for h in hyps)
        if id(p) in used or leafy:
            swing_items.append(_key(p))
            swing_items += [_key(fl.P[int(fl.SI.pid[h.leaf[0]])]) for h in hyps if h.leaf]
        if id(p) in used or not ('door' in p.roles or leafy): continue
        h = _v1.pick_swing(hyps, fl.OB)
        a = p.arc
        if h is None: why = 'undecided'
        elif not h.leaf: why = 'no-leaf'
        elif not (0.45 - EPS <= h.r <= 1.6 + EPS and 25 <= h.sweep <= 110): why = 'size'
        else: why = 'unbounded'
        at = [float(a['mid'][0]), float(a['mid'][1])]
        xs = [q[0] for q in p.pts] + [at[0] - 0.75, at[0] + 0.75]
        ys = [q[1] for q in p.pts] + [at[1] - 0.75, at[1] + 0.75]
        hinge = [float(a['c'][0]), float(a['c'][1])]
        nw = float(fl.G.dist(a['c'])) if getattr(fl, 'G', None) is not None else None
        row = {'kind': 'swing', 'keys': [_key(p)], 'layer': p.lay, 'role': _role(p), 'hinge': hinge,
               'closed': [float(v) for v in h.closed] if h else None, 'open': [float(v) for v in h.open] if h else None,
               'r': float(a['r']), 'sweep': float(a['sweep']), 'leaf': bool(leafy),
               'span': [hinge, [float(v) for v in h.closed]] if h else None, 'at': at,
               'bbox': [min(xs), min(ys), max(xs), max(ys)],
               'nearWall': nw if nw is not None and nw < 1e9 else None,
               'nearOpening': min((_seg_dist(hinge, x, y) for x, y in openings), default=None), 'across': [], 'why': why}
        if 'rows' in _breaks():
            del row['why']
            row['bbox'] = [at[0] - 0.5, at[1] - 0.5, at[0] + 0.5, at[1] + 0.5]
        rows.append(row)
    return {'symbolsUnmatched': rows, 'swingItems': sorted(set(swing_items), key=str), 'furnitureItems': []}


def run(mapping_path, out_path, png_dir=None):
    mp = json.loads(Path(mapping_path).read_text(encoding='utf-8'))
    units = mp.get('units', 'mm')
    if units not in UNITS: raise ValueError(f'unknown units {units!r} in {mapping_path} (allowed: {", ".join(UNITS)})')
    t0 = time.time()
    D = prims.load(mp['cache'])
    scale = UNITS[units]
    roles = role_matcher(mp['layers'])
    tag = area_tagger(mp['areas']) if mp.get('areas') else (lambda d: d.get('area'))
    furn = tuple(mp.get('wallsWithFurniture', ()))
    result, floors = [], {}
    for area, floor_name in mp['floors'].items():
        items = [d for d in D['items'] if tag(d) == area]
        if scale != 1.0: items = [scaled(d, scale) for d in items]
        items = dedupe(items)
        fl = Floor(floor_name, items, D['layers'], roles, 1.0)
        ops = detect_floor(fl, furniture_layers=furn)
        res = finish(fl, ops, floor_name)
        ex = extras(fl, ops)
        keys = {k for r in ex['symbolsUnmatched'] for k in r['keys']} | set(ex['swingItems'])
        ex['handles'] = {str(k): fl.P[k].h for k in sorted(keys, key=str) if isinstance(k, int)}
        floors[floor_name] = ex
        result += res
        print(f'{floor_name}: {len(res)} openings  {fl.T["total"]:.1f} s')
    Path(out_path).write_text(json.dumps({'openings': result, 'mapping': str(mapping_path), 'floors': floors}, indent=1), encoding='utf-8')
    print(f'total {time.time() - t0:.1f} s -> {out_path}')
