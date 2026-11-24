"""Candidate places of Pres-3.dwg (cache pres3): every place where a door, a window or a doorless opening might be, as
listed in ../description.md section 7, and the places looked at and set aside (section 8). Read from the drawing cache
only (q.py, walls.py, probe_doors.py, glass.py); no detector output was read.

Each entry: id, short (picture title), kind (what is drawn, in plain words), line ('x' = the place lies along a line of
constant x, 'y' = constant y, 'slant' = a curtain-wall facet), at (that constant coordinate: the wall's centre line), a and
b (the ends along the line, measured from the A-WALL solid fills unless the note says otherwise), width (b - a, metres),
box (the close-up picture's box), pic (the picture's file name without .png). Coordinates are drawing metres.
"""

def door(id, short, kind, line, at, a, b, box, pic=None):
    mid = (at, (a + b) / 2) if line == 'x' else ((a + b) / 2, at)
    return dict(id=id, short=short, kind=kind, line=line, at=at, a=a, b=b, width=round(abs(b - a), 3), mid=mid, box=box,
                pic=pic or f'place_{id}')


def facet(id, short, p, q, box, pic):
    import math
    return dict(id=id, short=short, kind='curtain-wall facet', line='slant', at=None, a=p, b=q,
                width=round(math.dist(p, q), 3), mid=((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), box=box, pic=pic)


PLACES = [
    # ---- the suite: rooms and entrance
    door('PL-01', 'bar to BOH, hinged door block 800', 'hinged door (block DOOR_SWING_1_SOLID - 800), leaf open 90 deg into the BOH',
         'x', 157.3085, -116.5744, -115.7994, (156.6, -117.0, 158.4, -115.3)),
    door('PL-02', 'bar to powder room, hinged door block 800', 'hinged door (block DOOR_SWING_1_SOLID - 800), leaf open 90 deg into the powder room',
         'x', 157.3085, -113.7994, -112.9994, (156.6, -114.2, 158.4, -112.5)),
    door('PL-03', 'BOH to corridor, hinged door block 800', 'hinged door (block DOOR_SWING_1_SOLID - 800, mirrored), leaf open 90 deg into the BOH',
         'x', 161.0585, -116.5744, -115.7744, (160.2, -117.0, 161.9, -115.3)),
    door('PL-04', 'foyer cupboard, 2.0 m folding door on layer 0', 'folding door (four 0.5 m panels in a zigzag, layer 0) closing a 0.40 m deep cupboard',
         'y', -114.4744, 159.0085, 161.0085, (158.7, -115.2, 161.4, -114.0)),
    door('PL-05', 'foyer to living area, 2.0 m gap with a dashed head', 'doorless opening: wall gap with a dashed rectangle over it on A-DETL (a head)',
         'y', -112.8994, 159.0085, 161.0085, (158.6, -113.5, 161.5, -112.2)),
    door('PL-06', 'living area to master bedroom, pocket door, south end of the 0.5 m wall', 'pocket sliding door (exploded): leaf in the wall pocket, slide arrow, frames',
         'x', 161.2585, -112.7994, -111.7994, (160.6, -113.2, 161.9, -110.4)),
    door('PL-07', 'foyer to master bedroom, hinged door (exploded)', 'hinged door (exploded, no block): leaf open 90 deg into the master bedroom, dashed arc r 0.865',
         'y', -112.9494, 161.6240, 162.5590, (161.3, -113.4, 162.9, -111.9)),
    door('PL-08', 'living area to master bedroom, pocket door, north end of the 0.5 m wall', 'pocket sliding door (exploded): leaf in the wall pocket, slide arrow, frames',
         'x', 161.2585, -108.3744, -107.4244, (160.6, -109.8, 161.9, -106.9)),
    door('PL-09', 'corridor to foyer, the suite entrance double door', 'double hinged door (block DOOR_SWING_DOUBLE_TYPE 2 - L16_D07), both leaves open 90 deg into the foyer; threshold line on A-FLOR',
         'y', -114.5244, 162.7335, 164.5335, (162.4, -115.0, 164.9, -113.4)),
    door('PL-10', 'master bedroom to walk-in closet, pocket door D13', 'pocket sliding door (block DOOR_SLIDING_CAVITY_1_SOLID - D13)',
         'x', 166.2863, -112.8494, -111.7494, (165.7, -113.2, 166.9, -110.4)),
    door('PL-11', 'walk-in closet to master bathroom, pocket door D13', 'pocket sliding door (block DOOR_SLIDING_CAVITY_1_SOLID - D13)',
         'y', -110.2744, 166.9977, 168.0977, (166.6, -110.8, 169.2, -109.7)),
    door('PL-12', 'master bathroom WC compartment, glass door in a glass screen', 'glass door (block IN_SHOWER DOOR1 - Shower door_700X2160MM) open 30 deg in the layer-0 glass screen; ends at the hinge and the closed tip',
         'x', 168.3537, -109.4994, -108.7994, (167.8, -109.9, 169.0, -108.4)),
    door('PL-13', 'master shower, glass door in a glass screen', 'glass door (block IN_SHOWER DOOR1 - Shower door_700X2160MM) open 30 deg in the layer-0 glass screen; ends at the hinge and the closed tip',
         'x', 168.3537, -108.6994, -107.9994, (167.8, -109.1, 169.0, -107.1)),
    door('PL-14', 'foyer to lobby of bedroom 2, pocket door D13', 'pocket sliding door (block DOOR_SLIDING_CAVITY_1_SOLID - D13)',
         'x', 170.0085, -114.0994, -112.9994, (169.4, -114.6, 170.6, -111.4)),
    door('PL-15', 'corridor to lobby of bedroom 2, hinged door (exploded)', 'hinged door (exploded, no block): leaf open 90 deg into the lobby, dashed arc r 0.865',
         'y', -114.5244, 170.1710, 171.1060, (169.8, -115.0, 171.5, -113.4)),
    door('PL-16', 'lobby of bedroom 2 to its bathroom, a thin panel on I-DIMS', 'opening with a 1.00 x 0.03 m panel on I-DIMS on its line (a sliding leaf?); no swing, frame or arrow',
         'x', 171.3498, -113.4594, -112.5607, (170.8, -113.9, 172.0, -111.9)),
    door('PL-17', 'bedroom 2 shower, glass door on layer 0', 'glass shower door (block XREF_PLAN_AR$0$D1-700-45-02 on layer 0) open 45 deg; ends at the wall face and the fixed glass',
         'y', -113.5094, 171.4935, 172.1935, (171.2, -114.6, 172.7, -112.9)),
    door('PL-18', 'lobby of bedroom 2 into bedroom 2, open side', 'open side: the lobby meets the bedroom with no wall and nothing drawn',
         'y', -111.0094, 170.1085, 171.3435, (169.7, -111.6, 171.8, -110.4)),
    # ---- the corridor outside the suite
    door('PL-19', 'corridor to riser, service double door D22', 'double hinged door (block SERVICE_SWING_DOUBLE - D22 1800X2100MM), leaves open 35 deg into the corridor; riser 0.35 m deep behind',
         'y', -114.5244, 164.7335, 166.5335, (164.4, -115.3, 166.9, -113.8)),
    door('PL-20', 'corridor to riser, service single door D06', 'hinged door (block SERVICE_DOOR_SWING_1_SOLID - 850X2400MM_D06), leaf open 35 deg into the corridor; riser 0.35 m deep behind',
         'y', -116.6244, 165.6835, 166.5335, (165.3, -117.3, 166.9, -116.0)),
    door('PL-21', 'unit door D01 at the back of the corridor alcove (west)', 'hinged door (block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM): leaf and swing point south and are cut by the crop; wall face lines run on across',
         'y', -116.9244, 168.6735, 169.6735, (168.3, -117.85, 170.1, -116.4)),
    door('PL-22', 'unit door D01 at the back of the corridor alcove (east)', 'hinged door (block UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM): leaf and swing point south and are cut by the crop; wall face lines run on across',
         'y', -116.9244, 170.3435, 171.3435, (169.9, -117.85, 171.7, -116.4)),
    door('PL-23', 'corridor to riser, double door D22 cut by the crop (south-east)', 'double hinged door (block SERVICE_SWING_DOUBLE - D22 1800X2100MM) whose second leaf is hinged outside the drawing; b = the crop',
         'y', -116.6244, 173.4835, 174.5754, (173.1, -117.3, 174.65, -115.9)),
    door('PL-24', 'corridor to riser, double door D22 cut by the crop (north-east)', 'double hinged door (block SERVICE_SWING_DOUBLE - D22 1800X2100MM) whose second leaf is hinged outside the drawing; b = the crop',
         'y', -114.5244, 173.4835, 174.5754, (173.1, -115.2, 174.65, -113.9)),
]

# ---- curtain-wall facets: one pane line of each (the other is 10 mm away); ends are the pane's ends
BAYS = [  # (bay name, picture box, room, panes)
    ('W', (150.7, -115.3, 153.0, -108.5), 'dining area',
     [((151.155, -113.757), (152.255, -114.857)), ((151.103, -113.683), (151.103, -110.166)), ((151.155, -110.092), (152.255, -108.992))]),
]
for k, (x0, room) in enumerate([(153.352, 'working area'), (157.727, 'living area'), (162.102, 'master bedroom'),
                                 (166.477, 'master bathroom'), (170.852, 'bedroom 2')], 1):
    d = x0 - 153.352
    BAYS.append((f'N{k}', (152.9 + d, -106.8, 156.4 + d, -104.5), room,
                 [((153.352 + d, -106.238), (153.535 + d, -105.555)), ((153.574 + d, -105.473), (154.801 + d, -104.764)),
                  ((154.889 + d, -104.781), (155.572 + d, -104.964))]))
n = 25
for name, box, room, panes in BAYS:
    for j, (p, q) in enumerate(panes, 1):
        PLACES.append(facet(f'PL-{n}', f'curtain-wall bay {name}, facet {j} of 3 ({room})', (round(p[0], 3), round(p[1], 3)),
                            (round(q[0], 3), round(q[1], 3)), box, f'bay_{name}'))
        n += 1

# ---- places looked at and set aside (section 8 of the description); pictures only
SET_ASIDE = [
    dict(id='X-1', short='mouths of the corridor alcove in front of the unit doors', box=(168.2, -117.3, 171.8, -116.2)),
    dict(id='X-2', short='fire-hose cabinet niche in the corridor wall', box=(162.9, -117.5, 164.7, -116.1)),
    dict(id='X-3', short='wardrobe niche of the lobby of bedroom 2', box=(170.8, -112.8, 172.4, -110.8)),
    dict(id='X-4', short='walk-in closet: dashed overhead line at x 168.16, no wall', box=(166.2, -113.1, 170.1, -110.1)),
    dict(id='X-5', short='BOH: counter recess behind the foyer cupboard', box=(158.6, -116.0, 161.4, -114.3)),
    dict(id='X-6', short='south crop: glass stub, stair treads, void beyond the corridor wall', box=(160.6, -118.0, 166.0, -116.3)),
    dict(id='X-7', short='east crop: corridor and risers cut at x 174.575', box=(172.6, -117.9, 174.8, -113.6)),
]
