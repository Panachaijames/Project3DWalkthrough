"""Pictures of Pres-3.dwg (cache pres3) for the labellers (held-out run, step "describe"), from the flattened cache only.

  python -B draw_pictures.py <prims.pkl> <out folder>            overviews, tiles and convention close-ups
  python -B draw_pictures.py <prims.pkl> <out folder> --places   one close-up per candidate place (places.py)

Writes into <out folder>:
  overview_all.png        the whole plan, every layer, 1 m grid (0.5 m minor), tile boxes, room names, candidate ids
  overview_structure.png  the whole plan with only the wall, column, glass, door and context layers (no furniture,
                          fixtures, casework, lights); candidate ids
  overview_layer0.png     layer 0 alone (brown) with A-WALL in light grey: what sits on layer 0
  tile_<C><R>.png         overlapping 6 x 6 m close-ups (columns A..F west to east, rows 1..3 south to north),
                          every layer, labelled 1 m grid with 0.5 m minor lines, block names at their geometry
  detail_*.png            close-ups that show how one kind of thing is drawn (examples of a convention)
  place_<id>.png          (--places) a close-up of each candidate place, every layer, 0.5 m labelled grid, 0.1 m minor;
                          the place is marked by a small magenta cross and its id at the place's middle point (the ends
                          are not drawn: they are for the labellers to measure)
Coordinates are drawing metres (DXF millimetres / 1000), the same as prims.pkl and the detectors.
Line work is coloured by layer; an entity whose own linetype, or whose layer's linetype, is dashed or hidden is drawn
dashed. No detector output is read or drawn.
"""
import math, pickle, sys
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.patches import Rectangle
from matplotlib.lines import Line2D

sys.path.insert(0, str(Path(__file__).resolve().parent))

