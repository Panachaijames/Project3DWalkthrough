"""auditor2: write verdicts_auditor2.json from the measurements taken in the drawing cache (see q.py dumps).

All coordinates below are read from prims.pkl (A-WALL / S-COLS solid fills, door frames and leaves); widths and the
nearest-place distances are computed here, not typed.
"""
import json, math
from pathlib import Path

HERE = Path(__file__).resolve().parent
AUDIT = HERE.parent
places = json.loads((AUDIT / 'places.json').read_text(encoding='utf-8'))['places']
PC = {p['place']: p for p in places}


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def r4(v):
    return round(v + 0.0, 4)


def end_ok(claim_ends, mine):
    return all(min(dist(c, m) for m in mine) <= 0.15 for c in claim_ends)


def verdict(place, real, kind=None, subtype=None, ends=None, clear=None, what='', conf=0.0, reason=''):
    p = PC[place]
    v = {'place': place, 'verdict': 'real' if real is True else ('not real' if real is False else 'unsure')}
    if real is True:
        w = round(dist(ends[0], ends[1]), 3)
        v.update(kind=kind, subtype=subtype, ends=[[r4(x), r4(y)] for x, y in ends], width=w, clearWidth=clear,
                 claimCheck={'kindRight': kind == p['claimedKind'],
                             'widthRight': abs(w - p['claimedWidth']) <= max(0.10, 0.10 * w),
                             'endsRight': end_ok(p['ends'], ends)})
    else:
        v.update(kind=None, subtype=None, ends=None, width=None, clearWidth=None, claimCheck=None)
    v.update(whatItIs=what, confidence=conf, reason=reason)
    return v


