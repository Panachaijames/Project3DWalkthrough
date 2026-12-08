// @vitest-environment happy-dom
// The viewer step BE1 (docs/boxes/BE-DESIGN.md BE-2.3 - 2.7, BE-9.1, BE-9.4; BEA-2, BEA-3, BEA-4, BEA-5, BEA-6, BEA-10): the
// furniture module's state from the derived view on the shared test context: the record the project carries, every write
// of the FurnitureApi (kinds, names, places, added boxes), followers, floors, colliders and 'late' lists, the undo of every
// edit kind in order, the host's plain and undoable sets, the events, the CSV, the outlines and the client's legend.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Color, type Group, type LineSegments, type MeshStandardMaterial } from 'three';
import type { AddedBox, BuiltModel, FurnitureApi, FurnitureEdits, InternalEvents, ResolvedOptions, ViewerEvents } from '../../../src/contracts';
import { installFurniture } from '../../../src/furniture/index';
import { furnitureCsv } from '../../../src/furniture/logic';
import { bridgeEvents } from '../../../src/viewer';
import { makeTestContext, type TestContext } from '../../harness/context';
import { loadModel } from './util';

let live: TestContext[] = [];
interface Mount { ctx: TestContext; F: Required<FurnitureApi>; pieces: InternalEvents['pieces'][]; boxes: ViewerEvents['boxeschange'][] }
function mount(model: BuiltModel = loadModel('mini'), o: { options?: Partial<ResolvedOptions>; project?: Record<string, unknown> } = {}): Mount {
  const ctx = makeTestContext({ model, stamp: 'abcdef123456', options: o.options ?? { editBoxes: true } });
  Object.assign(ctx.project, o.project ?? {});
  const pieces: InternalEvents['pieces'][] = [], boxes: ViewerEvents['boxeschange'][] = [];
  ctx.bus.on('pieces', e => pieces.push(e));
  bridgeEvents(ctx.bus, ctx.events);
  ctx.events.on('boxeschange', e => boxes.push(e));
  const F = installFurniture(ctx)! as Required<FurnitureApi>;
  ctx.furniture = F;
  live.push(ctx);
  return { ctx, F, pieces, boxes };
}
beforeEach(() => { localStorage.clear(); });
afterEach(() => { for (const c of live) c.disposer.dispose(); live = []; localStorage.clear(); vi.restoreAllMocks(); });

const OFF = [1, 2] as const;                                         // the mini model's offset: drawing = model + offset
const piece = (F: FurnitureApi, id: string) => F.pieces().find(p => p.id === id)!;
const kind = (F: FurnitureApi, key: string) => F.kinds().find(k => k.key === key);
const q = <T extends Element = HTMLElement>(ctx: TestContext, sel: string) => ctx.ui.root.querySelector<T & Element>(sel) as unknown as T;
const rowLabel = (ctx: TestContext, key: string) => q(ctx, `[data-wt=furniture-row][data-kind="${key}"] [data-wt=kind-label]`)?.textContent ?? null;
const undo = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true }));
const colour = (F: FurnitureApi, id: string) => '#' + (F.meshOf(id)!.material as MeshStandardMaterial).color.getHexString();
const inLists = (ctx: TestContext, F: FurnitureApi, id: string) => Object.fromEntries(ctx.floors.map(f => [f.key, {
  group: F.meshOf(id)?.parent === f.group, late: f.late.includes(F.meshOf(id)!), collider: f.colliders.includes(F.meshOf(id)!),
}]));
/** The record without its counter (an undo never lowers lastAdded). */
const noCount = (e: FurnitureEdits) => { const { lastAdded: _l, ...rest } = e; void _l; return rest; };

