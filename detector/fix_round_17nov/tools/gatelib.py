"""Shared code of the door finder's gate tools (prepare_data, run_gate, synthetic, stress, sweep).

Nothing here names a drawing, a scratch folder or a project path: every path comes from the caller (a command-line
argument, or OPENINGS_DATA for the detector's own cache reader).

Main pieces
  load_detector(path, tag, source=None)   a detector file (openings.py, openings_v2.py, a stand-in) loaded by path as its
                                          own module object. It imports `geomkit` and `prims` by plain name, as
                                          openings.py does; each load gets the copies beside it, and the plain names
                                          are taken out of sys.modules again, so two detectors in one process never
                                          share them.
  Inputs(data)                            the data folder made by prepare_data.py (gate_inputs.json, the caches, the
                                          mappings, the keys and the scorer copy).
  run_mapping(mod, mp, cache, ...)        one mapping run in process, as the detector's own run() does it: area tags,
                                          units, dedupe, Floor, detect_floor (with furniture_layers when the detector
                                          takes them), finish, and optionally extras().
  compare_floor(A, B)                     every record of two runs compared in every field at 1 mm.
  score_group(scorer, key, records)       score.py's own score() on a group of floors.
  check_extras(ex)                        the rows of extras() against DR-2.8's table.
"""
import contextlib, copy, hashlib, importlib.util, inspect, io, itertools, json, math, os, pickle, random, re, sys, time
from pathlib import Path

sys.dont_write_bytecode = True

PLAIN = ('geomkit', 'prims')                       # the names a detector imports by plain name
TOL = 0.001                                        # the record compare: 1 mm (and 0.001 on every other number)
RULE_LETTERS = 'abcdef'
_count = itertools.count(1)


# ------------------------------------------------------------------------------------------------ small helpers
def utf8_stdout():
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding='utf-8')
        except Exception:
            pass


def sha1_file(p):
    h = hashlib.sha1()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


def read_json(p):
    return json.loads(Path(p).read_text(encoding='utf-8'))


def write_json(p, obj, indent=1):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    Path(p).write_text(json.dumps(obj, indent=indent, ensure_ascii=False, default=_json_default), encoding='utf-8')


def _json_default(o):
    try:
        import numpy as np
        if isinstance(o, np.generic): return o.item()
        if isinstance(o, np.ndarray): return o.tolist()
    except Exception:
        pass
    if isinstance(o, (set, frozenset)): return sorted(o)
    if isinstance(o, tuple): return list(o)
    if isinstance(o, Path): return str(o)
    return repr(o)


def jsonable(obj):
    """obj through a JSON round trip (numpy numbers and tuples become plain JSON), as a script-mode output would be."""
    return json.loads(json.dumps(obj, default=_json_default))


def now_utc():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def centre(o):
    return ((o['a'][0] + o['b'][0]) / 2, (o['a'][1] + o['b'][1]) / 2)


def width(o):
    return math.dist(o['a'], o['b'])


def direction_deg(o):
    return math.degrees(math.atan2(o['b'][1] - o['a'][1], o['b'][0] - o['a'][0])) % 180


def same_wall(o, q, deg=15.0):
    if width(o) < 1e-6 or width(q) < 1e-6: return True
    d = abs(direction_deg(o) - direction_deg(q)) % 180
    return min(d, 180 - d) <= deg


def fmt_pt(p, nd=3):
    return '(' + ', '.join(f'{v:.{nd}f}' for v in p) + ')' if p is not None else '-'


def rules_text(rules):
    return ''.join(sorted(rules)) if rules else '(none)'


# ------------------------------------------------------------------------------------------------ loading detectors
def find_tools_dir(here):
    """The tools/ folder holding prims.py, from the detector's folder upward (as openings.py looks for it)."""
    for up in [here] + list(here.parents):
        if (up / 'tools' / 'prims.py').exists(): return up / 'tools'
    return None


