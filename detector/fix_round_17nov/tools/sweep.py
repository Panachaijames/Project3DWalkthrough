"""Sweep each new constant of the door finder v2 and report its margins (DR-7.5; information, not pass or fail).

Usage:
  python -B sweep.py --v2 OPENINGS_V2_PY --data DATA --out OUT
         [--factors 0.5,0.8,0.95,1.05,1.2,1.5] [--rules abcdef] [--only NAME,...] [--runs NAME,...] [--workers 8]
         [--budget-min 45]

The constants are read from v2 itself: every name in RULE_CONSTANTS ({rule letter: (name, ...)}). For each constant and
factor, a copy of v2's source with that one module-level assignment replaced by value x factor (a number, or every
number of a tuple; whole numbers stay whole) is loaded by path - so constants derived from it at import follow - and
run on every mapping of the data folder with all rules on (or --rules). Its records are compared with v2's own
unchanged run, every field at 1 mm, and the groups are scored. A name that is not a plain module-level assignment is
set as a module attribute instead (said in the report).
Writes sweep.json and sweep.txt (per constant: which factors change a record or a score, and the margin: the nearest
factors below and above 1 that change something). Exit 0 when every run finished, 2 when some could not run.
"""
import argparse, ast, concurrent.futures as cf, math, multiprocessing, os, sys, time
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gatelib as GL                                                      # noqa: E402

FACTORS = (0.5, 0.8, 0.95, 1.05, 1.2, 1.5)


def scale_value(v, f):
    if isinstance(v, bool): raise TypeError('a boolean is no limit')
    if isinstance(v, int): return int(round(v * f))
    if isinstance(v, float): return v * f
    if isinstance(v, tuple) and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in v):
        return tuple(scale_value(x, f) for x in v)
    raise TypeError(f'{type(v).__name__} is no number')


def patched_source(src, name, value):
    """src with the first module-level assignment to name given value (its whole right-hand side replaced), or None."""
    tree = ast.parse(src)
    b = src.encode('utf-8')
    starts = [0]
    for line in b.splitlines(keepends=True): starts.append(starts[-1] + len(line))
    for node in tree.body:
        if isinstance(node, ast.Assign): targets, val = node.targets, node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None: targets, val = [node.target], node.value
        else: continue
        if any(isinstance(t, ast.Name) and t.id == name for t in targets) and len(targets) == 1:
            s0 = starts[val.lineno - 1] + val.col_offset
            s1 = starts[val.end_lineno - 1] + val.end_col_offset
            return (b[:s0] + repr(value).encode('utf-8') + b[s1:]).decode('utf-8')
    return None


_W = {}


def _init(v2, data):
    sys.dont_write_bytecode = True
    os.environ['OPENINGS_DATA'] = data
    _W['inputs'] = GL.Inputs(data)
    _W['v2'] = v2
    _W['src'] = Path(v2).read_text(encoding='utf-8')


