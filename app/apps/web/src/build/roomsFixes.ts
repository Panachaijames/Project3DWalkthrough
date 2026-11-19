// The rooms milestone's fixes on the Check step (docs/rooms/DESIGN.md R-6.2, R-6.3, R-6.4; R6), as pure functions of the
// settings and the floor's overlay: which room, area or stair a fix is about, whether the last build shows it applied
// ("waiting for Rebuild" otherwise, and only while the build is stale), the rows of "Fixes on this floor", the fixes the
// flag cards write, and the marks the canvas draws for the fixes that wait. Points are sheet metres. No React here.
// The door finder's second round (docs/doors/DESIGN.md DR-3.2, DR-3.5; O3): what a room fix is made for (memoryAt; the
// "It is outdoors" card writes it), the opening fixes and the doors and windows added by hand in "Fixes on this floor"
// ("matches no opening", "finds no wall"), the added ones not built yet on the plan, and the state of the door-symbol and
// moved-fix cards (each found by floor and point, never by a list index).
import type { Vec2 } from '@walkthrough/viewer';
import type { AddedOpening, BuildSettings, ClosingFix, Flag, ItemRef, OpeningFix, OverlayFloor, RoomFix, RoomFixMemory, StairFix } from '@/upload/contracts';
import { flat, insidePoint, polyContains, ringContains, d2Polyline } from '@/plan/geom';
import { NO_MARKS, type FixMarks } from '@/plan/marks';
import { DOOR_SYMBOL_TITLE, type DoorSymbolKind } from './doorTexts';
import {
  addedLengthOk, addedOpeningsOf, closingsOf, keyAndHolders, memoryOf, nameKey, removeAddedOpening, removeClosing, removeRoomFix,
  removeStairFix, roomFixAt, roomFixesOf, setOpeningFix, stairFixesOf, type Change,
} from './settingsEdit';

type OSpace = NonNullable<OverlayFloor['spaces']>[number];
type OStair = NonNullable<OverlayFloor['stairs']>[number];
type OUnfloored = NonNullable<OverlayFloor['unfloored']>[number];

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The two segments have the same ends within tol (either order). */
export const sameEnds = (a: Vec2, b: Vec2, c: Vec2, d: Vec2, tol: number) =>
  (dist(a, c) <= tol && dist(b, d) <= tol) || (dist(a, d) <= tol && dist(b, c) <= tol);
const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const showPoint = (p: Vec2) => `(${p[0].toFixed(2)}, ${p[1].toFixed(2)})`;

const okRing = (o: unknown): o is Vec2[] => Array.isArray(o) && o.length >= 3;
const spaceHolds = (s: OSpace, p: Vec2) => okRing(s.o) && polyContains(flat(s.o), (s.h ?? []).filter(okRing).map(flat), p[0], p[1]);

/** The room (overlay space) that holds a point. */
export function spaceHolding(of: OverlayFloor | null | undefined, p: Vec2): OSpace | null {
  return (of?.spaces ?? []).find(s => spaceHolds(s, p)) ?? null;
}

/** The stair whose outline holds the point or lies within `tol` m of it (R-6.3). */
export function stairHolding(of: OverlayFloor | null | undefined, p: Vec2, tol = 0.5): OStair | null {
  let best: OStair | null = null, bestD = tol * tol;
  for (const s of of?.stairs ?? []) {
    if (!okRing(s.outline)) continue;
    const ring = flat(s.outline);
    if (ringContains(ring, p[0], p[1])) return s;
    const d = d2Polyline([...ring, ring[0]!, ring[1]!], p[0], p[1]);
    if (d <= bestD) { best = s; bestD = d; }
  }
  return best;
}

/** The index of the unfloored area that holds the point, or -1. */
export function unflooredHolding(of: OverlayFloor | null | undefined, p: Vec2): number {
  return (of?.unfloored ?? []).findIndex(u => okRing(u.o) && ringContains(flat(u.o), p[0], p[1]));
}

/** RR (FID-3 + FID-5b): the point lies inside the floor plate's outline (a hole cut there, "no floor here", counts) and
 *  in no unfloored area: plate in no room, where "No floor here" and "No ceiling" are the answers (the builder matches
 *  such a room fix to the plate piece holding it, build/fixes.py room_target). */
export function onPlate(of: OverlayFloor | null | undefined, p: Vec2): boolean {
  if (!of || unflooredHolding(of, p) >= 0) return false;
  return (of.slabs ?? []).some(s => okRing(s.o) && ringContains(flat(s.o), p[0], p[1]));
}

const holeHolds = (of: OverlayFloor, p: Vec2) => (of.holes ?? []).some(h => okRing(h.o) && polyContains(flat(h.o), (h.h ?? []).filter(okRing).map(flat), p[0], p[1]));
const slabHolds = (of: OverlayFloor, p: Vec2) => (of.slabs ?? []).some(s => okRing(s.o) && polyContains(flat(s.o), (s.h ?? []).filter(okRing).map(flat), p[0], p[1]));

/** A point well inside an overlay polygon (sheet m), or its first point. */
export function pointIn(o: Vec2[], h: Vec2[][] = []): Vec2 {
  const p = insidePoint(flat(o), h.filter(okRing).map(flat));
  return p ? [r3(p[0]), r3(p[1])] : [o[0]?.[0] ?? 0, o[0]?.[1] ?? 0];
}

