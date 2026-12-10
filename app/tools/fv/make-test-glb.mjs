#!/usr/bin/env node
// FV0b: the synthetic GLB files of the model library's tests (docs/fv/FV-DESIGN.md FV-9.1, FV-2.3, FV-2.7).
//   node tools/fv/make-test-glb.mjs --out <dir>      writes the files below and glb-facts.json into <dir> (made at test
//                                                    time, never committed: fixtures/fv/made/ is ignored by app/.gitignore)
//   node tools/fv/make-test-glb.mjs --check          makes them twice into two temporary folders and compares them byte
//                                                    for byte (determinism)
// The files are written byte by byte here (a glTF 2.0 binary is a 12-byte header and a JSON and a BIN chunk), not with
// three's GLTFExporter: that one needs a browser's FileReader and a canvas for images and its output is not pinned by us.
// No clock, no random numbers: coordinates are rounded to 6 decimals before they become float32, the one image is a
// palette PNG whose zlib stream holds stored blocks only, so the same bytes come out on every machine.
//
//   chair-12k.glb                    a chair-like model, EXACTLY 12,000 triangles (every instance counted), three materials
//                                    ("Seat fabric" with a 256 x 256 px base-colour texture, "Wood", "Metal frame"), parts
//                                    authored Z-up under a root node that turns them upright (-90 degrees about X) and moves
//                                    them off the origin; the left armrest is a second node of the same mesh with scale
//                                    (-1, 1, 1): a mirrored part. 620 wide x 540 deep x 800 high (mm), base on y = 0 after the
//                                    root, footprint centre at (4.3, -1.82) m from the origin.
//   tiny.glb                         one 0.3 m box, 12 triangles, one material, at the origin: below every budget
//   refused-external-uri.glb         a valid file whose image says `uri: "https://example.invalid/wood.png"`
//   refused-external-buffer.glb      a valid file with a second buffer that says `uri: "tiny-extra.bin"`
//   refused-draco.glb                `extensionsRequired: ["KHR_draco_mesh_compression"]`, a primitive that needs it
//   refused-not-a-glb.glb            plain text under a .glb name (no `glTF` magic)
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from '../lib.mjs';
import { determinismCheck, palettePng, r6, sha1 } from './lib.mjs';

// ------------------------------------------------------------------------------------------------ mesh building
class MeshBuilder {
  constructor(withUv) { this.p = []; this.n = []; this.uv = []; this.i = []; this.withUv = withUv; }
  vertex(pos, nrm, uv) {
    this.p.push(r6(pos[0]), r6(pos[1]), r6(pos[2]));
    this.n.push(r6(nrm[0]), r6(nrm[1]), r6(nrm[2]));
    if (this.withUv) this.uv.push(r6(uv?.[0] ?? 0), r6(uv?.[1] ?? 0));
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  get triangles() { return this.i.length / 3; }
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const unit = a => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

/** A flat grid face: origin + s*u + t*v, normal u x v, nu x nv cells, two triangles each (counter-clockwise seen from the normal). */
function gridFace(mb, o, u, v, nu, nv) {
  const nrm = unit(cross(u, v));
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const pos = add(o, add(mul(u, i / nu), mul(v, j / nv)));
      idx.push(mb.vertex(pos, nrm, [i / nu, j / nv]));
    }
  }
  const at = (i, j) => idx[j * (nu + 1) + i];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      mb.tri(at(i, j), at(i + 1, j), at(i + 1, j + 1));
      mb.tri(at(i, j), at(i + 1, j + 1), at(i, j + 1));
    }
  }
}