V = [
    verdict('P01', False, what='mouth of a 0.30 m-deep door alcove in the corridor wall; the door at its back is P07', conf=0.85,
            reason='Corridor wall fill (y -116.574..-116.674) steps back between the column face x 170.2585 and the return wall x 171.4335 '
                   'to the door wall at y -116.874..-116.974, which holds door D01-3324157 (P07); nothing but the S-GRID line lies in the mouth, '
                   'so the floor simply carries on into the alcove'),
    verdict('P02', True, 'door', 'hinged single (UNIT_DOOR_SWING_1_SOLID D01 1000x2250, swings south)',
            [(168.6735, -116.9244), (169.6735, -116.9244)], 0.900,
            'hinged single unit door at the back of a corridor alcove', 0.95,
            'Thin wall y -116.874..-116.974: A-WALL fill stops at x 168.6735 and 169.6735 (1.000); D01 1000x2250 block inserted at the '
            'centre, frames 168.674-168.724 / 169.624-169.674 (stops 0.900 apart), 0.93 m leaf hinged east; only the swing is cut by the view edge'),
    verdict('P03', True, 'passage', 'doorless opening under a bulkhead (no leaf)',
            [(159.0085, -112.8994), (161.0085, -112.8994)], None,
            'doorless opening between the foyer and the living / dining area', 0.85,
            'Wall line y -112.799..-112.999 breaks between the powder-room corner face x 159.0085 and the TV-wall stub face x 161.0085 (2.000); '
            'an A-DETL dashed head rectangle spans exactly that gap; the space south of it is the open west end of the foyer, not a closed recess; no leaf'),
    verdict('P04', True, 'door', 'hinged single (loose lines, swings north into the lobby)',
            [(170.1710, -114.5244), (171.1060, -114.5244)], 0.835,
            'hinged single door from the corridor into bedroom 2\'s lobby', 0.95,
            'Corridor wall y -114.474..-114.574: A-WALL fill stops at x 170.1710 and 171.1060 (0.935); A-DOOR-FRAM jambs 170.171-170.221 / '
            '171.056-171.106, 0.865 m A-DOOR leaf hinged at x 171.07 with its dashed swing arc; layer-0 outline drawn across does not close it'),
    verdict('P05', True, 'door', 'pocket sliding (loose lines; leaf in the TV-wall cavity)',
            [(161.2585, -108.3744), (161.2585, -107.4244)], 0.950,
            'pocket sliding door at the north end of the TV wall', 0.9,
            'TV wall x 161.0085..161.5085: fill stops at y -108.3744 (top of the pocketed wall) and -107.4244 (stub under the column) = 0.950; '
            'A-DOOR leaf 161.239-161.279 x -109.314..-108.314 sits in the 0.07 m cavity with a slide arrow and frames at both faces '
            '(leaf edge stands 0.06 m proud, 0.89 m free)'),
    verdict('P06', False, what='mouth of a 0.30 m-deep door alcove in the corridor wall; the door at its back is P02', conf=0.85,
            reason='Corridor wall fill stops at x 168.4835 and returns south (x 168.4835..168.5835) to the door wall y -116.874..-116.974, '
                   'which holds door D01-3324155 (P02); the column face x 169.7585 closes the other side; only the S-GRID line lies in the mouth'),
    verdict('P07', True, 'door', 'hinged single (UNIT_DOOR_SWING_1_SOLID D01 1000x2250, swings south)',
            [(170.3435, -116.9244), (171.3435, -116.9244)], 0.900,
            'hinged single unit door at the back of a corridor alcove', 0.95,
            'Thin wall y -116.874..-116.974: A-WALL fill stops at x 170.3435 and 171.3435 (1.000); D01 1000x2250 block (rot 180) at the centre, '
            'frames 170.344-170.394 / 171.294-171.344 (stops 0.900 apart), 0.93 m leaf hinged west; only the swing is cut by the view edge'),
    verdict('P08', False, what='fire-hose cabinet (FHC 02) set into the corridor wall', conf=0.9,
            reason='The 0.80 m gap in the 0.2 m corridor wall (fill stops at x 163.3835 / 164.1835) is filled by the M-EQPM block FHC 02 - Type 1 '
                   '(box 163.384-164.184 x -116.574..-116.924, labelled FHC) that sticks into a closed shaft behind; an equipment cabinet, not an opening'),
    verdict('P09', True, 'door', 'hinged single (DOOR_SWING_1_SOLID 800-V47, swings east into the powder room)',
            [(157.3085, -113.7994), (157.3085, -112.9994)], 0.700,
            'hinged single door into the powder room', 0.95,
            'Wall x 157.2585..157.3585: fill stops at y -113.7994 and -112.9994 (0.800); 800-V47 block (mirrored) centred there, frames '
            '0.05 each (0.700 clear), 0.70 m leaf with dashed swing into the powder room'),
    verdict('P10', True, 'door', 'pocket sliding (loose lines; leaf in the TV-wall cavity)',
            [(161.2585, -112.7994), (161.2585, -111.7994)], 1.000,
            'pocket sliding door at the south end of the TV wall', 0.9,
            'TV wall x 161.0085..161.5085: fill stops at y -111.7994 (bottom of the pocketed wall) and -112.7994 (stub on the foyer wall) = 1.000; '
            '1.20 m A-DOOR leaf in the cavity (161.239-161.279 x -111.859..-110.659), slide arrow, frames at both faces'),
]


