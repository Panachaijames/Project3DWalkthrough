// @vitest-environment happy-dom
// Step FV1 (docs/fv/FV-DESIGN.md FV-2.6; FVA-6, FVA-7): the model layer (src/models/index.ts) on the furniture module of the
// shared test context, with a fake file reader (no WebGL, no network): which box shows which model, the box unseen but
// still a collider and pickable, the model's matrix (R5, R6) through moves, turns, re-kinds and flips, the choices as undo
// steps in the record, the build replay, failed files, the close-up copies, a library swap, the Models tick, the budget,
// dispose; and one real GLB (the scaffold's tiny.glb) through the real reader. Written by the main session, 11 Dec 2026.
import { mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type LineSegments, type Material } from 'three';
import type { FurnitureApi, InternalEvents, ModelChoices, ModelsApi, Placement, ViewerLibrary } from '../../../src/contracts';
import { furnitureHooks, installFurniture } from '../../../src/furniture/index';
import { makeModels, NEAR_EVERY } from '../../../src/models/index';
import { readGlb, type ReadCopy } from '../../../src/models/load';
import { makeTestContext, type TestContext } from '../../harness/context';
import { APP, loadModel } from '../furniture/util';

// ------------------------------------------------------------------------------------------------ the fake files
interface Reads {
  urls: string[]; fail: Set<string>; hold: Map<string, (() => void) | null>; scenes: Map<string, Group>;
  /** Files whose geometry was freed; the signal each read was given. */
  disposed: Set<string>; signals: Map<string, AbortSignal>;
}
const newReads = (): Reads => ({ urls: [], fail: new Set(), hold: new Map(), scenes: new Map(), disposed: new Set(), signals: new Map() });
function fakeScene(url: string, r: Reads): Group {
  const g = new Group();
  g.name = url;
  const geometry = new BoxGeometry(0.5, 0.8, 0.5).translate(0, 0.4, 0);
  geometry.addEventListener('dispose', () => r.disposed.add(url));
  g.add(new Mesh(geometry, new MeshStandardMaterial({ color: 0x777777 })));
  return g;
}
/** A reader that never aborts (a late answer after dispose is the cache's to free). */
const reader = (r: Reads): ReadCopy => (url, signal) => {
  r.urls.push(url);
  r.signals.set(url, signal);
  if (r.fail.has(url)) return Promise.reject(new Error('HTTP 404'));
  const made = () => { const s = fakeScene(url, r); r.scenes.set(url, s); return s; };
  if (!r.hold.has(url)) return Promise.resolve(made());
  return new Promise(resolve => { r.hold.set(url, () => resolve(made())); });
};
const flush = () => new Promise<void>(res => setTimeout(res, 0));

// ------------------------------------------------------------------------------------------------ the library
const MOLLIE = 'm0123456789ab', TABLE = 'm00000000c0de';
const library = (): ViewerLibrary => ({
  models: [
    {
      key: MOLLIE, name: 'Mollie chair', kind: 'seat', families: ['Mollie_Chair_A685_Revit - A685 2'], origin: 'insertion',
      size: [600, 800, 570], copies: { piece: { url: 'blob:piece-mollie', triangles: 5000 }, close: { url: 'blob:close-mollie', triangles: 10000 } },
    },
    {
      key: TABLE, name: 'Working table', kind: 'table', families: [], origin: 'centre', size: [1800, 750, 1000],
      copies: { piece: { url: 'blob:piece-table', triangles: 2000 } },
    },
  ],
  materials: [], nameRules: [],
});

// ------------------------------------------------------------------------------------------------ mounting
let live: TestContext[] = [];
interface Mount { ctx: TestContext; F: Required<FurnitureApi>; M: Required<ModelsApi>; reads: Reads; pieces: InternalEvents['pieces'][] }
function mount(o: { library?: ViewerLibrary | null; placements?: Record<string, Placement>; modelChoices?: ModelChoices; reads?: Reads } = {}): Mount {
  const ctx = makeTestContext({ model: loadModel('mini'), stamp: 'abcdef123456', options: { editBoxes: true } });
  Object.assign(ctx.project, { library: o.library === undefined ? library() : o.library, placements: o.placements ?? null, modelChoices: o.modelChoices ?? null });
  const pieces: InternalEvents['pieces'][] = [];
  ctx.bus.on('pieces', e => pieces.push(e));
  const F = installFurniture(ctx)! as Required<FurnitureApi>;
  ctx.furniture = F;
  const reads = o.reads ?? newReads();
  const M = makeModels(ctx, furnitureHooks.get(ctx)!, reader(reads)) as Required<ModelsApi>;
  ctx.models = M;
  live.push(ctx);
  return { ctx, F, M, reads, pieces };
}
beforeEach(() => { localStorage.clear(); });
afterEach(() => { for (const c of live) c.disposer.dispose(); live = []; localStorage.clear(); vi.restoreAllMocks(); });

