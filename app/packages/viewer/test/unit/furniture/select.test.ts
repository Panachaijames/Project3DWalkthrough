// @vitest-environment happy-dom
// Builder C, step BX (docs/boxes/DESIGN.md 2.2 - 2.4, 8.2): selecting a furniture box and deleting it on the shared test
// context: the Orbit click, the Walk / Ghost aim at the crosshair, the marker, the card, the keys and their guards, the
// hover label's extra line, and when the selection clears.
// Step BE (docs/boxes/BE-DESIGN.md BE-2.2 - 2.6, BE-9.2, BE-9.3; the viewer step BE1), at the end: several boxes, the Alt
// frame, the card's controls and support warnings, Move mode, Add box, the legend's rename and palette, the tip's name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Color, Plane, Raycaster, Vector2, Vector3, type Group, type LineSegments, type Material, type Mesh } from 'three';
import type { BuiltModel, FurnitureApi, ResolvedOptions } from '../../../src/contracts';
import { installFurniture } from '../../../src/furniture/index';
import { AIM_HOLD_MS, AIM_REACH, CLICK_SLOP, HOLD_MOVE, MARKER_COLOUR, MARKER_GROW } from '../../../src/furniture/select';
import { NEW_KIND } from '../../../src/furniture/card';
import { EDIT_HINT, MAGENTA_REFUSED } from '../../../src/furniture/legend';
import { createPhotos } from '../../../src/modes/photo';
import { createPresent } from '../../../src/scene/present';
import { fadeLate, recordLate, restoreLate, type LateLook } from '../../../src/replay/apply';
import type { ReplayFloorRt } from '../../../src/replay/objects';
import { makeTestContext, type TestContext } from '../../harness/context';
import { FURNISHED, loadModel } from './util';

let live: TestContext[] = [];
function mount(model: BuiltModel, options: Partial<ResolvedOptions> = { editBoxes: true }) {
  const ctx = makeTestContext({ model, stamp: 'abcdef123456', options });
  const F = installFurniture(ctx)!;
  ctx.furniture = F;
  live.push(ctx);
  // the view from above (as the hover checks): the default view looks over the mini model's east wall
  const rect = { left: 0, top: 0, right: 1400, bottom: 880, width: 1400, height: 880, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  vi.spyOn(ctx.canvas, 'getBoundingClientRect').mockReturnValue(rect);
  vi.spyOn(ctx.ui.root, 'getBoundingClientRect').mockReturnValue(rect);
  ctx.camera.position.set(0, 40, 8);
  ctx.camera.lookAt(0, 0, 0);
  ctx.scene.updateMatrixWorld(true);
  ctx.camera.updateMatrixWorld();
  return { ctx, F };
}
beforeEach(() => { localStorage.clear(); });
afterEach(() => { for (const c of live) c.disposer.dispose(); live = []; localStorage.clear(); vi.restoreAllMocks(); });

const mini = () => loadModel('mini');
const q = <T extends Element = HTMLElement>(ctx: TestContext, sel: string) => ctx.ui.root.querySelector<T & Element>(sel) as unknown as T;
const card = (ctx: TestContext) => q(ctx, '[data-wt=box-card]');
const toast = (ctx: TestContext) => q(ctx, '[data-wt=box-toast]');
const open = (e: HTMLElement | null) => !!e && e.style.display === 'block';
const text = (ctx: TestContext, wt: string) => card(ctx).querySelector(`[data-wt=${wt}]`)?.textContent ?? null;
const marker = (ctx: TestContext) => ctx.scene.getObjectByName('furniture-selection') as Group;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** The id of the box the marker stands on (its matrix is the box's world matrix, grown), or null when it is not shown. */
function marked(ctx: TestContext, F: FurnitureApi): string | null {
  const m = marker(ctx);
  if (!m.visible) return null;
  const at = new Vector3().setFromMatrixPosition(m.matrix);
  for (const p of F.pieces()) {
    const w = F.meshOf(p.id)!.getWorldPosition(new Vector3());
    if (Math.abs(w.x - at.x) < 1e-6 && Math.abs(w.z - at.z) < 1e-6 && Math.abs(w.y - at.y) < 0.05) return p.id;
  }
  return 'somewhere else';
}
/** Screen (client) coordinates of a three.js point. */
const screen = (ctx: TestContext, x: number, y: number, z: number) => {
  const v = new Vector3(x, y, z).project(ctx.camera);
  return [(v.x + 1) / 2 * 1400, (1 - v.y) / 2 * 880] as const;
};
/** A spot on the top of a box, `along` m from its middle along its long axis. */
const top = (ctx: TestContext, F: FurnitureApi, id: string, along = 0) => {
  const p = F.pieces().find(x => x.id === id)!, r = p.rot * Math.PI / 180;
  return screen(ctx, p.x + along * Math.cos(r), ctx.floorByKey.get(p.floor)!.modelLevel + p.z1, -(p.y + along * Math.sin(r)));
};
interface ClickOpt { detail?: number; pointerType?: string; dragBy?: number; button?: number; moveBackAfter?: number }
function click(ctx: TestContext, at: readonly [number, number], o: ClickOpt = {}): void {
  const [x, y] = at, c = ctx.canvas, type = o.pointerType ?? 'mouse';
  c.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, button: o.button ?? 0, buttons: 1, pointerType: type, bubbles: true }));
  const ux = x + (o.dragBy ?? 0);
  if (o.moveBackAfter) {                                              // a drag out and back to where it started
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: x + o.moveBackAfter, clientY: y, buttons: 1, pointerType: type, bubbles: true }));
  }
  c.dispatchEvent(new PointerEvent('pointerup', { clientX: ux, clientY: y, button: o.button ?? 0, pointerType: type, bubbles: true }));
  c.dispatchEvent(new MouseEvent('click', { clientX: ux, clientY: y, button: o.button ?? 0, detail: o.detail ?? 1, bubbles: true }));
}
// a key with nothing focused goes to the body (as in a browser)
const key = (code: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init }));
const press = (target: EventTarget) => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
/** Walk or Ghost, as the modes would say it. */
function setMode(ctx: TestContext, mode: 'orbit' | 'walk' | 'ghost'): void {
  ctx.modes.state.mode = mode;
  ctx.bus.emit('mode', { mode, floor: 'L1' });
}
/** The eye `dist` m straight above the middle of a box's top, looking down at it (the crosshair is the middle of the view). */
function lookDownAt(ctx: TestContext, F: FurnitureApi, id: string, dist: number, along = 0): void {
  const p = F.pieces().find(x => x.id === id)!, r = p.rot * Math.PI / 180;
  const x = p.x + along * Math.cos(r), z = -(p.y + along * Math.sin(r)), y = ctx.floorByKey.get(p.floor)!.modelLevel + p.z1;
  ctx.camera.position.set(x, y + dist, z + 1e-4);
  ctx.camera.lookAt(x, y, z);
  ctx.camera.updateMatrixWorld();
}
const T2 = 'L2-table-001', EDGE = -0.55;                               // the table's edge: the computer stands in its middle

describe('the Orbit click', () => {
  it('a click on a box selects it: the marker on the box, the card at the top right; another box moves it; empty space clears it', () => {
    const { ctx, F } = mount(mini());
    expect(marker(ctx).parent).toBe(ctx.scene);
    expect(marker(ctx).visible).toBe(false);
    expect(open(card(ctx))).toBe(false);
    click(ctx, top(ctx, F, T2, EDGE));
    expect(marked(ctx, F)).toBe(T2);
    expect(open(card(ctx))).toBe(true);
    expect(card(ctx).parentElement).toBe(ctx.ui.root);
    expect(text(ctx, 'box-kind')).toBe('Table / desk');
    click(ctx, top(ctx, F, 'L2-computer-001'));
    expect(marked(ctx, F)).toBe('L2-computer-001');
    expect(text(ctx, 'box-kind')).toBe('Computer / monitor');
    click(ctx, [5, 5]);                                               // the sky
    expect(marked(ctx, F)).toBeNull();
    expect(open(card(ctx))).toBe(false);
    // a box under level 2's floor plate is hidden by it: a click there selects nothing
    click(ctx, top(ctx, F, 'L1-seat-002'));
    expect(marked(ctx, F)).toBeNull();
  });

  it('the marker: the box 2 cm larger on each side, magenta, the outline drawn over everything; it follows a typed height', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    const m = marker(ctx), mesh = F.meshOf(T2)!;
    const scale = new Vector3().setFromMatrixScale(m.matrix), pos = new Vector3().setFromMatrixPosition(m.matrix);
    expect([scale.x, scale.y, scale.z].map(v => +v.toFixed(6))).toEqual([mesh.scale.x, mesh.scale.y, mesh.scale.z].map(v => +(v + 2 * MARKER_GROW).toFixed(6)));
    expect(pos.y).toBeCloseTo(mesh.getWorldPosition(new Vector3()).y - MARKER_GROW, 6);
    const [fill, outline] = m.children as [Mesh, LineSegments];
    const fm = fill.material as Material & { color: Color }, lm = outline.material as Material & { color: Color };
    expect([fm.transparent, fm.opacity, fm.depthWrite]).toEqual([true, 0.35, false]);
    expect([lm.depthTest, lm.opacity, outline.renderOrder]).toEqual([false, 1, 10]);
    expect(fm.color.equals(new Color(MARKER_COLOUR)) && lm.color.equals(new Color(MARKER_COLOUR))).toBe(true);
    expect(MARKER_COLOUR).toBe('#ff2bd6');
    F.setHeight('table', 1200);
    expect(new Vector3().setFromMatrixScale(m.matrix).y).toBeCloseTo(1.2 + 2 * MARKER_GROW, 6);
    expect(text(ctx, 'box-size')).toBe('1.40 × 1.00 × 1.20 m · Level 2');
    // drawn in a frame: it copies the box's matrix then too (the Build settings may have moved the floor)
    ctx.floorByKey.get('L2')!.group.position.y += 1;
    ctx.scene.updateMatrixWorld(true);
    fill.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);
    expect(new Vector3().setFromMatrixPosition(fill.matrixWorld).y).toBeCloseTo(mesh.getWorldPosition(new Vector3()).y - MARKER_GROW, 6);
  });

  it('the marker colour is no kind\'s colour, in any fixture model', () => {
    const want = new Color(MARKER_COLOUR).getHexString();
    for (const name of ['mini', ...FURNISHED.map(f => f.model)]) {
      for (const k of loadModel(name).furnitureKinds ?? []) expect(new Color(k.colour).getHexString(), `${name} ${k.key}`).not.toBe(want);
    }
  });

  it(`a drag of ${CLICK_SLOP} px or more does not select; less does; a drag out and back does not`, () => {
    const { ctx, F } = mount(mini());
    const at = top(ctx, F, T2, EDGE);
    click(ctx, at, { dragBy: CLICK_SLOP });
    expect(marked(ctx, F)).toBeNull();
    click(ctx, at, { dragBy: CLICK_SLOP - 1 });
    expect(marked(ctx, F)).toBe(T2);
    // a drag does not clear a selection either (orbiting around the selected box)
    click(ctx, [5, 5], { dragBy: 40 });
    expect(marked(ctx, F)).toBe(T2);
    key('Escape');
    // out and back to where it started (last here: the kit's OrbitControls turn the view on the move)
    click(ctx, at, { moveBackAfter: 30 });
    expect(marked(ctx, F)).toBeNull();
    expect(open(card(ctx))).toBe(false);
  });

  it('the second click of a double-click (detail 2) clears the selection: the double-click to walk follows', () => {
    const { ctx, F } = mount(mini());
    const at = top(ctx, F, T2, EDGE);
    click(ctx, at);
    expect(marked(ctx, F)).toBe(T2);
    click(ctx, at, { detail: 2 });
    expect(marked(ctx, F)).toBeNull();
    expect(open(card(ctx))).toBe(false);
  });

  it('not for touch, not another button, not in Walk or Ghost, not while the replay runs, not with the Camera panel open', () => {
    const { ctx, F } = mount(mini());
    const at = top(ctx, F, T2, EDGE);
    click(ctx, at, { pointerType: 'touch' });
    expect(marked(ctx, F)).toBeNull();
    click(ctx, at, { button: 2 });
    expect(marked(ctx, F)).toBeNull();
    ctx.modes.state.locked = true;
    click(ctx, at);
    expect(marked(ctx, F)).toBeNull();
    ctx.modes.state.locked = false;
    ctx.modes.state.camOpen = true;
    click(ctx, at);
    expect(marked(ctx, F)).toBeNull();
    ctx.modes.state.camOpen = false;
    ctx.modes.state.mode = 'ghost';
    click(ctx, at);
    expect(open(card(ctx))).toBe(false);
    ctx.modes.state.mode = 'orbit';
    click(ctx, at);
    expect(marked(ctx, F)).toBe(T2);
  });

  it('without editBoxes a click does nothing: no marker, no card, no listener', () => {
    const { ctx, F } = mount(mini(), {});
    click(ctx, top(ctx, F, T2, EDGE));
    expect(ctx.scene.getObjectByName('furniture-selection')).toBeUndefined();
    expect(card(ctx)).toBeNull();
    key('Delete');
    expect(F.pieceEdits()).toEqual({});
  });
});