def load_detector(path, tag='det', source=None):
    """Load a detector file by path as a module object of its own. `source` (optional) is used instead of the file's
    text, with __file__ still the file's path, so the copies of geomkit and prims beside it are found (the sweep uses
    this for a patched constant). The module gets `_gate` = {path, sha1, geomkit, prims, geomkitSha1, primsSha1}."""
    path = Path(path).resolve()
    if not path.is_file(): raise FileNotFoundError(f'no detector file {path}')
    here = path.parent
    tools = find_tools_dir(here)
    name = f'gate_{tag}_{next(_count)}'
    saved_mods = {k: sys.modules.pop(k) for k in PLAIN if k in sys.modules}
    saved_path = list(sys.path)
    sys.path[:0] = [str(here)] + ([str(tools)] if tools else [])
    try:
        spec = importlib.util.spec_from_file_location(name, str(path))
        mod = importlib.util.module_from_spec(spec)
        sys.modules[name] = mod
        if source is None:
            spec.loader.exec_module(mod)
        else:
            mod.__file__ = str(path)
            exec(compile(source, str(path), 'exec'), mod.__dict__)
        gk, pr = sys.modules.get('geomkit'), sys.modules.get('prims')
    except BaseException:
        sys.modules.pop(name, None)
        raise
    finally:
        for k in PLAIN: sys.modules.pop(k, None)
        sys.modules.update(saved_mods)
        sys.path[:] = saved_path
    info = {'path': str(path), 'sha1': sha1_file(path) if source is None else hashlib.sha1(source.encode('utf-8')).hexdigest(),
            'geomkit': getattr(gk, '__file__', None), 'prims': getattr(pr, '__file__', None)}
    info['geomkitSha1'] = sha1_file(info['geomkit']) if info['geomkit'] else None
    info['primsSha1'] = sha1_file(info['prims']) if info['prims'] else None
    mod._gate = info
    return mod


def load_module(path, tag='mod'):
    """A plain helper module (score.py, the app's roles.py) by path, under a private name."""
    path = Path(path).resolve()
    name = f'gate_{tag}_{next(_count)}'
    spec = importlib.util.spec_from_file_location(name, str(path))
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def accepts_furniture(mod):
    try:
        return 'furniture_layers' in inspect.signature(mod.detect_floor).parameters
    except (TypeError, ValueError):
        return False


def has_rules(mod):
    return isinstance(getattr(mod, 'RULES', None), (set, frozenset))


def assign_rules(mod, rules):
    """Switch mod's rules to exactly `rules`, changing its RULES set in place (so code holding the set sees it too)."""
    mod.RULES.clear()
    mod.RULES.update(rules)


@contextlib.contextmanager
def rules_set(mod, rules):
    """mod's RULES set to `rules` for the block, then back (no-op for a detector without RULES or when rules is None)."""
    if rules is None or not has_rules(mod):
        yield
        return
    old = set(mod.RULES)
    assign_rules(mod, rules)
    try:
        yield
    finally:
        assign_rules(mod, old)


def parse_rules(text):
    """'abcdef' / 'a,b' / 'none' / '' -> set of rule letters."""
    if text is None: return None
    t = text.strip().lower()
    if t in ('', 'none', '-'): return set()
    letters = set(t.replace(',', '').replace(' ', ''))
    bad = letters - set(RULE_LETTERS)
    if bad: raise ValueError(f'unknown rule letter(s) {sorted(bad)} (rules are {RULE_LETTERS})')
    return letters


