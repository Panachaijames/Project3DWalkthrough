// The furniture edits of a version as the staff app keeps them (step BE, docs/boxes/BE-DESIGN.md BE-3, BE-8.1): the
// record `overrides.json` holds beside the heights (pieceEdits, kindEdits, addedKinds, addedBoxes, lastAdded,
// maxScenes; FurnitureEdits in the contracts). Pure helpers: no React, no storage, no `@/` imports.
//   * furnitureEditsOf  the lenient read (the API's answer, a 412's details, this browser's outbox, the viewer's event):
//                       every member on its own, an odd entry or member dropped, never an error; each key present only
//                       when it is not empty. It also makes the deep copy (every object is built anew).
//   * canonicalText     one canonical form for comparing (keys sorted at every depth, numbers to 1e-6), so a save whose
//                       answer means the same as what the tab sent is not shown again (that would clear the viewer's undo
//                       stack: BE-2.7).
//   * deletionOnly      BX's record (every entry exactly {removed: true}, nothing else): the PUT body stays BX's
//                       {heights, pieceEdits} while the tab's edits and the saved ones are like that (BE-8.1).
//   * withRemoved       BX's meaning of a deleted-boxes map: it sets and clears `removed` only and keeps every other
//                       member (the server's body rule, BE-7.1).
//   * mergeFurnitureEdits  the 412 merge, three-way per entry; an added box id or custom kind key new in both tabs with
//                       different contents is minted again for this tab, its references rewritten (BE-8.1).
//   * remintRefused     an added box id or custom kind key the PUT would refuse as handed out before (not saved, at or
//                       below the saved counter: Ctrl+Z bringing back a box whose delete is saved) minted again (BE-7.1).
//   * heightsFor        the heights without those of added kinds the record no longer has (the PUT refuses them).
//   * countEdits        the app bar's counts: deleted, changed (drawn boxes with a kind, name or place edit), added.
// Step FV (docs/fv/FV-DESIGN.md FV-2.5): the record's seventh member, `modelChoices` (which library model each box shows),
// travels with the other six: read leniently, kept by the outbox and the saved base (moreOf), merged per map and key on a
// 412, renamed with a re-minted box or kind, and sent in the PUT only when this record or the saved one has some (so a
// body without choices stays step BE's).
// Kind labels, box names and anything read from a 3ds Max file are untrusted text: they are only carried here.
import type {
  AddedBox, AddedKind, FurnitureEdits, HeightMap, KindEdit, MaxScene, MaxScenePlace, ModelChoices, PieceEdit, PieceEditMap,
  PiecePlace,
} from '@walkthrough/viewer';

/** The five members of the record beside `pieceEdits` (BE-3.3 - 3.6), in the order the PUT sends them. */
export const MORE_KEYS = ['kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded', 'maxScenes'] as const;
export type MoreKey = (typeof MORE_KEYS)[number];
/** Step FV's member of the record (FV-2.5); the PUT sends it only when there is something to say (moreBody). */
export const FV_KEYS = ['modelChoices'] as const;
/** The members beside `pieceEdits` (the five of step BE, step FV's modelChoices), each present only when not empty. */
export type MoreEdits = Pick<FurnitureEdits, MoreKey | (typeof FV_KEYS)[number]>;
/**
 * The members as a PUT sends them when it sends them at all: the five every one present, empty = none (BE-8.1); step FV's
 * `modelChoices` only when this record or the saved one has some ({} = none: the server clears them; absent: it keeps them).
 */
