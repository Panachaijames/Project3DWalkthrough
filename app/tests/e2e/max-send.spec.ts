// Step BE4 (docs/boxes/BE-DESIGN.md BE-2.9, BE-7.2, BE-8.3; BEA-13 and the 3ds Max step of BEA-3; docs/contract-issues/BE4.md):
// "From 3ds Max…" in the staff app, in headless Edge. The Send to walkthrough files are BE0's modelled files of the bank's v2
// (fixtures/boxes/max-send/, web-kit sendFixture), picked with setInputFiles. No check here is timed.
//
// The real arm (the real API's readMaxSend on a freshly seeded temp store, the real viewer; skipped with the mock API or the
// fake viewer), at 1366 x 768:
//   * pick, list, Apply (BEA-13, BEA-3): moved.json lists one change; the 3ds Max place is outlined in the viewer; the viewer
//     stays usable beside the panel (no overlay, a real drag turns the view); a row's click selects the box; Apply is one
//     PUT (If-Match) with the file's record and the scene's base, the panel closes, the line under the app bar says so;
//     Ctrl+Z undoes the whole file in one step; Apply again, a reload shows it; the same file read again changes nothing.
//   * Undo on the line (BEA-13): only what the file changed and still holds its value goes back: a box deleted after the
//     Apply stays deleted, the file's box moved again after it stays where it was moved and is counted; after a reload as
//     left.
//   * a conflict (BEA-13): the app moved a box that 3ds Max deleted: listed first with "App's"; ticked, the file is read
//     again and Apply keeps the app's place.
//   * a height (BEA-13): a kind's height changed in 3ds Max: a height row; "take 3ds Max's" ticked, Apply saves the
//     height and the legend shows it; Undo on the line puts the height back.
//   * refused files say why (BEA-13): another project, units not metres, a later version (with its link), not a Send file
//     (the API's sentence, and the browser's own check); nothing is applied, Apply stays off.
// The mock arm (the fake viewer, VITE_FAKE_VIEWER=1, over the mock API's simple reader): pick, Apply (one PUT with the
// file's record), the line and its Undo; a refused file shows the mock's sentence.
// Every test starts and ends with the shared reset (web-kit resetHeights: every key sent empty, maxScenes included).
//
// Runs (Git Bash, from app/; BE4's row: web 5784, API 8784, %TEMP%\wt-be4); the real arm:
//   WT_WEB_PORT=5784 WT_API_PORT=8784 WT_TMP="$TEMP/wt-be4" WT_SKIP_STORE_CHECK=1 \
//   WALKTHROUGH_DATA_DIR="$TEMP/wt-be4/data" WALKTHROUGH_CACHE_DIR="$TEMP/wt-be4/cache" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/max-send.spec.ts
// The mock arm:
//   WT_WEB_PORT=5784 WT_API_PORT=8784 WT_TMP="$TEMP/wt-be4" WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1 \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/max-send.spec.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { FurnitureEdits, PiecePlace } from '../../packages/viewer/src/contracts';
import { backend, FAKE_VIEWER, heightBox, MOCK_API, sendFixture, useApi, viewerReady } from '../../apps/web/test/e2e/web-kit';
import { TARGET } from './lib/target';

/* eslint-disable @typescript-eslint/no-explicit-any */

const P = 'bank-sampeng';
const N = 2;
const PAGE = `/projects/${P}/v/${N}`;
const SAVES = `/api/projects/${P}/versions/${N}/furniture-heights`;
const READ = `/api/projects/${P}/versions/${N}/furniture-max-send`;
/** The scene every Send fixture of the bank's v2 comes from (its hidden point's key). */
const SCENE = 'k5f3a9c2e1b7d4';
/** moved.json: L1-seat-004 moved 1.00 m in x and 0.50 m in y; sent 25 Nov 09:02 from bank_send_test.max. */
const SEAT = 'L1-seat-004';
const PLANT = 'L1-plant-001';
/** The real API and the real viewer (the integration run). */
const REAL = !MOCK_API && !FAKE_VIEWER;

