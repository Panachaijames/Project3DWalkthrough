// @vitest-environment happy-dom
// Step FV2 (docs/fv/FV-DESIGN.md FV-3.5, FV-3.6): the finishes' overlays and the light. The lenient reads (finishesOf,
// surfacesOf, materialsOf, rulesOf, lightOf), the geometry (floors up, ceilings down, wall quads facing the room, the frames),
// the overlays on the shared test context (by name rule and by the record, the ticks, the replay, the wall height, the
// library changing, off), the room and face pick, and the light (the sun's path, As built put back exactly, Daylight, Night's
// lamps, the shadows' flags). Written by the main session, 14 Dec 2026.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Color, DirectionalLight, HemisphereLight, Mesh, PointLight, Vector3, type BufferGeometry } from 'three';
import type { BuiltModel, FinishRoom, FinishSurfaces, Finishes, ViewerLibrary, ViewerProject } from '../../../src/contracts';
import { installModes } from '../../../src/modes/index';
import {
  finishesOf, flatGeometry, FLOOR_LIFT, materialsOf, rulesOf, segmentDistance, surfacesOf, WALL_LIFT, wallGeometry,
} from '../../../src/scene/finishes';
import { installScene } from '../../../src/scene/index';
import { DAY, lightOf, NIGHT, sunAt, sunDirection } from '../../../src/scene/light';
import { makeTestContext, type TestContext } from '../../harness/context';
import { rect, room } from '../modes/synthetic';

const OFF: [number, number] = [100, 200];
const at = (x: number, y: number): [number, number] => [x + OFF[0], y + OFF[1]];

/** The synthetic room's two rooms on L1 (split by the partition at x = 0) and one on L2, as surfaces.py would give them. */
function surfaces(): FinishSurfaces {
  const rooms: FinishRoom[] = [
    { id: 'L1:0', floor: 'L1', name: 'Bathroom 1', at: at(-2.5, 0), o: rect(-5, -4, -0.035, 4), h: [], ceilingZ: null, faces: [
      { at: at(-2.5175, -3.997), n: [0, 1], a: [-5, -4], b: [-0.035, -4], pieces: [[0, 4.965, 0, 3]] },
      { at: at(-4.997, 0), n: [1, 0], a: [-5, 4], b: [-5, -4], pieces: [[0, 8, 0, 3]] },
    ] },
    { id: 'L1:1', floor: 'L1', name: 'OFFICE', at: at(2.5, -2), o: rect(-0.035, -4, 5, 4), h: [], ceilingZ: 2.7, faces: [
      { at: at(4.997, 0), n: [-1, 0], a: [5, -4], b: [5, 4], pieces: [[0, 3, 0, 2.7], [3, 4.5, 0, 0.9], [3, 4.5, 2.1, 2.7], [4.5, 8, 0, 2.7]] },
    ] },
    { id: 'L2:0', floor: 'L2', name: 'Store', at: at(-2.5, 0), o: rect(-5, -4, 0, 4), h: [], ceilingZ: null, faces: [] },
  ];
  return { format: 'finish-surfaces/1', rooms };
}
const LIB: ViewerLibrary = {
  models: [],
  materials: [
    { key: 'white-paint', name: 'White paint', colour: '#f2f0eb', roughness: 0.9 },
    { key: 'grey-tile', name: 'Grey tile', colour: '#a7aaa9', roughness: 0.35 },
    { key: 'oak', name: 'Oak', colour: '#b48a5a', roughness: 0.55 },
    { key: 'light-concrete', name: 'Light concrete', colour: '#c9c6bf', roughness: 0.85 },
  ],
  nameRules: [
    { words: ['bath', 'wc'], floor: 'grey-tile', walls: 'white-tile', ceiling: 'white-paint' },   // white-tile: not in the library
    { words: ['office'], floor: 'oak', walls: 'white-paint', ceiling: 'white-paint' },
    { words: [], floor: 'light-concrete', walls: 'white-paint', ceiling: 'white-paint' },
  ],
};