# layer: (colour, line width at 100 px/m, line style, z order, legend text, hatch fill alpha)
STYLE = {
    'A-WALL':       ('#000000', 1.4, '-', 9, 'A-WALL: every wall (shell, partitions, corridor, risers): face lines + solid fills', 0.55),
    'A-WALL-PATT':  ('#000000', 1.0, '-', 9, None, 0.55),
    '0':            ('#a0522d', 0.8, '-', 8, 'layer 0: outline copy of partitions, joinery, glass screens, folding door, a shower door, loose items', 0.45),
    'S-COLS':       ('#222222', 1.2, '-', 9, 'S-COLS: concrete columns 500x1000 (blocks)', 0.6),
    'A-GLAZ-CURT':  ('#00a5c8', 1.2, '-', 10, 'A-GLAZ-CURT: curtain-wall glazed panels (blocks)', 0.5),
    'A-GLAZ-CWMG':  ('#006d6d', 1.0, '-', 10, 'A-GLAZ-CWMG: curtain-wall mullions (blocks)', 0.6),
    'XREF_PLAN_AR$0$I-GLAZ-FULL': ('#00c8ff', 1.3, '-', 10, 'XREF..I-GLAZ-FULL: fixed glass panel of a shower', 0.5),
    'A-DOOR':       ('#e01b1b', 1.1, '-', 11, 'A-DOOR: door leaves, swing arcs (dashed), slide arrows', 0.5),
    'A-DOOR-FRAM':  ('#c000c0', 0.9, '-', 11, 'A-DOOR-FRAM: door frames (and pocket-door blocks)', 0.5),
    'A-DOOR-HDLN':  ('#e01b1b', 0.8, '--', 11, 'A-DOOR-HDLN: dashed swings of the glass doors', 0.5),
    'A-DETL-GENF':  ('#ff7f00', 0.9, '-', 11, 'A-DETL-GENF: lever handles', 0.5),
    'A-DETL':       ('#b8860b', 1.2, '-', 10, 'A-DETL: dashed overhead lines (bay bulkheads, a head), riser crosses', 0.5),
    'I-DIMS':       ('#ff4fa0', 1.1, '-', 10, 'I-DIMS: outlines (niche, counter, furniture, a thin panel)', 0.5),
    'A-FLOR':       ('#008000', 1.1, '-', 10, 'A-FLOR: floor-finish lines (threshold, lines along a pocket)', 0.5),
    'A-GENM':       ('#7b3fbf', 1.0, '-', 6, 'A-GENM: generic models (bed throws, pillows, hatched tops)', 0.5),
    'A-GENM-HDLN':  ('#9e86d6', 0.6, '--', 6, 'A-GENM-HDLN: dashed pull handles of the glass doors', 0.5),
    'Q-CASE':       ('#c49a5a', 0.45, '-', 4, 'Q-CASE: casework / joinery (headboards, desk, units)', 0.35),
    'Q-CASE-HDLN':  ('#c49a5a', 0.6, '--', 4, 'Q-CASE-HDLN: casework, hidden (dashed)', 0.35),
    'P-SANR-FIXT':  ('#1f4fff', 0.7, '-', 5, 'P-SANR-FIXT / XREF..I-TOIL-NEWW: sanitary fixtures', 0.35),
    'XREF_PLAN_AR$0$I-TOIL-NEWW': ('#1f4fff', 0.6, '-', 5, None, 0.35),
    'XREF_PLAN_AR$0$I-FLOR-LEVL': ('#5f7fff', 0.7, '-', 5, 'XREF..I-FLOR-LEVL / I-DETL-PATT: shower tray edge, shower-door glass hatch', 0.35),
    'XREF_PLAN_AR$0$I-DETL-PATT': ('#5f7fff', 0.7, '-', 5, None, 0.35),
    'XREF_PLAN_AR$0$A-WALL': ('#555555', 1.0, '-', 7, 'XREF..A-WALL / I-WALL-PRHT: a low box-out ledge', 0.35),
    'XREF_PLAN_AR$0$I-WALL-PRHT': ('#555555', 1.0, '-', 7, None, 0.35),
    'I-FURN':       ('#2e8b57', 0.7, '-', 5, 'I-FURN / -CHAR / -FREE, ID-LOOSE(2): furniture', 0.35),
    'I-FURN-CHAR':  ('#2e8b57', 0.7, '-', 5, None, 0.35),
    'I-FURN-FREE':  ('#2e8b57', 0.7, '-', 5, None, 0.35),
    'ID-LOOSE':     ('#2e8b57', 0.7, '-', 5, None, 0.35),
    'ID-LOOSE2':    ('#2e8b57', 0.7, '-', 5, None, 0.35),
    'Q-SPCQ':       ('#86b830', 0.5, ':', 3, 'Q-SPCQ: curtains, TVs, lamp, hooks', 0.3),
    'E-LITE-EQPM':  ('#d4a017', 0.6, '-', 4, 'E-LITE-EQPM: light fittings', 0.3),
    'M-EQPM':       ('#4682b4', 0.8, '-', 5, 'M-EQPM: fire-hose cabinet', 0.3),
    'S-STRS':       ('#8b0000', 0.9, '-', 6, 'S-STRS / S-STRS-MBND: stair treads (cut by the crop)', 0.3),
    'S-STRS-MBND':  ('#8b0000', 0.9, '-', 6, None, 0.3),
    'S-GRID':       ('#bbbbbb', 0.5, '-', 1, 'S-GRID: structural grid', 0.3),
    'G-IMPT':       ('#7f7f7f', 0.6, '-', 3, None, 0.3),
}
OTHER = ('#999999', 0.5, '-', 3, 'other layers (dimensions marks, WC fitting, Defpoints)', 0.3)
STRUCTURE = {'A-WALL', 'A-WALL-PATT', '0', 'S-COLS', 'A-GLAZ-CURT', 'A-GLAZ-CWMG', 'XREF_PLAN_AR$0$I-GLAZ-FULL', 'A-DOOR',
             'A-DOOR-FRAM', 'A-DOOR-HDLN', 'A-DETL-GENF', 'A-DETL', 'I-DIMS', 'A-FLOR', 'S-STRS', 'S-STRS-MBND',
             'XREF_PLAN_AR$0$A-WALL', 'XREF_PLAN_AR$0$I-WALL-PRHT', 'M-EQPM'}
DASHED_LT = ('DASH', 'HIDDEN', 'CENTRE', 'CENTER', 'DOT', 'GRIDLINE')

EXTENT = (150.6, -118.3, 175.1, -104.2)   # padded plan extent (the geometry is x 151.066-174.575, y -117.775 to -104.699)
TILE = 6.0
TX = [150.6, 154.4, 158.2, 162.0, 165.8, 169.6]   # tile west edges: 6 columns, 2.2 m overlap
TY = [-118.3, -114.3, -110.3]                     # tile south edges: 3 rows, 2 m overlap
LAYER_LT = {}