/** An axis-aligned box [x0,y0,z0]-[x1,y1,z1] in a grid of nx x ny x nz cells: 4 (nx ny + nx nz + ny nz) triangles. */
function gridBox(mb, [x0, y0, z0], [x1, y1, z1], nx, ny, nz) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  gridFace(mb, [x1, y0, z0], [0, dy, 0], [0, 0, dz], ny, nz);       // +X
  gridFace(mb, [x0, y0, z0], [0, 0, dz], [0, dy, 0], nz, ny);       // -X
  gridFace(mb, [x0, y1, z0], [0, 0, dz], [dx, 0, 0], nz, nx);       // +Y
  gridFace(mb, [x0, y0, z0], [dx, 0, 0], [0, 0, dz], nx, nz);       // -Y
  gridFace(mb, [x0, y0, z1], [dx, 0, 0], [0, dy, 0], nx, ny);       // +Z
  gridFace(mb, [x0, y0, z0], [0, dy, 0], [dx, 0, 0], ny, nx);       // -Z
}
const boxTriangles = (nx, ny, nz) => 4 * (nx * ny + nx * nz + ny * nz);

/** A cylinder on the Z axis: smooth side in `rings` bands and two fan caps: 2 seg rings + 2 seg triangles. */
function cylinder(mb, cx, cy, z0, z1, r, seg, rings) {
  const side = [];
  for (let k = 0; k <= rings; k++) {
    const z = z0 + ((z1 - z0) * k) / rings;
    for (let s = 0; s <= seg; s++) {
      const th = (2 * Math.PI * s) / seg;
      side.push(mb.vertex([cx + r * Math.cos(th), cy + r * Math.sin(th), z], [Math.cos(th), Math.sin(th), 0], [s / seg, k / rings]));
    }
  }
  const at = (s, k) => side[k * (seg + 1) + s];
  for (let k = 0; k < rings; k++) {
    for (let s = 0; s < seg; s++) {
      mb.tri(at(s, k), at(s + 1, k), at(s + 1, k + 1));
      mb.tri(at(s, k), at(s + 1, k + 1), at(s, k + 1));
    }
  }
  for (const [z, nz] of [[z1, 1], [z0, -1]]) {
    const c = mb.vertex([cx, cy, z], [0, 0, nz], [0.5, 0.5]);
    const rim = [];
    for (let s = 0; s <= seg; s++) {
      const th = (2 * Math.PI * s) / seg;
      rim.push(mb.vertex([cx + r * Math.cos(th), cy + r * Math.sin(th), z], [0, 0, nz], [0.5 + 0.5 * Math.cos(th), 0.5 + 0.5 * Math.sin(th)]));
    }
    for (let s = 0; s < seg; s++) nz > 0 ? mb.tri(c, rim[s], rim[s + 1]) : mb.tri(c, rim[s + 1], rim[s]);
  }
}
const cylinderTriangles = (seg, rings) => 2 * seg * rings + 2 * seg;

// ------------------------------------------------------------------------------------------------ the chair
const CHAIR = { seg: 16, rings: 4, armSeg: 8, armRings: 2 };
const CX = 1.8, CY = 0.6;                                  // the chair's middle in its own Z-up frame (off the origin)
const ROOT_T = [2.5, 0, -1.2];                             // the root node's translation (glTF Y-up metres)
const Q_ZUP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];         // -90 degrees about X: the model's +Z (up) becomes +Y

/** Picks the seat's and the back's grids so that the whole chair has exactly `target` triangles. Fixed search order. */
function solveGrids(target, fixedTriangles) {
  const rest = target - fixedTriangles;
  if (rest % 4) throw new Error(`the remaining ${rest} triangles are not a multiple of 4`);
  const want = rest / 4;                                    // (ab + ac + bc) + (de + df + ef)
  let best = null;
  for (let c = 1; c <= 3; c++) for (let a = 8; a <= 48; a++) for (let b = 8; b <= 48; b++) {
    const s = a * b + a * c + b * c;
    if (s >= want) continue;
    const t = want - s;
    for (let f = 1; f <= 2; f++) for (let d = 8; d <= 48; d++) {
      // t = d e + d f + e f  ->  e = (t - d f) / (d + f)
      const num = t - d * f;
      if (num <= 0 || num % (d + f)) continue;
      const e = num / (d + f);
      if (e < 8 || e > 64) continue;
      // prefer a seat close to square and a back about 1.5 times as wide as high (a/b, d/e): fewer thin slivers
      const score = Math.abs(a - b) * 2 + Math.abs(d - 1.5 * e) + (c - 1) * 3 + (f - 1) * 3;
      if (!best || score < best.score) best = { score, seat: [a, b, c], back: [d, e, f] };
    }
  }
  if (!best) throw new Error('no seat and back grids reach the triangle count');
  return best;
}

