"""Labeller 1 (pres3): load the flattened cache prims.pkl and give small helpers.

Reads $OPENINGS_DATA/pres3/prims.pkl (the work folder of drawing.json). Coordinates are drawing metres.
"""
import os, pickle
from pathlib import Path

DATA = Path(os.environ.get('OPENINGS_DATA', 'C:/Users/DWP2/AppData/Local/Temp/wt-h6/data'))
_D = None


def cache():
    global _D
    if _D is None:
        _D = pickle.load(open(DATA / 'pres3' / 'prims.pkl', 'rb'))
    return _D


def items():
    return cache()['items']


def pts(d):
    return d.get('pts') or [q for l in d.get('loops', []) for q in l] or ([d['ins']] if 'ins' in d else [])


def bbox(P):
    xs = [p[0] for p in P]; ys = [p[1] for p in P]
    return min(xs), min(ys), max(xs), max(ys)


def in_box(d, x0, y0, x1, y1):
    P = pts(d)
    if not P:
        return False
    a, b, c, e = bbox(P)
    return a <= x1 and c >= x0 and b <= y1 and e >= y0


def fills(layers=('A-WALL', 'S-COLS', 'A-WALL-PATT')):
    """Every solid fill loop on the given layers: list of dicts {lay, h, path, loop, box}."""
    out = []
    for d in items():
        if d['t'] != 'HATCH' or d['lay'] not in layers or not d.get('solid'):
            continue
        for l in d['loops']:
            out.append({'lay': d['lay'], 'h': d['h'], 'path': d.get('path'), 'loop': l, 'box': bbox(l),
                        'depth': d['depth']})
    return out
