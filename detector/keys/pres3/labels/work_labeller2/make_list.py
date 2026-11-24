"""Labeller 2 (pictures first, then the geometry): writes ../labeller2.json, the list of every door, window and doorless
opening of Pres-3.dwg (cache pres3), in the format of keys/suite_revit/labels/B.json.

Every a / b below was read off the A-WALL solid-fill loops (loops.py, ../../scripts/q.py) after the opening had been found
in the pictures; the curtain-wall facets come from facets.py (pane centre line, plus 0.05 m where a 50 x 100 mullion box
stands between the pane and the wall fill). Coordinates are drawing metres. No detector output was read.

    python -B make_list.py
"""
import json, math
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'labeller2.json'
F = 'pres3'


def op(id, place, kind, subtype, a, b, wt, evidence, notes, conf, optional=False, host='wall'):
    o = dict(id=id, place=place, floor=F, kind=kind, subtype=subtype, a=[round(a[0], 4), round(a[1], 4)],
             b=[round(b[0], 4), round(b[1], 4)], width=round(math.dist(a, b), 4), wallThickness=wt, host=host,
             evidence=evidence, confidence=conf, notes=notes)
    if optional:
        o['optional'] = True
    return o


def X(x, y0, y1): return (x, y0), (x, y1)
def Y(y, x0, x1): return (x0, y), (x1, y)


O = []
# ------------------------------------------------------------------ the suite: hinged doors
a, b = X(157.3085, -116.5744, -115.7994)
O.append(op('L2-01', 'PL-01', 'door', 'single hinged door, block DOOR_SWING_1_SOLID - 800, leaf 0.70 m', a, b, 0.10,
    'Partition x 157.2585-157.3585 (A-WALL fill 121F): the south loop ends at y -116.5744, the north loop starts at y -115.7994. '
    'Leaf A-DOOR 0.70 m hinged at the south jamb, drawn open 90 deg east into the BOH; dashed arc r 0.70; 50 mm frames '
    'A-DOOR-FRAM at both jambs, the north one reaching to y -115.7744 (25 mm into the fill).',
    'Bar (west) to the BOH pantry (east). Width taken between the fills (0.775), as spec.json M2; the frames\' outer edges are '
    '0.800 apart.', 'high'))
a, b = X(157.3085, -113.7994, -112.9994)
O.append(op('L2-02', 'PL-02', 'door', 'single hinged door, block DOOR_SWING_1_SOLID - 800 (mirrored), leaf 0.70 m', a, b, 0.10,
    'Partition x 157.2585-157.3585: fill 121F ends at y -113.7994; the stub of fill 1219 (x 157.2585-157.3585, y -112.9994 to '
    '-112.7994, part of the powder room\'s north wall) starts at y -112.9994. Leaf 0.70 hinged at the north jamb, open 90 deg '
    'east into the powder room; dashed arc r 0.70; frames at both jambs.',
    'Bar / dining area (west) to the powder room (east; basin and WC). The layer-0 arrow at y -114.03 that crosses the wall '
    '0.23 m south of this door points at the room from its off-room name; it is not an opening.', 'high'))
a, b = X(161.0585, -116.5744, -115.7744)
O.append(op('L2-03', 'PL-03', 'door', 'single hinged door, block DOOR_SWING_1_SOLID - 800 (mirrored), leaf 0.70 m', a, b, 0.10,
    'BOH end wall x 161.0085-161.1085 (fill 1218) ends at y -115.7744; the south end is the north face of the column '
    '(S-COLS x 161.0085-161.5085, y -117.5744 to -116.5744). Leaf 0.70 hinged at the south jamb, open 90 deg west into the BOH; '
    'dashed arc r 0.70; frames at both jambs.',
    'BOH (west) to the corridor (east): the suite\'s service door, at the west end of the corridor.', 'high'))
a, b = Y(-112.9494, 161.6240, 162.5590)
O.append(op('L2-04', 'PL-07', 'door', 'single hinged door, exploded (no block), leaf 0.865 m', a, b, 0.10,
    'Foyer north wall y -112.9994 to -112.8994 (fill 1206): loop ends at x 161.6240, next loop starts at x 162.5590. Leaf A-DOOR '
    'x 161.659-161.699, y -112.8994 to -112.0344 (0.865 m) hinged at the west jamb, open 90 deg north into the master bedroom; '
    'dashed arc r 0.865; rebated frames at both jambs. The layer-0 outline copy of the wall runs on across the opening '
    '(not a wall: no fill).',
    'Foyer (south) to the master bedroom (north).', 'high'))
