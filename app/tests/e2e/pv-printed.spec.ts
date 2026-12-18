// Step PV (a PDF printed from CAD without layers; PV-A the reader, PV-B the Build step's no-walls line, PV-C the Files and
// Layers steps' wording; PV-D this spec): the owner's one-page PDF `Pres 33 Model (1).pdf` through the staff app's screens,
// in headless Edge. The page has no layers (it was printed to PDF), so the builder reads it by its drawing: its walls, floor,
// furniture and lettering come on four layers proposed by name (PRINTED-WALL wall, PRINTED-FLOOR room-outline, PRINTED-FURNITURE
// furniture, PRINTED-LETTERING ignore); its other lines stay on `PDF * <w> pt` layers (other). The first reading guesses the
// scale (1:200). Raw [data-wt=...] / [data-testid=...] selectors (lib/target.ts is frozen). The reader is the builder's
// (services/builder/tests/test_pv_printed.py); this spec proves the screens, the real API and the worker together.
//
// The real arm only (the real API and its worker on a freshly seeded temp store; skipped with the mock API). Untimed: every
// wait is for the state the check wants (the reading and the build are polled as pi-picture.spec.ts does).
//   * the owner's file (skipped when absent): WT_PV_OWNER = a FOLDER holding `Pres 33 Model (1).pdf`, else
//     PROJECT/.claude/scratch/pv/owner/. Files step: one page, ticked, proposed scale 200, no picture words, the notes say it was
//     "printed to PDF" and read by its drawing and that the scale is a guess; confirmed as proposed. Layers step: the four
//     PRINTED layers with their roles, no "close to walls" chip on the lettering, any `PDF` pen-width layer `other`. Build step:
//     no `no-walls` line, the checklist clear, a build that ends done; its counts (loose bounds: at least 10 wall parts and at
//     least 20 furniture boxes, a floor). Check step: the plan canvas and the rooms the build closed. No version is saved.
// The project is made here with the id e2e-pv-owner and deleted again at the end through the API (web.spec.ts reads every card
// of the project list); a run on a store that has it deletes it first.
//
// Runs (Git Bash, from app/; step PV-D's row: the config's own ports 5711 / 8711, %TEMP%\wt-pvd). The real arm needs the offline
// template of the viewer as it is now, given to the API (nobody writes dist/ while the batch is open):
//   export WT_TMP="$TEMP/wt-pvd" ; mkdir -p "$WT_TMP"
//   npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$WT_TMP/offline-template"
//   WT_SKIP_STORE_CHECK=1 WALKTHROUGH_DATA_DIR="$WT_TMP/data" WALKTHROUGH_CACHE_DIR="$WT_TMP/cache" \
//   WALKTHROUGH_OFFLINE_TEMPLATE="$WT_TMP/offline-template/viewer-template.html" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/pv-printed.spec.ts
import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { API_PORT, MOCK_API, useApi } from '../../apps/web/test/e2e/web-kit';
import { buildIdOf, getBuild, settingsSaved, waitForReading, waitForResult } from '../../apps/web/test/e2e/upload-kit';
import { APP, TARGET } from './lib/target';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The owner's printed PDF: WT_PV_OWNER is a folder holding it, else PROJECT/.claude/scratch/pv/owner/ (outside app/). */
const OWNER_FILE = 'Pres 33 Model (1).pdf';
const OWNER = path.join(process.env.WT_PV_OWNER || path.join(path.resolve(APP, '..'), '.claude', 'scratch', 'pv', 'owner'), OWNER_FILE);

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
async function uploadPdf(page: Page, file: string) {
  await page.getByTestId('file-input').setInputFiles(file);
  await expect(page.locator('[data-testid=upload-row][data-state=done]')).toHaveCount(1, { timeout: 120_000 });
  await page.getByTestId('start-build').click();
  await expect(page).toHaveURL(/\/builds\/\d{8}T\d{6}-[0-9a-f]{6}\?step=files$/);
}

