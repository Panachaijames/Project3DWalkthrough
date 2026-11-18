// The mock API's rooms milestone (docs/rooms/DESIGN.md R-1.3, R-6, R-12.4, R-12.6; WORK_BREAKDOWN R6 "the mock API's new
// overlay"): the reference building (fixtures/rooms; ACCEPTANCE 2.5) as two DXF sources the mock knows by their sha1
// (settings.reference.json) or by their names (rooms-reference-ground.dxf / -upper.dxf): a plan drawn from the frozen
// overlay's own outlines, a drawing read and layer suggestions to match, the reference settings as the proposal, and the
// frozen overlay (fixtures/rooms/overlay.reference.json) as every build's overlay, with the fixes of the build's
// settings applied the simple way (a staff line is drawn, a removed closing goes, a name, "no ceiling", "no floor here",
// "it is outdoors", "floor here", a stair kept as lines or climbed from its picked bottom; their flags go). The mock
// never builds: this is enough for the screens to show "waiting for Rebuild" and then the result. Node only.
// The door finder's second round (docs/doors/DESIGN.md DR-3.2, DR-3.5, DR-3.7; O3): the ground floor's plan also holds a
// door symbol in the kitchen - garage wall that no opening answers (an arc with no leaf on A-DOOR, with two A-WALL lines
// drawn across its span, as tools/doors/make-door-dxf.py's lines-across drawing) and a loose armchair on A-WALL
// (MOCK_DOOR). A build with door finder 2 raises the round's three
// flags the way the builder does: a door-symbol card (gone once its items are set aside, "Not a door"; once its lines
// across are set aside the door is found as <floor>-003; once a door added by hand covers its span), a loose-furniture
// note when A-WALL is declared as also holding loose furniture, and with either finder a room-fix-moved card for a room
// fix whose memory names another source (held back, not applied). Doors and windows added by hand are built as
// <floor>-A<nn> where they cross a wall part, else flagged "An added opening finds no wall".
import path from 'node:path';
import type { Vec2 } from '../../../../packages/viewer/src/contracts';
import type * as C from '../../src/upload/contracts';
import { DOOR_REASON_TEXT, DOOR_SYMBOL_TITLE } from '../../src/build/doorTexts';
import { flat, insidePoint, polyContains, ringContains } from '../../src/plan/geom';
import { FIXTURES_DIR, readJson } from './fixtures';