// ------------------------------------------------------------------------------------------- applied in the last build
/** The last build shows this closing fix applied: a staff line along it (its ends extended to the walls by up to 0.5 m,
 *  R-2.1), or no app closing left within 0.3 m of a removed one's ends (R-6.2). */
export function closingApplied(fix: ClosingFix, index: number, of: OverlayFloor): boolean {
  const cl = of.closings ?? [];
  if (fix.use === 'line') return cl.some(c => c.kind === 'staff' && (c.fix === undefined || c.fix === index) && sameEnds(c.a, c.b, fix.a, fix.b, 0.6));
  return !cl.some(c => c.kind !== 'staff' && sameEnds(c.a, c.b, fix.a, fix.b, 0.3));
}

/** The last build shows this room fix applied: the room holding its point has its name, no ceiling; "no floor here" or
 *  "it is outdoors" is a hole or an answered area there; "floor here" is plate with no open area left there. */
export function roomApplied(fix: RoomFix, of: OverlayFloor): boolean {
  const sp = spaceHolding(of, fix.at);
  if (fix.name !== null && (!sp || sp.name !== fix.name)) return false;
  if (fix.ceiling === 'none' && (!sp || sp.ceiling !== false)) return false;
  const u = unflooredHolding(of, fix.at);
  const area: OUnfloored | null = u >= 0 ? of.unfloored![u]! : null;
  if (fix.slab === 'none' && !(area?.answered || holeHolds(of, fix.at))) return false;
  if (fix.slab === 'floor' && (area !== null || !slabHolds(of, fix.at))) return false;
  return true;
}

/** The last build shows this stair fix applied: kept as lines, climbable, and climbing from the picked end. */
export function stairApplied(fix: StairFix, of: OverlayFloor): boolean {
  const st = stairHolding(of, fix.at);
  if (!st) return false;
  if (fix.use === 'lines') return st.state === 'lines';
  if (fix.use === 'climb' && st.state !== 'climb') return false;
  if (fix.bottom) {
    if (st.state !== 'climb' || !st.walk || st.walk.length < 2) return false;
    return dist(fix.bottom, st.walk[0]!) <= dist(fix.bottom, st.walk[st.walk.length - 1]!);
  }
  return true;
}

// ------------------------------------------------------------------------------------------- the list "Fixes on this floor"
/** The door finder's round adds 'opening' (an opening fix, DR-3.2.5) and 'added' (a door or window added by hand,
 *  DR-3.2.6). */
export type FixKind = 'closing' | 'closing-removed' | 'room' | 'stair' | 'opening' | 'added';
export interface FixRow {
  kind: FixKind;
  /** Its index in its own fixes list (closings for both closing kinds). */
  index: number;
  text: string;
  waiting: boolean;
  /** Where it is (sheet m), for Show. */
  at: Vec2;
  remove: Change;
  /** The door finder's round: "matches no opening" (an opening fix), "finds no wall" (an added opening): the last build,
   *  not stale, shows nothing it applies to. */
  note?: string;
}

/** DR-3.2.5: the row's note when an opening fix matches no opening in the last build. */
export const MATCHES_NO_OPENING = 'matches no opening';
/** DR-3.2.6: the row's note when a door or window added by hand was not built (no wall within 0.3 m). */
export const FINDS_NO_WALL = 'finds no wall';

function roomText(f: RoomFix, of: OverlayFloor | null): string {
  const sp = spaceHolding(of, f.at);
  const parts: string[] = [];
  if (f.name !== null) parts.push(`named “${f.name}”`);
  if (sp || f.slab !== 'none') {
    if (f.slab === 'none') parts.push('no floor here');
    if (f.slab === 'floor') parts.push('floor here');
  } else parts.push('outdoors');
  if (f.ceiling === 'none') parts.push('no ceiling');
  const what = sp ? `Room ${sp.name || sp.id}` : `At ${showPoint(f.at)}`;
  return `${what}: ${parts.join(', ')}`;
}

function stairText(f: StairFix, of: OverlayFloor | null): string {
  const st = stairHolding(of, f.at);
  const parts: string[] = [];
  if (f.bottom) parts.push(`the bottom at ${showPoint(f.bottom)}`);
  if (f.use === 'lines') parts.push('keep as lines');
  if (f.use === 'climb') parts.push('climb it as drawn');
  return `Stair ${st?.id ?? `at ${showPoint(f.at)}`}: ${parts.join(', ')}`;
}

/** The rows of "Fixes on this floor" (R-6.4): closing lines, removed closings, room fixes, stair fixes, each with its
 *  Remove. `stale`: the settings changed since the last build (a fix can wait only then). The door finder's round: the
 *  opening fixes and the added openings too; `flags`: the floor's flags of the last build (an opening fix's "matches no
 *  opening" is the builder's own flag). */
