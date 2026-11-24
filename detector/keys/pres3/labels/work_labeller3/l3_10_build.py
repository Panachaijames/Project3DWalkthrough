"""Labeller 3, step 10: write ../labeller3.json, the third list of the Pres-3 held-out test (geometry-only inventory),
in the format of keys/suite_revit/labels/C.json (a list; its first element is a header with no floor, a or b; every
other element is one opening with floor 'pres3'). The numbers below were read from l3_02_out.txt (wall march and the
fill pieces), l3_03_out.txt (door-layer clusters), l3_04_out.txt (off-fill lines) and l3_05_bays.json (curtain-wall
panes). The PL-nn names are the candidate places of description.md section 8, kept for cross-reference only.

  python -B l3_10_build.py
"""
import json, math
from pathlib import Path

HERE = Path(__file__).parent
F = 'pres3'


def op(i, place, kind, a, b, subtype, wall, rooms, encodings, note, conf, optional=False, rule=''):
    w = round(math.dist(a, b), 4)
    e = {'id': f'L3-{i:02d}', 'floor': F, 'kind': kind, 'a': [round(a[0], 4), round(a[1], 4)],
         'b': [round(b[0], 4), round(b[1], 4)], 'width': w, 'subtype': subtype, 'host': 'wall', 'wall': wall,
         'rooms': rooms, 'encodings': encodings,
         'note': f"[{subtype}] " + ('OPTIONAL true - ' if optional else 'SCORED - ') + rule + ' ' + note,
         'confidence': conf, 'place': place}
    if optional:
        e['optional'] = True
    e['rule'] = rule
    return e


L = []
# ---------------------------------------------------------------- scored: doors and the passage of the suite (S1)
L.append(op(1, 'PL-01', 'door', (157.3085, -116.5744), (157.3085, -115.7994),
            'hinged single door, leaf 0.70 (block DOOR_SWING_1_SOLID - 800)',
            'bar / BOH / powder-room partition, x 157.2585-157.3585 (A-WALL 121F, 0.10 m)', 'BAR (west) / BOH (east)',
            ['door block on A-DOOR (leaf two lines 40 mm apart, dashed 90-degree arc r 0.70)', 'A-DOOR-FRAM 50 mm returns at both jambs',
             'gap between A-WALL fills'],
            'Fill 121F loop 2 ends at y -116.5744 (south jamb), loop 0 starts at y -115.7994 (north jamb): 0.775 m between the fills. '
            'Block inserted at (157.3085, -116.1744) rot -90; hinge at the south jamb (arc centre 157.3385, -116.5244), leaf open 90 degrees '
            'into the BOH (leaf line y -116.4844, x 157.34-158.04). The block\'s north frame reaches y -115.7744, 25 mm into the fill '
            '(frame outer edges 0.800 m apart); spec M2: the fill decides.', 0.95, rule='S1.'))
L.append(op(2, 'PL-02', 'door', (157.3085, -113.7994), (157.3085, -112.9994),
            'hinged single door, leaf 0.70 (block DOOR_SWING_1_SOLID - 800, mirrored)',
            'bar / BOH / powder-room partition, x 157.2585-157.3585 (A-WALL 121F loop 0 to the south, 1219 loop 0 to the north)',
            'DINING AREA (west) / POWDER ROOM (east)',
            ['door block on A-DOOR (leaf, dashed arc r 0.70)', 'A-DOOR-FRAM returns at both jambs', 'gap between A-WALL fills'],
            'Fill 121F loop 0 ends at y -113.7994; 1219 loop 0 (x 157.2585-157.3585, y -112.9994 to -112.8994) is the partition\'s '
            'last 0.10 m under the powder room\'s north wall. Insert (157.3085, -113.3994) rot 90 mirrored; hinge at the north jamb '
            '(arc centre 157.3385, -113.0494), leaf open into the powder room (leaf line y -113.0894). The powder room is identified by its '
            'basin and WC (its label stands 1.8 m west, with a layer-0 arrow at y -114.034 pointing into the room).', 0.97, rule='S1.'))
L.append(op(3, 'PL-03', 'door', (161.0585, -116.5744), (161.0585, -115.7744),
            'hinged single door, leaf 0.70 (block DOOR_SWING_1_SOLID - 800, mirrored), service door of the BOH',
            'BOH end wall / corridor west end, x 161.0085-161.1085 (A-WALL 1218 loop 5), with the south-middle column below',
            'BOH (west) / corridor (east, outside the suite)',
            ['door block on A-DOOR (leaf, dashed arc r 0.70)', 'A-DOOR-FRAM returns', 'gap between the wall fill and the column (S-COLS)'],
            'South jamb = the north face of the column x 161.0085-161.5085 (y -116.5744); north jamb = fill 1218 loop 5 from y -115.7744. '
            'Insert (161.0585, -116.1744) rot -90 mirrored; hinge at the south jamb (arc centre 161.0285, -116.5244), leaf open 90 degrees '
            'into the BOH (leaf line y -116.4844, x 160.33-161.03). The same gap is also seen on the column\'s centre line x 161.2585; '
            'the wall that holds the door is the 0.10 m wall, centre x 161.0585.', 0.97, rule='S1 (the suite\'s service door from the BOH to the corridor).'))
