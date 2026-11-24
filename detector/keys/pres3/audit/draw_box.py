"""Draw a box of Pres-3.dwg (drawing cache pres3) the way the audit's close-ups (places/Pnn.png) are drawn.

  python -B keys/pres3/audit/draw_box.py X0 Y0 X1 Y1 OUT.png [--band AX,AY,BX,BY] [--px 1400] [--title TEXT]
                                    (Git Bash, from detector/, with OPENINGS_DATA set as below)

  X0 Y0 X1 Y1   the box, in drawing metres (DXF millimetres / 1000)
  --band        also draw the close-ups' marker between the points A and B: a translucent yellow band with a tick
                across each end
  --px          pixels of the longer side of the plot (default 1400: a 4 m box then has 350 pixels per metre)

Every layer is drawn, coloured by layer (legend on the right). Solid fills are shaded in their layer's colour, and a
line is dashed where its own linetype or its layer's is dashed or hidden. The picture also shows the drawing's room names
and its one note (layers A-ANNO-IDEN and A-ANNO-NOTE), the names of the blocks (doors, columns, fittings; '[mirrored]'
marks a mirrored insert) and a labelled 1 m grid with 0.1 m minor lines. Nothing else is drawn.

It reads the drawing cache only: $OPENINGS_DATA/pres3/prims.pkl, with
OPENINGS_DATA=C:/Users/DWP2/AppData/Local/Temp/wt-h6/data (the default when the variable is not set). The layer colours,
the cache loader and the block-name labels come from ../scripts/draw_pictures.py, imported as a module. That file's own
main() is not run.
"""
import argparse, math, os, sys
from pathlib import Path

sys.dont_write_bytecode = True                  # no __pycache__ next to this file or in ../scripts
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'scripts'))
import draw_pictures as dp                      # noqa: E402  layer styles, cache loader and block labels of ../pictures
import matplotlib                               # noqa: E402
matplotlib.use('Agg')
import matplotlib.pyplot as plt                 # noqa: E402
import matplotlib.patheffects as pe             # noqa: E402
from matplotlib.collections import LineCollection, PolyCollection   # noqa: E402
from matplotlib.lines import Line2D             # noqa: E402
from matplotlib.patches import Patch, Polygon   # noqa: E402

DEFAULT_DATA = 'C:/Users/DWP2/AppData/Local/Temp/wt-h6/data'
MARK, MARK_TICK = '#ffd400', '#000000'          # the marker: a yellow band, and yellow ticks outlined in black (no layer looks so)
TEXT_LAYERS = ('A-ANNO-IDEN', 'A-ANNO-NOTE')    # room names and the note, as in ../pictures
BLOCK_COL = {'A-DOOR': '#b00000', 'A-DOOR-FRAM': '#900090', 'A-DOOR-HDLN': '#b00000', 'A-WALL': '#000000',
             'S-COLS': '#000000', 'A-GLAZ-CURT': '#006080', 'A-GLAZ-CWMG': '#006d6d', 'Q-SPCQ': '#4d7a00',
             'Q-CASE': '#8a6326', '0': '#a0522d'}
SMALL = ('A-GLAZ-CWMG', 'A-GLAZ-CURT', 'Q-SPCQ', 'I-FURN-CHAR', 'Q-CASE', 'E-LITE-EQPM', 'P-SANR-FIXT', 'I-FURN',
         'XREF_PLAN_AR$0$I-TOIL-NEWW', 'Defpoints', 'Q-CASE-HDLN')


def cache_path():
    return Path(os.environ.get('OPENINGS_DATA') or DEFAULT_DATA) / 'pres3' / 'prims.pkl'


def load():
    """-> (items, block labels) of the drawing cache."""
    D = dp.load(str(cache_path()))
    return D['items'], dp.block_labels(D['items'])


