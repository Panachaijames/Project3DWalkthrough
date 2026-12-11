// FVA-6 (docs/fv/FV-DESIGN.md): where a model stands, modelFrame against the frames of the shared case file
// fixtures/fv/choices.cases.json (rules R5, R6; the API's tests/test_fv_choices.py holds fv_models.frame to the same file).
// Written by the main session, 11 Dec 2026.
import { describe, expect, it } from 'vitest';
import { modelFrame, wrapTurn, type ModelFrame } from '../../../src/models/place';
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
    const f = modelFrame({ drawn: { x: 0, y: 0, rot: 0 }, now: { x: 0, y: 0, rot: 0 }, offset: [0, 0],
      placement: { x: 1, y: 2, turn: 10, flip: 'y', variant: 'mirrorY' }, origin: 'insertion', flipped: true });
    expect([f.mx, f.my, f.by]).toEqual([1, -1, 'insert']);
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
