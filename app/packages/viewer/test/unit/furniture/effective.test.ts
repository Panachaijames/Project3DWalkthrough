// The viewer step BE1 (docs/boxes/BE-DESIGN.md BE-3.7, BE-5.1, BE-9.4, BE-11.1; BEA-7, BEA-10): the derived view of a
// version's furniture and its furniture list against the shared case file test/fixtures/furniture/effective.cases.json,
// which the API's furniture_edits.effective reads too; normalisePlace, samePlace, the live record (canonicalEdits) and the
// counter (nextAddedId, nextCustomKey); the viewer's own leniency with odd model files (not in the shared file: the API
// validates its models).
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BuiltModel, EffectiveFurniture, FurnitureRecord } from '../../../src/contracts';
import {
  canonicalEdits, closeRemovedPlaced, effectiveFurniture, effectiveOn, foldRot, goodText, idNumber, nextAddedId, nextCustomKey,
  normalisePlace, pyStrip, sameDeep, sameEdits, samePlace,
} from '../../../src/furniture/effective';
import { CSV_COLUMNS, effectiveCsv, furnitureCsv } from '../../../src/furniture/logic';
import { FURN, FURNISHED, loadModel, loadVariant, readText } from './util';

interface Case { name: string; why: string; model: string; record: FurnitureRecord; expect: EffectiveFurniture & { csv: string } }
const FILE = JSON.parse(readText(path.join(FURN, 'effective.cases.json'))) as { format: string; rules: string[]; models: Record<string, BuiltModel>; cases: Case[] };

/** Member by member: the same keys (a member listed must be there, one not listed must not), numbers within 1e-6. */
function same(actual: unknown, expected: unknown, where: string): void {
  if (typeof expected === 'number') {
    expect(typeof actual, where).toBe('number');
    expect(Math.abs((actual as number) - expected), `${where}: ${actual} vs ${expected}`).toBeLessThanOrEqual(1e-6);
    return;
  }
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual), where).toBe(true);
    expect((actual as unknown[]).length, `${where} length`).toBe(expected.length);
    expected.forEach((v, i) => same((actual as unknown[])[i], v, `${where}[${i}]`));
    return;
  }
  if (expected !== null && typeof expected === 'object') {
    expect(actual !== null && typeof actual === 'object', where).toBe(true);
    expect(Object.keys(actual as object).filter(k => (actual as Record<string, unknown>)[k] !== undefined).sort(), `${where} members`).toEqual(Object.keys(expected).sort());
    for (const [k, v] of Object.entries(expected)) same((actual as Record<string, unknown>)[k], v, `${where}.${k}`);
    return;
  }
  expect(actual, where).toEqual(expected);
}

describe('effective.cases.json (BEA-7, BEA-10)', () => {
  it('has the format, the rules R0 - R10 and at least 40 cases with unique names', () => {
    expect(FILE.format).toBe('walkthrough-effective-cases/1');
    expect(FILE.rules.map(r => r.split(' ')[0])).toEqual(['R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10']);
    expect(FILE.cases.length).toBeGreaterThanOrEqual(40);
    expect(new Set(FILE.cases.map(c => c.name)).size).toBe(FILE.cases.length);
  });
  for (const c of FILE.cases) {
    it(`${c.name}: ${c.why}`, () => {
      const model = FILE.models[c.model]!;
      const got = effectiveFurniture(model, c.record);
      same(got.kinds, c.expect.kinds, 'kinds');
      same(got.pieces, c.expect.pieces, 'pieces');
      expect(effectiveCsv(model, got)).toBe(c.expect.csv);
      // the viewer's own entry: furnitureCsv with the record's heights and its edits
      const { heights, ...edits } = c.record ?? {};
      expect(furnitureCsv(model, (heights ?? {}) as Record<string, number>, undefined, edits)).toBe(c.expect.csv);
      // the live record of a case gives the same view again (nothing it drops changes the view)
      const live = canonicalEdits(model, c.record);
      const again = effectiveFurniture(model, { ...live, heights: c.record?.heights });
      same(again.pieces, c.expect.pieces, 'pieces from the live record');
      same(again.kinds, c.expect.kinds, 'kinds from the live record');
      expect(canonicalEdits(model, live)).toEqual(live);               // and is a fixed point
      // the two named rules on their own (BE-9.4): the supports and the closure with the placed exception
      expect(Object.fromEntries(effectiveOn(model, c.record))).toEqual(Object.fromEntries(c.expect.pieces.map(p => [p.id, p.on])));
      expect([...closeRemovedPlaced(model, c.record)].sort()).toEqual(c.expect.pieces.filter(p => p.removed).map(p => p.id).sort());
    });
  }
});