a, b = Y(-114.5244, 162.7335, 164.5335)
O.append(op('L2-05', 'PL-09', 'door', 'double hinged door, block DOOR_SWING_DOUBLE_TYPE 2 - L16_D07, two leaves 0.865 m', a, b, 0.10,
    'Corridor north wall y -114.5744 to -114.4744: fill 1204 ends at x 162.7335, fill 82 (x 164.5335-164.7335) starts at '
    'x 164.5335. Two leaves hinged at x 162.768 and 164.498, both open 90 deg north into the foyer; dashed arcs r 0.865; '
    'frames; a threshold line on A-FLOR across.',
    'Corridor (south) to the foyer (north): the suite entrance.', 'high'))
a, b = Y(-114.5244, 170.1710, 171.1060)
O.append(op('L2-06', 'PL-15', 'door', 'single hinged door, exploded (no block), leaf 0.865 m', a, b, 0.10,
    'Corridor north wall: fill 399C (x 170.0835-170.1710) ends at x 170.1710, fill 399A (x 171.1060-171.2060) starts at '
    'x 171.1060. Leaf A-DOOR x 171.031-171.071, y -114.4744 to -113.6094 (0.865 m) hinged at the east jamb, open 90 deg north '
    'into the lobby; dashed arc r 0.865; rebated frames. The layer-0 outline copy of the wall runs across (no fill).',
    'Corridor (south) to the lobby of bedroom 2 (north): bedroom 2\'s own door from the corridor.', 'high'))
# ------------------------------------------------------------------ the suite: pocket sliding doors
a, b = X(161.2585, -112.7994, -111.7994)
O.append(op('L2-07', 'PL-06', 'door', 'pocket (cavity) sliding door, exploded, leaf 1.20 m', a, b, 0.50,
    'TV wall x 161.0085-161.5085 (fill 1205) starts at y -111.7994; south end = the north faces of the two stubs on the foyer '
    'wall (fill 1206, x 161.0085-161.1835 and 161.3335-161.5085, y -112.8994 to -112.7994), with a frame between them at '
    'y -112.7994. Leaf A-DOOR x 161.2385-161.2785, y -111.8594 to -110.6594 (1.20 m) in the 70 mm pocket slot, 0.06 m into the '
    'opening; slide arrow x 161.1285 (y -112.60 to -112.00, head north); frames at both ends.',
    'Living area (west) to the master bedroom (east), at the south end of the free-standing 0.5 m TV wall.', 'high'))
a, b = X(161.2585, -108.3744, -107.4244)
O.append(op('L2-08', 'PL-08', 'door', 'pocket (cavity) sliding door, exploded, leaf 1.00 m', a, b, 0.50,
    'TV wall fill 1205 ends at y -108.3744; north end = the stub under the column (fill 85, x 161.0085-161.5085, '
    'y -107.4244 to -107.2744) with a frame at y -107.4244. Leaf A-DOOR x 161.2385-161.2785, y -109.3144 to -108.3144 (1.00 m) '
    'in the pocket, 0.06 m into the opening; slide arrow x 161.1285 (y -107.57 to -108.17, head south).',
    'Living area (west) to the master bedroom (east), at the north end of the TV wall, under the north-middle column.', 'high'))
a, b = X(166.2863, -112.8494, -111.7494)
O.append(op('L2-09', 'PL-10', 'door', 'pocket (cavity) sliding door, block DOOR_SLIDING_CAVITY_1_SOLID - D13, leaf 1.00 m', a, b, 0.15,
    'Partition x 166.2113-166.3613 (fill 1211) starts at y -111.7494 with the pocket slot x 166.2513-166.3213 up to y -110.3369; '
    'south end = the 0.05 m stub on the foyer wall (x 166.2113-166.3613, y -112.8994 to -112.8494). D13 block inserted at '
    '(166.286, -112.299); leaf in the pocket; slide arrow in the bedroom (x 166.16, head north); frames at both ends.',
    'Master bedroom (west) to the walk-in closet (east).', 'high'))
