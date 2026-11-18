// O3 (docs/doors/DESIGN.md DR-3.2.5 - 3.2.6, DRA-20 and DRA-21's web parts) on the Check step, over the mock API:
// * Draw a line gains "The line makes: a closing line / a door / a window" (with that tool only); two clicks making a door
//   write an added opening (a line outside 0.3 - 7.0 m writes nothing and says why); before the Rebuild it waits in
//   "Fixes on this floor" and is a dashed mark on the plan; a click on the mark opens the opening editor on the fix itself
//   (kind door or window, head, sill, Remove); after the Rebuild a click on the opening the build made of it (<floor>-A01)
//   opens the same editor; a closing line is drawn as before.
// * An opening fix the builder says matches no opening is listed with "matches no opening" and Remove.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LINE_MAKES, LINE_MAKES_ERROR, PICK_HINT, PICK_HINT_ID } from '@/build/CheckStep';
import { OPENING_REMOVE } from '@/build/OpeningEditor';
import { FIX_NOTE } from '@/build/RoomsPanels';
import { sel, TID } from '@/build/testids';
import { marksOf } from '@/plan/marks';
import { setUploadOptionsForTests } from '@/pages/UploadPage';
import type { BuildSettings, Flag, OpeningFix } from '@/upload/contracts';
import { choose, click, enter, text, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { closeAll, draftOf, fastClocks, openApp, q, settingsPuts, waitForPut } from '../build/app';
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

const PID = 'bank-sampeng';
const REF_FILES = ['rooms-reference-ground.dxf', 'rooms-reference-upper.dxf'];
const saved = () => waitFor(() => q('[data-testid=settings-status]')?.dataset.status === 'saved');
async function openCheck(mock: MockApi, buildId: string) {
  const app = await openApp(`/projects/${PID}/builds/${buildId}?step=check`, { mock });
  await waitFor(() => q('[data-testid=build-page][data-step=check]') && q(sel(TID.checkRooms)));
  return app;
}
function builtWith(mock: MockApi, change: (s: BuildSettings) => BuildSettings) {
  const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
  build.settings = change(build.settings);
  build.revision++;
  expect(mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds/${build.id}/run`, body: '{}' })?.status).toBe(202);
  mock.uploads.finishRuns(PID, build.id);
  return build;
}

describe('adding a door by hand (DR-3.2.6)', () => {
  it('Draw a line makes a door: the select with the tool only; too short, nothing; the row waits; the mark; its editor; Rebuild; the built one\'s editor', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openCheck(mock, build.id);
    expect(text(q(`[data-testid=${PICK_HINT_ID}]`))).toBe(PICK_HINT);
    expect(q(`[data-testid=${LINE_MAKES}]`)).toBeNull();
    await choose(q(sel(TID.checkTool)), 'draw-line');
    await waitFor(() => lastCanvas().tool === 'draw-line' && q(`[data-testid=${LINE_MAKES}]`));
    expect(q(`[data-testid=${PICK_HINT_ID}]`)).toBeNull();
    const makes = q(`[data-testid=${LINE_MAKES}]`) as HTMLSelectElement;
    expect([...makes.options].map(o => [o.value, o.text])).toEqual([['closing', 'a closing line'], ['door', 'a door'], ['window', 'a window']]);
    await choose(makes, 'door');
    // a line of 0.2 m: no door, and why
    const n0 = settingsPuts(mock).length;
    await act(async () => { lastCanvas().onLine!([8.0, 4.5], [8.2, 4.5]); });
    await waitFor(() => q(`[data-testid=${LINE_MAKES_ERROR}]`));
    expect(text(q(`[data-testid=${LINE_MAKES_ERROR}]`))).toContain('0.3 - 7.0 m wide: this line is 0.20 m');
    // the door across the kitchen - garage wall
    await act(async () => { lastCanvas().onLine!([8.0, 4.42], [8.9, 4.42]); });
    const put = await waitForPut(mock, s => (s.fixes.addedOpenings ?? []).length === 1);
    expect(settingsPuts(mock).length).toBe(n0 + 1);
    expect(put.settings.fixes.addedOpenings).toEqual([{ floor: 'ground', a: [8, 4.42], b: [8.9, 4.42], kind: 'door', head: null, sill: null }]);
    expect(q(`[data-testid=${LINE_MAKES_ERROR}]`)).toBeNull();
    const row = await waitFor(() => q(`${sel(TID.fixRow)}[data-kind=added]`));
    await waitFor(() => row.dataset.waiting === '');
    await waitFor(() => marksOf(lastCanvas().overlay)?.added?.length === 1);
    expect(marksOf(lastCanvas().overlay)!.added).toEqual([{ a: [8, 4.42], b: [8.9, 4.42], kind: 'door', index: 0 }]);
    // a click on the mark: the editor on the fix itself (door / window, head, sill, Remove)
    await act(async () => { lastCanvas().onOpening!('added:0'); });
    const ed = await waitFor(() => q('[data-testid=opening-editor][data-added]'));
    expect(ed.dataset.opening).toBe('added:0');
    expect([...(ed.querySelector('[data-testid=opening-kind]') as HTMLSelectElement).options].map(o => o.value)).toEqual(['door', 'window']);
    await choose(ed.querySelector('[data-testid=opening-kind]'), 'window');
    await enter(ed.querySelector('[data-testid=opening-head]'), '2.1');
    await enter(ed.querySelector('[data-testid=opening-sill]'), '0.9');
    await saved();
    await click(ed.querySelector('[data-testid=opening-apply]'));
    await waitForPut(mock, s => s.fixes.addedOpenings?.[0]?.kind === 'window');
    expect(settingsPuts(mock).at(-1)!.settings.fixes.addedOpenings).toEqual([{ floor: 'ground', a: [8, 4.42], b: [8.9, 4.42], kind: 'window', head: 2.1, sill: 0.9 }]);
    await saved();
    // Rebuild: the mock cuts it where the wall stands (<floor>-A01, fixed); a click on it opens the same editor
    await click(q('[data-testid=rebuild]'));
    await waitFor(() => (lastCanvas().overlay?.openings ?? []).some(o => o.id === 'ground-A01'));
    await waitFor(() => q(`${sel(TID.fixRow)}[data-kind=added]`)?.dataset.waiting === undefined);
    expect(marksOf(lastCanvas().overlay)?.added ?? []).toEqual([]);
    await act(async () => { lastCanvas().onOpening!('ground-A01'); });
    const ed2 = await waitFor(() => q('[data-testid=opening-editor][data-added]'));
    expect(ed2.dataset.opening).toBe('ground-A01');
    expect((ed2.querySelector('[data-testid=opening-kind]') as HTMLSelectElement).value).toBe('window');
    await click(ed2.querySelector(`[data-testid=${OPENING_REMOVE}]`));
    await waitForPut(mock, s => (s.fixes.addedOpenings ?? []).length === 0);
    await waitFor(() => !q('[data-testid=opening-editor]'));
    // an opening the detector found keeps its own editor
    await act(async () => { lastCanvas().onOpening!('ground-001'); });
    const ed3 = await waitFor(() => q('[data-testid=opening-editor]'));
    expect(ed3.dataset.added).toBeUndefined();
  });

  it('a closing line is drawn as before; a door off any wall is not built and its row says "finds no wall"', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    await openCheck(mock, build.id);
    await choose(q(sel(TID.checkTool)), 'draw-line');
    await waitFor(() => lastCanvas().tool === 'draw-line');
    await act(async () => { lastCanvas().onLine!([8.9, 8.9], [11.8, 8.9]); });
    await waitForPut(mock, s => (s.fixes.closings ?? []).length === 1 && !(s.fixes.addedOpenings ?? []).length);
    await saved();
    await choose(q(`[data-testid=${LINE_MAKES}]`), 'window');
    await act(async () => { lastCanvas().onLine!([30, 30], [31, 30]); });
    await waitForPut(mock, s => (s.fixes.addedOpenings ?? []).length === 1);
    await saved();
    await click(q('[data-testid=rebuild]'));
    const row = await waitFor(() => { const r = q(`${sel(TID.fixRow)}[data-kind=added]`); return r?.querySelector(`[data-testid=${FIX_NOTE}]`) ? r : null; });
    expect(text(row.querySelector(`[data-testid=${FIX_NOTE}]`))).toBe('finds no wall');
    expect(lastCanvas().flags!.some(f => f.kind === 'fix-unmatched' && f.title === 'An added opening finds no wall')).toBe(true);
    expect(marksOf(lastCanvas().overlay)!.added!.length).toBe(1);                   // still on the plan, to open and remove
    await click(row.querySelector(sel(TID.fixRemove)));
    await waitForPut(mock, s => (s.fixes.addedOpenings ?? []).length === 0);
  });
});

describe('an opening fix that matches no opening (DR-3.2.5, DRA-20)', () => {
  it('its row says so (the builder\'s flag) and Remove drops the fix; after the Rebuild neither the row nor the flag is left', async () => {
    const mock = createMockApi();
    const lost: OpeningFix = { floor: 'ground', a: [9.462, 0.959], b: [9.462, 3.184], kind: 'none', head: null, sill: null };
    const flag: Flag = {
      id: 'fix-unmatched:ground:aaaaaaaaaaaa', kind: 'fix-unmatched', floor: 'ground', severity: 'check', title: 'An opening fix matches no opening',
      detail: 'An opening changed in an earlier build is not found here (no detected opening within 0.15 m of both ends): it is kept in the settings until you drop it.',
      at: [9.462, 2.072], bbox: [9.462, 0.959, 9.462, 3.184], ref: { fix: 0 },
    };
    mock.uploads.config.extraFlags = [flag];
    const build = builtWith(mock, s => ({ ...s, fixes: { ...s.fixes, openings: [lost] } }));
    await openCheck(mock, build.id);
    const row = await waitFor(() => q(`${sel(TID.fixRow)}[data-kind=opening]`));
    expect(text(row)).toContain('Not an opening at (9.46, 2.07)');
    expect(text(row.querySelector(`[data-testid=${FIX_NOTE}]`))).toBe('matches no opening');
    await click(row.querySelector(sel(TID.fixRemove)));
    await waitForPut(mock, s => s.fixes.openings.length === 0);
    mock.uploads.config.extraFlags = [];                                            // the builder raises it no more
    await saved();
    await click(q('[data-testid=rebuild]'));
    await waitFor(() => (lastCanvas().overlay?.openings.length ?? 0) > 0 && !q(`${sel(TID.fixRow)}[data-kind=opening]`)
      && !q('[data-testid=flag][data-kind=fix-unmatched]'));
  });
});
