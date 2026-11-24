"""Labeller 1 (pres3): the list of openings, written from the geometry read with fills.py, endscan.py, arcs.py,
doorlines.py, bays.py and the cache queries of ../../scripts/q.py. Run it to write ../labeller1.json.

  python -B make_list.py
"""
import json, math
from pathlib import Path

HERE = Path(__file__).resolve().parent
F = 'pres3'


def op(id_, kind, subtype, a, b, thick, host, evidence, conf, notes, optional=False, width=None):
    w = width if width is not None else math.hypot(b[0] - a[0], b[1] - a[1])
    d = {'id': id_, 'floor': F, 'kind': kind, 'subtype': subtype, 'a': [round(a[0], 4), round(a[1], 4)],
         'b': [round(b[0], 4), round(b[1], 4)], 'width': round(w, 4), 'wallThickness': thick, 'host': host,
         'evidence': evidence, 'confidence': conf}
    if optional:
        d['optional'] = True
    d['notes'] = notes
    return d


O = []
# ---------------------------------------------------------------- scored: the suite
O.append(op('L1-01', 'door', 'hinged single door, block DOOR_SWING_1_SOLID - 800, leaf 0.70 m',
            (157.3085, -116.5744), (157.3085, -115.7994), 0.10, 'wall',
            "Partition x 157.2585-157.3585 (A-WALL fill 121F): the piece y -116.7744..-116.5744 ends at y -116.5744, the piece "
            "y -115.7994..-113.7994 starts at y -115.7994. Door block at (157.3085,-116.1744) rot -90: hinge (157.3385,-116.5244) "
            "at the south jamb, leaf A-DOOR 0.70 x 0.04 (y -116.5244 / -116.4844, x 157.3385-158.0385) open 90 degrees east into "
            "the BOH, dashed arc r 0.70 to (157.3324,-115.8245); frames A-DOOR-FRAM y -116.5744..-116.5244 and -115.8244..-115.7744 "
            "(the north frame reaches 0.025 m into the fill). Nothing else across.",
            'high', "Place PL-01. Bar <-> BOH. Width between the fills 0.775 (spec M2); the frames' outer edges are 0.800 apart, "
                    "clear between the frames 0.70."))
O.append(op('L1-02', 'door', 'hinged single door, block DOOR_SWING_1_SOLID - 800 (mirrored), leaf 0.70 m',
            (157.3085, -113.7994), (157.3085, -112.9994), 0.10, 'wall',
            "Same partition: fill 121F ends at y -113.7994, fill 1219 starts at y -112.9994. Block at (157.3085,-113.3994) rot 90, "
            "mirrored: hinge (157.3385,-113.0494) at the north jamb, leaf 0.70 x 0.04 (y -113.0894 / -113.0494) open 90 degrees "
            "east into the powder room, dashed arc r 0.70 to (157.3324,-113.7494); frames y -113.7994..-113.7494 and "
            "-113.0494..-112.9994. Nothing else across.",
            'high', "Place PL-02. Bar / dining area <-> powder room (the room with the basin and WC, x 157.36-158.91; its name "
                    "text stands off it in the dining area). Clear between the frames 0.70."))
O.append(op('L1-03', 'door', 'hinged single door, block DOOR_SWING_1_SOLID - 800 (mirrored), leaf 0.70 m',
            (161.0585, -116.5744), (161.0585, -115.7744), 0.10, 'wall',
            "BOH end wall x 161.0085-161.1085 (A-WALL 1218) starts at y -115.7744; the south end is the north face (y -116.5744) of "
            "the column S-COLS x 161.0085-161.5085. Block at (161.0585,-116.1744) rot -90, mirrored: hinge (161.0285,-116.5244) at "
            "the south jamb, leaf 0.70 x 0.04 (x 160.3285-161.0285) open 90 degrees west into the BOH, dashed arc r 0.70; frames "
            "y -116.5744..-116.5244 and -115.8244..-115.7744. Nothing else across.",
            'high', "Place PL-03. BOH <-> corridor: the suite's service door (scored, spec S1). Clear between the frames 0.70."))
O.append(op('L1-04', 'passage', 'doorless opening under a head (dashed A-DETL rectangle), no leaf',
            (159.0085, -112.8994), (161.0085, -112.8994), 0.20, 'wall',
            "West end: the powder room's north-east corner (A-WALL 1219: north wall y -112.8994..-112.7994, east wall x "
            "158.9085-159.0085, face x 159.0085). East end: the foyer's north wall (A-WALL 1206, y -112.9994..-112.8994) and its "
            "stub (x 161.0085-161.1835, y -112.8994..-112.7994) end at x 161.0085. A closed dashed rectangle on A-DETL, x "
            "159.009-161.009, y -112.999..-112.799, covers the gap (a head over both wall bands). No leaf, swing, frame, track or "
            "threshold.",
            'high', "Place PL-05. Foyer (its west end) <-> living area. The two walls either side are 0.10 m bands offset by 0.10 m; "
                    "the line is the middle of the 0.20 m band the head covers (spec M7)."))
