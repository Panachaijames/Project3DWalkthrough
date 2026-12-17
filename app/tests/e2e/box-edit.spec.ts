// Step BE4 (docs/boxes/BE-DESIGN.md BE-2.2 - 2.7, BE-5, BE-11.2; docs/contract-issues/BE4.md): editing the furniture boxes
// in the staff app, in headless Edge. Raw [data-wt=...] / [data-testid=...] selectors (lib/target.ts is frozen). The viewer's
// own pointer recipes (Shift+click, the Alt frame, every Ctrl+Z of BEA-3) are the harness's (packages/viewer/test/harness/
// furniture/box-edit.spec.ts); these specs prove the page, the saver, the real API and the files together.
//
// The real arm (the real API on a freshly seeded temp store, the real viewer; skipped with the mock API or the fake viewer),
// at 1366 x 768:
//   * kind (BEA-2): a kind renamed by a real double-click in the legend and recoloured from its palette; the boxes and the
//     card follow; saved (one record, every key in the PUT); after a reload too; the CSV's kind_label and the 3ds Max
//     script's material colour and spinner caption follow (every other line as before); a rename in the next visit undone
//     by Ctrl+Z.
//   * card (BEA-3, BEA-4, BEA-6, BEA-8, BEA-19): one box picked by a real click; a hostile name stays text; a re-kind that
//     changes what stands on it asks first; Move mode with a real drag; a turn; each saved at once and counted in the app
//     bar; Ctrl+Z undoes each in order with the saves in between (an answer that means the same keeps the undo stack); the
//     name again: after a reload it is on the card, in the CSV's name column and escaped in the 3ds Max object's name.
//   * add (BEA-5, BEA-14): Add box by a real click and by a real drag on a floor; its kind picked, its sides typed, turned on
//     the card; a click on a box in add mode selects it; it stops Walk (a knee-high ray) and is a collider; saved; in the
//     CSV ("added by hand"), the 3ds Max script (a box line each before the wtMarkAll line, the drawn lines as before) and
//     the offline file (made after a kind's rename and colour, a name, a move and a delete too), which shows every edit,
//     draws the added boxes only at the end of its build replay, has no edit control and gives the API's CSV; after a
//     reload as saved.
//   * fit (BEA-16): the staff panel at 1366 x 768 with the Add box line, two added kinds and the deleted boxes' line; the app
//     bar's counts on screen.
//   * two tabs (BEA-8): a box added in each at once gets two numbers (the second tab's PUT meets a 412 and its merge mints
//     its box again), a kind renamed in one: all saved, and each tab shows the other's.
// The mock arm (the fake viewer, VITE_FAKE_VIEWER=1, over the mock API): the fake controls' edits go in one PUT with every
// key, the app bar counts them, the fake undo sends the record back.
// Every test starts and ends with the shared reset (web-kit resetHeights: every key sent empty; lastAdded never goes down,
// so no test counts on the number an added box or kind gets). The files are fetched from the version detail's download
// URLs (fetchFile), the links the Downloads menu has; the menu itself is web.spec.ts's and box-delete.spec.ts's.
//
// Runs (Git Bash, from app/; BE4's row: web 5784, API 8784, %TEMP%\wt-be4). The real arm needs the offline template of the
// viewer as it is now, given to the API (nobody writes dist/ while the batch is open):
//   npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$TEMP/wt-be4/offline-template"
//   WT_WEB_PORT=5784 WT_API_PORT=8784 WT_TMP="$TEMP/wt-be4" WT_SKIP_STORE_CHECK=1 \
//   WALKTHROUGH_DATA_DIR="$TEMP/wt-be4/data" WALKTHROUGH_CACHE_DIR="$TEMP/wt-be4/cache" \
//   WALKTHROUGH_OFFLINE_TEMPLATE="$TEMP/wt-be4/offline-template/viewer-template.html" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/box-edit.spec.ts
// The mock arm:
//   WT_WEB_PORT=5784 WT_API_PORT=8784 WT_TMP="$TEMP/wt-be4" WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1 \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/box-edit.spec.ts
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import type { FurnitureEdits, PieceEdit } from '../../packages/viewer/src/contracts';
import { backend, FAKE_VIEWER, MOCK_API, offlinePayload, useApi, viewerReady } from '../../apps/web/test/e2e/web-kit';
import { TARGET } from './lib/target';

/* eslint-disable @typescript-eslint/no-explicit-any */

const P = 'bank-sampeng';
const N = 2;
const PAGE = `/projects/${P}/v/${N}`;
const SAVES = `/api/projects/${P}/versions/${N}/furniture-heights`;
/** The bank v2's working table L1-table-005 carries the computer L1-computer-001 (box-delete.spec.ts). */
const TABLE = 'L1-table-005';
const ON_TABLE = 'L1-computer-001';
const PLANT = 'L1-plant-001';
const ATM = 'L1-atm-001';
/** BEA-4's hostile name: quotes, a backslash, HTML, a spreadsheet formula. */
const HOSTILE = `" \\ <img src=x onerror=alert(1)> =cmd|' /C calc'!A0`;
/** The real API and the real viewer (the integration run). */
const REAL = !MOCK_API && !FAKE_VIEWER;
/** Every member a step BE PUT carries while the tab's edits hold more than deletions (BE-8.1). */
const ALL_KEYS = ['addedBoxes', 'addedKinds', 'heights', 'kindEdits', 'lastAdded', 'maxScenes', 'pieceEdits'];

interface KneeRay { floor: string; x: number; y: number; dx: number; dy: number; d: number; name: string }
interface PieceLook {
  id: string; floor: string; kind: string; x: number; y: number; rot: number; w: number; d: number;
  on?: string | null; name?: string; added?: 'app' | 'max'; placed?: true; follows?: string; visible?: boolean; blocking?: boolean;
}
interface PlateSpot { at: [number, number]; x: number; y: number }
/** What the checks read in the staff page through the viewer's test hook (beeHelpers). */
interface Bee {
  frames(n?: number): Promise<void>;
  piece(id: string): PieceLook | null;
  ids(): string[];
  selected(): string[];
  /** Only the box's floor shown, the Orbit camera above the box looking down at it. */
  above(id: string): Promise<void>;
  /** Only the floor shown, the Orbit camera high above the middle of its furniture. */
  topView(floor: string): Promise<void>;
  /** A client point on the box's top where the camera's ray meets that box first, on the canvas itself; or null. */
  spot(id: string): [number, number] | null;
  /**
   * A client point over the floor's plate, the first thing its ray meets, with no box within 1.2 m, clear of the side panel,
   * the card and the given points; with `drag`, the points `drag` px either way must be on the plate too. Or null.
   */
  plate(floor: string, avoid: [number, number][], drag?: [number, number]): PlateSpot | null;
  /** The box's material colour, 'rrggbb'. */
  colourOf(id: string): string;
  /** The box is one of its floor's Walk colliders. */
  collider(id: string): boolean;
  /** A level ray at knee height (0.45 m) from beside the box towards it that meets that box first; or null. */
  knee(id: string): KneeRay | null;
  /** A canvas point (no overlay on it) right of the side panel. */
  canvasSpot(): [number, number] | null;
}
declare global {
  interface Window { __bee?: Bee }
}

