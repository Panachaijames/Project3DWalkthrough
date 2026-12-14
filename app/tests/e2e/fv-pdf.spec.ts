// Step FV7 (docs/fv/FV-DESIGN.md FV-7 item 3, FV-8, FV-9, FV-10; docs/contract-issues/FV7.md): a layered PDF through the staff
// app's screens, in headless Edge: the Files step's page picker, a real build that finishes, and the saved version in the
// viewer. Raw [data-wt=...] / [data-testid=...] selectors (lib/target.ts is frozen). The reader, the page placement and the
// proposal are the builder's (services/builder/tests/test_fv_pdf.py) and the API's intake (test_fv_pdf_intake.py); these specs
// prove the screens, the real API, the worker and the viewer together.
//
// The real arm only (the real API and its worker on a freshly seeded temp store; skipped with the mock API). The synthetic
// PDF is made by tools/fv/make-test-pdf.py (the builder's own Python, tools/run-builder-py.mjs) into the run's temp folder:
// 2 pages 842 x 595 pt, 5 layers named as a CAD plot names them, the scale text 1:100 on both pages, a room name (LIVING) on
// page 1 only. Untimed: every wait is for the state the check wants (the readings and builds are polled as upload.spec.ts does).
//   * pages (FVA-20): the Files step of a PDF (no units select, the page picker, the proposal: page 1, the one that names a
//     room, at 1:100, unconfirmed), the choice confirmed, Layers, Floors and Build, a real build that finishes, its result
//     (the floors table, the counts, the 3D preview), saved as a version whose viewer shows the plan's floor.
//   * two pages (FVA-20): both pages ticked and read ("Read these pages": the file is read again), a floor added for the second
//     page, built: the result and the saved version have two floors.
// The projects are made here with ids e2e-pdf and e2e-pdf2, saved as versions (the viewer shows the floors) and deleted again at the
// end through the API (web.spec.ts reads every card of the project list); a run on a store that has them deletes them first.
//
// Runs (Git Bash, from app/; FV7's row: web 5797, API 8797, %TEMP%\wt-fv7). The real arm needs the offline template of the
// viewer as it is now, given to the API (nobody writes dist/ while the batch is open):
//   npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$TEMP/wt-fv7/offline-template"
//   WT_WEB_PORT=5797 WT_API_PORT=8797 WT_TMP="$TEMP/wt-fv7" WT_SKIP_STORE_CHECK=1 \
//   WALKTHROUGH_DATA_DIR="$TEMP/wt-fv7/data" WALKTHROUGH_CACHE_DIR="$TEMP/wt-fv7/cache" \
//   WALKTHROUGH_OFFLINE_TEMPLATE="$TEMP/wt-fv7/offline-template/viewer-template.html" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/fv-pdf.spec.ts
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { API_PORT, MOCK_API, useApi, viewerReady } from '../../apps/web/test/e2e/web-kit';
import { buildIdOf, getBuild, putBuildSettings, settingsSaved, waitForReading, waitForResult } from '../../apps/web/test/e2e/upload-kit';
import { APP, TARGET, TMP } from './lib/target';

/* eslint-disable @typescript-eslint/no-explicit-any */

const FIXT = path.join(TMP, 'fv-pdf-fixt');
const PDF = path.join(FIXT, 'fv-plan.pdf');

test.skip(TARGET === 'prototype', 'the upload screens are the staff app\'s (E2E_TARGET=app)');
test.skip(MOCK_API, 'the real API and its worker read the PDF (WT_SERVE with api)');
useApi();

/** Fails the test on any dialog (alert, confirm): drawing text must never run. */
function noDialogs(page: Page): string[] {
  const seen: string[] = [];
  page.on('dialog', d => { seen.push(d.message()); void d.dismiss(); });
  return seen;
}
async function goStep(page: Page, step: string) {
  await page.getByTestId(`step-${step}`).click();
  await expect(page.getByTestId('build-page')).toHaveAttribute('data-step', step);
}
async function newProject(page: Page, name: string, id: string) {
  await page.goto('/projects');
  await page.getByTestId('new-project').click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  await page.getByTestId('np-name').fill(name);
  await page.getByTestId('np-id').fill(id);
  await page.getByTestId('np-create').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${id}/builds/new$`));
  await expect(page.getByTestId('upload-page')).toBeVisible();
}
async function uploadPdf(page: Page) {
  await page.getByTestId('file-input').setInputFiles(PDF);
  await expect(page.locator('[data-testid=upload-row][data-state=done]')).toHaveCount(1, { timeout: 120_000 });
  await page.getByTestId('start-build').click();
  await expect(page).toHaveURL(/\/builds\/\d{8}T\d{6}-[0-9a-f]{6}\?step=files$/);
}

const IDS = ['e2e-pdf', 'e2e-pdf2'];
/** Deletes the projects of this spec when they exist (the API's own delete: 204, or 404 when there is none). */
async function dropProjects(playwright: PlaywrightWorkerArgs['playwright']) {
  const api = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${API_PORT}` });
  for (const id of IDS) {
    const r = await api.delete(`/api/projects/${id}`);
    expect([204, 404], `delete ${id}: ${await r.text()}`).toContain(r.status());
  }
  await api.dispose();
}

