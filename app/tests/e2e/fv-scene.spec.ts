// Step FV7 (docs/fv/FV-DESIGN.md FV-7 item 3, FV-8, FV-9, FV-10; docs/contract-issues/FV7.md): the scene's panels in the
// staff app, in headless Edge: looks, finishes, light, saved views, Present, and the panels' fit at 1366 x 768. Raw
// [data-wt=...] / [data-testid=...] selectors (lib/target.ts is frozen). The viewer's own pieces are the harness's
// (packages/viewer/test/harness/scene/*.spec.ts); these specs prove the page, the saver, the real API and the reload together.
//
// The real arm only (the real API on a freshly seeded temp store, the real viewer; skipped with the mock API or the fake
// viewer). Untimed: no frame rate is read, a check waits for the state it wants (expect.poll, auto-waiting locators).
//   * looks (FVA-13): the walls and the glass recoloured from the legend's palette; the viewer's vertex colours follow (read
//     through the test hook), the glass keeps its opacity (0.3) and stays transparent, the legend rows say "edited"; saved
//     (the record's `looks`); after a reload still so; "Back to the drawing's colour" takes a colour out.
//   * finishes (FVA-15): the seeded versions have no rooms (no `spaces`), so bank v2's panel says so; the FV fixture store's
//     TEST_BANK v2 (13 rooms; tools/fv/make-fv-store.mjs, copied into this run's temp store for the test, removed after) has
//     rooms: Finishes on, one room given a floor finish and a wall finish, the overlay meshes carry them, saved (the record's
//     `finishes`); after a reload still shown; Off takes the overlay and the record's member out.
//   * light (FVA-16): As built, Daylight (north typed, hour moved: the sun's direction is the formula's), the sun-shadows tick
//     (the sun casts), Night (dark sky, the sun out, four lamps), each read from the viewer's scene; saved (the record's
//     `light`), after a reload the panel and the scene are as left.
//   * views (FVA-18): saved in Orbit and in Walk (the Walk top bar's Save view), each gone to (the mode and the eye come back),
//     one renamed (a hostile name stays text), one moved up, one deleted after its question; the record and the list after a
//     reload.
//   * Present (FVA-19): the panel hidden, Page Down / Page Up step the views and stop at each end, Esc ends it, the close
//     button ends it.
//   * fit (FVA-22): at 1366 x 768 the staff panel with its new sections, the app bar and the Finishes and Light panels fit: the
//     page does not scroll sideways, every section and the last control of each panel can be reached.
// Every test starts and ends with the shared reset of the record (web-kit RESET_BODY plus the FV members: no model choices, no
// looks, no views, no finishes, no light). The viewer's test hook (window.__host) is read in the page by fvsHelpers.
//
// Runs (Git Bash, from app/; FV7's row: web 5797, API 8797, %TEMP%\wt-fv7). The real arm needs the offline template of the
// viewer as it is now, given to the API (nobody writes dist/ while the batch is open):
//   npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$TEMP/wt-fv7/offline-template"
//   WT_WEB_PORT=5797 WT_API_PORT=8797 WT_TMP="$TEMP/wt-fv7" WT_SKIP_STORE_CHECK=1 \
//   WALKTHROUGH_DATA_DIR="$TEMP/wt-fv7/data" WALKTHROUGH_CACHE_DIR="$TEMP/wt-fv7/cache" \
//   WALKTHROUGH_OFFLINE_TEMPLATE="$TEMP/wt-fv7/offline-template/viewer-template.html" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/fv-scene.spec.ts
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { backend, FAKE_VIEWER, MOCK_API, RESET_BODY, useApi, viewerReady } from '../../apps/web/test/e2e/web-kit';
import { APP, TARGET, TMP } from './lib/target';

/* eslint-disable @typescript-eslint/no-explicit-any */

const P = 'bank-sampeng';
const N = 2;
const PAGE = `/projects/${P}/v/${N}`;
/** The fixture store's bank with rooms (13), copied into the run's store by the finishes test. */
const FV_BANK = 'test-bank';
const FV_PAGE = `/projects/${FV_BANK}/v/2`;
/** A view's hostile name: HTML, quotes, a backslash, a spreadsheet formula (60 characters at most). */
const HOSTILE = `<img src=x onerror=alert(1)> "q" \\ =cmd|' /C calc'!A0`;
/** The real API and the real viewer (the integration run). */
const REAL = !MOCK_API && !FAKE_VIEWER;
/** The record with every FV member taken out as well as the BE members (explicit null: finishes, light and the fittings' edits). */
const FULL_RESET = { ...RESET_BODY, modelChoices: {}, looks: {}, views: [], finishes: null, light: null, lightKindEdits: null };

