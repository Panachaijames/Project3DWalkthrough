// The Finishes tab's texts and pure helpers (docs/fv/FV-DESIGN.md FV-3.1, FV-3.8; work order M3d): the form's draft of one
// finish and its checks, the name rules' rows, their words and their checks. No React, no DOM. The checks repeat the API's
// (library/finishes.py: material_problems, rules_problems) so Save is held back with a sentence before a call that would
// be refused; the API still checks everything (a 422's problems are shown as they come). Everything from the library (finish
// names, words) is untrusted: these helpers only build strings.
import type { LibraryMaterial, LibraryMaterialBody, LibraryTexture, NameRule } from '@/api/generated/types.gen';
import { plural } from '@/lib/format';
import { TEXTURE_METRES_MAX, TEXTURE_METRES_MIN, type FinishPicture } from './finishImage';
import { NAME_MAX, validName } from './text';

export const finishCount = (n: number): string => plural(n, 'finish', 'finishes');

/** The selection colour (the viewer paints a picked box with it): the API refuses it for a finish. */
export const SELECTION_COLOUR = '#ff2bd6';
export const SELECTION_COLOUR_TEXT = `${SELECTION_COLOUR} is the selection colour in the viewer: choose another colour.`;
export const COLOUR = /^#[0-9a-f]{6}$/;

export const NEW_COLOUR = '#c9c6bf';
export const NEW_ROUGHNESS = 0.8;

export const EMPTY_FINISHES_TEXT = 'The library has no finishes: add the first one with Add a finish.';
export const SELECT_FINISH_HINT = 'Choose a finish in the list to change it, or add a new one.';
export const AS_BUILT = 'As built';

export const METRES_TEXT = `The real size must be from ${TEXTURE_METRES_MIN} to ${TEXTURE_METRES_MAX} metres.`;
/** What the Delete asks: the name rules that name it fall back to "As built" for that surface; a room that chose it shows its name rule's finish. */
export function deleteFinishText(name: string, used: number): string {
  const rules = used === 0 ? 'No name rule uses it. '
    : used === 1 ? `The name rule that uses it will fall back to ${AS_BUILT} for that surface. `
      : `The ${used} name rules that use it will fall back to ${AS_BUILT} for that surface. `;
  return `Delete ${name} from the library? ${rules}Rooms that chose it will show their name rule's finish. This cannot be undone.`;
}

/** The most rows the API takes in the list of name rules (the default row counted). */
export const RULES_MAX = 30;
export const WORDS_MAX = 20;
export const WORD_MAX = 40;
export const RULES_COUNT_NOTE = 'The API counts the rules from 0: its "rule 0" is the first row.';

// ---------------------------------------------------------------------------------------------------------------- a finish
export type TextureDraft =
  | { kind: 'saved'; ref: LibraryTexture }
  | { kind: 'new'; picture: FinishPicture };

/** The form's state for one finish; the metres are the two fields' own text (so "0." can be typed). */
export interface FinishDraft {
  name: string;
  colour: string;
  roughness: number;
  texture: TextureDraft | null;
  width: string;
  height: string;
}

/** 1.2 -> '1.2', 0.6000000001 -> '0.6' (at most three decimals). */
export const metresText = (m: number): string => String(Math.round(m * 1000) / 1000);

/** The form's start: the saved finish, or a plain light colour for a new one. */
export function draftOf(material: LibraryMaterial | null): FinishDraft {
  if (!material) return { name: '', colour: NEW_COLOUR, roughness: NEW_ROUGHNESS, texture: null, width: '', height: '' };
  const t = material.texture ?? null;
  return {
    name: material.name, colour: material.colour, roughness: material.roughness,
    texture: t ? { kind: 'saved', ref: t } : null,
    width: t ? metresText(t.width) : '', height: t ? metresText(t.height) : '',
  };
}

/** A number of metres from a field's text: null when it is not a number from 0.01 to 100. */
export function parseMetres(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= TEXTURE_METRES_MIN && n <= TEXTURE_METRES_MAX ? n : null;
}

