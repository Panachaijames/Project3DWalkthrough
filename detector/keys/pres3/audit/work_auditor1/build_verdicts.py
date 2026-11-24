"""Auditor 1: write ../verdicts_auditor1.json from the measurements taken with dump_items.py / gaps.py / draw_box.py.

All coordinates are drawing metres, read from prims.pkl (A-WALL / S-COLS solid fills, A-DOOR / A-DOOR-FRAM lines, door
blocks). Run from anywhere: python -B build_verdicts.py
"""
import json, math
from pathlib import Path

HERE = Path(__file__).resolve().parent
AUDIT = HERE.parent
places = json.loads((AUDIT / 'places.json').read_text(encoding='utf-8'))['places']
P = {p['place']: p for p in places}


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def r4(v):
    return round(v + 0.0, 4)


def ends(a, b):
    return [[r4(a[0]), r4(a[1])], [r4(b[0]), r4(b[1])]]


def claim_check(pl, kind, e, w):
    c = P[pl]
    tol = max(0.10, 0.10 * w)
    ce = c['ends']
    ends_ok = all(min(dist(x, e[0]), dist(x, e[1])) <= 0.15 for x in ce)
    return {'kindRight': kind == c['claimedKind'], 'widthRight': abs(w - c['claimedWidth']) <= tol, 'endsRight': ends_ok}


V = []


def real(pl, kind, subtype, a, b, clear, what, conf, reason):
    e = ends(a, b)
    w = round(dist(a, b), 3)
    V.append({'place': pl, 'verdict': 'real', 'kind': kind, 'subtype': subtype, 'ends': e, 'width': w,
              'clearWidth': clear, 'claimCheck': claim_check(pl, kind, e, w), 'whatItIs': what,
              'confidence': conf, 'reason': reason})


def notreal(pl, what, conf, reason):
    V.append({'place': pl, 'verdict': 'not real', 'kind': None, 'subtype': None, 'ends': None, 'width': None,
              'clearWidth': None, 'claimCheck': None, 'whatItIs': what, 'confidence': conf, 'reason': reason})


notreal('P01', 'mouth of a door recess (unit entry door P07 at its back)', 0.85,
        'The corridor wall (A-WALL fill y -116.574..-116.674) steps back between the column face x 170.2585 and the recess '
        'side wall x 171.4335 to a 0.3 m deep recess; the gap in the fill is at its back (y -116.874..-116.974), filled by '
        'UNIT_DOOR_SWING_1_SOLID D01_1000X2250MM-3324157, so the mouth is floor carrying on, not an opening.')
real('P02', 'door', 'hinged single', (168.6735, -116.9244), (169.6735, -116.9244), 0.900,
     'unit entry door at the back of a corridor recess', 0.95,
     'A-WALL fill of the 0.1 m door wall (y -116.874..-116.974) stops at x 168.6735 and 169.6735; '
     'UNIT_DOOR_SWING_1_SOLID D01_1000X2250MM-3324155 (0.93 m leaf hinged at the east, swinging south) and its frames fill '
     'the gap; stops 168.7235/169.6235 give 0.900 clear; only the open leaf and arc are cut by the view edge y -117.775, '
     'not the gap.')
real('P03', 'passage', 'doorless opening with a head', (159.0085, -112.8994), (161.0085, -112.8994), None,
     'doorless opening between the dining/living area and the west end of the foyer', 0.9,
     'The wall line y -112.799..-112.999 has no fill from x 159.0085 (powder-room walls end) to x 161.0085 (wall stack '
     'east of it); only an A-DETL dashed overhead rectangle (a head) spans it; no leaf; the space south opens into the '
     'foyer, so it is not a recess.')
real('P04', 'door', 'hinged single', (170.171, -114.5244), (171.106, -114.5244), 0.835,
     'door from the corridor into the bedroom-2 entry hall (loose lines)', 0.95,
     'Corridor north wall (y -114.474..-114.574) fill stops at x 170.171 and 171.106 (layer-0 jamb lines there too); loose '
     'A-DOOR leaf 171.031..171.071 hinged at x 171.071 with a 0.865 m dashed arc swinging north to x 170.206; A-DOOR-FRAM '
     'stops 170.221/171.056 give 0.835 clear.')