function buildChair(target = 12000) {
  const arm = { bar: [8, 2, 1], knob: [2, 2, 1] };
  const armTriangles = boxTriangles(...arm.bar) + boxTriangles(...arm.knob) + cylinderTriangles(CHAIR.armSeg, CHAIR.armRings);
  const legTriangles = 4 * cylinderTriangles(CHAIR.seg, CHAIR.rings);
  const frameGrid = [4, 1, 1];
  const frameTriangles = 2 * boxTriangles(...frameGrid);
  const grids = solveGrids(target, legTriangles + 2 * armTriangles + frameTriangles);

  const seat = new MeshBuilder(true);
  gridBox(seat, [CX - 0.26, CY - 0.25, 0.40], [CX + 0.26, CY + 0.25, 0.46], ...grids.seat);
  const back = new MeshBuilder(true);
  gridBox(back, [CX - 0.26, CY + 0.23, 0.46], [CX + 0.26, CY + 0.29, 0.80], ...grids.back);
  const legs = new MeshBuilder(false);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cylinder(legs, CX + 0.22 * sx, CY + 0.21 * sy, 0, 0.40, 0.025, CHAIR.seg, CHAIR.rings);
  // the armrest, drawn for the +x side relative to the chair's middle (node translation (CX, CY, 0)); the other is a mirrored node
  const armrest = new MeshBuilder(false);
  gridBox(armrest, [0.26, -0.20, 0.62], [0.30, 0.20, 0.66], ...arm.bar);
  gridBox(armrest, [0.255, -0.22, 0.66], [0.31, -0.14, 0.70], ...arm.knob);
  cylinder(armrest, 0.28, -0.18, 0.46, 0.62, 0.015, CHAIR.armSeg, CHAIR.armRings);
  const frame = new MeshBuilder(false);
  gridBox(frame, [CX - 0.22, CY - 0.215, 0.12], [CX + 0.22, CY - 0.205, 0.14], ...frameGrid);
  gridBox(frame, [CX - 0.22, CY + 0.205, 0.12], [CX + 0.22, CY + 0.215, 0.14], ...frameGrid);

  const meshes = [
    { name: 'seat', mb: seat, material: 0 },
    { name: 'back', mb: back, material: 0 },
    { name: 'legs', mb: legs, material: 1 },
    { name: 'armrest', mb: armrest, material: 1 },
    { name: 'frame', mb: frame, material: 2 },
  ];
  const nodes = [
    { name: 'Chair root (Z-up)', translation: ROOT_T, rotation: Q_ZUP, children: [1, 2, 3, 4, 5, 6] },
    { name: 'Seat', mesh: 0 },
    { name: 'Back', mesh: 1 },
    { name: 'Legs', mesh: 2 },
    { name: 'Armrest right', mesh: 3, translation: [CX, CY, 0] },
    { name: 'Armrest left (mirrored)', mesh: 3, translation: [CX, CY, 0], scale: [-1, 1, 1] },
    { name: 'Frame', mesh: 4 },
  ];
  const png = palettePng(256, 256,
    Array.from({ length: 16 }, (_, k) => [150 + k * 4, 140 + k * 5, 120 + k * 3]),
    (x, y) => ((x >> 4) ^ (y >> 4)) & 15);
  const materials = [
    { name: 'Seat fabric', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.86, 0.78, 1], baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.9 } },
    { name: 'Wood', pbrMetallicRoughness: { baseColorFactor: [0.45, 0.28, 0.14, 1], metallicFactor: 0, roughnessFactor: 0.6 } },
    { name: 'Metal frame', pbrMetallicRoughness: { baseColorFactor: [0.7, 0.72, 0.75, 1], metallicFactor: 1, roughnessFactor: 0.35 } },
  ];
  return { meshes, nodes, materials, png, grids };
}