/** Installed in a page before its scripts (addInitScript): every function reads the test hook when it is called. */
function beeHelpers(): void {
  const w = window as any;
  const showing = (o: any): boolean => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };
  const host = () => w.__host;
  const furn = () => w.__host.furniture;
  const piece = (id: string) => furn().pieces().find((q: any) => q.id === id) ?? null;
  const canvas = (): HTMLCanvasElement => document.querySelector('[data-wt=root] canvas') as HTMLCanvasElement;
  const frames = (n = 2) => new Promise<void>(resolve => {
    const step = (k: number) => { if (k <= 0) resolve(); else requestAnimationFrame(() => step(k - 1)); };
    step(n);
  });
  // what the viewer's own pick looks through (furniture/pick.ts): the boxes drawn and what hides them
  const targets = () => {
    const boxes = furn().pieces().map((p: any) => furn().meshOf(p.id)).filter((m: any) => m && showing(m));
    const hides = host().floors.filter((f: any) => showing(f.group)).flatMap((f: any) => f.colliders.concat(f.walkables))
      .filter((m: any) => {
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        return !String(m.name).startsWith('furn:') && !!mat && mat.visible !== false && !mat.transparent && showing(m);
      });
    return [...boxes, ...hides];
  };
  const place = async (target: any, want: any) => {
    const h = host();
    for (let i = 0; i < 10; i++) {                                   // until the camera stays where it was put
      h.controls.target.copy(target);
      h.camera.position.copy(want);
      h.controls.update();
      h.camera.updateMatrixWorld();
      await frames();
      if (i > 0 && h.camera.position.distanceTo(want) < 1e-3) return;
    }
  };
  w.__bee = {
    frames,
    piece(id: string) { const p = piece(id); return p ? JSON.parse(JSON.stringify(p)) : null; },
    ids: () => furn().pieces().map((p: any) => p.id),
    selected: () => furn().selected(),
    async above(id: string) {
      const m = furn().meshOf(id), V3 = w.__walkthrough.THREE.Vector3;
      w.__walkthrough.viewer.showFloors(piece(id).floor);
      m.updateWorldMatrix(true, false);
      const c = new V3().setFromMatrixPosition(m.matrixWorld);
      await place(c, new V3(c.x, c.y + 10, c.z + 1.5));
    },
    async topView(floor: string) {
      const V3 = w.__walkthrough.THREE.Vector3, fl = host().floors.find((f: any) => f.key === floor);
      w.__walkthrough.viewer.showFloors(floor);
      const ps = furn().pieces().filter((p: any) => p.floor === floor);
      const xs = ps.map((p: any) => p.x), ys = ps.map((p: any) => p.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, lv = fl.modelLevel ?? 0;
      await place(new V3(cx, lv, -cy), new V3(cx, lv + 24, -cy + 2));
    },
    spot(id: string): [number, number] | null {
      const THREE = w.__walkthrough.THREE, cam = host().camera, m = furn().meshOf(id), cv = canvas(), r = cv.getBoundingClientRect();
      m.updateWorldMatrix(true, false);
      cam.updateMatrixWorld();
      const ray = new THREE.Raycaster(), list = targets();
      const local = [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25], [0.35, 0.3], [-0.35, 0.3], [0.35, -0.3], [-0.35, -0.3], [0.4, 0], [-0.4, 0]];
      for (const [a, b] of local) {
        const ndc = m.localToWorld(new THREE.Vector3(a, 1, b)).project(cam);   // the unit box's top is y = 1
        if (Math.abs(ndc.x) > 0.95 || Math.abs(ndc.y) > 0.95) continue;
        ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), cam);
        if (ray.intersectObjects(list, false)[0]?.object !== m) continue;
        const x = r.left + (ndc.x + 1) / 2 * r.width, y = r.top + (1 - ndc.y) / 2 * r.height;
        if (document.elementFromPoint(x, y) === cv) return [x, y];
      }
      return null;
    },
    plate(floor: string, avoid: [number, number][], drag?: [number, number]): PlateSpot | null {
      const THREE = w.__walkthrough.THREE, h = host(), cam = h.camera, cv = canvas(), r = cv.getBoundingClientRect();
      const fl = h.floors.find((f: any) => f.key === floor), list = targets(), ray = new THREE.Raycaster();
      const centres = furn().pieces().filter((p: any) => p.floor === floor).map((p: any) => [p.x, p.y]);
      cam.updateMatrixWorld();
      const onPlate = (x: number, y: number) => {
        if (document.elementFromPoint(x, y) !== cv) return null;
        ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), cam);
        const hit = ray.intersectObjects(list, false)[0];
        if (!hit || !fl.walkables.includes(hit.object)) return null;
        const mx = hit.point.x, my = -hit.point.z;
        return centres.some(([px, py]: number[]) => Math.hypot(px! - mx, py! - my) < 1.2) ? null : { x: mx, y: my };
      };
      for (let y = r.top + 90; y < r.bottom - 100; y += 24) {
        for (let x = r.left + 420; x < r.right - 340; x += 24) {
          if (avoid.some(a => Math.hypot(a[0] - x, a[1] - y) < 110)) continue;
          const at = onPlate(x, y);
          if (!at) continue;
          if (drag && (!onPlate(x - drag[0], y - drag[1]) || !onPlate(x + drag[0], y + drag[1]))) continue;
          return { at: [x, y], x: at.x, y: at.y };
        }
      }
      return null;
    },
    colourOf(id: string) {
      const m = furn().meshOf(id), mat = Array.isArray(m.material) ? m.material[0] : m.material;
      return mat.color.getHexString();
    },
    collider(id: string) {
      const fl = host().floors.find((f: any) => f.key === piece(id).floor);
      return fl.colliders.includes(furn().meshOf(id));
    },
    knee(id: string) {
      const p = piece(id), rot = p.rot * Math.PI / 180, name = furn().meshOf(id).name;
      const along: [number, number] = [Math.cos(rot), Math.sin(rot)], across: [number, number] = [Math.sin(rot), -Math.cos(rot)];
      for (const [ax, half] of [[across, p.d / 2], [along, p.w / 2]] as [[number, number], number][]) {
        for (const sgn of [1, -1]) {
          const x = p.x + sgn * ax[0] * (half + 0.6), y = p.y + sgn * ax[1] * (half + 0.6), dx = -sgn * ax[0], dy = -sgn * ax[1];
          const hit = host().rayHit(p.floor, x, y, 0.45, dx, dy, 3);
          if (hit && hit.name === name) return { floor: p.floor, x, y, dx, dy, d: hit.d, name };
        }
      }
      return null;
    },
    canvasSpot(): [number, number] | null {
      const cv = canvas(), r = cv.getBoundingClientRect();
      for (const [fx, fy] of [[0.6, 0.3], [0.65, 0.6], [0.55, 0.5], [0.7, 0.4], [0.6, 0.75]]) {
        const x = r.left + fx! * r.width, y = r.top + fy! * r.height;
        if (document.elementFromPoint(x, y) === cv) return [x, y];
      }
      return null;
    },
  } satisfies Bee;
}

