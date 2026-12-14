// Finishes per room (step FV2, docs/fv/FV-DESIGN.md FV-3.5): the overlays, the lenient read of the record's member, and the
// room and face pick. Owner: FV2 (the main session, 14 Dec 2026).
//   Overlays  one group `<key> finishes` in each floor group with merged meshes per finish: the floors (the room's rings,
//             level + 3 mm, facing up), the ceilings (at the room's ceilingZ, facing down) and the wall pieces (a quad per
//             piece, 2 mm into the room, facing it). One MeshStandardMaterial per finish key, shared by every floor
//             (polygonOffset -2 as the plan pictures); a texture tiles at its real size (UVs in metres, repeat 1 / size).
//             Never colliders, walkables or in any pick list but the room pick below.
//   Shows     floors with the Plates tick; ceilings in Walk and Ghost with the Ceilings tick (as core/visibility.ts shows
//             the built ceilings); wall pieces always; nothing while the build replay is in its settings or plays (as the
//             models). Wall pieces follow the floor's wall height (Build settings): a room without a ceiling scales them by
//             H / H0 about the floor level (as the walls), a room with one keeps them and cuts them at H.
//   Matching  scene/match.ts (finish-match.cases.json): the rooms' rows from the library's name rules, the record's entries
//             over them; a key the library lacks counts as absent (M10). No surfaces, no library or finishes off: nothing.
//   Pick      staff, Orbit, a plain left click (as the furniture's: under 4 px of travel, not a double-click, no Shift or Alt,
//             the replay not running, the Camera panel closed): the nearest of the shown floors' plates, their walls and the
//             wall pieces. A wall piece gives its face; a plate the room that contains the point. `roompick` carries the
//             room's key `at` (and the face's `at` and `n`), drawing frame, as the record's entries want them.
import {
  BufferGeometry, Color, Float32BufferAttribute, FrontSide, Group, Mesh, MeshStandardMaterial, Path, Raycaster,
  RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, Texture, Vector2, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  FaceFinish, Finishes, FinishFace, FinishRoom, FloorRecord, LibraryMaterialView, NameRule, RoomFinish, Vec2,
  ViewerContext, ViewerLibrary,
} from '../contracts';
import { needsCors } from '../core/pictures';
import { matchFinishes, roomIndexOf, type FinishMatch } from './match';

/** The floor overlay's height above the floor level (FV-3.3: level + 3 mm). */
export const FLOOR_LIFT = 0.003;
/** The wall pieces stand this far into the room (in front of the wall's own face). */
export const WALL_LIFT = 0.002;
/** The record's limits (FV-3.4). */
export const MAX_ROOM_ENTRIES = 500, MAX_FACE_ENTRIES = 1000;
/** A click is a pick only when the pointer moved less than this between down and up (px; the furniture's CLICK_SLOP). */
const CLICK_SLOP = 4;
const MIN_PIECE = 0.001;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]);
const word = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const COLOUR = /^#[0-9a-f]{6}$/;

/**
 * The record's `finishes`, read leniently: null unless `on` is true; odd entries dropped, a room entry naming no finish
 * dropped, at most 500 rooms and 1,000 faces, members in the contract's order. Keys the library lacks are KEPT (M10: they
 * count as absent when shown, and come back if the library gains them).
 */
export function finishesOf(raw: unknown): Finishes | null {
  if (!isObj(raw) || raw.on !== true) return null;
  const rooms: RoomFinish[] = [], faces: FaceFinish[] = [];
  for (const e of Array.isArray(raw.rooms) ? raw.rooms : []) {
    if (rooms.length >= MAX_ROOM_ENTRIES) break;
    if (!isObj(e) || !word(e.floor) || !pair(e.at)) continue;
    const r: RoomFinish = { floor: e.floor, at: [e.at[0], e.at[1]] };
    if (word(e.floorFinish)) r.floorFinish = e.floorFinish;
    if (word(e.wallFinish)) r.wallFinish = e.wallFinish;
    if (word(e.ceilingFinish)) r.ceilingFinish = e.ceilingFinish;
    if (r.floorFinish !== undefined || r.wallFinish !== undefined || r.ceilingFinish !== undefined) rooms.push(r);
  }
  for (const e of Array.isArray(raw.faces) ? raw.faces : []) {
    if (faces.length >= MAX_FACE_ENTRIES) break;
    if (!isObj(e) || !word(e.floor) || !pair(e.at) || !pair(e.n) || !word(e.finish)) continue;
    if (!(Math.hypot(e.n[0], e.n[1]) > 0)) continue;
    faces.push({ floor: e.floor, at: [e.at[0], e.at[1]], n: [e.n[0], e.n[1]], finish: e.finish });
  }
  const out: Finishes = { on: true };
  if (rooms.length) out.rooms = rooms;
  if (faces.length) out.faces = faces;
  return out;
}