export interface MoreBody {
  kindEdits: Record<string, KindEdit>;
  addedKinds: AddedKind[];
  addedBoxes: AddedBox[];
  lastAdded: Record<string, number>;
  maxScenes: Record<string, MaxScene>;
  modelChoices?: ModelChoices;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

// ------------------------------------------------------------------------------------------------------ lenient read
/** A place read leniently: five finite numbers, and `floor` only when it is a text. Anything else: null. */
export function placeOf(v: unknown): PiecePlace | null {
  if (!isRecord(v)) return null;
  const { x, y, rot, w, d, floor } = v;
  if (!isNum(x) || !isNum(y) || !isNum(rot) || !isNum(w) || !isNum(d)) return null;
  return isText(floor) ? { x, y, rot, w, d, floor } : { x, y, rot, w, d };
}

/** One piece's edit read leniently (`removed` exactly true, `kind` and `name` texts, a place); null when nothing is left. */
export function pieceEditOf(v: unknown): PieceEdit | null {
  if (!isRecord(v)) return null;
  const out: PieceEdit = {};
  if (v.removed === true) out.removed = true;
  if (isText(v.kind)) out.kind = v.kind;
  if (isText(v.name)) out.name = v.name;
  const place = placeOf(v.place);
  if (place) out.place = place;
  return Object.keys(out).length ? out : null;
}

/** A piece edits map read leniently (not an object: {}). */
export function pieceEditsOf(v: unknown): PieceEditMap {
  const out: PieceEditMap = {};
  if (!isRecord(v)) return out;
  for (const [id, e] of Object.entries(v)) {
    const x = pieceEditOf(e);
    if (x) out[id] = x;
  }
  return out;
}

function kindEditsOf(v: unknown): Record<string, KindEdit> {
  const out: Record<string, KindEdit> = {};
  if (!isRecord(v)) return out;
  for (const [key, e] of Object.entries(v)) {
    if (!isRecord(e)) continue;
    const x: KindEdit = {};
    if (isText(e.label)) x.label = e.label;
    if (isText(e.colour)) x.colour = e.colour;
    if (Object.keys(x).length) out[key] = x;
  }
  return out;
}

function addedKindOf(v: unknown): AddedKind | null {
  if (!isRecord(v)) return null;
  const { key, label, colour, height, base, onTop, support, blocks } = v;
  if (!isText(key) || typeof label !== 'string' || typeof colour !== 'string' || !isNum(height) || !isNum(base)
    || typeof onTop !== 'boolean' || typeof support !== 'boolean' || typeof blocks !== 'boolean') return null;
  return { key, label, colour, height, base, onTop, support, blocks };
}

function addedBoxOf(v: unknown): AddedBox | null {
  if (!isRecord(v)) return null;
  const { id, floor, kind, x, y, rot, w, d, by } = v;
  if (!isText(id) || !isText(floor) || !isText(kind) || !isNum(x) || !isNum(y) || !isNum(rot) || !isNum(w) || !isNum(d)
    || (by !== 'app' && by !== 'max')) return null;
  const out: AddedBox = { id, floor, kind, x, y, rot, w, d, by };
  if (isText(v.name)) out.name = v.name;
  if (isText(v.family)) out.family = v.family;
  if (isText(v.copyOf)) out.copyOf = v.copyOf;
  if (isText(v.maxKey)) out.maxKey = v.maxKey;
  return out;
}

/** A list read leniently: odd rows dropped, and a later row with a key seen before (a list of keys is a set). */
function listOf<T>(v: unknown, one: (x: unknown) => T | null, key: (x: T) => string): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  const seen = new Set<string>();
  for (const x of v) {
    const r = one(x);
    if (!r || seen.has(key(r))) continue;
    seen.add(key(r));
    out.push(r);
  }
  return out;
}

function lastAddedOf(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(v)) return out;
  for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isInteger(n) && n >= 0) out[k] = n;
  return out;
}

function scenePlaceOf(v: unknown): MaxScenePlace | null {
  if (!Array.isArray(v) || v.length !== 6) return null;
  const [x, y, rot, w, d, floor] = v as unknown[];
  return isNum(x) && isNum(y) && isNum(rot) && isNum(w) && isNum(d) && isText(floor) ? [x, y, rot, w, d, floor] : null;
}