a, b = Y(-110.2744, 166.9977, 168.0977)
O.append(op('L2-10', 'PL-11', 'door', 'pocket (cavity) sliding door, block DOOR_SLIDING_CAVITY_1_SOLID - D13, leaf 1.00 m', a, b, 0.15,
    'Closet / bathroom wall y -110.3494 to -110.1994: fill 3BC3 (x 166.3613-166.9977) ends at x 166.9977, fill 471 starts at '
    'x 168.0977 with the pocket slot (y -110.3094 to -110.2394) to x 169.0613. Leaf 1.00 m in the pocket to the east; slide '
    'arrow in the bathroom (y -110.13, head east); frames at both ends.',
    'Walk-in closet (south) to the master bathroom (north).', 'high'))
a, b = X(170.0085, -114.0994, -112.9994)
O.append(op('L2-11', 'PL-14', 'door', 'pocket (cavity) sliding door, block DOOR_SLIDING_CAVITY_1_SOLID - D13, leaf 1.00 m', a, b, 0.20,
    'Bedroom-2 west partition x 169.9085-170.1085 (fill 3FD8) starts at y -112.9994 with the pocket slot x 169.9735-170.0435 '
    'up to y -111.7869; south end = the two stubs on the corridor wall (fill 47D, x 169.9335-170.0835, y -114.4744 to '
    '-114.0994). Leaf in the pocket to the north; slide arrow in the foyer (x 169.88, head north); frames at both ends.',
    'Foyer (west; its east end) to the lobby of bedroom 2 (east).', 'high'))
# ------------------------------------------------------------------ the suite: doorless opening
a, b = Y(-112.8994, 159.0085, 161.0085)
O.append(op('L2-12', 'PL-05', 'passage', 'doorless opening with a head (dashed A-DETL rectangle over the gap)', a, b, 0.20,
    'West end = the east face of the powder room\'s east wall and of its north wall\'s corner loop (fill 1219, x 158.9085-159.0085, '
    'up to y -112.7994); east end = the west end of the foyer\'s north wall (fill 1206, x 161.0085, y -112.9994 to -112.8994) and '
    'of its stub (y -112.8994 to -112.7994). A dashed closed rectangle on A-DETL, x 159.0085-161.0085, y -112.9994 to -112.7994, '
    'covers exactly the gap. No leaf, frame, arc or glass.',
    'Foyer (south, its west end) to the living area (north). Line = the centre of the 0.20 m band the head covers (spec.json '
    'M7): the powder room\'s north wall (y -112.8994 to -112.7994) and the foyer\'s north wall (y -112.9994 to -112.8994) meet '
    'here with a 0.10 m step.', 'high'))
# ------------------------------------------------------------------ the suite: bathroom entrance of bedroom 2
a, b = X(171.3498, -113.4594, -112.5607)
O.append(op('L2-13', 'PL-16', 'door', 'surface sliding door (read so): a 1.00 x 0.03 m panel on I-DIMS drawn half open along the face of the wardrobe niche', a, b, 0.29,
    'Two thin walls x 171.2060-171.3060 and 171.3935-171.4935 (fill 47D, an 87 mm cavity between them) end square at '
    'y -113.4594; the north side is the south face of the niche\'s U-shaped wall (fill 49C, x 171.3935-172.1935, y -112.5607). '
    'In the gap only the I-DIMS rectangle x 171.3360-171.3660, y -113.0607 to -112.0607 (1.00 x 0.03 m, leaf-sized) on the '
    'line of the double wall, covering the gap\'s north 0.50 m and running 0.50 m on in front of the niche. Drawn with it '
    '(next handles): a short layer-0 centre line x 171.2918, y -112.83 to -112.29, and three small hidden lines on A-ANNO-DIMS. '
    'No swing, frame or slide arrow.',
    'Lobby of bedroom 2 (west) to its bathroom (east); the bathroom\'s only way in. Scored whatever its leaf (spec.json S3). '
    'I read the panel as a leaf of a surface-mounted sliding door drawn half open, sliding north along the niche: it is '
    'leaf-sized, 0.10 m longer than the gap (the usual overlap of such a door) and on the opening\'s line. If the panel is '
    'not a leaf this is a passage with the same ends. Line = middle of the double wall (171.206 to 171.494).', 'medium'))
