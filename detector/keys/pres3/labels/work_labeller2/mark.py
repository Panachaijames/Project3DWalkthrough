"""Labeller 2: draw every entry of ../labeller2.json on the plan (scored = solid green, optional = dashed orange, rejected =
grey crosses) over the walls (A-WALL fills grey), door layers (red), glass (cyan) and layer 0 (light brown).
Writes marks_overview.png, marks_west.png, marks_east.png here.  python -B mark.py  (OPENINGS_DATA set)"""
import json, os, pickle
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon as MPoly

HERE = Path(__file__).resolve().parent
L = json.load(open(HERE.parent / 'labeller2.json', encoding='utf-8'))
D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
COL = {'A-WALL': '#000000', 'S-COLS': '#000000', 'A-DOOR': '#d62728', 'A-DOOR-FRAM': '#c000c0', 'A-DOOR-HDLN': '#d62728',
       'A-GLAZ-CURT': '#17becf', 'A-GLAZ-CWMG': '#0b6e75', 'XREF_PLAN_AR$0$I-GLAZ-FULL': '#00bfff', '0': '#c49a6c',
       'A-DETL': '#b8860b', 'I-DIMS': '#ff69b4'}


def draw(ax, box):
    x0, y0, x1, y1 = box
    for d in D['items']:
        lay = d['lay']
        if lay not in COL: continue
        if 'loops' in d:
            if d.get('solid') and lay in ('A-WALL', 'S-COLS'):
                for l in d['loops']:
                    xs = [p[0] for p in l]; ys = [p[1] for p in l]
                    if max(xs) < x0 or min(xs) > x1 or max(ys) < y0 or min(ys) > y1: continue
                    ax.add_patch(MPoly(l, closed=True, fc='#9a9a9a', ec='none', zorder=1))
            continue
        P = d.get('pts')
        if not P or len(P) < 2: continue
        xs = [p[0] for p in P]; ys = [p[1] for p in P]
        if max(xs) < x0 or min(xs) > x1 or max(ys) < y0 or min(ys) > y1 or max(xs) - min(xs) > 30: continue
        ax.plot(xs, ys, color=COL[lay], lw=0.5, zorder=2)
    for o in L['openings']:
        a, b = o['a'], o['b']
        opt = o.get('optional')
        ax.plot([a[0], b[0]], [a[1], b[1]], color='#ff8c00' if opt else '#00a000', lw=3.5, ls='--' if opt else '-',
                alpha=0.85, zorder=5, solid_capstyle='butt')
        ax.plot([a[0], b[0]], [a[1], b[1]], 'o', color='#004000', ms=2.5, zorder=6)
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if x0 <= mx <= x1 and y0 <= my <= y1:
            ax.annotate(f"{o['id']} {o['kind'][0]} {o['width']:.3f}", (mx, my), fontsize=6.5, color='#003000', zorder=7,
                        xytext=(3, 3), textcoords='offset points',
                        bbox=dict(boxstyle='round,pad=0.1', fc='white', ec='none', alpha=0.7))
    for r in L['rejected']:
        ax.plot(*r['where'], 'x', color='#606060', ms=7, mew=1.5, zorder=6)
        ax.annotate(r['id'], r['where'], fontsize=6, color='#606060', xytext=(3, -8), textcoords='offset points', zorder=7)
    ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect('equal'); ax.grid(True, lw=0.3, alpha=0.5)


for name, box, size in [('marks_overview', (150.6, -118.3, 175.6, -104.2), (26, 15)),
                        ('marks_west', (150.6, -118.3, 163.0, -104.2), (16, 17)),
                        ('marks_east', (162.5, -118.3, 175.6, -104.2), (16, 17))]:
    fig, ax = plt.subplots(figsize=size)
    draw(ax, box)
    ax.set_title(f'pres3, labeller 2: {len(L["openings"])} entries (green solid = scored, orange dashed = optional; '
                 f'label = id, kind initial, width m; grey x = set aside)')
    fig.tight_layout(); fig.savefig(HERE / f'{name}.png', dpi=110); plt.close(fig)
    print('wrote', name)
