// Which room and which wall face a saved finish belongs to, and which finishes every room shows (step FV2, docs/fv/FV-DESIGN.md
// FV-3.1 name rules, FV-3.3 surface keys, FV-3.4 matching). Owner: FV2 (the main session). Pure: no three, no DOM.
// The rules are fixtures/fv/finish-match.cases.json's (M1 - M5, and Q1 - Q6 settled by FV2 on 14 Dec 2026: rules M6 - M10);
// the API's twin is services/api/walkthrough_api/fv_finishes.py (the carry). Both pass every case of that file.
//   M1 a room entry belongs to the first room (plan order) of its floor whose outline holds `at` minus the offset and none of
//      whose holes does (even-odd, the formula below in both languages).
//   M2 a face entry belongs to the face of its floor's rooms whose key `at` is within 0.05 m and whose normal is within 5
//      degrees; M9: of several, the nearest key; a tie, the first in plan order.
//   M4 / M6 / M7 a room's row: its name lower-cased (A-Z only) and split at every ASCII character that is not a-z0-9 (a
//      character outside ASCII is part of a word); the first rule in the list one of whose words starts one of the name's
//      words ("bath" takes "Bathroom", "wc" takes "WC2"; "hall" does not take "STAIRHALL"); else the first rule without words.
//   M8 entries apply in the record's order: a later entry's member wins over an earlier one's (rooms and faces alike).
//   M10 a finish key the library lacks counts as absent: an entry's member falls back to the row's, the row's to null (as
//      built), a feature wall to the room's walls finish; the entry is still matched (not listed as unmatched).
import type { Finishes, NameRule, Vec2 } from '../contracts';

/** A face entry's key is at most this far from the face's key (metres, drawing frame; M2). */
export const FACE_NEAR = 0.05;
/** A face entry's normal is within this many degrees of the face's (M2). */
export const FACE_TURN_DEG = 5;
const EPS = 1e-9;

/** What the matching reads of a room of the finish surfaces (FinishRoom without its geometry beyond the outline). */
export interface MatchRoom {
  id: string; floor: string; name: string;
  o: readonly (readonly [number, number])[];
  h: readonly (readonly (readonly [number, number])[])[];
  faces: readonly { at: readonly [number, number]; n: readonly [number, number] }[];
}
/** The three finishes a room shows: material keys, null = as built. */
export interface RoomShows { floor: string | null; walls: string | null; ceiling: string | null }
export interface FinishMatch {
  /** Every room of the plan, by id. */
  rooms: Record<string, RoomShows>;
  /** The feature walls: '<room id>#<face index>' -> material key. */
  faces: Record<string, string>;
  /** The indexes into finishes.rooms / finishes.faces of the entries that matched nothing, ascending. */
  unmatched: { rooms: number[]; faces: number[] };
}

/** A name's words (M6): A-Z lower-cased, split at every ASCII character that is not a-z0-9. */
export function nameWords(name: string): string[] {
  return name.replace(/[A-Z]/g, c => c.toLowerCase()).split(/[^a-z0-9\u0080-￿]+/).filter(w => w.length > 0);
}

/** The rule a room's name takes (M4, M6, M7): the first holding a word that starts one of its words; else the default. */
export function ruleOf(name: string, rules: readonly NameRule[]): NameRule | null {
  const words = nameWords(name);
  for (const r of rules) {
    if (!r.words.length) continue;
    if (r.words.some(w => w.length > 0 && words.some(x => x.startsWith(w)))) return r;
  }
  return rules.find(r => !r.words.length) ?? null;
}

/** Even-odd: is the point inside the ring (M1; the same arithmetic as the Python twin). */
export function insideRing(ring: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0], yi = ring[i]![1], xj = ring[j]![0], yj = ring[j]![1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** The index of the room an entry at `at` (drawing frame) on `floor` belongs to, or -1 (M1). */
export function roomIndexOf(rooms: readonly MatchRoom[], offset: Vec2, floor: string, at: readonly [number, number]): number {
  const x = at[0] - offset[0], y = at[1] - offset[1];
  return rooms.findIndex(r => r.floor === floor && insideRing(r.o, x, y) && !r.h.some(h => insideRing(h, x, y)));
}

/** The face an entry belongs to: [room index, face index], or null (M2, M9). */
export function faceOf(rooms: readonly MatchRoom[], floor: string, at: readonly [number, number],
  n: readonly [number, number]): [number, number] | null {
  const ln = Math.hypot(n[0], n[1]);
  if (!(ln > 0)) return null;
  const cosMax = Math.cos(Math.PI * FACE_TURN_DEG / 180) - EPS;
  let best: [number, number] | null = null, bestD = Infinity;
  rooms.forEach((r, ri) => {
    if (r.floor !== floor) return;
    r.faces.forEach((f, fi) => {
      const d = Math.hypot(f.at[0] - at[0], f.at[1] - at[1]);
      if (d > FACE_NEAR + EPS) return;
      const lf = Math.hypot(f.n[0], f.n[1]);
      if (!(lf > 0) || (f.n[0] * n[0] + f.n[1] * n[1]) / (lf * ln) < cosMax) return;
      if (d < bestD) { best = [ri, fi]; bestD = d; }
    });
  });
  return best;
}

/**
 * Every room's finishes and the feature walls (M1 - M10). `known`: the library's material keys (M10); null = every key is
 * known. `finishes` null or absent: the rooms show their rows and nothing is unmatched (FV-3.4: on with no choice yet).
 */
export function matchFinishes(rooms: readonly MatchRoom[], offset: Vec2, rules: readonly NameRule[],
  finishes: Finishes | null | undefined, known: ReadonlySet<string> | null = null): FinishMatch {
  const ok = (k: unknown): k is string => typeof k === 'string' && (known === null || known.has(k));
  const shows: RoomShows[] = rooms.map(r => {
    const row = ruleOf(r.name, rules);
    return { floor: ok(row?.floor) ? row!.floor! : null, walls: ok(row?.walls) ? row!.walls! : null,
      ceiling: ok(row?.ceiling) ? row!.ceiling! : null };
  });
  const unmatched = { rooms: [] as number[], faces: [] as number[] };
  (finishes?.rooms ?? []).forEach((e, i) => {
    const ri = roomIndexOf(rooms, offset, e.floor, e.at);
    if (ri < 0) { unmatched.rooms.push(i); return; }
    const s = shows[ri]!;
    if (ok(e.floorFinish)) s.floor = e.floorFinish;
    if (ok(e.wallFinish)) s.walls = e.wallFinish;
    if (ok(e.ceilingFinish)) s.ceiling = e.ceilingFinish;
  });
  const faces: Record<string, string> = {};
  (finishes?.faces ?? []).forEach((e, i) => {
    const hit = faceOf(rooms, e.floor, e.at, e.n);
    if (!hit) { unmatched.faces.push(i); return; }
    if (ok(e.finish)) faces[`${rooms[hit[0]]!.id}#${hit[1]}`] = e.finish;
  });
  const out: Record<string, RoomShows> = {};
  rooms.forEach((r, i) => { out[r.id] = shows[i]!; });
  return { rooms: out, faces, unmatched };
}
