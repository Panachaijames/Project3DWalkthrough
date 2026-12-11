// Step FV1 (docs/fv/FV-DESIGN.md FV-2.3 steps 2, 4, 5, 6): the model import's geometry. Main session, 11 Dec 2026.
//   * the footprint's smallest rectangle (convex hull, rotating edges), for squaring a model up;
//   * moving parts (scale, a turn about the vertical, a shift), merging parts of one material;
//   * slimming to a triangle number: the number shared out by part size (parts of 24 triangles or less kept whole), each
//     part welded at 0.1 mm and simplified by the meshoptimizer that three bundles (the WASM build three's own
//     SimplifyModifier uses), its grid-based "sloppy" pass only when the careful one cannot reach the number, normals
//     creased at 40 degrees (as furniture_test/bank_furnished/slim_models.mjs did);
//   * the check of a copy against the original: area-weighted points each way through a bounds tree (three-mesh-bvh), the
//     99.5th percentile distance, the bounding sides and the surface area.
// Plan coordinates where it matters: plan x = three x, plan y = -three z; a turn is counter-clockwise seen from above
// (three's rotation about +y).
// The simplifier's types (./meshopt.d.ts, an ambient module): referenced here so a program that reaches this file through
// the package's exports (the staff app's '@walkthrough/viewer/import') has them too.
/// <reference path="./meshopt.d.ts" />
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import type { SourcePart } from './import-read';

export type V3 = [number, number, number];
export interface Bounds { min: V3; max: V3 }

export const KEEP_WHOLE = 24;
export const MIN_PART = 12;
export const WELD_M = 1e-4;
export const CREASE_DEG = 40;

export const triangleCount = (parts: readonly SourcePart[]): number => parts.reduce((a, p) => a + p.indices.length / 3, 0);

/** The axis-aligned bounds of every vertex. */
export function boundsOf(parts: readonly SourcePart[]): Bounds {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const a = p.positions;
    for (let k = 0; k < a.length; k += 3) {
      for (let c = 0; c < 3; c++) {
        const v = a[k + c]!;
        if (v < min[c]!) min[c] = v;
        if (v > max[c]!) max[c] = v;
      }
    }
  }
  return { min, max };
}

export const sidesOf = (b: Bounds): V3 => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];

// ------------------------------------------------------------------------------------------------ the footprint
/** The convex hull (counter-clockwise, no collinear points) of plan points given as xs, ys. */
function hull(xs: Float64Array, ys: Float64Array): number[] {
  const n = xs.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => xs[a]! - xs[b]! || ys[a]! - ys[b]!);
  const cross = (o: number, a: number, b: number): number =>
    (xs[a]! - xs[o]!) * (ys[b]! - ys[o]!) - (ys[a]! - ys[o]!) * (xs[b]! - xs[o]!);
  const lower: number[] = [];
  for (const i of order) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, i) <= 0) lower.pop();
    lower.push(i);
  }
  const upper: number[] = [];
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, i) <= 0) upper.pop();
    upper.push(i);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** The area of the plan points' bounding rectangle along the direction `deg`. */
function rectArea(xs: Float64Array, ys: Float64Array, h: readonly number[], deg: number): number {
  const ux = Math.cos((deg * Math.PI) / 180), uy = Math.sin((deg * Math.PI) / 180);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const i of h) {
    const u = xs[i]! * ux + ys[i]! * uy, v = -xs[i]! * uy + ys[i]! * ux;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return (u1 - u0) * (v1 - v0);
}

/** A footprint whose rectangle 45 degrees off its smallest one is less than this much larger is round: no way is square. */
const ROUND_RATIO = 1.05;

/**
 * The angle (degrees, [0, 90)) of the footprint's smallest rectangle: plan x of every vertex against plan y. Rectangles
 * within 0.5 % of the smallest area count as equal: of those, the one nearest the axes. 0 when the footprint has no area or
 * is round (its rectangle 45 degrees off the smallest is under 5 % larger: a round or many-sided table, which has no side
 * to square up to).
 */
