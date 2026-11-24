"""Build the answer key of Pres-3.dwg (cache pres3), held-out test step 4 of 7, from the three lists and the comparison.

Inputs (none edited): ../labels/labeller1.json, labeller2.json, labeller3.json; agreed.json, disputes.json and
comparison.json (../scripts/compare.py) and pres3.json (tools/three_way.py), all next to this file; ../spec.json, the
key's spec written by the describer before the labellers started (its 'parts' is what tools/combine_keys.py reads; it is
read here, never rewritten). Writes:
  ../parts/pres3.json   the adjudicated part (openings, glassWalls, uncertain, rejected, method, files), as
                        keys/suite_revit/parts/suite_revit.json
  ../pres3.json         the key, made from ../spec.json by tools/combine_keys.py (run as it is), as keys/suite_revit/suite_revit.json
and prints a self-check with tools/score.py (the key read as a detection file, and each list read as one). The self-check's
temporary detection files go to the work folder of ../drawing.json, not into the project.

The three lists agree on all 42 places (compare.py: 42 places, 42 agreed, 0 disputes; three_way.py: 42 accepted, 0
disputes), so every opening stands as agreed: it keeps labeller 1's record (as three_way.py takes the first list's),
renumbered P3-nn = L1-nn, with the three lists' ids in 'lists' and the description's place id in 'place'. Nothing was added
that no list has, nothing was dropped, and no agreed opening was judged again.

Usage (Git Bash, from detector/): python -B keys/pres3/disputes/build_key.py
"""
import copy, json, math, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent              # keys/pres3/disputes
KEY = HERE.parent                                   # keys/pres3
DET = KEY.parents[1]                                # detector
LAB = KEY / 'labels'
FLOOR = 'pres3'                                     # drawing.json floor_tag (= the cache's area tag, see README)

L1 = json.load(open(LAB / 'labeller1.json', encoding='utf-8'))
L2 = {o['id']: o for o in json.load(open(LAB / 'labeller2.json', encoding='utf-8'))['openings']}
L3 = {o['id']: o for o in json.load(open(LAB / 'labeller3.json', encoding='utf-8')) if o.get('floor') == FLOOR}
AGR = json.load(open(HERE / 'agreed.json', encoding='utf-8'))
DIS = json.load(open(HERE / 'disputes.json', encoding='utf-8'))
CMP = json.load(open(HERE / 'comparison.json', encoding='utf-8'))
TW = json.load(open(HERE / 'pres3.json', encoding='utf-8'))
SPEC = json.load(open(KEY / 'spec.json', encoding='utf-8'))
WORK = Path(json.load(open(KEY / 'drawing.json', encoding='utf-8'))['work_dir']) / 'key_check'
assert len(AGR['openings']) == 42 and not DIS['disputes'], 'compare.py output changed: re-read it before building'
assert len(TW['accepted']) == 42 and not TW['disputes'], 'three_way.py output changed: re-read it before building'
assert [p['floor'] for p in SPEC['parts']] == [FLOOR] and SPEC['parts'][0]['file'] == 'keys/pres3/parts/pres3.json'


def p3(text):
    """Labeller 1's ids in its own texts -> the key's ids (P3-nn = L1-nn)."""
    return re.sub(r'\bL1-(\d\d)\b', r'P3-\1', text or '')


def w(o): return round(math.dist(o['a'], o['b']), 4)


AGREED = ('Labellers 1, 2 and 3 agree (kind, optional flag, ends within 5 cm; the ends are the same in the three lists). '
          'Key = labeller 1\'s record.')