L.append(op(4, 'PL-05', 'passage', (159.0085, -112.8994), (161.0085, -112.8994),
            'doorless opening under a head (dashed rectangle on A-DETL)',
            'where the powder room\'s north wall (y -112.8994 to -112.7994) meets the foyer\'s north wall (y -112.9994 to -112.8994) with a 0.10 m step',
            'FOYER west end (south) / LIVING-DINING open plan (north)',
            ['gap between A-WALL fills', 'dashed head on A-DETL across the gap (closed rectangle 2.00 x 0.20 m)'],
            'West end: the powder room\'s north-east corner, fill 1219 loops 3-4 (x 158.9085-159.0085). East end: the stubs at x 161.0085 '
            '(1206 loop 0, y -112.8994 to -112.7994, and 1206 loop 2, y -112.9994 to -112.8994). Nothing but the head crosses it '
            '(query of x 159.02-161.00, y -113.00 to -112.80: only the A-DETL rectangle 3A06). Line = the middle of the band the head '
            'covers (spec M7); on the foyer wall\'s own centre line (y -112.9494) and on the powder-room wall\'s (y -112.8494) the gap is '
            'the same 2.000 m.', 0.92, rule='S1 (a wall gap with no leaf between two rooms).'))
L.append(op(5, 'PL-06', 'door', (161.2585, -112.7994), (161.2585, -111.7994),
            'pocket sliding door, leaf 1.20 (exploded)',
            'TV wall, x 161.0085-161.5085 (A-WALL 1205, 0.50 m), its south end',
            'LIVING AREA (west) / MASTER BEDROOM (east)',
            ['leaf in a pocket slot of the wall (A-DOOR, two lines 40 mm apart, x 161.2385 / 161.2785, y -111.8594 to -110.6594)',
             'slide arrow on A-DOOR (x 161.1285, y -112.5994 to -111.9994) inside the wall\'s thickness', 'A-DOOR-FRAM at the jambs',
             'gap between A-WALL fills'],
            'From the north face of the stubs 1206 loops 0-1 (y -112.7994; a 0.15 m frame notch between them at x 161.1835-161.3335) to the '
            'TV wall\'s south end (y -111.7994): 1.000 m. The leaf reaches 0.06 m into the opening. No wall line runs across.', 0.95, rule='S1.'))
L.append(op(6, 'PL-07', 'door', (161.6240, -112.9494), (162.5590, -112.9494),
            'hinged single door, leaf 0.865 (exploded)',
            'foyer north wall, y -112.9994 to -112.8994 (A-WALL 1206 loops 3 and 4)',
            'FOYER (south) / MASTER BEDROOM (north)',
            ['loose leaf (A-DOOR, two lines 40 mm apart) and dashed 90-degree arc r 0.865', 'A-DOOR-FRAM rebated returns (18 lines)',
             'gap between A-WALL fills', 'layer-0 outline of the wall runs across (39F7)'],
            'Fill 1206 loop 3 ends at x 161.6240, loop 4 starts at x 162.5590: 0.935 m. Hinge at the west jamb (arc centre 161.6590, -112.8994), '
            'leaf open 90 degrees into the bedroom. The layer-0 copy of the wall (lines y -112.9994 and -112.8994 from x 161.0085 to '
            '169.9085) runs on across the opening; the fill decides (spec N7).', 0.96, rule='S1.'))
L.append(op(7, 'PL-08', 'door', (161.2585, -108.3744), (161.2585, -107.4244),
            'pocket sliding door, leaf 1.00 (exploded)',
            'TV wall, x 161.0085-161.5085 (A-WALL 1205), its north end; the stub 85 under the north-middle column',
            'LIVING AREA (west) / MASTER BEDROOM (east)',
            ['leaf in the pocket (A-DOOR, x 161.2385 / 161.2785, y -109.3144 to -108.3144)', 'slide arrow on A-DOOR (x 161.1285) inside the wall\'s thickness',
             'A-DOOR-FRAM at the jambs', 'gap between A-WALL fills'],
            'From the TV wall\'s north end (y -108.3744) to the stub 85 (x 161.0085-161.5085, y -107.4244 to -107.2744) under the column: '
            '0.950 m. The leaf reaches 0.06 m into the opening.', 0.95, rule='S1.'))
L.append(op(8, 'PL-09', 'door', (162.7335, -114.5244), (164.5335, -114.5244),
            'double swing door, two leaves 0.865 (block DOOR_SWING_DOUBLE_TYPE 2 - L16_D07), suite entrance',
            'corridor north wall = foyer south wall, y -114.5744 to -114.4744 (A-WALL 1204 loop 1 to the west, 82 to the east)',
            'corridor (south, outside the suite) / FOYER (north)',
            ['door block on A-DOOR (two leaves, two dashed 90-degree arcs r 0.865)', 'A-DOOR-FRAM returns (18 lines)',
             'threshold line on A-FLOR across (y -114.4744)', 'gap between A-WALL fills'],
            'Fill 1204 loop 1 ends at x 162.7335; fill 82 (x 164.5335-164.7335) starts at x 164.5335: 1.800 m. Hinges x 162.7685 and '
            '164.4985 (1.73 m apart), both leaves open 90 degrees into the foyer.', 0.98, rule='S1 (the suite\'s entrance).'))