function maxSceneOf(v: unknown): MaxScene | null {
  if (!isRecord(v) || typeof v.sent !== 'string') return null;
  const boxes: Record<string, MaxScenePlace> = {};
  if (isRecord(v.boxes)) for (const [k, p] of Object.entries(v.boxes)) { const x = scenePlaceOf(p); if (x) boxes[k] = x; }
  const gone = Array.isArray(v.gone) ? v.gone.filter(isText) : [];
  const keys: Record<string, string> = {};
  if (isRecord(v.keys)) for (const [k, id] of Object.entries(v.keys)) if (isText(id)) keys[k] = id;
  return { sent: v.sent, boxes, gone, keys };
}

function maxScenesOf(v: unknown): Record<string, MaxScene> {
  const out: Record<string, MaxScene> = {};
  if (!isRecord(v)) return out;
  for (const [k, s] of Object.entries(v)) { const x = maxSceneOf(s); if (x) out[k] = x; }
  return out;
}

/** A library model's key ('m' + 12 hex), and a choice's value: such a key or 'box' (FV-2.5). */
const MODEL_KEY = /^m[0-9a-f]{12}$/;
const goodChoice = (v: unknown): v is string => v === 'box' || (typeof v === 'string' && MODEL_KEY.test(v));
const CHOICE_MAPS = ['pieces', 'families', 'kinds'] as const;

/**
 * Step FV (FV-2.5): a record's modelChoices read leniently: `pieces`, `families` and `kinds` -> a model key or 'box',
 * `flips` -> exactly true; an odd entry dropped; each map present only when not empty; {} when nothing is left. The keys
 * are carried as they are (the server checks them against the version).
 */
export function modelChoicesOf(v: unknown): ModelChoices {
  const out: ModelChoices = {};
  if (!isRecord(v)) return out;
  for (const name of CHOICE_MAPS) {
    const kept: Record<string, string> = {};
    if (isRecord(v[name])) for (const [k, x] of Object.entries(v[name])) if (k && goodChoice(x)) kept[k] = x;
    if (Object.keys(kept).length) out[name] = kept;
  }
  const flips: Record<string, true> = {};
  if (isRecord(v.flips)) for (const [k, x] of Object.entries(v.flips)) if (k && x === true) flips[k] = true;
  if (Object.keys(flips).length) out.flips = flips;
  return out;
}

const filled = (v: object) => (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0);

/**
 * Every furniture edit of a record read leniently (an answer, a 412's details, an outbox entry, a viewer event's `edits`,
 * a SavedBase): only the seven edit keys are read (step FV: modelChoices too); each is present only when it is not empty.
 * Always a new object (a deep copy). Not an object: {}.
 */
export function furnitureEditsOf(v: unknown): FurnitureEdits {
  if (!isRecord(v)) return {};
  const parts: FurnitureEdits = {
    pieceEdits: pieceEditsOf(v.pieceEdits),
    kindEdits: kindEditsOf(v.kindEdits),
    addedKinds: listOf(v.addedKinds, addedKindOf, k => k.key),
    addedBoxes: listOf(v.addedBoxes, addedBoxOf, b => b.id),
    lastAdded: lastAddedOf(v.lastAdded),
    maxScenes: maxScenesOf(v.maxScenes),
    modelChoices: modelChoicesOf(v.modelChoices),
  };
  const out: FurnitureEdits = {};
  for (const [k, x] of Object.entries(parts) as [keyof FurnitureEdits, object][]) {
    if (filled(x)) (out as Record<string, unknown>)[k] = x;
  }
  return out;
}

/** The members beside pieceEdits that are present (each only when not empty), read leniently: step BE's five, modelChoices. */
export function moreOf(v: unknown): MoreEdits {
  const r = furnitureEditsOf(v);
  const out: MoreEdits = {};
  for (const k of [...MORE_KEYS, ...FV_KEYS]) if (r[k] !== undefined) (out as Record<string, unknown>)[k] = r[k];
  return out;
}