describe('the record the project carries (BE-9.1)', () => {
  it('re-kinded, named, placed and added boxes and renamed kinds are shown at once; odd entries are ignored', () => {
    const { ctx, F } = mount(undefined, { project: {
      kindEdits: { seat: { label: 'Guest chair', colour: '#123456' }, nothing: { label: 'x' } },
      addedKinds: [{ key: 'custom-1', label: 'Locker', colour: '#16a085', height: 1800, base: 0, onTop: false, support: false, blocks: true }],
      addedBoxes: [{ id: 'L1-custom-1-901', floor: 'L1', kind: 'custom-1', x: 9, y: 9, rot: 0, w: 0.5, d: 0.5, by: 'app' }, { id: 'odd' }],
      pieceEdits: { 'L1-seat-001': { name: 'Boss', place: { x: 3, y: 4, rot: 90, w: 0.6, d: 0.57 } }, 'L1-seat-003': { kind: 'custom-1' }, 'L9-x': { removed: true } },
      lastAdded: { 'L1-custom-1': 901, custom: 1 },
    } });
    expect(kind(F, 'seat')).toMatchObject({ label: 'Guest chair', colour: '#123456', count: 3 });
    expect(kind(F, 'custom-1')).toMatchObject({ label: 'Locker', added: true, count: 2, height: 1800, defaultHeight: 1800 });
    expect(kind(F, 'seat')!.added).toBeUndefined();
    expect(rowLabel(ctx, 'seat')).toBe('Guest chair (3)');
    expect(rowLabel(ctx, 'custom-1')).toBe('Locker (2)');
    const rows = [...ctx.ui.root.querySelectorAll('[data-wt=furniture-row]')].map(r => r.getAttribute('data-kind'));
    expect(rows.at(-1)).toBe('custom-1');                              // added kinds after the model's
    expect(piece(F, 'L1-seat-001')).toMatchObject({ name: 'Boss', placed: true, x: 2, y: 2, rot: 90, approach: [] });
    expect(piece(F, 'L1-custom-1-901')).toMatchObject({ added: 'app', kind: 'custom-1', x: 8, y: 7, family: '', note: 'added by hand' });
    expect(colour(F, 'L1-seat-002')).toBe('#123456');
    expect(colour(F, 'L1-seat-003')).toBe('#16a085');
    expect(inLists(ctx, F, 'L1-custom-1-901').L1).toEqual({ group: true, late: true, collider: true });
    expect(F.meshOf('L1-custom-1-901')!.scale.y).toBeCloseTo(1.8, 9);
    expect(F.edits()).toEqual({
      pieceEdits: { 'L1-seat-001': { name: 'Boss', place: { x: 3, y: 4, rot: 90, w: 0.6, d: 0.57 } }, 'L1-seat-003': { kind: 'custom-1' } },
      kindEdits: { seat: { label: 'Guest chair', colour: '#123456' } },
      addedKinds: [{ key: 'custom-1', label: 'Locker', colour: '#16a085', height: 1800, base: 0, onTop: false, support: false, blocks: true }],
      addedBoxes: [{ id: 'L1-custom-1-901', floor: 'L1', kind: 'custom-1', x: 9, y: 9, rot: 0, w: 0.5, d: 0.5, by: 'app' }],
      lastAdded: { 'L1-custom-1': 901, custom: 1 },
    });
  });
  it('a project without edits gives the record {} and BX\'s pieces and kinds, key for key', () => {
    const plain = mount(undefined, { options: {} }), staff = mount();
    expect(staff.F.edits()).toEqual({});
    expect(staff.F.pieces()).toEqual(plain.F.pieces());
    expect(staff.F.kinds()).toEqual(plain.F.kinds());
    expect(staff.F.pieces().some(p => 'name' in p || 'added' in p || 'placed' in p || 'follows' in p)).toBe(false);
  });
});