# ------------------------------------------------------------------------------------------------ the data folder
class Inputs:
    """The data folder of prepare_data.py: gate_inputs.json names the runs, groups, keys and the scorer copy."""

    def __init__(self, data):
        self.data = Path(data).resolve()
        mf = self.data / 'gate_inputs.json'
        if not mf.exists(): raise FileNotFoundError(f'{mf} not found: make the data folder with prepare_data.py first')
        self.manifest = read_json(mf)
        self.runs = self.manifest['runs']
        self.groups = self.manifest['groups']
        self._bytes, self._maps, self._keys = {}, {}, {}
        self._scorer = None

    def run_names(self):
        return [r['run'] for r in self.runs]

    def run(self, name):
        for r in self.runs:
            if r['run'] == name: return r
        raise KeyError(f'no run {name!r} in {self.data / "gate_inputs.json"} (runs: {", ".join(self.run_names())})')

    def mapping_path(self, run):
        return self.data / self.run(run)['mapping']

    def mapping(self, run):
        if run not in self._maps: self._maps[run] = read_json(self.mapping_path(run))
        return copy.deepcopy(self._maps[run])

    def cache_bytes(self, name):
        if name not in self._bytes: self._bytes[name] = (self.data / name / 'prims.pkl').read_bytes()
        return self._bytes[name]

    def cache(self, name):
        """A fresh copy of a drawing cache (unpickled anew each call: a run may change nothing of the next)."""
        return pickle.loads(self.cache_bytes(name))

    def key(self, group):
        k = self.groups[group]['key']
        if k not in self._keys: self._keys[k] = read_json(self.data / k)
        return self._keys[k]

    def scorer(self):
        if self._scorer is None: self._scorer = load_module(self.data / self.manifest['scorer'], 'score')
        return self._scorer

    def group_of(self, run):
        return self.run(run)['group']


# ------------------------------------------------------------------------------------------------ running a mapping
def run_mapping(mod, mp, cache, want_extras=False, furniture=None, keep_floor=False, capture=True):
    """One mapping run in process, as openings.run() does it, floor by floor -> list of floor results:
    {floor, records, items, seconds (Floor + detect_floor + finish), detectSeconds (fl.T['total']), log,
     extras, extrasError, extrasSeconds[, fl, ops]}.
    furniture: the declared walls-with-furniture layers; default the mapping's 'wallsWithFurniture'. They are passed as
    detect_floor(fl, furniture_layers=...) when the detector takes that argument, else not at all (v1)."""
    units = mp.get('units', 'mm')
    if units not in mod.UNITS: raise ValueError(f'unknown units {units!r} (allowed: {", ".join(mod.UNITS)})')
    scale = mod.UNITS[units]
    roles = mod.role_matcher(mp['layers'])
    tag = mod.area_tagger(mp['areas']) if mp.get('areas') else (lambda d: d.get('area'))
    if furniture is None: furniture = tuple(mp.get('wallsWithFurniture', ()))
    out = []
    for area, fname in mp['floors'].items():
        items = [d for d in cache['items'] if tag(d) == area]
        if scale != 1.0: items = [mod.scaled(d, scale) for d in items]
        items = mod.dedupe(items)
        buf = io.StringIO()
        res = {'floor': fname, 'items': len(items)}
        with contextlib.ExitStack() as stack:
            if capture:
                stack.enter_context(contextlib.redirect_stdout(buf))
                stack.enter_context(contextlib.redirect_stderr(buf))
            t0 = time.perf_counter()
            fl = mod.Floor(fname, items, cache['layers'], roles, 1.0)
            ops = mod.detect_floor(fl, furniture_layers=tuple(furniture)) if accepts_furniture(mod) else mod.detect_floor(fl)
            recs = mod.finish(fl, ops, fname)
            res['seconds'] = time.perf_counter() - t0
            res['detectSeconds'] = float(getattr(fl, 'T', {}).get('total', float('nan')))
            res['records'] = jsonable(recs)
            res['extras'], res['extrasError'], res['extrasSeconds'] = None, None, None
            if want_extras and callable(getattr(mod, 'extras', None)):
                t1 = time.perf_counter()
                try:
                    res['extras'] = jsonable(mod.extras(fl, ops))
                except Exception as e:  # noqa: BLE001 - reported, the gate fails on it
                    res['extrasError'] = f'{type(e).__name__}: {e}'
                res['extrasSeconds'] = time.perf_counter() - t1
        res['log'] = buf.getvalue()
        if keep_floor: res['fl'], res['ops'] = fl, ops
        out.append(res)
    return out