interface Look { id: string; floor: string; kind: string; x: number; y: number; rot: number; w: number; d: number; placed?: true }
/** What the checks read in the staff page through the viewer's test hook (mseHelpers). */
interface Mse {
  frames(n?: number): Promise<void>;
  piece(id: string): Look | null;
  selected(): string[];
  /** The outlines the viewer draws for the panel (FurnitureApi.preview): how many, on every floor. */
  outlines(): number;
  /** The Orbit camera's position. */
  camera(): number[];
  /** A canvas point right of the panel (480 px) with nothing over it; or null. */
  canvasSpot(): [number, number] | null;
}
declare global {
  interface Window { __mse?: Mse }
}

/** Installed in a page before its scripts (addInitScript): every function reads the test hook when it is called. */
function mseHelpers(): void {
  const w = window as any;
  const furn = () => w.__host.furniture;
  w.__mse = {
    frames: (n = 2) => new Promise<void>(resolve => {
      const step = (k: number) => { if (k <= 0) resolve(); else requestAnimationFrame(() => step(k - 1)); };
      step(n);
    }),
    piece(id: string) { const p = furn().pieces().find((q: any) => q.id === id); return p ? JSON.parse(JSON.stringify(p)) : null; },
    selected: () => furn().selected(),
    outlines() {
      let n = 0;
      for (const f of w.__host.floors) {
        f.group.traverse((o: any) => { if (o.name === 'furniture-preview') n += o.children.length; });
      }
      return n;
    },
    camera: () => w.__host.camera.position.toArray(),
    canvasSpot(): [number, number] | null {
      const cv = document.querySelector('[data-wt=root] canvas') as HTMLCanvasElement, r = cv.getBoundingClientRect();
      for (const [fx, fy] of [[0.62, 0.45], [0.7, 0.6], [0.58, 0.7], [0.66, 0.3]]) {
        const x = r.left + fx! * r.width, y = r.top + fy! * r.height;
        if (x > 520 && document.elementFromPoint(x, y) === cv) return [x, y];
      }
      return null;
    },
  } satisfies Mse;
}

/** The furniture saves the page sends, in order: the body and the If-Match header. */
function recordPuts(page: Page): { body: Record<string, any>; ifMatch: string | undefined }[] {
  const puts: { body: Record<string, any>; ifMatch: string | undefined }[] = [];
  page.on('request', r => {
    if (r.method() === 'PUT' && new URL(r.url()).pathname === SAVES) puts.push({ body: r.postDataJSON() as Record<string, any>, ifMatch: r.headers()['if-match'] });
  });
  return puts;
}

/** The furniture record saved now (pieceEdits and the five other members, heights, revision). */
const saved = (request: APIRequestContext) => backend(request).savedRecord(P, N);

/** Opens the panel (the app bar's From 3ds Max…) and picks a Send file; waits for its answer or its refusal. */
async function pick(page: Page, file: string, phase: 'answer' | 'problem' = 'answer'): Promise<void> {
  const panel = page.getByTestId('max-send-panel');
  if (!(await panel.isVisible())) await page.getByTestId('max-send-open').click();
  await expect(panel).toBeVisible();
  await page.getByTestId('max-send-file').setInputFiles(file);
  await expect(panel).toHaveAttribute('data-phase', phase, { timeout: 30_000 });
}

/** Takes the keys from a field of the page (the viewer's keys never act while a field has them). */
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());

test.skip(TARGET === 'prototype', 'the staff app (E2E_TARGET=app)');
useApi();

test.beforeEach(async ({ request }) => { await backend(request).resetHeights(P, N); });
test.afterEach(async ({ request }) => { await backend(request).resetHeights(P, N); });

