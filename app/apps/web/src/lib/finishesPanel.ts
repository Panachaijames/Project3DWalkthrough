// The pure side of the Finishes and Light panels (step FV, work order M3c; docs/fv/FV-DESIGN.md FV-3.1 items 2 and 3, FV-3.4):
// what the panels say, the rooms as rows, and the changes a choice makes to the record's `finishes` and `light`. No React, no
// storage, no `@/` imports. The matching rules are the viewer package's (matchFinishes, ruleOf, roomIndexOf, faceOf: the very
// rules the viewer draws by, fixtures/fv/finish-match.cases.json); nothing of them is written again here.
//   * rooms           panelRooms / groupByFloor: the surfaces' rooms as rows (the name, or "Room 12.4 m²"; area of the outline
//                     minus its holes, one decimal), grouped by the floor's name
//   * choices         ownOf / setRoomChoice: a room's own members, and the one entry a choice writes (every entry that matches
//                     the room is replaced by ONE entry `{floor, at: room.at, ...}` with the merged members; "As its name
//                     says" removes a member; an entry naming nothing is removed)
//   * feature walls   facesOfRoom / featureWallOf / setFeatureWall: a face entry `{floor, at, n, finish}`, one per wall face
//   * unmatched       unmatchedOf: the entries that match no room or face of this version (kept in the record, listed here)
//   * light           wrapNorth / turnNorth / parseNorth / northAt / hourText / lightWith: the dial, the number, the hour
// Room names, floor names and finish names are untrusted text: they are only carried here, shown as React text by the panels.
import {
  faceOf, matchFinishes, MAX_FACE_ENTRIES, MAX_ROOM_ENTRIES, roomIndexOf, ruleOf,
  type FaceFinish, type Finishes, type FinishFace, type FinishMatch, type FinishRoom, type LibraryMaterialView, type LightSetting,
  type RoomFinish, type SceneEdits, type Vec2, type ViewerLibrary,
} from '@walkthrough/viewer';

// ----------------------------------------------------------------------------------------------------------------- texts
export const NO_ROOMS_TEXT = 'This version has no rooms (built before 11 Nov): a new version from the drawing gets them.';
export const FINISHES_TITLE = 'Finishes';
export const FINISHES_OPEN = 'Finishes…';
export const FINISHES_OPEN_TITLE = "Show finishes by room name, choose a room's floor, walls and ceiling, and a feature wall";
export const FINISHES_OFF = 'Off';
export const FINISHES_ON = 'By room names';
export const FINISHES_LABEL = 'Finishes:';
export const NO_LIBRARY_TEXT = 'The finish library could not be read: there are no finishes to choose from.';
export const TOO_MANY_TEXT = (what: 'rooms' | 'faces') => `Not saved: a version keeps at most ${what === 'rooms' ? MAX_ROOM_ENTRIES : MAX_FACE_ENTRIES} ${what === 'rooms' ? 'room' : 'feature wall'} choices.`;
export const LIGHT_TITLE = 'Light';
export const LIGHT_OPEN = 'Light…';
export const LIGHT_OPEN_TITLE = 'As built, daylight (north, hour, sun shadows) or night';
export const FEATURE_WALL = 'Feature wall';
export const NO_FEATURE = "None (the room's walls finish)";
export const REMOVE = 'Remove';
export const PICK_HINT = 'Click a floor or a wall in Orbit to pick a room or a feature wall here.';
/** "As its name says (Grey tile)"; "as built" when the room's name rule gives no finish of the library. */
export const nameSays = (finishName: string | null): string => `As its name says (${finishName ?? 'as built'})`;
export const missingFinish = (key: string): string => `${key} (not in the library)`;
/** "3 saved choices match no room of this version". */
export const unmatchedText = (n: number): string => `${n} saved choice${n === 1 ? '' : 's'} ${n === 1 ? 'matches' : 'match'} no room of this version`;

// ------------------------------------------------------------------------------------------------------------------ rooms
const ringArea = (ring: readonly (readonly [number, number])[]): number => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1];
  return Math.abs(a) / 2;
};

/** The room's area (m²): its outline minus its holes. */
export function areaOf(room: Pick<FinishRoom, 'o' | 'h'>): number {
  return Math.max(0, ringArea(room.o) - room.h.reduce((s, r) => s + ringArea(r), 0));
}

/** The row's text: the room's name, or "Room 12.4 m²" when it has none. */
export function roomLabel(room: Pick<FinishRoom, 'name' | 'o' | 'h'>): string {
  const name = room.name.trim();
  return name || `Room ${areaOf(room).toFixed(1)} m²`;
}