# ------------------------------------------------------------------------------------------------ the frame-rows warning
# The app recognises the FRAME_ROWS_MAX warning by its wording (app/services/builder/walkthrough_builder/build/detect.py:25-26):
FRAME_ROWS_RE = re.compile(r'WARNING .*?: (\d+) small shapes stand against walls \(more than \d+\); frame-only sliding units '
                           r'are not looked for')


def frame_rows_message(mod):
    """A tiny floor (one wall, one small closed shape beside it) run with FRAME_ROWS_MAX set to 0 for the call, so the
    frame-rows warning fires -> the text the detector printed."""
    items = [{'t': 'LINE', 'lay': 'W', 'pts': [[0.0, 0.0], [3.0, 0.0]], 'closed': False, 'lt': 'BYLAYER'},
             {'t': 'LINE', 'lay': 'W', 'pts': [[0.0, 0.1], [3.0, 0.1]], 'closed': False, 'lt': 'BYLAYER'},
             {'t': 'LWPOLYLINE', 'lay': 'D', 'pts': [[1.0, 0.2], [1.05, 0.2], [1.05, 0.25], [1.0, 0.25]], 'closed': True, 'lt': 'BYLAYER'}]
    roles = mod.role_matcher({'wall': ['W'], 'door': ['D']})
    old = mod.FRAME_ROWS_MAX
    buf = io.StringIO()
    mod.FRAME_ROWS_MAX = 0
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            fl = mod.Floor('gate:frame-rows', mod.dedupe(items), {'W': 'Continuous', 'D': 'Continuous'}, roles, 1.0)
            ops = mod.detect_floor(fl)
            mod.finish(fl, ops, 'gate:frame-rows')
    finally:
        mod.FRAME_ROWS_MAX = old
    return buf.getvalue()


# ------------------------------------------------------------------------------------------------ the 1 mm compare
def same_value(x, y, tol=TOL):
    """Equal within tol for numbers (any nesting of lists / dicts); exact for text, booleans and null."""
    if isinstance(x, bool) or isinstance(y, bool):
        return type(x) is type(y) and x == y
    if x is None or y is None or isinstance(x, str) or isinstance(y, str):
        return x == y
    if isinstance(x, (int, float)) and isinstance(y, (int, float)):
        if math.isnan(x) or math.isnan(y): return math.isnan(x) and math.isnan(y)
        return abs(x - y) <= tol + 1e-12
    if isinstance(x, (list, tuple)) and isinstance(y, (list, tuple)):
        return len(x) == len(y) and all(same_value(a, b, tol) for a, b in zip(x, y))
    if isinstance(x, dict) and isinstance(y, dict):
        return set(x) == set(y) and all(same_value(x[k], y[k], tol) for k in x)
    return x == y


def diff_fields(o, q, tol=TOL, skip=('id',)):
    return sorted(k for k in set(o) | set(q) if k not in skip and not same_value(o.get(k, '<missing>'), q.get(k, '<missing>'), tol))


def _brief(o):
    c = centre(o)
    return {'id': o.get('id'), 'kind': o.get('kind'), 'subtype': o.get('subtype'), 'at': [round(c[0], 3), round(c[1], 3)],
            'width': o.get('width'), 'a': o.get('a'), 'b': o.get('b')}