// ------------------------------------------------------------------------------------------------ the writer
function compose(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const m = [
    (1 - 2 * (y * y + z * z)) * s[0], (2 * (x * y + z * w)) * s[0], (2 * (x * z - y * w)) * s[0], 0,
    (2 * (x * y - z * w)) * s[1], (1 - 2 * (x * x + z * z)) * s[1], (2 * (y * z + x * w)) * s[1], 0,
    (2 * (x * z + y * w)) * s[2], (2 * (y * z - x * w)) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
  return m;
}
const mat4mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const apply = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];

/** The world bounds of every mesh instance of a scene made of `nodes` (glTF Y-up metres). */
function worldBounds(nodes, meshes, rootIndex) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  const walk = (i, parent) => {
    const n = nodes[i];
    const m = mat4mul(parent, compose(n.translation, n.rotation, n.scale));
    if (n.mesh !== undefined) {
      const mb = meshes[n.mesh].mb;
      triangles += mb.triangles;
      for (let k = 0; k < mb.p.length; k += 3) {
        const w = apply(m, [mb.p[k], mb.p[k + 1], mb.p[k + 2]]);
        for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], w[a]); max[a] = Math.max(max[a], w[a]); }
      }
    }
    for (const c of n.children ?? []) walk(c, m);
  };
  walk(rootIndex, compose());
  return { min, max, triangles };
}

const pad4 = (len) => (4 - (len % 4)) % 4;

/** Assembles a GLB from a JSON-able object and a BIN buffer (either may be null: no BIN chunk). */
function glbBytes(json, bin) {
  const jsonText = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonChunk = Buffer.concat([jsonText, Buffer.alloc(pad4(jsonText.length), 0x20)]);
  const parts = [jsonChunk];
  const heads = [[jsonChunk.length, 0x4e4f534a]];
  if (bin) {
    const binChunk = Buffer.concat([bin, Buffer.alloc(pad4(bin.length), 0)]);
    parts.push(binChunk);
    heads.push([binChunk.length, 0x004e4942]);
  }
  const total = 12 + parts.reduce((n, p) => n + 8 + p.length, 0);
  const out = [];
  const h = Buffer.alloc(12);
  h.writeUInt32LE(0x46546c67, 0);
  h.writeUInt32LE(2, 4);
  h.writeUInt32LE(total, 8);
  out.push(h);
  parts.forEach((p, k) => {
    const ch = Buffer.alloc(8);
    ch.writeUInt32LE(heads[k][0], 0);
    ch.writeUInt32LE(heads[k][1], 4);
    out.push(ch, p);
  });
  return Buffer.concat(out);
}

/** Packs meshes (MeshBuilders) into accessors and bufferViews; returns what the JSON needs and the BIN pieces. */
class Packer {
  constructor() { this.chunks = []; this.length = 0; this.bufferViews = []; this.accessors = []; }
  view(buf, target) {
    const at = this.length;
    this.chunks.push(buf, Buffer.alloc(pad4(buf.length)));
    this.length += buf.length + pad4(buf.length);
    const v = { buffer: 0, byteOffset: at, byteLength: buf.length };
    if (target) v.target = target;
    this.bufferViews.push(v);
    return this.bufferViews.length - 1;
  }
  accessor(view, componentType, count, type, extra = {}) {
    this.accessors.push({ bufferView: view, componentType, count, type, ...extra });
    return this.accessors.length - 1;
  }
  primitive(mb, material) {
    const pos = Buffer.from(new Float32Array(mb.p).buffer);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < mb.p.length; k += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], mb.p[k + a]); hi[a] = Math.max(hi[a], mb.p[k + a]); }
    const attributes = {};
    attributes.POSITION = this.accessor(this.view(pos, 34962), 5126, mb.p.length / 3, 'VEC3', { min: lo, max: hi });
    attributes.NORMAL = this.accessor(this.view(Buffer.from(new Float32Array(mb.n).buffer), 34962), 5126, mb.n.length / 3, 'VEC3');
    if (mb.withUv) attributes.TEXCOORD_0 = this.accessor(this.view(Buffer.from(new Float32Array(mb.uv).buffer), 34962), 5126, mb.uv.length / 2, 'VEC2');
    const big = mb.p.length / 3 > 65535;
    const idx = big ? Buffer.from(new Uint32Array(mb.i).buffer) : Buffer.from(new Uint16Array(mb.i).buffer);
    const indices = this.accessor(this.view(idx, 34963), big ? 5125 : 5123, mb.i.length, 'SCALAR');
    return { attributes, indices, material, mode: 4 };
  }
  bin() { return Buffer.concat(this.chunks); }
}