export function fixRows(s: BuildSettings, floor: string, of: OverlayFloor | null, stale: boolean, flags?: readonly Flag[]): FixRow[] {
  const rows: FixRow[] = [];
  const waits = (applied: boolean) => stale && !applied;
  closingsOf(s).forEach((f, index) => {
    if (f.floor !== floor) return;
    rows.push({
      kind: f.use === 'line' ? 'closing' : 'closing-removed', index,
      text: f.use === 'line' ? `Closing line ${showPoint(f.a)} – ${showPoint(f.b)}` : `A closing taken out at ${showPoint(mid(f.a, f.b))}: one room`,
      waiting: waits(!!of && closingApplied(f, index, of)), at: mid(f.a, f.b), remove: removeClosing(f),
    });
  });
  roomFixesOf(s).forEach((f, index) => {
    if (f.floor !== floor) return;
    rows.push({ kind: 'room', index, text: roomText(f, of), waiting: waits(!!of && roomApplied(f, of)), at: f.at, remove: removeRoomFix(f) });
  });
  stairFixesOf(s).forEach((f, index) => {
    if (f.floor !== floor) return;
    rows.push({ kind: 'stair', index, text: stairText(f, of), waiting: waits(!!of && stairApplied(f, of)), at: f.at, remove: removeStairFix(f) });
  });
  // the door finder's round: every opening fix of the floor (DR-3.2.5), every door and window added by hand (DR-3.2.6)
  s.fixes.openings.forEach((f, index) => {
    if (f.floor !== floor) return;
    // "matches no opening" (DR-3.2.5): the builder's own flag for this fix when the floor's flags are given (a "Not an
    // opening" that applied leaves no opening in the overlay, so the overlay alone cannot tell); else no overlay opening
    // within 5 mm of both ends (a door, window or passage fix keeps its opening there)
    const unmatched = !!of && !stale && (flags ? flags.some(g => isOpeningFixUnmatched(g, f)) : f.kind !== 'none' && !openingFixMatches(f, of));
    rows.push({
      kind: 'opening', index, text: openingFixText(f), waiting: waits(!!of && openingFixShown(f, of)), at: mid(f.a, f.b),
      remove: setOpeningFix({ floor: f.floor, a: f.a, b: f.b, kind: null, head: null, sill: null }),
      ...(unmatched ? { note: MATCHES_NO_OPENING } : {}),
    });
  });
  addedOpeningsOf(s).forEach((f, index) => {
    if (f.floor !== floor) return;
    const built = !!of && addedBuilt(f, of);
    // "finds no wall" only from the last build's own word, the builder's flag for this fix (OR, R6-5: a door just drawn,
    // while its save is on its way, is in no build yet and is not "stale" until the save returns); without the flags
    // (a caller of before) the last build not showing it
    const noWall = flags ? flags.some(g => isAddedOpeningUnmatched(g, f)) : !!of && !stale && !built;
    rows.push({
      kind: 'added', index, text: addedText(f), waiting: waits(built), at: mid(f.a, f.b), remove: removeAddedOpening(f),
      ...(noWall && !stale ? { note: FINDS_NO_WALL } : {}),
    });
  });
  return rows;
}

/** The builder's title of the flag for an added opening that found no wall (out/overlay.py fix_flags). */
export const ADDED_NO_WALL_TITLE = 'An added opening finds no wall';

/** The builder's "An added opening finds no wall" flag for this fix (out/overlay.py fix_flags: kind fix-unmatched on the
 *  fix's floor, at the middle of its two ends and boxed by them). */
export function isAddedOpeningUnmatched(g: Flag, f: Pick<AddedOpening, 'floor' | 'a' | 'b'>): boolean {
  if (g.kind !== 'fix-unmatched' || g.floor !== f.floor || g.title !== ADDED_NO_WALL_TITLE || !g.at || !g.bbox) return false;
  const box = [Math.min(f.a[0], f.b[0]), Math.min(f.a[1], f.b[1]), Math.max(f.a[0], f.b[0]), Math.max(f.a[1], f.b[1])];
  return dist(g.at, mid(f.a, f.b)) <= 0.005 && g.bbox.every((v, i) => Math.abs(v - box[i]!) <= 0.005);
}

// ------------------------------------------------------------------------------- opening fixes and added openings (DR-3.2)
const OPENING_KIND_WORD: Record<'door' | 'window' | 'passage', string> = { door: 'Door', window: 'Window', passage: 'Passage' };
const metres = (v: number) => `${v.toFixed(2)} m`;

/** "Not an opening at (x, y)", "Door, head 2.40 m", "Opening at (x, y): sill 0.90 m" (DR-3.2.5). */
export function openingFixText(f: OpeningFix): string {
  if (f.kind === 'none') return `Not an opening at ${showPoint(mid(f.a, f.b))}`;
  const hs = [f.head !== null ? `head ${metres(f.head)}` : '', f.sill !== null ? `sill ${metres(f.sill)}` : ''].filter(Boolean);
  if (f.kind) return [`${OPENING_KIND_WORD[f.kind]} at ${showPoint(mid(f.a, f.b))}`, ...hs].join(', ');
  return `Opening at ${showPoint(mid(f.a, f.b))}${hs.length ? `: ${hs.join(', ')}` : ''}`;
}

/** The builder's "An opening fix matches no opening" flag for this fix (out/overlay.py fix_flags: kind fix-unmatched on
 *  the fix's floor, at the middle of its two ends and boxed by them; its ref holds the fix's index only). */
