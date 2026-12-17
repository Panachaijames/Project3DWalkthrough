// Step BE (docs/boxes/BE-DESIGN.md BE-6, BE-9; BE-11.3 "Doubles"): the fake viewer keeps the furniture edits the way the
// real viewer's contract says (FurnitureApi's twelve members, getFurnitureEdits / setFurnitureEdits, one undo step per
// write, a boxeschange 'edited' with the whole record), so the staff app's page flow and the mock runs of the browser specs
// (BE4) can rely on it. The 3D, the support rule and the card are the real viewer's (BE1).
import type { FurnitureEdits, ViewerEvents, ViewerProject } from '@walkthrough/viewer';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createViewer, resetFakeViewer, type FakeViewer } from './fake-viewer';
import { stubWebGL } from './helpers';
import { readJson } from './mock-api/fixtures';
import { createMockApi } from './mock-api/core';

const R = { removed: true } as const;
let restore: () => void = () => undefined;
let host: HTMLDivElement;
beforeEach(() => { resetFakeViewer(); restore = stubWebGL(); host = document.createElement('div'); document.body.append(host); });
afterEach(() => { restore(); host.remove(); });

function bank(extra: Partial<ViewerProject> = {}) {
  const mock = createMockApi();
  const src = mock.source('bank-sampeng', 2)!;
  const project = { model: readJson(src.model), presentation: readJson(src.presentation), stamp: 'c3a9408304a2', ...extra } as ViewerProject;
  const v = createViewer(host, project, { editBoxes: true }) as FakeViewer;
  const events: ViewerEvents['boxeschange'][] = [];
  v.on('boxeschange', e => events.push(e));
  return { v, f: v.furniture!, events };
}