describe('kinds: re-kind, new kind, rename, recolour (BE-2.3; BEA-2)', () => {
  it('setKind: the box takes the kind\'s colour, height, row and count; a built-in kind the version lacks becomes an added kind; unknown: []', () => {
    const { ctx, F, boxes } = mount();
    expect(F.setKind(['L1-seat-001'], 'cabinet')).toEqual(['L1-seat-001']);
    expect(colour(F, 'L1-seat-001')).toBe('#2f7fc1');
    expect(F.meshOf('L1-seat-001')!.scale.y).toBeCloseTo(0.9, 9);
    expect(F.meshOf('L1-seat-001')!.name).toBe('furn:cabinet:L1-seat-001');
    expect(rowLabel(ctx, 'seat')).toBe('Chair / stool (3)');
    expect(rowLabel(ctx, 'cabinet')).toBe('Cabinet / casework (3)');
    expect(F.setKind(['L1-seat-002'], 'sofa')).toEqual(['L1-seat-002']);
    expect(kind(F, 'sofa')).toMatchObject({ label: 'Sofa / armchair', added: true, count: 1 });
    expect(F.edits().addedKinds).toEqual([{ key: 'sofa', label: 'Sofa / armchair', colour: '#ffb347', height: 800, base: 0, onTop: false, support: false, blocks: true }]);
    expect(F.setKind(['L1-seat-002'], 'ufo')).toEqual([]);
    expect(F.setKind(['L1-seat-002'], 'sofa')).toEqual([]);               // already
    expect(boxes.map(b => b.source)).toEqual(['edited', 'edited']);
    expect(boxes[1]!.edits!.pieceEdits).toEqual({ 'L1-seat-001': { kind: 'cabinet' }, 'L1-seat-002': { kind: 'sofa' } });
    undo();                                                            // the sofa goes, and its row with it
    expect(kind(F, 'sofa')).toBeUndefined();
    expect(q(ctx, '[data-wt=furniture-row][data-kind="sofa"]')).toBeNull();
    expect(F.setKind(['L1-seat-001'], 'seat')).toEqual(['L1-seat-001']); // back to its own: no kind edit left
    expect(F.edits()).toEqual({});
  });
  it('a stool re-kinded to a kind that does not stop Walk leaves the colliders; the kind\'s tick follows', () => {
    const { ctx, F } = mount();
    expect(inLists(ctx, F, 'L1-seat-001').L1!.collider).toBe(true);
    F.setKind(['L1-seat-001'], 'curtain');
    expect(inLists(ctx, F, 'L1-seat-001').L1!.collider).toBe(false);
    expect(piece(F, 'L1-seat-001')).toMatchObject({ kind: 'curtain', blocking: false });
  });
  it('addKind: custom-<n> with the label and colour, height, base and flags of the kind given; refused: magenta, a long or empty label', () => {
    const { ctx, F } = mount();
    F.setHeight('table', 720);
    expect(F.addKind('Manager desk', '#16A085', 'table')).toBe('custom-1');
    expect(kind(F, 'custom-1')).toMatchObject({ label: 'Manager desk', colour: '#16a085', height: 720, count: 0, added: true });
    expect(F.edits().addedKinds![0]).toEqual({ key: 'custom-1', label: 'Manager desk', colour: '#16a085', height: 720, base: 0, onTop: false, support: true, blocks: true });
    expect(F.edits().lastAdded).toEqual({ custom: 1 });
    expect(rowLabel(ctx, 'custom-1')).toBe('Manager desk (0)');           // a row at 0
    expect(F.addKind('Pink', '#ff2bd6')).toBeNull();
    expect(F.addKind('x'.repeat(41), '#123456')).toBeNull();
    expect(F.addKind('   ', '#123456')).toBeNull();
    expect(F.addKind('Other', '#12345')).toBeNull();
    F.setKind(['L1-table-002'], 'custom-1');
    expect(piece(F, 'L1-table-002').kind).toBe('custom-1');
    undo(); undo();                                                     // the kind goes; the counter stays (never reused)
    expect(kind(F, 'custom-1')).toBeUndefined();
    expect(F.addKind('Again', '#123456')).toBe('custom-2');
  });
  it('editKind: rename and recolour a model kind (legend, boxes, CSV); \'\' gives back the drawing\'s name; an added kind is renamed in its row', () => {
    const { ctx, F } = mount();
    expect(F.editKind('seat', { label: '  Guest chair ' })).toBe(true);
    expect(rowLabel(ctx, 'seat')).toBe('Guest chair (4)');
    expect(F.csv().split('\r\n').find(l => l.startsWith('L1-seat-001,'))!.split(',')[3]).toBe('Guest chair');
    expect(F.editKind('seat', { colour: '#ABCDEF' })).toBe(true);
    expect(colour(F, 'L1-seat-001')).toBe('#abcdef');
    expect((F.meshOf('L1-seat-001')!.children[0] as LineSegments).material).toBeDefined();
    const edge = ((F.meshOf('L1-seat-001')!.children[0] as LineSegments).material as unknown as { color: Color }).color;
    expect(edge.equals(new Color('#abcdef').multiplyScalar(0.4))).toBe(true);
    expect(q<HTMLElement>(ctx, '[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-swatch]').style.background).toMatch(/abcdef|171, 205, 239/);
    expect(F.edits().kindEdits).toEqual({ seat: { label: 'Guest chair', colour: '#abcdef' } });
    expect(F.editKind('seat', { colour: '#ff2bd6' })).toBe(false);
    expect(F.editKind('seat', { label: 'x'.repeat(41) })).toBe(false);
    expect(F.editKind('seat', { label: 'a\u0007b' })).toBe(false);
    expect(F.editKind('nothing', { label: 'x' })).toBe(false);
    expect(F.editKind('seat', { label: '' })).toBe(true);
    expect(rowLabel(ctx, 'seat')).toBe('Chair / stool (4)');
    expect(F.editKind('seat', { colour: '#e07b00' })).toBe(true);            // the drawing's colour: no edit left
    expect(F.edits()).toEqual({});
    const key = F.addKind('Locker', '#16a085')!;
    expect(F.editKind(key, { label: 'Lockers', colour: '#2c3e50' })).toBe(true);
    expect(F.edits().addedKinds![0]).toMatchObject({ key, label: 'Lockers', colour: '#2c3e50' });
    expect(F.edits().kindEdits).toBeUndefined();
    expect(F.editKind(key, { label: '' })).toBe(false);                  // an added kind has no drawing name
  });
});