export function isOpeningFixUnmatched(g: Flag, f: OpeningFix): boolean {
  if (g.kind !== 'fix-unmatched' || g.floor !== f.floor || !g.at || !g.bbox || g.ref.keys || g.ref.edge || g.ref.a || g.ref.b) return false;
  const m = mid(f.a, f.b);
  const box = [Math.min(f.a[0], f.b[0]), Math.min(f.a[1], f.b[1]), Math.max(f.a[0], f.b[0]), Math.max(f.a[1], f.b[1])];
  return dist(g.at, m) <= 0.005 && g.bbox.every((v, i) => Math.abs(v - box[i]!) <= 0.005);
}

/** DR-3.2.5: an overlay opening lies within 5 mm of both ends of the fix (either order). */
export function openingFixMatches(f: Pick<OpeningFix, 'a' | 'b'>, of: OverlayFloor): boolean {
  return (of.openings ?? []).some(o => sameEnds(o.a, o.b, f.a, f.b, 0.005));
}

/** The last build shows the fix applied: the opening there has the fix's kind ('none': no opening is left there). */
function openingFixShown(f: OpeningFix, of: OverlayFloor): boolean {
  const o = (of.openings ?? []).find(x => sameEnds(x.a, x.b, f.a, f.b, 0.005));
  if (f.kind === 'none') return !o;
  return !!o && (f.kind === null || o.kind === f.kind);
}

/** "Door added by hand (x, y) – (x, y)", with its head and sill when given (DR-3.2.6). */
export function addedText(f: AddedOpening): string {
  const hs = [f.head !== null ? `head ${metres(f.head)}` : '', f.sill !== null ? `sill ${metres(f.sill)}` : ''].filter(Boolean);
  return `${f.kind === 'window' ? 'Window' : 'Door'} added by hand ${showPoint(f.a)} – ${showPoint(f.b)}${hs.length ? `, ${hs.join(', ')}` : ''}`;
}

/** How far the builder may move an added opening's ends onto the wall's centre line (DR-3.2.6: found within 0.3 m, a
 *  section up to 0.6 m deep) and still be taken for it here. */
export const ADDED_MATCH_M = 0.7;
/** The id of an opening the build made of an added opening: `<floor>-A<nn>` (DR-3.2.6). */
const ADDED_ID = /-A\d+$/;

/** The overlay opening the build made of an added opening (`<floor>-A<nn>`, fixed: the fix's kind, both ends within
 *  ADDED_MATCH_M either way), or null. Only an opening added by hand (its id `<floor>-A<nn>`): a detected opening with an
 *  opening fix is `fixed` too (OR, R2-4). */
export function addedOpeningOf(f: AddedOpening, of: OverlayFloor | null | undefined): OverlayFloor['openings'][number] | null {
  let best: OverlayFloor['openings'][number] | null = null, bestD = Infinity;
  for (const o of of?.openings ?? []) {
    if (o.kind !== f.kind || !o.fixed || !ADDED_ID.test(o.id)) continue;
    if (!sameEnds(o.a, o.b, f.a, f.b, ADDED_MATCH_M)) continue;
    const d = Math.min(dist(o.a, f.a) + dist(o.b, f.b), dist(o.a, f.b) + dist(o.b, f.a));
    if (d < bestD) { best = o; bestD = d; }
  }
  return best;
}
const addedBuilt = (f: AddedOpening, of: OverlayFloor) => addedOpeningOf(f, of) !== null;

/** The added opening a built opening of the overlay came from (its id `<floor>-A<nn>`, DR-3.2.6), with its index; null
 *  for any other opening. */
export function addedFixOfOpening(s: BuildSettings, floor: string, o: OverlayFloor['openings'][number]): { fix: AddedOpening; index: number } | null {
  if (!ADDED_ID.test(o.id)) return null;
  let best: { fix: AddedOpening; index: number } | null = null, bestD = Infinity;
  addedOpeningsOf(s).forEach((f, index) => {
    if (f.floor !== floor || !sameEnds(o.a, o.b, f.a, f.b, ADDED_MATCH_M)) return;
    const d = Math.min(dist(o.a, f.a) + dist(o.b, f.b), dist(o.a, f.b) + dist(o.b, f.a));
    if (d < bestD) { best = { fix: f, index }; bestD = d; }
  });
  return best;
}

/** The doors and windows added by hand that the last build does not show (DR-3.2.6: a dashed mark until it does). */
export function addedMarks(s: BuildSettings, floor: string, of: OverlayFloor | null): NonNullable<FixMarks['added']> {
  const out: NonNullable<FixMarks['added']> = [];
  addedOpeningsOf(s).forEach((f, index) => {
    if (f.floor === floor && !(of && addedBuilt(f, of))) out.push({ a: f.a, b: f.b, kind: f.kind, index });
  });
  return out;
}

/** What the canvas draws for the fixes that wait (R-6.4 "Shown before Rebuild"), and the doors and windows added by hand
 *  that the last build does not show (the door finder's round: whether or not the build is stale, so one that found no
 *  wall stays on the plan to be opened and removed). */
