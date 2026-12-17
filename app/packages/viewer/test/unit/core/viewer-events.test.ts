// Builder A: the public events viewer.ts makes from the bus (DESIGN.md 11.5): modechange only on a change of mode or floor;
// heightschange only for the sources typed and reset (never api = setHeights, never tick = the doorways tick); boxeschange
// only for the sources removed and restored (never api = setPieceEdits; docs/boxes/DESIGN.md 2.8, step BX).
import { describe, expect, it, vi } from 'vitest';
import type { FurnitureApi, InternalEvents, ViewerEvents } from '../../../src/contracts';
import { createEventBus } from '../../../src/core/events';
import { bridgeEvents, guardFurniture } from '../../../src/viewer';

const setup = () => {
  const bus = createEventBus<InternalEvents>(), events = createEventBus<ViewerEvents>();
  bridgeEvents(bus, events);
  const mode = vi.fn(), heights = vi.fn(), boxes = vi.fn();
  events.on('modechange', mode);
  events.on('heightschange', heights);
  events.on('boxeschange', boxes);
  return { bus, mode, heights, boxes };
};

describe('bridgeEvents', () => {
  it('modechange: the first, then only when the mode or the floor changes (not on a lens change)', () => {
    const { bus, mode } = setup();
    bus.emit('mode', { mode: 'orbit', floor: 'L1' });
    bus.emit('mode', { mode: 'orbit', floor: 'L1' });          // a HUD update (lens)
    bus.emit('mode', { mode: 'walk', floor: 'L1' });
    bus.emit('mode', { mode: 'walk', floor: 'L1' });
    bus.emit('mode', { mode: 'walk', floor: 'L2' });
    bus.emit('mode', { mode: 'orbit', floor: 'L2' });
    expect(mode.mock.calls.map(c => c[0])).toEqual([
      { mode: 'orbit', floor: 'L1' }, { mode: 'walk', floor: 'L1' }, { mode: 'walk', floor: 'L2' }, { mode: 'orbit', floor: 'L2' },
    ]);
  });
  it('heightschange: typed and reset only, with a copy of the heights', () => {
    const { bus, heights } = setup();
    const map = { table: 600 };
    bus.emit('furniture', { heights: map, source: 'api' });
    bus.emit('furniture', { heights: map, source: 'tick' });
    bus.emit('furniture', { heights: map, source: 'typed' });
    bus.emit('furniture', { heights: {}, source: 'reset' });
    expect(heights.mock.calls.map(c => c[0])).toEqual([{ heights: { table: 600 }, source: 'typed' }, { heights: {}, source: 'reset' }]);
    expect(heights.mock.calls[0]![0].heights).not.toBe(map);
  });
  it('boxeschange: removed and restored only (never api), with a copy of the whole map; no other public event with it', () => {
    const { bus, boxes, heights, mode } = setup();
    const map = { 'L1-table-001': { removed: true as const }, 'L1-computer-001': { removed: true as const } };
    bus.emit('pieces', { pieceEdits: map, source: 'api' });
    expect(boxes).not.toHaveBeenCalled();
    bus.emit('pieces', { pieceEdits: map, source: 'removed' });
    bus.emit('pieces', { pieceEdits: {}, source: 'restored' });
    expect(boxes.mock.calls.map(c => c[0])).toEqual([{ pieceEdits: map, source: 'removed' }, { pieceEdits: {}, source: 'restored' }]);
    const sent = boxes.mock.calls[0]![0].pieceEdits;
    expect(sent).not.toBe(map);
    expect(sent['L1-table-001']).not.toBe(map['L1-table-001']);
    expect(heights).not.toHaveBeenCalled();
    expect(mode).not.toHaveBeenCalled();
  });
  it('step BE (BE-9.1): edited passes too, with a deep copy of every furniture edit; api never; an old event without edits has none', () => {
    const { bus, boxes } = setup();
    const edits = { pieceEdits: { 'L1-seat-001': { name: 'Boss', place: { x: 1, y: 2, rot: 0, w: 0.6, d: 0.5 } } }, kindEdits: { seat: { label: 'Guest' } } };
    bus.emit('pieces', { pieceEdits: {}, edits, source: 'api' });
    expect(boxes).not.toHaveBeenCalled();
    bus.emit('pieces', { pieceEdits: {}, edits, source: 'edited' });
    bus.emit('pieces', { pieceEdits: {}, source: 'removed' });
    expect(boxes.mock.calls.map(c => c[0])).toEqual([{ pieceEdits: {}, edits, source: 'edited' }, { pieceEdits: {}, source: 'removed' }]);
    const sent = boxes.mock.calls[0]![0].edits!;
    expect(sent).not.toBe(edits);
    expect(sent.pieceEdits!['L1-seat-001']!.place).not.toBe(edits.pieceEdits['L1-seat-001'].place);
    expect('edits' in boxes.mock.calls[1]![0]).toBe(false);
  });
});

