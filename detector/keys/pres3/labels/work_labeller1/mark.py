"""Labeller 1 (pres3): draw my list on the plan, to check that every gap, swing, leaf, pocket and fold has an entry.

Wall fills grey, columns dark grey, glass cyan, door layers red, layer 0 tan, A-DETL green (dashed), I-DIMS purple,
E-LITE-EQPM fold marks orange. My openings: scored = solid green with the id, optional = dashed orange; rejected places
as black crosses. Writes marked_all.png, marked_west.png, marked_east.png beside this script.
"""
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon as MPoly
from pathlib import Path
from load import items
from make_list import OPENINGS, REJECTED

HERE = Path(__file__).resolve().parent
STYLE = {'A-GLAZ-CURT': ('#00a0c0', 0.6), 'A-GLAZ-CWMG': ('#60c8e0', 0.4), 'XREF_PLAN_AR$0$I-GLAZ-FULL': ('#00a0c0', 0.8),
         'A-DOOR': ('#d01010', 0.6), 'A-DOOR-FRAM': ('#a00060', 0.5), 'A-DOOR-HDLN': ('#d01010', 0.6),
         '0': ('#b08850', 0.35), 'A-DETL': ('#109010', 0.6), 'I-DIMS': ('#8030c0', 0.7), 'A-FLOR': ('#707070', 0.4),
         'E-LITE-EQPM': ('#ff8000', 0.3), 'A-WALL': ('#404040', 0.3), 'S-COLS': ('#202020', 0.3)}


def draw(box, name, dpi):
    x0, y0, x1, y1 = box
    fig, ax = plt.subplots(figsize=((x1 - x0) * 0.75, (y1 - y0) * 0.75))
    for d in items():
        lay = d['lay']
        if lay not in STYLE:
            continue
        if d['t'] == 'HATCH':
            if d.get('solid') and lay in ('A-WALL', 'S-COLS'):
                for l in d['loops']:
                    if len(l) >= 3:
                        ax.add_patch(MPoly(l, closed=True, fc='#b0b0b0' if lay == 'A-WALL' else '#606060', ec='none'))
            continue
        P = d.get('pts')
        if not P or len(P) < 2:
            continue
        xs = [p[0] for p in P]; ys = [p[1] for p in P]
        if max(xs) < x0 or min(xs) > x1 or max(ys) < y0 or min(ys) > y1 or (max(xs) - min(xs)) > 30:
            continue
        c, lw = STYLE[lay]
        ls = '--' if lay in ('A-DETL', 'E-LITE-EQPM') else '-'
        ax.plot(xs, ys, color=c, lw=lw, ls=ls)
    for o in OPENINGS:
        (ax_, ay), (bx, by) = o['a'], o['b']
        opt = o.get('optional')
        ax.plot([ax_, bx], [ay, by], color='#ff8c00' if opt else '#00b000', lw=2.2 if not opt else 1.6,
                ls='--' if opt else '-', solid_capstyle='butt')
        for px, py in ((ax_, ay), (bx, by)):
            ax.plot(px, py, marker='|', color='k', ms=4)
        mx, my = (ax_ + bx) / 2, (ay + by) / 2
        if x0 <= mx <= x1 and y0 <= my <= y1:
            ax.text(mx + 0.06, my + 0.06, o['id'][3:], fontsize=6, color='#006000' if not opt else '#b05000')
    for r in REJECTED:
        wx, wy = r['where']
        if x0 <= wx <= x1 and y0 <= wy <= y1:
            ax.plot(wx, wy, marker='x', color='k', ms=5)
            ax.text(wx + 0.05, wy - 0.15, r['id'], fontsize=5)
    ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect('equal')
    ax.grid(True, lw=0.2)
    fig.tight_layout()
    fig.savefig(HERE / name, dpi=dpi)
    plt.close(fig)
    print('wrote', name)


draw((150.9, -118.0, 175.4, -104.5), 'marked_all.png', 110)
draw((150.9, -118.0, 163.0, -104.5), 'marked_west.png', 150)
draw((161.0, -118.0, 175.4, -104.5), 'marked_east.png', 150)
