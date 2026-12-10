// R4b probe: does From 3ds Max keep the app's own edit of a box standing on a table that 3ds Max moved?
// Writes only to the R4b store (API on 8786). Usage: node probe-follow.mjs <fixtures dir>
import { readFileSync } from 'node:fs';
import path from 'node:path';

const API = 'http://127.0.0.1:8786/api/projects/bank-sampeng/versions/2';
const FIX = process.argv[2];
const j = async (method, url, body, headers = {}) => {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let v; try { v = JSON.parse(t); } catch { v = t; }
  return { status: r.status, body: v };
};
const EMPTY = { heights: {}, pieceEdits: {}, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
const APP_TURN = { place: { x: -1.411, y: -3.677, rot: 23.99, w: 0.737, d: 0.428 } };   // the walk's own edit (part 5)

async function reset() {
  const g = await j('GET', `${API}/furniture-heights`);
  const r = await j('PUT', `${API}/furniture-heights`, EMPTY, { 'if-match': `"${g.body.revision}"` });
  if (r.status !== 200) throw new Error('reset ' + r.status + JSON.stringify(r.body));
}
async function setAppTurn() {
  const g = await j('GET', `${API}/furniture-heights`);
  const r = await j('PUT', `${API}/furniture-heights`, { ...EMPTY, pieceEdits: { 'L1-computer-002': APP_TURN } }, { 'if-match': `"${g.body.revision}"` });
  if (r.status !== 200) throw new Error('turn ' + r.status + JSON.stringify(r.body));
  return r.body.pieceEdits['L1-computer-002'];
}
const send = (name, extra = {}) => j('POST', `${API}/furniture-max-send`, { file: JSON.parse(readFileSync(path.join(FIX, `${name}.json`), 'utf8')), ...extra });
const rowsOf = (a, id) => a.rows.filter(r => r.id === id).map(r => `${r.group}: ${r.detail}${r.keepApp ? ' [App\'s ticked]' : ''}`);

await reset();
console.log('saved app edit of L1-computer-002:', JSON.stringify(await setAppTurn()));

for (const name of ['table-moved-without-computer', 'table-moved-with-computer']) {
  const a = await send(name);
  console.log(`\n=== ${name} (no tick) -> ${a.status}`);
  console.log('summary counts', JSON.stringify(a.body.counts));
  console.log('rows of L1-computer-002:', JSON.stringify(rowsOf(a.body, 'L1-computer-002')));
  console.log('proposed L1-computer-002:', JSON.stringify(a.body.proposed.pieceEdits?.['L1-computer-002'] ?? null));
  const conflict = a.body.rows.find(r => r.group === 'conflict' && r.id === 'L1-computer-002');
  if (conflict) {
    const b = await send(name, { keepApp: [conflict.key] });
    console.log(`--- ${name} with "App's" ticked (keepApp=[${conflict.key}]) -> ${b.status}`);
    console.log('rows of L1-computer-002:', JSON.stringify(rowsOf(b.body, 'L1-computer-002')));
    console.log('proposed L1-computer-002:', JSON.stringify(b.body.proposed.pieceEdits?.['L1-computer-002'] ?? null));
  }
}
// control: the same files on a record with no app edit
await reset();
for (const name of ['table-moved-without-computer', 'table-moved-with-computer']) {
  const a = await send(name);
  console.log(`\n=== control, no app edit: ${name} -> ${a.status}; proposed L1-computer-002:`, JSON.stringify(a.body.proposed.pieceEdits?.['L1-computer-002'] ?? null));
}
await reset();
