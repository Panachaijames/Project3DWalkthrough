// The derived view of a version's furniture, model + record (docs/boxes/BE-DESIGN.md BE-3.7; step BE, 24 Nov 2026).
// Owner: the viewer step BE1. Pure: no DOM, no three.js, Node-testable.
//   effectiveFurniture   the kinds (the model's with kindEdits, then addedKinds) and the pieces (the model's with kind,
//                        name and place, followers moved with their support, then the added boxes), every support (`on`)
//                        by BE-3.7's rules and the closure with the placed exception. The TypeScript twin of the API's
//                        furniture_edits.effective: both are tested against
//                        packages/viewer/test/fixtures/furniture/effective.cases.json, whose header (rules R0 - R10) is the
//                        rule text; this file follows it step by step (the numbers' rounding included, so both languages
//                        give the same digits).
//   canonicalEdits       the live record: every member that passes its check, normalised, a place equal to the model's (or
//                        to where a follower follows to) dropped unless the piece would then go with a removed support
//                        (R6's kept places), the removed set closed, lastAdded never below a number in use; what the
//                        viewer holds and sends (BE-8.1's one canonical form). Step FV1 (FV-2.5): with `modelChoices`
//                        (canonicalChoices).
//   normalisePlace       R3; samePlace R4; nextAddedId / nextCustomKey: the counter of BE-3.6.
// Viewer-only leniency (odd model files, DESIGN.md 5.6; the API validates its models, so it never meets them): a piece of a
// kind or on a floor the model does not list is left out, and a model `on` naming no piece of the model counts as no
// support (the piece stays as drawn: BX's "stands on its kind's base").
// Drawing text, labels and names are untrusted: nothing here touches the DOM.
import type {
  AddedBox, AddedKind, BuiltModel, EffectiveFurniture, EffectiveFurnitureFn, EffectiveKind, EffectivePiece, FurnitureEdits,
  FurniturePiece, FurnitureRecord, KindEdit, ModelChoices, PieceEdit, PiecePlace,
} from '../contracts';
import { BOX, familyForm } from '../models/resolve';
import { BUILTIN_KINDS } from './builtin';

/** The selection's colour: never a kind's (BE-3.3). */
export const MAGENTA = '#ff2bd6';
/** An onTop piece stands on a support whose box holds its centre or lies within this (m) of it (furniture_kit OVERHANG). */
export const OVERHANG = 0.10;
/** The record's limits (BE-3.4, 3.5, 7.1). */
export const MAX_ADDED_KINDS = 40, MAX_ADDED_BOXES = 2000, MAX_LABEL = 40, MAX_NAME = 60;
/** An added box's number is above this (BE-2.5): the generator's own numbers stay below it. */
export const ADDED_FROM = 900;
/** Sides of a place (m), R3. */
export const MIN_SIDE = 0.01, MAX_SIDE = 30;