const ASSET = { version: '2.0', generator: 'walkthrough tools/fv/make-test-glb.mjs' };

function makeChair() {
  const c = buildChair(12000);
  const pk = new Packer();
  const meshes = c.meshes.map(m => ({ name: m.name, primitives: [pk.primitive(m.mb, m.material)] }));
  const imageView = pk.view(c.png);
  const json = {
    asset: ASSET,
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [0] }],
    nodes: c.nodes,
    meshes,
    materials: c.materials,
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ name: 'weave 256', bufferView: imageView, mimeType: 'image/png' }],
    accessors: pk.accessors,
    bufferViews: pk.bufferViews,
    buffers: [{ byteLength: pk.length }],
  };
  const wb = worldBounds(c.nodes, c.meshes, 0);
  const size = [0, 1, 2].map(a => Math.round((wb.max[a] - wb.min[a]) * 1000));
  const facts = {
    file: 'chair-12k.glb',
    what: 'chair-like model: 12,000 triangles, 3 materials, Z-up root off the origin, one mirrored part, a 256 px texture',
    triangles: wb.triangles,
    meshes: c.meshes.map(m => ({ name: m.name, triangles: m.mb.triangles, material: m.material })),
    instances: { 'armrest': 2 },
    materials: c.materials.map(m => m.name),
    texture: { px: [256, 256], mime: 'image/png', on: 'Seat fabric' },
    sizeMm: { x: size[0], y: size[1], z: size[2] },
    sizeWidthDepthHeightMm: [size[0], size[2], size[1]],
    boundsM: { min: wb.min.map(r6), max: wb.max.map(r6) },
    footprintCentreM: { x: r6((wb.min[0] + wb.max[0]) / 2), z: r6((wb.min[2] + wb.max[2]) / 2) },
    note: 'glTF axes (Y up). The root turns the Z-up parts upright; the footprint centre is 4.3 m and -1.82 m from the origin, '
      + 'so the library import takes origin "centre". The mirrored part is a node with scale (-1, 1, 1).',
  };
  return { bytes: glbBytes(json, pk.bin()), facts };
}

/** The tiny box: 0.3 m, 12 triangles, at the origin with its base on y = 0 (glTF Y-up, no root transform). */
function tinyParts() {
  const mb = new MeshBuilder(false);
  gridBox(mb, [-0.15, 0, -0.15], [0.15, 0.3, 0.15], 1, 1, 1);
  const pk = new Packer();
  const prim = pk.primitive(mb, 0);
  const json = {
    asset: ASSET,
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [0] }],
    nodes: [{ name: 'Tiny box', mesh: 0 }],
    meshes: [{ name: 'tiny', primitives: [prim] }],
    materials: [{ name: 'Tiny grey', pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.6, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    accessors: pk.accessors,
    bufferViews: pk.bufferViews,
    buffers: [{ byteLength: pk.length }],
  };
  return { json, bin: pk.bin(), triangles: mb.triangles };
}