O.append(op('L1-05', 'door', 'pocket sliding door, drawn exploded (no block), leaf 1.20 m, in the 0.5 m TV wall',
            (161.2585, -112.7994), (161.2585, -111.7994), 0.50, 'wall',
            "TV wall x 161.0085-161.5085 (A-WALL 1205) ends at y -111.7994 with a 70 mm pocket slot (x 161.2235-161.2935) running "
            "north to y -110.3369; the two stubs of A-WALL 1206 on the foyer wall (x 161.0085-161.1835 and 161.3335-161.5085) end "
            "at y -112.7994. Leaf A-DOOR two lines x 161.2385 / 161.2785, 1.20 m (y -111.8594..-110.6594), in the pocket and 0.06 m "
            "into the opening; slide arrow A-DOOR (0.60 m shaft, 0.14 m heads) at x 161.1285, y -112.5994 -> -111.9994, pointing "
            "north into the pocket, inside the wall's thickness; frame lines A-DOOR-FRAM at both ends (y -112.8494..-112.7994 "
            "between the stubs, y -111.7994..-111.7494 at the pocket's mouth). Nothing else across.",
            'high', "Place PL-06. Living area <-> master bedroom, at the south end of the free-standing TV wall. The frames sit "
                    "inside the wall's thickness, so the clear width is also 1.00."))
O.append(op('L1-06', 'door', 'hinged single door, drawn exploded (no block), leaf 0.865 m',
            (161.6240, -112.9494), (162.5590, -112.9494), 0.10, 'wall',
            "Foyer north wall y -112.9994..-112.8994 (A-WALL 1206): the piece x 161.2585-161.6240 ends at x 161.6240, the piece "
            "from x 162.5590 runs east to 169.9085. Hinge (161.6590,-112.8994) at the west jamb; leaf A-DOOR 0.865 x 0.04 (x "
            "161.659 / 161.699, y -112.8994..-112.0344) open 90 degrees north into the master bedroom; dashed arc r 0.865 to "
            "(162.524,-112.907); rebated frames A-DOOR-FRAM x 161.624-161.674 and 162.509-162.559. The layer-0 outline of the wall "
            "runs on across the gap (spec N7).",
            'high', "Place PL-07. Foyer <-> master bedroom. Clear between the frames 0.835."))
O.append(op('L1-07', 'door', 'pocket sliding door, drawn exploded (no block), leaf 1.00 m, in the 0.5 m TV wall',
            (161.2585, -108.3744), (161.2585, -107.4244), 0.50, 'wall',
            "TV wall A-WALL 1205 ends at y -108.3744 with its north pocket slot (x 161.2235-161.2935) running south to y -109.6369; "
            "the north end is the stub under the column (A-WALL 85, x 161.0085-161.5085, y -107.4244..-107.2744), face y -107.4244. "
            "Leaf A-DOOR x 161.2385 / 161.2785, 1.00 m (y -109.3144..-108.3144), 0.06 m into the opening; slide arrow x 161.1285, "
            "y -107.5744 -> -108.1744, pointing south into the pocket; frames at both ends (y -108.4244..-108.3744 and "
            "-107.4244..-107.3744). Nothing else across.",
            'high', "Place PL-08. Living area <-> master bedroom, at the north end of the TV wall."))
O.append(op('L1-08', 'door', 'double hinged door, block DOOR_SWING_DOUBLE_TYPE 2 - L16_D07, two leaves 0.865 m',
            (162.7335, -114.5244), (164.5335, -114.5244), 0.10, 'wall',
            "Corridor north wall y -114.5744..-114.4744: A-WALL 1204 ends at x 162.7335, A-WALL 82 starts at x 164.5335. Block at "
            "(163.6335,-114.5244): hinges (162.7685,-114.4744) and (164.4985,-114.4744), two leaves 0.865 x 0.04 open 90 degrees "
            "north into the foyer, two dashed arcs r 0.865 meeting at x 163.6335; rebated frames at both jambs. A threshold line on "
            "A-FLOR runs across (spec N7).",
            'high', "Place PL-09. Corridor <-> foyer: the suite's entrance. Clear between the frames 1.70."))
O.append(op('L1-09', 'door', 'pocket sliding door, block DOOR_SLIDING_CAVITY_1_SOLID - D13, leaf 1.00 m',
            (166.2863, -112.8494), (166.2863, -111.7494), 0.15, 'wall',
            "Partition x 166.2113-166.3613 (A-WALL 1211) ends at y -111.7494, split round a 70 mm pocket slot (x 166.2513-166.3213) "
            "that runs north to y -110.3369; the south end is the 0.05 m stub on the foyer wall (A-WALL 1206, y "
            "-112.8994..-112.8494). Block D13 at (166.2863,-112.2994) on A-DOOR-FRAM: leaf 1.00 m (x 166.2663 / 166.3063, y "
            "-111.8594..-110.8594) in the pocket; slide arrow x 166.1563, y -112.5994 -> -111.9994 (north) in the master bedroom; "
            "frames y -112.8494..-112.7994 and -111.7994..-111.7494. Nothing across.",
            'high', "Place PL-10. Master bedroom <-> walk-in closet. Clear between the frames 1.00 (= the leaf)."))