describe('names (BE-2.4; BEA-4)', () => {
  const HOSTILE = '" \\ <img src=x onerror=alert(1)> =cmd|\' /C calc\'!A0';
  it('a name shows in pieces(), the hover tip\'s data and the CSV\'s trailing name column (guarded); 61 characters, a control character: refused; \'\' takes it away', () => {
    const { F } = mount();
    expect(F.setName('L1-seat-001', HOSTILE)).toBe(true);
    expect(piece(F, 'L1-seat-001').name).toBe(HOSTILE);
    const csv = F.csv(), head = csv.split('\r\n')[0]!;
    expect(head.endsWith(',note,name')).toBe(true);
    expect(csv).toContain(',""" \\ <img src=x onerror=alert(1)> =cmd|\' /C calc\'!A0"\r\n');
    expect(F.setName('L1-seat-002', 'x'.repeat(61))).toBe(false);
    expect(F.setName('L1-seat-002', 'x'.repeat(60))).toBe(true);
    expect(F.setName('L1-seat-002', 'a\u0000b')).toBe(false);
    expect(F.setName('nothing', 'x')).toBe(false);
    expect(F.setName('L1-seat-002', '   ')).toBe(true);
    expect(piece(F, 'L1-seat-002').name).toBeUndefined();
    expect(F.setName('L1-seat-003', '=SUM(A1)')).toBe(true);
    expect(F.csv().split('\r\n').find(l => l.startsWith('L1-seat-003,'))!.endsWith(",'=SUM(A1)")).toBe(true);
    F.setName('L1-seat-001', ''); F.setName('L1-seat-003', '');
    expect(F.csv().split('\r\n')[0]!.endsWith(',note')).toBe(true);     // no name, no column: 18 columns as before
  });
});