real('P05', 'door', 'pocket sliding', (161.2585, -108.3744), (161.2585, -107.4244), 0.950,
     'pocket sliding door at the north end of the TV wall (living area to master bedroom)', 0.9,
     'The 0.5 m TV wall (x 161.0085..161.5085) ends at y -108.3744 and the block under the column starts at y -107.4244; '
     'a 1.0 m A-DOOR leaf sits in the wall pocket (slot x 161.2235..161.2935) with a slide arrow across the gap and frames '
     'at both faces; the open leaf stands 0.06 m proud, leaving 0.89 m.')
notreal('P06', 'mouth of a door recess (unit entry door P02 at its back)', 0.85,
        'The corridor wall (fill y -116.574..-116.674) steps back between the recess side wall x 168.5835 and the column '
        'face x 169.7585 to a 0.3 m deep recess; the gap in the fill is at its back (y -116.874..-116.974), filled by '
        'UNIT_DOOR_SWING_1_SOLID D01_1000X2250MM-3324155, so the mouth is floor carrying on, not an opening.')
real('P07', 'door', 'hinged single', (170.3435, -116.9244), (171.3435, -116.9244), 0.900,
     'unit entry door at the back of a corridor recess', 0.95,
     'A-WALL fill of the 0.1 m door wall (y -116.874..-116.974) stops at x 170.3435 and 171.3435; '
     'UNIT_DOOR_SWING_1_SOLID D01_1000X2250MM-3324157 (0.93 m leaf hinged at the west, swinging south) and its frames fill '
     'the gap; stops 170.3935/171.2935 give 0.900 clear; only the open leaf and arc are cut by the view edge y -117.775.')
notreal('P08', 'fire-hose cabinet set into the corridor wall', 0.9,
        'The 0.8 m break in the corridor wall fill (x 163.3835..164.1835, y -116.574..-116.774) is filled by the M-EQPM '
        'block FHC 02 - Type 1 (0.8 x 0.35 m box flush with the corridor face, note FHC); no leaf, frame or passage; an '
        'equipment cabinet in a wall is not an opening.')
real('P09', 'door', 'hinged single', (157.3085, -113.7994), (157.3085, -112.9994), 0.700,
     'powder-room door', 0.95,
     'The powder-room west wall (x 157.2585..157.3585) fill stops at y -113.7994 and -112.9994; DOOR_SWING_1_SOLID 800-V47 '
     '[mirrored] (0.70 m leaf hinged at the north, swinging east into the powder room) with frames at both ends, 0.700 '
     'clear between them.')
real('P10', 'door', 'pocket sliding', (161.2585, -112.7994), (161.2585, -111.7994), 1.000,
     'pocket sliding door at the south end of the TV wall (living area to master bedroom)', 0.9,
     'The TV wall (x 161.0085..161.5085) ends at y -111.7994 and the stub with the receiver frame starts at y -112.7994; '
     'a 1.2 m A-DOOR leaf sits in the wall pocket with a slide arrow across the gap; frames flush with both faces; the '
     'open leaf stands 0.06 m proud, leaving 0.94 m.')

O = []


def other(kind, subtype, a, b, conf, reason, width=None):
    e = ends(a, b)
    w = round(width if width is not None else dist(a, b), 3)
    c = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    near = min(places, key=lambda p: dist(p['centre'], c))
    O.append({'id': 'N%d' % (len(O) + 1), 'kind': kind, 'subtype': subtype, 'ends': e, 'width': w,
              'confidence': conf, 'nearestPlace': near['place'], 'distance': round(dist(near['centre'], c), 2),
              'reason': reason})


other('door', 'hinged double', (162.7335, -114.5244), (164.5335, -114.5244), 0.95,
      'Suite entry: DOOR_SWING_DOUBLE_TYPE 2 - L16_D07-13723319 (two 0.865 m leaves swinging north into the foyer, '
      'A-FLOR threshold) in the corridor north wall; fill stops at x 162.7335 and 164.5335; 1.700 clear between stops.')