L.append(op(9, 'PL-10', 'door', (166.2863, -112.8494), (166.2863, -111.7494),
            'pocket sliding door, leaf 1.00 (block DOOR_SLIDING_CAVITY_1_SOLID - D13)',
            'master bedroom / closet and bathroom partition, x 166.2113-166.3613 (A-WALL 1211, 0.15 m)',
            'MASTER BEDROOM (west) / WALK-IN CLOSET (east)',
            ['pocket-door block inserted on A-DOOR-FRAM; leaf on A-DOOR in the pocket slot (x 166.2663 / 166.3063, y -111.8594 to -110.8594)',
             'slide arrow on A-DOOR in the bedroom (x 166.1563)', 'A-DOOR-FRAM at both ends', 'gap between A-WALL fills'],
            'From the 0.05 m stub 1206 loop 5 on the foyer wall (north face y -112.8494) to the partition\'s south end (y -111.7494, pocket '
            'slot x 166.2513-166.3213 notched into it): 1.100 m. Insert (166.2863, -112.2994) rot 90.', 0.97, rule='S1.'))
L.append(op(10, 'PL-11', 'door', (166.9977, -110.2744), (168.0977, -110.2744),
            'pocket sliding door, leaf 1.00 (block DOOR_SLIDING_CAVITY_1_SOLID - D13)',
            'closet / bathroom wall, y -110.3494 to -110.1994 (A-WALL 3BC3 to the west, 471 to the east; 0.15 m)',
            'WALK-IN CLOSET (south) / MASTER BATHROOM (north)',
            ['pocket-door block on A-DOOR-FRAM; leaf on A-DOOR in the pocket (x 167.9877-168.9877)', 'slide arrow in the bathroom (y -110.1444)',
             'A-DOOR-FRAM at both ends', 'gap between A-WALL fills'],
            'Fill 3BC3 ends at x 166.9977, fill 471 starts at x 168.0977: 1.100 m. Insert (167.5477, -110.2744) rot 0.', 0.97, rule='S1.'))
L.append(op(11, 'PL-14', 'door', (170.0085, -114.0994), (170.0085, -112.9994),
            'pocket sliding door, leaf 1.00 (block DOOR_SLIDING_CAVITY_1_SOLID - D13)',
            'bedroom 2 west partition, x 169.9085-170.1085 (A-WALL 3FD8, 0.20 m), its south end; stubs 47D loops 7-8 on the corridor wall',
            'FOYER east end (west) / lobby of bedroom 2 (east)',
            ['pocket-door block on A-DOOR-FRAM; leaf on A-DOOR in the pocket (x 169.9885 / 170.0285, y -113.1094 to -112.1094)',
             'slide arrow in the foyer (x 169.8785)', 'A-DOOR-FRAM at both ends', 'gap between A-WALL fills'],
            'From the stubs x 169.9335-170.0835 (north face y -114.0994) to the partition\'s south end (y -112.9994; the pocket slot '
            'x 169.9735-170.0435 is notched into it up to y -111.7869): 1.100 m. Insert (170.0085, -113.5494) rot 90. The A-FLOR and '
            'layer-0 core lines of the pocket stop at y -112.9994 and do not cross the opening.', 0.97, rule='S1.'))
L.append(op(12, 'PL-15', 'door', (170.1710, -114.5244), (171.1060, -114.5244),
            'hinged single door, leaf 0.865 (exploded), second door of bedroom 2 from the corridor',
            'corridor north wall, y -114.5744 to -114.4744 (A-WALL 399C to the west, 399A to the east)',
            'corridor (south, outside the suite) / lobby of bedroom 2 (north)',
            ['loose leaf (A-DOOR) and dashed 90-degree arc r 0.865', 'A-DOOR-FRAM rebated returns', 'gap between A-WALL fills',
             'layer-0 outline of the wall runs across (399D)'],
            'Fill 399C ends at x 170.1710, fill 399A starts at x 171.1060: 0.935 m. Hinge at the east jamb (arc centre 171.0710, -114.4744), '
            'leaf open 90 degrees into the lobby. The layer-0 lines y -114.5744 and -114.4744 (x 170.0835-171.3060) run across; the fill '
            'decides (N7).', 0.96, rule='S1 (a door of the suite from the corridor).'))
L.append(op(13, 'PL-16', 'door?', (171.3498, -113.4594), (171.3498, -112.5607),
            'sliding door (a 1.00 x 0.03 m panel on I-DIMS drawn half open, no swing or frame), or a doorless opening',
            'lobby / bathroom double wall (two 0.10 m walls x 171.2060-171.3060 and 171.3935-171.4935 with an 87 mm cavity, A-WALL 47D loops 0-1), '
            'continued north by the wardrobe niche\'s U-shaped wall (49C loop 2)',
            'lobby of bedroom 2 (west) / bathroom of bedroom 2 (east)',
            ['gap between A-WALL fills (no door-layer item at all)', 'a 1.00 x 0.03 m rectangle on I-DIMS (38C6) on the line of the gap',
             'a 0.54 m CENTER2 line on layer 0 (38C7, x 171.2918, y -112.8298 to -112.2917) with a small hook on A-ANNO-DIMS (38C9-38CB) beside the panel; '
             'handles 38C6-38CB are consecutive, so they were drawn together with the panel (a track or a handle, perhaps; the line\'s linetype is named after an elevation)'],
            'Both thin walls end square at y -113.4594; the north side of the gap is the south face of the niche wall (y -112.5607, from '
            'x 171.3935 east, flush with the east thin wall). 0.899 m. The I-DIMS panel x 171.3360-171.3660, y -113.0607 to -112.0607 '
            'lies in the plane of the cavity, covers the north half of the gap and runs 0.50 m on in front of the niche: a sliding leaf drawn '
            'half open (it could slide south into the 1.015 m cavity, a pocket, or north across the niche front). The bathroom has no '
            'other way in. Line: the double wall\'s centre x 171.3498, which is also the panel\'s line; on the east thin wall\'s centre '
            '(x 171.4435) the ends are the same. Kind marked uncertain; the scorer does not fail a door/passage mix-up.', 0.75, rule='S3 (scored whatever its leaf).'))