O.append(op('L1-10', 'door', 'pocket sliding door, block DOOR_SLIDING_CAVITY_1_SOLID - D13, leaf 1.00 m',
            (166.9977, -110.2744), (168.0977, -110.2744), 0.15, 'wall',
            "Wall y -110.3494..-110.1994: A-WALL 3BC3 ends at x 166.9977, A-WALL 471 starts at x 168.0977 with the pocket slot "
            "(y -110.3094..-110.2394) running east to x 169.0613. Block D13 at (167.5477,-110.2744): leaf 1.00 m (y -110.2944 / "
            "-110.2544, x 167.9877-168.9877) in the pocket; slide arrow y -110.1444, x 167.2477 -> 167.8477 (east) in the "
            "bathroom; frames x 166.9977-167.0477 and 168.0477-168.0977. Nothing across.",
            'high', "Place PL-11. Walk-in closet <-> master bathroom. Clear 1.00."))
O.append(op('L1-11', 'door', 'pocket sliding door, block DOOR_SLIDING_CAVITY_1_SOLID - D13, leaf 1.00 m',
            (170.0085, -114.0994), (170.0085, -112.9994), 0.20, 'wall',
            "Partition x 169.9085-170.1085 (A-WALL 3FD8) ends at y -112.9994, split round the pocket slot x 169.9735-170.0435 "
            "(running north to y -111.7869); the south end is the 0.15 m stub x 169.9335-170.0835 (A-WALL 47D) standing on the "
            "corridor wall, face y -114.0994. Block D13 at (170.0085,-113.5494): leaf 1.00 m (x 169.9885 / 170.0285, y "
            "-113.1094..-112.1094) in the pocket; slide arrow x 169.8785, y -113.8494 -> -113.2494 (north) in the foyer; frames "
            "y -114.0994..-114.0494 and -113.0494..-112.9994. Nothing across.",
            'high', "Place PL-14. Foyer (east end) <-> lobby of bedroom 2. Clear 1.00."))
O.append(op('L1-12', 'door', 'hinged single door, drawn exploded (no block), leaf 0.865 m',
            (170.1710, -114.5244), (171.1060, -114.5244), 0.10, 'wall',
            "Corridor north wall y -114.5744..-114.4744: A-WALL 399C ends at x 170.1710, A-WALL 399A starts at x 171.1060. Hinge "
            "(171.0710,-114.4744) at the east jamb; leaf A-DOOR 0.865 x 0.04 (x 171.031 / 171.071, y -114.4744..-113.6094) open "
            "90 degrees north into the lobby; dashed arc r 0.865 to (170.206,-114.482); rebated frames x 170.171-170.221 and "
            "171.056-171.106. The layer-0 outline of the wall runs on across the gap (spec N7).",
            'high', "Place PL-15. Corridor <-> lobby of bedroom 2: the suite's second door from the corridor. Clear 0.835."))
O.append(op('L1-13', 'door', 'sliding door (pocket or surface), leaf 1.00 x 0.03 m drawn half open on layer I-DIMS; no swing, frame or arrow',
            (171.3498, -113.4594), (171.3498, -112.5607), 0.288, 'wall',
            "Double wall between the lobby and the bathroom: two thin A-WALL walls (47D) x 171.2060-171.3060 and 171.3935-171.4935 "
            "with an 87 mm cavity between them, both ending square at y -113.4594 (1.015 m north of the corridor wall); the north "
            "side of the gap is the south face (y -112.5607) of the wardrobe niche's U-shaped A-WALL (49C), from x 171.3935 east. "
            "In the gap stands a closed I-DIMS rectangle 1.00 x 0.03 m (x 171.336-171.366, y -113.0607..-112.0607), on the "
            "cavity's line: it covers the gap's north 0.50 m and runs 0.50 m on in front of the niche. Read as a sliding leaf "
            "drawn half open: it is 1.00 m long like every other sliding leaf of the drawing, and the 1.015 m cavity behind the "
            "south jamb is the size of a pocket for it. Nothing else is drawn in the gap (a short layer-0 CENTER2 line at x "
            "171.292, y -112.83..-112.29, and three hidden A-ANNO-DIMS lines next to it lie in the lobby, west of the gap).",
            'medium', "Place PL-16. Lobby of bedroom 2 <-> its bathroom; the bathroom's only way in, scored whatever its leaf "
                      "(spec S3). The opening and its ends are certain; the kind is not: if the panel is not a leaf it is a "
                      "passage of the same ends (the scorer does not fail the mix-up). Width 0.899 from the thin walls' ends to "
                      "the niche's south face."))
