"""Order, placement and noise stress for the door finder (DR-7.5): which openings move under each variant, v1 against v2.

Usage:
  python -B stress.py --v1 OPENINGS_PY --v2 OPENINGS_V2_PY --data DATA --out OUT
         [--rules abcdef] [--budget-min 45] [--workers 8] [--runs NAME,...] [--per-rule-set reduced|full|none]

Every variant is a transformed copy of each drawing's cache (or of its mapping) run through both detectors in worker
processes; the records are mapped back to the drawing's own frame and compared with the same detector's untransformed
run. An opening MOVES when no record of the variant run has its kind and both ends within 1 cm (3 cm under jitter and
cut lines, as on 28 Oct), or its subtype, hinge end or swing side changed. PASS for a variant: every place where v2 moves is a place where v1 moves
too (same run and floor, within 0.5 m). Blocking variants decide the verdict; 'cut in two' is reported only.

The variants (the 28 Oct set re-made, DR-7.5):
  order-1..5       item order shuffled (5 seeds)
  layers-1..3      the mapping's roles and layer names in another order (3 seeds)
  move-100km, move-5000km    every point moved by (+d, +d)
  turn-17, turn-45, turn-90, turn-301, mirror    turned about the origin; mirrored in x
  cjit-1nm-*, cjit-1um-*, cjit-1mm-*   coincidence-preserving jitter (each distinct point moves once), 5 seeds each
  ijit-1mm-*       independent 1 mm jitter of every vertex (closed rings kept closed), 5 seeds
  units-m, units-cm   the drawing as if drawn in metres / centimetres (coordinates divided, the mapping's units set)
  cut-lines        every LINE cut in two at its middle (a known v1 weakness: reported, not blocking)
v2 runs merged (--rules, default all its rules) on every variant, and per rule (that rule alone, the others off) on
the reduced set: order-1, layers-1, move-100km, move-5000km, turn-17, turn-45, turn-90, turn-301, mirror, cjit-1um-1,
cjit-1mm-1, ijit-1mm-1, units-cm (--per-rule-set full: every variant; none: no per-rule runs).

Time: the untransformed runs are timed first, the whole plan is estimated from them, and when it exceeds --budget-min
the plan is cut in a fixed order (fewer jitter seeds, fewer order seeds, a smaller per-rule set), each cut listed in
stress.txt. A run that still overruns stops submitting work at the budget and says what did not run.
Writes stress.json and stress.txt to OUT; exits 0 when every blocking variant passes (merged and per rule), else 1.
"""
import argparse, concurrent.futures as cf, json, math, multiprocessing, os, pickle, random, sys, time, traceback, zlib
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gatelib as GL                                                      # noqa: E402

COVER_R = 0.5          # m: a v2 move is covered by a v1 move on the same floor within this
BASE_TOL = 0.01        # m: ends of the same opening agree within this under an exact transform (28 Oct: 1 cm) ...
NOISE_TOL = 0.03       # m: ... and within this under jitter or cut lines (28 Oct counted end moves over 3 cm there)
REDUCED = ['order-1', 'layers-1', 'move-100km', 'move-5000km', 'turn-17', 'turn-45', 'turn-90', 'turn-301', 'mirror',
           'cjit-1um-1', 'cjit-1mm-1', 'ijit-1mm-1', 'units-cm']


def all_variants():
    V = [{'id': f'order-{k}', 'family': 'order', 'seed': k} for k in range(1, 6)]
    V += [{'id': f'layers-{k}', 'family': 'layers', 'seed': k} for k in range(1, 4)]
    V += [{'id': 'move-100km', 'family': 'move', 'd': 1e5}, {'id': 'move-5000km', 'family': 'move', 'd': 5e6}]
    V += [{'id': f'turn-{a}', 'family': 'turn', 'deg': float(a)} for a in (17, 45, 90, 301)]
    V += [{'id': 'mirror', 'family': 'mirror'}]
    for tag, amp in (('1nm', 1e-9), ('1um', 1e-6), ('1mm', 1e-3)):
        V += [{'id': f'cjit-{tag}-{k}', 'family': 'cjit', 'amp': amp, 'seed': k} for k in range(1, 6)]
    V += [{'id': f'ijit-1mm-{k}', 'family': 'ijit', 'amp': 1e-3, 'seed': k} for k in range(1, 6)]
    V += [{'id': 'units-m', 'family': 'units', 'units': 'm'}, {'id': 'units-cm', 'family': 'units', 'units': 'cm'}]
    V += [{'id': 'cut-lines', 'family': 'cut', 'blocking': False}]
    for v in V: v.setdefault('blocking', True)
    return V