const mounted: TestContext[] = [];
interface MountOptions { staff?: boolean; model?: BuiltModel; project?: Partial<ViewerProject> }
function mount(o: MountOptions = {}) {
  const m = o.model ?? room();
  m.offset = [...OFF];
  const ctx = makeTestContext({ model: m, options: { editBoxes: o.staff ?? true } });
  mounted.push(ctx);
  (ctx as { project: ViewerProject }).project = { ...ctx.project, surfaces: surfaces(), library: LIB, ...o.project };
  ctx.modes = installModes(ctx);
  const picks: unknown[] = [];
  ctx.events.on('roompick', p => picks.push(JSON.parse(JSON.stringify(p))));
  const changes: unknown[] = [];
  ctx.events.on('scenechange', p => changes.push(p));
  const scene = installScene(ctx);
  ctx.scenery = scene;
  const overlay = (floor: string) => ctx.floorByKey.get(floor)!.group.children.find(c => c.name === `${floor} finishes`);
  const meshes = (floor: string) => (overlay(floor)?.children ?? []) as Mesh[];
  const named = (floor: string) => meshes(floor).map(x => x.name).sort();
  return { ctx, scene, picks, changes, overlay, meshes, named };
}
afterEach(() => { for (const ctx of mounted.splice(0)) ctx.disposer.dispose(); vi.restoreAllMocks(); });

const normalOf = (g: BufferGeometry, tri = 0): Vector3 => {
  const p = g.getAttribute('position'), idx = g.getIndex();
  const v = (i: number) => { const k = idx ? idx.getX(3 * tri + i) : 3 * tri + i; return new Vector3(p.getX(k), p.getY(k), p.getZ(k)); };
  const a = v(0), b = v(1), c = v(2);
  return b.clone().sub(a).cross(c.clone().sub(a)).normalize();
};

describe('the lenient reads', () => {
  it('finishesOf: on only when true; odd entries and room entries naming nothing dropped; the contract order; unknown keys kept', () => {
    expect([null, {}, { on: false }, { on: 'yes' }, [], 'x'].map(finishesOf)).toEqual([null, null, null, null, null, null]);
    expect(finishesOf({ on: true })).toEqual({ on: true });
    expect(finishesOf({
      on: true, extra: 1,
      rooms: [{ at: [1, 2], floor: 'L1', wallFinish: 'zzz', floorFinish: 'oak' }, { floor: 'L1', at: [1, 2] }, { floor: 'L1', at: [1] },
        { floor: '', at: [1, 2], floorFinish: 'oak' }, { floor: 'L1', at: [1, NaN], floorFinish: 'oak' }, { floor: 'L1', at: [3, 4], ceilingFinish: 'oak', floorFinish: '' }],
      faces: [{ floor: 'L1', at: [1, 2], n: [0, 1], finish: 'oak' }, { floor: 'L1', at: [1, 2], n: [0, 0], finish: 'oak' }, { floor: 'L1', at: [1, 2], n: [0, 1] }],
    })).toEqual({
      on: true,
      rooms: [{ floor: 'L1', at: [1, 2], floorFinish: 'oak', wallFinish: 'zzz' }, { floor: 'L1', at: [3, 4], ceilingFinish: 'oak' }],
      faces: [{ floor: 'L1', at: [1, 2], n: [0, 1], finish: 'oak' }],
    });
    const many = finishesOf({ on: true, rooms: Array.from({ length: 600 }, (_, i) => ({ floor: 'L1', at: [i, 0], floorFinish: 'oak' })),
      faces: Array.from({ length: 1200 }, (_, i) => ({ floor: 'L1', at: [i, 0], n: [1, 0], finish: 'oak' })) })!;
    expect([many.rooms!.length, many.faces!.length]).toEqual([500, 1000]);
  });
  it('surfacesOf: the format, known floors, whole rooms (an odd face leaves its room out)', () => {
    const floors = new Set(['L1', 'L2']);
    expect(surfacesOf(surfaces(), floors).map(r => r.id)).toEqual(['L1:0', 'L1:1', 'L2:0']);
    expect(surfacesOf(surfaces(), new Set(['L1'])).map(r => r.id)).toEqual(['L1:0', 'L1:1']);
    expect(surfacesOf({ ...surfaces(), format: 'finish-surfaces/2' }, floors)).toEqual([]);
    const odd = surfaces();
    (odd.rooms[0]!.faces[1]! as { pieces: unknown }).pieces = [[0, 1, 2]];
    (odd.rooms[1] as { ceilingZ: unknown }).ceilingZ = 'high';
    expect(surfacesOf(odd, floors).map(r => r.id)).toEqual(['L2:0']);
    expect([surfacesOf(null, floors), surfacesOf({ format: 'finish-surfaces/1' }, floors)]).toEqual([[], []]);
  });
  it('materialsOf and rulesOf: colours #rrggbb, roughness into 0 - 1, a texture only with a real size; words lower case', () => {
    const lib = {
      models: [], nameRules: [{ words: ['Bath', 7, ''], floor: 'oak', walls: '' }, { junk: 1 }, { words: [] }],
      materials: [
        { key: 'a', name: 'A', colour: '#A7AAA9', roughness: 0.3 }, { key: 'b', name: 'B', colour: '#a7aaa9', roughness: 4 },
        { key: 'b', name: 'B2', colour: '#000000', roughness: 0 }, { key: 'c', name: 'C', colour: '#ffffff', roughness: 0.5, texture: { url: 'data:x', width: 0, height: 1 } },
        { key: 'd', name: 'D', colour: '#ffffff', roughness: 0.5, texture: { url: 'blob:y', width: 0.6, height: 0.6 } },
      ],
    } as unknown as ViewerLibrary;
    const m = materialsOf(lib);
    expect([...m.keys()]).toEqual(['b', 'c', 'd']);
    expect(m.get('b')).toEqual({ key: 'b', name: 'B', colour: '#a7aaa9', roughness: 1 });
    expect(m.get('c')!.texture).toBeUndefined();
    expect(m.get('d')!.texture).toEqual({ url: 'blob:y', width: 0.6, height: 0.6 });
    expect(rulesOf(lib)).toEqual([{ words: ['bath'], floor: 'oak' }, { words: [] }]);
    expect([materialsOf(null).size, rulesOf(undefined)]).toEqual([0, []]);
  });
  it('lightOf: the two modes; north into [0, 360), the hour into 6 - 18 by quarters; shadows only when true', () => {
    expect([null, {}, { mode: 'dusk', north: 0, hour: 12 }, 'day'].map(lightOf)).toEqual([null, null, null, null]);
    expect(lightOf({ mode: 'day', north: 370, hour: 12.3, shadows: true, extra: 1 })).toEqual({ mode: 'day', north: 10, hour: 12.25, shadows: true });
    expect(lightOf({ mode: 'night', north: -90, hour: 30, shadows: 'yes' })).toEqual({ mode: 'night', north: 270, hour: 18 });
    expect(lightOf({ mode: 'day', north: 'n', hour: null })).toEqual({ mode: 'day', north: 0, hour: 12 });
    expect(lightOf({ mode: 'day', north: -1e-20, hour: 2 })).toEqual({ mode: 'day', north: 0, hour: 6 });
  });
});