const wrapOf = (F: FurnitureApi, id: string): Group | null =>
  (F.meshOf(id)?.children.find(c => c.name.startsWith('model:')) as Group | undefined) ?? null;
const faceOf = (F: FurnitureApi, id: string) => F.meshOf(id)!.material as Material;
const edgeOf = (F: FurnitureApi, id: string) => (F.meshOf(id)!.children[0] as LineSegments).material as Material;
const shownUrl = (F: FurnitureApi, id: string) => wrapOf(F, id)?.children[0]?.name ?? null;
/** The model's matrix in its floor group's frame (box local . wrap). */
const inGroup = (F: FurnitureApi, id: string) => new Matrix4().multiplyMatrices(F.meshOf(id)!.matrix, wrapOf(F, id)!.matrix);
/** T(plan x, y up, -plan y) . Ry(turn) . diag(mx, 1, my), the frame in a floor group. */
function frameMatrix(x: number, y: number, up: number, turn: number, mx: number, my: number): Matrix4 {
  return new Matrix4().compose(new Vector3(x, up, -y), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn * Math.PI / 180), new Vector3(mx, 1, my));
}
function expectMatrix(a: Matrix4, b: Matrix4): void {
  a.elements.forEach((v, i) => expect(v, `element ${i}`).toBeCloseTo(b.elements[i]!, 9));
}
const OFF = [1, 2] as const;                                         // the mini model's offset

describe('which box shows which model', () => {
  it('shows the library model on every box of its family; the box stays, unseen, a collider and pickable', async () => {
    const { ctx, F, M } = mount();
    const before = Object.fromEntries(F.pieces().map(p => [p.id, p.blocking]));
    const kindFace = faceOf(F, 'L1-seat-001');
    await flush();
    for (const id of ['L1-seat-001', 'L1-seat-002']) {
      const mesh = F.meshOf(id)!;
      expect(wrapOf(F, id)?.name).toBe(`model:${MOLLIE}:${id}`);
      expect(mesh.children[0]!.type).toBe('LineSegments');            // the outline stays first (boxes.ts setKindOf)
      expect(mesh.visible).toBe(true);
      expect(faceOf(F, id).visible).toBe(false);
      expect(edgeOf(F, id).visible).toBe(false);
      expect(wrapOf(F, id)!.matrixAutoUpdate).toBe(false);
    }
    expect(faceOf(F, 'L1-seat-003')).not.toBe(faceOf(F, 'L1-seat-001'));   // another family: its kind's look
    expect(faceOf(F, 'L1-seat-003').visible).toBe(true);
    expect(kindFace.visible).toBe(true);                              // the kind's own material is untouched
    expect(Object.fromEntries(F.pieces().map(p => [p.id, p.blocking]))).toEqual(before);
    expect(ctx.floorByKey.get('L1')!.colliders.includes(F.meshOf('L1-seat-001')!)).toBe(before['L1-seat-001']);
    expect(M.infoOf('L1-seat-001')).toEqual({ key: MOLLIE, name: 'Mollie chair', from: 'library', by: 'box', state: 'shown', flipped: false });
    expect(M.infoOf('L1-seat-003')).toEqual({ key: 'box', name: null, from: 'none', by: null, state: 'box', flipped: false });
    expect(M.infoOf('no-such-box')).toBeNull();
  });

  it('asks for each file once, however many boxes show it', async () => {
    const { reads } = mount();
    await flush();
    expect(reads.urls).toEqual(['blob:piece-mollie']);
  });

  it('shows nothing without a library, and boxes only (as before FV) when the project has none', async () => {
    const { F, reads } = mount({ library: null });
    await flush();
    expect(reads.urls).toEqual([]);
    expect(F.pieces().every(p => !wrapOf(F, p.id))).toBe(true);
  });
});

