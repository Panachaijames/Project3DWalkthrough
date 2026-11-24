"""Checks of the causes named in ../README.md: what the SAME frozen door finders do when the lines a cause blames are
left out of, or moved in, a copy of the drawing's items. Nothing is fixed and nothing here is a result of the held-out
test: the held-out figures are the runs on the drawing as it is (../score_first_mapping_v1_audited.txt, _v2_audited.txt).
Done the way ../../blind_run_suite_revit/diagnosis/whatif.py did it for the fifth drawing.

  OPENINGS_DATA=<WORK> python -B blind_run_pres3/diagnosis/whatif.py        (Git Bash, from detector/)

Most of this drawing sits inside one block insert (one DXF handle for thousands of items), so the items are picked by
their geometry, not by handle: each test names the layer, the line and the stretch it touches (found with diagnose.py).
The printed output of 24 Nov 2026 is kept in whatif_output.txt.
"""
import json, sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import diagnose as X                            # noqa: E402
sys.path.insert(0, str(X.DETECTOR / 'tools'))
import score as scorer                          # noqa: E402

KEY = json.loads(X.KEY.read_text(encoding='utf-8'))


def horizontal(d, y, x0, x1, lay):
    """A LINE on layer lay along y (0.5 mm) lying wholly between x0 and x1."""
    if d['lay'] != lay or d['t'] != 'LINE' or 'pts' not in d: return False
    (xa, ya), (xb, yb) = d['pts'][0], d['pts'][-1]
    return abs(ya - y) <= 5e-4 and abs(yb - y) <= 5e-4 and min(xa, xb) >= x0 and max(xa, xb) <= x1


# The unit doors P3-16 and P3-17: A-WALL's two face lines (y -116.8744 and -116.9744) drawn on across each door
# opening between its frames (P3-16: x 168.6735-169.6735, P3-17: x 170.3435-171.3435; 2 cm kept clear of the ends).
UNIT_LINES = [(y, x0 + 0.02, x1 - 0.02) for x0, x1 in ((168.6735, 169.6735), (170.3435, 171.3435)) for y in (-116.8744, -116.9744)]


def without_unit_lines(items):
    out = [d for d in items if not any(horizontal(d, y, x0, x1, 'A-WALL') for y, x0, x1 in UNIT_LINES)]
    print(f"   (left out {len(items) - len(out)} line(s))")
    return out


# The pocket doors P3-05 and P3-07 in the 0.5 m TV wall: each leaf is drawn as four A-DOOR lines, 0.04 m thick, parked in
# its pocket with 0.06 m standing out into the opening. The test moves each leaf 0.05 m further out (into the opening).
LEAVES = [('P3-05', (161.2380, 161.2790), (-111.8600, -110.6500), -0.05),
          ('P3-07', (161.2380, 161.2790), (-109.3200, -108.3100), +0.05)]


def leaves_moved(items):
    out, n = [], 0
    for d in items:
        mv = None
        if d['lay'] == 'A-DOOR' and d['t'] == 'LINE' and 'pts' in d:
            for _, (x0, x1), (y0, y1), dy in LEAVES:
                if all(x0 <= x <= x1 and y0 <= y <= y1 for x, y in d['pts']): mv = dy
        if mv is None: out.append(d); continue
        d = dict(d); d['pts'] = [[x, y + mv] for x, y in d['pts']]; n += 1
        out.append(d)
    print(f"   (moved {n} line(s))")
    return out


def run(f, name, edit=None):
    print(f"\n== {f}: {name}")
    fl, ops, res = X.setup(X.MOD[f], edit)
    fr = scorer.score(KEY, {'openings': res})['floors'][fl.name]
    print(f"   {fr['right']} of {fr['keyCount']} right, {fr['matched']} found, {fr.get('kind', 0)} of the key's kind, "
          f"{len(fr['extra'])} not in the key, optional found {len(fr['optionalFound'])}/{fr['optionalKeys']}")
    print('   missed:', ', '.join(m['key'] for m in fr['missed']) or 'none')
    print('   not in the key:', ', '.join(f"{x['kind']} {x['width']:.3f} at ({x['at'][0]:.2f}, {x['at'][1]:.2f})" for x in fr['extra']) or 'none')
    return {p['key']: p for p in fr['pairs']}, {o['id']: o for o in res}


def show(by, det, ids):
    for k in ids:
        p = by.get(k)
        if not p: print(f"   {k}: not found"); continue
        d = det[p['det']]
        print(f"   {k}: {d['kind']} {d['subtype']} w {d['width']:.3f} (key {p['widthKey']:.3f}) "
              f"{'RIGHT' if p['right'] else 'not right'}{'' if p['kindOk'] else ', another kind'}  {d['evidence']}")


def main():
    for f in X.MOD:
        by, det = run(f, 'the drawing as it is (the held-out run)')
        show(by, det, ['P3-05', 'P3-07', 'P3-16', 'P3-17'])
    for f in X.MOD:
        by, det = run(f, "without A-WALL's two face lines drawn on across each unit door (4 lines)", without_unit_lines)
        show(by, det, ['P3-16', 'P3-17'])
    for f in X.MOD:
        by, det = run(f, 'with the two TV-wall pocket leaves drawn 0.05 m further out of their pockets (0.11 m in the opening, not 0.06)', leaves_moved)
        show(by, det, ['P3-05', 'P3-07'])


if __name__ == '__main__':
    main()