const ringOf = (v: unknown): [number, number][] | null =>
  Array.isArray(v) && v.length >= 3 && v.every(pair) ? (v as [number, number][]).map(p => [p[0], p[1]]) : null;

function faceOfRaw(v: unknown): FinishFace | null {
  if (!isObj(v) || !pair(v.at) || !pair(v.n) || !pair(v.a) || !pair(v.b) || !Array.isArray(v.pieces)) return null;
  const pieces: [number, number, number, number][] = [];
  for (const p of v.pieces) {
    if (!Array.isArray(p) || p.length !== 4 || !p.every(num)) return null;
    pieces.push([p[0] as number, p[1] as number, p[2] as number, p[3] as number]);
  }
  return { at: [v.at[0], v.at[1]], n: [v.n[0], v.n[1]], a: [v.a[0], v.a[1]], b: [v.b[0], v.b[1]], pieces };
}

/**
 * The version's finish surfaces (finish-surfaces/1, the API's surfaces.py), read leniently: the rooms of known floors whose
 * every part reads; a room with an odd face is left out whole (its face indexes are the feature walls' keys).
 */
export function surfacesOf(raw: unknown, floors: ReadonlySet<string>): FinishRoom[] {
  if (!isObj(raw) || raw.format !== 'finish-surfaces/1' || !Array.isArray(raw.rooms)) return [];
  const out: FinishRoom[] = [];
  for (const r of raw.rooms) {
    if (!isObj(r) || !word(r.id) || !word(r.floor) || !floors.has(r.floor) || typeof r.name !== 'string' || !pair(r.at)) continue;
    const o = ringOf(r.o);
    const h = Array.isArray(r.h) ? r.h.map(ringOf) : null;
    if (!o || !h || h.some(x => x === null)) continue;
    if (!(r.ceilingZ === null || num(r.ceilingZ)) || !Array.isArray(r.faces)) continue;
    const faces = r.faces.map(faceOfRaw);
    if (faces.some(f => f === null)) continue;
    out.push({ id: r.id, floor: r.floor, name: r.name, at: [r.at[0], r.at[1]], o, h: h as [number, number][][],
      ceilingZ: r.ceilingZ as number | null, faces: faces as FinishFace[] });
  }
  return out;
}

/** The library's finishes by key (a colour '#rrggbb' and a roughness 0 - 1; a texture only with a URL and a real size). */
export function materialsOf(lib: ViewerLibrary | null | undefined): Map<string, LibraryMaterialView> {
  const out = new Map<string, LibraryMaterialView>();
  for (const m of Array.isArray(lib?.materials) ? lib!.materials : []) {
    if (!isObj(m) || !word(m.key) || out.has(m.key) || typeof m.colour !== 'string' || !COLOUR.test(m.colour)) continue;
    const roughness = num(m.roughness) ? Math.min(1, Math.max(0, m.roughness)) : 0.9;
    const t = m.texture;
    const texture = isObj(t) && typeof t.url === 'string' && t.url.trim() && num(t.width) && t.width > 0 && num(t.height) && t.height > 0
      ? { url: t.url, width: t.width, height: t.height } : undefined;
    out.set(m.key, { key: m.key, name: typeof m.name === 'string' ? m.name : m.key, colour: m.colour, roughness, ...(texture ? { texture } : {}) });
  }
  return out;
}