export function fixMarks(s: BuildSettings, floor: string, of: OverlayFloor, stale: boolean): FixMarks {
  const added = addedMarks(s, floor, of);
  if (!stale) return added.length ? { ...NO_MARKS, added } : NO_MARKS;
  const m: FixMarks = { lines: [], removed: [], rooms: [], points: [], outdoors: [], bottoms: [], ...(added.length ? { added } : {}) };
  closingsOf(s).forEach((f, i) => {
    if (f.floor !== floor || closingApplied(f, i, of)) return;
    (f.use === 'line' ? m.lines : m.removed).push({ a: f.a, b: f.b });
  });
  for (const f of roomFixesOf(s)) {
    if (f.floor !== floor || roomApplied(f, of)) continue;
    const sp = spaceHolding(of, f.at);
    if (sp) m.rooms.push(sp.id);
    m.points.push({ at: f.at, kind: f.slab === 'floor' ? 'floor' : f.slab === 'none' ? 'outdoors' : 'room' });
    const u = unflooredHolding(of, f.at);
    if (f.slab === 'none' && u >= 0) m.outdoors.push(u);
  }
  for (const f of stairFixesOf(s)) {
    if (f.floor !== floor || stairApplied(f, of)) continue;
    if (f.bottom) m.bottoms.push({ at: f.bottom });
  }
  return m;
}

// ------------------------------------------------------------------------------------------- the flag cards' fixes
/** "Close it here" on a slab-gap flag with a mouth: a closing line from the mouth's two ends (R-6.2; the builder extends
 *  each end to the walls within 0.5 m, R1.md section 5). */
export function closeHereFix(f: Flag): ClosingFix | null {
  return f.floor && f.ref.a && f.ref.b ? { floor: f.floor, a: f.ref.a, b: f.ref.b, use: 'line' } : null;
}

/** "Not a doorway: one room" on a doorway flag: the app's closing left out (its two ends as the report gives them). */
export function notDoorwayFix(f: Flag): ClosingFix | null {
  return f.floor && f.ref.a && f.ref.b ? { floor: f.floor, a: f.ref.a, b: f.ref.b, use: 'none' } : null;
}

/** The unfloored area a slab-gap flag is about: its mouth is the flag's (5 cm), else it holds the flag's point. */
export function areaOfFlag(f: Flag, of: OverlayFloor | null): number {
  const list = of?.unfloored ?? [];
  const a = f.ref.a, b = f.ref.b;
  if (a && b) {
    const i = list.findIndex(u => u.mouth && sameEnds(u.mouth[0], u.mouth[1], a, b, 0.05));
    if (i >= 0) return i;
  }
  return f.at ? unflooredHolding(of, f.at) : -1;
}

/** "It is outdoors" on a slab-gap flag: a room fix with slab 'none' at a point inside the area (R-6.2). The door finder's
 *  round (DR-3.5.1): it carries what it is made for, the unfloored area (its m2, no names, its centre, the source); none
 *  while a change that can move the floor's rooms waits for the Rebuild (`moving`, roomsMayMove: OR, R2-1 and its delta
 *  check D-2: a line drawn since may have changed the area; the fix is then unchecked). */
export function outdoorsFix(f: Flag, of: OverlayFloor | null, moving = false): RoomFix | null {
  if (!f.floor) return null;
  const i = areaOfFlag(f, of);
  const at = i >= 0 ? pointIn(of!.unfloored![i]!.o) : f.at;
  if (!at) return null;
  const memory = i >= 0 && !moving ? memoryOf({ area: of!.unfloored![i]!.area, names: [], o: of!.unfloored![i]!.o }, of!.source) : null;
  return { floor: f.floor, at: [r3(at[0]), r3(at[1])], name: null, slab: 'none', ceiling: 'auto', ...(memory ? { of: memory } : {}) };
}

/** The memory a room panel writes with its fix (DR-3.5.1; OR, R2-1): the room the builder will compare it with on a
 *  re-upload. While a change that can move this floor's rooms waits for the Rebuild (`moving`, roomsMayMove: a closing,
 *  a set-aside, an outline edge or an added opening saved since) no new memory is taken: the fix keeps the one it has,
 *  if any. Otherwise the room as the last build shows it (`memory`, memoryAt), less the name the fix itself gives: the
 *  overlay shows a name staff gave a room with no drawn name as the room's own, and remembered it would be a name no fix
 *  gives once staff rename the room. (Kept from the first write instead, as the review proposed, a memory would go stale
 *  when staff's own closings split the room before the re-upload.) OR's delta check (D-2): R2-1 took no memory while the
 *  build was stale, and any saved fix makes it stale, a room named a moment ago too; so the next room named, and nearly
 *  every room fix, remembered nothing. */
export function panelMemory(fix: RoomFix | null, of: OverlayFloor | null | undefined, memory: RoomFixMemory | null, moving: boolean): RoomFixMemory | null {
  if (moving) return fix?.of ?? null;
  if (!memory || !of) return null;
  const own = fix?.name ? nameKey(fix.name) : null;
  return own ? { ...memory, names: memory.names.filter(n => nameKey(n) !== own) } : memory;
}

/** The last build reported the fix of this segment unmatched: a fix-unmatched flag of the floor at the segment's middle,
 *  boxed by its two ends (out/overlay.py fix_flags, for closings, outline edges, opening fixes and added openings). */
function unmatchedAt(flags: readonly Flag[], floor: string, a: Vec2, b: Vec2): boolean {
  const m = mid(a, b);
  const box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  return flags.some(g => g.kind === 'fix-unmatched' && g.floor === floor && !!g.at && !!g.bbox && dist(g.at, m) <= 0.005
    && g.bbox.every((v, i) => Math.abs(v - box[i]!) <= 0.005));
}