# ---------------------------------------------------------------- scored: doors outside the suite in walls of the drawing (S2)
L.append(op(14, 'PL-19', 'door', (164.7335, -114.5244), (166.5335, -114.5244),
            'double swing service door, two leaves 0.865 (block SERVICE_SWING_DOUBLE - D22 1800X2100MM-V24)',
            'corridor north wall at riser R1 (A-WALL 82 to the west, link-block piece x 166.5335-166.6335 to the east)',
            'corridor (south) / riser R1 (north, x 164.7335-166.5335, y -114.5744 to -114.1244)',
            ['door block on A-DOOR (leaves open 35 degrees into the corridor, dashed arcs r 0.865)', 'three A-DOOR-FRAM lines across the opening',
             'gap between A-WALL fills', 'cross on A-DETL in the riser'],
            'Fill 82 ends at x 164.7335, the riser\'s east side starts at x 166.5335: 1.800 m. Hinges x 164.7685 / 166.4985. The three frame '
            'lines (y -114.5744 / -114.5344 / -114.4744) run across; the fill decides (N7).', 0.95, rule='S2 (outside the suite, in a wall of the drawing, gap whole).'))
L.append(op(15, 'PL-20', 'door', (165.6835, -116.6244), (166.5335, -116.6244),
            'single swing service door, leaf 0.78 (block SERVICE_DOOR_SWING_1_SOLID - 850X2400MM_D06)',
            'corridor south wall at riser R2, y -116.6744 to -116.5744 (link-block pieces x 165.5835-165.6835 and from x 166.5335)',
            'corridor (north) / riser R2 (south, x 165.6835-166.5335, y -117.0244 to -116.6744)',
            ['door block on A-DOOR (leaf open 35 degrees into the corridor, dashed arc r 0.78)', 'three A-DOOR-FRAM lines across',
             'gap between A-WALL fills', 'cross on layer 0 in the riser'],
            '0.850 m between the fills; hinge x 166.4985. On the 0.20 m wall\'s centre line (y -116.6744) the gap is the same.', 0.95, rule='S2.'))
L.append(op(16, 'PL-21', 'door', (168.6735, -116.9244), (169.6735, -116.9244),
            'single swing unit door, leaf 0.80 drawn to the crop (block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM)',
            'back wall of the corridor alcove, y -116.9744 to -116.8744 (link-block pieces x 168.5835-168.6735 and 169.6735-169.7585)',
            'corridor alcove (north) / a neighbouring unit (south, outside the drawing)',
            ['door block on A-DOOR (leaf and dashed arc r 0.93 to the south, cut by the crop at y -117.775)', 'A-DOOR-FRAM returns',
             'gap between A-WALL fills', 'the wall\'s two A-WALL face lines run across'],
            'The jamb pieces are 0.09 x 0.10 m (the wall march, which follows the long axis, did not find this gap; it was read from the '
            'fills and the door block). 1.000 m between the fills; hinge x 169.6385. The face lines y -116.9744 / -116.8744 run across '
            '(N7). The gap is whole inside the drawing.', 0.93, rule='S2.'))
L.append(op(17, 'PL-22', 'door', (170.3435, -116.9244), (171.3435, -116.9244),
            'single swing unit door, leaf 0.80 drawn to the crop (block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM, rotated 180)',
            'back wall of the corridor alcove, y -116.9744 to -116.8744 (link-block pieces x 170.2585-170.3435 and 171.3435-171.4335)',
            'corridor alcove (north) / a neighbouring unit (south, outside the drawing)',
            ['door block on A-DOOR (leaf and dashed arc r 0.93, cut by the crop)', 'A-DOOR-FRAM returns', 'gap between A-WALL fills',
             'the wall\'s two A-WALL face lines run across'],
            '1.000 m between the fills; hinge x 170.3785. As L3-16.', 0.93, rule='S2.'))
# ---------------------------------------------------------------- optional
L.append(op(18, 'PL-04', 'door', (159.0085, -114.4744), (161.0085, -114.4744),
            'folding door, four 0.50 m panels in two pairs (layer 0), cupboard door',
            'the front of the foyer cupboard, between the powder room\'s east wall (x 158.9085-159.0085) and the BOH end wall (x 161.0085-161.1085); in line with the corridor wall\'s north face',
            'FOYER (north) / cupboard 0.40 m deep (south, x 159.0085-161.0085, y -114.8744 to -114.4744)',
            ['four layer-0 panels 0.50 x 0.02 m in a shallow zigzag (y -114.494 to -114.345)', 'fold arcs r 0.418 and a centre line on E-LITE-EQPM',
             'layer-0 line along the front (3A05, y -114.4744)', 'gap between A-WALL fills'],
            'The panels hinge at x 159.0085 / 160.0085 / 161.0085 on the front line and fold to y -114.345. Line = the front y -114.4744. '
            'The cupboard behind is 0.40 m deep (back wall y -114.9744 to -114.8744), too shallow to walk into.', 0.85, optional=True,
            rule='O5 (door of a built-in cupboard less than 0.6 m deep).'))