/**
 * The members as a PUT sends them: the five every one present (empty = none: the server clears it); step FV's
 * `modelChoices` when this record or `saved` (the saved record the PUT replaces: the saver's base) has some, {} clearing
 * them; left out otherwise, so a body without choices is step BE's.
 */
export function moreBody(e: FurnitureEdits, saved?: unknown): MoreBody {
  const r = furnitureEditsOf(e);
  const out: MoreBody = {
    kindEdits: r.kindEdits ?? {}, addedKinds: r.addedKinds ?? [], addedBoxes: r.addedBoxes ?? [], lastAdded: r.lastAdded ?? {},
    maxScenes: r.maxScenes ?? {},
  };
  if (r.modelChoices || furnitureEditsOf(saved).modelChoices) out.modelChoices = r.modelChoices ?? {};
  return out;
}

// ---------------------------------------------------------------------------------------------------- comparing
function canon(v: unknown): unknown {
  if (typeof v === 'number') {
    const r = Math.round(v * 1e6) / 1e6;
    return Object.is(r, -0) ? 0 : r;
  }
  if (Array.isArray(v)) return v.map(canon);
  if (isRecord(v)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) if (v[k] !== undefined) out[k] = canon(v[k]);
    return out;
  }
  return v;
}
/** One canonical text of any JSON value: object keys sorted at every depth, numbers rounded to 1e-6 (BE-8.1). */
export const canonicalText = (v: unknown): string => JSON.stringify(canon(v)) ?? '';

/** The same furniture edits (read leniently; an empty key is the same as an absent one). */
export const sameFurnitureEdits = (a: unknown, b: unknown): boolean =>
  canonicalText(furnitureEditsOf(a)) === canonicalText(furnitureEditsOf(b));

/** A deep copy of the edits (the lenient read builds every object anew). */
export const copyFurnitureEdits = (e: FurnitureEdits): FurnitureEdits => furnitureEditsOf(e);

/** One piece's edit is BX's: exactly {removed: true}. */
const isDeletion = (e: PieceEdit) => e.removed === true && e.kind === undefined && e.name === undefined && e.place === undefined;

/** BX's record: deleted boxes only (every entry exactly {removed: true}) and none of the other members (step FV's too). */
export function deletionOnly(e: unknown): boolean {
  const r = furnitureEditsOf(e);
  return [...MORE_KEYS, ...FV_KEYS].every(k => r[k] === undefined) && Object.values(r.pieceEdits ?? {}).every(isDeletion);
}

/**
 * BX's meaning of a deleted-boxes map (an event without `edits`): `removed` is set on the ids the map deletes and cleared
 * on the others; every other member and key of `edits` is kept (the server's body rule, BE-7.1).
 */
export function withRemoved(edits: FurnitureEdits, map: unknown): FurnitureEdits {
  const out = furnitureEditsOf(edits);
  const wanted = new Set(isRecord(map) ? Object.entries(map).filter(([, e]) => isRecord(e) && e.removed === true).map(([id]) => id) : []);
  const pieceEdits: PieceEditMap = {};
  for (const [id, e] of Object.entries(out.pieceEdits ?? {})) {
    const { removed: _was, ...rest } = e;
    const next: PieceEdit = wanted.has(id) ? { removed: true, ...rest } : rest;
    if (Object.keys(next).length) pieceEdits[id] = next;
  }
  for (const id of wanted) if (!pieceEdits[id]) pieceEdits[id] = { removed: true };
  if (Object.keys(pieceEdits).length) out.pieceEdits = pieceEdits; else delete out.pieceEdits;
  return out;
}