def compare_floor(A, B, tol=TOL):
    """Records of one floor, run A (before) against run B (after). Identical records (every field within tol, the id
    apart) pair first; then the rest pair by place (centre within max(0.30 m, 0.30 w) and the same wall direction within
    15 degrees, nearest first: score.py's rule). -> {identical (bool: the two lists equal, ids and order included),
    same, renumbered [..], changed [..], evidenceOnly [..], removed [..], added [..]}.
    changed / evidenceOnly entries: {before, after, fields, values {field: [before, after]}}."""
    out = {'identical': same_value(A, B, 0.0), 'same': 0, 'renumbered': [], 'changed': [], 'evidenceOnly': [], 'removed': [],
           'added': []}
    ua, ub = set(), set()
    # identical records first, the same id preferred
    for i, o in enumerate(A):
        hit = None
        for j, q in enumerate(B):
            if j in ub: continue
            if not diff_fields(o, q, tol):
                if q.get('id') == o.get('id'): hit = j; break
                if hit is None: hit = j
        if hit is not None:
            ua.add(i); ub.add(hit)
            out['same'] += 1
            if B[hit].get('id') != o.get('id'): out['renumbered'].append([o.get('id'), B[hit].get('id')])
    cand = []
    for i, o in enumerate(A):
        if i in ua: continue
        for j, q in enumerate(B):
            if j in ub: continue
            d = math.dist(centre(o), centre(q))
            if d <= max(0.30, 0.30 * width(o)) and same_wall(o, q): cand.append((d, i, j))
    cand.sort()
    for d, i, j in cand:
        if i in ua or j in ub: continue
        ua.add(i); ub.add(j)
        o, q = A[i], B[j]
        fs = diff_fields(o, q, tol)
        e = {'before': _brief(o), 'after': _brief(q), 'fields': fs, 'values': {k: [o.get(k), q.get(k)] for k in fs}}
        (out['evidenceOnly'] if fs == ['evidence'] else out['changed']).append(e)
    out['removed'] = [_brief(o) for i, o in enumerate(A) if i not in ua]
    out['added'] = [_brief(q) for j, q in enumerate(B) if j not in ub]
    return out


def changes_of(cmp, run, floor):
    """The compare of one floor as a flat list of changes {run, floor, change, kinds, at [..], fields, ...}."""
    out = []
    for e in cmp['removed']:
        out.append({'run': run, 'floor': floor, 'change': 'removed', 'kinds': [e['kind']], 'at': [e['at']], 'before': e, 'after': None, 'fields': []})
    for e in cmp['added']:
        out.append({'run': run, 'floor': floor, 'change': 'added', 'kinds': [e['kind']], 'at': [e['at']], 'before': None, 'after': e, 'fields': []})
    for typ in ('changed', 'evidenceOnly'):
        for e in cmp[typ]:
            out.append({'run': run, 'floor': floor, 'change': typ, 'kinds': sorted({e['before']['kind'], e['after']['kind']}),
                        'at': [e['before']['at'], e['after']['at']], 'before': e['before'], 'after': e['after'], 'fields': e['fields'],
                        'values': e['values']})
    return out


def change_line(c):
    b, a = c.get('before'), c.get('after')
    if c['change'] == 'removed':
        return f"removed {b['id']} {b['kind']} {str(b['subtype'])[:28]} at {fmt_pt(b['at'])} w {b['width']}"
    if c['change'] == 'added':
        return f"added   {a['id']} {a['kind']} {str(a['subtype'])[:28]} at {fmt_pt(a['at'])} w {a['width']}"
    vals = []
    for k in c['fields']:
        x, y = c['values'][k]
        if k == 'evidence':
            vals.append(f"evidence -{sorted(set(x or []) - set(y or []))} +{sorted(set(y or []) - set(x or []))}")
        else:
            vals.append(f'{k} {x} -> {y}')
    tag = 'evidence' if c['change'] == 'evidenceOnly' else 'changed'
    return f"{tag:7s} {b['id']}->{a['id']} {b['kind']}->{a['kind']} at {fmt_pt(b['at'])} w {b['width']}->{a['width']}: " + '; '.join(vals)


# ------------------------------------------------------------------------------------------------ the exceptions list
def load_exceptions(path):
    if path is None: return []
    ex = read_json(path)
    rows = ex['exceptions'] if isinstance(ex, dict) else ex
    for k, e in enumerate(rows):
        for f in ('floor', 'at', 'change', 'rule'):
            if f not in e and not (f == 'rule' and 'rules' in e): raise ValueError(f'exception {k} ({e.get("id")}): missing {f!r}')
    return rows