describe('the geometry', () => {
  it('a floor faces up and a ceiling down, both in three\'s frame (z = -the model\'s y), at their heights', () => {
    const f = flatGeometry(rect(-5, -4, -0.035, 4), [rect(-3, -1, -2, 1)], 0.003, false);
    const c = flatGeometry(rect(-5, -4, -0.035, 4), [rect(-3, -1, -2, 1)], 2.7, true);
    for (const [g, y, up] of [[f, 0.003, 1], [c, 2.7, -1]] as const) {
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect([b.min.x, b.max.x, b.min.z, b.max.z, b.min.y, b.max.y].map(v => +v.toFixed(4))).toEqual([-5, -0.035, -4, 4, y, y]);
      const tris = g.getIndex()!.count / 3;
      for (let t = 0; t < tris; t++) expect(normalOf(g, t).y).toBeCloseTo(up, 6);
      expect(g.getAttribute('normal').getY(0)).toBeCloseTo(up, 6);
    }
    // the hole is left open: 8 m x 4.965 m less 2 m x 1 m
    const area = (g: BufferGeometry) => {
      const p = g.getAttribute('position'), idx = g.getIndex()!;
      let s = 0;
      for (let i = 0; i < idx.count; i += 3) {
        const a = new Vector3().fromBufferAttribute(p, idx.getX(i)), b = new Vector3().fromBufferAttribute(p, idx.getX(i + 1)), c2 = new Vector3().fromBufferAttribute(p, idx.getX(i + 2));
        s += b.sub(a).cross(c2.sub(a)).length() / 2;
      }
      return s;
    };
    expect(area(f)).toBeCloseTo(8 * 4.965 - 2, 6);
    expect(area(c)).toBeCloseTo(8 * 4.965 - 2, 6);
  });
  it('wall quads face into the room whichever way the face runs, 2 mm in front of the wall, by the height rule', () => {
    const east = { at: [0, 0] as [number, number], n: [-1, 0] as [number, number], a: [5, -4] as [number, number], b: [5, 4] as [number, number], pieces: [[0, 8, 0, 3]] as [number, number, number, number][] };
    const west = { ...east, n: [1, 0] as [number, number], a: [-5, 4] as [number, number], b: [-5, -4] as [number, number] };
    const backwards = { ...east, a: [5, 4] as [number, number], b: [5, -4] as [number, number] };   // the room on its right
    for (const [face, inward] of [[east, new Vector3(-1, 0, 0)], [west, new Vector3(1, 0, 0)], [backwards, new Vector3(-1, 0, 0)]] as const) {
      const g = wallGeometry([{ face, z: z => z }], 0)!;
      expect(g.getAttribute('position').count).toBe(6);
      for (const t of [0, 1]) expect(normalOf(g, t).dot(inward)).toBeCloseTo(1, 6);
      g.computeBoundingBox();
      expect(g.boundingBox!.min.x).toBeCloseTo(face.a[0] + inward.x * WALL_LIFT, 6);
    }
    const g = wallGeometry([{ face: east, z: z => z * 2 }], 3.5)!;
    g.computeBoundingBox();
    expect([g.boundingBox!.min.y, g.boundingBox!.max.y, g.boundingBox!.min.z, g.boundingBox!.max.z]).toEqual([3.5, 9.5, -4, 4]);
    expect(wallGeometry([{ face: { ...east, pieces: [[0, 8, 2, 2], [1, 1, 0, 3]] }, z: z => z }], 0)).toBeNull();
    expect(segmentDistance(4.998, 0, [5, -4], [5, 4])).toBeCloseTo(0.002, 9);
    expect(segmentDistance(5, 6, [5, -4], [5, 4])).toBeCloseTo(2, 9);
  });
});