/** The app bar's counts (BE-2.7): deleted boxes, drawn boxes with a kind, name or place edit (not deleted), added boxes. */
export function countEdits(e: unknown): { deleted: number; changed: number; added: number } {
  const r = furnitureEditsOf(e);
  let deleted = 0, changed = 0;
  for (const x of Object.values(r.pieceEdits ?? {})) {
    if (x.removed) deleted++;
    else changed++;                                   // an entry that is not a deletion has a kind, a name or a place
  }
  return { deleted, changed, added: (r.addedBoxes ?? []).length };
}

// ------------------------------------------------------------------------------------------------------ the merge
/** '<floor>-<kind>' of an added box id '<floor>-<kind>-<n>' (read from the id's text, BE-3.6), and its n. */
export function idParts(id: string): { prefix: string; n: number } | null {
  const m = /^(.+)-(\d+)$/.exec(id);
  return m ? { prefix: m[1]!, n: Number(m[2]) } : null;
}
const CUSTOM = /^custom-(\d+)$/;

/** The counter both records allow: per prefix the highest of their lastAdded and of every number in their ids and keys. */
function counterOf(...records: FurnitureEdits[]): Record<string, number> {
  const out: Record<string, number> = {};
  const up = (k: string, n: number) => { if (!(k in out) || n > out[k]!) out[k] = n; };
  for (const r of records) {
    for (const [k, n] of Object.entries(r.lastAdded ?? {})) up(k, n);
    for (const b of r.addedBoxes ?? []) { const p = idParts(b.id); if (p) up(p.prefix, p.n); }
    for (const k of r.addedKinds ?? []) { const m = CUSTOM.exec(k.key); if (m) up('custom', Number(m[1])); }
  }
  return out;
}

/** Per-key three-way merge of a map: where mine differs from base, mine's (absent = taken out); elsewhere theirs. */
function mergeMap<T>(base: Record<string, T>, mine: Record<string, T>, theirs: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = { ...theirs };
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
    if (canonicalText(base[k]) === canonicalText(mine[k])) continue;
    if (has(mine, k)) out[k] = mine[k]!; else delete out[k];
  }
  return out;
}

/** The same per key for a list keyed by `key` (theirs' order; a row new here goes at the end). */
function mergeList<T>(base: T[], mine: T[], theirs: T[], key: (x: T) => string): T[] {
  const index = (l: T[]) => new Map(l.map(x => [key(x), x]));
  const b = index(base), m = index(mine);
  const out = [...theirs];
  for (const k of new Set([...b.keys(), ...m.keys()])) {
    if (canonicalText(b.get(k)) === canonicalText(m.get(k))) continue;
    const at = out.findIndex(x => key(x) === k);
    if (m.has(k)) {
      if (at >= 0) out[at] = m.get(k)!; else out.push(m.get(k)!);
    } else if (at >= 0) out.splice(at, 1);
  }
  return out;
}

export interface MergeResult {
  /** The merged record (canonical: each key present only when not empty). */
  edits: FurnitureEdits;
  /** This tab's heights with the keys of re-minted custom kinds rewritten (the heights' own merge follows). */
  heights: HeightMap;
  /** Re-minted keys of this tab: old -> new (custom kinds and added box ids). */
  renamed: Record<string, string>;
}

/**
 * Step FV: the model choices of a 412 merge (`records`: base, mine, theirs), per map and key as mergeMap; then without the
 * choices of an added box or an added kind one of the three records had and the merged record no longer has (the other tab
 * took it out): the PUT refuses a choice of a box or kind the version lacks (422). A model piece's id and a model kind are
 * never in addedBoxes or addedKinds, so their choices stay.
 */
