// O3 (docs/doors/DESIGN.md DR-3.2.2 - 3.2.3, DR-3.5.5, DR-3.7.3; DRA-9, DRA-10, DRA-15's web parts): the round's flag cards.
// * The door-symbol card: the kind text, the builder's title and sentence as text (a hostile layer name stays text),
//   Show, Select, "Not a door: set it aside" (one SetAside per item, each with floorPast, in one saved change), "Set
//   aside the N lines across it" (only with lines across; one SetAside per line, no floorPast), "Add a door here" (a
//   swing with a decided span only), "waiting for Rebuild" once answered; the floor note has only Show and Select; a
//   click on the marker selects the symbol.
// * The moved room fix's card: "Move it to KITCHEN (19.7 m²)", "Keep it here", "Remove the fix", each finding its fix by
//   floor and point; off when there is none.
// * The loose-furniture card: Select takes the items read as furniture.
// Over the mock API's reference building (test/mock-api/rooms.ts: MOCK_DOOR, movedKitchenFix), the canvas replaced by
// test/build/fake-plan.tsx.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADD_DOOR_TEXT, FLAG_ADD_DOOR, FLAG_KEEP_HERE, FLAG_KIND_TEXT, FLAG_LINES_ACROSS, FLAG_MOVE_FIX, FLAG_NOT_DOOR, FLAG_REMOVE_FIX, FlagList,
  NOT_DOOR_TEXT, type FlagDoorsActions,
} from '@/build/FlagList';
import { DOOR_SYMBOL_TITLE, doorCardState, doorSymbolKind, movedCardState } from '@/build/roomsFixes';
import { sel, TID } from '@/build/testids';
import { setUploadOptionsForTests } from '@/pages/UploadPage';
import type { BuildSettings, Flag, OverlayFloor, RoomFix } from '@/upload/contracts';
import { click, render, text, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { doorKeys, MOCK_DOOR, movedKitchenFix } from '../mock-api/rooms';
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

const HOSTILE = '<img src=x onerror=alert(1)>';
const PID = 'bank-sampeng';
const REF_FILES = ['rooms-reference-ground.dxf', 'rooms-reference-upper.dxf'];

// ------------------------------------------------------------------------------------------------------- the cards
const card = (over: Partial<Flag> = {}): Flag => ({
  id: 'door-symbol:L1:aaaaaaaaaaaa', kind: 'door-symbol', floor: 'L1', severity: 'check', title: DOOR_SYMBOL_TITLE.swing,
  detail: `A swing of 0.90 m on layer ${HOSTILE}, with its leaf: the wall is drawn on across it.`, at: [5.6, 3.6], bbox: [4.1, 2.1, 7.1, 5.1],
  ref: { keys: ['48', '49'], a: [5, 3], b: [5, 3.9], across: ['44', '45'] }, ...over,
});
function doorActions(log: string[], state: Partial<ReturnType<typeof doorCardState>> = {}): FlagDoorsActions {
  return {
    doorOf: f => ({ ...doorCardState(f, null, false), canAdd: doorSymbolKind(f) === 'swing' && !!f.ref.a && !!f.ref.b && !!f.at, ...state }),
    onNotDoor: f => log.push(`not-door ${f.id}`), onLinesAcross: f => log.push(`across ${f.id}`), onAddDoor: f => log.push(`add ${f.id}`),
    movedOf: () => ({ fix: null, here: null, to: null, answer: null, waiting: false }),
    onKeepHere: f => log.push(`keep ${f.id}`), onMoveTo: f => log.push(`move ${f.id}`), onRemoveFix: f => log.push(`remove ${f.id}`),
  };
}
const buttons = (c: Element) => [...c.querySelectorAll('button')].map(b => b.dataset.testid ?? text(b));

describe('the door-symbol card (DR-3.2.2 - 3.2.3)', () => {
  it('a swing with a decided span and lines across: Show, Select, Not a door, the 2 lines across, Add a door here; text only', async () => {
    const log: string[] = [];
    const v = await render(<FlagList flags={[card()]} onShow={() => undefined} onSelectKeys={() => undefined} doors={doorActions(log)} />);
    const c = q('[data-testid=flag][data-kind=door-symbol]')!;
    expect(text(c)).toContain(FLAG_KIND_TEXT['door-symbol']);
    expect(text(c.querySelector('[data-testid=flag-title]'))).toBe('A door symbol got no opening');
    expect(c.querySelector('[data-testid=flag-detail]')!.textContent).toContain(HOSTILE);
    expect(document.querySelectorAll('img[src="x"], [onerror]').length).toBe(0);
    expect(buttons(c)).toEqual(['flag-show', 'flag-select', FLAG_NOT_DOOR, FLAG_LINES_ACROSS, FLAG_ADD_DOOR]);
    expect(text(c.querySelector(`[data-testid=${FLAG_NOT_DOOR}]`))).toBe(NOT_DOOR_TEXT);
    expect(text(c.querySelector(`[data-testid=${FLAG_LINES_ACROSS}]`))).toBe('Set aside the 2 lines across it');
    expect(text(c.querySelector(`[data-testid=${FLAG_ADD_DOOR}]`))).toBe(ADD_DOOR_TEXT);
    await click(c.querySelector(`[data-testid=${FLAG_NOT_DOOR}]`));
    await click(c.querySelector(`[data-testid=${FLAG_LINES_ACROSS}]`));
    await click(c.querySelector(`[data-testid=${FLAG_ADD_DOOR}]`));
    expect(log).toEqual(['not-door door-symbol:L1:aaaaaaaaaaaa', 'across door-symbol:L1:aaaaaaaaaaaa', 'add door-symbol:L1:aaaaaaaaaaaa']);
    await v.unmount();
  });

  it('no lines across: no such button; a swing with no decided span, a sliding leaf, folded leaves: no Add a door here', async () => {
    const flags = [
      card({ id: 'a', ref: { keys: ['1'], a: [0, 0], b: [0, 1], across: [] } }),
      card({ id: 'b', ref: { keys: ['2'] } }),
      card({ id: 'c', title: DOOR_SYMBOL_TITLE['sliding leaf'], ref: { keys: ['3'], a: [0, 0], b: [1, 0] } }),
      card({ id: 'd', title: DOOR_SYMBOL_TITLE['folded leaves'], ref: { keys: ['4'], a: [0, 0], b: [2, 0], across: ['9'] } }),
    ];
    const v = await render(<FlagList flags={flags} onShow={() => undefined} onSelectKeys={() => undefined} doors={doorActions([])} />);
    const of = (id: string) => buttons(q(`[data-testid=flag][data-id="${id}"]`)!);
    expect(of('a')).toEqual(['flag-show', 'flag-select', FLAG_NOT_DOOR, FLAG_ADD_DOOR]);
    expect(of('b')).toEqual(['flag-show', 'flag-select', FLAG_NOT_DOOR]);
    expect(of('c')).toEqual(['flag-show', 'flag-select', FLAG_NOT_DOOR]);
    expect(of('d')).toEqual(['flag-show', 'flag-select', FLAG_NOT_DOOR, FLAG_LINES_ACROSS]);
    expect(text(q(`[data-testid=flag][data-id="d"] [data-testid=${FLAG_LINES_ACROSS}]`))).toBe('Set aside the line across it');
    await v.unmount();
  });

  it('the floor note (no marker): only Show, which fits their box, and Select, which takes all their keys', async () => {
    const note = card({
      id: 'door-symbol:L1:note00000000', severity: 'info', title: '6 door symbols stand in no wall',
      detail: 'If they are doors, a wall layer may be set to other or ignore on the Layers step.', at: null, bbox: [0, 0, 20, 10],
      ref: { keys: ['1', '2', '3', '4', '5', '6'] },
    });
    const picked: string[][] = [];
    const v = await render(<FlagList flags={[note]} onShow={() => undefined} onSelectKeys={k => picked.push(k)} doors={doorActions([])} />);
    const c = q('[data-testid=flag]')!;
    expect(buttons(c)).toEqual(['flag-show', 'flag-select']);
    expect(text(c.querySelector('[data-testid=flag-select]'))).toBe('Select 6 items');
    await click(c.querySelector('[data-testid=flag-select]'));
    expect(picked).toEqual([['1', '2', '3', '4', '5', '6']]);
    await v.unmount();
  });

  it('answered: the button shows the answer and is off, and the card waits for the Rebuild while the build is stale', async () => {
    const v = await render(<FlagList flags={[card()]} doors={doorActions([], { notDoor: true, waiting: true })} />);
    const b = q(`[data-testid=${FLAG_NOT_DOOR}]`) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.className).toContain('bg-primary');
    expect(q(sel(TID.fixWaiting))).not.toBeNull();
    await v.unmount();
  });

  it('the state: Not a door by every key set aside; lines across by every line; Add a door by an added door over the span', () => {
    const f = card();
    const base = { options: {}, floors: [], fixes: { setAside: [], openings: [], outlineEdges: [] } } as unknown as BuildSettings;
    const aside = (keys: string[]) => ({ ...base, fixes: { ...base.fixes, setAside: keys.map(key => ({ floor: 'L1', source: 'a'.repeat(40), key, sig: 'a'.repeat(12), rsig: '', elementId: null, layer: 'A-DOOR', note: '' })) } });
    expect(doorCardState(f, aside(['48']), true)).toMatchObject({ notDoor: false, waiting: false, canAdd: true });
    expect(doorCardState(f, aside(['48', '49']), true)).toMatchObject({ notDoor: true, waiting: true });
    expect(doorCardState(f, aside(['44', '45']), false)).toMatchObject({ across: true, waiting: false });
    const added = { ...base, fixes: { ...base.fixes, addedOpenings: [{ floor: 'L1', a: [5.1, 2.9] as [number, number], b: [5.05, 4.1] as [number, number], kind: 'door' as const, head: null, sill: null }] } };
    expect(doorCardState(f, added, true)).toMatchObject({ added: true, waiting: true });
    expect(doorCardState({ ...f, at: null }, base, false).canAdd).toBe(false);          // the floor note
  });
});