const D2R = Math.PI / 180;                                           // as Python's math.radians: x * (pi / 180)
const HEX = /^#[0-9a-f]{6}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const CUSTOM = /^custom-[1-9][0-9]{0,5}$/;
const APPROACH_SENTENCE = /(?:^|; )in the approach of [^;]*$/;
const BUILTIN_KEYS = new Set(BUILTIN_KINDS.map(k => k.key));
/** Python's str.isspace() characters: what str.strip() takes off both ends (R0 trims as Python does). */
const PY_SPACE = new Set([...'\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085                 　']);

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
/** A finite number (not a boolean, not a text). */
export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** A whole number in [lo, hi] (R1's heights and bases). */
const wholeIn = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

/** Python's str.strip(). */
export function pyStrip(s: string): string {
  const cps = [...s];
  let a = 0, b = cps.length;
  while (a < b && PY_SPACE.has(cps[a]!)) a++;
  while (b > a && PY_SPACE.has(cps[b - 1]!)) b--;
  return cps.slice(a, b).join('');
}

/** R0: a trimmed text of 1 - `most` characters (code points) without control characters, else null. */
export function goodText(v: unknown, most: number): string | null {
  if (typeof v !== 'string') return null;
  const t = pyStrip(v), n = [...t].length;
  return n >= 1 && n <= most && !CONTROL.test(t) ? t : null;
}

/** '#rrggbb' in lower case, not the selection's magenta (R1). */
export const goodColour = (v: unknown): v is string => typeof v === 'string' && HEX.test(v) && v !== MAGENTA;

/** Rounded to the mm, half up: floor(v * 1000 + 0.5) / 1000 (R3; + 0 drops a -0). */
export const roundMm = (v: number): number => Math.floor(v * 1000 + 0.5) / 1000 + 0;
/** Rounded to 0.01 degree, half up (R3). */
export const roundDeg = (v: number): number => Math.floor(v * 100 + 0.5) / 100 + 0;
/** Python's float %: the result takes the divisor's sign. */
const pyMod = (a: number, n: number): number => { const r = a % n; return r !== 0 && (r < 0) !== (n < 0) ? r + n : r + 0; };

/** R3's turn: rot taken modulo 360 into [0, 360), rounded to 0.01; a result of 360 is 0. A place keeps its real turn (no fold). */
export function turnOf(rot: number): number {
  const r = roundDeg(pyMod(rot, 360));
  return r >= 360 ? 0 : r;
}

/** The writers' fold (R10; the furniture list and the 3ds Max script): a box looks the same turned by 180 (by 90 when square). */
export const foldOf = (w: number, d: number): 90 | 180 => (Math.round(w * 1000) === Math.round(d * 1000) ? 90 : 180);
/** A turn folded into [0, turn) for the lists and scripts that write a box out, rounded to 0.01; a result equal to the fold's end is 0. */
export function foldRot(w: number, d: number, rot: number): number {
  const turn = foldOf(w, d), r = roundDeg(pyMod(rot, turn));
  return r >= turn ? 0 : r;
}

/** A place without its floor: what normalisePlace gives. */
export interface FlatPlace { x: number; y: number; rot: number; w: number; d: number }

/**
 * normalisePlace (R3), drawing frame: x, y, w, d to the mm; when d > w they swap and rot gains 90; rot modulo 360 and to 0.01 (no fold).
 * null when a number is not finite or a side is out of 0.01 - 30 m.
 */
export function normalisePlace(x: unknown, y: unknown, rot: unknown, w: unknown, d: unknown): FlatPlace | null {
  if (!finite(x) || !finite(y) || !finite(rot) || !finite(w) || !finite(d)) return null;
  let W = roundMm(w), D = roundMm(d), r = rot;
  if (D > W) { [W, D] = [D, W]; r = rot + 90; }
  if (!(MIN_SIDE <= D && W <= MAX_SIDE)) return null;
  return { x: roundMm(x), y: roundMm(y), rot: turnOf(r), w: W, d: D };
}

/** A place with its floor (always given), drawing frame. */
export interface FloorPlace extends FlatPlace { floor: string }

/** R4: the same floor, x, y, w, d within 1 mm, rot within 0.01 degree modulo 360 (a place turned by 180 is a different place). */
export function samePlace(a: FloorPlace, b: FloorPlace): boolean {
  if (a.floor !== b.floor) return false;
  for (const k of ['x', 'y', 'w', 'd'] as const) if (Math.abs(a[k] - b[k]) > 0.001 + 1e-9) return false;
  const t = pyMod(Math.abs(a.rot - b.rot), 360);
  return Math.min(t, 360 - t) <= 0.01 + 1e-9;
}

/** How far the centre of p is from the oriented box s (0 inside it): furniture_kit._gap. */
function gap(p: { x: number; y: number }, s: { x: number; y: number; rot: number; w: number; d: number }): number {
  const a = s.rot * D2R, dx = p.x - s.x, dy = p.y - s.y;
  const along = Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) - s.w / 2, across = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) - s.d / 2;
  return Math.hypot(Math.max(along, 0), Math.max(across, 0));
}

/** Python's string order (code points), so a non-BMP character sorts as it does in the API. */
export function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  const A = [...a], B = [...b];
  for (let i = 0; i < Math.min(A.length, B.length); i++) {
    const x = A[i]!.codePointAt(0)!, y = B[i]!.codePointAt(0)!;
    if (x !== y) return x < y ? -1 : 1;
  }
  return A.length < B.length ? -1 : A.length > B.length ? 1 : 0;
}

/** The note without furniture_kit's approach sentence ('in the approach of ...' at its end, after '; ' or alone). */
export const stripApproach = (note: string): string => (note || '').replace(APPROACH_SENTENCE, '');