describe('without edits beyond deletions the list is byte for byte as before (BEA-10)', () => {
  for (const f of FURNISHED) {
    it(`${f.model}: no edits, and deletions only, give furnitureCsv's text of the removed form`, () => {
      const m = loadModel(f.model);
      expect(furnitureCsv(m, {}, undefined, {})).toBe(furnitureCsv(m, {}));
      const ids = (m.furniture ?? []).filter(p => p.kind === 'table').slice(0, 2).map(p => p.id);
      const closed = new Set([...ids, ...(m.furniture ?? []).filter(p => p.on && ids.includes(p.on)).map(p => p.id)]);
      const edits = { pieceEdits: Object.fromEntries([...ids].map(id => [id, { removed: true as const }])) };
      expect(furnitureCsv(m, { table: 600 }, undefined, edits)).toBe(furnitureCsv(m, { table: 600 }, closed));
      // the derived pieces without edits are the model's own
      expect(effectiveFurniture(m, null).pieces.map(p => p.id).sort()).toEqual((m.furniture ?? []).map(p => p.id).sort());
    });
  }
});

describe('normalisePlace (R3) and samePlace (R4)', () => {
  it('rounds to the mm, swaps d > w with +90, takes the turn modulo 360 to 0.01 (no fold), refuses non-finite numbers and sides out of 0.01 - 30 m', () => {
    expect(normalisePlace(1.23449, -2.0004, 30, 0.5, 0.6)).toEqual({ x: 1.234, y: -2, rot: 120, w: 0.6, d: 0.5 });
    expect(normalisePlace(1.2346, 0, 0, 1, 0.5)!.x).toBe(1.235);
    expect(normalisePlace(0, 0, 370.004, 2, 0.9)).toEqual({ x: 0, y: 0, rot: 10, w: 2, d: 0.9 });
    expect(normalisePlace(0, 0, 100, 0.4, 0.4)).toEqual({ x: 0, y: 0, rot: 100, w: 0.4, d: 0.4 });       // a square keeps its turn
    expect(normalisePlace(0, 0, 135, 0.4, 0.4)!.rot).toBe(135);
    expect(normalisePlace(0, 0, -90, 1, 0.5)).toEqual({ x: 0, y: 0, rot: 270, w: 1, d: 0.5 });
    expect(normalisePlace(0, 0, -10, 1, 0.5)!.rot).toBe(350);
    expect(normalisePlace(0, 0, 179.996, 1, 0.5)).toEqual({ x: 0, y: 0, rot: 180, w: 1, d: 0.5 });        // no fold: 180 stays 180
    expect(normalisePlace(0, 0, 359.996, 1, 0.5)!.rot).toBe(0);                                              // 360.00 is 0
    expect(normalisePlace(0, 0, -0.004, 1, 0.5)!.rot).toBe(0);
    expect(normalisePlace(0, 0, 300, 0.4, 0.6)).toEqual({ x: 0, y: 0, rot: 30, w: 0.6, d: 0.4 });          // swap, 390 is 30
    expect(normalisePlace(-0.0004, 0, 0, 1, 0.5)!.x).toBe(0);
    expect(Object.is(normalisePlace(-0.0004, 0, 0, 1, 0.5)!.x, -0)).toBe(false);
    for (const bad of [[NaN, 0, 0, 1, 1], [0, Infinity, 0, 1, 1], [0, 0, 0, 31, 1], [0, 0, 0, 1, 0], [0, 0, 0, 1, 0.004], ['1', 0, 0, 1, 1], [0, 0, true, 1, 1]]) {
      expect(normalisePlace(...(bad as [number, number, number, number, number]))).toBeNull();
    }
    expect(normalisePlace(0, 0, 0, 30, 0.01)).toEqual({ x: 0, y: 0, rot: 0, w: 30, d: 0.01 });
    expect(foldRot(1, 1, 45.004)).toBe(45);                                                                // the writers' fold (R10)
    expect(foldRot(1, 0.5, 270)).toBe(90);
    expect(foldRot(0.4, 0.4, 135)).toBe(45);
    expect(foldRot(1, 0.5, 179.996)).toBe(0);
  });
  it('the same box within 1 mm and 0.01 degree, modulo 360 (a turn of 180, or of 90 for a square, is another place); another floor is another place', () => {
    const a = { x: 1, y: 2, rot: 0, w: 1.2, d: 0.6, floor: 'L1' };
    expect(samePlace(a, { ...a, x: 1.001, rot: 359.995 })).toBe(true);
    expect(samePlace({ ...a, rot: 359.995 }, a)).toBe(true);
    expect(samePlace({ ...a, rot: 30 }, { ...a, rot: 390 })).toBe(true);
    expect(samePlace(a, { ...a, rot: 179.995 })).toBe(false);
    expect(samePlace(a, { ...a, rot: 180 })).toBe(false);
    expect(samePlace(a, { ...a, x: 1.0011 })).toBe(false);
    expect(samePlace(a, { ...a, rot: 0.02 })).toBe(false);
    expect(samePlace(a, { ...a, floor: 'L2' })).toBe(false);
    const sq = { x: 0, y: 0, rot: 0, w: 0.4, d: 0.4, floor: 'L1' };
    expect(samePlace(sq, { ...sq, rot: 90 })).toBe(false);
    expect(samePlace(sq, { ...sq, rot: 360 })).toBe(true);
  });
});

