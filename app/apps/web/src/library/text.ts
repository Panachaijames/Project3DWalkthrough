// The Library page's texts and small pure helpers (step FV, docs/fv/FV-DESIGN.md FV-2.8). No React, no DOM.
// Everything that comes from the library or from a model file (names, families, notes, review notes, file names, the API's
// messages) is untrusted: these helpers only build strings, and the components put them in the page as React text.
import { ApiError } from '@/api/client';
import type { KnownFamily, LibraryModel } from '@/api/generated/types.gen';
import { familyForm, FURNITURE_KINDS } from '@/build/settingsEdit';
import { APP_NAME, errorReason, plural } from '@/lib/format';

export const libraryTitle = () => `Library · ${APP_NAME}`;

/** The shown label of a kind key ('seat' -> 'Chair / stool'); an unknown key as it is. */
export const kindLabel = (kind: string): string => FURNITURE_KINDS.find(k => k.kind === kind)?.label ?? kind;

/** 4998 -> '4,998' (en-GB, as the import's own sentences). */
export const num = (n: number): string => n.toLocaleString('en-GB');

export type Review = LibraryModel['review'];
export const REVIEW_TEXT: Readonly<Record<Review, string>> = { new: 'Not looked at yet', ok: 'Looks right', flagged: 'Flagged' };

/** The list's two counts: every piece / close up. */
export const trianglePair = (m: LibraryModel): string => `${num(m.copies.piece.triangles)} / ${num(m.copies.close.triangles)}`;

/** The most the check needed of either copy (1: its number was enough). */
export const neededFactor = (m: LibraryModel): number => Math.max(m.check.piece.factor, m.check.close.factor);
export const neededText = (factor: number): string => `needed ${factor}x`;

export const modelCount = (n: number): string => plural(n, 'model', 'models');

/** [w, h, d] mm as '620 × 800 × 605 mm'. */
export const sizeText = (size: readonly number[]): string => `${size.map(num).join(' × ')} mm`;

export const ORIGIN_TEXT = {
  insertion: "placed at the block's insertion point",
  centre: 'centred on its box (exported in place)',
} as const;

/** By name, 'en' collation; the key breaks a tie so the order is stable. */
export function sortedByName(models: readonly LibraryModel[]): LibraryModel[] {
  return [...models].sort((a, b) => a.name.localeCompare(b.name, 'en') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** What a copy's check says when nothing had to be slimmed away: the copy is the model. */
export const keptAsItIs = (c: { gapMm: number; sizePct: number; areaPct: number; factor: number }): boolean =>
  c.gapMm === 0 && c.sizePct === 0 && c.areaPct === 0 && c.factor === 1;

/** 'gap 0.4 mm · sides 0.2 % · area 0.9 % · factor 1x', or 'kept as it is'. */
export const checkText = (c: { gapMm: number; sizePct: number; areaPct: number; factor: number }): string =>
  keptAsItIs(c) ? 'kept as it is' : `gap ${num(c.gapMm)} mm · sides ${num(c.sizePct)} % · area ${num(c.areaPct)} % · factor ${c.factor}x`;

export const STALE_TEXT = 'The library changed meanwhile: it is shown again; try once more.';
export const KIND_CHANGED_TEXT = 'The copies keep the triangles they were made with; import the file again to slim it for the new kind.';
export const deleteText = (name: string): string =>
  `Delete ${name} from the library? Versions that chose it show the box instead. This cannot be undone.`;

export const NAME_MAX = 60;
export const REVIEW_NOTE_MAX = 500;
export const validName = (name: string): boolean => name.trim().length >= 1 && name.trim().length <= NAME_MAX;

const SCALE_UNITS: Record<string, string> = { '1': 'metres', '0.001': 'millimetres', '0.01': 'centimetres', '0.0254': 'inches', '0.3048': 'feet' };
/** '1 (metres)', '0.0254 (inches)'; a scale of the file's own as the number. */
export function scaleLabel(scale: number): string {
  const unit = SCALE_UNITS[String(scale)];
  return unit ? `${scale} (${unit})` : String(scale);
}

/** 'Visitor Chair 02 (Chair / stool, 40 boxes)': a known family's option label. */
export const familyOptionLabel = (k: KnownFamily): string => `${k.family} (${kindLabel(k.kind)}, ${plural(k.count, 'box', 'boxes')})`;

/** The list with `text` added: trimmed, empty ones and a family already there (in the one family form) left out. Same array when unchanged. */
export function addFamily(list: readonly string[], text: string): readonly string[] {
  const family = text.trim();
  const form = familyForm(family);
  if (!form || list.some(f => familyForm(f) === form)) return list;
  return [...list, family];
}

/** The file's name without its extension, trimmed, at most 60 characters. */
export const nameFromFile = (fileName: string): string => fileName.replace(/\.[^./\\]*$/, '').trim().slice(0, NAME_MAX).trim();

/** What a failed call shows: the API's own sentence, its problems when it lists some, and its codes. */
export interface Failure {
  message: string;
  /** invalid_library_entry's details.problems (up to 20). */
  problems: string[];
  /** How many problems there were in all (details.count; at least problems.length). */
  problemCount: number;
  status: number;
  code: string;
  details: Record<string, unknown> | null;
}

export function failureOf(err: unknown): Failure {
  if (err instanceof ApiError) {
    const raw = err.details?.problems;
    const problems = Array.isArray(raw) ? raw.filter((p): p is string => typeof p === 'string').slice(0, 20) : [];
    const count = err.details?.count;
    return {
      message: err.message, problems, problemCount: typeof count === 'number' && count >= problems.length ? count : problems.length,
      status: err.status, code: err.code, details: err.details,
    };
  }
  return { message: errorReason(err), problems: [], problemCount: 0, status: 0, code: 'error', details: null };
}

export const staleFailure = (): Failure => ({ message: STALE_TEXT, problems: [], problemCount: 0, status: 412, code: 'revision_conflict', details: null });