const IDS = ['e2e-pv-owner'];
/** Deletes the projects of this spec when they exist (the API's own delete: 204, or 404 when there is none). */
async function dropProjects(playwright: PlaywrightWorkerArgs['playwright']) {
  const api = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${API_PORT}` });
  for (const id of IDS) {
    const r = await api.delete(`/api/projects/${id}`);
    expect([204, 404], `delete ${id}: ${await r.text()}`).toContain(r.status());
  }
  await api.dispose();
}

/** The draft's model as the result gives it: the wall parts, the rooms, the furniture boxes. */
async function draftFacts(request: APIRequestContext, modelUrl: string) {
  const r = await request.get(modelUrl);
  expect(r.status(), modelUrl).toBe(200);
  const model = (await r.json()) as any;
  const parts = model.parts as { kind: string }[];
  return { walls: parts.filter(p => p.kind === 'wall').length, slabs: parts.filter(p => p.kind === 'slab').length, spaces: (model.spaces ?? []).length, furniture: (model.furniture ?? []).length };
}

test.describe('a PDF printed from CAD without layers, through the screens', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test.beforeAll(async ({ playwright }) => { await dropProjects(playwright); });      // a run on a store that has it already
  // the project made here goes again (web.spec.ts reads every card of the list; a store of one run is not shared)
  test.afterAll(async ({ playwright }) => { await dropProjects(playwright); });

  test("the owner's printed PDF: scale 1:200 proposed, the four PRINTED layers, the checklist clear, a real build and the Check step", async ({ page, request }) => {
    test.skip(!existsSync(OWNER), `the owner's printed PDF is not at ${OWNER} (WT_PV_OWNER=<folder> points at the folder holding it)`);
    test.setTimeout(20 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-pv-owner';
    await newProject(page, 'E2E owner printed PDF', projectId);
    await uploadPdf(page, OWNER);
    const buildId = await buildIdOf(page);

    // Files: one vector page (no picture words), ticked, 1:200 proposed, the notes say how it was read; confirmed as proposed
    await waitForReading(request, projectId, buildId);
    await expect(page.getByTestId('pdf-pages')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('units-select')).toHaveCount(0);
    await expect(page.getByTestId('source-name')).toHaveText(OWNER_FILE);
    await expect(page.getByTestId('pdf-page')).toHaveCount(1);
    await expect(page.getByTestId('pdf-page-picture')).toHaveCount(0);
    await expect(page.getByTestId('pdf-picture-intro')).toHaveCount(0);
    await expect(page.getByTestId('pdf-ticked')).toHaveText('1 of 1 pages ticked');
    await expect(page.locator('[data-testid=pdf-page][data-n="1"] [data-testid=pdf-page-tick]')).toBeChecked();
    await expect(page.getByTestId('pdf-scale')).toHaveValue('200');
    await expect(page.getByTestId('pdf-proposed')).toBeVisible();
    const proposedText = (await page.getByTestId('pdf-proposed').textContent())!;
    const notes = page.getByTestId('source-notes');
    await expect(notes).toContainText('printed to PDF');
    await expect(notes).toContainText('read by its drawing');
    await expect(notes).toContainText('The scale 1:200 is a guess');
    const noteText = (await notes.locator('li').allTextContents()).join(' | ');
    test.info().annotations.push({ type: 'files', description: `scale 200; page 1 of 1 ticked; "${proposedText}"; notes: ${noteText}` });
    await expect(page.getByTestId('pdf-confirm')).toHaveText('Confirm pages');
    await page.getByTestId('pdf-confirm').click();
    await expect(page.getByTestId('pdf-confirmed')).toHaveText('Confirmed: pages 1 at 1:200');
    await expect(page.getByTestId('pdf-proposed')).toHaveCount(0);
    await settingsSaved(page);
    expect((await getBuild(request, projectId, buildId)).settings!.sources[0]!).toMatchObject({ kind: 'pdf', units: 'mm', unitsConfirmed: true, pdf: { pages: [1], scale: 200 } });

    // Layers: the four PRINTED layers and their roles, as the suggester proposes them (no staff)
    await goStep(page, 'layers');
    const rows = page.locator('[data-testid=layer-row]');
    await expect(rows.first()).toBeVisible();
    const want: Record<string, string> = { 'PRINTED-WALL': 'wall', 'PRINTED-FLOOR': 'room-outline', 'PRINTED-FURNITURE': 'furniture', 'PRINTED-LETTERING': 'ignore' };
    await expect(page.locator('[data-testid=layer-row][data-layer^="PRINTED-"]')).toHaveCount(4);
    for (const [layer, role] of Object.entries(want)) {
      await expect(page.locator(`[data-testid=layer-row][data-layer="${layer}"] [data-testid=role-select]`), layer).toHaveValue(role);
    }
    // the lettering is `ignore` on purpose and always lies by the walls: no "close to walls" chip (PV-C)
    await expect(page.locator('[data-testid=layer-row][data-layer="PRINTED-LETTERING"] [data-testid=close-to-walls]')).toHaveCount(0);
    // every other layer is a pen-width / fill layer `PDF . <w> pt` (or the DXF's own `0` and `Defpoints`), role `other`
    const seen = await rows.evaluateAll(els => els.map(e => ({ layer: e.getAttribute('data-layer') ?? '', role: (e.querySelector('[data-testid=role-select]') as HTMLSelectElement | null)?.value ?? '' })));
    test.info().annotations.push({ type: 'layers', description: seen.map(s => `${s.layer}=${s.role}`).join('; ') });
    expect(seen.some(s => s.layer.startsWith('PDF')), 'the lines left over are on `PDF` layers').toBe(true);
    for (const s of seen.filter(x => !x.layer.startsWith('PRINTED-'))) {
      expect(s.layer, 'a layer that is neither PRINTED-* nor a PDF layer nor the DXF\'s own').toMatch(/^(0|Defpoints|PDF\b.*)$/);
      expect(s.role, s.layer).toBe('other');
    }

    // Floors as proposed, then Build: the checklist has no `no-walls` line and is clear
    await goStep(page, 'floors');
    await settingsSaved(page);
    await expect(page.locator('[data-testid=floors-canvas] canvas')).toBeVisible({ timeout: 60_000 });
    await goStep(page, 'build');
    await expect(page.locator('[data-testid=checklist-item][data-id=no-walls]')).toHaveCount(0);
    await expect(page.getByTestId('checklist-clear')).toBeVisible();
    const t0 = Date.now();
    await page.getByTestId('run-build').click();
    const done = await waitForResult(page, request, projectId, buildId, null);       // may queue behind another run holding the machine lock
    const seconds = (Date.now() - t0) / 1000;
    await expect(page.getByTestId('build-result')).toHaveAttribute('data-run', done.result!.runId, { timeout: 30_000 });
    expect(done.run?.status).toBe('done');
    const counts = done.result!.counts;
    const draft = await draftFacts(request, done.result!.urls.model);
    test.info().annotations.push({ type: 'build', description: `${seconds.toFixed(1)} s from the click to done (it may have waited for the lock); ${JSON.stringify(counts)}; ${JSON.stringify(draft)}` });
    expect(counts.floors).toBeGreaterThanOrEqual(1);
    expect(counts.parts).toBeGreaterThan(0);
    expect(draft.walls, `wall parts ${draft.walls}`).toBeGreaterThanOrEqual(10);
    expect(draft.slabs, `slabs ${draft.slabs}`).toBeGreaterThanOrEqual(1);
    expect(counts.furniture, `furniture boxes ${counts.furniture}`).toBeGreaterThanOrEqual(20);
    expect(draft.furniture, `furniture boxes in the model ${draft.furniture}`).toBeGreaterThanOrEqual(20);
    await expect(page.locator('[data-testid=result-floors] [data-testid=result-floor]')).toHaveCount(counts.floors);
    await expect(page.getByTestId('result-counts')).toContainText('furniture pieces');
    await expect(page.locator('[data-testid=checklist-item][data-id=no-walls]')).toHaveCount(0);

    // Check: the plan with the built draft on it, and the rooms the build closed
    await goStep(page, 'check');
    await expect(page.getByTestId('check-step')).toBeVisible();
    await expect(page.locator('[data-testid=check-canvas] canvas')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('show-furniture')).toBeVisible();
    await expect(page.getByTestId('check-counts')).toBeVisible({ timeout: 60_000 });
    const rooms = Number(await page.getByTestId('check-count-rooms').textContent());
    const holes = Number(await page.getByTestId('check-count-holes').textContent());
    const stairs = Number(await page.getByTestId('check-count-stairs').textContent());
    const flags = await page.getByTestId('flag').count();
    test.info().annotations.push({ type: 'check', description: `${rooms} rooms, ${holes} holes, ${stairs} stairs; ${flags} flag cards; the build said ${JSON.stringify(done.result!.flags)}` });
    expect(rooms, `rooms on the Check step ${rooms}`).toBeGreaterThanOrEqual(1);
    expect(dialogs).toEqual([]);
  });
});
