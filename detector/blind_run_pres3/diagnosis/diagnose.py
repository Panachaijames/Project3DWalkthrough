"""Why the two frozen door finders did what they did on `Pres-3.dwg` (held-out run, step 7 of 7).
Done the way ../../blind_run_suite_revit/diagnosis/diagnose.py did it for the fifth drawing, here for both finders.

  OPENINGS_DATA=<WORK> python -B blind_run_pres3/diagnosis/diagnose.py [what ...]     (Git Bash, from detector/)

Changes nothing: it imports the frozen door finders (../frozen_code: openings.py = door finder 1, openings_v2.py = door
finder 2, the files the held-out run used), runs the same steps as each finder's run() on the same mapping and cache,
checks that the openings it gets are those of the held-out outputs (compared in the program; nothing of those files is
printed), and then prints what each finder's own intermediate results say at every scored key opening that a finder
missed or read as another kind, at every extra, and at the optional key entries no finder found or found at another
width: the wall solid along the opening, the wall-layer line work and fills that close it, the gaps the finder found
there and what it made of them, the door-layer lines in and beside the gap, the swings.

what: any of  reproduce  changes  key  extras  optional  found  (default: all)
The printed output of the run of 24 Nov 2026 is kept in diagnose_output.txt. <WORK> is the folder that holds
pres3/prims.pkl (the drawing cache, made as in "Run it" of ../../README.md; it is not kept in the project).
"""
import json, math, sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RUN = HERE.parent
DETECTOR = RUN.parent
sys.path.insert(0, str(RUN / 'frozen_code'))
import openings as D1                           # noqa: E402  door finder 1, frozen
import openings_v2 as D2                        # noqa: E402  door finder 2, frozen
from geomkit import *                           # noqa: E402,F401,F403
from shapely.geometry import LineString, Point  # noqa: E402

MAPPING = RUN / 'mappings_first_run' / 'pres3.json'
HELD_OUT = {'door finder 1': RUN / 'output_first_mapping' / 'v1' / 'pres3.json',
            'door finder 2': RUN / 'output_first_mapping' / 'v2' / 'pres3.json'}
SCORE = {'door finder 1': RUN / 'score_first_mapping_v1_audited.json',
         'door finder 2': RUN / 'score_first_mapping_v2_audited.json'}
KEY = DETECTOR / 'keys' / 'pres3' / 'pres3_audited.json'
MOD = {'door finder 1': D1, 'door finder 2': D2}


def setup(M, edit=None):
    """The same steps as M.run(), keeping the floor object. edit: a function items -> items (whatif.py only: a test
    on a copy of the items, never the held-out run)."""
    mp = json.loads(MAPPING.read_text(encoding='utf-8'))
    Dc = M.prims.load(mp['cache'])
    scale = M.UNITS[mp.get('units', 'mm')]
    roles = M.role_matcher(mp['layers'])
    (area, floor_name), = mp['floors'].items()
    items = [d for d in Dc['items'] if d.get('area') == area]
    if scale != 1.0: items = [M.scaled(d, scale) for d in items]
    items = M.dedupe(items)
    if edit: items = edit(items)
    fl = M.Floor(floor_name, items, Dc['layers'], roles, 1.0)
    if M is D2:
        ops = M.detect_floor(fl, furniture_layers=mp.get('wallsWithFurniture') or [])
    else:
        ops = M.detect_floor(fl)
    res = M.finish(fl, ops, floor_name)
    return fl, ops, res


def f3(p): return '(%.4f, %.4f)' % (p[0], p[1])
def iv3(iv): return '[' + ', '.join('%.3f-%.3f' % (a, b) for a, b in iv) + ']'