# ---------------------------------------------------------------- scored: corridor doors outside the suite (spec S2)
O.append(op('L1-14', 'door', 'double service door, block SERVICE_SWING_DOUBLE - D22 1800X2100MM, leaves 0.865 m drawn open 35 degrees',
            (164.7335, -114.5244), (166.5335, -114.5244), 0.10, 'wall',
            "Corridor north wall line y -114.5744..-114.4744: A-WALL 82 (x 164.5335-164.7335) ends at x 164.7335; the riser box's "
            "wall (x 166.5335-166.6335, inside the link block) starts at x 166.5335. Block D22 (V24) at (165.6335,-114.5244) rot "
            "180: hinges (164.7685,-114.5744) and (166.4985,-114.5744), two leaves 0.865 open 35 degrees south into the corridor, "
            "dashed arcs; three A-DOOR-FRAM lines across the whole opening (y -114.5744, -114.5344, -114.4744; spec N7). Riser R1 "
            "behind (x 164.73-166.53, y -114.47 to -114.12).",
            'high', "Place PL-19. Corridor <-> riser R1, outside the suite; scored (spec S2). Clear between the frames 1.70."))
O.append(op('L1-15', 'door', 'single service door, block SERVICE_DOOR_SWING_1_SOLID - 850X2400MM_D06, leaf 0.78 m drawn open 35 degrees',
            (165.6835, -116.6244), (166.5335, -116.6244), 0.10, 'wall',
            "Corridor south wall y -116.6744..-116.5744: the piece x 165.5835-165.6835 ends at x 165.6835; the riser's wall x "
            "166.5335-166.6335 starts at x 166.5335 (both in the link block). Block D06 at (166.1085,-116.6244): hinge "
            "(166.4985,-116.5744), leaf 0.78 open 35 degrees north into the corridor, dashed arc r 0.78; three frame lines across "
            "(y -116.6744, -116.6144, -116.5744). Riser R2 behind (x 165.68-166.53, y -117.02 to -116.67).",
            'high', "Place PL-20. Corridor <-> riser R2, outside the suite; scored (spec S2). Clear between the frames 0.75."))
O.append(op('L1-16', 'door', 'hinged unit door, block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM; leaf and swing cut by the crop',
            (168.6735, -116.9244), (169.6735, -116.9244), 0.10, 'wall',
            "Alcove back wall y -116.9744..-116.8744 (link block): pieces x 168.5835-168.6735 and 169.6735-169.7585. Block D01 at "
            "(169.1735,-116.9244): hinge (169.6385,-116.9744), leaf drawn open 90 degrees south (x 169.5985 / 169.6385) and cut at "
            "the crop y -117.775, dashed arc r 0.93 cut by the crop; rebated frames x 168.6735-168.7235 and 169.6235-169.6735. The "
            "wall's two A-WALL face lines run on across the gap (spec N7). The gap itself is whole in the drawing.",
            'high', "Place PL-21. Corridor alcove <-> a neighbouring unit (west), outside the suite; scored (spec S2)."))
O.append(op('L1-17', 'door', 'hinged unit door, block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM (rotated 180); leaf and swing cut by the crop',
            (170.3435, -116.9244), (171.3435, -116.9244), 0.10, 'wall',
            "Alcove back wall: pieces x 170.2585-170.3435 and 171.3435-171.4335 (link block). Block D01 at (170.8435,-116.9244) rot "
            "180: hinge (170.3785,-116.9744), leaf (x 170.3785 / 170.4185) south to the crop, arc r 0.93 cut by the crop; frames "
            "x 170.3435-170.3935 and 171.2935-171.3435; the A-WALL face lines run across.",
            'high', "Place PL-22. Corridor alcove <-> a neighbouring unit (east), outside the suite; scored (spec S2)."))
# ---------------------------------------------------------------- optional
O.append(op('L1-18', 'door', 'folding door of a built-in cupboard, four 0.50 m panels in two folding pairs, on layer 0',
            (159.0085, -114.4744), (161.0085, -114.4744), 0.10, 'wall',
            "The foyer cupboard x 159.0085-161.0085, y -114.8744..-114.4744 (0.40 m deep): back wall A-WALL 1218 (y "
            "-114.9744..-114.8744), sides the powder room's east wall (x 158.9085-159.0085) and the BOH end wall (x "
            "161.0085-161.1085). Its front on y -114.4744, in line with the north face of the corridor wall, holds four layer-0 "
            "panels 0.50 x 0.02 m hinged at (159.0085,-114.4744), (160.0085,-114.4744) and (161.0085,-114.4744), folded as a "
            "shallow zigzag up to y -114.345, with four dashed fold arcs and a centre line at x 160.0085 on E-LITE-EQPM. A layer-0 "
            "outline of the cupboard runs along the front. No frame or track.",
            'high', "Place PL-04. OPTIONAL (spec O5): the door of a cupboard 0.40 m deep, too shallow to walk into. Foyer <-> its "
                    "cupboard. Line = the panels' hinge line.", optional=True))