describe('where the model stands (R5, R6)', () => {
  const placements = { 'L1-seat-001': { x: 2.1, y: 3.05, turn: 10, variant: 'mirrorY' as const } };

  it('stands on the INSERT point with its turn, mirrored by the variant', async () => {
    const { F } = mount({ placements });
    await flush();
    const z0 = F.pieces().find(p => p.id === 'L1-seat-001')!.z0;
    expectMatrix(inGroup(F, 'L1-seat-001'), frameMatrix(2.1 - OFF[0], 3.05 - OFF[1], z0, 10, 1, -1));
    expect(inGroup(F, 'L1-seat-001').determinant()).toBeLessThan(0);
    expect(F.meshOf('L1-seat-001')!.scale.toArray()).not.toEqual([1, 1, 1]);   // the box is scaled; the model is not
  });

  it('follows a moved and turned box (R6), and a re-kind keeps the model and the box unseen', async () => {
    const { F, M } = mount({ placements });
    await flush();
    const z0 = F.pieces().find(p => p.id === 'L1-seat-001')!.z0;
    expect(F.setPlace(['L1-seat-001'], { dx: 1, dy: 0 })).toEqual(['L1-seat-001']);
    expectMatrix(inGroup(F, 'L1-seat-001'), frameMatrix(3.1 - OFF[0], 3.05 - OFF[1], z0, 10, 1, -1));
    // turned 0 -> 90 about its centre (3, 3): the INSERT point 0.1, 0.05 from it turns to -0.05, 0.1
    expect(F.setPlace(['L1-seat-001'], { x: 3, y: 3, rot: 90, w: 0.6, d: 0.57 })).toEqual(['L1-seat-001']);
    expectMatrix(inGroup(F, 'L1-seat-001'), frameMatrix(2.95 - OFF[0], 3.1 - OFF[1], z0, 100, 1, -1));
    expect(F.setKind(['L1-seat-001'], 'table')).toEqual(['L1-seat-001']);
    expect(wrapOf(F, 'L1-seat-001')).not.toBeNull();                 // R1 (3): its family still names the Mollie chair
    expect(faceOf(F, 'L1-seat-001').visible).toBe(false);
    expect(M.infoOf('L1-seat-001')!.by).toBe('insert');
  });

  it('stands on its box when the version has no placement; a centre-origin model on the drawn centre', async () => {
    const { F } = mount({ modelChoices: { pieces: { 'L1-table-002': TABLE } } });
    await flush();
    const p = F.pieces().find(q => q.id === 'L1-table-002')!;
    expectMatrix(inGroup(F, 'L1-table-002'), frameMatrix(4, 2, p.z0, 150, 1, 1));
  });

  it('follows the kind height under it: a computer on a table rises with the table', async () => {
    const { F } = mount({ modelChoices: { kinds: { computer: TABLE } } });
    await flush();
    const before = inGroup(F, 'L1-computer-001').elements[13]!;
    expect(F.setHeight('table', 900)).toBe(true);
    expect(inGroup(F, 'L1-computer-001').elements[13]!).toBeCloseTo(before + 0.15, 9);
  });
});

