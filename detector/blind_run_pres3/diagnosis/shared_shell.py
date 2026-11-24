"""Does Pres-3.dwg share its shell with the fifth drawing (`presidential suite_layout.dwg`, cache suite_revit), on which
door finder 2 was developed from 17 Nov? And which key openings of Pres-3 lie in that shared shell (in effect
development openings for door finder 2) and which in the new interior layout (truly held out)?

  OPENINGS_DATA=<WORK> python -B blind_run_pres3/diagnosis/shared_shell.py        (Git Bash, from detector/)

<WORK> holds both drawing caches, pres3/prims.pkl and suite_revit/prims.pkl, made as in "Run it" of ../../README.md
(neither is kept in the project; the fifth's is made from `presidential suite_layout.dwg` in the project folder).
Changes nothing and runs no door finder. It reads the two caches, the two audited keys, the two finders' outputs and
audited scores on Pres-3, and the stored outputs of both finders on the fifth drawing (door finder 1's held-out run of
10 Nov, door finder 2's run with the same first-run mapping in ../../output_v2/).

1. Alignment: the Revit elements both drawings hold (block inserts whose names carry the same element id, found once
   in each) give the shift from one drawing's coordinates to the other's; every shared insert is checked against it.
2. Walls: the solid wall fills of both drawings, overlaid with that shift. The fifth drawing's shell (its A-WALL and
   S-COLS fills; its suite partitions are on layer 0) against all of Pres-3's walls, and the interior walls both ways.
3. Each key opening of Pres-3 (scored and optional) is in the shared shell when the fifth drawing's key has the same
   opening (same kind, both ends within 1 cm) and its door is drawn by the same element (the same block insert with
   the same element id at the same point, or, with no block, the same door-layer lines within 2 mm). For each, the
   wall fill within 1 m of the opening is compared too (the surroundings the finders read).
4. Both finders' figures split by that, and both finders' readings of the shared openings on the two drawings.
Writes shared_shell.json and shared_shell.png beside this file; the printed output is kept in shared_shell_output.txt.
"""
import json, math, os, pickle, re, statistics, sys
from collections import Counter
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RUN = HERE.parent
DETECTOR = RUN.parent
sys.path.insert(0, str(RUN / 'frozen_code'))
sys.path.insert(0, str(DETECTOR / 'tools'))
import score as scorer                          # noqa: E402  tools/score.py (its matching rules)
from geomkit import even_odd, polys              # noqa: E402  the frozen geometry helpers (fills as the finders read them)
from shapely.geometry import LineString, box as sbox      # noqa: E402
from shapely.ops import unary_union             # noqa: E402
from shapely import affinity                    # noqa: E402

WORK = Path(os.environ['OPENINGS_DATA'])
KEY6 = json.loads((DETECTOR / 'keys' / 'pres3' / 'pres3_audited.json').read_text(encoding='utf-8'))
KEY5 = json.loads((DETECTOR / 'keys' / 'suite_revit' / 'suite_revit_audited.json').read_text(encoding='utf-8'))
OUT6 = {f: json.loads((RUN / 'output_first_mapping' / v / 'pres3.json').read_text(encoding='utf-8'))
        for f, v in (('door finder 1', 'v1'), ('door finder 2', 'v2'))}
SC6 = {f: json.loads((RUN / f'score_first_mapping_{v}_audited.json').read_text(encoding='utf-8'))['floors']['pres3']
       for f, v in (('door finder 1', 'v1'), ('door finder 2', 'v2'))}
OUT5 = {'door finder 1': json.loads((DETECTOR / 'blind_run_suite_revit' / 'output_first_mapping' / 'suite_revit.json').read_text(encoding='utf-8')),
        'door finder 2': json.loads((DETECTOR / 'output_v2' / 'suite_revit_first_run_openings.json').read_text(encoding='utf-8'))}
FINDERS = ['door finder 1', 'door finder 2']
WALLS = {'A-WALL', 'A-WALL-PATT', 'S-COLS'}
DOORS = {'A-DOOR', 'A-DOOR-FRAM', 'A-DOOR-HDLN'}