def wall_sources(fl, a, b, lat):
    """Wall / column-layer items (the wall solid's raw material) inside the box a->b +- lat: fills, closed outlines, and
    straight segments running along the opening, with how much of the opening each covers."""
    u = unit(sub(b, a)); w = math.dist(a, b)
    bx = rect(a, u, 0.0, w, -lat, lat)
    rows = []
    for p in fl.P:
        if not (p.roles & {'wall', 'column'}): continue
        d = p.d
        if 'loops' in d:
            g = even_odd(d['loops'])
            if g.is_empty or not g.intersects(bx): continue
            x0, y0, x1, y1 = g.bounds
            inter = g.intersection(bx).area
            if inter < 1e-5: continue
            rows.append(f"    FILL {p.lay} item {p.i} bounds x {x0:.4f}-{x1:.4f} y {y0:.4f}-{y1:.4f}: covers {inter:.4f} m2 of the opening box")
            continue
        if not p.pts: continue
        if p.poly is not None and p.poly.intersects(bx):
            x0, y0, x1, y1 = p.poly.bounds
            rows.append(f"    CLOSED {p.t} {p.lay} item {p.i} bounds x {x0:.4f}-{x1:.4f} y {y0:.4f}-{y1:.4f}")
        pts = simplify_pts(p.pts) if p.t != 'ARC' else p.pts
        for q0, q1 in zip(pts, pts[1:]):
            if math.dist(q0, q1) <= 0.02: continue
            s0, l0 = dot(sub(q0, a), u), dot(sub(q0, a), perp(u))
            s1, l1 = dot(sub(q1, a), u), dot(sub(q1, a), perp(u))
            if abs(l0 - l1) > 0.02 or max(abs(l0), abs(l1)) > lat: continue          # along the opening only
            lo, hi = max(min(s0, s1), 0.0), min(max(s0, s1), w)
            if hi - lo < 0.05: continue
            rows.append(f"    LINE along {p.t} {p.lay} item {p.i} lt={p.lt} offset {((l0 + l1) / 2):+.3f} "
                        f"from {min(s0, s1):+.3f} to {max(s0, s1):+.3f} (opening 0-{w:.3f}): covers {100 * (hi - lo) / w:.0f} %"
                        + ('' if p.cont else '  [not continuous: not wall material]'))
    return rows or ['    no wall-layer fill or line in the opening box']


def explain_passage(M, fl, g):
    """passage_ok() of the frozen code, step by step (the same calls in the same order) -> list of lines."""
    out = []
    fr = M.framed(fl, g)
    hd = M.head_drawn(fl, g) if M is D2 else False
    out.append(f"      frame drawn (door-layer lines across the wall at both ends): {fr}" + (f"; head drawn dashed (rule d): {hd}" if M is D2 else ''))
    fr = fr or hd
    if g.near == 'T' or g.t < 0.07: return out + [f"      -> NO: near end {g.near}, thickness {g.t:.3f} (T or under 0.07)"]
    if max(g.nlen, g.flen) < 0.3 and not (fr or (g.near == 'cap' and g.how_end == 'collinear strip' and g.w <= 1.6 + M.EPS and
                                                 M.attached_to_wall(fl, g.at(-0.02)) and M.attached_to_wall(fl, g.at(g.w + 0.02)))):
        return out + [f"      -> NO: stub to stub (wall ends {g.nlen:.3f} / {g.flen:.3f} m, under 0.3) and no frame / own wall ends"]
    run = fl.G.cover(sub(g.b, mul(g.u, 0.005)), g.u, 0.5)
    far_run = run[0][1] if run and run[0][0] <= 0.01 else 0.0
    out.append(f"      wall carries on past the far end for {far_run:.3f} m (looked 0.5 m)")
    if g.far == 'end':
        lim = 3.6 if g.near == 'cap' else 2.75
        if not (0.6 - M.EPS <= g.w <= lim + M.EPS): return out + [f"      -> NO: width {g.w:.3f} outside 0.6-{lim} (far end = wall end)"]
        if g.near == 'L' and far_run < 0.2: return out + ["      -> NO: L-corner and the wall does not carry on 0.2 m past the far end"]
    elif g.far == 'face':
        if not (0.6 - M.EPS <= g.w <= 1.6 + M.EPS) or far_run < 0.3:
            return out + [f"      -> NO: far end is a wall face: width {g.w:.3f} must be 0.6-1.6 m and the wall must carry on 0.3 m (it does {far_run:.3f})"]
    else:
        return out + [f"      -> NO: far end is a {g.far} (neither a wall end nor a flat face)"]
    for p in (g.at(-0.02), g.at(g.w + 0.02)):
        if M.is_free_post(fl, p): return out + [f"      -> NO: free-standing post at {f3(p)}"]
    if M.crosses_stair(fl, g): return out + ["      -> NO: stair lines in the gap"]
    runs = M.face_runs(fl, g)
    across = [(face, s0, s1) for face, r in runs.items() for s0, s1 in r if s0 <= M.FACE_TOL + M.EPS and s1 >= g.w - M.FACE_TOL - M.EPS]
    out.append(f"      wall-solid faces along the gap's two faces: left {iv3(runs[1])}, right {iv3(runs[-1])} (gap 0-{g.w:.3f})")
    if across: out.append(f"      a face of the wall solid runs unbroken across the gap: {across}")
    face, lo, hi = M.far_face(fl, g)
    out.append(f"      far face met by the centre line: {face}; the far material stands out {lo:.3f} / {hi:.3f} m past the two faces")
    if not M.interrupts_wall_line(fl, g, fr): return out + ["      -> NO: does not interrupt a wall line (a mouth, or a wall face drawn across)"]
    if M.closed_by_glass(fl, g): return out + ["      -> NO: glazing along the gap close behind it (a recess against a glass wall)"]
    return out + [f"      -> passage_ok = {M.passage_ok(fl, g)}"]


