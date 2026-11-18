"""The door finder's development gate (DR-7.2, DR-7.3): v1 against v2 on the eight floors, the suite under its three role sets.

Usage:
  python -B run_gate.py --v1 OPENINGS_PY --v2 OPENINGS_V2_PY --data DATA --out OUT
         [--rules abcdef] [--exceptions FILE] [--bounds design|baseline|off|FILE] [--repeat N] [--runs NAME,...]
         [--no-script-check] [--no-input-checks] [--no-interface]

  --v1 / --v2     the two detector files, each loaded by path as its own module (each with the geomkit.py and
                  tools/prims.py beside it). --v2 may be any file with the shared interface (DR-2.8).
  --data          the folder made by prepare_data.py; OPENINGS_DATA is set to it before the detectors load
  --out           where gate.json, gate.txt, the records (v1/, v2/), extras rows and logs go (made if missing)
  --rules         assigned to v2's RULES before the runs (default: v2's own default); exceptions whose rules are all
                  off do not apply
  --exceptions    the written list of accepted changes (default: gate_exceptions.json beside this script)
  --bounds        design: DR-7.3's bounds, applied when all six rules are on (default); baseline: v1's measured figures
                  exactly (for proving the tools: v1 against itself, or a stand-in that changes nothing); off; or a
                  JSON file {group: {"rightMin": n, "extrasMax": n}}
  --repeat        runs per detector and drawing (default 3): the times are the fastest; the records of every run
                  must be the same (determinism)
  --retime        extra timing runs (default 3, each detector in turn) of a drawing whose ratio is within 15 % of the
                  speed bound or over it, before it is judged (sub-second drawings are noisy on a busy machine)
  --runs          only these runs (names in gate_inputs.json); the bounds of a group are checked only when all its
                  runs ran

What it checks (each a line in gate.txt; exit 0 when all pass, 1 when any fails):
  interface       DR-2.8's entry points, SLOW_FLOOR 60, FRAME_ROWS_MAX 3000, the frame-rows warning wording as the
                  app reads it, RULES, RULE_CONSTANTS, extras(), furniture_layers, no import of openings, geomkit.py
                  and tools/prims.py beside v2 byte copies of v1's, input checks raising ValueError (not SystemExit)
  records         every record v1 against v2 at 1 mm in every field (added, removed, changed, evidence text only;
                  renumbering reported apart); every change must be covered by an active exception
  scores          score.py on each group (older, tower, suite x 3); bounds as --bounds says; v1 must reproduce
                  its own baseline figures (else the inputs are wrong)
  extras          extras() rows per floor by kind, role and why; every row checked against DR-2.8's table;
                  furnitureItems [] where nothing is declared; extras() pure (twice the same, records unchanged);
                  the 'no-gap' search lists SR-03 on the suite and nothing on the other floors (DR-2.3, C1-9)
  speed           v2 at most 1.5 x v1 per drawing: the median of the v2 / v1 ratios of the back-to-back pairs (Floor +
                  detect_floor + finish), --repeat pairs, and --retime more for a drawing near or over the bound
  script mode     v2's run() on each mapping writes the same openings as the in-process run, and a 'floors' block
  determinism     the --repeat runs of each detector give the same records
Every figure is a development figure (DR-7.3); never report it as the held-out result.
"""
import argparse, gc, json, math, os, statistics, sys, time, traceback
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gatelib as GL                                                      # noqa: E402

# DR-7.3's bounds (development figures, equal to the values measured with D1's what-ifs) and v1's own figures.
DESIGN_BOUNDS = {'older': {'rightMin': 139, 'keys': 143, 'extrasMax': 7}, 'tower': {'rightMin': 54, 'keys': 54, 'extrasMax': 4},
                 'suite_first_run': {'rightMin': 15, 'keys': 16, 'extrasMax': 6}, 'suite_declared': {'rightMin': 15, 'keys': 16, 'extrasMax': 1},
                 'suite_owner': {'rightMin': 7, 'keys': 16, 'extrasMax': 2}}
V1_BASELINE = {'older': {'right': 139, 'keys': 143, 'extras': 8}, 'tower': {'right': 54, 'keys': 54, 'extras': 6},
               'suite_first_run': {'right': 7, 'keys': 16, 'extras': 8}, 'suite_declared': {'right': 7, 'keys': 16, 'extras': 8},
               'suite_owner': {'right': 5, 'keys': 16, 'extras': 2}}