def exception_rules(e):
    r = e.get('rules') or e.get('rule')
    return set(r) if isinstance(r, (list, tuple)) else set(str(r).replace(',', '').replace(' ', ''))


def covers(e, c, active_rules, pending=False):
    """Does exception e cover change c? Same floor, the run (or one of the runs) when the entry names any, the change
    type allowed, a kind of the record allowed (when the entry names kinds), within tol of its place, the changed fields
    within the entry's fields (when it names any), and one of its rules on (when the candidate's rules are known).
    Only accepted entries cover ("status" missing or "accepted"); pending=True asks instead whether a PENDING entry (one
    listed for the auditors, not yet accepted) matches it."""
    if (e.get('status', 'accepted') == 'accepted') == pending: return False
    if e['floor'] != c['floor']: return False
    runs = e.get('runs') or ([e['run']] if e.get('run') else None)
    if runs and c['run'] not in runs: return False
    types = e['change'] if isinstance(e['change'], list) else [e['change']]
    if c['change'] not in types: return False
    if e.get('kind'):
        kinds = e['kind'] if isinstance(e['kind'], list) else [e['kind']]
        if not set(c['kinds']) & set(kinds): return False
    tol = e.get('tol', 0.3)
    if not any(math.dist(p, e['at']) <= tol for p in c['at']): return False
    if e.get('fields') and c['change'] in ('changed', 'evidenceOnly') and not set(c['fields']) <= set(e['fields']): return False
    if active_rules is not None and not (exception_rules(e) & set(active_rules)): return False
    return True


# ------------------------------------------------------------------------------------------------ scoring
def score_group(scorer, key, records):
    rep = scorer.score(key, {'openings': records})
    t = rep['total']
    floors = {f: {'right': v.get('right', 0), 'keyCount': v['keyCount'], 'extras': len(v['extra']), 'missed': [m['key'] for m in v['missed']],
                  'wrong': [p['key'] for p in v['pairs'] if not p['right']], 'extra': [[x['det'], x['kind'], x['at'], x['width']] for x in v['extra']],
                  'optionalFound': len(v.get('optionalFound', [])), 'optionalKeys': v.get('optionalKeys', 0)}
              for f, v in rep['floors'].items()}
    return {'right': t['right'], 'keyCount': t['keyCount'], 'extras': sum(len(v['extra']) for v in rep['floors'].values()),
            'floors': floors, 'report': rep}


# ------------------------------------------------------------------------------------------------ extras() rows
ROW_FIELDS = ('kind', 'keys', 'layer', 'role', 'hinge', 'closed', 'open', 'r', 'sweep', 'leaf', 'span', 'at', 'bbox', 'nearWall',
              'nearOpening', 'across', 'why')
ROW_KINDS = ('swing', 'sliding leaf', 'folded leaves')
ROW_ROLES = ('door', 'window', 'glass', 'none')
ROW_WHY = ('undecided', 'no-leaf', 'size', 'leaves-short', 'unbounded', 'glass-screen', 'pair-alone', 'one-line-screen', 'cut', 'no-gap')
EXTRAS_KEYS = ('symbolsUnmatched', 'swingItems', 'furnitureItems')