function makeTiny() {
  const t = tinyParts();
  return {
    bytes: glbBytes(t.json, t.bin),
    facts: { file: 'tiny.glb', what: 'one 0.3 m box at the origin, base on y = 0: below every budget', triangles: t.triangles,
      materials: ['Tiny grey'], sizeMm: { x: 300, y: 300, z: 300 } },
  };
}

function makeRefused() {
  const out = [];
  {
    const t = tinyParts();
    t.json.images = [{ uri: 'https://example.invalid/wood.png' }];
    t.json.textures = [{ source: 0 }];
    t.json.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 };
    out.push({ bytes: glbBytes(t.json, t.bin), facts: { file: 'refused-external-uri.glb', refused: 'an image names an external uri (https://example.invalid/wood.png): nothing outside the file may be read' } });
  }
  {
    const t = tinyParts();
    t.json.buffers.push({ uri: 'tiny-extra.bin', byteLength: 16 });
    out.push({ bytes: glbBytes(t.json, t.bin), facts: { file: 'refused-external-buffer.glb', refused: 'a second buffer names an external uri (tiny-extra.bin)' } });
  }
  {
    const t = tinyParts();
    const draco = Buffer.concat([Buffer.from('DRACO', 'ascii'), Buffer.alloc(27, 0x2a)]);          // 32 bytes of nothing a decoder reads
    const at = t.bin.length + pad4(t.bin.length);
    const bin = Buffer.concat([t.bin, Buffer.alloc(pad4(t.bin.length)), draco]);
    t.json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: draco.length });
    t.json.buffers[0].byteLength = bin.length;
    const prim = t.json.meshes[0].primitives[0];
    // a Draco primitive has accessors without bufferViews (the data is in the extension)
    delete t.json.accessors[prim.attributes.POSITION].bufferView;
    delete t.json.accessors[prim.indices].bufferView;
    delete prim.attributes.NORMAL;
    prim.extensions = { KHR_draco_mesh_compression: { bufferView: t.json.bufferViews.length - 1, attributes: { POSITION: 0 } } };
    t.json.extensionsUsed = ['KHR_draco_mesh_compression'];
    t.json.extensionsRequired = ['KHR_draco_mesh_compression'];
    out.push({ bytes: glbBytes(t.json, bin), facts: { file: 'refused-draco.glb', refused: 'KHR_draco_mesh_compression is required: nothing here can decode it' } });
  }
  out.push({
    bytes: Buffer.from('This is not a GLB file. It only has the name.\n', 'utf8'),
    facts: { file: 'refused-not-a-glb.glb', refused: 'no glTF magic: the first four bytes are "This"' },
  });
  return out;
}

/** Writes every file and glb-facts.json into `dir`. Returns the facts list. */
export function makeAll(dir) {
  mkdirSync(dir, { recursive: true });
  const items = [makeChair(), makeTiny(), ...makeRefused()];
  const facts = [];
  for (const it of items) {
    writeFileSync(path.join(dir, it.facts.file), it.bytes);
    facts.push({ ...it.facts, bytes: it.bytes.length, sha1: sha1(it.bytes) });
  }
  writeFileSync(path.join(dir, 'glb-facts.json'), JSON.stringify({ format: 'fv-glb-facts/1', files: facts }, null, 2) + '\n');
  return facts;
}

function main() {
  const args = parseArgs(process.argv.slice(2), { flags: ['out'], switches: ['check'] });
  if (args.check) process.exit(determinismCheck('fv-glb', makeAll));
  if (!args.out) { console.error('make-test-glb: give --out <dir>'); process.exit(2); }
  const out = path.resolve(args.out);
  for (const f of makeAll(out)) {
    const extra = f.triangles ? `${f.triangles} triangles` : (f.refused ?? '');
    console.log(`make-test-glb: ${f.file}  ${f.bytes} B  sha1 ${f.sha1.slice(0, 12)}  ${extra}`);
  }
  console.log(`make-test-glb: wrote glb-facts.json and the files above into ${out}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
