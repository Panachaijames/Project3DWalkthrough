"""Compare the three labellers' lists of Pres-3.dwg (cache pres3), the sixth drawing of the door finders' held-out test.

Inputs (read, never changed): ../labels/labeller1.json (geometry first, the format of ../../suite_revit/labels/A.json),
../labels/labeller2.json (pictures first, the same format) and ../labels/labeller3.json (a geometry-only inventory: a list
whose first element is a header, the format of ../../suite_revit/labels/C.json). No detector output is read.

Matching is the scorer's own: match, centre, width and same_wall are imported from tools/score.py, not copied. Two entries
of two lists are the same opening when the centre of one lies within max(0.30 m, 0.30 x its width) of the other's and the
two lie along the same wall (within 15 degrees), one to one, nearest first. The three pairings (1-2, 1-3, 2-3) are joined
transitively into places, as keys/suite_revit/disputes/compare_full.py and tools/three_way.py do. Each place is checked:
  presence   all three lists have it
  one each   no list has two entries in the place
  kind       the same kind; a trailing '?' is the inventory's doubt and is stripped, as three_way.py does (it is noted)
  optional   the same optional flag
  ends       every pair's ends within 5 cm (three_way.py's rule for agreement)
  width      every pair's width difference within the scorer's tolerance max(0.10 m, 10 % of the width)
  floor      every entry carries the floor tag 'pres3'
A place with no issue is agreed; any issue makes it a dispute. Subtypes are free text and are printed side by side for
reading. Two cross-checks that are not about one place:
  rejected   every place a list rejected, against the openings of the other two lists: a rejected place whose point lies
             within the scorer's centre tolerance of another list's opening is a dispute (one list says opening, another
             says not); the nearest opening of each list is printed for every rejected place
  glass      the glass walls of lists 1 and 2 side by side (list 3, an inventory of openings, has none); glass walls are
             not scored, so a difference there is noted, not disputed

Writes, next to the key (../disputes/):
  comparison.json   every place with its members and checks, the rejected-place cross-check and the glass walls
  agreed.json       the agreed openings: list 1's record (as tools/three_way.py takes the first list's), with the three
                    lists' ids, the description's place id and the largest end and width differences
  disputes.json     each dispute with every list's version and what differs (empty list if there is none)

Usage (Git Bash, from detector/): python -B keys/pres3/scripts/compare.py
"""
import copy, json, math, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent                 # detector/keys/pres3/scripts
KEY = HERE.parent                                      # detector/keys/pres3
DET = KEY.parents[1]                                   # detector
sys.path.insert(0, str(DET / 'tools'))
from score import centre, width, match, same_wall     # noqa: E402  (the scorer's own matching, not edited)

LAB = KEY / 'labels'
OUT = KEY / 'disputes'
FLOOR = 'pres3'
NAMES = ('labeller1', 'labeller2', 'labeller3')
END_TOL = 0.05                                         # three_way.py: ends within 5 cm


def load():
    l1 = json.load(open(LAB / 'labeller1.json', encoding='utf-8'))
    l2 = json.load(open(LAB / 'labeller2.json', encoding='utf-8'))
    l3 = json.load(open(LAB / 'labeller3.json', encoding='utf-8'))
    head3 = l3[0] if l3 and l3[0].get('header') else {}
    ops = {'labeller1': l1['openings'], 'labeller2': l2['openings'],
           'labeller3': [o for o in l3 if not o.get('header')]}
    rej = {'labeller1': l1.get('rejected', []), 'labeller2': l2.get('rejected', []),
           'labeller3': head3.get('rejected', [])}
    glass = {'labeller1': l1.get('glassWalls', []), 'labeller2': l2.get('glassWalls', []), 'labeller3': []}
    return ops, rej, glass


def end_err(a, b):
    return min(max(math.dist(a['a'], b['a']), math.dist(a['b'], b['b'])),
               max(math.dist(a['a'], b['b']), math.dist(a['b'], b['a'])))


def kind_of(o): return o['kind'].rstrip('?')


def place_of(o):
    """The description's candidate id (PL-nn), from a list's 'place' field or from its notes; for reading only."""
    if o.get('place'): return o['place']
    m = re.search(r'\bPL-\d\d\b', (o.get('notes') or '') + ' ' + (o.get('note') or ''))
    return m.group(0) if m else None


def cluster(ops):
    names = list(ops)
    parent = {(n, i): (n, i) for n in names for i in range(len(ops[n]))}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    for p in range(len(names)):
        for q in range(p + 1, len(names)):
            for i, j, _ in match(ops[names[p]], ops[names[q]]):
                parent[find((names[p], i))] = find((names[q], j))
    groups = {}
    for k in parent: groups.setdefault(find(k), []).append(k)
    return list(groups.values())