describe('the overlays', () => {
  it('nothing without finishes, without surfaces or without a library', () => {
    expect(mount().overlay('L1')).toBeUndefined();
    expect(mount({ project: { finishes: { on: true }, surfaces: null } }).overlay('L1')).toBeUndefined();
    expect(mount({ project: { finishes: { on: true }, library: null } }).overlay('L1')).toBeUndefined();
  });
  it('on: every room by its name rule (a key the library lacks shows nothing), merged per finish, not in any pick list', () => {
    const { ctx, scene, named, meshes, changes } = mount({ project: { finishes: { on: true } } });
    expect(named('L1')).toEqual([
      'L1 finishes ceiling white-paint',                         // the office has a ceiling; the bathroom not
      'L1 finishes floor grey-tile', 'L1 finishes floor oak',
      'L1 finishes walls white-paint',                           // the office's walls; the bathroom's 'white-tile' is unknown
    ]);
    expect(named('L2')).toEqual(['L2 finishes floor light-concrete']);
    const f1 = ctx.floorByKey.get('L1')!;
    for (const m of meshes('L1')) {
      expect(f1.walkables.includes(m) || f1.colliders.includes(m)).toBe(false);
      expect(m.material).toBe(meshes('L1').concat(meshes('L2')).find(x => (x.material as { name: string }).name === (m.material as { name: string }).name)!.material);
    }
    const floorMat = meshes('L1').find(m => m.name.endsWith('floor oak'))!.material as unknown as { color: Color; roughness: number; polygonOffsetFactor: number };
    expect([`#${floorMat.color.getHexString()}`, floorMat.roughness, floorMat.polygonOffsetFactor]).toEqual(['#b48a5a', 0.55, -2]);
    const floor = meshes('L1').find(m => m.name.endsWith('floor oak'))!;
    floor.geometry.computeBoundingBox();
    expect(floor.geometry.boundingBox!.max.y).toBeCloseTo(FLOOR_LIFT, 9);
    expect(scene.edits()).toEqual({ finishes: { on: true } });
    expect(changes).toEqual([]);
    const shown = scene as unknown as { setLibrary(l: ViewerLibrary | null): void };
    shown.setLibrary({ ...LIB, materials: [...LIB.materials, { key: 'white-tile', name: 'White tile', colour: '#eef0ee', roughness: 0.3 }] });
    expect(named('L1')).toContain('L1 finishes walls white-tile');
    shown.setLibrary(null);
    expect(named('L1')).toEqual([]);
  });
  it('the record over the rows: a room\'s own finishes, a feature wall; unmatched entries kept in the edits', () => {
    const finishes: Finishes = { on: true,
      rooms: [{ floor: 'L1', at: at(-1, 1), floorFinish: 'oak', ceilingFinish: 'grey-tile' }, { floor: 'L2', at: at(3, 0), floorFinish: 'oak' }],
      faces: [{ floor: 'L1', at: at(4.997, 0.02), n: [-1, 0.01], finish: 'grey-tile' }] };
    const { scene, named } = mount({ project: { finishes } });
    // the bathroom's floor and the office's floor are both oak now (one mesh); the office's one face is the feature wall; the
    // bathroom has no ceiling (its ceilingFinish shows nothing) and its walls' 'white-tile' is unknown; the L2 entry matches nothing
    expect(named('L1')).toEqual(['L1 finishes ceiling white-paint', 'L1 finishes floor oak', 'L1 finishes walls grey-tile']);
    expect((scene as unknown as { edits(): unknown }).edits()).toEqual({ finishes });
  });
  it('floors with the Plates tick, ceilings in Walk and Ghost with the Ceilings tick, nothing while the replay runs', () => {
    const { ctx, meshes } = mount({ project: { finishes: { on: true } } });
    const part = (p: string) => meshes('L1').filter(m => m.userData.finishes === p).map(m => m.visible);
    ctx.visibility.setToggle('ceilings', true);
    ctx.visibility.setToggle('plates', true);
    expect([part('floor'), part('ceiling'), part('walls')]).toEqual([[true, true], [false], [true]]);
    ctx.modes.setMode('ghost');
    expect(part('ceiling')).toEqual([true]);
    ctx.visibility.setToggle('plates', false);
    expect(part('floor')).toEqual([false, false]);
    ctx.visibility.setToggle('plates', true);
    (ctx as { replay: unknown }).replay = { phase: 'play' };
    ctx.bus.emit('replayPhase', { phase: 'play' });
    expect([part('floor'), part('ceiling'), part('walls')]).toEqual([[false, false], [false], [false]]);
    (ctx as { replay: unknown }).replay = { phase: 'done' };
    ctx.bus.emit('replayPhase', { phase: 'done' });
    expect(part('walls')).toEqual([true]);
  });
  it('wall pieces follow the wall height: scaled without a ceiling, cut at it with one', () => {
    const finishes: Finishes = { on: true, faces: [{ floor: 'L1', at: at(-2.5175, -3.997), n: [0, 1], finish: 'oak' }] };
    const { ctx, meshes } = mount({ project: { finishes } });
    const top = (name: string) => { const m = meshes('L1').find(x => x.name === name)!; m.geometry.computeBoundingBox(); return +m.geometry.boundingBox!.max.y.toFixed(6); };
    expect([top('L1 finishes walls oak'), top('L1 finishes walls white-paint')]).toEqual([3, 2.7]);
    ctx.heights.apply({ L1: { level: 0, height: 4.5 } });
    expect([top('L1 finishes walls oak'), top('L1 finishes walls white-paint')]).toEqual([4.5, 2.7]);
    ctx.heights.apply({ L1: { level: 0, height: 2.4 } });
    expect([top('L1 finishes walls oak'), top('L1 finishes walls white-paint')]).toEqual([2.4, 2.4]);
  });
  it('setEdits turns them off and on, with no event; the light is read the same way', () => {
    const { scene, overlay, changes } = mount();
    scene.setEdits({ finishes: { on: true }, light: { mode: 'day', north: 370, hour: 12.3 } });
    expect(overlay('L1')).toBeDefined();
    expect(scene.edits()).toEqual({ finishes: { on: true }, light: { mode: 'day', north: 10, hour: 12.25 } });
    scene.setEdits({});
    expect(overlay('L1')).toBeUndefined();
    expect(scene.edits()).toEqual({});
    expect(changes).toEqual([]);
  });
});