DECISION = {
    'PL-25': ('Labellers 1, 2 and 3 agree (kind window, optional, ends within 5 cm). Labeller 3\'s ends differ from '
              'the other two by 0.1 mm (the same mullion-box corners, rounded otherwise); the key takes the ends that '
              'lists 1 and 2 share. Key = labeller 1\'s record.'),
    'PL-27': ('Labellers 1, 2 and 3 agree (kind window, optional, ends within 5 cm). Labeller 3\'s ends differ from '
              'the other two by 0.1 mm (the same mullion-box corners, rounded otherwise); the key takes the ends that '
              'lists 1 and 2 share. Key = labeller 1\'s record.'),
    'PL-16': ('Labellers 1, 2 and 3 agree (scored, the same ends, the same width 0.899 m). Kind: lists 1 and 2 wrote '
              'door, list 3 wrote "door?", its own mark of doubt. Without the mark it is the same kind, the rule of '
              'tools/three_way.py (which strips a trailing ?) and of the fifth key\'s comparison; so it is not a '
              'dispute. All three read the 1.00 x 0.03 m panel on I-DIMS on the gap\'s line as the leaf of a sliding '
              'door, and spec S3 makes the place a door when the labellers read the panel as its leaf, a passage when '
              'they do not, scored either way. The scorer does not fail a door read as a passage or the reverse. '
              'Key = labeller 1\'s record. See uncertain.'),
}

UNCERTAIN = [
    {'where': [171.3498, -113.0101], 'what': 'P3-13 (PL-16), the way into bedroom 2\'s bathroom: a door by all three '
     'lists (list 3 "door?"), read from a 1.00 x 0.03 m panel on I-DIMS (a layer that otherwise holds outlines) on the '
     'gap\'s line, with no swing, frame, track or arrow. If the panel is not a leaf, the place is a passage with the '
     'same ends. Scored either way (spec S3); the RIGHT figure does not change, only the count by kind (doors 15, '
     'passages 2).'},
    {'where': [160.0085, -114.4744], 'what': 'P3-18 (PL-04), the 2.0 m folding door of the 0.40 m deep foyer cupboard, '
     'is optional (spec O5). Scored as a room door it adds one scored opening (18); read as casework it is not an '
     'opening at all.'},
    {'where': [168.3537, -108.75], 'what': 'The three glass-screen doors P3-19 (PL-12, WC compartment), P3-20 (PL-13, '
     'master shower) and P3-21 (PL-17, bedroom 2\'s shower) are optional (spec O1). Scored whatever the room, they add '
     'three (20 scored); the WC compartment\'s door is the one most open to being called a room door. P3-19 and P3-20 '
     'are measured by the leaf (hinge to closed tip, spec M3) because the screen\'s lines run on through both doors.'},
    {'where': [167.5, -116.0], 'what': 'Doors outside the suite: the riser doors P3-14 (PL-19) and P3-15 (PL-20) and '
     'the unit doors P3-16 (PL-21) and P3-17 (PL-22) are scored (spec S2), as the fifth key scored the same four doors. '
     'If the key is meant to cover the suite only, they become optional: 13 scored openings.'},
    {'where': [174.3835, -115.57], 'what': 'P3-22 / P3-23 (PL-23, PL-24), the two riser double doors at the east crop, '
     'keep the nominal 1.80 m of their family (spec M4), with b at x 175.2835, beyond the crop at x 174.5754; only '
     '1.092 m of each is drawn. Optional either way.'},
    {'where': [170.726, -111.0094], 'what': 'P3-24 (PL-18), the open side between the lobby of bedroom 2 and bedroom 2 '
     '(1.235 m, nothing drawn across), is optional (spec O3). It is the only way into bedroom 2, so it could be read as '
     'a scored passage (18 scored), or as no opening at all (one room).'},
    {'where': [163.6335, -114.5244], 'what': 'Width at the scorer\'s limit. Doors are measured wall end to wall end '
     'with the 50 mm frames inside the opening (spec M1). For seven scored doors the clear width between the frames is '
     '0.10 m less than the key width, which is exactly the scorer\'s width tolerance (max(0.10 m, 10 %)): P3-02 and '
     'P3-03 (0.80, clear 0.70), P3-15 (0.85, clear 0.75), P3-06 and P3-12 (0.935, clear 0.835), P3-16 and P3-17 (1.00, '
     'clear 0.90). A detection measured between the frames passes or fails there on rounding. P3-01 (0.775, clear '
     '0.70) and the double doors of 1.80 (clear 1.70) pass with room, the pocket doors of 1.10 (clear 1.00, tolerance '
     '0.11) by 1 cm; the frames of the two TV-wall pocket doors P3-05 and P3-07 sit inside the wall ends, so their clear '
     'width is the key width.'},
    {'where': [161.2585, -112.8494], 'what': 'P3-05 (PL-06): its south end is the north face of the two stubs on the '
     'foyer wall (y -112.7994). Between the stubs a 0.15 m notch holds the frame and reaches the foyer wall\'s face '
     '(y -112.8994); a finder that ends the opening there gets 1.10 m, 0.10 m over the key\'s 1.00 m: at the limit.'},
    {'where': [161.2585, -109.8], 'what': 'P3-05 and P3-07 (PL-06, PL-08) lie on the centre line of the 0.50 m TV wall '
     '(x 161.2585). A finder that puts them on a face line is 0.25 m off, inside the scorer\'s centre tolerance of '
     '0.30 m.'},
    {'where': [160.0085, -112.8994], 'what': 'P3-04 (PL-05), the 2.0 m passage under the dashed head: the two walls '
     'that meet there are 0.10 m bands offset by 0.10 m (centre lines y -112.9494 and -112.8494); the key puts the line '
     'in the middle of the band the head covers (spec M7). The ends are the same 2.000 m on either wall\'s line.'},
    {'where': [157.3085, -116.1869], 'what': 'P3-01 (PL-01) is 0.775 m between the wall fills (spec M2); the door '
     'block\'s north frame reaches 25 mm into the fill, so the frames\' outer edges are 0.800 m apart. Both are inside '
     'the width tolerance.'},
    {'where': [163.0, -105.0], 'what': 'Curtain-wall bays: 18 optional windows, one per straight facet (spec O4, M5), '
     'ends at the wall material that bounds each facet, the 50 x 100 mullion boxes included at the outer facets '
     '(0.807 / 1.417 / 0.807 m north, 1.656 / 3.517 / 1.656 m west). Other readings: one window per bay, or glass wall '
     'only (the tower key). None is scored either way.'},
    {'where': [165.0, -110.0], 'what': 'The three lists are less independent than the fifth key\'s: this time the '
     'description listed every candidate place with its ends (PL-01 to PL-42) and the spec named the places in its '
     'rules, and all three labellers read both. Each measured the ends itself (list 1 from its own scan of every wall '
     'end, using the candidate list only as a final check; list 3 from its own march along every wall run, with a '
     'check of every entry against the wall fills; list 2 from the fill vertices), and a fourth check here '
     '(disputes/work/check_ends.py) finds every scored end on a fill face. But a place the description had missed '
     'would have been found by the lists\' own scans only (list 1\'s wall-end rays, list 3\'s 112 gaps and 90 open '
     'ends, list 2\'s pass over the pictures). The blind audit (step 6) is the check of completeness.'},
    {'where': [151.0, -118.0], 'what': 'Floor tag: every key entry carries \'pres3\', the floor tag of drawing.json '
     '(tools/prims.py tags every item of this one-plan drawing with the cache name). The describer read the first-run '
     'mapping and found the floor named \'pres3\' there too (drawing.json, spec.json); this step did not open the run '
     'folder. If the output names the floor otherwise, rename the floor in the key, or in the output, before scoring, '
     'or every key opening counts as missed.'},
]