// ------------------------------------------------------------------------------------------------------------------
// The derived view
// ------------------------------------------------------------------------------------------------------------------

/** One piece while the view is worked out (the output piece `q` and what the rules read). */
interface Work {
  q: EffectivePiece;
  /** The model piece, or null for an added box. */
  m: FurniturePiece | null;
  /** The model place (drawing frame, x and y to the mm; rot, w, d as drawn), drawn pieces only. */
  mplace: FloorPlace | null;
  /** Its own place (drawing frame, normalised), or null. */
  place: FloorPlace | null;
  /** Its own place when R2 / R6 dropped it as equal to where it stands without it (R6's kept places may take it back). */
  dropped?: FloorPlace;
  rule: 1 | '2a' | '2b' | '2c' | 3;
  /** The added box's row (as read), for canonicalEdits. */
  row?: AddedBox;
  /** The piece edit's accepted members, for canonicalEdits. */
  kindEdit?: string; nameEdit?: string; removed0: boolean;
}

/** The full working of the derived view: what canonicalEdits and the viewer read beyond the contract's two lists. */
export interface Derived extends EffectiveFurniture {
  /** id -> the piece's own place (drawing frame) after the dropping rules of R2 and R6, or absent. */
  places: Map<string, FloorPlace>;
  /** The model pieces taken (known kind and floor), by id. */
  drawn: Map<string, FurniturePiece>;
  /** The accepted added boxes, normalised, in list order. */
  added: AddedBox[];
  /** The accepted addedKinds rows, in list order. */
  addedKinds: AddedKind[];
  /** Accepted kind edits of model kinds (each member only when it passed its check). */
  kindEdits: Record<string, KindEdit>;
  /** id -> the accepted kind and name edits of a drawn piece. */
  pieceKinds: Map<string, string>; pieceNames: Map<string, string>;
}

/** The record's members, read leniently (R0): a member of the wrong type is nothing. */
function members(record: unknown) {
  const rec = isObj(record) ? record : {};
  return {
    heights: isObj(rec.heights) ? rec.heights : {},
    pieceEdits: isObj(rec.pieceEdits) ? rec.pieceEdits : {},
    kindEdits: isObj(rec.kindEdits) ? rec.kindEdits : {},
    addedKinds: Array.isArray(rec.addedKinds) ? rec.addedKinds as unknown[] : [],
    addedBoxes: Array.isArray(rec.addedBoxes) ? rec.addedBoxes as unknown[] : [],
    lastAdded: isObj(rec.lastAdded) ? rec.lastAdded : {},
    maxScenes: isObj(rec.maxScenes) ? rec.maxScenes : null,
  };
}