other('door', 'hinged single', (161.624, -112.9494), (162.559, -112.9494), 0.95,
      'Master bedroom door from the foyer: loose A-DOOR leaf hinged at x 161.659 with a 0.865 m arc swinging north; '
      'wall (y -112.899..-112.999) fill stops at x 161.624 and 162.559; 0.835 clear between frame stops.')
other('door', 'hinged single', (161.0585, -116.5744), (161.0585, -115.7744), 0.9,
      'Service door from the corridor west end into the BOH: DOOR_SWING_1_SOLID 800-V47 [mirrored] (0.70 m leaf swinging '
      'west); gap between the wall end y -115.7744 (wall x 161.0085..161.1085) and the column top y -116.5744; 0.700 clear.')
other('door', 'hinged single', (157.3085, -116.5744), (157.3085, -115.7994), 0.9,
      'BOH to bar: DOOR_SWING_1_SOLID 800-V47 (0.70 m leaf swinging east) in the wall x 157.2585..157.3585; fill stops at '
      'y -116.5744 and -115.7994 (the 800 block frame starts 25 mm into the fill at -115.7744); 0.700 clear.')
other('door', 'pocket sliding', (170.0085, -114.0994), (170.0085, -112.9994), 0.9,
      'Foyer to bedroom-2 hall: DOOR_SLIDING_CAVITY_1_SOLID D13-13733059, 1.0 m leaf in the pocket of the wall '
      'x 169.9085..170.1085 (slide arrow); fill stops at y -112.9994 (pocket wall) and -114.0994 (stub); 1.000 clear '
      'between frames.')
other('door', 'pocket sliding', (166.2863, -112.8494), (166.2863, -111.7494), 0.9,
      'Master bedroom to walk-in closet: DOOR_SLIDING_CAVITY_1_SOLID D13-13733059, 1.0 m leaf in the pocket of the wall '
      'x 166.2113..166.3613 (slide arrow); fill stops at y -111.7494 and -112.8494; 1.000 clear between frames.')
other('door', 'pocket sliding', (166.9977, -110.2744), (168.0977, -110.2744), 0.9,
      'Walk-in closet to master bathroom: DOOR_SLIDING_CAVITY_1_SOLID D13-13733059, 1.0 m leaf in the pocket of the wall '
      'y -110.199..-110.349 (slide arrow); fill stops at x 166.9977 and 168.0977; 1.000 clear between frames.')
other('door', 'glass hinged (shower door)', (168.3647, -108.6994), (168.3647, -107.9994), 0.85,
      'Master-bath shower: IN_SHOWER DOOR1 - Shower door_700X2160MM block in the layer-0 glass screen x 168.304..168.404; '
      'leaf hinged at y -107.9994, dashed swing (A-DOOR-HDLN) closing at y -108.6994 against the wall stub; 0.700 leaf.')
other('door', 'glass hinged (WC compartment door)', (168.3647, -109.4994), (168.3647, -108.7994), 0.85,
      'Master-bath WC compartment: IN_SHOWER DOOR1 [mirrored] block in the same glass screen; leaf hinged at y -109.4994, '
      'swing closing at y -108.7994 against the wall stub; 0.700 leaf.')
other('door', 'sliding panel', (171.4435, -113.4594), (171.4435, -112.5607), 0.6,
      'Bedroom-2 bathroom entrance: gap between the narrow wall top y -113.4594 and the wardrobe wall y -112.5607; a '
      '1.0 x 0.03 m I-DIMS panel stands in the plane of the cavity between the two narrow walls (its pocket) with a track '
      'line, read as a sliding leaf; a doorless passage if that panel is not a leaf.')
other('door', 'glass hinged (shower door)', (171.5685, -113.5094), (172.1935, -113.5094), 0.8,
      'Bedroom-2 shower: XREF D1-700-45-02 glass door, hinge bolt at x 171.5685, 0.625 m swing arc closing at x 172.1935 '
      'where the fixed I-GLAZ-FULL panel starts; the screen gap from the wall face x 171.4935 is 0.700.')
