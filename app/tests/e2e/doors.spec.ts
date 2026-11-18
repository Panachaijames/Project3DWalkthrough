// The door finder's second round in Edge (docs/doors/DESIGN.md DR-3.1 - DR-3.5, DR-6.2 "O4 browser specs"; DRA-9, DRA-10,
// DRA-11, DRA-13, DRA-15, DRA-21). Two arms, each skipped in the other's set-up:
//   * the mock arm (WT_SERVE=web: this spec starts the mock API, apps/web/test/mock-api, which knows the reference
//     building with O3's door symbol, its two wall lines across and a loose armchair, and reads every DWG as the bank):
//       1. the rules line names the last build's finder and says when the next differs, "Use door finder 2" only on the
//          mix, the Floors step's fold with its two selects and the line of what the first finder leaves out (DRA-11);
//       2. the door-symbol card: a click on its marker selects the symbol; "Set aside the 2 lines across it" (one
//          change, the lines only; after Rebuild the door is found); "Not a door: set it aside" (one change, floorPast;
//          after Rebuild the flag is gone and the openings are as they were) (DRA-9, DRA-10);
//       3. the moved room fix's card (DR-3.5.5): "Move it to KITCHEN (19.7 m²)", "Keep it here" and "Remove the fix", each
//          answering the card after Rebuild (DRA-15's screen part);
//       4. a One-item box over the doorway takes its wall lines, not the door symbol; a box round the symbol alone takes
//          it (DR-3.3.4, DRA-13);
//       5. the bank at the zoom its Check step opens at: the tooltip [data-plan-tip] names the line a click takes, wall
//          lines first (also where a line of another role lies nearer by less than a pixel), and the next click selects
//          exactly that key (DR-3.3.1 - 3.3.2, DRA-13, C3-10);
//   * the real-worker arm (the real API and builder; heavy: a reading and two builds):
//       6. tools/doors/make-door-dxf.py's `fill` drawing built with door finder 2 shows the door-symbol flag; "Add a door
//          here", Rebuild: the door L1-A01 is cut in the drawn-through wall; Save; the version's offline file walks through
//          every door, L1-A01 among them (DRA-21).
// Projects made here have e2e- ids. Canvas points go through the plan canvas's test hook window.__plan.toPage. Drawing text
// reaches the page as text only (the cards' and the tooltip's words are compared as text).
//
// The mock arm alone (Git Bash, from app/; O4's ports):
//   WT_WEB_PORT=5774 WT_API_PORT=8774 WT_TMP="$TEMP/wt-o4/mock" WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1 \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/doors.spec.ts
// The real-worker arm (the API serves a freshly seeded store in WT_TMP; the offline template built into WT_TMP):
//   npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$TEMP/wt-o4/real/offline-template"
//   WT_WEB_PORT=5774 WT_API_PORT=8774 WT_TMP="$TEMP/wt-o4/real" WT_SKIP_STORE_CHECK=1 \
//     WALKTHROUGH_OFFLINE_TEMPLATE="$TEMP/wt-o4/real/offline-template/viewer-template.html" \
//     npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/doors.spec.ts
// At integration the real arm runs in the full e2e run; the mock arm needs the mock run above (as rr-web.spec.ts).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { DOOR_SYMBOL_TITLE } from '../../apps/web/src/build/doorTexts';
import { sel as tidSel, TID, type TestId } from '../../apps/web/src/build/testids';
import {
  NEW_FINDER, NEW_RULES, OLD_FINDER, OLD_RULES, type BuildDetail, type BuildOverlay, type BuildSettings, type Flag, type LayerRole,
  type OverlayFloor, type PlanGeometry,
} from '../../apps/web/src/upload/contracts';
import { download, MOCK_API, useApi, viewerReady } from '../../apps/web/test/e2e/web-kit';
import { buildIdOf, getBuild, planOf, putBuildSettings, waitForReading, waitForResult } from '../../apps/web/test/e2e/upload-kit';
import { APP_DIR } from '../../apps/web/test/mock-api/fixtures';
import { doorKeys, MOCK_DOOR, MOCK_DOOR_AT, movedKitchenFix } from '../../apps/web/test/mock-api/rooms';
import { TARGET, TMP, waitReady } from './lib/target';
import { doorWalks } from './lib/walks';

/* eslint-disable @typescript-eslint/no-explicit-any */

test.skip(TARGET === 'prototype', 'the round\'s screens are the staff app\'s (E2E_TARGET=app)');
useApi();

type P2 = [number, number];
const T = (page: Page | Locator, id: TestId) => page.locator(tidSel(id));
const byId = (page: Page | Locator, id: string) => page.locator(`[data-testid="${id}"]`);
const near = (a: readonly number[], b: readonly number[], tol: number) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) <= tol;

// ------------------------------------------------------------------------------------------------ the staff's words
// DR-3.1.4, DR-3.2.2 - 3.2.3, DR-3.5.5 (apps/web/src/build/{settingsEdit,FlagList}.ts: those modules import the app's '@/'
// paths, which the specs do not load, so the words are written out here)
const FINDER_SENTENCE = { v2: 'Doors and windows: door finder 2.', v1: 'Doors and windows: the first door finder (28 Oct).' };
const NEXT_SENTENCE = { v2: 'The next build uses door finder 2.', v1: 'The next build uses the first door finder (28 Oct).' };
const FIRST_FINDER_LEAVES_OUT = 'Leaves out door finder 2, swings left out of floors, loose furniture read as furniture, '
  + 'terrace names as labels and the note on a stair with no door';
const DOOR_KIND_TEXT = 'Door symbol with no opening';
const MOVED_TITLE = 'A room fix lands in a different room';
// the round's test ids (testids.ts is frozen: the components declare them; O3.md section 5)
const ID = {
  rulesFinder: 'rules-finder', useV2: 'rules-use-v2', finderChoice: 'finder-choice', leavesOut: 'finder-leaves-out',
  notDoor: 'flag-not-door', linesAcross: 'flag-lines-across', addDoor: 'flag-add-door',
  keepHere: 'flag-keep-here', moveFix: 'flag-move-fix', removeFix: 'flag-remove-fix', fixNote: 'fix-note',
};

// --------------------------------------------------------------------------------------------------------- helpers
function noDialogs(page: Page): string[] {
  const seen: string[] = [];
  page.on('dialog', d => { seen.push(d.message()); void d.dismiss(); });
  page.on('pageerror', e => seen.push(`[pageerror] ${e.message}`));
  return seen;
}

async function goStep(page: Page, step: string): Promise<void> {
  await page.getByTestId(`step-${step}`).click();
  await expect(page.getByTestId('build-page')).toHaveAttribute('data-step', step);
}