export function footprintAngle(parts: readonly SourcePart[]): number {
  // the vertices, each once (1 mm grid: the hull does not need finer)
  const seen = new Set<string>();
  const px: number[] = [];
  const py: number[] = [];
  for (const p of parts) {
    const a = p.positions;
    for (let k = 0; k < a.length; k += 3) {
      const x = a[k]!, y = -a[k + 2]!;
      const key = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      px.push(x); py.push(y);
    }
  }
  if (px.length < 3) return 0;
  const xs = Float64Array.from(px), ys = Float64Array.from(py);
  const h = hull(xs, ys);
  if (h.length < 3) return 0;
  const found: { area: number; angle: number }[] = [];
  for (let e = 0; e < h.length; e++) {
    const a = h[e]!, b = h[(e + 1) % h.length]!;
    const dx = xs[b]! - xs[a]!, dy = ys[b]! - ys[a]!;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const ux = dx / len, uy = dy / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const i of h) {
      const u = xs[i]! * ux + ys[i]! * uy, v = -xs[i]! * uy + ys[i]! * ux;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    let angle = (Math.atan2(uy, ux) * 180) / Math.PI;
    angle = ((angle % 90) + 90) % 90;
    found.push({ area: (u1 - u0) * (v1 - v0), angle });
  }
  if (!found.length) return 0;
  const least = Math.min(...found.map(f => f.area));
  if (!(least > 0)) return 0;
  const offAxes = (a: number): number => Math.min(a, 90 - a);
  const best = found.filter(f => f.area <= least * 1.005).sort((p, q) => offAxes(p.angle) - offAxes(q.angle) || p.angle - q.angle)[0]!;
  if (rectArea(xs, ys, h, best.angle + 45) < least * ROUND_RATIO) return 0;
  return Math.round(best.angle * 1e6) / 1e6;
}

/**
 * The parts' own turn (degrees, [0, 90)) when the nodes of at least 90 % of the triangles turn about the vertical and agree
 * within 0.5 degrees (modulo 90): an exporter that placed the block turned (Chair.glb: 60). Null otherwise.
 */
export function nodeAngle(parts: readonly SourcePart[]): number | null {
  const all = triangleCount(parts);
  let first: number | null = null, agree = 0;
  for (const p of parts) {
    if (p.yaw === null || p.yaw === undefined) continue;
    const a = ((p.yaw % 90) + 90) % 90;
    if (first === null) first = a;
    const d = Math.abs(a - first);
    if (Math.min(d, 90 - d) > 0.5) return null;
    agree += p.indices.length / 3;
  }
  return first !== null && agree >= 0.9 * all ? first : null;
}

// ------------------------------------------------------------------------------------------------ moving and merging
/**
 * Parts scaled about the origin, turned by `turnDeg` about the vertical (counter-clockwise seen from above), then moved by
 * `shift` (three axes). New arrays; normals turned with them.
 */
export function moveParts(parts: readonly SourcePart[], scale: number, turnDeg: number, shift: V3 = [0, 0, 0]): SourcePart[] {
  const t = (turnDeg * Math.PI) / 180;
  const c = Math.abs(turnDeg % 90) < 1e-12 ? Math.round(Math.cos(t)) : Math.cos(t);
  const s = Math.abs(turnDeg % 90) < 1e-12 ? Math.round(Math.sin(t)) : Math.sin(t);
  return parts.map(p => {
    const a = p.positions, n = p.normals;
    const pos = new Float32Array(a.length);
    const nor = new Float32Array(n.length);
    for (let k = 0; k < a.length; k += 3) {
      const x = a[k]! * scale, y = a[k + 1]! * scale, z = a[k + 2]! * scale;
      pos[k] = x * c + z * s + shift[0];
      pos[k + 1] = y + shift[1];
      pos[k + 2] = -x * s + z * c + shift[2];
      const nx = n[k]!, nz = n[k + 2]!;
      nor[k] = nx * c + nz * s;
      nor[k + 1] = n[k + 1]!;
      nor[k + 2] = -nx * s + nz * c;
    }
    return { ...p, positions: pos, normals: nor, uvs: p.uvs ? p.uvs.slice() : null, indices: p.indices.slice() };
  });
}