describe('the choices (FV-2.5) are furniture edits', () => {
  it('a box choice of "box" takes the model off; undo puts it back; the record and the bus carry it', async () => {
    const { F, pieces, ctx } = mount();
    await flush();
    const st = furnitureHooks.get(ctx)!;
    expect(F.chooseModel({ pieces: ['L1-seat-001'] }, 'box')).toBe(true);
    expect(wrapOf(F, 'L1-seat-001')).toBeNull();
    expect(faceOf(F, 'L1-seat-001').visible).toBe(true);
    expect(wrapOf(F, 'L1-seat-002')).not.toBeNull();
    expect(F.edits().modelChoices).toEqual({ pieces: { 'L1-seat-001': 'box' } });
    expect(pieces.at(-1)!.edits?.modelChoices).toEqual({ pieces: { 'L1-seat-001': 'box' } });
    expect(F.chooseModel({ pieces: ['L1-seat-001'] }, 'box')).toBe(false);     // nothing changed
    expect(st.actions!.undo()).toBe(true);
    expect(wrapOf(F, 'L1-seat-001')).not.toBeNull();
    expect(F.edits().modelChoices).toBeUndefined();
  });

  it('a family choice (any spelling) and a kind choice; each one undo step; refusals', async () => {
    const { F, M } = mount();
    expect(F.chooseModel({ family: 'IA_J15_WORKING TABLE - 1400W  1000D 750H' }, TABLE)).toBe(true);
    await flush();
    expect(F.edits().modelChoices).toEqual({ families: { 'ia_j15_workingtable-1400w1000d750h': TABLE } });
    expect([wrapOf(F, 'L1-table-002'), wrapOf(F, 'L2-table-001')].every(Boolean)).toBe(true);
    expect(wrapOf(F, 'L1-table-001')).toBeNull();
    expect(M.infoOf('L1-table-002')!.from).toBe('family');
    expect(F.chooseModel({ kind: 'table' }, TABLE)).toBe(true);
    expect(wrapOf(F, 'L1-table-001')).not.toBeNull();
    expect(M.infoOf('L1-table-001')!.from).toBe('kind');
    expect(F.chooseModel({ kind: 'table' }, null)).toBe(true);
    expect(wrapOf(F, 'L1-table-001')).toBeNull();
    expect(F.chooseModel({ family: 'no such family' }, TABLE)).toBe(false);
    expect(F.chooseModel({ kind: 'no-such-kind' }, TABLE)).toBe(false);
    expect(F.chooseModel({ pieces: ['L1-table-001'] }, 'not a key')).toBe(false);
    expect(F.chooseModel({ pieces: ['nobody'] }, TABLE)).toBe(false);
  });

  it('a chosen key the library lacks: the box shows, the card says gone', async () => {
    const { F, M } = mount();
    expect(F.chooseModel({ pieces: ['L1-plant-001'] }, 'mdeadbeef0001')).toBe(true);
    await flush();
    expect(wrapOf(F, 'L1-plant-001')).toBeNull();
    expect(M.infoOf('L1-plant-001')).toMatchObject({ key: 'box', state: 'gone', from: 'piece' });
  });

  it('keeps only well-formed choices from the project (canonical: forms, live kinds, keys or "box", flips true)', () => {
    const { F } = mount({
      modelChoices: {
        pieces: { 'L9-ghost-001': MOLLIE, 'L1-seat-001': 'not a key', 'L1-seat-003': MOLLIE },
        families: { 'Mollie_Chair_A685_Revit - A685 2': 'box', '  ': TABLE },
        kinds: { 'no-such-kind': 'box', seat: 'mfeedfacecafe' },
        flips: { 'L1-seat-001': true, 'L1-seat-002': 'yes' as unknown as true },
      },
    });
    expect(F.edits().modelChoices).toEqual({
      pieces: { 'L1-seat-003': MOLLIE }, families: { 'mollie_chair_a685_revit-a6852': 'box' }, kinds: { seat: 'mfeedfacecafe' },
      flips: { 'L1-seat-001': true },
    });
  });

  it('a flip mirrors the model against the automatic rule, one undo step', async () => {
    const { F, M, ctx } = mount();
    await flush();
    expect(inGroup(F, 'L1-seat-001').determinant()).toBeGreaterThan(0);
    expect(F.flipModels(['L1-seat-001', 'L1-seat-001', 'nobody'], true)).toEqual(['L1-seat-001']);
    expect(inGroup(F, 'L1-seat-001').determinant()).toBeLessThan(0);
    expect(M.infoOf('L1-seat-001')!.flipped).toBe(true);
    expect(F.flipModels(['L1-seat-001'], true)).toEqual([]);
    expect(furnitureHooks.get(ctx)!.actions!.undo()).toBe(true);
    expect(inGroup(F, 'L1-seat-001').determinant()).toBeGreaterThan(0);
  });

  it('a deleted box loses its model and a restore brings it back', async () => {
    const { F } = mount();
    await flush();
    expect(F.removePiece('L1-seat-001')).toEqual(['L1-seat-001']);
    expect(wrapOf(F, 'L1-seat-001')).toBeNull();
    F.restorePiece('L1-seat-001');
    expect(wrapOf(F, 'L1-seat-001')).not.toBeNull();
  });
});