def check(group, ops):
    by = {}
    for n, i in sorted(group): by.setdefault(n, []).append(ops[n][i])
    issues, notes = [], []
    doubled = [n for n, L in by.items() if len(L) > 1]
    if doubled: issues.append('two entries of one list in this place: ' + ', '.join(doubled))
    mem = {n: L[0] for n, L in by.items()}
    missing = [n for n in NAMES if n not in mem]
    if missing: issues.append('not in ' + ' + '.join(missing))
    kinds = {n: kind_of(o) for n, o in mem.items()}
    if len(set(kinds.values())) > 1: issues.append('kind ' + ' / '.join(f'{n} {o["kind"]}' for n, o in mem.items()))
    doubt = [f'{n} wrote {o["kind"]!r}' for n, o in mem.items() if o['kind'].endswith('?')]
    if doubt: notes.append('kind marked uncertain (' + '; '.join(doubt) + '); the kind without the mark is the same as '
                           'the other lists\' (three_way.py strips the mark)')
    opts = {n: bool(o.get('optional')) for n, o in mem.items()}
    if len(set(opts.values())) > 1: issues.append('optional ' + ' / '.join(f'{n} {v}' for n, v in opts.items()))
    floors = {n: o.get('floor') for n, o in mem.items()}
    bad_floor = [n for n, f in floors.items() if f != FLOOR]
    if bad_floor: issues.append('floor tag not pres3 in ' + ', '.join(bad_floor))
    ns = list(mem)
    worst_end, worst_w, pairs = 0.0, 0.0, {}
    for p in range(len(ns)):
        for q in range(p + 1, len(ns)):
            a, b = mem[ns[p]], mem[ns[q]]
            e, dw = end_err(a, b), abs(width(a) - width(b))
            tol = max(0.10, 0.10 * min(width(a), width(b)))
            cd = math.dist(centre(a), centre(b))
            pairs[f'{ns[p]}-{ns[q]}'] = {'endDiff': round(e, 4), 'widthDiff': round(dw, 4), 'centreDiff': round(cd, 4),
                                         'sameWall': same_wall(a, b)}
            worst_end, worst_w = max(worst_end, e), max(worst_w, dw)
            if dw > tol + 1e-9: issues.append(f'width {ns[p]} {width(a):.3f} / {ns[q]} {width(b):.3f} beyond tolerance {tol:.3f}')
    if worst_end > END_TOL + 1e-9: issues.append(f'ends differ by up to {worst_end:.4f} m')
    if 0 < worst_end <= END_TOL + 1e-9:
        notes.append(f'ends differ within the 5 cm of agreement, by up to {worst_end:.4f} m')
    c = centre(next(iter(mem.values())))
    places = sorted({p for p in (place_of(o) for o in mem.values()) if p})
    return {'at': [round(c[0], 4), round(c[1], 4)],
            'place': places[0] if len(places) == 1 else places,
            'ids': {n: o['id'] for n, o in mem.items()},
            'kind': {n: o['kind'] for n, o in mem.items()},
            'optional': opts,
            'width': {n: round(width(o), 4) for n, o in mem.items()},
            'ends': {n: [o['a'], o['b']] for n, o in mem.items()},
            'maxEndDiff': round(worst_end, 4), 'maxWidthDiff': round(worst_w, 4), 'pairs': pairs,
            'subtype': {n: o.get('subtype', '') for n, o in mem.items()},
            'issues': issues, 'notes': notes}, mem


def rejected_check(ops, rej):
    """Each rejected place against the openings of the other lists (scorer centre tolerance of the opening)."""
    rows, conflicts = [], []
    for n, R in rej.items():
        for r in R:
            w = r.get('where')
            if not w: continue
            row = {'list': n, 'id': r.get('id'), 'where': w, 'place': r.get('place'),
                   'reason': (r.get('reason') or '')[:160], 'nearest': {}}
            for m, L in ops.items():
                best = None
                for o in L:
                    d = math.dist(w, centre(o))
                    tol = max(0.30, 0.30 * width(o))
                    if best is None or d < best[0]: best = (d, o, tol)
                    if m != n and d <= tol:
                        conflicts.append({'rejectedBy': n, 'rejectedId': r.get('id'), 'where': w,
                                          'listedBy': m, 'opening': o['id'], 'kind': o['kind'],
                                          'distance': round(d, 4), 'tolerance': round(tol, 4)})
                if best:
                    row['nearest'][m] = {'opening': best[1]['id'], 'distance': round(best[0], 3),
                                         'withinTolerance': best[0] <= best[2]}
            rows.append(row)
    return rows, conflicts


def glass_check(glass):
    out = []
    g1, g2 = glass['labeller1'], glass['labeller2']
    for g in g1:
        best = min(g2, key=lambda h: math.dist(centre(g), centre(h))) if g2 else None
        if best is None: continue
        out.append({'labeller1': [g['a'], g['b']], 'labeller2': [best['a'], best['b']],
                    'centreDiff': round(math.dist(centre(g), centre(best)), 4), 'endDiff': round(end_err(g, best), 4),
                    'labeller1Notes': g.get('notes', '')[:120], 'labeller2Notes': best.get('notes', '')[:120]})
    return out