describe('texts (R0)', () => {
  it("trims as Python's str.strip() does and counts code points; control characters refused", () => {
    expect(pyStrip('\u001c  a b 　\u0085')).toBe('a b');
    expect(pyStrip('﻿a')).toBe('﻿a');                         // not a Python space
    expect(goodText('  Guest chair ', 40)).toBe('Guest chair');
    expect(goodText('x'.repeat(41), 40)).toBeNull();
    expect(goodText('😀'.repeat(40), 40)).toBe('😀'.repeat(40));      // 40 code points, 80 UTF-16 units
    expect(goodText('a\u0007b', 60)).toBeNull();
    expect(goodText('a\u0085b', 60)).toBeNull();
    expect(goodText('   ', 60)).toBeNull();
    expect(goodText(5, 60)).toBeNull();
  });
});

describe('the live record (canonicalEdits)', () => {
  const tiny = FILE.models.tiny!;
  it('keeps what the view accepts, normalised; drops odd entries and places equal to the model; closes the removed set', () => {
    const live = canonicalEdits(tiny, {
      pieceEdits: {
        'L1-table-001': { removed: true },
        'L1-seat-001': { kind: 'seat', name: '  Boss  ', place: { x: 12, y: -4.8, rot: 0, w: 0.6, d: 0.5 } },   // kind and place as the model's
        'L2-sofa-001': { place: { x: 15, y: 0, rot: 370, w: 0.9, d: 2, floor: 'L2' } },
        'L9-nothing': { removed: true },
        'L1-plant-001': { removed: 'yes', name: 'x'.repeat(61) },
      },
      kindEdits: { seat: { label: 'Chair / stool', colour: '#123456' }, nothing: { label: 'x' } },
      addedBoxes: [{ id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 13.0004, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' }, { id: 'bad' }],
      lastAdded: { 'L1-seat': 900, custom: 'x' },
      maxScenes: { k1: { sent: 's', boxes: {}, gone: [], keys: {} } },
    });
    expect(live).toEqual({
      pieceEdits: {
        'L1-computer-001': { removed: true }, 'L1-seat-001': { name: 'Boss' }, 'L1-table-001': { removed: true },
        'L2-sofa-001': { place: { x: 15, y: 0, rot: 100, w: 2, d: 0.9 } },
      },
      kindEdits: { seat: { label: 'Chair / stool', colour: '#123456' } },
      addedBoxes: [{ id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 13, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' }],
      lastAdded: { 'L1-seat': 901 },
      maxScenes: { k1: { sent: 's', boxes: {}, gone: [], keys: {} } },
    });
    expect(Object.keys(live.pieceEdits!)).toEqual(['L1-computer-001', 'L1-seat-001', 'L1-table-001', 'L2-sofa-001']);   // the list's order
    expect(canonicalEdits(tiny, null)).toEqual({});
    expect(canonicalEdits(tiny, 'junk')).toEqual({});
  });
  it("a place's floor is kept only when it differs from the piece's own floor", () => {
    const live = canonicalEdits(tiny, { pieceEdits: { 'L1-computer-001': { place: { x: 11.5, y: -0.65, rot: 0, w: 0.5, d: 0.2, floor: 'L2' } } } });
    expect(live.pieceEdits!['L1-computer-001']!.place).toEqual({ x: 11.5, y: -0.65, rot: 0, w: 0.5, d: 0.2, floor: 'L2' });
  });
});

describe('the counter (BE-3.6)', () => {
  const tiny = FILE.models.tiny!;
  it('an added id is above 900, above the counter and above every number of its prefix in use; never a model id', () => {
    expect(nextAddedId(tiny, {}, 'L1', 'seat')).toEqual({ id: 'L1-seat-901', prefix: 'L1-seat', n: 901 });
    expect(nextAddedId(tiny, { lastAdded: { 'L1-seat': 905 } }, 'L1', 'seat').id).toBe('L1-seat-906');
    expect(nextAddedId(tiny, { addedBoxes: [{ id: 'L1-seat-950', floor: 'L1', kind: 'sofa', x: 0, y: 0, rot: 0, w: 1, d: 1, by: 'app' }] }, 'L1', 'seat').id).toBe('L1-seat-951');
    const many = { ...tiny, furniture: [...tiny.furniture!, { ...tiny.furniture![3]!, id: 'L1-seat-901' }] } as BuiltModel;
    expect(nextAddedId(many, {}, 'L1', 'seat').id).toBe('L1-seat-902');
    expect(nextAddedId(tiny, {}, 'L1', 'coffee-table').id).toBe('L1-coffee-table-901');
    expect(idNumber('L1-coffee-table-901')).toEqual({ prefix: 'L1-coffee-table', n: 901 });
    expect(idNumber('nonumber')).toBeNull();
  });
  it("a custom kind's key is custom-<n> above the counter and every custom key in use", () => {
    expect(nextCustomKey(tiny, {})).toEqual({ key: 'custom-1', n: 1 });
    expect(nextCustomKey(tiny, { lastAdded: { custom: 4 } }).key).toBe('custom-5');
    expect(nextCustomKey(tiny, { addedKinds: [{ key: 'custom-7', label: 'x', colour: '#000000', height: 10, base: 0, onTop: false, support: false, blocks: true }] }).key).toBe('custom-8');
  });
  it('the live record raises lastAdded to every number in use and never lowers it', () => {
    const live = canonicalEdits(tiny, {
      addedBoxes: [{ id: 'L2-sofa-907', floor: 'L2', kind: 'sofa', x: 13, y: -2, rot: 0, w: 2, d: 0.9, by: 'max' }],
      addedKinds: [{ key: 'custom-3', label: 'Mine', colour: '#16a085', height: 900, base: 0, onTop: false, support: false, blocks: true }],
      lastAdded: { 'L2-sofa': 950, custom: 1 },
    });
    expect(live.lastAdded).toEqual({ 'L2-sofa': 950, custom: 3 });
  });
});

describe('comparing records', () => {
  it('keys in any order at every depth, numbers within 1e-6; lastAdded aside when asked', () => {
    expect(sameDeep({ a: { b: 1, c: [1, 2] } }, { a: { c: [1, 2 + 1e-7], b: 1 } })).toBe(true);
    expect(sameDeep({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameDeep({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameEdits({ lastAdded: { x: 1 } }, {}, false)).toBe(true);
    expect(sameEdits({ lastAdded: { x: 1 } }, {})).toBe(false);
  });
});

describe('the viewer\'s leniency with odd model files (not in the shared file: the API validates its models)', () => {
  it('a piece of an unknown kind or floor is left out; a support that is not there is no support (as drawn: BX\'s kind base)', () => {
    const broken = loadVariant('broken.json');
    const view = effectiveFurniture(broken, {});
    const ids = view.pieces.map(p => p.id);
    expect(ids).not.toContain('L1-sofa-001');
    expect(ids).not.toContain('L9-seat-001');
    const pc = view.pieces.find(p => p.id === 'L1-computer-001')!;
    expect(pc.on).toBeNull();
    expect(effectiveCsv(broken, view).split('\r\n')[0]).toBe(CSV_COLUMNS.join(','));
  });
  it('the awkward model (w < d drawn, ties, odd heights) gives the same CSV through the derived view without edits', () => {
    const awk = loadVariant('awkward.json');
    expect(furnitureCsv(awk, {}, undefined, {})).toBe(furnitureCsv(awk, {}));
  });
});
