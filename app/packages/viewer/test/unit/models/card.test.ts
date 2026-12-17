// @vitest-environment happy-dom
// Step FV1 (docs/fv/FV-DESIGN.md FV-2.1 items 3 - 5, FV-2.4, FV-2.5): the box card's Model row (src/furniture/card-model.ts,
// wired in select.ts) on the model layer of the shared test context with a fake file reader: what the line says, the levels
// a choice goes to, the choices as undo steps in the record, Mirror (left-right, the front kept) and "Mirror like this one",
// the notes (placed by its box, gone, failed, loading), several boxes, untrusted names, the legend's Models tick.
// Written by the main session, 11 Dec 2026.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { FurnitureApi, ModelChoices, ModelsApi, Placement, ViewerLibrary } from '../../../src/contracts';
import {
  AUTO_MODEL, FAILED_NOTE, GONE_NOTE, HIDDEN_MANY_NOTE, HIDDEN_NOTE, LOADING_NOTE, MIXED_MODEL, PLACED_BY_ADDED_BOX, PLACED_BY_BOX,
} from '../../../src/furniture/card-model';
import { furnitureHooks, installFurniture } from '../../../src/furniture/index';
import { makeModels } from '../../../src/models/index';
import type { ReadCopy } from '../../../src/models/load';
import { makeTestContext, type TestContext } from '../../harness/context';
import { loadModel } from '../furniture/util';

// ------------------------------------------------------------------------------------------------ the fake files
interface Reads { fail: Set<string>; hold: Map<string, (() => void) | null> }
const newReads = (): Reads => ({ fail: new Set(), hold: new Map() });
function fakeScene(url: string): Group {
  const g = new Group();
  g.name = url;
  g.add(new Mesh(new BoxGeometry(0.5, 0.8, 0.5).translate(0, 0.4, 0), new MeshStandardMaterial({ color: 0x777777 })));
  return g;
}
const reader = (r: Reads): ReadCopy => url => {
  if (r.fail.has(url)) return Promise.reject(new Error('HTTP 404'));
  if (!r.hold.has(url)) return Promise.resolve(fakeScene(url));
  return new Promise(resolve => { r.hold.set(url, () => resolve(fakeScene(url))); });
};
const flush = () => new Promise<void>(res => setTimeout(res, 0));

