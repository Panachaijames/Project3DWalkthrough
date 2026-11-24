"""Contact sheet: one panel per layer, the layer in red over the rest of the plan in light grey, each panel with its own
item count (drawing cache only, never the detector's output).

Usage: python -B layer_sheet.py <prims.pkl> <out.png> <x0> <y0> <x1> <y1> <cols> LAYER [LAYER ...] [--px N]
"""
import fnmatch, math, pickle, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection


def segs(d):
    out = []
    polys = [d['pts']] if 'pts' in d else d.get('loops', [])
    for p in polys:
        if not p: continue
        pp = p + [p[0]] if (d.get('closed') or 'loops' in d) and len(p) > 2 else p
        out += list(zip(pp, pp[1:])) if len(pp) > 1 else [(pp[0], (pp[0][0] + 0.01, pp[0][1]))]
    return out


def main():
    args = sys.argv[1:]
    px = 900
    if '--px' in args: i = args.index('--px'); px = int(args[i + 1]); del args[i:i + 2]
    D = pickle.load(open(args[0], 'rb'))
    x0, y0, x1, y1 = map(float, args[2:6]); cols = int(args[6]); layers = args[7:]
    rows = math.ceil(len(layers) / cols)
    w, h = x1 - x0, y1 - y0
    pw = px / 100; ph = pw * h / w
    fig, axs = plt.subplots(rows, cols, figsize=(cols * pw, rows * (ph + 0.3)), dpi=100, squeeze=False)
    per = {L: [] for L in layers}
    bg = []
    for d in D['items']:
        if 'text' in d: continue
        hit = [L for L in layers if fnmatch.fnmatchcase(d['lay'].upper(), L.upper())]
        ss = [s for s in segs(d) if not (max(s[0][0], s[1][0]) < x0 or min(s[0][0], s[1][0]) > x1 or max(s[0][1], s[1][1]) < y0 or min(s[0][1], s[1][1]) > y1)]
        if not ss: continue
        bg += ss
        for L in hit: per[L] += ss
    for k, L in enumerate(layers):
        ax = axs[k // cols][k % cols]
        ax.add_collection(LineCollection(bg, colors='#d0d0d0', linewidths=0.3))
        if per[L]: ax.add_collection(LineCollection(per[L], colors='#e01b1b', linewidths=0.7))
        n = sum(1 for d in D['items'] if fnmatch.fnmatchcase(d['lay'].upper(), L.upper()))
        ax.set_title(f'{L}  ({n} items in the cache)', fontsize=9)
        ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect('equal'); ax.set_xticks([]); ax.set_yticks([])
    for k in range(len(layers), rows * cols): axs[k // cols][k % cols].axis('off')
    fig.tight_layout(); fig.savefig(args[1]); plt.close(fig)
    print(args[1], {L: len(v) for L, v in per.items()})


if __name__ == '__main__':
    main()