/** The bodies of the furniture saves the page sends, in order. */
function recordPuts(page: Page): Record<string, unknown>[] {
  const puts: Record<string, unknown>[] = [];
  page.on('request', r => {
    if (r.method() === 'PUT' && new URL(r.url()).pathname === SAVES) puts.push(r.postDataJSON() as Record<string, unknown>);
  });
  return puts;
}

/**
 * A download of the version, fetched as the Downloads menu's link does: the version detail's URL through the web origin's
 * /api proxy, saved under the test's output folder. The menu itself is web.spec.ts's and box-delete.spec.ts's: Edge's own
 * downloads flyout, which opens after a download, can close a menu opened right after it (BE4.md section 3).
 */
async function fetchFile(request: APIRequestContext, key: 'maxScript' | 'furnitureCsv' | 'offlineHtml', testInfo: TestInfo): Promise<{ file: string; bytes: Buffer }> {
  const info = (await backend(request).version(P, N)).downloads[key]!;
  const r = await request.get(info.url);
  expect(r.status(), `the ${key} download`).toBe(200);
  const bytes = await r.body();
  const file = testInfo.outputPath(info.fileName);
  writeFileSync(file, bytes);
  return { file, bytes };
}

/** Fails the test on any dialog (alert, confirm): text typed by staff must never run. */
function noDialogs(page: Page): string[] {
  const seen: string[] = [];
  page.on('dialog', d => { seen.push(d.message()); void d.dismiss(); });
  return seen;
}

/** The furnBox lines of a 3ds Max script: the Max object name, the piece id, the kind and the whole line, in order. */
function furnBoxes(script: Buffer, prefix: string): { name: string; id: string; kind: string; line: string }[] {
  const line = new RegExp(`^    ${prefix}_furnBox "([^"]*)" "([^"]*)" \\d+ "([^"]*)" `);
  const out: { name: string; id: string; kind: string; line: string }[] = [];
  for (const text of script.toString('latin1').split('\r\n')) {
    const m = line.exec(text);
    if (m) out.push({ kind: m[1]!, name: m[2]!, id: m[3]!, line: text });
  }
  return out;
}