// ------------------------------------------------------------------------------------------------ the library
const MOLLIE = 'm0123456789ab', TABLE = 'm00000000c0de', GONE = 'mdeaddeaddead';
const MOLLIE_FORM = 'mollie_chair_a685_revit-a6852';
const library = (mollieName = 'Mollie chair'): ViewerLibrary => ({
  models: [
    {
      key: MOLLIE, name: mollieName, kind: 'seat', families: ['Mollie_Chair_A685_Revit - A685 2'], origin: 'insertion',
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
interface Mount { ctx: TestContext; F: Required<FurnitureApi>; M: Required<ModelsApi>; reads: Reads }
function mount(o: { library?: ViewerLibrary | null; placements?: Record<string, Placement>; modelChoices?: ModelChoices; reads?: Reads } = {}): Mount {
  const ctx = makeTestContext({ model: loadModel('mini'), stamp: 'abcdef123456', options: { editBoxes: true } });
  Object.assign(ctx.project, { library: o.library === undefined ? library() : o.library, placements: o.placements ?? null, modelChoices: o.modelChoices ?? null });
  const F = installFurniture(ctx)! as Required<FurnitureApi>;
  ctx.furniture = F;
  const reads = o.reads ?? newReads();
  const M = makeModels(ctx, furnitureHooks.get(ctx)!, reader(reads)) as Required<ModelsApi>;
  ctx.models = M;
  live.push(ctx);
  return { ctx, F, M, reads };
}
beforeEach(() => { localStorage.clear(); });
afterEach(() => { for (const c of live) c.disposer.dispose(); live = []; localStorage.clear(); vi.restoreAllMocks(); });

const card = (ctx: TestContext) => ctx.ui.root.querySelector<HTMLElement>('[data-wt=box-card]')!;
const part = <T extends HTMLElement = HTMLElement>(ctx: TestContext, wt: string) => card(ctx).querySelector<T>(`[data-wt=${wt}]`);
const textOf = (ctx: TestContext, wt: string) => part(ctx, wt)?.textContent ?? null;
const modelSelect = (ctx: TestContext) => part<HTMLSelectElement>(ctx, 'box-model-select')!;
const targetSelect = (ctx: TestContext) => part<HTMLSelectElement>(ctx, 'box-model-target')!;
function pick(ctx: TestContext, wt: string, value: string): void {
  const s = part<HTMLSelectElement>(ctx, wt)!;
  s.value = value;
  s.dispatchEvent(new Event('change', { bubbles: true }));
}
const press = (ctx: TestContext, wt: string) => part<HTMLButtonElement>(ctx, wt)!.click();
/** Each option: its value, its text and the label of its group (null outside one). */
const optionsOf = (s: HTMLSelectElement) => [...s.querySelectorAll('option')].map(o =>
  [o.value, o.textContent, o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement.getAttribute('label') : null]);
const undo = (ctx: TestContext) => furnitureHooks.get(ctx)!.actions!.undo();
const wrapOf = (F: FurnitureApi, id: string): Group | null =>
  (F.meshOf(id)?.children.find(c => c.name.startsWith('model:')) as Group | undefined) ?? null;
/** The model's matrix in its floor group's frame (box local . wrap). */
const inGroup = (F: FurnitureApi, id: string) => new Matrix4().multiplyMatrices(F.meshOf(id)!.matrix, wrapOf(F, id)!.matrix);
const axis = (m: Matrix4, c: 0 | 1 | 2) => new Vector3().setFromMatrixColumn(m, c);

describe('the Model row of one box', () => {
  it('says what the box shows and which level chose it, and offers the box, its family and its kind', async () => {
    const { ctx, F } = mount();
    await flush();
    F.select(['L1-seat-001']);
    expect(textOf(ctx, 'box-model-line')).toBe("Model: Mollie chair · by its family (the library's)");
    expect([...targetSelect(ctx).options].map(o => [o.value, o.textContent])).toEqual([
      ['pieces', 'This box'], ['family', 'Its family (2)'], ['kind', 'Its kind (4)'],
    ]);
    expect(targetSelect(ctx).value).toBe('pieces');
    expect(modelSelect(ctx).value).toBe(AUTO_MODEL);                      // no choice for this box itself
    expect(optionsOf(modelSelect(ctx))).toEqual([
      [AUTO_MODEL, 'Automatic (its family or kind decides)', null], ['box', 'Box', null],
      [MOLLIE, 'Mollie chair', 'Chair / stool models'], [TABLE, 'Working table', 'Other models'],
    ]);
    expect(textOf(ctx, 'box-model-note')).toBe(PLACED_BY_BOX);           // this version has no placements
    expect(textOf(ctx, 'box-mirror')).toBe('Mirror');
    expect(part(ctx, 'box-mirror')!.getAttribute('aria-pressed')).toBe('false');
    expect(part(ctx, 'box-mirror-like')).toBeNull();                       // its family's other box has the same mirror
  });

  it('is not there without a library or a choice: the card is as before step FV', async () => {
    const { ctx, F } = mount({ library: null });
    await flush();
    F.select(['L1-seat-001']);
    expect(textOf(ctx, 'box-kind')).toBe('Chair / stool');
    expect(part(ctx, 'box-model')).toBeNull();
  });

  it('a choice for this box goes into the record as one undo step, and the line follows', async () => {
    const { ctx, F, M } = mount();
    await flush();
    F.select(['L1-seat-001']);
    pick(ctx, 'box-model-select', TABLE);
    expect(F.edits().modelChoices).toEqual({ pieces: { 'L1-seat-001': TABLE } });
    await flush();                                                       // the table's file loads
    expect(M.infoOf('L1-seat-001')).toMatchObject({ key: TABLE, from: 'piece', state: 'shown' });
    expect(textOf(ctx, 'box-model-line')).toBe('Model: Working table · chosen for this box');
    expect(modelSelect(ctx).value).toBe(TABLE);
    expect(undo(ctx)).toBe(true);
    expect(F.edits().modelChoices).toBeUndefined();
    expect(textOf(ctx, 'box-model-line')).toBe("Model: Mollie chair · by its family (the library's)");
    expect(modelSelect(ctx).value).toBe(AUTO_MODEL);
  });

  it('writes at the level chosen: its family, its kind; Automatic takes that level\'s choice away', async () => {
    const { ctx, F, M } = mount();
    await flush();
    F.select(['L1-seat-001']);
    pick(ctx, 'box-model-target', 'family');
    expect(targetSelect(ctx).value).toBe('family');
    expect(optionsOf(modelSelect(ctx))[0]).toEqual([AUTO_MODEL, 'Automatic (the library, then its kind)', null]);
    pick(ctx, 'box-model-select', 'box');
    expect(F.edits().modelChoices).toEqual({ families: { [MOLLIE_FORM]: 'box' } });
    await flush();
    expect(textOf(ctx, 'box-model-line')).toBe('Model: Box · chosen for its family');
    expect(M.infoOf('L1-seat-002')).toMatchObject({ key: 'box', from: 'family' });
    expect(part(ctx, 'box-mirror')).toBeNull();                            // no model, nothing to mirror
    expect(targetSelect(ctx).value).toBe('family');                       // the level stays while the box is selected

    pick(ctx, 'box-model-target', 'kind');
    expect(optionsOf(modelSelect(ctx))[0]).toEqual([AUTO_MODEL, 'Automatic (the box)', null]);
    pick(ctx, 'box-model-select', TABLE);
    expect(F.edits().modelChoices).toEqual({ families: { [MOLLIE_FORM]: 'box' }, kinds: { seat: TABLE } });
    await flush();
    expect(M.infoOf('L1-seat-003')).toMatchObject({ key: TABLE, from: 'kind' });
    expect(M.infoOf('L1-seat-001')).toMatchObject({ key: 'box', from: 'family' });   // the family's choice stands above the kind's

    pick(ctx, 'box-model-target', 'family');
    expect(modelSelect(ctx).value).toBe('box');
    pick(ctx, 'box-model-select', AUTO_MODEL);
    expect(F.edits().modelChoices).toEqual({ kinds: { seat: TABLE } });
    await flush();
    expect(M.infoOf('L1-seat-001')).toMatchObject({ key: MOLLIE, from: 'library' });
    expect(textOf(ctx, 'box-model-line')).toBe("Model: Mollie chair · by its family (the library's)");
  });

  it('a pick that writes nothing shows the saved choice again', async () => {
    const { ctx, F } = mount();
    await flush();
    F.select(['L1-seat-001']);
    pick(ctx, 'box-model-select', AUTO_MODEL);                             // already automatic: nothing changes
    expect(F.edits().modelChoices).toBeUndefined();
    expect(modelSelect(ctx).value).toBe(AUTO_MODEL);
  });

  it('a new selection starts again at This box', async () => {
    const { ctx, F } = mount();
    await flush();
    F.select(['L1-seat-001']);
    pick(ctx, 'box-model-target', 'kind');
    F.select(['L1-seat-002']);
    expect(targetSelect(ctx).value).toBe('pieces');
  });
});

describe('Mirror and Mirror like this one (FV-2.1 item 5)', () => {
  it('Mirror flips the model left-right, keeping its front, as one undo step', async () => {
    const { ctx, F } = mount();
    await flush();
    F.select(['L1-seat-001']);
    const before = inGroup(F, 'L1-seat-001');
    press(ctx, 'box-mirror');
    expect(F.edits().modelChoices).toEqual({ flips: { 'L1-seat-001': true } });
    const after = inGroup(F, 'L1-seat-001');
    expect(axis(after, 0).dot(axis(before, 0))).toBeCloseTo(-1, 9);      // its left and right change places
    expect(axis(after, 2).dot(axis(before, 2))).toBeCloseTo(1, 9);       // its front (+z, CAD -Y) stays its front
    expect(axis(after, 1).dot(axis(before, 1))).toBeCloseTo(1, 9);
    expect(part(ctx, 'box-mirror')!.getAttribute('aria-pressed')).toBe('true');
    expect(undo(ctx)).toBe(true);
    expect(F.edits().modelChoices).toBeUndefined();
    expect(part(ctx, 'box-mirror')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('Mirror like this one gives its mirror to the boxes of its family drawn the same way, and only to them', async () => {
    const placements = { 'L1-seat-001': { x: 2, y: 3, turn: 0 }, 'L1-seat-002': { x: 3, y: 3, turn: 30 } };
    const { ctx, F, M } = mount({ placements });
    await flush();
    F.select(['L1-seat-001']);
    expect(part(ctx, 'box-model-note')).toBeNull();                        // placed by its INSERT: nothing to say
    expect(M.drawnLike('L1-seat-001')).toEqual(['L1-seat-001', 'L1-seat-002']);
    press(ctx, 'box-mirror');
    expect(textOf(ctx, 'box-mirror-like')).toBe('Mirror like this one (1)');
    press(ctx, 'box-mirror-like');
    expect(F.edits().modelChoices).toEqual({ flips: { 'L1-seat-001': true, 'L1-seat-002': true } });
    expect(part(ctx, 'box-mirror-like')).toBeNull();
    expect(undo(ctx)).toBe(true);                                           // one step each
    expect(F.edits().modelChoices).toEqual({ flips: { 'L1-seat-001': true } });
  });

  it('a box of the family whose block is drawn mirrored is another way: not one of them', async () => {
    const placements = { 'L1-seat-001': { x: 2, y: 3, turn: 0 }, 'L1-seat-002': { x: 3, y: 3, turn: 30, variant: 'mirrorX' as const } };
    const { ctx, F, M } = mount({ placements });
    await flush();
    expect(M.drawnLike('L1-seat-001')).toEqual(['L1-seat-001']);
    expect(M.drawnLike('L1-seat-002')).toEqual(['L1-seat-002']);
    expect(M.drawnLike('L1-seat-003')).toEqual(['L1-seat-003']);
    expect(M.drawnLike('no-such-box')).toEqual([]);
    F.select(['L1-seat-001']);
    press(ctx, 'box-mirror');
    expect(part(ctx, 'box-mirror-like')).toBeNull();
  });
});

describe('the notes', () => {
  it('an added box is placed by its box, said so', async () => {
    const { ctx, F } = mount();
    await flush();
    const id = F.addBox({ floor: 'L1', x: 5, y: 5, kind: 'seat' })!;
    expect(F.selected()).toEqual([id]);
    pick(ctx, 'box-model-select', MOLLIE);
    await flush();
    expect(textOf(ctx, 'box-model-line')).toBe('Model: Mollie chair · chosen for this box');
    expect(textOf(ctx, 'box-model-note')).toBe(PLACED_BY_ADDED_BOX);
    expect(targetSelect(ctx).querySelector('option[value=family]')).toBeNull();   // an added box has no family
  });

  it('a chosen model the library lacks: the box shows, said so, and the select still names it', async () => {
    const { ctx, F } = mount({ modelChoices: { pieces: { 'L1-seat-003': GONE } } });
    await flush();
    F.select(['L1-seat-003']);
    expect(textOf(ctx, 'box-model-line')).toBe('Model: Box · chosen for this box');
    expect(textOf(ctx, 'box-model-note')).toBe(GONE_NOTE);
    expect(modelSelect(ctx).value).toBe(GONE);
    expect(optionsOf(modelSelect(ctx)).at(-1)).toEqual([GONE, `${GONE} (gone from the library)`, null]);
  });

  it('a file that did not load: the box shows, said so', async () => {
    const reads = newReads();
    reads.fail.add('blob:piece-mollie');
    const { ctx, F } = mount({ reads });
    await flush();
    F.select(['L1-seat-001']);
    expect(textOf(ctx, 'box-model-note')).toBe(FAILED_NOTE);
  });

  it('a file on its way: said so, and the card follows when it has loaded', async () => {
    const reads = newReads();
    reads.hold.set('blob:piece-mollie', null);
    const { ctx, F } = mount({ reads });
    await flush();
    F.select(['L1-seat-001']);
    expect(textOf(ctx, 'box-model-note')).toBe(`${LOADING_NOTE} ${PLACED_BY_BOX}`);
    reads.hold.get('blob:piece-mollie')!();
    await flush();
    expect(textOf(ctx, 'box-model-note')).toBe(PLACED_BY_BOX);
  });

  // FVR R2-3: with the Models tick off a loaded model counted as 'loading' and the card said "Loading its model…" for good
  it('the Models tick off: a loaded model is said to be hidden, never "Loading its model…"; the tick back on says nothing of it', async () => {
    const { ctx, F, M } = mount();
    await flush();
    F.select(['L1-seat-001']);
    expect(M.infoOf('L1-seat-001')!.state).toBe('shown');
    expect(textOf(ctx, 'box-model-note')).toBe(PLACED_BY_BOX);
    M.setVisible(false);
    expect(M.infoOf('L1-seat-001')).toMatchObject({ key: MOLLIE, name: 'Mollie chair', state: 'box' });
    expect(textOf(ctx, 'box-model-note')).toBe(`${HIDDEN_NOTE} ${PLACED_BY_BOX}`);
    expect(textOf(ctx, 'box-model-note')).not.toContain(LOADING_NOTE);
    F.select(['L1-seat-001', 'L1-seat-003']);                              // several: one of them is a model hidden, one a box
    expect(textOf(ctx, 'box-model-note')).toBe(HIDDEN_MANY_NOTE);
    F.select(['L1-seat-001']);
    M.setVisible(true);
    expect(M.infoOf('L1-seat-001')!.state).toBe('shown');
    expect(textOf(ctx, 'box-model-note')).toBe(PLACED_BY_BOX);
  });

  // FVR R2-4: a model file arriving changed the card's signature (loading -> shown), so the card was drawn again and the
  // field being typed in came back empty (an R2-6 regression)
  it('text typed in the card (name, direction, sides) stays when the box\'s model finishes loading; the Model row follows', async () => {
    const reads = newReads();
    reads.hold.set('blob:piece-mollie', null);
    const { ctx, F, M } = mount({ reads });
    await flush();
    F.select(['L1-seat-001']);
    expect(textOf(ctx, 'box-model-note')).toBe(`${LOADING_NOTE} ${PLACED_BY_BOX}`);
    const field = (wt: string) => part<HTMLInputElement>(ctx, wt)!;
    const name = field('box-name'), rot = field('box-rot'), long = field('box-long'), short = field('box-short');
    name.focus();
    name.value = 'Reception chair (typed, not yet saved)';
    rot.value = '47'; long.value = '777'; short.value = '555';
    reads.hold.get('blob:piece-mollie')!();
    await flush(); await flush();
    expect(M.infoOf('L1-seat-001')!.state).toBe('shown');
    expect(textOf(ctx, 'box-model-note')).toBe(PLACED_BY_BOX);        // the row followed the load
    expect(field('box-name')).toBe(name);                              // the same fields, not drawn again
    expect([field('box-name').value, field('box-rot').value, field('box-long').value, field('box-short').value])
      .toEqual(['Reception chair (typed, not yet saved)', '47', '777', '555']);
    expect(document.activeElement).toBe(name);
    expect(F.pieceEdits()).toEqual({});                                // nothing was saved on the way
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(F.pieces().find(p => p.id === 'L1-seat-001')!.name).toBe('Reception chair (typed, not yet saved)');
  });

  it('a change of the card\'s Model row that moves it in or out of the card (a library model arriving) still draws the card again', async () => {
    const { ctx, F, M } = mount({ library: null });
    await flush();
    F.select(['L1-seat-001']);
    expect(part(ctx, 'box-model')).toBeNull();
    M.setLibrary(library());
    await flush();
    expect(textOf(ctx, 'box-model-line')).toBe("Model: Mollie chair · by its family (the library's)");
  });

  it('the Models tick off while a file is still on its way: hidden, not loading; on again, loading until it arrives', async () => {
    const reads = newReads();
    reads.hold.set('blob:piece-mollie', null);
    const { ctx, F, M } = mount({ reads });
    await flush();
    F.select(['L1-seat-001']);
    expect(M.infoOf('L1-seat-001')!.state).toBe('loading');
    M.setVisible(false);
    expect(M.infoOf('L1-seat-001')!.state).toBe('box');
    expect(textOf(ctx, 'box-model-note')).toBe(`${HIDDEN_NOTE} ${PLACED_BY_BOX}`);
    M.setVisible(true);
    expect(textOf(ctx, 'box-model-note')).toBe(`${LOADING_NOTE} ${PLACED_BY_BOX}`);
  });
});

describe('several boxes', () => {
  it('counts their models, offers their common levels, one choice for all, Mirror for all', async () => {
    const { ctx, F } = mount();
    await flush();
    F.select(['L1-seat-001', 'L1-seat-003']);
    expect(textOf(ctx, 'box-model-line')).toBe('Models: Mollie chair 1, Box 1');
    expect([...targetSelect(ctx).options].map(o => [o.value, o.textContent])).toEqual([['pieces', 'These 2 boxes'], ['kind', 'Their kind (4)']]);
    pick(ctx, 'box-model-select', TABLE);
    expect(F.edits().modelChoices).toEqual({ pieces: { 'L1-seat-001': TABLE, 'L1-seat-003': TABLE } });
    await flush();
    expect(textOf(ctx, 'box-model-line')).toBe('Models: Working table 2');
    press(ctx, 'box-mirror');
    expect(F.edits().modelChoices?.flips).toEqual({ 'L1-seat-001': true, 'L1-seat-003': true });
    expect(part(ctx, 'box-mirror')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('their family when they share it; Mixed… while their own choices differ', async () => {
    const { ctx, F } = mount({ modelChoices: { pieces: { 'L1-seat-001': TABLE } } });
    await flush();
    F.select(['L1-seat-001', 'L1-seat-002']);
    expect([...targetSelect(ctx).options].map(o => o.textContent)).toEqual(['These 2 boxes', 'Their family (2)', 'Their kind (4)']);
    expect(modelSelect(ctx).value).toBe(MIXED_MODEL);
    expect(optionsOf(modelSelect(ctx))[0]).toEqual([MIXED_MODEL, 'Mixed…', null]);
    pick(ctx, 'box-model-select', MIXED_MODEL);                             // nothing to write
    expect(F.edits().modelChoices).toEqual({ pieces: { 'L1-seat-001': TABLE } });
  });
});

describe('texts and the legend', () => {
  it('library names are text: an HTML-looking name shows as typed', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const { ctx, F } = mount({ library: library(name) });
    await flush();
    F.select(['L1-seat-001']);
    expect(textOf(ctx, 'box-model-line')).toBe(`Model: ${name} · by its family (the library's)`);
    expect(card(ctx).querySelector('img')).toBeNull();
    expect(optionsOf(modelSelect(ctx)).find(o => o[0] === MOLLIE)![1]).toBe(name);
  });

  it('the Models tick: in the legend while a box shows a model; off shows the boxes; not there without one', async () => {
    const { ctx, F, M } = mount();
    await flush();
    const tick = ctx.panel.slot('furniture').querySelector<HTMLInputElement>('[data-wt=furniture-models-tick]')!;
    expect(tick.checked).toBe(true);
    expect(tick.closest('[data-wt=furniture-titlebar]')).not.toBeNull();
    tick.checked = false;
    tick.dispatchEvent(new Event('change', { bubbles: true }));
    expect(M.visible).toBe(false);
    expect(wrapOf(F, 'L1-seat-001')).toBeNull();
    M.setVisible(true);
    expect(tick.checked).toBe(true);
    expect(wrapOf(F, 'L1-seat-001')).not.toBeNull();

    const none = mount({ library: null });
    await flush();
    expect(none.ctx.panel.slot('furniture').querySelector('[data-wt=furniture-models]')).toBeNull();
  });
});