SPEED_MAX = 1.5
NO_GAP_KEY = 'SR-03'               # DR-2.3 / C1-9: the one folded-leaf chain the no-gap search must list (suite key row)
INTERFACE_NAMES = ('scaled', 'Floor', 'detect_floor', 'finish', 'run', 'UNITS', 'role_matcher', 'dedupe', 'area_tagger')


class Gate:
    def __init__(self):
        self.checks = []                 # (name, ok (True/False/None = info), detail)

    def check(self, name, ok, detail=''):
        self.checks.append({'check': name, 'ok': ok, 'detail': detail})
        return ok

    def failed(self):
        return [c for c in self.checks if c['ok'] is False]


def interface_checks(G, v1, v2, rules_default, out):
    for n in INTERFACE_NAMES:
        G.check(f'interface: {n}', hasattr(v2, n), '' if hasattr(v2, n) else 'missing')
    G.check('interface: detect_floor(fl, furniture_layers=())', GL.accepts_furniture(v2), '' if GL.accepts_furniture(v2) else 'no furniture_layers argument')
    G.check('interface: SLOW_FLOOR 60', getattr(v2, 'SLOW_FLOOR', None) == 60, f'{getattr(v2, "SLOW_FLOOR", None)!r}')
    G.check('interface: FRAME_ROWS_MAX 3000', getattr(v2, 'FRAME_ROWS_MAX', None) == 3000, f'{getattr(v2, "FRAME_ROWS_MAX", None)!r}')
    try:
        t1, t2 = GL.frame_rows_message(v1), GL.frame_rows_message(v2)
        ok = bool(GL.FRAME_ROWS_RE.search(t2)) and t1.strip() == t2.strip()
        G.check('interface: the frame-rows warning, as the app reads it', ok, t2.strip()[:160] if ok else f'v2 printed {t2.strip()[:200]!r}; v1 {t1.strip()[:200]!r}')
    except Exception as e:  # noqa: BLE001
        G.check('interface: the frame-rows warning, as the app reads it', False, f'{type(e).__name__}: {e}')
    G.check('interface: RULES default abcdef', rules_default == set(GL.RULE_LETTERS), f'{GL.rules_text(rules_default) if rules_default is not None else "no RULES"}')
    rc = getattr(v2, 'RULE_CONSTANTS', None)
    if not isinstance(rc, dict):
        G.check('interface: RULE_CONSTANTS', False, 'missing or not a dict')
    else:
        bad = []
        for r, names in rc.items():
            if r not in GL.RULE_LETTERS: bad.append(f'rule {r!r}')
            for nm in (names if isinstance(names, (list, tuple)) else [names]):
                v = getattr(v2, nm, None)
                ok = isinstance(v, (int, float)) and not isinstance(v, bool) or (isinstance(v, tuple) and v and all(isinstance(x, (int, float)) for x in v))
                if not ok: bad.append(f'{nm}={v!r}')
        n = sum(len(v) for v in rc.values())
        G.check('interface: RULE_CONSTANTS names module-level numbers', not bad, f'{n} constants over rules {"".join(sorted(rc))}' + (f'; bad: {bad}' if bad else ''))
    G.check('interface: extras(fl, ops)', callable(getattr(v2, 'extras', None)), '' if callable(getattr(v2, 'extras', None)) else 'missing')
    src = Path(v2._gate['path']).read_text(encoding='utf-8', errors='replace')
    imports_v1 = any(l.strip().startswith(('import openings', 'from openings import', 'from openings ')) for l in src.splitlines()) or v2._gate.get('importedOpenings')
    G.check('interface: never imports openings', not imports_v1, 'imports openings' if imports_v1 else '')
    for k in ('geomkit', 'prims'):
        same = v2._gate[f'{k}Sha1'] == v1._gate[f'{k}Sha1'] and v2._gate[f'{k}Sha1'] is not None
        G.check(f'interface: {k} beside v2 is a byte copy of v1\'s', same, f'{v2._gate[k]} sha1 {str(v2._gate[k + "Sha1"])[:12]} (v1 {str(v1._gate[k + "Sha1"])[:12]})')


