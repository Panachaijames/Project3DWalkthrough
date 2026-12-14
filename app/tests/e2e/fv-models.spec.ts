// Step FV7 (docs/fv/FV-DESIGN.md FV-7 item 3, FV-8, FV-9, FV-10; docs/contract-issues/FV7.md): the furniture models in the
// staff app, in headless Edge: the Library page's import, a model chosen for a kind and for a box on a furnished version, and
// the version's offline file with no network. Raw [data-wt=...] / [data-testid=...] selectors (lib/target.ts is frozen). The
// reader, the copies and the check are the harness's and the API's (FVA-1 - FVA-7); these specs prove the page, the real API and
// the viewer together.
//
// The real arm only (the real API on a freshly seeded temp store, the real viewer; skipped with the mock API or the fake
// viewer). Untimed: no frame rate is read; a check waits for the state it wants. The synthetic GLBs are made by
// tools/fv/make-test-glb.mjs into the run's temp folder (nothing is read from the owner's files).
//   * import (FVA-8 page part, FVA-10): chair-12k.glb (12,000 triangles, 3 materials) added through the page's file input: the
//     size and the original's triangles shown, the copies made in the page (every piece and close up, each with its check),
//     the model added with a hostile name (it stays text: no element, no dialog), saved (the API's library holds it; the
//     original is never served, the copies are plain GLBs), listed after a reload; the four refused files (an external uri,
//     a second buffer's uri, Draco, not a GLB) each say why and make nothing.
//   * choose (FVA-8, FVA-10): a small model in the library, bank v2: chosen on the card for one box and for its kind; the
//     viewer's test hook says which box shows it (state "shown", the level that chose it); saved (the record's
//     `modelChoices`); after a reload still shown; the hostile model name stays text on the card.
//   * offline (FVA-10): the version's offline file, fetched from its download URL (the API given this run's viewer template),
//     opened from disk with every other request refused: the models shown, the looks and the views set through the API first.
// Every test starts and ends with the shared reset of the record (web-kit RESET_BODY plus the FV members) and with no model
// in the library (the card changes when the library has one; other specs count on none).
//
// Runs (Git Bash, from app/; FV7's row: web 5797, API 8797, %TEMP%\wt-fv7). The real arm needs the offline template of the
// viewer as it is now, given to the API (nobody writes dist/ while the batch is open):
//   npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$TEMP/wt-fv7/offline-template"
//   WT_WEB_PORT=5797 WT_API_PORT=8797 WT_TMP="$TEMP/wt-fv7" WT_SKIP_STORE_CHECK=1 \
//   WALKTHROUGH_DATA_DIR="$TEMP/wt-fv7/data" WALKTHROUGH_CACHE_DIR="$TEMP/wt-fv7/cache" \
//   WALKTHROUGH_OFFLINE_TEMPLATE="$TEMP/wt-fv7/offline-template/viewer-template.html" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/fv-models.spec.ts
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { backend, FAKE_VIEWER, MOCK_API, RESET_BODY, useApi, viewerReady } from '../../apps/web/test/e2e/web-kit';
import { APP, TARGET, TMP } from './lib/target';

/* eslint-disable @typescript-eslint/no-explicit-any */

const P = 'bank-sampeng';
const N = 2;
const PAGE = `/projects/${P}/v/${N}`;
const SAVES = `/api/projects/${P}/versions/${N}/furniture-heights`;
/** The seated boxes of bank v2: one to choose a model for, and another of the same kind. */
const SEAT = 'L1-seat-004';
const SEAT2 = 'L1-seat-005';
/** A model's hostile name: HTML, quotes, a backslash, a spreadsheet formula (60 characters at most). */
const HOSTILE = `<img src=x onerror=alert(1)> "q" \\ =cmd|' /C calc'!A0`;
/** The real API and the real viewer (the integration run). */
const REAL = !MOCK_API && !FAKE_VIEWER;
const FULL_RESET = { ...RESET_BODY, modelChoices: {}, looks: {}, views: [], finishes: null, light: null, lightKindEdits: null };
const FIXT = path.join(TMP, 'fv-models-fixt');
/** Why the page's own reader refuses each of the tool's refused files (the facts file words the Python reader's reasons). */
const WHY: Record<string, string> = {
  'refused-external-uri.glb': 'image 0 names a uri: nothing outside the file may be read',
  'refused-external-buffer.glb': 'buffer 1 names a uri: nothing outside the file may be read',
  'refused-draco.glb': 'it requires the extension KHR_draco_mesh_compression',
  'refused-not-a-glb.glb': "it does not start with 'glTF'",
};