# The places the lists rejected, merged by hand (none is an opening in any list: compare.py finds no rejected place
# within the scorer's centre tolerance of another list's opening). Each: the description's set-aside id (X-n) if it
# has one, the spec's rule (N1-N7) if one applies, a point, each list's own entry, the reason.
REJECTED = [
    ('X-1', 'N1', [169.171, -116.5744], 'labeller1 R-01, labeller2 R-01, labeller3 (X-1 west)',
     'West mouth of the corridor alcove, x 168.5835-169.7585 on the corridor\'s south wall line (1.175 m): the wall steps '
     'back 0.30 m in front of the unit door P3-16 between the alcove\'s side wall and the south-east column; nothing is '
     'drawn across. A recess in front of a door; the opening is the door at its back (spec N1; the fifth key rejected the '
     'same mouth).'),
    ('X-1', 'N1', [170.846, -116.5744], 'labeller1 R-02, labeller2 R-01, labeller3 (X-1 east)',
     'East mouth of the alcove, x 170.2585-171.4335 (1.175 m): the recess in front of the unit door P3-17 (spec N1).'),
    ('X-2', 'N2', [163.7835, -116.6744], 'labeller1 R-03, labeller2 R-02, labeller3 (X-2)',
     'A 0.80 m gap x 163.3835-164.1835 in the corridor\'s 0.20 m south wall: the fire-hose cabinet (block FHC 02 on '
     'M-EQPM, text FHC) stands in it, with the closed shaft behind. An equipment niche (spec N2).'),
    ('X-3', 'N3', [171.3935, -111.7607], 'labeller1 R-04, labeller2 R-03, labeller3 (X-3)',
     'Front of the wardrobe niche of the lobby of bedroom 2, x 171.3935, y -112.4607 to -111.0594 (1.40 m, 0.70 m deep): '
     'two cabinet doors drawn open and dashed on layer 0 (arcs r 0.446, 15.5 degrees), hanging lines, a safe. A '
     'wardrobe (spec N3).'),
    ('X-5', 'N3', [160.0085, -115.2744], 'labeller1 R-05, labeller2 R-05, labeller3 (X-5)',
     'The BOH\'s recess x 159.0085-161.0085, y -115.5744 to -114.9744, behind the foyer cupboard: the BOH\'s own shape, '
     'closed by a layer-0 counter line at y -115.5744; the walls on either side run on (spec N3).'),
    ('X-4', 'N4', [168.1613, -111.62], 'labeller1 R-06, labeller2 R-04, labeller3 (X-4)',
     'Dashed A-DETL line across the walk-in closet at x 168.1613 (y -112.299 to -110.949): an overhead line between the '
     'wardrobe rows; no wall on either side (spec N4).'),
    ('X-6', 'N5', [163.0, -117.67], 'labeller1 R-09 (part), labeller2 R-06, labeller3 (X-6)',
     'South crop: the stair treads (x 162.24-163.78), the 0.10 m glass stub and two 200 x 100 mullions at x 161.0-161.2, '
     'the void between the walls x 164.383 and 165.383, and the walls running out of the drawing: outside the suite, cut '
     'by the crop (spec N5).'),
    ('X-7', 'N5', [174.5754, -115.57], 'labeller1 R-09 (part), labeller2 R-07, labeller3 (X-7)',
     'East crop: the corridor runs on out of the drawing, and the open ends of risers R3 and R4 at x 174.5754; only the '
     'doors P3-22 and P3-23 are listed there (spec N5).'),
    ('', 'N6', [171.3498, -113.97], 'labeller1 R-08, labeller2 R-08, labeller3',
     'The 87 mm cavity between the two thin walls of the lobby / bathroom double wall (x 171.3060-171.3935, y -114.4744 '
     'to -113.4594): part of one double wall, not a gap (spec N6).'),
    ('', 'N4', [165.58, -113.5], 'labeller1 R-07 (part), labeller2 R-13 (part), labeller3',
     'The foyer\'s narrowing to 1.0 m at riser R1\'s box (its north face y -113.9994): no wall ends face each other '
     'across a door-wide gap (spec N4).'),
    ('', 'N4', [158.5, -109.5], 'labeller1 R-07 (part), labeller2 R-13 (part), labeller3 (room crossings)',
     'The open plan of the bar, dining, working and living area, and the stretches that cross a room, the corridor or a '
     'riser from wall to wall: no wall run is interrupted there (spec N4).'),
    ('', 'N4', [152.3085, -111.92], 'labeller1 R-07 (part), labeller2 R-13 (part), labeller3 (bay mouths)',
     'The mouths of the six curtain-wall bays into their rooms (the west facade line, y -114.85 to -108.99, and the '
     'north facade line y -106.3244 at each bay) and the dashed bulkhead lines inside the bays: the bay\'s glazing is '
     'listed per facet (P3-25 to P3-42); its mouth is not an opening (spec N4).'),
    ('', '', [157.3585, -106.3869], 'labeller1 R-10, labeller2 R-09',
     'Break x 157.2835-157.4335 in the 25 mm lining of the north facade between bays N1 and N2: the A-WALL facade wall '
     '(x 156.9335-157.6710, y -106.3744 to -106.2744) runs on unbroken behind it. Not a gap.'),
    ('', '', [174.2935, -113.2085], 'labeller2 R-10',
     'A 10 mm break in the inner lining line (x 174.2935, y -113.2135 to -113.2035) of the east wall of bedroom 2\'s '
     'bathroom, at a basin tap: the wall fill x 174.3085-174.4585 is continuous. Not a gap.'),
    ('', '', [157.34, -114.034], 'labeller1 R-13, labeller2 R-11, labeller3',
     'A layer-0 arrow (x 156.671-158.012 on y -114.034) drawn across the bar / powder-room partition: it points from '
     'the off-room name POWDER ROOM into the room. The partition\'s fill and outline are whole there; its door is P3-02, '
     '0.2 m further north.'),
    ('', '', [169.8037, -108.75], 'labeller2 R-12',
     'A closed layer-0 box x 169.7037-169.9037, y -110.1994 to -107.2994 behind the master bathroom\'s WC and shower, '
     'against bedroom 2\'s partition (a duct or a ledge): no gap in any wall.'),
    ('', '', [162.85, -117.07], 'labeller1 R-11',
     'The shaft x 161.51-164.18, y -117.37 to -116.77: closed on all sides by 0.20 m walls; no door.'),
    ('', '', [158.9, -114.85], 'labeller1 R-12, labeller2 R-13 (part), labeller3 (method)',
     'The WC elevations drawn across walls (XREF_PLAN_AR$0$I-TOIL-NEWW) and the swing-sized arcs on bed, bath and '
     'furniture layers (A-GENM, I-FURN, P-SANR-FIXT): not doors, and in no wall gap.'),
    ('', '', [161.2585, -112.8494], 'labeller3',
     'The 0.15 m notch x 161.1835-161.3335 between the two stubs at the south end of P3-05 (PL-06), with the pocket '
     'door\'s frame lines in it: part of that door\'s jamb; the foyer wall behind it is continuous.'),
    ('', '', [170.0085, -112.9494], 'labeller3',
     'The 0.07 m mouth of the pocket slot of P3-11 (PL-14) at y -112.9994: the slot that holds the leaf, not a gap.'),
]