def input_checks(G, v2, inputs, out):
    """Input checks raise ValueError, never SystemExit (DR-2.0)."""
    tmp = out / 'tmp'
    tmp.mkdir(parents=True, exist_ok=True)

    def expect_value_error(name, fn):
        try:
            fn()
        except ValueError as e:
            return G.check(f'input check: {name}', True, f'ValueError: {str(e)[:120]}')
        except SystemExit as e:
            return G.check(f'input check: {name}', False, f'SystemExit ({e}), not ValueError')
        except Exception as e:  # noqa: BLE001
            return G.check(f'input check: {name}', False, f'{type(e).__name__}: {str(e)[:160]}, not ValueError')
        return G.check(f'input check: {name}', False, 'no error raised')

    expect_value_error('an unknown layer role', lambda: v2.role_matcher({'walls': ['X']}))
    expect_value_error('an area without a bbox', lambda: v2.area_tagger({'x': {'bbox': [0, 0, 1]}}))
    first = inputs.runs[0]['run']
    mp = inputs.mapping(first)
    mp['units'] = 'furlong'
    GL.write_json(tmp / 'bad_units.json', mp)
    expect_value_error('unknown units in run()', lambda: _quiet(v2.run, str(tmp / 'bad_units.json'), str(tmp / 'bad_units_out.json')))
    decl = [r['run'] for r in inputs.runs if inputs.mapping(r['run']).get('wallsWithFurniture')]
    if decl:
        mp = inputs.mapping(decl[0])
        door = (mp['layers'].get('door') or ['A-DOOR'])[0]
        mp['wallsWithFurniture'] = [door]
        GL.write_json(tmp / 'bad_declared.json', mp)
        expect_value_error(f'a declared layer that is not wall-role ({door}) in run()',
                           lambda: _quiet(v2.run, str(tmp / 'bad_declared.json'), str(tmp / 'bad_declared_out.json')))


def _quiet(fn, *a):
    import contextlib, io
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        return fn(*a)