describe('the fake viewer: step BE furniture edits', () => {
  it('kinds: a built-in kind the model lacks becomes an added row; a new kind custom-<n>; rename and recolour (magenta refused); one step and one event each', () => {
    const { v, f, events } = bank();
    expect(f.setKind!(['L1-seat-004', 'L1-seat-005'], 'bed')).toEqual(['L1-seat-004', 'L1-seat-005']);
    expect(v.getFurnitureEdits!()).toMatchObject({ pieceEdits: { 'L1-seat-004': { kind: 'bed' }, 'L1-seat-005': { kind: 'bed' } }, addedKinds: [{ key: 'bed', label: 'Bed' }] });
    expect(events.at(-1)).toMatchObject({ source: 'edited', edits: { addedKinds: [{ key: 'bed' }] } });
    expect(f.setKind!(['L1-seat-004'], 'nope')).toEqual([]);
    f.select!(['L1-seat-006']);
    const key = f.addKind!("Manager's chair", '#16a085');
    expect(key).toBe('custom-1');
    expect(v.getFurnitureEdits!()).toMatchObject({ addedKinds: [{ key: 'bed' }, { key: 'custom-1', label: "Manager's chair", height: 450 }], lastAdded: { custom: 1 } });
    expect(f.addKind!('x', '#ff2bd6')).toBeNull();
    expect(f.editKind!('computer', { label: 'Seat back', colour: '#123456' })).toBe(true);
    expect(f.editKind!('computer', { colour: '#ff2bd6' })).toBe(false);
    expect(v.getFurnitureEdits!().kindEdits).toEqual({ computer: { label: 'Seat back', colour: '#123456' } });
    expect(f.kinds().find(k => k.key === 'computer')?.label).toBe('Seat back');
    expect(f.kinds().find(k => k.key === 'bed')).toMatchObject({ added: true, count: 2 });
    expect(f.editKind!('computer', { label: '' })).toBe(true);           // '' gives back the model's label
    expect(v.getFurnitureEdits!().kindEdits).toEqual({ computer: { colour: '#123456' } });
    expect(events.length).toBe(4);
    // Ctrl+Z: one step back each
    expect(v.undo()).toBe(true);
    expect(v.getFurnitureEdits!().kindEdits).toEqual({ computer: { label: 'Seat back', colour: '#123456' } });
  });

  it('names (61 characters and control characters refused), places (a place, a shift, back to the drawing), added boxes (ids above 900, never again)', () => {
    const { v, f } = bank();
    expect(f.setName!('L1-seat-004', '  Mollie  ')).toBe(true);
    expect(f.setName!('L1-seat-004', 'x'.repeat(61))).toBe(false);
    expect(f.setName!('L1-seat-004', 'a\u0007b')).toBe(false);
    expect(f.pieces().find(p => p.id === 'L1-seat-004')?.name).toBe('Mollie');
    expect(f.setPlace!(['L1-seat-004'], { x: 5.6124, y: -4.98, rot: 270, w: 0.6, d: 0.62 })).toEqual(['L1-seat-004']);
    expect(v.getFurnitureEdits!().pieceEdits?.['L1-seat-004']).toEqual({ name: 'Mollie', place: { x: 5.612, y: -4.98, rot: 0, w: 0.62, d: 0.6 } });
    f.setPlace!(['L1-seat-004'], { dx: 1, dy: 0 });
    expect(v.getFurnitureEdits!().pieceEdits?.['L1-seat-004']?.place?.x).toBe(6.612);
    expect(f.pieces().find(p => p.id === 'L1-seat-004')).toMatchObject({ placed: true, approach: [] });
    f.setPlace!(['L1-seat-004'], null);
    expect(v.getFurnitureEdits!().pieceEdits?.['L1-seat-004']).toEqual({ name: 'Mollie' });
    const id = f.addBox!({ floor: 'L1', x: 7, y: -2, kind: 'seat' });
    expect(id).toBe('L1-seat-901');
    expect(f.selected!()).toEqual(['L1-seat-901']);
    expect(f.pieces().find(p => p.id === id)).toMatchObject({ added: 'app', note: 'added by hand', w: 0.6, d: 0.6 });
    f.removePiece('L1-seat-005');
    expect(v.undo()).toBe(true);                                         // the delete undone
    expect(v.undo()).toBe(true);                                         // the add undone
    expect(f.addBox!({ floor: 'L1', x: 7, y: -2, kind: 'seat' })).toBe('L1-seat-901');   // (the fake's counter came back with the undo)
    expect(f.moveMode!()).toBe(true);
    expect(f.moveMode!(false)).toBe(false);
    f.preview!([{ floor: 'L1', x: 1, y: 2, rot: 0, w: 1, d: 1 }]);
    expect(v.outlines()).toHaveLength(1);
    f.preview!(null);
    expect(v.outlines()).toEqual([]);
  });

  it('setFurnitureEdits: plain from the host (no event, the undo stack cleared only when the edits change); undoable: one step and an event', () => {
    const { v, f, events } = bank({ pieceEdits: { 'L1-table-005': R } });
    expect(v.getPieceEdits()).toEqual({ 'L1-computer-001': R, 'L1-table-005': R });   // closed, as BX
    f.setName!('L1-seat-004', 'A');
    const now = v.getFurnitureEdits!();
    v.setFurnitureEdits!(now);                                          // the same: the stack stays
    expect(v.undo()).toBe(true);
    f.setName!('L1-seat-004', 'B');
    const next: FurnitureEdits = { pieceEdits: { 'L1-seat-007': { kind: 'sofa' } } };
    const before = events.length;
    v.setFurnitureEdits!(next);
    expect(events.length).toBe(before);
    expect(v.getFurnitureEdits!()).toEqual(next);
    expect(v.undo()).toBe(false);                                       // cleared: the edits changed from outside
    v.setFurnitureEdits!({ ...next, addedBoxes: [{ id: 'L2-other-901', floor: 'L2', kind: 'other', x: 1, y: 1, rot: 0, w: 1, d: 1, by: 'max' }] }, { undoable: true });
    expect(v.getFurnitureEdits!()).toEqual(next);          // 'other' is not a kind of the bank's model: dropped, as the viewer's leniency
    expect(events.length).toBe(before);                                 // nothing changed: no event ...
    expect(v.undo()).toBe(false);                                       // ... and no step
    v.setFurnitureEdits!({ ...next, addedKinds: [{ key: 'other', label: 'Other furniture', colour: '#6b6b6b', height: 750, base: 0, onTop: false, support: false, blocks: true }],
      addedBoxes: [{ id: 'L2-other-901', floor: 'L2', kind: 'other', x: 1, y: 1, rot: 0, w: 1, d: 1, by: 'max' }] }, { undoable: true });
    expect(v.getFurnitureEdits!().addedBoxes?.map(b => b.id)).toEqual(['L2-other-901']);
    expect(events.at(-1)).toMatchObject({ source: 'edited', pieceEdits: {}, edits: { addedBoxes: [{ id: 'L2-other-901' }] } });
    expect(v.undo()).toBe(true);
    expect(v.getFurnitureEdits!()).toEqual(next);
  });

  // FVR R3-6: the fake dropped the project's modelChoices at start (the real viewer keeps them: furniture/index.ts), so its
  // first edit sent modelChoices {} and the mock's saved choices were wiped; that hid R3-5
  it('keeps the project\'s modelChoices at start (as the real viewer does) and with them through an edit and a plain set of the other members', () => {
    const choices = { families: { mollie_chair: 'm0123456789ab' }, kinds: { seat: 'box' as const }, flips: { 'L1-seat-004': true as const } };
    const { v, f, events } = bank({ modelChoices: choices });
    expect(v.getFurnitureEdits!()).toEqual({ modelChoices: choices });
    expect(f.setName!('L1-seat-004', 'A')).toBe(true);
    expect(events.at(-1)!.edits).toMatchObject({ modelChoices: choices, pieceEdits: { 'L1-seat-004': { name: 'A' } } });
    expect(v.getFurnitureEdits!().modelChoices).toEqual(choices);
    // a record given without choices holds none: only the record given is kept (the real viewer's canonical edits)
    v.setFurnitureEdits!({ pieceEdits: { 'L1-seat-007': { kind: 'sofa' } } });
    expect(v.getFurnitureEdits!().modelChoices).toBeUndefined();
  });
});
