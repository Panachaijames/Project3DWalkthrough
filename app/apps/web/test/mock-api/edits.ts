// The mock API's furniture edits (step BE, docs/boxes/BE-DESIGN.md BE-3, BE-7.1; the staff-app step BE3): the PUT's checks
// and normalisation of the record as the API's furniture_edits.canonical does them, lightly, over the version's model:
//   * the request's shape as FastAPI reads it (HTTPValidationError 422 for a member of the wrong type or an unknown one);
//   * 422 invalid_piece_edits (BX) for a piece id that is not a piece of the model; 422 invalid_furniture_edits
//     {problems: [first 20], count} for the rest: kinds that do not exist, added kinds' keys (a custom key never at or
//     below lastAdded.custom unless already saved) and colours, added ids (unique, '<floor>-<kind>-<n>' with n above 900,
//     never at or below lastAdded unless already saved), floors, sizes, texts;
//   * the body rule: pieceEdits sent without any of the five other keys sets and clears `removed` only and keeps every
//     other member and key (an older tab); with them, each key sent replaces the saved one (null or left out: kept);
//   * normalised: places to the mm and 0.01 degree (w >= d, the turn folded) and dropped when they are the model's,
//     members equal to the model's dropped, entries with nothing left dropped, `removed` closed over the model's `on` links,
//     pieceEdits in the furniture list's order, lastAdded the highest of the saved one, the sent one and every number in
//     the record; every key absent when empty. No support rule (the API's derived view, BE-3.7): the mock's closure is BX's.
//   * step FV (FV-2.5, the API's fv_choices.canonical_choices): `modelChoices` left out (or null) keeps the saved ones, a
//     value replaces them ({} clears); checked strictly (pieces and flips: a piece of the model or an added box of the
//     record; kinds: a kind of the version; families: 1 - 200 characters in the family form; a value a model key or 'box',
//     a flip exactly true); keys in code-point order, a map left out when empty.
import type {
  AddedBox, AddedKind, BuiltModel, FurnitureEdits, KindEdit, MaxScene, ModelChoices, PieceEdit, PieceEditMap, PiecePlace,
} from '../../../../packages/viewer/src/contracts';
import path from 'node:path';
import { FIXTURES_DIR, readJson } from './fixtures';

export const MORE_KEYS = ['kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded', 'maxScenes'] as const;
const PIECE_MEMBERS = new Set(['removed', 'kind', 'name', 'place']);
const PLACE_MEMBERS = new Set(['x', 'y', 'rot', 'w', 'd', 'floor']);
const MAGENTA = '#ff2bd6';
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const mm = (v: number) => Math.floor(v * 1000 + 0.5) / 1000;

let builtinCache: AddedKind[] | null = null;
/** The 22 built-in kinds (fixtures/boxes/builtin-kinds.json). */
export function builtinKinds(): AddedKind[] {
  builtinCache ??= (readJson(path.join(FIXTURES_DIR, 'boxes', 'builtin-kinds.json')) as { kinds: AddedKind[] }).kinds;
  return builtinCache;
}

/** A place as the API keeps it: mm, 0.01 degree, w >= d (swapped: the turn + 90), the real turn modulo 360 into [0, 360) (no fold: WO-4 / F6). */
export function normalisePlace(x: number, y: number, rot: number, w: number, d: number): Omit<PiecePlace, 'floor'> {
  let W = mm(w), D = mm(d), R = rot;
  if (D > W) { [W, D] = [D, W]; R += 90; }
  R = ((R % 360) + 360) % 360;
  R = Math.floor(R * 100 + 0.5) / 100;
  if (R >= 360) R = 0;
  return { x: mm(x), y: mm(y), rot: R, w: W, d: D };
}

/** R4 (WO-4 / F6), what the PUT drops as "the model's place": the turn within `rotTol` modulo 360 (a place turned by 180 differs). */
export function equalPlaces(a: Omit<PiecePlace, 'floor'>, b: Omit<PiecePlace, 'floor'>, tol = 0.0011, rotTol = 0.011): boolean {
  const dr = Math.abs(a.rot - b.rot) % 360;
  return Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.w - b.w) <= tol && Math.abs(a.d - b.d) <= tol
    && Math.min(dr, 360 - dr) <= rotTol;
}

