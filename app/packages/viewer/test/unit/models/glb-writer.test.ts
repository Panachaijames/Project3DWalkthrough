// Work order M1c (docs/fv/FV-DESIGN.md FV-2.3 step 8, FV-2.7 "Checks on create"): the GLB writer of the model import
// (src/models/glb-writer.ts). Every file is read back twice: by a small reader written here (header, chunks, JSON, accessors:
// what the API's library/glb.py reads) and by three's GLTFLoader (what the viewer reads). Written by Sonnet, 11 Dec 2026.
import { describe, expect, it } from 'vitest';
import { DoubleSide, Mesh, MeshStandardMaterial, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { writeGlb, type GlbImage, type GlbMaterial, type GlbPart } from '../../../src/models/glb-writer';

// ------------------------------------------------------------------------------------------------ our own reader
interface Accessor { bufferView: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }
interface BufferView { buffer: number; byteOffset: number; byteLength: number; target?: number }
interface Primitive { attributes: Record<string, number>; indices: number; material: number; mode: number }
interface Doc {
  asset: { version: string; generator: string };
  scene: number;
  scenes: { nodes: number[] }[];
  nodes: Record<string, unknown>[];
  meshes: { primitives: Primitive[] }[];
  materials: Record<string, unknown>[];
  textures?: { sampler: number; source: number }[];
  images?: { bufferView: number; mimeType: string; uri?: string }[];
  samplers?: Record<string, number>[];
  accessors: Accessor[];
  bufferViews: BufferView[];
  buffers: { byteLength: number; uri?: string }[];
}
interface Read {
  total: number; version: number; declared: number;
  jsonType: number; jsonLength: number; jsonBytes: Uint8Array;
  binType: number; binLength: number; binBytes: Uint8Array;
  doc: Doc;
}

function readGlb(bytes: Uint8Array): Read {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!)).toBe('glTF');
  const jsonLength = dv.getUint32(12, true);
  const jsonBytes = bytes.subarray(20, 20 + jsonLength);
  const binAt = 20 + jsonLength;
  const binLength = dv.getUint32(binAt, true);
  return {
    total: bytes.length, version: dv.getUint32(4, true), declared: dv.getUint32(8, true),
    jsonType: dv.getUint32(16, true), jsonLength, jsonBytes,
    binType: dv.getUint32(binAt + 4, true), binLength, binBytes: bytes.subarray(binAt + 8, binAt + 8 + binLength),
    doc: JSON.parse(new TextDecoder().decode(jsonBytes)) as Doc,
  };
}

/** An accessor's numbers (plain data: tightly packed, as the writer makes it). */
function readAccessor(g: Read, index: number): number[] {
  const acc = g.doc.accessors[index]!;
  const view = g.doc.bufferViews[acc.bufferView]!;
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3 }[acc.type]!;
  const n = acc.count * width;
  const dv = new DataView(g.binBytes.buffer, g.binBytes.byteOffset + view.byteOffset, view.byteLength);
  const size = acc.componentType === 5123 ? 2 : 4;
  expect(view.byteLength).toBe(n * size);                                    // tightly packed: no stride, no gaps
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    out.push(acc.componentType === 5126 ? dv.getFloat32(k * 4, true) : acc.componentType === 5123 ? dv.getUint16(k * 2, true) : dv.getUint32(k * 4, true));
  }
  return out;
}

async function loadWithThree(bytes: Uint8Array): Promise<Mesh[]> {
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'no-images', loadTexture: () => Promise.resolve(new Texture()) }));     // no image is decoded in Node
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const gltf = await loader.parseAsync(copy, '');
  return gltf.scene.children as Mesh[];
}

// ------------------------------------------------------------------------------------------------ test data
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44]);       // 15 bytes: odd on purpose
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0xff, 0xd9]);   // 18 bytes
const png: GlbImage = { bytes: PNG, mime: 'image/png' };
const jpeg: GlbImage = { bytes: JPEG, mime: 'image/jpeg' };

const material = (name: string, extra: Partial<GlbMaterial> = {}): GlbMaterial =>
  ({ name, color: [0.8, 0.25, 0.1, 1], metallic: 0, roughness: 0.6, ...extra });