/** Parts with the same key (their material's look) joined into one, in first-seen order; uvs kept when any part has them. */
export function mergeParts(parts: readonly SourcePart[], keyOf: (p: SourcePart) => string): SourcePart[] {
  const groups = new Map<string, SourcePart[]>();
  for (const p of parts) {
    const k = keyOf(p);
    const g = groups.get(k);
    if (g) g.push(p); else groups.set(k, [p]);
  }
  const out: SourcePart[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]!); continue; }
    const verts = g.reduce((a, p) => a + p.positions.length / 3, 0);
    const tris = g.reduce((a, p) => a + p.indices.length, 0);
    const withUv = g.some(p => p.uvs);
    const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3);
    const uvs = withUv ? new Float32Array(verts * 2) : null;
    const idx = new Uint32Array(tris);
    let v = 0, i = 0;
    for (const p of g) {
      pos.set(p.positions, v * 3);
      nor.set(p.normals, v * 3);
      if (uvs && p.uvs) uvs.set(p.uvs, v * 2);
      for (let k = 0; k < p.indices.length; k++) idx[i + k] = p.indices[k]! + v;
      v += p.positions.length / 3;
      i += p.indices.length;
    }
    out.push({ name: g[0]!.name, positions: pos, normals: nor, uvs, indices: idx, material: g[0]!.material });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ slimming
/** The number shared out by triangles; parts of KEEP_WHOLE triangles or less, and parts under their share, kept whole. */
export function shareOut(tris: readonly number[], budget: number): number[] {
  const target: (number | null)[] = tris.map(() => null);
  let left = budget;
  for (;;) {
    const open = tris.map((_, i) => i).filter(i => target[i] === null);
    if (!open.length) return target as number[];
    const openTris = open.reduce((a, i) => a + tris[i]!, 0);
    let changed = false;
    for (const i of open) {
      const share = (left * tris[i]!) / openTris;
      if (tris[i]! <= KEEP_WHOLE || share >= tris[i]!) { target[i] = tris[i]!; left -= tris[i]!; changed = true; }
    }
    if (!changed) {
      for (const i of open) target[i] = Math.max(MIN_PART, Math.floor((Math.max(0, left) * tris[i]!) / openTris));
      return target as number[];
    }
  }
}

/** Vertices joined where they lie within `tol` (and, with uvs, share their uv): an index without degenerate triangles. */
function weld(p: SourcePart, withUv: boolean): { positions: Float32Array; uvs: Float32Array | null; indices: Uint32Array } {
  const n = p.positions.length / 3;
  const map = new Map<string, number>();
  const remap = new Uint32Array(n);
  const pos: number[] = [];
  const uvs: number[] = [];
  for (let v = 0; v < n; v++) {
    const x = p.positions[3 * v]!, y = p.positions[3 * v + 1]!, z = p.positions[3 * v + 2]!;
    let key = `${Math.round(x / WELD_M)},${Math.round(y / WELD_M)},${Math.round(z / WELD_M)}`;
    if (withUv && p.uvs) key += `|${Math.round(p.uvs[2 * v]! * 1e5)},${Math.round(p.uvs[2 * v + 1]! * 1e5)}`;
    let i = map.get(key);
    if (i === undefined) {
      i = pos.length / 3;
      map.set(key, i);
      pos.push(x, y, z);
      if (withUv && p.uvs) uvs.push(p.uvs[2 * v]!, p.uvs[2 * v + 1]!);
    }
    remap[v] = i;
  }
  const idx: number[] = [];
  for (let t = 0; t < p.indices.length; t += 3) {
    const a = remap[p.indices[t]!]!, b = remap[p.indices[t + 1]!]!, c = remap[p.indices[t + 2]!]!;
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  return { positions: Float32Array.from(pos), uvs: withUv && p.uvs ? Float32Array.from(uvs) : null, indices: Uint32Array.from(idx) };
}

/** Normals creased at CREASE_DEG (in mm, so three's position hash is fine enough), vertices joined again. */
export function creased(positions: Float32Array, indices: Uint32Array, uvs: Float32Array | null): SourcePart {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions.map(v => v * 1000), 3));
  if (uvs) g.setAttribute('uv', new BufferAttribute(uvs, 2));
  g.setIndex(new BufferAttribute(indices, 1));
  const c = toCreasedNormals(g, (CREASE_DEG * Math.PI) / 180);
  const m = mergeVertices(c, 1e-4);
  const P = m.getAttribute('position'), N = m.getAttribute('normal'), U = m.getAttribute('uv');
  const pos = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3);
  const v = new Vector3();
  for (let i = 0; i < P.count; i++) {
    pos[3 * i] = P.getX(i) / 1000; pos[3 * i + 1] = P.getY(i) / 1000; pos[3 * i + 2] = P.getZ(i) / 1000;
    v.set(N.getX(i), N.getY(i), N.getZ(i));
    if (!(v.lengthSq() > 1e-20) || !Number.isFinite(v.x + v.y + v.z)) v.set(0, 1, 0);
    v.normalize();
    nor[3 * i] = v.x; nor[3 * i + 1] = v.y; nor[3 * i + 2] = v.z;
  }
  const out = U ? new Float32Array(P.count * 2) : null;
  if (U && out) for (let i = 0; i < P.count; i++) { out[2 * i] = U.getX(i); out[2 * i + 1] = U.getY(i); }
  const index = m.getIndex()!;
  g.dispose(); c.dispose(); m.dispose();
  return { name: '', positions: pos, normals: nor, uvs: out, indices: Uint32Array.from(index.array as ArrayLike<number>), material: 0 };
}

