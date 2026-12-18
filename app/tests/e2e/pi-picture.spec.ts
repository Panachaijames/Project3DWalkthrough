// Step PI (picture input; PI-1 stage B, PI-2, PI-4, and the plan picture of a saved picture build): a PDF page that is ONE
// PICTURE (a plan saved from Photoshop) through the staff app's screens, in headless Edge: the Files step explains the picture
// and proposes a scale, the Layers step shows the four PICTURE layers, the Floors step sets the scale from a length known on
// the plan, a real build finishes with walls, floors and furniture, the saved version opens in the viewer, and its plan picture
// (the version's pictureFrame and plan-picture asset) lies under the model behind the viewer's "Plan picture" tick.
// Raw [data-wt=...] / [data-testid=...] selectors (lib/target.ts is frozen). The reader is the builder's
// (services/builder/tests/test_pi_pdf.py); these specs prove the screens, the real API, the worker and the viewer together.
//
// The real arm only (the real API and its worker on a freshly seeded temp store; skipped with the mock API). Untimed: every
// wait is for the state the check wants (the readings and builds are polled as fv-pdf.spec.ts does).
//   * the synthetic picture (always): tools/pi/make-test-picture.py (the builder's own Python) makes an 800 x 560 px plan
//     picture as a one-page PDF (two rooms, walls, furniture, lettering) into the run's temp folder. Files step (the picture
//     page, the intro, a proposed scale, the size text), no dialog; confirmed; Layers (PICTURE-WALL wall, -AREA room-outline,
//     -FURNITURE furniture, -LINES ignore); Floors: "Set the scale from a known length" (two clicks on the plan, the real length
//     typed, the new scale applied and saved as the PDF's scale, the file read again); a real build that finishes (walls, a
//     floor, its rooms' area at the applied scale, furniture); saved; the version's viewer; the plan picture (pictureFrame, the
//     asset, the tick, the sheet on, the walls landing on the picture's dark pixels).
//   * the owner's file (skipped when absent): `test 01.pdf` of the owner (WT_PI_OWNER, else PROJECT/.claude/scratch/pi/owner/):
//     scale 220 typed on the Files step and confirmed, Layers and Floors passed through, a build of at least 10 walls, over
//     300 m2 of floor and over 100 furniture boxes, saved and opened. With WT_PI_SHOTS=<folder> it writes full-page screenshots
//     at 1366 x 768: 1-files, 2-layers, 3-floors, 4-result (with the 3D preview), 5-version, 6-version-picture.
// The projects are made here with ids e2e-pi and e2e-pi-owner, saved as versions and deleted again at the end through the API
// (web.spec.ts reads every card of the project list); a run on a store that has them deletes them first.
//
// Runs (Git Bash, from app/; step PI's row: web 5800, API 8800, %TEMP%\wt-pi\e). The real arm needs the offline template of the
// viewer as it is now, given to the API (nobody writes dist/ while the batch is open):
//   export WT_TMP="$TEMP/wt-pi/e" ; mkdir -p "$WT_TMP"
//   npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$WT_TMP/offline-template"
//   WT_WEB_PORT=5800 WT_API_PORT=8800 WT_SKIP_STORE_CHECK=1 \
//   WALKTHROUGH_DATA_DIR="$WT_TMP/data" WALKTHROUGH_CACHE_DIR="$WT_TMP/cache" \
//   WALKTHROUGH_OFFLINE_TEMPLATE="$WT_TMP/offline-template/viewer-template.html" \
//   WT_PI_SHOTS="<a folder for the screenshots>" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/pi-picture.spec.ts
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page, type PlaywrightWorkerArgs } from '@playwright/test';
import { API_PORT, MOCK_API, backend, useApi, viewerReady } from '../../apps/web/test/e2e/web-kit';
import { buildIdOf, getBuild, settingsSaved, waitForReading, waitForResult } from '../../apps/web/test/e2e/upload-kit';
import { APP, TARGET, TMP } from './lib/target';

