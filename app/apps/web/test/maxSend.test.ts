// Step BE (docs/boxes/BE-DESIGN.md BE-2.9, BE-8.3; BEA-13): the From 3ds Max panel's pure part: the file read in the
// browser, the sections, the outlines, Apply's decision, the count of changes, and the inverse of an Apply (only what the
// file changed and still holds its value goes back; what changed since stays and is counted).
import type { FurnitureEdits, MaxScenePlace } from '@walkthrough/viewer';
import { describe, expect, it } from 'vitest';
import type { MaxSendAnswer, MaxSendRow } from '@/api/generated/types.gen';
import { MAX_SEND_TOO_BIG, NOT_A_SEND_FILE } from '@/lib/format';
import { appliedEdits, applyDecision, changeCount, changedScenes, fileState, inverse, MAX_SEND_BYTES, outlinesOf, readSendText, sectionsOf } from '@/lib/maxSend';

const R = { removed: true } as const;
const P1 = { x: 1, y: 2, rot: 0, w: 1, d: 0.5 };
const P2 = { x: 3, y: 2, rot: 90, w: 1, d: 0.5 };
const ADDED = { id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7.1, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'max' as const, maxKey: 'k1-1' };
const scene = (boxes: Record<string, MaxScenePlace>, sent = '2026-11-25T09:02:00Z') => ({ sent, boxes, gone: [], keys: {} });
const row = (key: string, group: MaxSendRow['group']): MaxSendRow => ({ key, id: key, group, what: [], kindLabel: 'Chair / stool', family: 'f', floorName: 'Level 1', detail: '' });

describe('the file read in the browser', () => {
  it('JSON, an object, at most 8 MiB (the API guard since the review BER, R3-8); else "This is not a Send to walkthrough file"', () => {
    expect(readSendText('{"format":"walkthrough-max-send/1"}', 40)).toEqual({ ok: true, file: { format: 'walkthrough-max-send/1' } });
    expect(readSendText('not json', 8)).toEqual({ ok: false, error: NOT_A_SEND_FILE });
    expect(readSendText('[1,2]', 5)).toEqual({ ok: false, error: NOT_A_SEND_FILE });
    expect(readSendText('null', 4)).toEqual({ ok: false, error: NOT_A_SEND_FILE });
    expect(readSendText('{}', MAX_SEND_BYTES + 1)).toEqual({ ok: false, error: MAX_SEND_TOO_BIG });
    expect(MAX_SEND_BYTES).toBe(8 * 1024 * 1024);
  });
});

describe('the sections and the outlines', () => {
  it("rows by section, in the answer's order; the changes' follow rows after the changes", () => {
    const s = sectionsOf([row('a', 'conflict'), row('b', 'follow'), row('c', 'change'), row('d', 'kept'), row('e', 'not-applied'), row('f', 'change')]);
    expect([s.conflicts, s.changes, s.kept, s.notApplied].map(l => l.map(r => r.key))).toEqual([['a'], ['c', 'f', 'b'], ['d'], ['e']]);
  });

  it('the 3ds Max places to outline: every box of the scene entries the file adds or changes', () => {
    const current: FurnitureEdits = { maxScenes: { old: scene({ a: [0, 0, 0, 1, 1, 'L1'] }), k1: scene({ b: [5, 5, 0, 1, 1, 'L1'] }, 't0') } };
    const proposed = { maxScenes: { old: scene({ a: [0, 0, 0, 1, 1, 'L1'] }), k1: scene({ b: [1, 2, 90, 1, 0.5, 'L2'], 'k1-1': [7, -2, 0, 0.6, 0.6, 'L1'] }) } };
    expect(changedScenes(proposed, current)).toEqual(['k1']);
    expect(outlinesOf({ proposed }, current)).toEqual([
      { floor: 'L2', x: 1, y: 2, rot: 90, w: 1, d: 0.5 }, { floor: 'L1', x: 7, y: -2, rot: 0, w: 0.6, d: 0.6 }]);
    expect(outlinesOf({ proposed: {} }, current)).toEqual([]);
  });
});