L.append(op(19, 'PL-12', 'door', (168.3537, -109.4994), (168.3537, -108.7994),
            'glass swing door 0.70 in a glass screen (block IN_SHOWER DOOR1 - Shower door_700X2160MM), WC compartment',
            'the master bathroom\'s glass screen on layer 0 (0.10 m outline x 168.3037-168.4037 with a 12 mm pane x 168.3477 / 168.3597, y -110.1994 to -107.2994)',
            'MASTER BATHROOM (west) / WC compartment (east, x 168.40-169.70, y -110.20 to -108.80; toilet drawn)',
            ['glass leaf on A-DOOR open 30 degrees', 'dashed 30-degree swing on A-DOOR-HDLN', 'pull handle on A-GENM-HDLN', 'no frame',
             'the screen\'s layer-0 lines run on through the door'],
            'Hinge at (168.3597, -109.4994); closed tip at y -108.7994, the south face of the shower / WC divider (A-WALL 3BC0). Measured by '
            'the leaf (spec M3): 0.700 m.', 0.9, optional=True, rule='O1 (door of a glass screen).'))
L.append(op(20, 'PL-13', 'door', (168.3537, -108.6994), (168.3537, -107.9994),
            'glass swing door 0.70 in a glass screen (block IN_SHOWER DOOR1 - Shower door_700X2160MM), shower',
            'the same layer-0 glass screen', 'MASTER BATHROOM (west) / shower (east, x 168.40-169.70, y -108.70 to -107.40; shower base drawn)',
            ['glass leaf on A-DOOR open 30 degrees', 'dashed swing on A-DOOR-HDLN', 'pull handle on A-GENM-HDLN', 'no frame',
             'the screen\'s layer-0 lines run on through the door'],
            'Hinge at (168.3597, -107.9994); closed tip at y -108.6994, the north face of the divider. 0.700 m by the leaf (M3).', 0.9,
            optional=True, rule='O1.'))
L.append(op(21, 'PL-17', 'door', (171.4935, -113.5094), (172.1935, -113.5094),
            'glass swing door, leaf 0.625 on hinge pieces (layer-0 block D1-700-45-02), shower',
            'the shower enclosure of bedroom 2\'s bathroom: between the east thin wall\'s face (x 171.4935) and the end of the bent fixed glass (I-GLAZ-FULL, x 172.1935)',
            'bathroom of bedroom 2 (north) / shower (south, x 171.49-172.45, y -114.46 to -113.51)',
            ['layer-0 glass leaf open 45 degrees with an arc r 0.625', 'hinge pieces at the wall face', 'the gap in the glass'],
            'Hinge at (171.5685, -113.5094); arc from the closed tip (172.1935, -113.5094) to (172.0104, -113.0675). Wall face to the end '
            'of the fixed glass: 0.700 m (M3). The shower tray\'s edge lines (I-FLOR-LEVL) run across.', 0.9, optional=True, rule='O1.'))
L.append(op(22, 'PL-18', 'passage', (170.1085, -111.0094), (171.3435, -111.0094),
            'open side of a room (nothing drawn across)',
            'the line of the bathroom-of-bedroom-2 north wall (A-WALL 49C loop 1, y -111.0594 to -110.9594), which ends at x 171.3435',
            'lobby of bedroom 2 (south) / BEDROOM 2 (north)',
            ['a wall end facing the face of a cross wall, nothing across (only the wardrobe\'s open cabinet door, HIDDEN2, reaches 0.12 m into it)'],
            'From the bedroom-2 partition\'s east face (x 170.1085) to the end of the bathroom\'s north wall (x 171.3435): 1.235 m. It is the '
            'way into bedroom 2.', 0.8, optional=True, rule='O3 (open side of a room).'))
L.append(op(23, 'PL-23', 'door', (173.4835, -116.6244), (175.2835, -116.6244),
            'double swing service door (block SERVICE_SWING_DOUBLE - D22 1800X2100MM-V25), cut by the view crop',
            'corridor south wall at riser R3 (west jamb: A-WALL x 173.3835-173.4835)',
            'corridor (north) / riser R3 (south)',
            ['door block on A-DOOR: first leaf open 35 degrees and its arc; the second leaf is hinged at x 175.2485, outside the drawing',
             'three A-DOOR-FRAM lines across, drawn to the crop', 'one wall end; the other jamb is beyond the crop'],
            'West jamb x 173.4835; the crop at x 174.5754 cuts the opening (1.092 m drawn). b from the family: 1.800 m (spec M4).', 0.9,
            optional=True, rule='O2 (second jamb not in the drawing).'))
L.append(op(24, 'PL-24', 'door', (173.4835, -114.5244), (175.2835, -114.5244),
            'double swing service door (block SERVICE_SWING_DOUBLE - D22 1800X2100MM-2804302), cut by the view crop',
            'corridor north wall at riser R4 (west jamb: A-WALL 47C, x 173.3835-173.4835)',
            'corridor (south) / riser R4 (north)',
            ['door block on A-DOOR: first leaf open 35 degrees and its arc; second leaf outside the drawing', 'three A-DOOR-FRAM lines across, to the crop',
             'one wall end; the other jamb is beyond the crop'],
            'West jamb x 173.4835; 1.092 m drawn before the crop; b from the family, 1.800 m (M4).', 0.9, optional=True, rule='O2.'))

