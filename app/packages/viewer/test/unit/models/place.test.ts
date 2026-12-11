// FVA-6 (docs/fv/FV-DESIGN.md): where a model stands, modelFrame against the frames of the shared case file
// fixtures/fv/choices.cases.json (rules R5, R6; the API's tests/test_fv_choices.py holds fv_models.frame to the same file).
// Written by the main session, 11 Dec 2026.
import { describe, expect, it } from 'vitest';
import { OFF_DRAWING, insertDistance, modelFrame, wrapTurn, type ModelFrame } from '../../../src/models/place';
import { BOX, resolveModels } from '../../../src/models/resolve';
import { caseFile, caseLibrary, caseModel, livePieces, type Case } from './cases';

const framed = caseFile.cases.filter(c => c.expect.frames);

function frameOf(c: Case, id: string): ModelFrame {
  const model = caseModel(c);
  const drawn = model.pieces.find(p => p.id === id)!;
  const now = livePieces(c).find(p => p.id === id)!;
  const key = resolveModels(livePieces(c), c.choices, caseLibrary(c)).models.get(id)!;
  const lib = caseLibrary(c).find(m => m.key === key)!;
  return modelFrame({
    drawn, now, offset: model.offset, placement: model.placements[id] ?? null, origin: lib.origin,
    flipped: c.choices.flips?.[id] === true,
  });
}

describe('modelFrame (R5, R6)', () => {
  it('has frame cases to check', () => {
    expect(framed.length).toBeGreaterThanOrEqual(9);
  });

  it.each(framed.map(c => [c.name, c] as const))('%s', (_name, c) => {
    for (const [id, want] of Object.entries(c.expect.frames!)) {
      expect(c.expect.models[id], `${id} has a model`).not.toBe(BOX);
      const got = frameOf(c, id);
      expect(got.at[0], `${id} at x`).toBeCloseTo(want.at[0], 6);
      expect(got.at[1], `${id} at y`).toBeCloseTo(want.at[1], 6);
      expect(got.turn, `${id} turn`).toBeCloseTo(want.turn, 6);
      expect({ mx: got.mx, my: got.my, by: got.by }, id).toEqual({ mx: want.mx, my: want.my, by: want.by });
    }
  });

  it('keeps a model on its box through a move and a turn together', () => {
    // seat-001: INSERT (12.1, -3.8) 0.1, 0.2 from its drawn centre (12, -4); moved to (4, 0) and turned 30 -> 120.
    const model = caseModel(caseFile.cases[0]!);
    const drawn = model.pieces.find(p => p.id === 'L1-seat-001')!;
    const f = modelFrame({ drawn, now: { x: 4, y: 0, rot: 120 }, offset: model.offset,
      placement: model.placements['L1-seat-001'], origin: 'insertion' });
    expect(f.at[0]).toBeCloseTo(14 - 0.2, 9);
    expect(f.at[1]).toBeCloseTo(-5 + 0.1, 9);
    expect(f.turn).toBeCloseTo(243.398, 9);
  });

  it('cancels two reflections on one axis (the INSERT and the variant)', () => {
    const f = modelFrame({ drawn: { x: 0, y: 0, rot: 0, w: 1, d: 1 }, now: { x: 0, y: 0, rot: 0 }, offset: [0, 0],
      placement: { x: 0.2, y: 0.3, turn: 10, flip: 'y', variant: 'mirrorY' }, origin: 'insertion', flipped: true });
    expect([f.at[0], f.at[1], f.mx, f.my, f.by]).toEqual([0.2, 0.3, -1, 1, 'insert']);   // the staff flip: left-right
  });

  it('uses an INSERT point up to 0.5 m from the drawn box, and the box centre beyond', () => {
    // a 2 x 1 box turned 90 at (10, 20) + offset (1, 1): its footprint runs 0.5 along drawing x and 1 along drawing y
    const drawn = { x: 10, y: 20, rot: 90, w: 2, d: 1 }, offset = [1, 1] as const;
    const at = (x: number, y: number) => modelFrame({ drawn, now: drawn, offset, placement: { x, y, turn: 0 }, origin: 'insertion' }).at;
    expect(insertDistance(drawn, offset, { x: 11, y: 21, turn: 0 })).toBe(0);
    expect(insertDistance(drawn, offset, { x: 11.9, y: 21, turn: 0 })).toBeCloseTo(0.4, 9);   // 0.5 to the side, + 0.4
    expect(insertDistance(drawn, offset, { x: 11, y: 22.4, turn: 0 })).toBeCloseTo(0.4, 9);   // 1 to the end, + 0.4
    expect(at(11.9, 21)).toEqual([11.9, 21]);
    expect(at(11, 22.4)).toEqual([11, 22.4]);
    expect(at(11 + 0.5 + OFF_DRAWING + 0.01, 21)).toEqual([11, 21]);
    expect(at(11.3, 22.3)).toEqual([11.3, 22.3]);                                            // a corner, 0.3 out each way
    expect(at(11.5 + 0.36, 22 + 0.36)).toEqual([11, 21]);                                    // 0.51 out at the corner
  });
});

describe('wrapTurn', () => {
  it('takes a turn into [0, 360)', () => {
    expect(wrapTurn(-60.365)).toBeCloseTo(299.635, 9);
    expect(wrapTurn(405)).toBe(45);
    expect(wrapTurn(360)).toBe(0);
    expect(wrapTurn(-360)).toBe(0);
    expect(wrapTurn(720.5)).toBeCloseTo(0.5, 9);
    expect(Object.is(wrapTurn(-0), 0)).toBe(true);
    expect(wrapTurn(-1e-15)).toBe(0);
  });
});
