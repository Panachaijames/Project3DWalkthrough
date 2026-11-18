// O3 (docs/doors/DESIGN.md DR-3.1.3 - 3.1.4, DRA-11): the rules line names the door finder of the last build (before any
// build, the settings'), says "The next build uses ..." when the settings ask for the other, and offers "Use door finder
// 2" only on a draft built the new way with the first finder (one saved change); the earlier way's button sets both
// pairs; the Floors step's fold has the second select "Doors and floors" with its line, and its first select sets the
// finder too. Over the mock API (test/mock-api), the canvas replaced by test/build/fake-plan.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FINDER_CHOICE, FINDER_LEAVES_OUT } from '@/build/FloorsStep';
import { finderLine, RULES_FINDER, RULES_USE_V2 } from '@/build/RulesLine';
import { FIRST_FINDER_LEAVES_OUT, RULES_NEW_TEXT } from '@/build/settingsEdit';
import { sel, TID } from '@/build/testids';
import { setUploadOptionsForTests } from '@/pages/UploadPage';
import { NEW_FINDER, NEW_RULES, OLD_FINDER, OLD_RULES, type BuildSettings } from '@/upload/contracts';
import { choose, click, text, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { closeAll, draftOf, fastClocks, openApp, q, settingsPuts, waitForPut } from '../build/app';
import { fakePlan } from '../build/fake-plan';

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
const finder = () => q(`[data-testid=${RULES_FINDER}]`);
const saved = () => waitFor(() => q('[data-testid=settings-status]')?.dataset.status === 'saved');
async function openStep(mock: MockApi, buildId: string, step: string) {
  const app = await openApp(`/projects/${PID}/builds/${buildId}?step=${step}`, { mock });
  await waitFor(() => q(`[data-testid=build-page][data-step=${step}]`) && finder());
  return app;
}
/** A reference-building draft built with these settings. */
function builtWith(mock: MockApi, change: (s: BuildSettings) => BuildSettings) {
  const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
  build.settings = change(build.settings);
  build.revision++;
  expect(mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds/${build.id}/run`, body: '{}' })?.status).toBe(202);
  mock.uploads.finishRuns(PID, build.id);
  return build;
}

describe('what the second sentence says (DR-3.1.4)', () => {
  const s = (openings: 'v1' | 'v2' | null | undefined) => ({ options: { openings } as BuildSettings['options'] });
  it('the last build\'s finder; before any build the settings\'; and the next one when the settings ask for the other', () => {
    expect(finderLine(s('v2'), 'v2')).toEqual({ shown: 'v2', next: null, text: 'Doors and windows: door finder 2.' });
    expect(finderLine(s(null), 'v1')).toEqual({ shown: 'v1', next: null, text: 'Doors and windows: the first door finder (28 Oct).' });
    expect(finderLine(s(undefined), null)).toMatchObject({ shown: 'v1', next: null });
    expect(finderLine(s('v2'), null)).toMatchObject({ shown: 'v2', next: null });
    expect(finderLine(s('v2'), 'v1')).toEqual({
      shown: 'v1', next: 'v2', text: 'Doors and windows: the first door finder (28 Oct). The next build uses door finder 2.',
    });
    expect(finderLine(s('v1'), 'v2').text).toBe('Doors and windows: door finder 2. The next build uses the first door finder (28 Oct).');
  });
});

describe('the rules line on the Build and Check steps (DRA-11)', () => {
  it('a new draft is built with door finder 2: the line says so, with no button; the rules line\'s own text is as it was', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    expect(build.settings.options).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    for (const step of ['build', 'check']) {
      await openStep(mock, build.id, step);
      expect(finder()!.dataset.finder).toBe('v2');
      expect(finder()!.dataset.next).toBeUndefined();
      expect(text(finder())).toBe('Doors and windows: door finder 2.');
      expect(q(`[data-testid=${RULES_USE_V2}]`)).toBeNull();
      expect(text(q(sel(TID.rulesLine)))).toBe(RULES_NEW_TEXT);
      await closeAll();
    }
  });

  it('a draft on the new rules with the first finder: "Use door finder 2" saves the finder alone; the line says the next build uses it; Rebuild', async () => {
    const mock = createMockApi();
    const build = builtWith(mock, s => ({ ...s, options: { ...s.options, openings: null } }));
    await openStep(mock, build.id, 'check');
    expect(finder()!.dataset.finder).toBe('v1');
    expect(text(finder())).toContain('Doors and windows: the first door finder (28 Oct).');
    const n0 = settingsPuts(mock).length;
    await click(q(`[data-testid=${RULES_USE_V2}]`));
    const put = await waitForPut(mock, s => s.options.openings === 'v2');
    expect(settingsPuts(mock).length).toBe(n0 + 1);
    expect(put.settings.options).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    await waitFor(() => finder()!.dataset.next === 'v2' && !q(`[data-testid=${RULES_USE_V2}]`));
    expect(text(finder())).toBe('Doors and windows: the first door finder (28 Oct). The next build uses door finder 2.');
    await saved();
    await click(q('[data-testid=rebuild]'));
    await waitFor(() => finder()!.dataset.finder === 'v2' && finder()!.dataset.next === undefined);
    expect(text(finder())).toBe('Doors and windows: door finder 2.');
  });

  it('a draft built the earlier way: the amber line keeps its button, which writes both pairs in one save; no "Use door finder 2"', async () => {
    const mock = createMockApi();
    const build = builtWith(mock, s => ({ ...s, options: { ...s.options, ...OLD_RULES, ...OLD_FINDER } }));
    await openStep(mock, build.id, 'build');
    expect(q(sel(TID.rulesLine))!.dataset.rules).toBe('earlier');
    expect(finder()!.dataset.finder).toBe('v1');
    expect(q(`[data-testid=${RULES_USE_V2}]`)).toBeNull();
    const n0 = settingsPuts(mock).length;
    await click(q(sel(TID.rulesUseNew)));
    const put = await waitForPut(mock, s => s.options.slabs === 'network');
    expect(put.settings.options).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    expect(settingsPuts(mock).length).toBe(n0 + 1);
    await waitFor(() => q(sel(TID.rulesLine))?.dataset.rules === 'new' && finder()!.dataset.next === 'v2');
  });

  it('before any build the line reads from the settings', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
    await openStep(mock, build.id, 'build');
    expect(q('[data-testid=build-result]')).toBeNull();
    expect(finder()!.dataset.finder).toBe('v2');
    expect(text(finder())).toBe('Doors and windows: door finder 2.');
  });
});

describe('the Floors step\'s fold "Earlier build rules" (DR-3.1.3 - 3.1.4)', () => {
  it('"Doors and floors": the first finder writes v1 and its line says what it leaves out; "the earlier way" writes both pairs', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
    await openStep(mock, build.id, 'floors');
    const select = () => q(`[data-testid=${FINDER_CHOICE}]`) as HTMLSelectElement;
    expect(select().value).toBe('v2');
    expect([...select().options].map(o => [o.value, o.text])).toEqual([['v2', 'door finder 2 (this round)'], ['v1', 'the first door finder (28 Oct)']]);
    expect(q(`[data-testid=${FINDER_LEAVES_OUT}]`)).toBeNull();
    await choose(select(), 'v1');
    const put = await waitForPut(mock, s => s.options.openings === 'v1');
    expect(put.settings.options).toMatchObject({ ...NEW_RULES, ...OLD_FINDER });               // a legal mix
    await waitFor(() => text(q(`[data-testid=${FINDER_LEAVES_OUT}]`)) === FIRST_FINDER_LEAVES_OUT);
    await waitFor(() => q(`[data-testid=${RULES_USE_V2}]`));
    await saved();
    await choose(select(), 'v2');
    await waitForPut(mock, s => s.options.openings === 'v2' && s.options.slabs === 'network');
    await waitFor(() => !q(`[data-testid=${FINDER_LEAVES_OUT}]`));
    await saved();
    const n0 = settingsPuts(mock).length;
    await choose(q(sel(TID.rulesChoice)), 'earlier');
    const back = await waitForPut(mock, s => s.options.slabs === 'closed-rooms');
    expect(back.settings.options).toMatchObject({ ...OLD_RULES, ...OLD_FINDER });
    expect(settingsPuts(mock).length).toBe(n0 + 1);
    await waitFor(() => select().value === 'v1' && q(`[data-testid=${FINDER_LEAVES_OUT}]`));
    await saved();
    const n1 = settingsPuts(mock).length;
    await choose(q(sel(TID.rulesChoice)), 'new');
    const again = await waitFor(() => settingsPuts(mock).slice(n1).find(p => p.settings.options.slabs === 'network'));
    expect(again.settings.options).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
  });
});