interface GlbFacts { files: { file: string; triangles?: number; refused?: string; sha1: string; sizeWidthDepthHeightMm?: number[] }[] }
interface FvmWindow {
  info(id: string): { key: string; name: string | null; from: string; state: string } | null;
  /** The triangles of the model copies on screen. */
  shownTriangles(): number;
  /** The distinct sRGB colours of a look group's runs (0 walls) in the merged meshes, 'rrggbb'. */
  lookColours(group: number): string[];
  /** The pieces of a kind: their ids. */
  ofKind(kind: string): string[];
}
declare global {
  interface Window { __fvm?: FvmWindow }
}

/** Installed in a page before its scripts (addInitScript): every function reads the test hook when it is called. */
function fvmHelpers(): void {
  const w = window as any;
  w.__fvm = {
    info(id: string) { const i = w.__host?.models?.infoOf?.(id); return i ? { key: i.key, name: i.name, from: i.from, state: i.state } : null; },
    shownTriangles() { return w.__host?.models?.shown?.().triangles ?? 0; },
    lookColours(group: number): string[] {
      const THREE = w.__walkthrough.THREE, seen = new Set<string>();
      for (const f of w.__host.floors) {
        f.group.traverse((m: any) => {
          const runs = m.userData?.wtvLookRuns, col = m.geometry?.attributes?.color;
          if (!m.isMesh || !runs || !col) return;
          for (let i = 0; i + 2 < runs.length; i += 3) {
            if (runs[i] !== group || runs[i + 2] < 1) continue;
            for (const v of [runs[i + 1], runs[i + 1] + runs[i + 2] - 1]) seen.add(new THREE.Color().setRGB(col.getX(v), col.getY(v), col.getZ(v)).getHexString());
          }
        });
      }
      return [...seen];
    },
    ofKind(kind: string) { return w.__host.furniture.pieces().filter((p: any) => p.kind === kind).map((p: any) => p.id); },
  } satisfies FvmWindow;
}

async function resetRecord(request: APIRequestContext): Promise<void> {
  const r = await request.put(SAVES, { data: FULL_RESET });
  expect(r.status(), 'reset the record').toBe(200);
}
/** Every model out of the library (the library is this run's own; the seeded one has none). */
async function emptyLibrary(request: APIRequestContext): Promise<void> {
  const lib = await (await request.get('/api/library')).json();
  for (const m of lib.models ?? []) {
    const r = await request.delete(`/api/library/models/${m.key}`);
    expect([200, 204], `delete ${m.key}`).toContain(r.status());
  }
}
async function record(request: APIRequestContext): Promise<any> {
  const r = await request.get(SAVES);
  expect(r.status(), 'the saved record').toBe(200);
  return r.json();
}
/** Fails the test on any dialog (alert, confirm): text typed by staff must never run. */
function noDialogs(page: Page): string[] {
  const seen: string[] = [];
  page.on('dialog', d => { seen.push(d.message()); void d.dismiss(); });
  return seen;
}
const num = (text: string | null) => Number((text ?? '').replace(/[^\d]/g, ''));

/**
 * A model added as staff do: the Library page, Add a model, the file in the file input, the name and kind, Make the copies, Add
 * to the library. Returns the model's key (the panel it opens).
 */