/** One part slimmed to about `want` triangles (never more than its own). */
export async function simplifyPart(p: SourcePart, want: number): Promise<SourcePart> {
  await MeshoptSimplifier.ready;
  const withUv = !!p.uvs;
  const w = weld(p, withUv);
  if (w.indices.length === 0) return { ...p, indices: new Uint32Array(0), positions: new Float32Array(0), normals: new Float32Array(0), uvs: p.uvs ? new Float32Array(0) : null };
  const target = Math.min(w.indices.length, Math.max(3, Math.floor(want) * 3));
  let kept: Uint32Array;
  if (w.indices.length <= target) kept = w.indices.slice();
  else if (w.uvs) kept = MeshoptSimplifier.simplifyWithAttributes(w.indices, w.positions, 3, w.uvs, 2, [0.5, 0.5], null, target, 1, [])[0];
  else kept = MeshoptSimplifier.simplify(w.indices, w.positions, 3, target, 1, [])[0];
  if (kept.length > target) {
    const sloppy = MeshoptSimplifier.simplifySloppy(w.indices, w.positions, 3, null, target, 1)[0];
    if (sloppy.length >= 3 && sloppy.length <= target) kept = sloppy;
  }
  if (kept.length < 3) kept = w.indices.slice(0, 3);
  const [remap, unique] = MeshoptSimplifier.compactMesh(kept);
  const pos = new Float32Array(unique * 3);
  const uvs = w.uvs ? new Float32Array(unique * 2) : null;
  for (let v = 0; v < remap.length; v++) {
    const to = remap[v]!;
    if (to === 0xffffffff) continue;
    pos[3 * to] = w.positions[3 * v]!; pos[3 * to + 1] = w.positions[3 * v + 1]!; pos[3 * to + 2] = w.positions[3 * v + 2]!;
    if (uvs && w.uvs) { uvs[2 * to] = w.uvs[2 * v]!; uvs[2 * to + 1] = w.uvs[2 * v + 1]!; }
  }
  const c = creased(pos, kept, uvs);
  return { ...c, name: p.name, material: p.material };
}

/**
 * The parts slimmed to at most `budget` triangles when they can be (a model at or under it is given back as it is). The
 * number is shared out by part size; when the parts come out over it (a part could not go as low as asked), the slimmed
 * parts are asked for proportionally less, up to six rounds. The caller checks the total: it may still be over.
 */
export async function slimParts(parts: readonly SourcePart[], budget: number): Promise<SourcePart[]> {
  const tris = parts.map(p => p.indices.length / 3);
  if (tris.reduce((a, b) => a + b, 0) <= budget) return parts.slice();
  let target = shareOut(tris, budget);
  let made: SourcePart[] = [];
  for (let round = 0; round < 6; round++) {
    made = [];
    for (let i = 0; i < parts.length; i++) {
      made.push(target[i]! >= tris[i]! ? parts[i]! : await simplifyPart(parts[i]!, target[i]!));
    }
    const got = made.map(p => p.indices.length / 3);
    const total = got.reduce((a, b) => a + b, 0);
    if (total <= budget) return made.filter(p => p.indices.length > 0);
    const whole = got.reduce((a, g, i) => a + (target[i]! >= tris[i]! ? g : 0), 0);
    const slimmed = total - whole;
    if (budget - whole <= 0 || slimmed <= 0) {
      // the parts kept whole alone are over: every part shares the number
      target = tris.map(t => Math.max(MIN_PART, Math.floor((budget * t) / tris.reduce((a, b) => a + b, 0))));
      target = target.map((t, i) => (t >= tris[i]! ? tris[i]! - 1 : t));
      continue;
    }
    target = target.map((t, i) => (t >= tris[i]! ? t : Math.max(1, Math.floor((t * (budget - whole)) / slimmed))));
  }
  return made.filter(p => p.indices.length > 0);
}