// ------------------------------------------------------------------------------------- on the Check step (the mock)
async function openCheck(mock: MockApi, buildId: string) {
  const app = await openApp(`/projects/${PID}/builds/${buildId}?step=check`, { mock });
  await waitFor(() => q('[data-testid=build-page][data-step=check]') && q(sel(TID.checkRooms)));
  return app;
}
const saved = () => waitFor(() => q('[data-testid=settings-status]')?.dataset.status === 'saved');
const doorCard = () => q('[data-testid=flag][data-kind=door-symbol]');
const overlayIds = () => (lastCanvas().overlay?.openings ?? []).map(o => o.id);
/** A reference-building draft built with these settings (the mock's run from its settings, as the API's). */
function builtWith(mock: MockApi, change: (s: BuildSettings) => BuildSettings) {
  const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
  build.settings = change(build.settings);
  build.revision++;
  const res = mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds/${build.id}/run`, body: '{}' });
  expect(res?.status).toBe(202);
  mock.uploads.finishRuns(PID, build.id);
  return build;
}
async function rebuild() {
  await saved();
  await click(q('[data-testid=rebuild]'));
  await waitFor(() => !q('[data-testid=check-stale]') && q('[data-testid=rebuild]') && !(q('[data-testid=rebuild]') as HTMLButtonElement).disabled);
}

describe('the door-symbol card on the Check step (DRA-9, DRA-10)', () => {
  it('a new draft is built with door finder 2: the card with its keys, span and lines across; a click on its marker selects the symbol', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openCheck(mock, build.id);
    const c = await waitFor(() => doorCard());
    const keys = doorKeys();
    const flag = lastCanvas().flags!.find(f => f.kind === 'door-symbol')!;
    expect(flag.ref).toEqual({ keys: keys.symbol, a: MOCK_DOOR.hinge, b: MOCK_DOOR.closed, across: keys.across });
    expect(flag.severity).toBe('info');                                             // a swing with no leaf (DR-3.2.1)
    expect(text(c.querySelector('[data-testid=flag-detail]'))).toContain('no leaf is drawn with the arc');
    expect(buttons(c)).toEqual(['flag-show', 'flag-select', FLAG_NOT_DOOR, FLAG_LINES_ACROSS, FLAG_ADD_DOOR]);
    await act(async () => { lastCanvas().onFlag!(flag.id); });
    await waitFor(() => [...lastCanvas().selected].join('|') === keys.symbol.join('|'));
  });

  it('"Not a door": one saved change, a SetAside per item with floorPast; waiting; after Rebuild the card is gone, the openings the same', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openCheck(mock, build.id);
    const c = await waitFor(() => doorCard());
    const before = overlayIds();
    const n0 = settingsPuts(mock).length;
    await click(c.querySelector(`[data-testid=${FLAG_NOT_DOOR}]`));
    const put = await waitForPut(mock, s => s.fixes.setAside.length === doorKeys().symbol.length);
    expect(settingsPuts(mock).length).toBe(n0 + 1);
    expect(put.settings.fixes.setAside.map(r => [r.key, r.floor, r.floorPast, r.layer])).toEqual(doorKeys().symbol.map(k => [k, 'ground', true, 'A-DOOR']));
    expect(put.settings.fixes.setAside.every(r => /^[0-9a-f]{12}$/.test(r.sig))).toBe(true);
    await waitFor(() => c.querySelector(sel(TID.fixWaiting)) && (c.querySelector(`[data-testid=${FLAG_NOT_DOOR}]`) as HTMLButtonElement).disabled);
    await rebuild();
    await waitFor(() => overlayIds().length > 0 && !doorCard());
    expect(overlayIds()).toEqual(before);
  });

  it('"Set aside the 2 lines across it": one change, a SetAside per line (no floorPast); after Rebuild the door is found', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openCheck(mock, build.id);
    const c = await waitFor(() => doorCard());
    await click(c.querySelector(`[data-testid=${FLAG_LINES_ACROSS}]`));
    const put = await waitForPut(mock, s => s.fixes.setAside.length === 2);
    expect(put.settings.fixes.setAside.map(r => [r.key, r.layer, 'floorPast' in r])).toEqual(doorKeys().across.map(k => [k, 'A-WALL', false]));
    await waitFor(() => c.querySelector(sel(TID.fixWaiting)));
    await rebuild();
    await waitFor(() => overlayIds().includes('ground-003'));
    expect(doorCard()).toBeNull();
  });

  it('"Add a door here": the door added on the span; its row waits in "Fixes on this floor"; after Rebuild it is built as <floor>-A01', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openCheck(mock, build.id);
    const c = await waitFor(() => doorCard());
    await click(c.querySelector(`[data-testid=${FLAG_ADD_DOOR}]`));
    const put = await waitForPut(mock, s => (s.fixes.addedOpenings ?? []).length === 1);
    expect(put.settings.fixes.addedOpenings).toEqual([{ floor: 'ground', a: MOCK_DOOR.hinge, b: MOCK_DOOR.closed, kind: 'door', head: null, sill: null }]);
    const row = await waitFor(() => q(`${sel(TID.fixRow)}[data-kind=added]`));
    await waitFor(() => row.dataset.waiting === '');
    expect(text(row)).toContain('Door added by hand (9.50, 4.50) – (10.40, 4.50)');
    await rebuild();
    await waitFor(() => overlayIds().includes('ground-A01'));
    expect(doorCard()).toBeNull();
    await waitFor(() => q(`${sel(TID.fixRow)}[data-kind=added]`)?.dataset.waiting === undefined);
  });
});

describe('the moved room fix\'s card on the Check step (DR-3.5.5)', () => {
  const movedCard = () => q('[data-testid=flag][data-kind=room-fix-moved]');

  it('Move it to KITCHEN (19.7 m²): the fix goes to the point in the kitchen with the kitchen\'s memory; then the buttons are off', async () => {
    const mock = createMockApi();
    const build = builtWith(mock, s => ({ ...s, fixes: { ...s.fixes, rooms: [movedKitchenFix()] } }));
    await openCheck(mock, build.id);
    const c = await waitFor(() => movedCard());
    expect(text(c.querySelector('[data-testid=flag-title]'))).toBe('A room fix lands in a different room');
    expect(buttons(c)).toEqual(['flag-show', FLAG_MOVE_FIX, FLAG_KEEP_HERE, FLAG_REMOVE_FIX]);
    expect(text(c.querySelector(`[data-testid=${FLAG_MOVE_FIX}]`))).toBe('Move it to KITCHEN (19.7 m²)');
    const flag = lastCanvas().flags!.find(f => f.kind === 'room-fix-moved')!;
    await click(c.querySelector(`[data-testid=${FLAG_MOVE_FIX}]`));
    const put = await waitForPut(mock, s => (s.fixes.rooms ?? [])[0]?.of?.names?.[0] === 'KITCHEN' && s.fixes.rooms![0]!.of!.source === s.floors[0]!.source);
    const fix = put.settings.fixes.rooms![0]!;
    expect(fix.at).toEqual(flag.ref.a!.map(v => Math.round(v * 1000) / 1000));
    expect(fix.of).toMatchObject({ area: 19.7, names: ['KITCHEN'] });
    await waitFor(() => c.querySelector(sel(TID.fixWaiting)) && (c.querySelector(`[data-testid=${FLAG_KEEP_HERE}]`) as HTMLButtonElement).disabled);
    expect((c.querySelector(`[data-testid=${FLAG_REMOVE_FIX}]`) as HTMLButtonElement).disabled).toBe(true);
    await rebuild();
    await waitFor(() => overlayIds().length > 0 && q('[data-testid=flag]') && !movedCard());
  });

  it('Keep it here rewrites the memory from where it lands, with this build\'s source; Remove the fix takes it out', async () => {
    const mock = createMockApi();
    const other: RoomFix = { floor: 'ground', at: [9, 7], name: null, slab: 'none', ceiling: 'auto' };
    const build = builtWith(mock, s => ({ ...s, fixes: { ...s.fixes, rooms: [other, movedKitchenFix()] } }));
    await openCheck(mock, build.id);
    let c = await waitFor(() => movedCard());
    // another fix removed first ("Fixes on this floor"): the card's buttons still find theirs by its point
    const otherRow = await waitFor(() => qa(`${sel(TID.fixRow)}[data-kind=room]`).find(r => text(r).includes('(9.00, 7.00)')) ?? null);
    await click(otherRow.querySelector(sel(TID.fixRemove)));
    await waitForPut(mock, s => (s.fixes.rooms ?? []).length === 1);
    await saved();
    c = movedCard()!;
    await click(c.querySelector(`[data-testid=${FLAG_KEEP_HERE}]`));
    const put = await waitForPut(mock, s => (s.fixes.rooms ?? [])[0]?.of?.source === s.floors[0]!.source);
    expect(put.settings.fixes.rooms).toEqual([{ ...movedKitchenFix(), of: expect.objectContaining({ area: 57.9, names: ['LIVING', 'DINING'] }) }]);
    await waitFor(() => (movedCard()?.querySelector(`[data-testid=${FLAG_KEEP_HERE}]`) as HTMLButtonElement | null)?.disabled);
    await saved();
    await click(movedCard()!.querySelector(`[data-testid=${FLAG_REMOVE_FIX}]`));
    await waitForPut(mock, s => (s.fixes.rooms ?? []).length === 0);
    await waitFor(() => (movedCard()?.querySelector(`[data-testid=${FLAG_REMOVE_FIX}]`) as HTMLButtonElement | null)?.disabled);
  });

  it('the card\'s state reads the settings on screen: no fix at its point, every button is off', () => {
    const s = { options: {}, floors: [{ key: 'ground', source: 'b'.repeat(40) }], fixes: { setAside: [], openings: [], outlineEdges: [], rooms: [] } } as unknown as BuildSettings;
    const f: Flag = { id: 'room-fix-moved:ground:x', kind: 'room-fix-moved', floor: 'ground', severity: 'check', title: '', detail: '', at: [1, 1], bbox: null, ref: { fix: 0 } };
    expect(movedCardState(f, s, null as unknown as OverlayFloor, false)).toMatchObject({ fix: null, to: null });
  });
});

describe('the loose-furniture card (DR-3.7.3)', () => {
  it('a draft that declares A-WALL as also holding loose furniture: one info card listing the armchair; Select takes it', async () => {
    const mock = createMockApi();
    const build = builtWith(mock, s => ({ ...s, wallsWithFurniture: ['A-WALL'] }));
    await openCheck(mock, build.id);
    const c = await waitFor(() => q('[data-testid=flag][data-kind=loose-furniture]'));
    expect(c.dataset.severity).toBe('info');
    expect(text(c)).toContain(FLAG_KIND_TEXT['loose-furniture']);
    expect(text(c.querySelector('[data-testid=flag-title]'))).toBe('Door finder 2 read 1 item of layer A-WALL as loose furniture, not walls');
    await click(c.querySelector('[data-testid=flag-select]'));
    await waitFor(() => [...lastCanvas().selected].join('|') === doorKeys().armchair);
    expect(qa('[data-testid=flag][data-kind=loose-furniture]').length).toBe(1);
  });
});