def short_block(name):
    s = name
    for t in ('-GENERAL ARRANGEMENT PLAN', '-FURNITURE PLAN - EXECUTIVE SUITE', '-FURNITURE PLAN', '-GENERAL ARRANGEMEN',
              '-GENERAL ARRANGEMENT PLA', '-GENERAL ARRANGEMENT ', '-GENERAL ARRANGEMENT', 'XREF_PLAN_AR$0$'):
        s = s.replace(t, '')
    return s


def load(pkl):
    with open(pkl, 'rb') as f:
        D = pickle.load(f)
    LAYER_LT.update(D.get('layers', {}))
    return D


def pts_of(d):
    return d.get('pts') or [q for l in d.get('loops', []) for q in l] or ([d['ins']] if 'ins' in d else [])


def is_dashed(d):
    lt = d.get('lt')
    if lt in (None, 'BYLAYER', 'ByLayer'):
        lt = LAYER_LT.get(d['lay'], 'Continuous')
    if lt in ('BYBLOCK', 'ByBlock', 'Continuous', 'CONTINUOUS'):
        return False
    return any(k in lt.upper() for k in DASHED_LT)


def block_labels(items, depths=(0, 1)):
    """One label per cluster of the geometry of each insert at depth 0, and at depth 1 inside the base-building link block
    (the cache keys an item by its top-level handle h and its chain of block names, path = 'outer>inner'). A Revit
    family whose geometry sits away from its insert point is labelled where the geometry is. Inserts of the same block
    name under the same parent share their geometry key; their clusters are labelled once each."""
    tops = {}
    for d in items:
        if d['t'] == 'INSERT' and d['depth'] in depths:
            own = (d['path'] + '>' if d['path'] else '') + d['name']
            tops.setdefault((d['h'], own), d)
    geo = {}
    for d in items:
        if d['t'] != 'INSERT' and 'text' not in d and d['depth'] >= 1:
            geo.setdefault((d['h'], d['path']), []).append(d)
    labels = []
    for key, ins in tops.items():
        mine = geo.get(key, [])
        clusters = []
        for d in mine:
            P = pts_of(d)
            if not P:
                continue
            xs = [p[0] for p in P]; ys = [p[1] for p in P]
            b = [min(xs), min(ys), max(xs), max(ys)]
            for c in clusters:
                if b[0] <= c[2] + 0.6 and b[2] >= c[0] - 0.6 and b[1] <= c[3] + 0.6 and b[3] >= c[1] - 0.6:
                    c[0] = min(c[0], b[0]); c[1] = min(c[1], b[1]); c[2] = max(c[2], b[2]); c[3] = max(c[3], b[3])
                    break
            else:
                clusters.append(b)
        if not clusters:
            continue
        ix, iy = ins['ins']
        if (len(clusters) == 1 and clusters[0][0] - 0.5 <= ix <= clusters[0][2] + 0.5 and
                clusters[0][1] - 0.5 <= iy <= clusters[0][3] + 0.5):
            clusters = [[ix, iy, ix, iy]]
        for c in clusters:
            if ins['name'].startswith('25-0314 '):        # the base-building link block itself: no label
                continue
            labels.append({'name': short_block(ins['name']), 'lay': ins['lay'], 'x': (c[0] + c[2]) / 2,
                           'y': (c[1] + c[3]) / 2, 'box': c, 'rot': ins['rot'],
                           'mir': ins.get('sx', 1) * ins.get('sy', 1) < 0})
    return labels