describe('the build replay, failures, the close-up copy, the library, the Models tick', () => {
  it('takes the models off while the replay runs (the boxes in their kinds\' look) and back at its end, faded looks undone', async () => {
    const { ctx, F } = mount();
    await flush();
    const replay = { phase: 'done' as string };
    (ctx as unknown as { replay: unknown }).replay = replay;
    const mat = (wrapOf(F, 'L1-seat-001')!.children[0]!.children[0] as Mesh).material as MeshStandardMaterial;
    mat.transparent = true; mat.opacity = 0;                          // what the replay's first fade did (apply(0))
    replay.phase = 'settings';
    ctx.bus.emit('replayPhase', { phase: 'settings' });
    expect(wrapOf(F, 'L1-seat-001')).toBeNull();
    expect(faceOf(F, 'L1-seat-001').visible).toBe(true);
    expect([mat.transparent, mat.opacity]).toEqual([false, 1]);
    F.setPlace(['L1-seat-002'], { dx: 0.5, dy: 0 });                  // an edit while it runs hangs nothing
    expect(wrapOf(F, 'L1-seat-002')).toBeNull();
    replay.phase = 'done';
    ctx.bus.emit('replayPhase', { phase: 'done' });
    expect(wrapOf(F, 'L1-seat-001')).not.toBeNull();
    expect(wrapOf(F, 'L1-seat-002')).not.toBeNull();
    expect(faceOf(F, 'L1-seat-001').visible).toBe(false);
  });

  it('a file that fails leaves its boxes, is logged once, and the card says so', async () => {
    const reads = newReads();
    reads.fail.add('blob:piece-mollie');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { F, M } = mount({ reads });
    await flush();
    F.setPlace(['L1-seat-002'], { dx: 0.5, dy: 0 });
    await flush();
    expect(wrapOf(F, 'L1-seat-001')).toBeNull();
    expect(faceOf(F, 'L1-seat-001').visible).toBe(true);
    expect(M.infoOf('L1-seat-001')!.state).toBe('failed');
    expect(warn.mock.calls.filter(c => String(c[0]).includes('did not load')).length).toBe(1);
    expect(reads.urls).toEqual(['blob:piece-mollie']);
    expect(M.shown().triangles).toBe(0);
  });

  it('shows the close-up copy within 2 m of the eye in Walk, the every-piece copy until it loads and in Orbit', async () => {
    const reads = newReads();
    reads.hold.set('blob:close-mollie', null);
    const { ctx, F, M } = mount({ reads });
    await flush();
    const modes = { mode: 'walk' };
    (ctx as unknown as { modes: unknown }).modes = modes;
    const seat = F.meshOf('L1-seat-001')!;
    seat.updateWorldMatrix(true, false);
    // 1.1 m beside seat-001's box and 1.05 m above its top; seat-002 (1 m further along x) is beyond 2 m
    ctx.camera.position.copy(new Vector3().setFromMatrixPosition(seat.matrixWorld)).add(new Vector3(-1.4, 1.5, 0));
    ctx.camera.updateMatrixWorld(true);
    for (let i = 0; i < NEAR_EVERY; i++) M.tick(i);
    expect(reads.urls).toContain('blob:close-mollie');
    expect(shownUrl(F, 'L1-seat-001')).toBe('blob:piece-mollie');     // on its way: the every-piece copy meanwhile
    reads.hold.get('blob:close-mollie')!();
    await flush();
    expect(shownUrl(F, 'L1-seat-001')).toBe('blob:close-mollie');
    expect(shownUrl(F, 'L1-seat-002')).toBe('blob:piece-mollie');     // 1 m further along x and turned: beyond 2 m
    modes.mode = 'orbit';                                             // (the bus 'mode' runs the same check at once)
    for (let i = 0; i < NEAR_EVERY; i++) M.tick(i);
    expect(shownUrl(F, 'L1-seat-001')).toBe('blob:piece-mollie');
  });

  it('a library swap takes off what went and frees its files; null takes every model off', async () => {
    const { F, M, reads } = mount({ modelChoices: { kinds: { table: TABLE } } });
    await flush();
    expect(wrapOf(F, 'L1-table-001')).not.toBeNull();
    const lib = library();
    lib.models = lib.models.filter(m => m.key !== TABLE);
    M.setLibrary(lib);
    expect(wrapOf(F, 'L1-table-001')).toBeNull();
    expect(wrapOf(F, 'L1-seat-001')).not.toBeNull();
    expect(reads.disposed.has('blob:piece-table')).toBe(true);
    expect(reads.disposed.has('blob:piece-mollie')).toBe(false);
    expect(M.infoOf('L1-table-001')!.state).toBe('gone');
    M.setLibrary(null);
    expect(F.pieces().every(p => !wrapOf(F, p.id))).toBe(true);
  });

  it('the Models tick off shows the boxes, on shows the models again (not saved)', async () => {
    const { F, M, pieces } = mount();
    await flush();
    const events = pieces.length;
    M.setVisible(false);
    expect(M.visible).toBe(false);
    expect(wrapOf(F, 'L1-seat-001')).toBeNull();
    expect(M.shown()).toEqual({ triangles: 0, heaviest: null });
    M.setVisible(true);
    expect(wrapOf(F, 'L1-seat-001')).not.toBeNull();
    expect(pieces.length).toBe(events);
  });

  it('the budget: the structure, the plain boxes (12 each) and the models\' every-piece copies', async () => {
    const { F } = mount();
    await flush();
    const b = F.budget();
    const plain = F.pieces().filter(p => !['L1-seat-001', 'L1-seat-002'].includes(p.id)).length;
    expect(b).toEqual({ structure: b.structure, furniture: plain * 12 + 2 * 5000, limit: 2_000_000, heaviest: { name: 'Mollie chair', triangles: 10000 } });
    expect(Number.isInteger(b.structure) && b.structure >= 0).toBe(true);
  });

  it('the offline file\'s models (FV-2.9): each shown model once with its copies\' bytes, the Models tick aside', async () => {
    const lib = library();
    lib.models[0]!.copies.piece.bytes = 120_000;
    lib.models[0]!.copies.close!.bytes = 340_000;
    lib.models[1]!.copies.piece.bytes = 50_000;
    const { F, M } = mount({ library: lib });
    await flush();
    expect(F.modelFiles()).toEqual({ models: 1, bytes: 120_000, closeBytes: 340_000 });     // two chairs, one model
    M.setVisible(false);
    expect(F.modelFiles()).toEqual({ models: 1, bytes: 120_000, closeBytes: 340_000 });     // the file does not follow the tick
    M.setVisible(true);
    expect(F.chooseModel({ kind: 'table' }, TABLE)).toBe(true);
    expect(F.modelFiles()).toEqual({ models: 2, bytes: 170_000, closeBytes: 340_000 });     // a table copy has no close-up
    expect(F.chooseModel({ pieces: ['L1-seat-001', 'L1-seat-002'] }, 'box')).toBe(true);
    expect(F.modelFiles()).toEqual({ models: 1, bytes: 50_000, closeBytes: 0 });
    const none = mount({ library: null });
    expect(none.F.modelFiles()).toEqual({ models: 0, bytes: 0, closeBytes: 0 });
  });

  it('dispose aborts what is loading and frees a late file at once', async () => {
    const reads = newReads();
    reads.hold.set('blob:piece-mollie', null);
    const { ctx } = mount({ reads });
    const release = reads.hold.get('blob:piece-mollie')!;
    ctx.disposer.dispose();
    expect(reads.signals.get('blob:piece-mollie')!.aborted).toBe(true);
    release();                                                       // the answer comes anyway, after the viewer went
    await flush();
    expect(reads.disposed.has('blob:piece-mollie')).toBe(true);
  });
});

describe('the real reader', () => {
  it('parses a GLB (the scaffold\'s tiny.glb) from a data: URL into a scene', async () => {
    const { makeAll } = await import(path.join(APP, 'tools/fv/make-test-glb.mjs')) as { makeAll(dir: string): unknown };
    const dir = path.join(process.env.WT_TMP || os.tmpdir(), `wt-fv1-glb-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    makeAll(dir);
    const bytes = readFileSync(path.join(dir, 'tiny.glb'));
    const url = `data:model/gltf-binary;base64,${bytes.toString('base64')}`;
    const scene = await readGlb(url, new AbortController().signal);
    const meshes: Mesh[] = [];
    scene.traverse(o => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
    expect(meshes.length).toBe(1);
    expect(meshes[0]!.geometry.index!.count / 3).toBe(12);
  });
});