/* eslint-disable @typescript-eslint/no-explicit-any */

const FIXT = path.join(TMP, 'pi-fixt');
const SYNTHETIC = path.join(FIXT, 'pi-plan.pdf');
/** The owner's picture PDF: WT_PI_OWNER, else PROJECT/.claude/scratch/pi/owner/test 01.pdf (outside app/). */
const OWNER = process.env.WT_PI_OWNER || path.join(path.resolve(APP, '..'), '.claude', 'scratch', 'pi', 'owner', 'test 01.pdf');
/** The folder of the screenshots (WT_PI_SHOTS); none when it is unset. */
const SHOTS = process.env.WT_PI_SHOTS || '';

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

const IDS = ['e2e-pi', 'e2e-pi-owner'];
/** Deletes the projects of this spec when they exist (the API's own delete: 204, or 404 when there is none). */
async function dropProjects(playwright: PlaywrightWorkerArgs['playwright']) {
  const api = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${API_PORT}` });
  for (const id of IDS) {
    const r = await api.delete(`/api/projects/${id}`);
    expect([204, 404], `delete ${id}: ${await r.text()}`).toContain(r.status());
  }
  await api.dispose();
}

/** A full-page screenshot into WT_PI_SHOTS (nothing when it is unset). The page settles two frames first. */
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: true });
}

/** The Build step's Build: the checklist clear, the run polled to the end; the build's detail. */
async function run(page: Page, request: APIRequestContext, projectId: string, buildId: string) {
  await expect(page.getByTestId('checklist-clear')).toBeVisible();
  await page.getByTestId('run-build').click();
  const done = await waitForResult(page, request, projectId, buildId, null);
  await expect(page.getByTestId('build-result')).toHaveAttribute('data-run', done.result!.runId, { timeout: 30_000 });
  return done;
}

/** The Save step's Save: the version's page opens. */
async function saveBuild(page: Page, projectId: string) {
  await goStep(page, 'save');
  await expect(page.getByTestId('save-build')).toBeEnabled();
  await page.getByTestId('save-build').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/v/1$`), { timeout: 120_000 });
}

/** Waits until a NEW prepare run (not `after`) ends done with the source's PDF scale `scale` saved: the file was read again. */
async function waitForReread(request: APIRequestContext, projectId: string, buildId: string, after: string | undefined, scale: number) {
  await expect.poll(async () => {
    const d = await getBuild(request, projectId, buildId);
    const r = d.run;
    if (!r || r.kind !== 'prepare' || r.id === after) return 'waiting';
    if (r.status !== 'done') return r.status === 'queued' || r.status === 'running' ? 'waiting' : `${r.status}: ${r.error?.code ?? ''} ${r.error?.message ?? ''}`;
    return d.settings!.sources[0]!.pdf?.scale === scale ? 'done' : 'waiting';
  }, { timeout: 5 * 60_000, intervals: [1_000] }).toBe('done');
}