// ------------------------------------------------------------------------------------------------- the real API and viewer
test.describe('the real API and viewer', () => {
  test.skip(!REAL, 'the real API and the real viewer (WT_SERVE with api, VITE_FAKE_VIEWER unset)');
  test.use({ viewport: { width: 1366, height: 768 } });

  test('pick a file: one change listed and outlined, the viewer usable beside the panel, a row selects its box; Apply is one PUT; Ctrl+Z undoes the whole file; Apply again, a reload shows it; the same file again changes nothing (BEA-13, BEA-3)', async ({ page, request }) => {
    test.setTimeout(360_000);
    const puts = recordPuts(page);
    const status = page.getByTestId('heights-status-text');
    const panel = page.getByTestId('max-send-panel');
    const applied = page.getByTestId('max-send-applied');
    await page.addInitScript(mseHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    const seat0 = (await page.evaluate(id => window.__mse!.piece(id), SEAT))!;
    const rev0 = (await saved(request)).revision;

    // the panel: the summary, one change row, its 3ds Max place outlined
    await expect(page.getByTestId('max-send-open')).toHaveText('From 3ds Max…');
    await pick(page, sendFixture('moved.json'));
    await expect(page.getByTestId('max-send-summary')).toHaveText('From 3ds Max, sent 25 Nov 09:02, scene bank_send_test.max, read as v2: 1 moved');
    await expect(page.getByTestId('max-send-read-as')).toContainText('Read as v2');
    const rows = page.getByTestId('max-send-row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('data-id', SEAT);
    await expect(rows.first()).toHaveAttribute('data-group', 'change');
    await expect(rows.first().getByTestId('max-send-detail')).toContainText('moved');
    await expect(page.getByTestId('max-send-conflicts')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__mse!.outlines())).toBeGreaterThan(0);
    expect(puts).toEqual([]);                                                        // reading writes nothing
    expect((await saved(request)).revision).toBe(rev0);

    // the viewer stays usable beside the panel: no overlay over the canvas; a real drag there turns the view
    const box = (await panel.boundingBox())!;
    expect(box.width).toBe(480);
    const spot = await page.evaluate(() => window.__mse!.canvasSpot());
    expect(spot, 'a canvas point right of the panel with nothing over it').not.toBeNull();
    const cam0 = await page.evaluate(() => window.__mse!.camera());
    await page.mouse.move(spot![0], spot![1]);
    await page.mouse.down();
    await page.mouse.move(spot![0] + 80, spot![1] + 30, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => window.__mse!.camera())).not.toEqual(cam0);
    await expect(panel).toHaveAttribute('data-phase', 'answer');

    // a row's click selects its box (and frames it)
    await rows.first().click();
    await expect.poll(() => page.evaluate(() => window.__mse!.selected())).toEqual([SEAT]);

    // Apply: one PUT against the answer's revision, the file's place and the scene's base; the panel closes, the line says so
    await page.getByTestId('max-send-apply').click();
    await expect(panel).toHaveCount(0);
    await expect(applied).toBeVisible();
    await expect(page.getByTestId('max-send-applied-text')).toHaveText('Applied the 3ds Max file of 25 Nov 09:02: 1 change');
    await expect.poll(() => puts.length).toBe(1);
    expect(puts[0]!.ifMatch).toBe(`"${rev0}"`);
    expect(puts[0]!.body.pieceEdits[SEAT].place).toBeTruthy();
    expect(Object.keys(puts[0]!.body.maxScenes)).toEqual([SCENE]);
    await expect(status).toHaveText('Furniture saved');
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 1 changed');
    await expect.poll(() => page.evaluate(() => window.__mse!.outlines())).toBe(0);  // the outlines go with the panel
    const moved = (await page.evaluate(id => window.__mse!.piece(id), SEAT))!;
    expect(moved.x - seat0.x).toBeCloseTo(1.0, 2);
    expect(moved.y - seat0.y).toBeCloseTo(0.5, 2);
    const rec1 = await saved(request);
    const place1 = rec1.pieceEdits![SEAT]!.place as PiecePlace;
    expect(Object.keys(rec1.maxScenes ?? {})).toEqual([SCENE]);

    // Ctrl+Z: the whole file in one step (the box and the scene's base), saved
    await blur(page);
    await page.keyboard.press('Control+z');
    await expect.poll(async () => { const r = await saved(request); return [r.pieceEdits ?? {}, r.maxScenes ?? {}]; }).toEqual([{}, {}]);
    await expect(status).toHaveText('Furniture saved');
    expect(await page.evaluate(id => window.__mse!.piece(id), SEAT)).toMatchObject({ x: seat0.x, y: seat0.y });
    await expect(page.getByTestId('boxes-edited')).toHaveCount(0);

    // Apply again (the base is gone, so the file reads as before); a reload shows it, the line belongs to the visit
    await pick(page, sendFixture('moved.json'));
    await expect(page.getByTestId('max-send-summary')).toContainText('1 moved');
    await page.getByTestId('max-send-apply').click();
    await expect(page.getByTestId('max-send-applied-text')).toHaveText('Applied the 3ds Max file of 25 Nov 09:02: 1 change');
    await expect.poll(async () => (await saved(request)).pieceEdits?.[SEAT]?.place ?? null).toEqual(place1);
    await expect(status).toHaveText('Furniture saved');
    await page.reload();
    await viewerReady(page, 2);
    expect(await page.evaluate(id => window.__mse!.piece(id), SEAT)).toMatchObject({ x: moved.x, y: moved.y, placed: true });
    await expect(applied).toHaveCount(0);
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 1 changed');

    // the same file again: nothing changes (the scene's base holds its place), Apply stays off
    const rev2 = (await saved(request)).revision;
    await pick(page, sendFixture('moved.json'));
    await expect(page.getByTestId('max-send-summary')).toContainText('read as v2: no changes');
    await expect(page.getByTestId('max-send-nothing')).toHaveText('Nothing in this file changes the furniture of this version');
    await expect(page.getByTestId('max-send-apply')).toBeDisabled();
    await page.getByTestId('max-send-cancel').click();
    await expect(page.getByTestId('max-send-panel')).toHaveCount(0);
    expect((await saved(request)).revision).toBe(rev2);
  });

  test('Undo on the line: only what the file changed and still holds its value goes back; a box deleted after the Apply stays deleted, the file\'s box moved again stays and is counted (BEA-13)', async ({ page, request }) => {
    test.setTimeout(300_000);
    const status = page.getByTestId('heights-status-text');
    await page.addInitScript(mseHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    const seat0 = (await page.evaluate(id => window.__mse!.piece(id), SEAT))!;
    const seat2 = (await page.evaluate(id => window.__mse!.piece(id), 'L1-seat-002'))!;

    // a file that moves two chairs: L1-seat-004 (1 m) and L1-seat-020
    await pick(page, sendFixture('second-send-2.json'));
    const rows = page.getByTestId('max-send-row');
    await expect(rows).toHaveCount(2);
    const ids = await rows.evaluateAll(rs => rs.map(r => r.getAttribute('data-id')));
    expect(ids).toContain(SEAT);
    const other = ids.find(id => id !== SEAT)!;
    await page.getByTestId('max-send-apply').click();
    await expect(page.getByTestId('max-send-applied-text')).toHaveText(/^Applied the 3ds Max file of 25 Nov 09:54: 2 changes$/);
    await expect.poll(async () => Object.keys((await saved(request)).pieceEdits ?? {}).sort()).toEqual([SEAT, other].sort());
    await expect(status).toHaveText('Furniture saved');
    const otherMoved = (await page.evaluate(id => window.__mse!.piece(id), other))!;

    // after the Apply: a box deleted, and the file's L1-seat-004 moved again in the app
    await page.evaluate(id => window.__walkthrough!.viewer.furniture!.removePiece(id), PLANT);
    await page.evaluate(id => window.__host!.furniture!.setPlace!([id], { dx: 0, dy: -0.5 }), SEAT);
    await expect.poll(async () => { const r = (await saved(request)).pieceEdits ?? {}; return [r[PLANT] ?? null, !!r[SEAT]?.place]; }).toEqual([{ removed: true }, true]);
    await expect(status).toHaveText('Furniture saved');
    const seatNow = (await page.evaluate(id => window.__mse!.piece(id), SEAT))!;

    // Undo on the line: the other chair back to the drawing, the scene's base gone; the delete and the later move stay
    await page.getByTestId('max-send-undo').click();
    await expect(page.getByTestId('max-send-applied')).toHaveAttribute('data-undone', '');
    await expect(page.getByTestId('max-send-applied-text')).toHaveText('The 3ds Max file of 25 Nov 09:54 is undone · 1 box changed since: kept');
    await expect(page.getByTestId('max-send-undo')).toHaveCount(0);
    await expect.poll(async () => {
      const r = await saved(request);
      return [Object.keys(r.pieceEdits ?? {}).sort(), r.pieceEdits?.[PLANT] ?? null, r.maxScenes ?? {}];
    }).toEqual([[PLANT, SEAT].sort(), { removed: true }, {}]);
    await expect(status).toHaveText('Furniture saved');
    expect(await page.evaluate(id => window.__mse!.piece(id), SEAT)).toMatchObject({ x: seatNow.x, y: seatNow.y });
    const otherBack = (await page.evaluate(id => window.__mse!.piece(id), other))!;
    expect(Math.hypot(otherBack.x - otherMoved.x, otherBack.y - otherMoved.y)).toBeGreaterThan(0.1);
    expect(otherBack.placed).toBeUndefined();
    expect(await page.evaluate(id => window.__mse!.piece(id), 'L1-seat-002')).toMatchObject({ x: seat2.x, y: seat2.y });   // untouched all along

    // after a reload: as left
    await page.reload();
    await viewerReady(page, 2);
    await expect(page.getByTestId('max-send-applied')).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(window.__walkthrough!.viewer.getPieceEdits()))).toEqual([PLANT]);
    expect(await page.evaluate(id => window.__mse!.piece(id), SEAT)).toMatchObject({ x: seatNow.x, y: seatNow.y });
    expect(Math.hypot(seatNow.x - seat0.x, seatNow.y - seat0.y)).toBeGreaterThan(0.5);
  });

  test('a conflict: the app moved a box 3ds Max deleted; listed first with "App\'s"; ticked, the file is read again and Apply keeps the app\'s place (BEA-13)', async ({ page, request }) => {
    test.setTimeout(240_000);
    const cases = JSON.parse(readFileSync(sendFixture('cases.json'), 'utf8')) as { cases: { name: string; appRecord?: FurnitureEdits }[] };
    const appRecord = cases.cases.find(c => c.name === 'app-moved-max-deleted')!.appRecord!;
    const r = await request.put(SAVES, { data: { heights: {}, pieceEdits: appRecord.pieceEdits, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} } });
    expect(r.status()).toBe(200);
    const appPlace = (await saved(request)).pieceEdits![SEAT]!.place;
    expect(appPlace).toBeTruthy();
    const puts = recordPuts(page);
    const reads: Record<string, any>[] = [];
    page.on('request', q => { if (q.method() === 'POST' && new URL(q.url()).pathname === READ) reads.push(q.postDataJSON() as Record<string, any>); });
    await page.addInitScript(mseHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    expect((await page.evaluate(id => window.__mse!.piece(id), SEAT))!.placed).toBe(true);

    await pick(page, sendFixture('app-moved-max-deleted.json'));
    await expect(page.getByTestId('max-send-summary')).toContainText('1 conflict');
    const conflict = page.getByTestId('max-send-conflicts').getByTestId('max-send-row');
    await expect(conflict).toHaveCount(1);
    await expect(conflict).toHaveAttribute('data-id', SEAT);
    await expect(conflict).toHaveAttribute('data-group', 'conflict');
    const tick = page.getByTestId('max-send-keep-app');
    await expect(tick).toHaveAttribute('data-state', 'unchecked');
    // ticked: read again with keepApp
    await tick.click();
    await expect.poll(() => reads.length).toBe(2);
    expect(reads[1]!.keepApp).toEqual([await conflict.getAttribute('data-key')]);
    await expect(page.getByTestId('max-send-panel')).toHaveAttribute('data-phase', 'answer');
    await expect(page.getByTestId('max-send-keep-app')).toHaveAttribute('data-state', 'checked');
    await page.getByTestId('max-send-apply').click();
    await expect(page.getByTestId('max-send-applied')).toBeVisible();
    await expect.poll(() => puts.length).toBe(1);
    await expect(page.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    const rec = await saved(request);
    expect(rec.pieceEdits![SEAT]).toEqual({ place: appPlace });                      // the app's place, not deleted
    expect(Object.keys(rec.maxScenes ?? {})).toEqual([SCENE]);
    expect((await page.evaluate(id => window.__mse!.piece(id), SEAT))!.placed).toBe(true);
    expect(await page.evaluate(() => Object.keys(window.__walkthrough!.viewer.getPieceEdits()))).toEqual([]);
  });

  test('a height: a kind\'s height changed in 3ds Max is a height row; "take 3ds Max\'s" ticked, Apply saves it and the legend shows it; Undo on the line puts it back (BEA-13)', async ({ page, request }) => {
    test.setTimeout(240_000);
    await page.addInitScript(mseHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    await expect(heightBox(page, 'seat')).toHaveValue('450');
    await pick(page, sendFixture('height-changed.json'));
    const heights = page.getByTestId('max-send-heights');
    await expect(heights).toContainText('Chair / stool: 480 mm in 3ds Max, 450 mm in the app');
    const take = page.getByTestId('max-send-take-height');
    await expect(take).toHaveAttribute('data-kind', 'seat');
    await expect(take).toHaveAttribute('data-state', 'unchecked');
    await take.click();
    await expect(page.getByTestId('max-send-take-height')).toHaveAttribute('data-state', 'checked');
    await expect(page.getByTestId('max-send-panel')).toHaveAttribute('data-phase', 'answer');
    await page.getByTestId('max-send-apply').click();
    await expect(page.getByTestId('max-send-applied-text')).toHaveText(/^Applied the 3ds Max file of 25 Nov 09:44: \d+ changes?$/);
    await expect.poll(async () => (await saved(request)).heights).toEqual({ seat: 480 });
    await expect(page.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    await expect(heightBox(page, 'seat')).toHaveValue('480');
    // Undo on the line: the height back to the model's, saved
    await page.getByTestId('max-send-undo').click();
    await expect(page.getByTestId('max-send-applied')).toHaveAttribute('data-undone', '');
    await expect.poll(async () => (await saved(request)).heights).toEqual({});
    await expect(heightBox(page, 'seat')).toHaveValue('450');
    await expect(page.getByTestId('heights-status-text')).toHaveText('Furniture saved');
  });
});

// ------------------------------------------------------------------------------------------------- refused files, both arms
test('refused files say why and apply nothing: another project, units not metres, a later version (with its link), not a Send file (the API\'s sentence; the browser\'s own check) (BEA-13)', async ({ page, request }, testInfo) => {
  test.setTimeout(240_000);
  const puts = recordPuts(page);
  await page.goto(PAGE);
  await viewerReady(page, 2);
  const rev0 = (await saved(request)).revision;
  const error = page.getByTestId('max-send-error');
  for (const name of ['other-project.json', 'units-cm.json', 'later-version.json', 'not-a-send-file.json']) {
    // the API's own answer to the same file: the panel shows its sentence
    const file = JSON.parse(readFileSync(sendFixture(name), 'utf8')) as Record<string, unknown>;
    const answer = await request.post(READ, { data: { file } });
    expect(answer.status(), name).toBe(422);
    const { error: e } = (await answer.json()) as { error: { code: string; message: string; details?: { reason?: string; version?: number } } };
    await pick(page, sendFixture(name), 'problem');
    await expect(error, name).toContainText(e.message);
    await expect(page.getByTestId('max-send-apply')).toBeDisabled();
    await expect(page.getByTestId('max-send-summary')).toHaveCount(0);
    if (e.details?.reason === 'later-version') {
      await expect(page.getByTestId('max-send-open-version')).toHaveText(`Open v${e.details.version}`);
      await expect(page.getByTestId('max-send-open-version')).toHaveAttribute('href', `/projects/${P}/v/${e.details.version}`);
    }
    if (name === 'other-project.json') expect(e.details?.reason).toBe('other-project');
    if (name === 'units-cm.json') expect(e.details?.reason).toBe('not-metres');
    if (name === 'not-a-send-file.json') expect(e.code).toBe('invalid_max_send');
  }
  // a file that is not JSON at all: the browser's own check, nothing posted
  const junk = testInfo.outputPath('junk.json');
  writeFileSync(junk, 'this is not JSON');
  await pick(page, junk, 'problem');
  await expect(error).toHaveText('This is not a Send to walkthrough file');
  // Esc closes the panel while it has the keys (after a pick with the file chooser the file input has them)
  await page.getByTestId('max-send-file').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('max-send-panel')).toHaveCount(0);
  expect(puts).toEqual([]);
  expect((await saved(request)).revision).toBe(rev0);
});

// --------------------------------------------------------------------------------------------------------- the fake viewer
test.describe('the fake viewer', () => {
  test.skip(!FAKE_VIEWER, 'the fake viewer over the mock API (VITE_FAKE_VIEWER=1)');

  test('pick, Apply (one PUT with the file\'s record and the scene\'s base), the line and its Undo; outlines while the panel is open', async ({ page, request }) => {
    const puts = recordPuts(page);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    await pick(page, sendFixture('moved.json'));
    await expect(page.getByTestId('max-send-summary')).toContainText('1 moved');
    await expect(page.getByTestId('max-send-row')).toHaveCount(1);
    await expect(page.getByTestId('max-send-row')).toHaveAttribute('data-id', SEAT);
    await expect(page.locator('[data-wt=fake-outlines]')).not.toHaveAttribute('data-count', '0');
    await page.getByTestId('max-send-row').click();
    await expect(page.locator('[data-wt=fake-selected]')).toHaveAttribute('data-ids', SEAT);
    await page.getByTestId('max-send-apply').click();
    await expect(page.getByTestId('max-send-panel')).toHaveCount(0);
    await expect(page.locator('[data-wt=fake-outlines]')).toHaveAttribute('data-count', '0');
    await expect(page.getByTestId('max-send-applied-text')).toHaveText('Applied the 3ds Max file of 25 Nov 09:02: 1 change');
    await expect.poll(() => puts.length).toBe(1);
    expect(puts[0]!.body.pieceEdits[SEAT].place).toBeTruthy();
    expect(Object.keys(puts[0]!.body.maxScenes)).toEqual([SCENE]);
    await expect(page.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 1 changed');
    await page.getByTestId('max-send-undo').click();
    await expect(page.getByTestId('max-send-applied')).toHaveAttribute('data-undone', '');
    await expect.poll(() => puts.length).toBe(2);
    await expect.poll(async () => { const r = await saved(request); return [r.pieceEdits ?? {}, r.maxScenes ?? {}]; }).toEqual([{}, {}]);
    await expect(page.getByTestId('boxes-edited')).toHaveCount(0);
  });
});