def load_bounds(arg):
    if arg in (None, 'design'): return 'design', DESIGN_BOUNDS
    if arg == 'baseline': return 'baseline', {g: {'right': v['right'], 'extras': v['extras']} for g, v in V1_BASELINE.items()}
    if arg == 'off': return 'off', {}
    return 'file', GL.read_json(arg)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0], epilog=__doc__.split('\n', 2)[2], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--v1', required=True, help='the first door finder (detector/openings.py)')
    ap.add_argument('--v2', required=True, help='the candidate (openings_v2.py, or a stand-in with the same interface)')
    ap.add_argument('--data', required=True, help='the data folder made by prepare_data.py')
    ap.add_argument('--out', required=True, help='output folder')
    ap.add_argument('--rules', help='rule letters to switch on in v2 (default: its own RULES)')
    ap.add_argument('--exceptions', help='the accepted changes (default: gate_exceptions.json beside this script)')
    ap.add_argument('--bounds', default='design', help='design | baseline | off | FILE')
    ap.add_argument('--repeat', type=int, default=3, help='runs per detector and drawing (fastest time counts; default 3)')
    ap.add_argument('--retime', type=int, default=3, help='extra timing runs, per detector, of a drawing within 15 %% of the speed bound or over it (default 3)')
    ap.add_argument('--runs', help='comma-separated run names (default: all)')
    ap.add_argument('--no-script-check', action='store_true', help="skip v2's run() (script mode) check")
    ap.add_argument('--no-input-checks', action='store_true', help='skip the ValueError input checks')
    ap.add_argument('--no-interface', action='store_true', help='skip the interface checks (for v1 against itself)')
    a = ap.parse_args()
    GL.utf8_stdout()
    t_start = time.time()
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    data = Path(a.data).resolve()
    os.environ['OPENINGS_DATA'] = str(data)                              # the detectors' prims.load reads it at import
    inputs = GL.Inputs(data)
    G = Gate()
    v1 = GL.load_detector(a.v1, 'v1')
    had_openings = 'openings' in sys.modules
    v2 = GL.load_detector(a.v2, 'v2')
    v2._gate['importedOpenings'] = not had_openings and 'openings' in sys.modules
    rules_default = set(v2.RULES) if GL.has_rules(v2) else None
    rules = GL.parse_rules(a.rules) if a.rules is not None else rules_default
    if a.rules is not None and not GL.has_rules(v2):
        G.check('rules', False, f'--rules {a.rules} given but v2 has no RULES')
    if GL.has_rules(v2) and rules is not None: GL.assign_rules(v2, rules)
    exc_path = Path(a.exceptions) if a.exceptions else (HERE / 'gate_exceptions.json')
    exceptions = GL.load_exceptions(exc_path) if exc_path.exists() else []
    bounds_kind, bounds = load_bounds(a.bounds)
    runs = [r for r in inputs.runs if not a.runs or r['run'] in a.runs.split(',')]
    if a.runs:
        unknown = set(a.runs.split(',')) - {r['run'] for r in inputs.runs}
        if unknown: sys.exit(f'unknown runs {sorted(unknown)}; the data folder has {inputs.run_names()}')
    print(f'door finder gate: v1 {v1._gate["path"]}\n                  v2 {v2._gate["path"]} (RULES {GL.rules_text(rules) if rules is not None else "none"})')
    print(f'data {data}; {len(runs)} runs x 2 detectors x {a.repeat}; exceptions {exc_path if exc_path.exists() else "none"} ({len(exceptions)}); bounds {bounds_kind}')

    if not a.no_interface:
        interface_checks(G, v1, v2, rules_default, out)
        if not a.no_input_checks: input_checks(G, v2, inputs, out)

    # ---------------------------------------------------------------- the runs
    res = {'v1': {}, 'v2': {}}
    times = {'v1': {}, 'v2': {}}
    nondet = []
    extras_probs, purity = [], []
    for r in runs:
        name = r['run']
        mp = inputs.mapping(name)
        declared = bool(mp.get('wallsWithFurniture'))
        for rep in range(a.repeat):
            order = ('v1', 'v2') if rep % 2 == 0 else ('v2', 'v1')
            for tag in order:
                mod = v1 if tag == 'v1' else v2
                cache = inputs.cache(mp['cache'])
                keep = tag == 'v2' and rep == 0
                gc.collect()
                try:
                    fr = GL.run_mapping(mod, mp, cache, want_extras=(tag == 'v2'), keep_floor=keep)
                except Exception as e:  # noqa: BLE001
                    G.check(f'run {tag} {name}', False, f'{type(e).__name__}: {e}')
                    (out / 'logs').mkdir(parents=True, exist_ok=True)
                    (out / 'logs' / f'{tag}_{name}_error.txt').write_text(traceback.format_exc(), encoding='utf-8')
                    fr = None
                if fr is None: continue
                if keep:
                    for f in fr:                                          # extras() is pure: twice the same, records unchanged
                        fl, ops = f.pop('fl'), f.pop('ops')
                        if callable(getattr(v2, 'extras', None)) and f['extrasError'] is None:
                            try:
                                ex2 = GL.jsonable(v2.extras(fl, ops))
                                rec2 = GL.jsonable(v2.finish(fl, ops, f['floor']))
                                if ex2 != f['extras']: purity.append(f'{name} {f["floor"]}: a second extras() call differs')
                                if rec2 != f['records']: purity.append(f'{name} {f["floor"]}: finish() after extras() differs')
                            except Exception as e:  # noqa: BLE001
                                purity.append(f'{name} {f["floor"]}: {type(e).__name__}: {e}')
                        del fl, ops
                if rep == 0:
                    res[tag][name] = fr
                else:
                    for f0, f in zip(res[tag].get(name, []), fr):
                        if f0['records'] != f['records']: nondet.append(f'{tag} {name} {f["floor"]}: run {rep + 1} differs from run 1')
                for f in fr:
                    t = times[tag].setdefault(name, {}).setdefault(f['floor'], {'seconds': [], 'detect': [], 'extras': []})
                    t['seconds'].append(f['seconds']); t['detect'].append(f['detectSeconds'])
                    if f.get('extrasSeconds') is not None: t['extras'].append(f['extrasSeconds'])
                print(f'  {tag} {name:16s} run {rep + 1}: ' + ', '.join(f'{f["floor"]} {len(f["records"])} records {f["seconds"]:.1f} s' for f in fr), flush=True)
        for tag in ('v1', 'v2'):
            if name in res[tag]:
                GL.write_json(out / tag / f'{name}_openings.json', {'openings': [o for f in res[tag][name] for o in f['records']]})
                logtxt = ''.join(f'--- {f["floor"]}\n{f["log"]}' for f in res[tag][name])
                (out / 'logs').mkdir(parents=True, exist_ok=True)
                (out / 'logs' / f'{tag}_{name}.txt').write_text(logtxt, encoding='utf-8')
        if name in res['v2']:
            GL.write_json(out / 'v2' / f'{name}_extras.json', {f['floor']: {'extras': f['extras'], 'extrasError': f['extrasError']} for f in res['v2'][name]})
            for f in res['v2'][name]:
                if f['extrasError']: extras_probs.append(f'{name} {f["floor"]}: extras() failed: {f["extrasError"]}')
                elif f['extras'] is not None:
                    extras_probs += [f'{name} {f["floor"]}: {p}' for p in GL.check_extras(f['extras'], declared=declared)]
    # ---------------------------------------------------------------- borderline speed: time again before judging
    def pair_ratios(name):
        """v2 / v1 per repetition: the two detectors run back to back, so each pair saw the same load."""
        f1, f2 = times['v1'][name], times['v2'][name]
        n = min([len(t['seconds']) for t in f1.values()] + [len(t['seconds']) for t in f2.values()])
        T1 = [sum(t['seconds'][i] for t in f1.values()) for i in range(n)]
        T2 = [sum(t['seconds'][i] for t in f2.values()) for i in range(n)]
        return [b / a for a, b in zip(T1, T2) if a > 0]

    def ratio_of(name):
        q = pair_ratios(name)
        return statistics.median(q) if q else None
    retimed = []
    for r in runs:
        name = r['run']
        if a.retime <= 0 or name not in times['v1'] or name not in times['v2'] or name not in res['v1'] or name not in res['v2']: continue
        q0 = ratio_of(name)
        if q0 is None or q0 < SPEED_MAX * 0.85: continue
        mp = inputs.mapping(name)
        for rep in range(a.retime):
            for tag in (('v2', 'v1') if rep % 2 else ('v1', 'v2')):
                mod = v1 if tag == 'v1' else v2
                gc.collect()
                fr = GL.run_mapping(mod, mp, inputs.cache(mp['cache']))
                for f0, f in zip(res[tag][name], fr):
                    if f0['records'] != f['records']: nondet.append(f'{tag} {name} {f["floor"]}: a timing run differs from run 1')
                    t = times[tag][name][f['floor']]
                    t['seconds'].append(f['seconds']); t['detect'].append(f['detectSeconds'])
        retimed.append(f'{name} x {q0:.3f} -> {ratio_of(name):.3f}')
        print(f'  timed again: {retimed[-1]}', flush=True)
    G.check('determinism: the repeated runs give the same records', not nondet, '; '.join(nondet[:5]) or f'{a.repeat} runs each')

    # ---------------------------------------------------------------- scores and bounds
    scorer = inputs.scorer()
    scores = {'v1': {}, 'v2': {}}
    for g, gi in inputs.groups.items():
        names = [n for n in gi['runs'] if any(r['run'] == n for r in runs)]
        if len(names) < len(gi['runs']): continue
        key = inputs.key(g)
        for tag in ('v1', 'v2'):
            if all(n in res[tag] for n in names):
                recs = [o for n in names for f in res[tag][n] for o in f['records']]
                scores[tag][g] = GL.score_group(scorer, key, recs)
                GL.write_json(out / tag / f'score_{g}.json', scores[tag][g]['report'])
    all_on = rules is not None and set(rules) == set(GL.RULE_LETTERS)
    bound_rows = []
    for g in inputs.groups:
        s1, s2 = scores['v1'].get(g), scores['v2'].get(g)
        if s1 is None or s2 is None: continue
        if bounds_kind != 'off' and g in V1_BASELINE:
            b = V1_BASELINE[g]
            ok = s1['right'] == b['right'] and s1['keyCount'] == b['keys'] and s1['extras'] == b['extras']
            G.check(f'v1 reproduces its baseline: {g}', ok, f'{s1["right"]}/{s1["keyCount"]}, extras {s1["extras"]} (baseline {b["right"]}/{b["keys"]}, {b["extras"]})')
        bd = bounds.get(g)
        verdict = None
        if bd and bounds_kind == 'design' and not all_on:
            verdict, txt = None, f'not applied: rules {GL.rules_text(rules) if rules is not None else "none"} (the bounds are for all six rules)'
        elif bd and ('right' in bd or 'extras' in bd):
            verdict = s2['right'] == bd['right'] and s2['extras'] == bd['extras']
            txt = f'= {bd["right"]}/{s2["keyCount"]}, = {bd["extras"]} extras'
        elif bd:
            verdict = s2['right'] >= bd['rightMin'] and s2['extras'] <= bd['extrasMax'] and s2['keyCount'] == bd.get('keys', s2['keyCount'])
            txt = f'>= {bd["rightMin"]}/{bd.get("keys", s2["keyCount"])}, <= {bd["extrasMax"]} extras'
        else:
            txt = 'no bound'
        bound_rows.append((g, s1, s2, txt, verdict))
        if verdict is not None:
            G.check(f'bound ({bounds_kind}): {g}', verdict, f'v2 {s2["right"]}/{s2["keyCount"]}, extras {s2["extras"]}; bound {txt}')

    # ---------------------------------------------------------------- records, 1 mm, every field
    compare, changes = {}, []
    for r in runs:
        name = r['run']
        if name not in res['v1'] or name not in res['v2']: continue
        for f1, f2 in zip(res['v1'][name], res['v2'][name]):
            c = GL.compare_floor(f1['records'], f2['records'])
            compare.setdefault(name, {})[f1['floor']] = c
            changes += GL.changes_of(c, name, f1['floor'])
    active = rules if rules is not None else None
    used_exc = {}
    for c in changes:
        cov = [e for e in exceptions if GL.covers(e, c, active)]
        c['coveredBy'] = [e.get('id') for e in cov]
        c['pending'] = [e.get('id') for e in exceptions if GL.covers(e, c, active, pending=True)]
        for e in cov: used_exc[e.get('id')] = used_exc.get(e.get('id'), 0) + 1
    uncovered = [c for c in changes if not c['coveredBy']]
    G.check('records: every change is on the exceptions list', not uncovered,
            f'{len(changes)} changes, {len(uncovered)} not on the list' if changes else 'no change')
    n_ren = sum(len(c['renumbered']) for fl in compare.values() for c in fl.values())

    # ---------------------------------------------------------------- extras
    extras_tab = {}
    no_gap = []
    for r in runs:
        name = r['run']
        for f in res['v2'].get(name, []):
            extras_tab.setdefault(name, {})[f['floor']] = GL.count_rows(f['extras']) if f['extras'] is not None else None
            for row in (f['extras'] or {}).get('symbolsUnmatched', []) or []:
                if isinstance(row, dict) and row.get('why') == 'no-gap' and GL._is_pt(row.get('at')): no_gap.append((name, f['floor'], row))
    has_extras = callable(getattr(v2, 'extras', None))
    if has_extras:
        G.check('extras: rows as DR-2.8 (fields, kinds, roles, why, bbox >= 1.5 m, furnitureItems)', not extras_probs,
                f'{len(extras_probs)} problems: ' + '; '.join(extras_probs[:6]) if extras_probs else 'all rows conform')
        G.check('extras: pure (a second call and finish() give the same)', not purity, '; '.join(purity[:4]) or 'yes')
        sr03 = None
        for g in ('suite_first_run', 'suite_declared', 'suite_owner'):
            if g in inputs.groups:
                for o in inputs.key(g)['openings']:
                    if o.get('id') == NO_GAP_KEY: sr03 = o
        suite_runs = {n for g in inputs.groups if g.startswith('suite') for n in inputs.groups[g]['runs']}
        other = [(n, fl) for n, fl, row in no_gap if n not in suite_runs]
        listed = []
        if sr03:
            c3 = GL.centre(sr03); w3 = GL.width(sr03)
            listed = [(n, fl) for n, fl, row in no_gap if n in suite_runs and math.dist(row['at'], c3) <= w3 / 2 + 0.5]
        stray = [(n, fl) for n, fl, row in no_gap if n in suite_runs and sr03 and math.dist(row['at'], GL.centre(sr03)) > GL.width(sr03) / 2 + 0.5]
        if not no_gap:
            G.check("extras: the 'no-gap' chain search (DR-2.3, C1-9)", None, 'no no-gap rows on any floor: the search is absent, or it misses SR-03 (then DR-2.3 drops it)')
        else:
            ok = not other and not stray and bool(listed)
            G.check("extras: the 'no-gap' chain search lists SR-03 on the suite and nothing else (DR-2.3, C1-9)", ok,
                    f'SR-03 listed in {len(listed)} suite runs; other floors {other}; elsewhere on the suite {stray}')

    # ---------------------------------------------------------------- speed per drawing
    speed = {}
    for r in runs:
        name = r['run']
        if name not in times['v1'] or name not in times['v2']: continue
        s1 = sum(min(t['seconds']) for t in times['v1'][name].values())
        s2 = sum(min(t['seconds']) for t in times['v2'][name].values())
        e2 = sum(min(t['extras']) for t in times['v2'][name].values() if t['extras'])
        q = ratio_of(name)
        speed[name] = {'v1': round(s1, 3), 'v2': round(s2, 3), 'ratio': round(q, 3) if q is not None else None,
                       'pairs': [round(x, 3) for x in pair_ratios(name)], 'v2Extras': round(e2, 3),
                       'floors': {fl: {'v1': round(min(times['v1'][name][fl]['seconds']), 3), 'v2': round(min(t['seconds']), 3),
                                       'v1Detect': round(min(times['v1'][name][fl]['detect']), 3), 'v2Detect': round(min(t['detect']), 3)}
                                  for fl, t in times['v2'][name].items()}}
    slow = {n: s['ratio'] for n, s in speed.items() if s['ratio'] is not None and s['ratio'] > SPEED_MAX}
    tot1 = sum(s['v1'] for s in speed.values()); tot2 = sum(s['v2'] for s in speed.values())
    G.check(f'speed: v2 at most {SPEED_MAX} x v1 per drawing', not slow,
            ((f'slower: {slow}; ' if slow else '') + f'all runs {tot1:.1f} s -> {tot2:.1f} s ({tot2 / tot1:.2f} x)' +
             (f'; timed again: {", ".join(retimed)}' if retimed else '')) if tot1 else 'no times')

    # ---------------------------------------------------------------- script mode
    script = {}
    if not a.no_script_check:
        for r in runs:
            name = r['run']
            if name not in res['v2']: continue
            dst = out / 'script' / f'{name}_openings.json'
            dst.parent.mkdir(parents=True, exist_ok=True)
            try:
                _quiet(v2.run, str(inputs.mapping_path(name)), str(dst))
                got = GL.read_json(dst)
                want = [o for f in res['v2'][name] for o in f['records']]
                same = got.get('openings') == want
                fl_names = [f['floor'] for f in res['v2'][name]]
                fb = got.get('floors')
                has_fb = isinstance(fb, dict) and all(n in fb for n in fl_names)
                script[name] = {'sameOpenings': same, 'floorsBlock': has_fb, 'floorsKeys': sorted(fb) if isinstance(fb, dict) else None}
            except Exception as e:  # noqa: BLE001
                script[name] = {'error': f'{type(e).__name__}: {e}'}
        bad = {n: s for n, s in script.items() if s.get('error') or not s.get('sameOpenings') or not s.get('floorsBlock')}
        G.check("script mode: v2's run() writes the same openings and a 'floors' block", not bad,
                '; '.join(f'{n}: {s}' for n, s in list(bad.items())[:4]) or f'{len(script)} mappings')

    # ---------------------------------------------------------------- report
    verdict = 'PASS' if not G.failed() else 'FAIL'
    elapsed = time.time() - t_start
    gate = {'format': 'door-finder-gate/1', 'made': GL.now_utc(), 'verdict': verdict, 'seconds': round(elapsed, 1),
            'note': 'development figures (DR-7.3); never reported as the held-out result',
            'v1': v1._gate, 'v2': v2._gate, 'rules': sorted(rules) if rules is not None else None,
            'rulesDefault': sorted(rules_default) if rules_default is not None else None,
            'data': str(data), 'inputs': {'made': inputs.manifest.get('made'), 'files': {k: v['sha1'] for k, v in inputs.manifest['files'].items()}},
            'exceptions': {'file': str(exc_path) if exc_path.exists() else None, 'entries': len(exceptions), 'used': used_exc,
                           'unused': [e.get('id') for e in exceptions if e.get('id') not in used_exc and e.get('status', 'accepted') == 'accepted'],
                           'pending': [e.get('id') for e in exceptions if e.get('status', 'accepted') != 'accepted']},
            'bounds': {'kind': bounds_kind, 'table': bounds},
            'checks': G.checks,
            'scores': {tag: {g: {k: v for k, v in s.items() if k != 'report'} for g, s in sc.items()} for tag, sc in scores.items()},
            'compare': compare, 'changes': changes, 'renumbered': n_ren,
            'extras': extras_tab, 'noGapRows': [[n, fl, row] for n, fl, row in no_gap], 'extrasProblems': extras_probs, 'purity': purity,
            'speed': speed, 'script': script,
            'counts': {tag: {n: {f['floor']: len(f['records']) for f in fr} for n, fr in rr.items()} for tag, rr in res.items()}}
    GL.write_json(out / 'gate.json', gate)
    txt = report_text(gate, inputs, runs, bound_rows, a)
    (out / 'gate.txt').write_text(txt, encoding='utf-8')
    print(txt)
    print(f'-> {out / "gate.txt"}, {out / "gate.json"}')
    sys.exit(0 if verdict == 'PASS' else 1)


