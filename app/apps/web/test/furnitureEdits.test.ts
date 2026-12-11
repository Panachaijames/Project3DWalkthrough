// Step BE (docs/boxes/BE-DESIGN.md BE-3, BE-8.1, BE-8.4; BEA-8): the staff app's furniture record helpers: the lenient
// read, one canonical form for comparing, BX's body for deletion-only records, BX's meaning of a deleted-boxes map, the
// 412 merge with re-mint, the app bar's counts, the note's "Apply my edit to it", and the kinds the Check step offers
// equal the built-in table the viewer's card offers.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FurnitureEdits } from '@walkthrough/viewer';
import { describe, expect, it } from 'vitest';
import { FURNITURE_KINDS } from '@/build/settingsEdit';
import {
  applyEditTo, canonicalText, countEdits, deletionOnly, furnitureEditsOf, heightsFor, mergeFurnitureEdits, moreBody, moreOf,
  pieceEditsOf, remintRefused, sameFurnitureEdits, withRemoved,
} from '@/lib/furnitureEdits';
import { FIXTURES_DIR } from './mock-api/fixtures';

const R = { removed: true } as const;
const SEAT_BACK = { key: 'custom-1', label: 'Seat back', colour: '#16a085', height: 1100, base: 0, onTop: false, support: false, blocks: true };
const box = (id: string, extra: Record<string, unknown> = {}) => ({ id, floor: 'L1', kind: 'seat', x: 7.1, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' as const, ...extra });

describe('the lenient read (furnitureEditsOf)', () => {
  it('reads every member on its own; odd entries and members are dropped, never an error; empty keys absent', () => {
    const odd = {
      pieceEdits: {
        a: { removed: true, kind: 'seat', name: 'Mollie', place: { x: 1, y: 2, rot: 0, w: 1, d: 0.5, floor: 'L2' } },
        b: { removed: false }, c: null, d: 'x', e: { kind: '', name: 7, place: { x: 'n', y: 2, rot: 0, w: 1, d: 1 } },
        f: { place: { x: 1, y: 2, rot: 0, w: 1, d: 1, floor: null }, colour: 'red' },
      },
      kindEdits: { seat: { label: 'Stool', colour: '#ffffff' }, table: { label: '' }, tv: 3 },
      addedKinds: [SEAT_BACK, { ...SEAT_BACK }, { key: 'custom-2', label: 'x' }],
      addedBoxes: [box('L1-seat-901'), { ...box('L1-seat-902'), by: 'robot' }, box('L1-seat-901', { x: 9 })],
      lastAdded: { 'L1-seat': 901, custom: -1, other: 1.5, ok: 0 },
      maxScenes: { k1: { sent: 't', boxes: { a: [1, 2, 0, 1, 1, 'L1'], b: [1, 2] }, gone: ['x', 3], keys: { 'k1-1': 'L1-seat-901', 'k1-2': 4 } }, k2: { boxes: {} } },
      heights: { seat: 300 }, revision: 4,
    };
    expect(furnitureEditsOf(odd)).toEqual({
      pieceEdits: { a: { removed: true, kind: 'seat', name: 'Mollie', place: { x: 1, y: 2, rot: 0, w: 1, d: 0.5, floor: 'L2' } }, f: { place: { x: 1, y: 2, rot: 0, w: 1, d: 1 } } },
      kindEdits: { seat: { label: 'Stool', colour: '#ffffff' } },
      addedKinds: [SEAT_BACK],
      addedBoxes: [box('L1-seat-901')],
      lastAdded: { 'L1-seat': 901, ok: 0 },
      maxScenes: { k1: { sent: 't', boxes: { a: [1, 2, 0, 1, 1, 'L1'] }, gone: ['x'], keys: { 'k1-1': 'L1-seat-901' } } },
    });
    expect(furnitureEditsOf(null)).toEqual({});
    expect(furnitureEditsOf({ pieceEdits: {}, addedBoxes: [], kindEdits: {} })).toEqual({});
    expect(pieceEditsOf({ a: { removed: true }, b: { removed: false }, c: null, d: 'x' })).toEqual({ a: R });   // BX's reading
  });

  it('is a deep copy (a place is an object of its own)', () => {
    const src: FurnitureEdits = { pieceEdits: { a: { place: { x: 1, y: 2, rot: 0, w: 1, d: 1 } } } };
    const copy = furnitureEditsOf(src);
    copy.pieceEdits!.a!.place!.x = 99;
    expect(src.pieceEdits!.a!.place!.x).toBe(1);
  });
});

describe('one canonical form (BE-8.1): keys sorted at every depth, numbers to 1e-6', () => {
  it('the same edits in another order, with float noise, are the same; a real difference is not', () => {
    const a = { pieceEdits: { b: { name: 'x', place: { y: 2, x: 1.0000001, rot: 0, w: 1, d: 1 } }, a: R }, lastAdded: { custom: 1 } };
    const b = { lastAdded: { custom: 1 }, pieceEdits: { a: R, b: { place: { x: 1, y: 2, rot: 0, w: 1, d: 1 }, name: 'x' } }, kindEdits: {} };
    expect(sameFurnitureEdits(a, b)).toBe(true);
    expect(canonicalText(a)).not.toBe(canonicalText({ ...a, lastAdded: { custom: 2 } }));
    expect(sameFurnitureEdits(a, { ...b, lastAdded: { custom: 2 } })).toBe(false);
    expect(sameFurnitureEdits({ addedBoxes: [box('L1-seat-901'), box('L1-seat-902')] }, { addedBoxes: [box('L1-seat-902'), box('L1-seat-901')] })).toBe(false);   // a list keeps its order
    expect(canonicalText({ v: -0.0000001 })).toBe(canonicalText({ v: 0 }));
  });
});

describe("BX's body and BX's meaning (BE-7.1, BE-8.1)", () => {
  it('deletionOnly: every entry exactly {removed: true} and none of the five; moreBody: every key, empty = none', () => {
    expect(deletionOnly({})).toBe(true);
    expect(deletionOnly({ pieceEdits: { a: R, b: R } })).toBe(true);
    expect(deletionOnly({ pieceEdits: { a: { removed: true, name: 'x' } } })).toBe(false);
    expect(deletionOnly({ pieceEdits: { a: R }, lastAdded: { 'L1-seat': 901 } })).toBe(false);
    expect(deletionOnly({ revision: 3, heights: { seat: 300 }, pieceEdits: { a: R } })).toBe(true);   // a SavedBase
    expect(moreBody({ pieceEdits: { a: R }, addedBoxes: [box('L1-seat-901')] })).toEqual({ kindEdits: {}, addedKinds: [], addedBoxes: [box('L1-seat-901')], lastAdded: {}, maxScenes: {} });
    expect(moreOf({ pieceEdits: { a: R }, addedKinds: [SEAT_BACK], heights: {} })).toEqual({ addedKinds: [SEAT_BACK] });
  });

  it('withRemoved: a deleted-boxes map sets and clears removed only; names, places, kinds and the five keys stay', () => {
    const edits: FurnitureEdits = { pieceEdits: { a: { removed: true, name: 'A' }, b: { kind: 'sofa' }, c: R }, addedBoxes: [box('L1-seat-901')] };
    expect(withRemoved(edits, { b: R, d: R, e: { removed: false } })).toEqual({
      pieceEdits: { a: { name: 'A' }, b: { removed: true, kind: 'sofa' }, d: R }, addedBoxes: [box('L1-seat-901')],
    });
    expect(withRemoved({ pieceEdits: { a: R } }, {})).toEqual({});
  });
});

describe('the counts (BE-2.7)', () => {
  it('deleted, changed (drawn boxes with a kind, name or place, not deleted), added', () => {
    expect(countEdits({
      pieceEdits: { a: R, b: { removed: true, kind: 'sofa' }, c: { kind: 'sofa' }, d: { name: 'x' }, e: { place: { x: 1, y: 1, rot: 0, w: 1, d: 1 } } },
      addedBoxes: [box('L1-seat-901'), box('L1-seat-902')],
    })).toEqual({ deleted: 2, changed: 3, added: 2 });
    expect(countEdits(undefined)).toEqual({ deleted: 0, changed: 0, added: 0 });
  });
});

describe('the 412 merge (mergeFurnitureEdits, BE-8.1)', () => {
  it('per entry, three-way: this tab where it changed an entry since the base (absent = taken out), theirs elsewhere; lastAdded the highest', () => {
    const base = { pieceEdits: { a: R, b: { name: 'B' } }, kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [box('L1-seat-901')], lastAdded: { 'L1-seat': 901 } };
    const mine = { pieceEdits: { a: R, c: { kind: 'sofa' } }, kindEdits: { seat: { label: 'Stool' }, table: { colour: '#000000' } }, addedBoxes: [box('L1-seat-901', { name: 'mine' })], lastAdded: { 'L1-seat': 901 } };
    const theirs = { pieceEdits: { a: R, b: { name: 'B2' }, d: R }, kindEdits: { seat: { label: 'Chair' } }, addedBoxes: [box('L1-seat-901'), box('L1-seat-902')], lastAdded: { 'L1-seat': 902 },
      maxScenes: { k1: { sent: 's', boxes: {}, gone: [], keys: {} } } };
    const r = mergeFurnitureEdits(base, mine, theirs, { seat: 300 });
    expect(r.edits).toEqual({
      pieceEdits: { a: R, d: R, c: { kind: 'sofa' } },                       // b: taken out here (restored name), c: added here, d: theirs
      kindEdits: { seat: { label: 'Chair' }, table: { colour: '#000000' } },
      addedBoxes: [box('L1-seat-901', { name: 'mine' }), box('L1-seat-902')],
      lastAdded: { 'L1-seat': 902 },
      maxScenes: { k1: { sent: 's', boxes: {}, gone: [], keys: {} } },
    });
    expect(r.renamed).toEqual({});
    expect(r.heights).toEqual({ seat: 300 });
  });

  it('an added id and a custom key made in both tabs with different contents: this tab\'s minted again, its references rewritten', () => {
    const base = { lastAdded: { 'L1-seat': 900 } };
    const mine = {
      pieceEdits: { 'L1-seat-004': { kind: 'custom-1' } },
      addedKinds: [SEAT_BACK],
      addedBoxes: [box('L1-seat-901', { kind: 'custom-1' }), box('L1-seat-902', { copyOf: 'L1-seat-901', by: 'max', maxKey: 'k1-1' })],
      lastAdded: { 'L1-seat': 902, custom: 1 },
      maxScenes: { k1: { sent: 's', boxes: { 'k1-1': [1, 1, 0, 1, 1, 'L1'] as [number, number, number, number, number, string] }, gone: [], keys: { 'k1-1': 'L1-seat-902' } } },
    };
    const theirs = { addedKinds: [{ ...SEAT_BACK, label: 'Bar stool', colour: '#000000' }], addedBoxes: [box('L1-seat-901', { x: 3 })], lastAdded: { 'L1-seat': 901, custom: 1 } };
    const r = mergeFurnitureEdits(base, mine, theirs, { 'custom-1': 1100, seat: 300 });
    expect(r.renamed).toEqual({ 'custom-1': 'custom-2', 'L1-seat-901': 'L1-seat-903' });
    expect(r.heights).toEqual({ 'custom-2': 1100, seat: 300 });
    expect(r.edits.pieceEdits).toEqual({ 'L1-seat-004': { kind: 'custom-2' } });
    expect(r.edits.addedKinds?.map(k => [k.key, k.label])).toEqual([['custom-1', 'Bar stool'], ['custom-2', 'Seat back']]);
    expect(r.edits.addedBoxes?.map(b => [b.id, b.kind, b.copyOf ?? null])).toEqual([
      ['L1-seat-901', 'seat', null], ['L1-seat-903', 'custom-2', null], ['L1-seat-902', 'seat', 'L1-seat-903']]);
    expect(r.edits.lastAdded).toEqual({ 'L1-seat': 903, custom: 2 });
    // the same contents made in both: kept once, nothing minted
    const same = mergeFurnitureEdits({}, { addedBoxes: [box('L1-seat-901')] }, { addedBoxes: [box('L1-seat-901')] });
    expect([same.renamed, same.edits.addedBoxes?.length]).toEqual([{}, 1]);
  });
});

// BE2's note, decisions 2 and 4: the PUT refuses an added id or custom key at or below the saved counter that the saved
// record does not hold (BE-7.1, never handed out twice), which is what Ctrl+Z sends after the delete of a box added by hand
// is saved (BE-2.5); and it refuses a height of a kind the record does not have (an added kind Ctrl+Z took away).
type ScenePlace = [number, number, number, number, number, string];
describe('ids the PUT would refuse as handed out before (remintRefused, BE-7.1, BE-8.1)', () => {
  it('a box brought back after its delete was saved: minted again above the counter, its references rewritten', () => {
    const saved = { addedBoxes: [box('L1-seat-902')], lastAdded: { 'L1-seat': 902 } };   // L1-seat-901 deleted and saved
    const record = {
      addedBoxes: [box('L1-seat-901', { by: 'max', maxKey: 'k1-1' }), box('L1-seat-902', { copyOf: 'L1-seat-901' }), box('L1-seat-903')],
      lastAdded: { 'L1-seat': 903 },
      maxScenes: { k1: { sent: 's', boxes: { 'L1-seat-901': [7.1, -2, 0, 0.6, 0.6, 'L1'] as ScenePlace }, gone: ['L1-seat-901'], keys: { 'k1-1': 'L1-seat-901' } } },
    };
    const r = remintRefused(saved, record, { seat: 300 });
    expect(r.renamed).toEqual({ 'L1-seat-901': 'L1-seat-904' });          // 902 is saved, 903 above the counter: they stay
    expect(r.edits).toEqual({
      addedBoxes: [box('L1-seat-904', { by: 'max', maxKey: 'k1-1' }), box('L1-seat-902', { copyOf: 'L1-seat-904' }), box('L1-seat-903')],
      lastAdded: { 'L1-seat': 904 },
      maxScenes: { k1: { sent: 's', boxes: { 'L1-seat-904': [7.1, -2, 0, 0.6, 0.6, 'L1'] }, gone: ['L1-seat-904'], keys: { 'k1-1': 'L1-seat-904' } } },
    });
    expect(r.heights).toEqual({ seat: 300 });
  });

  it("a custom kind brought back after its removal was saved: a new key, in the piece edits, the boxes and the heights", () => {
    const saved = { addedKinds: [{ ...SEAT_BACK, key: 'custom-2' }], lastAdded: { custom: 2 } };
    const record = {
      pieceEdits: { 'L1-seat-004': { kind: 'custom-1' } }, addedKinds: [SEAT_BACK, { ...SEAT_BACK, key: 'custom-2' }],
      addedBoxes: [box('L1-seat-905', { kind: 'custom-1' })], lastAdded: { custom: 2, 'L1-seat': 905 },
    };
    const r = remintRefused(saved, record, { 'custom-1': 1100, seat: 300 });
    expect(r.renamed).toEqual({ 'custom-1': 'custom-3' });
    expect(r.heights).toEqual({ 'custom-3': 1100, seat: 300 });
    expect(r.edits.pieceEdits).toEqual({ 'L1-seat-004': { kind: 'custom-3' } });
    expect(r.edits.addedKinds?.map(k => k.key)).toEqual(['custom-3', 'custom-2']);
    expect(r.edits.addedBoxes?.map(b => [b.id, b.kind])).toEqual([['L1-seat-905', 'custom-3']]);
    expect(r.edits.lastAdded).toEqual({ custom: 3, 'L1-seat': 905 });
  });

  it('nothing to do: every id and key saved, or above the saved counter (a box added since), or no counter at all', () => {
    const record = { addedBoxes: [box('L1-seat-901'), box('L1-seat-902')], addedKinds: [SEAT_BACK], lastAdded: { 'L1-seat': 902, custom: 1 } };
    for (const saved of [{ addedBoxes: [box('L1-seat-901')], lastAdded: { 'L1-seat': 901 } }, {}, { lastAdded: { 'L2-seat': 950 } }]) {
      const r = remintRefused(saved, record);
      expect([r.renamed, r.edits]).toEqual([{}, record]);
    }
  });

  it('a 412 merge that keeps a box of this tab the other tab took out mints it again (its old id would be refused)', () => {
    const base = { addedBoxes: [box('L1-seat-901')], lastAdded: { 'L1-seat': 901 } };
    const mine = { addedBoxes: [box('L1-seat-901', { x: 8 })], lastAdded: { 'L1-seat': 901 } };        // moved here
    const theirs = { pieceEdits: { a: R }, lastAdded: { 'L1-seat': 901 } };                            // deleted there
    const r = mergeFurnitureEdits(base, mine, theirs);
    expect(r.renamed).toEqual({ 'L1-seat-901': 'L1-seat-902' });
    expect(r.edits).toEqual({ pieceEdits: { a: R }, addedBoxes: [box('L1-seat-902', { x: 8 })], lastAdded: { 'L1-seat': 902 } });
    // this tab did not touch it: the other tab's delete wins, nothing to mint
    const kept = mergeFurnitureEdits(base, base, theirs);
    expect([kept.renamed, kept.edits]).toEqual([{}, theirs]);
  });
});

describe('heights of added kinds (heightsFor)', () => {
  it("leaves out the height of an added kind the record no longer has (a custom key always, a built-in key known as added); the model's kinds stay", () => {
    const heights = { seat: 300, 'custom-1': 1100, 'custom-2': 900, lamp: 500, tv: 600 };
    expect(heightsFor(heights, { addedKinds: [{ ...SEAT_BACK, key: 'custom-2' }] }, new Set(['lamp', 'custom-1']))).toEqual({ seat: 300, 'custom-2': 900, tv: 600 });
    expect(heightsFor(heights, { addedKinds: [{ ...SEAT_BACK, key: 'lamp' }] }, new Set(['lamp']))).toEqual({ seat: 300, lamp: 500, tv: 600 });
    expect(heightsFor({ seat: 300, lamp: 500 }, {})).toEqual({ seat: 300, lamp: 500 });   // lamp never known as added: the model's
  });
});

describe('"Apply my edit to it" (BE-4): the old edit onto the candidate, as an ordinary edit', () => {
  it("a piece's kind, name and place over the candidate's own entry; an added box's place; a floor only when it is another floor of this version", () => {
    const now: FurnitureEdits = { pieceEdits: { 'L1-seat-009': { removed: true } } };
    const edit = { kind: 'sofa', name: 'Mollie chair', place: { x: 5.6, y: -4.98, rot: 90, w: 0.62, d: 0.6, floor: 'L1' } };
    expect(applyEditTo(now, 'L1-seat-009', edit, 'L1', ['L1', 'L2'])).toEqual({
      pieceEdits: { 'L1-seat-009': { removed: true, kind: 'sofa', name: 'Mollie chair', place: { x: 5.6, y: -4.98, rot: 90, w: 0.62, d: 0.6 } } },
    });
    const added = box('L2-seat-901', { floor: 'L2', name: 'Bar stool' });
    expect(applyEditTo({}, 'L1-seat-009', added, 'L1', ['L1', 'L2'])?.pieceEdits?.['L1-seat-009']).toEqual({
      kind: 'seat', name: 'Bar stool', place: { x: 7.1, y: -2, rot: 0, w: 0.6, d: 0.6, floor: 'L2' } });
    expect(applyEditTo({}, 'L1-seat-009', { ...added, floor: 'L9' }, 'L1', ['L1', 'L2'])?.pieceEdits?.['L1-seat-009']?.place).not.toHaveProperty('floor');
    expect(applyEditTo({}, 'x', { removed: true }, null, [])).toBeNull();
    expect(applyEditTo({}, 'x', null, null, [])).toBeNull();
  });
});

describe('the kinds (BE-8.4)', () => {
  it("the Check step's FURNITURE_KINDS (left as it is) name the 22 built-in kinds the viewer's card offers, in the same order", () => {
    const table = (JSON.parse(readFileSync(path.join(FIXTURES_DIR, 'boxes', 'builtin-kinds.json'), 'utf8')) as { kinds: { key: string; label: string }[] }).kinds;
    expect(FURNITURE_KINDS.map(k => [k.kind, k.label])).toEqual(table.map(k => [k.key, k.label]));
  });
});

// Step FV (docs/fv/FV-DESIGN.md FV-2.5): the record's modelChoices travel with the other members: read leniently, in the
// PUT only when this record or the saved one has some, merged per map and key on a 412, renamed with a re-minted id or key.
const M1 = 'm0123456789ab', M2 = 'mba9876543210';
describe('step FV: the model choices (modelChoices)', () => {
  it('are read leniently: a value a model key or box, a flip exactly true; empty maps and an empty member left out', () => {
    const r = furnitureEditsOf({ modelChoices: {
      pieces: { a: M1, b: 'box', c: 'M0123456789AB', d: 'm123', e: 7 }, families: { tf2092p: M2 }, kinds: {},
      flips: { a: true, b: 'true', c: false }, other: { x: M1 },
    } });
    expect(r).toEqual({ modelChoices: { pieces: { a: M1, b: 'box' }, families: { tf2092p: M2 }, flips: { a: true } } });
    expect(furnitureEditsOf({ modelChoices: { pieces: { a: 'x' }, kinds: {} } })).toEqual({});
    expect(furnitureEditsOf({ modelChoices: 'all' })).toEqual({});
    expect(moreOf({ modelChoices: { kinds: { seat: M1 } }, heights: { seat: 300 } })).toEqual({ modelChoices: { kinds: { seat: M1 } } });
  });

  it("leave the body step BE's while neither record has some; sent when either has ({} clears them); never BX's body", () => {
    expect('modelChoices' in moreBody({ addedBoxes: [box('L1-seat-901')] }, { pieceEdits: { a: R } })).toBe(false);
    expect(moreBody({ modelChoices: { kinds: { seat: M1 } } }).modelChoices).toEqual({ kinds: { seat: M1 } });
    expect(moreBody({ pieceEdits: { a: R } }, { modelChoices: { kinds: { seat: M1 } } }).modelChoices).toEqual({});
    expect(deletionOnly({ pieceEdits: { a: R }, modelChoices: { pieces: { a: 'box' } } })).toBe(false);
  });

  it('merge per map and key on a 412; the choice of an added box or kind the other tab took out is dropped (the PUT would refuse it)', () => {
    const base = {
      addedBoxes: [box('L1-seat-901')], addedKinds: [SEAT_BACK], lastAdded: { 'L1-seat': 901, custom: 1 },
      modelChoices: { pieces: { 'L1-seat-901': M1, a: M1 }, kinds: { 'custom-1': M1 }, families: { tf2092p: M1 } },
    };
    const mine = {
      ...base,
      modelChoices: {
        pieces: { 'L1-seat-901': M2, a: M1, b: 'box' }, kinds: { 'custom-1': M2, seat: M2 }, families: { tf2092p: M1 },
        flips: { 'L1-seat-901': true as const },
      },
    };
    // there: the added box and the custom kind taken out (their choices with them), a's choice taken out, the family's changed
    const theirs = { lastAdded: { 'L1-seat': 901, custom: 1 }, modelChoices: { families: { tf2092p: M2 } } };
    const r = mergeFurnitureEdits(base, mine, theirs);
    expect(r.renamed).toEqual({});
    expect(r.edits).toEqual({
      lastAdded: { 'L1-seat': 901, custom: 1 },
      modelChoices: { pieces: { b: 'box' }, families: { tf2092p: M2 }, kinds: { seat: M2 } },
    });
  });

  it('a re-minted added box or custom kind takes its choices along (a 412 merge, and an id the PUT would refuse)', () => {
    const mine = {
      addedBoxes: [box('L1-seat-901')], addedKinds: [SEAT_BACK], lastAdded: { 'L1-seat': 901, custom: 1 },
      modelChoices: { pieces: { 'L1-seat-901': M1 }, flips: { 'L1-seat-901': true as const }, kinds: { 'custom-1': M2 } },
    };
    const theirs = {
      addedBoxes: [box('L1-seat-901', { x: 3 })], addedKinds: [{ ...SEAT_BACK, label: 'Bar stool' }], lastAdded: { 'L1-seat': 901, custom: 1 },
      modelChoices: { pieces: { 'L1-seat-901': M2 } },
    };
    const r = mergeFurnitureEdits({ lastAdded: { 'L1-seat': 900 } }, mine, theirs);
    expect(r.renamed).toEqual({ 'custom-1': 'custom-2', 'L1-seat-901': 'L1-seat-902' });
    expect(r.edits.modelChoices).toEqual({
      pieces: { 'L1-seat-901': M2, 'L1-seat-902': M1 }, kinds: { 'custom-2': M2 }, flips: { 'L1-seat-902': true },
    });
    const saved = { addedBoxes: [box('L1-seat-902')], lastAdded: { 'L1-seat': 902 } };              // L1-seat-901's delete saved
    const back = remintRefused(saved, {
      addedBoxes: [box('L1-seat-901'), box('L1-seat-902')], lastAdded: { 'L1-seat': 902 },
      modelChoices: { pieces: { 'L1-seat-901': M1, 'L1-seat-902': 'box' }, flips: { 'L1-seat-901': true } },
    });
    expect(back.renamed).toEqual({ 'L1-seat-901': 'L1-seat-903' });
    expect(back.edits.modelChoices).toEqual({ pieces: { 'L1-seat-903': M1, 'L1-seat-902': 'box' }, flips: { 'L1-seat-903': true } });
  });
});