def gaps_near(fl, a, b, reach=0.45):
    """Gaps of the finder (after its own T filter) that overlap the opening a->b or lie within reach of it."""
    u = unit(sub(b, a)); w = math.dist(a, b)
    out = []
    for g in fl.gaps:
        if ang_diff(g.u, u) > 20: continue
        m = g.at(g.w / 2)
        s, l = dot(sub(m, a), u), dot(sub(m, a), perp(u))
        if abs(l) > reach or s < -g.w / 2 - 0.2 or s > w + g.w / 2 + 0.2: continue
        out.append(g)
    return out


def describe_gap(M, fl, g):
    rows = [f"    GAP {f3(g.a)} -> {f3(g.b)} w {g.w:.3f} t {g.t:.3f} near '{g.near}' far '{g.far}' ({g.how_end or 'by profile'}) "
            f"wall ends {g.nlen:.3f} / {g.flen:.3f} m"]
    rows.append(f"      swings {len(g.swings)}, glazing bands {len(g.bands)} (+{len(g.through)} running on), panels {g.panels}, "
                f"frame pieces inside {len(g.jambs)}, read as: {g.kind or 'nothing'} {g.sub} {g.ev}")
    if not g.kind and not g.swings and not g.bands and not g.through:
        if any(p[0] in ('sliding panel', 'pocket panel', 'closed leaf', 'low wall', 'pocket line') for p in g.panels) or len(g.jambs) >= 2:
            rows.append('      (has contents: not judged as a passage)')
        elif M.screened(fl, g):
            rows.append('      closed by a screen layer')
        else:
            rows += explain_passage(M, fl, g)
    return rows


def leaf_lines(fl, g, lat_extra=0.15):
    """Door-layer straight lines running along gap g within its wall band + lat_extra, from 1.5 m before it to 1.5 m
    after it: where each lies along the gap and across it, how much of it lies inside the gap, and the limits the
    frozen code puts on a sliding or pocket leaf (line_leaves and gap_contents: at least 0.1 m of the leaf inside the
    gap; within t/2 + 0.10 m of the gap's centre line for a line pair, t/2 + 0.05 m for gap_contents' panels and
    pocket lines; pocket_doors, the rule for a leaf half out of a pocket where no gap was found, reads closed outlines only)."""
    SI = fl.SI
    idx = SI.near_box(*rect(g.a, g.u, -1.5, g.w + 1.5, -g.t / 2 - lat_extra, g.t / 2 + lat_extra).bounds)
    rows = []
    if not len(idx): return ['      no door-layer line along the gap']
    s0, s1, la, lb, cs = SI.in_frame(idx, g.a, g.u)
    for k in range(len(idx)):
        p = fl.P[SI.pid[idx[k]]]
        if 'door' not in p.roles or cs[k] < math.cos(math.radians(3)) or s1[k] - s0[k] < 0.3: continue
        if max(abs(la[k]), abs(lb[k])) > g.t / 2 + lat_extra: continue
        inside = min(s1[k], g.w) - max(s0[k], 0.0)
        l = (la[k] + lb[k]) / 2
        rows.append(f"      {p.t} {p.lay} item {p.i}{' (closed outline)' if p.poly is not None else ''}: along {s0[k]:+.4f} to {s1[k]:+.4f} "
                    f"({s1[k] - s0[k]:.3f} m), across {l:+.4f} (gap half-thickness {g.t / 2:.4f}); inside the gap {max(inside, 0.0):.4f} m "
                    f"(needs 0.1); within t/2 + 0.10: {abs(l) <= g.t / 2 + 0.10 + 1e-9}; a swing's leaf: {p.i in fl.leaf_prims}")
    return rows or ['      no door-layer line along the gap']