other('passage', 'doorless opening', (170.1085, -111.0094), (171.3435, -111.0094), 0.45,
      'Mouth of the bedroom-2 entry hall into bedroom 2: the wardrobe north wall (y -110.959..-111.059) ends at x 171.3435 '
      'opposite the hall west wall face x 170.1085; no leaf or head line; could also be read as floor carrying on.')
other('door', 'hinged double (riser)', (164.7335, -114.5244), (166.5335, -114.5244), 0.7,
      'SERVICE_SWING_DOUBLE D22 1800X2100MM-V24 in the corridor north wall, leaves swinging south; behind it a 0.35 m deep '
      'riser (A-DETL riser crosses); fill stops at x 164.7335 and 166.5335; 1.700 clear.')
other('door', 'hinged single (riser)', (165.6835, -116.6244), (166.5335, -116.6244), 0.7,
      'SERVICE_DOOR_SWING_1_SOLID 850X2400MM_D06 in the corridor south wall, leaf swinging north; behind it a 0.35 m '
      'deep riser (layer-0 cross); fill stops at x 165.6835 and 166.5335; 0.750 clear.')
other('door', 'hinged double (riser)', (173.4835, -114.5244), (175.2835, -114.5244), 0.6,
      'CUT BY THE VIEW EDGE x 174.575: SERVICE_SWING_DOUBLE D22 1800X2100MM-2804302 (centre x 174.3835) at the corridor '
      'east end, riser behind; fill stops at x 173.4835; the east end is implied by the 1800 block width.', width=1.800)
other('door', 'hinged double (riser)', (173.4835, -116.6244), (175.2835, -116.6244), 0.6,
      'CUT BY THE VIEW EDGE x 174.575: SERVICE_SWING_DOUBLE D22 1800X2100MM-V25 (centre x 174.3835) in the corridor south '
      'wall, riser behind; fill stops at x 173.4835; the east end is implied by the 1800 block width.', width=1.800)