describe("Apply's decision and the count of changes", () => {
  it('nothing would change: nothing (Apply disabled); another saved revision: read again; else apply', () => {
    const current: FurnitureEdits = { pieceEdits: { a: { place: P1 } } };
    expect(applyDecision({ proposed: { pieceEdits: { a: { place: P1 } } }, revision: 3 }, 3, current, {})).toBe('nothing');
    expect(applyDecision({ proposed: { pieceEdits: { a: { place: P2 } } }, revision: 3 }, 3, current, {})).toBe('apply');
    expect(applyDecision({ proposed: { pieceEdits: { a: { place: P2 } } }, revision: 3 }, 4, current, {})).toBe('reread');
    // a 3ds Max height taken is a change too
    expect(applyDecision({ proposed: { pieceEdits: { a: { place: P1 } }, heights: { seat: 480 } }, revision: 3 }, 3, current, {})).toBe('apply');
    expect(applyDecision({ proposed: { pieceEdits: { a: { place: P1 } }, heights: { seat: 480 } }, revision: 3 }, 3, current, { seat: 480 })).toBe('nothing');
  });

  // FVR R3-1: the API's proposed record (MaxSendProposed) has no modelChoices, the version on screen has some; the file says
  // nothing of them, so they are not "a change" and Apply's record keeps them
  it('the version\'s model choices are not a difference: the same file read again says nothing would change; appliedEdits keeps them', () => {
    const choices = { kinds: { seat: 'm0123456789ab' } };
    const current: FurnitureEdits = { pieceEdits: { a: { place: P1 } }, modelChoices: choices };
    expect(applyDecision({ proposed: { pieceEdits: { a: { place: P1 } } }, revision: 3 }, 3, current, {})).toBe('nothing');
    expect(applyDecision({ proposed: { pieceEdits: { a: { place: P2 } } }, revision: 3 }, 3, current, {})).toBe('apply');
    expect(appliedEdits({ proposed: { pieceEdits: { a: { place: P2 } } } }, current)).toEqual({ pieceEdits: { a: { place: P2 } }, modelChoices: choices });
    expect(appliedEdits({ proposed: { pieceEdits: { a: { place: P2 } } } }, { pieceEdits: {} })).toEqual({ pieceEdits: { a: { place: P2 } } });   // none: none
    expect(changeCount(current, appliedEdits({ proposed: { pieceEdits: { a: { place: P2 } } } }, current))).toBe(1);
  });

  it('the changes an Apply makes: boxes, kinds and heights (the scene entry and the counter are bookkeeping)', () => {
    const before: FurnitureEdits = { pieceEdits: { a: { place: P1 } } };
    const after: FurnitureEdits = { pieceEdits: { a: { place: P2 }, b: R }, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 }, maxScenes: { k1: scene({}) } };
    expect(changeCount(before, after)).toBe(3);
    expect(changeCount(before, after, { table: 600 }, { table: 600, seat: 480 })).toBe(4);
  });
});