def swings_near(M, fl, a, b, reach=1.3):
    m = mul(add(a, b), 0.5)
    rows = []
    for hyps in fl.swings:
        h = hyps[0]
        if math.dist(h.c, m) > reach + math.dist(a, b) / 2: continue
        used = any(x.used for x in hyps)
        leaf = [bool(x.leaf) for x in hyps]
        rows.append(f"    SWING arc on {h.p.lay} lt={h.p.lt} item {h.p.i} centre {f3(h.c)} r {h.r:.3f} sweep {h.sweep:.1f} ends {f3(h.p.arc['e0'])} "
                    f"{f3(h.p.arc['e1'])}; leaf found for the two readings {leaf}; used in an opening: {used}")
        if not used:
            pick = M.pick_swing(hyps, fl.OB)
            if pick is None: rows.append('      free swing: which end is the closed leaf is undecided (no leaf found, or a tie) -> no door from the symbol')
            elif not pick.leaf: rows.append('      free swing: no leaf drawn toward the open end -> no door from the symbol')
            elif not (0.45 - M.EPS <= pick.r <= 1.6 + M.EPS and 25 <= pick.sweep <= 110): rows.append('      free swing: radius or sweep outside the symbol-door limits')
            else:
                o = M.symbol_door(fl, pick)
                rows.append(f"      free swing: symbol_door -> {None if o is None else (o['kind'], f3(o['a']), f3(o['b']), o['ev'])}")
            if M is D2:
                ed = M.floor_edge(fl)
                for x in hyps:
                    if ed is not None: rows.append(f"      reading closed {f3(x.closed)} / open {f3(x.open)}: the open end lies {ed.distance(Point(x.open)):.4f} m from the floor's edge (rule b reads a cut swing within 0.02)")
    return rows or ['    no door-size arc within reach']


def at_opening(M, fl, name, a, b, leaves=False):
    u = unit(sub(b, a)); w = math.dist(a, b); n = perp(u)
    print(f"\n=== {name}: {f3(a)} -> {f3(b)}, w {w:.3f}")
    for lat in (-0.05, 0.0, 0.05):
        iv = fl.G.cover(add(a, mul(n, lat)), u, w)
        cov = sum(y - x for x, y in iv)
        print(f"    wall solid along the opening at offset {lat:+.2f}: {iv3(iv)} = {100 * cov / w:.0f} % of it")
    sec = fl.G.section(add(a, mul(u, w / 2)), n, 0.6)
    print(f"    wall solid across the middle of the opening (offsets): {iv3(sec)}")
    for r in wall_sources(fl, a, b, 0.16): print(r)
    if M is D2:
        seen = set()
        for c in getattr(fl, 'carried', ()):
            mid = mul(add(c['a'], c['b']), 0.5)
            if Point(mid).distance(LineString([a, b])) > 0.3 or (round(mid[0], 3), round(mid[1], 3)) in seen: continue
            seen.add((round(mid[0], 3), round(mid[1], 3)))
            print(f"    rule (a): the strip {f3(c['a'])} -> {f3(c['b'])} ({c['L']:.3f} m, t {c['t']:.3f}) was left out of the wall solid, owned by a {c['by']}")
    gs = gaps_near(fl, a, b)
    if not gs: print('    no gap found by the finder on this line')
    for g in gs:
        for r in describe_gap(M, fl, g): print(r)
        if leaves:
            print('      door-layer lines along this gap:')
            for r in leaf_lines(fl, g): print(r)
    for r in swings_near(M, fl, a, b): print(r)