/** The shoelace area of a ring, m2. */
const ringArea = (r: [number, number][]) => Math.abs(r.reduce((s, p, i) => s + (p[0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * p[1]), 0)) / 2;

/** The draft's model as the result gives it: the wall parts, the floor area (the rooms' outlines, else the slabs), the furniture. */
async function draftFacts(request: APIRequestContext, modelUrl: string) {
  const r = await request.get(modelUrl);
  expect(r.status(), modelUrl).toBe(200);
  const model = (await r.json()) as any;
  const parts = model.parts as { kind: string; o: [number, number][]; h: [number, number][][] }[];
  const spaces = ((model.spaces ?? []) as { o: [number, number][]; h?: [number, number][][] }[])
    .reduce((s, p) => s + ringArea(p.o) - (p.h ?? []).reduce((t, h) => t + ringArea(h), 0), 0);
  const slabs = parts.filter(p => p.kind === 'slab').reduce((s, p) => s + ringArea(p.o) - p.h.reduce((t, h) => t + ringArea(h), 0), 0);
  return { walls: parts.filter(p => p.kind === 'wall').length, spaces: (model.spaces ?? []).length, spacesArea: spaces, slabsArea: slabs, area: Math.max(spaces, slabs), furniture: (model.furniture ?? []).length };
}

/** Layers: the four PICTURE layers and their roles (the suggester's proposal, no staff). */
async function expectPictureLayers(page: Page) {
  await goStep(page, 'layers');
  const want: Record<string, string> = { 'PICTURE-WALL': 'wall', 'PICTURE-AREA': 'room-outline', 'PICTURE-FURNITURE': 'furniture', 'PICTURE-LINES': 'ignore' };
  await expect(page.locator('[data-testid=layer-row][data-layer^="PICTURE-"]')).toHaveCount(4);
  for (const [layer, role] of Object.entries(want)) {
    await expect(page.locator(`[data-testid=layer-row][data-layer="${layer}"] [data-testid=role-select]`), layer).toHaveValue(role);
  }
}

/** The saved version's plan picture: the version has the plan-picture asset and the served model a pictureFrame for each of the
 *  floors; the viewer offers the "Plan picture" tick (off at start); on, each shown floor shows its sheet; the model's walls
 *  land on the picture's dark pixels (the viewer's own frame: pixel = originPx + pxPerMetre * (model + offset), y up). */
async function expectPlanPicture(page: Page, request: APIRequestContext, projectId: string, floors: string[], minAligned: number, shots: boolean) {
  const be = backend(request);
  const version = await be.version(projectId, 1);
  const assets = version.assets.filter(a => a.role === 'plan-picture');
  expect(assets.map(a => a.floor).sort(), 'the version has a plan-picture asset per floor').toEqual([...floors].sort());
  const m = await request.get(`/api/projects/${projectId}/versions/1/model`);
  expect(m.status()).toBe(200);
  const frame = ((await m.json()) as any).pictureFrame as Record<string, any> | undefined;
  expect(Object.keys(frame ?? {}).sort(), 'the served model has a pictureFrame per floor').toEqual([...floors].sort());
  for (const f of floors) {
    expect(frame![f]).toMatchObject({ yDown: true });
    expect(frame![f].pxPerMetreX).toBeGreaterThan(0);
    expect(frame![f].pxPerMetreY).toBeGreaterThan(0);
    const asset = await request.get(assets.find(a => a.floor === f)!.url);
    expect(asset.status(), `the plan picture of ${f}`).toBe(200);
    expect(asset.headers()['content-type']).toMatch(/^image\//);
  }
  // the viewer
  const tick = page.locator('input[data-wt=toggle][data-toggle=picture]');
  await expect(tick, 'the viewer offers the Plan picture tick').toHaveCount(1);
  expect(await page.evaluate(() => !!(window as any).__host.pictures), 'the viewer made the plan pictures').toBe(true);
  expect(await page.evaluate(() => (window as any).__host.pictures.ready)).toEqual(floors.map(() => true));
  const shown = () => page.evaluate(() => ((window as any).__host.pictures.objs as any[]).filter(s => s.visible).map(s => s.userData.key).sort().join(','));
  expect(await tick.isChecked()).toBe(false);
  expect(await shown()).toBe('');
  await tick.check();
  await expect.poll(shown).toBe([...floors].sort().join(','));
  // the walls on the picture: each wall's ring vertices have a dark pixel within 4 px (against the same points moved 30 px)
  const lands = await page.evaluate(() => {
    const host = (window as any).__host, model = host.model, out: Record<string, { n: number; aligned: number; shifted: number; size: number[]; natural: number[] }> = {};
    for (const sheet of host.pictures.objs as any[]) {
      const key = sheet.userData.key as string, pf = model.pictureFrame[key], img = sheet.material.map.image as HTMLImageElement;
      const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const g = cv.getContext('2d')!; g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, cv.width, cv.height).data;
      const dark = (x: number, y: number) => {
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
          const c = Math.round(x) + dx, r = Math.round(y) + dy;
          if (c < 0 || r < 0 || c >= cv.width || r >= cv.height) continue;
          const i = 4 * (r * cv.width + c);
          if ((px[i]! + px[i + 1]! + px[i + 2]!) / 3 < 100) return true;
        }
        return false;
      };
      let n = 0, a = 0, s = 0;
      for (const p of model.parts as any[]) {
        if (p.kind !== 'wall' || p.floor !== key) continue;
        for (const ring of [p.o, ...p.h] as [number, number][][]) for (const v of ring) {
          const x = pf.originPx[0] + pf.pxPerMetreX * (v[0] + model.offset[0]), y = pf.originPx[1] - pf.pxPerMetreY * (v[1] + model.offset[1]);
          n++; if (dark(x, y)) a++; if (dark(x + 30, y + 30)) s++;
        }
      }
      out[key] = { n, aligned: n ? a / n : 0, shifted: n ? s / n : 0, size: pf.size, natural: [img.naturalWidth, img.naturalHeight] };
    }
    return out;
  });
  for (const f of floors) {
    const l = lands[f]!;
    test.info().annotations.push({ type: 'plan picture', description: `${f}: ${l.n} wall vertices, ${(100 * l.aligned).toFixed(1)} % on a dark pixel (${(100 * l.shifted).toFixed(1)} % when moved 30 px); frame size ${l.size.join(' x ')}, picture ${l.natural.join(' x ')}` });
    expect(l.natural, `${f}: the frame's size is the picture's`).toEqual(l.size);
    expect(l.n).toBeGreaterThan(0);
    expect(l.aligned, `${f}: the walls lie on the picture's dark pixels (${JSON.stringify(l)})`).toBeGreaterThanOrEqual(minAligned);
  }
  if (shots) await shot(page, '6-version-picture.png');
  await tick.uncheck();
  await expect.poll(shown).toBe('');
}