def _task(name, factor, rules, runs, old=None):
    """Run v2 with constant `name` (whose value is `old`) x factor (name None: unchanged) on every run -> records per
    run and floor."""
    t0 = time.perf_counter()
    inputs = _W['inputs']
    how, value = 'unchanged', None
    try:
        if name is None:
            mod = GL.load_detector(_W['v2'], 'v2')
        else:
            value = scale_value(old, factor)
            src = patched_source(_W['src'], name, value)
            if src is not None:
                mod = GL.load_detector(_W['v2'], 'v2sweep', source=src); how = 'source'
            else:
                mod = GL.load_detector(_W['v2'], 'v2sweep'); setattr(mod, name, value); how = 'attribute'
            if getattr(mod, name) != value: return {'name': name, 'factor': factor, 'error': f'{name} did not take the value {value!r}'}
        recs = {}
        with GL.rules_set(mod, rules):
            for r in runs:
                mp = inputs.mapping(r)
                recs[r] = {f['floor']: f['records'] for f in GL.run_mapping(mod, mp, inputs.cache(mp['cache']))}
    except Exception as e:  # noqa: BLE001
        return {'name': name, 'factor': factor, 'error': f'{type(e).__name__}: {e}', 'value': repr(value)}
    return {'name': name, 'factor': factor, 'how': how, 'value': value, 'records': recs, 'seconds': time.perf_counter() - t0}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0], epilog=__doc__.split('\n', 2)[2], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--v2', required=True); ap.add_argument('--data', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--factors', default=','.join(str(f) for f in FACTORS))
    ap.add_argument('--rules', help="v2's rules (default: its own RULES, all six)")
    ap.add_argument('--only', help='comma-separated constant names')
    ap.add_argument('--runs', help='comma-separated run names (default: all)')
    ap.add_argument('--workers', type=int, default=8)
    ap.add_argument('--budget-min', type=float, default=45.0, help='stop submitting work after this many minutes (default 45)')
    a = ap.parse_args()
    GL.utf8_stdout()
    t_start = time.time()
    out = Path(a.out).resolve(); out.mkdir(parents=True, exist_ok=True)
    data = str(Path(a.data).resolve())
    os.environ['OPENINGS_DATA'] = data
    inputs = GL.Inputs(data)
    v2 = GL.load_detector(a.v2, 'v2')
    rc = getattr(v2, 'RULE_CONSTANTS', None)
    if not isinstance(rc, dict) or not rc:
        print('v2 has no RULE_CONSTANTS: nothing to sweep'); sys.exit(2)
    rules = GL.parse_rules(a.rules) if a.rules else (set(v2.RULES) if GL.has_rules(v2) else None)
    names = [(r, n) for r in sorted(rc) for n in (rc[r] if isinstance(rc[r], (list, tuple)) else [rc[r]])]
    if a.only: names = [x for x in names if x[1] in a.only.split(',')]
    factors = [float(f) for f in a.factors.split(',')]
    runs = [r for r in inputs.run_names() if not a.runs or r in a.runs.split(',')]
    workers = max(1, min(a.workers, os.cpu_count() or 1))
    values = {n: getattr(v2, n, None) for _, n in names}
    print(f'sweep: v2 {a.v2} (rules {GL.rules_text(rules) if rules is not None else "none"}); {len(names)} constants x {len(factors)} factors; '
          f'{len(runs)} runs; {workers} workers', flush=True)
    tasks = [(None, 1.0)] + [(n, f) for _, n in names for f in factors]
    res, not_run = {}, []
    deadline = t_start + a.budget_min * 60
    ctx = multiprocessing.get_context('spawn')
    with cf.ProcessPoolExecutor(max_workers=workers, mp_context=ctx, initializer=_init, initargs=(a.v2, data)) as ex:
        pending, it, done, last = {}, iter(tasks), 0, time.time()

        def submit_next():
            for n, f in it:
                if time.time() > deadline: not_run.append((n, f)); continue
                pending[ex.submit(_task, n, f, rules, runs, values.get(n))] = (n, f); return
        for _ in range(workers * 2): submit_next()
        while pending:
            fin, _ = cf.wait(list(pending), return_when=cf.FIRST_COMPLETED)
            for fu in fin:
                n, f = pending.pop(fu)
                try: res[(n, f)] = fu.result()
                except Exception as e: res[(n, f)] = {'name': n, 'factor': f, 'error': f'{type(e).__name__}: {e}'}  # noqa: BLE001,E701
                done += 1; submit_next()
            if time.time() - last > 30:
                print(f'  {done}/{len(tasks)} runs, {(time.time() - t_start) / 60:.1f} min', flush=True); last = time.time()
    base = res.get((None, 1.0))
    if not base or 'error' in base:
        print(f'the unchanged run failed: {base and base.get("error")}'); sys.exit(2)
    scorer = inputs.scorer()

    def scores(recs):
        out_ = {}
        for g, gi in inputs.groups.items():
            ns = [n for n in gi['runs'] if n in runs]
            if len(ns) < len(gi['runs']): continue
            s = GL.score_group(scorer, inputs.key(g), [o for n in ns for fl in recs[n].values() for o in fl])
            out_[g] = [s['right'], s['keyCount'], s['extras']]
        return out_
    base_sc = scores(base['records'])
    rows = []
    for rule, n in names:
        row = {'rule': rule, 'name': n, 'value': values[n], 'factors': {}}
        for f in factors:
            x = res.get((n, f))
            if x is None: row['factors'][str(f)] = {'notRun': True}; continue
            if 'error' in x: row['factors'][str(f)] = {'error': x['error']}; continue
            ch = []
            for r in runs:
                for fl, recs in x['records'][r].items():
                    c = GL.compare_floor(base['records'][r][fl], recs)
                    ch += [f'{r}: ' + GL.change_line(e) for e in GL.changes_of(c, r, fl)]
            sc = scores(x['records'])
            row['factors'][str(f)] = {'value': x['value'], 'how': x['how'], 'changes': len(ch), 'examples': ch[:4],
                                      'scores': sc, 'scoreMoves': {g: [base_sc[g], s] for g, s in sc.items() if s != base_sc[g]}}
        moving = [f for f in factors if row['factors'][str(f)].get('changes') or row['factors'][str(f)].get('scoreMoves')]
        below = [f for f in moving if f < 1]; above = [f for f in moving if f > 1]
        row['margin'] = {'changesBelow': max(below) if below else None, 'changesAbove': min(above) if above else None,
                         'quietFrom': min([f for f in factors if f < 1 and (not below or f > max(below))], default=None),
                         'quietTo': max([f for f in factors if f > 1 and (not above or f < min(above))], default=None)}
        rows.append(row)
    errors = [(r['name'], f, v['error']) for r in rows for f, v in r['factors'].items() if 'error' in v]
    rep = {'format': 'door-finder-sweep/1', 'made': GL.now_utc(), 'v2': GL.load_detector(a.v2, 'v2info')._gate, 'rules': sorted(rules) if rules else None,
           'factors': factors, 'runs': runs, 'baseScores': base_sc, 'constants': rows, 'notRun': not_run, 'errors': errors,
           'seconds': round(time.time() - t_start, 1), 'workers': workers}
    GL.write_json(out / 'sweep.json', rep)
    L = [f'DOOR FINDER v2: CONSTANT SWEEP (DR-7.5) - information, not pass or fail',
         f'made {rep["made"]}; {rep["seconds"] / 60:.1f} min, {workers} workers; v2 {a.v2} sha1 {rep["v2"]["sha1"][:12]}; rules {GL.rules_text(rules) if rules is not None else "-"}',
         f'unchanged: ' + ', '.join(f'{g} {s[0]}/{s[1]} x {s[2]}' for g, s in base_sc.items()),
         f'factors {", ".join(f"x{f:g}" for f in factors)}; a cell is the number of records that change (every field, 1 mm), "=" none', '']
    L.append(f'  {"rule":4s} {"constant":28s} {"value":>14s}  ' + ' '.join(f'{"x" + format(f, "g"):>6s}' for f in factors) + '   quiet range')
    for r in rows:
        cells = []
        for f in factors:
            c = r['factors'][str(f)]
            cells.append(f'{"err" if "error" in c else ("-" if c.get("notRun") else (str(c["changes"]) + ("*" if c["scoreMoves"] else "") if c["changes"] or c["scoreMoves"] else "=")):>6s}')
        m = r['margin']
        q = f'x{m["quietFrom"]:g} .. x{m["quietTo"]:g}' if m['quietFrom'] and m['quietTo'] else 'changes next to 1'
        L.append(f'  {r["rule"]:4s} {r["name"]:28s} {str(r["value"]):>14s}  ' + ' '.join(cells) + f'   {q}' +
                 ('' if all(v.get('how', 'source') == 'source' for v in r['factors'].values()) else '   (set as attribute)'))
    L += ['', '* = a score or extras count moves', '', '== What changes']
    for r in rows:
        for f in factors:
            c = r['factors'][str(f)]
            if c.get('changes') or c.get('scoreMoves'):
                L.append(f'  {r["name"]} x{f:g} = {c["value"]}: {c["changes"]} records' + (f'; scores {c["scoreMoves"]}' if c['scoreMoves'] else ''))
                for e in c['examples']: L.append(f'      {e}')
    if errors: L += ['', '== Errors'] + [f'  {n} x{f}: {e}' for n, f, e in errors]
    if not_run: L += ['', f'NOT RUN (budget): {not_run}']
    txt = '\n'.join(L) + '\n'
    (out / 'sweep.txt').write_text(txt, encoding='utf-8')
    print(txt)
    print(f'-> {out / "sweep.txt"}')
    sys.exit(2 if errors or not_run else 0)


if __name__ == '__main__':
    main()