async function newProject(page: Page, name: string, id: string): Promise<void> {
  await page.goto('/projects');
  await page.getByTestId('new-project').click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  await page.getByTestId('np-name').fill(name);
  await page.getByTestId('np-id').fill(id);
  await page.getByTestId('np-create').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${id}/builds/new$`));
}

async function uploadAndContinue(page: Page, files: string[]): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(files);
  await expect(page.locator('[data-testid=upload-row][data-state=done]')).toHaveCount(files.length, { timeout: 120_000 });
  await page.getByTestId('start-build').click();
  await expect(page).toHaveURL(/\/builds\/\d{8}T\d{6}-[0-9a-f]{6}\?step=files$/);
}

/** The draft's settings with every source's units confirmed (the specs skip the Files step's Confirm). */
const confirmed = (s: BuildSettings): BuildSettings => ({ ...s, sources: s.sources.map(x => ({ ...x, unitsConfirmed: true })) });

/** Polls the API until the draft's saved settings pass `ok` (the page saves 800 ms after a change) and the page says
 *  saved; returns them. */
async function savedWhen(page: Page, request: APIRequestContext, projectId: string, buildId: string, ok: (s: BuildSettings) => boolean,
  what: string): Promise<BuildSettings> {
  let s: BuildSettings | null = null;
  await expect.poll(async () => {
    s = (await getBuild(request, projectId, buildId)).settings;
    return !!s && ok(s);
  }, { message: what, timeout: 30_000 }).toBe(true);
  await expect(page.getByTestId('settings-status')).toHaveAttribute('data-status', 'saved', { timeout: 30_000 });
  return s!;
}

/** A new project and its draft of the given files: waits for the reading, saves the draft's own settings (`edit`ed) with
 *  the layers reviewed and the units confirmed, and reloads the page on them. */
async function draft(page: Page, request: APIRequestContext, name: string, projectId: string, files: string[],
  edit: (s: BuildSettings) => BuildSettings = s => s): Promise<{ buildId: string; read: BuildDetail }> {
  await newProject(page, name, projectId);
  await uploadAndContinue(page, files);
  const buildId = await buildIdOf(page);
  const read = await waitForReading(request, projectId, buildId);
  await putBuildSettings(request, projectId, buildId, edit(confirmed(read.settings!)));
  await page.reload();
  await expect(page.getByTestId('build-page')).toBeVisible();
  return { buildId, read };
}

/** Builds from the Build step (the checklist clear) and waits for the run. */
async function buildNow(page: Page, request: APIRequestContext, projectId: string, buildId: string, after: string | null): Promise<BuildDetail> {
  await goStep(page, 'build');
  await expect(page.getByTestId('checklist-clear')).toBeVisible();
  await expect(page.getByTestId('settings-status')).toHaveAttribute('data-status', 'saved', { timeout: 30_000 });
  await expect(page.getByTestId('run-build')).toBeEnabled();
  await page.getByTestId('run-build').click();
  return waitForResult(page, request, projectId, buildId, after);
}

/** Rebuilds from the Check step once the settings are saved, and waits for the new result on the page. */
async function rebuild(page: Page, request: APIRequestContext, projectId: string, buildId: string, after: BuildDetail): Promise<BuildDetail> {
  await expect(page.getByTestId('settings-status')).toHaveAttribute('data-status', 'saved', { timeout: 30_000 });
  await expect(page.getByTestId('rebuild')).toBeEnabled();
  await page.getByTestId('rebuild').click();
  const d = await waitForResult(page, request, projectId, buildId, after.result!.runId);
  await expect(page.getByTestId('check-stale')).toHaveCount(0, { timeout: 30_000 });
  return d;
}

async function overlayOf(request: APIRequestContext, d: BuildDetail): Promise<BuildOverlay> {
  const r = await request.get(d.result!.urls.overlay);
  expect(r.status()).toBe(200);
  return (await r.json()) as BuildOverlay;
}

/** Counts the settings PUTs the page sends from now on. */
function countPuts(page: Page): { n: () => number } {
  let n = 0;
  page.on('request', r => { if (r.method() === 'PUT' && /\/builds\/[^/]+\/settings$/.test(new URL(r.url()).pathname)) n++; });
  return { n: () => n };
}

// ------------------------------------------------------------------------------------------------- the plan canvas
async function planHook(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => !!(window as any).__plan), { message: 'window.__plan (VITE_WTV_TEST_HOOK=1)' }).toBe(true);
  await page.getByTestId('check-canvas').scrollIntoViewIfNeeded();
}

/** The page pixel of a sheet point on the canvas, or null (window.__plan.toPage). */
const toPage = (page: Page, pt: P2) => page.evaluate(q => (window as any).__plan.toPage(q) as P2 | null, pt);

/** Whether the canvas itself is the element under each page point (not scrolled away, not covered). */
const onCanvas = (page: Page, pts: P2[]) => page.evaluate(list => {
  const c = document.querySelector('[data-testid=check-canvas] canvas');
  return list.map(([x, y]) => !!c && document.elementFromPoint(x, y) === c);
}, pts);

async function pagePoint(page: Page, pt: P2): Promise<P2> {
  const p = await toPage(page, pt);
  expect(p, `${pt} is on the plan canvas`).not.toBeNull();
  expect((await onCanvas(page, [p!]))[0], `the canvas is under ${pt} (page ${p})`).toBe(true);
  return p!;
}

async function clickPlan(page: Page, pt: P2): Promise<void> {
  const p = await pagePoint(page, pt);
  await page.mouse.click(p[0], p[1]);
}

/** A drag between two sheet points with the Select tool: a box. */
async function boxPlan(page: Page, from: P2, to: P2): Promise<void> {
  const a = await pagePoint(page, from), b = await pagePoint(page, to);
  await page.mouse.move(a[0], a[1]);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(b[0], b[1], { steps: 4 });
  await page.mouse.up();
}

/** Sets aside what is selected, reads the keys the settings then hold for the floor, and restores them one by one. */
async function setAsideAndRestore(page: Page, request: APIRequestContext, projectId: string, buildId: string, floor: string, n: number): Promise<string[]> {
  await page.getByTestId('set-aside').click();
  const s = await savedWhen(page, request, projectId, buildId, x => x.fixes.setAside.filter(r => r.floor === floor).length === n, `${n} items set aside`);
  const keys = s.fixes.setAside.filter(r => r.floor === floor).map(r => r.key);
  for (const k of keys) await page.locator(`[data-testid=set-aside-row][data-key="${k}"] [data-testid=restore-one]`).click();
  await savedWhen(page, request, projectId, buildId, x => x.fixes.setAside.filter(r => r.floor === floor).length === 0, 'restored');
  return keys;
}

// ---------------------------------------------------------------------------------------------- the mock's drawings
const MOCK_DIR = path.join(TMP, 'doors-spec', 'mock');
/** Two tiny DXFs named as the reference building's (the mock knows them by name; their bytes differ, so their sha1s). */
function referenceFiles(): string[] {
  mkdirSync(MOCK_DIR, { recursive: true });
  return ['ground', 'upper'].map(k => {
    const f = path.join(MOCK_DIR, `rooms-reference-${k}.dxf`);
    writeFileSync(f, `999\r\n${k}\r\n  0\r\nSECTION\r\n  2\r\nENTITIES\r\n  0\r\nENDSEC\r\n  0\r\nEOF\r\n`, 'latin1');
    return f;
  });
}
/** A tiny file with a DWG's first bytes: the mock reads any DWG as the bank (a first source as I1201, Level 1). */
function bankFile(): string {
  mkdirSync(MOCK_DIR, { recursive: true });
  const f = path.join(MOCK_DIR, 'bank-L1.dwg');
  writeFileSync(f, Buffer.concat([Buffer.from('AC1032', 'latin1'), Buffer.alloc(2048, 0x2e)]));
  return f;
}

// ===================================================================================================== the mock arm
test.describe('mock arm (the mock API: WT_SERVE=web)', () => {
  test.skip(!MOCK_API, 'the mock arm needs the mock API (WT_SERVE=web): its reference building carries the door symbol and the moved fix');

  // ----------------------------------------------------------------------------------------------------------- 1.
  test('DRA-11: the rules line names the last build\'s finder and the next one; Use door finder 2 on the mix only; the fold\'s two selects', async ({ page, request }) => {
    test.setTimeout(6 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-doors-rules';
    const { buildId, read } = await draft(page, request, 'E2E Doors rules', projectId, referenceFiles());
    expect(read.settings!.options, 'a new draft gets the new rules and door finder 2 (DR-3.1.2)').toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    const finder = byId(page, ID.rulesFinder), sentence = finder.locator(':scope > span'), useV2 = byId(page, ID.useV2);
    const optionsNow = async () => (await getBuild(request, projectId, buildId)).settings!.options;

    // Floors, before any build: the settings' finder, no button
    await goStep(page, 'floors');
    await expect(T(page, TID.rulesLine)).toHaveAttribute('data-rules', 'new');
    await expect(finder).toHaveAttribute('data-finder', 'v2');
    await expect(finder).not.toHaveAttribute('data-next', /./);
    await expect(sentence).toHaveText(FINDER_SENTENCE.v2);
    await expect(useV2).toHaveCount(0);
    // the fold: "Doors and floors" set to the first finder -> one line of what it leaves out; the mix offers door finder 2
    await page.locator(`${tidSel(TID.earlierRules)} > summary`).click();
    await expect(T(page, TID.rulesChoice)).toHaveValue('new');
    await expect(byId(page, ID.finderChoice)).toHaveValue('v2');
    await expect(byId(page, ID.leavesOut)).toHaveCount(0);
    await byId(page, ID.finderChoice).selectOption('v1');
    await savedWhen(page, request, projectId, buildId, s => s.options.openings === 'v1', 'openings v1 saved');
    expect(await optionsNow()).toMatchObject({ ...NEW_RULES, ...OLD_FINDER });
    await expect(byId(page, ID.leavesOut)).toHaveText(FIRST_FINDER_LEAVES_OUT);
    await expect(finder).toHaveAttribute('data-finder', 'v1');
    await expect(sentence).toHaveText(FINDER_SENTENCE.v1);
    await expect(useV2).toHaveText('Use door finder 2');
    await expect(T(page, TID.rulesLine)).toHaveAttribute('data-rules', 'new');

    // Build with the first finder: the line names it; Use door finder 2 -> "The next build uses door finder 2."
    let d = await buildNow(page, request, projectId, buildId, null);
    expect(d.result!.doorFinder).toBe('v1');
    await expect(finder).toHaveAttribute('data-finder', 'v1');
    await expect(finder).not.toHaveAttribute('data-next', /./);
    await expect(useV2).toBeVisible();
    await useV2.click();
    await savedWhen(page, request, projectId, buildId, s => s.options.openings === 'v2', 'Use door finder 2 saved');
    expect(await optionsNow()).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    await expect(finder).toHaveAttribute('data-finder', 'v1');
    await expect(finder).toHaveAttribute('data-next', 'v2');
    await expect(sentence).toHaveText(`${FINDER_SENTENCE.v1} ${NEXT_SENTENCE.v2}`);
    await expect(useV2).toHaveCount(0);
    d = await buildNow(page, request, projectId, buildId, d.result!.runId);
    expect(d.result!.doorFinder).toBe('v2');
    await expect(finder).toHaveAttribute('data-finder', 'v2');
    await expect(finder).not.toHaveAttribute('data-next', /./);
    await expect(sentence).toHaveText(FINDER_SENTENCE.v2);

    // the earlier way brings back the first finder (DR-3.1.3): both pairs in one change; its own button sets both back
    await goStep(page, 'floors');
    await page.locator(`${tidSel(TID.earlierRules)} > summary`).click();
    await T(page, TID.rulesChoice).selectOption('earlier');
    await savedWhen(page, request, projectId, buildId, s => s.options.slabs === OLD_RULES.slabs && s.options.openings === 'v1', 'the earlier way saved');
    expect(await optionsNow()).toMatchObject({ ...OLD_RULES, ...OLD_FINDER });
    await expect(T(page, TID.rulesLine)).toHaveAttribute('data-rules', 'earlier');
    await expect(byId(page, ID.finderChoice)).toHaveValue('v1');
    await expect(byId(page, ID.leavesOut)).toHaveText(FIRST_FINDER_LEAVES_OUT);
    await expect(finder).toHaveAttribute('data-finder', 'v2');
    await expect(finder).toHaveAttribute('data-next', 'v1');
    await expect(sentence).toHaveText(`${FINDER_SENTENCE.v2} ${NEXT_SENTENCE.v1}`);
    await expect(useV2, 'not on the earlier way: its own button sets both').toHaveCount(0);
    await T(page, TID.rulesUseNew).click();
    await savedWhen(page, request, projectId, buildId, s => s.options.slabs === NEW_RULES.slabs && s.options.openings === 'v2', 'the new way saved');
    expect(await optionsNow()).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    await expect(T(page, TID.rulesLine)).toHaveAttribute('data-rules', 'new');
    await expect(finder).toHaveAttribute('data-finder', 'v2');
    await expect(finder).not.toHaveAttribute('data-next', /./);
    await expect(byId(page, ID.finderChoice)).toHaveValue('v2');
    await expect(byId(page, ID.leavesOut)).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  // ----------------------------------------------------------------------------------------------------------- 2.
  test('DRA-9 / DRA-10: the door-symbol card: its marker selects the symbol; the lines across it, then Not a door, each one change answered by Rebuild', async ({ page, request }) => {
    test.setTimeout(8 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-doors-card';
    const { buildId } = await draft(page, request, 'E2E Doors card', projectId, referenceFiles());
    let d = await buildNow(page, request, projectId, buildId, null);
    await goStep(page, 'check');
    let ov = await overlayOf(request, d);
    const G = ov.floors[0]!.key;
    const keys = doorKeys();
    const flagsOf = (o: BuildOverlay) => o.flags.filter(f => f.kind === 'door-symbol' && f.floor === G);
    expect(flagsOf(ov)).toHaveLength(1);
    const flag = flagsOf(ov)[0]!;
    expect(flag).toMatchObject({ severity: 'info', title: DOOR_SYMBOL_TITLE.swing, at: MOCK_DOOR_AT });
    expect(flag.ref).toMatchObject({ keys: keys.symbol, across: keys.across, a: MOCK_DOOR.hinge, b: MOCK_DOOR.closed });
    const openingsWithCard = ov.floors[0]!.openings.map(o => o.id);
    const card = page.locator(`[data-testid=flag][data-id="${flag.id}"]`);
    await expect(card).toHaveAttribute('data-kind', 'door-symbol');
    await expect(card).toHaveAttribute('data-severity', 'info');
    await expect(card).toContainText(DOOR_KIND_TEXT);
    await expect(card.getByTestId('flag-title')).toHaveText(DOOR_SYMBOL_TITLE.swing);
    await expect(byId(card, ID.notDoor)).toHaveText('Not a door: set it aside');
    await expect(byId(card, ID.linesAcross)).toHaveText('Set aside the 2 lines across it');
    await expect(byId(card, ID.linesAcross)).toHaveAttribute('data-count', '2');
    await expect(byId(card, ID.addDoor)).toHaveText('Add a door here');

    // a click on its marker (the arc's middle, off the wall line) selects the symbol: set aside, it is the arc's key
    await planHook(page);
    await clickPlan(page, MOCK_DOOR_AT);
    await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
    await expect(card).toHaveClass(/ring-2/);
    expect(await setAsideAndRestore(page, request, projectId, buildId, G, 1)).toEqual(keys.symbol);
    await expect(byId(card, ID.notDoor)).toBeEnabled();

    // "Set aside the 2 lines across it": one change, those two lines (no floorPast, as the Set aside button);
    // Rebuild finds the door
    const puts = countPuts(page);
    await byId(card, ID.linesAcross).click();
    let s = await savedWhen(page, request, projectId, buildId, x => x.fixes.setAside.length === 2, 'the 2 lines across set aside');
    expect(s.fixes.setAside.map(r => [r.floor, r.key, !!r.floorPast])).toEqual(keys.across.map(k => [G, k, false]));
    expect(puts.n(), 'one saved change').toBe(1);
    await expect(byId(card, ID.linesAcross)).toBeDisabled();
    await expect(card.locator(tidSel(TID.fixWaiting))).toBeVisible();
    d = await rebuild(page, request, projectId, buildId, d);
    ov = await overlayOf(request, d);
    expect(flagsOf(ov), 'the card is answered').toEqual([]);
    expect(ov.floors[0]!.openings.find(o => o.id === `${G}-003`), 'the door is found').toMatchObject({ kind: 'door', a: MOCK_DOOR.hinge, b: MOCK_DOOR.closed });
    await expect(page.locator('[data-testid=flag][data-kind=door-symbol]')).toHaveCount(0);

    // the two lines restored: the card is back, with the openings it had
    for (const k of keys.across) await page.locator(`[data-testid=set-aside-row][data-key="${k}"] [data-testid=restore-one]`).click();
    await savedWhen(page, request, projectId, buildId, x => x.fixes.setAside.length === 0, 'the lines restored');
    d = await rebuild(page, request, projectId, buildId, d);
    ov = await overlayOf(request, d);
    expect(flagsOf(ov)).toHaveLength(1);
    expect(ov.floors[0]!.openings.map(o => o.id)).toEqual(openingsWithCard);
    await expect(card).toBeVisible();

    // "Not a door: set it aside": one change, one SetAside per key with floorPast; after Rebuild the flag is gone and the
    // openings are the same (DRA-9)
    const puts2 = countPuts(page);
    await byId(card, ID.notDoor).click();
    s = await savedWhen(page, request, projectId, buildId, x => x.fixes.setAside.length === 1, 'the symbol set aside');
    expect(s.fixes.setAside.map(r => [r.floor, r.key, r.floorPast])).toEqual(keys.symbol.map(k => [G, k, true]));
    expect(puts2.n(), 'one saved change').toBe(1);
    await expect(byId(card, ID.notDoor)).toBeDisabled();
    await expect(card.locator(tidSel(TID.fixWaiting))).toBeVisible();
    d = await rebuild(page, request, projectId, buildId, d);
    ov = await overlayOf(request, d);
    expect(flagsOf(ov), 'the flag is gone').toEqual([]);
    expect(ov.floors[0]!.openings.map(o => o.id), 'the openings are the same').toEqual(openingsWithCard);
    await expect(page.locator('[data-testid=flag][data-kind=door-symbol]')).toHaveCount(0);
    expect(dialogs).toEqual([]);
  });

  // ----------------------------------------------------------------------------------------------------------- 3.
  test('DRA-15: the moved room fix\'s card: Move it to KITCHEN, Keep it here, Remove the fix, each answered by Rebuild', async ({ page, request }) => {
    test.setTimeout(8 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-doors-moved';
    const withMoved = (s: BuildSettings): BuildSettings => ({ ...s, fixes: { ...s.fixes, rooms: [movedKitchenFix(s.floors[0]!.key)] } });
    const { buildId, read } = await draft(page, request, 'E2E Doors moved', projectId, referenceFiles(), withMoved);
    const G = read.settings!.floors[0]!.key, src = read.settings!.floors[0]!.source;
    const moved = movedKitchenFix(G);
    let d = await buildNow(page, request, projectId, buildId, null);
    await goStep(page, 'check');
    const cardOf = async (o: BuildOverlay): Promise<{ flag: Flag; card: Locator }> => {
      const fl = o.flags.filter(f => f.kind === 'room-fix-moved' && f.floor === G);
      expect(fl, 'one moved room fix').toHaveLength(1);
      expect(fl[0]!.at, 'at the fix\'s own point').toEqual(moved.at);
      expect(fl[0]!.ref.a, 'a point in the room it was made for').toBeTruthy();
      const card = page.locator(`[data-testid=flag][data-id="${fl[0]!.id}"]`);
      await expect(card).toBeVisible();
      await expect(card.getByTestId('flag-title')).toHaveText(MOVED_TITLE);
      await expect(card).toHaveAttribute('data-severity', 'check');
      await expect(byId(card, ID.moveFix)).toHaveText('Move it to KITCHEN (19.7 m²)');
      await expect(byId(card, ID.keepHere)).toHaveText('Keep it here');
      await expect(byId(card, ID.removeFix)).toHaveText('Remove the fix');
      for (const id of [ID.moveFix, ID.keepHere, ID.removeFix]) await expect(byId(card, id)).toBeEnabled();
      return { flag: fl[0]!, card };
    };
    const answered = async (o: BuildOverlay) => {
      expect(o.flags.filter(f => f.kind === 'room-fix-moved'), 'the card is answered').toEqual([]);
      await expect(page.locator('[data-testid=flag][data-kind=room-fix-moved]')).toHaveCount(0);
    };
    /** The moved fix put back (a re-upload's fix again), built: its card is back. */
    const again = async (): Promise<{ flag: Flag; card: Locator }> => {
      await putBuildSettings(request, projectId, buildId, withMoved((await getBuild(request, projectId, buildId)).settings!));
      await page.reload();
      await goStep(page, 'check');
      d = await rebuild(page, request, projectId, buildId, d);
      return cardOf(await overlayOf(request, d));
    };
    const fixOf = (s: BuildSettings) => { expect(s.fixes.rooms).toHaveLength(1); return s.fixes.rooms![0]!; };

    // Move it to KITCHEN: the fix moves to the kitchen and remembers it, with this floor's source
    let { flag, card } = await cardOf(await overlayOf(request, d));
    await byId(card, ID.moveFix).click();
    let fix = fixOf(await savedWhen(page, request, projectId, buildId, x => {
      const f = x.fixes.rooms?.[0];
      return !!f && !near(f.at, moved.at, 0.001);
    }, 'moved'));
    expect(near(fix.at, flag.ref.a!, 0.001), `${fix.at} at ${flag.ref.a}`).toBe(true);
    expect(fix).toMatchObject({ floor: G, name: null, slab: 'auto', ceiling: 'none' });
    expect(fix.of).toMatchObject({ names: ['KITCHEN'], source: src });
    expect(fix.of!.area).toBeCloseTo(19.7, 1);
    await expect(card.locator(tidSel(TID.fixWaiting))).toBeVisible();
    d = await rebuild(page, request, projectId, buildId, d);
    await answered(await overlayOf(request, d));

    // Keep it here: the fix stays where it is and now remembers the room it lands in, with this floor's source
    ({ flag, card } = await again());
    await byId(card, ID.keepHere).click();
    fix = fixOf(await savedWhen(page, request, projectId, buildId, x => x.fixes.rooms?.[0]?.of?.source === src, 'kept'));
    expect(fix).toMatchObject({ floor: G, at: moved.at, name: null, slab: 'auto', ceiling: 'none' });
    expect(fix.of!.names, 'the room it lands in now, not the kitchen').not.toEqual(['KITCHEN']);
    expect(fix.of!.area).toBeGreaterThan(30);
    await expect(byId(card, ID.keepHere)).toBeDisabled();
    await expect(card.locator(tidSel(TID.fixWaiting))).toBeVisible();
    d = await rebuild(page, request, projectId, buildId, d);
    await answered(await overlayOf(request, d));

    // Remove the fix
    ({ flag, card } = await again());
    await byId(card, ID.removeFix).click();
    await savedWhen(page, request, projectId, buildId, x => (x.fixes.rooms ?? []).length === 0, 'removed');
    await expect(card.locator(tidSel(TID.fixWaiting))).toBeVisible();
    d = await rebuild(page, request, projectId, buildId, d);
    await answered(await overlayOf(request, d));
    expect(dialogs).toEqual([]);
  });

  // ----------------------------------------------------------------------------------------------------------- 4.
  test('DRA-13: a One-item box over the doorway takes its wall lines, not the door symbol; a box round the symbol alone takes it', async ({ page, request }) => {
    test.setTimeout(6 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-doors-box';
    const { buildId } = await draft(page, request, 'E2E Doors box', projectId, referenceFiles());
    const d = await buildNow(page, request, projectId, buildId, null);
    await goStep(page, 'check');
    const G = (await overlayOf(request, d)).floors[0]!.key;
    const keys = doorKeys();
    await planHook(page);
    await expect(page.getByTestId('pick-mode')).toHaveValue('item');
    // the doorway: the arc (A-DOOR, door role) and the two A-WALL lines across its span (x 9.3 - 10.6 m, y 4.4 and 4.6 m)
    // lie wholly inside; the box takes the two wall lines only
    await boxPlan(page, [9.2, 4.75], [10.7, 3.5]);
    await expect(page.getByTestId('selection-count')).toHaveText('2 selected');
    expect((await setAsideAndRestore(page, request, projectId, buildId, G, 2)).sort()).toEqual([...keys.across].sort());
    // round the arc alone (the lines across run on past both ends of this box): it holds door items only and takes them
    await boxPlan(page, [9.4, 4.7], [10.5, 3.5]);
    await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
    expect(await setAsideAndRestore(page, request, projectId, buildId, G, 1)).toEqual(keys.symbol);
    expect(dialogs).toEqual([]);
  });

  // ----------------------------------------------------------------------------------------------------------- 5.
  test('DRA-13: on the bank at the zoom its Check step opens at, the tooltip names the line a click takes (wall lines first) and the click selects that key', async ({ page, request }, testInfo) => {
    test.setTimeout(6 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-doors-pick';
    const { buildId } = await draft(page, request, 'E2E Doors pick', projectId, [bankFile()]);
    const d = await buildNow(page, request, projectId, buildId, null);
    await goStep(page, 'check');
    const detail = await getBuild(request, projectId, buildId);
    const ov = await overlayOf(request, d);
    const floor = ov.floors[0]!;
    const src = detail.sources.find(x => x.sha1 === floor.source)!;
    const plan = await planOf(request, src.urls!.plan);
    await planHook(page);
    const aims = await aimsOnWalls(page, plan, detail.settings!.layers, floor, ov.flags.filter(f => f.floor === floor.key));
    testInfo.annotations.push({ type: 'aims', description: JSON.stringify(aims) });
    console.log(`doors.spec bank aims: ${JSON.stringify(aims)}`);
    expect(aims.filter(a => a.why === 'wall first').length, 'aims where a line of another role lies nearer by less than 1 px').toBe(3);
    expect(aims.filter(a => a.why === 'on the line').length, 'aims on a wall line with nothing else near').toBe(2);
    // each aim: the tooltip names a line of the aim's structure group (the wall line, or a coincident one such as its fill's
    // edge, which a millionth of a pixel may order either way), and the click then selects exactly that key
    const tip = page.locator('[data-plan-tip]');
    const named: string[] = [];
    for (const [i, a] of aims.entries()) {
      await page.mouse.move(a.x, a.y);
      let text = '';
      await expect.poll(async () => { text = (await tip.textContent()) ?? ''; return Object.values(a.texts).includes(text); },
        { message: `the tooltip at ${a.x}, ${a.y} names one of ${Object.keys(a.texts).join(', ')} (it says "${text}")` }).toBe(true);
      await expect(tip).toBeVisible();
      named.push(Object.keys(a.texts).find(k => a.texts[k] === text)!);
      if (i > 0) await page.keyboard.down('Shift');
      await page.mouse.click(a.x, a.y);
      if (i > 0) await page.keyboard.up('Shift');
      await expect(page.getByTestId('selection-count')).toHaveText(`${i + 1} selected`);
    }
    console.log(`doors.spec the tooltip named: ${named.join(', ')}`);
    await page.getByTestId('set-aside').click();
    const s = await savedWhen(page, request, projectId, buildId, x => x.fixes.setAside.length === aims.length, 'the aimed lines set aside');
    expect(s.fixes.setAside.map(r => r.key).sort(), 'the keys the tooltip named').toEqual([...named].sort());
    expect(dialogs).toEqual([]);
  });
});

// ================================================================================== the bank's aims (test 5, in Node)
// DR-3.3.1 as the design writes it: within 6 px a click takes the nearest structure line (wall, column, glass, window,
// screen, railing) unless a line of another drawn role is more than 1 px nearer; grid, other and ignore lines only when
// nothing else is in reach; inside a group, the nearest. Worked out here from the plan the page shows, the draft's roles
// and the canvas's own mapping (window.__plan.toPage), at whole page pixels. Structure lines within 0.05 px of the
// nearest one form the aim's group (a wall line and its fill's coincident edge: the page may order them either way by a
// millionth of a pixel, so the spec does not repeat U-12.1's tie order), any of which the tooltip may name; an aim whose
// rule could go either way within 0.05 px (the 6 px reach, the 1 px margin) is not used, nor one near a flag marker (13 px
// ring) or an opening (6 px), which a click takes first, nor one where the canvas is not the element under the point.
const STRUCTURE = new Set<string>(['wall', 'column', 'glass', 'window', 'screen', 'railing']);
const FAINT = new Set<string>(['grid', 'other', 'ignore']);
const KNOWN = new Set<string>(['wall', 'column', 'glass', 'window', 'door', 'screen', 'stair', 'stair-above', 'railing', 'furniture',
  'room-name', 'room-outline', 'level', 'grid', 'light', 'other', 'ignore']);
const tierOf = (role: string | undefined): 0 | 1 | 2 => (role !== undefined && STRUCTURE.has(role) ? 0 : role === undefined || FAINT.has(role) || !KNOWN.has(role) ? 2 : 1);
const TYPE_NAMES = ['line', 'closed line', 'solid fill', 'pattern fill', 'text', 'block'];
const REACH_PX = 6, MARGIN_PX = 1, SAFE_PX = 0.05;

/** An aim: a page point, why it was chosen, and the tooltip text of each key of its structure group (key -> text); for a
 *  "wall first" aim, the nearer line of another role that the nearest rule of before took. */
interface Aim { x: number; y: number; why: 'wall first' | 'on the line'; texts: Record<string, string>; nearer: string | null }

function dist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + t * dx - px, y = ay + t * dy - py;
  return x * x + y * y;
}
const segD = (px: number, py: number, a: P2, b: P2) => Math.sqrt(dist2(px, py, a[0], a[1], b[0], b[1]));

function extentsOf(plan: PlanGeometry): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < plan.pts.length; i += 2) {
    const x = plan.origin[0] + plan.pts[i]! * plan.quantum, y = plan.origin[1] + plan.pts[i + 1]! * plan.quantum;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

/** Three aims where a line of another drawn role lies nearer than a wall line by less than the margin (the rule takes the
 *  wall line, the nearest rule of before took the other), and two aims on a wall line with nothing else near. */
async function aimsOnWalls(page: Page, plan: PlanGeometry, roles: Record<string, LayerRole>, floor: OverlayFloor, flags: Flag[]): Promise<Aim[]> {
  // the canvas's mapping, sheet m -> page px (no rotation, y down): from two points the hook places
  const [ex0, ey0, ex1, ey1] = extentsOf(plan);
  const placed: { s: P2; p: P2 }[] = [];
  for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7]) {
      const s: P2 = [ex0 + (ex1 - ex0) * fx, ey0 + (ey1 - ey0) * fy];
      if (placed.length && (Math.abs(s[0] - placed[0]!.s[0]) < 1 || Math.abs(s[1] - placed[0]!.s[1]) < 1)) continue;
      const p = await toPage(page, s);
      if (p) placed.push({ s, p });
      if (placed.length === 2) break;
    }
    if (placed.length === 2) break;
  }
  expect(placed.length, 'two sheet points on the canvas').toBe(2);
  const [m, n] = [placed[0]!, placed[1]!];
  const ax = (n.p[0] - m.p[0]) / (n.s[0] - m.s[0]), ay = (n.p[1] - m.p[1]) / (n.s[1] - m.s[1]);
  expect(Math.abs(ax + ay) / ax, 'the same scale both ways, y down').toBeLessThan(1e-6);
  const bx = m.p[0] - ax * m.s[0], by = m.p[1] - ay * m.s[1];
  const sheetToPage = (x: number, y: number): P2 => [ax * x + bx, ay * y + by];
  const [ox, oy] = plan.origin, q = plan.quantum;
  const pxPerQ = ax * q;
  const pageToQ = (X: number, Y: number): P2 => [((X - bx) / ax - ox) / q, ((Y - by) / ay - oy) / q];

  // the plan's segments (quanta), as the canvas's grid has them, in 2 m cells
  const it = plan.items, pts = plan.pts;
  const segE: number[] = [], segs: [number, number, number, number][] = [];
  for (let e = 0; e < it.key.length; e++) {
    const t = it.type[e]!, f = it.first[e]!, c = it.count[e]!;
    if (t === 5 || c === 0) continue;
    const ns = c === 1 ? 1 : (t === 1 || t === 2 || t === 3) ? (c >= 3 ? c : 1) : c - 1;
    for (let k = 0; k < ns; k++) {
      const a = f + k, b = c === 1 ? f : k + 1 < c ? f + k + 1 : f;
      segE.push(e);
      segs.push([pts[2 * a]!, pts[2 * a + 1]!, pts[2 * b]!, pts[2 * b + 1]!]);
    }
  }
  const CELL = 200, cells = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (let cx = Math.floor(Math.min(s[0], s[2]) / CELL); cx <= Math.floor(Math.max(s[0], s[2]) / CELL); cx++) {
      for (let cy = Math.floor(Math.min(s[1], s[3]) / CELL); cy <= Math.floor(Math.max(s[1], s[3]) / CELL); cy++) {
        const k = `${cx},${cy}`;
        let l = cells.get(k);
        if (!l) cells.set(k, l = []);
        l.push(i);
      }
    }
  });
  const tierOfEntry = (e: number) => tierOf(roles[plan.layers[it.layer[e]!]!] ?? 'other');
  /** Every entry within `r` quanta of a point, with its distance (quanta). */
  const within = (qx: number, qy: number, r: number): [number, number][] => {
    const best = new Map<number, number>();
    for (let cx = Math.floor((qx - r) / CELL); cx <= Math.floor((qx + r) / CELL); cx++) {
      for (let cy = Math.floor((qy - r) / CELL); cy <= Math.floor((qy + r) / CELL); cy++) {
        for (const i of cells.get(`${cx},${cy}`) ?? []) {
          const s = segs[i]!, dd = dist2(qx, qy, s[0], s[1], s[2], s[3]);
          if (dd > r * r) continue;
          const e = segE[i]!, was = best.get(e);
          if (was === undefined || dd < was) best.set(e, dd);
        }
      }
    }
    return [...best].map(([e, dd]) => [e, Math.sqrt(dd)] as [number, number]);
  };
  const r = REACH_PX / pxPerQ, margin = MARGIN_PX / pxPerQ, safe = SAFE_PX / pxPerQ;
  const textOf = (e: number) => `${plan.layers[it.layer[e]!]!}\n${TYPE_NAMES[it.type[e]!]!} · ${it.key[e]!}`;
  /** At a page point: the structure group the rule takes there (its nearest structure lines, within 0.05 px of each
   *  other), its distance, the nearest line of another drawn role surely in reach, and every line that may be in reach;
   *  null when the rule takes no structure line there, or might not by 0.05 px. */
  const judge = (X: number, Y: number) => {
    const [qx, qy] = pageToQ(X, Y);
    const all = within(qx, qy, r + safe);                       // every line that may be in reach
    const surely = all.filter(([, d]) => d <= r - safe);
    const structure = surely.filter(([e]) => tierOfEntry(e) === 0);
    if (!structure.length) return null;
    const s = Math.min(...structure.map(([, d]) => d));
    const group = all.filter(([e, d]) => tierOfEntry(e) === 0 && d - s < safe).map(([e]) => e);
    const drawn = all.filter(([e]) => tierOfEntry(e) === 1).map(([, d]) => d);
    if (drawn.length && s > Math.min(...drawn) + margin - 2 * safe) return null;  // a line of another role may win
    const nearer = surely.filter(([e, d]) => tierOfEntry(e) === 1 && d < s - safe).sort((a, b) => a[1] - b[1])[0] ?? null;
    return { group, s, nearer, all };
  };

  // what the page takes before a line: flag markers (dot 5 px, ring 13 px) and the overlay's openings (6 px)
  const markers = flags.filter(f => f.at).map(f => sheetToPage(f.at![0], f.at![1]));
  const openings = floor.openings.map(o => [sheetToPage(o.a[0], o.a[1]), sheetToPage(o.b[0], o.b[1])] as [P2, P2]);
  const box = await page.locator('[data-testid=check-canvas] canvas').boundingBox();
  expect(box, 'the canvas').not.toBeNull();
  const vp = page.viewportSize()!;
  const inView = (X: number, Y: number) => X >= Math.max(box!.x, 0) + 12 && X <= Math.min(box!.x + box!.width, vp.width) - 12
    && Y >= Math.max(box!.y, 0) + 12 && Y <= Math.min(box!.y + box!.height, vp.height) - 12;

  const out: Aim[] = [], used = new Set<string>();
  const want: Record<Aim['why'], number> = { 'wall first': 3, 'on the line': 2 };
  const count = (why: Aim['why']) => out.filter(a => a.why === why).length;
  for (let i = 0; i < segs.length && (count('wall first') < want['wall first'] || count('on the line') < want['on the line']); i++) {
    const e = segE[i]!;
    if (tierOfEntry(e) !== 0 || (it.type[e] !== 0 && it.type[e] !== 1) || used.has(it.key[e]!)) continue;
    const sg = segs[i]!;
    const A = sheetToPage(ox + sg[0] * q, oy + sg[1] * q), B = sheetToPage(ox + sg[2] * q, oy + sg[3] * q);
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (len < 16) continue;
    const nx = -(B[1] - A[1]) / len, ny = (B[0] - A[0]) / len;
    search: for (const t of [0.3, 0.5, 0.7]) {
      for (const off of [0, 1.5, -1.5, 2.5, -2.5, 3.5, -3.5]) {
        const X = Math.round(A[0] + (B[0] - A[0]) * t + nx * off), Y = Math.round(A[1] + (B[1] - A[1]) * t + ny * off);
        if (!inView(X, Y) || markers.some(p => Math.hypot(p[0] - X, p[1] - Y) < 16) || openings.some(([p, o]) => segD(X, Y, p, o) < 9)) continue;
        const j = judge(X, Y);
        if (!j || j.group.some(g => used.has(it.key[g]!))) continue;
        // wall first: a line of another drawn role (door, furniture, stair ...) lies nearer than the wall line, by less
        // than the 1 px margin: the nearest rule of before took it, the rule takes the wall line
        const wallFirst = !!j.nearer && count('wall first') < want['wall first'];
        // on the line: within 1 px of the wall line, and no line of another role within 1 px more (both rules agree)
        const onLine = !wallFirst && j.s * pxPerQ <= 1 && count('on the line') < want['on the line']
          && !j.all.some(([f, d]) => tierOfEntry(f) !== 0 && d - j.s < 1 / pxPerQ);
        if (!wallFirst && !onLine) continue;
        if (!(await onCanvas(page, [[X, Y]]))[0]) continue;        // the canvas itself is under the point
        out.push({
          x: X, y: Y, why: wallFirst ? 'wall first' : 'on the line', nearer: j.nearer ? it.key[j.nearer[0]]! : null,
          texts: Object.fromEntries(j.group.map(g => [it.key[g]!, textOf(g)])),
        });
        for (const g of j.group) used.add(it.key[g]!);
        break search;
      }
    }
  }
  return out;
}

// =============================================================================================== the real-worker arm
interface DoorManifest { variant: string; layers: Record<string, LayerRole>; floors: { key: string; name: string; level: number; wallHeight: number; file: string }[] }

/** A drawing of tools/doors/make-door-dxf.py (the builder Python), made once into the spec's temp folder. */
function doorDrawing(variant: 'fill'): { dxf: string; manifest: DoorManifest } {
  const dir = path.join(TMP, 'doors-spec', 'dxf');
  const dxf = path.join(dir, `${variant}-L1.dxf`), json = path.join(dir, `${variant}.json`);
  if (!existsSync(dxf) || !existsSync(json)) {
    mkdirSync(dir, { recursive: true });
    execFileSync(process.execPath, ['tools/run-builder-py.mjs', 'tools/doors/make-door-dxf.py', variant, dir], {
      cwd: APP_DIR, stdio: 'pipe', env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
  }
  return { dxf, manifest: JSON.parse(readFileSync(json, 'utf8')) as DoorManifest };
}

test.describe('real-worker arm (the real API and builder)', () => {
  test.skip(MOCK_API, 'the real arm builds a drawing with the real worker (WT_SERVE with api)');

  // ----------------------------------------------------------------------------------------------------------- 6.
  test('DRA-21: the fill drawing built with door finder 2 shows the door-symbol flag; Add a door here, Rebuild: L1-A01; Save; the offline file walks through it', async ({ page, request }, testInfo) => {
    test.setTimeout(30 * 60_000);
    const dialogs = noDialogs(page);
    const projectId = 'e2e-doors-added';
    const { dxf, manifest } = doorDrawing('fill');
    const want = manifest.floors[0]!;
    const L1 = want.key;
    const { buildId, read } = await draft(page, request, 'E2E Doors added', projectId, [dxf], s => ({
      ...s,
      layers: Object.fromEntries(Object.entries(s.layers).map(([k, v]) => [k, manifest.layers[k] ?? v])),
      floors: [{ ...s.floors[0]!, key: L1, name: want.name, level: want.level, wallHeight: want.wallHeight, area: { kind: 'wholeFile' } }],
    }));
    expect(read.settings!.options, 'a new draft gets the new rules and door finder 2 (DR-3.1.2)').toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    let d = await buildNow(page, request, projectId, buildId, null);
    expect(d.result!.doorFinder).toBe('v2');
    await expect(byId(page, ID.rulesFinder)).toHaveAttribute('data-finder', 'v2');
    await goStep(page, 'check');
    let ov = await overlayOf(request, d);
    const cards = ov.flags.filter(f => f.kind === 'door-symbol' && f.floor === L1);
    expect(cards, 'the door symbol in the drawn-through wall: one card').toHaveLength(1);
    const flag = cards[0]!;
    expect(flag).toMatchObject({ severity: 'info', title: DOOR_SYMBOL_TITLE.swing });
    expect(near(flag.ref.a!, [5.0, 3.0], 0.01) && near(flag.ref.b!, [5.0, 3.9], 0.01), `the span ${flag.ref.a} - ${flag.ref.b}`).toBe(true);
    const openingsBefore = ov.floors.find(f => f.key === L1)!.openings.map(o => o.id);
    const card = page.locator(`[data-testid=flag][data-id="${flag.id}"]`);
    await expect(card.getByTestId('flag-title')).toHaveText(DOOR_SYMBOL_TITLE.swing);
    await expect(byId(card, ID.notDoor)).toBeVisible();
    await expect(byId(card, ID.linesAcross), 'no line runs across a fill').toHaveCount(0);
    await expect(byId(card, ID.addDoor)).toBeEnabled();

    // Add a door here: one door added by hand on the span; waiting for Rebuild
    await byId(card, ID.addDoor).click();
    const s = await savedWhen(page, request, projectId, buildId, x => (x.fixes.addedOpenings ?? []).length === 1, 'the door added');
    const fix = s.fixes.addedOpenings![0]!;
    expect(fix).toMatchObject({ floor: L1, kind: 'door', head: null, sill: null });
    expect(near(fix.a, flag.ref.a!, 0.001) && near(fix.b, flag.ref.b!, 0.001), `${fix.a} - ${fix.b} on the span`).toBe(true);
    await expect(card.locator(tidSel(TID.fixWaiting))).toBeVisible();
    await expect(page.locator(`${tidSel(TID.fixRow)}[data-kind=added][data-waiting]`)).toHaveCount(1);

    // Rebuild: L1-A01 cut on the partition's centre line (x 5.0 m), 0.9 m wide, fixed; the card answered; no fix unmatched
    d = await rebuild(page, request, projectId, buildId, d);
    ov = await overlayOf(request, d);
    const fl = ov.floors.find(f => f.key === L1)!;
    const added = fl.openings.find(o => o.id === `${L1}-A01`);
    expect(added, `${L1}-A01 among ${JSON.stringify(fl.openings.map(o => o.id))}`).toMatchObject({ kind: 'door', fixed: true });
    expect(Math.abs(added!.a[0] - 5.0)).toBeLessThan(0.01);
    expect(Math.abs(added!.b[0] - 5.0)).toBeLessThan(0.01);
    expect(Math.hypot(added!.b[0] - added!.a[0], added!.b[1] - added!.a[1])).toBeCloseTo(0.9, 2);
    expect(fl.openings.map(o => o.id).sort()).toEqual([...openingsBefore, `${L1}-A01`].sort());
    expect(ov.flags.filter(f => f.kind === 'door-symbol'), 'the card is answered').toEqual([]);
    expect(ov.flags.filter(f => f.kind === 'fix-unmatched'), 'the added door found its wall').toEqual([]);
    await expect(page.locator('[data-testid=flag][data-kind=door-symbol]')).toHaveCount(0);
    await expect(page.locator(`${tidSel(TID.fixRow)}[data-kind=added]:not([data-waiting])`)).toHaveCount(1);
    await expect(page.locator(`${tidSel(TID.fixRow)}[data-kind=added] [data-testid=${ID.fixNote}]`)).toHaveCount(0);

    // Save: version 1; its offline file, opened from disk, walks through every door, L1-A01 among them
    await goStep(page, 'save');
    await expect(page.getByTestId('save-build')).toBeEnabled();
    await page.getByTestId('save-build').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/v/1$`), { timeout: 60_000 });
    await viewerReady(page, 1);
    const offline = await download(page, 'offlineHtml', testInfo);
    await page.goto(`${pathToFileURL(offline.file).href}?build=0&nodownload=1&test=1`);
    await waitReady(page);
    expect(await page.evaluate(k => {
      const v = (window as any).__viewer;
      if (v.mode !== 'walk') v.setMode('walk');
      v.goToFloor(k);
      return v.state.floor.key as string;
    }, L1)).toBe(L1);
    const walks = await doorWalks(page);
    testInfo.annotations.push({ type: 'doorWalks', description: JSON.stringify(walks.map(w => ({ id: w.id, kind: w.kind, fwd: w.fwd, back: w.back, ok: w.ok }))) });
    console.log(`doors.spec doorWalks: ${JSON.stringify(walks.map(w => ({ id: w.id, kind: w.kind, fwd: w.fwd, back: w.back, ok: w.ok })))}`);
    expect(walks.find(w => w.id === `${L1}-A01`), 'the added door is in the offline file').toMatchObject({ kind: 'door', ok: true });
    expect(walks.filter(w => w.kind === 'door' && !w.ok), JSON.stringify(walks)).toEqual([]);
    expect(dialogs).toEqual([]);
  });
});