/** Works out the derived view with everything the viewer and canonicalEdits read (R0 - R9). */
export function derive(model: BuiltModel, record: FurnitureRecord | null | undefined | unknown): Derived {
  const rec = members(record);
  const [ox, oy] = model.offset ?? [0, 0];
  const floors = (model.floors ?? []).map(f => f.key), floorSet = new Set(floors);
  // ---- R1 kinds
  const kinds: EffectiveKind[] = [], kindEdits: Record<string, KindEdit> = {};
  const modelKinds = model.furnitureKinds ?? [];
  for (const k of modelKinds) {
    const row: EffectiveKind = { key: k.key, label: k.label, colour: k.colour, height: k.height, base: k.base, onTop: k.onTop,
      support: k.support, blocks: k.blocks, count: 0 };
    const e = rec.kindEdits[k.key];
    if (isObj(e)) {
      const ke: KindEdit = {};
      const label = goodText(e.label, MAX_LABEL);
      if (label !== null) { row.label = label; ke.label = label; }
      if (goodColour(e.colour)) { row.colour = e.colour; ke.colour = e.colour; }
      if (ke.label !== undefined || ke.colour !== undefined) kindEdits[k.key] = ke;
    }
    kinds.push(row);
  }
  const seen = new Set(modelKinds.map(k => k.key)), addedKinds: AddedKind[] = [];
  for (const a of rec.addedKinds.slice(0, MAX_ADDED_KINDS)) {
    if (!isObj(a)) continue;
    const key = a.key;
    if (typeof key !== 'string' || seen.has(key) || !(CUSTOM.test(key) || BUILTIN_KEYS.has(key))) continue;
    const label = goodText(a.label, MAX_LABEL), colour = a.colour;
    if (label === null || !goodColour(colour)) continue;
    if (!wholeIn(a.height, 10, 5000) || !wholeIn(a.base, 0, 5000)) continue;
    if (typeof a.onTop !== 'boolean' || typeof a.support !== 'boolean' || typeof a.blocks !== 'boolean') continue;
    seen.add(key);
    const row: AddedKind = { key, label, colour, height: a.height, base: a.base, onTop: a.onTop, support: a.support, blocks: a.blocks };
    addedKinds.push(row);
    kinds.push({ ...row, count: 0, added: true });
  }
  for (const k of kinds) {
    const v = rec.heights[k.key];
    if (wholeIn(v, 10, 5000)) k.height = v;
  }
  const by = new Map(kinds.map(k => [k.key, k]));
  const support = (w: Work) => by.get(w.q.kind)!.support, onTop = (w: Work) => by.get(w.q.kind)!.onTop;

  // ---- R2 the model's pieces with their edits (viewer leniency: a piece of an unknown kind or floor is left out)
  const out: Work[] = [], drawn = new Map<string, FurniturePiece>(), modelIds = new Set<string>();
  const pieceKinds = new Map<string, string>(), pieceNames = new Map<string, string>();
  for (const p of model.furniture ?? []) modelIds.add(p.id);
  for (const p of model.furniture ?? []) {
    if (!by.has(p.kind) || !floorSet.has(p.floor) || drawn.has(p.id)) continue;
    drawn.set(p.id, p);
    const q: EffectivePiece = {
      id: p.id, floor: p.floor, kind: p.kind, family: p.family, block: p.block, layer: p.layer, handle: p.handle, x: p.x, y: p.y,
      w: p.w, d: p.d, rot: p.rot, on: p.on ?? null, approach: Array.isArray(p.approach) ? p.approach.map(String) : [], n: p.n, note: p.note,
    };
    const w: Work = { q, m: p, mplace: { x: roundMm(p.x + ox), y: roundMm(p.y + oy), rot: p.rot, w: p.w, d: p.d, floor: p.floor }, place: null, rule: 1, removed0: false };
    const e = rec.pieceEdits[p.id];
    if (isObj(e)) {
      if (e.removed === true) w.removed0 = true;
      if (typeof e.kind === 'string' && by.has(e.kind) && e.kind !== p.kind) { q.kind = e.kind; w.kindEdit = e.kind; pieceKinds.set(p.id, e.kind); }
      const name = goodText(e.name, MAX_NAME);
      if (name !== null) { q.name = name; w.nameEdit = name; pieceNames.set(p.id, name); }
      const pl = e.place;
      if (isObj(pl)) {
        const fl = pl.floor === undefined || pl.floor === null ? p.floor : pl.floor;
        const n = normalisePlace(pl.x, pl.y, pl.rot, pl.w, pl.d);
        if (n && typeof fl === 'string' && floorSet.has(fl)) w.place = { ...n, floor: fl };
      }
    }
    out.push(w);
  }

  // ---- R5 the added boxes
  const ids = new Set(modelIds), added: AddedBox[] = [];
  for (const a of rec.addedBoxes.slice(0, MAX_ADDED_BOXES)) {
    if (!isObj(a)) continue;
    const id = a.id, fl = a.floor, kind = a.kind, who = a.by;
    if (typeof id !== 'string' || !id || CONTROL.test(id) || ids.has(id)) continue;
    if (!(typeof fl === 'string' && floorSet.has(fl) && typeof kind === 'string' && by.has(kind) && (who === 'app' || who === 'max'))) continue;
    const n = normalisePlace(a.x, a.y, a.rot, a.w, a.d);
    if (!n) continue;
    ids.add(id);
    const family = typeof a.family === 'string' ? a.family : '';
    const copyOf = typeof a.copyOf === 'string' && a.copyOf ? a.copyOf : null;
    const note = who === 'app' ? 'added by hand' : `added in 3ds Max${copyOf ? ` (copy of ${copyOf})` : ''}`;
    const q: EffectivePiece = { id, floor: fl, kind, family, block: '', layer: '', handle: '', x: 0, y: 0, w: n.w, d: n.d, rot: n.rot,
      on: null, approach: [], n: 0, note, added: who };
    const name = goodText(a.name, MAX_NAME);
    if (name !== null) q.name = name;
    if (copyOf) q.copyOf = copyOf;
    const row: AddedBox = { id, floor: fl, kind, ...n, by: who };
    if (name !== null) row.name = name;
    if (family) row.family = family;
    if (copyOf) row.copyOf = copyOf;
    if (typeof a.maxKey === 'string' && a.maxKey && !CONTROL.test(a.maxKey)) row.maxKey = a.maxKey;
    added.push(row);
    out.push({ q, m: null, mplace: null, place: { ...n, floor: fl }, rule: 3, row, removed0: false });
  }
  const pid = new Map(out.map(w => [w.q.id, w]));

  /** A drawing-frame place onto the piece (model frame). */
  const put = (w: Work, pl: FloorPlace) => {
    w.q.x = pl.x - ox; w.q.y = pl.y - oy; w.q.w = pl.w; w.q.d = pl.d; w.q.rot = pl.rot; w.q.floor = pl.floor;
  };
  /** Where a follower stands when its support S has a place: its model place carried by S's move (R6 2a). */
  const followPlace = (w: Work, s: Work): FloorPlace => {
    const m = w.mplace!, sm = s.mplace!, sp = s.place!;
    const dlt = sp.rot - sm.rot, a = dlt * D2R, rx = m.x - sm.x, ry = m.y - sm.y;
    const nx = sp.x + rx * Math.cos(a) - ry * Math.sin(a), ny = sp.y + rx * Math.sin(a) + ry * Math.cos(a);
    const n = normalisePlace(nx, ny, m.rot + dlt, m.w, m.d) ?? { x: nx, y: ny, rot: m.rot + dlt, w: m.w, d: m.d };
    return { ...n, floor: sp.floor };
  };
  /** R6 2a: a drawn onTop piece (not a support) whose model `on` names a piece of a support kind, its model kind onTop. */
  const candidate = (w: Work): Work | null => {
    if (!w.m || !onTop(w) || support(w)) return null;
    const s = w.m.on ? pid.get(w.m.on) : undefined;
    const mk = by.get(w.m.kind);
    return s && s.m && support(s) && mk?.onTop ? s : null;
  };
  // a place equal to the model's is no place; a follower's is compared with where it follows to (supports first); what
  // was dropped is kept aside for R6's kept places (below)
  const drop = (w: Work) => { w.dropped = w.place!; w.place = null; };
  for (const w of out) if (w.m && w.place && !candidate(w) && samePlace(w.place, w.mplace!)) drop(w);
  for (const w of out) {
    const s = candidate(w);
    if (s && w.place) {
      const target = s.place ? followPlace(w, s) : w.mplace!;
      if (samePlace(w.place, target)) drop(w);
    }
  }
  for (const w of out) if (w.place) put(w, w.place);

  /** furniture_kit.assign_supports at the piece's place, among the supports of its floor not in `exclude`. */
  const builderRule = (w: Work, exclude: ReadonlySet<string>): string | null => {
    let best: [number, number, string] | null = null;
    for (const s of out) {
      if (s === w || exclude.has(s.q.id) || !support(s) || s.q.floor !== w.q.floor) continue;
      const g = Math.floor(gap(w.q, s.q) * 1e6 + 0.5) / 1e6, key: [number, number, string] = [g, s.q.w * s.q.d, s.q.id];
      if (!best || key[0] < best[0] || (key[0] === best[0] && (key[1] < best[1] || (key[1] === best[1] && byCodePoint(key[2], best[2]) < 0)))) best = key;
    }
    return best && best[0] <= OVERHANG ? best[2] : null;
  };

  // ---- R6 pass 1: supports with every piece live; followers
  for (const w of out) {
    const q = w.q;
    q.on = null;
    if (!onTop(w) || support(w)) { w.rule = 1; continue; }
    if (w.m) {
      const s = candidate(w);
      if (s && !w.place) {
        q.on = s.q.id; w.rule = '2a';
        if (s.place) { put(w, followPlace(w, s)); q.follows = s.q.id; }
        continue;
      }
      if (!w.place) {
        const mon = w.m.on, mk = by.get(w.m.kind);
        // a model `on` naming no piece of the model (an odd file): no support, as drawn (viewer leniency)
        if (!mon || !mk?.onTop || !pid.has(mon)) w.rule = '2b';
        else { w.rule = '2c'; q.on = builderRule(w, new Set()); }
        continue;
      }
    }
    w.rule = 3;
    q.on = builderRule(w, new Set());
  }
  const removed0 = new Set(out.filter(w => w.removed0).map(w => w.q.id));
  // ---- R6 kept places (BE2's reading, BE-10.4 step 11: a computer kept in 3ds Max while its desk was deleted there; made
  // general by BE1, 25 Nov): a place dropped above is kept after all when the support the piece stands on without it (2a:
  // its drawn support, placed or not; 2c: the builder's rule at its drawn place) is a removed piece: without the place it
  // would go with that support (R7), which a place of its own says it does not. It then takes rule 3 at that place.
  for (const w of out) {
    if (!w.dropped || w.q.on === null || !removed0.has(w.q.on)) continue;
    w.place = w.dropped; delete w.q.follows; put(w, w.place);
    w.rule = 3; w.q.on = builderRule(w, new Set());
  }
  // ---- R7 the closure: a drawn piece without a place of its own goes with what it stands on
  const removed = new Set(removed0);
  for (const w of out) if (w.m && !w.place && w.q.on !== null && removed0.has(w.q.on)) removed.add(w.q.id);
  // pass 2: a live placed or added piece, or one whose support went, takes the builder's rule among the live supports
  for (const w of out) {
    if (removed.has(w.q.id)) continue;
    if (w.rule === 3 || (w.q.on !== null && removed.has(w.q.on))) w.q.on = onTop(w) && !support(w) ? builderRule(w, removed) : null;
  }
  // ---- R8 flags, approaches, notes
  const places = new Map<string, FloorPlace>();
  for (const w of out) {
    const q = w.q;
    if (removed.has(q.id)) q.removed = true;
    if (w.m && w.place) { q.placed = true; places.set(q.id, w.place); }
    if (!w.m) places.set(q.id, w.place!);
    if (q.placed || q.follows !== undefined || !w.m) {
      q.approach = [];
      if (w.m) q.note = stripApproach(q.note ?? '');
    }
  }
  // ---- R9 order; counts
  const fIndex = new Map(floors.map((f, i) => [f, i])), kIndex = new Map(kinds.map((k, i) => [k.key, i]));
  out.sort((a, b) => fIndex.get(a.q.floor)! - fIndex.get(b.q.floor)! || kIndex.get(a.q.kind)! - kIndex.get(b.q.kind)! || byCodePoint(a.q.id, b.q.id));
  for (const w of out) if (!removed.has(w.q.id)) by.get(w.q.kind)!.count++;
  return { kinds, pieces: out.map(w => w.q), places, drawn, added, addedKinds, kindEdits, pieceKinds, pieceNames };
}

