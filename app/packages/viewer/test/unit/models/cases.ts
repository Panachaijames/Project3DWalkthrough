// The shared case file of model choices and frames (step FV, docs/fv/FV-DESIGN.md FVA-6, FVA-7): fixtures/fv/choices.cases.json,
// read here for resolve.test.ts and place.test.ts and by the API's tests/test_fv_choices.py (fv_models.py). Its `about` says how
// a case reads: the live pieces are the model's, less `removed`, with `now` applied. Written by the main session, 11 Dec 2026.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelChoices, Placement } from '../../../src/contracts';
import type { ModelFrame } from '../../../src/models/place';

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
export const CASES_FILE = path.join(APP, 'fixtures', 'fv', 'choices.cases.json');

export interface CasePiece {
  id: string; floor: string; kind: string; family: string;
  x: number; y: number; w: number; d: number; rot: number; added?: boolean;
}
export interface CaseModel { offset: [number, number]; floors: string[]; pieces: CasePiece[]; placements: Record<string, Placement> }
export interface CaseLibraryModel { key: string; name: string; kind: string; families: string[]; origin: 'insertion' | 'centre' }
export interface Case {
  name: string; why: string; model: string; library: string[]; choices: ModelChoices;
  now?: Record<string, Partial<Pick<CasePiece, 'x' | 'y' | 'rot' | 'kind'>>>;
  removed?: string[];
  expect: { models: Record<string, string>; gone?: string[]; frames?: Record<string, ModelFrame> };
}
export interface CaseFile { format: string; models: Record<string, CaseModel>; library: Record<string, CaseLibraryModel>; cases: Case[] }

export const caseFile: CaseFile = JSON.parse(readFileSync(CASES_FILE, 'utf8'));

/** The case's model (a name the file lacks throws). */
export function caseModel(c: Case): CaseModel {
  const m = caseFile.models[c.model];
  if (!m) throw new Error(`${c.name}: the file has no model ${c.model}`);
  return m;
}

/** R4: the case's live pieces, as the viewer's derived view gives them (removed ones left out, `now` applied). */
export function livePieces(c: Case): CasePiece[] {
  const gone = new Set(c.removed ?? []);
  return caseModel(c).pieces.filter(p => !gone.has(p.id)).map(p => ({ ...p, ...(c.now?.[p.id] ?? {}) }));
}

/** The library models the case's library holds, in the case's order (a name the file lacks throws). */
export const caseLibrary = (c: Case): CaseLibraryModel[] => c.library.map(name => {
  const m = caseFile.library[name];
  if (!m) throw new Error(`${c.name}: the file has no library entry ${name}`);
  return m;
});