METHOD = (
    'Answer key of Pres-3.dwg (Revit export, presidential suite "Option 3", uploaded by the owner on 24 Nov 2026; cache '
    'pres3, drawing metres = DXF mm / 1000), held-out test step 4 of 7, made without any detector output. Inputs: the '
    'description (description.md, 24 candidate places and 18 curtain-wall facets with their ends, 7 places set aside), '
    'the key\'s conventions set before the lists were made (spec.json: M1-M7, K1-K2, S1-S3, O1-O5, N1-N7), and three '
    'lists made apart in ../labels/: labeller 1 geometry first (42 entries), labeller 2 pictures first (42), labeller 3 a '
    'geometry-only inventory without pictures (42, format of the fifth key\'s list C). Comparison with the scorer\'s '
    'matching (tools/score.py match, pairwise, joined transitively): scripts/compare.py checks every place across the '
    'three lists on presence, one entry per list, kind, optional flag, ends (5 cm), width (the scorer\'s tolerance) and '
    'floor, and every rejected place against the other lists\' openings -> disputes/comparison.json: 42 places, 42 '
    'agreed, 0 disputes, no rejected place listed by another list; tools/three_way.py as it is (labeller 1 and 2 as '
    'the two lists, labeller 3 as the inventory, floor pres3, box = the spec\'s part) -> disputes/pres3.json: 42 '
    'accepted, 0 disputes. So there was nothing to decide: every opening stands as agreed (labeller 1\'s record, as '
    'three_way.py takes it), renumbered P3-nn = L1-nn. Noted, not disputed: list 3 wrote PL-16\'s kind "door?" (its '
    'doubt; three_way.py strips the mark); list 3\'s ends of the two outer facets of the west bay differ by 0.1 mm. No '
    'opening was added that no list has and no agreed opening was judged again. A fourth check of the ends against '
    'the wall fills (disputes/work/check_ends.py) changes nothing. Result: 17 scored (16 doors, 1 passage) and 25 '
    'optional (6 doors, 1 passage, 18 windows).')