def load(name):
    return pickle.load(open(WORK / name / 'prims.pkl', 'rb'))


def eid(name):
    """The Revit element id in an exported block name ('...-3324155-GENERAL ARRANGEMENT PLAN'), or a type tag (V24)."""
    m = re.search(r'-([0-9]{6,9}|V[0-9]+)-GENERAL', name or '')
    return m.group(1) if m else None


def inserts(D):
    return [d for d in D['items'] if d['t'] == 'INSERT' and d.get('depth', 0) <= 1]


def fills(D, lays):
    out = []
    for d in D['items']:
        if d['t'] == 'HATCH' and d.get('solid') and d['lay'] in lays:
            g = even_odd(d['loops'])
            if not g.is_empty: out.append(g.buffer(0))
    return unary_union(out)


def segments(D, lays, shift=(0.0, 0.0)):
    out = []
    for d in D['items']:
        if d['lay'] not in lays or 'pts' not in d or d['t'] == 'INSERT': continue
        p = [(x + shift[0], y + shift[1]) for x, y in d['pts']]
        if d.get('closed') and len(p) > 2: p = p + [p[0]]
        out += [(a, b) for a, b in zip(p, p[1:]) if math.dist(a, b) > 1e-4]
    return out


def seg_in(s, bx):
    return LineString(s).intersects(bx)


def twin(s, pool, tol=0.002):
    a, b = s
    return any((math.dist(a, c) <= tol and math.dist(b, d) <= tol) or (math.dist(a, d) <= tol and math.dist(b, c) <= tol) for c, d in pool)


def opening_box(o, along=0.3, across=1.0):
    a, b = o['a'], o['b']
    return LineString([a, b]).buffer(across, cap_style='flat').union(LineString([a, b]).buffer(along))


def ends_off(o, k):
    return min(max(math.dist(o['a'], k['a']), math.dist(o['b'], k['b'])), max(math.dist(o['a'], k['b']), math.dist(o['b'], k['a'])))


def ends_on(o, W, beyond=0.03):
    """Do both ends of opening o stand on wall material of W (the point `beyond` past each end, on its line)?"""
    from shapely.geometry import Point
    a, b = o['a'], o['b']
    L = math.dist(a, b)
    u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    pa, pb = Point(a[0] - u[0] * beyond, a[1] - u[1] * beyond), Point(b[0] + u[0] * beyond, b[1] + u[1] * beyond)
    return bool(W.buffer(0.002).contains(pa) and W.buffer(0.002).contains(pb))