test.describe('a layered PDF through the screens', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test.beforeAll(async ({ playwright }) => {
    execFileSync(process.execPath, ['tools/run-builder-py.mjs', 'tools/fv/make-test-pdf.py', '--out', FIXT], {
      cwd: APP, stdio: 'pipe', env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    await dropProjects(playwright);                      // a run on a store that has them already
  });
  // the projects made here go again (web.spec.ts reads every card of the list; a store of one run is not shared)
  test.afterAll(async ({ playwright }) => { await dropProjects(playwright); });

  test('pages: the page picker proposes the page that names a room, the choice is confirmed, a real build finishes and the saved version shows its floor (FVA-20)', async ({ page, request }) => {
    test.setTimeout(15 * 60_000);
    const dialogs = noDialogs(page);
    const facts = JSON.parse(readFileSync(path.join(FIXT, 'pdf-facts.json'), 'utf8'));
    expect(facts.files[0].pageCount).toBe(2);
    const projectId = 'e2e-pdf';
    await newProject(page, 'E2E PDF plan', projectId);
    await uploadPdf(page);
    const buildId = await buildIdOf(page);

    // Files: the PDF's card has the page picker and no units select
    await waitForReading(request, projectId, buildId);
    const picker = page.getByTestId('pdf-pages');
    await expect(picker).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('units-select')).toHaveCount(0);
    await expect(page.getByTestId('source-name')).toHaveText('fv-plan.pdf');
    await expect(page.getByTestId('pdf-page')).toHaveCount(2);
    await expect(page.getByTestId('pdf-page-scale-text')).toHaveText(['1:100', '1:100']);
    await expect(page.locator('[data-testid=pdf-page][data-n="1"] [data-testid=pdf-page-title]')).not.toBeEmpty();
    // the proposal: page 1 (it names a room), 1:100, not yet confirmed
    await expect(page.getByTestId('pdf-proposed')).toBeVisible();
    await expect(page.getByTestId('pdf-ticked')).toHaveText('1 of 2 pages ticked');
    await expect(page.locator('[data-testid=pdf-page][data-n="1"] [data-testid=pdf-page-tick]')).toBeChecked();
    await expect(page.locator('[data-testid=pdf-page][data-n="2"] [data-testid=pdf-page-tick]')).not.toBeChecked();
    await expect(page.getByTestId('pdf-scale')).toHaveValue('100');
    await expect(page.getByTestId('pdf-confirm')).toHaveText('Confirm pages');
    await page.getByTestId('pdf-confirm').click();
    await expect(page.getByTestId('pdf-confirmed')).toHaveText('Confirmed: pages 1 at 1:100');
    await expect(page.getByTestId('pdf-proposed')).toHaveCount(0);
    await settingsSaved(page);
    const confirmed = (await getBuild(request, projectId, buildId)).settings!.sources[0]!;
    expect(confirmed).toMatchObject({ kind: 'pdf', units: 'mm', unitsConfirmed: true, pdf: { pages: [1], scale: 100 } });

    // Layers: the names carry the CAD layer and the line width; the wall's outline is a wall, its hatching is ignored
    await goStep(page, 'layers');
    await expect(page.locator('[data-testid=layer-row][data-layer="A-WALL · 0.7 pt"] [data-testid=role-select]')).toHaveValue('wall');
    await expect(page.locator('[data-testid=layer-row][data-layer="A-WALL · 0.2 pt"] [data-testid=role-select]')).toHaveValue('ignore');
    await expect(page.locator('[data-testid=layer-row][data-layer="A-AREA-IDEN"] [data-testid=role-select]')).toHaveValue('room-name');
    await goStep(page, 'floors');
    await settingsSaved(page);
    await goStep(page, 'build');
    const result = await run(page, request, projectId, buildId);
    expect(result.floors).toBe(1);

    // the result: a floor with parts, a room (LIVING), no furniture (a PDF has none); the 3D preview shows the floor
    await expect(page.locator('[data-testid=result-floors] [data-testid=result-floor]')).toHaveCount(1);
    await expect(page.getByTestId('result-counts')).toContainText('1 rooms');
    expect(Number(await page.locator('[data-testid=result-floor] [data-testid=result-parts]').textContent())).toBeGreaterThan(0);
    await page.getByTestId('open-preview').click();
    await expect(page.getByTestId('draft-preview')).toBeVisible();
    await viewerReady(page, 1);
    expect(await page.evaluate(() => window.__host!.floors.map(f => f.key))).toEqual(['L1']);
    await page.getByTestId('close-preview').click();
    await expect(page.getByTestId('draft-preview')).toHaveCount(0);

    // saved: a version whose viewer shows the floor
    await saveBuild(page, projectId);
    await viewerReady(page, 2);
    expect(await page.evaluate(() => window.__host!.floors.map(f => f.key))).toEqual(['L1']);
    expect(dialogs).toEqual([]);
  });

  test('two pages: both pages ticked and read again, a floor for the second page, a real build with two floors, saved (FVA-20)', async ({ page, request }) => {
    test.setTimeout(15 * 60_000);
    const dialogs = noDialogs(page);
    const facts = JSON.parse(readFileSync(path.join(FIXT, 'pdf-facts.json'), 'utf8')).files[0];
    const projectId = 'e2e-pdf2';
    await newProject(page, 'E2E PDF two pages', projectId);
    await uploadPdf(page);
    const buildId = await buildIdOf(page);
    await waitForReading(request, projectId, buildId);
    await expect(page.getByTestId('pdf-pages')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('pdf-ticked')).toHaveText('1 of 2 pages ticked');

    // tick page 2: nothing is saved by the tick, the button says what it does; the floors are not changed by it
    await page.locator('[data-testid=pdf-page][data-n="2"] [data-testid=pdf-page-tick]').check();
    await expect(page.getByTestId('pdf-ticked')).toHaveText('2 of 2 pages ticked');
    await expect(page.getByTestId('pdf-floors-note')).toBeVisible();
    await expect(page.getByTestId('pdf-confirm')).toHaveText('Read these pages');
    await page.getByTestId('pdf-confirm').click();
    await expect(page.getByTestId('pdf-confirmed')).toHaveText('Confirmed: pages 1, 2 at 1:100', { timeout: 60_000 });
    // the file is read again (a new prepare run), polled until it ends
    await expect.poll(async () => {
      const d = await getBuild(request, projectId, buildId);
      const run = d.run;
      if (!run || run.kind !== 'prepare') return 'waiting';
      if (run.status !== 'done') return run.status === 'queued' || run.status === 'running' ? 'waiting' : `${run.status}: ${run.error?.code ?? ''}`;
      return JSON.stringify(d.settings!.sources[0]!.pdf?.pages);
    }, { timeout: 5 * 60_000, intervals: [1_000] }).toBe('[1,2]');
    await expect(page.getByTestId('pdf-rereading')).toHaveCount(0);
    expect((await getBuild(request, projectId, buildId)).settings!.floors).toHaveLength(1);   // ticking a page adds no floor

    // a floor for each page (the proposal's own rule for two pages: the page's box on the sheet, page on page aligned)
    const [w, h] = facts.mediaBoxPt.slice(2) as [number, number];
    const mmPerPt = 25.4 / 72, k = mmPerPt * facts.scale.value / 1000, gap = 50 / mmPerPt;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const boxOf = (n: number): [number, number, number, number] => { const x0 = (n - 1) * (w + gap); return [r3(x0 * k), 0, r3((x0 + w) * k), r3(h * k)]; };
    const settings = (await getBuild(request, projectId, buildId)).settings!;
    const l1 = { ...settings.floors[0]!, area: { kind: 'box' as const, bbox: boxOf(1), pad: 0.5, match: 'all' as const } };
    const l2 = {
      ...l1, key: 'L2', name: 'Level 2', level: 3, area: { kind: 'box' as const, bbox: boxOf(2), pad: 0.5, match: 'all' as const },
      align: { method: 'points' as const, pairs: [[[boxOf(1)[0], 0], [boxOf(2)[0], 0]], [[boxOf(1)[2], 0], [boxOf(2)[2], 0]]] as [[[number, number], [number, number]], [[number, number], [number, number]]] },
    };
    await putBuildSettings(request, projectId, buildId, { ...settings, floors: [l1, l2] });
    await page.reload();
    await goStep(page, 'floors');
    await goStep(page, 'build');
    const result = await run(page, request, projectId, buildId);
    expect(result.floors).toBe(2);
    await expect(page.locator('[data-testid=result-floors] [data-testid=result-floor]')).toHaveCount(2);
    await expect(page.locator('[data-testid=result-floor] [data-testid=result-parts]')).toHaveText([/^[1-9]/, /^[1-9]/]);
    await saveBuild(page, projectId);
    await viewerReady(page, 2);
    expect(await page.evaluate(() => window.__host!.floors.map(f => f.key))).toEqual(['L1', 'L2']);
    expect(dialogs).toEqual([]);
  });
});

/** The Build step's Build: the checklist clear, the run polled to the end; the result's counts. */
async function run(page: Page, request: APIRequestContext, projectId: string, buildId: string) {
  await expect(page.getByTestId('checklist-clear')).toBeVisible();
  await page.getByTestId('run-build').click();
  const done = await waitForResult(page, request, projectId, buildId, null);
  await expect(page.getByTestId('build-result')).toHaveAttribute('data-run', done.result!.runId, { timeout: 30_000 });
  return done.result!.counts;
}

/** The Save step's Save: the version's page opens. */
async function saveBuild(page: Page, projectId: string) {
  await goStep(page, 'save');
  await expect(page.getByTestId('save-build')).toBeEnabled();
  await page.getByTestId('save-build').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/v/1$`), { timeout: 120_000 });
}