out = {
    'auditor': 'auditor1',
    'drawing': 'Pres-3.dwg (cache pres3)',
    'date': '2026-11-24',
    'inputsUsed': [
        'detector/keys/pres3/audit/INSTRUCTIONS.md',
        'detector/keys/pres3/audit/places.json',
        'detector/keys/pres3/audit/places/P01.png .. P10.png',
        'detector/keys/pres3/audit/draw_box.py (read and run; it imports ../scripts/draw_pictures.py as a module, which I did not open)',
        'C:/Users/DWP2/AppData/Local/Temp/wt-h6/data/pres3/prims.pkl (read only)',
        'detector/keys/pres3/pictures/overview_all.png, overview_layer0.png, detail_foyer_west.png, detail_tv_wall.png, '
        'detail_master_bath.png, detail_bedroom2_lobby.png, detail_corridor.png',
        'own helpers in detector/keys/pres3/audit/work_auditor1/: dump_items.py (lists cache items in a box), gaps.py (finds '
        'gaps between facing wall-fill ends), build_verdicts.py (writes this file), and close-up renders A_*.png .. H_*.png '
        'made with draw_box.py',
    ],
    'notRead': [
        'detector/keys/pres3/audit_secret/ (not opened, listed or searched)',
        'detector/keys/pres3/pres3.json, README.md, spec.json, description.md, drawing.json, '
        'layer_roles_from_description.json, labels/, parts/, disputes/, scripts/ (only imported by running draw_box.py)',
        'detector/keys/pres3/pictures/INDEX.md and every picture there other than the seven listed',
        'any other auditor\'s work_auditor*/ folder or verdicts file',
        'detector/ programs and outputs (openings*.py, geomkit.py, render_openings.py, run_all.py, output*/, blind_run*/, '
        'mappings*/, fix_round*/, history/, sukhumvit/), detector/README.md, detector/tools/ (prims.py too: not needed), '
        'the keys of other drawings',
        'app/, git history and diffs',
        'plan.dxf in the scratch folder (not needed; prims.pkl was enough)',
    ],
    'conventions': {
        'ends': 'On the centre line of the wall that holds the opening, at the planes where its A-WALL solid fill (or a '
                'column\'s S-COLS fill) stops; frames, receivers and linings inside the gap are not deducted. For a glass '
                'door in a glass screen, at the hinge and the closed tip of the leaf (from the block\'s leaf lines and '
                'swing arc). Where the gap is cut by the view edge, the far end is the one implied by the door block\'s '
                'insert point and the width in its name. Ordered west to east, or south to north.',
        'width': 'Distance between my two ends, read from the cache to 0.1 mm and rounded to the millimetre. clearWidth '
                 '(places only; for other openings it is in the reason) is between the door stops of the A-DOOR-FRAM '
                 'profiles for swing doors, and between the frame faces for pocket doors.',
        'kinds': 'door: a leaf is drawn (an A-DOOR block or loose A-DOOR lines with a swing arc or a slide arrow, a glass '
                 'shower-door block, or a sliding panel at the gap); passage: a gap in the wall fill with at most a head '
                 'or threshold line across it; not real: the mouth of a recess with a door at its back, an equipment '
                 'cabinet in a wall, cupboard and wardrobe fronts; window: glazing in a wall that is not a door, of which '
                 'this plan has none besides the curtain-wall bays (left out as instructed).',
    },
    'verdicts': V,
    'otherOpenings': O,
    'searched': 'The whole plan (x 151.066..174.575, y -117.775..-104.699): every door, frame and glazing block, every '
                'loose A-DOOR leaf, arc and slide arrow, and a sweep of every gap of 0.3 to 3.0 m between facing A-WALL / '
                'S-COLS fill ends (104 candidates), each checked in close-up renders.',
    'notes': [
        'P01 and P06 are the mouths of the two door recesses in the corridor south wall; the unit doors at their backs are '
        'P07 and P02, which are real and match their claims exactly.',
        'All seven real places match their claims in kind, width and ends to the millimetre.',
        'Left out as not openings: the foyer cupboard with bi-fold leaves on layer 0 (x 159.0085..161.0085 at y -114.4744, '
        'only 0.4 m deep), and the bedroom-2 wardrobe front (x 171.3935, y -111.06..-112.46, hinged leaves drawn hidden on '
        'layer 0). Both are cupboard or wardrobe fronts. If the cupboard\'s folding door counts as a door, it is a '
        '2.000 m folding door at (159.0085, -114.4744)..(161.0085, -114.4744).',
        'Also left out: the curtain-wall bays of the north and west outside walls; a curtain-wall piece (System Panel '
        'GLAZED-2447700 with 200x100 mullions) running south from the column at x 161.11 y -117.57, almost wholly beyond '
        'the view edge; the 0.0875 m cavity between the two narrow walls east of the bedroom-2 hall (x 171.306..171.3935); '
        'and the closed void south of the corridor wall at x 161.51..164.18 (no door; the FHC backs into it).',
        'The four riser doors in the corridor (N13 to N16) open into shallow (0.35 m) riser shafts with riser crosses. '
        'I list them as doors because they are real door blocks in wall gaps. Confidence is lower because a riser could '
        'also be read as an equipment cupboard. N15 and N16 are cut by the east view edge, so their widths come from the '
        'block names.',
        'Pocket doors: the D13 blocks (N5, N6, N7) have frames that stand 50 mm proud of the wall fill at both ends, so '
        'their fill-to-fill width is 1.100 and the clear width 1.000. The TV-wall pockets (P05, P10) have flush frames.',
        'The leaves and arcs of P02 and P07 are cut by the south view edge (y -117.775), but their wall gaps are whole.',
    ],
}
dest = AUDIT / 'verdicts_auditor1.json'
dest.write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print('wrote', dest)
for v in V:
    print(v['place'], v['verdict'], v['kind'], v['width'], v['claimCheck'])
for o in O:
    print(o['id'], o['kind'], o['subtype'], o['ends'], o['width'], o['nearestPlace'], o['distance'])
