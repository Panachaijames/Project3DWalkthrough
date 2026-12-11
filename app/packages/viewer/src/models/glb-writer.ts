// The GLB writer of the model import (step FV, docs/fv/FV-DESIGN.md FV-2.3 step 8; work order M1c): plain bytes, no three.js.
// One glTF 2.0 binary (https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html): a 12-byte header, one JSON chunk padded
// with spaces, one BIN chunk padded with zeros. Written by Sonnet (work order M1c), 11 Dec 2026.
//
// What the file holds (and what the API's `library/glb.py` checks on a served copy):
//   * one node per part, `{ name, mesh }` and NO transform key at all (the import has baked every transform into the
//     vertices; the API refuses a copy whose nodes have one);
//   * one mesh per part with one triangle primitive: POSITION (float VEC3, with `min` and `max` taken from the float32
//     values), NORMAL, TEXCOORD_0 only when the part has uvs, and indices: 16-bit when the part has at most 65,535
//     vertices (so no index is 65,535, the restart value the spec forbids), else 32-bit;
//   * one buffer (the BIN chunk), tightly packed buffer views (no byteStride) that each start at a multiple of 4, `target`
//     34962 for vertex data and 34963 for indices, none for an embedded image;
//   * materials and images written once each, by OBJECT identity, in first-use order; one sampler when there is an image;
//   * no uri anywhere, no extension, nothing random and no clock: the same input gives the same bytes.

export interface GlbImage { bytes: Uint8Array; mime: 'image/png' | 'image/jpeg' }
export interface GlbMaterial {
  name: string;
  /** baseColorFactor, linear RGBA 0..1. */
  color: [number, number, number, number];
  /** 0..1 each. */
  metallic: number; roughness: number;
  /** The base-colour texture (needs uvs on every part that uses the material). */
  map?: GlbImage | null;
  doubleSided?: boolean;
  alpha?: 'OPAQUE' | 'BLEND' | 'MASK'; alphaCutoff?: number;
}
export interface GlbPart {
  name: string;
  /** x, y, z per vertex: metres, glTF frame (y up). */
  positions: Float32Array;
  /** Unit vectors, the same vertex count as `positions`. */
  normals: Float32Array;
  /** u, v per vertex (TEXCOORD_0). */
  uvs?: Float32Array | null;
  /** Triangles: a multiple of 3 indices into the vertices. */
  indices: Uint32Array;
  material: GlbMaterial;
}

const GLB_MAGIC = 0x46546c67;          // 'glTF', little-endian
const CHUNK_JSON = 0x4e4f534a;         // 'JSON'
const CHUNK_BIN = 0x004e4942;          // 'BIN\0'
const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_INT = 5125;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
/** Most vertices a part can have and still use 16-bit indices: the largest index is then 65,534 (65,535 is the restart value). */
const MAX_SHORT_VERTICES = 65535;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

const LITTLE_ENDIAN_HOST = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

// ------------------------------------------------------------------------------------------------ checks
const label = (i: number, part: GlbPart): string => `Part ${i} (${JSON.stringify(String(part.name))})`;

function firstNotFinite(values: ArrayLike<number>): number {
  for (let i = 0; i < values.length; i++) if (!Number.isFinite(values[i]!)) return i;
  return -1;
}

function checkMaterial(m: GlbMaterial, who: string): void {
  const nums: number[] = [...m.color, m.metallic, m.roughness];
  if (m.color.length !== 4) throw new Error(`${who}: the material "${m.name}" needs a colour of four numbers (red, green, blue, alpha).`);
  if (m.alphaCutoff !== undefined) nums.push(m.alphaCutoff);
  if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    throw new Error(`${who}: the material "${m.name}" has a colour, metallic, roughness or alpha cutoff that is not a finite number.`);
  }
  if (m.map) checkImage(m.map, m.name);
}

function checkImage(image: GlbImage, materialName: string): void {
  const want = image.mime === 'image/png' ? PNG_MAGIC : image.mime === 'image/jpeg' ? JPEG_MAGIC : null;
  if (!want) throw new Error(`The texture of material "${materialName}" is ${String(image.mime)}: only PNG and JPEG can be embedded.`);
  if (image.bytes.length < want.length || want.some((b, k) => image.bytes[k] !== b)) {
    throw new Error(`The texture of material "${materialName}" says ${image.mime} but its bytes are not that kind of image.`);
  }
}