O.append(op('L1-19', 'door', 'glass hinged door 0.70 m in a glass screen, block IN_SHOWER DOOR1 - Shower door_700X2160MM',
            (168.3537, -109.4994), (168.3537, -108.7994), 0.012, 'glass',
            "Master bathroom glass screen on layer 0: a 0.10 m outline (x 168.3037 / 168.4037) with a 12 mm pane (x 168.3477 / "
            "168.3597), y -110.1994 to -107.2994, along the west side of the WC compartment and of the shower; its lines run on "
            "unbroken past both doors. Block on A-DOOR-HDLN at (168.3647,-109.1494): glass leaf 0.70 (A-DOOR, 10 mm) hinged at "
            "(168.3597,-109.4994), open 30 degrees west into the bathroom; dashed 30-degree arc on A-DOOR-HDLN ending at the closed "
            "tip (168.3597,-108.7994), on the south face of the shower/WC divider (A-WALL 3BC0, y -108.7994..-108.6994). No frame.",
            'high', "Place PL-12. OPTIONAL (spec O1): door of the WC compartment's glass screen. Master bathroom <-> WC "
                    "compartment. Measured by the leaf, hinge to closed tip (spec M3).", optional=True))
O.append(op('L1-20', 'door', 'glass hinged door 0.70 m in a glass screen, block IN_SHOWER DOOR1 - Shower door_700X2160MM',
            (168.3537, -108.6994), (168.3537, -107.9994), 0.012, 'glass',
            "Same screen. Block at (168.3647,-108.3494) rot -90: glass leaf 0.70 hinged at (168.3597,-107.9994), open 30 degrees "
            "west; dashed arc ending at the closed tip (168.3597,-108.6994), on the north face of the divider. The screen's lines "
            "run on through the door. No frame.",
            'high', "Place PL-13. OPTIONAL (spec O1): shower door. Master bathroom <-> shower. Measured by the leaf.",
            optional=True))
O.append(op('L1-21', 'door', 'glass hinged shower door, layer-0 block XREF_PLAN_AR$0$D1-700-45-02, leaf 0.625 m drawn open 45 degrees',
            (171.4935, -113.5094), (172.1935, -113.5094), 0.01, 'glass',
            "Shower in the south-west corner of bedroom 2's bathroom (x 171.49-172.45, y -114.46 to -113.51). Layer-0 block at "
            "(171.5685,-113.5094) rot -45: hinge pieces at the thin wall's face x 171.4935, a 0.625 m glass leaf open 45 degrees, "
            "arc r 0.625 from the closed tip (172.1935,-113.5094). The fixed bent glass (XREF_PLAN_AR$0$I-GLAZ-FULL, 10 mm) starts "
            "at x 172.1935 and runs to (172.4485,-114.4594). The shower tray's edge (I-FLOR-LEVL) runs across.",
            'high', "Place PL-17. OPTIONAL (spec O1): shower door. Bathroom of bedroom 2 <-> its shower. Wall face to the end of "
                    "the fixed glass, 0.70 (spec M3).", optional=True))
O.append(op('L1-22', 'door', 'double service door D22 cut by the view crop (second leaf hinged outside the drawing)',
            (173.4835, -116.6244), (175.2835, -116.6244), 0.10, 'wall',
            "Corridor south wall piece x 171.5335-173.4835 ends at x 173.4835 (riser R3's west wall x 173.3835-173.4835 behind). "
            "Block D22 (V25) at (174.3835,-116.6244): hinge (173.5185,-116.5744), leaf 0.865 open 35 degrees north into the "
            "corridor, three frame lines across up to the crop x 174.5754; the second leaf's hinge (175.2485) is beyond the crop, "
            "only its arc and the tip of its leaf are drawn. Only 1.092 m of the opening is in the drawing.",
            'high', "Place PL-23. OPTIONAL (spec O2): cut by the crop; b at the block's nominal 1.80 m (spec M4). Corridor <-> "
                    "riser R3.", optional=True))
O.append(op('L1-23', 'door', 'double service door D22 cut by the view crop (second leaf hinged outside the drawing)',
            (173.4835, -114.5244), (175.2835, -114.5244), 0.10, 'wall',
            "Corridor north wall (A-WALL 47C, y -114.5744..-114.4744) ends at x 173.4835, where riser R4's box turns north. Block "
            "D22 (-2804302) at (174.3835,-114.5244) rot 180: hinge (173.5185,-114.5744), leaf 0.865 open 35 degrees south into the "
            "corridor, three frame lines across up to the crop; second leaf hinged at x 175.2485, outside.",
            'high', "Place PL-24. OPTIONAL (spec O2): cut by the crop; nominal 1.80 (spec M4). Corridor <-> riser R4.",
            optional=True))
O.append(op('L1-24', 'passage', 'open side of a room (no wall, nothing drawn)',
            (170.1085, -111.0094), (171.3435, -111.0094), 0.10, 'wall',
            "The bathroom's north wall (A-WALL 49C, y -111.0594..-110.9594) ends at x 171.3435; across 1.235 m to the west is the "
            "east face (x 170.1085) of bedroom 2's west partition (A-WALL 3FD8). Nothing is drawn across: no head, threshold, frame "
            "or leaf.",
            'medium', "Place PL-18. OPTIONAL (spec O3): open side, a wall end facing the side of a cross wall. Lobby of bedroom 2 "
                      "<-> bedroom 2.", optional=True))