# ------------------------------------------------------------------ the corridor, outside the suite
a, b = Y(-114.5244, 164.7335, 166.5335)
O.append(op('L2-14', 'PL-19', 'door', 'double hinged service door, block SERVICE_SWING_DOUBLE - D22 1800X2100MM, two leaves 0.865 m', a, b, 0.10,
    'Riser R1 box walls: fill 86 x 164.6335-164.7335 (with fill 82 to x 164.7335 on the corridor line) ends at x 164.7335; '
    'fill 86 x 166.5335-166.6335 (y -114.5744 to -114.1244) starts at x 166.5335. Hinges x 164.768 and 166.498, leaves drawn '
    'open 35 deg south into the corridor, dashed arcs r 0.865; three A-DOOR-FRAM lines across the whole opening.',
    'Corridor (south) to riser R1 (0.35 m deep, north). Outside the suite; scored (spec.json S2).', 'high'))
a, b = Y(-116.6244, 165.6835, 166.5335)
O.append(op('L2-15', 'PL-20', 'door', 'single hinged service door, block SERVICE_DOOR_SWING_1_SOLID - 850X2400MM_D06, leaf 0.78 m', a, b, 0.10,
    'Corridor south wall y -116.6744 to -116.5744: fill x 165.5835-165.6835 ends at x 165.6835; fill x 166.5335-168.4835 starts '
    'at x 166.5335. Hinge x 166.498, leaf open 35 deg north into the corridor, dashed arc r 0.78; three frame lines across.',
    'Corridor (north) to riser R2 (south). Outside the suite; scored (S2).', 'high'))
a, b = Y(-116.9244, 168.6735, 169.6735)
O.append(op('L2-16', 'PL-21', 'door', 'single hinged unit door, block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM (leaf and swing cut by the crop)', a, b, 0.10,
    'Alcove back wall y -116.9744 to -116.8744: fill x 168.5835-168.6735 ends at x 168.6735, fill x 169.6735-169.7585 starts at '
    'x 169.6735 (the south-east column beyond). Hinge x 169.638, swing r 0.93 pointing south, cut at y -117.775; the wall\'s two '
    'A-WALL face lines run on across the gap (no fill).',
    'Corridor alcove (north) to a neighbouring unit (south, outside the drawing). The gap is whole in the drawing; scored (S2).', 'high'))
a, b = Y(-116.9244, 170.3435, 171.3435)
O.append(op('L2-17', 'PL-22', 'door', 'single hinged unit door, block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM, rotated 180 (leaf and swing cut by the crop)', a, b, 0.10,
    'Alcove back wall: fill x 170.2585-170.3435 ends at x 170.3435, fill x 171.3435-171.4335 starts at x 171.3435. Hinge '
    'x 170.378, swing r 0.93 pointing south, cut by the crop; face lines across.',
    'Corridor alcove (north) to the other neighbouring unit (south). Scored (S2).', 'high'))
# ------------------------------------------------------------------ optional: glass-screen doors
a, b = X(168.3537, -109.4994, -108.7994)
O.append(op('L2-18', 'PL-12', 'door', 'glass swing door 0.70 m in a layer-0 glass screen (IN_SHOWER DOOR1 - Shower door_700X2160MM), WC compartment', a, b, 0.10,
    'Screen x 168.3037-168.4037 (layer-0 outline) with a 12 mm pane (x 168.3477 / 168.3597), running on unbroken from y -110.1994 '
    'to -108.7994. Glass leaf hinged at (168.3597, -109.4994), drawn open 30 deg west to (168.0097, -108.8932); dashed swing '
    'A-DOOR-HDLN r 0.70 ending at (168.3597, -108.7994) = the south face of the A-WALL divider (y -108.7994 to -108.6994). '
    'Dashed pull handle on A-GENM-HDLN, no frame.',
    'Master bathroom (west) to its WC compartment (x 168.40-169.70, y -110.20 to -108.80; WC only). Measured by the leaf '
    '(spec.json M3). Optional (O1): a door of a glass enclosure inside the bathroom.', 'high', optional=True, host='glass'))
a, b = X(168.3537, -108.6994, -107.9994)
O.append(op('L2-19', 'PL-13', 'door', 'glass swing door 0.70 m in a layer-0 glass screen (IN_SHOWER DOOR1 - Shower door_700X2160MM), shower', a, b, 0.10,
    'Same screen, lines from y -108.6994 to -107.3434 unbroken. Glass leaf hinged at (168.3597, -107.9994), open 30 deg to '
    '(168.0097, -108.6057); dashed swing r 0.70 ending at (168.3597, -108.6994) = the north face of the divider.',
    'Master bathroom (west) to the shower (x 168.40-169.70, y -108.70 to -107.40). Optional (O1).', 'high', optional=True, host='glass'))