def draw(items, labels, box, out, px=2400, grid=1.0, minor=0.5, title='', layers=None, tiles=None, label_blocks='all',
         text_scale=1.0, room_text=True, marks=None):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    s = px / max(w, h)                                  # pixels per metre
    lw_scale = max(0.6, min(2.2, s / 160))
    segs, fills = {}, {}
    texts = []
    for d in items:
        lay = d['lay']
        if layers is not None and lay not in layers:
            continue
        if d['t'] == 'INSERT':
            continue
        if 'text' in d:
            x, y = d['ins']
            if x0 <= x <= x1 and y0 <= y <= y1 and d['text'] and d['t'] != 'ATTRIB' and lay == 'A-ANNO-IDEN':
                texts.append(d)
            elif x0 <= x <= x1 and y0 <= y <= y1 and d['text'] and lay == 'A-ANNO-NOTE':
                texts.append(d)
            continue
        polys = [d['pts']] if 'pts' in d else d.get('loops', [])
        for p in polys:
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
            segs.setdefault((lay, is_dashed(d)), []).extend(zip(pp, pp[1:]))
    W, H = w * s / 100 + 8.6, h * s / 100 + 1.4
    fig = plt.figure(figsize=(W, H), dpi=100)
    ax = fig.add_axes([0.7 / W, 0.75 / H, (w * s / 100) / W, (h * s / 100) / H])
    for gx in [math.floor(x0 / minor) * minor + i * minor for i in range(int(w / minor) + 3)]:
        if x0 <= gx <= x1:
            major = abs(gx / grid - round(gx / grid)) < 1e-6
            ax.axvline(gx, color='#e8c48a' if major else '#f4e6cc', lw=0.7 if major else 0.4, zorder=0)
    for gy in [math.floor(y0 / minor) * minor + i * minor for i in range(int(h / minor) + 3)]:
        if y0 <= gy <= y1:
            major = abs(gy / grid - round(gy / grid)) < 1e-6
            ax.axhline(gy, color='#e8c48a' if major else '#f4e6cc', lw=0.7 if major else 0.4, zorder=0)
    used = []
    any_dashed = False
    for lay in sorted(set(k[0] for k in segs) | set(fills), key=lambda k: STYLE.get(k, OTHER)[3]):
        c, lw, ls, z, leg, fa = STYLE.get(lay, OTHER)
        if lay in fills:
            ax.add_collection(PolyCollection(fills[lay], facecolors=c, edgecolors='none', alpha=fa, zorder=z - 0.5))
        for dashed in (False, True):
            if (lay, dashed) in segs:
                any_dashed |= dashed
                ax.add_collection(LineCollection(segs[(lay, dashed)], colors=c, linewidths=lw * lw_scale,
                                                 linestyles=(0, (5, 3)) if dashed else (ls if ls != '--' else '-'),
                                                 zorder=z))
        if leg is None:
            for k, v in STYLE.items():
                if v[0] == c and v[4]:
                    leg = v[4]
                    break
        leg = leg or OTHER[4]
        if not any(u[2] == leg for u in used):
            used.append((c, '-', leg))
    if any_dashed:
        used.append(('#555555', (0, (5, 3)), 'dashed: the entity or its layer has a dashed / hidden linetype (overhead, hidden, swing)'))
    fs = 7.5 * text_scale
    if room_text:
        for d in texts:
            t = d['text'].replace('\\P', ' ').replace('\n', ' ')
            ax.text(d['ins'][0], d['ins'][1], t[:40], fontsize=fs * 1.4, color='#303030', weight='bold', zorder=20,
                    va='top', ha='left', bbox=dict(boxstyle='round,pad=0.15', fc='white', ec='none', alpha=0.7))
    for b in labels:
        if label_blocks == 'none':
            continue
        if label_blocks == 'doors' and b['lay'] not in ('A-DOOR', 'A-DOOR-FRAM', 'A-DOOR-HDLN', 'S-COLS', 'M-EQPM', '0'):
            continue
        if layers is not None and b['lay'] not in layers:
            continue
        if not (x0 <= b['x'] <= x1 and y0 <= b['y'] <= y1):
            continue
        col = {'A-DOOR': '#b00000', 'A-DOOR-FRAM': '#900090', 'A-DOOR-HDLN': '#b00000', 'A-WALL': '#000000',
               'S-COLS': '#000000', 'A-GLAZ-CURT': '#006080', 'A-GLAZ-CWMG': '#006d6d', 'Q-SPCQ': '#4d7a00',
               'Q-CASE': '#8a6326', '0': '#a0522d'}.get(b['lay'], '#555555')
        nm = b['name'] + (' [mirrored]' if b['mir'] else '')
        small = b['lay'] in ('A-GLAZ-CWMG', 'A-GLAZ-CURT', 'Q-SPCQ', 'I-FURN-CHAR', 'Q-CASE', 'E-LITE-EQPM',
                             'P-SANR-FIXT', 'I-FURN', 'XREF_PLAN_AR$0$I-TOIL-NEWW', 'Defpoints', 'Q-CASE-HDLN')
        if label_blocks == 'doors' and small:
            continue
        ax.plot(b['x'], b['y'], marker='+', color=col, ms=5, zorder=21)
        ax.text(b['x'], b['y'], ' ' + nm[:60], fontsize=fs * (0.7 if small else 0.95), color=col, zorder=21, rotation=0,
                bbox=dict(boxstyle='square,pad=0.05', fc='white', ec='none', alpha=0.55))
    if tiles:
        for nm, (tx0, ty0, tx1, ty1) in tiles:
            ax.add_patch(Rectangle((tx0, ty0), tx1 - tx0, ty1 - ty0, fill=False, ec='#ff00aa', lw=0.9, ls='--', zorder=30))
            ax.text(tx0 + 0.08, ty1 - 0.08, nm, color='#ff00aa', fontsize=fs * 1.6, weight='bold', va='top', zorder=31)
    if marks:
        for mid, mx, my in marks:
            if x0 <= mx <= x1 and y0 <= my <= y1:
                ax.plot(mx, my, marker='x', color='#ff00ff', ms=7, mew=1.6, zorder=40)
                ax.text(mx, my, ' ' + mid, color='#ff00ff', fontsize=fs * 1.25, weight='bold', zorder=40, va='bottom',
                        bbox=dict(boxstyle='square,pad=0.05', fc='white', ec='none', alpha=0.6))
    ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect('equal')
    xt = [math.ceil(x0 / grid - 1e-9) * grid + i * grid for i in range(int(w / grid) + 2)]
    yt = [math.ceil(y0 / grid - 1e-9) * grid + i * grid for i in range(int(h / grid) + 2)]
    ax.set_xticks([v for v in xt if v <= x1]); ax.set_yticks([v for v in yt if v <= y1])
    ax.set_xticklabels([f'{round(v, 3):g}' for v in xt if v <= x1]); ax.set_yticklabels([f'{round(v, 3):g}' for v in yt if v <= y1])
    ax.tick_params(labelsize=fs * 1.2, top=True, right=True, labeltop=True, labelright=True)
    ax.set_xlabel('x (drawing metres)', fontsize=fs * 1.2); ax.set_ylabel('y (drawing metres)', fontsize=fs * 1.2)
    ax.set_title(title, fontsize=fs * 1.6, pad=fs * 3)
    handles = [Line2D([0], [0], color=c, ls=ls, lw=2.2) for c, ls, _ in used]
    if handles:
        fig.legend(handles, [t for _, _, t in used], loc='upper left', fontsize=fs * 1.15, frameon=True,
                   bbox_to_anchor=((0.7 + w * s / 100 + 0.75) / W, 1.0 - 0.75 / H))
    fig.savefig(out)
    plt.close(fig)
    return out