describe('the card', () => {
  /** The card of any piece: a deleted box that is restored becomes the selection. */
  const cardOf = (F: FurnitureApi, id: string) => { F.removePiece(id); F.restorePiece(id); };

  it('kind, family, size and floor, the id, Delete box (Del) and ×; "from" for a raised box; no "side by side" line', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-computer-001'));
    expect([...card(ctx).children].map(c => c.getAttribute('data-wt'))).toEqual(['box-title', 'box-name', 'box-family', 'box-size', 'box-id', 'box-on', 'box-place', 'box-dims', 'box-buttons', 'box-close']);
    expect([...card(ctx).querySelector('[data-wt=box-title]')!.children].map(c => c.getAttribute('data-wt'))).toEqual(['box-kind', 'box-kind-select']);
    expect(text(ctx, 'box-kind')).toBe('Computer / monitor');
    expect(text(ctx, 'box-family')).toBe('Enscape AssetDefinition - Computer 003');
    expect(text(ctx, 'box-size')).toBe('0.74 × 0.43 × 0.45 m · Level 2, from 0.75 m');
    expect(text(ctx, 'box-id')).toBe('L2-computer-001');
    expect(text(ctx, 'box-delete')).toBe('Delete box (Del)');
    expect(text(ctx, 'box-close')).toBe('×');
    expect(card(ctx).textContent).not.toContain('side by side');
    expect(text(ctx, 'box-undo')).toBeNull();
  });

  it('the builder note of a cabinet with merged fronts and of a piece drawn loose; none on a piece without one', () => {
    const a = mount(mini());
    cardOf(a.F, 'L2-cabinet-001');
    expect(text(a.ctx, 'box-note')).toBe('merged 4 cupboard-door fronts');
    expect(a.ctx.model.furniture!.find(p => p.id === 'L2-cabinet-001')!.n).toBe(4);
    expect(card(a.ctx).textContent).not.toContain('side by side');
    a.ctx.visibility.setFloorMode('L1');
    cardOf(a.F, 'L1-seat-001');
    expect(text(a.ctx, 'box-kind')).toBe('Chair / stool');
    expect(text(a.ctx, 'box-note')).toBeNull();
    const b = mount(loadModel('suite'));
    cardOf(b.F, 'suite-other-001');
    expect(text(b.ctx, 'box-id')).toBe('suite-other-001');
    expect(text(b.ctx, 'box-note')).toBe('drawn loose, not as a block');
  });

  it('what stands on it is said before the delete: "2 pieces stand on it (...): they are deleted with it."', () => {
    const { ctx, F } = mount(mini());
    ctx.visibility.setFloorMode('L1');                                // in Both floors Level 2's plate hides it: no card of it
    cardOf(F, 'L1-table-001');
    expect(text(ctx, 'box-cascade')).toBe('2 pieces stand on it (Computer / monitor, Printer / copier): they are deleted with it.');
    ctx.visibility.setFloorMode('all');
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-cascade')).toBe('1 piece stands on it (Computer / monitor): it is deleted with it.');
    click(ctx, top(ctx, F, 'L2-computer-001'));
    expect(text(ctx, 'box-cascade')).toBeNull();
    // a piece on it that is already deleted is not counted
    F.removePiece('L1-printer-001');
    cardOf(F, 'L1-seat-001');
    F.restorePiece('L1-printer-001');
    F.removePiece('L1-computer-001');
    ctx.visibility.setFloorMode('L1');
    click(ctx, top(ctx, F, 'L1-table-001', 0.8));
    expect(text(ctx, 'box-cascade')).toBe('1 piece stands on it (Printer / copier): it is deleted with it.');
  });

  it('a hostile kind label, family, floor name and note stay text', () => {
    const m = mini();
    m.furnitureKinds!.find(k => k.key === 'table')!.label = '<img src=x onerror="window.__pwned = 1">';
    const t = m.furniture!.find(p => p.id === T2)!;
    t.family = '<b onclick="window.__pwned = 2">family</b>';
    t.note = '<script>window.__pwned = 4</script>';
    m.floors[1]!.name = '<i>Level 2</i>';
    const { ctx, F } = mount(m);
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-kind')).toBe('<img src=x onerror="window.__pwned = 1">');
    expect(text(ctx, 'box-family')).toBe('<b onclick="window.__pwned = 2">family</b>');
    expect(text(ctx, 'box-size')).toBe('1.40 × 1.00 × 0.75 m · <i>Level 2</i>');
    expect(text(ctx, 'box-note')).toBe('<script>window.__pwned = 4</script>');
    expect(card(ctx).querySelectorAll('img, b, i, script').length).toBe(0);
    card(ctx).querySelector<HTMLButtonElement>('[data-wt=box-delete]')!.click();
    expect(text(ctx, 'box-kind')).toBe('Deleted: <img src=x onerror="window.__pwned = 1"> (+1 on it)');
    expect(card(ctx).querySelectorAll('img, b, i, script').length).toBe(0);
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it('Delete box: the box and what stands on it go; the card reads "Deleted: Table / desk (+1 on it)" with Undo, which brings them back selected', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    card(ctx).querySelector<HTMLButtonElement>('[data-wt=box-delete]')!.click();
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-computer-001', T2]);
    expect(marked(ctx, F)).toBeNull();
    expect(open(card(ctx))).toBe(true);
    expect(text(ctx, 'box-kind')).toBe('Deleted: Table / desk (+1 on it)');
    expect(text(ctx, 'box-delete')).toBeNull();
    const undo = card(ctx).querySelector<HTMLButtonElement>('[data-wt=box-undo]')!;
    expect(undo.textContent).toBe('Undo');
    expect(undo.style.display).toBe('');
    undo.click();
    expect(F.pieceEdits()).toEqual({});
    expect(marked(ctx, F)).toBe(T2);                                  // back, and selected
    expect(text(ctx, 'box-kind')).toBe('Table / desk');
    // × closes the card and clears the selection
    card(ctx).querySelector<HTMLButtonElement>('[data-wt=box-close]')!.click();
    expect(open(card(ctx))).toBe(false);
    expect(marked(ctx, F)).toBeNull();
    // the "Deleted" card stays until the next click
    click(ctx, top(ctx, F, 'L2-seat-001'));
    key('Delete');
    expect(text(ctx, 'box-kind')).toBe('Deleted: Chair / stool');
    click(ctx, [5, 5]);
    expect(open(card(ctx))).toBe(false);
  });

  it('a card whose Undo is no longer on the stack hides it (edits set from elsewhere)', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-seat-001'));
    key('Delete');
    const undo = () => card(ctx).querySelector<HTMLButtonElement>('[data-wt=box-undo]')!;
    expect(undo().style.display).toBe('');
    F.setPieceEdits(F.pieceEdits());                                  // a takeover from another tab
    expect(open(card(ctx))).toBe(true);
    expect(undo().style.display).toBe('none');
    undo().click();
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-seat-001']);
  });
});

