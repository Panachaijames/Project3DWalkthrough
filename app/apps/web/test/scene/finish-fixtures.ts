// Hand-built finish surfaces for the M3c tests (step FV; the Finishes panel, the page's loader and the mock API): two floors, a
// named room with a ceiling, an unnamed room (no ceiling: the Ceiling picker is not offered) and a named room on the second floor.
// The model frame is the drawing's frame minus the offset (bank v2's offset, so a page test can serve the bank's model); a room's `at`
// and a face's `at` are in the DRAWING frame (the surfaces' own rule), the outlines in the model frame.
import type { FinishFace, FinishRoom, FinishSurfaces, Vec2, ViewerLibrary } from '@walkthrough/viewer';

/** The bank v2 model's offset (fixtures/models/bank-v2.model.json). */
export const OFFSET: Vec2 = [1.212, 0.348];

/** A rectangular room x0..x1, y0..y1 (model frame, metres) with its four wall faces, in the order south, east, north, west. */
function room(id: string, floor: string, name: string, [x0, y0, x1, y1]: [number, number, number, number], ceilingZ: number | null): FinishRoom {
  const [ox, oy] = OFFSET;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, e = 0.003;
  const face = (a: Vec2, b: Vec2, n: Vec2, at: Vec2): FinishFace =>
    ({ at, n, a, b, pieces: [[0, Math.hypot(b[0] - a[0], b[1] - a[1]), 0, 2.8]] });
  return {
    id, floor, name,
    at: [Math.round((mx + ox) * 1000) / 1000, Math.round((my + oy) * 1000) / 1000],
    o: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], h: [], ceilingZ,
    faces: [
      face([x0, y0], [x1, y0], [0, 1], [mx + ox, y0 + e + oy]),
      face([x1, y0], [x1, y1], [-1, 0], [x1 - e + ox, my + oy]),
      face([x1, y1], [x0, y1], [0, -1], [mx + ox, y1 - e + oy]),
      face([x0, y1], [x0, y0], [1, 0], [x0 + e + ox, my + oy]),
    ],
  };
}

export const MEETING = room('L1-R001', 'L1', 'Meeting room 1', [0, 0, 4, 3], 2.8);     // 12.0 m2, a ceiling
export const UNNAMED = room('L1-R002', 'L1', '', [5, 0, 8, 3], null);                  // 9.0 m2, no name, no ceiling
export const BATH = room('L2-R001', 'L2', 'Bathroom', [0, 0, 2, 2], 2.6);              // 4.0 m2, the second floor

export const SURFACES: FinishSurfaces = { format: 'finish-surfaces/1', rooms: [MEETING, UNNAMED, BATH] };

/** A point inside a room, in the drawing frame (a room's `at` is one). */
export const inside = (r: FinishRoom): Vec2 => [r.at[0], r.at[1]];
/** The key of a room's n-th wall face as a feature-wall entry (floor, at, n). */
export const faceKey = (r: FinishRoom, n: number): { floor: string; at: Vec2; n: Vec2 } =>
  ({ floor: r.floor, at: [r.faces[n]!.at[0], r.faces[n]!.at[1]], n: [r.faces[n]!.n[0], r.faces[n]!.n[1]] });

/** The model's `spaces` that go with SURFACES (the page reads them to know the version has rooms). */
export const SPACES = SURFACES.rooms.map(r => ({
  id: r.id, floor: r.floor, o: r.o, h: r.h, area: 0, name: r.name, names: r.name ? [r.name] : [], source: 'network' as const, ceiling: r.ceilingZ !== null,
}));

/** A library as the viewer reads it (the mock library's seeded finishes and name rules, in the viewer's form). */
export const LIBRARY: ViewerLibrary = {
  models: [],
  materials: [
    { key: 'white-paint', name: 'White paint', colour: '#f2f0eb', roughness: 0.9 },
    { key: 'oak', name: 'Oak', colour: '#b48a5a', roughness: 0.55 },
    { key: 'grey-tile', name: 'Grey tile', colour: '#a7aaa9', roughness: 0.35 },
    { key: 'grey-carpet', name: 'Grey carpet', colour: '#85878a', roughness: 1 },
    { key: 'light-concrete', name: 'Light concrete', colour: '#c9c6bf', roughness: 0.85 },
    { key: 'white-tile', name: 'White tile', colour: '#eef0ee', roughness: 0.3 },
  ],
  nameRules: [
    { words: ['bath', 'toilet'], floor: 'grey-tile', walls: 'white-tile', ceiling: 'white-paint' },
    { words: ['office', 'meeting'], floor: 'grey-carpet', walls: 'white-paint', ceiling: 'white-paint' },
    { words: [], floor: 'light-concrete', walls: 'white-paint', ceiling: 'white-paint' },
  ],
};