def main():
    ops, rej, glass = load()
    places, agreed, disputes = [], [], []
    for g in cluster(ops):
        rec, mem = check(g, ops)
        places.append(rec)
        if rec['issues']:
            disputes.append({'at': rec['at'], 'place': rec['place'], 'issues': rec['issues'], 'notes': rec['notes'],
                             'versions': {n: mem[n] for n in mem}})
        else:
            o = copy.deepcopy(mem['labeller1'])
            o['place'] = rec['place']
            o['lists'] = rec['ids']
            o['check'] = {'maxEndDiff': rec['maxEndDiff'], 'maxWidthDiff': rec['maxWidthDiff'], 'notes': rec['notes']}
            agreed.append(o)
    places.sort(key=lambda c: (not c['issues'], c['at'][0], c['at'][1]))
    num = lambda s: int(re.sub(r'\D', '', s) or 0)
    agreed.sort(key=lambda o: num(o['id']))
    rej_rows, conflicts = rejected_check(ops, rej)
    for c in conflicts:
        disputes.append({'at': c['where'], 'place': None,
                         'issues': [f"rejected by {c['rejectedBy']} ({c['rejectedId']}) but {c['listedBy']} lists "
                                    f"{c['opening']} ({c['kind']}) {c['distance']} m away (tolerance {c['tolerance']})"],
                         'notes': [], 'versions': {}})
    gl = glass_check(glass)
    counts = {n: len(L) for n, L in ops.items()}
    summary = {'lists': counts, 'places': len(places), 'agreed': len(agreed), 'disputes': len(disputes),
               'placesWithNotes': sum(1 for c in places if c['notes']),
               'rejectedPlaces': {n: len(R) for n, R in rej.items()}, 'rejectedConflicts': len(conflicts)}
    what = ('every place of the three lists (the scorer\'s matching from tools/score.py, pairwise, joined transitively) '
            'with its members and the checks: presence, one entry per list, kind (a trailing ? stripped and noted), '
            'optional flag, ends within 5 cm, width within the scorer\'s tolerance, floor tag; then every rejected place '
            'against the other lists\' openings, and the glass walls of lists 1 and 2 side by side')
    OUT.mkdir(exist_ok=True)
    (OUT / 'comparison.json').write_text(json.dumps({'what': what, 'summary': summary, 'places': places,
                                                     'rejected': rej_rows, 'glassWalls': gl}, indent=1,
                                                    ensure_ascii=False), encoding='utf-8')
    (OUT / 'agreed.json').write_text(json.dumps({'what': 'the openings all three lists agree on (list 1\'s record, '
                                                 'the three lists\' ids in "lists", the description\'s place in "place")',
                                                 'floor': FLOOR, 'openings': agreed}, indent=1, ensure_ascii=False),
                                     encoding='utf-8')
    (OUT / 'disputes.json').write_text(json.dumps({'what': 'every place where the lists differ (presence, kind, optional '
                                                   'flag, ends beyond 5 cm, width beyond the scorer\'s tolerance, '
                                                   'floor) and every rejected place that another list lists as an '
                                                   'opening; each with every list\'s version',
                                                   'disputes': disputes}, indent=1, ensure_ascii=False), encoding='utf-8')
    print(f"lists {counts}  places {len(places)}  agreed {len(agreed)}  disputes {len(disputes)}  "
          f"(rejected places {summary['rejectedPlaces']}, rejected-vs-listed conflicts {len(conflicts)})")
    for c in places:
        flag = '; '.join(c['issues']) if c['issues'] else 'agree'
        note = ('  NOTE ' + '; '.join(c['notes'])) if c['notes'] else ''
        print(f"{str(c['place']):6} {str(c['at']):22} {' '.join(c['ids'].get(n, '-') for n in NAMES):24} "
              f"{'/'.join(sorted(set(c['kind'].values()))):12} opt {'/'.join(sorted({str(v) for v in c['optional'].values()})):10} "
              f"w {c['width'].get('labeller1', '-')}  {flag}{note}")
    print('rejected places, nearest opening of each list:')
    for r in rej_rows:
        near = '  '.join(f"{m}: {v['opening']} {v['distance']}" + (' WITHIN' if v['withinTolerance'] else '')
                         for m, v in r['nearest'].items())
        print(f"  {r['list']:9} {str(r['id']):5} {str(r['where']):24} {near}")
    print('glass walls, list 1 against the nearest of list 2:')
    for g in gl:
        print(f"  {g['labeller1']}  ~  {g['labeller2']}  centre diff {g['centreDiff']}  end diff {g['endDiff']}")


if __name__ == '__main__':
    main()