export interface PanelRoom { room: FinishRoom; index: number; label: string }
export interface FloorGroup { key: string; name: string; rooms: PanelRoom[] }

/** The rooms by floor, floors in the version's order, each floor's rooms in plan order; a floor with no room is left out. */
export function groupByFloor(rooms: readonly FinishRoom[], floors: readonly { key: string; name: string }[]): FloorGroup[] {
  const out: FloorGroup[] = floors.map(f => ({ key: f.key, name: f.name, rooms: [] }));
  const at = new Map(out.map((g, i) => [g.key, i] as const));
  rooms.forEach((room, index) => {
    const g = at.get(room.floor);
    if (g !== undefined) out[g]!.rooms.push({ room, index, label: roomLabel(room) });
  });
  return out.filter(g => g.rooms.length > 0);
}

// -------------------------------------------------------------------------------------------------------------- the library
export type Member = 'floor' | 'walls' | 'ceiling';
export const MEMBERS: readonly Member[] = ['floor', 'walls', 'ceiling'];
export const MEMBER_LABEL: Record<Member, string> = { floor: 'Floor', walls: 'Walls', ceiling: 'Ceiling' };
const FIELD = { floor: 'floorFinish', walls: 'wallFinish', ceiling: 'ceilingFinish' } as const;

/** What the panel reads of the company library: the finishes by key and the name rules. */
export interface FinishContext {
  /** The rooms of the version, in plan order (the matching's order). */
  rooms: readonly FinishRoom[];
  /** The model's offset (the entries are in the drawing's frame, the rooms' outlines in the model's). */
  offset: Vec2;
  library: ViewerLibrary | null;
}

export const materialsOf = (ctx: FinishContext): readonly LibraryMaterialView[] => ctx.library?.materials ?? [];
const knownKeys = (ctx: FinishContext): ReadonlySet<string> => new Set(materialsOf(ctx).map(m => m.key));
export const materialOf = (ctx: FinishContext, key: string | null | undefined): LibraryMaterialView | null =>
  (key ? materialsOf(ctx).find(m => m.key === key) ?? null : null);

/** The finish a room's name rule gives a member, or null: the rule has none, names a finish the library lacks, or there is no rule. */
export function nameFinish(ctx: FinishContext, room: FinishRoom, member: Member): LibraryMaterialView | null {
  const rule = ruleOf(room.name, ctx.library?.nameRules ?? []);
  return materialOf(ctx, rule?.[member]);
}

/** The matching of the record's entries to this version's rooms (the viewer's own). */
export function matchOf(ctx: FinishContext, finishes: Finishes | null): FinishMatch {
  return matchFinishes(ctx.rooms, ctx.offset, ctx.library?.nameRules ?? [], finishes, knownKeys(ctx));
}

// ------------------------------------------------------------------------------------------------------------- the record
const has = (f: Finishes | null | undefined): f is Finishes => !!f && f.on === true;

/** A Finishes with these lists, each left out when empty. */
function withLists(rooms: RoomFinish[], faces: FaceFinish[]): Finishes {
  const out: Finishes = { on: true };
  if (rooms.length) out.rooms = rooms;
  if (faces.length) out.faces = faces;
  return out;
}

/** The record's own members of a room: every entry that matches it applied in the record's order (the later wins per member). */
export function ownOf(finishes: Finishes | null, ctx: FinishContext, roomIndex: number): Partial<Record<Member, string>> {
  const own: Partial<Record<Member, string>> = {};
  for (const e of finishes?.rooms ?? []) {
    if (roomIndexOf(ctx.rooms, ctx.offset, e.floor, e.at) !== roomIndex) continue;
    for (const m of MEMBERS) { const v = e[FIELD[m]]; if (typeof v === 'string' && v) own[m] = v; }
  }
  return own;
}

/**
 * The record after a choice for one member of a room: every entry that matches the room is replaced by ONE entry
 * `{floor, at: room.at, floorFinish?, wallFinish?, ceilingFinish?}` with the merged members (`key` null: "as its name says",
 * the member removed); an entry that then names nothing is removed. The new entry takes the place of the first entry it
 * replaces, else goes last. Null when it would pass the 500 room entries the record keeps.
 */