def _is_pt(p):
    return isinstance(p, (list, tuple)) and len(p) == 2 and all(isinstance(v, (int, float)) and math.isfinite(v) for v in p)


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def check_extras(ex, declared=False):
    """Problems of one floor's extras() result against DR-2.8 (a list of text; empty when it conforms)."""
    probs = []
    if not isinstance(ex, dict): return [f'extras() returned {type(ex).__name__}, not a dict']
    for k in EXTRAS_KEYS:
        if k not in ex: probs.append(f'missing {k!r}')
    extra_keys = set(ex) - set(EXTRAS_KEYS)
    if extra_keys: probs.append(f'unexpected keys {sorted(extra_keys)}')
    for k in ('swingItems', 'furnitureItems'):
        if k in ex and not isinstance(ex[k], list): probs.append(f'{k} is {type(ex[k]).__name__}, not a list')
    if not declared and ex.get('furnitureItems'): probs.append(f'furnitureItems has {len(ex["furnitureItems"])} keys with nothing declared (must be [])')
    rows = ex.get('symbolsUnmatched', [])
    if not isinstance(rows, list): return probs + ['symbolsUnmatched is not a list']
    for n, r in enumerate(rows):
        where = f'row {n}'
        if not isinstance(r, dict): probs.append(f'{where}: not an object'); continue
        miss = [f for f in ROW_FIELDS if f not in r]
        if miss: probs.append(f'{where}: missing {miss}')
        more = sorted(set(r) - set(ROW_FIELDS))
        if more: probs.append(f'{where}: unexpected fields {more}')
        kind = r.get('kind')
        if kind not in ROW_KINDS: probs.append(f'{where}: kind {kind!r}')
        if r.get('role') not in ROW_ROLES: probs.append(f'{where}: role {r.get("role")!r}')
        if r.get('why') not in ROW_WHY: probs.append(f'{where}: why {r.get("why")!r}')
        if not isinstance(r.get('keys'), list): probs.append(f'{where}: keys is not a list')
        if not _is_pt(r.get('at')): probs.append(f'{where}: at {r.get("at")!r} is not a point')
        if not _is_num(r.get('r')): probs.append(f'{where}: r {r.get("r")!r}')
        if not (isinstance(r.get('leaf'), bool) or (kind != 'swing' and r.get('leaf') is None)):
            probs.append(f'{where}: leaf {r.get("leaf")!r} is not true/false')
        if kind != 'swing' and not (r.get('sweep') is None or _is_num(r.get('sweep'))): probs.append(f'{where}: sweep {r.get("sweep")!r}')
        if kind == 'swing':
            if not _is_pt(r.get('hinge')): probs.append(f'{where}: a swing needs its hinge (the arc centre)')
            for f in ('closed', 'open'):
                if r.get(f) is not None and not _is_pt(r.get(f)): probs.append(f'{where}: {f} {r.get(f)!r}')
            if (r.get('closed') is None) != (r.get('open') is None): probs.append(f'{where}: closed and open must be both set or both null')
            if not _is_num(r.get('sweep')): probs.append(f'{where}: sweep {r.get("sweep")!r}')
        elif kind in ('sliding leaf', 'folded leaves'):
            for f in ('hinge', 'closed', 'open'):
                if r.get(f) is not None: probs.append(f'{where}: {f} must be null for a {kind}')
        sp = r.get('span')
        if sp is not None and not (isinstance(sp, (list, tuple)) and len(sp) == 2 and all(_is_pt(p) for p in sp)):
            probs.append(f'{where}: span {sp!r}')
        if kind == 'swing' and sp is not None and r.get('closed') is None: probs.append(f'{where}: span set on an undecided swing')
        if kind == 'sliding leaf' and sp is None: probs.append(f'{where}: a sliding leaf has a span (its ends)')
        ac = r.get('across')
        if not isinstance(ac, list): probs.append(f'{where}: across is not a list')
        elif sp is None and ac: probs.append(f'{where}: across must be [] when span is null')
        bb = r.get('bbox')
        if not (isinstance(bb, (list, tuple)) and len(bb) == 4 and all(_is_num(v) for v in bb)):
            probs.append(f'{where}: bbox {bb!r}')
        else:
            if bb[2] - bb[0] < 1.5 - 1e-6 or bb[3] - bb[1] < 1.5 - 1e-6: probs.append(f'{where}: bbox under 1.5 m ({bb[2] - bb[0]:.3f} x {bb[3] - bb[1]:.3f})')
            if _is_pt(r.get('at')) and not (bb[0] - 1e-6 <= r['at'][0] <= bb[2] + 1e-6 and bb[1] - 1e-6 <= r['at'][1] <= bb[3] + 1e-6):
                probs.append(f'{where}: at lies outside bbox')
        for f in ('nearWall', 'nearOpening'):
            if r.get(f) is not None and not (_is_num(r.get(f)) and r.get(f) >= 0): probs.append(f'{where}: {f} {r.get(f)!r}')
        if r.get('why') == 'cut' and kind != 'swing': probs.append(f'{where}: why cut on a {kind}')
        if r.get('why') == 'no-gap' and kind != 'folded leaves': probs.append(f'{where}: why no-gap on a {kind}')
    return probs