interface SunState {
  intensity: number; dir: [number, number, number]; cast: boolean; hemi: number; envSet: boolean; envIntensity: number;
  background: string | null; lamps: number; lampsOn: number;
}
interface FvsWindow {
  frames(n?: number): Promise<void>;
  /** The distinct sRGB colours of a look group's runs (0 walls, 1 glass, ...) in the merged meshes, 'rrggbb'. */
  lookColours(group: number): string[];
  /** The opacity and the transparent flag of every mesh named like '<floor> glass:own'. */
  glass(): { name: string; opacity: number; transparent: boolean }[];
  /** The finish overlays: mesh name and material names, as the viewer holds them. */
  finishMeshes(): { name: string; mats: string[]; visible: boolean }[];
  sun(): SunState;
  /** The camera's position (the Orbit eye or the Walk eye, three's frame). */
  eye(): [number, number, number];
}
declare global {
  interface Window { __fvs?: FvsWindow }
}

/** Installed in a page before its scripts (addInitScript): every function reads the test hook when it is called. */
function fvsHelpers(): void {
  const w = window as any;
  const scene = () => { let o = w.__host.floors[0].group; while (o.parent) o = o.parent; return o; };
  const meshes = (): any[] => {
    const out: any[] = [];
    for (const f of w.__host.floors) f.group.traverse((o: any) => { if (o.isMesh) out.push(o); });
    return out;
  };
  const frames = (n = 2) => new Promise<void>(resolve => {
    const step = (k: number) => { if (k <= 0) resolve(); else requestAnimationFrame(() => step(k - 1)); };
    step(n);
  });
  w.__fvs = {
    frames,
    lookColours(group: number): string[] {
      const THREE = w.__walkthrough.THREE, seen = new Set<string>();
      for (const m of meshes()) {
        const runs = m.userData?.wtvLookRuns, col = m.geometry?.attributes?.color;
        if (!runs || !col) continue;
        for (let i = 0; i + 2 < runs.length; i += 3) {
          if (runs[i] !== group || runs[i + 2] < 1) continue;
          for (const v of [runs[i + 1], runs[i + 1] + runs[i + 2] - 1]) {
            seen.add(new THREE.Color().setRGB(col.getX(v), col.getY(v), col.getZ(v)).getHexString());
          }
        }
      }
      return [...seen];
    },
    glass() {
      return meshes().filter(m => / glass:own$/.test(String(m.name))).map(m => {
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        return { name: String(m.name), opacity: mat.opacity, transparent: mat.transparent === true };
      });
    },
    finishMeshes() {
      return meshes().filter(m => / finishes /.test(String(m.name))).map(m => {
        const list = Array.isArray(m.material) ? m.material : [m.material];
        return { name: String(m.name), mats: list.map((x: any) => String(x.name)), visible: m.visible !== false };
      });
    },
    sun() {
      const s = scene(), kids: any[] = s.children;
      const sun = kids.find(o => o.isDirectionalLight), hemi = kids.find(o => o.isHemisphereLight);
      const d = sun.position.clone().sub(sun.target.position).normalize();
      const lamps = kids.filter(o => o.isPointLight && /^night lamp \d$/.test(String(o.name)));
      return {
        intensity: sun.intensity, dir: [d.x, d.y, d.z], cast: sun.castShadow === true, hemi: hemi.intensity,
        envSet: !!s.environment, envIntensity: s.environmentIntensity ?? 0,
        background: s.background && s.background.isColor ? s.background.getHexString() : null,
        lamps: lamps.length, lampsOn: lamps.filter(o => o.visible && o.intensity > 0).length,
      } as SunState;
    },
    eye() { const p = w.__host.camera.position; return [p.x, p.y, p.z]; },
  } satisfies FvsWindow;
}

/** The sun's direction the formulas of FV-3.6 give: azimuth 90 + 15 (h - 6), height 75 sin(pi (h - 6) / 12), from the north. */
function expectedSun(north: number, hour: number): [number, number, number] {
  const az = 90 + 15 * (hour - 6), height = 75 * Math.sin(Math.PI * (hour - 6) / 12);
  const t = (az - north) * Math.PI / 180, e = height * Math.PI / 180;
  const v: [number, number, number] = [Math.sin(t) * Math.cos(e), Math.sin(e), -(Math.cos(t) * Math.cos(e))];
  const len = Math.hypot(...v);
  return [v[0] / len, v[1] / len, v[2] / len];
}
const near = (a: number[], b: number[], tol = 0.02) => a.every((x, i) => Math.abs(x - b[i]!) <= tol);