function checkPart(part: GlbPart, i: number): void {
  const who = label(i, part);
  const { positions, normals, uvs, indices } = part;
  if (positions.length % 3 !== 0) throw new Error(`${who}: the positions are ${positions.length} numbers long, not a multiple of 3 (x, y, z per vertex).`);
  const vertices = positions.length / 3;
  if (normals.length !== positions.length) {
    throw new Error(`${who}: ${normals.length} normal numbers for ${vertices} vertices (${positions.length} expected).`);
  }
  if (uvs && uvs.length !== vertices * 2) throw new Error(`${who}: ${uvs.length} uv numbers for ${vertices} vertices (${vertices * 2} expected).`);
  if (indices.length === 0) throw new Error(`${who} has no triangles.`);
  if (indices.length % 3 !== 0) throw new Error(`${who}: ${indices.length} indices are not a whole number of triangles (a multiple of 3).`);
  for (const [what, values] of [['positions', positions], ['normals', normals], ['uvs', uvs ?? new Float32Array(0)]] as const) {
    const bad = firstNotFinite(values);
    if (bad >= 0) throw new Error(`${who}: the ${what} hold a number that is not finite (at item ${bad}).`);
  }
  let top = 0;
  for (let k = 0; k < indices.length; k++) if (indices[k]! > top) top = indices[k]!;
  if (top >= vertices) throw new Error(`${who}: an index (${top}) points past the last vertex (${vertices} vertices).`);
  checkMaterial(part.material, who);
  if (part.material.map && !uvs) {
    throw new Error(`${who} uses the material "${part.material.name}", which has a texture, but it has no uvs.`);
  }
}

// ------------------------------------------------------------------------------------------------ the binary chunk
/** The BIN chunk under construction: pieces appended one after another, each starting at a multiple of 4. */
class BinBuilder {
  private readonly pieces: { offset: number; bytes: Uint8Array }[] = [];
  private size = 0;

  /** Append bytes; returns the buffer view's offset. The next piece starts at the next multiple of 4. */
  add(bytes: Uint8Array): number {
    const offset = this.size;
    this.pieces.push({ offset, bytes });
    this.size = offset + ((bytes.byteLength + 3) & ~3);
    return offset;
  }

  get length(): number { return this.size; }

  writeTo(out: Uint8Array, at: number): void {
    for (const p of this.pieces) out.set(p.bytes, at + p.offset);      // the gaps stay zero: `out` is new
  }
}

/** The little-endian bytes of a typed array (a view, not a copy, on a little-endian host). */
function leBytes(array: Float32Array | Uint32Array | Uint16Array): Uint8Array {
  if (LITTLE_ENDIAN_HOST) return new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  const out = new Uint8Array(array.byteLength);
  const view = new DataView(out.buffer);
  const size = array.BYTES_PER_ELEMENT;
  for (let k = 0; k < array.length; k++) {
    if (array instanceof Float32Array) view.setFloat32(k * size, array[k]!, true);
    else if (array instanceof Uint32Array) view.setUint32(k * size, array[k]!, true);
    else view.setUint16(k * size, array[k]!, true);
  }
  return out;
}

function extent(positions: Float32Array): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < positions.length; k += 3) {
    for (let a = 0; a < 3; a++) {
      const v = positions[k + a]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
  }
  return { min, max };
}

// ------------------------------------------------------------------------------------------------ the writer
interface Json { [key: string]: unknown }

/**
 * One GLB with a node and a mesh per part. Throws an Error with a plain sentence for a file that cannot be written: no
 * parts, a part with no triangles, indices that are not whole triangles or point past the last vertex, positions / normals /
 * uvs of the wrong length, a number that is not finite, a material with a texture on a part without uvs.
 */