describe('the keys', () => {
  it('Delete removes the selected box; Ctrl+Z undoes (the box is back and selected); Esc closes the card and clears the selection', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    const del = new KeyboardEvent('keydown', { code: 'Delete', bubbles: true, cancelable: true });
    document.body.dispatchEvent(del);
    expect(del.defaultPrevented).toBe(true);
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-computer-001', T2]);
    key('Delete');                                                    // nothing selected now
    expect(Object.keys(F.pieceEdits()).length).toBe(2);
    key('KeyZ', { ctrlKey: true });
    expect(F.pieceEdits()).toEqual({});
    expect(marked(ctx, F)).toBe(T2);
    key('Escape');
    expect(marked(ctx, F)).toBeNull();
    expect(open(card(ctx))).toBe(false);
    // Cmd+Z too; Backspace, Ctrl+Delete, Ctrl+Shift+Z and a held Delete do nothing
    click(ctx, top(ctx, F, T2, EDGE));
    for (const [code, init] of [['Backspace', {}], ['Delete', { ctrlKey: true }], ['Delete', { repeat: true }], ['KeyZ', { ctrlKey: true, shiftKey: true }], ['KeyZ', {}]] as const) key(code, init);
    expect(F.pieceEdits()).toEqual({});
    expect(marked(ctx, F)).toBe(T2);
    key('Delete');
    key('KeyZ', { metaKey: true });
    expect(F.pieceEdits()).toEqual({});
  });

  it('the card offers "(Del)" only while the Delete key is armed; the button itself always works (review of 17 Nov)', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));                                // the pointerdown on the canvas arms it
    expect(text(ctx, 'box-delete')).toBe('Delete box (Del)');
    const box = q<HTMLInputElement>(ctx, '[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-height]');
    press(box);                                                       // a height typed in the panel, kept with Enter
    expect(text(ctx, 'box-delete')).toBe('Delete box');
    key('Delete');
    expect(F.pieceEdits()).toEqual({});
    F.setHeight('table', 800);                                        // the card is drawn again: still disarmed
    expect(text(ctx, 'box-delete')).toBe('Delete box');
    press(card(ctx).querySelector('[data-wt=box-family]')!);          // a press on the card arms it again
    expect(text(ctx, 'box-delete')).toBe('Delete box (Del)');
    press(document.body);                                             // elsewhere on the page
    expect(text(ctx, 'box-delete')).toBe('Delete box');
    card(ctx).querySelector<HTMLButtonElement>('[data-wt=box-delete]')!.click();
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-computer-001', T2]);
    // restored from the Restore list: the press there disarmed the key
    const open = q<HTMLButtonElement>(ctx, '[data-wt=boxes-restore-open]');
    press(open); open.click();
    const restore = q<HTMLButtonElement>(ctx, '[data-wt=box-restore]');
    press(restore); restore.click();
    expect(F.pieceEdits()).toEqual({});
    expect(marked(ctx, F)).toBe(T2);
    expect(text(ctx, 'box-delete')).toBe('Delete box');
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-delete')).toBe('Delete box (Del)');
  });

  it('a key while typing in a height box, or for another part of the page, is not the viewer\'s', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    const box = q<HTMLInputElement>(ctx, '[data-wt=furniture-row][data-kind="table"] [data-wt=kind-height]');
    press(ctx.canvas);
    key('Delete', {}, box);                                           // the height box keeps its own Delete
    key('KeyZ', { ctrlKey: true }, box);
    const outside = document.createElement('button');
    document.body.append(outside);
    key('Delete', {}, outside);                                       // the host's own control
    key('Escape', {}, outside);
    outside.remove();
    expect(F.pieceEdits()).toEqual({});
    expect(marked(ctx, F)).toBe(T2);
    key('Delete');
    expect(Object.keys(F.pieceEdits()).length).toBe(2);
  });

  it('Delete is armed only while the last pointerdown was on the canvas or the card: a press in the side panel disarms it', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    press(q(ctx, '[data-wt=furniture-row][data-kind="table"]'));      // into the panel (a height just typed, Enter blurs to the body)
    key('Delete');
    expect(F.pieceEdits()).toEqual({});
    expect(marked(ctx, F)).toBe(T2);
    press(document.body);                                             // elsewhere on the page
    key('Delete');
    expect(F.pieceEdits()).toEqual({});
    press(card(ctx).querySelector('[data-wt=box-family]')!);          // the card arms it again
    key('Delete');
    expect(Object.keys(F.pieceEdits()).length).toBe(2);
    // Ctrl+Z needs no arming
    press(q(ctx, '[data-wt=furniture-row][data-kind="table"]'));
    key('KeyZ', { ctrlKey: true });
    expect(F.pieceEdits()).toEqual({});
  });

  it('nothing while the replay runs', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-seat-001'));
    key('Delete');
    click(ctx, top(ctx, F, T2, EDGE));
    ctx.modes.state.locked = true;
    key('Delete'); key('KeyZ', { ctrlKey: true });
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-seat-001']);
  });
});

describe('Walk and Ghost: the box at the crosshair', () => {
  it(`the box in the middle of the view, at most ${AIM_REACH} m from the eye, carries the marker; Delete removes it and a line at the bottom says so`, async () => {
    const { ctx, F } = mount(mini());
    press(ctx.canvas);                                                // the click that took the pointer
    lookDownAt(ctx, F, T2, 3, EDGE);
    setMode(ctx, 'walk');
    await wait(60);
    expect(marked(ctx, F)).toBe(T2);
    expect(open(card(ctx))).toBe(false);                              // the mouse is captured: no card
    lookDownAt(ctx, F, 'L2-seat-001', 2);
    await wait(250);                                                  // looked for 10 times a second
    expect(marked(ctx, F)).toBe('L2-seat-001');
    lookDownAt(ctx, F, T2, AIM_REACH + 0.5, EDGE);                    // too far: a box across a hall is not aimed at
    key('Delete');
    expect(F.pieceEdits()).toEqual({});
    expect(marked(ctx, F)).toBeNull();
    lookDownAt(ctx, F, T2, AIM_REACH - 0.5, EDGE);
    key('Delete');                                                    // aimed on the key press itself
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-computer-001', T2]);
    expect(toast(ctx).textContent).toBe('Deleted: Table / desk (+1 on it) · Ctrl+Z to undo');
    expect(toast(ctx).style.display).toBe('block');
    expect(open(card(ctx))).toBe(false);
    expect(ctx.floorByKey.get('L2')!.colliders.includes(F.meshOf(T2)!)).toBe(false);     // the walker can step into the place
    key('KeyZ', { ctrlKey: true });
    expect(F.pieceEdits()).toEqual({});
    expect(toast(ctx).textContent).toBe('Back: Table / desk on Level 2');
    // Ghost the same; a hidden kind is never aimed at
    setMode(ctx, 'ghost');
    lookDownAt(ctx, F, 'L2-seat-001', 2);
    F.setVisible('seat', false);
    key('Delete');
    expect(F.pieceEdits()).toEqual({});
    F.setVisible('seat', true);
    key('Delete');
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-seat-001']);
    expect(toast(ctx).textContent).toBe('Deleted: Chair / stool · Ctrl+Z to undo');
  });

  it(`two quick Deletes take one box: after a delete nothing new is aimed at until the view moves or ${AIM_HOLD_MS} ms have passed (review of 17 Nov)`, () => {
    vi.useFakeTimers();
    try {
      const { ctx, F } = mount(mini());
      const S1 = 'L1-seat-001', S2 = 'L1-seat-002';                    // S2 stands 1 m behind S1 on the line of sight
      const seat = F.pieces().find(p => p.id === S1)!, y = (seat.z0 + seat.z1) / 2;
      const lookFrom = (x: number, ahead = 0) => {                    // level with the chairs, looking along plan y = 1 (three z = -1)
        ctx.camera.position.set(x, y, -1);
        ctx.camera.lookAt(x + 10, y + ahead, -1);
        ctx.camera.updateMatrixWorld();
      };
      press(ctx.canvas);
      lookFrom(-0.5);
      setMode(ctx, 'walk');
      vi.advanceTimersByTime(0);
      expect(marked(ctx, F)).toBe(S1);
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1]);
      expect(toast(ctx).textContent).toBe('Deleted: Chair / stool · Ctrl+Z to undo');
      vi.advanceTimersByTime(100);                                     // the aim is looked for again: nothing new
      expect(marked(ctx, F)).toBeNull();
      key('Delete');                                                   // 0.1 s later, meant for the same box: nothing
      expect(Object.keys(F.pieceEdits())).toEqual([S1]);
      lookFrom(-0.5 + HOLD_MOVE / 2);                                  // a sway under 2 cm is not a move
      vi.advanceTimersByTime(AIM_HOLD_MS - 200);
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1]);
      expect(marked(ctx, F)).toBeNull();
      vi.advanceTimersByTime(200);                                     // the time is up: the box behind is aimed at
      expect(marked(ctx, F)).toBe(S2);
      // Ghost; Ctrl+Z ends the hold at once (the box is back and aimed at again)
      setMode(ctx, 'ghost');
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1, S2]);
      key('KeyZ', { ctrlKey: true });
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1, S2]);           // deleted again at once
      key('KeyZ', { ctrlKey: true });
      key('KeyZ', { ctrlKey: true });
      expect(F.pieceEdits()).toEqual({});
      // a move of the view ends the hold at once: a step forward, or a turn
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1]);
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1]);
      lookFrom(-0.5 + 2 * HOLD_MOVE);
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1, S2]);
      key('KeyZ', { ctrlKey: true });
      key('KeyZ', { ctrlKey: true });
      lookFrom(-0.5);
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1]);
      lookFrom(-0.5, 0.35);                                            // 2° up: S2 is still under the crosshair
      key('Delete');
      expect(Object.keys(F.pieceEdits())).toEqual([S1, S2]);
    } finally { vi.useRealTimers(); }
  });

  it('no aim with the Camera panel open or while the replay runs; back in Orbit the aim marker goes', async () => {
    const { ctx, F } = mount(mini());
    press(ctx.canvas);
    lookDownAt(ctx, F, T2, 3, EDGE);
    ctx.modes.state.camOpen = true;
    setMode(ctx, 'walk');
    await wait(60);
    expect(marked(ctx, F)).toBeNull();
    key('Delete');
    expect(F.pieceEdits()).toEqual({});
    ctx.modes.state.camOpen = false;
    setMode(ctx, 'walk');                                             // closing the Camera panel says 'mode' again
    await wait(60);
    expect(marked(ctx, F)).toBe(T2);
    setMode(ctx, 'orbit');
    expect(marked(ctx, F)).toBeNull();
    await wait(150);
    expect(marked(ctx, F)).toBeNull();
  });

  it('the line at the bottom goes after 6 s, or with the next delete, restore or undo', () => {
    vi.useFakeTimers();
    try {
      const { ctx, F } = mount(mini());
      press(ctx.canvas);
      setMode(ctx, 'walk');
      lookDownAt(ctx, F, 'L2-seat-001', 2);
      key('Delete');
      expect(toast(ctx).style.display).toBe('block');
      vi.advanceTimersByTime(5900);
      expect(toast(ctx).style.display).toBe('block');
      vi.advanceTimersByTime(200);
      expect(toast(ctx).style.display).toBe('none');
      key('KeyZ', { ctrlKey: true });
      expect(toast(ctx).textContent).toBe('Back: Chair / stool on Level 2');
      F.setPieceEdits({});
      expect(toast(ctx).style.display).toBe('none');
    } finally { vi.useRealTimers(); }
  });
});