/** BE-3.7's derived view (EffectiveFurnitureFn): the contract's two lists. */
export const effectiveFurniture: EffectiveFurnitureFn = (model, record) => {
  const { kinds, pieces } = derive(model, record);
  return { kinds, pieces };
};

/** BE-3.7's supports (R6, with R7's second pass): id -> the support each piece stands on, or null (removed pieces too). */
export function effectiveOn(model: BuiltModel, record: FurnitureRecord | null | undefined | unknown): Map<string, string | null> {
  return new Map(derive(model, record).pieces.map(p => [p.id, p.on]));
}

/**
 * BE-3.7's closure with the placed exception (R7): the pieces removed, closed. A drawn piece without a place of its own goes
 * with what it stands on; a placed or added piece on a removed support stays. (BX's closeRemoved, logic.ts, stays as the
 * rule of deletions alone and keeps its own case file.)
 */
export function closeRemovedPlaced(model: BuiltModel, record: FurnitureRecord | null | undefined | unknown): Set<string> {
  return new Set(derive(model, record).pieces.filter(p => p.removed).map(p => p.id));
}

// ------------------------------------------------------------------------------------------------------------------
// The live record (what the viewer holds and sends)
// ------------------------------------------------------------------------------------------------------------------

/** An id's prefix and number by its text: '<prefix>-<digits>' (kind and floor keys may hold hyphens: the last one splits). */
export function idNumber(id: string): { prefix: string; n: number } | null {
  const m = /^(.+)-([0-9]+)$/.exec(id);
  return m ? { prefix: m[1]!, n: Number(m[2]) } : null;
}