describe('the room and face pick (staff, Orbit)', () => {
  function aim(ctx: TestContext, from: [number, number, number], to: [number, number, number]) {
    vi.spyOn(ctx.canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON() {} } as DOMRect);
    ctx.camera.aspect = 800 / 600;
    ctx.camera.position.set(...from);
    ctx.camera.lookAt(...to);
    ctx.camera.updateProjectionMatrix();
    ctx.camera.updateMatrixWorld(true);
    ctx.canvas.dispatchEvent(new MouseEvent('click', { clientX: 400, clientY: 300, button: 0, detail: 1, bubbles: true }));
  }
  it('a floor gives its room\'s key; a wall piece its face; a wall of the building nothing', () => {
    const { ctx, picks } = mount({ project: { finishes: { on: true } } });
    aim(ctx, [2.5, 20, 2.01], [2.5, 0, 2]);                      // the office (model y = -2)
    aim(ctx, [-2.5, 20, 0.01], [-2.5, 0, 0]);                    // L2's slab over the bathroom: the store
    aim(ctx, [2, 1.5, 0], [6, 1.5, 0]);                          // the office's east wall at its window (y = 0): the wall, nothing
    aim(ctx, [2, 1.5, -2], [6, 1.5, -2]);                        // the office's east wall, from inside (y = 2)
    aim(ctx, [8, 1.5, 0], [0, 1.5, 0]);                          // the east wall from outside: the wall, nothing
    expect(picks).toEqual([
      { floor: 'L1', at: at(2.5, -2) },
      { floor: 'L2', at: at(-2.5, 0) },
      { floor: 'L1', at: at(2.5, -2), face: { at: at(4.997, 0), n: [-1, 0] } },
    ]);
  });
  it('not for clients, not in Walk, not on a double-click', () => {
    const client = mount({ staff: false, project: { finishes: { on: true } } });
    aim(client.ctx, [2.5, 20, 2.01], [2.5, 0, 2]);
    expect(client.picks).toEqual([]);
    const { ctx, picks } = mount({ project: { finishes: { on: true } } });
    ctx.canvas.dispatchEvent(new MouseEvent('click', { clientX: 400, clientY: 300, button: 0, detail: 2 }));
    ctx.modes.setMode('ghost');
    aim(ctx, [2.5, 20, 2.01], [2.5, 0, 2]);
    expect(picks).toEqual([]);
  });
});