a, b = Y(-113.5094, 171.4935, 172.1935)
O.append(op('L2-20', 'PL-17', 'door', 'glass shower door 0.625 m leaf, layer-0 block XREF_PLAN_AR$0$D1-700-45-02, drawn open 45 deg', a, b, 0.10,
    'Block inserted at (171.5685, -113.5094) rot -45 on layer 0: leaf and hinge pieces at the face of the thin wall '
    'x 171.3935-171.4935; arc r 0.625 centred on the hinge from (172.1935, -113.5094) to (172.0104, -113.0675). The fixed '
    'glass (I-GLAZ-FULL, 10 mm, bent) starts at x 172.1935 on the same line and runs east and south along the tray. Gap = wall '
    'face to fixed glass, 0.70 m.',
    'Bathroom of bedroom 2 (north) to its shower (south-west corner, x 171.49-172.45, y -114.46 to -113.51). Optional (O1).',
    'high', optional=True, host='glass'))
# ------------------------------------------------------------------ optional: cupboard door
a, b = Y(-114.4744, 159.0085, 161.0085)
O.append(op('L2-21', 'PL-04', 'door', 'folding door 2.00 m: two bi-fold pairs of 0.50 m panels (layer 0), meeting in the middle', a, b, 0.10,
    'Between the east face of the powder room\'s east wall (fill 1219, x 159.0085) and the west face of the BOH end wall (fill '
    '1218, x 161.0085); the line is the cupboard\'s front, in line with the north face of the corridor wall (y -114.4744). Four '
    'layer-0 panels 0.50 x 0.02 m, pivots on y -114.4744 at x 159.0085 and 161.0085, folds at x 159.5085 and 160.5085, the two '
    'pairs meeting at x 160.0085; fold arcs and a dashed centre line x 160.0085 on E-LITE-EQPM. Behind: the cupboard outline '
    '(layer 0, y -114.8744 to -114.4744) and the back wall (fill 1218, y -114.9744 to -114.8744): 0.40 m deep. No frame.',
    'Foyer (north) to its built-in cupboard (south). Optional (spec.json O5): it closes a 0.40 m deep cupboard, not a room. '
    'Listed as one 2.0 m opening (one wall gap) although it is two bi-fold pairs of 1.0 m.', 'medium', optional=True))
# ------------------------------------------------------------------ optional: doors cut by the crop
a, b = Y(-114.5244, 173.4835, 175.2835)
O.append(op('L2-22', 'PL-24', 'door', 'double hinged service door, block SERVICE_SWING_DOUBLE - D22 1800X2100MM (second leaf outside the crop)', a, b, 0.10,
    'Fill 47C turns north at x 173.4835 (riser R4\'s west wall x 173.3835-173.4835); east of it the corridor line is open to the '
    'crop x 174.5754. First leaf hinged at x 173.518, open 35 deg into the corridor, arc r 0.865; the second hinge (x 175.248) '
    'is outside the drawing; frame lines across to the crop. b = a + 1.80 (the block\'s nominal width, spec.json M4); only '
    '1.092 m is drawn.',
    'Corridor (south) to riser R4 (north). Optional (O2): its second jamb is not in the drawing.', 'medium', optional=True))
a, b = Y(-116.6244, 173.4835, 175.2835)
O.append(op('L2-23', 'PL-23', 'door', 'double hinged service door, block SERVICE_SWING_DOUBLE - D22 1800X2100MM (second leaf outside the crop)', a, b, 0.10,
    'Corridor south wall fill (x 171.5335-173.4835, y -116.6744 to -116.5744) ends at x 173.4835 and turns south (riser R3\'s '
    'west wall); open to the crop. First leaf hinged at x 173.518, open 35 deg north into the corridor, arc r 0.865; part of '
    'the second leaf\'s arc reaches into the drawing. b nominal (M4).',
    'Corridor (north) to riser R3 (south). Optional (O2).', 'medium', optional=True))