/** The 3ds Max reader's comparison (max_send.py: unchanged, modulo the fold, 90 for a square else 180): the mock reader's own. */
export function samePlace(a: Omit<PiecePlace, 'floor'>, b: Omit<PiecePlace, 'floor'>, tol = 0.0011, rotTol = 0.011): boolean {
  const span = a.w - a.d < 0.001 ? 90 : 180;
  const dr = Math.abs(a.rot - b.rot) % span;
  return Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.w - b.w) <= tol && Math.abs(a.d - b.d) <= tol
    && Math.min(dr, span - dr) <= rotTol;
}

/** The model's drawing-frame place of a piece (model + offset). */
export function modelPlaceOf(m: BuiltModel, p: { x: number; y: number; rot: number; w: number; d: number }) {
  return normalisePlace(p.x + (m.offset?.[0] ?? 0), p.y + (m.offset?.[1] ?? 0), p.rot, p.w, p.d);
}

/** The saved record of a version (each key absent when empty). */
export type MockRecord = FurnitureEdits;

/** A FastAPI-like 422 detail list for a malformed request, or null when the shape is right. */
export function shapeProblem(body: Record<string, unknown>): { loc: (string | number)[]; msg: string; type: string } | null {
  const pe = body.pieceEdits;
  if (pe !== undefined && pe !== null) {
    if (!isObj(pe)) return { loc: ['body', 'pieceEdits'], msg: 'Input should be a valid dictionary', type: 'dict_type' };
    for (const [id, e] of Object.entries(pe)) {
      if (!isObj(e)) return { loc: ['body', 'pieceEdits', id], msg: 'Input should be a valid dictionary or instance of PieceEdit', type: 'model_type' };
      const extra = Object.keys(e).find(k => !PIECE_MEMBERS.has(k));
      if (extra) return { loc: ['body', 'pieceEdits', id, extra], msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
      if (e.removed !== undefined && e.removed !== null && typeof e.removed !== 'boolean') {
        return { loc: ['body', 'pieceEdits', id, 'removed'], msg: 'Input should be a valid boolean', type: 'bool_type' };
      }
      for (const k of ['kind', 'name'] as const) {
        if (e[k] !== undefined && e[k] !== null && typeof e[k] !== 'string') return { loc: ['body', 'pieceEdits', id, k], msg: 'Input should be a valid string', type: 'string_type' };
      }
      if (e.place !== undefined && e.place !== null) {
        const p = e.place;
        if (!isObj(p)) return { loc: ['body', 'pieceEdits', id, 'place'], msg: 'Input should be a valid dictionary or instance of PiecePlace', type: 'model_type' };
        const extraP = Object.keys(p).find(k => !PLACE_MEMBERS.has(k));
        if (extraP) return { loc: ['body', 'pieceEdits', id, 'place', extraP], msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
        for (const k of ['x', 'y', 'rot', 'w', 'd'] as const) {
          if (typeof p[k] !== 'number') return { loc: ['body', 'pieceEdits', id, 'place', k], msg: 'Input should be a valid number', type: 'float_type' };
        }
        if (p.floor !== undefined && p.floor !== null && typeof p.floor !== 'string') return { loc: ['body', 'pieceEdits', id, 'place', 'floor'], msg: 'Input should be a valid string', type: 'string_type' };
      }
    }
  }
  if (body.kindEdits != null && !isObj(body.kindEdits)) return { loc: ['body', 'kindEdits'], msg: 'Input should be a valid dictionary', type: 'dict_type' };
  if (body.addedKinds != null && !Array.isArray(body.addedKinds)) return { loc: ['body', 'addedKinds'], msg: 'Input should be a valid list', type: 'list_type' };
  if (body.addedBoxes != null && !Array.isArray(body.addedBoxes)) return { loc: ['body', 'addedBoxes'], msg: 'Input should be a valid list', type: 'list_type' };
  if (body.lastAdded != null && !isObj(body.lastAdded)) return { loc: ['body', 'lastAdded'], msg: 'Input should be a valid dictionary', type: 'dict_type' };
  if (body.maxScenes != null && !isObj(body.maxScenes)) return { loc: ['body', 'maxScenes'], msg: 'Input should be a valid dictionary', type: 'dict_type' };
  if (body.modelChoices != null) {
    const c = body.modelChoices;
    if (!isObj(c)) return { loc: ['body', 'modelChoices'], msg: 'Input should be a valid dictionary or instance of ModelChoices', type: 'model_type' };
    const extra = Object.keys(c).find(k => !CHOICE_MAPS.includes(k as (typeof CHOICE_MAPS)[number]));
    if (extra) return { loc: ['body', 'modelChoices', extra], msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
    for (const name of CHOICE_MAPS) {
      const map = c[name];
      if (map == null) continue;
      if (!isObj(map)) return { loc: ['body', 'modelChoices', name], msg: 'Input should be a valid dictionary', type: 'dict_type' };
      for (const [k, v] of Object.entries(map)) {
        if (name === 'flips' ? v !== true : typeof v !== 'string') {
          return { loc: ['body', 'modelChoices', name, k], msg: name === 'flips' ? 'Input should be True' : 'Input should be a valid string', type: name === 'flips' ? 'literal_error' : 'string_type' };
        }
      }
    }
  }
  for (const [i, k] of (Array.isArray(body.addedKinds) ? body.addedKinds : []).entries()) {
    if (!isObj(k) || typeof k.key !== 'string' || typeof k.label !== 'string' || typeof k.colour !== 'string' || !Number.isInteger(k.height)
      || !Number.isInteger(k.base) || typeof k.onTop !== 'boolean' || typeof k.support !== 'boolean' || typeof k.blocks !== 'boolean') {
      return { loc: ['body', 'addedKinds', i], msg: 'Input should be a valid AddedKind', type: 'model_type' };
    }
  }
  for (const [i, b] of (Array.isArray(body.addedBoxes) ? body.addedBoxes : []).entries()) {
    if (!isObj(b) || typeof b.id !== 'string' || typeof b.floor !== 'string' || typeof b.kind !== 'string' || !['x', 'y', 'rot', 'w', 'd'].every(k => typeof b[k] === 'number')
      || (b.by !== 'app' && b.by !== 'max')) {
      return { loc: ['body', 'addedBoxes', i], msg: 'Input should be a valid AddedBox', type: 'model_type' };
    }
  }
  return null;
}

export interface Checked {
  record: MockRecord;
  /** 422 invalid_furniture_edits problems, all of them (empty: none; the answer names the first 20 and the count). */
  problems: string[];
  /** 422 invalid_piece_edits: piece ids that are not pieces of the model (sorted). */
  unknownIds: string[];
}

/**
 * The record a PUT asks for (the body rule applied over `saved`), checked and normalised against the model. The heights
 * are checked by the caller against `kindKeys(record)`.
 */
export function checkPut(m: BuiltModel, saved: MockRecord, body: Record<string, unknown>, reuse = false): Checked {
  const sentMore = MORE_KEYS.some(k => body[k] !== undefined && body[k] !== null);
  const raw: Record<string, unknown> = { ...saved };
  if (isObj(body.pieceEdits)) {
    if (sentMore) raw.pieceEdits = body.pieceEdits;
    else {
      // the body rule (BE-7.1): `removed` is set and cleared, every other member stays
      const next: Record<string, Record<string, unknown>> = {};
      for (const [id, e] of Object.entries(saved.pieceEdits ?? {})) {
        const { removed: _r, ...rest } = e;
        next[id] = { ...rest };
      }
      for (const [id, e] of Object.entries(body.pieceEdits)) {
        if (isObj(e) && e.removed === true) next[id] = { ...(next[id] ?? {}), removed: true };
        else if (!next[id]) next[id] = {};
      }
      raw.pieceEdits = next;
    }
  }
  for (const k of MORE_KEYS) if (body[k] !== undefined && body[k] !== null) raw[k] = body[k];
  const pieces = new Map((m.furniture ?? []).map(p => [p.id, p]));
  const unknownIds = Object.keys(isObj(raw.pieceEdits) ? raw.pieceEdits : {}).filter(id => !pieces.has(id)).sort();
  const problems: string[] = [];
  const modelKinds = new Map((m.furnitureKinds ?? []).map(k => [k.key, k]));
  const floors = new Map(m.floors.map(f => [f.key, f]));
  const builtin = new Set(builtinKinds().map(k => k.key));
  const text = (s: unknown, max: number, what: string): string | null => {
    if (typeof s !== 'string') return null;
    const t = s.trim();
    if (!t) return null;
    if (t.length > max || CONTROL.test(t)) { problems.push(`${what}: 1 - ${max} characters, no control characters`); return null; }
    return t;
  };
  // kinds
  const addedKinds: AddedKind[] = [];
  const savedKinds = new Set((saved.addedKinds ?? []).map(k => k.key));
  for (const k of (Array.isArray(raw.addedKinds) ? raw.addedKinds : []) as AddedKind[]) {
    if (modelKinds.has(k.key) || !(/^custom-\d+$/.test(k.key) || builtin.has(k.key))) { problems.push(`addedKinds ${k.key}: not custom-<n> or a built-in kind the model does not use`); continue; }
    if (addedKinds.some(x => x.key === k.key)) { problems.push(`addedKinds ${k.key}: twice`); continue; }
    const custom = /^custom-(\d+)$/.exec(k.key);
    if (!reuse && custom && !savedKinds.has(k.key) && Number(custom[1]) <= (saved.lastAdded?.custom ?? 0)) { problems.push(`addedKinds ${k.key}: the number was handed out before`); continue; }
    if (!/^#[0-9a-f]{6}$/.test(k.colour) || k.colour === MAGENTA) { problems.push(`addedKinds ${k.key}: colour ${k.colour}`); continue; }
    const label = text(k.label, 40, `addedKinds ${k.key} label`);
    if (!label) { if (!k.label.trim()) problems.push(`addedKinds ${k.key}: no label`); continue; }
    if (k.height < 10 || k.height > 5000 || k.base < 0 || k.base > 5000) { problems.push(`addedKinds ${k.key}: height or base`); continue; }
    addedKinds.push({ key: k.key, label, colour: k.colour, height: k.height, base: k.base, onTop: k.onTop, support: k.support, blocks: k.blocks });
  }
  const known = new Set([...modelKinds.keys(), ...addedKinds.map(k => k.key)]);
  const kindEdits: Record<string, KindEdit> = {};
  for (const [key, e] of Object.entries(isObj(raw.kindEdits) ? raw.kindEdits : {})) {
    const mk = modelKinds.get(key);
    if (!mk || !isObj(e)) { problems.push(`kindEdits ${key}: not a kind of the model`); continue; }
    const x: KindEdit = {};
    const label = text(e.label, 40, `kindEdits ${key} label`);
    if (label && label !== mk.label) x.label = label;
    if (typeof e.colour === 'string') {
      if (!/^#[0-9a-f]{6}$/.test(e.colour) || e.colour === MAGENTA) problems.push(`kindEdits ${key}: colour ${e.colour}`);
      else if (e.colour !== mk.colour) x.colour = e.colour;
    }
    if (Object.keys(x).length) kindEdits[key] = x;
  }
  // piece edits
  const pieceEdits: PieceEditMap = {};
  for (const [id, e] of Object.entries(isObj(raw.pieceEdits) ? raw.pieceEdits : {}) as [string, Record<string, unknown>][]) {
    const p = pieces.get(id);
    if (!p || !isObj(e)) continue;
    const x: PieceEdit = {};
    if (e.removed === true) x.removed = true;
    if (typeof e.kind === 'string' && e.kind) {
      if (!known.has(e.kind)) problems.push(`pieceEdits ${id}: kind ${e.kind} is not a kind of the version`);
      else if (e.kind !== p.kind) x.kind = e.kind;
    }
    const name = text(e.name, 60, `pieceEdits ${id} name`);
    if (name) x.name = name;
    if (isObj(e.place)) {
      const q = e.place as unknown as PiecePlace;
      if (![q.x, q.y, q.rot, q.w, q.d].every(isNum)) problems.push(`pieceEdits ${id}: a number that is not finite`);
      else if (q.w < 0.01 || q.w > 30 || q.d < 0.01 || q.d > 30) problems.push(`pieceEdits ${id}: size 0.01 - 30 m`);
      else if (q.floor && !floors.has(q.floor)) problems.push(`pieceEdits ${id}: floor ${q.floor}`);
      else {
        const place = normalisePlace(q.x, q.y, q.rot, q.w, q.d);
        const floor = q.floor && q.floor !== p.floor ? q.floor : undefined;
        if (floor || !equalPlaces(place, modelPlaceOf(m, p))) x.place = floor ? { ...place, floor } : place;
      }
    }
    if (Object.keys(x).length) pieceEdits[id] = x;
  }
  const standing = new Map<string, string[]>();
  for (const p of m.furniture ?? []) if (p.on) standing.set(p.on, [...(standing.get(p.on) ?? []), p.id]);
  const todo = Object.keys(pieceEdits).filter(id => pieceEdits[id]!.removed);
  const closed = new Set(todo);
  while (todo.length) for (const c of standing.get(todo.pop()!) ?? []) if (!closed.has(c)) { closed.add(c); todo.push(c); }
  for (const id of closed) pieceEdits[id] = { ...(pieceEdits[id] ?? {}), removed: true };
  // added boxes and the counter
  const savedIds = new Set((saved.addedBoxes ?? []).map(b => b.id));
  const lastAdded: Record<string, number> = {};
  const up = (k: string, n: number) => { if (!(k in lastAdded) || n > lastAdded[k]!) lastAdded[k] = n; };
  for (const [k, n] of Object.entries(saved.lastAdded ?? {})) up(k, n);
  const sentLast = isObj(raw.lastAdded) ? raw.lastAdded : {};
  const addedBoxes: AddedBox[] = [];
  for (const b of (Array.isArray(raw.addedBoxes) ? raw.addedBoxes : []) as AddedBox[]) {
    const idm = /^(.+)-(\d+)$/.exec(b.id);
    if (pieces.has(b.id) || addedBoxes.some(x => x.id === b.id)) { problems.push(`addedBoxes ${b.id}: the id is taken`); continue; }
    if (!idm || Number(idm[2]) <= 900) { problems.push(`addedBoxes ${b.id}: not <floor>-<kind>-<n> with n above 900`); continue; }
    if (!reuse && !savedIds.has(b.id) && Number(idm[2]) <= (saved.lastAdded?.[idm[1]!] ?? 0)) { problems.push(`addedBoxes ${b.id}: the number was handed out before`); continue; }
    if (!floors.has(b.floor)) { problems.push(`addedBoxes ${b.id}: floor ${b.floor}`); continue; }
    if (!known.has(b.kind)) { problems.push(`addedBoxes ${b.id}: kind ${b.kind} is not a kind of the version`); continue; }
    if (![b.x, b.y, b.rot, b.w, b.d].every(isNum) || b.w < 0.01 || b.w > 30 || b.d < 0.01 || b.d > 30) { problems.push(`addedBoxes ${b.id}: place`); continue; }
    const x: AddedBox = { id: b.id, floor: b.floor, kind: b.kind, ...normalisePlace(b.x, b.y, b.rot, b.w, b.d), by: b.by };
    const name = text(b.name, 60, `addedBoxes ${b.id} name`);
    if (name) x.name = name;
    if (typeof b.family === 'string' && b.family) x.family = b.family;
    if (typeof b.copyOf === 'string' && b.copyOf) x.copyOf = b.copyOf;
    if (typeof b.maxKey === 'string' && b.maxKey) x.maxKey = b.maxKey;
    addedBoxes.push(x);
  }
  for (const [k, n] of Object.entries(sentLast)) if (Number.isInteger(n) && (n as number) >= 0) up(k, n as number);
  for (const b of addedBoxes) { const idm = /^(.+)-(\d+)$/.exec(b.id)!; up(idm[1]!, Number(idm[2])); }
  for (const k of addedKinds) { const c = /^custom-(\d+)$/.exec(k.key); if (c) up('custom', Number(c[1])); }
  const maxScenes = (isObj(raw.maxScenes) ? raw.maxScenes : {}) as Record<string, MaxScene>;
  if (Object.keys(maxScenes).length > 8) problems.push('maxScenes: more than 8 scenes');
  // step FV: the model choices (sent: checked against this record; left out: the saved ones as they are)
  const modelChoices = body.modelChoices !== undefined && body.modelChoices !== null
    ? checkChoices(body.modelChoices, new Set([...pieces.keys(), ...addedBoxes.map(b => b.id)]), known, problems)
    : saved.modelChoices;
  // the furniture list's order: floor in model order, kind in the kinds' order, id
  const fi = new Map(m.floors.map((f, i) => [f.key, i]));
  const ki = new Map([...modelKinds.keys(), ...addedKinds.map(k => k.key)].map((k, i) => [k, i]));
  const rank = (id: string): [number, number, string] => {
    const p = pieces.get(id)!;
    return [fi.get(p.floor) ?? 99, ki.get(pieceEdits[id]?.kind ?? p.kind) ?? 999, id];
  };
  const ordered: PieceEditMap = {};
  for (const id of Object.keys(pieceEdits).sort((a, b) => {
    const [fa, ka, ia] = rank(a), [fb, kb, ib] = rank(b);
    return fa - fb || ka - kb || (ia < ib ? -1 : ia > ib ? 1 : 0);
  })) ordered[id] = pieceEdits[id]!;
  const record: MockRecord = {};
  if (Object.keys(ordered).length) record.pieceEdits = ordered;
  if (Object.keys(kindEdits).length) record.kindEdits = kindEdits;
  if (addedKinds.length) record.addedKinds = addedKinds;
  if (addedBoxes.length) record.addedBoxes = addedBoxes;
  if (Object.keys(lastAdded).length) record.lastAdded = lastAdded;
  if (Object.keys(maxScenes).length) record.maxScenes = JSON.parse(JSON.stringify(maxScenes)) as Record<string, MaxScene>;
  if (modelChoices && Object.keys(modelChoices).length) record.modelChoices = JSON.parse(JSON.stringify(modelChoices)) as ModelChoices;
  return { record, problems, unknownIds };
}

const CHOICE_MAPS = ['pieces', 'families', 'kinds', 'flips'] as const;
/** The one family form (white space removed, lower case), as mock-api/library.ts's (the e2e program has no '@/' paths). */
const familyForm = (name: string): string => name.split(/\s+/).join('').toLowerCase();
const MODEL_KEY = /^m[0-9a-f]{12}$/;
const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A PUT's modelChoices checked as fv_choices.canonical_choices (problems pushed), in the canonical form; undefined: none. */
function checkChoices(sent: unknown, ids: ReadonlySet<string>, kinds: ReadonlySet<string>, problems: string[]): ModelChoices | undefined {
  const raw = isObj(sent) ? sent : {};
  const out: ModelChoices = {};
  for (const name of CHOICE_MAPS) {
    const entries = isObj(raw[name]) ? raw[name] : {};
    const kept: Record<string, unknown> = {};
    for (const key of Object.keys(entries).sort(byCodePoint)) {
      const value = entries[key];
      const where = `modelChoices.${name} (${key})`;
      let ok = true;
      if (name === 'families') {
        if (key.length < 1 || key.length > 200) { problems.push(`${where}: the key must be 1 - 200 characters`); ok = false; }
        else if (familyForm(key) !== key) { problems.push(`${where}: the key is not in the family form`); ok = false; }
      } else if (name === 'kinds') {
        if (!kinds.has(key)) { problems.push(`${where}: not a furniture kind of this version`); ok = false; }
      } else if (!ids.has(key)) { problems.push(`${where}: not a box of this version`); ok = false; }
      if (name === 'flips' ? value !== true : !(value === 'box' || (typeof value === 'string' && MODEL_KEY.test(value)))) {
        problems.push(`${where}: the value must be ${name === 'flips' ? 'true' : "a model key (m and 12 hex digits) or 'box'"}`);
        ok = false;
      }
      if (ok) kept[key] = value;
    }
    if (Object.keys(kept).length) (out as Record<string, unknown>)[name] = kept;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The kind keys whose heights a record allows: the model's kinds and the record's added kinds. */
export const kindKeys = (m: BuiltModel, r: MockRecord) => new Map([
  ...(m.furnitureKinds ?? []).map(k => [k.key, Math.floor(k.height + 0.5)] as const),
  ...(r.addedKinds ?? []).map(k => [k.key, k.height] as const),
]);

/**
 * Whether a record holds an edit beyond deleted boxes that changes the downloads (the mock's CSV and 3ds Max script then have
 * no golden): a kind's edit, an added kind or box, a piece's kind, name or place (lastAdded and maxScenes change no file).
 */
export function beyondDeletions(r: MockRecord): boolean {
  return (['kindEdits', 'addedKinds', 'addedBoxes'] as const).some(k => r[k] !== undefined)
    || Object.values(r.pieceEdits ?? {}).some(e => e.kind !== undefined || e.name !== undefined || e.place !== undefined);
}
