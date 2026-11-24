"""The result of the held-out run drawn over the plan, one panel per door finder: ../result_marked.png (step 7 of 7).
Done the way ../../blind_run_suite_revit/diagnosis/mark_result.py did it for the fifth drawing.

  OPENINGS_DATA=<WORK> python -B blind_run_pres3/diagnosis/mark_result.py [out.png]     (Git Bash, from detector/)

Reads the audited key, each finder's score against it (../score_first_mapping_v1_audited.json, _v2_audited.json), the
two outputs (for the ends of the detections the key does not list) and shared_shell.json (which key openings lie in the
shell shared with the fifth drawing). The plan is drawn faintly (walls, columns, curtain wall, door layers, layer 0).
Scored key openings: green = right (with "read as passage" where the finder gave another walkable kind), orange = found
but not right, red = missed. Detections the key does not list: purple. Optional key entries (not counted either way):
thin blue when a detection matches them, thin grey dashed when none does.
"""
import json, os, pickle, sys
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.lines import Line2D

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RUN = HERE.parent
DETECTOR = RUN.parent
key = json.load(open(DETECTOR / 'keys' / 'pres3' / 'pres3_audited.json', encoding='utf-8'))
FINDERS = [('door finder 1', 'openings.py', 'v1'), ('door finder 2', 'openings_v2.py', 'v2')]
sc = {f: json.load(open(RUN / f'score_first_mapping_{v}_audited.json', encoding='utf-8'))['floors']['pres3'] for f, _, v in FINDERS}
det = {f: {o['id']: o for o in json.load(open(RUN / 'output_first_mapping' / v / 'pres3.json', encoding='utf-8'))['openings']} for f, _, v in FINDERS}
shell = {r['id'] for r in json.load(open(HERE / 'shared_shell.json', encoding='utf-8'))['openings'] if r['group'] == 'shared shell'}
D = pickle.load(open(Path(os.environ['OPENINGS_DATA']) / 'pres3' / 'prims.pkl', 'rb'))
out = Path(sys.argv[1]) if len(sys.argv) > 1 else RUN / 'result_marked.png'

RIGHT, WRONG, MISSED, EXTRA, OPT_FOUND, OPT_NOT = '#0a8f2a', '#f08c00', '#d00000', '#8a2be2', '#3f7fff', '#8c8c8c'
PLAN = {'A-WALL': '#555555', '0': '#c9a58c', 'S-COLS': '#555555', 'A-GLAZ-CURT': '#7fc8dc', 'A-GLAZ-CWMG': '#9ab9b9',
        'A-DOOR': '#e8a0a0', 'A-DOOR-FRAM': '#d9a0d9', 'A-DOOR-HDLN': '#e8a0a0'}
x0, y0, x1, y1 = 150.6, -118.3, 175.4, -104.2
s = 100                                                  # pixels per metre
PW, PH = (x1 - x0) * s / 100, (y1 - y0) * s / 100        # one panel, inches at 100 dpi
W, H = PW + 1.2, 2 * PH + 3.9
fig = plt.figure(figsize=(W, H), dpi=100)
segs, fills = {}, {}
for d in D['items']:
    if d['lay'] not in PLAN or d['t'] == 'INSERT' or 'text' in d: continue
    for p in ([d['pts']] if 'pts' in d else d.get('loops', [])):
        if len(p) < 2: continue
        if d['t'] == 'HATCH' and d.get('solid') and len(p) > 2: fills.setdefault(d['lay'], []).append(p)
        pp = p + [p[0]] if (d.get('closed') or 'loops' in d) and len(p) > 2 else p
        segs.setdefault(d['lay'], []).extend(zip(pp, pp[1:]))


def seg(ax, a, b, c, lw, ls='-', z=5):
    ax.plot([a[0], b[0]], [a[1], b[1]], color=c, lw=lw, ls=ls, solid_capstyle='butt', zorder=z)