/** What stops Save (empty when the form can be sent). */
export function finishProblems(draft: FinishDraft): string[] {
  const out: string[] = [];
  if (!validName(draft.name)) out.push(`The name must be 1 to ${NAME_MAX} characters.`);
  if (draft.colour === SELECTION_COLOUR) out.push(SELECTION_COLOUR_TEXT);
  else if (!COLOUR.test(draft.colour)) out.push('The colour must be a #rrggbb colour.');
  if (draft.texture && (parseMetres(draft.width) === null || parseMetres(draft.height) === null)) out.push(METRES_TEXT);
  return out;
}

/** The body of createLibraryMaterial / putLibraryMaterial (call only when finishProblems is empty). */
export function finishBody(draft: FinishDraft): LibraryMaterialBody {
  const body: LibraryMaterialBody = { name: draft.name.trim(), colour: draft.colour, roughness: draft.roughness };
  const t = draft.texture;
  if (t) {
    const width = parseMetres(draft.width) ?? 0;
    const height = parseMetres(draft.height) ?? 0;
    body.texture = t.kind === 'new'
      ? { sha1: t.picture.sha1, bytes: t.picture.bytes.length, mediaType: t.picture.mediaType, width, height }
      : { sha1: t.ref.sha1, bytes: t.ref.bytes, mediaType: t.ref.mediaType, width, height };
  }
  return body;
}

/** True when the form says something other than the saved finish. */
export function finishChanged(draft: FinishDraft, material: LibraryMaterial | null): boolean {
  if (!material) return true;
  const saved = draftOf(material);
  if (draft.name.trim() !== material.name || draft.colour !== material.colour || draft.roughness !== material.roughness) return true;
  const a = draft.texture;
  const b = saved.texture;
  if (!a && !b) return false;
  if (!a || !b || a.kind === 'new' || b.kind !== 'saved') return true;
  return a.ref.sha1 !== b.ref.sha1 || parseMetres(draft.width) !== b.ref.width || parseMetres(draft.height) !== b.ref.height;
}

export const roughnessText = (r: number): string => String(Math.round(r * 100) / 100);