def main():
    P, S = load('pres3'), load('suite_revit')

    # ---- 1. the shift, from the Revit elements both drawings hold
    ip, is_ = inserts(P), inserts(S)
    cp, cs = Counter(d['name'] for d in ip), Counter(d['name'] for d in is_)
    once = sorted(n for n in cp if cp[n] == 1 and cs.get(n) == 1 and eid(n))
    dx = [next(d for d in ip if d['name'] == n)['ins'][0] - next(d for d in is_ if d['name'] == n)['ins'][0] for n in once]
    dy = [next(d for d in ip if d['name'] == n)['ins'][1] - next(d for d in is_ if d['name'] == n)['ins'][1] for n in once]
    SH = (round(statistics.median(dx), 4), round(statistics.median(dy), 4))
    print(f"1. ALIGNMENT: {len(once)} block inserts carry the same name (with the same element id) once in each drawing; "
          f"the shift from the fifth drawing to Pres-3 is x {SH[0]:+.4f} m, y {SH[1]:+.4f} m "
          f"(spread of the {len(once)} shifts: x {max(dx) - min(dx):.4f}, y {max(dy) - min(dy):.4f} m); no turn, no mirror")
    shared_ins, only6 = [], []
    for d in ip:
        q = (d['ins'][0] - SH[0], d['ins'][1] - SH[1])
        tw = [e for e in is_ if e['name'] == d['name'] and math.dist(e['ins'], q) <= 0.001 and abs((e.get('rot', 0) - d.get('rot', 0) + 180) % 360 - 180) < 0.01
              and (e.get('sx', 1) * e.get('sy', 1) > 0) == (d.get('sx', 1) * d.get('sy', 1) > 0)]
        (shared_ins if tw else only6).append(d)
    by = lambda L: dict(Counter(d['lay'] for d in L))
    print(f"   inserts of Pres-3 with a twin in the fifth drawing (same name, point within 1 mm, same turn and mirror): {len(shared_ins)} of {len(ip)}")
    print(f"     shared, by layer: {by(shared_ins)}")
    print(f"     Pres-3 only, by layer: {by(only6)}")
    for d in sorted(shared_ins + only6, key=lambda d: (d['lay'], d['name'])):
        if d['lay'] in DOORS | {'S-COLS', 'M-EQPM', 'A-WALL'}:
            print(f"     {'SHARED ' if d in shared_ins else 'pres3 only'} {d['lay']:12} {d['name'][:80]:80} at ({d['ins'][0]:.4f}, {d['ins'][1]:.4f})")
    s_door = [e for e in is_ if e['lay'] in DOORS]
    print(f"   door-layer inserts of the fifth drawing: {len(s_door)}; with a twin in Pres-3: "
          f"{sum(1 for e in s_door if any(d['name'] == e['name'] and math.dist(d['ins'], (e['ins'][0] + SH[0], e['ins'][1] + SH[1])) <= 0.001 for d in ip))}")

    # ---- 2. the walls
    W6 = fills(P, WALLS)                                                 # every wall of Pres-3 (all on A-WALL, filled)
    W5shell = affinity.translate(fills(S, WALLS), *SH)                   # the fifth's shell: A-WALL and S-COLS
    W5all = affinity.translate(fills(S, WALLS | {'0'}), *SH)            # ... and its suite partitions (layer 0 fills)
    tol = 0.002
    print(f"\n2. WALLS (solid fills; the fifth's shifted onto Pres-3)")
    print(f"   Pres-3, all walls: {W6.area:.3f} m2.  The fifth's shell (A-WALL, S-COLS): {W5shell.area:.3f} m2, of which "
          f"{W5shell.difference(W6.buffer(tol)).area:.4f} m2 is not in Pres-3's walls (2 mm tolerance):")
    for g in polys(W5shell.difference(W6.buffer(tol))):
        if g.area > 1e-4: print(f"     not in Pres-3: x {g.bounds[0]:.3f}-{g.bounds[2]:.3f}, y {g.bounds[1]:.3f}-{g.bounds[3]:.3f}, {g.area:.4f} m2")
    int6 = W6.difference(W5shell.buffer(tol))
    int5 = W5all.difference(W5shell.buffer(tol))
    print(f"   Pres-3's walls beyond that shell (its interior): {int6.area:.3f} m2, of which {int6.difference(W5all.buffer(tol)).area:.3f} m2 "
          f"({100 * int6.difference(W5all.buffer(tol)).area / int6.area:.0f} %) is in no wall of the fifth drawing")
    print(f"   The fifth's suite partitions (layer 0 fills beyond its shell): {int5.area:.3f} m2, of which "
          f"{int5.difference(W6.buffer(tol)).area:.3f} m2 ({100 * int5.difference(W6.buffer(tol)).area / int5.area:.0f} %) is in no wall of Pres-3")

    # ---- 3. each key opening of Pres-3
    seg6 = segments(P, DOORS)
    seg5 = segments(S, DOORS, SH)
    k5 = [dict(o, a=[o['a'][0] + SH[0], o['a'][1] + SH[1]], b=[o['b'][0] + SH[0], o['b'][1] + SH[1]]) for o in KEY5['openings']]
    rows = []
    print(f"\n3. KEY OPENINGS OF PRES-3 (the fifth key shifted by the same amount). In the shared shell = the fifth key has the "
          f"same opening (same kind, both ends within 1 cm) and the same element draws it (a door: the same door block, same "
          f"element id, same point; with no block, the same door-layer lines within 2 mm; a curtain-wall facet: the same glass "
          f"panel; a passage: the same wall fill within 1 m). 'Surroundings' = the wall fill within 1 m of the opening, both "
          f"drawings' walls compared (m2 that differ).")
    for o in KEY6['openings']:
        m = scorer.match(k5, [o])
        tw = k5[m[0][0]] if m else None
        e = ends_off(o, tw) if tw else None
        same_key = bool(tw and tw['kind'] == o['kind'] and e <= 0.01)
        near = LineString([o['a'], o['b']]).buffer(1.0)
        wd = W6.intersection(near).symmetric_difference(W5all.intersection(near)).buffer(-tol).area
        lone6 = lone5 = None
        if o['kind'] == 'door':
            bx = opening_box(o, 0.3, 1.0)
            ins6 = [d for d in ip if d['lay'] in DOORS and bx.contains(sbox(*[c - 1e-9 for c in d['ins']], *[c + 1e-9 for c in d['ins']]))]
            if ins6:
                same_el = all(d in shared_ins for d in ins6)
                how = (('the same door block (' if same_el else 'another door block (') +
                       ', '.join(d['name'].split(' - ')[0] + ' ' + (eid(d['name']) or '?') for d in ins6) + ')')
            else:                                              # drawn with lines: the door-layer lines of its own span
                u = scorer.width(o)
                span = LineString([o['a'], o['b']]).buffer(1.0, cap_style='flat')
                cut = LineString([o['a'], o['b']]).interpolate(0.01), LineString([o['a'], o['b']]).interpolate(u - 0.01)
                span = LineString(cut).buffer(1.0, cap_style='flat')
                s6 = [s for s in seg6 if seg_in(s, span)]
                s5 = [s for s in seg5 if seg_in(s, span)]
                lone6 = sum(1 for s in s6 if not twin(s, s5))
                lone5 = sum(1 for s in s5 if not twin(s, s6))
                same_el = bool(s6) and lone6 == 0 and lone5 == 0
                how = (f'the same door lines ({len(s6)})' if same_el else
                       f'door lines that differ ({lone6} of {len(s6)} not in the fifth, {lone5} of {len(s5)} of the fifth not here)' if s6 or s5
                       else 'no door-layer line')
        elif o['kind'] == 'window':
            seg = LineString([o['a'], o['b']])
            pan = [d for d in ip if d['lay'] == 'A-GLAZ-CURT' and seg.distance(sbox(*d['ins'], *d['ins'])) <= 0.2]
            same_el = bool(pan) and all(d in shared_ins for d in pan)
            how = ('the same glass panel (' if same_el else 'another glass panel (') + ', '.join(eid(d['name']) or '?' for d in pan) + ')'
        else:
            same_el = wd < 0.005
            how = 'the same wall fill within 1 m' if same_el else 'other walls within 1 m'
        shell = same_key and same_el
        on_shell = ends_on(o, W5shell) and ends_on(o, W6)
        r = {'id': o['id'], 'kind': o['kind'], 'optional': bool(o.get('optional')), 'width': round(scorer.width(o), 3),
             'fifthKeyTwin': tw['id'] if tw else None, 'endsOffFromTwin': round(e, 4) if tw else None,
             'sameKeyOpening': same_key, 'drawnBy': how, 'sameElement': same_el,
             'doorLinesNotInFifth': lone6, 'doorLinesOfFifthNotHere': lone5, 'endsOnTheFifthsShell': on_shell,
             'surroundingsDiffM2': round(wd, 4), 'group': 'shared shell' if shell else 'new layout'}
        rows.append(r)
        print(f"   {o['id']} {o['kind']:7} {'optional' if o.get('optional') else 'scored  '} w {r['width']:.3f}: fifth key "
              f"{(tw['id'] + f' (ends {e:.4f} m off)') if tw else 'none':26} drawn by {how}; both ends on the fifth's shell walls: "
              f"{'yes' if on_shell else 'no'}; surroundings differ by {wd:.4f} m2 "
              f"-> {r['group'].upper()}")

    # ---- 4. the split
    grp = {r['id']: r['group'] for r in rows}
    scored = [o for o in KEY6['openings'] if not o.get('optional')]
    split = {}
    print(f"\n4. BOTH FINDERS' HELD-OUT FIGURES, SPLIT (audited key; RIGHT = found, width and class right)")
    for f in FINDERS:
        sc = SC6[f]
        pairs = {p['key']: p for p in sc['pairs']}
        split[f] = {}
        for g in ('shared shell', 'new layout', 'all'):
            ks = [o for o in scored if g == 'all' or grp[o['id']] == g]
            right = [o['id'] for o in ks if o['id'] in pairs and pairs[o['id']]['right']]
            found = [o['id'] for o in ks if o['id'] in pairs]
            same_kind = [o['id'] for o in ks if o['id'] in pairs and pairs[o['id']]['kindOk']]
            kinds = {}
            for kind in ('door', 'passage', 'window'):
                kk = [o for o in ks if o['kind'] == kind]
                if kk: kinds[kind] = {'key': len(kk), 'right': sum(1 for o in kk if o['id'] in right)}
            ex = []
            for x in sc['extra']:
                d = next(o for o in OUT6[f]['openings'] if o['id'] == x['det'])
                # an extra lies in the shared shell when both its ends stand on the fifth drawing's shell walls (its A-WALL
                # and S-COLS fills, shifted); beside that: the wall fill within 1 m compared, and did the same finder report
                # the same detection on the fifth drawing (both ends within 1 cm)?
                near = LineString([d['a'], d['b']]).buffer(1.0)
                wdx = W6.intersection(near).symmetric_difference(W5all.intersection(near)).buffer(-tol).area
                same5 = [q for q in OUT5[f]['openings'] if ends_off(d, dict(q, a=[q['a'][0] + SH[0], q['a'][1] + SH[1]],
                                                                              b=[q['b'][0] + SH[0], q['b'][1] + SH[1]])) <= 0.01]
                on_shell = ends_on(d, W5shell) and ends_on(d, W6)
                ex.append({'det': d['id'], 'kind': d['kind'], 'width': d['width'], 'endsOnTheFifthsShell': on_shell,
                           'surroundingsDiffM2': round(wdx, 4), 'inFifthOutput': [q['id'] for q in same5],
                           'group': 'shared shell' if on_shell else 'new layout'})
            exs = [x for x in ex if g == 'all' or x['group'] == g]
            split[f][g] = {'scored': len(ks), 'found': len(found), 'right': len(right), 'sameKind': len(same_kind),
                           'rightShare': round(len(right) / len(ks), 3) if ks else None, 'byKind': kinds,
                           'notRight': sorted(set(o['id'] for o in ks) - set(right)),
                           'otherKind': sorted(set(found) - set(same_kind)), 'extras': exs}
            s_ = split[f][g]
            print(f"   {f}, {g:12}: {s_['right']:2} of {s_['scored']:2} right ({100 * s_['right'] / s_['scored']:.0f} %), found {s_['found']}, "
                  f"the key's kind {s_['sameKind']}; by kind " + ', '.join(f"{k} {v['right']} of {v['key']}" for k, v in kinds.items()) +
                  f"; not right: {', '.join(s_['notRight']) or 'none'}; another kind: {', '.join(s_['otherKind']) or 'none'}; "
                  f"extras {len(exs)}" + (" (" + '; '.join(x['det'] + ' ' + x['kind'] + ' ' + format(x['width'], '.3f') + ' m, both ends on the shell walls of the fifth drawing: ' + ('yes' if x['endsOnTheFifthsShell'] else 'no') + ', surroundings differ by ' + format(x['surroundingsDiffM2'], '.4f') + ' m2, the same detection on the fifth drawing: ' + ('/'.join(x['inFifthOutput']) or 'none') for x in exs) + ")" if exs else ''))
    opt = [o for o in KEY6['openings'] if o.get('optional')]
    print(f"   optional entries: {sum(1 for o in opt if grp[o['id']] == 'shared shell')} in the shared shell, "
          f"{sum(1 for o in opt if grp[o['id']] == 'new layout')} in the new layout ({', '.join(o['id'] for o in opt if grp[o['id']] == 'new layout')})")

    # ---- 5. the shared openings on the two drawings
    print(f"\n5. THE SHARED DOORS AND THE EXTRAS: what each finder read on the fifth drawing (door finder 1: the held-out run "
          f"of 10 Nov; door finder 2: ../../output_v2/suite_revit_first_run_openings.json, the same first-run mapping) and on Pres-3")
    k5ids = {o['id']: o for o in KEY5['openings']}
    fmt = lambda d: (f"{d['id']} {d['kind']} {d['width']:.3f} m, {'; '.join(d['evidence'][:2])}" if d else 'not found')
    for r in rows:
        if r['group'] != 'shared shell' or r['kind'] != 'door': continue
        o = next(x for x in KEY6['openings'] if x['id'] == r['id'])
        for f in FINDERS:
            m6 = scorer.match([o], OUT6[f]['openings'])
            d6 = OUT6[f]['openings'][m6[0][1]] if m6 else None
            q = k5ids[r['fifthKeyTwin']]
            m5 = scorer.match([q], OUT5[f]['openings'])
            d5 = OUT5[f]['openings'][m5[0][1]] if m5 else None
            print(f"   {r['id']}{' (optional)' if r['optional'] else ''} = {q['id']} {f}: fifth drawing: {fmt(d5)}  |  Pres-3: {fmt(d6)}")
    for f in FINDERS:
        for x in SC6[f]['extra']:
            d = next(o for o in OUT6[f]['openings'] if o['id'] == x['det'])
            same5 = [q for q in OUT5[f]['openings'] if ends_off(d, dict(q, a=[q['a'][0] + SH[0], q['a'][1] + SH[1]],
                                                                          b=[q['b'][0] + SH[0], q['b'][1] + SH[1]])) <= 0.01]
            print(f"   extra of {f} on Pres-3: {fmt(d)}  |  on the fifth drawing: {', '.join(fmt(q) for q in same5) or 'no detection with the same ends'}")
    units = [scorer.centre(k5ids[i]) for i in ('SR-15', 'SR-16')]          # the fifth key's two unit doors
    mouths = [q for q in KEY5['rejected'] if any(math.dist(q['where'][:2], c) <= 0.35 for c in units)]
    for f in FINDERS:
        hits = []
        for q in OUT5[f]['openings']:
            if q['kind'] != 'passage': continue
            c = scorer.centre(q)
            if any(math.dist(c, k['where'][:2]) <= 0.1 for k in mouths): hits.append(q['id'])
        print(f"   the two recess mouths in front of the unit doors, {f} on the fifth drawing: {', '.join(hits) or 'no passage there'}")

    out = {'about': 'Made by shared_shell.py: the shift between the two drawings, the walls compared, each key opening of Pres-3 '
                    'classed as in the shared shell or in the new layout, and both finders\' held-out figures split by that.',
           'shiftFromFifthToPres3': SH, 'sharedInserts': len(shared_ins), 'insertsOfPres3': len(ip),
           'walls': {'pres3All': round(W6.area, 3), 'fifthShell': round(W5shell.area, 3),
                     'fifthShellNotInPres3': round(W5shell.difference(W6.buffer(tol)).area, 4),
                     'pres3Interior': round(int6.area, 3), 'pres3InteriorInNoWallOfFifth': round(int6.difference(W5all.buffer(tol)).area, 3),
                     'fifthInterior': round(int5.area, 3), 'fifthInteriorInNoWallOfPres3': round(int5.difference(W6.buffer(tol)).area, 3)},
           'openings': rows, 'split': split}
    (HERE / 'shared_shell.json').write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding='utf-8')
    picture(P, S, SH, W6, W5all, rows)
    print('\nwrote shared_shell.json and shared_shell.png')


