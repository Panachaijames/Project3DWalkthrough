// The scene edits of a version as the staff app keeps them (step FV, docs/fv/FV-DESIGN.md FV-3.4, FV-4 "Wall looks" and FV-5
// "Saved views"; work orders M2b, M3c and M6b): the record's `looks` (a colour per kind of structure), `views` (the saved views,
// in tour order), `finishes` (finishes per room, with the rooms' and faces' own choices), `light` (day or night, north, hour)
// and `lightKindEdits` (staff's colour, name and height of a kind of light fitting, FV-3.7, edited in the viewer's legend).
// They are NOT furniture edits (not on the furniture's undo stack, not in FurnitureEdits): this module is their own path
// through the saver, which sends them in the same PUT, outbox entry, 412 merge and adopt as the furniture edits.
// Pure helpers: no React, no storage, no `@/` imports.
//   * sceneEditsOf  the lenient read (the API's answer, a 412's details, this browser's outbox, the viewer's scenechange):
//                   `looks` only the seven groups with '#rrggbb' lower case (never the selection colour); `views` only
//                   entries of the SavedView shape, a repeated id keeping the first, at most 50; `finishes` and `light`
//                   through the viewer package's own readers (finishesOf, lightOf: the rules the viewer draws by);
//                   `lightKindEdits` through the viewer's lightKindEditsOf (a kind key -> its edit, bad members and empty
//                   entries dropped; no model here, so no key check: the API checks the keys of what is sent); each key
//                   present only when not empty or on; always a deep copy.
//   * sceneBody     what the PUT sends: `looks` / `views` when the tab's record or the saved one has some ({} / [] clears),
//                   `finishes` / `light` / `lightKindEdits` as an object when the tab has it, an explicit `null` when the tab
//                   has none and the saved record has one (the removal: finishes off, light "as built", every kind as
//                   drawn), else the key is left out, so a body without scene edits stays what it was.
//   * mergeScene    the 412 merge, three-way: looks per group, views per id, finishes' `on` and each room entry by (floor, at)
//                   and each face entry by (floor, at, n), light whole, light-kind edits per kind key (a kind's entry whole);
//                   this tab's own changes over the newer record.
//   * sameScene     the canonical comparison (an answer that means what the tab shows is not shown again).
//   * overScene     the viewer's edits with this module's five members replaced (what setSceneEdits is given).
// A view's name is untrusted text: it is carried (trimmed), never interpreted.
import {
  finishesOf, lightKindEditsOf, lightOf, MAX_FACE_ENTRIES, MAX_ROOM_ENTRIES,
  type FaceFinish, type Finishes, type LightKindEdit, type LightSetting, type LookGroup, type Looks, type RoomFinish, type SavedView, type SceneEdits,
  type ViewMode,
} from '@walkthrough/viewer';
import { canonicalText } from './furnitureEdits';

/** The seven groups of structure, in the contract's order (FV-4). */
export const LOOK_GROUPS: readonly LookGroup[] = ['walls', 'glass', 'columns', 'lintels', 'slabs', 'railings', 'stairs'];
/** At most this many saved views (FV-5). */
export const MAX_VIEWS = 50;
const MODES: readonly ViewMode[] = ['orbit', 'walk', 'ghost'];
const SELECTION = '#ff2bd6';
const COLOUR = /^#[0-9a-f]{6}$/;
const VIEW_ID = /^v[1-9][0-9]{0,8}$/;
const NAME_MAX = 60;

/**
 * The members of a scene PUT body (the keys are there only when there is something to say). `finishes`, `light` and
 * `lightKindEdits`: an object replaces the saved member, an explicit `null` removes it (finishes off, light "as built", every
 * kind of light fitting as drawn), a key left out keeps it.
 */
