// The viewer step BE1 (docs/boxes/BE-DESIGN.md BE-2.2 - 2.6, BE-9; BEA-2, BEA-3, BEA-5, BEA-6, BEA-16; Playwright project
// `harness`): editing furniture boxes in the REAL viewer (createViewer with its real modes, OrbitControls, replay and
// photos; the core harness page /core/viewer.html, mounted here with options.editBoxes), in headless Edge with real WebGL,
// a real mouse and real keys:
//   WT_WEB_PORT=5781 WT_TMP="$TEMP/wt-be1" npx playwright test -c tests/e2e/playwright.config.ts --project=harness packages/viewer/test/harness/furniture/box-edit.spec.ts
// The staff app, the saved record and the 3ds Max file are the browser specs' (tests/e2e/box-edit.spec.ts, max-send.spec.ts).
import { expect, test, type Page } from '@playwright/test';
import type { FurnitureApi, FurnitureEdits, ViewerEvents, ViewerOptions } from '../../../src/contracts';

declare global { interface Window { __bxe1?: { boxes: ViewerEvents['boxeschange'][] } } }

/** Opens the core page without mounting, puts `record` in the project and mounts with `options` (the test hook is on). */
async function mount(page: Page, project: string, options: ViewerOptions, record?: FurnitureEdits): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`[exception] ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error' && !/favicon/.test(m.text()) && !/favicon\.ico$/.test(m.location().url)) errors.push(`[console.error] ${m.text()}`);
    if (m.type() === 'warning' && /\[viewer\] dispose left/.test(m.text())) errors.push(`[console.warn] ${m.text()}`);
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`/core/viewer.html?project=${project}&nomount=1`);
  await page.waitForFunction(() => !!window.__core && window.__core.status !== 'loading', undefined, { timeout: 90_000 });
  const failed = await page.evaluate(async ({ options, record }) => {
    const core = window.__core!;
    if (core.status !== 'loaded') return `the page did not load: ${core.error}`;
    if (record) Object.assign(core.project!, record);
    window.__bxe1 = { boxes: [] };
    const bad = window.__wtvMount!.mount({ ...options, download: () => {} });
    if (bad !== null) return bad;
    const viewer = window.__wtvMount!.viewer!;
    viewer.on('boxeschange', e => window.__bxe1!.boxes.push(e));
    await viewer.ready;
    return null;
  }, { options, record });
  expect(failed).toBeNull();
  return errors;
}
const STAFF: ViewerOptions = { editBoxes: true, furnitureHeights: 'host', build: 'skip' };
type BE = Required<FurnitureApi>;
/** Two frames later: what the viewer shows now. */
const settle = (page: Page) => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
const F = <T>(page: Page, fn: (F: BE) => T) => page.evaluate(`(${fn.toString()})(window.__host.furniture)`) as Promise<T>;
const selected = (page: Page) => F(page, f => f.selected());
const pieceOf = (page: Page, id: string) => page.evaluate(id => window.__host!.furniture!.pieces().find(p => p.id === id)!, id);
const edits = (page: Page) => F(page, f => f.edits());
const events = (page: Page) => page.evaluate(() => window.__bxe1!.boxes.map(e => e.source));
/** Client coordinates of a spot on the top of a box, `along` m from its middle along its long axis. */
const topOf = (page: Page, id: string, along = 0) => page.evaluate(({ id, along }) => {
  const h = window.__host!, p = h.furniture!.pieces().find(q => q.id === id)!, r = p.rot * Math.PI / 180;
  const fl = h.floors.find(f => f.key === p.floor)!;
  h.camera.updateMatrixWorld();
  const v = new (window.__walkthrough!.THREE.Vector3)(p.x + along * Math.cos(r), fl.modelLevel + p.z1, -(p.y + along * Math.sin(r))).project(h.camera);
  const b = document.querySelector('[data-wt=root]')!.getBoundingClientRect();
  return [b.left + (v.x + 1) / 2 * b.width, b.top + (1 - v.y) / 2 * b.height] as [number, number];
}, { id, along });
/** The view from above, level 2 alone (as box-delete.spec.ts looks at the mini model). */
const fromAbove = (page: Page) => page.evaluate(() => {
  const h = window.__host!;
  window.__walkthrough!.viewer.showFloors('L2');
  h.camera.position.set(0, 40, 8); h.controls.target.set(0, 0, 0); h.controls.update(); h.camera.updateMatrixWorld();
});
/** A client point over an empty spot of a floor's plate (the first thing the pointer's ray meets is that plate). */
const plateSpot = (page: Page, floor: string, avoid: [number, number][] = []) => page.evaluate(({ floor, avoid }) => {
  const h = window.__host!, T = window.__walkthrough!.THREE, fl = h.floors.find(f => f.key === floor)!;
  const ray = new T.Raycaster(), b = document.querySelector('[data-wt=root]')!.getBoundingClientRect();
  const boxes = h.furniture!.pieces().map(p => h.furniture!.meshOf(p.id)!).filter(m => m.visible);
  h.camera.updateMatrixWorld();
  for (let x = -3; x <= 5; x += 0.5) for (let y = -3; y <= 5; y += 0.5) {
    const v = new T.Vector3(x, fl.modelLevel, -y).project(h.camera);
    const at: [number, number] = [b.left + (v.x + 1) / 2 * b.width, b.top + (1 - v.y) / 2 * b.height];
    if (at[0] < 400 || at[0] > b.right - 330 || at[1] < 60 || at[1] > b.bottom - 80) continue;     // clear of the panel and the card
    if (avoid.some(a => Math.hypot(a[0] - at[0], a[1] - at[1]) < 80)) continue;
    ray.setFromCamera(new T.Vector2(v.x, v.y), h.camera);
    const hit = ray.intersectObjects([...boxes, ...fl.colliders, ...fl.walkables], false)[0];
    if (hit && fl.walkables.includes(hit.object as never)) return { at, x: hit.point.x, y: -hit.point.z };
  }
  return null;
}, { floor, avoid });
const T2 = 'L2-table-001', SEAT = 'L2-seat-001', PC = 'L2-computer-001', EDGE = -0.55;

test('several boxes: Shift+click and an Alt frame select (a real mouse); the card moves them to a kind and to a new kind, one step each; Ctrl+Z undoes (BEA-3)', async ({ page }) => {
  const errors = await mount(page, 'mini', STAFF);
  await fromAbove(page);
  await page.mouse.click(...await topOf(page, T2, EDGE));
  expect(await selected(page)).toEqual([T2]);
  await page.keyboard.down('Shift');
  await page.mouse.click(...await topOf(page, SEAT));
  await page.keyboard.up('Shift');
  expect(await selected(page)).toEqual([T2, SEAT]);
  const card = page.locator('[data-wt=box-card]');
  await expect(card.locator('[data-wt=box-many]')).toHaveText('2 boxes · Table / desk 1, Chair / stool 1');
  await expect(card.locator('[data-wt=box-delete]')).toHaveText('Delete 2 boxes (Del)');
  await settle(page);
  expect(await page.evaluate(() => window.__host!.floors[0]!.group.parent!.getObjectByName('furniture-selection-more')!.children.filter(c => c.visible).length)).toBe(1);
  // to a kind: one step
  await card.locator('[data-wt=box-kind-select]').selectOption('cabinet');
  expect([(await pieceOf(page, T2)).kind, (await pieceOf(page, SEAT)).kind]).toEqual(['cabinet', 'cabinet']);
  expect(await events(page)).toEqual(['edited']);
  await page.keyboard.press('Control+z');
  expect([(await pieceOf(page, T2)).kind, (await pieceOf(page, SEAT)).kind]).toEqual(['table', 'seat']);
  // the Alt frame: the boxes whose middle is inside; the view does not turn
  const [a, s] = [await topOf(page, T2), await topOf(page, SEAT)];
  const from = [Math.min(a[0], s[0]) - 50, Math.min(a[1], s[1]) - 50] as const, to = [Math.max(a[0], s[0]) + 50, Math.max(a[1], s[1]) + 50] as const;
  const cam0 = await page.evaluate(() => window.__host!.camera.position.toArray());
  await page.keyboard.press('Escape');
  await page.keyboard.down('Alt');
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await expect(page.locator('[data-wt=box-frame]')).toBeVisible();
  await page.mouse.move(to[0], to[1], { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await settle(page);
  expect(await selected(page)).toEqual(expect.arrayContaining([T2, SEAT, PC]));
  expect(await page.evaluate(() => window.__host!.camera.position.toArray())).toEqual(cam0);
  expect(await page.evaluate(() => window.__host!.controls.enabled)).toBe(true);
  await expect(page.locator('[data-wt=box-frame]')).toBeHidden();
  // to a new kind: name and colour, one step
  const n = (await selected(page)).length;
  await card.locator('[data-wt=box-kind-select]').selectOption({ label: 'New kind…' });
  await card.locator('[data-wt=box-newkind-name]').fill('Workbench');
  await card.locator('[data-wt=box-newkind-ok]').click();
  const kinds = await F(page, f => f.pieces().filter(p => p.kind === 'custom-1').map(p => p.id));
  expect(kinds.length).toBe(n);
  await expect(page.locator('[data-wt=furniture-row][data-kind="custom-1"] [data-wt=kind-label]')).toHaveText(`Workbench (${n})`);
  expect((await events(page)).length).toBe(3);
  await page.keyboard.press('Control+z');
  expect(await F(page, f => f.kinds().some(k => k.key === 'custom-1'))).toBe(false);
  expect(await F(page, f => f.edits().pieceEdits ?? {})).toEqual({});
  expect(errors).toEqual([]);
});

test('Move mode with a real drag (a plain drag turns the view); turn, typed sides with the folding line, Back to the drawing (BEA-6)', async ({ page }) => {
  const errors = await mount(page, 'mini', STAFF);
  await fromAbove(page);
  const at = await topOf(page, T2, EDGE);
  await page.mouse.click(...at);
  // a plain drag on the selected box turns the view: nothing moves
  const cam0 = await page.evaluate(() => window.__host!.camera.position.toArray());
  await page.mouse.move(at[0], at[1]);
  await page.mouse.down();
  await page.mouse.move(at[0] + 80, at[1] + 40, { steps: 6 });
  await page.mouse.up();
  await settle(page);
  expect(await page.evaluate(() => window.__host!.camera.position.toArray())).not.toEqual(cam0);
  expect(await edits(page)).toEqual({});
  expect(await selected(page)).toEqual([T2]);
  // Move mode (M): a drag on the selected box moves it; its computer follows; one place, one step
  await fromAbove(page);
  await page.keyboard.press('m');
  const card = page.locator('[data-wt=box-card]');
  await expect(card.locator('[data-wt=box-move]')).toHaveText('Moving… (M)');
  const before = await pieceOf(page, T2), pc0 = await pieceOf(page, PC);
  const from = await topOf(page, T2, EDGE);
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0] + 30, from[1] + 15, { steps: 3 });
  await page.mouse.move(from[0] + 60, from[1] + 30, { steps: 3 });
  await settle(page);
  expect(Math.abs((await pieceOf(page, T2)).x - before.x)).toBe(0);    // live on the screen, not in the record until the release
  await page.mouse.up();
  await settle(page);
  const after = await pieceOf(page, T2), pc = await pieceOf(page, PC);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(0.3);
  expect(after.placed).toBe(true);
  expect(pc.follows).toBe(T2);
  expect(pc.x - pc0.x).toBeCloseTo(after.x - before.x, 2);
  expect(Object.keys((await edits(page)).pieceEdits ?? {})).toEqual([T2]);
  expect(await page.evaluate(() => window.__host!.controls.enabled)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(card.locator('[data-wt=box-move]')).toHaveText('Move (M)');
  await page.keyboard.press('Control+z');
  expect(await edits(page)).toEqual({});
  // turn, the sides (with the folding line), Back to the drawing: the card's own controls
  await card.locator('[data-wt=box-turn-right]').click();
  expect((await pieceOf(page, T2)).rot).toBe(135);
  await card.locator('[data-wt=box-long]').fill('600');
  await card.locator('[data-wt=box-short]').fill('1200');
  await card.locator('[data-wt=box-short]').press('Enter');
  await expect(card.locator('[data-wt=box-fold]')).toHaveText('Shown as 1200 × 600, turned 90°: the same box');
  // since the review of 8 Dec (R1-6) a place keeps its real turn in [0, 360): 135 + 90 = 225 (it was the folded 45)
  expect(await pieceOf(page, T2)).toMatchObject({ w: 1.2, d: 0.6, rot: 225 });
  await card.locator('[data-wt=box-rot]').fill('10');
  await card.locator('[data-wt=box-rot]').press('Enter');
  expect((await pieceOf(page, T2)).rot).toBe(10);
  await card.locator('[data-wt=box-back]').click();
  expect(await edits(page)).toEqual({});
  expect(await pieceOf(page, T2)).toMatchObject({ x: before.x, y: before.y, rot: before.rot, w: before.w, d: before.d });
  expect(errors).toEqual([]);
});

test('Add box: a real click and a real drag on a floor; the box is selected and stops Walk; Shift keeps adding; Esc ends it (BEA-5)', async ({ page }) => {
  const errors = await mount(page, 'mini', STAFF);
  await fromAbove(page);
  await page.locator('[data-wt=furniture-add]').click();
  await expect(page.locator('[data-wt=box-add-hint]')).toHaveText('Click a floor to place a Other furniture box · drag for its size · Shift+click to place more · Esc to stop');
  const spot = await plateSpot(page, 'L2');
  expect(spot, 'an empty spot of Level 2 on the screen').not.toBeNull();
  await page.mouse.click(...spot!.at);
  await settle(page);
  expect(await selected(page)).toEqual(['L2-other-901']);
  const p = await pieceOf(page, 'L2-other-901');
  expect(p).toMatchObject({ added: 'app', w: 0.6, d: 0.6, rot: 0, blocking: true });
  expect(p.x).toBeCloseTo(spot!.x, 1);
  expect(p.y).toBeCloseTo(spot!.y, 1);
  expect(await page.evaluate(() => { const h = window.__host!; return h.floors[1]!.colliders.includes(h.furniture!.meshOf('L2-other-901')!); })).toBe(true);
  await expect(page.locator('[data-wt=box-card] [data-wt=box-kind]')).toHaveText('Other furniture');
  await expect(page.locator('[data-wt=box-add-hint]')).toBeHidden();
  // Shift + a drag: a box of the drawn size, and add mode stays on
  await page.locator('[data-wt=furniture-add]').click();
  const two = await plateSpot(page, 'L2', [spot!.at]);
  expect(two).not.toBeNull();
  await page.keyboard.down('Shift');
  await page.mouse.move(two!.at[0] - 30, two!.at[1] - 15);
  await page.mouse.down();
  await page.mouse.move(two!.at[0] + 30, two!.at[1] + 15, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await settle(page);
  const drawn = await pieceOf(page, 'L2-other-902');
  expect(drawn.w).toBeGreaterThan(0.6);
  await expect(page.locator('[data-wt=box-add-hint]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-wt=box-add-hint]')).toBeHidden();
  expect(await events(page)).toEqual(['edited', 'edited']);
  expect(errors).toEqual([]);
});

test('an added box is in its floor\'s late list: hidden while the build replay fades, shown at its end (BEA-5)', async ({ page }) => {
  const errors = await mount(page, 'bank-v2', STAFF);
  const run = await page.evaluate(async () => {
    const h = window.__host!, F = h.furniture! as Required<FurnitureApi>, B = window.__build!, model = h.model;
    const first = F.pieces().find(p => p.kind === 'seat')!;
    const id = F.addBox({ floor: first.floor, x: first.x + model.offset[0] + 0.8, y: first.y + model.offset[1], kind: 'seat' })!;
    const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
    const fl = h.floors.find(f => f.key === first.floor)!;
    const out: Record<string, unknown> = { id, late: fl.late.includes(F.meshOf(id)!) };
    window.__walkthrough!.viewer.replay!.openSettings();
    B.generate();
    B.seek(0.3);
    await frame();
    out.mid = F.meshOf(id)!.visible;
    B.seek(1);
    await frame();
    B.skip();
    await frame();
    out.end = F.meshOf(id)!.visible;
    return out;
  });
  expect(run).toMatchObject({ late: true, mid: false, end: true });
  expect(errors).toEqual([]);
});

test('the legend: a real double-click renames a kind (Enter keeps, Escape cancels); the palette recolours; boxes and the list follow (BEA-2)', async ({ page }) => {
  const errors = await mount(page, 'mini', STAFF);
  const label = page.locator('[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-label]');
  await label.scrollIntoViewIfNeeded();
  await label.dblclick();
  const input = page.locator('[data-wt=kind-rename]');
  await expect(input).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Guest chair');
  await page.keyboard.press('Enter');
  await expect(label).toHaveText('Guest chair (4)');
  expect(await F(page, f => f.csv().split('\r\n').find(l => l.startsWith('L1-seat-001,'))!.split(',')[3])).toBe('Guest chair');
  await label.dblclick();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Nope');
  await page.keyboard.press('Escape');
  await expect(label).toHaveText('Guest chair (4)');
  expect(await page.evaluate(() => window.__walkthrough!.viewer.mode)).toBe('orbit');   // no key reached the modes
  // the palette
  await page.locator('[data-wt=furniture-row][data-kind="seat"] [data-wt=kind-swatch]').click();
  const pal = page.locator('[data-wt=kind-palette]');
  await expect(pal).toBeVisible();
  await pal.locator('[data-wt=palette-swatch][data-colour="#16a085"]').click();
  await expect(pal).toBeHidden();
  expect(await page.evaluate(() => (window.__host!.furniture!.meshOf('L1-seat-001')!.material as unknown as { color: { getHexString(): string } }).color.getHexString())).toBe('16a085');
  expect(await edits(page)).toEqual({ kindEdits: { seat: { label: 'Guest chair', colour: '#16a085' } } });
  expect(await events(page)).toEqual(['edited', 'edited']);
  expect(errors).toEqual([]);
});

test('at 1366 x 768 the card of one box and of several is on screen, every control reachable and on top (BEA-16)', async ({ page }) => {
  const errors = await mount(page, 'mini', STAFF);
  await fromAbove(page);
  await page.mouse.click(...await topOf(page, T2, EDGE));
  const reach = (wts: string[]) => page.evaluate(wts => wts.map(wt => {
    const e = document.querySelector<HTMLElement>(`[data-wt=box-card] [data-wt=${wt}]`);
    if (!e) return [wt, 'missing'];
    const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const inside = r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    return [wt, inside && !!top && (e === top || e.contains(top)) ? 'ok' : `not reachable ${JSON.stringify([r.left, r.top, r.right, r.bottom])}`];
  }), wts);
  const one = ['box-kind-select', 'box-name', 'box-move', 'box-turn-left', 'box-turn-right', 'box-rot', 'box-long', 'box-short', 'box-delete', 'box-close'];
  expect(await reach(one)).toEqual(one.map(wt => [wt, 'ok']));
  await page.keyboard.down('Shift');
  await page.mouse.click(...await topOf(page, SEAT));
  await page.keyboard.up('Shift');
  const many = ['box-kind-select', 'box-move', 'box-delete', 'box-close'];
  expect(await reach(many)).toEqual(many.map(wt => [wt, 'ok']));
  const box = await page.locator('[data-wt=box-card]').boundingBox();
  expect(box!.y + box!.height).toBeLessThan(768);
  expect(errors).toEqual([]);
});