/** A change made since the last build that can move this floor's rooms waits for the Rebuild (OR's delta check, D-2):
 *  a room fix written now would remember a room the next build may not have. Only while the settings differ from the
 *  last build's (`stale`: the build is stale, or, on the Check step, a change is not saved yet): of this floor, a
 *  closing line drawn or a closing taken out, an item set aside or put back, an outline edge accepted as a wall or
 *  glass, or a door or window added by hand, changed or removed, that the last build does not show yet. A fix the last
 *  build reported unmatched is no waiting change (it stays in the settings and changes nothing). Room and stair fixes
 *  are not among them: they name, unfloor or climb, and leave the rooms where they are, so two rooms named one after the
 *  other before a Rebuild both remember theirs. `flags`: the floor's flags of the last build. With no overlay of the
 *  floor, a waiting change cannot be told from none: true. Not seen (the last build shows neither): "the floor runs past
 *  it" ticked on an item set aside before, and a closing taken out whose fix was then removed. */
export function roomsMayMove(s: BuildSettings, floor: string, of: OverlayFloor | null | undefined, stale: boolean, flags: readonly Flag[]): boolean {
  if (!stale) return false;
  if (!of) return true;
  // closings: a fix the last build does not show (a staff line along it; no app closing left at a removed one's ends),
  // or a staff line it drew that no fix holds now
  const closings = closingsOf(s).filter(f => f.floor === floor);
  const shown = (f: ClosingFix) => (f.use === 'line'
    ? (of.closings ?? []).some(c => c.kind === 'staff' && sameEnds(c.a, c.b, f.a, f.b, 0.6))
    : !(of.closings ?? []).some(c => c.kind !== 'staff' && sameEnds(c.a, c.b, f.a, f.b, 0.3)));
  if (closings.some(f => !shown(f) && !unmatchedAt(flags, floor, f.a, f.b))) return true;
  if ((of.closings ?? []).some(c => c.kind === 'staff' && !closings.some(f => f.use === 'line' && sameEnds(c.a, c.b, f.a, f.b, 0.6)))) return true;
  // set-asides: one made on this file whose key the last build did not set aside (nor report unmatched), or a key it set
  // aside that no set-aside holds now (put back). One made on another file was matched by element or shape under a key
  // of this drawing it does not name: each such set-aside may stand for one key the last build set aside.
  const aside = s.fixes.setAside.filter(r => r.floor === floor);
  const built = new Set(of.setAside ?? []);
  // the set-asides the last build reported matching nothing or several items (fix-unmatched with no point, ref.keys)
  const reported = new Set(flags.filter(g => g.kind === 'fix-unmatched' && g.floor === floor && !g.at).flatMap(g => g.ref.keys ?? []));
  if (aside.some(r => r.source === of.source && !built.has(r.key) && !reported.has(r.key))) return true;
  const held = new Set(aside.map(r => r.key));
  const loose = [...built].filter(k => !keyAndHolders(k).some(h => held.has(h))).length;
  const carried = aside.filter(r => r.source !== of.source && !built.has(r.key) && !reported.has(r.key)).length;
  if (loose > carried) return true;
  // outline edges: one accepted as a wall or glass whose suggestion is still open in the last build
  const open = flags.filter(g => (g.kind === 'outline-wall' || g.kind === 'outline-glass') && g.floor === floor && g.ref.edge);
  if (s.fixes.outlineEdges.some(e => e.floor === floor && e.as !== 'none'
    && open.some(g => sameEnds(g.ref.edge![0], g.ref.edge![1], e.a, e.b, 0.05)))) return true;
  // doors and windows added by hand: one the last build did not cut (nor report finding no wall), or one it cut that no
  // added opening holds now
  if (addedOpeningsOf(s).some(f => f.floor === floor && !addedOpeningOf(f, of) && !flags.some(g => isAddedOpeningUnmatched(g, f)))) return true;
  return (of.openings ?? []).some(o => o.fixed && ADDED_ID.test(o.id) && !addedFixOfOpening(s, floor, o));
}

/** What a room fix at a point is made for (DR-3.5.1): the room (`space`, else the overlay space holding the point), or
 *  the unfloored area holding it; null for plate in no room or a point with nothing (no memory is written there). */
export function memoryAt(of: OverlayFloor | null | undefined, at: Vec2, space?: OSpace | null): RoomFixMemory | null {
  if (!of) return null;
  const sp = space ?? spaceHolding(of, at);
  if (sp) return memoryOf({ area: sp.area, names: Array.isArray(sp.names) ? sp.names : sp.name ? [sp.name] : [], o: sp.o, h: sp.h }, of.source);
  const u = unflooredHolding(of, at);
  return u >= 0 ? memoryOf({ area: of.unfloored![u]!.area, names: [], o: of.unfloored![u]!.o }, of.source) : null;
}

/** RR (CODE-1 + BRK-2): the flag the builder raises for an X mark it cut as a shaft or a void: kind hole-skipped (the
 *  kinds are frozen), severity info and a bbox (the lowest floor's uncut void has no bbox, the large uncut one is check). */
export const isCutXHole = (f: Flag) => f.kind === 'hole-skipped' && f.severity === 'info' && !!f.bbox && !!f.at && !!f.floor;