export interface SceneBody {
  looks?: Looks; views?: SavedView[]; finishes?: Finishes | null; light?: LightSetting | null; lightKindEdits?: Record<string, LightKindEdit> | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// ------------------------------------------------------------------------------------------------------ lenient read
/** A colour of the looks: '#rrggbb' in lower case, never the selection colour. */
const goodColour = (v: unknown): v is string => typeof v === 'string' && COLOUR.test(v) && v !== SELECTION;

/** The looks read leniently: the seven groups with a good colour, in the contract's order; {} when none. */
export function looksOf(v: unknown): Looks {
  const out: Looks = {};
  if (!isRecord(v)) return out;
  for (const g of LOOK_GROUPS) if (goodColour(v[g])) out[g] = v[g];
  return out;
}

/** Three finite numbers, as a new array; null otherwise. */
function pointOf(v: unknown): [number, number, number] | null {
  return Array.isArray(v) && v.length === 3 && isNum(v[0]) && isNum(v[1]) && isNum(v[2]) ? [v[0], v[1], v[2]] : null;
}

/** One saved view read leniently (the SavedView shape; a null optional member is an absent one); null when it does not fit. */
export function viewOf(v: unknown): SavedView | null {
  if (!isRecord(v)) return null;
  const { id, mode, floor, floors, yaw, pitch, lens } = v;
  if (typeof id !== 'string' || !VIEW_ID.test(id)) return null;
  if (typeof v.name !== 'string') return null;
  const name = v.name.trim();
  if (!name || name.length > NAME_MAX) return null;
  if (typeof mode !== 'string' || !MODES.includes(mode as ViewMode)) return null;
  if (!isText(floor) || !isText(floors)) return null;
  const at = pointOf(v.at);
  if (!at || !isNum(yaw) || !isNum(pitch) || !isNum(lens)) return null;
  const out: SavedView = { id, name, mode: mode as ViewMode, floor, floors, at, yaw, pitch, lens };
  if (v.target != null) {
    const target = pointOf(v.target);
    if (!target) return null;
    out.target = target;
  }
  if (v.eye != null) {
    if (!isNum(v.eye)) return null;
    out.eye = v.eye;
  }
  if (v.straight != null) {
    if (v.straight !== true) return null;
    out.straight = true;
  }
  return out;
}

/** The views read leniently: odd entries dropped, a repeated id keeps the first, at most 50, in the given order. */
export function viewsOf(v: unknown): SavedView[] {
  const out: SavedView[] = [];
  if (!Array.isArray(v)) return out;
  const seen = new Set<string>();
  for (const x of v) {
    const view = viewOf(x);
    if (!view || seen.has(view.id)) continue;
    seen.add(view.id);
    out.push(view);
    if (out.length === MAX_VIEWS) break;
  }
  return out;
}

/**
 * The scene edits of a record read leniently (an answer, a 412's details, an outbox entry, the viewer's event): `looks`,
 * `views`, `finishes`, `light` and `lightKindEdits`, each present only when not empty (`finishes` when on, `light` when its mode
 * is day or night, `lightKindEdits` when a kind keeps a member). Always a new object (a deep copy). Not an object: {}.
 */
export function sceneEditsOf(v: unknown): SceneEdits {
  const out: SceneEdits = {};
  if (!isRecord(v)) return out;
  const looks = looksOf(v.looks);
  if (Object.keys(looks).length) out.looks = looks;
  const finishes = finishesOf(v.finishes);
  if (finishes) out.finishes = finishes;
  const light = lightOf(v.light);
  if (light) out.light = light;
  const kinds = lightKindEditsOf(v.lightKindEdits);
  if (Object.keys(kinds).length) out.lightKindEdits = kinds;
  const views = viewsOf(v.views);
  if (views.length) out.views = views;
  return out;
}

/** Whether there is anything in the scene edits (looks, views, finishes, light or light-kind edits). */
export const hasScene = (e: unknown): boolean => {
  const s = sceneEditsOf(e);
  return s.looks !== undefined || s.views !== undefined || s.finishes !== undefined || s.light !== undefined || s.lightKindEdits !== undefined;
};

// ---------------------------------------------------------------------------------------------------------- comparing
/** The same scene edits (read leniently; an empty key is the same as an absent one; numbers to 1e-6). */
export const sameScene = (a: unknown, b: unknown): boolean => canonicalText(sceneEditsOf(a)) === canonicalText(sceneEditsOf(b));

/**
 * The viewer's own scene edits with `looks`, `views`, `finishes`, `light` and `lightKindEdits` replaced by `mine`'s (each absent
 * when `mine` has none): what setSceneEdits is given. Every member of SceneEdits is this module's now (M6b), so nothing of the
 * viewer's own is left over; a key this module does not know (a later member of the viewer) is still not dropped.
 */
export function overScene(current: unknown, mine: SceneEdits): SceneEdits {
  const { looks: _looks, views: _views, finishes: _finishes, light: _light, lightKindEdits: _kinds, ...rest } = isRecord(current) ? current : {} as Record<string, unknown>;
  const own = sceneEditsOf(mine);
  return { ...(rest as SceneEdits), ...own };
}

// ------------------------------------------------------------------------------------------------------------ the PUT
/**
 * The scene members of a PUT body: `looks` when the tab's edits or the saved record (`saved`, the one the PUT replaces: the
 * saver's base) has some, {} clearing them; `views` likewise, [] clearing them; `finishes`, `light` and `lightKindEdits` (step FV,
 * M3c, M6b): the object when the tab has it, an explicit `null` when the tab has none and the saved record has one (the
 * removal: they cannot be {}), else the key is left out. No key otherwise, so a body without scene edits is what it was before step FV (the server
 * keeps what a body leaves out).
 */
export function sceneBody(tab: unknown, saved?: unknown): SceneBody {
  const t = sceneEditsOf(tab), s = sceneEditsOf(saved);
  const out: SceneBody = {};
  if (t.looks || s.looks) out.looks = t.looks ?? {};
  if (t.views || s.views) out.views = t.views ?? [];
  if (t.finishes) out.finishes = t.finishes; else if (s.finishes) out.finishes = null;
  if (t.light) out.light = t.light; else if (s.light) out.light = null;
  if (t.lightKindEdits) out.lightKindEdits = t.lightKindEdits; else if (s.lightKindEdits) out.lightKindEdits = null;
  return out;
}

// ----------------------------------------------------------------------------------------------------------- the merge
/**
 * The 412 merge (this tab's scene edits over a newer saved record), three-way: `base` is what this tab last saw saved,
 * `mine` the tab's edits, `theirs` the newer saved record.
 *   * looks, per group: `mine`'s value when it differs from `base`'s (a removal included), else `theirs`'.
 *   * views, per id: an id `mine` changed against `base` (or added) takes `mine`'s entry; an id `mine` removed (in `base`,
 *     not in `mine`) is removed; an id only `theirs` has (added elsewhere) is kept; an id `theirs` removed and `mine` did
 *     not change is removed; any other takes `theirs`'. The order is `mine`'s for the ids of `mine`'s list, then the
 *     additions of `theirs` in their order; at most 50 (the extra dropped from the end).
 *   * finishes (step FV, M3c): `on` is `mine`'s when it differs from `base`'s (this tab turned finishes on or off), else
 *     `theirs`'; off gives no finishes at all. When on, each room entry is keyed by (floor, at) and each face entry by
 *     (floor, at, n): a key this tab changed against `base` (added, changed or removed) takes this tab's entry (or the
 *     removal) over `theirs`' list, which keeps its order (an entry this tab adds goes last, so it wins when two entries
 *     match one room: the record's later entry wins); every other entry is `theirs'`. At most 500 rooms, 1,000 faces.
 *   * light: whole; `mine`'s when it differs from `base`'s (changed, set or removed here), else `theirs`'.
 *   * lightKindEdits (M6b), per kind key: a kind this tab changed against `base` (added, changed or removed) takes this tab's
 *     entry WHOLE (or the removal) over `theirs`', the later change wins within a kind (members are not mixed); every other
 *     kind is `theirs'`. No size limit here (the API bounds the keys by the model's kinds).
 * Two tabs that each added a view with the same new id: `mine`'s entry stays, `theirs`' is lost (the ids are minted by the
 * viewer, a collision is unlikely and the choice is deterministic).
 */
export function mergeScene(base: unknown, mine: unknown, theirs: unknown): SceneEdits {
  const b = sceneEditsOf(base), m = sceneEditsOf(mine), t = sceneEditsOf(theirs);
  const out: SceneEdits = {};
  const looks: Looks = {};
  for (const g of LOOK_GROUPS) {
    const value = m.looks?.[g] !== b.looks?.[g] ? m.looks?.[g] : t.looks?.[g];
    if (value !== undefined) looks[g] = value;
  }
  if (Object.keys(looks).length) out.looks = looks;

  const text = (v: object | undefined) => (v ? canonicalText(v) : '');
  const inBase = new Map((b.views ?? []).map(v => [v.id, v] as const));
  const inTheirs = new Map((t.views ?? []).map(v => [v.id, v] as const));
  const views: SavedView[] = [];
  const own = new Set<string>();
  for (const v of m.views ?? []) {
    own.add(v.id);
    if (text(v) !== text(inBase.get(v.id))) views.push(v);              // changed here, or added here
    else { const theirsV = inTheirs.get(v.id); if (theirsV) views.push(theirsV); }   // untouched here: theirs' (gone there: removed)
  }
  for (const v of t.views ?? []) if (!own.has(v.id) && !inBase.has(v.id)) views.push(v);   // added elsewhere (mine removed the others)
  if (views.length) out.views = views.slice(0, MAX_VIEWS);

  const finishes = mergeFinishes(b.finishes, m.finishes, t.finishes);
  if (finishes) out.finishes = finishes;
  const light = text(m.light) !== text(b.light) ? m.light : t.light;
  if (light) out.light = light;
  const kinds = mergeKinds(b.lightKindEdits ?? {}, m.lightKindEdits ?? {}, t.lightKindEdits ?? {});
  if (Object.keys(kinds).length) out.lightKindEdits = kinds;
  return out;
}

/** A number as a key part: to 1e-6, so that the same point read twice is one key. */
const keyNum = (n: number): string => String(Math.round(n * 1e6) / 1e6);
/** A room entry's key: its floor and its point. */
export const roomKeyOf = (e: Pick<RoomFinish, 'floor' | 'at'>): string => `${e.floor}\n${keyNum(e.at[0])}\n${keyNum(e.at[1])}`;
/** A face entry's key: its floor, its point and its inward normal. */
export const faceKeyOf = (e: Pick<FaceFinish, 'floor' | 'at' | 'n'>): string =>
  `${e.floor}\n${keyNum(e.at[0])}\n${keyNum(e.at[1])}\n${keyNum(e.n[0])}\n${keyNum(e.n[1])}`;

/**
 * One list of entries merged three-way by key: `theirs`' list (order kept) with each key this tab changed against `base`
 * replaced by this tab's entry, removed when this tab removed it, appended when it is new there. A key twice in a list counts
 * as its later entry (the record's later entry wins).
 */
function mergeKeyed<T extends object>(base: readonly T[], mine: readonly T[], theirs: readonly T[], keyOf: (e: T) => string): T[] {
  const last = (list: readonly T[]) => new Map(list.map(e => [keyOf(e), e] as const));
  const b = last(base), m = last(mine);
  const text = (e: T | undefined) => (e ? canonicalText(e) : '');
  let out = [...theirs];
  for (const key of new Set([...m.keys(), ...b.keys()])) {
    const mineE = m.get(key);
    if (text(mineE) === text(b.get(key))) continue;                        // this tab left it as it was: theirs'
    const at = out.findIndex(e => keyOf(e) === key);
    out = out.filter((e, i) => keyOf(e) !== key || i === at);              // every other entry with this key goes
    const now = out.findIndex(e => keyOf(e) === key);
    if (!mineE) { if (now >= 0) out.splice(now, 1); continue; }           // removed here
    if (now >= 0) out[now] = mineE; else out.push(mineE);                  // changed here, or added here
  }
  return out;
}

/**
 * The light-kind edits of a 412 merge (see mergeScene): `theirs`' map with each kind key this tab changed against `base`
 * replaced by this tab's entry (whole), removed when this tab removed it, added when this tab added it.
 */
function mergeKinds(base: Record<string, LightKindEdit>, mine: Record<string, LightKindEdit>, theirs: Record<string, LightKindEdit>): Record<string, LightKindEdit> {
  const out: Record<string, LightKindEdit> = { ...theirs };
  for (const key of new Set([...Object.keys(base), ...Object.keys(mine)])) {
    if (canonicalText(mine[key]) === canonicalText(base[key])) continue;     // this tab left the kind as it was: theirs'
    const own = mine[key];
    if (own) out[key] = own; else delete out[key];                          // changed or added here / removed here
  }
  return out;
}

/** The finishes of a 412 merge (see mergeScene): undefined when the result is off. */
function mergeFinishes(base: Finishes | undefined, mine: Finishes | undefined, theirs: Finishes | undefined): Finishes | undefined {
  const on = !!mine !== !!base ? !!mine : !!theirs;                        // this tab turned them on or off, else theirs'
  if (!on) return undefined;
  const rooms = mergeKeyed(base?.rooms ?? [], mine?.rooms ?? [], theirs?.rooms ?? [], roomKeyOf).slice(0, MAX_ROOM_ENTRIES);
  const faces = mergeKeyed(base?.faces ?? [], mine?.faces ?? [], theirs?.faces ?? [], faceKeyOf).slice(0, MAX_FACE_ENTRIES);
  const out: Finishes = { on: true };
  if (rooms.length) out.rooms = rooms;
  if (faces.length) out.faces = faces;
  return out;
}