async function importModel(page: Page, file: string, name: string, kind: string): Promise<string> {
  await page.goto('/library');
  await page.getByTestId('library-add').click();
  await page.getByTestId('import-file').setInputFiles(file);
  await expect(page.getByTestId('import-size')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('import-name').fill(name);
  await page.getByTestId('import-kind').selectOption(kind);
  await page.getByTestId('import-make').click();
  await expect(page.getByTestId('import-previews')).toBeVisible({ timeout: 180_000 });
  await page.getByTestId('import-add').click();
  const panel = page.getByTestId('model-panel');
  await expect(panel).toBeVisible({ timeout: 60_000 });
  return (await panel.getAttribute('data-key'))!;
}

test.skip(TARGET === 'prototype', 'the staff app (E2E_TARGET=app)');
useApi();

test.describe('the real API and viewer', () => {
  test.skip(!REAL, 'the real API and the real viewer (WT_SERVE with api, VITE_FAKE_VIEWER unset)');
  test.use({ viewport: { width: 1366, height: 768 } });

  let facts: GlbFacts;
  const glb = (name: string) => path.join(FIXT, name);
  test.beforeAll(() => {
    execFileSync(process.execPath, [path.join(APP, 'tools', 'fv', 'make-test-glb.mjs'), '--out', FIXT], { cwd: APP, stdio: 'ignore' });
    facts = JSON.parse(readFileSync(glb('glb-facts.json'), 'utf8')) as GlbFacts;
  });
  test.beforeEach(async ({ request }) => { await resetRecord(request); await emptyLibrary(request); });
  test.afterEach(async ({ request }) => { await resetRecord(request); await emptyLibrary(request); });

  // ------------------------------------------------------------------------------------------------------------ import
  test('Library page: a GLB added through the file input (numbers shown, copies made, saved, listed after a reload, the original never served); the refused files say why; a hostile name stays text (FVA-8, FVA-10)', async ({ page, request }) => {
    test.setTimeout(420_000);
    const dialogs = noDialogs(page);
    await page.goto('/library');
    await expect(page.getByTestId('library-empty')).toBeVisible();
    await page.getByTestId('library-add').click();
    await expect(page.getByTestId('import-panel')).toBeVisible();

    // the refused files: each says why, none gets a frame to work on
    const refused = facts.files.filter(f => f.refused);
    expect(refused.length).toBe(4);
    for (const f of refused) {
      await page.getByTestId('import-file').setInputFiles(glb(f.file));
      const note = page.getByTestId('import-error');
      await expect(note, f.file).toContainText("Can't import this file: ");
      await expect(note, f.file).toContainText(WHY[f.file]!);
      await expect(page.getByTestId('import-size')).toHaveCount(0);
      await expect(page.getByTestId('import-make')).toHaveCount(0);
    }

    // the chair: the numbers
    const chair = facts.files.find(f => f.file === 'chair-12k.glb')!;
    await page.getByTestId('import-file').setInputFiles(glb('chair-12k.glb'));
    await expect(page.getByTestId('import-error')).toHaveCount(0);
    const size = page.getByTestId('import-size');
    await expect(size).toBeVisible({ timeout: 60_000 });
    for (const mm of chair.sizeWidthDepthHeightMm!) await expect(size).toContainText(String(mm));
    await page.getByTestId('import-name').fill(HOSTILE);
    await page.getByTestId('import-kind').selectOption('seat');
    const budget = (await page.getByTestId('import-budget').textContent())!.match(/(\d[\d,]*) \/ (\d[\d,]*)/)!;
    const [pieceBudget, closeBudget] = [num(budget[1]!), num(budget[2]!)];
    await page.getByTestId('import-make').click();
    await expect(page.getByTestId('import-previews')).toBeVisible({ timeout: 180_000 });
    await expect(page.locator('[data-testid=import-preview-original] [data-testid=preview-triangles]')).toHaveText('12,000 triangles');
    const piece = num(await page.locator('[data-testid=import-preview-piece] [data-testid=preview-triangles]').textContent());
    const close = num(await page.locator('[data-testid=import-preview-close] [data-testid=preview-triangles]').textContent());
    expect(piece).toBeGreaterThan(0);
    expect(piece).toBeLessThanOrEqual(pieceBudget * 3);                  // the kind's number, up to three times it when the check needed it
    expect(close).toBeLessThanOrEqual(closeBudget * 3);
    expect(piece).toBeLessThan(12_000);
    await expect(page.locator('[data-testid=import-preview-piece] [data-testid=preview-check]')).not.toBeEmpty();
    await expect(page.locator('[data-testid=import-preview-close] [data-testid=preview-check]')).not.toBeEmpty();

    // added: the model's panel, then the list
    await page.getByTestId('import-add').click();
    const panel = page.getByTestId('model-panel');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    const key = (await panel.getAttribute('data-key'))!;
    expect(key).toBe(`m${chair.sha1.slice(0, 12)}`);                    // 'm' + the first 12 hex of the original's sha1
    await expect(page.getByTestId('model-title')).toHaveText(HOSTILE);
    await expect(page.getByTestId('model-original')).toContainText('chair-12k.glb');
    await expect(page.getByTestId('model-original')).toContainText('12,000 triangles');
    await expect(page.getByTestId('copy-piece')).toBeVisible();
    await expect(page.getByTestId('library-count')).toHaveText('1 model');
    await expect(page.getByTestId('library-row')).toHaveCount(1);
    await expect(page.getByTestId('row-name')).toHaveText(HOSTILE);
    await expect(page.getByTestId('row-triangles')).toHaveText(`${piece.toLocaleString('en-US')} / ${close.toLocaleString('en-US')}`);

    // saved: the API's library holds it; the original is never served, the copies are plain GLBs
    const lib = await (await request.get('/api/library')).json();
    expect(lib.models).toHaveLength(1);
    const m = lib.models[0];
    expect(m).toMatchObject({ key, name: HOSTILE, kind: 'seat', original: { sha1: chair.sha1, format: 'glb', triangles: 12_000 } });
    expect(m.copies.piece.triangles).toBe(piece);
    expect([...m.size].map((v: number) => Math.round(v)).sort((a, b) => a - b)).toEqual([...chair.sizeWidthDepthHeightMm!].sort((a, b) => a - b));
    expect((await request.get(`/api/library/blobs/${m.original.sha1}`)).status()).toBe(404);
    for (const copy of [m.copies.piece, m.copies.close]) {
      const r = await request.get(`/api/library/blobs/${copy.sha1}`);
      expect(r.status()).toBe(200);
      expect((await r.body()).subarray(0, 4).toString('latin1')).toBe('glTF');
    }

    // after a reload it is listed, the hostile name as text
    await page.reload();
    await expect(page.getByTestId('library-row')).toHaveCount(1);
    await expect(page.getByTestId('row-name')).toHaveText(HOSTILE);
    await expect(page.locator('[data-testid=library-list] img')).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  // ------------------------------------------------------------------------------------------------------------ choose
  test('a model chosen on the card for one box and for its kind: the viewer shows it, saved, after a reload too; a hostile model name stays text (FVA-8, FVA-10)', async ({ page, request }) => {
    test.setTimeout(420_000);
    const dialogs = noDialogs(page);
    await page.addInitScript(fvmHelpers);
    const key = await importModel(page, glb('tiny.glb'), HOSTILE, 'seat');

    await page.goto(PAGE);
    await viewerReady(page, 2);
    await expect.poll(() => page.evaluate(() => window.__host!.models!.library!().length)).toBe(1);
    expect(await page.evaluate(() => window.__fvm!.shownTriangles())).toBe(0);
    // another box of the same kind to see the kind's choice on
    const seats = await page.evaluate(() => window.__fvm!.ofKind('seat'));
    expect(seats).toContain(SEAT);
    expect(seats).toContain(SEAT2);

    // one box: the card's Model row, "This box"
    await page.evaluate(id => window.__host!.furniture!.select!([id]), SEAT);
    const card = page.locator('[data-wt=box-card]');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-wt=box-model-line]')).toContainText('Model: Box');
    await card.locator('[data-wt=box-model-target]').selectOption('pieces');
    await card.locator('[data-wt=box-model-select]').selectOption({ label: HOSTILE });
    await expect.poll(() => page.evaluate(id => window.__fvm!.info(id), SEAT)).toMatchObject({ key, from: 'piece', state: 'shown', name: HOSTILE });
    expect(await page.evaluate(id => window.__fvm!.info(id)?.state, SEAT2)).not.toBe('shown');       // the other seat is still its box
    expect(await page.evaluate(() => window.__fvm!.shownTriangles())).toBeGreaterThan(0);
    await expect(card.locator('[data-wt=box-model-line]')).toContainText('chosen for this box');
    await expect(card.locator('img')).toHaveCount(0);                                                 // the name is text
    await expect.poll(async () => (await record(request)).modelChoices?.pieces).toEqual({ [SEAT]: key });

    // its kind: every seat shows it
    await card.locator('[data-wt=box-model-target]').selectOption('kind');
    await card.locator('[data-wt=box-model-select]').selectOption({ label: HOSTILE });
    await expect.poll(() => page.evaluate(id => window.__fvm!.info(id), SEAT2)).toMatchObject({ key, from: 'kind', state: 'shown' });
    await expect.poll(async () => (await record(request)).modelChoices).toEqual({ pieces: { [SEAT]: key }, kinds: { seat: key } });

    // after a reload still shown (both levels), the card still says so
    await page.reload();
    await viewerReady(page, 2);
    await expect.poll(() => page.evaluate(id => window.__fvm!.info(id), SEAT)).toMatchObject({ key, from: 'piece', state: 'shown' });
    await expect.poll(() => page.evaluate(id => window.__fvm!.info(id), SEAT2)).toMatchObject({ key, from: 'kind', state: 'shown' });
    await page.evaluate(id => window.__host!.furniture!.select!([id]), SEAT2);
    await expect(page.locator('[data-wt=box-card] [data-wt=box-model-line]')).toContainText('chosen for its kind');
    await expect(page.locator('[data-wt=box-card] [data-wt=box-model-select] option', { hasText: HOSTILE }).first()).toHaveCount(1);

    // back to the box for the kind: the seat that follows the kind shows its box again, the saved one still shows its model
    await page.locator('[data-wt=box-card] [data-wt=box-model-target]').selectOption('kind');
    await page.locator('[data-wt=box-card] [data-wt=box-model-select]').selectOption('box');
    await expect.poll(() => page.evaluate(id => window.__fvm!.info(id), SEAT2)).toMatchObject({ key: 'box', state: 'box' });
    await expect.poll(() => page.evaluate(id => window.__fvm!.info(id), SEAT)).toMatchObject({ key, state: 'shown' });
    expect(dialogs).toEqual([]);
  });

  // ----------------------------------------------------------------------------------------------------------- offline
  test('the version\'s offline file, opened from disk with no network, shows the model, the looks and the views (FVA-10)', async ({ page, request }, testInfo) => {
    test.setTimeout(420_000);
    const key = await importModel(page, glb('tiny.glb'), 'FV tiny stool', 'seat');
    // what staff saved, set through the API: the kind's model, a wall colour, one saved view
    const view = { id: 'v1', name: 'FV offline view', mode: 'orbit', floor: 'L1', floors: 'all', at: [10.5, -10.5, 20.5], yaw: 10.5, pitch: -30.5, target: [0.5, 0.5, 0.5], lens: 35.5 };
    const put = await request.put(SAVES, { data: { ...RESET_BODY, modelChoices: { kinds: { seat: key } }, looks: { walls: '#16a085' }, views: [view] } });
    expect(put.status(), await put.text()).toBe(200);
    const saved = await record(request);
    expect(saved.modelChoices).toEqual({ kinds: { seat: key } });
    expect(saved.looks).toEqual({ walls: '#16a085' });
    expect(saved.views).toHaveLength(1);

    // the file as the Downloads menu's link serves it
    const info = (await backend(request).version(P, N)).downloads.offlineHtml!;
    const r = await request.get(info.url);
    expect(r.status(), 'the offline download').toBe(200);
    const file = testInfo.outputPath(info.fileName);
    writeFileSync(file, await r.body());

    // opened from disk in a new page of the same browser: every other request refused
    const client = await page.context().newPage();
    await client.addInitScript(fvmHelpers);
    const refusedNet: string[] = [];
    await client.route(/^(?!file:|data:|blob:)/i, route => { refusedNet.push(route.request().url()); return route.abort('blockedbyclient'); });
    await client.goto(`${pathToFileURL(file).href}?build=0&nodownload=1&test=1`);
    await client.waitForFunction(() => !!window.__walkthrough?.viewer, undefined, { timeout: 60_000 });
    await client.evaluate(() => window.__walkthrough!.viewer.ready);
    // the model: the kind's seats show it
    await expect.poll(() => client.evaluate(id => window.__fvm!.info(id), SEAT), { timeout: 60_000 }).toMatchObject({ key, from: 'kind', state: 'shown', name: 'FV tiny stool' });
    await expect.poll(() => client.evaluate(id => window.__fvm!.info(id), SEAT2)).toMatchObject({ key, state: 'shown' });
    expect(await client.evaluate(() => window.__fvm!.shownTriangles())).toBeGreaterThan(0);
    // the looks: the walls are the saved colour
    await expect.poll(() => client.evaluate(() => window.__fvm!.lookColours(0))).toEqual(['16a085']);
    // the views: read only, with Present
    await expect(client.locator('[data-wt=views] [data-wt=view-go]')).toHaveText(['FV offline view']);
    await expect(client.locator('[data-wt=view-save]')).toHaveCount(0);
    await expect(client.locator('[data-wt=present]')).toBeVisible();
    expect(refusedNet).toEqual([]);                                  // nothing asked for the network
    await client.close();
  });
});
