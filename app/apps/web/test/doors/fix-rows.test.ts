// O3 (docs/doors/DESIGN.md DR-3.2.5 - 3.2.6, DRA-20's web part): "Fixes on this floor" lists every opening fix of the floor
// ("Not an opening at (x, y)", "Door at (x, y), head 2.40 m") with Show and Remove, and "matches no opening" when the
// last build (not stale) says so: the builder's own flag "An opening fix matches no opening" for it (a "Not an opening"
// that applied leaves no opening in the overlay), else no overlay opening within 5 mm of its ends; Remove drops the fix
// (kind, head and sill null). The doors and windows added by hand are listed too, "waiting for Rebuild" until the build
// shows them, "finds no wall" when it could not; and the plan's marks hold the ones not built.
import { describe, expect, it } from 'vitest';
import {
  addedFixOfOpening, addedOpeningOf, addedText, FINDS_NO_WALL, fixMarks, fixRows, isOpeningFixUnmatched, MATCHES_NO_OPENING, openingFixText,
} from '@/build/roomsFixes';
import { addedOpeningsOf, removeAddedOpening, setAddedOpening, setOpeningFix } from '@/build/settingsEdit';
import type { AddedOpening, BuildSettings, Flag, OpeningFix, OverlayFloor } from '@/upload/contracts';
import { referenceOverlay, referenceSettings } from '../mock-api/rooms';

const REF = referenceSettings();
const ground = referenceOverlay().floors[0]!;                    // openings ground-001 (4.5, 0.1)-(5.4, 0.1), ground-002 (7, 1.2)-(7, 2.1)
const withOpenings = (openings: OpeningFix[], added: AddedOpening[] = []): BuildSettings =>
  ({ ...REF, fixes: { ...REF.fixes, openings, ...(added.length ? { addedOpenings: added } : {}) } });
const none: OpeningFix = { floor: 'ground', a: [4.5, 0.1], b: [5.4, 0.1], kind: 'none', head: null, sill: null };
const door: OpeningFix = { floor: 'ground', a: [7, 2.1], b: [7, 1.2], kind: 'door', head: 2.4, sill: null };
const lost: OpeningFix = { floor: 'ground', a: [9.462, 0.959], b: [9.462, 3.184], kind: 'none', head: null, sill: null };
/** The builder's flag for an opening fix that matched no opening (out/overlay.py fix_flags). */
const unmatched = (f: OpeningFix, i: number): Flag => ({
  id: `fix-unmatched:${f.floor}:${i}`, kind: 'fix-unmatched', floor: f.floor, severity: 'check', title: 'An opening fix matches no opening',
  detail: 'An opening changed in an earlier build is not found here ...', at: [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2],
  bbox: [Math.min(f.a[0], f.b[0]), Math.min(f.a[1], f.b[1]), Math.max(f.a[0], f.b[0]), Math.max(f.a[1], f.b[1])], ref: { fix: i },
});

describe('opening fixes in "Fixes on this floor" (DR-3.2.5)', () => {
  it('each opening fix of the floor, in its words, with Show at its middle; an applied fix waits only while stale', () => {
    const s = withOpenings([none, door, { ...none, floor: 'upper' }]);
    const rows = fixRows(s, 'ground', ground, true, []);
    expect(rows.map(r => [r.kind, r.index, r.text, r.at])).toEqual([
      ['opening', 0, 'Not an opening at (4.95, 0.10)', [4.95, 0.1]],
      ['opening', 1, 'Door at (7.00, 1.65), head 2.40 m', [7, 1.65]],
    ]);
    // the overlay still shows ground-001 (the build is stale: the "Not an opening" waits); the door is shown already
    expect(rows.map(r => r.waiting)).toEqual([true, false]);
    expect(fixRows(s, 'ground', ground, false, []).map(r => r.waiting)).toEqual([false, false]);
    expect(openingFixText({ ...door, kind: null, head: null, sill: 0.9 })).toBe('Opening at (7.00, 1.65): sill 0.90 m');
    expect(openingFixText({ ...door, kind: 'window', head: 2.1, sill: 0.9 })).toBe('Window at (7.00, 1.65), head 2.10 m, sill 0.90 m');
  });

  it('"matches no opening": the builder\'s flag for it, when the build is not stale (an applied "Not an opening" has none)', () => {
    const s = withOpenings([none, lost]);
    // after a build: ground-001 is gone (the "Not an opening" applied) and the lost one is flagged by the builder
    const built: OverlayFloor = { ...ground, openings: ground.openings.filter(o => o.id !== 'ground-001') };
    const flags = [unmatched(lost, 1)];
    const rows = fixRows(s, 'ground', built, false, flags);
    expect(rows.map(r => [r.index, r.note ?? null])).toEqual([[0, null], [1, MATCHES_NO_OPENING]]);
    expect(isOpeningFixUnmatched(flags[0]!, lost)).toBe(true);
    expect(isOpeningFixUnmatched(flags[0]!, none)).toBe(false);
    expect(isOpeningFixUnmatched({ ...flags[0]!, kind: 'opening' }, lost)).toBe(false);
    // stale: nothing is said about matching (the build is of other settings)
    expect(fixRows(s, 'ground', built, true, flags).some(r => r.note)).toBe(false);
    // without the flags: the 5 mm rule, for a door, window or passage fix only
    const moved: OpeningFix = { ...door, a: [7.5, 2.1], b: [7.5, 1.2] };
    expect(fixRows(withOpenings([none, moved]), 'ground', built, false).map(r => r.note ?? null)).toEqual([null, MATCHES_NO_OPENING]);
  });

  it('Remove drops exactly that fix (kind, head and sill null); the other fixes stay', () => {
    const s = withOpenings([none, door, lost]);
    const rows = fixRows(s, 'ground', ground, false, []);
    const after = rows[2]!.remove(s);
    expect(after.fixes.openings).toEqual([none, door]);
    expect(rows[2]!.remove(after)).toEqual(after);
    expect(setOpeningFix({ ...lost, kind: null, head: null, sill: null })(s).fixes.openings).toEqual([none, door]);
  });
});

