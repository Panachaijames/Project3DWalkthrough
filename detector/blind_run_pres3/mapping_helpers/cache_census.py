"""Census of the drawing cache (prims.pkl, world coordinates in drawing metres = DXF mm / 1000), per effective layer: item
types at the top level and inside blocks, extents (whole and the 1st-99th percentile of points), and where the items cluster
on the sheet (a coarse occupancy grid). Used to see whether the sheet holds one plan or several, and where each layer's
items lie. Reads the drawing cache only, never the detector's output.

Usage: python -B cache_census.py <prims.pkl> [out.txt] [--cell 5]
"""
import collections, math, pickle, sys


def pts_of(d):
    return d.get('pts') or [q for l in d.get('loops', []) for q in l] or ([d['ins']] if 'ins' in d else [])


def pct(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, max(0, int(round(p / 100 * (len(v) - 1)))))]


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('pkl'); ap.add_argument('out', nargs='?'); ap.add_argument('--cell', type=float, default=5.0)
    a = ap.parse_args()
    cell = a.cell
    D = pickle.load(open(a.pkl, 'rb'))
    out = open(a.out, 'w', encoding='utf-8') if a.out else sys.stdout
    P = lambda *a: print(*a, file=out)
    items = D['items']
    allx, ally = [], []
    per = collections.defaultdict(lambda: {'t0': collections.Counter(), 'tB': collections.Counter(), 'xs': [], 'ys': [], 'areas': collections.Counter()})
    for d in items:
        s = per[d['lay']]
        (s['t0'] if d['depth'] == 0 else s['tB'])[d['t']] += 1
        s['areas'][d.get('area')] += 1
        for x, y in pts_of(d):
            s['xs'].append(x); s['ys'].append(y); allx.append(x); ally.append(y)
    P(f'{len(items)} items; area tags {dict(collections.Counter(d.get("area") for d in items))}')
    P(f'all points: x {min(allx):.3f}..{max(allx):.3f}  y {min(ally):.3f}..{max(ally):.3f}  '
      f'(1st-99th percentile x {pct(allx, 1):.2f}..{pct(allx, 99):.2f}  y {pct(ally, 1):.2f}..{pct(ally, 99):.2f})')
    # occupancy grid: count points per cell, print the cells that hold anything
    occ = collections.Counter((math.floor(x / cell), math.floor(y / cell)) for x, y in zip(allx, ally))
    gx = sorted({k[0] for k in occ}); gy = sorted({k[1] for k in occ})
    P(f'\n== occupied {cell:g} m cells (points per cell; columns = x from {gx[0] * cell:g} m, rows = y from the top)')
    P('        ' + ''.join(f'{int(x * cell):>7}' for x in range(gx[0], gx[-1] + 1)))
    for y in range(gy[-1], gy[0] - 1, -1):
        P(f'{int(y * cell):>7} ' + ''.join(f'{occ.get((x, y), 0) or ".":>7}' for x in range(gx[0], gx[-1] + 1)))
    P('\n== per effective layer (metres): top level / inside blocks; extent of all points; 1st-99th percentile box')
    for lay, s in sorted(per.items(), key=lambda kv: kv[0].upper()):
        if s['xs']:
            P(f'-- {lay:42} top {dict(s["t0"].most_common())}  blocks {dict(s["tB"].most_common())}')
            P(f'   x {min(s["xs"]):.3f}..{max(s["xs"]):.3f}  y {min(s["ys"]):.3f}..{max(s["ys"]):.3f}   '
              f'p1-p99 x {pct(s["xs"], 1):.2f}..{pct(s["xs"], 99):.2f}  y {pct(s["ys"], 1):.2f}..{pct(s["ys"], 99):.2f}')
        else:
            P(f'-- {lay:42} top {dict(s["t0"].most_common())}  blocks {dict(s["tB"].most_common())}  (no points)')
    P('\n== layer linetypes in the layer table (cache): ' + ', '.join(f'{k}={v}' for k, v in sorted(D['layers'].items()) if not k.startswith('__')))
    if out is not sys.stdout: out.close()


if __name__ == '__main__':
    main()