/** The library's name rules, read leniently (words lower case; finishes as keys). */
export function rulesOf(lib: ViewerLibrary | null | undefined): NameRule[] {
  const out: NameRule[] = [];
  for (const r of Array.isArray(lib?.nameRules) ? lib!.nameRules : []) {
    if (!isObj(r) || !Array.isArray(r.words)) continue;
    const rule: NameRule = { words: r.words.filter((w): w is string => typeof w === 'string' && w.length > 0).map(w => w.toLowerCase()) };
    if (word(r.floor)) rule.floor = r.floor;
    if (word(r.walls)) rule.walls = r.walls;
    if (word(r.ceiling)) rule.ceiling = r.ceiling;
    out.push(rule);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------ geometry
/** A room's floor (up) or ceiling (down) as a flat shape at height y (floor-group coordinates). UVs: metres. */
export function flatGeometry(o: readonly Vec2[], h: readonly (readonly Vec2[])[], y: number, down: boolean): BufferGeometry {
  const s = down ? -1 : 1;                                    // a ceiling is drawn mirrored, then turned face down
  const shape = new Shape(o.map(p => new Vector2(p[0], s * p[1])));
  for (const ring of h) shape.holes.push(new Path(ring.map(p => new Vector2(p[0], s * p[1]))));
  const g = new ShapeGeometry(shape);
  g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);               // model y -> three -z either way
  g.translate(0, y, 0);
  return g;
}

/** What a wall piece's height becomes at wall height H: scaled by H / H0 (no ceiling) or cut at H (a ceiling). */
export type ZRule = (z: number) => number;

/** The wall pieces of some faces as quads facing the room (non-indexed; normals, UVs: metres along the face and up). */
export function wallGeometry(faces: readonly { face: FinishFace; z: ZRule }[], level: number): BufferGeometry | null {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const { face, z } of faces) {
    const ax = face.a[0], ay = face.a[1], len = Math.hypot(face.b[0] - ax, face.b[1] - ay);
    const nl = Math.hypot(face.n[0], face.n[1]);
    if (!(len > 0) || !(nl > 0)) continue;
    const dx = (face.b[0] - ax) / len, dy = (face.b[1] - ay) / len, nx = face.n[0] / nl, ny = face.n[1] / nl;
    // (B - A) x (D - A) in three is (dy, 0, dx) along the face: it faces into the room when that meets the inward normal
    const inward = dy * nx - dx * ny > 0;
    for (const [s0, s1, z0r, z1r] of face.pieces) {
      const z0 = z(z0r), z1 = z(z1r);
      if (!(s1 - s0 > MIN_PIECE) || !(z1 - z0 > MIN_PIECE)) continue;
      const x0 = ax + dx * s0 + nx * WALL_LIFT, y0 = ay + dy * s0 + ny * WALL_LIFT;
      const x1 = ax + dx * s1 + nx * WALL_LIFT, y1 = ay + dy * s1 + ny * WALL_LIFT;
      const A = [x0, level + z0, -y0, s0, z0], B = [x1, level + z0, -y1, s1, z0];
      const C = [x1, level + z1, -y1, s1, z1], D = [x0, level + z1, -y0, s0, z1];
      const tris = inward ? [A, B, D, B, C, D] : [A, D, B, B, D, C];
      for (const v of tris) {
        pos.push(v[0]!, v[1]!, v[2]!);
        nor.push(nx, 0, -ny);
        uv.push(v[3]!, v[4]!);
      }
    }
  }
  if (!pos.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------------------------------------------------ module
export interface FinishesPart {
  /** The record's finishes (already read by finishesOf); null = off. Redraws. */
  set(f: Finishes | null): void;
  get(): Finishes | null;
  /** The library changed (materials, name rules): redraws. */
  setLibrary(lib: ViewerLibrary | null): void;
  /** The current matching (null: off, or no surfaces). */
  match(): FinishMatch | null;
  /** The rooms read from the version's surfaces (the night lamps' spots use them). */
  readonly rooms: readonly FinishRoom[];
}

interface FloorOverlay { f: FloorRecord; group: Group; floors: Mesh[]; ceilings: Mesh[]; walls: Mesh[] }

export function createFinishes(ctx: ViewerContext, staff: boolean): FinishesPart {
  const floorKeys = new Set(ctx.floors.map(f => f.key));
  const rooms = surfacesOf(ctx.project.surfaces, floorKeys);
  const offset = ctx.model.offset;
  let finishes: Finishes | null = null;
  let library = materialsOf(ctx.project.library), rules = rulesOf(ctx.project.library);
  let matched: FinishMatch | null = null;
  /** The wall height each floor's pieces were last drawn at (Build settings; the model's at first). */
  const heightNow = (f: FloorRecord): number => { const H = ctx.heights?.settings[f.key]?.height; return num(H) && H > 0 ? H : f.wallHeight; };
  const drawnAt = new Map<string, number>();

  // ---- materials: one per finish key, shared; textures load as the plan pictures do
  const mats = new Map<string, MeshStandardMaterial>();
  const textures: { tex: Texture; img: HTMLImageElement | null }[] = [];
  let maxAniso = 1;
  try { maxAniso = ctx.renderer.capabilities.getMaxAnisotropy(); } catch { /* a stub renderer */ }
  function materialOf(key: string): MeshStandardMaterial | null {
    const m = library.get(key);
    if (!m) return null;
    let mat = mats.get(key);
    if (mat) return mat;
    mat = new MeshStandardMaterial({
      color: new Color(m.colour), roughness: m.roughness, metalness: 0, side: FrontSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    mat.name = `finish:${key}`;
    mats.set(key, mat);
    if (m.texture && typeof Image !== 'undefined') loadTexture(mat, m.texture);
    return mat;
  }
  function loadTexture(mat: MeshStandardMaterial, t: { url: string; width: number; height: number }): void {
    const tex = new Texture();
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set(1 / t.width, 1 / t.height);
    tex.anisotropy = maxAniso;
    const img = new Image();
    const entry = { tex, img: img as HTMLImageElement | null };
    textures.push(entry);
    img.onload = () => {
      img.onload = img.onerror = null;
      if (ctx.disposer.disposed || [...mats.values()].indexOf(mat) < 0) return;   // dropped since (the library changed)
      tex.image = img;
      tex.needsUpdate = true;
      mat.map = tex;
      mat.color.set(0xffffff);                                 // the photo carries the colour
      mat.needsUpdate = true;
    };
    img.onerror = () => {
      img.onload = img.onerror = null;
      if (!ctx.disposer.disposed) console.warn(`[viewer] a finish's texture could not be read: ${mat.name.slice(7)}`);
    };
    if (needsCors(t.url)) img.crossOrigin = 'anonymous';
    img.src = t.url;
  }
  function dropMaterials(): void {
    for (const e of textures) {
      if (e.img) { e.img.onload = e.img.onerror = null; e.img.removeAttribute('src'); }
      e.tex.dispose();
    }
    textures.length = 0;
    for (const m of mats.values()) m.dispose();
    mats.clear();
  }

  // ---- the overlays
  const overlays: FloorOverlay[] = [];
  function clear(): void {
    for (const o of overlays) {
      o.f.group.remove(o.group);
      for (const m of [...o.floors, ...o.ceilings, ...o.walls]) m.geometry.dispose();
    }
    overlays.length = 0;
  }
  function meshOf(g: BufferGeometry, mat: MeshStandardMaterial, name: string, f: FloorRecord, part: string): Mesh {
    const mesh = new Mesh(g, mat);
    mesh.name = name;
    mesh.userData = { finishes: part, floor: f.key };
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
  /** Geometries grouped by material key, merged into one mesh each. */
  function merged(byKey: Map<string, BufferGeometry[]>, f: FloorRecord, part: string): Mesh[] {
    const out: Mesh[] = [];
    for (const [key, geos] of byKey) {
      const mat = materialOf(key);
      const g = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
      if (geos.length > 1) for (const x of geos) x.dispose();
      if (!mat || !g) { g?.dispose(); continue; }
      out.push(meshOf(g, mat, `${f.key} finishes ${part} ${key}`, f, part));
    }
    return out;
  }
  const push = (m: Map<string, BufferGeometry[]>, key: string, g: BufferGeometry) => { const l = m.get(key); if (l) l.push(g); else m.set(key, [g]); };
  function zRule(room: FinishRoom, f: FloorRecord): ZRule {
    const H = heightNow(f), H0 = f.wallHeight;
    if (room.ceilingZ !== null) return z => Math.min(z, H);
    const k = H0 > 0 ? H / H0 : 1;
    return z => z * k;
  }
  function wallsOf(f: FloorRecord): Mesh[] {
    drawnAt.set(f.key, heightNow(f));
    const byKey = new Map<string, { face: FinishFace; z: ZRule }[]>();
    rooms.forEach(r => {
      if (r.floor !== f.key || !matched) return;
      const shows = matched.rooms[r.id];
      const z = zRule(r, f);
      r.faces.forEach((face, i) => {
        const key = matched!.faces[`${r.id}#${i}`] ?? shows?.walls ?? null;
        if (!key || !library.has(key)) return;
        const l = byKey.get(key);
        if (l) l.push({ face, z }); else byKey.set(key, [{ face, z }]);
      });
    });
    const out: Mesh[] = [];
    for (const [key, faces] of byKey) {
      const g = wallGeometry(faces, f.modelLevel), mat = materialOf(key);
      if (!g || !mat) { g?.dispose(); continue; }
      out.push(meshOf(g, mat, `${f.key} finishes walls ${key}`, f, 'walls'));
    }
    return out;
  }
  function draw(): void {
    clear();
    matched = finishes && rooms.length ? matchFinishes(rooms, offset, rules, finishes, new Set(library.keys())) : null;
    if (!matched) return;
    for (const f of ctx.floors) {
      const floorsBy = new Map<string, BufferGeometry[]>(), ceilingsBy = new Map<string, BufferGeometry[]>();
      for (const r of rooms) {
        if (r.floor !== f.key) continue;
        const shows = matched.rooms[r.id];
        if (shows?.floor && library.has(shows.floor)) push(floorsBy, shows.floor, flatGeometry(r.o, r.h, f.modelLevel + FLOOR_LIFT, false));
        if (r.ceilingZ !== null && shows?.ceiling && library.has(shows.ceiling)) {
          push(ceilingsBy, shows.ceiling, flatGeometry(r.o, r.h, f.modelLevel + r.ceilingZ, true));
        }
      }
      const o: FloorOverlay = { f, group: new Group(), floors: merged(floorsBy, f, 'floor'), ceilings: merged(ceilingsBy, f, 'ceiling'), walls: wallsOf(f) };
      if (!o.floors.length && !o.ceilings.length && !o.walls.length) continue;
      o.group.name = `${f.key} finishes`;
      o.group.userData.finishes = true;
      o.group.add(...o.floors, ...o.ceilings, ...o.walls);
      for (const m of o.group.children) m.updateMatrix();
      f.group.add(o.group);
      overlays.push(o);
    }
    sync();
  }
  function redrawWalls(f: FloorRecord): void {
    const o = overlays.find(x => x.f === f);
    if (!o) return;
    for (const m of o.walls) { o.group.remove(m); m.geometry.dispose(); }
    o.walls = wallsOf(f);
    if (o.walls.length) o.group.add(...o.walls);
    for (const m of o.walls) m.updateMatrix();
    sync();
  }

  // ---- what shows
  const running = () => { const phase = ctx.replay?.phase; return phase === 'settings' || phase === 'play'; };
  function sync(): void {
    const t = ctx.visibility.toggles, off = running(), walkGhost = (ctx.modes?.mode ?? 'orbit') !== 'orbit';
    for (const o of overlays) {
      for (const m of o.floors) m.visible = !off && !!t.plates;
      for (const m of o.ceilings) m.visible = !off && !!t.ceilings && walkGhost;
      for (const m of o.walls) m.visible = !off;
    }
  }
  ctx.disposer.add(ctx.bus.on('toggles', () => sync()));
  ctx.disposer.add(ctx.bus.on('mode', () => sync()));
  ctx.disposer.add(ctx.bus.on('replayPhase', () => sync()));
  ctx.disposer.add(ctx.bus.on('settings', () => {
    for (const f of ctx.floors) if (drawnAt.has(f.key) && drawnAt.get(f.key) !== heightNow(f)) redrawWalls(f);
  }));
  ctx.disposer.add(() => { clear(); dropMaterials(); });

  // ---- the room and face pick (staff, Orbit)
  if (staff && rooms.length) {
    const ray = new Raycaster(), ndc = new Vector2();
    let press: { x: number; y: number; touch: boolean; moved: boolean } | null = null;
    const far = (e: PointerEvent) => !!press && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= CLICK_SLOP;
    const canvas = ctx.canvas;
    ctx.disposer.listen(canvas, 'pointerdown', e => { press = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', moved: false }; });
    ctx.disposer.listen(canvas, 'pointermove', e => { if (press && e.buttons && far(e)) press.moved = true; });
    ctx.disposer.listen(canvas, 'pointerup', e => { if (press && far(e)) press.moved = true; });
    ctx.disposer.listen(canvas, 'click', e => {
      const was = press;
      press = null;
      const m = ctx.modes;
      if (!m || m.mode !== 'orbit' || m.state.locked || m.state.camOpen || running()) return;
      if (e.detail >= 2 || e.button !== 0 || was?.touch || was?.moved || e.shiftKey || e.altKey) return;
      const at = pickAt(was ? was.x : e.clientX, was ? was.y : e.clientY);
      if (at) ctx.events.emit('roompick', at);
    });
    const showing = (o: Object3D): boolean => { for (let x: Object3D | null = o; x; x = x.parent) if (!x.visible) return false; return true; };
    function pickAt(clientX: number, clientY: number): { floor: string; at: Vec2; face?: { at: Vec2; n: Vec2 } } | null {
      const r = ctx.canvas.getBoundingClientRect();
      if (!(r.width > 0) || !(r.height > 0)) return null;
      ctx.camera.updateMatrixWorld();
      ray.setFromCamera(ndc.set((clientX - r.left) / r.width * 2 - 1, -(clientY - r.top) / r.height * 2 + 1), ctx.camera);
      ray.far = Infinity;
      const shown = ctx.floors.filter(f => showing(f.group));
      const walls = overlays.filter(o => shown.includes(o.f)).flatMap(o => o.walls.filter(w => w.visible));
      const targets: Object3D[] = shown.flatMap(f => [...f.walkables.filter(w => showing(w)), ...f.colliders]).concat(walls);
      const hit = ray.intersectObjects(targets, false)[0];
      if (!hit) return null;
      const piece = hit.object.userData.finishes === 'walls';
      const f = piece ? shown.find(x => x.key === hit.object.userData.floor) : shown.find(x => x.walkables.includes(hit.object as Mesh));
      if (!f) return null;                                       // a wall of the building: nothing behind it
      const px = hit.point.x, py = -hit.point.z;                 // model frame (x and z do not move with the level)
      if (piece) {
        let best: { room: FinishRoom; face: FinishFace } | null = null, bestD = Infinity;
        for (const room of rooms) {
          if (room.floor !== f.key) continue;
          for (const face of room.faces) {
            const d = segmentDistance(px, py, face.a, face.b);
            const faces = face.n[0] * ray.ray.direction.x - face.n[1] * ray.ray.direction.z < 0;   // the side seen
            if (faces && d < bestD) { best = { room, face }; bestD = d; }
          }
        }
        if (best && bestD < 0.05) return { floor: f.key, at: [best.room.at[0], best.room.at[1]], face: { at: [best.face.at[0], best.face.at[1]], n: [best.face.n[0], best.face.n[1]] } };
        return null;
      }
      const i = roomIndexOf(rooms, offset, f.key, [px + offset[0], py + offset[1]]);
      return i < 0 ? null : { floor: f.key, at: [rooms[i]!.at[0], rooms[i]!.at[1]] };
    }
  }

  return {
    set(next) { finishes = next; draw(); },
    get: () => finishes,
    setLibrary(lib) {
      library = materialsOf(lib);
      rules = rulesOf(lib);
      dropMaterials();
      draw();
    },
    match: () => matched,
    rooms,
  };
}

/** The distance of a point from a segment (model frame). */
export function segmentDistance(px: number, py: number, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