def label(ax, a, b, text, c, dx=0.0, dy=0.0, size=7.0):
    ax.text((a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 + dy, ' ' + text, fontsize=size, color=c, zorder=8, weight='bold',
            bbox=dict(boxstyle='square,pad=0.05', fc='white', ec='none', alpha=0.75))


def panel(ax, f, code):
    for lay, c in PLAN.items():
        if lay in fills: ax.add_collection(PolyCollection(fills[lay], facecolors=c, edgecolors='none', alpha=0.35, zorder=1))
        if lay in segs: ax.add_collection(LineCollection(segs[lay], colors=c, linewidths=0.5, zorder=2))
    r = sc[f]
    pairs = {p['key']: p for p in r['pairs']}
    missed = {m['key'] for m in r['missed']}
    opt_found = {x['key']: x['det'] for x in r['optionalFound']}
    n = {'right': 0, 'other kind': 0, 'wrong': 0, 'missed': 0}
    for o in key['openings']:
        a, b = o['a'], o['b']
        tag = ' (shell)' if o['id'] in shell else ''
        if o.get('optional'):
            d = opt_found.get(o['id'])
            seg(ax, a, b, OPT_FOUND if d else OPT_NOT, 1.6, '-' if d else '--', 4)
            if d and abs(det[f][d]['width'] - o['width']) > max(0.10, 0.10 * o['width']):
                label(ax, a, b, f"{o['id']} found {det[f][d]['width']:.2f} of {o['width']:.2f} m", OPT_FOUND, dx=-1.75, dy=0.3, size=6.0)
            elif not d and o['kind'] != 'window':
                label(ax, a, b, f"{o['id']} optional, not found", OPT_NOT, dy=-0.25 if o['id'] == 'P3-18' else 0.12, size=6.0)
            continue
        dy = 0.0
        if o['id'] in missed:
            c, what = MISSED, 'missed'; n['missed'] += 1
        elif pairs[o['id']]['right']:
            p = pairs[o['id']]
            c = RIGHT
            if p['kindOk']: what = ''; n['right'] += 1
            else: what = f"read as {p['kindDet']}"; n['other kind'] += 1
        else:
            p = pairs[o['id']]
            c, what = WRONG, f"found {p['widthDet']:.2f} m, key {p['widthKey']:.2f} m"; n['wrong'] += 1
        seg(ax, a, b, c, 4.0)
        for q in (a, b): ax.plot(*q, marker='|' if abs(a[1] - b[1]) < 1e-6 else '_', color=c, ms=7, zorder=6)
        if o['id'] in ('P3-16', 'P3-17'): dy = -0.32
        label(ax, a, b, o['id'] + (' ' + what if what else '') + tag, c, dy=dy)
    xs = []
    for x in r['extra']:
        d = det[f][x['det']]
        xs.append(d)
        seg(ax, d['a'], d['b'], EXTRA, 2.6, '-', 6)
        label(ax, d['a'], d['b'], f"{d['id'].split('-')[-1]} {d['kind']} {d['width']:.2f} m (shell)", EXTRA, dx=-0.35, dy=0.16, size=6.3)
    ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect('equal')
    ax.set_xticks(range(151, 176)); ax.set_yticks(range(-118, -103)); ax.tick_params(labelsize=7, top=True, right=True, labeltop=True, labelright=True)
    ax.grid(color='#eadbc0', lw=0.4, zorder=0)
    other = f" ({n['other kind']} of them read as passages)" if n['other kind'] else ''
    ax.set_title(f"{f[0].upper() + f[1:]} ({code}, frozen): {n['right'] + n['other kind']} of {r['keyCount']} scored openings right{other}, "
                 f"{n['wrong']} found but not right, {n['missed']} missed; {len(xs)} detection{'s' if len(xs) != 1 else ''} the key does not list",
                 fontsize=10.5)
    return n


axes = []
for k, (f, code, _) in enumerate(FINDERS):
    bottom = 2.2 + (1 - k) * (PH + 0.85)
    ax = fig.add_axes([0.6 / W, bottom / H, PW / W, PH / H])
    panel(ax, f, code)
fig.suptitle("Held-out run on 'Pres-3.dwg' (24 Nov 2026), both door finders frozen, scored against the audited key", fontsize=12, y=1 - 0.25 / H)
fig.legend([Line2D([0], [0], color=RIGHT, lw=4), Line2D([0], [0], color=WRONG, lw=4), Line2D([0], [0], color=MISSED, lw=4),
            Line2D([0], [0], color=EXTRA, lw=2.6), Line2D([0], [0], color=OPT_FOUND, lw=1.6), Line2D([0], [0], color=OPT_NOT, lw=1.6, ls='--')],
           ['scored key opening: right ("read as passage": a door found with the right width as a doorless opening, which the scorer counts right)',
            'scored key opening: found, width not right (none on this drawing)', 'scored key opening: missed',
            'detection the key does not list (each judged not an opening by both blind auditors)',
            'optional key entry with a detection (glass-screen doors, cropped riser doors, curtain-wall facets): not counted',
            'optional key entry with no detection: not counted'],
           loc='lower left', ncol=2, fontsize=8, frameon=False, bbox_to_anchor=(0.6 / W, 0.75 / H))
fig.text(0.6 / W, 0.35 / H, '"(shell)": in the shell Pres-3 shares with the fifth drawing (presidential suite_layout.dwg), the same openings drawn by '
         'the same Revit elements, on which door finder 2 was developed; every other scored opening is in the new interior layout '
         '(diagnosis/shared_shell.py).', fontsize=8)
fig.savefig(out)
print(out)