describe('the inverse of an Apply (its Undo)', () => {
  const before: FurnitureEdits = { pieceEdits: { a: { name: 'A' }, c: { place: P1 } }, kindEdits: { seat: { label: 'Stool' } } };
  const after: FurnitureEdits = {
    pieceEdits: { a: { name: 'A', place: P2 }, b: R, c: { place: P2 } }, kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [ADDED],
    lastAdded: { 'L1-seat': 901 }, maxScenes: { k1: scene({ a: [3, 2, 90, 1, 0.5, 'L1'] }) },
  };

  it('puts back what the file changed when it still holds the file\'s value: places, deletions, added boxes, the scene entry', () => {
    const r = inverse(before, after, after);
    expect(r).toEqual({ edits: { ...before, lastAdded: { 'L1-seat': 901 } }, heights: null, kept: 0 });   // the counter never goes back
  });

  it('a box changed since keeps its edit and is counted; a delete made after the Apply stays; edits of other boxes stay', () => {
    const now: FurnitureEdits = {
      ...after,
      pieceEdits: { a: { name: 'A', place: P1 }, b: R, c: { place: P2 }, d: R },     // a moved again since; d deleted since
      addedBoxes: [{ ...ADDED, name: 'Renamed since' }],
    };
    const r = inverse(before, after, now);
    expect(r.kept).toBe(2);                                              // a (moved since) and the added box (renamed since)
    expect(r.edits.pieceEdits).toEqual({ a: { name: 'A', place: P1 }, c: { place: P1 }, d: R });
    expect(r.edits.addedBoxes).toEqual([{ ...ADDED, name: 'Renamed since' }]);
    expect(r.edits.maxScenes).toBeUndefined();
  });

  // FVR R3-1: the Undo built its record from the five members only, so a version's model choices were wiped by it
  it('the model choices are not the file\'s to take back: the record on screen keeps its own (one chosen since stays too)', () => {
    const choices = { kinds: { seat: 'm0123456789ab' } };
    const b: FurnitureEdits = { ...before, modelChoices: choices }, a: FurnitureEdits = { ...after, modelChoices: choices };
    expect(inverse(b, a, a).edits).toEqual({ ...before, lastAdded: { 'L1-seat': 901 }, modelChoices: choices });
    const now: FurnitureEdits = { ...a, modelChoices: { kinds: { seat: 'box' as const }, flips: { 'L1-seat-001': true as const } } };
    expect(inverse(b, a, now).edits.modelChoices).toEqual({ kinds: { seat: 'box' }, flips: { 'L1-seat-001': true } });
    expect(inverse(before, after, after).edits).not.toHaveProperty('modelChoices');                 // no choices: none
  });

  it('the heights the file took go back per kind, unless typed again since', () => {
    const h = { before: { table: 600 }, proposed: { table: 600, seat: 480, sofa: 900 }, now: { table: 600, seat: 480, sofa: 850 } };
    expect(inverse(before, after, after, h).heights).toEqual({ table: 600, sofa: 850 });
    expect(inverse(before, after, after, { ...h, now: { table: 600, sofa: 850 } }).heights).toBeNull();   // nothing of the file's left
  });
});

// F2 of FX (8 Dec): the line under the app bar follows Ctrl+Z by whole records, not by one entry that holds the file's value.
// Before this order fileState had no unit test; the rule is pinned here.
describe('which record the line follows (fileState)', () => {
  const before: FurnitureEdits = { pieceEdits: { a: { name: 'A' }, c: { place: P1 } } };
  const after: FurnitureEdits = {
    pieceEdits: { a: { name: 'A', place: P2 }, b: R, c: { place: P2 } }, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 },
    maxScenes: { k1: scene({ a: [3, 2, 90, 1, 0.5, 'L1'] }) },
  };
  const atUndo: FurnitureEdits = { ...after, pieceEdits: { ...after.pieceEdits, d: R } };       // the record the line's Undo was pressed on

  it("'undone' only when the record on screen is the one before the Apply, entry for entry (the counter is not an entry)", () => {
    expect(fileState(before, after, before)).toBe('undone');
    expect(fileState(before, after, { ...before, lastAdded: { 'L1-seat': 901 } })).toBe('undone');   // lastAdded only rises: left out
    expect(fileState(before, after, { ...before, pieceEdits: { ...before.pieceEdits, d: R } })).toBe('changed');   // a box the file did not touch, edited by hand
    expect(fileState(before, after, { ...before, pieceEdits: { ...before.pieceEdits, b: R } })).toBe('changed');   // one the file deleted, deleted by hand: not "applied again"
  });

  it("'applied' only when the record on screen is the one the line's Undo was pressed on", () => {
    expect(fileState(before, after, atUndo, atUndo)).toBe('applied');
    expect(fileState(before, after, after, null)).toBe('changed');                                 // no line Undo pressed: nothing brings the file back
    expect(fileState(before, after, after, atUndo)).toBe('changed');                               // one entry short of the pressed-on record
    expect(fileState(before, after, { ...atUndo, pieceEdits: { ...atUndo.pieceEdits, a: { name: 'A' } } }, atUndo)).toBe('changed');
  });

  it('a file that changed no entry (heights only) has nothing to follow', () => {
    expect(fileState(before, before, before)).toBeNull();
    expect(fileState(before, { ...before, lastAdded: { 'L1-seat': 5 } }, after, atUndo)).toBeNull();
  });
});