describe('places: move, turn, size, back to the drawing, floors, followers (BE-2.6; BEA-6)', () => {
  it('a shift moves the box; a turn and the sides keep its centre; Back to the drawing takes the place away', () => {
    const { F } = mount();
    expect(F.setPlace(['L1-seat-001'], { dx: 1, dy: -0.5 })).toEqual(['L1-seat-001']);
    expect(piece(F, 'L1-seat-001')).toMatchObject({ x: 2, y: 0.5, placed: true });
    expect(F.meshOf('L1-seat-001')!.position.x).toBeCloseTo(2, 9);
    expect(F.meshOf('L1-seat-001')!.position.z).toBeCloseTo(-0.5, 9);
    const at = { x: 3, y: 2.5, rot: 0, w: 0.6, d: 0.57 };
    expect(F.setPlace(['L1-seat-001'], { ...at, rot: 90 })).toEqual(['L1-seat-001']);
    expect(F.meshOf('L1-seat-001')!.rotation.y).toBeCloseTo(Math.PI / 2, 9);
    F.setPlace(['L1-seat-001'], { ...at, rot: 90, w: 0.5, d: 1.2 });       // d > w: swapped, +90: its real turn 180 (no fold since WO-4)
    expect(F.edits().pieceEdits!['L1-seat-001']!.place).toEqual({ x: 3, y: 2.5, rot: 180, w: 1.2, d: 0.5 });
    expect(F.setPlace(['L1-seat-001'], { ...at, w: 0 })).toEqual([]);   // refused whole
    expect(F.setPlace(['L1-seat-001'], null)).toEqual(['L1-seat-001']);
    expect(piece(F, 'L1-seat-001')).toMatchObject({ x: 1, y: 1, rot: 0, approach: [] });
    expect(piece(F, 'L1-seat-001').placed).toBeUndefined();
    expect(F.edits()).toEqual({});
  });
  it('a moved seat in a doorway\'s approach leaves it (approach []); back to the drawing, it is in it again', () => {
    const { F } = mount();
    expect(piece(F, 'L1-seat-002').approach).toEqual(['L1-001', 'L1-002']);
    F.setPlace(['L1-seat-002'], { dx: 0, dy: 3 });
    expect(piece(F, 'L1-seat-002').approach).toEqual([]);
    expect(piece(F, 'L1-seat-002').blocking).toBe(true);                  // it stops Walk now: no approach to keep clear
    F.setPlace(['L1-seat-002'], null);
    expect(piece(F, 'L1-seat-002').approach).toEqual(['L1-001', 'L1-002']);
  });
  it('another floor: the box moves to that floor\'s group, late list and colliders', () => {
    const { ctx, F } = mount();
    F.setPlace(['L1-seat-001'], { x: 5, y: 5, rot: 0, w: 0.6, d: 0.57, floor: 'L2' });
    expect(piece(F, 'L1-seat-001').floor).toBe('L2');
    expect(inLists(ctx, F, 'L1-seat-001')).toEqual({ L1: { group: false, late: false, collider: false }, L2: { group: true, late: true, collider: true } });
    expect(F.edits().pieceEdits!['L1-seat-001']!.place!.floor).toBe('L2');
    undo();
    expect(inLists(ctx, F, 'L1-seat-001')).toEqual({ L1: { group: true, late: true, collider: true }, L2: { group: false, late: false, collider: false } });
  });
  it('what stands on a moved table follows it (no place of its own), is deleted with it, and comes back with it', () => {
    const { F } = mount();
    F.setPlace(['L1-table-001'], { dx: 2, dy: 0 });
    expect(piece(F, 'L1-computer-001')).toMatchObject({ follows: 'L1-table-001', on: 'L1-table-001', x: 2.3, z0: 0.75 });
    expect(piece(F, 'L1-computer-001').placed).toBeUndefined();
    expect(F.meshOf('L1-computer-001')!.position.x).toBeCloseTo(2.3, 9);
    expect(Object.keys(F.edits().pieceEdits!)).toEqual(['L1-table-001']);   // the followers get no edit
    F.setPlace(['L1-table-001'], { x: 3, y: 2, rot: 90, w: 1.8, d: 1 });    // turned 90 about its centre
    const pc = piece(F, 'L1-computer-001');
    expect(pc.x).toBeCloseTo(1.9, 6);                                    // (0.3, 0.1) from its centre turned 90: (-0.1, 0.3)
    expect(pc.y).toBeCloseTo(0.3, 6);
    expect(pc.rot).toBe(90);
    expect(F.removePiece('L1-table-001')).toEqual(['L1-table-001', 'L1-computer-001', 'L1-printer-001']);
    expect(F.restorePiece('L1-computer-001')).toEqual(['L1-table-001', 'L1-computer-001', 'L1-printer-001']);
    expect(piece(F, 'L1-computer-001').follows).toBe('L1-table-001');
  });
  it('a computer moved on its own stands on whatever table is under it; placed on a deleted table it stays (the placed exception)', () => {
    const { F } = mount();
    F.setPlace(['L1-computer-001'], { x: 4 + OFF[0], y: 2 + OFF[1], rot: 0, w: 0.74, d: 0.43 });   // over L1-table-002
    expect(piece(F, 'L1-computer-001')).toMatchObject({ placed: true, on: 'L1-table-002', z0: 0.75 });
    F.removePiece('L1-table-002');
    expect(piece(F, 'L1-computer-001').removed).toBeUndefined();
    expect(piece(F, 'L1-computer-001')).toMatchObject({ on: null, z0: 0 });
    F.setPlace(['L1-computer-001'], { x: 20, y: 20, rot: 0, w: 0.74, d: 0.43 });
    expect(piece(F, 'L1-computer-001').on).toBeNull();
  });
  it('several boxes move by one shift: what follows them too; a follower moved with its own table gets no place', () => {
    const { F } = mount();
    expect(F.setPlace(['L1-table-001', 'L1-computer-001', 'L1-seat-001'], { dx: 0, dy: 1 }).sort()).toEqual(['L1-computer-001', 'L1-seat-001', 'L1-table-001']);
    expect(Object.keys(F.edits().pieceEdits!).sort()).toEqual(['L1-seat-001', 'L1-table-001']);
    expect(piece(F, 'L1-printer-001').follows).toBe('L1-table-001');
    expect(piece(F, 'L1-printer-001').y).toBeCloseTo(0.9, 9);
  });
});