DETAILS = [   # (name, box, what it shows): areas where several kinds of thing are drawn close together
    ('detail_foyer_west', (158.5, -115.9, 162.0, -112.3), 'west end of the foyer: folding-door cupboard, the 2.0 m opening '
     'with its dashed head (A-DETL), the south pocket door of the 0.5 m wall, the hinged door to the master bedroom, '
     'layer 0 repeating the A-WALL walls as outlines'),
    ('detail_tv_wall', (160.3, -113.3, 162.8, -106.8), 'the 0.5 m wall between the living area and the master bedroom: '
     'two pockets with their leaves, slide arrows and frames at both ends'),
    ('detail_master_bath', (166.0, -110.6, 170.3, -106.2), 'master bathroom: layer-0 glass screens (0.10 m outline, 12 mm '
     'pane) round the WC compartment and the shower, the two glass doors open 30 deg, the pocket door from the closet, bay N4'),
    ('detail_bedroom2_lobby', (169.7, -115.0, 172.7, -110.6), 'lobby of bedroom 2: pocket door from the foyer, hinged '
     'door from the corridor, the two thin walls with an 87 mm cavity, the I-DIMS panel, the wardrobe niche, the shower door'),
    ('detail_corridor', (164.2, -117.85, 174.65, -113.8), 'the corridor outside the suite: service doors open 35 deg with '
     'frame lines across, riser crosses, the alcove with the two unit doors cut by the crop, the east crop'),
]


def tiles_list():
    tiles = []
    for r, ty in enumerate(TY, 1):
        for c, tx in enumerate(TX):
            tiles.append((f'{"ABCDEF"[c]}{r}', (tx, ty, tx + TILE, ty + TILE)))
    return tiles