describe('the hover label and the cursor', () => {
  const move = async (ctx: TestContext, at: readonly [number, number]) => {
    ctx.canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: at[0], clientY: at[1], buttons: 0, pointerType: 'mouse', bubbles: true }));
    await wait(80);
    const tip = q<HTMLDivElement>(ctx, '[data-wt=furniture-tip]');
    return tip.style.display === 'block' ? tip : null;
  };
  it('with editBoxes: a last line "Click to select" and the pointer cursor over a box; no label while the card is open', async () => {
    const { ctx, F } = mount(mini());
    const tip = (await move(ctx, top(ctx, F, T2, EDGE)))!;
    expect(tip.lastElementChild!.getAttribute('data-wt')).toBe('furniture-tip-hint');
    expect(tip.lastElementChild!.textContent).toBe('Click to select');
    expect(tip.textContent).toContain('Table / desk');
    expect(ctx.canvas.style.cursor).toBe('pointer');
    expect(await move(ctx, [5, 5])).toBeNull();
    expect(ctx.canvas.style.cursor).toBe('');
    await move(ctx, top(ctx, F, T2, EDGE));
    ctx.canvas.dispatchEvent(new PointerEvent('pointerleave'));
    expect(ctx.canvas.style.cursor).toBe('');
    await move(ctx, top(ctx, F, T2, EDGE));
    ctx.canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));    // a drag starts
    expect(ctx.canvas.style.cursor).toBe('');
    click(ctx, top(ctx, F, T2, EDGE));
    expect(await move(ctx, top(ctx, F, 'L2-seat-001'))).toBeNull();   // the card is open: no label, the cursor still says "click"
    expect(ctx.canvas.style.cursor).toBe('pointer');
    key('Escape');
    expect(await move(ctx, top(ctx, F, 'L2-seat-001'))).not.toBeNull();
    // while the replay runs a click would not select: no hint, no pointer
    ctx.modes.state.locked = true;
    const locked = (await move(ctx, top(ctx, F, T2, EDGE)))!;
    expect(locked.querySelector('[data-wt=furniture-tip-hint]')).toBeNull();
    expect(ctx.canvas.style.cursor).toBe('');
  });
  it('without editBoxes: the label as it always was, and the cursor is left alone', async () => {
    const { ctx, F } = mount(mini(), {});
    ctx.canvas.style.cursor = 'crosshair';                            // the host's own
    const tip = (await move(ctx, top(ctx, F, T2, EDGE)))!;
    expect(tip.querySelector('[data-wt=furniture-tip-hint]')).toBeNull();
    expect(tip.textContent).toBe('Table / deskIA_J15_WORKING TABLE - 1400W 1000D 750H1.40 × 1.00 × 0.75 m · Level 2');
    expect(ctx.canvas.style.cursor).toBe('crosshair');
    ctx.canvas.dispatchEvent(new PointerEvent('pointerleave'));
    expect(ctx.canvas.style.cursor).toBe('crosshair');
  });
});

describe('when the selection clears', () => {
  const selected = () => {
    const m = mount(mini());
    click(m.ctx, top(m.ctx, m.F, T2, EDGE));
    expect(marked(m.ctx, m.F)).toBe(T2);
    return m;
  };
  it('a mode that is not Orbit, and the Camera panel opening', () => {
    const a = selected();
    setMode(a.ctx, 'walk');
    expect(open(card(a.ctx))).toBe(false);
    const b = selected();
    b.ctx.modes.state.camOpen = true;
    b.ctx.bus.emit('mode', { mode: 'orbit', floor: 'L1' });           // openCam -> updateHud says 'mode'
    expect([marked(b.ctx, b.F), open(card(b.ctx))]).toEqual([null, false]);
    const c = selected();
    c.ctx.bus.emit('mode', { mode: 'orbit', floor: 'L1' });           // a lens change in Orbit: the selection stays
    expect(marked(c.ctx, c.F)).toBe(T2);
  });
  it('its floor hidden, its kind unticked (not another kind\'s tick, not a typed height)', () => {
    const a = selected();
    a.F.setVisible('seat', false); a.F.setHeight('seat', 500); a.F.setKeepDoorways(false);
    expect(marked(a.ctx, a.F)).toBe(T2);
    a.F.setVisible('table', false);
    expect([marked(a.ctx, a.F), open(card(a.ctx))]).toEqual([null, false]);
    const b = selected();
    b.ctx.visibility.setFloorMode('L1');
    expect([marked(b.ctx, b.F), open(card(b.ctx))]).toEqual([null, false]);
    const c = selected();
    c.ctx.visibility.setFloorMode('L2');
    expect(marked(c.ctx, c.F)).toBe(T2);
  });
  it('its box deleted from elsewhere (bus pieces, any source); another box\'s delete leaves it', () => {
    const a = selected();
    a.F.setPieceEdits({ 'L2-seat-001': { removed: true } });
    expect(marked(a.ctx, a.F)).toBe(T2);
    a.F.setPieceEdits({ [T2]: { removed: true } });                    // a takeover from another tab
    expect([marked(a.ctx, a.F), open(card(a.ctx))]).toEqual([null, false]);
  });
  it('the replay starting, and dispose', () => {
    const a = selected();
    a.ctx.bus.emit('replayPhase', { phase: 'settings' });
    expect([marked(a.ctx, a.F), open(card(a.ctx))]).toEqual([null, false]);
    const b = selected();
    b.ctx.bus.emit('replayPhase', { phase: 'done' });
    expect(marked(b.ctx, b.F)).toBe(T2);
    const m = marker(b.ctx), el = card(b.ctx);
    b.ctx.disposer.dispose();
    expect(m.parent).toBeNull();
    expect(el.isConnected).toBe(false);
    key('Delete'); key('KeyZ', { ctrlKey: true });                    // the listeners are gone
    expect(b.F.pieceEdits()).toEqual({});
  });
});

describe('the marker and the build replay', () => {
  it('is in no late list, so the real fadeLate and restoreLate never touch it; after a replay a new selection shows it at its own opacity', () => {
    const { ctx, F } = mount(mini());
    const floors = ctx.floors.map(rec => ({ rec })) as unknown as ReplayFloorRt[];
    const look: LateLook = new WeakMap();
    click(ctx, top(ctx, F, T2, EDGE));
    const m = marker(ctx), [fill, outline] = m.children as [Mesh, LineSegments];
    const late = new Set<unknown>();
    for (const f of ctx.floors) for (const o of f.late) o.traverse(n => late.add(n));
    expect([m, fill, outline].some(o => late.has(o))).toBe(false);
    for (let p = m.parent; p; p = p.parent) expect(late.has(p)).toBe(false);
    recordLate(floors, look);
    fadeLate(floors, look, null, 0);                                  // the replay hides every late object ...
    expect(F.meshOf(T2)!.visible).toBe(false);
    expect([(fill.material as Material).opacity, (outline.material as Material).opacity, fill.visible, outline.visible]).toEqual([0.35, 1, true, true]);
    ctx.bus.emit('replayPhase', { phase: 'settings' });               // ... and says so a moment later: the selection clears
    expect(m.visible).toBe(false);
    fadeLate(floors, look, null, 1);
    restoreLate(floors, look, null);
    F.apply();
    ctx.bus.emit('replayPhase', { phase: 'done' });
    click(ctx, top(ctx, F, T2, EDGE));
    expect(marked(ctx, F)).toBe(T2);
    expect([m.visible, fill.visible, outline.visible]).toEqual([true, true, true]);
    expect([(outline.material as Material).opacity, (fill.material as Material).opacity, (outline.material as Material).transparent]).toEqual([1, 0.35, false]);
  });
});

describe('the marker and photos', () => {
  it('no render of a real photo (modes/photo.ts) shows the marker, selected in Orbit or aimed at in Walk; the next frame shows it again', async () => {
    // a 2D canvas and toBlob for happy-dom (it has neither), as the modes' own tests
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ drawImage: () => {} })) as unknown as HTMLCanvasElement['getContext']);
    const had = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob');
    Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', { configurable: true, writable: true, value: (cb: (b: Blob) => void) => cb(new Blob(['png'], { type: 'image/png' })) });
    try {
      const { ctx, F } = mount(mini(), { editBoxes: true, noDownload: true });
      const seen: boolean[] = [];
      ctx.renderer.render = () => { seen.push(marker(ctx).visible); };
      const flash = document.createElement('div'), thumbs = document.createElement('div');
      const photos = createPhotos(ctx, ctx.modes.state, {
        frameRect: () => ({ x: 0, y: 0, w: 1400, h: 880 }), shift: () => 0, applyCamera: () => {}, where: () => 'overview',
        applyProjection: () => { ctx.camera.clearViewOffset(); ctx.camera.updateProjectionMatrix(); },
        drawFrame: () => {}, flash, photos: thumbs,
      });
      click(ctx, top(ctx, F, T2, EDGE));
      expect(marked(ctx, F)).toBe(T2);
      const shot = photos.takePhoto();
      expect(seen.length).toBeGreaterThan(1);                           // the tiles, then the screen again
      expect(seen.every(v => !v)).toBe(true);
      expect(await shot).toMatchObject({ width: 1920 });
      await wait(20);
      expect(marked(ctx, F)).toBe(T2);                                // back for the next frame
      expect(open(card(ctx))).toBe(true);
      // Walk: the aimed box
      press(ctx.canvas);
      lookDownAt(ctx, F, 'L2-seat-001', 2);
      setMode(ctx, 'walk');
      await wait(60);
      expect(marked(ctx, F)).toBe('L2-seat-001');
      seen.length = 0;
      await photos.takePhoto();
      expect(seen.length).toBeGreaterThan(1);
      expect(seen.every(v => !v)).toBe(true);
      await wait(150);
      expect(marked(ctx, F)).toBe('L2-seat-001');
      // a selection made while it is hushed shows on the next frame; dispose gives the renderer its own method back
      const own = ctx.renderer.setPixelRatio;
      ctx.disposer.dispose();
      expect(ctx.renderer.setPixelRatio).not.toBe(own);
    } finally {
      if (had) Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', had); else delete (HTMLCanvasElement.prototype as { toBlob?: unknown }).toBlob;
    }
  });
});

