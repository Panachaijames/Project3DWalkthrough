// Hand-built light fittings for the M6b tests (step FV; the saver, the version page, the mock API): the bank v2 model (fixtures/models)
// with `lights` and `lightKinds` added, written to a file the mock API can serve (`setModelFile`): no fixture model has fittings.
// Three kinds (a ceiling disc, a hanging ball, a bar), a few fittings on the bank's two floors; the counts add up as the model rules
// (docs/contract-issues/FV5.md part 2 decision 8) want.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BuiltModel, LightFitting, LightKind } from '@walkthrough/viewer';
import { MOCK_VERSIONS, readJson } from '../mock-api/fixtures';

const fit = (id: string, floor: string, kind: string, x: number, y: number, w = 0.2, d = 0.2): LightFitting =>
  ({ id, floor, kind, x, y, w, d, rot: 0, block: '', layer: 'A-LITE', handle: '', n: 1 });

export const LIGHTS: LightFitting[] = [
  fit('L1-downlight-001', 'L1', 'downlight', 3, 2), fit('L1-downlight-002', 'L1', 'downlight', 5, 2), fit('L1-pendant-001', 'L1', 'pendant', 4, 4, 0.4, 0.4),
  fit('L2-downlight-001', 'L2', 'downlight', 3, 2), fit('L2-strip-001', 'L2', 'strip', 6, 3, 1.2, 0.05),
];

/** The kinds in the builder's order, each with the count of its fittings. */
export const LIGHT_KINDS: LightKind[] = [
  { key: 'downlight', label: 'Downlights', colour: '#fff1c8', mount: 'ceiling', z: 0, count: 3 },
  { key: 'pendant', label: 'Pendants', colour: '#ffd98a', mount: 'ceiling', z: 600, count: 1 },
  { key: 'strip', label: 'Strip lights', colour: '#eaf4ff', mount: 'ceiling', z: 0, count: 1 },
];

/** The bank v2 model with the fittings. */
export function lightsModel(): BuiltModel {
  const bank = MOCK_VERSIONS.find(v => v.projectId === 'bank-sampeng' && v.version === 2)!;
  return { ...(readJson(bank.model) as BuiltModel), lights: LIGHTS, lightKinds: LIGHT_KINDS };
}

/** A folder of the tests' own (under WT_TMP when set) and its model file; `remove()` deletes the folder. `noFurniture`: the model has no furniture. */
export function lightsModelFile(opts: { noFurniture?: boolean } = {}): { file: string; remove(): void } {
  const base = path.join(process.env.WT_TMP || os.tmpdir(), 'wt-m6b');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(path.join(base, 'lights-'));
  const file = path.join(dir, 'bank-lights.model.json');
  const m = lightsModel();
  if (opts.noFurniture) { delete m.furniture; delete m.furnitureKinds; }
  writeFileSync(file, JSON.stringify(m));
  return { file, remove: () => rmSync(dir, { recursive: true, force: true }) };
}