FILES = ['keys/pres3/scripts/compare.py', 'keys/pres3/disputes/comparison.json', 'keys/pres3/disputes/agreed.json',
         'keys/pres3/disputes/disputes.json', 'keys/pres3/disputes/pres3.json', 'keys/pres3/disputes/build_key.py',
         'keys/pres3/disputes/work/check_ends.py', 'keys/pres3/disputes/work/check_ends_output.txt',
         'keys/pres3/disputes/work/mark_key.py', 'keys/pres3/disputes/work/key_marked.png', 'keys/pres3/spec.json',
         'keys/pres3/parts/pres3.json', 'keys/pres3/pres3.json']

ORDER = ('id', 'place', 'kind', 'subtype', 'a', 'b', 'width', 'wallThickness', 'host', 'evidence', 'confidence',
         'optional', 'notes', 'lists', 'agreement', 'decision')


def main():
    ops = []
    for o in AGR['openings']:
        n = o['id'].split('-')[1]
        assert o['id'] == f'L1-{n}' and o['lists']['labeller1'] == o['id']
        assert o['lists']['labeller2'] in L2 and o['lists']['labeller3'] in L3
        k = {kk: copy.deepcopy(v) for kk, v in o.items() if kk not in ('floor', 'check')}
        k['id'] = 'P3-' + n
        k['evidence'] = p3(k.get('evidence'))
        k['notes'] = p3(k.get('notes'))
        k['agreement'] = 'all three'
        k['decision'] = DECISION.get(o['place'], AGREED)
        k['width'] = w(k)
        if not k.get('optional'): k.pop('optional', None)
        extra = [kk for kk in k if kk not in ORDER]
        assert not extra, extra
        ops.append({kk: k[kk] for kk in ORDER if kk in k})
    assert len(ops) == 42 and len({o['place'] for o in ops}) == 42

    glass = [{**g, 'notes': p3(g.get('notes'))} for g in L1['glassWalls']]
    rejected = [{'id': f'R-{i:02d}', 'where': wh, 'place': pl or None, 'rule': ru or None, 'lists': ls, 'reason': r}
                for i, (pl, ru, wh, ls, r) in enumerate(REJECTED, 1)]
    part = {'part': 'pres3', 'floor': FLOOR, 'box': SPEC['parts'][0]['box'], 'units': 'drawing metres (DXF mm / 1000)',
            'openings': ops, 'glassWalls': glass, 'uncertain': UNCERTAIN, 'rejected': rejected, 'method': METHOD,
            'files': FILES}
    (KEY / 'parts').mkdir(exist_ok=True)
    (KEY / 'parts' / 'pres3.json').write_text(json.dumps(part, indent=1, ensure_ascii=False), encoding='utf-8')

    py = sys.executable
    r = subprocess.run([py, '-B', 'tools/combine_keys.py', 'keys/pres3/spec.json', 'keys/pres3/pres3.json'],
                       cwd=str(DET), capture_output=True, text=True)
    print(r.stdout.strip(), r.stderr.strip())
    key = json.load(open(KEY / 'pres3.json', encoding='utf-8'))
    sc = [o for o in key['openings'] if not o.get('optional')]
    op = [o for o in key['openings'] if o.get('optional')]
    by = lambda L: {k: sum(1 for o in L if o['kind'] == k) for k in ('door', 'window', 'passage')}
    print('key:', len(key['openings']), 'openings; scored', len(sc), by(sc), '; optional', len(op), by(op),
          '; floors', sorted({o['floor'] for o in key['openings']}), '; duplicates removed', len(key['duplicatesRemoved']))

    # self-check with the scorer: the key read as a detection file, and each list read as one
    WORK.mkdir(parents=True, exist_ok=True)
    checks = {'key itself': key['openings'], 'list 1': L1['openings'], 'list 2': list(L2.values()),
              'list 3': [dict(o, kind=o['kind'].rstrip('?')) for o in L3.values()]}
    for name, dets in checks.items():
        p = WORK / ('selfcheck_' + name.replace(' ', '_') + '.json')
        p.write_text(json.dumps({'openings': [dict(o, floor=FLOOR) for o in dets]}), encoding='utf-8')
        r = subprocess.run([py, '-B', 'tools/score.py', 'keys/pres3/pres3.json', str(p), '--quiet'],
                           cwd=str(DET), capture_output=True, text=True)
        lines = r.stdout.strip().splitlines()
        print(f'score.py, {name} as detections:', lines[-2].strip() if len(lines) > 1 else r.stdout + r.stderr)


if __name__ == '__main__':
    main()