// =====================================================================================================================
// Step BE (docs/boxes/BE-DESIGN.md BE-2.2 - 2.6, BE-9.2, BE-9.3; the viewer step BE1): several boxes, the Alt frame, the
// card's controls and its support warnings, Move mode, Add box, the legend's rename and palette.
// =====================================================================================================================
interface PointerOpt { shiftKey?: boolean; altKey?: boolean }
/** A press, a move to `to` (when given) and a release with these keys, then the click (as a browser sends them). */
function drag(ctx: TestContext, from: readonly [number, number], to: readonly [number, number] | null, o: PointerOpt = {}): void {
  const c = ctx.canvas, init = { pointerId: 1, pointerType: 'mouse', bubbles: true, ...o };
  c.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: from[0], clientY: from[1], button: 0, buttons: 1 }));
  const end = to ?? from;
  if (to) {
    c.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2, buttons: 1 }));
    c.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: to[0], clientY: to[1], buttons: 1 }));
  }
  c.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: end[0], clientY: end[1], button: 0 }));
  c.dispatchEvent(new MouseEvent('click', { clientX: end[0], clientY: end[1], button: 0, detail: 1, bubbles: true, ...o }));
}
const shiftClick = (ctx: TestContext, at: readonly [number, number]) => drag(ctx, at, null, { shiftKey: true });
const btn = (ctx: TestContext, wt: string) => card(ctx).querySelector<HTMLButtonElement>(`[data-wt=${wt}]`);
const field = (ctx: TestContext, wt: string) => card(ctx).querySelector<HTMLInputElement>(`[data-wt=${wt}]`)!;
/** Types into a card field and sends its change (a browser sends change on Enter or when the field is left). */
function typeIn(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
const more = (ctx: TestContext) => ctx.scene.getObjectByName('furniture-selection-more') as Group;
const be = (F: FurnitureApi) => F as Required<FurnitureApi>;
/** The plan point (three.js) where a screen point meets a horizontal plane at height y. */
function onPlane(ctx: TestContext, at: readonly [number, number], y: number): Vector3 {
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(at[0] / 1400 * 2 - 1, -(at[1] / 880) * 2 + 1), ctx.camera);
  return ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -y), new Vector3())!;
}
/** A screen point over an empty spot of a floor's plate (the first thing the ray meets is that plate), and the spot. */
function plateSpot(ctx: TestContext, F: FurnitureApi, floor: string): { at: [number, number]; hit: Vector3 } {
  const fl = ctx.floorByKey.get(floor)!, ray = new Raycaster();
  const hides = ctx.floors.flatMap(f => [...f.colliders, ...f.walkables]).filter(m => m.visible !== false);
  const boxes = F.pieces().map(p => F.meshOf(p.id)!).filter(m => m.visible);
  for (let x = -4; x <= 6; x += 0.5) for (let y = -4; y <= 6; y += 0.5) {
    const at = screen(ctx, x, fl.modelLevel, -y);
    if (at[0] < 0 || at[0] > 1400 || at[1] < 0 || at[1] > 880) continue;
    ray.setFromCamera(new Vector2(at[0] / 1400 * 2 - 1, -(at[1] / 880) * 2 + 1), ctx.camera);
    const hit = ray.intersectObjects([...boxes, ...hides], false)[0];
    if (hit && fl.walkables.includes(hit.object as Mesh)) return { at: [at[0], at[1]], hit: hit.point.clone() };
  }
  throw new Error(`no empty spot of ${floor}'s plate on the screen`);
}

describe('step BE: several boxes and the frame (BE-2.2; BEA-3)', () => {
  it('Shift+click adds a box and takes it out; a marker per box; the card of several; Delete takes them all in one step', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    shiftClick(ctx, top(ctx, F, 'L2-seat-001'));
    expect(be(F).selected()).toEqual([T2, 'L2-seat-001']);
    expect(marked(ctx, F)).toBe(T2);                                   // BX's marker: the first box
    expect(more(ctx).visible).toBe(true);
    const extra = more(ctx).children.filter(c => c.visible);
    expect(extra.length).toBe(1);
    const seat = F.meshOf('L2-seat-001')!.getWorldPosition(new Vector3()), at = new Vector3().setFromMatrixPosition((extra[0] as Group).matrix);
    expect([at.x, at.z]).toEqual([expect.closeTo(seat.x, 6), expect.closeTo(seat.z, 6)]);
    expect(text(ctx, 'box-many')).toBe('2 boxes · Table / desk 1, Chair / stool 1');
    expect([...card(ctx).children].map(c => c.getAttribute('data-wt'))).toEqual(['box-many', 'box-title', 'box-place', 'box-buttons', 'box-close']);
    expect(text(ctx, 'box-delete')).toBe('Delete 2 boxes (Del)');
    shiftClick(ctx, [5, 5]);                                          // Shift+click on nothing changes nothing
    expect(be(F).selected()).toEqual([T2, 'L2-seat-001']);
    key('Delete');
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-computer-001', 'L2-seat-001', T2]);
    expect(text(ctx, 'box-kind')).toBe('Deleted: 3 boxes');
    key('KeyZ', { ctrlKey: true });                                    // one step back: both tops selected again
    expect(F.pieceEdits()).toEqual({});
    expect(be(F).selected()).toEqual([T2, 'L2-seat-001']);
    shiftClick(ctx, top(ctx, F, T2, EDGE));                            // out again: the card of one
    expect(be(F).selected()).toEqual(['L2-seat-001']);
    expect(text(ctx, 'box-kind')).toBe('Chair / stool');
    expect(more(ctx).visible).toBe(false);
  });

  it('Alt+drag draws a frame: the boxes whose centre is inside are selected, Alt+Shift adds; the controls are off meanwhile and the view does not turn', () => {
    const { ctx, F } = mount(mini());
    const a = top(ctx, F, T2), s = top(ctx, F, 'L2-seat-001');
    const from = [Math.min(a[0], s[0]) - 40, Math.min(a[1], s[1]) - 40] as const, to = [Math.max(a[0], s[0]) + 40, Math.max(a[1], s[1]) + 40] as const;
    const cam = ctx.camera.position.clone();
    let enabledDuring: boolean | null = null;
    ctx.canvas.addEventListener('pointermove', () => { enabledDuring ??= ctx.controls.enabled; });
    drag(ctx, from, to, { altKey: true });
    expect(enabledDuring).toBe(false);
    expect(ctx.controls.enabled).toBe(true);
    expect(ctx.camera.position.distanceTo(cam)).toBeLessThan(1e-9);
    const got = be(F).selected();
    expect(got).toEqual(expect.arrayContaining([T2, 'L2-seat-001', 'L2-computer-001']));
    expect(got.every(id => id.startsWith('L2-'))).toBe(true);         // Level 1's boxes are under Level 2's plate: left out
    expect(q<HTMLElement>(ctx, '[data-wt=box-frame]').style.display).toBe('none');
    key('Escape');
    click(ctx, top(ctx, F, 'L2-cabinet-001'));
    drag(ctx, from, to, { altKey: true, shiftKey: true });             // added to the selection
    expect(be(F).selected()[0]).toBe('L2-cabinet-001');
    expect(be(F).selected().length).toBe(got.length + 1);
    F.setVisible('seat', false);                                       // a hidden kind is not selected by a frame
    key('Escape');
    drag(ctx, from, to, { altKey: true });
    expect(be(F).selected()).not.toContain('L2-seat-001');
  });
});