def apply_variant(v, cache, mp, name):
    """Transform cache / mapping in place for variant v -> back(x, y): the point in the drawing's own frame."""
    fam = v['family']
    salt = zlib.crc32(name.encode('utf-8'))
    ident = lambda x, y: (x, y)
    if fam == 'base': return ident
    if mp.get('areas') and fam in ('move', 'turn', 'mirror', 'units', 'cjit', 'ijit'):
        raise ValueError(f'{name}: the mapping places floors by "areas"; geometric variants do not move those boxes')
    if fam == 'order':
        random.Random(v['seed'] * 1000003 + salt).shuffle(cache['items'])
        return ident
    if fam == 'layers':
        rnd = random.Random(v['seed'] * 7919 + salt)
        roles = list(mp['layers'].items())
        rnd.shuffle(roles)
        mp['layers'] = {r: rnd.sample(list(n), len(n)) for r, n in roles}
        return ident
    if fam == 'move':
        d = v['d']
        GL.map_items(cache, lambda x, y: (x + d, y + d))
        return lambda x, y: (x - d, y - d)
    if fam == 'turn':
        a = math.radians(v['deg']); ca, sa = math.cos(a), math.sin(a)
        GL.map_items(cache, lambda x, y: (x * ca - y * sa, x * sa + y * ca))
        return lambda x, y: (x * ca + y * sa, -x * sa + y * ca)
    if fam == 'mirror':
        GL.map_items(cache, lambda x, y: (-x, y))
        return lambda x, y: (-x, y)
    if fam == 'cjit':
        GL.jitter_preserving(cache, v['amp'], v['seed'] * 1000003 + salt)
        return ident
    if fam == 'ijit':
        GL.jitter_independent(cache, v['amp'], v['seed'] * 1000003 + salt)
        return ident
    if fam == 'units':
        k = {'m': 1000.0, 'cm': 10.0}[v['units']]
        GL.map_items(cache, lambda x, y: (x / k, y / k))
        mp['units'] = v['units']
        return ident
    if fam == 'cut':
        GL.cut_lines(cache)
        return ident
    raise ValueError(f'unknown variant family {fam}')


def signature(o, back):
    """A record in the drawing's own frame: kind, subtype, both ends, the hinge end and a point on its swing side."""
    a, b = back(*o['a']), back(*o['b'])
    side = None
    if o.get('swing') in ('left', 'right'):
        u = (o['b'][0] - o['a'][0], o['b'][1] - o['a'][1]); n = math.hypot(*u) or 1.0
        nl = (-u[1] / n, u[0] / n) if o['swing'] == 'left' else (u[1] / n, -u[0] / n)
        m = ((o['a'][0] + o['b'][0]) / 2 + 0.1 * nl[0], (o['a'][1] + o['b'][1]) / 2 + 0.1 * nl[1])
        side = back(*m)
    hinge = a if o.get('hinge') == 'a' else (b if o.get('hinge') == 'b' else None)
    return {'kind': o['kind'], 'subtype': o['subtype'], 'a': a, 'b': b, 'hinge': hinge, 'side': side, 'id': o['id'],
            'c': ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), 'w': math.dist(a, b)}