def draw(items, labels, box, out, title='', band=None, px=1400, grid=1.0, minor=0.1):
    """Draw the box [x0, y0, x1, y1] of the drawing into the PNG out; band = (end1, end2) adds the marker."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    s = px / max(w, h)                                  # pixels per metre
    lw_scale = max(0.6, min(2.2, s / 160))
    segs, fills, texts = {}, {}, []
    for d in items:
        lay = d['lay']
        if d['t'] == 'INSERT':
            continue
        if 'text' in d:
            x, y = d['ins']
            if x0 <= x <= x1 and y0 <= y <= y1 and d['text'] and d['t'] != 'ATTRIB' and lay in TEXT_LAYERS:
                texts.append(d)
            continue
        for p in ([d['pts']] if 'pts' in d else d.get('loops', [])):
            if not p:
                continue
            xs = [q[0] for q in p]; ys = [q[1] for q in p]
            if max(xs) < x0 or min(xs) > x1 or max(ys) < y0 or min(ys) > y1:
                continue
            if d['t'] == 'HATCH' and d.get('solid') and len(p) > 2:
                fills.setdefault(lay, []).append(p)
            pp = p + [p[0]] if (d.get('closed') or 'loops' in d) and len(p) > 2 else p
            if len(pp) == 1:
                pp = [pp[0], [pp[0][0] + 1e-4, pp[0][1]]]
            segs.setdefault((lay, dp.is_dashed(d)), []).extend(zip(pp, pp[1:]))
    LEG = 8.6                                           # inches kept for the legend
    W, H = w * s / 100 + LEG, h * s / 100 + 1.5
    fig = plt.figure(figsize=(W, H), dpi=100)
    ax = fig.add_axes([0.7 / W, 0.75 / H, (w * s / 100) / W, (h * s / 100) / H])
    for gx in [math.floor(x0 / minor) * minor + i * minor for i in range(int(w / minor) + 3)]:
        if x0 <= gx <= x1:
            major = abs(gx / grid - round(gx / grid)) < 1e-6
            ax.axvline(gx, color='#e8c48a' if major else '#f4e6cc', lw=0.8 if major else 0.4, zorder=0)
    for gy in [math.floor(y0 / minor) * minor + i * minor for i in range(int(h / minor) + 3)]:
        if y0 <= gy <= y1:
            major = abs(gy / grid - round(gy / grid)) < 1e-6
            ax.axhline(gy, color='#e8c48a' if major else '#f4e6cc', lw=0.8 if major else 0.4, zorder=0)
    if band:
        # the marker: a translucent band under the line work from end to end, and a tick across each end on top
        e1, e2 = band
        ux, uy = e2[0] - e1[0], e2[1] - e1[1]
        L = math.hypot(ux, uy) or 1.0
        ux, uy = ux / L, uy / L
        nx, ny = -uy, ux
        hw = 0.12
        ax.add_patch(Polygon([(e1[0] + nx * hw, e1[1] + ny * hw), (e2[0] + nx * hw, e2[1] + ny * hw),
                              (e2[0] - nx * hw, e2[1] - ny * hw), (e1[0] - nx * hw, e1[1] - ny * hw)],
                             closed=True, fc=MARK, ec='none', alpha=0.5, zorder=1))
        for e in (e1, e2):                              # yellow with a black outline: unlike any line of the drawing
            ax.plot([e[0] - nx * 0.32, e[0] + nx * 0.32], [e[1] - ny * 0.32, e[1] + ny * 0.32], color=MARK, lw=3.0,
                    solid_capstyle='butt', zorder=22,
                    path_effects=[pe.Stroke(linewidth=5.0, foreground=MARK_TICK), pe.Normal()])
    used = []
    any_dashed = False
    for lay in sorted(set(k[0] for k in segs) | set(fills), key=lambda k: dp.STYLE.get(k, dp.OTHER)[3]):
        c, lw, ls, z, leg, fa = dp.STYLE.get(lay, dp.OTHER)
        if lay in fills:
            ax.add_collection(PolyCollection(fills[lay], facecolors=c, edgecolors='none', alpha=fa, zorder=z - 0.5))
        for dashed in (False, True):
            if (lay, dashed) in segs:
                any_dashed |= dashed
                ax.add_collection(LineCollection(segs[(lay, dashed)], colors=c, linewidths=lw * lw_scale,
                                                 linestyles=(0, (5, 3)) if dashed else (ls if ls != '--' else '-'),
                                                 zorder=z))
        if leg is None:                                 # a layer that shares its colour and legend line with another
            for v in dp.STYLE.values():
                if v[0] == c and v[4]:
                    leg = v[4]
                    break
        leg = leg or dp.OTHER[4]
        if not any(u[2] == leg for u in used):
            used.append((c, '-', leg))
    if any_dashed:
        used.append(('#555555', (0, (5, 3)), 'dashed: the entity or its layer has a dashed / hidden linetype (overhead, hidden, swing)'))
    fs = 7.5
    for d in texts:
        t = d['text'].replace('\\P', ' ').replace('\n', ' ')
        ax.text(d['ins'][0], d['ins'][1], t[:40], fontsize=fs * 1.4, color='#303030', weight='bold', zorder=20,
                va='top', ha='left', bbox=dict(boxstyle='round,pad=0.15', fc='white', ec='none', alpha=0.7))
    for b in labels:
        if not (x0 <= b['x'] <= x1 and y0 <= b['y'] <= y1):
            continue
        col = BLOCK_COL.get(b['lay'], '#555555')
        nm = b['name'] + (' [mirrored]' if b['mir'] else '')
        small = b['lay'] in SMALL
        ax.plot(b['x'], b['y'], marker='+', color=col, ms=5, zorder=21)
        ax.text(b['x'], b['y'], ' ' + nm[:60], fontsize=fs * (0.75 if small else 0.95), color=col, zorder=21,
                bbox=dict(boxstyle='square,pad=0.05', fc='white', ec='none', alpha=0.55))
    ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect('equal')
    xt = [math.ceil(x0 / grid - 1e-9) * grid + i * grid for i in range(int(w / grid) + 2)]
    yt = [math.ceil(y0 / grid - 1e-9) * grid + i * grid for i in range(int(h / grid) + 2)]
    ax.set_xticks([v for v in xt if v <= x1]); ax.set_yticks([v for v in yt if v <= y1])
    ax.set_xticklabels([f'{round(v, 3):g}' for v in xt if v <= x1]); ax.set_yticklabels([f'{round(v, 3):g}' for v in yt if v <= y1])
    ax.tick_params(labelsize=fs * 1.3, top=True, right=True, labeltop=True, labelright=True)
    ax.set_xlabel('x (drawing metres)', fontsize=fs * 1.2); ax.set_ylabel('y (drawing metres)', fontsize=fs * 1.2)
    ax.set_title(title, fontsize=fs * 1.6, pad=fs * 3)
    handles = [Line2D([0], [0], color=c, ls=ls, lw=2.2) for c, ls, _ in used]
    texts_leg = [t for _, _, t in used]
    if band:
        handles = [Patch(fc=MARK, ec='none', alpha=0.5),
                   Line2D([0], [0], color=MARK, lw=3.0, path_effects=[pe.Stroke(linewidth=5.0, foreground=MARK_TICK), pe.Normal()])
                   ] + handles
        texts_leg = ['the place to judge: yellow band from one end to the other (not part of the drawing)',
                     'its two ends: a yellow tick outlined in black across each end (not part of the drawing)'] + texts_leg
    if handles:
        fig.legend(handles, texts_leg, loc='upper left', fontsize=fs * 1.15, frameon=True,
                   bbox_to_anchor=((0.7 + w * s / 100 + 0.75) / W, 1.0 - 0.75 / H))
    fig.savefig(out)
    plt.close(fig)
    return out


def main():
    ap = argparse.ArgumentParser(description='Draw a box of Pres-3.dwg (cache pres3) in the style of the audit close-ups.')
    for k in ('x0', 'y0', 'x1', 'y1'):
        ap.add_argument(k, type=float)
    ap.add_argument('out')
    ap.add_argument('--band', help='AX,AY,BX,BY: draw the yellow marker between A and B')
    ap.add_argument('--px', type=int, default=1400)
    ap.add_argument('--title', default=None)
    a = ap.parse_args()
    box = [min(a.x0, a.x1), min(a.y0, a.y1), max(a.x0, a.x1), max(a.y0, a.y1)]
    band = None
    if a.band:
        v = [float(t) for t in a.band.split(',')]
        band = ((v[0], v[1]), (v[2], v[3]))
    title = a.title or f'x {box[0]:.2f} to {box[2]:.2f}, y {box[1]:.2f} to {box[3]:.2f} (drawing metres); every layer; 1 m grid, 0.1 m minor lines'
    items, labels = load()
    draw(items, labels, box, a.out, title, band=band, px=a.px)
    print('wrote', a.out)


if __name__ == '__main__':
    main()
