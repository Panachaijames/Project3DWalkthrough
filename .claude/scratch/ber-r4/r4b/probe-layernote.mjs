// R4b probe: a box re-kinded in the app (not moved to another layer in 3ds Max) gets a "change kinds in the app" note.
import { readFileSync } from 'node:fs';
import path from 'node:path';
const API = 'http://127.0.0.1:8786/api/projects/bank-sampeng/versions/2';
const FIX = process.argv[2];
const j = async (method, url, body, headers = {}) => {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};
const EMPTY = { heights: {}, pieceEdits: {}, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
const put = async rec => { const g = await j('GET', `${API}/furniture-heights`); return j('PUT', `${API}/furniture-heights`, { ...EMPTY, ...rec }, { 'if-match': `"${g.body.revision}"` }); };
const file = JSON.parse(readFileSync(path.join(FIX, 'moved.json'), 'utf8'));
const row = file.rows.find(r => r.id === 'L1-seat-006');
console.log('the file row of L1-seat-006: layer', row.layer, '| furnKind (as built)', row.furnKind);
const before = await j('POST', `${API}/furniture-max-send`, { file });
console.log('notes with no app edit:', before.body.notes.length);
console.log('PUT re-kind of L1-seat-006 to sofa (in the app only):', (await put({ pieceEdits: { 'L1-seat-006': { kind: 'sofa' } } })).status);
const after = await j('POST', `${API}/furniture-max-send`, { file });
console.log('notes after the app re-kind:', JSON.stringify(after.body.notes));
console.log('reset:', (await put({})).status);