def moves(base, var, tol):
    """Events where the variant run differs from the base run (both lists of signatures in the drawing's frame)."""
    used, ev = set(), []
    for s in base:
        best = None
        for j, q in enumerate(var):
            if j in used or q['kind'] != s['kind']: continue
            e = min(max(math.dist(s['a'], q['a']), math.dist(s['b'], q['b'])), max(math.dist(s['a'], q['b']), math.dist(s['b'], q['a'])))
            if e <= tol and (best is None or e < best[0]): best = (e, j)
        if best is None:
            ev.append({'what': 'lost', 'at': [round(s['c'][0], 3), round(s['c'][1], 3)], 'kind': s['kind'], 'w': round(s['w'], 3), 'id': s['id'],
                       'ends': [s['a'], s['b']]}); continue
        used.add(best[1]); q = var[best[1]]
        diff = []
        if q['subtype'] != s['subtype']: diff.append(f"subtype {s['subtype']} -> {q['subtype']}")
        if (s['hinge'] is None) != (q['hinge'] is None) or (s['hinge'] and math.dist(s['hinge'], q['hinge']) > tol): diff.append('hinge end')
        if (s['side'] is None) != (q['side'] is None):
            diff.append('swing side')
        elif s['side'] is not None:
            u = (s['b'][0] - s['a'][0], s['b'][1] - s['a'][1])
            cr = lambda p: u[0] * (p[1] - s['a'][1]) - u[1] * (p[0] - s['a'][0])
            if cr(s['side']) * cr(q['side']) < 0: diff.append('swing side')
        if diff: ev.append({'what': '; '.join(diff), 'at': [round(s['c'][0], 3), round(s['c'][1], 3)], 'kind': s['kind'], 'w': round(s['w'], 3), 'id': s['id']})
    for j, q in enumerate(var):
        if j not in used: ev.append({'what': 'new', 'at': [round(q['c'][0], 3), round(q['c'][1], 3)], 'kind': q['kind'], 'w': round(q['w'], 3), 'id': q['id'],
                                     'ends': [q['a'], q['b']]})
    # a record lost here and one of its kind new close by: one opening that moved
    lost = [e for e in ev if e['what'] == 'lost']; new = [e for e in ev if e['what'] == 'new']
    pairs = sorted((math.dist(x['at'], y['at']), i, j) for i, x in enumerate(lost) for j, y in enumerate(new)
                   if x['kind'] == y['kind'] and math.dist(x['at'], y['at']) <= COVER_R)
    ui, uj, moved = set(), set(), []
    for d, i, j in pairs:
        if i in ui or j in uj: continue
        ui.add(i); uj.add(j)
        x, y = lost[i], new[j]
        (a1, b1), (a2, b2) = x['ends'], y['ends']
        e = min(max(math.dist(a1, a2), math.dist(b1, b2)), max(math.dist(a1, b2), math.dist(b1, a2)))
        moved.append({'what': f'ends moved {e:.3f} m, w {x["w"]} -> {y["w"]}', 'at': x['at'], 'kind': x['kind'], 'w': x['w'], 'id': x['id'], 'to': y['at']})
    rest = [e for e in ev if e['what'] not in ('lost', 'new')]
    out = rest + moved + [x for i, x in enumerate(lost) if i not in ui] + [y for j, y in enumerate(new) if j not in uj]
    for e in out: e.pop('ends', None)
    return out


# ------------------------------------------------------------------------------------------------ the workers
_W = {}


def _init(v1, v2, data):
    sys.dont_write_bytecode = True
    os.environ['OPENINGS_DATA'] = data
    _W['inputs'] = GL.Inputs(data)
    _W['v1'] = GL.load_detector(v1, 'v1')
    _W['v2'] = GL.load_detector(v2, 'v2')


