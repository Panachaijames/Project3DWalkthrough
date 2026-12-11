// Which model every live furniture box shows (step FV, docs/fv/FV-DESIGN.md FV-2.5). One function in each language, this one
// and the API's `fv_models.resolve` (services/api/walkthrough_api/fv_models.py, used by the 3ds Max swap), both held to
// fixtures/fv/choices.cases.json (rules R1 - R4 there). Written by the main session on 11 Dec 2026.
//
//   R1  for a live piece P the first that applies: (1) choices.pieces[P.id]; (2) choices.families[form(P.family)];
//       (3) the library model whose `families` hold P's family (by form); (4) choices.kinds[P's effective kind];
//       (5) 'box'. A value 'box' is an answer: it stops the search.
//   R2  form(s): every run of white space (as Python's str.split() sees it) removed, lower case: the builder's family_form
//       and the staff app's familyForm. A piece with no family has no family level (only (1), (4), (5)).
//   R3  a model key the library lacks counts as 'box' where it is the answer (the next level is not tried) and is listed
//       in `gone`, sorted.
//   R4  only live pieces are given (the caller leaves removed ones out and applies the record's changes first); a choice
//       naming an id that is no live piece is ignored.
//   Q1  two library models holding one family (the API refuses it; a damaged file could hold it): the first in library
//       order wins.
import type { ModelChoices } from '../contracts';

/** White space as Python's str.split() sees it (str.isspace), by code point: the builder removes the same set. */
const WHITE = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002,
  0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000]);

/** R2: the one form a family name is compared in (every run of white space removed, lower case). */
export const familyForm = (name: string | null | undefined): string =>
  Array.from(name ?? '').filter(c => !WHITE.has(c.codePointAt(0)!)).join('').toLowerCase();

/** What the resolution reads of a live piece: its id, its effective kind (a re-kinded box reads its new kind) and family. */
export interface ResolvePiece { id: string; kind: string; family?: string | null }
/** What the resolution reads of a library model. */
export interface ResolveModel { key: string; families: readonly string[] }
/** The level that chose a piece's model (the card's "by its family" and the like); 'none': nothing did (a box). */
export type ChoiceLevel = 'piece' | 'family' | 'library' | 'kind' | 'none';
/**
 * Every live piece's model key or 'box', and the chosen keys the library lacks (sorted). For the card: `from` the level
 * that answered for each piece, `missing` the chosen key the library lacks where it is a piece's answer.
 */
export interface Resolution { models: Map<string, string>; gone: string[]; from: Map<string, ChoiceLevel>; missing: Map<string, string> }

export const BOX = 'box';

/** R1 - R4 for the live pieces given. */
export function resolveModels(pieces: readonly ResolvePiece[], choices: ModelChoices | null | undefined,
  library: readonly ResolveModel[]): Resolution {
  const keys = new Set(library.map(m => m.key));
  const byFamily = new Map<string, string>();                          // form -> the first library model holding it (Q1)
  for (const m of library) for (const f of m.families) {
    const form = familyForm(f);
    if (form && !byFamily.has(form)) byFamily.set(form, m.key);
  }
  const families = new Map<string, string>();                         // R2: the record's family keys taken in the form too
  for (const [f, v] of Object.entries(choices?.families ?? {})) {
    const form = familyForm(f);
    if (form && !families.has(form)) families.set(form, v);
  }
  const pieceChoice = choices?.pieces ?? {};
  const kindChoice = choices?.kinds ?? {};
  const models = new Map<string, string>(), from = new Map<string, ChoiceLevel>(), missing = new Map<string, string>();
  const gone = new Set<string>();
  for (const p of pieces) {
    const form = familyForm(p.family);
    let answer: string | undefined;
    let level: ChoiceLevel = 'none';
    if (Object.prototype.hasOwnProperty.call(pieceChoice, p.id)) { answer = pieceChoice[p.id]; level = 'piece'; }
    else if (form && families.has(form)) { answer = families.get(form); level = 'family'; }
    else if (form && byFamily.has(form)) { answer = byFamily.get(form); level = 'library'; }
    else if (Object.prototype.hasOwnProperty.call(kindChoice, p.kind)) { answer = kindChoice[p.kind]; level = 'kind'; }
    from.set(p.id, level);
    if (answer === undefined || answer === BOX) { models.set(p.id, BOX); continue; }
    if (level !== 'library' && !keys.has(answer)) {                     // R3: only a chosen key can be missing
      gone.add(answer); missing.set(p.id, answer); models.set(p.id, BOX); continue;
    }
    models.set(p.id, answer);
  }
  return { models, gone: [...gone].sort(), from, missing };
}