# ---------------------------------------------------------------- optional: curtain-wall facets (spec O4, M5)
facets = json.loads((HERE / 'facets.json').read_text())
def fkey(f):
    x, y = f['a']
    if x < 152.5:   # west bay: south, middle, north
        return (0, {-45.0: 0, 90.0: 1, 45.0: 2}[f['angle']])
    return (1, x)
facets.sort(key=fkey)
names = [('W', 'south', 'dining area'), ('W', 'middle', 'dining area'), ('W', 'north', 'dining area')]
rooms = ['working area', 'living area', 'master bedroom', 'master bathroom', 'bedroom 2']
for i, r in enumerate(rooms):
    for s in ('west', 'middle', 'east'):
        names.append((f'N{i + 1}', s, r))
for k, (f, (bay, side, room)) in enumerate(zip(facets, names)):
    pid = f'PL-{25 + k}'
    ends = ('a/b = the pane ends plus the 50 x 100 mullion box at each end (its far face is the face of the wall material: '
            'an A-WALL corner wedge or wall piece)' if f['mullion_a'] and f['mullion_b'] else
            'a/b = the pane ends, which lie on the faces of the A-WALL corner wedges (no mullion box between)')
    O.append(op(f'L1-{25 + k:02d}', 'window',
                f'fixed curtain-wall glazing, facet {side} of bay {bay} ({room})',
                tuple(f['a']), tuple(f['b']), 0.10, 'curtain wall',
                f"A-GLAZ-CURT pane (System Panel - GLAZED): two lines 10 mm apart, midway line {f['pane_a'][0]:.4f},"
                f"{f['pane_a'][1]:.4f} -> {f['pane_b'][0]:.4f},{f['pane_b'][1]:.4f} ({f['pane']:.3f} m, {f['angle']:.0f} deg); "
                f"A-GLAZ-CWMG mullion lines 0.10 m apart along it; {ends}. No sash or opening light drawn.",
                'medium', f"Place {pid}. OPTIONAL (spec O4): fixed curtain-wall facet, one entry per straight facet (spec M5).",
                optional=True))

OPENINGS = O

GLASS = [
    {'a': [168.3537, -110.1994], 'b': [168.3537, -107.3994],
     'notes': "Master bathroom glass screen on layer 0 (0.10 m outline x 168.3037 / 168.4037, 12 mm pane x 168.3477 / 168.3597): "
              "fixed 0.70 (y -110.1994..-109.4994) + door L1-19 + the A-WALL divider y -108.7994..-108.6994 + door L1-20 + fixed "
              "0.60 (y -107.9994..-107.3994). Its lines run on through both doors."},
    {'a': [168.3537, -107.3494], 'b': [169.9037, -107.3494],
     'notes': "Shower's north glass, layer 0 (outline y -107.3994 / -107.2994, pane y -107.3554 / -107.3434), from the west "
              "screen to bedroom 2's partition. No door."},
    {'a': [172.1935, -113.5094], 'b': [172.4485, -114.4594],
     'notes': "Fixed bent shower glass of bedroom 2's bathroom (XREF_PLAN_AR$0$I-GLAZ-FULL, 10 mm), along the tray's edge, "
              "beside door L1-21."},
    {'a': [151.1085, -114.8891], 'b': [151.1085, -108.9598],
     'notes': "West bay W: three curtain-wall facets (L1-25..L1-27) between the west facade's wall pieces; a/b here only mark "
              "the bay's extent."},
    {'a': [153.3443, -106.2874], 'b': [173.1212, -104.7637],
     'notes': "Five north bays N1..N5 (L1-28..L1-42), each three facets (0.707 / 1.417 / 0.707 m panes at 75 / 30 / -15 deg) from "
              "the end of a straight 0.10 m facade wall to the foot of an angled solid wall; a/b here only mark the row's extent."},
]