/** A strip of `vertices - 2` triangles (k, k + 1, k + 2) over awkward float numbers; uvs when asked. */
function strip(name: string, mat: GlbMaterial, vertices: number, withUvs = false, seed = 0): GlbPart {
  const positions = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const uvs = new Float32Array(vertices * 2);
  for (let i = 0; i < vertices; i++) {
    positions.set([Math.sin(i + seed) * 0.37 + 0.1, i * 0.00123 - 0.2 + seed, Math.cos(i * 0.7) * 0.21], i * 3);
    normals.set([0, 1, 0], i * 3);
    uvs.set([(i % 10) / 10, Math.floor(i / 10) / 7000], i * 2);
  }
  const indices = new Uint32Array((vertices - 2) * 3);
  for (let k = 0; k < vertices - 2; k++) indices.set([k, k + 1, k + 2], k * 3);
  return { name, positions, normals, uvs: withUvs ? uvs : null, indices, material: mat };
}

/** A well-formed part to break one thing at a time. */
const good = (): GlbPart => strip('Seat', material('Wood'), 5);
const writes = (parts: readonly GlbPart[]): Uint8Array => writeGlb(parts, 'test');

// ------------------------------------------------------------------------------------------------ the tests
describe('writeGlb: the file', () => {
  it('has the header, a JSON chunk and a BIN chunk, and the header length is the byte length', () => {
    const bytes = writes([strip('A', material('M'), 6), strip('B', material('N'), 9)]);
    const g = readGlb(bytes);
    expect(g.version).toBe(2);
    expect(g.declared).toBe(bytes.length);
    expect(g.total).toBe(bytes.length);
    expect(g.jsonType).toBe(0x4e4f534a);
    expect(g.binType).toBe(0x004e4942);
    expect(20 + g.jsonLength + 8 + g.binLength).toBe(bytes.length);          // exactly two chunks, nothing after them
    expect(g.doc.asset).toEqual({ version: '2.0', generator: 'test' });
    expect(g.doc.scene).toBe(0);
    expect(g.doc.scenes).toEqual([{ nodes: [0, 1] }]);
    expect(g.doc.buffers).toEqual([{ byteLength: g.binLength }]);            // one buffer, the BIN chunk; no uri
    for (const mesh of g.doc.meshes) {
      expect(mesh.primitives).toHaveLength(1);
      expect(mesh.primitives[0]!.mode).toBe(4);
    }
  });

  it('aligns every buffer view, the JSON chunk (padded with spaces) and the BIN chunk (padded with zeros) to 4 bytes', () => {
    // odd numbers everywhere: 9 indices of 16 bits (18 bytes), a 15-byte PNG, a 18-byte JPEG, a generator of any length
    const bytes = writeGlb([strip('A', material('M', { map: png }), 5, true), strip('B', material('N', { map: jpeg }), 7, true)], 'x'.repeat(13));
    const g = readGlb(bytes);
    expect(bytes.length % 4).toBe(0);
    expect(g.jsonLength % 4).toBe(0);
    expect(g.binLength % 4).toBe(0);
    for (const v of g.doc.bufferViews) {
      expect(v.byteOffset % 4).toBe(0);
      expect(v.byteOffset + v.byteLength).toBeLessThanOrEqual(g.binLength);
    }
    // the views follow one another with at most 3 bytes between them, and the gaps and the tail are zeros
    const covered = new Uint8Array(g.binLength);
    for (const v of g.doc.bufferViews) covered.fill(1, v.byteOffset, v.byteOffset + v.byteLength);
    covered.forEach((used, at) => { if (!used) expect(g.binBytes[at]).toBe(0); });
    const lastEnd = Math.max(...g.doc.bufferViews.map((v) => v.byteOffset + v.byteLength));
    expect(g.binLength - lastEnd).toBeLessThan(4);
    // the JSON text ends where its padding starts: only spaces after the closing brace
    const text = new TextDecoder().decode(g.jsonBytes);
    expect(text.trimEnd().endsWith('}')).toBe(true);
    expect(text.slice(text.trimEnd().length)).toMatch(/^ *$/);
  });

  it('is deterministic: the same input gives the same bytes', () => {
    const shared = material('Shared', { map: png, doubleSided: true });
    const make = () => writes([strip('A', shared, 20, true), strip('B', material('Plain', { alpha: 'MASK', alphaCutoff: 0.4 }), 11), strip('C', shared, 8, true)]);
    const a = make();
    const b = make();
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it('has no node with a transform (no matrix, translation, rotation or scale), only a name and a mesh', () => {
    const bytes = writes([strip('Seat', material('M'), 4), strip('Leg', material('N'), 4), strip('Back', material('M'), 4)]);
    const g = readGlb(bytes);
    expect(g.doc.nodes).toEqual([{ name: 'Seat', mesh: 0 }, { name: 'Leg', mesh: 1 }, { name: 'Back', mesh: 2 }]);
    const text = new TextDecoder().decode(g.jsonBytes);
    for (const key of ['matrix', 'translation', 'rotation', 'scale', 'children', 'uri', 'extensions']) expect(text).not.toContain(`"${key}"`);
  });
});

describe('writeGlb: geometry', () => {
  const a = strip('Seat', material('Wood', { color: [0.5, 0.3, 0.2, 1], metallic: 0.1, roughness: 0.7 }), 8);
  const b = strip('Leg', material('Steel', { color: [0.7, 0.7, 0.75, 1], metallic: 1, roughness: 0.3 }), 12, false, 1);

  it('round-trips two parts with two materials through our reader: positions, normals, indices, triangle count, materials', () => {
    const g = readGlb(writes([a, b]));
    expect(g.doc.meshes).toHaveLength(2);
    expect(g.doc.materials).toHaveLength(2);
    [a, b].forEach((part, i) => {
      const prim = g.doc.meshes[i]!.primitives[0]!;
      expect(prim.material).toBe(i);
      expect(readAccessor(g, prim.attributes.POSITION!)).toEqual(Array.from(part.positions));
      expect(readAccessor(g, prim.attributes.NORMAL!)).toEqual(Array.from(part.normals));
      expect(prim.attributes.TEXCOORD_0).toBeUndefined();
      expect(readAccessor(g, prim.indices)).toEqual(Array.from(part.indices));
      expect(g.doc.accessors[prim.indices]!.count / 3).toBe(part.indices.length / 3);        // the triangles
      expect(g.doc.accessors[prim.attributes.POSITION!]!.type).toBe('VEC3');
      expect(g.doc.accessors[prim.attributes.NORMAL!]!.type).toBe('VEC3');
      expect(g.doc.accessors[prim.attributes.POSITION!]!.componentType).toBe(5126);
    });
    expect(g.doc.materials[0]).toEqual({ name: 'Wood', pbrMetallicRoughness: { baseColorFactor: [0.5, 0.3, 0.2, 1], metallicFactor: 0.1, roughnessFactor: 0.7 } });
    expect(g.doc.materials[1]).toEqual({ name: 'Steel', pbrMetallicRoughness: { baseColorFactor: [0.7, 0.7, 0.75, 1], metallicFactor: 1, roughnessFactor: 0.3 } });
    for (const v of g.doc.bufferViews) expect(v).not.toHaveProperty('byteStride');
  });

  it('round-trips the same file through three\'s GLTFLoader: the same numbers, the same triangles, the same bounds', async () => {
    const meshes = await loadWithThree(writes([a, b]));
    expect(meshes).toHaveLength(2);
    [a, b].forEach((part, i) => {
      const mesh = meshes[i]!;
      expect(mesh.name).toBe(part.name);
      expect(mesh.position.toArray()).toEqual([0, 0, 0]);                              // no transform came through
      expect(mesh.quaternion.toArray()).toEqual([0, 0, 0, 1]);
      expect(mesh.scale.toArray()).toEqual([1, 1, 1]);
      expect(Array.from(mesh.geometry.getAttribute('position').array)).toEqual(Array.from(part.positions));
      expect(Array.from(mesh.geometry.getAttribute('normal').array)).toEqual(Array.from(part.normals));
      expect(mesh.geometry.getAttribute('uv')).toBeUndefined();
      expect(Array.from(mesh.geometry.index!.array)).toEqual(Array.from(part.indices));
      expect(mesh.geometry.index!.count / 3).toBe(part.indices.length / 3);
      const m = mesh.material as MeshStandardMaterial;
      expect(m.name).toBe(part.material.name);
      expect(m.color.r).toBeCloseTo(part.material.color[0], 6);
      expect(m.color.g).toBeCloseTo(part.material.color[1], 6);
      expect(m.color.b).toBeCloseTo(part.material.color[2], 6);
      expect(m.metalness).toBeCloseTo(part.material.metallic, 6);
      expect(m.roughness).toBeCloseTo(part.material.roughness, 6);
      // the loader takes the bounds from POSITION's min and max
      expect(mesh.geometry.boundingBox!.min.toArray()).toEqual(Array.from(extremes(part.positions).min));
      expect(mesh.geometry.boundingBox!.max.toArray()).toEqual(Array.from(extremes(part.positions).max));
    });
  });

  it('writes 16-bit indices up to 65,535 vertices and 32-bit indices above, per part', async () => {
    const big = strip('Big', material('M'), 70000);
    const small = strip('Small', material('M'), 30);
    const edgeShort = strip('Edge16', material('M'), 65535);
    const edgeLong = strip('Edge32', material('M'), 65536);
    const bytes = writes([big, small, edgeShort, edgeLong]);
    const g = readGlb(bytes);
    const types = g.doc.meshes.map((m) => g.doc.accessors[m.primitives[0]!.indices]!.componentType);
    expect(types).toEqual([5125, 5123, 5123, 5125]);
    expect(g.doc.accessors[g.doc.meshes[0]!.primitives[0]!.attributes.POSITION!]!.count).toBe(70000);
    // the values survive, and the 16-bit parts never hold 65,535 (the restart value)
    const shortIdx = readAccessor(g, g.doc.meshes[2]!.primitives[0]!.indices);
    expect(shortIdx.reduce((top, v) => Math.max(top, v), 0)).toBe(65534);
    expect(readAccessor(g, g.doc.meshes[3]!.primitives[0]!.indices)).toEqual(Array.from(edgeLong.indices));
    expect(readAccessor(g, g.doc.meshes[0]!.primitives[0]!.indices).slice(-3)).toEqual([69997, 69998, 69999]);
    // and three reads all four, with the index type the file says
    const meshes = await loadWithThree(bytes);
    expect(meshes.map((m) => m.geometry.index!.array.constructor)).toEqual([Uint32Array, Uint16Array, Uint16Array, Uint32Array]);
    expect(meshes[0]!.geometry.index!.count / 3).toBe(69998);
    expect(meshes[2]!.geometry.getAttribute('position').count).toBe(65535);
  });

  it('writes POSITION min and max as the float32 extremes of the data, equal to what a reader computes', () => {
    const part = strip('Odd', material('M'), 500);
    part.positions.set([Math.fround(1 / 3), Math.fround(-0.1), Math.fround(2.7e-5)], 0);     // values a double cannot hide
    const g = readGlb(writes([part]));
    const acc = g.doc.accessors[g.doc.meshes[0]!.primitives[0]!.attributes.POSITION!]!;
    const ext = extremes(part.positions);
    expect(acc.min).toEqual(Array.from(ext.min));
    expect(acc.max).toEqual(Array.from(ext.max));
    // a reader that computes them from the bytes of the file gets the same
    const read = readAccessor(g, g.doc.meshes[0]!.primitives[0]!.attributes.POSITION!);
    for (let a = 0; a < 3; a++) {
      const column = read.filter((_, k) => k % 3 === a);
      expect(acc.min![a]).toBe(Math.min(...column));
      expect(acc.max![a]).toBe(Math.max(...column));
    }
    expect(acc.min![0]).toBe(Math.fround(acc.min![0]!));                                     // a whole float32 value
  });

  it('writes typed-array views (a slice of a bigger buffer) and leaves the caller\'s arrays alone', () => {
    const part = strip('View', material('M'), 10, true);
    const backing = new Float32Array(100).fill(9);
    const positions = backing.subarray(7, 7 + 30);
    positions.set(part.positions);
    const indexBacking = new Uint32Array(60).fill(3);
    const indices = indexBacking.subarray(5, 5 + part.indices.length);
    indices.set(part.indices);
    const before = [Array.from(positions), Array.from(indices)];
    const g = readGlb(writes([{ ...part, positions, indices }]));
    const prim = g.doc.meshes[0]!.primitives[0]!;
    expect(readAccessor(g, prim.attributes.POSITION!)).toEqual(Array.from(part.positions));
    expect(readAccessor(g, prim.indices)).toEqual(Array.from(part.indices));
    expect([Array.from(positions), Array.from(indices)]).toEqual(before);
  });
});

describe('writeGlb: materials, images, textures', () => {
  it('writes a material shared by object identity once, and one with equal content but another object twice', () => {
    const shared = material('Shared');
    const twin = material('Shared');                                           // equal content, another object
    const g = readGlb(writes([strip('A', shared, 4), strip('B', twin, 4), strip('C', shared, 4), strip('D', material('Other'), 4)]));
    expect(g.doc.materials.map((m) => m.name)).toEqual(['Shared', 'Shared', 'Other']);          // first-use order
    expect(g.doc.meshes.map((m) => m.primitives[0]!.material)).toEqual([0, 1, 0, 2]);
    expect(g.doc.images).toBeUndefined();
    expect(g.doc.textures).toBeUndefined();
    expect(g.doc.samplers).toBeUndefined();                                    // a sampler only when there is an image
  });

  it('writes a shared image once, one texture and one sampler, and a second image for another object', () => {
    const lit = material('Lit', { map: png });
    const dark = material('Dark', { map: png, color: [0.2, 0.2, 0.2, 1] });      // the same image object, another material
    const other = material('Other', { map: jpeg });
    const bytes = writes([strip('A', lit, 6, true), strip('B', dark, 6, true), strip('C', other, 6, true), strip('D', lit, 5, true)]);
    const g = readGlb(bytes);
    expect(g.doc.materials.map((m) => m.name)).toEqual(['Lit', 'Dark', 'Other']);
    expect(g.doc.images).toHaveLength(2);                                      // png once, jpeg once
    expect(g.doc.textures).toEqual([{ sampler: 0, source: 0 }, { sampler: 0, source: 1 }]);
    expect(g.doc.samplers).toEqual([{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]);
    const pbr = (i: number) => g.doc.materials[i]!.pbrMetallicRoughness as { baseColorTexture?: { index: number } };
    expect([pbr(0).baseColorTexture, pbr(1).baseColorTexture, pbr(2).baseColorTexture]).toEqual([{ index: 0 }, { index: 0 }, { index: 1 }]);
  });

  it('embeds a PNG and a JPEG as buffer views with their mime type and bytes, no uri, no target, uvs as VEC2', async () => {
    const bytes = writes([strip('Png', material('P', { map: png }), 6, true), strip('Jpeg', material('J', { map: jpeg }), 6, true), strip('None', material('N'), 6)]);
    const g = readGlb(bytes);
    expect(g.doc.images!.map((i) => i.mimeType)).toEqual(['image/png', 'image/jpeg']);
    [PNG, JPEG].forEach((want, i) => {
      const image = g.doc.images![i]!;
      expect(image).not.toHaveProperty('uri');
      const v = g.doc.bufferViews[image.bufferView]!;
      expect(v.target).toBeUndefined();
      expect(v.byteLength).toBe(want.length);
      expect(Array.from(g.binBytes.subarray(v.byteOffset, v.byteOffset + v.byteLength))).toEqual(Array.from(want));
    });
    // vertex data has target 34962, indices 34963
    const prim0 = g.doc.meshes[0]!.primitives[0]!;
    for (const name of ['POSITION', 'NORMAL', 'TEXCOORD_0']) {
      const acc = g.doc.accessors[prim0.attributes[name]!]!;
      expect(g.doc.bufferViews[acc.bufferView]!.target).toBe(34962);
    }
    expect(g.doc.accessors[prim0.attributes.TEXCOORD_0!]!.type).toBe('VEC2');
    expect(g.doc.accessors[prim0.attributes.TEXCOORD_0!]!.componentType).toBe(5126);
    expect(g.doc.bufferViews[g.doc.accessors[prim0.indices]!.bufferView]!.target).toBe(34963);
    expect(g.doc.meshes[2]!.primitives[0]!.attributes.TEXCOORD_0).toBeUndefined();          // uvs only where the part has them
    // three: the textures arrive on the materials (the images are not decoded here), the uvs on the geometry
    const meshes = await loadWithThree(bytes);
    expect((meshes[0]!.material as MeshStandardMaterial).map).toBeInstanceOf(Texture);
    expect((meshes[1]!.material as MeshStandardMaterial).map).toBeInstanceOf(Texture);
    expect((meshes[2]!.material as MeshStandardMaterial).map).toBeNull();
    expect(Array.from(meshes[0]!.geometry.getAttribute('uv').array)).toEqual(readAccessor(g, prim0.attributes.TEXCOORD_0!));
  });

  it('writes doubleSided only when true, alphaMode only when not OPAQUE, alphaCutoff only with MASK', async () => {
    const plain = material('Plain');
    const opaque = material('Opaque', { alpha: 'OPAQUE', alphaCutoff: 0.3, doubleSided: false });
    const glass = material('Glass', { alpha: 'BLEND', alphaCutoff: 0.3, doubleSided: true });
    const leaf = material('Leaf', { alpha: 'MASK', alphaCutoff: 0.35 });
    const bytes = writes([plain, opaque, glass, leaf].map((m, i) => strip(`P${i}`, m, 4)));
    const g = readGlb(bytes);
    const [p, o, gl, l] = g.doc.materials as Record<string, unknown>[];
    expect(Object.keys(p!)).toEqual(['name', 'pbrMetallicRoughness']);
    expect(Object.keys(o!)).toEqual(['name', 'pbrMetallicRoughness']);
    expect(gl).toMatchObject({ alphaMode: 'BLEND', doubleSided: true });
    expect(gl).not.toHaveProperty('alphaCutoff');
    expect(l).toMatchObject({ alphaMode: 'MASK', alphaCutoff: 0.35 });
    expect(l).not.toHaveProperty('doubleSided');
    const meshes = await loadWithThree(bytes);
    expect((meshes[2]!.material as MeshStandardMaterial).side).toBe(DoubleSide);
    expect((meshes[2]!.material as MeshStandardMaterial).transparent).toBe(true);
    expect((meshes[3]!.material as MeshStandardMaterial).alphaTest).toBeCloseTo(0.35, 6);
  });
});

describe('writeGlb: what it refuses', () => {
  const part = (patch: Partial<GlbPart>): GlbPart => ({ ...good(), ...patch });
  const cases: [string, () => readonly GlbPart[], RegExp][] = [
    ['no parts', () => [], /at least one part/],
    ['a part with no triangles', () => [part({ indices: new Uint32Array(0) })], /Part 0 \("Seat"\) has no triangles/],
    ['indices that are not a multiple of 3', () => [part({ indices: Uint32Array.from([0, 1, 2, 3]) })], /not a whole number of triangles/],
    ['an index past the last vertex', () => [part({ indices: Uint32Array.from([0, 1, 5]) })], /points past the last vertex/],
    ['an index past the last vertex in a later part', () => [good(), part({ name: 'Leg', indices: Uint32Array.from([0, 1, 99]) })], /Part 1 \("Leg"\): an index \(99\)/],
    ['positions that are not a multiple of 3', () => [part({ positions: new Float32Array(14) })], /not a multiple of 3/],
    ['normals of another length', () => [part({ normals: new Float32Array(12) })], /normal numbers for 5 vertices/],
    ['uvs of another length', () => [part({ uvs: new Float32Array(8) })], /uv numbers for 5 vertices/],
    ['a NaN position', () => [part({ positions: Float32Array.from({ length: 15 }, (_, k) => (k === 7 ? NaN : k)) })], /positions hold a number that is not finite \(at item 7\)/],
    ['an infinite normal', () => [part({ normals: Float32Array.from({ length: 15 }, (_, k) => (k === 2 ? Infinity : 0)) })], /normals hold a number that is not finite/],
    ['a NaN uv', () => [part({ uvs: Float32Array.from({ length: 10 }, (_, k) => (k === 3 ? NaN : 0)) })], /uvs hold a number that is not finite/],
    ['a NaN in a material colour', () => [part({ material: material('Bad', { color: [0.5, NaN, 0.5, 1] }) })], /material "Bad".*not a finite number/],
    ['a non-finite roughness', () => [part({ material: material('Bad', { roughness: Infinity }) })], /material "Bad".*not a finite number/],
    ['a material with a map on a part without uvs', () => [part({ material: material('Tex', { map: png }), uvs: null })], /material "Tex", which has a texture, but it has no uvs/],
    ['a texture whose bytes are not its mime type', () => [part({ material: material('Tex', { map: { bytes: JPEG, mime: 'image/png' } }), uvs: new Float32Array(10) })], /says image\/png but its bytes are not that kind of image/],
  ];
  it.each(cases)('throws a plain sentence for %s', (_name, make, message) => {
    expect(() => writeGlb(make(), 'test')).toThrow(Error);
    expect(() => writeGlb(make(), 'test')).toThrow(message);
  });

  it('writes the same part when the map has uvs (the one refusal above is the missing uvs, nothing else)', () => {
    const ok = part({ material: material('Tex', { map: png }), uvs: new Float32Array(10) });
    expect(() => writeGlb([ok], 'test')).not.toThrow();
  });
});

/** The float32 extremes of x, y, z over a position array. */
function extremes(positions: Float32Array): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < positions.length; k++) {
    min[k % 3] = Math.min(min[k % 3]!, positions[k]!);
    max[k % 3] = Math.max(max[k % 3]!, positions[k]!);
  }
  return { min, max };
}