# ------------------------------------------------------------------ optional: open side
a, b = Y(-111.0094, 170.1085, 171.3435)
O.append(op('L2-24', 'PL-18', 'passage', 'open side of the lobby of bedroom 2 into bedroom 2 (no wall, nothing drawn)', a, b, 0.10,
    'The bathroom\'s north wall (fill 49C, y -111.0594 to -110.9594) ends at x 171.3435; west of it nothing until the face of '
    'the bedroom-2 west partition (fill 3FD8, x 170.1085). No head, threshold, leaf or glass across.',
    'The lobby (x 170.11-171.21) opens along its whole north side into bedroom 2. Optional (O3): a wall end facing a cross '
    'wall. It could also be read as no opening (one space).', 'low', optional=True))

# ------------------------------------------------------------------ optional: curtain-wall facets (facets.py)
FACETS = [  # (place, bay, k, room, a, b, ends)
    ('PL-25', 'W', 1, 'dining area', (152.2938, -114.8891), (151.1231, -113.7184), 'box/box'),
    ('PL-26', 'W', 2, 'dining area', (151.1085, -113.6830), (151.1085, -110.1659), 'wedge/wedge'),
    ('PL-27', 'W', 3, 'dining area', (151.1231, -110.1305), (152.2938, -108.9598), 'box/box'),
]
for k, room in enumerate(['working area', 'living area', 'master bedroom', 'master bathroom', 'bedroom 2'], 1):
    d = 4.375 * (k - 1)
    n = 28 + 3 * (k - 1)
    FACETS += [
        (f'PL-{n}', f'N{k}', 1, room, (153.3443 + d, -106.2874), (153.5531 + d, -105.5077), 'box/box'),
        (f'PL-{n + 1}', f'N{k}', 2, room, (153.5764 + d, -105.4774), (154.8037 + d, -104.7687), 'wedge/wedge'),
        (f'PL-{n + 2}', f'N{k}', 3, room, (154.8416 + d, -104.7637), (155.6212 + d, -104.9725), 'box/box'),
    ]
for i, (place, bay, k, room, a, b, ends) in enumerate(FACETS, 1):
    L = math.dist(a, b)
    pane = L - (0.10 if ends == 'box/box' else 0.0)
    what = ('its two 50 x 100 mullion boxes included' if ends == 'box/box' else 'between the corner wedges, no mullion box')
    O.append(op(f'L2-W{i:02d}', place, 'window', f'fixed curtain-wall glazing, facet {k} of 3 of bay {bay} ({L:.3f} m, {what})',
        a, b, 0.10,
        f'A-GLAZ-CURT pane {pane:.3f} m (two lines 10 mm apart; a/b on their centre line) with A-GLAZ-CWMG mullion lines 0.10 m '
        f'apart along it; each end lies on an A-WALL fill (corner wedge of block Walls 13, facade wall piece or angled solid '
        f'wall), checked by facets.py' + (', after the 0.05 m mullion box.' if ends == 'box/box' else '.'),
        f'Bay {bay} of the {room}. Optional (O4): fixed curtain-wall glass; no window family or window layer in the drawing.',
        'medium', optional=True))

glass_walls = [
    dict(a=[168.3537, -110.1994], b=[168.3537, -107.3494],
         notes='Master bathroom glass screen on layer 0: 0.10 m outline x 168.3037-168.4037 with a 12 mm pane (x 168.3477 / '
               '168.3597), from the closet wall (y -110.1994) to the shower\'s north side; its lines run on through the glass '
               'doors L2-18 (PL-12) and L2-19 (PL-13).'),
    dict(a=[168.3537, -107.3494], b=[169.9037, -107.3494],
         notes='North side of the master shower: the same layer-0 screen turned east (y -107.3994 to -107.2994), no door.'),
    dict(a=[172.1935, -113.5094], b=[172.4435, -114.4594],
         notes='Fixed shower glass of bedroom 2\'s bathroom (XREF I-GLAZ-FULL, 10 mm, bent: east along y -113.51, then '
               'diagonal, then south along x 172.44 to the wall); the glass door L2-20 (PL-17) closes the rest.'),
    dict(a=[152.2938, -114.8891], b=[152.2938, -108.9598],
         notes='West bay W of the dining area: curtain wall of three facets (1.656 / 3.517 / 1.656 m), also listed facet by '
               'facet as optional windows L2-W01..W03; a/b are the first and last facet ends.'),
    dict(a=[153.3443, -106.2874], b=[173.1212, -104.9725],
         notes='Five north bays N1-N5 (facets 0.807 / 1.417 / 0.807 m at 75 / 30 / -15 deg, repeated every 4.375 m), each listed '
               'facet by facet as optional windows L2-W04..W18; a/b are only the first and last facet ends of the run.'),
]