describe('added boxes (BE-2.5; BEA-5)', () => {
  it('addBox: <floor>-<kind>-<n> from 901, of the last kind used (else Other furniture), 0.6 x 0.6; a collider, in its late list, selected', () => {
    const { ctx, F } = mount();
    const id = F.addBox({ floor: 'L1', x: 5, y: 5 })!;
    expect(id).toBe('L1-other-901');
    expect(kind(F, 'other')).toMatchObject({ added: true, label: 'Other furniture', count: 1 });
    expect(piece(F, id)).toMatchObject({ added: 'app', x: 4, y: 3, w: 0.6, d: 0.6, rot: 0, z0: 0, note: 'added by hand', blocking: true });
    expect(inLists(ctx, F, id).L1).toEqual({ group: true, late: true, collider: true });
    expect(F.selected()).toEqual([id]);
    expect(F.edits().lastAdded).toEqual({ 'L1-other': 901 });
    F.setKind([id], 'seat');                                          // the id keeps its kind part
    expect(piece(F, id).kind).toBe('seat');
    const second = F.addBox({ floor: 'L1', x: 6, y: 5, w: 1.2, d: 0.5, rot: 30, name: ' Spare ' })!;
    expect(second).toBe('L1-seat-901');                                // the last kind used
    expect(piece(F, second)).toMatchObject({ name: 'Spare', w: 1.2, d: 0.5, rot: 30 });
    expect([F.addBox({ floor: 'L9', x: 0, y: 0 }), F.addBox({ floor: 'L1', x: 0, y: 0, w: 0 }), F.addBox({ floor: 'L1', x: 0, y: 0, kind: 'ufo' })]).toEqual([null, null, null]);
    expect(F.addBox({ floor: 'L1', x: 0, y: 0, name: 'x'.repeat(61) })).toBeNull();
  });
  it('a computer added over a table stands on it; a deleted added box leaves the record (not in the Restore list), Ctrl+Z brings it back; its number is never handed out again', () => {
    const { ctx, F } = mount();
    const pc = F.addBox({ floor: 'L1', x: 0 + OFF[0], y: 0 + OFF[1], kind: 'computer', w: 0.5, d: 0.3 })!;
    expect(piece(F, pc)).toMatchObject({ on: 'L1-table-001', z0: 0.75 });
    expect(F.removePiece(pc)).toEqual([pc]);
    expect(F.pieces().some(p => p.id === pc)).toBe(false);
    expect(F.meshOf(pc)).toBeNull();
    expect(inLists(ctx, F, 'L1-table-001').L1!.collider).toBe(true);
    expect(q(ctx, '[data-wt=furniture-removed]')).toBeNull();          // nothing to restore
    expect(F.edits().addedBoxes).toBeUndefined();
    undo();
    expect(piece(F, pc)).toMatchObject({ on: 'L1-table-001' });
    F.removePiece(pc);
    expect(F.addBox({ floor: 'L1', x: 9, y: 9, kind: 'computer' })).toBe('L1-computer-902');
    expect(F.edits().lastAdded).toEqual({ 'L1-computer': 902 });
  });
  it('the table under an added computer moves: the computer stays (only drawn pieces follow); deleting the table leaves it on the floor', () => {
    const { F } = mount();
    const pc = F.addBox({ floor: 'L1', x: 1, y: 2, kind: 'computer', w: 0.5, d: 0.3 })!;
    F.setPlace(['L1-table-001'], { dx: 5, dy: 0 });
    expect(piece(F, pc)).toMatchObject({ x: 0, y: 0, on: null, z0: 0 });
    F.setPlace(['L1-table-001'], null);
    F.removePiece('L1-table-001');
    expect(piece(F, pc)).toMatchObject({ on: null });
    expect(piece(F, pc).removed).toBeUndefined();
  });
});

describe('undo for every edit kind, in order (BE-2.7; BEA-3)', () => {
  it('add, move, turn, size, name, kind, new kind, rename, recolour, a 3ds Max file: Ctrl+Z undoes each in turn back to nothing', () => {
    const { F, boxes } = mount();
    const states: FurnitureEdits[] = [F.edits()];
    const step = (what: string, run: () => unknown) => { const before = boxes.length; run(); expect(boxes.length, what).toBe(before + 1); states.push(F.edits()); };
    let added = '';
    step('add', () => { added = F.addBox({ floor: 'L1', x: 8, y: 8, kind: 'seat' })!; });
    step('move', () => F.setPlace(['L1-table-002'], { dx: 0.5, dy: 0.25 }));
    step('turn', () => F.setPlace(['L1-seat-003'], { x: -1 + OFF[0], y: 3 + OFF[1], rot: 45, w: 0.5, d: 0.5 }));
    step('size', () => F.setPlace([added], { x: 8, y: 8, rot: 0, w: 1, d: 0.5 }));
    step('name', () => F.setName('L1-seat-001', 'Boss'));
    step('kind', () => F.setKind(['L1-seat-002'], 'cabinet'));
    step('new kind', () => F.addKind('Locker', '#16a085'));
    step('rename', () => F.editKind('table', { label: 'Desk' }));
    step('recolour', () => F.editKind('table', { colour: '#123456' }));
    const file = { ...F.edits(), pieceEdits: { ...F.edits().pieceEdits, 'L2-cabinet-001': { removed: true as const } } };
    step('a 3ds Max file', () => F.setEdits(file, { undoable: true }));
    expect(boxes.map(b => b.source)).toEqual([...Array(10)].map(() => 'edited'));
    for (let i = states.length - 2; i >= 0; i--) {
      undo();
      expect(noCount(F.edits()), `undo back to step ${i}`).toEqual(noCount(states[i]!));
    }
    expect(F.edits()).toEqual({ lastAdded: { 'L1-seat': 901, custom: 1 } });   // only the counter stays up
    expect(F.pieces().length).toBe(loadModel('mini').furniture!.length);
    undo();                                                              // nothing more
    expect(boxes.length).toBe(20);
  });
});