def report_text(gate, inputs, runs, bound_rows, a):
    L = []
    w = L.append
    w('DOOR FINDER GATE (DR-7.3) - development figures only, never the held-out result')
    w(f'made {gate["made"]}, {gate["seconds"]} s')
    w(f'v1   {gate["v1"]["path"]}  sha1 {gate["v1"]["sha1"][:12]}')
    w(f'v2   {gate["v2"]["path"]}  sha1 {gate["v2"]["sha1"][:12]}  RULES {"".join(gate["rules"]) if gate["rules"] is not None else "(none)"}'
      f' (default {"".join(gate["rulesDefault"]) if gate["rulesDefault"] is not None else "-"})')
    w(f'data {gate["data"]} (made {gate["inputs"]["made"]})')
    ex = gate['exceptions']
    w(f'exceptions {ex["file"]} ({ex["entries"]} entries, {len(ex["used"])} used); bounds {gate["bounds"]["kind"]}')
    w('')
    w('== Scores (right / scored keys, extras = detections no key lists)')
    w(f'  {"group":16s} {"v1":>14s} {"v2":>14s}   bound')
    for g, s1, s2, txt, verdict in bound_rows:
        mark = {True: 'ok', False: 'FAIL', None: ''}[verdict]
        w(f'  {g:16s} {s1["right"]:>4d}/{s1["keyCount"]:<3d} x {s1["extras"]:<3d}  {s2["right"]:>4d}/{s2["keyCount"]:<3d} x {s2["extras"]:<3d}   {txt}  {mark}')
    for g, s1, s2, txt, verdict in bound_rows:
        f2 = s2['floors']
        for fl, v in f2.items():
            v1f = s1['floors'].get(fl, {})
            if v.get('missed') != v1f.get('missed') or v.get('wrong') != v1f.get('wrong') or v.get('extras') != v1f.get('extras'):
                w(f'    {g}/{fl}: v1 missed {v1f.get("missed")} wrong {v1f.get("wrong")} extras {v1f.get("extras")} -> '
                  f'v2 missed {v.get("missed")} wrong {v.get("wrong")} extras {v.get("extras")}')
    w('')
    w('== Records, v1 against v2: every field, 1 mm (renumbering apart)')
    for name, fls in gate['compare'].items():
        for fl, c in fls.items():
            n1 = gate['counts']['v1'][name][fl]; n2 = gate['counts']['v2'][name][fl]
            w(f'  {name:16s} {fl:20s} {n1:3d} -> {n2:3d}: same {c["same"]} (renumbered {len(c["renumbered"])}), changed {len(c["changed"])}, '
              f'evidence only {len(c["evidenceOnly"])}, removed {len(c["removed"])}, added {len(c["added"])}' +
              ('   identical' if c['identical'] else ''))
    if gate['changes']:
        w('  changes:')
        for c in gate['changes']:
            cov = ', '.join(x or '?' for x in c['coveredBy']) if c['coveredBy'] else (
                'NOT ON THE LIST' + (f' (pending audit: {", ".join(c["pending"])})' if c.get('pending') else ''))
            w(f'    {c["run"]:16s} {GL.change_line(c)}   [{cov}]')
    if ex['unused']: w(f'  exceptions not used (rules off, or the change did not happen): {", ".join(str(u) for u in ex["unused"])}')
    if ex.get('pending'): w(f'  exceptions pending audit (they cover nothing until accepted): {", ".join(str(u) for u in ex["pending"])}')
    w('')
    if gate['extras']:
        w('== extras() rows per floor (v2): rows by kind/role, why; swing and furniture items')
        for name, fls in gate['extras'].items():
            for fl, c in fls.items():
                if c is None: w(f'  {name:16s} {fl:20s} no extras'); continue
                kr = ', '.join(f'{k} ' + '/'.join(f'{r} {n}' for r, n in sorted(v.items())) for k, v in sorted(c['byKindRole'].items())) or '-'
                wy = ', '.join(f'{k} {n}' for k, n in sorted(c['byWhy'].items())) or '-'
                w(f'  {name:16s} {fl:20s} rows {c["rows"]:3d}: {kr}; why: {wy}; swingItems {c["swingItems"]}, furnitureItems {c["furnitureItems"]}')
        w('')
    w(f'== Time per floor and drawing (fastest of {a.repeat}+; Floor + detect_floor + finish; extras() apart; detect = fl.T total;'
      f' x = median of the back-to-back v2/v1 pairs)')
    for name, s in gate['speed'].items():
        for fl, t in s['floors'].items():
            w(f'  {name:16s} {fl:20s} v1 {t["v1"]:6.2f} s (detect {t["v1Detect"]:5.2f})   v2 {t["v2"]:6.2f} s (detect {t["v2Detect"]:5.2f})')
        w(f'  {name:16s} {"drawing":20s} v1 {s["v1"]:6.2f} s                  v2 {s["v2"]:6.2f} s                  x {s["ratio"]}   (v2 extras {s["v2Extras"]:.2f} s)')
    w('')
    w('== Checks')
    for c in gate['checks']:
        mark = {True: 'PASS', False: 'FAIL', None: 'INFO'}[c['ok']]
        w(f'  {mark}  {c["check"]}' + (f': {c["detail"]}' if c['detail'] else ''))
    w('')
    w(f'VERDICT: {gate["verdict"]}' + (f' ({len([c for c in gate["checks"] if c["ok"] is False])} failed)' if gate['verdict'] == 'FAIL' else ''))
    return '\n'.join(L) + '\n'


if __name__ == '__main__':
    main()