UNCERTAIN = [
    {'where': [171.35, -113.0],
     'what': "L1-13 (PL-16), the way into bedroom 2's bathroom: listed as a sliding door because of the 1.00 x 0.03 m panel on "
             "I-DIMS on the gap's line and the 1.015 m cavity behind the south jamb. The panel is on a layer named for "
             "dimensions and has no swing, frame or arrow, so it may be an unrelated outline; then the place is a passage with the "
             "same ends. Scored either way (spec S3)."},
    {'where': [160.0, -114.47],
     'what': "L1-18 (PL-04), the 2.0 m folding door of the 0.40 m foyer cupboard: optional under spec O5. If cupboard doors "
             "built in walls count as room doors it would be scored (one more); if as casework, not an opening at all."},
    {'where': [157.31, -116.19],
     'what': "L1-01 (PL-01) is 0.775 m between the wall fills; the door block's north frame reaches 0.025 m into the fill, so "
             "the frames' outer edges are 0.800 m apart (spec M2 takes the fill)."},
    {'where': [163.63, -114.52],
     'what': "Width at the scorer's limit: doors are measured wall end to wall end with the 50 mm frames inside the opening. "
             "Clear widths between the frames: L1-02 / L1-03 0.70 (0.80), L1-08 / L1-14 1.70 (1.80), L1-15 0.75 (0.85), L1-16 / "
             "L1-17 0.90 (1.00), L1-06 / L1-12 0.835 (0.935), pocket doors 1.00 (1.10). For the 0.80, 0.85 and 1.00 m doors the "
             "difference equals the scorer's width tolerance."},
    {'where': [161.26, -110.0],
     'what': "L1-05 / L1-07 (PL-06 / PL-08), the two pocket doors of the 0.5 m TV wall, drawn exploded: widths 1.00 and 0.95 "
             "between the fills (the frames sit inside the wall's thickness). L1-05's leaf is 1.20 m for a 1.00 m opening."},
    {'where': [167.0, -116.6],
     'what': "Doors outside the suite (L1-14 to L1-17) are scored (spec S2). If the key covers the suite only, they become "
             "optional: 4 fewer scored."},
    {'where': [174.38, -115.57],
     'what': "L1-22 / L1-23 (PL-23 / PL-24): cut by the crop; listed optional with the block's nominal 1.80 m (b beyond the "
             "crop at x 175.2835). The drawn part is x 173.4835-174.5754 (1.092 m)."},
    {'where': [168.35, -108.75],
     'what': "Glass-screen doors L1-19, L1-20, L1-21 are optional (spec O1). Scored whatever the room, they would add 3."},
    {'where': [170.73, -111.01],
     'what': "L1-24 (PL-18), the open side between the lobby of bedroom 2 and bedroom 2: optional; it could also be read as no "
             "opening at all (part of one room)."},
    {'where': [160.01, -112.90],
     'what': "L1-04 (PL-05): the walls either side are two 0.10 m bands offset by 0.10 m (powder room north wall y "
             "-112.8994..-112.7994 to the west, foyer north wall y -112.9994..-112.8994 to the east); the line is the middle of "
             "the head's band, y -112.8994 (spec M7)."},
    {'where': [163.0, -105.0],
     'what': "Curtain-wall bays listed per straight facet (L1-25..L1-42, optional windows). Other readings: one window per bay, "
             "or glass wall only. None is scored either way."},
]

REJECTED = [
    {'id': 'R-01', 'where': [169.171, -116.574],
     'reason': "West mouth of the corridor alcove, x 168.5835-169.7585 on y -116.5744 (1.175 m, 0.30 m deep, nothing drawn "
               "across): the recess in front of door L1-16; the opening is the door at its back (spec N1, place X-1)."},
    {'id': 'R-02', 'where': [170.846, -116.574],
     'reason': "East mouth of the alcove, x 170.2585-171.4335: the recess in front of door L1-17 (spec N1, X-1)."},
    {'id': 'R-03', 'where': [163.783, -116.674],
     'reason': "Gap x 163.3835-164.1835 in the 0.20 m corridor / shaft wall: the fire-hose cabinet (block FHC 02 on M-EQPM, "
               "text FHC) stands in it, the closed shaft behind. An equipment niche (spec N2, X-2)."},
    {'id': 'R-04', 'where': [171.394, -111.76],
     'reason': "Front of the wardrobe niche of the lobby of bedroom 2, x 171.3935, y -112.4607..-111.0594 (1.40 m): a 0.70 m "
               "deep niche with dashed cabinet doors on layer 0 (two arcs r 0.446, 15.5 deg), an I-DIMS outline of its inside, "
               "hanging lines and a safe box. A wardrobe (spec N3, X-3)."},
    {'id': 'R-05', 'where': [160.009, -115.274],
     'reason': "The BOH's recess x 159.0085-161.0085 between y -115.5744 and -114.9744: the walls on both sides run on (no wall "
               "ends in line), it is the BOH's own shape behind the foyer cupboard, closed by a layer-0 counter line at y "
               "-115.574 (spec N3, X-5)."},
    {'id': 'R-06', 'where': [168.161, -111.62],
     'reason': "Dashed A-DETL line at x 168.161 across the walk-in closet (y -112.299..-110.949): an overhead line between the "
               "wardrobe rows; no wall on either side (spec N4, X-4)."},
    {'id': 'R-07', 'where': [165.58, -113.5],
     'reason': "The foyer's narrowing at riser R1's box (north face y -113.9994, 1.00 m from the foyer's north wall) and the "
               "open plan of the bar, dining, working and living area, the bays' mouths into their rooms, the dashed bulkhead "
               "lines in the bays: no wall ends facing each other across a door-wide gap (spec N4)."},
    {'id': 'R-08', 'where': [171.35, -113.97],
     'reason': "The 87 mm cavity between the two thin walls of the lobby / bathroom double wall (x 171.306-171.394, y "
               "-114.474..-113.459): part of one double wall (spec N6)."},
    {'id': 'R-09', 'where': [163.0, -117.67],
     'reason': "South crop: the stair treads (x 162.24-163.78), the 0.10 m glass stub and two 200 x 100 mullions at x "
               "161.0-161.2, the void between x 164.383 and 165.383, and the walls running out of the drawing at y -117.775; "
               "east crop: the corridor's own end and the riser boxes at x 174.575. Outside the suite, cut by the crop "
               "(spec N5, X-6, X-7)."},
    {'id': 'R-10', 'where': [157.358, -106.387],
     'reason': "Break x 157.2835-157.4335 in the 25 mm lining of the north facade: the A-WALL shell wall (x 156.9335-157.6710, "
               "y -106.3744..-106.2744) runs on behind it. Not a gap."},
    {'id': 'R-11', 'where': [162.85, -117.07],
     'reason': "The shaft x 161.51-164.18, y -117.37..-116.77: closed on all sides by 0.20 m walls; no door."},
    {'id': 'R-13', 'where': [157.34, -114.034],
     'reason': "A layer-0 arrow (shaft x 156.671-158.012 on y -114.034, head pointing east into the powder room) crosses the "
               "bar / powder room partition where its A-WALL fill (121F, y -115.7994..-113.7994) and its layer-0 outline are "
               "whole: an annotation arrow, not a gap. The partition's door is L1-02, 0.2 m north of it."},
    {'id': 'R-12', 'where': [158.9, -114.85],
     'reason': "WC elevations drawn across walls (XREF_PLAN_AR$0$I-TOIL-NEWW) and swing-sized arcs on bed, bath and furniture "
               "layers (A-GENM, I-FURN, P-SANR-FIXT): not doors, not in any wall gap."},
]