/**
 * The live record of `record` against the model (BE-3.2 - 3.6, BE-8.1): pieceEdits per model piece (removed for the
 * closed set; kind, name, place as accepted, a place equal to the model's or to where a follower follows to dropped unless
 * the piece would then go with a removed support (R6's kept places), its floor only when it differs; entries with nothing
 * left dropped), in the furniture list's order; kindEdits of model kinds;
 * addedKinds and addedBoxes as accepted (normalised); lastAdded the maximum of the one given and every number in use;
 * maxScenes passed through untouched. Each key absent when empty.
 */
export function canonicalEdits(model: BuiltModel, record: FurnitureEdits | null | undefined | unknown, view: Derived = derive(model, record)): FurnitureEdits {
  const out: FurnitureEdits = {};
  const pieceEdits: Record<string, PieceEdit> = {};
  for (const q of view.pieces) {
    const m = view.drawn.get(q.id);
    if (!m || q.added) continue;
    const e: PieceEdit = {};
    if (q.removed) e.removed = true;
    const kind = view.pieceKinds.get(q.id), name = view.pieceNames.get(q.id), place = view.places.get(q.id);
    if (kind !== undefined) e.kind = kind;
    if (name !== undefined) e.name = name;
    if (place) e.place = placeOf(place, m.floor);
    if (Object.keys(e).length) pieceEdits[q.id] = e;
  }
  if (Object.keys(pieceEdits).length) out.pieceEdits = pieceEdits;
  if (Object.keys(view.kindEdits).length) out.kindEdits = Object.fromEntries(Object.entries(view.kindEdits).map(([k, v]) => [k, { ...v }]));
  if (view.addedKinds.length) out.addedKinds = view.addedKinds.map(k => ({ ...k }));
  if (view.added.length) out.addedBoxes = view.added.map(b => ({ ...b }));
  const last = lastAddedOf(model, record, view);
  if (Object.keys(last).length) out.lastAdded = last;
  const scenes = members(record).maxScenes;
  if (scenes && Object.keys(scenes).length) out.maxScenes = JSON.parse(JSON.stringify(scenes)) as FurnitureEdits['maxScenes'];
  const choices = canonicalChoices(record, view);
  if (choices) out.modelChoices = choices;
  return out;
}