# ---------------------------------------------------------------- optional: 18 curtain-wall facets (O4)
panes = json.load(open(HERE / 'l3_05_bays.json'))
BAYS = [('W', 151.0, 152.5, 'DINING AREA'), ('N1', 153.0, 156.0, 'WORKING AREA'), ('N2', 157.5, 160.5, 'LIVING AREA'),
        ('N3', 162.0, 165.0, 'MASTER BEDROOM'), ('N4', 166.0, 169.0, 'MASTER BATHROOM'), ('N5', 170.5, 173.5, 'BEDROOM 2')]
facets = []
for p in panes:
    g0, g1 = p['pane_from'], p['pane_to']
    cx = (g0[0] + g1[0]) / 2
    bay = next(b for b in BAYS if b[1] <= cx <= b[2] + 0.5)
    Lp = p['pane_len']
    u = ((g1[0] - g0[0]) / Lp, (g1[1] - g0[1]) / Lp)
    mull = p['beyond_a'] > 0.02  # a 50 x 100 mullion box between the pane's end and the wall
    ext = 0.05 if mull else 0.0
    a = (g0[0] - u[0] * ext, g0[1] - u[1] * ext); b = (g1[0] + u[0] * ext, g1[1] + u[1] * ext)
    # order a/b west to east (or south to north)
    if (a[0], a[1]) > (b[0], b[1]):
        a, b = b, a
    facets.append((bay, Lp, a, b, mull, p['angle']))
order = {'W': 0, 'N1': 1, 'N2': 2, 'N3': 3, 'N4': 4, 'N5': 5}
facets.sort(key=lambda f: (order[f[0][0]], (f[2][1] if f[0][0] == 'W' else f[2][0])))
names = {}
i = 25
for bay, Lp, a, b, mull, ang in facets:
    k = names.setdefault(bay[0], 0) + 1; names[bay[0]] = k
    if bay[0] == 'W':
        pos = {1: 'south facet', 2: 'middle facet', 3: 'north facet'}[k]
    else:
        pos = {1: 'west facet', 2: 'middle facet', 3: 'east facet'}[k]
    sub = f'fixed curtain-wall glazing, bay {bay[0]} {pos} (pane {Lp:.3f})'
    L.append(op(i, f'PL-{i}', 'window', a, b, sub,
                f'curtain-wall bay {bay[0]} (A-GLAZ-CURT panel between A-WALL pieces)', f'{bay[3]} / outside',
                ['curtain-wall panel (A-GLAZ-CURT, two lines 10 mm apart)', 'mullion lines 0.10 m apart along it (A-GLAZ-CWMG)',
                 '50 x 100 mullion boxes at its ends' if mull else 'corner wedges of block Walls 13 (A-WALL) at its ends'],
                f'Glass line from ({p["pane_from"][0]:.4f}, {p["pane_from"][1]:.4f}) to ({p["pane_to"][0]:.4f}, {p["pane_to"][1]:.4f}). '
                + ('Ends at the wall faces 0.05 m beyond each pane end (mullion boxes between, spec M5).' if mull else
                   'Ends at the pane\'s ends, where the corner wedges start (the march along the glass line meets fill within 1 mm).')
                + ' No opening sash, no window family, no window layer.', 0.95, optional=True, rule='O4 (fixed curtain-wall facet).'))
    i += 1

# ---------------------------------------------------------------- header
kinds = {}
for e in L:
    key = e['kind'].rstrip('?') + (' (optional)' if e.get('optional') else '')
    kinds[key] = kinds.get(key, 0) + 1
