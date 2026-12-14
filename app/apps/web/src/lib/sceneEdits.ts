// The scene edits of a version as the staff app keeps them (step FV, docs/fv/FV-DESIGN.md FV-4 "Wall looks" and FV-5 "Saved
// views"; work order M2b): the record's `looks` (a colour per kind of structure) and `views` (the saved views, in tour
// order). They are NOT furniture edits (not on the furniture's undo stack, not in FurnitureEdits): this module is their own
// path through the saver, which sends them in the same PUT, outbox entry, 412 merge and adopt as the furniture edits.
// Pure helpers: no React, no storage, no `@/` imports.
//   * sceneEditsOf  the lenient read (the API's answer, a 412's details, this browser's outbox, the viewer's scenechange):
//                   `looks` only the seven groups with '#rrggbb' lower case (never the selection colour); `views` only
//                   entries of the SavedView shape, a repeated id keeping the first, at most 50; each key present only when
//                   not empty; always a deep copy. The other members of SceneEdits (finishes, light, lightKindEdits) are
//                   not read here: they belong to the finishes and light order and travel through the viewer alone.
//   * sceneBody     what the PUT sends: `looks` / `views` when the tab's record or the saved one has some ({} / [] clears),
//                   else neither key, so a body without scene edits stays what it was.
//   * mergeScene    the 412 merge, three-way: looks per group, views per id, this tab's own changes over the newer record.
//   * sameScene     the canonical comparison (an answer that means what the tab shows is not shown again).
//   * overScene     the viewer's edits with this module's two members replaced (what setSceneEdits is given).
// A view's name is untrusted text: it is carried (trimmed), never interpreted.
import type { LookGroup, Looks, SavedView, SceneEdits, ViewMode } from '@walkthrough/viewer';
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

/** The members of a scene PUT body (the keys are there only when there is something to say). */
export interface SceneBody { looks?: Looks; views?: SavedView[] }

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
 * The scene edits of a record read leniently (an answer, a 412's details, an outbox entry, the viewer's event): `looks` and
 * `views`, each present only when not empty. Always a new object (a deep copy). Not an object: {}.
 */
export function sceneEditsOf(v: unknown): SceneEdits {
  const out: SceneEdits = {};
  if (!isRecord(v)) return out;
  const looks = looksOf(v.looks);
  if (Object.keys(looks).length) out.looks = looks;
  const views = viewsOf(v.views);
  if (views.length) out.views = views;
  return out;
}

/** Whether there is anything in the scene edits (looks or views). */
export const hasScene = (e: unknown): boolean => {
  const s = sceneEditsOf(e);
  return s.looks !== undefined || s.views !== undefined;
};

// ---------------------------------------------------------------------------------------------------------- comparing
/** The same scene edits (read leniently; an empty key is the same as an absent one; numbers to 1e-6). */
export const sameScene = (a: unknown, b: unknown): boolean => canonicalText(sceneEditsOf(a)) === canonicalText(sceneEditsOf(b));

/**
 * The viewer's own scene edits with `looks` and `views` replaced by `mine`'s (each absent when `mine` has none): what
 * setSceneEdits is given, so the members this module does not carry (finishes, light) stay as the viewer has them.
 */
export function overScene(current: unknown, mine: SceneEdits): SceneEdits {
  const { looks: _looks, views: _views, ...rest } = isRecord(current) ? current : {} as Record<string, unknown>;
  const own = sceneEditsOf(mine);
  return { ...(rest as SceneEdits), ...own };
}

// ------------------------------------------------------------------------------------------------------------ the PUT
/**
 * The scene members of a PUT body: `looks` when the tab's edits or the saved record (`saved`, the one the PUT replaces: the
 * saver's base) has some, {} clearing them; `views` likewise, [] clearing them. Neither key otherwise, so a body without
 * scene edits is what it was before step FV (the server keeps what a body leaves out).
 */
export function sceneBody(tab: unknown, saved?: unknown): SceneBody {
  const t = sceneEditsOf(tab), s = sceneEditsOf(saved);
  const out: SceneBody = {};
  if (t.looks || s.looks) out.looks = t.looks ?? {};
  if (t.views || s.views) out.views = t.views ?? [];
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

  const text = (v: SavedView | undefined) => (v ? canonicalText(v) : '');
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
  return out;
}
