// R4b browser probe (one headless Edge, through the project's tools/cdp.mjs and its Edge lock). Staff app on 5786, API on
// 8786 (the R4b store). Usage: node probe-edge.mjs <app dir> <part: pick | grey | both>
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const APP = process.argv[2];
const PART = process.argv[3] || 'both';
const OUT = 'C:/Users/DWP2/AppData/Local/Temp/wt-ber/R4b';
const SHOTS = `${OUT}/shots`;
mkdirSync(SHOTS, { recursive: true });
const { launch, pageApi, sleep } = await import(pathToFileURL(path.join(APP, 'tools/cdp.mjs')).href);
const API = 'http://127.0.0.1:8786/api/projects/bank-sampeng/versions/2';
const PAGE = 'http://127.0.0.1:5786/projects/bank-sampeng/v/2';
const FIX = path.join(APP, 'fixtures/boxes/max-send');
const T0 = Date.now();
const log = (...a) => { const line = `[${((Date.now() - T0) / 1000).toFixed(1)}s] ` + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(line); appendFileSync(`${OUT}/probe-edge.journal.txt`, line + '\n'); };

const EMPTY = { heights: {}, pieceEdits: {}, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
async function putRecord(rec) {
  const g = await (await fetch(`${API}/furniture-heights`)).json();
  const r = await fetch(`${API}/furniture-heights`, { method: 'PUT', headers: { 'content-type': 'application/json', 'if-match': `"${g.revision}"` }, body: JSON.stringify({ ...EMPTY, ...rec }) });
  return r.status;
}

const { tab, close } = await launch({ port: 9786, profile: `${OUT}/edge-profile`, width: 1366, height: 768, step: 'ber-r4b' });
const pg = pageApi(tab);
await tab.send('DOM.enable');
const ev = pg.evaluate;
async function waitFor(expr, ms = 60000) {
  const t = Date.now();
  for (;;) {
    try { const v = await ev(expr); if (v) return v; } catch { /* loading */ }
    if (Date.now() - t > ms) throw new Error('timeout waiting for ' + expr);
    await sleep(150);
  }
}
const mouse = (type, x, y, extra = {}) => tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });
async function clickAt(x, y, modifiers = 0) {
  await mouse('mouseMoved', x, y, { button: 'none', modifiers });
  await mouse('mousePressed', x, y, { modifiers });
  await mouse('mouseReleased', x, y, { modifiers });
  await sleep(250);
}
async function clickText(text) {
  const c = await ev(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  if (!c) throw new Error('no button ' + text);
  await clickAt(c[0], c[1]);
}
async function clickSel(sel) {
  const c = await pg.center(sel);
  if (!c) throw new Error('no element ' + sel);
  await clickAt(c[0], c[1]);
}
// the page's helpers: screen point of a box (unit box: y 0 bottom, 1 top), every box hit on the ray through a point
const HELPERS = `(() => {
  const T = window.__walkthrough.THREE, cam = window.__host.camera;
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  const sceneOf = () => { let s = Object.values(window.__host.groups)[0]; while (s.parent) s = s.parent; return s; };
  const meshes = () => { const ids = new Set(window.__host.furniture.pieces().map(p => p.id)), out = []; sceneOf().traverse(o => { if (o.isMesh && o.userData && ids.has(String(o.userData.id))) out.push(o); }); return out; };
  const meshOf = id => meshes().find(m => m.userData.id === id) || null;
  window.__r4 = {
    canvas, meshOf,
    screen(id, h = 0.5) { const m = meshOf(id); if (!m) return null; m.updateWorldMatrix(true, false); const v = new T.Vector3(0, h, 0).applyMatrix4(m.matrixWorld).project(cam); const r = canvas.getBoundingClientRect(); return [Math.round((r.left + (v.x + 1) / 2 * r.width) * 10) / 10, Math.round((r.top + (1 - v.y) / 2 * r.height) * 10) / 10]; },
    hits(x, y) { const r = canvas.getBoundingClientRect(); const ray = new T.Raycaster(); cam.updateMatrixWorld(); ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1), cam); const vis = o => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; }; return ray.intersectObjects(meshes().filter(vis), false).slice(0, 4).map(h => [h.object.userData.id, Math.round(h.distance * 10000) / 10000, Math.round(h.point.y * 1000) / 1000]); },
    cam() { const t = window.__host.controls.target; return { pos: cam.position.toArray().map(v => Math.round(v * 1000) / 1000), target: [t.x, t.y, t.z].map(v => Math.round(v * 1000) / 1000) }; },
    tip() { const t = document.querySelector('[data-wt=furniture-tip]'); return t && t.style.display !== 'none' ? t.innerText.replace(/\\n+/g, ' | ') : null; },
    sel() { return window.__host.furniture.selected(); },
  };
  return true;
})()`;

async function openPage() {
  await tab.send('Page.navigate', { url: PAGE });
  await waitFor(`!!(window.__host && window.__host.furniture && window.__walkthrough && document.querySelector('[data-testid=max-send-open]'))`, 90000);
  await sleep(1500);
  await ev(HELPERS);
  await clickText('Level 1');
  await sleep(3000);                                   // the camera flies to Level 1
  await ev(HELPERS);
}

try {
  if (PART === 'pick' || PART === 'both') {
    log('=== PICK probe: fresh record (nothing edited)');
    log('PUT empty record', await putRecord({}));
    await openPage();
    const ct = 'L1-coffee-table-001', bench = 'L1-seat-028';
    const at = await ev(`__r4.screen(${JSON.stringify(ct)}, 0.5)`), atTop = await ev(`__r4.screen(${JSON.stringify(ct)}, 1)`);
    log('camera', await ev('__r4.cam()'));
    log('side table mid-height on screen', at, 'top', atTop, '| bench mid', await ev(`__r4.screen(${JSON.stringify(bench)}, 0.5)`));
    for (const [nm, p] of [['mid', at], ['top', atTop]]) log(`ray hits at the side table ${nm} point`, p, await ev(`__r4.hits(${p[0]}, ${p[1]})`));
    await mouse('mouseMoved', at[0], at[1], { button: 'none' }); await sleep(700);
    log('hover tip at the side table mid point:', await ev('__r4.tip()'));
    await clickAt(at[0], at[1]);
    log('plain click there selects', await ev('__r4.sel()'));
    await pg.shot(`${SHOTS}/p1-plain-click.png`);
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(300);
    log('after Esc selected', await ev('__r4.sel()'));
    // the walk's frame: 7 seats and 4 side tables of the waiting area
    const ids = ['L1-seat-024', 'L1-seat-026', 'L1-seat-028', 'L1-seat-031', 'L1-seat-033', 'L1-seat-035', 'L1-seat-036', 'L1-coffee-table-001', 'L1-coffee-table-002', 'L1-coffee-table-004', 'L1-coffee-table-005'];
    const pts = await ev(`${JSON.stringify(ids)}.map(id => __r4.screen(id, 0.5))`);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const a = [Math.min(...xs) - 12, Math.min(...ys) - 12], b = [Math.max(...xs) + 12, Math.max(...ys) + 12];
    log('Alt frame from', a, 'to', b);
    await mouse('mouseMoved', a[0], a[1], { button: 'none', modifiers: 1 });
    await mouse('mousePressed', a[0], a[1], { modifiers: 1 });
    for (let i = 1; i <= 8; i++) await mouse('mouseMoved', a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8, { modifiers: 1, buttons: 1 });
    await mouse('mouseReleased', b[0], b[1], { modifiers: 1 });
    await sleep(400);
    const framed = await ev('__r4.sel()');
    log('framed', framed.length, framed);
    log('camera after the frame', await ev('__r4.cam()'));
    const at2 = await ev(`__r4.screen(${JSON.stringify(ct)}, 0.5)`);
    log('side table mid point after the frame', at2, 'ray hits', await ev(`__r4.hits(${at2[0]}, ${at2[1]})`));
    await clickAt(at2[0], at2[1], 8);
    const after = await ev('__r4.sel()');
    log('Shift+click at the side table: taken out', framed.filter(x => !after.includes(x)), 'added', after.filter(x => !framed.includes(x)));
    await pg.shot(`${SHOTS}/p2-after-frame-shift-click.png`);
    await clickAt(at2[0], at2[1], 8);
    const after2 = await ev('__r4.sel()');
    log('a second Shift+click at the same point: taken out', after.filter(x => !after2.includes(x)), 'added', after2.filter(x => !after.includes(x)));
    log('console', pg.logs.filter(l => /exception|error/i.test(l)).slice(0, 10));
  }

  if (PART === 'pick2') {
    log('=== PICK probe 2: the walk\'s top view (host select of every Level 1 box frames them from above), the walk record');
    const walk = JSON.parse(readFileSync(`${OUT}/walk-record.json`, 'utf8'));
    delete walk.revision;
    log('PUT walk record', await putRecord(walk));
    await openPage();
    await ev(`(() => { const ids = window.__host.furniture.pieces().filter(p => p.floor === 'L1').map(p => p.id); window.__host.furniture.select(ids); return ids.length; })()`);
    await sleep(500);
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(600);
    log('camera', await ev('__r4.cam()'), 'selected', await ev('__r4.sel()'));
    const ct = 'L1-coffee-table-001', bench = 'L1-seat-028';
    for (const id of [ct, bench, 'L1-table-001', 'L1-atm-001']) log(id, 'mid', await ev(`__r4.screen(${JSON.stringify(id)}, 0.5)`), 'top', await ev(`__r4.screen(${JSON.stringify(id)}, 1)`), 'base', await ev(`__r4.screen(${JSON.stringify(id)}, 0)`));
    await pg.shot(`${SHOTS}/q0-top-view.png`);
    const spots = { walk: [753, 491], mid: await ev(`__r4.screen(${JSON.stringify(ct)}, 0.5)`), top: await ev(`__r4.screen(${JSON.stringify(ct)}, 1)`) };
    for (const [nm, p] of Object.entries(spots)) {
      log(`--- spot ${nm}`, p, 'ray hits', await ev(`__r4.hits(${p[0]}, ${p[1]})`));
      await mouse('mouseMoved', p[0] + 30, p[1] + 30, { button: 'none' }); await sleep(300);
      await mouse('mouseMoved', p[0], p[1], { button: 'none' }); await sleep(700);
      log('   hover tip:', await ev('__r4.tip()'));
      await clickAt(p[0], p[1]);
      log('   plain click selects', await ev('__r4.sel()'));
      await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
      await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(300);
    }
    // a 9 x 9 grid of points 2 px apart around the walk's spot: what the click's pick (the page's own raycast) gives
    const grid = await ev(`(() => { const out = {}; for (let dx = -8; dx <= 8; dx += 2) for (let dy = -8; dy <= 8; dy += 2) { const h = __r4.hits(753 + dx, 491 + dy)[0]; const k = h ? h[0] : 'none'; out[k] = (out[k] || 0) + 1; } return out; })()`);
    log('first ray hit over a 9 x 9 grid (2 px) around [753,491]:', grid);
    // the walk's frame, then Shift+click at the walk's spot
    const ids = ['L1-seat-024', 'L1-seat-026', 'L1-seat-028', 'L1-seat-031', 'L1-seat-033', 'L1-seat-035', 'L1-seat-036', 'L1-coffee-table-001', 'L1-coffee-table-002', 'L1-coffee-table-004', 'L1-coffee-table-005'];
    const pts = await ev(`${JSON.stringify(ids)}.map(id => __r4.screen(id, 0.5))`);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const a = [Math.min(...xs) - 10, Math.min(...ys) - 10], b = [Math.max(...xs) + 10, Math.max(...ys) + 10];
    await mouse('mouseMoved', a[0], a[1], { button: 'none', modifiers: 1 });
    await mouse('mousePressed', a[0], a[1], { modifiers: 1 });
    for (let i = 1; i <= 8; i++) await mouse('mouseMoved', a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8, { modifiers: 1, buttons: 1 });
    await mouse('mouseReleased', b[0], b[1], { modifiers: 1 });
    await sleep(400);
    const framed = await ev('__r4.sel()');
    log('Alt frame', a, b, '->', framed.length, framed);
    for (const p of [[753, 491], spots.mid]) {
      const before = await ev('__r4.sel()');
      await clickAt(p[0], p[1], 8);
      const after = await ev('__r4.sel()');
      log('Shift+click at', p, ': taken out', before.filter(x => !after.includes(x)), 'added', after.filter(x => !before.includes(x)));
    }
    await pg.shot(`${SHOTS}/q1-after-shift-clicks.png`);
    log('PUT empty record', await putRecord({}));
  }

  if (PART === 'coords') {
    log('=== COORDS probe: the coordinates the canvas sees for pointermove and click, and the first ray hit at each');
    log('PUT empty record', await putRecord({}));
    await openPage();
    await ev(`(() => { const ids = window.__host.furniture.pieces().filter(p => p.floor === 'L1').map(p => p.id); window.__host.furniture.select(ids); return ids.length; })()`);
    await sleep(500);
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(600);
    await ev(`(() => { window.__r4ev = []; const c = __r4.canvas; for (const t of ['pointermove', 'pointerdown', 'pointerup', 'click']) c.addEventListener(t, e => window.__r4ev.push([t, e.clientX, e.clientY, e.constructor.name]), true); return true; })()`);
    const top = await ev(`__r4.screen('L1-coffee-table-001', 1)`);
    log('dpr', await ev('window.devicePixelRatio'), '| side table top point', top);
    for (const p of [top, [Math.round(top[0]), Math.round(top[1])], [Math.trunc(top[0]), Math.trunc(top[1])]]) {
      await ev('window.__r4ev.length = 0');
      await mouse('mouseMoved', p[0] + 20, p[1] + 20, { button: 'none' }); await sleep(200);
      await mouse('mouseMoved', p[0], p[1], { button: 'none' }); await sleep(700);
      const tip = await ev('__r4.tip()');
      await clickAt(p[0], p[1]);
      const evs = await ev('window.__r4ev.slice(-5)');
      log('dispatched at', p, '| events', evs, '| tip', tip ? tip.split(' | ')[0] : null, '| click selected', await ev('__r4.sel()'));
      for (const e of evs) if (e[0] !== 'pointermove' || e === evs[0]) continue;
      const moveAt = evs.find(e => e[0] === 'pointermove'), clickEv = evs.find(e => e[0] === 'click');
      if (moveAt) log('   first hit at the pointermove point', [moveAt[1], moveAt[2]], await ev(`__r4.hits(${moveAt[1]}, ${moveAt[2]})[0]`));
      if (clickEv) log('   first hit at the click point', [clickEv[1], clickEv[2]], await ev(`__r4.hits(${clickEv[1]}, ${clickEv[2]})[0]`));
      await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
      await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(300);
    }
  }

  if (PART === 'misc') {
    const key = (code, key, vk, modifiers = 0, text) => tab.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', code, key, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) })
      .then(() => tab.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk, modifiers }));
    const saved = async () => (await (await fetch(`${API}/furniture-heights`)).json());
    log('=== MISC probe');
    log('PUT empty record', await putRecord({}));
    await openPage();
    // 1. a new kind's height box in the legend
    const k = await ev(`window.__host.furniture.addKind('Probe kind', '#2266aa')`);
    await sleep(400);
    const rowVal = kk => ev(`(() => { const r = document.querySelector('[data-wt=furniture-row][data-kind="${kk}"]'); return r ? { text: r.querySelector('[data-wt=kind-label]').textContent, mm: r.querySelector('[data-wt=kind-height]').value } : null; })()`);
    log('1. new kind', k, 'legend row', await rowVal(k), '| the seat row', await rowVal('seat'));
    await sleep(2000);
    log('   saved addedKinds', (await saved()).addedKinds);
    await openPage();
    log('   after a reload: legend row', await rowVal(k));
    // 2. Enter in the name field, then M (the card's own key for Move)
    await ev(`window.__host.furniture.select(['L1-table-005'])`);
    await sleep(600);
    await clickSel('[data-wt=box-name]');
    await tab.send('Input.insertText', { text: 'Desk A' });
    await key('Enter', 'Enter', 13, 0, '\r');
    await sleep(800);
    log('2. after Enter: focus', await ev(`(document.activeElement?.tagName || '') + '[' + (document.activeElement?.getAttribute('data-wt') || '') + ']'`), '| field', await ev(`document.querySelector('[data-wt=box-name]')?.value`));
    await key('KeyM', 'm', 77, 0, 'm');
    await sleep(300);
    log('   after M: field', await ev(`document.querySelector('[data-wt=box-name]')?.value`), '| Move button', await ev(`document.querySelector('[data-wt=box-move]')?.textContent`));
    await pg.shot(`${SHOTS}/m2-enter-then-m.png`);
    await clickAt(1000, 600);                              // the staff member clicks the view to go on
    await sleep(2000);
    log('   saved name of L1-table-005:', JSON.stringify((await saved()).pieceEdits['L1-table-005'] ?? null));
    // 3. Ctrl+Z after a saved delete of a box added by hand
    log('3. reset', await putRecord({}));
    await openPage();
    await ev(`window.__host.furniture.editKind('seat', { label: 'Guest chair' })`); await sleep(300);
    await ev(`window.__host.furniture.editKind('plant', { colour: '#16a085' })`); await sleep(300);
    const added = await ev(`window.__host.furniture.addBox({ floor: 'L1', x: 2.961, y: -5.358, kind: 'sofa', w: 1.4, d: 0.9 })`);
    await sleep(2000);
    log('   steps done: rename seat, recolour plant, add', added, '| saved addedBoxes', (await saved()).addedBoxes?.map(b => b.id));
    await clickSel('[data-wt=box-delete]');
    await sleep(2500);
    log('   deleted; saved addedBoxes', (await saved()).addedBoxes?.map(b => b.id) ?? []);
    const state = async () => ev(`(() => { const e = window.__host.furniture.edits(); return { added: (e.addedBoxes || []).map(b => b.id), kindEdits: e.kindEdits || {} }; })()`);
    for (let i = 1; i <= 4; i++) {
      await key('KeyZ', 'z', 90, 2);
      await sleep(2500);
      log(`   Ctrl+Z #${i}: viewer`, await state(), '| saved', JSON.stringify({ added: ((await saved()).addedBoxes || []).map(b => b.id), kindEdits: (await saved()).kindEdits || {} }));
    }
    log('   console', pg.logs.filter(l => /exception|error|422/i.test(l)).slice(0, 6));
    log('PUT empty record', await putRecord({}));
  }

  if (PART === 'offline') {
    log('=== OFFLINE probe: the same record in the bank v2 offline file, with the 12 Nov dist template and with a fresh build');
    for (const name of ['offline-stale-12nov', 'offline-fresh']) {
      await tab.send('Page.navigate', { url: pathToFileURL(`${OUT}/${name}.html`).href + '?build=skip' });
      await waitFor(`document.querySelectorAll('[data-wt=furniture-row]').length > 0`, 90000);
      await sleep(4000);
      const rows = await ev(`[...document.querySelectorAll('[data-wt=furniture-row]')].map(r => r.querySelector('[data-wt=kind-label]')?.textContent || r.textContent.trim()).filter(t => /Chair|chair|Plant|Sofa|Table/.test(t))`);
      log(name, 'legend rows:', rows);
      await pg.shot(`${SHOTS}/o-${name}.png`);
    }
  }

  if (PART === 'grey' || PART === 'both') {
    log('=== GREY probe: the walk record (revision 16 of 25 Nov), table-moved-without-computer, row click, Apply');
    // the R4b store's counter already handed out custom-1 (probe-downloads): the walk's new kind is re-keyed custom-2
    const walk = JSON.parse(readFileSync(`${OUT}/walk-record.json`, 'utf8').replaceAll('custom-1', 'custom-2'));
    delete walk.revision; delete walk.lastAdded;
    log('PUT walk record', await putRecord(walk));
    await openPage();
    pg.logs.length = 0;
    await clickSel('[data-testid=max-send-open]');
    await waitFor(`!!document.querySelector('[data-testid=max-send-file]')`);
    const { result } = await tab.send('Runtime.evaluate', { expression: `document.querySelector('[data-testid=max-send-file]')` });
    await tab.send('DOM.setFileInputFiles', { objectId: result.objectId, files: [path.join(FIX, 'table-moved-without-computer.json').replaceAll('/', '\\')] });
    await waitFor(`document.querySelector('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'answer'`, 30000);
    log('answer:', await ev(`document.querySelector('[data-testid=max-send-summary]')?.innerText`));
    await clickSel('[data-testid=max-send-row][data-id="L1-table-001"]');
    await sleep(1500);
    log('after the row click: selected', await ev('__r4.sel()'), 'camera', await ev('__r4.cam()'));
    await pg.shot(`${SHOTS}/g0-row-clicked.png`);
    await clickSel('[data-testid=max-send-apply]');
    const t = Date.now();
    for (const ms of [300, 1000, 3000, 6000]) {
      await sleep(Math.max(0, ms - (Date.now() - t)));
      await pg.shot(`${SHOTS}/g1-applied-${ms}ms.png`);
      log(`+${ms} ms: line`, await ev(`document.querySelector('[data-testid=max-send-applied]')?.innerText ?? null`), '| camera', await ev('__r4.cam()'));
    }
    log('after Apply: pieces', await ev(`window.__host.furniture.pieces().filter(p => ['L1-table-001','L1-computer-002','L1-phone-001'].includes(p.id)).map(p => [p.id, +p.x.toFixed(3), +p.y.toFixed(3), p.rot, p.on ?? null, p.placed ?? false, p.follows ?? null])`));
    log('scene state', await ev(`(() => { const nan = []; for (const g of Object.values(window.__host.groups)) g.traverse(o => { if (o.matrixWorld && o.matrixWorld.elements.some(v => !Number.isFinite(v))) nan.push(o.name || o.userData?.id || o.type); }); return { groupsVisible: Object.fromEntries(Object.entries(window.__host.groups).map(([k, g]) => [k, g.visible])), nonFinite: nan.slice(0, 10), nNonFinite: nan.length, mode: window.__viewer.mode }; })()`));
    log('console after Apply', pg.logs.slice(0, 20));
    await mouse('mouseMoved', 900, 400, { button: 'none' }); await sleep(800);
    await pg.shot(`${SHOTS}/g2-after-mouse-move.png`);
    await clickSel('[data-testid=max-send-undo]');
    await sleep(1500);
    await pg.shot(`${SHOTS}/g3-after-line-undo.png`);
    log('after the line Undo:', await ev(`document.querySelector('[data-testid=max-send-applied]')?.innerText ?? null`));
    log('PUT empty record', await putRecord({}));
  }
} catch (err) {
  log('FAILED', String(err && err.stack || err));
  try { await pg.shot(`${SHOTS}/zz-failure.png`); } catch { /* none */ }
  log('console', pg.logs.slice(-20));
} finally {
  await close();
}