METHOD = (
    "Labeller 1 of 3, geometry first, from the cache prims.pkl (26,054 items) only; the description and spec were read first "
    "for the conventions and the description's candidate list was used only as a check at the end; the description's "
    "pictures were not opened (my own plans, drawn from the cache, were); no detector output or detector code was opened or "
    "run, and the other labellers' files were not opened. (1) Listed every solid fill loop on A-WALL / S-COLS (181 loops, fills.py) "
    "with its box and size. (2) Built the union of those fills and cast a ray from every wall-end cap (short edge 0.03-0.55 m) "
    "along its outward normal to the next wall fill or glass line (endscan.py): every gap between facing wall ends and every "
    "wall end facing a wall side or open space, 0.25-3.0 m. (3) Fitted every arc of r 0.25-2.0 m on any layer (arcs.py): 16 "
    "dashed swings on A-DOOR, 2 on A-DOOR-HDLN, 1 shower-door arc and 2 cabinet-door arcs on layer 0; the rest are beds, "
    "tables, a bath and WC elevations. (4) Dumped every A-DOOR / A-DOOR-FRAM / A-DOOR-HDLN item and every door, glass and "
    "mullion insert (doorlines.py) and tied each to a gap: 16 door blocks (3 hinged 800, 1 double, 3 pocket D13, 2 glass "
    "IN_SHOWER, 3 D22, 1 D06, 2 D01) plus the layer-0 shower door, and the exploded leaves, arcs, frames and slide arrows of "
    "four doors (two pocket doors in the TV wall, two hinged). (5) Queried the cache round every gap that has no door-layer "
    "item (the cupboard front, the head gap, the bathroom entrance, the open side) for whatever else is drawn there "
    "(../../scripts/q.py). (6) Read the curtain-wall panes and mullion boxes of the six bays (bays.py, facets.json). (7) "
    "Checked what crosses each listed opening (across_mine.py) and drew my own marked plan (mark.py, marked_*.png): no gap, "
    "swing, leaf, pocket, arrow or fold is left without an entry or a rejection. Conventions: spec.json (M1-M7, K1-K2, S1-S3, "
    "O1-O5, N1-N7) as written."
)


def main():
    counts = {}
    for o in O:
        k = o['kind'] + (' (optional)' if o.get('optional') else '')
        counts[k] = counts.get(k, 0) + 1
    files = [str(HERE / n).replace('\\', '/') for n in
             ('load.py', 'fills.py', 'endscan.py', 'arcs.py', 'doorlines.py', 'bays.py', 'facets.json', 'make_list.py',
              'across_mine.py', 'mark.py', 'marked_all.png', 'marked_west.png', 'marked_east.png')]
    doc = {
        'header': {
            'labeller': '1',
            'approach': 'geometry first (wall gaps from the A-WALL fills, then what fills them; the cache queried directly, no picture needed)',
            'drawing': 'Pres-3.dwg (Revit export, hotel presidential suite, Option 3, uploaded 24 Nov 2026), cache pres3, units mm -> drawing metres',
            'date': '2026-11-24',
            'floor': F,
            'counts': dict(sorted(counts.items())),
        },
        'openings': O,
        'glassWalls': GLASS,
        'uncertain': UNCERTAIN,
        'rejected': REJECTED,
        'method': METHOD,
        'files': files,
    }
    out = HERE.parent / 'labeller1.json'
    out.write_text(json.dumps(doc, indent=1, ensure_ascii=False), encoding='utf-8')
    print('wrote', out, doc['header']['counts'], len(O), 'openings')


if __name__ == '__main__':
    main()