def other(i, kind, subtype, ends, conf, reason, clear=None):
    c = ((ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2)
    near = min(places, key=lambda p: dist(c, p['centre']))
    o = {'id': f'N{i}', 'kind': kind, 'subtype': subtype, 'ends': [[r4(x), r4(y)] for x, y in ends],
         'width': round(dist(ends[0], ends[1]), 3)}
    if clear is not None:
        o['clearWidth'] = clear
    o.update(confidence=conf, nearestPlace=near['place'], distance=round(dist(c, near['centre']), 2), reason=reason)
    return o


O = [
    ('door', 'hinged single (loose lines), foyer to master bedroom',
     [(161.6240, -112.9494), (162.5590, -112.9494)], 0.9,
     'Foyer north wall y -112.899..-112.999: fill stops at x 161.6240 / 162.5590; frames, 0.865 m A-DOOR leaf hinged west, swing into the master bedroom',
     0.835),
    ('door', 'hinged double (DOOR_SWING_DOUBLE_TYPE 2 L16_D07), suite entry from the corridor',
     [(162.7335, -114.5244), (164.5335, -114.5244)], 0.9,
     'Wall y -114.474..-114.574: fill stops at x 162.7335 / 164.5335; two 0.865 m leaves swinging north into the foyer, A-FLOR threshold',
     1.700),
    ('door', 'hinged double (SERVICE_SWING_DOUBLE D22 1800x2100 -V24), riser cupboard off the corridor',
     [(164.7335, -114.5244), (166.5335, -114.5244)], 0.7,
     'Corridor north wall: fill stops at x 164.7335 / 166.5335; two leaves swing south into the corridor; behind is a 0.35 m walled riser with an A-DETL cross (a door, though it only serves a shaft)'),
    ('door', 'hinged single (SERVICE_DOOR_SWING_1_SOLID 850x2400 D06), riser door off the corridor',
     [(165.6835, -116.6244), (166.5335, -116.6244)], 0.7,
     'Corridor south wall y -116.574..-116.674: fill stops at x 165.6835 / 166.5335; 0.78 m leaf swings north into the corridor; behind is a 0.30 m walled riser with a layer-0 cross',
     0.750),
    ('door', 'hinged double (SERVICE_SWING_DOUBLE D22 1800x2100 -2804302); gap cut by the east edge of the view',
     [(173.4835, -114.5244), (175.2835, -114.5244)], 0.65,
     'Corridor north wall: fill stops at x 173.4835 and the frame runs to the view edge x 174.575 (1.092 visible); block name gives 1.800, insert centre 174.3835; riser cupboard with an A-DETL cross behind'),
    ('door', 'hinged double (SERVICE_SWING_DOUBLE D22 1800x2100 -V25); gap cut by the east edge of the view',
     [(173.4835, -116.6244), (175.2835, -116.6244)], 0.65,
     'Corridor south wall: fill stops at x 173.4835 and the frame runs to the view edge x 174.575 (1.092 visible); block name gives 1.800, insert centre 174.3835; leaves swing north into the corridor; riser behind'),
    ('door', 'hinged single (DOOR_SWING_1_SOLID 800-V47, mirrored), corridor to BOH',
     [(161.0585, -116.5744), (161.0585, -115.7744)], 0.9,
     'Wall x 161.0085..161.1085: fill stops at y -115.7744, column face at -116.5744 (0.800); frames 0.05 each, 0.70 m leaf swings west into the BOH',
     0.700),
    ('door', 'hinged single (DOOR_SWING_1_SOLID 800-V47), bar to BOH',
     [(157.3085, -116.5744), (157.3085, -115.7994)], 0.85,
     'Wall x 157.2585..157.3585: fill stops at y -115.7994 and -116.5744 (0.775; the 800 frame starts 25 mm inside the fill at -115.7744); 0.70 m leaf swings east into the BOH',
     0.700),
    ('door', 'pocket sliding (DOOR_SLIDING_CAVITY_1_SOLID D13), master bedroom to walk-in closet',
     [(166.2863, -112.8494), (166.2863, -111.7494)], 0.85,
     'Wall x 166.2113..166.3613: fill stops at y -111.7494 (pocketed wall) and -112.8494 (stub on the foyer wall) = 1.100; the D13 frames sit in the gap (1.000 between them); 1.0 m leaf in the cavity, slide arrow',
     1.000),
    ('door', 'pocket sliding (DOOR_SLIDING_CAVITY_1_SOLID D13), walk-in closet to master bathroom',
     [(166.9977, -110.2744), (168.0977, -110.2744)], 0.85,
     'Wall y -110.199..-110.349: fill stops at x 166.9977 and 168.0977 (pocketed part) = 1.100; D13 frames in the gap (1.000 between them); 1.0 m leaf in the cavity, slide arrow',
     1.000),
    ('door', 'pocket sliding (DOOR_SLIDING_CAVITY_1_SOLID D13), foyer to bedroom 2 lobby',
     [(170.0085, -114.0994), (170.0085, -112.9994)], 0.85,
     'Wall x 169.909..170.109 (pocket 169.974-170.044): fill stops at y -112.9994 and the stub top -114.0994 = 1.100; D13 frames in the gap (1.000 between them); 1.0 m leaf, slide arrow',
     1.000),
    ('door', 'glass hinged (IN_SHOWER DOOR1 700x2160) in the shower screen, master bathroom',
     [(168.3597, -108.6994), (168.3597, -107.9994)], 0.75,
     'Layer-0 glass screen x 168.30..168.40 round the shower; A-DOOR leaf 0.70 m hinged at (168.360, -107.999), A-DOOR-HDLN swing closing at -108.699 on the partition face'),
    ('door', 'glass hinged (IN_SHOWER DOOR1 700x2160, mirrored) in the WC screen, master bathroom',
     [(168.3597, -109.4994), (168.3597, -108.7994)], 0.75,
     'Same glass screen, WC compartment; A-DOOR leaf 0.70 m hinged at (168.360, -109.499), swing closing at -108.799 on the partition face'),
    ('door', 'glass pivot-hinged shower door (xref D1-700-45-02), bedroom 2 bathroom',
     [(171.4935, -113.5094), (172.1935, -113.5094)], 0.65,
     'Shower enclosure: 0.70 m glass leaf (glass hatch, pivot, bolt) drawn open at 45 deg from the wall face x 171.4935; closes onto the fixed glass panel that starts at x 172.1935'),
    ('door', 'sliding leaf drawn as a thin panel (I-DIMS) beside a double-wall pocket; bedroom 2 corridor to its bathroom',
     [(171.4435, -113.4594), (171.4435, -112.5607)], 0.5,
     'Gap in the bathroom wall line between the wardrobe wall fill (south face y -112.5607) and wall top y -113.4594 (0.899); a 1.0 m x 0.03 m panel lies in line with the 0.0875 m cavity of the double wall below it, so read as a sliding leaf; if it is not a leaf this is a passage of the same width'),
    ('door', 'folding (4-panel bi-fold, layer 0) in front of a 0.40 m walled closet off the foyer',
     [(159.0085, -114.4744), (161.0085, -114.4744)], 0.5,
     'Closet x 159.009..161.009, y -114.474..-114.874 walled by A-WALL on three sides; its 2.000 front holds a zig-zag folding door with handles; borderline: may be judged a wardrobe front rather than an opening'),
]
OO = [other(i + 1, *o) for i, o in enumerate(O)]

out = {
    'auditor': 'auditor2',
    'drawing': 'Pres-3.dwg (cache pres3)',
    'date': '2026-11-24',
    'inputsUsed': [
        'detector/keys/pres3/audit/INSTRUCTIONS.md', 'detector/keys/pres3/audit/places.json',
        'detector/keys/pres3/audit/places/P01.png .. P10.png',
        'detector/keys/pres3/audit/draw_box.py (read and run; it imports scripts/draw_pictures.py, which I did not open)',
        'C:/Users/DWP2/AppData/Local/Temp/wt-h6/data/pres3/prims.pkl (read only, through my helper)',
        'detector/keys/pres3/pictures/overview_all.png, overview_layer0.png, detail_foyer_west.png, detail_tv_wall.png, '
        'detail_master_bath.png, detail_bedroom2_lobby.png, detail_corridor.png',
        'detector/tools/prims.py (format only)',
        'my helpers: work_auditor2/q.py (cache queries), work_auditor2/write_verdicts.py (this file), and my pictures '
        'work_auditor2/a_boh.png, a_wic.png, a_bed2bath.png, a_bed2entry.png, a_west.png, a_northeast.png, a_foyer_corridor.png',
    ],
    'notRead': [
        'detector/keys/pres3/audit_secret/ (not opened, listed or searched)',
        'detector/keys/pres3/pres3.json, README.md, spec.json, description.md, drawing.json, layer_roles_from_description.json, '
        'labels/, parts/, disputes/, scripts/ (draw_pictures.py only imported by draw_box.py)',
        'pictures/INDEX.md, the tiles, overview_structure.png, place_*.png, setaside_*.png',
        'work_auditor1/ and any other auditor\'s verdict file: never opened. Its folder name showed in a listing of audit/, and '
        'the names of its files showed in a git status check I ran after my verdicts were written (to confirm I had written '
        'nowhere else); I opened and read none of them, and no verdict changed after that',
        'everything else in detector/: openings*.py, geomkit.py, render_openings.py, run_all.py, output*/, blind_run*/, mappings*/, '
        'fix_round*/, history/, sukhumvit/, the other drawings\' keys, detector/README.md, tools other than prims.py',
        'app/ and all git history or diffs',
        'plan.dxf (not needed; the cache held everything)',
    ],
    'conventions': {
        'ends': 'On the centre line of the wall holding the opening, at the faces where its A-WALL (or S-COLS column) solid fill stops; '
                'frames inside the gap count as part of the opening. Doors in glass screens: the leaf from hinge to closed tip on its '
                'closed line. Ends west to east, or south to north when the opening runs closer to north-south. Coordinates are the '
                'cache values (drawing metres), kept to 0.1 mm.',
        'width': 'Distance between my two ends, to the mm. clearWidth, where frames exist, is the distance between the frames\' '
                 'inner faces (stops); for pocket doors whose frames sit inside the fill it equals the width.',
        'kinds': 'door = any leaf (hinged single or double, pocket / sliding, folding, glass), block or loose lines alike; passage = '
                 'wall gap with no leaf; window = glazing in a wall that is not a door (none found outside the excluded curtain-wall '
                 'bays). Not openings: recess / alcove mouths with the door at the back, equipment cabinets set in walls, wardrobe and '
                 'casework fronts, the cavity of a double wall, open floor.',
    },
    'verdicts': V,
    'otherOpenings': OO,
    'searched': 'The whole plan (x 151.066..174.575, y -117.775..-104.699), area by area: west open plan with the north and west '
                'curtain-wall bays, powder room and BOH, foyer, corridor strip with its risers, master bedroom and TV wall, walk-in '
                'closet, master bathroom, bedroom 2 with its lobby, wardrobe and bathroom; plus a check of every door, frame and '
                'glazing block and every loose door line in the cache.',
    'notes': [
        'P01 and P06 are the mouths of two 0.30 m-deep alcoves on the corridor side; the unit doors at their backs are P02 and P07. '
        'Those doors\' leaves and swings run off the south edge of the view, but their wall gaps do not.',
        'Three pocket-door blocks (D13) draw their frames outside the wall fill, so fill-to-fill is 1.100 against 1.000 between '
        'frames. The two loose-line pocket doors in the TV wall (P05, P10) have their frames notched into the fill, so the two '
        'measures agree there.',
        'The bar-to-BOH door (800 block) has its wall fill stopping 25 mm inside the frame, giving 0.775 fill to fill.',
        'Two riser double doors at the east end (D22 1800) are cut by the view edge at x 174.575; I give the 1.800 the block name '
        'implies and an east end beyond the view.',
        'Left out on purpose: the corridor of bedroom 2 running into the bedroom at y -111.0 (between x 170.109 and 171.344 there is '
        'no wall pair, head or threshold; the floor carries on), the bedroom 2 wardrobe front and the walk-in closet joinery '
        '(casework fronts), the cavity between the double walls at x 171.21..171.49, the fixed glass of the shower screens, and '
        'the curtain-wall bays including the stub of glazing at x 161.0..161.2 on the south edge.',
        'Borderline items in otherOpenings: N15 (bedroom 2 bathroom entry; door if the thin I-DIMS panel is a sliding leaf, else a '
        'passage) and N16 (foyer closet with a folding door; could be read as a wardrobe front). The riser doors N3-N6 are real '
        'doors that only serve shafts.',
    ],
}

dst = AUDIT / 'verdicts_auditor2.json'
dst.write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print('wrote', dst)
for v in V:
    print(v['place'], v['verdict'], v['kind'], v['width'], v['claimCheck'])
for o in OO:
    print(o['id'], o['kind'], o['width'], o['nearestPlace'], o['distance'])
