// From 3ds Max (step BE, docs/boxes/BE-DESIGN.md BE-2.9, BE-8.3): the pure part of the panel. No React, no `@/` imports.
//   * readSendText     the file read in the browser: at most 2 MiB, JSON, an object ("This is not a Send to walkthrough file")
//   * sectionsOf       the answer's rows by the panel's sections, in the answer's order (the furniture list's, conflicts first)
//   * outlinesOf       the 3ds Max place of every changed or new box: the boxes of the scene entries the file adds or
//                      changes in `maxScenes` (drawing frame), for FurnitureApi.preview
//   * appliedEdits     the record Apply puts on screen: the file's proposed record with the version's model choices kept (the
//                      API's proposed record never has them: models.py MaxSendProposed; FVR R3-1)
//   * applyDecision    Apply: 'nothing' (nothing would change: Apply is disabled), 'reread' (the furniture was saved since
//                      the answer was worked out: the panel reads the file again), or 'apply'
//   * changeCount      the changes an Apply makes, for the line under the app bar ("26 changes")
//   * inverse          the Undo of an Apply: only what the file changed and still holds the file's value is put back (the
//                      scene's maxScenes entry too); what changed since stays and is counted ("3 boxes changed since: kept")
//   * fileState        whether the record on screen is the one before an Apply, or the one the line's Undo was pressed on
//                      (the line under the app bar follows Ctrl+Z, whole records compared: the review BER, R2-4 and
//                      R4-7, F2 of FX); swapHeights, the heights it took going back or coming again
// Every text from the file or the record (kind labels, names, families, the scene's name) is untrusted: the panel puts it
// in the DOM as React text only.
import type { BoxOutline, FurnitureEdits, HeightMap } from '@walkthrough/viewer';
import type { MaxSendAnswer, MaxSendRow } from '../api/generated/types.gen';
import { canonicalText, furnitureEditsOf, sameFurnitureEdits } from './furnitureEdits';
import { MAX_SEND_TOO_BIG, NOT_A_SEND_FILE } from './format';

/** The API's body guard for readMaxSend (bodyguard.py, 8 MiB since the review BER, R3-8): a larger file is refused here. */
export const MAX_SEND_BYTES = 8 * 1024 * 1024;

export type ReadSend = { ok: true; file: Record<string, unknown> } | { ok: false; error: string };

/** A Send file's text (and size in bytes) read in the browser: JSON, an object, at most 2 MiB; else why not. */
export function readSendText(text: string, bytes: number): ReadSend {
  if (bytes > MAX_SEND_BYTES) return { ok: false, error: MAX_SEND_TOO_BIG };
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { ok: false, error: NOT_A_SEND_FILE }; }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ok: false, error: NOT_A_SEND_FILE };
  return { ok: true, file: v as Record<string, unknown> };
}

export interface Sections {
  conflicts: MaxSendRow[];
  /** Changes, then what follows from them (supports): one table. */
  changes: MaxSendRow[];
  kept: MaxSendRow[];
  notApplied: MaxSendRow[];
}

/** The answer's rows by section, each in the answer's order (the changes' follow rows after the changes). */
export function sectionsOf(rows: readonly MaxSendRow[]): Sections {
  const of = (g: MaxSendRow['group']) => rows.filter(r => r.group === g);
  return { conflicts: of('conflict'), changes: [...of('change'), ...of('follow')], kept: of('kept'), notApplied: of('not-applied') };
}

/** The proposed record (heights apart), read leniently. */
export const proposedEdits = (a: Pick<MaxSendAnswer, 'proposed'>): FurnitureEdits => furnitureEditsOf(a.proposed);

/**
 * The record an Apply puts on screen (FVR R3-1): the proposed record with `current`'s model choices. The API's proposed
 * record (MaxSendProposed, frozen) has no modelChoices and a 3ds Max file says nothing of them, so setting it as it is
 * would take every choice of the version away (the saver then sends modelChoices {}).
 */
export const appliedEdits = (a: Pick<MaxSendAnswer, 'proposed'>, current: FurnitureEdits): FurnitureEdits =>
  furnitureEditsOf({ ...proposedEdits(a), modelChoices: furnitureEditsOf(current).modelChoices });

