// OR (docs/doors/contract-issues/OR.md): the staff app's fixes of the end-of-round review.
// * R2-1: the room panel's memory is the room the builder will compare on a re-upload: never the fix's own name (a staff
//   name shows as the room's name in the overlay), and none taken while a change that can move the floor's rooms waits
//   for the Rebuild (D-2 below); "It is outdoors" writes none then either.
// * R2-2: a floor's new key takes its added openings with it; Remove the floor takes them out (the API refuses an added
//   opening on no floor, which left every later save refused).
// * R2-3: the added-opening editor keeps the fix it was opened on (by floor and ends, never the list index) and closes
//   when that fix is gone.
// * R2-4: only an opening added by hand (<floor>-A<nn>) is taken for an added opening's build.
// * R2-5: Keep it here on a fix that lands on no room (no memory left) shows as answered.
// * R2-6: Add a door here only for a span an added door can have (0.3 - 7.0 m).
// * R6-5: "finds no wall" only from the last build's own flag (not while a door just drawn is being saved).
// * R6-1 / R6-2: the words (Draw a line's hint and error for a door; the card's Select names the door symbol).
// After the delta check (OR.md, "After the delta check"):
// * D-1: a key another floor has is refused, and the Key field says which floor has it, so a key that clashes for a
//   moment (a typo, two keys swapped) leaves no added opening on a key no floor has; one there anyway is listed among the
//   Floors step's issues with its Remove, which lets the saves through again.
// * D-2: no new room-fix memory only while a change that can move the floor's rooms waits (roomsMayMove: a closing, a
//   set-aside, an outline edge, an added opening), not whenever the build is stale: two rooms named one after the other
//   before a Rebuild both remember theirs; with a closing drawn since, a room fix remembers nothing.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addedLengthError, DRAW_LINE_HINT, DRAW_OPENING_HINT, LINE_MAKES } from '@/build/CheckStep';
import { selectText } from '@/build/FlagList';
import { ISSUE_REMOVE, KEY_USED } from '@/build/FloorsStep';
import { OPENING_REMOVE } from '@/build/OpeningEditor';
import {
  ADDED_NO_WALL_TITLE, addedOpeningOf, closeHereFix, DOOR_SYMBOL_TITLE, doorCardState, FINDS_NO_WALL, fixRows, isAddedOpeningUnmatched,
  memoryAt, movedCardState, notDoorwayFix, outdoorsFix, panelMemory, pointIn, roomsMayMove,
} from '@/build/roomsFixes';
import {
  addClosing, addedOpeningsOf, doorsIssues, keyUsedText, removeFloor, setAddedOpening, setOutlineEdge, setRoomFix, setStairFix,
  updateFloor,
} from '@/build/settingsEdit';
import { sel, TID } from '@/build/testids';
import { setUploadOptionsForTests } from '@/pages/UploadPage';
import type { AddedOpening, BuildSettings, Flag, OverlayFloor, RoomFix, SetAside } from '@/upload/contracts';
import { choose, click, enter, text, waitFor } from '../helpers';
import { createMockApi } from '../mock-api/core';
import { referenceOverlay, referenceSettings, roomsOverlayFor } from '../mock-api/rooms';
import { closeAll, draftOf, fastClocks, openApp, q, qa, settingsPuts, waitForPut } from '../build/app';
import { fakePlan, lastCanvas } from '../build/fake-plan';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));
vi.mock('@/plan', async importOriginal => {
  const real = await importOriginal<typeof import('@/plan')>();
  const fake = await import('../build/fake-plan');
  return { ...real, PlanCanvas: fake.FakePlanCanvas, nearLayers: fake.fakeNearLayers, proposeAreas: fake.fakeProposeAreas };
});
vi.setConfig({ testTimeout: 60_000 });

let restoreClocks = () => undefined as void;
beforeEach(() => { restoreClocks = fastClocks(); fakePlan.reset(); setUploadOptionsForTests({ sleep: async () => undefined, storage: () => null }); });
afterEach(async () => { restoreClocks(); setUploadOptionsForTests(null); await closeAll(); });

const REF = referenceSettings();
const OV = referenceOverlay();
const ground = OV.floors[0]!;
const SRC = ground.source;
const kitchen = ground.spaces!.find(s => s.id === 'ground-R002')!;
const garage = ground.unfloored![0]!;
/** The ground floor's flags of the reference build, and its slab-gap card (its mouth: a closing line drawn there). */
const groundFlags = OV.flags.filter(f => f.floor === 'ground');
const slabGap = OV.flags.find(f => f.kind === 'slab-gap')!;
const door = (x: number, head: number | null = null, floor = 'ground'): AddedOpening =>
  ({ floor, a: [x, 30], b: [x + 0.9, 30], kind: 'door', head, sill: null });