uncertain = [
    dict(where=[171.3498, -113.01], what='L2-13 (PL-16): door or passage. The only thing that may be a leaf is a 1.00 x 0.03 m '
         'panel on I-DIMS (with a short centre line and three hidden lines drawn next to it), no swing, frame or arrow. Read as '
         'a surface sliding door drawn half open; scored either way (S3); ends and width are the same in both readings.'),
    dict(where=[160.0085, -114.4744], what='L2-21 (PL-04): the 2.0 m folding door of a 0.40 m deep cupboard built of walls; '
         'optional by O5. If cupboard doors count as room doors it is scored (one more); if as casework it drops.'),
    dict(where=[157.3085, -116.18], what='L2-01 (PL-01): 0.775 m between the fills (M2); the frames\' outer edges are 0.800 '
         'apart. Both are inside the scorer\'s width tolerance.'),
    dict(where=[170.726, -111.0094], what='L2-24 (PL-18): open side of the lobby into bedroom 2, optional; could be read as '
         'no opening at all.'),
    dict(where=[174.383, -115.57], what='L2-22 / L2-23 (PL-24 / PL-23): b is nominal (a + 1.80, M4); only 1.092 m is drawn '
         'before the crop (b would be x 174.5754).'),
    dict(where=[168.3537, -109.15], what='L2-18 (PL-12): the WC compartment door is listed optional with the shower doors '
         '(O1). If glass-screen doors are scored whatever the room, L2-18, L2-19 and L2-20 become scored (3 more).'),
    dict(where=[160.0, -112.8994], what='L2-12 (PL-05): its line is the centre of the 0.20 m band the head covers (M7); the '
         'centre lines of the two 0.10 m walls that meet there are y -112.8494 and -112.9494, 0.05 m either side.'),
    dict(where=[162.0, -105.1], what='Curtain-wall bays: listed per straight facet as optional windows (O4). Other readings: '
         'one window per bay, or glass wall only (the tower key). None is scored either way.'),
]

rejected = [
    dict(id='R-01', place='X-1', where=[169.9585, -116.5744], reason='The two 1.175 m mouths of the corridor alcove '
         '(x 168.5835-169.7585 and 170.2585-171.4335 on y -116.5744): a 0.30 m recess in front of the unit doors L2-16 / L2-17 '
         'with the column between; nothing drawn across. The openings are the doors at the back (N1).'),
    dict(id='R-02', place='X-2', where=[163.7835, -116.6744], reason='Fire-hose cabinet FHC 02 (M-EQPM) in a 0.80 m niche of '
         'the corridor\'s 0.20 m south wall, x 163.3835-164.1835; the shaft behind it is closed (N2).'),
    dict(id='R-03', place='X-3', where=[171.3935, -111.7607], reason='Wardrobe niche of the lobby of bedroom 2, front x 171.394, '
         'y -112.46 to -111.06: dashed cabinet doors on layer 0 (two arcs r 0.446, 15.5 deg), hanging lines, a safe (N3).'),
    dict(id='R-04', place='X-4', where=[168.161, -111.62], reason='Dashed A-DETL line across the walk-in closet at x 168.161: '
         'an overhead line between the wardrobe rows, no wall (N4).'),
    dict(id='R-05', place='X-5', where=[160.0085, -115.27], reason='BOH recess x 159.0085-161.0085, y -115.5744 to -114.9744 '
         'behind the foyer cupboard, closed by a layer-0 counter line (N3).'),
    dict(id='R-06', place='X-6', where=[163.0, -117.68], reason='South crop: stair treads, the glass stub and two 200 x 100 '
         'mullions at x 161.0-161.2, the void between x 164.383 and 165.383: outside the suite, cut by the crop (N5).'),
    dict(id='R-07', place='X-7', where=[174.5754, -115.57], reason='East crop: the corridor runs on out of the drawing; only '
         'the doors L2-22 / L2-23 are listed there (N5).'),
    dict(id='R-08', place=None, where=[171.35, -113.97], reason='The 87 mm cavity between the two thin walls x 171.3060-171.3935, '
         'y -114.4744 to -113.4594: part of one double wall, not a gap (N6).'),
    dict(id='R-09', place=None, where=[157.3585, -106.3869], reason='Break x 157.2835-157.4335 in the 25 mm A-WALL lining of '
         'the north facade between bays N1 and N2 (y -106.3994 to -106.3744): the facade wall fill x 156.9335-157.6710, '
         'y -106.3744 to -106.2744 runs on unbroken. Seen in tile B3.'),
    dict(id='R-10', place=None, where=[174.2935, -113.2085], reason='10 mm break in the inner A-WALL lining line x 174.2935 '
         '(y -113.2135 to -113.2035) of the east wall of bedroom 2\'s bathroom, at a basin tap: the wall fill x 174.3085-174.4585 '
         'is continuous. Seen in tiles F1 / F2.'),
    dict(id='R-11', place=None, where=[157.3085, -114.034], reason='A layer-0 arrow x 156.67-158.01 at y -114.034 drawn across '
         'the bar / powder room partition: it points from the off-room name POWDER ROOM to the room; the wall fill is '
         'continuous there (PL-02 is 0.23 m further north).'),
    dict(id='R-12', place=None, where=[169.8037, -108.75], reason='Closed layer-0 box x 169.7037-169.9037, y -110.1994 to '
         '-107.2994 behind the WC and the shower of the master bathroom (a duct or ledge), against the bedroom-2 partition: '
         'no gap in any wall.'),
    dict(id='R-13', place=None, where=[158.5, -109.5], reason='Open plan of the bar, dining, working and living area, the '
         'mouths of the six bays into their rooms, the dashed bulkhead lines in the bays, the foyer\'s narrowing at riser R1 '
         '(N4); swing-sized arcs on A-GENM, I-FURN and P-SANR-FIXT (bed throws, a bath): furniture, not doors.'),
]