function mergeChoices(records: readonly FurnitureEdits[], boxes: readonly AddedBox[], kinds: readonly AddedKind[]): ModelChoices {
  const [b, m, t] = records.map(r => r.modelChoices ?? {}) as [ModelChoices, ModelChoices, ModelChoices];
  const knownBoxes = new Set(records.flatMap(r => (r.addedBoxes ?? []).map(x => x.id)));
  const knownKinds = new Set(records.flatMap(r => (r.addedKinds ?? []).map(k => k.key)));
  const liveBoxes = new Set(boxes.map(x => x.id)), liveKinds = new Set(kinds.map(k => k.key));
  const boxGone = (k: string) => knownBoxes.has(k) && !liveBoxes.has(k);
  const kindGone = (k: string) => knownKinds.has(k) && !liveKinds.has(k);
  const without = <T>(map: Record<string, T>, gone: (k: string) => boolean): Record<string, T> =>
    Object.fromEntries(Object.entries(map).filter(([k]) => !gone(k)));
  return {
    pieces: without(mergeMap(b.pieces ?? {}, m.pieces ?? {}, t.pieces ?? {}), boxGone),
    families: mergeMap(b.families ?? {}, m.families ?? {}, t.families ?? {}),
    kinds: without(mergeMap(b.kinds ?? {}, m.kinds ?? {}, t.kinds ?? {}), kindGone),
    flips: without(mergeMap(b.flips ?? {}, m.flips ?? {}, t.flips ?? {}), boxGone),
  };
}

/**
 * This tab's edits applied over edits saved elsewhere (a 412; BE-8.1): three-way per entry, as BX's mergeEdits (mine where
 * this tab changed an entry since `base`, absent = taken out; theirs elsewhere): pieceEdits per id, kindEdits and
 * addedKinds per key, addedBoxes per id, maxScenes per scene key; lastAdded the highest; step FV's modelChoices per map
 * and key (mergeChoices). An added box id or a custom kind key that both tabs made since `base` with different contents
 * is minted again for this tab above both counters (so no id or key is ever handed out twice), and its references in this
 * tab's record and heights are rewritten (pieceEdits' and addedBoxes' kinds, the heights' keys; a box's copyOf and the
 * scenes' keys; the model choices' keys).
 */
export function mergeFurnitureEdits(base: unknown, mine: unknown, theirs: unknown, mineHeights: HeightMap = {}): MergeResult {
  const b = furnitureEditsOf(base), t = furnitureEditsOf(theirs);
  let m = furnitureEditsOf(mine);
  const counter = counterOf(b, m, t);
  const renamed: Record<string, string> = {};
  const baseKinds = new Set((b.addedKinds ?? []).map(k => k.key)), baseBoxes = new Set((b.addedBoxes ?? []).map(x => x.id));
  for (const k of m.addedKinds ?? []) {
    if (!CUSTOM.test(k.key) || baseKinds.has(k.key)) continue;
    const other = (t.addedKinds ?? []).find(x => x.key === k.key);
    if (!other || canonicalText(other) === canonicalText(k)) continue;
    counter.custom = (counter.custom ?? 0) + 1;
    renamed[k.key] = `custom-${counter.custom}`;
  }
  for (const x of m.addedBoxes ?? []) {
    if (baseBoxes.has(x.id)) continue;
    const other = (t.addedBoxes ?? []).find(y => y.id === x.id);
    const p = idParts(x.id);
    if (!other || !p || canonicalText(other) === canonicalText(x)) continue;
    const n = Math.max(900, counter[p.prefix] ?? 0) + 1;
    counter[p.prefix] = n;
    renamed[x.id] = `${p.prefix}-${String(n).padStart(3, '0')}`;
  }
  const heights: HeightMap = {};
  for (const [k, v] of Object.entries(mineHeights)) heights[renamed[k] ?? k] = v;
  if (Object.keys(renamed).length) m = renameIn(m, renamed);
  const addedKinds = mergeList(b.addedKinds ?? [], m.addedKinds ?? [], t.addedKinds ?? [], k => k.key);
  const addedBoxes = mergeList(b.addedBoxes ?? [], m.addedBoxes ?? [], t.addedBoxes ?? [], x => x.id);
  const merged: FurnitureEdits = {
    pieceEdits: mergeMap(b.pieceEdits ?? {}, m.pieceEdits ?? {}, t.pieceEdits ?? {}),
    kindEdits: mergeMap(b.kindEdits ?? {}, m.kindEdits ?? {}, t.kindEdits ?? {}),
    addedKinds,
    addedBoxes,
    lastAdded: { ...counter },
    maxScenes: mergeMap(b.maxScenes ?? {}, m.maxScenes ?? {}, t.maxScenes ?? {}),
    modelChoices: mergeChoices([b, m, t], addedBoxes, addedKinds),
  };
  // what the merge keeps of this tab that is not saved now, at or below the saved counter (a box of this tab the other
  // tab took out, a box this tab brought back): the PUT would refuse it, so it is minted again too
  const fresh = remintRefused(t, merged, heights);
  return { edits: fresh.edits, heights: fresh.heights, renamed: { ...renamed, ...fresh.renamed } };
}

