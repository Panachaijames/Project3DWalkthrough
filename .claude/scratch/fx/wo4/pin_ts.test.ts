import { test } from 'vitest';
import { readFileSync } from 'node:fs';
import { derive } from '../../../../app/packages/viewer/src/furniture/effective';
test('pin', () => {
  const d = JSON.parse(readFileSync('packages/viewer/test/fixtures/furniture/effective.cases.json', 'utf8'));
  const rec = { pieceEdits: { 'L1-table-002': { place: { x: 16, y: -4, rot: 0, w: 1.2, d: 0.6 } } } };
  const r: any = derive(d.models.tiny, rec);
  for (const p of (r.pieces ?? r.effective ?? [])) if (p.id === 'L1-table-002' || p.id === 'L1-computer-002') console.log('PIN', JSON.stringify(p));
});
