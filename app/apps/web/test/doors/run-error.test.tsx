// O3 (docs/doors/DESIGN.md DR-3.1.5, DRA-12's web part): when door finder 2 fails on a floor (detect_failed, the wrapper's
// message naming it), the run's advice adds "or build with the first door finder" and the run panel offers "Build with
// the first door finder", which saves openings 'v1' (one saved change) and then builds again; a failure of the first
// finder keeps the advice of before and no button. On the Build and the Check steps, over the mock API.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RUN_FIRST_FINDER } from '@/build/RunPanel';
import { BUILD_FIRST_FINDER_TEXT } from '@/build/settingsEdit';
import { DETECT_FAILED_V2_ADVICE, errorAdvice, failedInFinder2 } from '@/build/steps';
import { setUploadOptionsForTests } from '@/pages/UploadPage';
import type { BuildSettings, RunInfo } from '@/upload/contracts';
import { click, text, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { closeAll, draftOf, fastClocks, openApp, q, settingsPuts } from '../build/app';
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
const V2_FAILED = 'door finder 2 failed on L1: ValueError: a layer declared as holding loose furniture is not a wall layer';
const run = (over: Partial<RunInfo>): RunInfo => ({
  id: '0002-build', kind: 'build', status: 'failed', step: 'detect:L1', progress: 0.4, steps: [], messages: [], queuedAt: '', startedAt: null,
  finishedAt: null, cancelRequested: false, only: null, error: { code: 'detect_failed', message: V2_FAILED, step: 'detect:L1' }, ...over,
});
const v = (openings: 'v1' | 'v2' | null) => ({ options: { openings } }) as unknown as BuildSettings;

describe('the advice (DR-3.1.5)', () => {
  it('detect_failed in door finder 2: "or build with the first door finder"; otherwise as before', () => {
    expect(errorAdvice('detect_failed', 'build', { finder2: true })).toBe(DETECT_FAILED_V2_ADVICE);
    expect(DETECT_FAILED_V2_ADVICE).toContain('or build with the first door finder');
    expect(errorAdvice('detect_failed')).toBe('Check the Layers step (a hatch or symbol layer set to walls can do this), then build again.');
    expect(errorAdvice('build_failed', 'build', { finder2: true })).toBe(errorAdvice('build_failed'));
  });

  it('a run failed in door finder 2: the wrapper names it, or the draft is built with it; a run of the first finder is not', () => {
    expect(failedInFinder2(run({}), v(null))).toBe(true);                                  // the message names it
    expect(failedInFinder2(run({ error: { code: 'detect_failed', message: 'L1: KeyError', step: null } }), v('v2'))).toBe(true);
    expect(failedInFinder2(run({ error: { code: 'detect_failed', message: 'L1: KeyError', step: null } }), v('v1'))).toBe(false);
    expect(failedInFinder2(run({ error: { code: 'build_failed', message: V2_FAILED, step: null } }), v('v2'))).toBe(false);
    expect(failedInFinder2(run({ status: 'done', error: null }), v('v2'))).toBe(false);
    expect(failedInFinder2(run({ kind: 'prepare' }), v('v2'))).toBe(false);
    expect(failedInFinder2(null, v('v2'))).toBe(false);
  });
});

async function failedDraft(mock: MockApi, message: string, change: (s: BuildSettings) => BuildSettings = s => s) {
  const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
  build.settings = change(build.settings);
  build.revision++;
  mock.uploads.config.failBuild = { code: 'detect_failed', message };
  expect(mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds/${build.id}/run`, body: '{}' })?.status).toBe(202);
  return build;
}

describe('"Build with the first door finder" (DRA-12)', () => {
  for (const step of ['build', 'check'] as const) {
    it(`on the ${step} step: the advice and the button; it saves openings v1, then builds again`, async () => {
      const mock = createMockApi();
      const build = await failedDraft(mock, V2_FAILED);
      if (step === 'check') {
        // the Check step needs a result: a first build that went through, then the failing one
        mock.uploads.config.failBuild = null;
        mock.uploads.finishRuns(PID, build.id);
        mock.uploads.config.failBuild = { code: 'detect_failed', message: V2_FAILED };
        expect(mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds/${build.id}/run`, body: '{}' })?.status).toBe(202);
      }
      await openApp(`/projects/${PID}/builds/${build.id}?step=${step}`, { mock });
      const panel = await waitFor(() => { const p = q('[data-testid=run-panel][data-status=failed]'); return p?.querySelector('[data-testid=run-error]') ? p : null; });
      expect(text(panel.querySelector('[data-testid=run-error-message]'))).toBe(V2_FAILED);
      expect(text(panel.querySelector('[data-testid=run-advice]'))).toBe(DETECT_FAILED_V2_ADVICE);
      const button = panel.querySelector<HTMLButtonElement>(`[data-testid=${RUN_FIRST_FINDER}]`)!;
      expect(text(button)).toBe(BUILD_FIRST_FINDER_TEXT);
      mock.uploads.config.failBuild = null;                                          // the first finder goes through
      const runs0 = mock.requests.filter(r => r.method === 'POST' && r.path.endsWith('/run')).length;
      await click(button);
      await waitFor(() => settingsPuts(mock).some(p => p.settings.options.openings === 'v1'));
      expect(settingsPuts(mock).filter(p => p.settings.options.openings === 'v1').length).toBe(1);
      // the run is asked for after the save
      await waitFor(() => mock.requests.filter(r => r.method === 'POST' && r.path.endsWith('/run')).length === runs0 + 1);
      const order = mock.requests.filter(r => (r.method === 'PUT' && r.path.endsWith('/settings')) || (r.method === 'POST' && r.path.endsWith('/run')));
      expect(order.at(-1)!.method).toBe('POST');
      expect(order.at(-2)!.method).toBe('PUT');
      await waitFor(() => mock.uploads.build(PID, build.id)!.results.at(-1)?.settings.options.openings === 'v1');
      await waitFor(() => !q(`[data-testid=${RUN_FIRST_FINDER}]`));
    });
  }

  it('the first finder failed: the advice of before, no button', async () => {
    const mock = createMockApi();
    const build = await failedDraft(mock, 'L1: the openings detector failed: KeyError', s => ({ ...s, options: { ...s.options, openings: 'v1' } }));
    await openApp(`/projects/${PID}/builds/${build.id}?step=build`, { mock });
    const panel = await waitFor(() => { const p = q('[data-testid=run-panel][data-status=failed]'); return p?.querySelector('[data-testid=run-advice]') ? p : null; });
    expect(text(panel.querySelector('[data-testid=run-advice]'))).toBe(errorAdvice('detect_failed'));
    expect(panel.querySelector(`[data-testid=${RUN_FIRST_FINDER}]`)).toBeNull();
  });
});