def _task(variant, run, configs):
    """One variant of one drawing run: transform once, run every (detector, rules) config on its own copy."""
    t0 = time.perf_counter()
    inputs = _W['inputs']
    mp = inputs.mapping(run)
    cache = inputs.cache(mp['cache'])
    try:
        back = apply_variant(variant, cache, mp, mp['cache'])
    except Exception as e:  # noqa: BLE001
        return {'variant': variant['id'], 'run': run, 'error': f'{type(e).__name__}: {e}', 'results': {}}
    blob = pickle.dumps(cache, protocol=pickle.HIGHEST_PROTOCOL)
    del cache
    t_tr = time.perf_counter() - t0
    out = {}
    for det, rules in configs:
        mod = _W[det]
        key = f'{det}:{GL.rules_text(rules) if rules is not None else "-"}'
        t1 = time.perf_counter()
        try:
            with GL.rules_set(mod, rules):
                fr = GL.run_mapping(mod, mp, pickle.loads(blob))
            out[key] = {'floors': {f['floor']: [signature(o, back) for o in f['records']] for f in fr},
                        'records': {f['floor']: [dict(o, a=list(back(*o['a'])), b=list(back(*o['b']))) for o in f['records']] for f in fr},
                        'seconds': time.perf_counter() - t1}
        except Exception as e:  # noqa: BLE001
            out[key] = {'error': f'{type(e).__name__}: {e}', 'trace': traceback.format_exc()[-1500:], 'seconds': time.perf_counter() - t1}
    probe = None
    if variant['family'] == 'base':                       # time the dearest transform once per drawing, for the plan
        t2 = time.perf_counter()
        c2 = inputs.cache(mp['cache'])
        GL.jitter_preserving(c2, 1e-3, 1)
        pickle.dumps(c2, protocol=pickle.HIGHEST_PROTOCOL)
        probe = time.perf_counter() - t2
    return {'variant': variant['id'], 'run': run, 'results': out, 'transformSeconds': t_tr, 'probeSeconds': probe,
            'seconds': time.perf_counter() - t0, 'pid': os.getpid()}


# ------------------------------------------------------------------------------------------------ planning
def plan(variants, runs, merged, per_rule_letters, per_rule_ids):
    """-> list of (variant, run, configs)."""
    tasks = []
    for v in variants:
        for r in runs:
            cfg = [('v1', None), ('v2', merged)]
            if v['family'] == 'base' or v['id'] in per_rule_ids:
                cfg += [('v2', {x}) for x in per_rule_letters]
            tasks.append((v, r, cfg))
    return tasks


def estimate(tasks, unit):
    """unit: {run: {config kind: seconds}} from the base runs -> CPU seconds of the plan."""
    tot = 0.0
    for v, r, cfg in tasks:
        tot += unit[r]['transform'] * (0 if v['family'] == 'base' else 1)
        for det, rules in cfg:
            tot += unit[r]['v1'] if det == 'v1' else unit[r]['v2']
    return tot


CUTS = [  # applied in this order until the estimate fits: (description, function(variants, per_rule_ids) -> (variants, per_rule_ids))
    ('coincidence-preserving jitter: 5 -> 3 seeds per size', lambda V, P: ([v for v in V if not (v['family'] == 'cjit' and v['seed'] > 3)], P)),
    ('independent 1 mm jitter: 5 -> 3 seeds', lambda V, P: ([v for v in V if not (v['family'] == 'ijit' and v['seed'] > 3)], P)),
    ('item order: 5 -> 3 seeds', lambda V, P: ([v for v in V if not (v['family'] == 'order' and v['seed'] > 3)], P)),
    ('per-rule set: without move-5000km, turn-90, units-cm', lambda V, P: (V, [p for p in P if p not in ('move-5000km', 'turn-90', 'units-cm')])),
    ('coincidence-preserving jitter: 3 -> 2 seeds per size', lambda V, P: ([v for v in V if not (v['family'] == 'cjit' and v['seed'] > 2)], P)),
    ('layer-role order: 3 -> 2 seeds', lambda V, P: ([v for v in V if not (v['family'] == 'layers' and v['seed'] > 2)], P)),
    ('per-rule set: without cjit-1um-1, mirror', lambda V, P: (V, [p for p in P if p not in ('cjit-1um-1', 'mirror')])),
]