const recordUrl = (p: string, n: number) => `/api/projects/${p}/versions/${n}/furniture-heights`;
async function resetRecord(request: APIRequestContext, p = P, n = N): Promise<void> {
  const r = await request.put(recordUrl(p, n), { data: FULL_RESET });
  expect(r.status(), `reset the record of ${p} v${n}`).toBe(200);
}
/** The saved record as the API answers it (the FV members as JSON). */
async function record(request: APIRequestContext, p = P, n = N): Promise<any> {
  const r = await request.get(recordUrl(p, n));
  expect(r.status(), 'the saved record').toBe(200);
  return r.json();
}
/** Fails the test on any dialog (alert, confirm): text typed by staff must never run. */
function noDialogs(page: Page): string[] {
  const seen: string[] = [];
  page.on('dialog', d => { seen.push(d.message()); void d.dismiss(); });
  return seen;
}
async function openPage(page: Page, url = PAGE): Promise<void> {
  await page.addInitScript(fvsHelpers);
  await page.goto(url);
  await viewerReady(page, 2);
}
const rows = (page: Page) => page.locator('[data-wt=views] [data-wt=view-row]');
const names = (page: Page) => rows(page).locator('[data-wt=view-go]').allTextContents();
/** Moves the Orbit eye a little further out, so the next saved view differs from the last (a real wheel turn). */
async function zoomOut(page: Page): Promise<void> {
  const box = (await page.locator('[data-wt=root] canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await page.mouse.wheel(0, 400);
  await page.evaluate(() => window.__fvs!.frames(4));
}

test.skip(TARGET === 'prototype', 'the staff app (E2E_TARGET=app)');
useApi();

test.describe('the real API and viewer', () => {
  test.skip(!REAL, 'the real API and the real viewer (WT_SERVE with api, VITE_FAKE_VIEWER unset)');
  test.use({ viewport: { width: 1366, height: 768 } });
  test.beforeEach(async ({ request }) => { await resetRecord(request); });
  test.afterEach(async ({ request }) => { await resetRecord(request); });

  // ------------------------------------------------------------------------------------------------------------ looks
  test('looks: walls and glass recoloured from the legend palette, the viewer and the legend follow, the glass keeps its opacity, saved, after a reload too (FVA-13)', async ({ page, request }) => {
    test.setTimeout(240_000);
    const dialogs = noDialogs(page);
    await openPage(page);
    const walls = page.locator('[data-wt=look-row][data-group=walls]'), glass = page.locator('[data-wt=look-row][data-group=glass]');
    await expect(walls).toHaveCount(1);
    await expect(glass).toHaveCount(1);
    const before = await page.evaluate(() => window.__fvs!.lookColours(0));
    const glass0 = await page.evaluate(() => window.__fvs!.glass());
    expect(glass0.length).toBeGreaterThan(0);

    await walls.locator('[data-wt=look-swatch]').click();
    await expect(page.locator('[data-wt=look-palette]')).toBeVisible();
    await page.locator('[data-wt=look-colour][data-colour="#16a085"]').click();
    await expect(page.locator('[data-wt=look-palette]')).toBeHidden();
    await glass.locator('[data-wt=look-swatch]').click();
    await page.locator('[data-wt=look-colour][data-colour="#3498db"]').click();

    await expect.poll(() => page.evaluate(() => window.__fvs!.lookColours(0))).toEqual(['16a085']);
    await expect.poll(() => page.evaluate(() => window.__fvs!.lookColours(1))).toEqual(['3498db']);
    expect(before).not.toEqual(['16a085']);
    await expect(walls).toHaveAttribute('data-edited', '');
    await expect(walls.locator('[data-wt=look-swatch]')).toHaveCSS('background-color', 'rgb(22, 160, 133)');
    // the glass is still glass: as transparent as before, whatever its colour
    expect(await page.evaluate(() => window.__fvs!.glass())).toEqual(glass0);
    expect(glass0.every(g => g.transparent && g.opacity > 0 && g.opacity < 1)).toBe(true);

    await expect.poll(async () => (await record(request)).looks).toEqual({ walls: '#16a085', glass: '#3498db' });
    await page.reload();
    await viewerReady(page, 2);
    await expect.poll(() => page.evaluate(() => window.__fvs!.lookColours(0))).toEqual(['16a085']);
    await expect.poll(() => page.evaluate(() => window.__fvs!.lookColours(1))).toEqual(['3498db']);
    await expect(walls).toHaveAttribute('data-edited', '');
    expect(await page.evaluate(() => window.__fvs!.glass())).toEqual(glass0);

    // back to the drawing's colour: the colour and the record's member go
    await walls.locator('[data-wt=look-swatch]').click();
    await page.locator('[data-wt=look-reset]').click();
    await expect(walls).not.toHaveAttribute('data-edited', '');
    await expect.poll(() => page.evaluate(() => window.__fvs!.lookColours(0))).toEqual(before);
    await expect.poll(async () => (await record(request)).looks).toEqual({ glass: '#3498db' });
    expect(dialogs).toEqual([]);
  });

  // ---------------------------------------------------------------------------------------------------------- finishes
  test.describe('finishes', () => {
    const FIXTURE = path.join(TMP, 'fv-store');
    test.beforeAll(async () => {
      // the seeded store has no rooms: the fixture store's bank (tools/fv/make-fv-store.mjs) goes into this run's store
      execFileSync(process.execPath, [path.join(APP, 'tools', 'fv', 'make-fv-store.mjs'), '--out', FIXTURE, '--force'], { cwd: APP, stdio: 'ignore' });
      mkdirSync(path.join(TMP, 'data', 'projects'), { recursive: true });
      cpSync(path.join(FIXTURE, 'projects', FV_BANK), path.join(TMP, 'data', 'projects', FV_BANK), { recursive: true });
    });
    test.afterAll(() => {
      rmSync(path.join(TMP, 'data', 'projects', FV_BANK), { recursive: true, force: true });
      rmSync(FIXTURE, { recursive: true, force: true });
    });
    test.afterEach(async ({ request }) => {
      if (existsSync(path.join(TMP, 'data', 'projects', FV_BANK))) await resetRecord(request, FV_BANK, 2);
    });

    test('a version with no rooms says so; a version with rooms: finishes on, a room given a floor and a wall finish, shown, saved, after a reload too, off takes them out (FVA-15)', async ({ page, request }) => {
      test.setTimeout(300_000);
      const dialogs = noDialogs(page);
      // the seeded bank has no rooms
      await openPage(page);
      await page.getByTestId('finishes-open').click();
      await expect(page.getByTestId('finishes-panel')).toBeVisible();
      await expect(page.getByTestId('finishes-no-rooms')).toBeVisible();
      await expect(page.getByTestId('finishes-on')).toHaveCount(0);
      await page.getByTestId('finishes-close').click();
      await expect(page.getByTestId('finishes-panel')).toHaveCount(0);

      // the fixture bank has rooms
      await page.goto(FV_PAGE);
      await viewerReady(page, 2);
      await page.getByTestId('finishes-open').click();
      await expect(page.getByTestId('finishes-no-rooms')).toHaveCount(0);
      await expect(page.getByTestId('finishes-list')).toHaveCount(0);
      expect(await page.evaluate(() => window.__fvs!.finishMeshes())).toEqual([]);
      await page.getByTestId('finishes-on').click();
      await expect(page.getByTestId('finishes-list')).toBeVisible();
      const rooms = page.getByTestId('finishes-room');
      expect(await rooms.count()).toBeGreaterThan(1);
      const room = rooms.first();
      const roomId = (await room.getAttribute('data-room'))!;
      const pick = (member: string) => room.locator(`[data-testid=finishes-pick][data-member=${member}]`);
      await pick('floor').click();
      await expect(page.getByTestId('finishes-options')).toBeVisible();
      await page.locator('[data-testid=finishes-option][data-value=grey-tile]').click();
      await expect(page.getByTestId('finishes-options')).toHaveCount(0);
      await expect(pick('floor')).toHaveAttribute('data-value', 'grey-tile');
      await pick('walls').click();
      await page.locator('[data-testid=finishes-option][data-value=white-paint]').click();
      await expect(pick('walls')).toHaveAttribute('data-value', 'white-paint');

      // the viewer shows the room's two finishes (overlay meshes named for the floor, the part and the finish)
      await expect.poll(async () => {
        const m = await page.evaluate(() => window.__fvs!.finishMeshes());
        return [m.some(x => / floor grey-tile$/.test(x.name) && x.mats.includes('finish:grey-tile')), m.some(x => / walls white-paint$/.test(x.name) && x.mats.includes('finish:white-paint'))];
      }).toEqual([true, true]);

      await expect.poll(async () => {
        const f = (await record(request, FV_BANK, 2)).finishes;
        return { on: f?.on, rooms: (f?.rooms ?? []).map((r: any) => [r.floorFinish, r.wallFinish]) };
      }).toEqual({ on: true, rooms: [['grey-tile', 'white-paint']] });

      // at 1366 x 768 the panel is inside the window, the room list scrolls and its last room can be reached
      const fit = await page.getByTestId('finishes-panel').evaluate(panel => {
        const b = panel.getBoundingClientRect(), list = panel.querySelector<HTMLElement>('[data-testid=finishes-list]')!;
        list.scrollTop = list.scrollHeight;
        const l = list.getBoundingClientRect(), r = [...list.querySelectorAll('[data-testid=finishes-room]')].pop()!.getBoundingClientRect();
        const out = {
          inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight,
          scrolls: list.scrollHeight > list.clientHeight, lastRoom: r.bottom <= l.bottom + 0.5 && r.top >= l.top - 0.5,
          pageWide: document.documentElement.scrollWidth > innerWidth,
        };
        list.scrollTop = 0;
        return out;
      });
      expect(fit).toEqual({ inside: true, scrolls: true, lastRoom: true, pageWide: false });

      await page.reload();
      await viewerReady(page, 2);
      await expect.poll(async () => {
        const m = await page.evaluate(() => window.__fvs!.finishMeshes());
        return [m.some(x => / floor grey-tile$/.test(x.name)), m.some(x => / walls white-paint$/.test(x.name))];
      }).toEqual([true, true]);
      await page.getByTestId('finishes-open').click();
      await expect(page.getByTestId('finishes-on')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator(`[data-testid=finishes-room][data-room="${roomId}"] [data-testid=finishes-pick][data-member=floor]`)).toHaveAttribute('data-value', 'grey-tile');

      // Off: the overlay goes, the record's member goes
      await page.getByTestId('finishes-off').click();
      await expect.poll(() => page.evaluate(() => window.__fvs!.finishMeshes().filter(m => m.visible).length)).toBe(0);
      await expect.poll(async () => (await record(request, FV_BANK, 2)).finishes ?? null).toBeNull();
      expect(dialogs).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------------------------------------------- light
  test('light: Daylight with a north and an hour, the sun-shadows tick, Night; each read in the scene, saved, after a reload as left (FVA-16)', async ({ page, request }) => {
    test.setTimeout(300_000);
    await openPage(page);
    const asBuilt = await page.evaluate(() => window.__fvs!.sun());
    expect(asBuilt).toMatchObject({ envSet: false, cast: false, lamps: 0 });
    await page.getByTestId('light-open').click();
    const panel = page.getByTestId('light-panel');
    await expect(panel).toHaveAttribute('data-choice', 'asbuilt');
    await expect(page.getByTestId('light-asbuilt-note')).toBeVisible();

    // Daylight: north and hour set as staff do
    await page.locator('[data-testid=light-mode][data-mode=day]').click();
    await expect(panel).toHaveAttribute('data-choice', 'day');
    await page.getByTestId('light-north').fill('90');
    await page.getByTestId('light-hour').fill('15');
    await expect(page.getByTestId('light-hour-text')).toHaveText('15:00');
    await expect.poll(async () => {
      const s = await page.evaluate(() => window.__fvs!.sun());
      return s.envSet && s.cast === false && near(s.dir, expectedSun(90, 15));
    }).toBe(true);
    const day = await page.evaluate(() => window.__fvs!.sun());
    expect(day.hemi).toBeLessThan(asBuilt.hemi);                      // the hemisphere is dimmed
    expect(day.envIntensity).toBeGreaterThan(0);
    expect(day.intensity).toBeGreaterThan(0);
    expect(day.lamps).toBe(0);
    // the hour moves the sun: noon is higher than 15:00
    await page.getByTestId('light-hour').fill('12');
    await expect(page.getByTestId('light-hour-text')).toHaveText('12:00');
    await expect.poll(async () => near((await page.evaluate(() => window.__fvs!.sun())).dir, expectedSun(90, 12))).toBe(true);
    expect((await page.evaluate(() => window.__fvs!.sun())).dir[1]).toBeGreaterThan(day.dir[1]);
    await page.getByTestId('light-hour').fill('15');
    // shadows on and off: the sun casts only while the tick is on
    await page.getByTestId('light-shadows').check();
    await expect.poll(async () => (await page.evaluate(() => window.__fvs!.sun())).cast).toBe(true);
    await expect.poll(async () => (await record(request)).light).toEqual({ mode: 'day', north: 90, hour: 15, shadows: true });
    await page.getByTestId('light-shadows').uncheck();
    await expect.poll(async () => (await page.evaluate(() => window.__fvs!.sun())).cast).toBe(false);
    await page.getByTestId('light-shadows').check();

    // a reload: the panel and the scene are as left
    await expect.poll(async () => (await record(request)).light).toEqual({ mode: 'day', north: 90, hour: 15, shadows: true });
    await page.reload();
    await viewerReady(page, 2);
    await expect.poll(async () => { const s = await page.evaluate(() => window.__fvs!.sun()); return s.cast && near(s.dir, expectedSun(90, 15)); }).toBe(true);
    await page.getByTestId('light-open').click();
    await expect(page.getByTestId('light-panel')).toHaveAttribute('data-choice', 'day');
    await expect(page.getByTestId('light-north')).toHaveValue('90');
    await expect(page.getByTestId('light-hour-text')).toHaveText('15:00');
    await expect(page.getByTestId('light-shadows')).toBeChecked();

    // Night: a dark sky, no sun, four lamps
    await page.locator('[data-testid=light-mode][data-mode=night]').click();
    await expect.poll(async () => {
      const s = await page.evaluate(() => window.__fvs!.sun());
      return [s.background, s.envSet, s.intensity, s.cast, s.lamps];
    }).toEqual(['141a26', false, 0, false, 4]);
    expect((await page.evaluate(() => window.__fvs!.sun())).hemi).toBeLessThan(day.hemi);
    await expect.poll(async () => (await record(request)).light?.mode).toBe('night');
    await expect(page.getByTestId('light-hour')).toHaveCount(0);       // the hour belongs to Daylight
    // As built again: the drawing's own light, the record's member out
    await page.locator('[data-testid=light-mode][data-mode=asbuilt]').click();
    await expect.poll(() => page.evaluate(() => window.__fvs!.sun())).toMatchObject({ envSet: false, cast: false, intensity: asBuilt.intensity, hemi: asBuilt.hemi, background: asBuilt.background });
    await expect.poll(async () => (await record(request)).light ?? null).toBeNull();
  });

  // -------------------------------------------------------------------------------------------------------------- views
  test('views: saved in Orbit and in Walk, gone to, renamed (hostile name stays text), moved, deleted; the record and the list after a reload (FVA-18)', async ({ page, request }) => {
    test.setTimeout(300_000);
    const dialogs = noDialogs(page);
    await openPage(page);
    await expect(rows(page)).toHaveCount(0);
    // view 1: Orbit as it opens
    const eye1 = await page.evaluate(() => window.__fvs!.eye());
    await page.locator('[data-wt=view-save]').click();
    await expect(rows(page)).toHaveCount(1);
    // view 2: Walk, saved from the Walk top bar
    await page.locator('[data-wt=modes] [data-mode=walk]').click();
    await expect.poll(() => page.evaluate(() => window.__viewer!.mode)).toBe('walk');
    await expect(page.locator('[data-wt=hud]')).toBeVisible();
    await page.locator('[data-wt=hud-save-view]').click();
    await expect(page.locator('[data-wt=view-toast]')).not.toBeEmpty();
    await page.locator('[data-wt=hud] [data-wt=exit]').click();
    await expect.poll(() => page.evaluate(() => window.__viewer!.mode)).toBe('orbit');
    await expect(rows(page)).toHaveCount(2);
    // view 3: Orbit again, further out
    await zoomOut(page);
    const eye3 = await page.evaluate(() => window.__fvs!.eye());
    expect(Math.hypot(eye3[0] - eye1[0], eye3[1] - eye1[1], eye3[2] - eye1[2])).toBeGreaterThan(0.5);
    await page.locator('[data-wt=view-save]').click();
    await expect(rows(page)).toHaveCount(3);
    await expect.poll(async () => ((await record(request)).views ?? []).map((v: any) => v.mode)).toEqual(['orbit', 'walk', 'orbit']);

    // gone to: a click on a name brings the mode and the eye back
    await rows(page).nth(1).locator('[data-wt=view-go]').click();
    await expect.poll(() => page.evaluate(() => window.__viewer!.mode)).toBe('walk');
    await page.locator('[data-wt=hud] [data-wt=exit]').click();
    await expect.poll(() => page.evaluate(() => window.__viewer!.mode)).toBe('orbit');
    await rows(page).nth(0).locator('[data-wt=view-go]').click();
    await expect.poll(async () => { const e = await page.evaluate(() => window.__fvs!.eye()); return Math.hypot(e[0] - eye1[0], e[1] - eye1[1], e[2] - eye1[2]); }).toBeLessThan(0.5);
    await rows(page).nth(2).locator('[data-wt=view-go]').click();
    await expect.poll(async () => { const e = await page.evaluate(() => window.__fvs!.eye()); return Math.hypot(e[0] - eye3[0], e[1] - eye3[1], e[2] - eye3[2]); }).toBeLessThan(0.5);

    // rename: a double-click, the hostile name typed, Enter keeps it; Escape cancels another
    const first = rows(page).nth(0), id1 = (await first.getAttribute('data-id'))!;
    const old1 = (await names(page))[0]!;
    await first.locator('[data-wt=view-go]').dblclick();
    await first.locator('[data-wt=view-rename]').fill('Cancelled name');
    await page.keyboard.press('Escape');
    await expect(first.locator('[data-wt=view-rename]')).toHaveCount(0);
    expect((await names(page))[0]).toBe(old1);
    await first.locator('[data-wt=view-go]').dblclick();
    await first.locator('[data-wt=view-rename]').fill(HOSTILE);
    await page.keyboard.press('Enter');
    await expect(first.locator('[data-wt=view-go]')).toHaveText(HOSTILE);
    await expect(page.locator('[data-wt=views] img')).toHaveCount(0);      // text, never an element
    // reorder: the third goes up one place; delete: the walk one, after the question (Keep first)
    const id2 = (await rows(page).nth(1).getAttribute('data-id'))!, id3 = (await rows(page).nth(2).getAttribute('data-id'))!;
    await rows(page).nth(2).locator('[data-wt=view-up]').click();
    await expect.poll(async () => rows(page).evaluateAll(es => es.map(e => e.getAttribute('data-id')))).toEqual([id1, id3, id2]);
    await rows(page).nth(2).locator('[data-wt=view-delete]').click();
    await page.locator('[data-wt=view-no]').click();
    await expect(rows(page)).toHaveCount(3);
    await rows(page).nth(2).locator('[data-wt=view-delete]').click();
    await page.locator('[data-wt=view-yes]').click();
    await expect(rows(page)).toHaveCount(2);

    await expect.poll(async () => ((await record(request)).views ?? []).map((v: any) => [v.id, v.name, v.mode])).toEqual([[id1, HOSTILE, 'orbit'], [id3, expect.any(String), 'orbit']]);
    const listed = await names(page);
    await page.reload();
    await viewerReady(page, 2);
    await expect(rows(page)).toHaveCount(2);
    expect(await names(page)).toEqual(listed);
    expect(await rows(page).evaluateAll(es => es.map(e => e.getAttribute('data-id')))).toEqual([id1, id3]);
    await expect(page.locator('[data-wt=views] img')).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  // ------------------------------------------------------------------------------------------------------------- Present
  test('Present: the panel hidden, Page Down / Page Up step the views and stop at each end, Esc ends it, the close button ends it (FVA-19)', async ({ page }) => {
    test.setTimeout(300_000);
    await openPage(page);
    for (let i = 0; i < 3; i++) {
      if (i > 0) await zoomOut(page);
      await page.locator('[data-wt=view-save]').click();
      await expect(rows(page)).toHaveCount(i + 1);
    }
    const list = await names(page);
    const root = page.locator('[data-wt=root]'), where = page.locator('[data-wt=present-where]');
    await rows(page).nth(0).locator('[data-wt=view-go]').click();
    const eye0 = await page.evaluate(() => window.__fvs!.eye());

    await page.locator('[data-wt=present]').click();
    await expect(root).toHaveAttribute('data-present', /.*/);
    await expect(page.locator('[data-wt=panel]')).toBeHidden();
    await expect(page.locator('[data-wt=present-bar]')).toBeVisible();
    await expect(where).toHaveText(`1 / 3  ${list[0]}`);
    // Page Down goes on, to the last; there it stops (no wrap)
    await page.keyboard.press('PageDown');
    await expect(where).toHaveText(`2 / 3  ${list[1]}`);
    await page.keyboard.press('PageDown');
    await expect(where).toHaveText(`3 / 3  ${list[2]}`);
    await page.keyboard.press('PageDown');
    await expect(where).toHaveText(`3 / 3  ${list[2]}`);
    const eyeLast = await page.evaluate(() => window.__fvs!.eye());
    expect(Math.hypot(eyeLast[0] - eye0[0], eyeLast[1] - eye0[1], eyeLast[2] - eye0[2])).toBeGreaterThan(0.5);
    // Page Up goes back, to the first; there it stops
    await page.keyboard.press('PageUp');
    await expect(where).toHaveText(`2 / 3  ${list[1]}`);
    await page.keyboard.press('PageUp');
    await page.keyboard.press('PageUp');
    await expect(where).toHaveText(`1 / 3  ${list[0]}`);
    await expect.poll(async () => { const e = await page.evaluate(() => window.__fvs!.eye()); return Math.hypot(e[0] - eye0[0], e[1] - eye0[1], e[2] - eye0[2]); }).toBeLessThan(0.5);
    // the bar's buttons step too
    await page.locator('[data-wt=present-next]').click();
    await expect(where).toHaveText(`2 / 3  ${list[1]}`);
    // Esc ends it: the panel is back
    await page.keyboard.press('Escape');
    await expect(root).not.toHaveAttribute('data-present', /.*/);
    await expect(page.locator('[data-wt=panel]')).toBeVisible();
    await expect(page.locator('[data-wt=present-bar]')).toBeHidden();

    // the close button ends it too
    await page.locator('[data-wt=present]').click();
    await expect(root).toHaveAttribute('data-present', /.*/);
    await expect(page.locator('[data-wt=panel]')).toBeHidden();
    await page.locator('[data-wt=present-end]').click();
    await expect(root).not.toHaveAttribute('data-present', /.*/);
    await expect(page.locator('[data-wt=panel]')).toBeVisible();
  });

  // ---------------------------------------------------------------------------------------------------------------- fit
  test('at 1366 x 768 the staff panel with its new sections, the app bar, and the Finishes and Light panels fit: no sideways scroll, every section and last control reachable (FVA-22)', async ({ page, request }) => {
    test.setTimeout(300_000);
    // a record with something in every new section: looks, four views, a light (set through the API, as a saved version has them)
    await openPage(page);
    for (let i = 0; i < 4; i++) {
      if (i > 0) await zoomOut(page);
      await page.locator('[data-wt=view-save]').click();
      await expect(rows(page)).toHaveCount(i + 1);
    }
    await page.locator('[data-wt=look-row][data-group=walls] [data-wt=look-swatch]').click();
    await page.locator('[data-wt=look-colour][data-colour="#16a085"]').click();
    await expect.poll(async () => { const r = await record(request); return [(r.views ?? []).length, r.looks?.walls]; }).toEqual([4, '#16a085']);
    await page.evaluate(() => window.__fvs!.frames(4));

    const m = await page.evaluate(() => {
      const p = document.querySelector<HTMLElement>('[data-wt=panel]')!, cs = getComputedStyle(p);
      const inP = (e: Element) => { const b = e.getBoundingClientRect(), q = p.getBoundingClientRect(); return b.height > 0 && b.top >= q.top - 0.5 && b.bottom <= q.bottom + 0.5 && b.left >= q.left - 0.5 && b.right <= q.right + 0.5; };
      const one = (wt: string) => document.querySelector<HTMLElement>(`[data-wt=${wt}]`);
      const r = p.getBoundingClientRect();
      const out: Record<string, unknown> = {
        onScreen: r.top >= 40 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
        scrolls: p.scrollHeight > p.clientHeight + 1, overflowY: cs.overflowY, wide: p.scrollWidth > p.clientWidth + 1,
      };
      // every section of the panel can be scrolled into the panel's box
      const sections: Record<string, boolean> = {};
      for (const wt of ['heading', 'modes', 'looks', 'views', 'furniture']) {
        const e = one(wt);
        if (!e) { sections[wt] = false; continue; }
        e.scrollIntoView({ block: 'start' });
        sections[wt] = inP(e) || e.getBoundingClientRect().height > p.clientHeight;   // a taller block starts at the top
      }
      out.sections = sections;
      // the views' controls, the last row's included, are reachable and on top
      const lastRow = [...document.querySelectorAll('[data-wt=views] [data-wt=view-row]')].pop()!;
      lastRow.scrollIntoView({ block: 'nearest' });
      out.lastViewRow = inP(lastRow);
      const save = one('view-save');
      save?.scrollIntoView({ block: 'nearest' });
      out.saveReachable = !!save && inP(save);
      p.scrollTop = p.scrollHeight;
      const last = [...p.querySelectorAll('button, input, [data-wt=furniture-reset]')].filter(e => (e as HTMLElement).offsetParent).pop();
      out.endReachable = !!last && inP(last);
      p.scrollTop = 0;
      out.bar = ['heights-status-text', 'finishes-open', 'light-open', 'max-send-open', 'downloads-menu'].map(id => {
        const el = document.querySelector(`[data-testid=${id}]`);
        if (!el) return [id, 'missing'];
        const b = el.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        const inside = b.width > 0 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
        return [id, inside && !!t && el.contains(t) ? 'ok' : `not reachable ${JSON.stringify([b.left, b.top, b.right, b.bottom])}`];
      });
      out.pageWide = document.documentElement.scrollWidth > innerWidth;
      return out;
    });
    test.info().annotations.push({ type: 'bank v2 staff app 1366x768 (FVA-22)', description: JSON.stringify(m) });
    expect(m).toMatchObject({
      onScreen: true, wide: false, lastViewRow: true, saveReachable: true, endReachable: true, pageWide: false,
      sections: { heading: true, modes: true, looks: true, views: true, furniture: true },
      bar: [['heights-status-text', 'ok'], ['finishes-open', 'ok'], ['light-open', 'ok'], ['max-send-open', 'ok'], ['downloads-menu', 'ok']],
    });
    expect(!m.scrolls || /auto|scroll/.test(String(m.overflowY))).toBe(true);

    // the Light panel (opened from the app bar): inside the window, its first and last controls reachable
    await page.getByTestId('light-open').click();
    await page.locator('[data-testid=light-mode][data-mode=day]').click();
    const box = (id: string) => page.getByTestId(id).evaluate(e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: innerWidth, h: innerHeight }; });
    for (const id of ['light-panel', 'light-close', 'light-north', 'light-hour', 'light-shadows']) {
      const b = await box(id);
      expect(b.l >= 0 && b.t >= 0 && b.r <= b.w && b.b <= b.h, `${id} inside the window ${JSON.stringify(b)}`).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.getByTestId('light-close').click();
    await expect(page.getByTestId('light-panel')).toHaveCount(0);

    // the Finishes panel of the same page (no rooms in the seeded bank): the message inside the window, the close button reachable
    await page.getByTestId('finishes-open').click();
    for (const id of ['finishes-panel', 'finishes-close', 'finishes-no-rooms']) {
      const b = await box(id);
      expect(b.l >= 0 && b.t >= 0 && b.r <= b.w && b.b <= b.h, `${id} inside the window ${JSON.stringify(b)}`).toBe(true);
    }
    await page.getByTestId('finishes-close').click();
    await expect(page.getByTestId('finishes-panel')).toHaveCount(0);
  });

  // FV7 finding (docs/contract-issues/FV7.md section 3, fault 2), fixed by the main session: below 1536 px the app bar's
  // Finishes, Light, From 3ds Max and Client link buttons are icons, and the budget line gives way first (it truncates).
  test('at 1366 x 768 the app bar keeps every control and count of a changed version inside the window: the saved line, the deleted and edited counts, the budget line, Finishes, Light (FVA-22)', async ({ page, request }) => {
    test.setTimeout(240_000);
    await openPage(page);
    await page.evaluate(() => { const F = window.__host!.furniture!; F.removePiece('L1-plant-001'); F.setName!('L1-seat-004', 'Manager'); });
    await expect.poll(async () => Object.keys((await record(request)).pieceEdits ?? {}).sort()).toEqual(['L1-plant-001', 'L1-seat-004']);
    await expect(page.getByTestId('heights-status-text')).toHaveText('Furniture saved');
    await expect(page.getByTestId('boxes-deleted')).toBeVisible();
    await expect(page.getByTestId('boxes-edited')).toBeVisible();
    const bar = await page.evaluate(() => ['finishes-open', 'light-open', 'max-send-open', 'downloads-menu', 'heights-status-text', 'boxes-deleted', 'boxes-edited', 'budget-line'].map(id => {
      const el = document.querySelector(`[data-testid=${id}]`);
      if (!el) return [id, 'missing'];
      const b = el.getBoundingClientRect(), t = document.elementFromPoint(Math.min(b.left + b.width / 2, innerWidth - 1), b.top + b.height / 2);
      const inside = b.width > 0 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
      // FVR R5-2: when the bar is crowded the budget line gives way first, down to no width at all (then the project's name, never the controls)
      const gaveWay = id === 'budget-line' && b.width <= 1 && b.left >= 0 && b.right <= innerWidth;
      return [id, gaveWay || (inside && !!t && el.contains(t)) ? 'ok' : `not reachable ${JSON.stringify([b.left, b.top, b.right, b.bottom])}`];
    }));
    expect(bar.filter(([, state]) => state !== 'ok')).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });
});
