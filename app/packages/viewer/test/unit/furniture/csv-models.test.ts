// Step FV (docs/fv/FV-DESIGN.md FV-2.9, work order M1e, 11 Dec 2026): the furniture list's trailing `model` column, rule R10m,
// against the shared case file fixtures/fv/csv-models.cases.json, which the API's furniture_csv.record_csv_bytes reads too
// (services/api/tests/test_fv_csv.py). The model layer's names (infoOf(id).name) are the case's `expect.models`.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BuiltModel, FurnitureEdits, FurnitureRecord, HeightMap } from '../../../src/contracts';
import { effectiveFurniture } from '../../../src/furniture/effective';
import { effectiveCsv, furnitureCsv } from '../../../src/furniture/logic';
import { APP, readText } from './util';

interface Case {
  name: string; why: string; model: string; record: FurnitureRecord;
  library: { key: string; name: string; families: string[] }[]; expect: { models: Record<string, string>; csv: string };
}
const FILE = JSON.parse(readText(path.join(APP, 'fixtures/fv/csv-models.cases.json'))) as {
  format: string; rules: string[]; models: Record<string, BuiltModel>; cases: Case[];
};

/** The heights csv() passes: the kinds' own, with the record's saved ones over them. */
function heightsOf(model: BuiltModel, record: FurnitureRecord): HeightMap {
  return { ...Object.fromEntries((model.furnitureKinds ?? []).map(k => [k.key, k.height])), ...(record.heights ?? {}) };
}
/** The record without its heights: the `edits` argument. */
function editsOf(record: FurnitureRecord): FurnitureEdits { const { heights: _heights, ...edits } = record; return edits; }
/** Whether a record holds nothing beyond deletions (and the model choices): csv() may then pass `removed` instead of `edits`. */
const deletionsOnly = (edits: FurnitureEdits): boolean => Object.entries(edits).every(([key, value]) =>
  key === 'modelChoices' || (key === 'pieceEdits' && Object.values(value as object).every(e => Object.keys(e as object).join() === 'removed')));
/** The live removed ids of a record (closed: R7), as csv() reads them off the boxes. */
const removedOf = (model: BuiltModel, record: FurnitureRecord): Set<string> =>
  new Set(effectiveFurniture(model, record).pieces.filter(p => p.removed).map(p => p.id));

describe('csv-models.cases.json (FV-2.9, R10m)', () => {
  it('has the format, the rules R10m, R10n and R10w and at least 6 cases with unique names', () => {
    expect(FILE.format).toBe('walkthrough-csv-models-cases/1');
    expect(FILE.rules.map(r => r.split(' ')[0])).toEqual(['R10m', 'R10n', 'R10w']);
    expect(FILE.cases.length).toBeGreaterThanOrEqual(6);
    expect(new Set(FILE.cases.map(c => c.name)).size).toBe(FILE.cases.length);
    expect(FILE.cases.some(c => Object.keys(c.expect.models).length > 0)).toBe(true);
    expect(FILE.cases.some(c => Object.keys(c.expect.models).length === 0)).toBe(true);
  });
  for (const c of FILE.cases) {
    it(`${c.name}: ${c.why}`, () => {
      const model = FILE.models[c.model]!, heights = heightsOf(model, c.record), edits = editsOf(c.record);
      const names = c.expect.models, header = c.expect.csv.split('\r\n')[0]!.split(',');
      if (Object.keys(names).length === 0) {
        // R10n: no live box shows a model: no column, and today's calls (and the new one without names) give the text
        expect(header).not.toContain('model');
        expect(furnitureCsv(model, heights, undefined, edits)).toBe(c.expect.csv);
        expect(furnitureCsv(model, heights, undefined, edits, undefined)).toBe(c.expect.csv);
        expect(furnitureCsv(model, heights, undefined, edits, names)).toBe(c.expect.csv);
        if (deletionsOnly(edits)) {
          expect(furnitureCsv(model, heights, removedOf(model, c.record))).toBe(c.expect.csv);
          expect(furnitureCsv(model, heights, removedOf(model, c.record), undefined, names)).toBe(c.expect.csv);
        }
        return;
      }
      // R10m: the column is the last one, after `name` when that is there
      expect(header[header.length - 1]).toBe('model');
      expect(header.length).toBe(18 + (header.includes('name') ? 1 : 0) + 1);
      expect(furnitureCsv(model, heights, undefined, edits, names)).toBe(c.expect.csv);
      expect(effectiveCsv(model, effectiveFurniture(model, { ...edits, heights }), names)).toBe(c.expect.csv);
      // a record holding nothing beyond deletions (csv() then passed `removed` before): the derived list all the same
      if (deletionsOnly(edits)) expect(furnitureCsv(model, heights, removedOf(model, c.record), undefined, names)).toBe(c.expect.csv);
    });
  }
});

describe('furnitureCsv with names of boxes that are not live (R10n)', () => {
  const tiny = FILE.models.tiny!, heights = heightsOf(tiny, {});
  it("adds no column and gives today's text: a deleted box, a box the model lacks", () => {
    const removed = new Set(['L1-table-001', 'L1-computer-001']), deleted = { pieceEdits: { 'L1-table-001': { removed: true as const } } };
    const plain = furnitureCsv(tiny, heights, removed);
    expect(furnitureCsv(tiny, heights, removed, undefined, { 'L1-table-001': 'Oak desk' })).toBe(plain);
    expect(furnitureCsv(tiny, heights, undefined, deleted, { 'L1-table-001': 'Oak desk' })).toBe(plain);
    expect(furnitureCsv(tiny, heights, undefined, {}, { 'L9-nothing-001': 'Ghost' })).toBe(furnitureCsv(tiny, heights));
    expect(furnitureCsv(tiny, heights, undefined, undefined, { 'L9-nothing-001': 'Ghost' })).toBe(furnitureCsv(tiny, heights));
  });
  it('an empty name counts as no name', () => {
    expect(furnitureCsv(tiny, heights, undefined, {}, { 'L1-seat-001': '' })).toBe(furnitureCsv(tiny, heights));
    expect(furnitureCsv(tiny, heights, undefined, undefined, { 'L1-seat-001': '' })).toBe(furnitureCsv(tiny, heights));
  });
});