describe('step BE: the card\'s controls (BE-2.2 - 2.6; BEA-4, BEA-6, BEA-19)', () => {
  it('the kind select: the version\'s kinds, Other kinds, New kind…; a change re-kinds the box at once (one step)', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-seat-001'));
    const sel = card(ctx).querySelector<HTMLSelectElement>('[data-wt=box-kind-select]')!;
    expect(sel.value).toBe('seat');
    const opts = [...sel.querySelectorAll('option')].map(o => o.value);
    expect(opts.slice(0, 10)).toEqual(mini().furnitureKinds!.map(k => k.key));
    expect(opts).toContain('sofa');                                    // a built-in kind the version does not use
    expect(sel.querySelector('optgroup')!.getAttribute('label')).toBe('Other kinds');
    expect(opts.at(-1)).toBe(NEW_KIND);
    typeIn(sel, 'sofa');
    expect(F.pieces().find(p => p.id === 'L2-seat-001')!.kind).toBe('sofa');
    expect(text(ctx, 'box-kind')).toBe('Sofa / armchair');
    key('KeyZ', { ctrlKey: true });
    expect(F.pieces().find(p => p.id === 'L2-seat-001')!.kind).toBe('seat');
    expect(marked(ctx, F)).toBe('L2-seat-001');                         // still selected
  });

  it('a re-kind that changes what stands on what says so first: "Change it" applies, Cancel does not (BEA-19)', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    typeIn(card(ctx).querySelector<HTMLSelectElement>('[data-wt=box-kind-select]')!, 'seat');
    expect(text(ctx, 'box-support-text')).toBe('1 piece on it will stand on the floor');
    expect(be(F).edits()).toEqual({});                                  // nothing yet
    btn(ctx, 'box-support-cancel')!.click();
    expect(text(ctx, 'box-support')).toBeNull();
    expect(be(F).edits()).toEqual({});
    typeIn(card(ctx).querySelector<HTMLSelectElement>('[data-wt=box-kind-select]')!, 'seat');
    btn(ctx, 'box-support-ok')!.click();
    expect(F.pieces().find(p => p.id === T2)!.kind).toBe('seat');
    expect(F.pieces().find(p => p.id === 'L2-computer-001')).toMatchObject({ on: null, z0: 0 });
    // a computer re-kinded into a kind that holds things stands on the floor: said first too
    click(ctx, top(ctx, F, 'L2-computer-001'));
    key('KeyZ', { ctrlKey: true });
    click(ctx, top(ctx, F, 'L2-computer-001'));
    typeIn(card(ctx).querySelector<HTMLSelectElement>('[data-wt=box-kind-select]')!, 'cabinet');
    expect(text(ctx, 'box-support-text')).toBe('It will stand on the floor');
    // the card says what it stands on, and what stays when it is deleted
    btn(ctx, 'box-support-cancel')!.click();
    expect(text(ctx, 'box-on')).toBe('Stands on Table / desk L2-table-001');
  });

  it('New kind…: a name and a colour make a custom kind for the boxes in one step; magenta and an empty name are refused', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-seat-001'));
    typeIn(card(ctx).querySelector<HTMLSelectElement>('[data-wt=box-kind-select]')!, NEW_KIND);
    expect(card(ctx).querySelector('[data-wt=box-newkind]')).not.toBeNull();
    field(ctx, 'box-newkind-colour').value = '#ff2bd6';
    field(ctx, 'box-newkind-name').value = 'Manager chair';
    btn(ctx, 'box-newkind-ok')!.click();
    expect(text(ctx, 'box-newkind-note')).toContain('Magenta');
    field(ctx, 'box-newkind-colour').value = '#16a085';
    field(ctx, 'box-newkind-name').value = '   ';
    btn(ctx, 'box-newkind-ok')!.click();
    expect(text(ctx, 'box-newkind-note')).toContain('1 - 40');
    field(ctx, 'box-newkind-name').value = 'Manager chair';
    btn(ctx, 'box-newkind-ok')!.click();
    expect(F.pieces().find(p => p.id === 'L2-seat-001')!.kind).toBe('custom-1');
    expect(F.kinds().at(-1)).toMatchObject({ key: 'custom-1', label: 'Manager chair', colour: '#16a085', height: 450, added: true });
    expect(text(ctx, 'box-kind')).toBe('Manager chair');
    key('KeyZ', { ctrlKey: true });                                     // one step: the kind and the re-kind
    expect(F.kinds().some(k => k.key === 'custom-1')).toBe(false);
    expect(F.pieces().find(p => p.id === 'L2-seat-001')!.kind).toBe('seat');
  });

  it('the name: in its field (placeholder: the family), kept on change; a hostile name stays text; 61 characters refused; a Thai name says 3ds Max shows the family (BEA-4)', () => {
    const HOSTILE = '" \\ <img src=x onerror=alert(1)> =cmd|\' /C calc\'!A0';
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-seat-001'));
    expect(field(ctx, 'box-name').placeholder).toBe(F.pieces().find(p => p.id === 'L2-seat-001')!.family);
    typeIn(field(ctx, 'box-name'), HOSTILE);
    expect(F.pieces().find(p => p.id === 'L2-seat-001')!.name).toBe(HOSTILE);
    expect(field(ctx, 'box-name').value).toBe(HOSTILE);
    expect(card(ctx).querySelectorAll('img').length).toBe(0);
    typeIn(field(ctx, 'box-name'), 'x'.repeat(61));
    expect(field(ctx, 'box-name').hasAttribute('data-bad')).toBe(true);
    expect(F.pieces().find(p => p.id === 'L2-seat-001')!.name).toBe(HOSTILE);
    typeIn(field(ctx, 'box-name'), 'เก้าอี้ผู้จัดการ');
    expect(text(ctx, 'box-name-note')).toBe('3ds Max shows the family for names it cannot write');
    typeIn(field(ctx, 'box-name'), 'Boss');
    expect(text(ctx, 'box-name-note')).toBeNull();
    key('Delete', {}, field(ctx, 'box-name'));                          // typing never deletes
    expect(F.pieceEdits()).toEqual({});
  });

  it('turn −90° / +90° about the centre, a typed direction, the sides with the folding line, Back to the drawing (BEA-6)', () => {
    const { ctx, F } = mount(mini());
    const P = () => F.pieces().find(p => p.id === T2)!;
    click(ctx, top(ctx, F, T2, EDGE));
    const [x, y] = [P().x, P().y];
    btn(ctx, 'box-turn-right')!.click();
    expect([P().x, P().y, P().rot]).toEqual([x, y, 135]);
    btn(ctx, 'box-turn-left')!.click();
    btn(ctx, 'box-turn-left')!.click();
    expect(P().rot).toBe(315);                                          // 135 - 180 = -45: its real turn 315 (no fold since WO-4)
    expect(field(ctx, 'box-rot').value).toBe('315');
    typeIn(field(ctx, 'box-rot'), '10');
    expect(P().rot).toBe(10);
    typeIn(field(ctx, 'box-rot'), 'abc');
    expect(field(ctx, 'box-rot').hasAttribute('data-bad')).toBe(true);
    expect([field(ctx, 'box-long').value, field(ctx, 'box-short').value]).toEqual(['1400', '1000']);
    field(ctx, 'box-long').value = '600';
    field(ctx, 'box-long').dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: field(ctx, 'box-short') }));
    expect(P().w).toBe(1.4);                                            // from one side to the other: nothing kept yet
    field(ctx, 'box-short').value = '1200';                             // the short side longer: shown the other way round
    field(ctx, 'box-short').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect([P().w, P().d, P().rot]).toEqual([1.2, 0.6, 100]);
    expect(text(ctx, 'box-fold')).toBe('Shown as 1200 × 600, turned 90°: the same box');
    expect(text(ctx, 'box-size')).toBe('1.20 × 0.60 × 0.75 m · Level 2');
    field(ctx, 'box-long').value = '5';                                 // 10 mm at least
    field(ctx, 'box-long').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(field(ctx, 'box-long').hasAttribute('data-bad')).toBe(true);
    btn(ctx, 'box-back')!.click();
    expect([P().x, P().y, P().rot, P().w, P().d]).toEqual([x, y, 45, 1.4, 1]);
    expect(btn(ctx, 'box-back')).toBeNull();                            // nothing to go back from
    expect(be(F).edits()).toEqual({});
  });

  it('Turn +90° twice on a desk drawn at 90°: the direction field reads 270 and the computer keeps its side of the desk (WO-4 / F6)', () => {
    const m = mini();                                                    // the desk of level 2 drawn at 90 (long side north - south), its computer 0.4 m north of the middle
    const desk = m.furniture!.find(p => p.id === T2)!, pc = m.furniture!.find(p => p.id === 'L2-computer-001')!;
    Object.assign(desk, { x: 2, y: 2, rot: 90 });
    Object.assign(pc, { x: 2, y: 2.4, rot: 90 });
    const { ctx, F } = mount(m);
    const P = (id: string) => F.pieces().find(p => p.id === id)!;
    click(ctx, top(ctx, F, T2, EDGE));                                   // the south end of the desk, away from the computer
    expect(field(ctx, 'box-rot').value).toBe('90');
    btn(ctx, 'box-turn-right')!.click();
    expect(field(ctx, 'box-rot').value).toBe('180');
    expect(P(T2)).toMatchObject({ x: 2, y: 2, rot: 180, placed: true });
    expect(P('L2-computer-001')).toMatchObject({ rot: 180, follows: T2, on: T2 });
    expect([P('L2-computer-001').x, P('L2-computer-001').y]).toEqual([expect.closeTo(1.6, 9), expect.closeTo(2, 9)]);    // turned +90 about the desk's middle
    btn(ctx, 'box-turn-right')!.click();
    expect(field(ctx, 'box-rot').value).toBe('270');                     // the real turn: not folded to 90, which is the drawn desk's own
    expect(be(F).edits().pieceEdits![T2]!.place).toMatchObject({ rot: 270 });
    expect(P(T2)).toMatchObject({ x: 2, y: 2, rot: 270, placed: true });
    expect(P('L2-computer-001')).toMatchObject({ rot: 270, follows: T2, on: T2 });
    expect([P('L2-computer-001').x, P('L2-computer-001').y]).toEqual([expect.closeTo(2, 9), expect.closeTo(1.6, 9)]);    // the far end of the desk's own frame: the same side of the desk (0.4 m ahead of its middle, turned by 180)
    btn(ctx, 'box-turn-right')!.click();
    expect(field(ctx, 'box-rot').value).toBe('0');                       // 270 + 90 = 360 is 0
    btn(ctx, 'box-turn-right')!.click();
    expect(field(ctx, 'box-rot').value).toBe('90');                      // back to the drawn turn: no place, the computer as drawn
    expect(P(T2).placed).toBeUndefined();
    expect([P('L2-computer-001').x, P('L2-computer-001').y, P('L2-computer-001').rot]).toEqual([2, 2.4, 90]);
    expect(be(F).edits()).toEqual({});
  });

  it('Back to the drawing of a computer kept while its desk is deleted says so first: it would go with the desk (R6 kept places, R7)', () => {
    const { ctx, F } = mount(mini());
    const PC = 'L2-computer-001', pc = () => F.pieces().find(p => p.id === PC)!;
    const drawn = { x: 3.1, y: 4, rot: 45, w: 0.74, d: 0.43 };          // its own model place, drawing frame (offset 1, 2)
    // a 3ds Max file that deleted the desk and kept the computer where it is: its place is kept (else it would go too)
    be(F).setEdits({ pieceEdits: { [T2]: { removed: true }, [PC]: { place: drawn } } });
    expect(pc()).toMatchObject({ placed: true, on: null, x: 2.1, y: 2 });
    expect(pc().removed).toBeUndefined();
    expect(be(F).edits().pieceEdits).toEqual({ [PC]: { place: drawn }, [T2]: { removed: true } });
    be(F).select([PC]);
    btn(ctx, 'box-back')!.click();
    expect(text(ctx, 'box-support-text')).toBe('It will be deleted with Table / desk L2-table-001, which is deleted');
    btn(ctx, 'box-support-cancel')!.click();
    expect(pc().removed).toBeUndefined();
    expect(text(ctx, 'box-support-text')).toBeNull();
    btn(ctx, 'box-back')!.click();
    btn(ctx, 'box-support-ok')!.click();                                // one step: it goes with its desk
    expect(pc().removed).toBe(true);
    expect(be(F).edits().pieceEdits).toEqual({ [PC]: { removed: true }, [T2]: { removed: true } });   // BX's closed set
    key('KeyZ', { ctrlKey: true });
    expect(pc()).toMatchObject({ placed: true, on: null });
    expect(pc().removed).toBeUndefined();
    // with the desk standing, Back to the drawing is at once (nothing would be deleted): the computer is on its desk again
    F.restorePiece(T2);
    be(F).select([PC]);
    btn(ctx, 'box-turn-right')!.click();
    expect(pc().placed).toBe(true);
    btn(ctx, 'box-back')!.click();
    expect(text(ctx, 'box-support-text')).toBeNull();
    expect(pc()).toMatchObject({ on: T2, x: 2.1, y: 2, rot: 45 });
    expect(pc().placed).toBeUndefined();
    expect(be(F).edits()).toEqual({});
  });
});

describe('step BE: Move mode (BE-2.6; BEA-6)', () => {
  it('M turns it on with a selection; a drag on a selected box moves it and what follows it (one step); a drag elsewhere turns the view; Esc ends it', () => {
    const { ctx, F } = mount(mini());
    key('KeyM');                                                        // nothing selected: no move mode
    expect(be(F).moveMode(false)).toBe(false);
    click(ctx, top(ctx, F, T2, EDGE));
    key('KeyM');
    expect(text(ctx, 'box-move')).toBe('Moving… (M)');
    expect(btn(ctx, 'box-move')!.getAttribute('aria-pressed')).toBe('true');
    const from = top(ctx, F, T2, EDGE), to = [from[0] + 60, from[1] + 30] as const;
    const y = F.meshOf(T2)!.getWorldPosition(new Vector3()).y;
    const a = onPlane(ctx, from, y), b = onPlane(ctx, to, y);
    const before = F.pieces().find(p => p.id === T2)!, pc0 = F.pieces().find(p => p.id === 'L2-computer-001')!;
    drag(ctx, from, to);
    const after = F.pieces().find(p => p.id === T2)!;
    expect(after.x - before.x).toBeCloseTo(b.x - a.x, 2);
    expect(after.y - before.y).toBeCloseTo(-(b.z - a.z), 2);
    expect(after.placed).toBe(true);
    const pc = F.pieces().find(p => p.id === 'L2-computer-001')!;
    expect(pc.follows).toBe(T2);
    expect(pc.x - pc0.x).toBeCloseTo(after.x - before.x, 2);
    expect(Object.keys(be(F).edits().pieceEdits!)).toEqual([T2]);     // one place; the follower has none
    expect(marked(ctx, F)).toBe(T2);
    expect(ctx.controls.enabled).toBe(true);
    // a drag that starts on the sky turns the view: nothing moves
    const now = be(F).edits();
    drag(ctx, [5, 5], [80, 40]);
    expect(be(F).edits()).toEqual(now);
    ctx.camera.position.set(0, 40, 8); ctx.controls.target.set(0, 0, 0); ctx.camera.lookAt(0, 0, 0); ctx.camera.updateMatrixWorld();   // the view again
    // below 4 px it was a click (on another box: it is selected)
    drag(ctx, top(ctx, F, 'L2-seat-001'), null);
    expect(marked(ctx, F)).toBe('L2-seat-001');
    key('Escape');
    expect(text(ctx, 'box-move')).toBe('Move (M)');
    key('KeyZ', { ctrlKey: true });
    expect(be(F).edits()).toEqual({});
  });
});

