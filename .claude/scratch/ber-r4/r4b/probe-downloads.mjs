// R4b probe: the three downloads follow a walk-like record (part 10 of the R4 walk, whose journal lines were lost).
import { writeFileSync } from 'node:fs';
const API = 'http://127.0.0.1:8786/api/projects/bank-sampeng/versions/2';
const j = async (method, url, body, headers = {}) => {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let v; try { v = JSON.parse(t); } catch { v = t; } return { status: r.status, body: v };
};
const EMPTY = { heights: {}, pieceEdits: {}, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
const put = async rec => { const g = await j('GET', `${API}/furniture-heights`); return j('PUT', `${API}/furniture-heights`, { ...EMPTY, ...rec }, { 'if-match': `"${g.body.revision}"` }); };
const g0 = await j('GET', `${API}/furniture-heights`);
const off = [0, 0];
const rec = {
  kindEdits: { seat: { label: 'Guest chair', colour: '#16a085' } },
  addedKinds: [{ key: 'custom-1', label: 'Visitor chair', colour: '#c9a0dc', height: 450, base: 0, onTop: false, support: false, blocks: true }],
  pieceEdits: {
    'L1-seat-024': { kind: 'custom-1' }, 'L1-seat-026': { kind: 'custom-1' },
    'L1-seat-006': { kind: 'sofa' },
    'L1-table-005': { name: "Manager's desk" },
    'L1-table-001': { place: { x: -0.301, y: -3.852, rot: 0, w: 1.8, d: 1 } },
    'L1-plant-001': { removed: true },
  },
  addedBoxes: [{ id: 'L1-sofa-901', floor: 'L1', kind: 'sofa', x: 2.961, y: -5.358, rot: 0, w: 1.427, d: 0.943, by: 'app' }],
  lastAdded: { 'L1-sofa': 901, custom: 1 },
};
const p = await put(rec);
console.log('PUT', p.status, p.status !== 200 ? JSON.stringify(p.body) : `revision ${p.body.revision}`);
const csv = await fetch(`${API}/downloads/furniture-csv`).then(r => r.text());
const ms = await fetch(`${API}/downloads/max-script`).then(r => r.text());
const html = await fetch(`${API}/downloads/offline-html`);
const htmlText = await html.text();
writeFileSync('dl-furniture.csv', csv); writeFileSync('dl-script.ms', ms); writeFileSync('dl-offline.html', htmlText);
const lines = csv.trim().split(/\r?\n/), head = lines[0].split(',');
console.log('CSV columns', head.length, 'last column', head.at(-1), '| rows', lines.length - 1);
const col = n => head.indexOf(n);
const rowOf = id => lines.find(l => l.split(',')[0] === id || l.includes(`,${id},`) || l.startsWith(`${id},`));
for (const id of ['L1-seat-024', 'L1-seat-006', 'L1-table-005', 'L1-table-001', 'L1-phone-001', 'L1-sofa-901', 'L1-plant-001', 'L1-seat-001']) console.log(' ', id, '=>', rowOf(id) ?? '(no row)');
console.log('Max line 3:', ms.split(/\r?\n/)[2]);
console.log('Max: "Guest chair" caption', ms.includes('Guest chair'), '| "Visitor chair"', ms.includes('Visitor chair'), '| L1-sofa-901 line', /BB_L1_Furn_sofa_901/.test(ms), '| Manager name', /Manager/.test(ms));
console.log('offline', html.status, htmlText.length, 'bytes; embeds addedBoxes', htmlText.includes('L1-sofa-901'), '| kindEdits', htmlText.includes('Guest chair'));
console.log('reset', (await put({})).status, '(revision before the probe', g0.body.revision + ')');