export const ROOMS_FILES = {
  overlay: path.join(FIXTURES_DIR, 'rooms', 'overlay.reference.json'),
  settings: path.join(FIXTURES_DIR, 'rooms', 'settings.reference.json'),
  flags: path.join(FIXTURES_DIR, 'rooms', 'flags.every-kind.json'),
  houseOverlay: path.join(FIXTURES_DIR, 'upload', 'overlay', 'house-rooms.overlay.json'),
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const referenceOverlay = () => clone(readJson(ROOMS_FILES.overlay) as C.BuildOverlay);
export const referenceSettings = () => clone(readJson(ROOMS_FILES.settings) as C.BuildSettings);

/** The reference building's floor (0 ground, 1 upper) a source is, or -1: by the fixture's sha1, else by its name. */
export function referenceFloorOf(src: { sha1: string; name: string }): number {
  const s = referenceSettings();
  const i = s.sources.findIndex(x => x.sha1 === src.sha1);
  if (i >= 0) return i;
  const m = /rooms-reference-(ground|upper)\.dxf$/i.exec(src.name);
  return m ? (m[1]!.toLowerCase() === 'ground' ? 0 : 1) : -1;
}

/** The door finder's round: the mock's door symbol and loose armchair on the reference ground floor (sheet m). The symbol
 *  is a swing of 0.90 m hinged at (9.5, 4.5) on the kitchen - garage wall, closing to (10.4, 4.5), open into the kitchen,
 *  with no leaf drawn (so a door finder reads no door from it: DR-3.2.1's info card, why 'no-leaf'); two wall lines run
 *  across its span; the armchair is a 0.5 m square in the living room on A-WALL. Their keys follow the plan's own
 *  (referencePlan adds them last on the ground floor; doorKeys() names them). */
export const MOCK_DOOR = {
  hinge: [9.5, 4.5] as Vec2,
  closed: [10.4, 4.5] as Vec2,
  open: [9.5, 3.6] as Vec2,
  r: 0.9,
  across: [[[9.3, 4.4], [10.6, 4.4]], [[9.3, 4.6], [10.6, 4.6]]] as [Vec2, Vec2][],
  armchair: [[0.3, 5.2], [0.8, 5.2], [0.8, 5.7], [0.3, 5.7]] as Vec2[],
};
const ARC_STEPS = 9;
const doorArc = (): Vec2[] => Array.from({ length: ARC_STEPS + 1 }, (_, k) => {
  const t = (-Math.PI / 2) * (k / ARC_STEPS);
  return [Math.round((MOCK_DOOR.hinge[0] + MOCK_DOOR.r * Math.cos(t)) * 100) / 100, Math.round((MOCK_DOOR.hinge[1] + MOCK_DOOR.r * Math.sin(t)) * 100) / 100] as Vec2;
});
/** The symbol's marker: the arc's middle (DR-2.8 `at`), off the wall line. */
export const MOCK_DOOR_AT: Vec2 = [Math.round((MOCK_DOOR.hinge[0] + MOCK_DOOR.r * Math.SQRT1_2) * 1e4) / 1e4, Math.round((MOCK_DOOR.hinge[1] - MOCK_DOOR.r * Math.SQRT1_2) * 1e4) / 1e4];

const LAYER_OF: Record<string, string> = {
  wall: 'A-WALL', column: 'A-WALL', lintel: 'A-WALL', sill: 'A-WALL', parapet: 'A-WALL', glass: 'A-GLAZ', pane: 'A-GLAZ',
  railing: 'A-FLOR-HRAL', balustrade: 'A-FLOR-HRAL', tread: 'S-STRS', landing: 'S-STRS', step: 'S-STRS',
};
const LAYERS = ['A-WALL', 'A-DOOR', 'A-AREA-IDEN', 'A-FLOR-HRAL', 'S-STRS', 'A-GLAZ', '0'];

/** 12 hex of a string (a stand-in signature: the mock never re-matches). */
function hex12(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
    h2 = Math.imul(h2 + s.charCodeAt(i), 2246822519) >>> 0;
  }
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 12);
}

/** The plan of a reference floor: its parts' outlines, the stair outlines, the doors and the room names, in the frozen
 *  overlay's own sheet metres (origin [0, 0], 1 cm). */
export function referencePlan(source: C.Sha1, floor: number): C.PlanGeometry {
  const of = referenceOverlay().floors[floor]!;
  const items: C.PlanGeometry['items'] = { key: [], layer: [], type: [], first: [], count: [], sig: [], rsig: [], eid: [] };
  const pts: number[] = [];
  let n = 0;
  const add = (layer: string, type: number, ps: Vec2[]) => {
    const key = (0x100 + n++).toString(16).toUpperCase();
    items.key.push(key); items.layer.push(LAYERS.indexOf(layer)); items.type.push(type); items.first.push(pts.length / 2);
    items.count.push(ps.length); items.sig.push(hex12(`${floor}:${key}`)); items.rsig.push(''); items.eid.push(-1);
    for (const [x, y] of ps) pts.push(Math.round(x * 100), Math.round(y * 100));
  };
  for (const p of of.parts) if (LAYER_OF[p.kind] && p.o.length >= 3) add(LAYER_OF[p.kind]!, 1, p.o);
  for (const s of of.stairs ?? []) if (s.outline.length >= 3) add('S-STRS', 1, s.outline);
  for (const o of of.openings) add('A-DOOR', 0, [o.a, o.b]);
  for (const r of of.rooms) add('A-AREA-IDEN', 4, [[r.x, r.y]]);
  if (floor === 0) {
    // the door finder's round: the door symbol (its arc), the two lines across its span, the armchair (MOCK_DOOR)
    add('A-DOOR', 0, doorArc());
    for (const [a, b] of MOCK_DOOR.across) add('A-WALL', 0, [a, b]);
    add('A-WALL', 1, MOCK_DOOR.armchair);
  }
  return { format: 'plan-geometry/1', source, units: 'mm', origin: [0, 0], quantum: 0.01, layers: LAYERS.slice(), items, elementIds: [], pts };
}