describe('step BE: Add box (BE-2.5; BEA-5)', () => {
  it('the button turns add mode on (the line names the kind; a crosshair); a click on a floor places a box there, selected; Shift keeps it on; Esc ends it', () => {
    const { ctx, F } = mount(mini());
    const add = q<HTMLButtonElement>(ctx, '[data-wt=furniture-add]');
    expect(add.textContent).toBe('Add box');
    add.click();
    const hint = q<HTMLElement>(ctx, '[data-wt=box-add-hint]');
    expect(hint.style.display).toBe('block');
    expect(hint.textContent).toBe('Click a floor to place a Other furniture box · drag for its size · Shift+click to place more · Esc to stop');
    expect(ctx.canvas.style.cursor).toBe('crosshair');
    const spot = plateSpot(ctx, F, 'L2');
    drag(ctx, spot.at, null);
    const id = be(F).selected()[0]!;
    expect(id).toBe('L2-other-901');
    const p = F.pieces().find(x => x.id === id)!;
    expect(p).toMatchObject({ added: 'app', w: 0.6, d: 0.6, rot: 0, floor: 'L2' });
    expect(p.x).toBeCloseTo(spot.hit.x, 2);
    expect(p.y).toBeCloseTo(-spot.hit.z, 2);
    expect(hint.style.display).toBe('none');                            // one box
    expect(text(ctx, 'box-kind')).toBe('Other furniture');
    // Shift: more boxes; a press on a box selects it and adds nothing; Esc ends it
    add.click();
    drag(ctx, plateSpot(ctx, F, 'L2').at, null, { shiftKey: true });
    expect(hint.style.display).toBe('block');
    expect(F.pieces().filter(x => x.added).length).toBe(2);
    drag(ctx, top(ctx, F, 'L2-seat-001'), null);
    expect(be(F).selected()).toEqual(['L2-seat-001']);
    expect(F.pieces().filter(x => x.added).length).toBe(2);
    key('Escape');
    expect(hint.style.display).toBe('none');
    expect(ctx.canvas.style.cursor).toBe('');
  });

  it('a drag on a floor draws the box\'s size (the controls off meanwhile); the kind is the last one used', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-seat-001'));
    typeIn(card(ctx).querySelector<HTMLSelectElement>('[data-wt=box-kind-select]')!, 'cabinet');
    q<HTMLButtonElement>(ctx, '[data-wt=furniture-add]').click();
    expect(q(ctx, '[data-wt=box-add-hint]').textContent).toContain('a Cabinet / casework box');
    const spot = plateSpot(ctx, F, 'L2'), to = [spot.at[0] + 40, spot.at[1] + 20] as const;
    const a = onPlane(ctx, spot.at, spot.hit.y), b = onPlane(ctx, to, spot.hit.y);
    drag(ctx, spot.at, to);
    const p = F.pieces().find(x => x.added)!;
    expect(p.id).toBe('L2-cabinet-901');
    expect(Math.max(p.w, p.d)).toBeCloseTo(Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z)), 2);
    expect(Math.min(p.w, p.d)).toBeCloseTo(Math.max(0.1, Math.min(Math.abs(b.x - a.x), Math.abs(b.z - a.z))), 2);
    expect(ctx.controls.enabled).toBe(true);
  });
});

describe('step BE: the legend (BE-2.3, BE-9.3; BEA-2)', () => {
  const rowOf = (ctx: TestContext, k: string) => q<HTMLElement>(ctx, `[data-wt=furniture-row][data-kind="${k}"]`);
  const labelOf = (ctx: TestContext, k: string) => rowOf(ctx, k).querySelector<HTMLElement>('[data-wt=kind-label]')!;
  it('a double-click on a kind\'s name renames it in place: Enter keeps, Escape cancels, leaving keeps, \'\' gives back the drawing\'s name', () => {
    const { ctx, F } = mount(mini());
    expect(labelOf(ctx, 'seat').title).toBe('Double-click to rename');
    labelOf(ctx, 'seat').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    let input = labelOf(ctx, 'seat').querySelector<HTMLInputElement>('[data-wt=kind-rename]')!;
    expect(input.value).toBe('Chair / stool');
    input.value = 'Guest chair';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(labelOf(ctx, 'seat').textContent).toBe('Guest chair (4)');
    expect(F.kinds().find(k => k.key === 'seat')!.label).toBe('Guest chair');
    labelOf(ctx, 'seat').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    input = labelOf(ctx, 'seat').querySelector<HTMLInputElement>('[data-wt=kind-rename]')!;
    input.value = 'Nope';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(labelOf(ctx, 'seat').textContent).toBe('Guest chair (4)');
    labelOf(ctx, 'seat').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    input = labelOf(ctx, 'seat').querySelector<HTMLInputElement>('[data-wt=kind-rename]')!;
    input.value = '';
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(labelOf(ctx, 'seat').textContent).toBe('Chair / stool (4)');
    expect(be(F).edits()).toEqual({});
    labelOf(ctx, 'seat').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    input = labelOf(ctx, 'seat').querySelector<HTMLInputElement>('[data-wt=kind-rename]')!;
    input.value = '<b onclick="window.__pwned = 9">bold</b>';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(labelOf(ctx, 'seat').textContent).toBe('<b onclick="window.__pwned = 9">bold</b> (4)');
    expect(rowOf(ctx, 'seat').querySelectorAll('b').length).toBe(0);
  });

  it('the swatch opens the palette: a swatch recolours (boxes and row), magenta is refused with a word, the colour picker too', () => {
    const { ctx, F } = mount(mini());
    const sw = () => rowOf(ctx, 'seat').querySelector<HTMLElement>('[data-wt=kind-swatch]')!;
    expect(sw().title).toBe('Click to change the colour');
    sw().click();
    const pal = q<HTMLElement>(ctx, '[data-wt=kind-palette]');
    expect(pal.style.display).toBe('block');
    expect(pal.querySelectorAll('[data-wt=palette-swatch]').length).toBe(30);
    expect([...pal.querySelectorAll('[data-wt=palette-swatch]')].some(b => b.getAttribute('data-colour') === MARKER_COLOUR)).toBe(false);
    pal.querySelector<HTMLButtonElement>('[data-wt=palette-swatch][data-colour="#16a085"]')!.click();
    expect(pal.style.display).toBe('none');
    expect(F.kinds().find(k => k.key === 'seat')!.colour).toBe('#16a085');
    expect(((F.meshOf('L1-seat-001')!.material as Material & { color: Color }).color.getHexString())).toBe('16a085');
    sw().click();
    const picker = pal.querySelector<HTMLInputElement>('[data-wt=palette-input]')!;
    picker.value = '#ff2bd6';
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    expect(pal.querySelector('[data-wt=palette-note]')!.textContent).toBe(MAGENTA_REFUSED);
    expect(F.kinds().find(k => k.key === 'seat')!.colour).toBe('#16a085');
    picker.value = '#123456';
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    expect(F.kinds().find(k => k.key === 'seat')!.colour).toBe('#123456');
  });

  it('the hint names every way in; Add box sits just above the deleted boxes\' line; an added kind gets a row after the model\'s', () => {
    const { ctx, F } = mount(mini());
    expect(q(ctx, '[data-wt=furniture-edit-hint]').textContent).toBe(EDIT_HINT);
    F.removePiece('L1-seat-001');
    be(F).addKind('Locker', '#16a085');
    const kids = [...q(ctx, '[data-wt=furniture]').children].map(c => c.getAttribute('data-wt'));
    expect(kids.slice(-3)).toEqual(['furniture-add-line', 'furniture-removed', 'furniture-buttons']);
    const rows = [...ctx.ui.root.querySelectorAll('[data-wt=furniture-row]')].map(r => r.getAttribute('data-kind'));
    expect(rows.at(-1)).toBe('custom-1');
    expect(kids.indexOf('furniture-add-line')).toBe(kids.lastIndexOf('furniture-row') + 1);
  });

  it('the hover tip shows a box\'s name first (text)', async () => {
    const { ctx, F } = mount(mini());
    be(F).setName(T2, '<i>Boss desk</i>');
    ctx.canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: top(ctx, F, T2, EDGE)[0], clientY: top(ctx, F, T2, EDGE)[1], buttons: 0, pointerType: 'mouse', bubbles: true }));
    await wait(80);
    const tip = q<HTMLElement>(ctx, '[data-wt=furniture-tip]');
    expect(tip.firstElementChild!.textContent).toBe('<i>Boss desk</i>');
    expect(tip.querySelectorAll('i').length).toBe(0);
    expect(tip.textContent!.startsWith('<i>Boss desk</i>Table / desk')).toBe(true);
  });
});