/** "It is floor" on that flag: a room fix 'floor here' at the flag's point (the builder keeps an X hole holding such a
 *  point as floor, build/slabs.py cut_slab). */
export function xHoleFloorFix(f: Flag): RoomFix | null {
  return isCutXHole(f) ? { floor: f.floor!, at: [r3(f.at![0]), r3(f.at![1])], name: null, slab: 'floor', ceiling: 'auto' } : null;
}

const inBox = (b: readonly number[], p: Vec2) => p[0] >= b[0]! && p[0] <= b[2]! && p[1] >= b[1]! && p[1] <= b[3]!;

/** The fix a flag card already wrote, if any, and whether it waits for a Rebuild. */
export function flagFix(f: Flag, s: BuildSettings | null, of: OverlayFloor | null, stale: boolean): { what: 'line' | 'none' | 'outdoors' | 'floor'; waiting: boolean } | null {
  if (!s || !f.floor) return null;
  if (isCutXHole(f)) {
    const fx = roomFixesOf(s).find(r => r.floor === f.floor && r.slab === 'floor' && (inBox(f.bbox!, r.at) || dist(r.at, f.at!) <= 0.5));
    return fx ? { what: 'floor', waiting: stale && !(of && roomApplied(fx, of)) } : null;
  }
  if ((f.kind === 'slab-gap' || f.kind === 'doorway') && f.ref.a && f.ref.b) {
    const want = f.kind === 'slab-gap' ? 'line' : 'none';
    const i = closingsOf(s).findIndex(c => c.floor === f.floor && c.use === want && sameEnds(c.a, c.b, f.ref.a!, f.ref.b!, 0.05));
    if (i >= 0) return { what: want, waiting: stale && !(of && closingApplied(closingsOf(s)[i]!, i, of)) };
  }
  if (f.kind === 'slab-gap') {
    const area = areaOfFlag(f, of);
    const fx = roomFixesOf(s).find(r => r.floor === f.floor && r.slab === 'none'
      && (area >= 0 ? unflooredHolding(of, r.at) === area : !!f.at && dist(r.at, f.at) <= 0.5));
    if (fx) return { what: 'outdoors', waiting: stale && !(of && roomApplied(fx, of)) };
  }
  return null;
}

/** The room fix of a room (its point inside the room), or of a place with no room (within 0.5 m, or in the same
 *  unfloored area), with its point. */
export function roomFixFor(s: BuildSettings, floor: string, of: OverlayFloor | null, target: { space: OSpace | null; at: Vec2 }): RoomFix | null {
  const list = roomFixesOf(s).filter(r => r.floor === floor);
  if (target.space) return list.find(r => spaceHolds(target.space!, r.at)) ?? null;
  const area = unflooredHolding(of, target.at);
  return list.find(r => !spaceHolding(of, r.at) && (dist(r.at, target.at) <= 0.5 || (area >= 0 && unflooredHolding(of, r.at) === area))) ?? null;
}

/** The stair fix of an overlay stair (its point on or within 0.5 m of that stair). */
export function stairFixFor(s: BuildSettings, floor: string, of: OverlayFloor | null, stairId: string): StairFix | null {
  return stairFixesOf(s).find(f => f.floor === floor && stairHolding(of, f.at)?.id === stairId) ?? null;
}

// ======================================================================================= the door-symbol card (DR-3.2)
export { DOOR_REASON_TEXT, DOOR_SYMBOL_TITLE, type DoorSymbolKind } from './doorTexts';

/** The kind of a door-symbol card from its title, or null (the floor note, or a title of another wording). */
export function doorSymbolKind(f: Pick<Flag, 'kind' | 'title'>): DoorSymbolKind | null {
  if (f.kind !== 'door-symbol') return null;
  for (const [k, t] of Object.entries(DOOR_SYMBOL_TITLE)) if (f.title === t) return k as DoorSymbolKind;
  return null;
}

/** One symbol's card (it has a marker): the floor note "N door symbols stand in no wall" has none (DR-3.2.1). */
export const isDoorSymbolCard = (f: Flag): boolean => f.kind === 'door-symbol' && !!f.at && !!f.floor;

export interface DoorCardState {
  /** "Not a door: set it aside" done: every item of the symbol is set aside. */
  notDoor: boolean;
  /** "Set aside the N lines across it" done: every line across is set aside. */
  across: boolean;
  /** "Add a door here" is offered: a swing with a decided span (DR-3.2.3, C2-5). */
  canAdd: boolean;
  /** ... and done: a door added by hand covers the span (both ends within 0.3 m of its segment, DR-3.2.1). */
  added: boolean;
  /** One of them done while the build is stale: the card waits for the Rebuild. */
  waiting: boolean;
}

const asideKeys = (s: BuildSettings, floor: string) => new Set(s.fixes.setAside.filter(r => r.floor === floor).map(r => r.key));
const allAside = (keys: readonly string[] | undefined, aside: ReadonlySet<string>) =>
  !!keys && keys.length > 0 && keys.every(k => keyAndHolders(k).some(h => aside.has(h)));
