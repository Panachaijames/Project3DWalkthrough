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
//   * step FV (FV-4, FV-5, M2b; the API's fv_scene.canonical_looks and canonical_views): `looks` and `views` left out (or
//     null) keep the saved ones, a value replaces them ({} / [] clears); the request model's shape first (shapeProblem: Looks
//     and SavedView take no other member, a mode of the three, `straight` only true, `at` and `target` three numbers, the
//     types: FastAPI's 422), then the rules pydantic has not (checkLooks, checkViews: invalid_furniture_edits {problems,
//     count}, looks first, then views); stored as sent (names trimmed), no rounding.
//   * step FV (FV-3.4, FV-3.6, M3c; the API's fv_scene.canonical_finishes and canonical_light): `finishes` and `light` left out keep
//     the saved member, an object replaces it, an explicit `null` REMOVES it (finishes cannot be {}: `on` is required); the request
//     model's shape first (finishesShape, lightShape: FastAPI's 422), then the rules pydantic has not (checkFinishes, checkLight:
//     invalid_furniture_edits {problems, count}: the finish keys must be in the library NOW, the floors of the version, at most 500
//     rooms / 1,000 faces, the light's ranges), after looks and views; stored as sent. A version without furniture takes a PUT whose
//     scene members are finishes or light (an object or an explicit null) too.
//   * step FV (FV-3.4, FV-3.7, M6b; the API's fv_lights): `lightKindEdits` left out keeps the saved map, an object replaces it, an
//     explicit `null` REMOVES it ({} too); the request model's shape first (lightKindEditsShape: an object of kind -> edit, an entry
//     takes label, colour, z and model only), then the rules (checkLightKindEdits: invalid_furniture_edits {problems, count}, after
//     the light): a key must be a `lightKinds` key of the version's model (a version without fittings refuses any entry), `label` 1 - 40
//     characters trimmed with no control character, `colour` lower-case '#rrggbb' never the selection colour, `z` 0 - 5000 mm, `model`
//     'm' + 12 lower-case hex; a null member is a member left out, an entry with no member is dropped; stored as sent (label trimmed).
import type {
  AddedBox, AddedKind, BuiltModel, FaceFinish, Finishes, FurnitureEdits, KindEdit, LightKindEdit, LightSetting, Looks, MaxScene, ModelChoices,
  PieceEdit, PieceEditMap, PiecePlace, RoomFinish, SavedView,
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
  if (body.looks != null) {
    if (!isObj(body.looks)) return { loc: ['body', 'looks'], msg: 'Input should be a valid dictionary or instance of Looks', type: 'model_type' };
    for (const [g, c] of Object.entries(body.looks)) {
      if (!(LOOK_GROUPS as readonly string[]).includes(g)) return { loc: ['body', 'looks', g], msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
      if (c !== null && typeof c !== 'string') return { loc: ['body', 'looks', g], msg: 'Input should be a valid string', type: 'string_type' };
    }
  }
  if (body.views != null && !Array.isArray(body.views)) return { loc: ['body', 'views'], msg: 'Input should be a valid list', type: 'list_type' };
  for (const [i, v] of (Array.isArray(body.views) ? body.views : []).entries()) {
    const at = (...loc: (string | number)[]) => ['body', 'views', i, ...loc];
    if (!isObj(v)) return { loc: at(), msg: 'Input should be a valid dictionary or instance of SavedView', type: 'model_type' };
    const extra = Object.keys(v).find(k => !(VIEW_MEMBERS as readonly string[]).includes(k));
    if (extra) return { loc: at(extra), msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
    for (const k of ['id', 'name', 'floor', 'floors'] as const) {
      if (v[k] === undefined) return { loc: at(k), msg: 'Field required', type: 'missing' };
      if (typeof v[k] !== 'string') return { loc: at(k), msg: 'Input should be a valid string', type: 'string_type' };
    }
    if (v.mode === undefined) return { loc: at('mode'), msg: 'Field required', type: 'missing' };
    if (!['orbit', 'walk', 'ghost'].includes(v.mode as string)) return { loc: at('mode'), msg: "Input should be 'orbit', 'walk' or 'ghost'", type: 'literal_error' };
    for (const k of ['at', 'target'] as const) {
      const p = v[k];
      if (p === undefined || p === null) { if (k === 'at') return { loc: at(k), msg: 'Field required', type: 'missing' }; continue; }
      if (!Array.isArray(p)) return { loc: at(k), msg: 'Input should be a valid tuple', type: 'tuple_type' };
      if (p.length !== 3) return { loc: at(k), msg: `Tuple should have at most 3 items after validation, not ${p.length}`, type: p.length < 3 ? 'missing' : 'too_long' };
      const bad = p.findIndex(x => typeof x !== 'number');
      if (bad >= 0) return { loc: at(k, bad), msg: 'Input should be a valid number', type: 'float_type' };
    }
    for (const k of ['yaw', 'pitch', 'lens', 'eye'] as const) {
      if (v[k] === undefined || v[k] === null) { if (k !== 'eye') return { loc: at(k), msg: 'Field required', type: 'missing' }; continue; }
      if (typeof v[k] !== 'number') return { loc: at(k), msg: 'Input should be a valid number', type: 'float_type' };
    }
    if (v.straight !== undefined && v.straight !== null && v.straight !== true) return { loc: at('straight'), msg: 'Input should be True', type: 'literal_error' };
  }
  const f = finishesShape(body.finishes);
  if (f) return f;
  const l = lightShape(body.light);
  if (l) return l;
  const k = lightKindEditsShape(body.lightKindEdits);
  if (k) return k;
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

type Shape = { loc: (string | number)[]; msg: string; type: string };
const NUMBER = 'Input should be a valid number';
const pairOf = (v: unknown, loc: (string | number)[]): Shape | null => {
  if (!Array.isArray(v)) return { loc, msg: 'Input should be a valid tuple', type: 'tuple_type' };
  if (v.length !== 2) return { loc, msg: `Tuple should have at most 2 items after validation, not ${v.length}`, type: v.length < 2 ? 'missing' : 'too_long' };
  const bad = v.findIndex(x => typeof x !== 'number');
  return bad >= 0 ? { loc: [...loc, bad], msg: NUMBER, type: 'float_type' } : null;
};

/** The request model's own 422 for `finishes` (Finishes, RoomFinish, FaceFinish: no other member, the types, `on` exactly true). */
export function finishesShape(v: unknown): Shape | null {
  if (v === undefined || v === null) return null;
  const at = (...loc: (string | number)[]) => ['body', 'finishes', ...loc];
  if (!isObj(v)) return { loc: at(), msg: 'Input should be a valid dictionary or instance of Finishes', type: 'model_type' };
  const extra = Object.keys(v).find(k => !['on', 'rooms', 'faces'].includes(k));
  if (extra) return { loc: at(extra), msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
  if (v.on === undefined) return { loc: at('on'), msg: 'Field required', type: 'missing' };
  if (v.on !== true) return { loc: at('on'), msg: 'Input should be True', type: 'literal_error' };
  for (const [list, members, required] of [
    ['rooms', ['floor', 'at', 'floorFinish', 'wallFinish', 'ceilingFinish'], ['floor', 'at']],
    ['faces', ['floor', 'at', 'n', 'finish'], ['floor', 'at', 'n', 'finish']],
  ] as const) {
    const entries = v[list];
    if (entries === undefined || entries === null) continue;
    if (!Array.isArray(entries)) return { loc: at(list), msg: 'Input should be a valid list', type: 'list_type' };
    for (const [i, e] of entries.entries()) {
      if (!isObj(e)) return { loc: at(list, i), msg: 'Input should be a valid dictionary', type: 'model_type' };
      const x = Object.keys(e).find(k => !(members as readonly string[]).includes(k));
      if (x) return { loc: at(list, i, x), msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
      for (const k of required) if (e[k] === undefined) return { loc: at(list, i, k), msg: 'Field required', type: 'missing' };
      if (typeof e.floor !== 'string') return { loc: at(list, i, 'floor'), msg: 'Input should be a valid string', type: 'string_type' };
      for (const k of ['at', 'n'] as const) {
        if (!(k in e)) continue;
        const bad = pairOf(e[k], at(list, i, k));
        if (bad) return bad;
      }
      for (const k of ['floorFinish', 'wallFinish', 'ceilingFinish', 'finish'] as const) {
        if (k in e && e[k] !== null && typeof e[k] !== 'string') return { loc: at(list, i, k), msg: 'Input should be a valid string', type: 'string_type' };
      }
    }
  }
  return null;
}

/** The request model's own 422 for `light`: the mode, the numbers, `shadows` only true (or null). */
export function lightShape(v: unknown): Shape | null {
  if (v === undefined || v === null) return null;
  const at = (...loc: (string | number)[]) => ['body', 'light', ...loc];
  if (!isObj(v)) return { loc: at(), msg: 'Input should be a valid dictionary or instance of LightSetting', type: 'model_type' };
  const extra = Object.keys(v).find(k => !['mode', 'north', 'hour', 'shadows'].includes(k));
  if (extra) return { loc: at(extra), msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
  for (const k of ['mode', 'north', 'hour'] as const) if (v[k] === undefined) return { loc: at(k), msg: 'Field required', type: 'missing' };
  if (v.mode !== 'day' && v.mode !== 'night') return { loc: at('mode'), msg: "Input should be 'day' or 'night'", type: 'literal_error' };
  for (const k of ['north', 'hour'] as const) if (typeof v[k] !== 'number') return { loc: at(k), msg: NUMBER, type: 'float_type' };
  if (v.shadows !== undefined && v.shadows !== null && v.shadows !== true) return { loc: at('shadows'), msg: 'Input should be True', type: 'literal_error' };
  return null;
}

/** The request model's own 422 for `lightKindEdits`: an object of kind key -> LightKindEdit (label, colour, model: text or null; z: number or null; no other member). */
export function lightKindEditsShape(v: unknown): Shape | null {
  if (v === undefined || v === null) return null;
  const at = (...loc: (string | number)[]) => ['body', 'lightKindEdits', ...loc];
  if (!isObj(v)) return { loc: at(), msg: 'Input should be a valid dictionary', type: 'dict_type' };
  for (const [key, e] of Object.entries(v)) {
    if (!isObj(e)) return { loc: at(key), msg: 'Input should be a valid dictionary or instance of LightKindEdit', type: 'model_type' };
    const extra = Object.keys(e).find(k => !['label', 'colour', 'z', 'model'].includes(k));
    if (extra) return { loc: at(key, extra), msg: 'Extra inputs are not permitted', type: 'extra_forbidden' };
    for (const k of ['label', 'colour', 'model'] as const) {
      if (e[k] !== undefined && e[k] !== null && typeof e[k] !== 'string') return { loc: at(key, k), msg: 'Input should be a valid string', type: 'string_type' };
    }
    if (e.z !== undefined && e.z !== null && typeof e.z !== 'number') return { loc: at(key, 'z'), msg: NUMBER, type: 'float_type' };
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

// ------------------------------------------------------------------------------------- step FV: looks and views (M2b)
/** The scene members of a saved record (each absent when empty or off): what the mock keeps beside the furniture record. */
export interface MockScene { looks?: Looks; views?: SavedView[]; finishes?: Finishes; light?: LightSetting; lightKindEdits?: Record<string, LightKindEdit> }

export const LOOK_GROUPS = ['walls', 'glass', 'columns', 'lintels', 'slabs', 'railings', 'stairs'] as const;
const VIEW_MEMBERS = ['id', 'name', 'mode', 'floor', 'floors', 'at', 'yaw', 'pitch', 'target', 'lens', 'eye', 'straight'] as const;
const VIEW_ID = /^v[1-9][0-9]{0,8}$/;
const MAX_VIEWS = 50;
const XY_MAX = 10_000_000, Z_MAX = 1000;
const shownId = (v: unknown): string => {
  const t = (typeof v === 'string' ? v : JSON.stringify(v) ?? String(v)).replace(new RegExp(CONTROL.source, 'g'), '?');
  return t.length <= 20 ? t : `${t.slice(0, 20)}...`;
};
const inRange = (v: unknown, low: number, high: number, highOpen = false): v is number =>
  isNum(v) && v >= low && (highOpen ? v < high : v <= high);
const pointOk = (v: unknown): v is [number, number, number] =>
  Array.isArray(v) && v.length === 3 && inRange(v[0], -XY_MAX, XY_MAX) && inRange(v[1], -XY_MAX, XY_MAX) && inRange(v[2], -Z_MAX, Z_MAX);

/** A PUT's looks checked as fv_scene.canonical_looks: the seven groups only, each '#rrggbb' lower case, never the selection colour. */
export function checkLooks(sent: unknown): { looks: Looks; problems: string[] } {
  const problems: string[] = [];
  const looks: Looks = {};
  if (!isObj(sent)) return { looks, problems };
  for (const name of Object.keys(sent).filter(k => !(LOOK_GROUPS as readonly string[]).includes(k)).sort()) {
    problems.push(`looks (${shownId(name)}): not a group of structure (${LOOK_GROUPS.join(', ')})`);
  }
  for (const group of LOOK_GROUPS) {
    const c = sent[group];
    if (c === undefined || c === null) continue;
    if (typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c) && c !== MAGENTA) looks[group] = c;
    else problems.push(`looks.${group}: not a colour #rrggbb in lower case (or the selection colour ${MAGENTA})`);
  }
  return { looks, problems };
}

/** A PUT's views checked as fv_scene.canonical_views against the model's floors; stored as sent, the members in order, names trimmed. */
export function checkViews(m: BuiltModel, sent: unknown): { views: SavedView[]; problems: string[] } {
  const problems: string[] = [];
  const views: SavedView[] = [];
  if (!Array.isArray(sent)) return { views, problems };
  const floors = new Set(m.floors.map(f => f.key));
  if (sent.length > MAX_VIEWS) problems.push(`views: more than ${MAX_VIEWS} views (${sent.length})`);
  const firstAt = new Map<string, number>();
  sent.forEach((entry: unknown, i) => {
    const id = isObj(entry) ? entry.id : undefined;
    const where = typeof id === 'string' ? `views[${i}] (${shownId(id)})` : `views[${i}]`;
    if (!isObj(entry)) { problems.push(`${where}: not an object`); return; }
    const mine: string[] = [];
    const fault = (member: string, why: string) => mine.push(`${where}.${member}: ${why}`);
    for (const key of Object.keys(entry).filter(k => !(VIEW_MEMBERS as readonly string[]).includes(k)).sort()) mine.push(`${where} (${shownId(key)}): not a member of a view`);
    const out: Record<string, unknown> = {};
    if (typeof entry.id === 'string' && VIEW_ID.test(entry.id)) out.id = entry.id; else fault('id', "not 'v' and a whole number (v1, v2, ...)");
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (name && name.length <= 60 && !CONTROL.test(name)) out.name = name; else fault('name', 'not a text of 1 - 60 characters without a control character');
    if (typeof entry.mode === 'string' && ['orbit', 'walk', 'ghost'].includes(entry.mode)) out.mode = entry.mode; else fault('mode', 'not one of orbit, walk, ghost');
    if (typeof entry.floor === 'string' && floors.has(entry.floor)) out.floor = entry.floor; else fault('floor', 'not a floor of this version');
    if (typeof entry.floors === 'string' && (entry.floors === 'all' || floors.has(entry.floors))) out.floors = entry.floors; else fault('floors', "not 'all' or a floor of this version");
    for (const member of ['at', 'target'] as const) {
      const v = entry[member];
      if (v === undefined || v === null) { if (member === 'at') fault('at', `not three finite numbers (x and y within ${XY_MAX.toLocaleString('en-US')}, z within ${Z_MAX.toLocaleString('en-US')})`); continue; }
      if (pointOk(v)) out[member] = [...v]; else fault(member, `not three finite numbers (x and y within ${XY_MAX.toLocaleString('en-US')}, z within ${Z_MAX.toLocaleString('en-US')})`);
    }
    const number = (member: 'yaw' | 'pitch' | 'lens' | 'eye', low: number, high: number, open: boolean, why: string) => {
      const v = entry[member];
      if (v === undefined || v === null) { if (member !== 'eye') fault(member, why); return; }
      if (inRange(v, low, high, open)) out[member] = v; else fault(member, why);
    };
    number('yaw', 0, 360, true, 'not a number from 0 up to 360 degrees');
    number('pitch', -90, 90, false, 'not a number from -90 to 90 degrees');
    number('lens', 12, 85, false, 'not a number from 12 to 85 mm');
    number('eye', 0.8, 2.2, false, 'not a number from 0.8 to 2.2 m');
    if (entry.straight !== undefined && entry.straight !== null) { if (entry.straight === true) out.straight = true; else fault('straight', 'the value must be true (or left out)'); }
    problems.push(...mine);
    if (mine.length) return;
    if (firstAt.has(out.id as string)) { problems.push(`${where}.id: not unique (views[${firstAt.get(out.id as string)}] has it)`); return; }
    firstAt.set(out.id as string, i);
    views.push(Object.fromEntries(VIEW_MEMBERS.filter(k => k in out).map(k => [k, out[k]])) as unknown as SavedView);
  });
  return { views, problems };
}

const ENTRY_MAX = 10_000_000;
const finishKeyProblem = (where: string, key: unknown, keys: ReadonlySet<string>): string | null =>
  typeof key === 'string' && keys.has(key) ? null : `${where}: not a finish of the library`;

/**
 * A PUT's finishes checked as fv_scene.canonical_finishes: `on` exactly true, at most 500 rooms and 1,000 faces, a room entry's floor
 * a floor of the version, `at` two finite numbers within 10,000,000, at least one finish, every finish a key of the library NOW
 * (`materialKeys`), a face entry's `n` of length 0.9 - 1.1; stored as sent, the members in the contract's order, `rooms` / `faces`
 * left out when empty.
 */
export function checkFinishes(m: BuiltModel, sent: unknown, materialKeys: ReadonlySet<string>): { finishes: Finishes | null; problems: string[] } {
  const problems: string[] = [];
  if (!isObj(sent)) return { finishes: null, problems };
  const floors = new Set(m.floors.map(f => f.key));
  if (sent.on !== true) problems.push('finishes.on: the value must be true');
  const rooms = Array.isArray(sent.rooms) ? sent.rooms as Record<string, unknown>[] : [];
  const faces = Array.isArray(sent.faces) ? sent.faces as Record<string, unknown>[] : [];
  if (rooms.length > 500) problems.push(`finishes.rooms: more than 500 rooms (${rooms.length.toLocaleString('en-US')})`);
  if (faces.length > 1000) problems.push(`finishes.faces: more than 1,000 faces (${faces.length.toLocaleString('en-US')})`);
  const point = (e: Record<string, unknown>, k: 'at' | 'n', where: string): [number, number] | null => {
    const v = e[k];
    if (Array.isArray(v) && v.length === 2 && v.every(isNum) && (k === 'n' || v.every(x => Math.abs(x) <= ENTRY_MAX))) return [v[0] as number, v[1] as number];
    problems.push(`${where}.${k}: not two finite numbers`);
    return null;
  };
  const outRooms: RoomFinish[] = [];
  rooms.slice(0, 500).forEach((e, i) => {
    const where = `finishes.rooms[${i}]`;
    const floor = typeof e.floor === 'string' && floors.has(e.floor) ? e.floor : null;
    if (floor === null) problems.push(`${where}.floor: not a floor of this version`);
    const at = point(e, 'at', where);
    const own: Partial<Record<'floorFinish' | 'wallFinish' | 'ceilingFinish', string>> = {};
    let named = 0, bad = 0;
    for (const k of ['floorFinish', 'wallFinish', 'ceilingFinish'] as const) {
      if (e[k] === undefined || e[k] === null) continue;
      named++;
      const why = finishKeyProblem(`${where}.${k}`, e[k], materialKeys);
      if (why) { problems.push(why); bad++; } else own[k] = e[k] as string;
    }
    if (!named) problems.push(`${where}: names no finish: leave the entry out`);
    if (floor !== null && at && !bad && named) outRooms.push({ floor, at, ...own });
  });
  const outFaces: FaceFinish[] = [];
  faces.slice(0, 1000).forEach((e, i) => {
    const where = `finishes.faces[${i}]`;
    const floor = typeof e.floor === 'string' && floors.has(e.floor) ? e.floor : null;
    if (floor === null) problems.push(`${where}.floor: not a floor of this version`);
    const at = point(e, 'at', where);
    let n = point(e, 'n', where);
    if (n && !(Math.hypot(n[0], n[1]) >= 0.9 && Math.hypot(n[0], n[1]) <= 1.1)) { problems.push(`${where}.n: not a normal of length 0.9 - 1.1`); n = null; }
    const why = finishKeyProblem(`${where}.finish`, e.finish, materialKeys);
    if (why) problems.push(why);
    if (floor !== null && at && n && !why) outFaces.push({ floor, at, n, finish: e.finish as string });
  });
  const finishes: Finishes = { on: true };
  if (outRooms.length) finishes.rooms = outRooms;
  if (outFaces.length) finishes.faces = outFaces;
  return { finishes: problems.length ? null : JSON.parse(JSON.stringify(finishes)) as Finishes, problems };
}

/** A PUT's light checked as fv_scene.canonical_light: the mode, 0 <= north < 360, 6 <= hour <= 18 in whole quarters, `shadows` only true. */
export function checkLight(sent: unknown): { light: LightSetting | null; problems: string[] } {
  const problems: string[] = [];
  if (!isObj(sent)) return { light: null, problems };
  if (sent.mode !== 'day' && sent.mode !== 'night') problems.push("light.mode: not 'day' or 'night'");
  if (!(isNum(sent.north) && sent.north >= 0 && sent.north < 360)) problems.push('light.north: not a number from 0 up to 360 degrees');
  if (!(isNum(sent.hour) && sent.hour >= 6 && sent.hour <= 18 && Number.isInteger(sent.hour * 4))) problems.push('light.hour: not a number from 6 to 18 in whole quarters of an hour');
  if (sent.shadows !== undefined && sent.shadows !== null && sent.shadows !== true) problems.push('light.shadows: the value must be true (or left out)');
  if (problems.length) return { light: null, problems };
  const light: LightSetting = { mode: sent.mode as 'day' | 'night', north: sent.north as number, hour: sent.hour as number };
  if (sent.shadows === true) light.shadows = true;
  return { light, problems };
}

const LIGHT_COLOUR = /^#[0-9a-f]{6}$/;
const LIGHT_MODEL = /^m[0-9a-f]{12}$/;

/**
 * A PUT's lightKindEdits checked as fv_lights.canonical_light_kind_edits (decision 5 of docs/contract-issues/FV5.md part 2): every key a
 * `lightKinds` key of the model (a model without fittings has none: any entry is refused), `label` 1 - 40 characters after trimming
 * with no control character, `colour` lower-case '#rrggbb' and not the selection colour, `z` 0 - 5000, `model` 'm' + 12 lower-case hex;
 * a null member is left out and an entry with no member is dropped. Members come out in the order label, colour, z, model.
 */
export function checkLightKindEdits(m: BuiltModel, sent: unknown): { edits: Record<string, LightKindEdit>; problems: string[] } {
  const problems: string[] = [];
  const edits: Record<string, LightKindEdit> = {};
  if (!isObj(sent)) return { edits, problems: ['lightKindEdits: not an object'] };
  const keys = new Set((m.lightKinds ?? []).map(k => k.key));
  for (const [key, raw] of Object.entries(sent)) {
    const at = `lightKindEdits.${shownId(key)}`;
    if (!keys.has(key)) { problems.push(`${at}: not a kind of light fitting of this version`); continue; }
    if (!isObj(raw)) { problems.push(`${at}: not an object`); continue; }
    const out: LightKindEdit = {};
    if (raw.label !== undefined && raw.label !== null) {
      const t = typeof raw.label === 'string' ? raw.label.trim() : '';
      if (t.length < 1 || t.length > 40 || CONTROL.test(t)) problems.push(`${at}.label: 1 - 40 characters, no control character`);
      else out.label = t;
    }
    if (raw.colour !== undefined && raw.colour !== null) {
      if (typeof raw.colour !== 'string' || !LIGHT_COLOUR.test(raw.colour) || raw.colour === MAGENTA) problems.push(`${at}.colour: not a lower-case #rrggbb (and not the selection colour)`);
      else out.colour = raw.colour;
    }
    if (raw.z !== undefined && raw.z !== null) {
      if (!inRange(raw.z, 0, 5000)) problems.push(`${at}.z: not a number from 0 up to 5000 mm`);
      else out.z = raw.z;
    }
    if (raw.model !== undefined && raw.model !== null) {
      if (typeof raw.model !== 'string' || !LIGHT_MODEL.test(raw.model)) problems.push(`${at}.model: not a library model key`);
      else out.model = raw.model;
    }
    if (Object.keys(out).length) edits[key] = out;
  }
  return { edits: problems.length ? {} : edits, problems };
}

/**
 * The finish keys a SAVED finishes member names (rooms' floor, wall and ceiling finishes, faces' finishes), as the API's
 * fv_scene.finish_keys_of: a PUT keeps them beside the library's keys, so a finish deleted from the library since does not block
 * the save of the version that holds it (FVR, R1-3: GAPS 4.4, 4.9). A NEW key the library does not have is still refused.
 */
export function finishKeysOf(finishes: Finishes | undefined): Set<string> {
  const keys = new Set<string>();
  for (const r of finishes?.rooms ?? []) for (const k of [r.floorFinish, r.wallFinish, r.ceilingFinish]) if (typeof k === 'string') keys.add(k);
  for (const f of finishes?.faces ?? []) if (typeof f.finish === 'string') keys.add(f.finish);
  return keys;
}

export interface SceneChecked {
  scene: MockScene; looksProblems: string[]; viewsProblems: string[]; finishesProblems: string[]; lightProblems: string[]; lightKindProblems: string[];
}

/**
 * The scene a PUT leaves: `looks` / `views` left out (or null) keep `saved`, a value replaces it ({} / []: none); `finishes` / `light`
 * (M3c) and `lightKindEdits` (M6b) left out keep it, an object replaces it, an explicit `null` removes it. Each problem list is the API's own (looks are raised
 * first, then views, finishes and light). `materialKeys`: the library's finish keys now (finishes' keys are checked against them).
 */
export function checkScene(m: BuiltModel, saved: MockScene, body: Record<string, unknown>, materialKeys: ReadonlySet<string> = new Set()): SceneChecked {
  const kept = finishKeysOf(saved.finishes);                        // FVR R1-3: a key the saved finishes name stays allowed (see finishKeysOf)
  const scene: MockScene = {
    ...(saved.looks ? { looks: saved.looks } : {}), ...(saved.views ? { views: saved.views } : {}),
    ...(saved.finishes ? { finishes: saved.finishes } : {}), ...(saved.light ? { light: saved.light } : {}),
    ...(saved.lightKindEdits ? { lightKindEdits: saved.lightKindEdits } : {}),
  };
  let looksProblems: string[] = [], viewsProblems: string[] = [], finishesProblems: string[] = [], lightProblems: string[] = [];
  let lightKindProblems: string[] = [];
  if (body.looks !== undefined && body.looks !== null) {
    const r = checkLooks(body.looks);
    looksProblems = r.problems;
    if (Object.keys(r.looks).length) scene.looks = r.looks; else delete scene.looks;
  }
  if (body.views !== undefined && body.views !== null) {
    const r = checkViews(m, body.views);
    viewsProblems = r.problems;
    if (r.views.length) scene.views = r.views; else delete scene.views;
  }
  if (body.finishes === null) delete scene.finishes;
  else if (body.finishes !== undefined) {
    const r = checkFinishes(m, body.finishes, kept.size ? new Set([...materialKeys, ...kept]) : materialKeys);
    finishesProblems = r.problems;
    if (r.finishes) scene.finishes = r.finishes;
  }
  if (body.light === null) delete scene.light;
  else if (body.light !== undefined) {
    const r = checkLight(body.light);
    lightProblems = r.problems;
    if (r.light) scene.light = r.light;
  }
  if (body.lightKindEdits === null) delete scene.lightKindEdits;
  else if (body.lightKindEdits !== undefined) {
    const r = checkLightKindEdits(m, body.lightKindEdits);
    lightKindProblems = r.problems;
    if (Object.keys(r.edits).length) scene.lightKindEdits = r.edits; else delete scene.lightKindEdits;
  }
  return { scene: JSON.parse(JSON.stringify(scene)) as MockScene, looksProblems, viewsProblems, finishesProblems, lightProblems, lightKindProblems };
}

/**
 * A body a version WITHOUT furniture takes (the API's scene_only_body, M2a's decision 1; M3b's for the two new members):
 * `heights` empty, every furniture member empty or left out, and `looks` or `views` sent ({} / [] count: they remove the member)
 * or `finishes`, `light` or (M6b) `lightKindEdits` sent (an object or an explicit null: null removes it), so it saves the scene only. A heights member
 * that is not an object is left to the shape check.
 */
export function sceneOnlyBody(body: unknown): boolean {
  if (!isObj(body)) return false;
  if ((body.looks === undefined || body.looks === null) && (body.views === undefined || body.views === null)
    && body.finishes === undefined && body.light === undefined && body.lightKindEdits === undefined) return false;
  const h = body.heights;
  if (isObj(h) && Object.keys(h).length) return false;
  const empty = (v: unknown) => v === undefined || v === null || (Array.isArray(v) ? v.length === 0 : isObj(v) && Object.keys(v).length === 0);
  if (![body.pieceEdits, body.kindEdits, body.addedKinds, body.addedBoxes, body.lastAdded, body.maxScenes].every(empty)) return false;
  const c = body.modelChoices;
  return c === undefined || c === null || (isObj(c) && Object.values(c).every(empty));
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