/** RFC 4180 as furniture_csv.field: a field with a comma, a double quote, CR or LF in double quotes, inner quotes doubled. */
const csvField = (s: string) => (/[,"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
/** The CSV's rows (the BOM taken off; the text after the last CRLF is empty). */
const csvRows = (bytes: Buffer) => bytes.toString('utf8').replace(/^\uFEFF/, '').split('\r\n');

/** Takes the keys from a field of the page (the viewer's keys never act while a field has them). */
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());

/** A downloaded offline file opened from disk in a new page of the same browser (no network), ready. */
async function openOffline(page: Page, file: string, query: string): Promise<Page> {
  const client = await page.context().newPage();
  await client.addInitScript(beeHelpers);
  await client.route(/^(?!file:|data:|blob:)/i, route => route.abort('blockedbyclient'));
  await client.goto(pathToFileURL(file).href + query);
  await client.waitForFunction(() => !!window.__walkthrough?.viewer, undefined, { timeout: 60_000 });
  await client.evaluate(() => window.__walkthrough!.viewer.ready);
  return client;
}

test.skip(TARGET === 'prototype', 'the staff app (E2E_TARGET=app)');
useApi();

test.beforeEach(async ({ request }) => { await backend(request).resetHeights(P, N); });
test.afterEach(async ({ request }) => { await backend(request).resetHeights(P, N); });

// ------------------------------------------------------------------------------------------------- the real API and viewer
test.describe('the real API and viewer', () => {
  test.skip(!REAL, 'the real API and the real viewer (WT_SERVE with api, VITE_FAKE_VIEWER unset)');
  test.use({ viewport: { width: 1366, height: 768 } });

  test('kind: renamed by a real double-click and recoloured from its palette; the boxes, the card, the CSV and the 3ds Max script follow, after a reload too; a rename undone by Ctrl+Z (BEA-2)', async ({ page, request }, testInfo) => {
    test.setTimeout(360_000);
    const be = backend(request);
    const puts = recordPuts(page);
    const status = page.getByTestId('heights-status-text');
    await page.addInitScript(beeHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    const prefix = await page.evaluate(() => window.__host!.model.maxPrefix);
    const csv0 = (await fetchFile(request, 'furnitureCsv', testInfo)).bytes;
    const max0 = (await fetchFile(request, 'maxScript', testInfo)).bytes;
    const seat0 = await page.evaluate(() => window.__bee!.colourOf('L1-seat-004'));
    expect(seat0).toBe('e07b00');

    // the legend: a real double-click on the name, typed, Enter; a click on the colour square, a swatch
    const label = page.locator('[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-label]');
    await expect(label).toHaveText('Chair / stool (75)');
    await expect(label).toHaveAttribute('title', 'Double-click to rename');
    await label.dblclick();
    await expect(page.locator('[data-wt=kind-rename]')).toBeFocused();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Guest chair');
    await page.keyboard.press('Enter');
    await expect(label).toHaveText('Guest chair (75)');
    expect(await page.evaluate(() => window.__walkthrough!.viewer.mode)).toBe('orbit');     // no key reached the modes
    await page.locator('[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-swatch]').click();
    const palette = page.locator('[data-wt=kind-palette]');
    await expect(palette).toBeVisible();
    await palette.locator('[data-wt=palette-swatch][data-colour="#16a085"]').click();
    await expect(palette).toBeHidden();
    expect(await page.evaluate(() => window.__bee!.colourOf('L1-seat-004'))).toBe('16a085');
    expect(await page.evaluate(() => window.__bee!.colourOf('L1-sofa-001'))).toBe('ffb347');          // another kind's boxes as they were

    // saved: the kind edits in the record, each PUT with every key (a step BE body: the edits hold more than deletions)
    const KE = { seat: { label: 'Guest chair', colour: '#16a085' } };
    await expect.poll(async () => (await be.savedRecord(P, N)).kindEdits ?? null).toEqual(KE);
    await expect(status).toHaveText('Furniture saved');
    expect(puts.length).toBeGreaterThanOrEqual(1);
    for (const body of puts) expect(Object.keys(body).sort()).toEqual(ALL_KEYS);
    expect(puts.at(-1)).toMatchObject({ heights: {}, pieceEdits: {}, kindEdits: KE, addedKinds: [], addedBoxes: [], maxScenes: {} });
    await expect(page.getByTestId('boxes-edited')).toHaveCount(0);                     // a kind's edit is not a box's

    // the card of a seat names the new kind
    await page.evaluate(() => window.__host!.furniture!.select!(['L1-seat-004']));
    await expect(page.locator('[data-wt=box-card] [data-wt=box-kind]')).toHaveText('Guest chair');

    // after a reload: as saved
    await page.reload();
    await viewerReady(page, 2);
    await expect(label).toHaveText('Guest chair (75)');
    expect(await page.evaluate(() => window.__bee!.colourOf('L1-seat-004'))).toBe('16a085');
    expect(await page.locator('[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-swatch]').evaluate(e => getComputedStyle(e).backgroundColor))
      .toBe('rgb(22, 160, 133)');

    // the CSV: every seat row's kind_label is the new name, every other byte as before
    const csv1 = (await fetchFile(request, 'furnitureCsv', testInfo)).bytes.toString('utf8');
    const seatRows = csv0.toString('utf8').match(/^L\d-seat-\d{3},L\d,seat,Chair \/ stool,/gm) ?? [];
    expect(seatRows).toHaveLength(75);
    expect(csv1).toBe(csv0.toString('utf8').replace(/^(L\d-seat-\d{3},L\d,seat,)Chair \/ stool,/gm, '$1Guest chair,'));

    // the 3ds Max script: the seat's material colour and spinner caption; line 3 says what the edits are; nothing else
    const lines0 = max0.toString('latin1').split('\r\n');
    const lines1 = (await fetchFile(request, 'maxScript', testInfo)).bytes.toString('latin1').split('\r\n');
    expect(lines1[2]).toMatch(/^-- Walkthrough furniture edits: .*1 kind renamed, 1 kind recoloured/);
    const rest = [...lines1.slice(0, 2), ...lines1.slice(3)];
    expect(rest).toHaveLength(lines0.length);
    const changed = rest.flatMap((x, i) => (x === lines0[i] ? [] : [[lines0[i], x]]));
    expect(changed).toEqual([
      [`    append ${prefix}_furnMats (standardMaterial name:"${prefix} Furn seat" diffuse:(color 224 123 0))`,
        `    append ${prefix}_furnMats (standardMaterial name:"${prefix} Furn seat" diffuse:(color 22 160 133))`],
      [expect.stringMatching(/^ {8}spinner fh\d+ "Chair \/ stool:" /), expect.stringMatching(/^ {8}spinner fh\d+ "Guest chair:" /)],
    ]);
    expect(changed[1]![1]!.replace('"Guest chair:"', '"Chair / stool:"')).toBe(changed[1]![0]);

    // a rename in this visit, saved, then Ctrl+Z: the name before, saved again
    await label.dblclick();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Visitor chair');
    await page.keyboard.press('Enter');
    await expect(label).toHaveText('Visitor chair (75)');
    await expect.poll(async () => (await be.savedRecord(P, N)).kindEdits ?? null).toEqual({ seat: { label: 'Visitor chair', colour: '#16a085' } });
    await expect(status).toHaveText('Furniture saved');
    await blur(page);
    await page.keyboard.press('Control+z');
    await expect(label).toHaveText('Guest chair (75)');
    await expect.poll(async () => (await be.savedRecord(P, N)).kindEdits ?? null).toEqual(KE);
    await expect(status).toHaveText('Furniture saved');
  });

  test('one box on its card: a hostile name stays text, a re-kind asks first, Move mode by a real drag, a turn; each saved and counted; Ctrl+Z undoes each in order between the saves; the name after a reload, in the CSV and the 3ds Max script (BEA-3, 4, 6, 8, 19)', async ({ page, request }, testInfo) => {
    test.setTimeout(420_000);
    const be = backend(request);
    const puts = recordPuts(page);
    const dialogs = noDialogs(page);
    const status = page.getByTestId('heights-status-text');
    const counted = page.getByTestId('boxes-edited');
    const entry = async (): Promise<PieceEdit | null> => (await be.savedRecord(P, N)).pieceEdits?.[TABLE] ?? null;
    const injected = () => page.evaluate(() => document.querySelectorAll('img[src="x"], [onerror]').length);
    await page.addInitScript(beeHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    const prefix = await page.evaluate(() => window.__host!.model.maxPrefix);
    const csv0 = (await fetchFile(request, 'furnitureCsv', testInfo)).bytes;
    const max0 = (await fetchFile(request, 'maxScript', testInfo)).bytes;
    const table0 = (await page.evaluate(id => window.__bee!.piece(id), TABLE))!;
    expect(table0).toMatchObject({ kind: 'table', rot: 90 });
    expect((await page.evaluate(id => window.__bee!.piece(id), ON_TABLE))!.on).toBe(TABLE);

    // the table, clicked where the camera sees it
    await page.evaluate(id => window.__bee!.above(id), TABLE);
    const at = await page.evaluate(id => window.__bee!.spot(id), TABLE);
    expect(at, 'a spot on the table that the camera sees').not.toBeNull();
    await page.mouse.click(at![0], at![1]);
    const card = page.locator('[data-wt=box-card]');
    await expect(card.locator('[data-wt=box-kind]')).toHaveText('Table / desk');
    await expect(card.locator('[data-wt=box-id]')).toHaveText(TABLE);

    // 1. a name: text on the card and in the record, nothing of it runs; one changed box
    const name = card.locator('[data-wt=box-name]');
    await name.fill(HOSTILE);
    await name.press('Enter');
    await expect.poll(entry).toEqual({ name: HOSTILE });
    await expect(status).toHaveText('Furniture saved');
    await expect(name).toHaveValue(HOSTILE);
    await expect(counted).toHaveText('· 1 changed');
    expect(await injected()).toBe(0);
    const s1 = await entry();

    // 2. a re-kind that changes what stands on it: the card says so first, Change it does it
    await blur(page);
    await card.locator('[data-wt=box-kind-select]').selectOption('seat');
    await expect(card.locator('[data-wt=box-support-text]')).toContainText('1 piece on it will stand on the floor');
    expect((await page.evaluate(id => window.__bee!.piece(id), TABLE))!.kind).toBe('table');   // nothing yet
    await card.locator('[data-wt=box-support-ok]').click();
    await expect(card.locator('[data-wt=box-kind]')).toHaveText('Chair / stool');
    expect((await page.evaluate(id => window.__bee!.piece(id), ON_TABLE))!.on ?? null).toBeNull();
    await expect.poll(entry).toEqual({ kind: 'seat', name: HOSTILE });
    await expect(status).toHaveText('Furniture saved');
    const s2 = await entry();

    // 3. Move mode (the card's button) and a real drag that starts on the box: moved, one place; a plain drag never moves it
    await card.locator('[data-wt=box-move]').click();
    await expect(card.locator('[data-wt=box-move]')).toHaveText('Moving… (M)');
    const from = await page.evaluate(id => window.__bee!.spot(id), TABLE);
    expect(from).not.toBeNull();
    await page.mouse.move(from![0], from![1]);
    await page.mouse.down();
    await page.mouse.move(from![0] + 30, from![1] + 15, { steps: 3 });
    await page.mouse.move(from![0] + 60, from![1] + 30, { steps: 3 });
    await page.mouse.up();
    await page.evaluate(() => window.__bee!.frames());
    const moved = (await page.evaluate(id => window.__bee!.piece(id), TABLE))!;
    expect(Math.hypot(moved.x - table0.x, moved.y - table0.y)).toBeGreaterThan(0.3);
    expect(moved.placed).toBe(true);
    await expect.poll(async () => (await entry())?.place ?? null).not.toBeNull();
    await expect(status).toHaveText('Furniture saved');
    await page.keyboard.press('Escape');
    await expect(card.locator('[data-wt=box-move]')).toHaveText('Move (M)');
    const s3 = await entry();
    expect(s3).toMatchObject({ kind: 'seat', name: HOSTILE, place: { rot: 90 } });

    // 4. a turn: +90 degrees keeps the real turn, 90 to 180 (R1-6, docs/fv/FV-DESIGN.md FV-9.3: changed on purpose by FV7)
    await card.locator('[data-wt=box-turn-right]').click();
    await expect.poll(async () => (await entry())?.place?.rot ?? null).toBe(180);
    await expect(status).toHaveText('Furniture saved');
    expect((await page.evaluate(id => window.__bee!.piece(id), TABLE))!.rot).toBe(180);
    const s4 = await entry();
    expect(s4!.place).toMatchObject({ x: s3!.place!.x, y: s3!.place!.y, w: 1.8, d: 1 });

    // every PUT of the visit carried every key; one changed box all along; nothing ran
    expect(puts.length).toBeGreaterThanOrEqual(4);
    for (const body of puts) expect(Object.keys(body).sort()).toEqual(ALL_KEYS);
    await expect(counted).toHaveText('· 1 changed');
    expect(await injected()).toBe(0);
    expect(dialogs).toEqual([]);

    // Ctrl+Z four times, each after the last save's answer: the answer means the same, so the undo stack holds
    for (const [want, what] of [[s3, 'the turn'], [s2, 'the move'], [s1, 'the kind'], [null, 'the name']] as const) {
      await blur(page);
      await page.keyboard.press('Control+z');
      await expect.poll(entry, `Ctrl+Z undoes ${what}`).toEqual(want);
      await expect(status).toHaveText('Furniture saved');
    }
    expect(await page.evaluate(id => window.__bee!.piece(id), TABLE)).toMatchObject({ kind: 'table', x: table0.x, y: table0.y, rot: 90 });
    expect((await page.evaluate(id => window.__bee!.piece(id), ON_TABLE))!.on).toBe(TABLE);
    await expect(counted).toHaveCount(0);
    expect((await be.savedRecord(P, N)).pieceEdits ?? {}).toEqual({});

    // the name again, then a reload: on the card as text; the CSV's name column; the 3ds Max object's name, escaped
    await page.evaluate(([id, n]) => window.__host!.furniture!.setName!(id, n), [TABLE, HOSTILE] as const);
    await expect.poll(entry).toEqual({ name: HOSTILE });
    await expect(status).toHaveText('Furniture saved');
    await page.reload();
    await viewerReady(page, 2);
    await page.evaluate(id => window.__host!.furniture!.select!([id]), TABLE);
    await expect(card.locator('[data-wt=box-name]')).toHaveValue(HOSTILE);
    await expect(counted).toHaveText('· 1 changed');
    expect(await injected()).toBe(0);
    const rows0 = csvRows(csv0), rows1 = csvRows((await fetchFile(request, 'furnitureCsv', testInfo)).bytes);
    expect(rows1).toEqual(rows0.map((row, i) => (i === 0 ? `${row},name` : row === '' ? row : row.startsWith(`${TABLE},`) ? `${row},${csvField(HOSTILE)}` : `${row},`)));
    const max1 = (await fetchFile(request, 'maxScript', testInfo)).bytes;
    const was = furnBoxes(max0, prefix).find(b => b.id === TABLE)!, now = furnBoxes(max1, prefix).find(b => b.id === TABLE)!;
    expect(now.name).toMatch(new RegExp(`^${prefix}_L1_Furn_table_005_`));
    expect(now.name).not.toMatch(/["\\]/);
    expect(now.name).toContain('<img src=x');
    expect(now.line.replace(`"${now.name}"`, `"${was.name}"`)).toBe(was.line);       // the object's name only
    expect(furnBoxes(max1, prefix).filter(b => b.id !== TABLE).map(b => b.line)).toEqual(furnBoxes(max0, prefix).filter(b => b.id !== TABLE).map(b => b.line));
    expect(dialogs).toEqual([]);
  });

  test('add: Add box by a real click and a real drag; kind, sides and turn on the card; a click on a box in add mode selects it; it stops Walk; saved; in the CSV, the 3ds Max script and the offline file (BEA-5, BEA-14)', async ({ page, request }, testInfo) => {
    test.setTimeout(480_000);
    const be = backend(request);
    const status = page.getByTestId('heights-status-text');
    await page.addInitScript(beeHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    const prefix = await page.evaluate(() => window.__host!.model.maxPrefix);
    const csv0 = (await fetchFile(request, 'furnitureCsv', testInfo)).bytes;
    const max0 = (await fetchFile(request, 'maxScript', testInfo)).bytes;
    const n0 = (await page.evaluate(() => window.__bee!.ids())).length;
    const card = page.locator('[data-wt=box-card]');
    const hint = page.locator('[data-wt=box-add-hint]');

    // a real click on the floor in add mode: a 600 x 600 box of "Other furniture", selected with its card
    await page.evaluate(() => window.__bee!.topView('L1'));
    const one = await page.evaluate(() => window.__bee!.plate('L1', []));
    expect(one, 'an empty spot of Level 1 on the screen').not.toBeNull();
    await page.locator('[data-wt=furniture-add]').click();
    await expect(hint).toContainText('Click a floor to place a');
    await page.mouse.click(one!.at[0], one!.at[1]);
    await expect.poll(() => page.evaluate(() => window.__bee!.selected().length)).toBe(1);
    const a = (await page.evaluate(() => window.__bee!.selected()))[0]!;
    expect(a).toMatch(/^L1-other-9\d\d$/);
    const pa = (await page.evaluate(id => window.__bee!.piece(id), a))!;
    expect(pa).toMatchObject({ added: 'app', kind: 'other', w: 0.6, d: 0.6, rot: 0 });
    expect(Math.abs(pa.x - one!.x)).toBeLessThan(0.1);
    expect(Math.abs(pa.y - one!.y)).toBeLessThan(0.1);
    await expect(card.locator('[data-wt=box-kind]')).toHaveText('Other furniture');
    await expect(hint).toBeHidden();                                                       // one box per add

    // its kind, its sides and a turn on the card (the id keeps its kind part)
    await card.locator('[data-wt=box-kind-select]').selectOption('sofa');
    await expect(card.locator('[data-wt=box-kind]')).toHaveText('Sofa / armchair');
    await card.locator('[data-wt=box-long]').fill('1400');
    await card.locator('[data-wt=box-short]').fill('700');
    await card.locator('[data-wt=box-short]').press('Enter');
    await expect.poll(async () => { const p = (await page.evaluate(id => window.__bee!.piece(id), a))!; return [p.w, p.d]; }).toEqual([1.4, 0.7]);
    await card.locator('[data-wt=box-turn-right]').click();
    await expect.poll(async () => (await page.evaluate(id => window.__bee!.piece(id), a))!.rot).toBe(90);
    expect((await page.evaluate(id => window.__bee!.piece(id), a))!.kind).toBe('sofa');

    // a real drag on the floor in add mode: a box of the drawn size, of the last kind used; add mode ends after it
    await page.evaluate(() => window.__bee!.topView('L1'));
    const two = await page.evaluate(([avoid]) => window.__bee!.plate('L1', [avoid], [34, 18]), [one!.at] as const);
    expect(two, 'another empty spot of Level 1, room for a drag').not.toBeNull();
    await page.locator('[data-wt=furniture-add]').click();
    await expect(hint).toContainText('Sofa / armchair');
    await page.mouse.move(two!.at[0] - 34, two!.at[1] - 18);
    await page.mouse.down();
    await page.mouse.move(two!.at[0], two!.at[1], { steps: 4 });
    await page.mouse.move(two!.at[0] + 34, two!.at[1] + 18, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await page.evaluate(() => window.__bee!.selected()))[0] ?? null).not.toBe(a);
    const b = (await page.evaluate(() => window.__bee!.selected()))[0]!;
    expect(b).toMatch(/^L1-sofa-9\d\d$/);
    const pb = (await page.evaluate(id => window.__bee!.piece(id), b))!;
    expect(pb).toMatchObject({ added: 'app', kind: 'sofa' });
    expect(Math.max(pb.w, pb.d)).toBeGreaterThan(0.6);
    await expect(hint).toBeHidden();

    // a click on a box in add mode selects that box and adds nothing
    await page.evaluate(() => window.__bee!.topView('L1'));
    const onA = await page.evaluate(id => window.__bee!.spot(id), a);
    expect(onA, 'a spot on the first added box').not.toBeNull();
    await page.locator('[data-wt=furniture-add]').click();
    await page.mouse.click(onA![0], onA![1]);
    await expect.poll(() => page.evaluate(() => window.__bee!.selected())).toEqual([a]);
    expect((await page.evaluate(() => window.__bee!.ids())).length).toBe(n0 + 2);
    if (await hint.isVisible()) await page.keyboard.press('Escape');
    await expect(hint).toBeHidden();

    // both stop Walk: a knee-high level ray meets each, each is a collider of its floor
    for (const id of [a, b]) {
      expect(await page.evaluate(x => window.__bee!.collider(x), id), `${id} is a collider`).toBe(true);
      expect(await page.evaluate(x => window.__bee!.knee(x), id), `a knee-high ray meets ${id}`).not.toBeNull();
    }

    // saved: the two added boxes in the record (by hand, in the order added); the app bar counts them
    await expect.poll(async () => ((await be.savedRecord(P, N)).addedBoxes ?? []).map(x => x.id)).toEqual([a, b]);
    await expect(status).toHaveText('Furniture saved');
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 2 added');
    const rec = await be.savedRecord(P, N);
    expect(rec.addedBoxes![0]).toMatchObject({ id: a, floor: 'L1', kind: 'sofa', w: 1.4, d: 0.7, rot: 90, by: 'app' });
    expect(rec.addedBoxes![1]).toMatchObject({ id: b, floor: 'L1', kind: 'sofa', by: 'app' });

    // the CSV: two rows more, "added by hand", the drawing's columns empty; every other row as before
    const rows0 = csvRows(csv0), rows1 = csvRows((await fetchFile(request, 'furnitureCsv', testInfo)).bytes);
    expect(rows1.filter(r => !r.startsWith(`${a},`) && !r.startsWith(`${b},`))).toEqual(rows0);
    const added = (id: string) => rows1.find(r => r.startsWith(`${id},`)) ?? '';
    expect(added(a)).toMatch(new RegExp(`^${a},L1,sofa,Sofa / armchair,,,,,-?\\d+\\.\\d{3},-?\\d+\\.\\d{3},1400,700,800,0,90\\.0,,0,added by hand$`));
    expect(added(b)).toMatch(new RegExp(`^${b},L1,sofa,Sofa / armchair,,,,,.*,added by hand$`));

    // the 3ds Max script: a box line for each, just before the wtMarkAll line; every drawn box's line as before
    const max1 = (await fetchFile(request, 'maxScript', testInfo)).bytes;
    const lines1 = max1.toString('latin1').split('\r\n');
    const mark = lines1.indexOf(`    ${prefix}_wtMarkAll()`);
    expect(mark).toBeGreaterThan(0);
    const boxes1 = furnBoxes(max1, prefix);
    expect(boxes1.slice(-2).map(x => [x.id, x.kind])).toEqual([[a, 'sofa'], [b, 'sofa']]);
    expect(lines1.slice(mark - 2, mark)).toEqual(boxes1.slice(-2).map(x => x.line));
    for (const x of boxes1.slice(-2)) expect(x.name).toBe(`${prefix}_L1_Furn_${x.id.split('-')[1]}_${x.id.split('-')[2]}`);
    expect(boxes1.slice(0, -2).map(x => x.line)).toEqual(furnBoxes(max0, prefix).map(x => x.line));
    expect(lines1[2]).toMatch(/^-- Walkthrough furniture edits: .*2 added/);

    // edits of every other sort before the offline file (BEA-14: it shows every edit): a kind renamed and recoloured, a
    // drawn box named, one moved, one deleted (through the test hook: their real input is the tests above and the harness's)
    const plant0 = (await page.evaluate(id => window.__bee!.piece(id), PLANT))!;
    await page.evaluate(([table, plant, atm]) => {
      const F = window.__host!.furniture!;
      F.editKind!('seat', { label: 'Guest chair', colour: '#16a085' });
      F.setName!(table, 'Reception desk');
      F.setPlace!([plant], { dx: 0.5, dy: 0 });
      F.removePiece(atm);
    }, [TABLE, PLANT, ATM] as const);
    await expect.poll(async () => { const r = await be.savedRecord(P, N); return [r.kindEdits ?? null, Object.keys(r.pieceEdits ?? {}).sort()]; })
      .toEqual([{ seat: { label: 'Guest chair', colour: '#16a085' } }, [ATM, PLANT, TABLE].sort()]);
    await expect(status).toHaveText('Furniture saved');
    const csvApi = csvRows((await fetchFile(request, 'furnitureCsv', testInfo)).bytes).join('\r\n');

    // the offline file: every edit in its payload; the added boxes drawn with their floor's furniture at the end of the
    // build replay; the kind, the name, the move and the delete shown; no edit control; its CSV is the API's
    const off = await fetchFile(request, 'offlineHtml', testInfo);
    const payload = offlinePayload(off.bytes.toString('utf8')) as unknown as { overrides: FurnitureEdits | null };
    expect((payload.overrides?.addedBoxes ?? []).map(x => x.id)).toEqual([a, b]);
    expect(payload.overrides?.kindEdits).toEqual({ seat: { label: 'Guest chair', colour: '#16a085' } });
    const client = await openOffline(page, off.file, '?build=play&test=1&nodownload=1');
    const run = await client.evaluate(async ([ids, table, plant, atm]) => {
      const F = window.__host!.furniture!, B = window.__build!, frames = window.__bee!.frames;
      const seen: boolean[] = [];
      for (const T of [0, 0.3]) {                                     // the build under way: the furniture not there yet
        B.seek(T);
        await frames(1);
        seen.push(...ids.map(id => F.meshOf(id)!.visible));
      }
      B.seek(1);
      await frames(1);
      B.skip();
      await frames();
      const piece = (id: string) => F.pieces().find(p => p.id === id)!;
      return {
        hiddenWhileBuilding: seen.every(v => !v),
        phase: B.phase,
        added: F.pieces().filter(p => p.added).map(p => [p.id, p.added]),
        drawn: ids.map(id => F.meshOf(id)!.visible),
        seat: [document.querySelector('[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-label]')?.textContent, window.__bee!.colourOf('L1-seat-004')],
        name: piece(table).name,
        plant: [piece(plant).x, piece(plant).placed],
        atm: [piece(atm).removed, F.meshOf(atm)!.visible],
        controls: document.querySelectorAll('[data-wt=box-card], [data-wt=furniture-add], [data-wt=box-add-hint], [data-wt=kind-rename], [data-wt=kind-palette], [data-wt=furniture-edit-hint], [data-wt=furniture-removed]').length,
        csv: F.csv(),
      };
    }, [[a, b], TABLE, PLANT, ATM] as const);
    expect(run).toMatchObject({
      hiddenWhileBuilding: true, phase: 'done', added: [[a, 'app'], [b, 'app']], drawn: [true, true], seat: ['Guest chair (75)', '16a085'],
      name: 'Reception desk', atm: [true, false], controls: 0,
    });
    expect(run.plant[0] as number).toBeCloseTo(plant0.x + 0.5, 3);
    expect(run.plant[1]).toBe(true);
    expect(run.csv).toBe(csvApi);
    await client.close();

    // after a reload: as saved, counted
    await page.reload();
    await viewerReady(page, 2);
    expect(await page.evaluate(id => window.__bee!.piece(id), a)).toMatchObject({ added: 'app', kind: 'sofa', w: 1.4, d: 0.7, rot: 90, x: pa.x, y: pa.y });
    expect(await page.evaluate(id => window.__bee!.collider(id), b)).toBe(true);
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 2 changed · 2 added');
    await expect(page.getByTestId('boxes-deleted')).toHaveText('· 1 box deleted');
  });

  test('at 1366 x 768 the staff panel fits with the Add box line, two added kinds and the deleted boxes\' line; the app bar\'s counts on screen (BEA-16)', async ({ page, request }) => {
    test.setTimeout(240_000);
    const be = backend(request);
    await page.addInitScript(beeHelpers);
    await page.goto(PAGE);
    await viewerReady(page, 2);
    const keys = await page.evaluate(([plant, seat]) => {
      const F = window.__host!.furniture!, off = window.__host!.model.offset, s = F.pieces().find(p => p.id === seat)!;
      const k = [F.addKind!('Locker', '#16a085'), F.addKind!('Manager chair', '#2c3e50')];
      F.removePiece(plant);
      F.addBox!({ floor: 'L1', x: s.x + off[0] + 0.8, y: s.y + off[1], kind: 'seat' });
      F.setName!(seat, 'Manager');
      return k;
    }, [PLANT, 'L1-seat-004'] as const);
    expect(keys.every(k => /^custom-\d+$/.test(k ?? ''))).toBe(true);
    await expect.poll(async () => { const r = await be.savedRecord(P, N); return [(r.addedKinds ?? []).length, (r.addedBoxes ?? []).length]; }).toEqual([2, 1]);
    await expect(page.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    await page.evaluate(() => window.__bee!.frames(4));
    const m = await page.evaluate(() => {
      const p = document.querySelector<HTMLElement>('[data-wt=panel]')!, r = p.getBoundingClientRect(), cs = getComputedStyle(p);
      const inP = (e: Element) => { const b = e.getBoundingClientRect(), q = p.getBoundingClientRect(); return b.height > 0 && b.top >= q.top - 0.5 && b.bottom <= q.bottom + 0.5 && b.left >= q.left - 0.5 && b.right <= q.right + 0.5; };
      const one = (wt: string) => document.querySelector<HTMLElement>(`[data-wt=${wt}]`)!;
      const out: Record<string, unknown> = {
        onScreen: r.top >= 48 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
        scrolls: p.scrollHeight > p.clientHeight + 1, overflowY: cs.overflowY, wide: p.scrollWidth > p.clientWidth + 1,
      };
      p.scrollTop = 0;
      out.titleVisible = inP(one('heading'));
      p.scrollTop = p.scrollHeight;
      const add = one('furniture-add');
      out.endReachable = inP(add) && inP(one('furniture-removed')) && inP(one('furniture-reset'));
      const ab = add.getBoundingClientRect(), top = document.elementFromPoint(ab.left + ab.width / 2, ab.top + ab.height / 2);
      out.addOnTop = !!top && add.contains(top);
      out.addedRows = [...document.querySelectorAll('[data-wt=furniture-row][data-added] [data-wt=kind-label]')].map(e => e.textContent);
      one('furniture').scrollIntoView({ block: 'start' });
      out.hintReachable = inP(one('furniture-edit-hint'));
      const cut = (e: HTMLElement) => { const t = document.createRange(); t.selectNodeContents(e); return t.getBoundingClientRect().width > e.getBoundingClientRect().width + 0.5; };
      out.cut = [...document.querySelectorAll<HTMLElement>('[data-wt=kind-label]')].filter(cut).map(e => e.textContent);
      p.scrollTop = 0;
      // the app bar's counts: inside the window, on top, the page not scrolled sideways
      out.bar = ['boxes-deleted', 'boxes-edited', 'heights-status-text', 'max-send-open'].map(id => {
        const el = document.querySelector(`[data-testid=${id}]`);
        if (!el) return [id, 'missing'];
        const b = el.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        const inside = b.width > 0 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
        return [id, inside && !!t && el.contains(t) ? 'ok' : `not reachable ${JSON.stringify([b.left, b.top, b.right, b.bottom])}`];
      });
      out.pageWide = document.documentElement.scrollWidth > innerWidth;
      return out;
    });
    // FVR R5-2: at 1366 px the project's name is cut only when the budget line has already given all its width
    const barFit = await page.evaluate(() => { const t = document.querySelector('[data-testid=app-bar-title]')!, b = document.querySelector('[data-testid=budget-line]'); return { cut: t.scrollWidth > t.clientWidth + 1, titleW: Math.round(t.getBoundingClientRect().width), budget: b ? Math.round(b.getBoundingClientRect().width) : 0 }; });
    test.info().annotations.push({ type: 'bank v2 staff app 1366x768 (BEA-16)', description: JSON.stringify({ ...m, title: barFit }) });
    expect(!barFit.cut || barFit.budget <= 1).toBe(true);
    expect(m).toMatchObject({
      onScreen: true, wide: false, titleVisible: true, endReachable: true, addOnTop: true, hintReachable: true, cut: [],
      addedRows: ['Locker (0)', 'Manager chair (0)'],
      bar: [['boxes-deleted', 'ok'], ['boxes-edited', 'ok'], ['heights-status-text', 'ok'], ['max-send-open', 'ok']], pageWide: false,
    });
    expect(!m.scrolls || /auto|scroll/.test(String(m.overflowY))).toBe(true);
    await expect(page.getByTestId('boxes-deleted')).toHaveText('· 1 box deleted');
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 1 changed · 1 added');
  });

  test('two tabs: a box added in each at once gets two numbers (the second PUT meets a 412, its merge mints it again), a kind renamed in one; all saved, each tab shows the other\'s (BEA-8)', async ({ page, request }) => {
    test.setTimeout(300_000);
    const be = backend(request);
    const addedIds = async () => ((await be.savedRecord(P, N)).addedBoxes ?? []).map(x => x.id);
    const shown = (t: Page) => t.evaluate(() => window.__host!.furniture!.pieces().filter(p => p.added).map(p => p.id).sort());
    const a = page, b = await page.context().newPage();
    await a.goto(PAGE);
    await viewerReady(a, 2);
    await b.goto(PAGE);
    await viewerReady(b, 2);
    const addSeat = (t: Page, dx: number) => t.evaluate(dx => {
      const F = window.__host!.furniture!, off = window.__host!.model.offset, s = F.pieces().find(p => p.id === 'L1-seat-004')!;
      return F.addBox!({ floor: 'L1', x: s.x + off[0] + dx, y: s.y + off[1], kind: 'seat' });
    }, dx);

    // A adds a chair: saved
    const idA = await addSeat(a, 0.8);
    expect(idA).toMatch(/^L1-seat-9\d\d$/);
    await expect.poll(addedIds).toEqual([idA]);
    await expect(a.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    // B, opened before A's save, adds one too: its counter gives the same number; its PUT meets A's save (412) and the
    // merge gives B's box the next number
    const idB = await addSeat(b, -0.8);
    expect(idB).toBe(idA);
    await expect.poll(async () => (await addedIds()).length).toBe(2);
    const both = await addedIds();
    expect(both[0]).toBe(idA);
    expect(both[1]).toMatch(/^L1-seat-9\d\d$/);
    expect(both[1]).not.toBe(idA);
    await expect(b.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    await expect.poll(() => shown(b)).toEqual([...both].sort());
    await expect(b.getByTestId('boxes-edited')).toHaveText('· 2 added');
    const rec = await be.savedRecord(P, N);
    expect(rec.addedBoxes![1]!.x).toBeLessThan(rec.addedBoxes![0]!.x);                 // B's box, at B's place
    // B renames a kind: saved, both boxes kept
    await b.evaluate(() => window.__host!.furniture!.editKind!('plant', { label: 'Greenery' }));
    await expect.poll(async () => (await be.savedRecord(P, N)).kindEdits ?? null).toEqual({ plant: { label: 'Greenery' } });
    expect(await addedIds()).toEqual(both);
    // A looks again (focus; also every 30 s): it shows B's box and the rename; A's next edit keeps them
    await a.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => shown(a)).toEqual([...both].sort());
    await expect(a.locator('[data-wt=furniture-row][data-kind="plant"] [data-wt=kind-label]')).toHaveText('Greenery (7)');
    await a.evaluate(id => window.__host!.furniture!.setName!(id, 'Reception chair'), idA!);
    await expect.poll(async () => (await be.savedRecord(P, N)).addedBoxes?.[0]?.name ?? null).toBe('Reception chair');
    const last = await be.savedRecord(P, N);
    expect([(last.addedBoxes ?? []).map(x => x.id), last.kindEdits]).toEqual([both, { plant: { label: 'Greenery' } }]);
    await expect(a.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    await b.close();
  });
});

// --------------------------------------------------------------------------------------------------------- the fake viewer
test.describe('the fake viewer', () => {
  test.skip(!FAKE_VIEWER, "the fake viewer's edit controls (VITE_FAKE_VIEWER=1)");

  test('the fake edit and add controls: one PUT with every key each, the app bar counts them; the fake undo sends the record back', async ({ page, request }) => {
    const be = backend(request);
    const puts = recordPuts(page);
    const status = page.getByTestId('heights-status-text');
    await page.goto(PAGE);
    await viewerReady(page, 2);
    await page.locator('[data-wt=fake-edit-box]').click();             // the first live drawn box named and moved 1 m (one step)
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 1 changed');
    await expect.poll(() => puts.length).toBe(1);
    expect(Object.keys(puts[0]!).sort()).toEqual(ALL_KEYS);
    expect(Object.values(puts[0]!.pieceEdits as Record<string, PieceEdit>)).toEqual([expect.objectContaining({ name: 'Named (fake)', place: expect.any(Object) })]);
    await expect(status).toHaveText('Furniture saved');
    await page.locator('[data-wt=fake-add-box]').click();
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 1 changed · 1 added');
    await expect.poll(() => puts.length).toBe(2);
    expect((puts[1]!.addedBoxes as unknown[]).length).toBe(1);
    await expect(status).toHaveText('Furniture saved');
    await expect.poll(async () => ((await be.savedRecord(P, N)).addedBoxes ?? []).length).toBe(1);
    // the fake undo twice: the added box, then the edit; the record back to nothing, saved
    await page.locator('[data-wt=fake-undo]').click();
    await expect(page.getByTestId('boxes-edited')).toHaveText('· 1 changed');
    await page.locator('[data-wt=fake-undo]').click();
    await expect(page.getByTestId('boxes-edited')).toHaveCount(0);
    await expect.poll(async () => { const r = await be.savedRecord(P, N); return [r.pieceEdits ?? {}, r.addedBoxes ?? []]; }).toEqual([{}, []]);
    await expect(status).toHaveText('Furniture saved');
    expect(Object.keys(puts.at(-1)!).sort()).toEqual(ALL_KEYS);
  });
});