def explain_bay(M, fl, k):
    """The bay rule of detect_floor (glazing in no gap), step by step, for the glazing bands along key facet k."""
    a, b = tuple(k['a']), tuple(k['b'])
    u = unit(sub(b, a)); G = fl.G
    print(f"\n=== {k['id']} window ({k.get('subtype', '')[:60]}): {f3(a)} -> {f3(b)}, w {math.dist(a, b):.3f}")
    hit = False
    for bd in fl.bands:
        if ang_diff(bd.u, u) > 5: continue
        m = bd.at((bd.s0 + bd.s1) / 2)
        if Point(m).distance(LineString([a, b])) > 0.3: continue
        hit = True
        lm = (bd.l0 + bd.l1) / 2
        print(f"    BAND {f3(bd.at(bd.s0))} -> {f3(bd.at(bd.s1))} length {bd.length:.3f}, layers {sorted(bd.lays)}, used by a gap: {bd.used}")
        if bd.used or bd.length < 0.5: continue
        iv = [(x - 0.4 + bd.s0, y - 0.4 + bd.s0) for x, y in G.cover(bd.at(bd.s0 - 0.4, lm), bd.u, bd.length + 0.8)]
        sm = (bd.s0 + bd.s1) / 2
        left = [y for x, y in iv if y <= sm]; right = [x for x, y in iv if x >= sm]
        s0 = max(left) if left and bd.s0 - 0.25 <= max(left) <= bd.s0 + 0.05 else None
        s1 = min(right) if right and bd.s1 - 0.05 <= min(right) <= bd.s1 + 0.25 else None
        print(f"      wall solid along its line from 0.4 m before to 0.4 m after: {iv3([(x - bd.s0, y - bd.s0) for x, y in iv])} "
              f"(band 0-{bd.length:.3f}); wall end found at its start: {s0 is not None}, at its end: {s1 is not None}")
        ends = ['wall' if s0 is not None else None, 'wall' if s1 is not None else None]
        if s0 is None: s0 = M.corner_end(bd, fl.bands, bd.s0, lm); ends[0] = 'corner' if s0 is not None else None
        if s1 is None: s1 = M.corner_end(bd, fl.bands, bd.s1, lm); ends[1] = 'corner' if s1 is not None else None
        print(f"      ends: {ends}")
        if s0 is None or s1 is None or ends == ['corner', 'corner']:
            print("      -> no bay: an end is neither a wall end nor a post-less glass corner, or both are corners"); continue
        inline = [e == 'wall' and M.in_line_end(G, bd, se, lm) for e, se in ((ends[0], s0 - 0.03), (ends[1], s1 + 0.03))]
        glass_only = 'window' not in bd.roles
        print(f"      wall ends in the glazing's own line (in_line_end): {inline}; glass layers only: {glass_only}")
        if M.glazed_corridor(bd, fl.bands): print('      -> no bay: one side of a glazed corridor'); continue
        if not (all(inline) if glass_only else (any(inline) or 'corner' not in ends)):
            print('      -> no bay: glass-only glazing needs wall ends in its own line at both ends (rule 5)'); continue
        if glass_only and M.along_wall(fl, bd): print('      -> no bay: glass against a wall that runs on unbroken'); continue
        print('      -> a bay window')
    if not hit: print('    no glazing band along this facet')