// ------------------------------------------------------------------------------------------------ the check
/** A shape to check against: its triangles in one geometry with a bounds tree, its surface area and bounds. */
export interface CheckShape { geometry: BufferGeometry; bvh: MeshBVH; area: number; areas: Float64Array; bounds: Bounds }

export function checkShape(parts: readonly SourcePart[]): CheckShape {
  const verts = parts.reduce((a, p) => a + p.positions.length / 3, 0);
  const pos = new Float32Array(verts * 3);
  const idx = new Uint32Array(parts.reduce((a, p) => a + p.indices.length, 0));
  let v = 0, i = 0;
  for (const p of parts) {
    pos.set(p.positions, v * 3);
    for (let k = 0; k < p.indices.length; k++) idx[i + k] = p.indices[k]! + v;
    v += p.positions.length / 3;
    i += p.indices.length;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pos, 3));
  geometry.setIndex(new BufferAttribute(idx, 1));
  // cumulative triangle areas (for area-weighted points)
  const areas = new Float64Array(idx.length / 3);
  let area = 0;
  for (let t = 0; t < areas.length; t++) {
    const a = 3 * idx[3 * t]!, b = 3 * idx[3 * t + 1]!, c = 3 * idx[3 * t + 2]!;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!;
    const wx = pos[c]! - pos[a]!, wy = pos[c + 1]! - pos[a + 1]!, wz = pos[c + 2]! - pos[a + 2]!;
    const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
    area += Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
    areas[t] = area;
  }
  return { geometry, bvh: new MeshBVH(geometry), area, areas, bounds: boundsOf(parts) };
}

export function disposeShape(s: CheckShape): void { s.geometry.dispose(); }

/** A small seeded generator (mulberry32): the same points on every run. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 99.5th percentile of the distances from `count` area-weighted points of `from` to the surface of `to` (metres). */
function oneWay(from: CheckShape, to: CheckShape, count: number, seed: number): number {
  const total = from.area;
  if (!(total > 0)) return 0;
  const rnd = random(seed);
  const pos = from.geometry.getAttribute('position').array as Float32Array;
  const idx = from.geometry.getIndex()!.array as Uint32Array;
  const d = new Float64Array(count);
  const p = new Vector3();
  const hit = { point: new Vector3(), distance: 0, faceIndex: 0 };
  for (let s = 0; s < count; s++) {
    const r = rnd() * total;
    let lo = 0, hi = from.areas.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (from.areas[mid]! < r) lo = mid + 1; else hi = mid; }
    const a = 3 * idx[3 * lo]!, b = 3 * idx[3 * lo + 1]!, c = 3 * idx[3 * lo + 2]!;
    let u = rnd(), v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    p.set(w * pos[a]! + u * pos[b]! + v * pos[c]!, w * pos[a + 1]! + u * pos[b + 1]! + v * pos[c + 1]!,
      w * pos[a + 2]! + u * pos[b + 2]! + v * pos[c + 2]!);
    const got = to.bvh.closestPointToPoint(p, hit);
    d[s] = got ? got.distance : Infinity;
  }
  d.sort();
  return d[Math.min(count - 1, Math.ceil(0.995 * count) - 1)]!;
}

export interface CheckNumbers { gapMm: number; sizePct: number; areaPct: number }

/** The check of a copy against its original (FV-2.3 step 6): gap both ways (the larger), bounding sides, surface area. */
export function compareShapes(original: CheckShape, copy: CheckShape, points = 20000): CheckNumbers {
  const gap = Math.max(oneWay(copy, original, points, 0x5eed1), oneWay(original, copy, points, 0x5eed2));
  const a = sidesOf(original.bounds), b = sidesOf(copy.bounds);
  let size = 0;
  for (let c = 0; c < 3; c++) size = Math.max(size, (Math.abs(a[c]! - b[c]!) / Math.max(a[c]!, 0.01)) * 100);
  const area = original.area > 0 ? (Math.abs(copy.area - original.area) / original.area) * 100 : 0;
  const r2 = (x: number): number => Math.round(x * 100) / 100;
  return { gapMm: r2(gap * 1000), sizePct: r2(size), areaPct: r2(area) };
}