def main():
    pkl, outdir = sys.argv[1], Path(sys.argv[2])
    outdir.mkdir(parents=True, exist_ok=True)
    D = load(pkl)
    items = D['items']
    labels = block_labels(items)
    if '--places' in sys.argv:
        import places
        marks = [(p['id'], p['mid'][0], p['mid'][1]) for p in places.PLACES]
        done = set()
        for p in places.PLACES:
            if p['pic'] in done:
                continue
            done.add(p['pic'])
            bx = p['box']
            ids = [q['id'] for q in places.PLACES if q['pic'] == p['pic']]
            what = p['short'] if len(ids) == 1 else p['short'].split(',')[0] + f' ({ids[0]} to {ids[-1]})'
            draw(items, labels, bx, outdir / f'{p["pic"]}.png', px=1500, grid=0.5, minor=0.1, label_blocks='all',
                 marks=marks, title=f'{ids[0] if len(ids) == 1 else ""} {what}; x {bx[0]:g} to {bx[2]:g}, y {bx[1]:g} to {bx[3]:g}'.strip())
            print(f'{p["pic"]}.png', bx, ' '.join(ids))
        for x in places.SET_ASIDE:
            bx = x['box']
            draw(items, labels, bx, outdir / f'setaside_{x["id"]}.png', px=1500, grid=0.5, minor=0.1, label_blocks='all',
                 marks=marks, title=f'{x["id"]} (set aside): {x["short"]}; x {bx[0]:g} to {bx[2]:g}, y {bx[1]:g} to {bx[3]:g}')
            print(f'setaside_{x["id"]}.png', bx)
        return
    import places
    marks = [(p['id'], p['mid'][0], p['mid'][1]) for p in places.PLACES]
    tiles = tiles_list()
    made = []
    draw(items, labels, EXTENT, outdir / 'overview_all.png', px=3000, grid=1.0, minor=0.5, tiles=tiles, label_blocks='doors',
         title='Pres-3.dwg (pres3): whole plan, all layers, 1 m grid; dashed magenta = close-up tiles')
    made.append(('overview_all.png', EXTENT, 'whole plan, every layer, tile boxes, room names'))
    draw(items, labels, EXTENT, outdir / 'overview_structure.png', px=3000, grid=1.0, minor=0.5, layers=STRUCTURE,
         label_blocks='doors', marks=marks,
         title='pres3: walls, columns, glass, door layers, layer 0, A-DETL, I-DIMS, A-FLOR only; magenta x = candidate places')
    made.append(('overview_structure.png', EXTENT, 'structure layers with the candidate places'))
    l0 = [dict(d, lay='__ref__') if d['lay'] == 'A-WALL' else d for d in items
          if d['lay'] in ('0', 'A-WALL') or ('text' in d and d['lay'] == 'A-ANNO-IDEN')]
    STYLE['__ref__'] = ('#c8c8c8', 0.9, '-', 2, 'A-WALL, for reference (grey)', 0.25)
    draw(l0, [b for b in labels if b['lay'] == '0'], EXTENT, outdir / 'overview_layer0.png', px=3000, grid=1.0, minor=0.5,
         label_blocks='all', title='pres3: layer 0 alone (brown; A-WALL in grey for reference)')
    made.append(('overview_layer0.png', EXTENT, 'layer 0 alone, A-WALL in grey'))
    for nm, box in tiles:
        draw(items, labels, box, outdir / f'tile_{nm}.png', px=2400, grid=1.0, minor=0.5, label_blocks='all', marks=marks,
             title=f'pres3 tile {nm}: x {box[0]:g} to {box[2]:g}, y {box[1]:g} to {box[3]:g} (drawing metres); all layers')
        made.append((f'tile_{nm}.png', box, 'all layers'))
    for nm, box, what in DETAILS:
        draw(items, labels, box, outdir / f'{nm}.png', px=1600, grid=0.5, minor=0.1, label_blocks='all',
             title=f'{nm}: x {box[0]:g} to {box[2]:g}, y {box[1]:g} to {box[3]:g} (drawing metres)')
        made.append((f'{nm}.png', box, what))
    for nm, box, what in made:
        print(f'{nm}\t{box}\t{what}')


if __name__ == '__main__':
    main()