def picture(P, S, SH, W6, W5all, rows):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection
    from matplotlib.lines import Line2D
    from matplotlib.patches import Patch
    both = W6.intersection(W5all)
    only6 = W6.difference(W5all.buffer(0.002))
    only5 = W5all.difference(W6.buffer(0.002))
    x0, y0, x1, y1 = 150.6, -118.3, 175.3, -104.2
    s = 110
    W, H = (x1 - x0) * s / 100 + 1.2, (y1 - y0) * s / 100 + 2.0
    fig = plt.figure(figsize=(W, H), dpi=100)
    ax = fig.add_axes([0.6 / W, 1.3 / H, (x1 - x0) * s / 100 / W, (y1 - y0) * s / 100 / H])
    for geom, c, a in ((both, '#555555', 0.85), (only6, '#2f6fd6', 0.75), (only5, '#f08c00', 0.55)):
        ps = [list(g.exterior.coords) for g in polys(geom) if g.area > 1e-5]
        ax.add_collection(PolyCollection(ps, facecolors=c, edgecolors='none', alpha=a, zorder=2))
    for d in P['items']:                                           # Pres-3's curtain wall, faint
        if d['lay'] in ('A-GLAZ-CURT', 'A-GLAZ-CWMG') and 'pts' in d:
            ax.plot(*zip(*d['pts']), color='#7fc8dc', lw=0.5, zorder=1)
    for r in rows:
        o = next(x for x in KEY6['openings'] if x['id'] == r['id'])
        if o['kind'] == 'window': continue
        c = '#111111' if r['group'] == 'shared shell' else '#0a8f2a'
        ax.plot([o['a'][0], o['b'][0]], [o['a'][1], o['b'][1]], color=c, lw=1.5 if r['optional'] else 4.0,
                ls='--' if r['optional'] else '-', solid_capstyle='butt', zorder=5)
        if not r['optional']:
            ax.text((o['a'][0] + o['b'][0]) / 2, (o['a'][1] + o['b'][1]) / 2, ' ' + o['id'], fontsize=7, color=c, weight='bold', zorder=6,
                    bbox=dict(boxstyle='square,pad=0.05', fc='white', ec='none', alpha=0.75))
    ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect('equal')
    ax.set_xticks(range(151, 176)); ax.set_yticks(range(-118, -103)); ax.tick_params(labelsize=7)
    ax.grid(color='#eadbc0', lw=0.4, zorder=0)
    ax.set_title(f"Pres-3.dwg and the fifth drawing (presidential suite_layout.dwg, shifted by x {SH[0]:+.4f}, y {SH[1]:+.4f} m): "
                 "walls in both, walls in one only, and the key openings in the shared shell or in the new layout", fontsize=10)
    fig.legend([Patch(color='#555555'), Patch(color='#2f6fd6', alpha=0.75), Patch(color='#f08c00', alpha=0.55),
                Line2D([0], [0], color='#111111', lw=4), Line2D([0], [0], color='#0a8f2a', lw=4),
                Line2D([0], [0], color='#111111', lw=1.5, ls='--')],
               ['wall fill in both drawings', 'wall fill in Pres-3 only', 'wall fill in the fifth drawing only (its suite partitions are on layer 0)',
                'scored key opening in the shared shell (the same opening, drawn by the same door element, in both drawings)',
                'scored key opening in the new layout', 'optional key entry (dashed; black shared, green new)'],
               loc='lower left', ncol=2, fontsize=8, frameon=False, bbox_to_anchor=(0.6 / W, 0.1 / H))
    fig.savefig(HERE / 'shared_shell.png')
    plt.close(fig)


if __name__ == '__main__':
    main()
