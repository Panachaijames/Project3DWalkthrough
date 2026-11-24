"""Draw the solid fills of chosen layers filled (dark), with the lines of one layer in blue and of another in red, to see
which walls are drawn filled and which lines of a second layer repeat them. Drawing cache only (prims.pkl, metres), never
the detector's output.

Usage: python -B draw_fills.py <prims.pkl> <out.png> <x0> <y0> <x1> <y1> [--fill A-WALL,A-WALL-PATT,S-COLS]
                               [--blue A-WALL] [--red 0]
"""
import argparse, pickle
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon
from matplotlib.collections import LineCollection, PatchCollection


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pkl'); ap.add_argument('out')
    for k in ('x0', 'y0', 'x1', 'y1'): ap.add_argument(k, type=float)
    ap.add_argument('--fill', default='A-WALL,A-WALL-PATT,S-COLS'); ap.add_argument('--blue', default='A-WALL'); ap.add_argument('--red', default='0')
    a = ap.parse_args()
    D = pickle.load(open(a.pkl, 'rb'))
    fill = set(a.fill.split(',')); blue = set(a.blue.split(',')); red = set(a.red.split(','))
    w, h = a.x1 - a.x0, a.y1 - a.y0
    fig = plt.figure(figsize=(w, h + 0.4), dpi=100)
    ax = fig.add_axes([0.02, 0.02, 0.96, 0.94])
    patches, cols, lb, lr = [], [], [], []
    for d in D['items']:
        if d['t'] == 'HATCH' and d['lay'] in fill:
            for l in d['loops']:
                if len(l) > 2: patches.append(Polygon(l, closed=True)); cols.append('#8b5a00' if 'COL' in d['lay'].upper() else '#333333')
        elif 'pts' in d and (d['lay'] in blue or d['lay'] in red):
            p = d['pts'] + ([d['pts'][0]] if d.get('closed') else [])
            (lr if d['lay'] in red else lb).extend(zip(p, p[1:]))
    ax.add_collection(PatchCollection(patches, facecolors=cols, edgecolors='none', alpha=0.85))
    ax.add_collection(LineCollection(lb, colors='#1f4fff', linewidths=0.6))
    ax.add_collection(LineCollection(lr, colors='#e01b1b', linewidths=0.5))
    ax.set_xlim(a.x0, a.x1); ax.set_ylim(a.y0, a.y1); ax.set_aspect('equal'); ax.grid(True, lw=0.3, color='#f0d9b0')
    ax.set_xticks(range(int(a.x0) + 1, int(a.x1) + 1)); ax.set_yticks(range(int(a.y0) + 1, int(a.y1) + 1))
    ax.set_title(f'fills of {sorted(fill)} (dark), lines of {sorted(blue)} (blue), lines of {sorted(red)} (red)', fontsize=10)
    fig.savefig(a.out)
    print(a.out, len(patches), 'fill loops')


if __name__ == '__main__':
    main()