/** The heights the file proposes (a 3ds Max height taken), or null when it takes none. */
export function proposedHeights(a: Pick<MaxSendAnswer, 'proposed'>): HeightMap | null {
  const h = a.proposed.heights;
  if (!h || typeof h !== 'object') return null;
  const out: HeightMap = {};
  for (const [k, v] of Object.entries(h)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  return out;
}

/** The scene keys whose maxScenes entry the proposed record adds or changes against `current`. */
export function changedScenes(proposed: FurnitureEdits, current: FurnitureEdits): string[] {
  const p = proposed.maxScenes ?? {}, c = current.maxScenes ?? {};
  return Object.keys(p).filter(k => canonicalText(p[k]) !== canonicalText(c[k]));
}

/** The 3ds Max place of every box the file changed or made: the boxes of the scene entries it adds or changes. */
export function outlinesOf(a: Pick<MaxSendAnswer, 'proposed'>, current: FurnitureEdits): BoxOutline[] {
  const proposed = proposedEdits(a);
  const out: BoxOutline[] = [];
  for (const key of changedScenes(proposed, furnitureEditsOf(current))) {
    for (const [x, y, rot, w, d, floor] of Object.values(proposed.maxScenes![key]!.boxes)) out.push({ floor, x, y, rot, w, d });
  }
  return out;
}

const sameHeightMaps = (a: HeightMap, b: HeightMap) => canonicalText(a) === canonicalText(b);

export type ApplyDecision = 'apply' | 'nothing' | 'reread';

/**
 * Apply's decision (BE-8.3 step 4): nothing would change (the record and the heights the file proposes are the ones on
 * screen): 'nothing', Apply is disabled; the saved revision is not the one the answer was worked against: 'reread';
 * else 'apply'.
 */
export function applyDecision(a: Pick<MaxSendAnswer, 'proposed' | 'revision'>, revision: number, current: FurnitureEdits, heights: HeightMap): ApplyDecision {
  const ph = proposedHeights(a);
  if (sameFurnitureEdits(appliedEdits(a, current), current) && (!ph || sameHeightMaps(ph, heights))) return 'nothing';
  return a.revision === revision ? 'apply' : 'reread';
}

/** The entries of two records that differ, per member (maxScenes and lastAdded are bookkeeping, not changes). */
function changedEntries(a: FurnitureEdits, b: FurnitureEdits): { boxes: Set<string>; kinds: Set<string> } {
  const boxes = new Set<string>(), kinds = new Set<string>();
  const diff = <T>(x: Record<string, T>, y: Record<string, T>, into: Set<string>, prefix = '') => {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (canonicalText(x[k]) !== canonicalText(y[k])) into.add(prefix + k);
  };
  const byKey = <T>(l: T[] | undefined, key: (t: T) => string) => Object.fromEntries((l ?? []).map(t => [key(t), t]));
  diff(a.pieceEdits ?? {}, b.pieceEdits ?? {}, boxes);
  diff(byKey(a.addedBoxes, x => x.id), byKey(b.addedBoxes, x => x.id), boxes);
  diff(a.kindEdits ?? {}, b.kindEdits ?? {}, kinds);
  diff(byKey(a.addedKinds, x => x.key), byKey(b.addedKinds, x => x.key), kinds);
  return { boxes, kinds };
}

/** How many boxes, kinds and heights an Apply changes (the line under the app bar). */
export function changeCount(before: FurnitureEdits, after: FurnitureEdits, beforeHeights: HeightMap = {}, afterHeights: HeightMap | null = null): number {
  const { boxes, kinds } = changedEntries(furnitureEditsOf(before), furnitureEditsOf(after));
  let heights = 0;
  if (afterHeights) for (const k of new Set([...Object.keys(beforeHeights), ...Object.keys(afterHeights)])) if (beforeHeights[k] !== afterHeights[k]) heights++;
  return boxes.size + kinds.size + heights;
}

export interface Inverse {
  /** The record to set (one undoable step). */
  edits: FurnitureEdits;
  /** The heights to set when the file had taken some and they still hold its values; null: the heights stay. */
  heights: HeightMap | null;
  /** Boxes the file changed that changed again since: kept as they are now. */
  kept: number;
}

/** Per key: where the file changed an entry and it still holds the file's value, back to before; else as now. */
function undoMap<T>(before: Record<string, T>, proposed: Record<string, T>, now: Record<string, T>, kept?: Set<string>): Record<string, T> {
  const out: Record<string, T> = { ...now };
  for (const k of new Set([...Object.keys(before), ...Object.keys(proposed)])) {
    if (canonicalText(before[k]) === canonicalText(proposed[k])) continue;             // the file did not change it
    if (canonicalText(now[k]) !== canonicalText(proposed[k])) { kept?.add(k); continue; }   // changed since: kept
    if (Object.prototype.hasOwnProperty.call(before, k)) out[k] = before[k]!; else delete out[k];
  }
  return out;
}

/** The same for a list keyed by `key` (now's order; a row put back that is not in it goes at the end). */
function undoList<T>(before: T[], proposed: T[], now: T[], key: (t: T) => string, kept?: Set<string>): T[] {
  const index = (l: T[]): Record<string, T> => Object.fromEntries(l.map(t => [key(t), t]));
  const want = undoMap(index(before), index(proposed), index(now), kept);
  const out: T[] = now.filter(t => Object.prototype.hasOwnProperty.call(want, key(t))).map(t => want[key(t)] as T);
  for (const [k, t] of Object.entries(want)) if (!out.some(x => key(x) === k)) out.push(t);
  return out;
}

/** Every entry of the record (a box's edit or added row, a kind's edit or added row, a scene's entry) by its key. */
function entriesOf(e: FurnitureEdits): Map<string, string> {
  const out = new Map<string, string>();
  const add = (member: string, rec: Record<string, unknown>) => { for (const [k, v] of Object.entries(rec)) out.set(`${member}\u0000${k}`, canonicalText(v)); };
  add('pieceEdits', e.pieceEdits ?? {});
  add('kindEdits', e.kindEdits ?? {});
  add('addedKinds', Object.fromEntries((e.addedKinds ?? []).map(k => [k.key, k])));
  add('addedBoxes', Object.fromEntries((e.addedBoxes ?? []).map(x => [x.id, x])));
  add('maxScenes', e.maxScenes ?? {});
  return out;
}

/** Two records hold the same entries, every key of `entriesOf` (the counter lastAdded is not an entry, it only rises). */
function sameEntries(a: Map<string, string>, b: Map<string, string>): boolean {
  return a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
}

/**
 * Where the record on screen stands against an Apply (`before` -> `proposed`), for the line under the app bar, by whole
 * records (F2 of FX, 8 Dec: one entry that happens to hold the file's value, such as a box deleted by hand, says nothing):
 * 'undone' when the record on screen is `before`, entry for entry (Ctrl+Z of the Apply); 'applied' when it is `atUndo`,
 * the record that was on screen when the line's own Undo was pressed (Ctrl+Z of that Undo); else 'changed' (edited
 * since: nothing to follow); null when the file changed no entry (heights only: nothing to follow).
 */
export function fileState(
  before: FurnitureEdits, proposed: FurnitureEdits, now: FurnitureEdits, atUndo: FurnitureEdits | null = null,
): 'applied' | 'undone' | 'changed' | null {
  const b = entriesOf(furnitureEditsOf(before)), n = entriesOf(furnitureEditsOf(now));
  if (sameEntries(b, entriesOf(furnitureEditsOf(proposed)))) return null;
  if (sameEntries(n, b)) return 'undone';
  return atUndo && sameEntries(n, entriesOf(furnitureEditsOf(atUndo))) ? 'applied' : 'changed';
}

/** The heights `now` with every kind that holds `from`'s value (where `from` and `to` differ) set to `to`'s; null: none. */
export function swapHeights(to: HeightMap, from: HeightMap, now: HeightMap): HeightMap | null {
  const out = undoMap(to, from, now);
  return sameHeightMaps(out, now) ? null : out;
}

/**
 * The Undo of an Apply (BE-2.9 step 4, BE-8.3): `before` the record on screen before Apply, `proposed` the record Apply
 * set, `now` the record on screen now. Every entry the file changed (a box's edit, an added box, a kind's edit or row, the
 * scene's maxScenes entry) goes back to `before` when it still holds the file's value; one that changed since stays and
 * is counted (boxes only). lastAdded is a counter: it never goes back, and the model choices are the version's own (Apply keeps
 * them, appliedEdits), so the record on screen's stay. The heights the file took (`proposedHeights`) go
 * back the same way, per kind.
 */
export function inverse(
  before: FurnitureEdits, proposed: FurnitureEdits, now: FurnitureEdits,
  heights: { before: HeightMap; proposed: HeightMap | null; now: HeightMap } | null = null,
): Inverse {
  const b = furnitureEditsOf(before), p = furnitureEditsOf(proposed), n = furnitureEditsOf(now);
  const kept = new Set<string>();
  const edits = furnitureEditsOf({
    pieceEdits: undoMap(b.pieceEdits ?? {}, p.pieceEdits ?? {}, n.pieceEdits ?? {}, kept),
    kindEdits: undoMap(b.kindEdits ?? {}, p.kindEdits ?? {}, n.kindEdits ?? {}),
    addedKinds: undoList(b.addedKinds ?? [], p.addedKinds ?? [], n.addedKinds ?? [], k => k.key),
    addedBoxes: undoList(b.addedBoxes ?? [], p.addedBoxes ?? [], n.addedBoxes ?? [], x => x.id, kept),
    lastAdded: n.lastAdded,
    maxScenes: undoMap(b.maxScenes ?? {}, p.maxScenes ?? {}, n.maxScenes ?? {}),
    modelChoices: n.modelChoices,                       // FVR R3-1: never the file's: the record on screen keeps its own
  });
  let outHeights: HeightMap | null = null;
  if (heights?.proposed) {
    const back = undoMap(heights.before, heights.proposed, heights.now);
    if (!sameHeightMaps(back, heights.now)) outHeights = back;
  }
  return { edits, heights: outHeights, kept: kept.size };
}