/**
 * The record with every added box id and custom kind key that the PUT would refuse as handed out before (BE-7.1: not in
 * the saved record, and at or below the saved counter for its prefix; the API's furniture_edits.canonical) minted again
 * above every counter, its references rewritten (pieceEdits' and addedBoxes' kinds, a box's copyOf, the scenes' boxes,
 * gone and keys; the heights' keys of re-minted kinds). It happens when Ctrl+Z brings back a box added by hand (or a new
 * kind) whose removal is saved already (BE2's note, decision 2: BE-2.5 against BE-7.1), and when a 412 merge keeps a box
 * of this tab that the other tab took out. `saved` is the record the PUT is checked against: the saver's base, or after a
 * 412 what is saved now. Ids and keys in `saved`, or above its counter, stay as they are. Step FV: the model choices'
 * keys are rewritten too.
 */
export function remintRefused(saved: unknown, record: unknown, heights: HeightMap = {}): MergeResult {
  const s = furnitureEditsOf(saved), r = furnitureEditsOf(record);
  const limit = counterOf(s);                                       // the server's: its lastAdded is never below its ids
  const counter = counterOf(s, r);
  const savedKinds = new Set((s.addedKinds ?? []).map(k => k.key)), savedBoxes = new Set((s.addedBoxes ?? []).map(x => x.id));
  const renamed: Record<string, string> = {};
  for (const k of r.addedKinds ?? []) {
    const c = CUSTOM.exec(k.key);
    if (!c || savedKinds.has(k.key) || Number(c[1]) > (limit.custom ?? 0)) continue;
    counter.custom = (counter.custom ?? 0) + 1;
    renamed[k.key] = `custom-${counter.custom}`;
  }
  for (const x of r.addedBoxes ?? []) {
    const p = idParts(x.id);
    if (!p || savedBoxes.has(x.id) || p.n > (limit[p.prefix] ?? 0)) continue;
    const n = Math.max(900, counter[p.prefix] ?? 0) + 1;
    counter[p.prefix] = n;
    renamed[x.id] = `${p.prefix}-${String(n).padStart(3, '0')}`;
  }
  if (!Object.keys(renamed).length) return { edits: r, heights: { ...heights }, renamed };
  const out = renameIn(r, renamed);
  out.lastAdded = { ...(out.lastAdded ?? {}), ...counter };
  const h: HeightMap = {};
  for (const [k, v] of Object.entries(heights)) h[renamed[k] ?? k] = v;
  return { edits: furnitureEditsOf(out), heights: h, renamed };
}

// ------------------------------------------------------------------------------------------ heights of added kinds
/** A custom kind's key: never a kind of a model (the generator's kinds are the 22 built-in ones). */
const CUSTOM_KEY = /^custom-\d+$/;

/** The keys of a record's added kinds (read leniently). */
export const addedKindKeys = (v: unknown): string[] => (furnitureEditsOf(v).addedKinds ?? []).map(k => k.key);