describe('the light', () => {
  const lights = (ctx: TestContext) => ({
    hemi: ctx.scene.children.find(o => (o as HemisphereLight).isHemisphereLight) as HemisphereLight,
    sun: ctx.scene.children.find(o => (o as DirectionalLight).isDirectionalLight) as DirectionalLight,
    lamps: ctx.scene.children.filter(o => (o as PointLight).isPointLight) as PointLight[],
  });
  const state = (ctx: TestContext) => {
    const { hemi, sun, lamps } = lights(ctx);
    return {
      bg: (ctx.scene.background as Color).getHex(), env: ctx.scene.environment, hemi: [hemi.intensity, hemi.color.getHex(), hemi.groundColor.getHex()],
      sun: [sun.intensity, sun.color.getHex(), ...sun.position.toArray(), ...sun.target.position.toArray(), sun.castShadow],
      lamps: lamps.filter(l => l.visible).length,
      flags: ctx.floors.flatMap(f => f.group.children).filter(o => (o as Mesh).isMesh && ((o as Mesh).castShadow || (o as Mesh).receiveShadow)).length,
    };
  };
  it('the sun\'s path: east at 6:00, south and 75 degrees up at noon, west at 18:00; turned by north', () => {
    expect([sunAt(6), sunAt(12), sunAt(18)]).toEqual([{ azimuth: 90, height: 0 }, { azimuth: 180, height: 75 }, { azimuth: 270, height: expect.closeTo(0, 9) }]);
    const v = (x: Vector3) => x.toArray().map(n => +n.toFixed(6) + 0);
    expect(v(sunDirection(0, 6))).toEqual([1, 0, 0]);              // east: the model's +x
    expect(v(sunDirection(0, 18))).toEqual([-1, 0, 0]);
    const e = 75 * Math.PI / 180;
    expect(v(sunDirection(0, 12))).toEqual([0, +Math.sin(e).toFixed(6), +Math.cos(e).toFixed(6)]);   // south: the model's -y
    expect(v(sunDirection(90, 12))).toEqual([+Math.cos(e).toFixed(6), +Math.sin(e).toFixed(6), 0]);  // the drawing's up is east
  });
  it('As built changes nothing; Daylight dims the sky light and places the sun; back to As built exactly', () => {
    const { ctx, scene } = mount({ project: { finishes: { on: true } } });
    const before = state(ctx);
    expect(before).toMatchObject({ hemi: [1.6, 0xffffff, 0xe4dfd6], sun: [1.6, 0xffffff, -20, 40, 15, 0, 0, 0, false], lamps: 0, flags: 0 });
    scene.setEdits({ finishes: { on: true }, light: { mode: 'day', north: 0, hour: 12 } });
    const { hemi, sun } = lights(ctx);
    expect(hemi.intensity).toBe(DAY.hemi);
    expect(sun.intensity).toBeCloseTo(DAY.sunLow + (DAY.sunHigh - DAY.sunLow) * Math.sin(75 * Math.PI / 180), 9);
    const dir = sun.position.clone().sub(sun.target.position).normalize();
    expect(dir.distanceTo(sunDirection(0, 12))).toBeLessThan(1e-9);
    expect(ctx.scene.environmentIntensity).toBe(DAY.env);
    scene.setEdits({ finishes: { on: true } });
    expect(state(ctx)).toEqual(before);
  });
  it('shadows: opaque meshes cast and receive, the overlays receive only; off puts every flag back', () => {
    const { ctx, scene, meshes } = mount({ project: { finishes: { on: true } } });
    scene.setEdits({ finishes: { on: true }, light: { mode: 'day', north: 30, hour: 9, shadows: true } });
    const { sun } = lights(ctx);
    expect(sun.castShadow).toBe(true);
    expect(sun.shadow.mapSize.toArray()).toEqual([DAY.shadowSize, DAY.shadowSize]);
    const wall = ctx.floorByKey.get('L1')!.rise[0]!.mesh;
    expect([wall.castShadow, wall.receiveShadow]).toEqual([true, true]);
    const floor = meshes('L1').find(m => m.userData.finishes === 'floor')!;
    expect([floor.castShadow, floor.receiveShadow]).toEqual([false, true]);
    scene.setEdits({ finishes: { on: true }, light: { mode: 'day', north: 30, hour: 9 } });
    expect([sun.castShadow, wall.castShadow, wall.receiveShadow, floor.receiveShadow]).toEqual([false, false, false, false]);
  });
  it('Night: a dark sky, the sun out, four lamps at the room spots nearest the orbit target, moved every 10 frames', () => {
    const { ctx, scene } = mount({ project: { finishes: { on: true } } });
    const before = state(ctx);
    ctx.controls.target.set(2.5, 0, 2);                         // over the office
    scene.setEdits({ light: { mode: 'night', north: 0, hour: 12 } });
    const { hemi, sun, lamps } = lights(ctx);
    expect([(ctx.scene.background as Color).getHex(), hemi.intensity, sun.intensity, ctx.scene.environment]).toEqual([NIGHT.sky.getHex(), NIGHT.hemi, 0, null]);
    expect(lamps.length).toBe(NIGHT.lamps);
    const lit = () => lamps.filter(l => l.intensity > 0).map(l => l.position.toArray().map(n => +n.toFixed(3)));
    // three rooms: the office (2.4 m: 0.3 under its 2.7 m ceiling), then the bathroom and the store (3 m walls, L2 at 3.5 m)
    expect(lit()).toEqual([[2.5, 2.4, 2], [-2.5, 2.7, 0], [-2.5, 6.2, 0]]);
    ctx.controls.target.set(-2.5, 6, 0);
    const sm = scene as unknown as { tick(now: number): void };
    for (let i = 0; i < 9; i++) sm.tick(i);
    expect(lit()[0]).toEqual([2.5, 2.4, 2]);
    sm.tick(9);
    expect(lit()[0]).toEqual([-2.5, 6.2, 0]);
    scene.setEdits({});
    expect(state(ctx)).toEqual(before);
    expect(lights(ctx).lamps.every(l => !l.visible)).toBe(true);
  });
  it('Night without rooms: one lamp goes with the camera', () => {
    const { ctx, scene } = mount({ project: { surfaces: null } });
    scene.setEdits({ light: { mode: 'night', north: 0, hour: 12 } });
    const { lamps } = lights(ctx);
    expect(lamps.filter(l => l.intensity > 0).length).toBe(1);
    expect(lamps[0]!.position.distanceTo(ctx.camera.getWorldPosition(new Vector3()))).toBeLessThan(1e-9);
  });
});