/** The keys of the mock's door symbol, its lines across and the armchair on the reference ground floor's plan. */
export function doorKeys(): { symbol: string[]; across: string[]; armchair: string } {
  const k = referencePlan('0'.repeat(40), 0).items.key;
  const n = k.length;
  return { symbol: [k[n - 4]!], across: [k[n - 3]!, k[n - 2]!], armchair: k[n - 1]! };
}

/** A drawing read that matches the reference plan (layers with their item counts; no level tags, one area). */
export function referenceDrawing(source: { sha1: C.Sha1; name: string }, plan: C.PlanGeometry): C.DrawingRead {
  const xs = plan.pts.filter((_, i) => i % 2 === 0).map(v => v / 100), ys = plan.pts.filter((_, i) => i % 2 === 1).map(v => v / 100);
  const ext: C.Bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const layer = (name: string, li: number): C.LayerRead => {
    const mine = plan.items.layer.map((l, i) => (l === li ? i : -1)).filter(i => i >= 0);
    const texts = mine.filter(i => plan.items.type[i] === 4).length;
    return {
      name, normalised: name, state: { on: true, frozen: false, locked: false, plot: true }, linetype: 'Continuous', colour: 7,
      items: mine.length, byType: { LWPOLYLINE: mine.length - texts, ...(texts ? { TEXT: texts } : {}) }, inBlocks: 0,
      closedShapes: mine.filter(i => plan.items.type[i] === 1).length, solidHatches: 0, hatchPatterns: {}, length: mine.length * 3,
      doorArcs: 0, doorArcsWithLeaf: 0, texts, inserts: 0, topBlocks: [], linetypes: {}, pairs: { glassLike: 0, wallLike: 0 },
      extents: mine.length ? ext : null,
    };
  };
  return {
    format: 'drawing-read/1', source: { sha1: source.sha1, name: source.name }, reader: { version: 'mock', seconds: 0.1, peakMemoryMB: null },
    dxf: { acadVersion: 'AC1032', insUnits: 4, auditErrors: 0, auditFixes: 0 },
    units: { declared: 'mm', votes: { mm: 3, cm: 0, m: 0, in: 0, ft: 0 }, dimensionMedian: null, used: 'mm', verdict: 'agree', note: '' },
    extents: ext,
    counts: { items: plan.items.key.length, byType: { LWPOLYLINE: plan.items.key.length }, dimensions: 0 },
    layers: plan.layers.map(layer),
    blocks: [],
    texts: [],
    levelTags: [],
    gridLabels: [],
    areas: [{ id: 'a1', bbox: [ext[0] - 1, ext[1] - 1, ext[2] + 1, ext[3] + 1], items: plan.items.key.length, wallItems: 4, looks: 'plan' }],
  };
}