export function setRoomChoice(finishes: Finishes, ctx: FinishContext, roomIndex: number, member: Member, key: string | null): Finishes | null {
  const room = ctx.rooms[roomIndex];
  if (!room) return finishes;
  const entries = finishes.rooms ?? [];
  const mine = new Set(entries.flatMap((e, i) => (roomIndexOf(ctx.rooms, ctx.offset, e.floor, e.at) === roomIndex ? [i] : [])));
  const own = ownOf(finishes, ctx, roomIndex);
  if (key === null) delete own[member]; else own[member] = key;
  let entry: RoomFinish | null = null;
  if (own.floor || own.walls || own.ceiling) {
    entry = { floor: room.floor, at: [room.at[0], room.at[1]] };
    for (const m of MEMBERS) if (own[m]) entry[FIELD[m]] = own[m];
  }
  const out: RoomFinish[] = [];
  let placed = false;
  entries.forEach((e, i) => {
    if (!mine.has(i)) out.push(e);
    else if (entry && !placed) { out.push(entry); placed = true; }
  });
  if (entry && !placed) out.push(entry);
  return out.length > MAX_ROOM_ENTRIES ? null : withLists(out, finishes.faces ?? []);
}

/** A feature wall of a room: its record entry (index into `faces`) and the face it belongs to (index into the room's faces). */
export interface RoomFace { index: number; entry: FaceFinish; face: number }

/** The feature walls of a room, in the record's order. */
export function facesOfRoom(finishes: Finishes | null, ctx: FinishContext, roomIndex: number): RoomFace[] {
  const out: RoomFace[] = [];
  (finishes?.faces ?? []).forEach((entry, index) => {
    const hit = faceOf(ctx.rooms, entry.floor, entry.at, entry.n);
    if (hit && hit[0] === roomIndex) out.push({ index, entry, face: hit[1] });
  });
  return out;
}

/** The face a viewer pick names (the face of the room it belongs to), or null. */
export function pickedFace(ctx: FinishContext, floor: string, at: Vec2, n: Vec2): { room: number; face: number } | null {
  const hit = faceOf(ctx.rooms, floor, at, n);
  return hit ? { room: hit[0], face: hit[1] } : null;
}

/** The finish key of the feature wall on a face (the record's later entry wins), or null. */
export function featureWallOf(finishes: Finishes | null, ctx: FinishContext, floor: string, at: Vec2, n: Vec2): string | null {
  const hit = faceOf(ctx.rooms, floor, at, n);
  let key: string | null = null;
  for (const e of finishes?.faces ?? []) {
    const h = faceOf(ctx.rooms, e.floor, e.at, e.n);
    if (hit && h && h[0] === hit[0] && h[1] === hit[1]) key = e.finish;
  }
  return key;
}

/**
 * The record after a feature wall's choice: every entry that matches the face is replaced by ONE entry `{floor, at, n, finish}`
 * (the pick's own key), or removed when `key` is null. Null when it would pass the 1,000 face entries the record keeps.
 */
export function setFeatureWall(finishes: Finishes, ctx: FinishContext, face: { floor: string; at: Vec2; n: Vec2 }, key: string | null): Finishes | null {
  const hit = faceOf(ctx.rooms, face.floor, face.at, face.n);
  const entries = finishes.faces ?? [];
  const mine = new Set(entries.flatMap((e, i) => {
    const h = faceOf(ctx.rooms, e.floor, e.at, e.n);
    return hit && h && h[0] === hit[0] && h[1] === hit[1] ? [i] : [];
  }));
  const entry: FaceFinish | null = key === null ? null : { floor: face.floor, at: [face.at[0], face.at[1]], n: [face.n[0], face.n[1]], finish: key };
  const out: FaceFinish[] = [];
  let placed = false;
  entries.forEach((e, i) => {
    if (!mine.has(i)) out.push(e);
    else if (entry && !placed) { out.push(entry); placed = true; }
  });
  if (entry && !placed) out.push(entry);
  return out.length > MAX_FACE_ENTRIES ? null : withLists(finishes.rooms ?? [], out);
}

/** The record without its n-th room entry. */
export function removeRoomEntry(finishes: Finishes, index: number): Finishes {
  return withLists((finishes.rooms ?? []).filter((_, i) => i !== index), finishes.faces ?? []);
}

/** The record without its n-th face entry. */
export function removeFaceEntry(finishes: Finishes, index: number): Finishes {
  return withLists(finishes.rooms ?? [], (finishes.faces ?? []).filter((_, i) => i !== index));
}

export interface Unmatched {
  rooms: { index: number; entry: RoomFinish }[];
  faces: { index: number; entry: FaceFinish }[];
}

/** The entries that match no room (or no face) of this version: kept in the record, listed on the panel. */
export function unmatchedOf(finishes: Finishes | null, ctx: FinishContext): Unmatched {
  if (!has(finishes)) return { rooms: [], faces: [] };
  const m = matchOf(ctx, finishes).unmatched;
  return {
    rooms: m.rooms.map(index => ({ index, entry: finishes.rooms![index]! })),
    faces: m.faces.map(index => ({ index, entry: finishes.faces![index]! })),
  };
}