describe('the doors and windows added by hand (DR-3.2.6)', () => {
  const a1: AddedOpening = { floor: 'ground', a: [9.5, 4.5], b: [10.4, 4.5], kind: 'door', head: null, sill: null };
  const a2: AddedOpening = { floor: 'ground', a: [20, 20], b: [21, 20], kind: 'window', head: 2.1, sill: 0.9 };

  it('setAddedOpening: to the millimetre, one per segment (either order, 5 mm), 0.3 - 7.0 m only; Remove; the key goes when empty', () => {
    const s1 = setAddedOpening({ ...a1, a: [9.50012, 4.4999] })(REF);
    expect(addedOpeningsOf(s1)).toEqual([a1]);
    expect(setAddedOpening({ ...a1, a: a1.b, b: a1.a })(s1)).toBe(s1);              // the same segment, the same fix
    const s2 = setAddedOpening({ ...a1, kind: 'window', head: 2.2, sill: 1 }, a1)(s1);
    expect(addedOpeningsOf(s2)).toEqual([{ ...a1, kind: 'window', head: 2.2, sill: 1 }]);
    expect(setAddedOpening({ ...a1, b: [9.7, 4.5] })(REF)).toBe(REF);              // 0.2 m: not taken
    expect(setAddedOpening({ ...a1, b: [17, 4.5] })(REF)).toBe(REF);               // 7.5 m: not taken
    const s3 = setAddedOpening(a2)(s2);
    expect(addedOpeningsOf(s3).length).toBe(2);
    const s4 = removeAddedOpening(a2)(removeAddedOpening(a1)(s3));
    expect(s4.fixes.addedOpenings).toBeUndefined();
    expect(removeAddedOpening(a1)(REF)).toBe(REF);
  });

  it('their rows: waiting until the build shows them; "finds no wall" when the build could not; the marks hold the ones not built', () => {
    const s = withOpenings([], [a1, a2]);
    let rows = fixRows(s, 'ground', ground, true, []);
    expect(rows.map(r => [r.kind, r.index, r.text, r.waiting])).toEqual([
      ['added', 0, addedText(a1), true], ['added', 1, 'Window added by hand (20.00, 20.00) – (21.00, 20.00), head 2.10 m, sill 0.90 m', true],
    ]);
    expect(addedText(a1)).toBe('Door added by hand (9.50, 4.50) – (10.40, 4.50)');
    // the build made the door (moved onto the wall's centre line), not the window
    const built: OverlayFloor = { ...ground, openings: [...ground.openings, { id: 'ground-A01', kind: 'door', a: [9.5, 4.52], b: [10.4, 4.52], flagged: false, fixed: true }] };
    // "finds no wall": the builder's own flag for the window (OR, R6-5: a door just drawn, while its save is on its way,
    // is in no build and the build is not stale yet: no flag for it, no note); a caller with no flags: the build shows none
    const noWall: Flag = { id: 'fix-unmatched:ground:x', kind: 'fix-unmatched', floor: 'ground', severity: 'check',
      title: 'An added opening finds no wall', detail: '', at: [20.5, 20], bbox: [20, 20, 21, 20], ref: { fix: 1, a: a2.a, b: a2.b } };
    rows = fixRows(s, 'ground', built, false, [noWall]);
    expect(rows.map(r => [r.waiting, r.note ?? null])).toEqual([[false, null], [false, FINDS_NO_WALL]]);
    expect(fixRows(s, 'ground', built, false, []).map(r => r.note ?? null)).toEqual([null, null]);
    expect(fixRows(s, 'ground', built, false).map(r => r.note ?? null)).toEqual([null, FINDS_NO_WALL]);
    expect(addedOpeningOf(a1, built)?.id).toBe('ground-A01');
    expect(addedFixOfOpening(s, 'ground', built.openings.at(-1)!)).toEqual({ fix: a1, index: 0 });
    expect(addedFixOfOpening(s, 'ground', built.openings[0]!)).toBeNull();          // ground-001 is no added opening
    // the marks: the window (not built), with its index, whatever stale; the door built: none
    expect(fixMarks(s, 'ground', built, false).added).toEqual([{ a: a2.a, b: a2.b, kind: 'window', index: 1 }]);
    expect(fixMarks(s, 'ground', ground, true).added!.map(m => m.index)).toEqual([0, 1]);
    // Remove
    expect(addedOpeningsOf(rows[1]!.remove(s))).toEqual([a1]);
  });
});