/** A library model's key ('m' + 12 hex). */
export const MODEL_KEY = /^m[0-9a-f]{12}$/;
/** A model choice's value: a library model's key or 'box'. */
export const goodChoice = (v: unknown): v is string => v === BOX || (typeof v === 'string' && MODEL_KEY.test(v));

/**
 * Step FV1 (FV-2.5): the record's modelChoices as the viewer keeps and sends them. `pieces` and `flips` of this version's
 * boxes (drawn or added; a deleted box's choice is kept, so a restore brings its model back); `families` keyed by the family
 * form (another spelling is taken in its form, the first of one form kept); `kinds` of the kinds there are now; every value
 * a model key or 'box' (a flip: true). Keys in code-point order; each map absent when empty, undefined when all are.
 */
export function canonicalChoices(record: unknown, view: Derived): ModelChoices | undefined {
  const raw = isObj(record) && isObj(record.modelChoices) ? record.modelChoices : null;
  if (!raw) return undefined;
  const ids = new Set(view.pieces.map(p => p.id)), kinds = new Set(view.kinds.map(k => k.key));
  const map = (m: unknown, keyOf: (k: string) => string | null, good: (v: unknown) => boolean): Record<string, any> | undefined => {
    if (!isObj(m)) return undefined;
    const kept = new Map<string, unknown>();
    for (const [k, v] of Object.entries(m)) {
      const key = keyOf(k);
      if (key !== null && good(v) && !kept.has(key)) kept.set(key, v);
    }
    if (!kept.size) return undefined;
    return Object.fromEntries([...kept.keys()].sort(byCodePoint).map(k => [k, kept.get(k)]));
  };
  const out: ModelChoices = {};
  const pieces = map(raw.pieces, k => (ids.has(k) ? k : null), goodChoice);
  const families = map(raw.families, k => familyForm(k) || null, goodChoice);
  const kindMap = map(raw.kinds, k => (kinds.has(k) ? k : null), goodChoice);
  const flips = map(raw.flips, k => (ids.has(k) ? k : null), v => v === true);
  if (pieces) out.pieces = pieces;
  if (families) out.families = families;
  if (kindMap) out.kinds = kindMap;
  if (flips) out.flips = flips;
  return Object.keys(out).length ? out : undefined;
}