// =====================================================================================================================
// The review BER (docs/contract-issues/BER.md): the viewer's findings, each as its reviewer found it.
// =====================================================================================================================
describe('the review BER', () => {
  const rowOf = (ctx: TestContext, k: string) => q<HTMLElement>(ctx, `[data-wt=furniture-row][data-kind="${k}"]`);
  it('R2-1: a record from elsewhere that gives a selected added box\'s number to another box drops it from the selection', () => {
    const { ctx, F } = mount(mini());
    const id = be(F).addBox({ floor: 'L2', x: 5, y: 5 })!;              // selected with its card, as Add box leaves it
    expect(be(F).selected()).toEqual([id]);
    expect(open(card(ctx))).toBe(true);
    const mine = be(F).edits().addedBoxes![0]!;
    // the 412 merge: this tab's box minted again, the other tab's box under the old number (a plain set, as the page)
    be(F).setEdits({ ...be(F).edits(), addedBoxes: [{ ...mine, x: -3, y: 8 }, { ...mine, id: 'L2-other-902' }], lastAdded: { 'L2-other': 902 } });
    expect(be(F).selected()).toEqual([]);
    expect(open(card(ctx))).toBe(false);
    key('Delete');                                                      // nothing selected: the other tab's box stays
    expect(be(F).edits().addedBoxes!.map(b => b.id)).toEqual(['L2-other-901', 'L2-other-902']);
  });

  it('R2-2: the host\'s select from Walk goes to Orbit first, so the card\'s controls act on the box it shows', async () => {
    const { ctx, F } = mount(mini());
    ctx.modes.setMode = m => setMode(ctx, m as 'orbit' | 'walk' | 'ghost');
    setMode(ctx, 'walk');
    lookDownAt(ctx, F, 'L2-seat-001', 2);                                // the crosshair on another box
    expect(be(F).select([T2])).toEqual([T2]);
    expect(ctx.modes.mode).toBe('orbit');
    await wait(250);                                                     // no aim in Orbit: the selection stays
    expect(be(F).selected()).toEqual([T2]);
    expect(text(ctx, 'box-id')).toBe(T2);
    typeIn(field(ctx, 'box-name'), 'Reception desk');
    expect(F.pieces().find(p => p.id === T2)!.name).toBe('Reception desk');
    expect(F.pieces().find(p => p.id === 'L2-seat-001')!.name).toBeUndefined();
    ctx.modes.state.locked = true;                                       // the replay runs: nothing
    expect(be(F).select(['L2-seat-001'])).toEqual([]);
  });

  it('R2-3: Add box after the kind it used last went away places a box of the default kind, and says so', () => {
    const { ctx, F } = mount(mini());
    const k = be(F).addKind('Locker', '#16a085')!;
    be(F).setKind(['L2-seat-001'], k);
    key('KeyZ', { ctrlKey: true });
    key('KeyZ', { ctrlKey: true });
    expect(F.kinds().some(x => x.key === k)).toBe(false);
    q<HTMLButtonElement>(ctx, '[data-wt=furniture-add]').click();
    expect(q(ctx, '[data-wt=box-add-hint]').textContent).toBe('Click a floor to place a Other furniture box · drag for its size · Shift+click to place more · Esc to stop');
    const id = be(F).addBox({ floor: 'L2', x: 5, y: 5 });
    expect(id).toBe('L2-other-901');
    expect(F.pieces().find(p => p.id === id)!.kind).toBe('other');
  });

  it('R2-6: a record from elsewhere that leaves the card as it is keeps what is typed there; the legend keeps a rename', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, 'L2-seat-001'));
    const name = field(ctx, 'box-name');
    name.focus();
    name.value = 'Reception ch';
    be(F).setEdits(be(F).edits());                                       // the same record (a save adopted)
    be(F).setEdits({ pieceEdits: { 'L1-seat-002': { name: 'Other tab' } } });   // another box changed elsewhere
    expect(field(ctx, 'box-name')).toBe(name);
    expect(name.value).toBe('Reception ch');
    expect(document.activeElement).toBe(name);
    // a kind's name being typed in the legend
    rowOf(ctx, 'seat').querySelector('[data-wt=kind-label]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const input = rowOf(ctx, 'seat').querySelector<HTMLInputElement>('[data-wt=kind-rename]')!;
    input.value = 'Guest ch';
    be(F).setEdits({ pieceEdits: { 'L1-seat-002': { name: 'Other tab again' } } });
    expect(document.activeElement).toBe(input);
    expect(F.kinds().find(x => x.key === 'seat')!.label).toBe('Chair / stool');   // nothing saved half-typed
  });

  it('R2-7: Move mode moves what stands on a desk with it during the drag, the desk\'s first move included', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    key('KeyM');
    const from = top(ctx, F, T2, EDGE), to = [from[0] + 60, from[1] + 30] as const;
    const desk = F.meshOf(T2)!, pc = F.meshOf('L2-computer-001')!;
    const d0 = desk.position.clone(), c0 = pc.position.clone();
    const c = ctx.canvas, init = { pointerId: 1, pointerType: 'mouse', bubbles: true };
    c.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: from[0], clientY: from[1], button: 0, buttons: 1 }));
    c.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: to[0], clientY: to[1], buttons: 1 }));
    const moved = desk.position.clone().sub(d0);
    expect(moved.length()).toBeGreaterThan(0.1);
    expect(pc.position.clone().sub(c0).distanceTo(moved)).toBeLessThan(1e-9);   // live, with the desk
    c.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: to[0], clientY: to[1], button: 0 }));
    expect(F.pieces().find(p => p.id === 'L2-computer-001')!.follows).toBe(T2);
  });

  it('R4-4: Enter in the name field keeps the name and gives the keys back: M then turns Move mode on', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    const name = field(ctx, 'box-name');
    name.focus();
    name.value = 'Desk A';
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(F.pieces().find(p => p.id === T2)!.name).toBe('Desk A');
    expect(card(ctx).contains(document.activeElement)).toBe(false);
    key('KeyM');
    expect(text(ctx, 'box-move')).toBe('Moving… (M)');
    expect(F.pieces().find(p => p.id === T2)!.name).toBe('Desk A');
  });

  it('R4-5: a click picks the box where the button went down (full precision), not at the click\'s whole pixels', () => {
    const { ctx, F } = mount(mini());
    const [x, y] = top(ctx, F, 'L2-seat-001');
    const c = ctx.canvas;
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: x + 0.4, clientY: y + 0.4, button: 0, buttons: 1, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: x + 0.4, clientY: y + 0.4, button: 0, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5, button: 0, detail: 1, bubbles: true }));   // (as cut)
    expect(be(F).selected()).toEqual(['L2-seat-001']);
  });

  it('R4-8: a kind made with "New kind…" shows its height in the legend at once', () => {
    const { ctx, F } = mount(mini());
    const k = be(F).addKind('Probe kind', '#16a085')!;
    const h = rowOf(ctx, k).querySelector<HTMLInputElement>('[data-wt=kind-height]')!;
    expect(h.value).toBe(String(F.kinds().find(x => x.key === k)!.height));
    expect(h.value).not.toBe('');
  });
});

describe('the stopped check\'s scenarios, 8 Dec: the card follows what stands on the box', () => {
  // F3 (docs/FOCUS-AND-RISKS.md): since R2-6 the card is drawn again only when its signature changes; what the card says
  // about OTHER boxes (what stands on the selected box, what it stands on) must be in that signature.
  const PC = 'L2-computer-001';
  const ON = '1 piece stands on it (Computer / monitor): it is deleted with it.';

  it('Ctrl+Z brings the computer back onto the selected desk: the card says it is deleted with it', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-cascade')).toBe(ON);
    be(F).setPlace([PC], { dx: 3, dy: 0 });                              // the computer moved off the desk (one step)
    click(ctx, top(ctx, F, T2, EDGE));
    expect(be(F).selected()).toEqual([T2]);
    key('KeyZ', { ctrlKey: true });                                      // its move undone: it stands on the desk again
    expect(F.pieces().find(p => p.id === PC)!.on).toBe(T2);
    expect(be(F).selected()).toEqual([T2]);
    expect(text(ctx, 'box-cascade')).toBe(ON);
  });

  it('a record from elsewhere moves the computer off the selected desk: the card no longer says it goes with it', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-cascade')).toBe(ON);
    const pc = F.pieces().find(p => p.id === PC)!;
    const [ox, oy] = (loadModel('mini').offset ?? [0, 0]) as [number, number];
    be(F).setEdits({ pieceEdits: { [PC]: { place: { x: pc.x + ox + 3, y: pc.y + oy, rot: pc.rot, w: pc.w, d: pc.d } } } });
    expect(F.pieces().find(p => p.id === PC)!.on ?? null).toBeNull();
    expect(text(ctx, 'box-cascade')).toBeNull();
  });

  it('the desk a selected computer stands on goes to another kind of support: its "Stands on" and "from" lines follow', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, PC));
    expect(be(F).selected()).toEqual([PC]);
    expect(text(ctx, 'box-on')).toBe(`Stands on Table / desk ${T2}`);
    expect(text(ctx, 'box-size')).toContain(', from 0.75 m');
    be(F).setKind([T2], 'cabinet');                                      // still a support: the computer still stands on it
    expect(be(F).selected()).toEqual([PC]);
    expect(F.pieces().find(p => p.id === PC)!.on).toBe(T2);
    expect(text(ctx, 'box-on')).toBe(`Stands on Cabinet / casework ${T2}`);
    expect(text(ctx, 'box-size')).toContain(', from 0.90 m');
  });

  it('R2-6 still holds with the desk selected: a change of what stands on it that the card does not show keeps what is typed', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-cascade')).toBe(ON);
    const name = field(ctx, 'box-name');
    name.focus();
    name.value = 'Reception de';
    be(F).setEdits({ pieceEdits: { [PC]: { name: 'Front screen' } } });   // the computer on the desk is named: the card says the same
    expect(F.pieces().find(p => p.id === PC)!.name).toBe('Front screen');
    expect(field(ctx, 'box-name')).toBe(name);
    expect(name.value).toBe('Reception de');
    expect(document.activeElement).toBe(name);
    expect(text(ctx, 'box-cascade')).toBe(ON);
  });
});

describe('FVR R2-2: Present stops box editing on the staff page', () => {
  it('Orbit: no marker, no click selects, M, Delete and Ctrl+Z do nothing to boxes while presenting; leaving Present gives it all back', () => {
    const { ctx, F } = mount(mini());
    const present = createPresent(ctx, () => null);
    click(ctx, top(ctx, F, 'L2-seat-001'));
    key('Delete');                                                    // one box deleted: something for Ctrl+Z to undo
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-seat-001']);
    click(ctx, top(ctx, F, T2, EDGE));
    expect(marked(ctx, F)).toBe(T2);
    present.set(true);
    expect(ctx.ui.root.hasAttribute('data-present')).toBe(true);
    expect(marked(ctx, F)).toBeNull();                                // the selection went with the presentation
    expect(F.selected!()).toEqual([]);
    click(ctx, top(ctx, F, T2, EDGE));                                // a click on a box selects nothing
    expect(marked(ctx, F)).toBeNull();
    expect(F.select!([T2])).toEqual([]);                              // nor does the host's select
    key('KeyM'); key('Delete'); key('KeyZ', { ctrlKey: true });
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-seat-001']);     // nothing deleted, nothing undone
    expect(F.moveMode!(false)).toBe(false);                           // no Move mode was turned on
    present.set(false);
    click(ctx, top(ctx, F, T2, EDGE));
    expect(marked(ctx, F)).toBe(T2);
    key('KeyM');
    expect(text(ctx, 'box-move')).toBe('Moving… (M)');                // Move mode is back
    key('KeyM');
    key('KeyZ', { ctrlKey: true });
    expect(F.pieceEdits()).toEqual({});                               // Ctrl+Z undoes the earlier delete again (the chair is back, selected)
    key('Delete');
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-seat-001']);
  });

  it('Walk: no aim marker and Delete takes no box while presenting; the aim is back when Present ends', async () => {
    const { ctx, F } = mount(mini());
    const present = createPresent(ctx, () => null);
    press(ctx.canvas);                                                // the click that took the pointer
    lookDownAt(ctx, F, T2, 3, EDGE);
    setMode(ctx, 'walk');
    await wait(60);
    expect(marked(ctx, F)).toBe(T2);
    present.set(true);
    await wait(250);
    expect(marked(ctx, F)).toBeNull();
    key('Delete'); key('KeyZ', { ctrlKey: true });
    expect(F.pieceEdits()).toEqual({});
    expect(F.select!([T2])).toEqual([]);                              // the host's select does not leave Walk for Orbit
    expect(ctx.modes.mode).toBe('walk');
    present.set(false);
    await wait(250);
    expect(marked(ctx, F)).toBe(T2);
    key('Delete');
    expect(Object.keys(F.pieceEdits())).toEqual(['L2-computer-001', T2]);
  });
});