/** Suggestions for the reference layers: the reference settings' roles, "by name". */
export function referenceSuggestions(): Record<string, C.LayerSuggestion> {
  const roles = referenceSettings().layers;
  const out: Record<string, C.LayerSuggestion> = {};
  for (const n of LAYERS) {
    const role = roles[n] ?? 'other';
    out[n] = { role, from: role === 'other' ? 'default' : 'name', evidence: [`named like a ${role} layer: ${n}`] };
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- the overlay
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sameEnds = (a: Vec2, b: Vec2, c: Vec2, d: Vec2, tol: number) =>
  (dist(a, c) <= tol && dist(b, d) <= tol) || (dist(a, d) <= tol && dist(b, c) <= tol);

/** The reference overlay for a build of the reference building: floors and sources re-keyed to the settings', the
 *  fixes of the settings applied the simple way (see the top of the file). */
export function roomsOverlayFor(given: C.BuildSettings, sourceFloor: (sha1: string) => number): C.BuildOverlay {
  // the door finder's round (DR-3.5.2 - 3.5.3): a room fix whose memory names another source than its floor's (a
  // re-upload) is held back, not applied, and flagged below; every other fix is applied as before
  const sourceOf = new Map(given.floors.map(f => [f.key, f.source]));
  const heldBack = (r: C.RoomFix) => !!r.of && r.of.source !== sourceOf.get(r.floor);
  const settings: C.BuildSettings = { ...given, fixes: { ...given.fixes, rooms: (given.fixes.rooms ?? []).filter(r => !heldBack(r)) } };
  const ref = referenceOverlay();
  const floors: C.OverlayFloor[] = [];
  const keyMap = new Map<string, string>();
  for (const f of settings.floors) {
    const i = sourceFloor(f.source);
    const of = ref.floors[i];
    if (!of) continue;
    keyMap.set(of.key, f.key);
    floors.push({
      ...of, key: f.key, source: f.source, area: f.area,
      setAside: settings.fixes.setAside.filter(s => s.floor === f.key).map(s => s.key),
    });
  }
  let flags = ref.flags.filter(g => g.floor === null || keyMap.has(g.floor)).map(g => ({
    ...g, floor: g.floor === null ? null : keyMap.get(g.floor)!, id: g.floor === null ? g.id : g.id.replace(`:${g.floor}:`, `:${keyMap.get(g.floor)}:`),
  }));
  const gone = new Set<string>();
  for (const of of floors) {
    const fl = flags.filter(g => g.floor === of.key);
    // closing lines and removed closings
    const closings = (of.closings ?? []).filter(c => !(settings.fixes.closings ?? []).some(x => x.floor === of.key && x.use === 'none' && c.kind !== 'staff' && sameEnds(x.a, x.b, c.a, c.b, 0.3)));
    (settings.fixes.closings ?? []).forEach((x, i) => { if (x.floor === of.key && x.use === 'line') closings.push({ kind: 'staff', a: x.a, b: x.b, fix: i }); });
    for (const g of fl) {
      if (g.kind === 'doorway' && g.ref.a && g.ref.b && !closings.some(c => c.kind === 'doorway' && sameEnds(c.a, c.b, g.ref.a!, g.ref.b!, 0.3))) gone.add(g.id);
    }
    of.closings = closings;
    // unfloored areas: "it is outdoors" answers one, a closing line across its mouth or "floor here" floors it
    const unfloored = (of.unfloored ?? []).map(u => ({ ...u }));
    const keep: typeof unfloored = [];
    for (const u of unfloored) {
      const ring = flat(u.o);
      const inside = (p: Vec2) => ringContains(ring, p[0], p[1]);
      const fixes = (settings.fixes.rooms ?? []).filter(r => r.floor === of.key && inside(r.at));
      const closed = !!u.mouth && closings.some(c => c.kind === 'staff' && sameEnds(c.a, c.b, u.mouth![0], u.mouth![1], 0.6));
      if (closed || fixes.some(r => r.slab === 'floor')) {
        for (const g of fl) if (g.kind === 'slab-gap' && g.ref.a && u.mouth && sameEnds(g.ref.a, g.ref.b!, u.mouth[0], u.mouth[1], 0.05)) gone.add(g.id);
        continue;
      }
      if (fixes.some(r => r.slab === 'none')) {
        u.answered = true;
        for (const g of fl) if (g.kind === 'slab-gap' && g.at && inside(g.at)) gone.add(g.id);
        if (u.mouth) for (const g of fl) if (g.kind === 'slab-gap' && g.ref.a && sameEnds(g.ref.a, g.ref.b!, u.mouth[0], u.mouth[1], 0.05)) gone.add(g.id);
      }
      keep.push(u);
    }
    of.unfloored = keep;
    // RR (CODE-1 + BRK-2): "It is floor" on a cut X hole: a 'floor here' room fix inside an X shaft or void keeps it as
    // floor (the hole, its ring in the plate and its flag go), as build/slabs.py cut_slab does
    const floorFixes = (settings.fixes.rooms ?? []).filter(r => r.floor === of.key && r.slab === 'floor');
    const keptX = (h: { what: string; o: Vec2[] }) => (h.what === 'shaft' || h.what === 'void')
      && floorFixes.some(r => ringContains(flat(h.o), r.at[0], r.at[1]));
    for (const h of (of.holes ?? []).filter(keptX)) {
      const at = floorFixes.find(r => ringContains(flat(h.o), r.at[0], r.at[1]))!.at;
      of.slabs = of.slabs.map(sl => ({ ...sl, h: sl.h.filter(ring => !ringContains(flat(ring), at[0], at[1])) }));
      for (const g of fl) {
        if (g.kind === 'hole-skipped' && g.severity === 'info' && g.bbox && at[0] >= g.bbox[0] && at[0] <= g.bbox[2] && at[1] >= g.bbox[1] && at[1] <= g.bbox[3]) gone.add(g.id);
      }
    }
    // rooms: a name, no ceiling, no floor here (a hole)
    const holes = (of.holes ?? []).filter(h => !keptX(h));
    of.spaces = (of.spaces ?? []).map(s => {
      const r = (settings.fixes.rooms ?? []).find(x => x.floor === of.key && polyContains(flat(s.o), s.h.map(flat), x.at[0], x.at[1]));
      if (!r) return s;
      if (r.slab === 'none') holes.push({ what: 'no floor', o: s.o, h: s.h });
      return { ...s, name: r.name ?? s.name, names: r.name ? [r.name] : s.names, ceiling: r.ceiling === 'none' ? false : s.ceiling, source: s.source };
    });
    of.holes = holes;
    // stairs: kept as lines, or climbed (from the picked bottom)
    of.stairs = (of.stairs ?? []).map(st => {
      const ring = flat(st.outline);
      const fx = (settings.fixes.stairs ?? []).find(x => x.floor === of.key && ringContains(ring, x.at[0], x.at[1]));
      if (!fx) return st;
      if (fx.use === 'lines') return { ...st, state: 'lines' as const, why: 'kept by staff', walk: null, bottom: null, to: null };
      if (fx.bottom || fx.use === 'climb') {
        const bottom = fx.bottom ?? st.bottom ?? st.outline[0]!;
        const far = st.outline.reduce((a, p) => (dist(p, bottom) > dist(a, bottom) ? p : a), st.outline[0]!);
        for (const g of fl) if (g.kind === 'stair' && g.ref.stair === st.id) gone.add(g.id);
        return { ...st, state: 'climb' as const, why: null, text: null, walk: st.walk ?? [bottom, far], bottom: st.bottom ?? bottom };
      }
      return st;
    });
  }
  flags = flags.filter(g => !gone.has(g.id));
  flags.push(...doorsRound(given, floors, sourceFloor, heldBack));
  return { format: 'build-overlay/1', floors, flags };
}

// ------------------------------------------------------------------------------------- the door finder's second round
const mid = (a: Vec2, b: Vec2): Vec2 => [Math.round(((a[0] + b[0]) / 2) * 1000) / 1000, Math.round(((a[1] + b[1]) / 2) * 1000) / 1000];
const nearSeg = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
};
const WALL_KINDS = new Set(['wall', 'lintel', 'sill', 'parapet', 'column']);
/** Within 0.3 m of a wall part (inside it, or that near its edge): where the builder finds a wall to cut (DR-3.2.6). */
function nearWall(of: C.OverlayFloor, p: Vec2): boolean {
  return of.parts.some(part => {
    if (!WALL_KINDS.has(part.kind) || part.o.length < 3) return false;
    if (polyContains(flat(part.o), part.h.map(flat), p[0], p[1])) return true;
    return part.o.some((q, i) => nearSeg(p, q, part.o[(i + 1) % part.o.length]!) <= 0.3);
  });
}
const covers = (a: Vec2, b: Vec2, f: { a: Vec2; b: Vec2 }) => nearSeg(a, f.a, f.b) <= 0.3 && nearSeg(b, f.a, f.b) <= 0.3;
const names = (xs: readonly string[]) => new Set(xs.map(n => n.toLowerCase()));
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(x => b.has(x));

/** The round's flags of a build of the reference building, and its openings: the door symbol (v2), the doors and windows
 *  added by hand (any finder), the loose furniture (v2, A-WALL declared), the room fixes held back (any finder). */
function doorsRound(s: C.BuildSettings, floors: C.OverlayFloor[], sourceFloor: (sha1: string) => number, heldBack: (r: C.RoomFix) => boolean): C.Flag[] {
  const out: C.Flag[] = [];
  const v2 = s.options.openings === 'v2';
  const keys = doorKeys();
  for (const of of floors) {
    const ground = sourceFloor(of.source) === 0;
    const aside = new Set(s.fixes.setAside.filter(r => r.floor === of.key).map(r => r.key));
    const added = (s.fixes.addedOpenings ?? []).map((a, index) => ({ a, index })).filter(x => x.a.floor === of.key);
    of.openings = [...of.openings];
    // the doors and windows added by hand (DR-3.2.6): cut where a wall stands, as <floor>-A<nn>, fixed
    let n = 0;
    for (const { a, index } of added) {
      if (nearWall(of, mid(a.a, a.b))) {
        n++;
        of.openings.push({ id: `${of.key}-A${String(n).padStart(2, '0')}`, kind: a.kind, a: a.a, b: a.b, flagged: false, fixed: true });
      } else {
        const m = mid(a.a, a.b);
        out.push({
          id: `fix-unmatched:${of.key}:${hex12(`added:${index}:${m.join(',')}`)}`, kind: 'fix-unmatched', floor: of.key, severity: 'check',
          title: 'An added opening finds no wall',
          detail: `The ${a.kind} added by hand at (${m[0].toFixed(2)}, ${m[1].toFixed(2)}) crosses no wall within 0.3 m: it is not built, and kept in the settings until you drop it.`,
          at: m, bbox: [Math.min(a.a[0], a.b[0]), Math.min(a.a[1], a.b[1]), Math.max(a.a[0], a.b[0]), Math.max(a.a[1], a.b[1])], ref: { fix: index },
        });
      }
    }
    if (v2 && ground) {
      // the door symbol (DR-3.2): gone when "Not a door" set its items aside; found when its lines across are set aside;
      // answered when a door added by hand covers its span
      const notDoor = keys.symbol.every(k => aside.has(k));
      const found = keys.across.every(k => aside.has(k));
      const answered = added.some(x => covers(MOCK_DOOR.hinge, MOCK_DOOR.closed, x.a));
      if (found && !notDoor) {
        of.openings.push({ id: `${of.key}-003`, kind: 'door', a: MOCK_DOOR.hinge, b: MOCK_DOOR.closed, flagged: false, fixed: false });
      } else if (!notDoor && !answered) {
        const at = MOCK_DOOR_AT;
        out.push({
          id: `door-symbol:${of.key}:${hex12(`swing:${keys.symbol.join(',')}:${at.join(',')}`)}`, kind: 'door-symbol', floor: of.key, severity: 'info',
          title: DOOR_SYMBOL_TITLE.swing,
          detail: `A swing of 0.90 m on layer A-DOOR, with no leaf, stands in a wall with no opening found beside it: ${DOOR_REASON_TEXT['no-leaf']}. `
            + 'Set aside the 2 lines across it, add a door here, or, if it is no door, set it aside.',
          at, bbox: [at[0] - 1.5, at[1] - 1.5, at[0] + 1.5, at[1] + 1.5],
          ref: { keys: keys.symbol.slice(), a: MOCK_DOOR.hinge, b: MOCK_DOOR.closed, across: keys.across.slice() },
        });
      }
      // the loose furniture (DR-3.7.3): A-WALL declared
      if ((s.wallsWithFurniture ?? []).includes('A-WALL') && !aside.has(keys.armchair)) {
        const box = MOCK_DOOR.armchair;
        out.push({
          id: `loose-furniture:${of.key}:${hex12(`A-WALL:${keys.armchair}`)}`, kind: 'loose-furniture', floor: of.key, severity: 'info',
          title: 'Door finder 2 read 1 item of layer A-WALL as loose furniture, not walls',
          detail: 'It touches no wall fill, column or door, so it is not built as a wall. Select it to check.',
          at: null, bbox: [box[0]![0] - 1, box[0]![1] - 1, box[2]![0] + 1, box[2]![1] + 1], ref: { keys: [keys.armchair] },
        });
      }
    }
    // the room fixes held back (DR-3.5.3): flagged where they are, with the room it lands in now and, when exactly one
    // room has the names it was made for and a fitting area, a point in that room
    (s.fixes.rooms ?? []).forEach((r, index) => {
      if (r.floor !== of.key || !heldBack(r) || !r.of) return;
      const here = (of.spaces ?? []).find(sp => polyContains(flat(sp.o), sp.h.map(flat), r.at[0], r.at[1])) ?? null;
      const want = names(r.of.names);
      const fits = (sp: NonNullable<C.OverlayFloor['spaces']>[number]) => Math.abs(sp.area - r.of!.area) <= Math.max(0.15 * r.of!.area, 0.5);
      const twins = want.size ? (of.spaces ?? []).filter(sp => sameSet(names(sp.names), want) && fits(sp)) : [];
      const to = twins.length === 1 ? insideOf(twins[0]!.o, twins[0]!.h) : null;
      const was = `${r.of.area.toFixed(1)} m²${r.of.names.length ? ` named ${r.of.names.join(', ')}` : ''}`;
      const now = here ? `a room of ${here.area.toFixed(1)} m²${here.names.length ? ` named ${here.names.join(', ')}` : ''}` : 'no room';
      out.push({
        id: `room-fix-moved:${of.key}:${hex12(`${index}:${r.at.join(',')}`)}`, kind: 'room-fix-moved', floor: of.key, severity: 'check',
        title: 'A room fix lands in a different room',
        detail: `Made for a room of ${was}; here it lands in ${now} (has the drawing moved?). It is not applied until you keep it, move it or remove it.`,
        at: [r.at[0], r.at[1]], bbox: null, ref: { ...(here ? { room: here.id } : {}), ...(to ? { a: to } : {}) },
      });
    });
  }
  return out;
}

/** A room fix made for the reference KITCHEN (19.7 m2) on a re-upload (its memory names another source), standing in the
 *  LIVING room: the mock holds it back and raises its room-fix-moved card, with "Move it to KITCHEN (19.7 m²)". */
export function movedKitchenFix(floor = 'ground'): C.RoomFix {
  const g = referenceOverlay().floors[0]!;
  const kitchen = g.spaces!.find(sp => sp.id === 'ground-R002')!;
  const living = g.spaces!.find(sp => sp.id === 'ground-R001')!;
  const at = insideOf(living.o, living.h);
  const c = insideOf(kitchen.o, kitchen.h);
  return { floor, at: [Math.round(at[0] * 1000) / 1000, Math.round(at[1] * 1000) / 1000], name: null, slab: 'auto', ceiling: 'none',
    of: { area: kitchen.area, names: ['KITCHEN'], c: [Math.round(c[0] * 1000) / 1000, Math.round(c[1] * 1000) / 1000], source: 'f'.repeat(40) } };
}

/** A point inside a reference room or area (sheet m), for tests. */
export function insideOf(o: Vec2[], h: Vec2[][] = []): [number, number] {
  return insidePoint(flat(o), h.map(flat)) ?? [o[0]![0], o[0]![1]];
}