def main():
    what = set(sys.argv[1:]) or {'reproduce', 'changes', 'key', 'extras', 'optional', 'found'}
    key = {o['id']: o for o in json.loads(KEY.read_text(encoding='utf-8'))['openings']}
    F, RES, SC, DET = {}, {}, {}, {}
    for f, M in MOD.items():
        fl, ops, res = setup(M)
        F[f], RES[f] = fl, res
        SC[f] = json.loads(SCORE[f].read_text(encoding='utf-8'))['floors'][fl.name]
        DET[f] = {o['id']: o for o in res}
        print(f"frozen {f} on {MAPPING.name}: {len(res)} openings, {fl.T['total']:.1f} s; wall solid {len(fl.G.parts)} parts, "
              f"{len(fl.strips)} strips, {len(fl.gaps)} gaps (T ends left out), {len(fl.swings)} swing arcs, {len(fl.bands)} glazing bands")
        if 'reproduce' in what:
            held = json.loads(HELD_OUT[f].read_text(encoding='utf-8'))
            same = held['openings'] == json.loads(json.dumps(res))
            print(f"  the openings of this run are those of the held-out output ({HELD_OUT[f].parent.name}/{HELD_OUT[f].name}): {same}")
            if M is D2:
                ex = M.script_extras(fl, M.extras(fl, ops))
                print(f"  and its extras block (door symbols no opening used, ...) is the held-out one: {held['floors'][fl.name] == json.loads(json.dumps(ex))}")
            if not same: print(f"  DIFFERENT: {len(held['openings'])} held out, {len(res)} here")

    if 'changes' in what:
        print('\n################ what door finder 2 changed against door finder 1 on this drawing (records matched by kind and both ends within 1 mm)')
        r1, r2 = RES['door finder 1'], RES['door finder 2']
        def same(o, q):
            return o['kind'] == q['kind'] and min(max(math.dist(o['a'], q['a']), math.dist(o['b'], q['b'])),
                                                  max(math.dist(o['a'], q['b']), math.dist(o['b'], q['a']))) <= 0.001
        used = set()
        for o in r1:
            q = next((q for q in r2 if q['id'] not in used and same(o, q)), None)
            if q is None: print(f"  only door finder 1: {o['id']} {o['kind']} {o['width']:.3f} {f3(o['a'])}-{f3(o['b'])} {o['evidence']}"); continue
            used.add(q['id'])
            diff = {k: (o[k], q[k]) for k in ('subtype', 'width', 'wallThickness', 'confidence', 'evidence', 'hinge', 'swing') if o.get(k) != q.get(k)}
            if diff: print(f"  {o['id']} / {q['id']} {o['kind']} {o['width']:.3f}: changed {diff}")
        for q in r2:
            if q['id'] not in used: print(f"  only door finder 2: {q['id']} {q['kind']} {q['width']:.3f} {f3(q['a'])}-{f3(q['b'])} {q['evidence']}")
        print('  the rule log of door finder 2 on this drawing:')
        for line in F['door finder 2'].log: print('    ' + line)
        fl2 = F['door finder 2']
        ed = D2.floor_edge(fl2)
        walls = fl2.G.g.bounds
        print(f"  rule (b)'s floor edge (the minimum rotated rectangle of every kept item): x {ed.bounds[0]:.3f}-{ed.bounds[2]:.3f}, "
              f"y {ed.bounds[1]:.3f}-{ed.bounds[3]:.3f}; the wall solid spans x {walls[0]:.3f}-{walls[2]:.3f}, y {walls[1]:.3f}-{walls[3]:.3f}")
        frame = [p for p in fl2.P if p.lay == '0' and p.pts and max(x for x, _ in p.pts) - min(x for x, _ in p.pts) > 30]
        for p in frame:
            xs, ys = [x for x, _ in p.pts], [y for _, y in p.pts]
            print(f"    kept item {p.i} on layer 0 (no role, read as context): {p.t} x {min(xs):.3f}-{max(xs):.3f}, y {min(ys):.3f}-{max(ys):.3f}: "
                  f"the sheet's frame, so the floor's edge is the frame, not the view's crop (x 174.575, y -117.775)")

    if 'key' in what:
        print('\n################ scored key openings a finder missed, found not right, or read as another kind')
        ids = []
        for f in MOD:
            ids += [m['key'] for m in SC[f]['missed']] + [p['key'] for p in SC[f]['pairs'] if not (p['right'] and p['kindOk'])]
        for kid in sorted(set(ids)):
            k = key[kid]
            for f, M in MOD.items():
                p = next((p for p in SC[f]['pairs'] if p['key'] == kid), None)
                state = 'MISSED' if p is None else (f"found as {p['det']} {DET[f][p['det']]['kind']} w {p['widthDet']} {DET[f][p['det']]['evidence']}"
                                                    f"{(' (RIGHT)' if p['kindOk'] else ' (RIGHT, another kind)') if p['right'] else ' (not right)'}")
                at_opening(M, F[f], f"{f}: {kid} {k['kind']} ({k.get('subtype', '')[:70]}) {state}", tuple(k['a']), tuple(k['b']),
                           leaves=(k['kind'] == 'door' and p is not None and not p['kindOk']))

    if 'extras' in what:
        print('\n################ detections the key does not list (extras)')
        for f, M in MOD.items():
            fl = F[f]
            for x in SC[f]['extra']:
                d = DET[f][x['det']]
                a, b = tuple(d['a']), tuple(d['b'])
                u = unit(sub(b, a))
                print(f"\n=== {f}: {d['id']} {d['kind']} w {d['width']} {f3(a)} -> {f3(b)} t {d['wallThickness']} {d['evidence']}")
                for g in gaps_near(fl, a, b, 0.1):
                    if math.dist(g.at(g.w / 2), mul(add(a, b), 0.5)) > 0.2: continue
                    for r in describe_gap(M, fl, g): print(r)
                for tag, q, dirn in (('end a', a, mul(u, -1)), ('end b', b, u)):
                    pt = add(q, mul(dirn, 0.02))
                    parts = [g for g in fl.G.parts if g.distance(Point(pt)) < 0.03]
                    for g in parts:
                        x0, y0, x1, y1 = g.bounds
                        print(f"    {tag} {f3(q)} stands on a wall-solid part: bounds x {x0:.3f}-{x1:.3f} y {y0:.3f}-{y1:.3f}, area {g.area:.3f} m2")
                    if not parts: print(f"    {tag} {f3(q)}: no wall-solid part within 3 cm")
                # what stands in the gap on the layers the mapping ignores (the finders do not see them)
                mp = json.loads(MAPPING.read_text(encoding='utf-8'))
                ign = set(mp['layers'].get('ignore', []))
                Dc = M.prims.load(mp['cache'])
                bx = rect(a, u, 0.02, math.dist(a, b) - 0.02, -0.2, 0.2)
                seen = {}
                for it in Dc['items']:
                    if it['lay'] not in ign: continue
                    pts = it.get('pts') or ([it['ins']] if 'ins' in it else [])
                    if any(bx.contains(Point(pq)) for pq in pts):
                        seen.setdefault((it['lay'], it.get('name') or (it.get('path') or '').split('>')[-1][:50] or it['t']), 0)
                        seen[(it['lay'], it.get('name') or (it.get('path') or '').split('>')[-1][:50] or it['t'])] += 1
                for (lay, what_), n in sorted(seen.items()):
                    print(f"    in the gap on ignored layer {lay}: {n} item(s) of {what_[:70]}")
        log = [line for line in F['door finder 2'].log if line.startswith('rule (f)')]
        print('\n  door finder 2 dropped these passages as recess mouths (rule f):')
        for line in log: print('    ' + line)

    if 'optional' in what:
        print('\n################ optional key entries (not counted either way) that no finder found, or found at another width')
        for f in MOD:
            print(f"  {f}: optional found {len(SC[f]['optionalFound'])} of {SC[f]['optionalKeys']}")
        found = {f: {x['key']: x['det'] for x in SC[f]['optionalFound']} for f in MOD}
        same_records = all(found['door finder 1'].keys() == found['door finder 2'].keys() and
                           all({k_: v for k_, v in DET['door finder 1'][found['door finder 1'][i]].items() if k_ != 'id'} ==
                               {k_: v for k_, v in DET['door finder 2'][found['door finder 2'][i]].items() if k_ != 'id'} for i in found['door finder 1'])
                           for _ in [0])
        print(f"  the two finders found the same optional entries with the same records (ids apart): {same_records}")
        M, fl = D2, F['door finder 2']
        for kid, k in key.items():
            if not k.get('optional'): continue
            det = found['door finder 2'].get(kid)
            wrong_w = det and abs(DET['door finder 2'][det]['width'] - k['width']) > max(0.10, 0.10 * k['width'])
            if det and not wrong_w: continue
            if k['kind'] == 'window':
                explain_bay(M, fl, k); continue
            state = 'NOT FOUND' if not det else f"found as {det} w {DET['door finder 2'][det]['width']} {DET['door finder 2'][det]['evidence']}"
            at_opening(M, fl, f"door finder 2: {kid} {k['kind']} ({k.get('subtype', '')[:70]}) {state}", tuple(k['a']), tuple(k['b']))

    if 'found' in what:
        print('\n################ scored key openings found right and of the key\'s kind (for comparison)')
        for kid, k in key.items():
            if k.get('optional'): continue
            row = []
            for f in MOD:
                p = next((p for p in SC[f]['pairs'] if p['key'] == kid), None)
                if p and p['right'] and p['kindOk']:
                    d = DET[f][p['det']]
                    row.append(f"{f} {d['id']} {d['kind']} {d['subtype']} w {d['width']:.3f} ends off {p['endErr']:.3f} {d['evidence']}")
            if row: print(f"  {kid} ({k['kind']} {k['width']}): " + ' | '.join(row))


if __name__ == '__main__':
    main()