const withAdded = (added: AddedOpening[]): BuildSettings => ({ ...REF, fixes: { ...REF.fixes, addedOpenings: added } });

describe('the room-fix memory is the room the builder will compare (R2-1)', () => {
  const at = pointIn(kitchen.o, kitchen.h);
  const shown = memoryAt(ground, at, kitchen)!;                       // the overlay's KITCHEN, this file
  it('the fix\'s own name is not remembered as the room\'s; no new memory while a change that can move the rooms waits', () => {
    // a room with no drawn name that staff named KITCHEN: the overlay shows KITCHEN as its name; renamed: not remembered
    const first = { ...shown, names: [] as string[] };
    const named: RoomFix = { floor: 'ground', at, name: 'KITCHEN', slab: 'auto', ceiling: 'auto', of: first };
    expect(panelMemory(named, ground, shown, false)).toEqual({ ...shown, names: [] });
    expect(panelMemory({ ...named, name: 'LARDER' }, ground, shown, false)).toEqual(shown);   // another name: the room's
    // a closing drawn since (a change that can move the rooms waits, roomsMayMove): the memory the fix has, or none
    expect(panelMemory(named, ground, shown, true)).toBe(first);
    const older = { ...first, source: 'b'.repeat(40) };                               // made on another file
    expect(panelMemory({ ...named, of: older }, ground, shown, true)).toBe(older);
    // OR's delta check (D-2): this pin was panelMemory(null, ground, shown, true) -> null, `true` then meaning "the build is
    // stale". Any saved fix makes the build stale, a room named a moment ago too, so that rule took no memory for nearly
    // every room fix. Now the fourth argument is roomsMayMove's: stale with only a room fix saved since, the room's
    // memory; with a closing drawn since on the floor, none
    const oneNamed = setRoomFix(named)(REF);
    expect(roomsMayMove(oneNamed, 'ground', ground, true, groundFlags)).toBe(false);
    expect(panelMemory(null, ground, shown, roomsMayMove(oneNamed, 'ground', ground, true, groundFlags))).toBe(shown);
    const closing = addClosing(closeHereFix(slabGap)!)(oneNamed);
    expect(panelMemory(null, ground, shown, roomsMayMove(closing, 'ground', ground, true, groundFlags))).toBeNull();
    expect(panelMemory(null, ground, shown, false)).toBe(shown);
    expect(panelMemory(null, null, shown, false)).toBeNull();
  });
  it('"It is outdoors" remembers its area, but not while a change that can move the rooms waits', () => {
    const f: Flag = { id: 'slab-gap:ground:x', kind: 'slab-gap', floor: 'ground', severity: 'check', title: 'No floor beside the walls',
      detail: '', at: pointIn(garage.o), bbox: null, ref: {} };
    expect(outdoorsFix(f, ground)!.of).toMatchObject({ area: 20, names: [], source: SRC });
    expect(outdoorsFix(f, ground, true)!.of).toBeUndefined();
    // D-2: stale with a room fix saved since, still its memory; with a closing waiting on the floor, none
    const oneNamed = setRoomFix({ floor: 'ground', at, name: 'Larder', slab: 'auto', ceiling: 'auto' })(REF);
    expect(outdoorsFix(f, ground, roomsMayMove(oneNamed, 'ground', ground, true, groundFlags))!.of).toMatchObject({ area: 20 });
    const closing = addClosing(closeHereFix(slabGap)!)(oneNamed);
    expect(outdoorsFix(f, ground, roomsMayMove(closing, 'ground', ground, true, groundFlags))!.of).toBeUndefined();
  });
});

describe('a floor\'s key and its added openings (R2-2)', () => {
  const s: BuildSettings = { ...withAdded([door(2), door(5, null, 'upper')]) };
  it('a new key takes them along; Remove the floor takes them out; a key another floor has is refused (D-1)', () => {
    const ki = s.floors.findIndex(f => f.key === 'ground');
    const renamed = updateFloor(ki, { key: 'GF' })(s);
    expect(addedOpeningsOf(renamed).map(f => f.floor)).toEqual(['GF', 'upper']);
    expect(addedOpeningsOf(updateFloor(ki, { name: 'Ground' })(s)).map(f => f.floor)).toEqual(['ground', 'upper']);
    // the upper floor's key: refused, the settings as they were (R2-2 took it and left the doors where they were, so a
    // key put right afterwards left the floor's door on a key no floor had: the delta check's D-1)
    expect(updateFloor(ki, { key: 'upper' })(s)).toBe(s);
    const gone = removeFloor(ki)(s);
    expect(addedOpeningsOf(gone).map(f => f.floor)).toEqual(['upper']);
    const ui = s.floors.findIndex(f => f.key === 'upper');
    expect(removeFloor(ui)(withAdded([door(5, null, 'upper')])).fixes.addedOpenings).toBeUndefined();
  });
});