export function writeGlb(parts: readonly GlbPart[], generator: string): Uint8Array {
  if (parts.length === 0) throw new Error('A GLB needs at least one part: none was given.');
  parts.forEach(checkPart);

  const bin = new BinBuilder();
  const bufferViews: Json[] = [];
  const accessors: Json[] = [];
  const view = (bytes: Uint8Array, target: number | null): number => {
    const byteOffset = bin.add(bytes);
    const v: Json = { buffer: 0, byteOffset, byteLength: bytes.byteLength };
    if (target !== null) v.target = target;
    bufferViews.push(v);
    return bufferViews.length - 1;
  };
  const accessor = (bufferView: number, componentType: number, count: number, type: string, bounds?: Json): number => {
    accessors.push({ bufferView, componentType, count, type, ...bounds });
    return accessors.length - 1;
  };

  // materials and images by object identity, first use first
  const materialIndex = new Map<GlbMaterial, number>();
  const imageIndex = new Map<GlbImage, number>();
  const materialList: GlbMaterial[] = [];
  const imageList: GlbImage[] = [];
  for (const part of parts) {
    const m = part.material;
    if (!materialIndex.has(m)) { materialIndex.set(m, materialList.length); materialList.push(m); }
    if (m.map && !imageIndex.has(m.map)) { imageIndex.set(m.map, imageList.length); imageList.push(m.map); }
  }

  const nodes: Json[] = [];
  const meshes: Json[] = [];
  parts.forEach((part, i) => {
    const vertices = part.positions.length / 3;
    const attributes: Json = {};
    const { min, max } = extent(part.positions);
    attributes.POSITION = accessor(view(leBytes(part.positions), ARRAY_BUFFER), FLOAT, vertices, 'VEC3', { min, max });
    attributes.NORMAL = accessor(view(leBytes(part.normals), ARRAY_BUFFER), FLOAT, vertices, 'VEC3');
    if (part.uvs) attributes.TEXCOORD_0 = accessor(view(leBytes(part.uvs), ARRAY_BUFFER), FLOAT, vertices, 'VEC2');
    const short = vertices <= MAX_SHORT_VERTICES;
    const indexBytes = leBytes(short ? Uint16Array.from(part.indices) : part.indices);
    const indices = accessor(view(indexBytes, ELEMENT_ARRAY_BUFFER), short ? UNSIGNED_SHORT : UNSIGNED_INT, part.indices.length, 'SCALAR');
    meshes.push({ primitives: [{ attributes, indices, material: materialIndex.get(part.material)!, mode: 4 }] });
    nodes.push({ name: part.name, mesh: i });
  });

  const images: Json[] = imageList.map((image) => ({ bufferView: view(image.bytes, null), mimeType: image.mime }));

  const materials: Json[] = materialList.map((m) => {
    const pbr: Json = { baseColorFactor: [...m.color], metallicFactor: m.metallic, roughnessFactor: m.roughness };
    if (m.map) pbr.baseColorTexture = { index: imageIndex.get(m.map)! };       // one texture per image: the same number
    const out: Json = { name: m.name, pbrMetallicRoughness: pbr };
    if (m.alpha && m.alpha !== 'OPAQUE') out.alphaMode = m.alpha;
    if (m.alpha === 'MASK' && m.alphaCutoff !== undefined) out.alphaCutoff = m.alphaCutoff;
    if (m.doubleSided === true) out.doubleSided = true;
    return out;
  });

  const doc: Json = {
    asset: { version: '2.0', generator },
    scene: 0,
    scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
  };
  if (images.length > 0) {
    doc.textures = images.map((_, i) => ({ sampler: 0, source: i }));
    doc.images = images;
    doc.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  }
  doc.accessors = accessors;
  doc.bufferViews = bufferViews;
  doc.buffers = [{ byteLength: bin.length }];

  const json = new TextEncoder().encode(JSON.stringify(doc));
  const jsonLength = (json.length + 3) & ~3;
  const total = 12 + 8 + jsonLength + 8 + bin.length;
  const out = new Uint8Array(total);
  const head = new DataView(out.buffer);
  head.setUint32(0, GLB_MAGIC, true);
  head.setUint32(4, 2, true);
  head.setUint32(8, total, true);
  head.setUint32(12, jsonLength, true);
  head.setUint32(16, CHUNK_JSON, true);
  out.set(json, 20);
  out.fill(0x20, 20 + json.length, 20 + jsonLength);                 // the JSON chunk is padded with spaces
  head.setUint32(20 + jsonLength, bin.length, true);
  head.setUint32(24 + jsonLength, CHUNK_BIN, true);
  bin.writeTo(out, 28 + jsonLength);                                 // the BIN chunk is padded with zeros (new bytes are 0)
  return out;
}