describe('the host: plain and undoable sets (BE-6, BE-9.1)', () => {
  it('plain: no public event; the undo stack is cleared only when the edits really change; odd entries dropped', () => {
    const { F, pieces, boxes } = mount();
    F.setName('L1-seat-001', 'Boss');
    expect(boxes.length).toBe(1);
    F.setEdits(F.edits());                                              // a save's answer that means the same
    F.setEdits({ ...F.edits(), lastAdded: { custom: 3 } });             // a counter is not an edit
    expect(boxes.length).toBe(1);
    // the identical set changes nothing, not even the legend or the card (the review BER, R2-6); the raised counter is 'api'
    expect(pieces.slice(-2).map(e => e.source)).toEqual(['edited', 'api']);
    undo();                                                             // the viewer's own undo: an event
    expect(F.edits()).toEqual({ lastAdded: { custom: 3 } });            // the stack survived
    expect(boxes.length).toBe(2);
    F.setName('L1-seat-001', 'Boss');
    F.setEdits({ pieceEdits: { 'L1-seat-002': { name: 'Other tab' }, 'L9-x': { removed: true } }, addedBoxes: [{ bad: 1 } as unknown as AddedBox] });
    expect(F.edits()).toEqual({ pieceEdits: { 'L1-seat-002': { name: 'Other tab' } }, lastAdded: { custom: 3 } });
    expect(boxes.length).toBe(3);
    undo();                                                             // cleared: the change came from elsewhere
    expect(F.edits().pieceEdits).toEqual({ 'L1-seat-002': { name: 'Other tab' } });
  });
  it('undoable: one undo step and a boxeschange \'edited\' with the whole record; its undo is one too', () => {
    const { F, boxes } = mount();
    F.setEdits({ pieceEdits: { 'L1-table-001': { place: { x: 3, y: 2, rot: 0, w: 1.8, d: 1 } } } }, { undoable: true });
    expect(boxes.at(-1)).toMatchObject({ source: 'edited', edits: { pieceEdits: { 'L1-table-001': { place: { x: 3, y: 2, rot: 0, w: 1.8, d: 1 } } } } });
    expect(piece(F, 'L1-computer-001').follows).toBe('L1-table-001');
    undo();
    expect(F.edits()).toEqual({});
    expect(boxes.at(-1)!.source).toBe('edited');
  });
  it('setPieceEdits (BX) touches the deleted boxes only: names, kinds and places stay; its stack is cleared always (BX)', () => {
    const { F } = mount();
    F.setName('L1-seat-001', 'Boss');
    F.setPieceEdits({ 'L1-seat-002': { removed: true } });
    expect(F.edits().pieceEdits).toEqual({ 'L1-seat-001': { name: 'Boss' }, 'L1-seat-002': { removed: true } });
    expect(F.pieceEdits()).toEqual({ 'L1-seat-002': { removed: true } });
    undo();
    expect(F.edits().pieceEdits!['L1-seat-001']).toEqual({ name: 'Boss' });
  });
  it('maxScenes passes through untouched; the record\'s counter never goes down', () => {
    const scenes = { k1: { sent: '2026-11-25T07:01:00Z', boxes: { 'L1-seat-001': [1, 2, 0, 0.6, 0.57, 'L1'] }, gone: [], keys: {} } };
    const { F } = mount(undefined, { project: { maxScenes: scenes, lastAdded: { 'L1-seat': 950 } } });
    F.setName('L1-seat-001', 'x');
    expect(F.edits().maxScenes).toEqual(scenes);
    expect(F.addBox({ floor: 'L1', x: 0, y: 0, kind: 'seat' })).toBe('L1-seat-951');
    F.setEdits({});
    expect(F.edits()).toEqual({ lastAdded: { 'L1-seat': 951 } });
  });
});