# ------------------------------------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0], epilog=__doc__.split('\n', 2)[2], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--v1', required=True); ap.add_argument('--v2', required=True)
    ap.add_argument('--data', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--rules', help="v2's rules for the merged runs (default: its own RULES)")
    ap.add_argument('--budget-min', type=float, default=45.0, help='minutes the whole run may take (default 45)')
    ap.add_argument('--workers', type=int, default=8, help='worker processes (default 8, at most the CPU count)')
    ap.add_argument('--runs', help='comma-separated run names (default: all in gate_inputs.json)')
    ap.add_argument('--per-rule-set', choices=('reduced', 'full', 'none'), default='reduced')
    ap.add_argument('--only', help='comma-separated variant ids (default: all)')
    a = ap.parse_args()
    GL.utf8_stdout()
    t_start = time.time()
    out = Path(a.out).resolve(); out.mkdir(parents=True, exist_ok=True)
    data = str(Path(a.data).resolve())
    os.environ['OPENINGS_DATA'] = data
    inputs = GL.Inputs(data)
    v2 = GL.load_detector(a.v2, 'v2')
    v1_sha1, v2_sha1 = GL.sha1_file(a.v1), GL.sha1_file(a.v2)        # which files were tested (the report names them)
    rules_default = set(v2.RULES) if GL.has_rules(v2) else None
    merged = GL.parse_rules(a.rules) if a.rules else rules_default
    per_rule_letters = sorted(merged) if (merged and len(merged) > 1 and a.per_rule_set != 'none') else []
    runs = [r for r in inputs.run_names() if not a.runs or r in a.runs.split(',')]
    variants = [v for v in all_variants() if not a.only or v['id'] in a.only.split(',')]
    per_rule_ids = [v['id'] for v in variants] if a.per_rule_set == 'full' else [i for i in REDUCED if any(v['id'] == i for v in variants)]
    workers = max(1, min(a.workers, os.cpu_count() or 1))
    print(f'stress: v1 {a.v1}\n        v2 {a.v2} (merged rules {GL.rules_text(merged) if merged is not None else "none"}; per rule {"".join(per_rule_letters) or "none"})')
    print(f'        {len(runs)} runs, {len(variants)} variants, {workers} workers, budget {a.budget_min:g} min', flush=True)

    ctx = multiprocessing.get_context('spawn')
    results = {}            # (variant id, run) -> task result
    with cf.ProcessPoolExecutor(max_workers=workers, mp_context=ctx, initializer=_init, initargs=(a.v1, a.v2, data)) as ex:
        # ---- the untransformed runs first: they are the baseline and the time unit
        base = {'id': 'base', 'family': 'base', 'blocking': True}
        t0 = time.time()
        futs = [ex.submit(_task, base, r, cfg) for _, r, cfg in plan([base], runs, merged, per_rule_letters, [])]
        for f in cf.as_completed(futs):
            res = f.result(); results[('base', res['run'])] = res
        t_base = time.time() - t0
        unit = {}
        for r in runs:
            res = results[('base', r)]['results']
            sec = {k: v.get('seconds', 0.0) for k, v in res.items()}
            v2s = [s for k, s in sec.items() if k.startswith('v2')]
            unit[r] = {'v1': sec.get('v1:-', 1.0), 'v2': (sum(v2s) / len(v2s)) if v2s else 1.0,
                       'transform': results[('base', r)].get('probeSeconds') or 1.0}
            for k, v in res.items():
                if 'error' in v: print(f'  base {r} {k}: ERROR {v["error"]}')
        print(f'  base runs done in {t_base:.0f} s', flush=True)
        # ---- plan: cost of each task from the base runs; the parallelism the base runs reached; cuts up front
        deadline = t_start + a.budget_min * 60
        target = t_start + a.budget_min * 60 * 0.92                 # plan to finish with a little room
        base_cpu = sum(results[('base', r)].get('seconds', 0.0) for r in runs)
        rate = max(1.0, min(float(workers), base_cpu / max(t_base, 1e-6)))     # task-seconds done per wall second

        def cost(t):
            v, r, cfg = t
            return (unit[r]['transform'] if v['family'] != 'base' else 0.0) + sum(unit[r]['v1'] if d == 'v1' else unit[r]['v2'] for d, _ in cfg)

        def per_rule_cfg(c):
            return c[0] == 'v2' and c[1] is not None and len(c[1]) == 1 and len(per_rule_letters) > 0
        V, P, cuts, ci = list(variants), list(per_rule_ids), [], 0
        tasks = plan(V, runs, merged, per_rule_letters, P)
        while time.time() + sum(cost(t) for t in tasks) / rate > target and ci < len(CUTS):
            desc, fn = CUTS[ci]; ci += 1
            V, P = fn(V, P)
            tasks = plan(V, runs, merged, per_rule_letters, P)
            cuts.append(desc + ' (planned)')
        est = time.time() + sum(cost(t) for t in tasks) / rate - t_start
        print(f'  base runs reached {rate:.1f} tasks at once; plan: {len(V)} variants x {len(runs)} runs ({len(tasks)} tasks), per-rule set '
              f'{len(P)} variants; estimated {est / 60:.1f} min in all' + (f'; cut: {"; ".join(cuts)}' if cuts else ''), flush=True)
        # ---- order: what a later cut would remove runs last; within that, the dearest first
        rank, prank, VV, PP = {}, {}, list(V), list(P)
        for k in range(ci, len(CUTS)):
            V2_, P2_ = CUTS[k][1](VV, PP)
            for v in VV:
                if v not in V2_: rank.setdefault(v['id'], k)
            for x in PP:
                if x not in P2_: prank.setdefault(x, k)
            VV, PP = V2_, P2_
        queue = sorted(tasks, key=lambda t: (-rank.get(t[0]['id'], 99), -prank.get(t[0]['id'], 99), -cost(t)))
        allowed_v, allowed_p = {v['id'] for v in V}, set(P)
        pending, done, not_run, done_cost, t_var0 = {}, 0, [], 0.0, time.time()

        def submit_next():
            while queue:
                v, r, cfg = queue.pop(0)
                if v['id'] not in allowed_v: continue
                if v['id'] not in allowed_p: cfg = [c for c in cfg if not per_rule_cfg(c)]
                if time.time() > deadline:
                    not_run.append((v['id'], r)); continue
                pending[ex.submit(_task, v, r, cfg)] = (v, r, cfg)
                return
        for _ in range(workers * 2): submit_next()
        last = time.time()
        while pending:
            fin, _ = cf.wait(list(pending), return_when=cf.FIRST_COMPLETED)
            for f in fin:
                v, r, cfg = pending.pop(f)
                try:
                    res = f.result()
                except Exception as e:  # noqa: BLE001
                    res = {'variant': v['id'], 'run': r, 'error': f'{type(e).__name__}: {e}', 'results': {}}
                results[(v['id'], r)] = res
                done += 1
                done_cost += cost((v, r, cfg))
                # ---- on course? measured rate so far; cut more (whole variants not started yet) when it would overrun
                if done >= 2 * workers and ci < len(CUTS):
                    rate_now = done_cost / max(time.time() - t_var0, 1e-6)
                    left = sum(cost(t) for t in pending.values()) + sum(cost(t) for t in queue if t[0]['id'] in allowed_v)
                    if time.time() + left / rate_now > target:
                        desc, fn = CUTS[ci]; ci += 1
                        V, P = fn(V, P)
                        allowed_v, allowed_p = {x['id'] for x in V}, set(P)
                        cuts.append(desc + f' (during the run, at {(time.time() - t_start) / 60:.0f} min)')
                        print(f'  cut: {cuts[-1]}', flush=True)
                submit_next()
            if time.time() - last > 30:
                print(f'  {done} tasks done, {len(queue)} queued, {(time.time() - t_start) / 60:.1f} min', flush=True); last = time.time()
        for v, r, cfg in queue:
            if v['id'] in allowed_v: not_run.append((v['id'], r))
    # a variant that lost runs to a cut made while it ran is left out whole
    V = [v for v in V if all(((v['id'], r) in results) for r in runs) or any(n[0] == v['id'] for n in not_run)]
    # ------------------------------------------------------------------------------------------------ compare
    scorer = inputs.scorer()
    configs = ['v1:-', f'v2:{GL.rules_text(merged) if merged is not None else "-"}'] + [f'v2:{x}' for x in per_rule_letters]
    table, failures = [], []
    for v in V:
        tol = NOISE_TOL if v['family'] in ('cjit', 'ijit', 'cut') else BASE_TOL
        row = {'variant': v['id'], 'blocking': v['blocking'], 'configs': {}, 'errors': []}
        for cfg in configs:
            if cfg.startswith('v2:') and cfg != configs[1] and v['id'] not in P: continue
            evs = []
            ran = True
            for r in runs:
                b = results.get(('base', r), {}).get('results', {}).get(cfg)
                x = results.get((v['id'], r), {})
                if 'error' in x: row['errors'].append(f'{r}: {x["error"]}'); ran = False; continue
                y = x.get('results', {}).get(cfg)
                if b is None or y is None: ran = False; continue
                for k in (b, y):
                    if 'error' in k: row['errors'].append(f'{r} {cfg}: {k["error"]}'); ran = False
                if 'error' in b or 'error' in y: continue
                for fl in b['floors']:
                    for e in moves(b['floors'][fl], y['floors'].get(fl, []), tol): evs.append(dict(e, run=r, floor=fl))
            row['configs'][cfg] = {'ran': ran, 'moves': evs}
        v1ev = row['configs'].get('v1:-', {}).get('moves', [])
        for cfg, c in row['configs'].items():
            if cfg == 'v1:-': continue
            only = [e for e in c['moves'] if not any(f['run'] == e['run'] and f['floor'] == e['floor'] and math.dist(f['at'], e['at']) <= COVER_R for f in v1ev)]
            c['v2only'] = only
            c['pass'] = c['ran'] and not only
            if v['blocking'] and not c['pass']: failures.append((v['id'], cfg, len(only), c['ran']))
        # scores of the variant (the records are mapped back, so the keys apply)
        row['scores'] = {}
        for cfg in configs[:2]:
            sc = {}
            for g, gi in inputs.groups.items():
                names = [n for n in gi['runs'] if n in runs]
                if len(names) < len(gi['runs']): continue
                recs = []
                ok = True
                for n in names:
                    y = results.get((v['id'], n), {}).get('results', {}).get(cfg)
                    if not y or 'error' in y: ok = False; break
                    recs += [o for fl in y['records'].values() for o in fl]
                if ok:
                    s = GL.score_group(scorer, inputs.key(g), recs)
                    sc[g] = [s['right'], s['keyCount'], s['extras']]
            row['scores'][cfg] = sc
        table.append(row)
    base_scores = {}
    for cfg in configs[:2]:
        sc = {}
        for g, gi in inputs.groups.items():
            names = [n for n in gi['runs'] if n in runs]
            if len(names) < len(gi['runs']): continue
            recs = [o for n in names for fl in results[('base', n)]['results'][cfg]['records'].values() for o in fl]
            s = GL.score_group(scorer, inputs.key(g), recs)
            sc[g] = [s['right'], s['keyCount'], s['extras']]
        base_scores[cfg] = sc
    elapsed = time.time() - t_start
    cpu = sum(x.get('seconds', 0.0) for x in results.values())
    incomplete = bool(not_run) or any(r['errors'] for r in table)
    verdict = 'PASS' if not failures and not incomplete else 'FAIL'
    rep = {'format': 'door-finder-stress/1', 'made': GL.now_utc(), 'verdict': verdict, 'seconds': round(elapsed, 1), 'cpuSeconds': round(cpu, 1),
           'workers': workers, 'v1': a.v1, 'v2': a.v2, 'v1Sha1': v1_sha1, 'v2Sha1': v2_sha1,
           'mergedRules': sorted(merged) if merged is not None else None,
           'perRule': per_rule_letters, 'perRuleVariants': P, 'variants': [v['id'] for v in V], 'cuts': cuts,
           'notRun': not_run, 'runs': runs, 'baseScores': base_scores, 'failures': failures, 'unitSeconds': unit,
           'estimatedMinutes': round(est / 60, 1),
           'tasks': [{'variant': k[0], 'run': k[1], 'seconds': round(x.get('seconds', 0.0), 2), 'transformSeconds': round(x.get('transformSeconds', 0.0), 2)}
                     for k, x in results.items()],
           'table': [{k: (v if k != 'configs' else {c: {kk: vv for kk, vv in cc.items()} for c, cc in v.items()}) for k, v in r.items()} for r in table]}
    GL.write_json(out / 'stress.json', rep)
    txt = report_text(rep, configs)
    (out / 'stress.txt').write_text(txt, encoding='utf-8')
    print(txt)
    print(f'-> {out / "stress.txt"}')
    sys.exit(0 if verdict == 'PASS' else 1)


def report_text(rep, configs):
    L = []; w = L.append
    w('DOOR FINDER STRESS (DR-7.5) - development checks')
    w(f'made {rep["made"]}; {rep["seconds"] / 60:.1f} min wall (estimated {rep["estimatedMinutes"]}), {rep["cpuSeconds"] / 60:.1f} min of worker time, {rep["workers"]} workers')
    w(f'v1 {rep["v1"]}  sha1 {str(rep.get("v1Sha1"))[:12]}\nv2 {rep["v2"]}  sha1 {str(rep.get("v2Sha1"))[:12]}  merged rules {"".join(rep["mergedRules"]) if rep["mergedRules"] else "-"}; per rule {"".join(rep["perRule"]) or "none"} on {len(rep["perRuleVariants"])} variants')
    w(f'runs {", ".join(rep["runs"])}')
    w('cut to fit the budget: ' + ('; '.join(rep['cuts']) if rep['cuts'] else 'nothing'))
    if rep['notRun']: w(f'NOT RUN (budget): {len(rep["notRun"])} tasks, e.g. {rep["notRun"][:5]}')
    w('')
    bs = rep['baseScores']
    w('untransformed scores (right/keys x extras): ' + ' | '.join(f'{c}: ' + ', '.join(f'{g} {s[0]}/{s[1]} x {s[2]}' for g, s in bs[c].items()) for c in bs))
    w('')
    hdr = f'  {"variant":14s} {"block":5s} {"v1 moves":>8s} {"v2 moves":>8s} {"v2 only":>7s}  ' + ' '.join(f'{c[3:]:>5s}' for c in configs[2:]) + '   scores v1 | v2 (older, tower, suite x3: right/extras)'
    w('== Moves per variant (v2 only = v2 moves where v1 does not; per-rule columns give that count, "-" = not run)')
    w(hdr)
    for r in rep['table']:
        c = r['configs']
        v1n = len(c.get('v1:-', {}).get('moves', []))
        mk = configs[1]
        m2 = c.get(mk, {})
        cols = []
        for cfg in configs[2:]:
            cc = c.get(cfg)
            cols.append(f'{"-" if cc is None else len(cc.get("v2only", [])):>5}')
        sc = r['scores']
        fmt = lambda s: ' '.join(f'{x[0]}/{x[2]}' for x in s.values()) if s else '-'
        ok = all(cc.get('pass', True) for k, cc in c.items() if k != 'v1:-')
        w(f'  {r["variant"]:14s} {"yes" if r["blocking"] else "no":5s} {v1n:8d} {len(m2.get("moves", [])):8d} {len(m2.get("v2only", [])):7d}  ' + ' '.join(cols) +
          f'   {fmt(sc.get("v1:-", {}))} | {fmt(sc.get(mk, {}))}' + ('' if ok or not r['blocking'] else '   FAIL') + ('' if not r['errors'] else f'   ERRORS {r["errors"][:2]}'))
    w('')
    w('== Where v2 moves and v1 does not')
    any_ = False
    for r in rep['table']:
        for cfg, cc in r['configs'].items():
            for e in cc.get('v2only', []):
                any_ = True
                w(f'  {r["variant"]:14s} {cfg:10s} {e["run"]:16s} {e["floor"]:20s} {e["what"]:28s} {e["kind"]:7s} w {e["w"]} at {GL.fmt_pt(e["at"])} ({e["id"]})')
    if not any_: w('  none')
    w('')
    w('== Where v1 moves (for reference; v2 may move there too)')
    for r in rep['table']:
        for e in r['configs'].get('v1:-', {}).get('moves', [])[:12]:
            w(f'  {r["variant"]:14s} {e["run"]:16s} {e["floor"]:20s} {e["what"]:28s} {e["kind"]:7s} w {e["w"]} at {GL.fmt_pt(e["at"])} ({e["id"]})')
    w('')
    w(f'VERDICT: {rep["verdict"]}' + (f' ({len(rep["failures"])} blocking variant/config pairs fail)' if rep['failures'] else '') +
      (' (incomplete)' if rep['notRun'] else ''))
    return '\n'.join(L) + '\n'


if __name__ == '__main__':
    main()