/** A drawing-frame place as the record keeps it: `floor` only when it differs from the piece's own floor. */
export function placeOf(p: FloorPlace, ownFloor: string): PiecePlace {
  const out: PiecePlace = { x: p.x, y: p.y, rot: p.rot, w: p.w, d: p.d };
  if (p.floor !== ownFloor) out.floor = p.floor;
  return out;
}

/** lastAdded: the given counters (whole numbers from 1) raised to every added id's and custom key's number (BE-3.6). */
function lastAddedOf(model: BuiltModel, record: unknown, view: Derived): Record<string, number> {
  const last: Record<string, number> = {};
  const given = members(record).lastAdded;
  for (const [k, v] of Object.entries(given)) if (k && typeof v === 'number' && Number.isInteger(v) && v >= 1) last[k] = v;
  const raise = (k: string, n: number) => { if (!hasOwn(last, k) || last[k]! < n) last[k] = n; };
  for (const b of view.added) { const p = idNumber(b.id); if (p) raise(p.prefix, p.n); }
  for (const k of view.addedKinds) { const m = /^custom-([0-9]+)$/.exec(k.key); if (m) raise('custom', Number(m[1])); }
  void model;
  return last;
}

/**
 * The next added box's id for this floor and kind (BE-2.5, BE-3.6): '<floor>-<kind>-<n>', n above ADDED_FROM, above the
 * counter, and above every number of that prefix in the model and the added boxes (so never reused, never a model id).
 */
export function nextAddedId(model: BuiltModel, edits: FurnitureEdits, floor: string, kind: string): { id: string; prefix: string; n: number } {
  const prefix = `${floor}-${kind}`;
  let n = Math.max(ADDED_FROM, edits.lastAdded?.[prefix] ?? 0);
  const used = new Set<string>();
  for (const id of [...(model.furniture ?? []).map(p => p.id), ...(edits.addedBoxes ?? []).map(b => b.id)]) {
    used.add(id);
    const p = idNumber(id);
    if (p && p.prefix === prefix && p.n > n) n = p.n;
  }
  let id = `${prefix}-${n + 1}`;
  while (used.has(id)) { n++; id = `${prefix}-${n + 1}`; }
  return { id, prefix, n: n + 1 };
}

/** The next custom kind's key 'custom-<n>' (BE-3.4): above lastAdded.custom and every custom key in use. */
export function nextCustomKey(model: BuiltModel, edits: FurnitureEdits): { key: string; n: number } {
  let n = edits.lastAdded?.custom ?? 0;
  const keys = new Set([...(model.furnitureKinds ?? []).map(k => k.key), ...(edits.addedKinds ?? []).map(k => k.key)]);
  for (const key of keys) { const m = /^custom-([0-9]+)$/.exec(key); if (m && Number(m[1]) > n) n = Number(m[1]); }
  do n++; while (keys.has(`custom-${n}`));
  return { key: `custom-${n}`, n };
}

// ------------------------------------------------------------------------------------------------------------------
// Comparing records (BE-8.1's canonical form: keys sorted at every depth, numbers equal within 1e-6)
// ------------------------------------------------------------------------------------------------------------------

/** Deep equality with keys in any order and numbers within 1e-6; arrays in order. */
export function sameDeep(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 1e-6;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => sameDeep(v, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    return ka.every(k => hasOwn(b, k) && sameDeep(a[k], b[k]));
  }
  return a === b;
}

/** Two records mean the same (lastAdded aside when `counters` is false: a counter is not an edit). */
export function sameEdits(a: FurnitureEdits, b: FurnitureEdits, counters = true): boolean {
  if (counters) return sameDeep(a, b);
  const { lastAdded: _a, ...ra } = a, { lastAdded: _b, ...rb } = b;
  void _a; void _b;
  return sameDeep(ra, rb);
}

/** A deep copy (the records hold only JSON). */
export const copyEdits = <T>(e: T): T => (e === undefined ? e : JSON.parse(JSON.stringify(e)) as T);

/** lastAdded never goes down: the maximum of both, per key. */
export function maxCounters(a: Record<string, number> | undefined, b: Record<string, number> | undefined): Record<string, number> | undefined {
  const out: Record<string, number> = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) if (!hasOwn(out, k) || out[k]! < v) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}