/**
 * The heights without those of added kinds `record` no longer has (BE2's note, decision 4): the PUT refuses a height of a
 * kind the record does not have (422 invalid_heights), e.g. after Ctrl+Z took away a new kind whose height was typed or
 * saved. `known` holds the keys the tab has known as added kinds; a custom key is always one. The model's kinds are
 * never among them (an added kind is a kind the model does not have), so their heights always stay.
 */
export function heightsFor(heights: HeightMap, record: unknown, known: ReadonlySet<string> = new Set()): HeightMap {
  const kinds = new Set(addedKindKeys(record));
  const out: HeightMap = {};
  for (const [k, v] of Object.entries(heights)) if (kinds.has(k) || !(known.has(k) || CUSTOM_KEY.test(k))) out[k] = v;
  return out;
}

/** The record with re-minted keys and ids rewritten wherever they are named. */
function renameIn(r: FurnitureEdits, renamed: Record<string, string>): FurnitureEdits {
  const to = (k: string) => renamed[k] ?? k;
  const out = furnitureEditsOf(r);
  if (out.pieceEdits) for (const e of Object.values(out.pieceEdits)) if (e.kind) e.kind = to(e.kind);
  if (out.addedKinds) for (const k of out.addedKinds) k.key = to(k.key);
  if (out.addedBoxes) for (const x of out.addedBoxes) { x.id = to(x.id); x.kind = to(x.kind); if (x.copyOf) x.copyOf = to(x.copyOf); }
  if (out.maxScenes) {
    for (const s of Object.values(out.maxScenes)) {
      s.boxes = Object.fromEntries(Object.entries(s.boxes).map(([k, p]) => [to(k), p]));
      s.gone = s.gone.map(to);
      s.keys = Object.fromEntries(Object.entries(s.keys).map(([k, id]) => [k, to(id)]));
    }
  }
  const c = out.modelChoices;                                      // step FV: box ids (pieces, flips) and kind keys (kinds)
  if (c) {
    const keys = <T>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).map(([k, v]) => [to(k), v]));
    if (c.pieces) c.pieces = keys(c.pieces);
    if (c.kinds) c.kinds = keys(c.kinds);
    if (c.flips) c.flips = keys(c.flips);
  }
  return out;
}

// --------------------------------------------------------------------------------------------- the note's choice (BE-4)
/**
 * "Apply my edit to it" (BE-4, the plan's "flagged for a choice"): the edit of the earlier version that did not carry
 * (NotCarriedBox.edit: a piece's entry, or the whole added box) applied to `candidate`, a drawn box of this version, as an
 * ordinary edit: its kind, name and place (drawing frame) over the candidate's own entry; a place's floor only when it is
 * a floor of this version other than the candidate's own (`candidateFloor`). Null when the edit holds none of the three.
 */
export function applyEditTo(edits: FurnitureEdits, candidate: string, edit: unknown, candidateFloor: string | null, floors: readonly string[]): FurnitureEdits | null {
  if (!isRecord(edit)) return null;
  const e = pieceEditOf(edit);                                          // a piece's entry: kind, name, place
  const box = isRecord(edit) && isNum(edit.x) ? placeOf({ ...edit, floor: edit.floor }) : null;   // an added box: its own place
  const kind = e?.kind, name = e?.name, place = e?.place ?? box;
  if (!kind && !name && !place) return null;
  const out = furnitureEditsOf(edits);
  const pieceEdits = { ...(out.pieceEdits ?? {}) };
  const entry: PieceEdit = { ...(pieceEdits[candidate] ?? {}) };
  if (kind) entry.kind = kind;
  if (name) entry.name = name;
  if (place) {
    const { floor, ...rest } = place;
    entry.place = floor && floor !== candidateFloor && floors.includes(floor) ? { ...rest, floor } : rest;
  }
  pieceEdits[candidate] = entry;
  return furnitureEditsOf({ ...out, pieceEdits });
}