test.describe('a plan saved as one picture, through the screens', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test.beforeAll(async ({ playwright }) => {
    execFileSync(process.execPath, ['tools/run-builder-py.mjs', 'tools/pi/make-test-picture.py', '--out', FIXT], {
      cwd: APP, stdio: 'pipe', env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    await dropProjects(playwright);                      // a run on a store that has them already
  });
  // the projects made here go again (web.spec.ts reads every card of the list; a store of one run is not shared)
  test.afterAll(async ({ playwright }) => { await dropProjects(playwright); });

  test('the synthetic picture: the Files step explains it, the four layers, the scale from a known length, a real build, the saved version and its plan picture', async ({ page, request }) => {
    test.setTimeout(15 * 60_000);
    const dialogs = noDialogs(page);
    const facts = JSON.parse(readFileSync(path.join(FIXT, 'pi-facts.json'), 'utf8'));
    const [W, H] = facts.size as [number, number];
    const projectId = 'e2e-pi';
    await newProject(page, 'E2E picture plan', projectId);
    await uploadPdf(page, SYNTHETIC);
    const buildId = await buildIdOf(page);

    // Files: the picture page, its words, a proposed scale (a guess from the furniture), the size at that scale
    await waitForReading(request, projectId, buildId);
    await expect(page.getByTestId('pdf-pages')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('units-select')).toHaveCount(0);
    await expect(page.getByTestId('source-name')).toHaveText('pi-plan.pdf');
    await expect(page.getByTestId('pdf-page')).toHaveCount(1);
    await expect(page.getByTestId('pdf-page-picture')).toHaveText(`picture, ${W} \u00D7 ${H} px`);
    await expect(page.getByTestId('pdf-page-title')).toHaveText('');                 // the marker title is not shown
    await expect(page.getByTestId('pdf-picture-intro')).toContainText('read by its colours');
    await expect(page.getByTestId('pdf-picture-intro')).toContainText('Doors, glass and room names cannot be read from a picture');
    await expect(page.getByTestId('pdf-proposed')).toBeVisible();
    await expect(page.getByTestId('pdf-ticked')).toHaveText('1 of 1 pages ticked');
    await expect(page.getByTestId('pdf-picture-scale')).toBeVisible();
    await expect(page.getByTestId('pdf-picture-scale')).toContainText('A picture has no scale of its own');
    const proposed = Number(await page.getByTestId('pdf-scale').inputValue());
    expect(Number.isInteger(proposed) && proposed >= 80 && proposed <= 130, `the proposed scale 1:${proposed} (the picture's true scale is about 1:98)`).toBe(true);
    await expect(page.getByTestId('pdf-picture-size')).toHaveText(new RegExp(`^At 1:${proposed} this picture is [0-9.]+ m wide and [0-9.]+ m high\\.$`));
    expect(Number(await page.getByTestId('pdf-picture-width').inputValue())).toBeGreaterThan(5);
    await expect(page.getByTestId('pdf-picture-width-error')).toHaveCount(0);
    await expect(page.getByTestId('pdf-confirm')).toHaveText('Confirm pages');
    await page.getByTestId('pdf-confirm').click();
    await expect(page.getByTestId('pdf-confirmed')).toHaveText(`Confirmed: pages 1 at 1:${proposed}`);
    await expect(page.getByTestId('pdf-proposed')).toHaveCount(0);
    await settingsSaved(page);
    const confirmed = (await getBuild(request, projectId, buildId)).settings!.sources[0]!;
    expect(confirmed).toMatchObject({ kind: 'pdf', units: 'mm', unitsConfirmed: true, pdf: { pages: [1], scale: proposed } });

    // Layers: the four PICTURE layers, proposed without staff
    await expectPictureLayers(page);

    // Floors: the scale from a known length. The plan canvas shows the picture; two clicks on it, the real length typed.
    await goStep(page, 'floors');
    await settingsSaved(page);
    await expect(page.locator('[data-testid=floors-canvas] canvas')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => page.evaluate(() => !!(window as any).__plan), { message: 'the canvas test hook (the web server sets VITE_WTV_TEST_HOOK=1)' }).toBe(true);
    await expect(page.getByTestId('scale-measure')).toBeEnabled();
    await expect(page.getByTestId('scale-form')).toHaveCount(0);
    await page.getByTestId('scale-measure').click();
    await expect(page.getByTestId('floors-tool')).toContainText('Click the two ends of a length you know');
    const box = (await page.getByTestId('floors-canvas').boundingBox())!;
    const at = (fx: number, fy: number): [number, number] => [box.x + box.width * fx, box.y + box.height * fy];
    await page.mouse.click(...at(0.3, 0.45));
    await expect(page.getByTestId('scale-form')).toHaveCount(0);                      // one end is not a length yet
    await page.mouse.click(...at(0.7, 0.45));
    await expect(page.getByTestId('scale-form')).toBeVisible();
    const measuredText = (await page.getByTestId('scale-measured').textContent())!;
    const mm = /^Measured: ([0-9.]+) m at 1:([0-9]+)\.$/.exec(measuredText);
    expect(mm, measuredText).not.toBeNull();
    const measured = Number(mm![1]), scaleNow = Number(mm![2]);
    expect(scaleNow).toBe(proposed);
    expect(measured).toBeGreaterThan(1);
    await expect(page.getByTestId('scale-new')).toHaveCount(0);                      // nothing typed yet
    await expect(page.getByTestId('scale-apply')).toBeDisabled();
    // the length really 1.25 times as long as it measured: the new scale is 1.25 times the old one
    const real = Math.round(measured * 1.25 * 100) / 100;
    await page.getByTestId('scale-real').fill(String(real));
    await expect(page.getByTestId('scale-new')).toHaveText(/^New scale: 1:[0-9]+$/);
    const newScale = Number(/1:([0-9]+)$/.exec((await page.getByTestId('scale-new').textContent())!)![1]);
    expect(newScale, `1.25 x 1:${scaleNow}`).toBeGreaterThanOrEqual(Math.round(scaleNow * 1.22));
    expect(newScale).toBeLessThanOrEqual(Math.round(scaleNow * 1.28));
    await expect(page.getByTestId('scale-error')).toHaveCount(0);
    const before = (await getBuild(request, projectId, buildId)).run?.id;
    await page.getByTestId('scale-apply').click();
    await expect(page.getByTestId('scale-form')).toHaveCount(0);
    // the new scale is saved as the PDF's scale and the file is read again
    await waitForReread(request, projectId, buildId, before, newScale);
    const after = (await getBuild(request, projectId, buildId)).settings!;
    expect(after.sources[0]).toMatchObject({ kind: 'pdf', unitsConfirmed: true, pdf: { pages: [1], scale: newScale } });
    expect(after.floors).toHaveLength(1);
    await settingsSaved(page);
    await page.reload();
    await goStep(page, 'files');
    await expect(page.getByTestId('pdf-confirmed')).toHaveText(`Confirmed: pages 1 at 1:${newScale}`, { timeout: 60_000 });
    await expect(page.getByTestId('pdf-scale')).toHaveValue(String(newScale));

    // Build: a real build that finishes, with walls, a floor with its rooms (at the applied scale) and furniture
    await goStep(page, 'build');
    const done = await run(page, request, projectId, buildId);
    const counts = done.result!.counts;
    expect(counts.floors).toBeGreaterThanOrEqual(1);
    expect(counts.parts).toBeGreaterThan(0);
    expect(counts.furniture).toBeGreaterThanOrEqual(8);
    await expect(page.locator('[data-testid=result-floors] [data-testid=result-floor]')).toHaveCount(counts.floors);
    expect(Number(await page.locator('[data-testid=result-floor] [data-testid=result-parts]').first().textContent())).toBeGreaterThan(0);
    const draft = await draftFacts(request, done.result!.urls.model);
    test.info().annotations.push({ type: 'build', description: `1:${newScale}: ${JSON.stringify(counts)}; ${JSON.stringify(draft)}` });
    expect(draft.walls).toBeGreaterThanOrEqual(2);
    expect(draft.spaces).toBeGreaterThanOrEqual(1);
    // two rooms of 300 x 300 and 290 x 300 px: 0.0114 x scale^2 m2 together (+ - 25 %), so the scale applied reached the build
    const expectArea = 0.011419 * newScale * newScale;
    expect(draft.spacesArea, `the rooms' area ${draft.spacesArea.toFixed(1)} m2 at 1:${newScale} (about ${expectArea.toFixed(1)})`).toBeGreaterThan(expectArea * 0.75);
    expect(draft.spacesArea).toBeLessThan(expectArea * 1.25);
    expect(draft.furniture).toBeGreaterThanOrEqual(8);
    await page.getByTestId('open-preview').click();
    await expect(page.getByTestId('draft-preview')).toBeVisible();
    await viewerReady(page, 1);
    expect(await page.evaluate(() => window.__host!.floors.map(f => f.key))).toEqual(['L1']);
    await page.getByTestId('close-preview').click();
    await expect(page.getByTestId('draft-preview')).toHaveCount(0);

    // saved: a version whose viewer shows the floor and offers the plan picture
    await saveBuild(page, projectId);
    await viewerReady(page, 2);
    expect(await page.evaluate(() => window.__host!.floors.map(f => f.key))).toEqual(['L1']);
    await expectPlanPicture(page, request, projectId, ['L1'], 0.9, false);
    expect(dialogs).toEqual([]);
  });

  test("the owner's file: scale 220, the layers and floors as proposed, a build of walls, floors and over 100 furniture boxes, saved and opened", async ({ page, request }) => {
    test.skip(!existsSync(OWNER), `the owner's picture PDF is not at ${OWNER} (WT_PI_OWNER=<file> points at it)`);
    test.setTimeout(20 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-pi-owner';
    await newProject(page, 'E2E owner picture', projectId);
    await uploadPdf(page, OWNER);
    const buildId = await buildIdOf(page);

    // Files: the picture page; the scale typed (220) and confirmed: the file is read again at it
    await waitForReading(request, projectId, buildId);
    await expect(page.getByTestId('pdf-pages')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('source-name')).toHaveText(path.basename(OWNER));
    await expect(page.getByTestId('pdf-page')).toHaveCount(1);
    await expect(page.getByTestId('pdf-page-picture')).toContainText('picture, ');
    await expect(page.getByTestId('pdf-picture-intro')).toBeVisible();
    await expect(page.getByTestId('pdf-picture-size')).toBeVisible();
    await expect(page.getByTestId('pdf-proposed')).toBeVisible();
    await shot(page, '1-files.png');
    const before = (await getBuild(request, projectId, buildId)).run?.id;
    await page.getByTestId('pdf-scale').fill('220');
    await expect(page.getByTestId('pdf-confirm')).toHaveText('Read these pages');
    await expect(page.getByTestId('pdf-picture-size')).toHaveText(/^At 1:220 this picture is /);
    await page.getByTestId('pdf-confirm').click();
    await waitForReread(request, projectId, buildId, before, 220);
    await expect(page.getByTestId('pdf-confirmed')).toHaveText('Confirmed: pages 1 at 1:220', { timeout: 60_000 });
    await expect(page.getByTestId('pdf-rereading')).toHaveCount(0);
    await settingsSaved(page);
    expect((await getBuild(request, projectId, buildId)).settings!.sources[0]!).toMatchObject({ kind: 'pdf', unitsConfirmed: true, pdf: { pages: [1], scale: 220 } });
    await shot(page, '1b-files-confirmed.png');

    // Layers and Floors, as proposed
    await expectPictureLayers(page);
    await shot(page, '2-layers.png');
    await goStep(page, 'floors');
    await settingsSaved(page);
    await expect(page.locator('[data-testid=floors-canvas] canvas')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => page.evaluate(() => !!(window as any).__plan)).toBe(true);
    await shot(page, '3-floors.png');
    if (SHOTS) await page.getByTestId('floors-canvas').screenshot({ path: path.join(SHOTS, '3b-floors-canvas.png') });

    // Build
    await goStep(page, 'build');
    const done = await run(page, request, projectId, buildId);
    const counts = done.result!.counts;
    const draft = await draftFacts(request, done.result!.urls.model);
    test.info().annotations.push({ type: 'build', description: `1:220: ${JSON.stringify(counts)}; ${JSON.stringify(draft)}` });
    expect(counts.floors).toBeGreaterThanOrEqual(1);
    expect(draft.walls, `wall parts ${draft.walls}`).toBeGreaterThanOrEqual(10);
    expect(draft.area, `floor area ${draft.area.toFixed(1)} m2 (rooms ${draft.spacesArea.toFixed(1)}, slabs ${draft.slabsArea.toFixed(1)})`).toBeGreaterThan(300);
    expect(counts.furniture, `furniture boxes ${counts.furniture}`).toBeGreaterThan(100);
    await shot(page, '4a-result-page.png');
    await page.getByTestId('open-preview').click();
    await expect(page.getByTestId('draft-preview')).toBeVisible();
    await viewerReady(page, 1);
    await shot(page, '4-result.png');
    await page.getByTestId('close-preview').click();
    await expect(page.getByTestId('draft-preview')).toHaveCount(0);

    // saved and opened
    await saveBuild(page, projectId);
    await viewerReady(page, 2);
    const floors = await page.evaluate(() => window.__host!.floors.map(f => f.key));
    expect(floors.length).toBeGreaterThanOrEqual(1);
    await shot(page, '5-version.png');
    await expectPlanPicture(page, request, projectId, floors, 0.8, true);
    expect(dialogs).toEqual([]);
  });
});