/** '312 KiB' / '1.4 MiB'. */
export function sizeOfBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(Math.round((bytes / (1024 * 1024)) * 10) / 10).toString()} MiB`;
}

/** The label of a finish in a picker: its name, with its key when another finish has the same name. */
export function finishLabel(material: LibraryMaterial, all: readonly LibraryMaterial[]): string {
  return all.some(m => m !== material && m.name === material.name) ? `${material.name} (${material.key})` : material.name;
}

/** How many name rules name this finish (in floor, walls or ceiling). */
export const rulesUsing = (rules: readonly NameRule[], key: string): number =>
  rules.filter(r => r.floor === key || r.walls === key || r.ceiling === key).length;

/** The rules with that finish taken out of each floor, walls and ceiling (what the API does with a deleted finish). */
export function withoutFinish(rules: readonly NameRule[], key: string): NameRule[] {
  return rules.map(r => {
    const next: NameRule = { words: [...r.words] };
    if (r.floor != null && r.floor !== key) next.floor = r.floor;
    if (r.walls != null && r.walls !== key) next.walls = r.walls;
    if (r.ceiling != null && r.ceiling !== key) next.ceiling = r.ceiling;
    return next;
  });
}

// ------------------------------------------------------------------------------------------------------------- name rules
export const SURFACES = ['floor', 'walls', 'ceiling'] as const;
export type Surface = (typeof SURFACES)[number];
export const SURFACE_LABEL: Readonly<Record<Surface, string>> = { floor: 'Floor', walls: 'Walls', ceiling: 'Ceiling' };

/** The three pickers of a row: a finish's key, or '' for "As built". */
export type Pickers = Record<Surface, string>;
/** One editable row: the words as typed (comma or space apart). */
export interface RuleRow extends Pickers { id: number; words: string }
/** The rows with words, in order, and the default (the last rule, no words). */
export interface RulesDraft { rows: RuleRow[]; fallback: Pickers }

const WORD = /^(?:[a-z0-9]|[\u0080-퟿-\u{10ffff}])+$/u;

/** Lower case as the viewer reads a room's name: only A-Z (a letter outside ASCII stays as typed). */
export const lowerAscii = (s: string): string => s.replace(/[A-Z]/g, c => c.toLowerCase());

/** The words of a row's text: split at commas and white space, A-Z lower-cased, empty pieces left out. */
export function parseWords(text: string): string[] {
  return text.split(/[\s,]+/).filter(Boolean).map(lowerAscii);
}

const pick = (value: string | null | undefined, keys: ReadonlySet<string>): string => (value != null && keys.has(value) ? value : '');
const pickers = (rule: NameRule | undefined, keys: ReadonlySet<string>): Pickers =>
  ({ floor: pick(rule?.floor, keys), walls: pick(rule?.walls, keys), ceiling: pick(rule?.ceiling, keys) });

/** The editable rows of the saved rules: every rule with words in order; the first rule with none is the default (an empty one when there is none). A key that is no finish any more reads as "As built". */
export function draftOfRules(rules: readonly NameRule[], keys: ReadonlySet<string>, nextId: () => number): RulesDraft {
  const rows = rules.filter(r => r.words.length > 0).map(r => ({ id: nextId(), words: r.words.join(', '), ...pickers(r, keys) }));
  return { rows, fallback: pickers(rules.find(r => r.words.length === 0), keys) };
}

const ruleOf = (words: string[], p: Pickers, keys: ReadonlySet<string>): NameRule => {
  const rule: NameRule = { words };
  for (const s of SURFACES) if (p[s] && keys.has(p[s])) rule[s] = p[s];
  return rule;
};

/** The body of putNameRules: the rows, then the default last. Only keys of existing finishes are sent. */
export function rulesOfDraft(draft: RulesDraft, keys: ReadonlySet<string>): NameRule[] {
  return [...draft.rows.map(r => ruleOf(parseWords(r.words), r, keys)), ruleOf([], draft.fallback, keys)];
}

/** True when two lists of rules say the same (words, floor, walls, ceiling; an absent member and null are the same). */
export function sameRules(a: readonly NameRule[], b: readonly NameRule[]): boolean {
  return a.length === b.length && a.every((r, i) => {
    const o = b[i]!;
    return r.words.length === o.words.length && r.words.every((w, j) => w === o.words[j])
      && SURFACES.every(s => (r[s] ?? null) === (o[s] ?? null));
  });
}

const shown = (w: string): string => `'${[...w].slice(0, 30).join('')}'`;

/** What stops Save (empty when the rows can be sent): the sentences name a row by its number from 1. */
export function rulesProblems(draft: RulesDraft): string[] {
  const out: string[] = [];
  if (draft.rows.length + 1 > RULES_MAX) out.push(`There can be at most ${RULES_MAX} rows, the default row included (there are ${draft.rows.length + 1}).`);
  draft.rows.forEach((row, i) => {
    const n = i + 1;
    const words = parseWords(row.words);
    if (words.length === 0) { out.push(`Row ${n} has no words: add some, or remove the row.`); return; }
    if (words.length > WORDS_MAX) out.push(`Row ${n} has ${words.length} words: at most ${WORDS_MAX} are allowed.`);
    const seen = new Set<string>();
    for (const w of words) {
      if ([...w].length > WORD_MAX) { out.push(`Row ${n}: the word ${shown(w)} is longer than ${WORD_MAX} characters.`); continue; }
      if (!WORD.test(w)) { out.push(`Row ${n}: the word ${shown(w)} may hold only a-z, 0-9 and letters outside ASCII (no hyphen, dot or other sign).`); continue; }
      if (seen.has(w)) out.push(`Row ${n}: the word ${shown(w)} is there twice.`);
      seen.add(w);
    }
  });
  return out;
}

/** The rows moved: row `from` goes to `to` (both within the rows; the default row is not one of them). Same array when nothing moves. */
export function moved<T>(rows: readonly T[], from: number, to: number): readonly T[] {
  if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return rows;
  const next = [...rows];
  const [one] = next.splice(from, 1);
  next.splice(to, 0, one!);
  return next;
}