describe('opening fixes and cards (R2-4, R2-5, R2-6, R6-5)', () => {
  it('a detected opening with an opening fix is no added opening\'s build (R2-4)', () => {
    const f: AddedOpening = { floor: 'ground', a: [5.0, 3.0], b: [5.0, 3.9], kind: 'door', head: null, sill: null };
    const of: OverlayFloor = { ...ground, openings: [{ id: 'ground-004', kind: 'door', a: [5.05, 2.95], b: [5.05, 3.95], flagged: false, fixed: true }] };
    expect(addedOpeningOf(f, of)).toBeNull();
    const built: OverlayFloor = { ...ground, openings: [{ id: 'ground-A01', kind: 'door', a: [5.05, 2.95], b: [5.05, 3.95], flagged: false, fixed: true }] };
    expect(addedOpeningOf(f, built)?.id).toBe('ground-A01');
  });
  it('Keep it here on a fix with no memory left shows as kept (R2-5)', () => {
    const at: [number, number] = [20.5, 20.25];
    const s: BuildSettings = { ...REF, fixes: { ...REF.fixes, rooms: [{ floor: 'ground', at, name: null, slab: 'none', ceiling: 'auto' }] } };
    const f: Flag = { id: 'room-fix-moved:ground:x', kind: 'room-fix-moved', floor: 'ground', severity: 'check',
      title: 'A room fix lands in a different room', detail: '', at, bbox: null, ref: {} };
    expect(movedCardState(f, s, ground, true)).toMatchObject({ answer: 'kept', waiting: true });
  });
  it('Add a door here only for a span of 0.3 - 7.0 m (R2-6)', () => {
    const card = (b: [number, number]): Flag => ({ id: 'door-symbol:L1:aaaaaaaaaaaa', kind: 'door-symbol', floor: 'L1', severity: 'info',
      title: DOOR_SYMBOL_TITLE.swing, detail: '', at: [5.6, 3.6], bbox: [4.1, 2.1, 7.1, 5.1], ref: { keys: ['48'], a: [5, 3], b } });
    const base = { options: {}, floors: [], fixes: { setAside: [], openings: [], outlineEdges: [] } } as unknown as BuildSettings;
    expect(doorCardState(card([5, 3.29]), base, false).canAdd).toBe(false);
    expect(doorCardState(card([5, 3.9]), base, false).canAdd).toBe(true);
  });
  it('"finds no wall" only from the builder\'s flag for it (R6-5)', () => {
    const f = door(30);
    const s = withAdded([f]);
    const flag: Flag = { id: 'fix-unmatched:ground:x', kind: 'fix-unmatched', floor: 'ground', severity: 'check', title: ADDED_NO_WALL_TITLE,
      detail: '', at: [30.45, 30], bbox: [30, 30, 30.9, 30], ref: { fix: 0, a: f.a, b: f.b } };
    expect(isAddedOpeningUnmatched(flag, f)).toBe(true);
    expect(isAddedOpeningUnmatched({ ...flag, title: 'A closing line meets no wall' }, f)).toBe(false);
    // drawn a moment ago: the last build has no flag for it, and its save has not come back (not stale): no note
    expect(fixRows(s, 'ground', ground, false, []).find(r => r.kind === 'added')!.note).toBeUndefined();
    expect(fixRows(s, 'ground', ground, false, [flag]).find(r => r.kind === 'added')!.note).toBe(FINDS_NO_WALL);
    expect(fixRows(s, 'ground', ground, true, [flag]).find(r => r.kind === 'added')!.note).toBeUndefined();
  });
});

describe('words (R6-1, R6-2)', () => {
  it('a door is drawn along the wall; the card\'s Select names the door symbol', () => {
    expect(addedLengthError(0.22)).toBe('A door or window added by hand is 0.3 - 7.0 m wide: this line is 0.22 m. Draw it again along the wall, from one side of the doorway to the other.');
    expect(DRAW_OPENING_HINT).toContain('click the two sides of the doorway along the wall');
    const sym: Flag = { id: 'door-symbol:L1:aaaaaaaaaaaa', kind: 'door-symbol', floor: 'L1', severity: 'check', title: DOOR_SYMBOL_TITLE['folded leaves'],
      detail: '', at: [9.6, 2.8], bbox: [8.2, -0.1, 11.2, 4.3], ref: { keys: ['1', '2', '3', '4', '5', '6', '7', '8'], across: [] } };
    expect(selectText(sym)).toBe('Select the door symbol (8 items)');
    expect(selectText({ ...sym, at: null })).toBe('Select 8 items');                    // the floor note
    expect(selectText({ ...sym, kind: 'single-line', ref: { keys: ['1'] } })).toBe('Select the item');
  });
});