describe('Viewer.furniture after dispose (fix step, review finding "code" 12)', () => {
  const fake = () => {
    const calls: string[] = [];
    const api: FurnitureApi = {
      pieces: () => [], kinds: () => [], setHeight: () => { calls.push('setHeight'); return true; },
      setVisible: () => { calls.push('setVisible'); return true; }, setBlocks: () => { calls.push('setBlocks'); return true; },
      setKeepDoorways: () => { calls.push('setKeepDoorways'); return true; }, keepDoorways: () => true,
      reset: () => { calls.push('reset'); }, csv: () => 'csv', saveCsv: () => { calls.push('saveCsv'); return 'csv'; },
      meshOf: () => ({}) as never, apply: () => { calls.push('apply'); }, heights: () => ({ table: 600 }),
      setHeights: () => { calls.push('setHeights'); },
      pieceEdits: () => ({ 'L1-table-001': { removed: true } }), setPieceEdits: () => { calls.push('setPieceEdits'); },
      removePiece: id => { calls.push('removePiece'); return [id]; }, restorePiece: id => { calls.push('restorePiece'); return [id]; },
      restoreAll: () => { calls.push('restoreAll'); },
      // step BE (docs/boxes/BE-DESIGN.md BE-6; the scaffold BE0): inert stubs of the new members
      edits: () => ({}), setEdits: () => {}, select: () => [], selected: () => [], setKind: () => [], addKind: () => null,
      editKind: () => false, setName: () => false, setPlace: () => [], addBox: () => null, moveMode: () => false, preview: () => {},
    };
    return { api, calls };
  };
  it('passes everything through while the viewer lives, and writes nothing once it is disposed', () => {
    let disposed = false;
    const { api, calls } = fake();
    const F = guardFurniture(api, () => disposed)!;
    expect(F.setHeight('table', 640)).toBe(true);
    F.reset();
    expect(calls).toEqual(['setHeight', 'reset']);
    expect([F.removePiece('a'), F.restorePiece('b')]).toEqual([['a'], ['b']]);
    F.restoreAll(); F.setPieceEdits({});
    expect(calls.splice(2)).toEqual(['removePiece', 'restorePiece', 'restoreAll', 'setPieceEdits']);
    disposed = true;
    expect([F.setHeight('table', 640), F.setVisible('table', false), F.setBlocks('table', false), F.setKeepDoorways(false)]).toEqual([false, false, false, false]);
    F.reset(); F.apply(); F.setHeights({ table: 640 });
    expect(F.saveCsv()).toBe('csv');                            // the text, no download
    expect(F.meshOf('x')).toBeNull();
    expect(calls).toEqual(['setHeight', 'reset']);              // nothing more reached the module
    // the deleted boxes too: the writes answer [] or do nothing, the read answers the last state
    expect([F.removePiece('a'), F.restorePiece('b')]).toEqual([[], []]);
    F.restoreAll(); F.setPieceEdits({ a: { removed: true } });
    expect(calls).toEqual(['setHeight', 'reset']);
    expect(F.pieceEdits()).toEqual({ 'L1-table-001': { removed: true } });
    expect(F.heights()).toEqual({ table: 600 });               // the reads answer the last state
    expect(guardFurniture(null, () => false)).toBeNull();
  });
  it('step BE: every new member passes through while the viewer lives; once disposed the writes answer [] / null / false and the reads the last state', () => {
    let disposed = false;
    const calls: string[] = [];
    const api: FurnitureApi = {
      ...fake().api,
      edits: () => ({ kindEdits: { seat: { label: 'Guest' } } }),
      setEdits: (_e, o) => { calls.push(`setEdits:${o?.undoable === true}`); },
      select: ids => { calls.push('select'); return [...ids]; },
      selected: () => ['L1-seat-001'],
      setKind: ids => { calls.push('setKind'); return [...ids]; },
      addKind: () => { calls.push('addKind'); return 'custom-1'; },
      editKind: () => { calls.push('editKind'); return true; },
      setName: () => { calls.push('setName'); return true; },
      setPlace: ids => { calls.push('setPlace'); return [...ids]; },
      addBox: () => { calls.push('addBox'); return 'L1-seat-901'; },
      moveMode: () => { calls.push('moveMode'); return true; },
      preview: () => { calls.push('preview'); },
    };
    const F = guardFurniture(api, () => disposed)!;
    const outline = { floor: 'L1', x: 0, y: 0, rot: 0, w: 1, d: 1 };
    const run = () => [F.select!(['a']), F.setKind!(['a'], 'seat'), F.addKind!('x', '#123456'), F.editKind!('seat', { label: 'x' }),
      F.setName!('a', 'x'), F.setPlace!(['a'], { dx: 1, dy: 0 }), F.addBox!({ floor: 'L1', x: 0, y: 0 }), F.moveMode!(true)];
    expect(run()).toEqual([['a'], ['a'], 'custom-1', true, true, ['a'], 'L1-seat-901', true]);
    F.setEdits!({}, { undoable: true }); F.preview!([outline]);
    expect(calls).toEqual(['select', 'setKind', 'addKind', 'editKind', 'setName', 'setPlace', 'addBox', 'moveMode', 'setEdits:true', 'preview']);
    disposed = true;
    calls.length = 0;
    expect(run()).toEqual([[], [], null, false, false, [], null, false]);
    F.setEdits!({}); F.preview!(null);
    expect(calls).toEqual([]);
    expect([F.edits!(), F.selected!()]).toEqual([{ kindEdits: { seat: { label: 'Guest' } } }, ['L1-seat-001']]);
  });
  // FVR R2-1 (= R5-1): the wrapper listed every member by hand and dropped FV1's three, so the staff page's Downloads line
  // ("With N furniture models (X MB)") never got modelFiles
  it('step FV (FVR R2-1): modelFiles, chooseModel and flipModels pass through while the viewer lives; once disposed the writes answer false / [] and the read the last answer', () => {
    let disposed = false;
    const calls: string[] = [];
    const files = { models: 2, bytes: 1000, closeBytes: 2000 };
    const api: FurnitureApi = {
      ...fake().api,
      modelFiles: () => files,
      chooseModel: (t, v) => { calls.push(`chooseModel:${Object.keys(t)[0]}:${v}`); return true; },
      flipModels: (ids, on) => { calls.push(`flipModels:${on}`); return [...ids]; },
    };
    const F = guardFurniture(api, () => disposed)!;
    expect(F.modelFiles!()).toBe(files);
    expect(F.chooseModel!({ pieces: ['a'] }, 'oak-chair')).toBe(true);
    expect(F.chooseModel!({ family: 'Chair' }, null)).toBe(true);
    expect(F.flipModels!(['a', 'b'], true)).toEqual(['a', 'b']);
    expect(calls).toEqual(['chooseModel:pieces:oak-chair', 'chooseModel:family:null', 'flipModels:true']);
    disposed = true;
    calls.length = 0;
    expect([F.chooseModel!({ kind: 'seat' }, 'box'), F.flipModels!(['a'], false)]).toEqual([false, []]);
    expect(calls).toEqual([]);
    expect(F.modelFiles!()).toBe(files);                          // the read answers the last state
    // a furniture module without the members (a viewer before FV1): safe answers, never a throw
    const old = guardFurniture(fake().api, () => false)!;
    expect([old.modelFiles!(), old.chooseModel!({ kind: 'seat' }, null), old.flipModels!(['a'], true)])
      .toEqual([{ models: 0, bytes: 0, closeBytes: 0 }, false, []]);
  });
});
