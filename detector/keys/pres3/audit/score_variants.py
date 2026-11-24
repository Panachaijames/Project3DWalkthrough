"""How much the held-out figures depend on the key's open conventions (the "Uncertain points" of ../README.md).
Done the way ../../suite_revit/audit/score_variants.py did it for the fifth drawing, here for both door finders.
Step 7 of 7; changes nothing.

  python -B keys/pres3/audit/score_variants.py            (Git Bash, from detector/)

Each variant flips the optional flag of some entries of the audited key in memory (or changes a kind, or leaves entries
out) and scores the same held-out outputs with tools/score.py. The key's own reading is the first line; the others are
readings its README names as possible. The printed output of 24 Nov 2026 is kept in score_variants_output.txt.
"""
import json, sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
DETECTOR = HERE.parents[2]
sys.path.insert(0, str(DETECTOR / 'tools'))
import score as scorer                          # noqa: E402

KEY = json.loads((HERE.parent / 'pres3_audited.json').read_text(encoding='utf-8'))
RUN = DETECTOR / 'blind_run_pres3' / 'output_first_mapping'
DETS = {'door finder 1': json.loads((RUN / 'v1' / 'pres3.json').read_text(encoding='utf-8')),
        'door finder 2': json.loads((RUN / 'v2' / 'pres3.json').read_text(encoding='utf-8'))}

CORRIDOR = ['P3-14', 'P3-15', 'P3-16', 'P3-17']          # doors outside the suite: two riser doors, two unit doors
GLASS = ['P3-19', 'P3-20', 'P3-21']                      # glass doors of the shower and WC glass screens
CUPBOARD = ['P3-18']                                     # the folding door of the 0.40 m deep foyer cupboard
OPEN_SIDE = ['P3-24']                                    # the open side between bedroom 2's lobby and bedroom 2
CROPPED = ['P3-22', 'P3-23']                             # riser double doors cut by the view's crop (nominal 1.80 m)
FACETS = [f'P3-{n}' for n in range(25, 43)]              # the 18 curtain-wall facets

VARIANTS = [
    ('the key as it is', {}, {}),
    ('suite only: the four corridor doors optional', {i: True for i in CORRIDOR}, {}),
    ('glass-screen doors scored', {i: False for i in GLASS}, {}),
    ('suite only, glass-screen doors scored', {**{i: True for i in CORRIDOR}, **{i: False for i in GLASS}}, {}),
    ("the foyer cupboard's folding door scored", {i: False for i in CUPBOARD}, {}),
    ("the open side into bedroom 2 scored as a passage", {i: False for i in OPEN_SIDE}, {}),
    ("P3-13 read as a passage (its I-DIMS panel not a leaf)", {}, {'P3-13': 'passage'}),
    ('the two riser doors cut by the crop scored at 1.80 m', {i: False for i in CROPPED}, {}),
    ('curtain-wall facets left out of the key (glass wall only, as the tower key)', {i: None for i in FACETS}, {}),
    ('curtain-wall facets scored as windows', {i: False for i in FACETS}, {}),
]


def main():
    for name, flip, kinds in VARIANTS:
        k = json.loads(json.dumps(KEY))
        k['openings'] = [o for o in k['openings'] if flip.get(o['id'], 0) is not None]
        for o in k['openings']:
            if o['id'] in flip: o['optional'] = flip[o['id']]
            if o['id'] in kinds: o['kind'] = kinds[o['id']]
        print(name)
        for f, det in DETS.items():
            fr = scorer.score(k, det)['floors']['pres3']
            by = '  '.join(f"{kk} {v['right']}/{v['key']}" for kk, v in fr['byKind'].items())
            print(f"    {f}: scored {fr['keyCount']:2}  found {fr['matched']:2}  right {fr['right']:2} "
                  f"({100 * fr['right'] / fr['keyCount']:.0f} %)  not in the key {len(fr['extra']):2}   by kind: {by}")


if __name__ == '__main__':
    main()