method = ('Labeller 2, pictures first, working alone (no other labeller\'s file, no detector output, no detector run, nothing '
          'in blind_run_pres3/output_first_mapping/ opened). 1) Read description.md, spec.json, drawing.json and '
          'pictures/INDEX.md, then looked at overview_all.png, overview_structure.png, all 18 tiles A1-F3 room by room and '
          'wall by wall, the five busy-area close-ups, and the place close-ups that needed it (PL-01, PL-03, PL-16, bays N1 and '
          'W); wrote down every leaf, swing, slide arrow, folding panel, glass door, head, open wall end and every place '
          'where a wall fill looked broken. 2) Confirmed each one in the geometry: work_labeller2/loops.py prints every vertex '
          'of the A-WALL / S-COLS fill loops in a box, ../scripts/q.py lists every cache item in a box; a and b are the faces '
          'of the fill ends on the wall\'s centre line, frames inside the opening (spec.json M1, M2); glass-screen doors by '
          'their leaf (M3); crop-cut doors nominal (M4); facets by work_labeller2/facets.py (M5); the open side by M6; the '
          'head opening by M7. 3) Three places the pictures showed and the description does not list were checked and set '
          'aside (R-09 facade lining break, R-10 east-wall lining break, R-12 duct box); the layer-0 arrow (R-11) too. '
          'Then work_labeller2/mark.py drew every listed entry on the plan (marks_*.png) to check nothing is left unmarked. '
          'Floor tag pres3. Kinds and the scored / optional split follow spec.json, place by place.')

files = [str(HERE / f) for f in ('loops.py', 'facets.py', 'make_list.py', 'mark.py', 'marks_overview.png',
                                 'marks_west.png', 'marks_east.png')]

doc = dict(openings=O, glassWalls=glass_walls, uncertain=uncertain, rejected=rejected, method=method, files=files)
OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False), encoding='utf-8')
cnt = {}
for o in O:
    key = (o['kind'], 'optional' if o.get('optional') else 'scored')
    cnt[key] = cnt.get(key, 0) + 1
print(len(O), 'entries ->', OUT)
for k in sorted(cnt): print(' ', k, cnt[k])
for o in O:
    print(f"{o['id']:7} {o['place']:6} {o['kind']:8} {'opt' if o.get('optional') else 'SCORED':6} w {o['width']:.4f}  "
          f"a {o['a']} b {o['b']}")