describe('the added-opening editor keeps its fix (R2-3)', () => {
  const PID = 'bank-sampeng';
  const REF_FILES = ['rooms-reference-ground.dxf', 'rooms-reference-upper.dxf'];
  it('another added opening removed: the editor still shows the one clicked; that one removed: the editor closes', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    let s = build.settings;
    for (const [x, head] of [[2, 2.0], [5, 2.1], [8, 2.2]] as const) s = setAddedOpening(door(x, head))(s);
    build.settings = s;
    build.revision++;
    expect(mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds/${build.id}/run`, body: '{}' })?.status).toBe(202);
    mock.uploads.finishRuns(PID, build.id);
    await openApp(`/projects/${PID}/builds/${build.id}?step=check`, { mock });
    await waitFor(() => q('[data-testid=build-page][data-step=check]') && q(sel(TID.checkRooms)));
    const head = () => (q('[data-testid=opening-editor][data-added] [data-testid=opening-head]') as HTMLInputElement | null)?.value;
    await act(async () => { lastCanvas().onOpening!('added:1'); });                    // B, head 2.1
    await waitFor(() => head() === '2.1');
    const rows = () => [...document.querySelectorAll<HTMLElement>(`${sel(TID.fixRow)}[data-kind=added]`)];
    await waitFor(() => rows().length === 3);
    await click(rows()[0]!.querySelector(sel(TID.fixRemove)));                         // A goes, from its row
    await waitForPut(mock, x => (x.fixes.addedOpenings ?? []).length === 2);
    await waitFor(() => rows().length === 2);
    expect(head()).toBe('2.1');                                                         // still B, not C
    await click(q(`[data-testid=opening-editor][data-added] [data-testid=${OPENING_REMOVE}]`));
    const put = await waitForPut(mock, x => (x.fixes.addedOpenings ?? []).length === 1);
    expect(put.settings.fixes.addedOpenings!.map(f => f.head)).toEqual([2.2]);          // C kept, B removed
    await waitFor(() => !q('[data-testid=opening-editor]'));
    // and with B open, B removed from its row: the editor closes
    await act(async () => { lastCanvas().onOpening!('added:0'); });
    await waitFor(() => head() === '2.2');
    await click(rows()[0]!.querySelector(sel(TID.fixRemove)));
    await waitForPut(mock, x => (x.fixes.addedOpenings ?? []).length === 0);
    await waitFor(() => !q('[data-testid=opening-editor]'));
  });

  it('Draw a line making a door says how to draw it', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openApp(`/projects/${PID}/builds/${build.id}?step=check`, { mock });
    await waitFor(() => q('[data-testid=build-page][data-step=check]') && q(sel(TID.checkRooms)));
    await choose(q(sel(TID.checkTool)), 'draw-line');
    await waitFor(() => text(q(sel(TID.drawLineHint))) === DRAW_LINE_HINT);
    await choose(q(`[data-testid=${LINE_MAKES}]`), 'door');
    await waitFor(() => text(q(sel(TID.drawLineHint))) === DRAW_OPENING_HINT);
  });
});

describe('after the delta check: a key another floor has (D-1)', () => {
  const s = withAdded([door(2), door(5, null, 'upper')]);
  const onFloors = (x: BuildSettings) => addedOpeningsOf(x).map(f => f.floor);
  /** The keys of the added openings that sit on a key no floor has. */
  const lost = (x: BuildSettings) => addedOpeningsOf(x).filter(f => !x.floors.some(g => g.key === f.floor)).map(f => f.floor);

  it('a key that clashes for a moment and is then put right: refused, then the floor\'s door goes with the right key', () => {
    // the delta reviewer's typo (floors.probe.ts: L10 -> L1 -> L11): the upper floor given the ground floor's key, then L2
    const typo = updateFloor(1, { key: 'ground' })(s);
    expect(typo).toBe(s);
    expect(keyUsedText(s, 1, 'ground')).toBe('ground is used by Floor 1 (Ground floor): this floor keeps the key upper');
    expect(keyUsedText(s, 1, 'L2')).toBeNull();
    expect(keyUsedText(s, 1, 'upper')).toBeNull();                                      // its own key
    const fixed = updateFloor(1, { key: 'L2' })(typo);
    expect(fixed.floors.map(f => f.key)).toEqual(['ground', 'L2']);
    expect(onFloors(fixed)).toEqual(['ground', 'L2']);
    expect(lost(fixed)).toEqual([]);
    expect(doorsIssues(fixed)).toEqual([]);
  });

  it('two keys swapped through a clash: refused; swapped by way of a free key, each floor keeps its own doors', () => {
    // the delta reviewer's swap (L1 <-> L10 through the clash) left each door on the other floor
    expect(updateFloor(0, { key: 'upper' })(s)).toBe(s);
    expect(updateFloor(1, { key: 'ground' })(s)).toBe(s);
    let t = updateFloor(0, { key: 'tmp' })(s);
    t = updateFloor(1, { key: 'ground' })(t);
    t = updateFloor(0, { key: 'upper' })(t);
    expect(t.floors.map(f => [f.name, f.key])).toEqual([['Ground floor', 'upper'], ['Upper floor', 'ground']]);
    // the door drawn on the ground floor (x 2) has that floor's new key, the upper floor's door (x 5) the other
    expect(addedOpeningsOf(t).map(f => [f.a[0], f.floor])).toEqual([[2, 'upper'], [5, 'ground']]);
    expect(lost(t)).toEqual([]);
  });

  it('two floors with one key already (settings of before): a new key for one leaves the doors on the key the other keeps', () => {
    const dup: BuildSettings = { ...withAdded([door(2)]), floors: REF.floors.map(f => ({ ...f, key: 'ground' })) };
    const r = updateFloor(1, { key: 'L2' })(dup);
    expect(r.floors.map(f => f.key)).toEqual(['ground', 'L2']);
    expect(onFloors(r)).toEqual(['ground']);
    expect(lost(r)).toEqual([]);
  });

  it('a door or window on a key no floor has is among the Floors step\'s issues, with a Remove that takes it out', () => {
    const x = withAdded([door(2), door(8, null, 'L10'), { ...door(11, null, 'L10'), kind: 'window' }]);
    const issues = doorsIssues(x);
    expect(issues.map(i => [i.path, i.message])).toEqual([
      ['fixes/addedOpenings/1/floor', 'a door added by hand at (8.00, 30.00) – (8.90, 30.00) is on L10, which no floor has: remove it, or give its floor the key L10 again'],
      ['fixes/addedOpenings/2/floor', 'a window added by hand at (11.00, 30.00) – (11.90, 30.00) is on L10, which no floor has: remove it, or give its floor the key L10 again'],
    ]);
    const after = issues[0]!.remove!(x);
    expect(addedOpeningsOf(after).map(f => [f.floor, f.a[0]])).toEqual([['ground', 2], ['L10', 11]]);
    expect(doorsIssues(issues[1]!.remove!(after))).toEqual([]);
    expect(doorsIssues(s).every(i => !i.remove)).toBe(true);
  });

  const PID = 'bank-sampeng';
  const REF_FILES = ['rooms-reference-ground.dxf', 'rooms-reference-upper.dxf'];
  it('on the Floors step: the Key field says which floor has the key; the door on no floor has its Remove, which lets the saves through', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    build.settings = { ...build.settings, fixes: { ...build.settings.fixes, addedOpenings: [door(2), door(8, null, 'L10')] } };
    build.revision++;
    await openApp(`/projects/${PID}/builds/${build.id}?step=floors`, { mock });
    const card = (i: number) => q(`[data-testid=floor-card][data-index="${i}"]`)!;
    const keyField = (i: number) => card(i).querySelector<HTMLInputElement>('[data-testid=floor-key]');
    await waitFor(() => qa('[data-testid=floor-card]').length === 2 && keyField(0) && !keyField(0)!.disabled);
    const lostRow = () => q('[data-testid=floor-issues] [data-path="fixes/addedOpenings/1/floor"]');
    await waitFor(() => lostRow()?.querySelector(`[data-testid=${ISSUE_REMOVE}]`));
    expect(text(lostRow())).toContain('a door added by hand at (8.00, 30.00) – (8.90, 30.00) is on L10, which no floor has');
    // the ground floor given the upper floor's key: refused, and the field says which floor has it; nothing is sent
    const puts = settingsPuts(mock).length;
    await enter(keyField(0), 'upper');
    const note = await waitFor(() => card(0).querySelector(`[data-testid=${KEY_USED}]`));
    expect(text(note)).toBe('upper is used by Floor 2 (Upper floor): this floor keeps the key ground');
    expect(keyField(0)!.getAttribute('aria-invalid')).toBe('true');
    expect(card(0).dataset.key).toBe('ground');
    expect(settingsPuts(mock).length).toBe(puts);
    // put right: the key and the floor's door go together; the API refuses the save while the door on L10 is there
    await enter(keyField(0), 'GF');
    await waitFor(() => card(0).dataset.key === 'GF' && !card(0).querySelector(`[data-testid=${KEY_USED}]`));
    await waitFor(() => q('[data-testid=settings-issues]'));
    // its Remove: the changes go again, and are taken
    await click(lostRow()!.querySelector(`[data-testid=${ISSUE_REMOVE}]`));
    const put = await waitForPut(mock, x => x.floors[0]!.key === 'GF' && (x.fixes.addedOpenings ?? []).length === 1);
    expect(put.settings.fixes.addedOpenings!.map(f => [f.floor, f.a[0]])).toEqual([['GF', 2]]);
    await waitFor(() => q('[data-testid=settings-status]')?.dataset.status === 'saved' && !lostRow());
    expect(mock.uploads.build(PID, build.id)!.settings.fixes.addedOpenings).toEqual([{ ...door(2), floor: 'GF' }]);
    expect(settingsPuts(mock).some(p => p.settings.floors.filter(f => f.key === 'upper').length > 1)).toBe(false);
  });
});

describe('after the delta check: a change that can move the floor\'s rooms (D-2)', () => {
  /** The mock's "rebuild" of the reference building with these settings: its ground floor. */
  const rebuilt = (x: BuildSettings): OverlayFloor => roomsOverlayFor(x, sha => REF.sources.findIndex(y => y.sha1 === sha)).floors[0]!;
  const aside = (key: string, source = SRC): SetAside =>
    ({ floor: 'ground', source, key, sig: 'a'.repeat(12), rsig: '', elementId: null, layer: 'A-WALL', note: '' });
  const withAside = (refs: SetAside[]): BuildSettings => ({ ...REF, fixes: { ...REF.fixes, setAside: refs } });
  const unmatched = (title: string, a: [number, number], b: [number, number]): Flag => ({
    id: `fix-unmatched:ground:${a.join(',')}`, kind: 'fix-unmatched', floor: 'ground', severity: 'check', title, detail: '',
    at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bbox: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])],
    ref: { fix: 0, a, b },
  });

  it('only while the build is stale; room and stair fixes, and another floor\'s changes, move none of this floor\'s rooms', () => {
    let x = setRoomFix({ floor: 'ground', at: pointIn(kitchen.o, kitchen.h), name: 'Larder', slab: 'none', ceiling: 'none' })(REF);
    x = setRoomFix({ floor: 'ground', at: pointIn(garage.o), name: null, slab: 'none', ceiling: 'auto' })(x);
    x = setStairFix({ floor: 'ground', at: pointIn(ground.stairs![1]!.outline), bottom: null, use: 'lines' })(x);
    expect(roomsMayMove(x, 'ground', ground, true, groundFlags)).toBe(false);
    const upper = addClosing({ floor: 'upper', a: [1, 1], b: [3, 1], use: 'line' })(x);
    expect(roomsMayMove(upper, 'ground', ground, true, groundFlags)).toBe(false);
    expect(roomsMayMove(upper, 'upper', OV.floors[1]!, true, OV.flags.filter(f => f.floor === 'upper'))).toBe(true);
    const line = addClosing(closeHereFix(slabGap)!)(x);
    expect(roomsMayMove(line, 'ground', ground, true, groundFlags)).toBe(true);
    expect(roomsMayMove(line, 'ground', ground, false, groundFlags)).toBe(false);       // not stale: nothing waits
    expect(roomsMayMove(x, 'ground', null, true, groundFlags)).toBe(true);              // no overlay: it cannot be told
  });

  it('closings: drawn or taken out since; shown by the last build; reported unmatched by it; a line it drew removed since', () => {
    const c = closeHereFix(slabGap)!;
    const line = addClosing(c)(REF);
    expect(roomsMayMove(line, 'ground', rebuilt(line), true, groundFlags)).toBe(false);
    expect(roomsMayMove(REF, 'ground', rebuilt(line), true, groundFlags)).toBe(true);   // the line it drew, removed since
    // a line the last build did not draw and reported (it stays in the settings and changes nothing)
    expect(roomsMayMove(line, 'ground', ground, true, [...groundFlags, unmatched('A closing line meets no wall', c.a, c.b)])).toBe(false);
    const notDoorway = addClosing(notDoorwayFix(OV.flags.find(f => f.kind === 'doorway')!)!)(REF);
    expect(roomsMayMove(notDoorway, 'ground', ground, true, groundFlags)).toBe(true);
    expect(roomsMayMove(notDoorway, 'ground', rebuilt(notDoorway), true, groundFlags)).toBe(false);
  });

  it('set-asides: set aside or put back since; set aside by the last build; made on another file; reported unmatched', () => {
    const one = withAside([aside('K1')]);
    expect(roomsMayMove(one, 'ground', ground, true, groundFlags)).toBe(true);
    const built: OverlayFloor = { ...ground, setAside: ['K1'] };
    expect(roomsMayMove(one, 'ground', built, true, groundFlags)).toBe(false);
    expect(roomsMayMove(REF, 'ground', built, true, groundFlags)).toBe(true);           // put back since
    // a block set aside whole holds the items inside it
    expect(roomsMayMove(withAside([aside('B1')]), 'ground', { ...ground, setAside: ['B1', 'B1/C2'] }, true, groundFlags)).toBe(false);
    // made on a file of before: the last build matched it by its shape under a key of this drawing it does not name
    const carried = withAside([aside('OLD1', 'c'.repeat(40))]);
    expect(roomsMayMove(carried, 'ground', { ...ground, setAside: ['NEW1'] }, true, groundFlags)).toBe(false);
    expect(roomsMayMove(carried, 'ground', { ...ground, setAside: ['NEW1', 'K2'] }, true, groundFlags)).toBe(true);   // one put back
    const nothing: Flag = { id: 'fix-unmatched:ground:k1', kind: 'fix-unmatched', floor: 'ground', severity: 'check',
      title: 'Set-aside K1 on A-WALL matches nothing', detail: '', at: null, bbox: null, ref: { fix: 0, keys: ['K1'] } };
    expect(roomsMayMove(one, 'ground', ground, true, [...groundFlags, nothing])).toBe(false);
  });

  it('outline edges: one accepted as a wall or glass while its suggestion is open in the last build', () => {
    const edge: [[number, number], [number, number]] = [[1, 1], [4, 1]];
    const open: Flag = { id: 'outline-wall:ground:e', kind: 'outline-wall', floor: 'ground', severity: 'check',
      title: 'Suggested wall along a room outline (3.00 m)', detail: '', at: [2.5, 1], bbox: [1, 1, 4, 1], ref: { edge } };
    const glass = setOutlineEdge({ floor: 'ground', a: edge[0], b: edge[1], as: 'glass' })(REF);
    expect(roomsMayMove(glass, 'ground', ground, true, [...groundFlags, open])).toBe(true);
    expect(roomsMayMove(glass, 'ground', ground, true, groundFlags)).toBe(false);       // built by the last build: no suggestion
    const refused = setOutlineEdge({ floor: 'ground', a: edge[0], b: edge[1], as: 'none' })(REF);
    expect(roomsMayMove(refused, 'ground', ground, true, [...groundFlags, open])).toBe(false);   // nothing is built
  });

  it('doors and windows added by hand: drawn since; cut by the last build; finding no wall; removed since', () => {
    const d = door(2);
    const one = withAdded([d]);
    expect(roomsMayMove(one, 'ground', ground, true, groundFlags)).toBe(true);
    const cut: OverlayFloor = { ...ground, openings: [...ground.openings, { id: 'ground-A01', kind: 'door', a: d.a, b: d.b, flagged: false, fixed: true }] };
    expect(roomsMayMove(one, 'ground', cut, true, groundFlags)).toBe(false);
    expect(roomsMayMove(withAdded([{ ...d, head: 2.4 }]), 'ground', cut, true, groundFlags)).toBe(false);   // a head: no room moves
    expect(roomsMayMove(REF, 'ground', cut, true, groundFlags)).toBe(true);             // removed since
    expect(roomsMayMove(one, 'ground', ground, true, [...groundFlags, unmatched(ADDED_NO_WALL_TITLE, d.a, d.b)])).toBe(false);
  });

  const PID = 'bank-sampeng';
  const REF_FILES = ['rooms-reference-ground.dxf', 'rooms-reference-upper.dxf'];
  it('on the Check step: two rooms named one after the other before a Rebuild both remember theirs; with a closing drawn since, a room fix remembers nothing', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openApp(`/projects/${PID}/builds/${build.id}?step=check`, { mock });
    await waitFor(() => q('[data-testid=build-page][data-step=check]') && q(sel(TID.checkRooms)));
    const saved = () => waitFor(() => q('[data-testid=settings-status]')?.dataset.status === 'saved');
    const panel = (id: string) => waitFor(() => { const p = q(sel(TID.roomPanel)); return p?.dataset.id === id ? p : null; });
    const rooms = () => mock.uploads.build(PID, build.id)!.settings.fixes.rooms ?? [];
    await choose(q(sel(TID.checkTool)), 'rooms');
    await waitFor(() => lastCanvas().tool === 'rooms');
    await act(async () => { lastCanvas().onSpace!('ground-R002'); });
    await enter((await panel('ground-R002')).querySelector(sel(TID.roomName)), 'Larder');
    await waitForPut(mock, x => (x.fixes.rooms ?? []).length === 1);
    await saved();
    await waitFor(() => q('[data-testid=check-stale]'));                                  // the build is stale now
    await act(async () => { lastCanvas().onSpace!('ground-R001'); });
    await enter((await panel('ground-R001')).querySelector(sel(TID.roomName)), 'Lounge');
    await waitForPut(mock, x => (x.fixes.rooms ?? []).length === 2);
    await saved();
    // "It is outdoors" on the garage, from the panel (an unfloored area: its m2, no names)
    await act(async () => { lastCanvas().onPoint!(pointIn(garage.o)); });
    await click((await panel('')).querySelector(sel(TID.roomOutdoors)));
    await waitForPut(mock, x => (x.fixes.rooms ?? []).length === 3);
    await saved();
    const groundSource = build.settings.floors[0]!.source;                             // the draft's ground file
    expect(rooms().map(r => [r.name, r.slab, r.of?.area, r.of?.names, r.of?.source === groundSource])).toEqual([
      ['Larder', 'auto', 19.7, ['KITCHEN'], true], ['Lounge', 'auto', 57.9, ['LIVING', 'DINING'], true], [null, 'none', 20, [], true],
    ]);
    const kitchenOf = rooms()[0]!.of;
    // a closing line drawn across the garage's mouth: the next build can move this floor's rooms and areas
    await choose(q(sel(TID.checkTool)), 'draw-line');
    await waitFor(() => lastCanvas().tool === 'draw-line');
    await act(async () => { lastCanvas().onLine!([8.9, 8.9], [11.8, 8.9]); });
    await waitForPut(mock, x => (x.fixes.closings ?? []).length === 1);
    await saved();
    await choose(q(sel(TID.checkTool)), 'rooms');
    await waitFor(() => lastCanvas().tool === 'rooms');
    // the garage's fix taken back and made again: no memory now
    await act(async () => { lastCanvas().onPoint!(pointIn(garage.o)); });
    await click((await panel('')).querySelector(sel(TID.roomOutdoors)));
    await waitForPut(mock, x => (x.fixes.rooms ?? []).length === 2 && (x.fixes.closings ?? []).length === 1);
    await saved();
    await click((await panel('')).querySelector(sel(TID.roomOutdoors)));
    await waitForPut(mock, x => (x.fixes.rooms ?? []).length === 3 && (x.fixes.closings ?? []).length === 1);
    await saved();
    expect(rooms()[2]).toEqual({ floor: 'ground', at: rooms()[2]!.at, name: null, slab: 'none', ceiling: 'auto' });
    // the kitchen renamed: its fix keeps the memory it has
    await act(async () => { lastCanvas().onSpace!('ground-R002'); });
    await enter((await panel('ground-R002')).querySelector(sel(TID.roomName)), 'Pantry');
    await waitForPut(mock, x => (x.fixes.rooms ?? []).some(r => r.name === 'Pantry'));
    await saved();
    expect(rooms()[0]).toMatchObject({ name: 'Pantry', of: kitchenOf });
  });

  it('on the Check step: a closing drawn a moment ago counts while its save is on its way (the build not stale yet)', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    // the save of the closing line alone is held until the room has been named
    let release: () => void = () => undefined;
    let holding = false;
    const held = new Promise<void>(r => { release = () => r(); });
    const intercept = async (method: string, path: string, body: string | null) => {
      if (method === 'PUT' && path.endsWith('/settings') && body) {
        const fx = (JSON.parse(body) as { settings: BuildSettings }).settings.fixes;
        if ((fx.closings ?? []).length === 1 && !(fx.rooms ?? []).length) { holding = true; await held; }
      }
      return undefined;
    };
    await openApp(`/projects/${PID}/builds/${build.id}?step=check`, { mock, fetch: { intercept } });
    await waitFor(() => q('[data-testid=build-page][data-step=check]') && q(sel(TID.checkRooms)));
    await choose(q(sel(TID.checkTool)), 'draw-line');
    await waitFor(() => lastCanvas().tool === 'draw-line');
    await act(async () => { lastCanvas().onLine!([8.9, 8.9], [11.8, 8.9]); });
    await waitFor(() => holding && q('[data-testid=settings-status]')?.dataset.status === 'saving');
    expect(q('[data-testid=check-stale]')).toBeNull();                                  // the API has not had it yet
    expect(settingsPuts(mock)).toHaveLength(0);
    await choose(q(sel(TID.checkTool)), 'rooms');
    await waitFor(() => lastCanvas().tool === 'rooms');
    await act(async () => { lastCanvas().onSpace!('ground-R002'); });
    const panel = await waitFor(() => { const p = q(sel(TID.roomPanel)); return p?.dataset.id === 'ground-R002' ? p : null; });
    await enter(panel.querySelector(sel(TID.roomName)), 'Larder');
    release();
    const put = await waitForPut(mock, x => (x.fixes.rooms ?? []).length === 1);
    expect(put.settings.fixes.closings).toHaveLength(1);
    expect(put.settings.fixes.rooms).toEqual([{ floor: 'ground', at: put.settings.fixes.rooms![0]!.at, name: 'Larder', slab: 'auto', ceiling: 'auto' }]);
  });
});