describe('the build replay and the outputs', () => {
  it('while the replay runs an edit leaves the visibility to it; apply() after it shows the boxes', () => {
    const { ctx, F } = mount();
    (ctx as { replay: unknown }).replay = { phase: 'play' };
    const id = F.addBox({ floor: 'L1', x: 5, y: 5 })!;
    F.meshOf(id)!.visible = false;                                     // the replay's fade
    F.setPlace([id], { dx: 1, dy: 0 });
    expect(F.meshOf(id)!.visible).toBe(false);
    (ctx as { replay: unknown }).replay = { phase: 'done' };
    F.apply();
    expect(F.meshOf(id)!.visible).toBe(true);
  });
  it('the CSV is BX\'s text while the edits are deletions only, else the derived view\'s (BEA-10)', () => {
    const { ctx, F } = mount();
    const m = ctx.model;
    F.removePiece('L1-table-001');
    expect(F.csv()).toBe(furnitureCsv(m, Object.fromEntries(F.kinds().map(k => [k.key, k.height])), new Set(Object.keys(F.pieceEdits()))));
    F.setKind(['L1-seat-001'], 'cabinet');
    expect(F.csv()).toBe(furnitureCsv(m, Object.fromEntries(F.kinds().map(k => [k.key, k.height])), undefined, F.edits()));
    expect(F.csv()).toContain('L1-seat-001,L1,cabinet,Cabinet / casework,');
  });
  it('preview: dashed outlines on their floors (in no late list), cleared by null and on dispose', () => {
    const { ctx, F } = mount();
    F.preview([{ floor: 'L1', x: 2, y: 3, rot: 30, w: 1, d: 0.5 }, { floor: 'L2', x: 2, y: 3, rot: 0, w: 1, d: 0.5 }, { floor: 'L9', x: 0, y: 0, rot: 0, w: 1, d: 1 }]);
    const groups = ctx.floors.map(f => f.group.children.find(c => c.name === 'furniture-preview') as Group | undefined);
    expect(groups.map(g => g?.children.length ?? 0)).toEqual([1, 1]);
    const line = groups[0]!.children[0]!;
    expect([line.position.x, line.position.z]).toEqual([1, -1]);
    expect(ctx.floors.some(f => f.late.includes(groups[0]!) || f.late.includes(line))).toBe(false);
    F.preview(null);
    expect(ctx.floors.map(f => f.group.children.some(c => c.name === 'furniture-preview'))).toEqual([false, false]);
    F.preview([{ floor: 'L1', x: 2, y: 3, rot: 30, w: 1, d: 0.5 }]);
    ctx.disposer.dispose();
    live = live.filter(c => c !== ctx);
    expect(ctx.floors[0]!.group.children.some(c => c.name === 'furniture-preview')).toBe(false);
  });
  it('the client\'s file (no editBoxes): the edits shown, the legend of the live kinds, no edit control', () => {
    const { ctx, F } = mount(undefined, { options: {}, project: {
      addedKinds: [{ key: 'custom-1', label: 'Locker', colour: '#16a085', height: 1800, base: 0, onTop: false, support: false, blocks: true }],
      addedBoxes: [{ id: 'L1-custom-1-901', floor: 'L1', kind: 'custom-1', x: 9, y: 9, rot: 0, w: 0.5, d: 0.5, by: 'max' }],
      kindEdits: { seat: { label: 'Guest chair' } }, pieceEdits: { 'L1-curtain-001': { removed: true } },
    } });
    expect(rowLabel(ctx, 'custom-1')).toBe('Locker (1)');
    expect(rowLabel(ctx, 'seat')).toBe('Guest chair (4)');
    expect(q(ctx, '[data-wt=furniture-row][data-kind="curtain"]')).toBeNull();
    for (const wt of ['furniture-add', 'furniture-edit-hint', 'kind-palette', 'box-card']) expect(q(ctx, `[data-wt=${wt}]`), wt).toBeNull();
    expect(q(ctx, '[data-wt=kind-label]').title).not.toBe('Double-click to rename');
    expect(piece(F, 'L1-custom-1-901')).toMatchObject({ added: 'max', note: 'added in 3ds Max' });
    expect(F.select(['L1-seat-001'])).toEqual([]);                      // no selection without editBoxes
    expect(F.moveMode(true)).toBe(false);
  });
});