/** One line for an unmatched room entry: its floor, its point and the finishes it names (finish names read from the library). */
export function unmatchedRoomText(ctx: FinishContext, floorName: string, e: RoomFinish): string {
  const parts = MEMBERS.flatMap(m => {
    const key = e[FIELD[m]];
    return key ? [`${MEMBER_LABEL[m].toLowerCase()} ${materialOf(ctx, key)?.name ?? missingFinish(key)}`] : [];
  });
  return `${floorName} (${e.at[0].toFixed(2)}, ${e.at[1].toFixed(2)}): ${parts.join(', ')}`;
}

/** One line for an unmatched feature wall. */
export function unmatchedFaceText(ctx: FinishContext, floorName: string, e: FaceFinish): string {
  return `${floorName} (${e.at[0].toFixed(2)}, ${e.at[1].toFixed(2)}): ${FEATURE_WALL.toLowerCase()} ${materialOf(ctx, e.finish)?.name ?? missingFinish(e.finish)}`;
}

/** "Wall 3 of 7" for a face of a room. */
export const faceText = (face: number, of: readonly FinishFace[]): string => `Wall ${face + 1} of ${of.length}`;

/** The scene edits with one member set, or removed (`null`: the key leaves). Never changes the other members. */
export function withMember(edits: SceneEdits | null | undefined, key: 'finishes' | 'light', value: Finishes | LightSetting | null): SceneEdits {
  const { [key]: _old, ...rest } = (edits ?? {}) as Record<string, unknown>;
  return (value === null ? rest : { ...rest, [key]: value }) as SceneEdits;
}

// ------------------------------------------------------------------------------------------------------------------ light
export const DEFAULT_NORTH = 0;
export const DEFAULT_HOUR = 12;
export const MIN_HOUR = 6;
export const MAX_HOUR = 18;
export const MAX_NORTH = 359.99;

/** A bearing in degrees as the record keeps it: into [0, 360), to 0.01 degree. */
export function wrapNorth(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_NORTH;
  const w = Math.round((((n % 360) + 360) % 360) * 100) / 100;
  return w >= 360 ? 0 : w;
}

/** The bearing after a key on the dial: arrows turn it by 1 degree, Shift by 15 (Right and Up clockwise); null for any other key. */
export function turnNorth(north: number, key: string, shift: boolean): number | null {
  const step = shift ? 15 : 1;
  if (key === 'ArrowRight' || key === 'ArrowUp') return wrapNorth(north + step);
  if (key === 'ArrowLeft' || key === 'ArrowDown') return wrapNorth(north - step);
  return null;
}

/** A typed bearing: a number from 0 to 359.99 (to 0.01 degree), else null (a comma is read as the decimal point). */
export function parseNorth(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$/.test(t)) return null;
  const n = Math.round(Number(t) * 100) / 100;
  return n >= 0 && n <= MAX_NORTH ? n : null;
}

/** The bearing of a point on the dial, from the dial's centre: 0 at the top, clockwise (dx right, dy down, as the screen). */
export function northAt(dx: number, dy: number): number {
  return wrapNorth((Math.atan2(dx, -dy) * 180) / Math.PI);
}

/** An hour in quarters, 6 - 18. */
export const quarterHour = (h: number): number => (Number.isFinite(h) ? Math.min(MAX_HOUR, Math.max(MIN_HOUR, Math.round(h * 4) / 4)) : DEFAULT_HOUR);

/** 9.25 -> "9:15", 12 -> "12:00". */
export function hourText(h: number): string {
  const q = Math.round(quarterHour(h) * 4);
  const hh = Math.floor(q / 4), mm = (q % 4) * 15;
  return `${hh}:${String(mm).padStart(2, '0')}`;
}

export type LightChoice = 'asbuilt' | 'day' | 'night';
export const choiceOf = (l: LightSetting | null | undefined): LightChoice => (l ? l.mode : 'asbuilt');

/**
 * The light after a change: `current` with the given members (north, hour, shadows; a mode), every value in the record's range
 * and form; a first Daylight or Night starts from north 0 and 12:00. `shadows: false` takes the tick away (the record keeps
 * `true` only).
 */
export function lightWith(current: LightSetting | null | undefined, change: { mode?: 'day' | 'night'; north?: number; hour?: number; shadows?: boolean }): LightSetting {
  const mode = change.mode ?? current?.mode ?? 'day';
  const north = wrapNorth(change.north ?? current?.north ?? DEFAULT_NORTH);
  const hour = quarterHour(change.hour ?? current?.hour ?? DEFAULT_HOUR);
  const shadows = change.shadows ?? current?.shadows === true;
  const out: LightSetting = { mode, north, hour };
  if (shadows) out.shadows = true;
  return out;
}