header = {
    'id': 'L3-00', 'kind': 'header', 'header': True, 'labeller': '3',
    'list': 'geometry-only inventory (labeller 3 of 3, held-out test of the sixth drawing)',
    'drawing': 'Pres-3.dwg (Revit export, uploaded 24 Nov 2026); floor tag pres3; drawing metres = DXF mm / 1000',
    'format': 'keys/suite_revit/labels/C.json (after keys/tower/labels/inventory-l29.json): a list; this header is the first element and has no floor, a or b; every other element is one opening with floor \'pres3\'. A kind ending in \'?\' is an uncertain kind; \'optional\': true marks entries not to be scored either way. Extra fields: wall, rooms, confidence (0-1), place (the description\'s PL-nn, cross-reference only), rule (the spec.json convention applied).',
    'method': ('Worked from the geometry only: no picture was opened (neither keys/pres3/pictures/ nor any rendering). Read description.md, '
               'spec.json, drawing.json, layer_roles_from_description.json, keys/suite_revit/README.md and the format of '
               'keys/suite_revit/labels/C.json. Then, with scripts in labels/work_labeller3/ on the cache prims.pkl: (1) l3_01 every INSERT '
               '(228) and every arc of r 0.28-2.0 m on any layer with its sweep: 19 on door layers or layer 0 are door swings, the two r 0.446 '
               'arcs on layer 0 are the wardrobe\'s cabinet doors, the four r 0.418 on E-LITE-EQPM are the folding door\'s fold marks, the '
               'rest are bed linen and furniture (A-GENM, I-FURN); (2) l3_02 the wall solid W = union of the 180 solid-fill loops on A-WALL, '
               'A-WALL-PATT and S-COLS (the hatches\' loops are side by side, no holes) and, from each end of every loop at least 40 mm thick, '
               'a march along its long axis in a band 60 % of its thickness: skip the material that continues the run, then measure the '
               'stretch with no material up to 3.5 m (112 gaps after merging, 90 open ends); every gap judged: openings kept, room and corridor '
               'crossings, pocket-slot mouths, frame notches, slivers and bay wedge artefacts rejected; (3) l3_03 every A-DOOR, A-DOOR-FRAM and '
               'A-DOOR-HDLN item clustered by place (23 clusters, all at a kept gap or a glass screen); (4) l3_04 every straight piece on layer 0, '
               'I-DIMS, A-DETL, A-FLOR, A-WALL lines and the shower glass that does not lie on the fill boundary: no wall drawn without fill, '
               'the glass screens, the folding door, the shower door, the I-DIMS panel, the head over PL-05 and the lines that run across '
               'openings; (5) l3_05 the 18 curtain-wall panes, each marched along its glass line to the wall fill at both ends; '
               '(6) l3_06 a check of every entry against W. Every wall run of section 6 of the description was walked end to end with these '
               'tables (south wall, west and north facades, corridor walls, alcove, risers, shaft, and every suite partition).'),
    'conventions': ('spec.json of keys/pres3 as written, and keys/suite_revit/README.md: a and b on the centre line of the wall that holds the '
                    'opening, at the faces of the A-WALL fill ends (frames inside the opening; the fill decides, M1/M2); glass-screen doors '
                    'by the leaf (M3); doors cut by the crop keep the family width (M4); curtain-wall facets per straight facet with the '
                    'mullion boxes included (M5); open sides from the wall end to the cross wall\'s face (M6); the opening under a head on '
                    'the middle of the band the head covers (M7). Scored: S1, S2, S3. Optional: O1 to O5. Not openings: N1 to N7.'),
    'counts': kinds,
    'ids': {
        'scored doors': 'L3-01 L3-02 L3-03 L3-05 L3-06 L3-07 L3-08 L3-09 L3-10 L3-11 L3-12 L3-13 (door?) L3-14 L3-15 L3-16 L3-17',
        'scored passages': 'L3-04',
        'optional doors': 'L3-18 (folding cupboard door), L3-19 L3-20 L3-21 (glass-screen doors), L3-23 L3-24 (cut by the crop)',
        'optional passages': 'L3-22 (open side)',
        'optional windows': 'L3-25 to L3-42 (curtain-wall facets: W bay, then N1 to N5, three each)'},
    'uncertain': [
        {'where': [171.3498, -113.01], 'what': 'L3-13 (PL-16): read as a sliding door because of the 1.00 x 0.03 m panel on I-DIMS on the gap\'s line (in the plane of the 87 mm cavity, which could be its pocket); nothing on a door layer, no swing, frame or arrow. A doorless opening is the other reading. Scored either way (S3). Line x 171.3498 (double-wall centre, the panel\'s line); x 171.4435 is the east thin wall\'s centre, same ends.'},
        {'where': [159.0085 + 1.0, -112.8994], 'what': 'L3-04 (PL-05): the line. The two walls beside the gap have centre lines 0.10 m apart (y -112.9494 and -112.8494); the key\'s M7 puts it on the middle of the head, y -112.8994. The ends (2.000 m) are the same on all three lines.'},
        {'where': [157.3085, -116.187], 'what': 'L3-01 (PL-01): 0.775 m between the fills, 0.800 m between the frame\'s outer edges (the block\'s north frame stands 25 mm in the fill). The fill is taken (M2); either is inside the scorer\'s width tolerance.'},
        {'where': [160.0085, -114.4744], 'what': 'L3-18 (PL-04): a door of a 0.40 m deep cupboard built of A-WALL walls, optional by O5. If cupboards built of walls are scored as rooms, it becomes a scored door (2.00 m); if casework, not an opening.'},
        {'where': [170.726, -111.0094], 'what': 'L3-22 (PL-18): the only way into bedroom 2 is this open side (1.235 m); optional by O3. Scoring it as a passage would add one scored opening.'},
        {'where': [168.3537, -108.75], 'what': 'L3-19 / L3-20 (PL-12, PL-13): the WC compartment door and the shower door stand in a layer-0 glass screen whose lines run on through both doors, so there is no gap to measure; measured by the leaf (M3). Optional by O1; a toilet compartment door could be argued to be a room door.'},
        {'where': [170.0, -116.92], 'what': 'L3-16 / L3-17 (PL-21, PL-22): scored by S2, though the rooms they lead to lie outside the drawing and their leaves are cut by the crop. Their jamb pieces are squarish (0.085-0.09 x 0.10 m), so my wall march (long axis) missed them; read from the fills and the door blocks.'},
        {'where': [161.2585, -108.0], 'what': 'L3-05 / L3-07 (PL-06, PL-08): the TV wall is 0.50 m thick; a detector may put these on a face line rather than the centre x 161.2585 (0.25 m off, inside the centre tolerance).'},
    ],
    'rejected': [
        {'where': [169.171, -116.6244], 'reason': 'X-1: the west mouth of the corridor alcove, 1.175 m (x 168.5835-169.7585 on the corridor wall line), between the alcove\'s side wall and the south-east column; nothing drawn across. A recess in front of the unit door L3-16 (N1).'},
        {'where': [170.846, -116.6244], 'reason': 'X-1: the east mouth, 1.175 m (x 170.2585-171.4335); the recess in front of L3-17 (N1).'},
        {'where': [163.7835, -116.6744], 'reason': 'X-2: 0.80 m gap x 163.3835-164.1835 in the 0.20 m corridor south wall = the shaft\'s north wall; the fire-hose cabinet block FHC 02 (M-EQPM, text FHC) stands in it with the closed shaft behind: an equipment niche (N2).'},
        {'where': [171.3935, -111.76], 'reason': 'X-3: the wardrobe niche of the lobby of bedroom 2 (front x 171.3935, y -112.4607 to -111.0594, 0.70 m deep), with two layer-0 cabinet doors drawn open (HIDDEN2 leaves 0.46 m and arcs r 0.446, 15.5 degrees): casework (N3).'},
        {'where': [160.0085, -115.5244], 'reason': 'X-5: the BOH\'s recess x 159.0085-161.0085, y -115.5744 to -114.9744 (march gap G033): part of the BOH itself, closed by a layer-0 counter line at y -115.5744; not between two rooms (N3).'},
        {'where': [168.1613, -111.62], 'reason': 'X-4: the dashed A-DETL line across the walk-in closet at x 168.1613: an overhead line, no wall either side (N4).'},
        {'where': [164.8835, -117.4744], 'reason': 'X-6: the void between the shaft\'s east wall (x 164.3835) and the wall x 165.3835 south of the corridor, and the stair and glass stub at the south crop: outside the suite, cut by the crop (march gaps G002, G003) (N5).'},
        {'where': [174.5754, -115.57], 'reason': 'X-7: the corridor\'s own end at the east crop and the open ends of the risers R3 and R4 at the crop (N5).'},
        {'where': [171.3498, -113.97], 'reason': 'The 87 mm cavity between the two thin walls x 171.3060-171.3935, y -114.4744 to -113.4594 (march gap G045 starts in it): part of one double wall (N6).'},
        {'where': [152.3085, -111.92], 'reason': 'The mouth of the west bay along the west facade line (y -114.8537 to -108.9951) and the mouths of the five north bays along y -106.3244 (march gaps G083-G096 and G035, G072): the bay\'s glazing is listed per facet, its mouth into the room is not an opening (N4).'},
        {'where': [165.58, -113.50], 'reason': 'The foyer\'s narrowing to 1.0 m at the riser box R1 (march gaps G053-G055, G048, G049) (N4).'},
        {'where': [161.2585, -112.8494], 'reason': 'The 0.15 m notch x 161.1835-161.3335 between the two stubs at the south jamb of L3-05 (march gap G065), with three A-DOOR-FRAM lines in it: the pocket door\'s frame; the foyer wall behind it is continuous.'},
        {'where': [170.0085, -112.9494], 'reason': 'The 0.07 m mouth of L3-11\'s pocket slot x 169.9735-170.0435 at y -112.9994 (march gap G062).'},
        {'where': [157.34, -114.034], 'reason': 'A layer-0 arrow (x 156.671-158.012, y -114.034, head at the east end) drawn across the bar / powder-room partition: it points from the label POWDER ROOM into the room; the wall fill is unbroken there.'},
        {'where': [160.0, -113.7], 'reason': 'Room and corridor crossings found by the march (G001, G004-G010, G016-G032, G034, G036-G038, G040, G043, G046, G047, G059-G060, G063, G073, G075, G079, G081): each runs through the inside of a room, the corridor, a riser or the space south of the corridor from one wall to another, not through a wall run. Slivers below 0.02 m (G069, G074) and the wedge artefacts in the bays (G097-G107 except the facets) are not gaps.'},
    ],
    'not_read': 'No detector output of this drawing, nothing under detector/blind_run_pres3/ (output_first_mapping/ was not opened, listed or summarized), no other labeller\'s file in keys/pres3/labels/, no picture (keys/pres3/pictures/ was not opened and nothing was rendered), no app/ files. No detector was run.',
    'files': ['detector/keys/pres3/labels/work_labeller3/l3_01_inserts.py and l3_01_out.txt (inserts, door-size arcs)',
              'detector/keys/pres3/labels/work_labeller3/l3_02_march.py, l3_02_gaps.json, l3_02_out.txt (wall march: gaps and open ends, the fill pieces)',
              'detector/keys/pres3/labels/work_labeller3/l3_03_doorlines.py and l3_03_out.txt (door-layer clusters)',
              'detector/keys/pres3/labels/work_labeller3/l3_04_offfill.py and l3_04_out.txt (lines off the fill boundary)',
              'detector/keys/pres3/labels/work_labeller3/l3_05_bays.py, l3_05_bays.json, l3_05_out.txt (curtain-wall panes)',
              'detector/keys/pres3/labels/work_labeller3/l3_06_check.py and l3_06_out.txt (check of every entry)',
              'detector/keys/pres3/labels/work_labeller3/l3_10_build.py (this list)'],
}
out = [header] + L
json.dump(out, open(HERE.parent / 'labeller3.json', 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
print(len(L), 'entries;', kinds)
for e in L:
    print(f"{e['id']} {e['place']:6s} {e['kind']:8s} {'opt ' if e.get('optional') else 'SCOR'} w {e['width']:.4f} a {e['a']} b {e['b']}  {e['subtype'][:60]}")