/** Both span ends within 0.3 m of the added opening's segment (DR-3.2.1's `answered`). */
export function addedCovers(f: Pick<AddedOpening, 'a' | 'b'>, a: Vec2, b: Vec2): boolean {
  const d2 = (p: Vec2) => {
    const dx = f.b[0] - f.a[0], dy = f.b[1] - f.a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - f.a[0]) * dx + (p[1] - f.a[1]) * dy) / l2)) : 0;
    return Math.hypot(f.a[0] + t * dx - p[0], f.a[1] + t * dy - p[1]);
  };
  return d2(a) <= 0.3 && d2(b) <= 0.3;
}

/** The state of a door-symbol card's three fixes. */
export function doorCardState(f: Flag, s: BuildSettings | null, stale: boolean): DoorCardState {
  const none: DoorCardState = { notDoor: false, across: false, canAdd: false, added: false, waiting: false };
  if (!s || !f.floor || f.kind !== 'door-symbol') return none;
  const aside = asideKeys(s, f.floor);
  const notDoor = allAside(f.ref.keys, aside);
  const across = allAside(f.ref.across, aside);
  const span = f.ref.a && f.ref.b ? [f.ref.a, f.ref.b] as const : null;
  // a span a door added by hand can have (0.3 - 7.0 m, OR R2-6: a 0.28 m swing showed a button that did nothing)
  const canAdd = isDoorSymbolCard(f) && doorSymbolKind(f) === 'swing' && !!span && addedLengthOk(span[0], span[1]);
  const added = !!span && addedOpeningsOf(s).some(g => g.floor === f.floor && addedCovers(g, span[0], span[1]));
  return { notDoor, across, canAdd, added, waiting: stale && (notDoor || across || added) };
}

/** "Add a door here" (DR-3.2.3, Q2): a door added by hand on the symbol's span (hinge to closed tip), with the floor's or
 *  the project's head; null when the card has no decided span. */
export function addDoorFix(f: Flag): AddedOpening | null {
  if (!isDoorSymbolCard(f) || !f.ref.a || !f.ref.b) return null;
  return { floor: f.floor!, a: [r3(f.ref.a[0]), r3(f.ref.a[1])], b: [r3(f.ref.b[0]), r3(f.ref.b[1])], kind: 'door', head: null, sill: null };
}

/** The items of a card that the plan knows, as ItemRefs (DR-3.2.3: "Not a door" sets aside every key of the symbol,
 *  "Set aside the N lines across it" every line across). */
export function refsOfKeys(keys: readonly string[] | undefined, toRef: (key: string) => ItemRef | null): ItemRef[] {
  const out: ItemRef[] = [];
  for (const k of keys ?? []) { const r = toRef(k); if (r) out.push(r); }
  return out;
}

// ======================================================================================== the moved room fix (DR-3.5.5)
export interface MovedCardState {
  /** The room fix of the flag's floor at its point (1 mm), as Keep / Move / Remove find it; null: none (the buttons are
   *  off). */
  fix: RoomFix | null;
  /** The room it lands in now (ref.room, else the room holding the point). */
  here: OSpace | null;
  /** "Move it to <room>": the room holding ref.a (the one room with the fix's names and a fitting area), or null. */
  to: { at: Vec2; space: OSpace; label: string } | null;
  /** What staff answered: kept (its memory now has this build's source), moved (no fix here, one at ref.a), removed. */
  answer: 'kept' | 'moved' | 'removed' | null;
  waiting: boolean;
}

const area1 = (a: number) => `${(Math.round(a * 10) / 10).toFixed(1)} m²`;
/** A room's name for a button: its names (or "the room") and its area: "BEDROOM 2 (18.5 m²)". Drawing text: text only. */
export function roomLabel(sp: Pick<OSpace, 'name' | 'names' | 'area'>): string {
  const names = Array.isArray(sp.names) && sp.names.length ? sp.names.join(', ') : sp.name;
  return `${names || 'the room'} (${area1(sp.area)})`;
}

export function movedCardState(f: Flag, s: BuildSettings | null, of: OverlayFloor | null, stale: boolean): MovedCardState {
  const none: MovedCardState = { fix: null, here: null, to: null, answer: null, waiting: false };
  if (!s || !f.floor || !f.at || f.kind !== 'room-fix-moved') return none;
  const fix = roomFixAt(s, f.floor, f.at);
  const here = (f.ref.room ? (of?.spaces ?? []).find(x => x.id === f.ref.room) : undefined) ?? spaceHolding(of, f.at);
  const toSpace = f.ref.a ? spaceHolding(of, f.ref.a) : null;
  const to = f.ref.a && toSpace ? { at: f.ref.a, space: toSpace, label: roomLabel(toSpace) } : null;
  let answer: MovedCardState['answer'] = null;
  // kept: its memory has this build's source, or it has none left (Keep it here on a fix that lands on no room: no
  // memory to write, so the fix is unchecked from now on; the flag was raised for a fix with a memory: OR, R2-5)
  if (fix) answer = !fix.of || (of && fix.of.source === of.source) ? 'kept' : null;
  else answer = f.ref.a && roomFixAt(s, f.floor, f.ref.a) ? 'moved' : 'removed';
  return { fix, here, to, answer, waiting: stale && answer !== null };
}

/** "Keep it here": the memory of where the fix lands now, with this build's source (DR-3.5.5). */
export const keepHereMemory = (st: MovedCardState, f: Flag, of: OverlayFloor | null): RoomFixMemory | null =>
  (f.at ? memoryAt(of, f.at, st.here) : null);