def count_rows(ex):
    """{kind: {role: n}}, {why: n}, and the item counts of one extras() result."""
    by, why = {}, {}
    for r in (ex or {}).get('symbolsUnmatched', []) or []:
        if not isinstance(r, dict): continue
        by.setdefault(str(r.get('kind')), {}).setdefault(str(r.get('role')), 0)
        by[str(r.get('kind'))][str(r.get('role'))] += 1
        why[str(r.get('why'))] = why.get(str(r.get('why')), 0) + 1
    return {'rows': sum(sum(v.values()) for v in by.values()), 'byKindRole': by, 'byWhy': why,
            'swingItems': len((ex or {}).get('swingItems', []) or []), 'furnitureItems': len((ex or {}).get('furnitureItems', []) or [])}


# ------------------------------------------------------------------------------------------------ cache transforms (stress)
def map_items(cache, f):
    """Apply f(x, y) -> (x, y) to every point of every item in place: pts, hatch loops, insert points."""
    for d in cache['items']:
        if 'pts' in d: d['pts'] = [list(f(x, y)) for x, y in d['pts']]
        if 'loops' in d: d['loops'] = [[list(f(x, y)) for x, y in l] for l in d['loops']]
        if 'ins' in d: d['ins'] = list(f(*d['ins']))
    return cache


def jitter_preserving(cache, amp, seed):
    """Coincidence-preserving jitter: every distinct point (to 1e-6 m) moves by one seeded random offset in
    [-amp, amp]^2 wherever it occurs, so lines that meet still meet."""
    rnd, memo = random.Random(seed), {}

    def f(x, y):
        k = (round(x, 6), round(y, 6))
        if k not in memo: memo[k] = (rnd.uniform(-amp, amp), rnd.uniform(-amp, amp))
        return (x + memo[k][0], y + memo[k][1])
    return map_items(cache, f)


def jitter_independent(cache, amp, seed):
    """Independent jitter: every vertex of every item moves on its own (a ring's closing point keeps its first point's
    offset, so closed outlines stay closed)."""
    rnd = random.Random(seed)

    def jl(pts):
        out, first = [], None
        for k, (x, y) in enumerate(pts):
            if k > 0 and first is not None and len(pts) > 2 and k == len(pts) - 1 and (x, y) == tuple(pts[0]):
                out.append([x + first[0], y + first[1]]); continue
            o = (rnd.uniform(-amp, amp), rnd.uniform(-amp, amp))
            if k == 0: first = o
            out.append([x + o[0], y + o[1]])
        return out
    for d in cache['items']:
        if 'pts' in d: d['pts'] = jl(d['pts'])
        if 'loops' in d: d['loops'] = [jl(l) for l in d['loops']]
        if 'ins' in d: d['ins'] = [d['ins'][0] + rnd.uniform(-amp, amp), d['ins'][1] + rnd.uniform(-amp, amp)]
    return cache


def cut_lines(cache):
    """Every LINE item cut in two at its middle (two LINE items, same attributes)."""
    out = []
    for d in cache['items']:
        if d.get('t') == 'LINE' and len(d.get('pts', [])) == 2:
            (x0, y0), (x1, y1) = d['pts']
            m = [(x0 + x1) / 2, (y0 + y1) / 2]
            d1, d2 = dict(d), dict(d)
            d1['pts'], d2['pts'] = [[x0, y0], m], [m, [x1, y1]]
            out += [d1, d2]
        else:
            out.append(d)
    cache['items'] = out
    return cache
