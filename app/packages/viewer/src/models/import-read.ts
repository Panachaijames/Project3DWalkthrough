// Step FV1 (docs/fv/FV-DESIGN.md FV-2.3 step 1): a model file as the 3D team sent it, read into plain parts in the file's
// own frame (metres as read, glTF's y up): every node transform baked into the vertices, a mirrored node's triangles turned
// round, every instance counted (the API counts an original's triangles the same way). Main session, 11 Dec 2026.
//
// * GLB: the container is read here first (the checks the API makes on every GLB it keeps: header, chunks, no uri, no
//   required extension, with the API's own sentences), then each base-colour image's bytes are kept and every texture is
//   taken out of the JSON before three's GLTFLoader reads it: no image is decoded here, so nothing waits on an image (in a
//   browser or in Node) and the import decides itself what becomes of each texture (FV-2.3 step 7).
// * FBX: three's FBXLoader, with a loading manager whose one handler answers every texture with an empty one (their file
//   names point outside the file: no request leaves the page). Its UnitScaleFactor (centimetres per unit) is kept for the
//   scale proposal; textures are not carried (a note says so).
import { DoubleSide, LoadingManager, Matrix3, Matrix4, Texture, Vector3 } from 'three';
import type {
  BufferAttribute, BufferGeometry, InstancedMesh, InterleavedBufferAttribute, Loader, Material, Mesh, Object3D,
} from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type ModelFormat = 'glb' | 'fbx';
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

/** An embedded image as the file holds it; `width` and `height` 0 when its header does not tell (a WebP). */
export interface SourceImage { bytes: Uint8Array; mime: ImageMime; width: number; height: number; name: string }

/** A material as the import keeps it: glTF's metal-rough terms, the colour linear. `image`: its base-colour image. */
export interface SourceMaterial {
  name: string;
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  image: number | null;
  doubleSided: boolean;
  alpha: 'OPAQUE' | 'BLEND' | 'MASK';
  alphaCutoff: number;
}

/** One mesh (one material of it, one instance of it) with its transform baked in: metres, y up. */
export interface SourcePart {
  name: string;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array;
  /** Index into the read model's materials. */
  material: number;
  /**
   * The plan angle (degrees, counter-clockwise) of its node's x axis when that axis lies flat (the node turns the part about
   * the vertical, as an exporter places a block); null otherwise. A hint for squaring up (FV-2.3 step 2).
   */
  yaw?: number | null;
}

export interface ReadModel {
  format: ModelFormat;
  parts: SourcePart[];
  materials: SourceMaterial[];
  images: SourceImage[];
  /** Every triangle of the file, every instance counted. */
  triangles: number;
  /** FBX's UnitScaleFactor (centimetres per file unit), when the file gives one. */
  unitScale: number | null;
  notes: string[];
}

/** A file the import cannot take: the message is one or more plain sentences for the staff (the API's where it has one). */
export class ImportRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportRefused';
  }
}

const refuse = (why: string): ImportRefused => new ImportRefused(why);
const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 200);

// ------------------------------------------------------------------------------------------------ images
/** PNG, JPEG or WebP by the first bytes, else null. */
export function sniffImage(b: Uint8Array): ImageMime | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a
      && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45
      && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

/** Width and height from a PNG's IHDR or a JPEG's frame header (no decoding); null when the header does not tell. */
export function imageSize(b: Uint8Array, mime: ImageMime): { width: number; height: number } | null {
  if (mime === 'image/png') {
    if (b.length < 24) return null;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { width: dv.getUint32(16), height: dv.getUint32(20) };
  }
  if (mime !== 'image/jpeg') return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1]!;
    if (marker === 0xff) { i++; continue; }                                         // fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { i += 2; continue; } // markers without a length
    if (marker === 0xd9 || marker === 0xda) return null;                            // end, or scan data before a frame
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (b[i + 5]! << 8) | b[i + 6]!, width: (b[i + 7]! << 8) | b[i + 8]! };
    }
    i += 2 + ((b[i + 2]! << 8) | b[i + 3]!);
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ the GLB container
const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
/** Texture extensions that go with the textures (the import keeps the images itself). */
const TEXTURE_EXTENSIONS = new Set(['KHR_texture_transform', 'KHR_texture_basisu', 'EXT_texture_webp', 'EXT_texture_avif']);

interface Container { json: Record<string, any>; bin: Uint8Array }

/** The JSON and BIN chunks of a GLB, with the API's sentences for a file that is not one (library/glb.py read_glb). */
function readContainer(bytes: Uint8Array): Container {
  if (bytes.length < 12) throw refuse('it is shorter than a GLB header (12 bytes)');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== GLB_MAGIC) throw refuse("it does not start with 'glTF': not a GLB file");
  const version = dv.getUint32(4, true);
  if (version !== 2) throw refuse(`it is glTF version ${version}: only version 2 is read`);
  const length = dv.getUint32(8, true);
  if (length !== bytes.length) throw refuse(`its header says ${length} bytes but the file has ${bytes.length}`);
  let pos = 12;
  let json: Record<string, any> | null = null;
  let bin: Uint8Array | null = null;
  while (pos < length) {
    if (pos + 8 > length) throw refuse('a chunk header runs past the end of the file');
    const len = dv.getUint32(pos, true);
    const type = dv.getUint32(pos + 4, true);
    pos += 8;
    if (pos + len > length) throw refuse('a chunk runs past the end of the file');
    const chunk = bytes.subarray(pos, pos + len);
    pos += len;
    if (json === null) {
      if (type !== CHUNK_JSON) throw refuse('its first chunk is not the JSON chunk');
      let parsed: unknown;
      try {
        parsed = JSON.parse(new TextDecoder().decode(chunk).replace(/[\0\s]+$/, ''));
      } catch (e) {
        throw refuse(`its JSON chunk is not valid JSON (${message(e)})`);
      }
      if (!isObj(parsed)) throw refuse('its JSON chunk is not an object');
      json = parsed;
    } else if (type === CHUNK_BIN && bin === null) {
      bin = chunk;
    }
  }
  if (json === null) throw refuse('it has no JSON chunk');
  if (bin === null) throw refuse('it has no BIN chunk (the geometry has to be inside the file)');
  if (!isObj(json.asset) || !String(json.asset.version ?? '').startsWith('2')) throw refuse('its JSON chunk does not say asset.version 2.0');
  return { json, bin };
}

/** What no GLB the library keeps may do (library/glb.py unsafe_problems, the same sentences). */
function unsafeProblems(json: Record<string, any>): string[] {
  const out: string[] = [];
  const required = json.extensionsRequired;
  if (Array.isArray(required) && required.length) {
    const names = required.slice(0, 4).map(x => String(x).slice(0, 40)).join(', ');
    out.push(`it requires the extension ${names}: nothing here can read it (export without it)`);
  }
  for (const [field, what] of [['buffers', 'buffer'], ['images', 'image']] as const) {
    const items = json[field];
    if (!Array.isArray(items)) continue;
    items.forEach((item, i) => {
      if (isObj(item) && 'uri' in item) out.push(`${what} ${i} names a uri: nothing outside the file may be read (embed it in the file)`);
    });
  }
  return out;
}

/** A GLB of this JSON and BIN chunk (the BIN chunk as it was). */
function container(json: Record<string, any>, bin: Uint8Array): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jl = (text.length + 3) & ~3;
  const bl = (bin.length + 3) & ~3;
  const total = 12 + 8 + jl + 8 + bl;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, GLB_MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, CHUNK_JSON, true);
  out.set(text, 20);
  out.fill(0x20, 20 + text.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true);
  dv.setUint32(24 + jl, CHUNK_BIN, true);
  out.set(bin, 28 + jl);
  return out.buffer;
}

// ------------------------------------------------------------------------------------------------ materials and meshes
const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** A three material (GLTFLoader's standard or physical, FBXLoader's Phong or Lambert) in the import's terms. */
function sourceMaterial(m: Material, image: number | null): SourceMaterial {
  const any = m as Material & { color?: { r: number; g: number; b: number }; metalness?: number; roughness?: number };
  const c = any.color ? [any.color.r, any.color.g, any.color.b] : [0.8, 0.8, 0.8];
  const opacity = typeof m.opacity === 'number' ? clamp01(m.opacity) : 1;
  const alpha = m.alphaTest > 0 ? 'MASK' : (m.transparent || opacity < 1 ? 'BLEND' : 'OPAQUE');
  return {
    name: (m.name || 'material').slice(0, 100),
    color: [clamp01(c[0]!), clamp01(c[1]!), clamp01(c[2]!), opacity],
    metallic: typeof any.metalness === 'number' ? clamp01(any.metalness) : 0,
    roughness: typeof any.roughness === 'number' ? clamp01(any.roughness) : 0.7,
    image,
    doubleSided: m.side === DoubleSide,
    alpha,
    alphaCutoff: m.alphaTest > 0 ? clamp01(m.alphaTest) : 0.5,
  };
}

type Attr = BufferAttribute | InterleavedBufferAttribute;

/** The world matrices a mesh is drawn with: its own, or one per instance. */
function matricesOf(mesh: Mesh): Matrix4[] {
  const im = mesh as unknown as InstancedMesh;
  if (!im.isInstancedMesh) return [mesh.matrixWorld.clone()];
  const out: Matrix4[] = [];
  const m = new Matrix4();
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, m);
    out.push(mesh.matrixWorld.clone().multiply(m));
  }
  return out;
}

/** The triangles [start, start + 3 * tri) of a mesh, their vertices only, baked by M (winding turned round when M mirrors). */
function extractPart(name: string, P: Attr, Nrm: Attr, U: Attr | null, index: BufferAttribute | null, start: number,
  tri: number, M: Matrix4, material: number): SourcePart {
  const N = new Matrix3().getNormalMatrix(M);
  const flip = M.determinant() < 0;
  const e = M.elements;                                      // column 0: where the node's x axis goes
  const ex = Math.hypot(e[0]!, e[1]!, e[2]!);
  const yaw = ex > 0 && Math.abs(e[1]!) / ex < 0.01 ? Math.round((Math.atan2(-e[2]!, e[0]!) * 180) / Math.PI * 1e6) / 1e6 : null;
  const map = new Int32Array(P.count).fill(-1);
  const order: number[] = [];
  const idx = new Uint32Array(tri * 3);
  for (let k = 0; k < tri * 3; k++) {
    const v = index ? index.getX(start + k) : start + k;
    if (!(v >= 0 && v < P.count)) throw refuse('an index points past the last vertex of its mesh');
    let n = map[v]!;
    if (n < 0) { n = order.length; map[v] = n; order.push(v); }
    idx[k] = n;
  }
  if (flip) for (let t = 0; t < idx.length; t += 3) { const a = idx[t + 1]!; idx[t + 1] = idx[t + 2]!; idx[t + 2] = a; }
  const pos = new Float32Array(order.length * 3);
  const nor = new Float32Array(order.length * 3);
  const uvs = U ? new Float32Array(order.length * 2) : null;
  const v3 = new Vector3();
  order.forEach((v, n) => {
    v3.fromBufferAttribute(P, v).applyMatrix4(M);
    if (!Number.isFinite(v3.x) || !Number.isFinite(v3.y) || !Number.isFinite(v3.z)) throw refuse('it holds a vertex that is not a finite number');
    pos[3 * n] = v3.x; pos[3 * n + 1] = v3.y; pos[3 * n + 2] = v3.z;
    v3.fromBufferAttribute(Nrm, v).applyMatrix3(N);
    if (!(v3.lengthSq() > 1e-20) || !Number.isFinite(v3.x + v3.y + v3.z)) v3.set(0, 1, 0);
    v3.normalize();
    nor[3 * n] = v3.x; nor[3 * n + 1] = v3.y; nor[3 * n + 2] = v3.z;
    if (U && uvs) {
      const u = U.getX(v), w = U.getY(v);
      uvs[2 * n] = Number.isFinite(u) ? u : 0; uvs[2 * n + 1] = Number.isFinite(w) ? w : 0;
    }
  });
  return { name, positions: pos, normals: nor, uvs, indices: idx, material, yaw };
}

/** Every mesh under root as parts (its world transform baked in); the triangles, every instance counted. */
function bake(root: Object3D, materialOf: (m: Material) => number, parts: SourcePart[]): number {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse(o => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
  let triangles = 0;
  for (const mesh of meshes) {
    let geometry = mesh.geometry as BufferGeometry;
    if (!geometry?.getAttribute('position')) continue;
    if (!geometry.getAttribute('normal')) { geometry = geometry.clone(); geometry.computeVertexNormals(); }
    const P = geometry.getAttribute('position') as Attr;
    const Nrm = geometry.getAttribute('normal') as Attr;
    const U = (geometry.getAttribute('uv') as Attr | undefined) ?? null;
    const index = geometry.getIndex();
    const total = index ? index.count : P.count;
    const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const M of matricesOf(mesh)) {
      for (const g of groups) {
        const start = Math.max(0, g.start);
        const tri = Math.floor((Math.min(total, g.start + g.count) - start) / 3);
        const mat = mats[g.materialIndex ?? 0] ?? mats[0];
        if (tri <= 0 || !mat) continue;
        parts.push(extractPart((mesh.name || `part ${parts.length + 1}`).slice(0, 100), P, Nrm, U, index, start, tri, M,
          materialOf(mat)));
        triangles += tri;
      }
    }
  }
  return triangles;
}

// ------------------------------------------------------------------------------------------------ GLB
async function readGlbModel(bytes: Uint8Array): Promise<ReadModel> {
  const { json, bin } = readContainer(bytes);
  const unsafe = unsafeProblems(json);
  if (unsafe.length) throw refuse(unsafe.join('; '));
  const notes: string[] = [];

  // the images, by their bytes; the base-colour image of each material
  const images: SourceImage[] = [];
  const imageOf = new Map<number, number>();
  const views = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  (Array.isArray(json.images) ? json.images : []).forEach((img: unknown, i: number) => {
    const view = isObj(img) ? views[img.bufferView as number] : undefined;
    const start = isObj(view) ? Number(view.byteOffset ?? 0) : NaN;
    const len = isObj(view) ? Number(view.byteLength) : NaN;
    if (!(start >= 0 && len > 0 && start + len <= bin.length)) { notes.push(`image ${i} has no data inside the file: left out`); return; }
    const data = bin.slice(start, start + len);
    const mime = sniffImage(data);
    if (!mime) { notes.push(`image ${i} is neither a PNG, a JPEG nor a WebP: left out`); return; }
    const size = imageSize(data, mime) ?? { width: 0, height: 0 };
    const name = isObj(img) && typeof img.name === 'string' && img.name ? img.name.slice(0, 100) : `image ${i}`;
    imageOf.set(i, images.length);
    images.push({ bytes: data, mime, ...size, name });
  });
  const mapOf = new Map<number, number>();
  const textures = Array.isArray(json.textures) ? json.textures : [];
  (Array.isArray(json.materials) ? json.materials : []).forEach((m: unknown, i: number) => {
    const info = isObj(m) && isObj(m.pbrMetallicRoughness) ? m.pbrMetallicRoughness.baseColorTexture : undefined;
    if (!isObj(info)) return;
    const name = isObj(m) && typeof m.name === 'string' && m.name ? m.name : `material ${i}`;
    if ((info.texCoord ?? 0) !== 0) { notes.push(`the material "${name}" reads its texture through a second uv set: shown without it`); return; }
    if (isObj(info.extensions) && 'KHR_texture_transform' in info.extensions) {
      notes.push(`the material "${name}" moves or scales its texture (KHR_texture_transform): the copies show it unmoved`);
    }
    const t = textures[info.index as number];
    const src = isObj(t) ? (t.source ?? t.extensions?.EXT_texture_webp?.source ?? t.extensions?.EXT_texture_avif?.source) : undefined;
    const ours = typeof src === 'number' ? imageOf.get(src) : undefined;
    if (ours !== undefined) mapOf.set(i, ours);
  });

  // the JSON without textures, for GLTFLoader
  const lean = JSON.parse(JSON.stringify(json)) as Record<string, any>;
  delete lean.textures; delete lean.images; delete lean.samplers;
  for (const m of Array.isArray(lean.materials) ? lean.materials : []) {
    if (!isObj(m)) continue;
    delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.extensions;
    if (isObj(m.pbrMetallicRoughness)) { delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  }
  if (Array.isArray(lean.extensionsUsed)) {
    lean.extensionsUsed = lean.extensionsUsed.filter((e: unknown) => !TEXTURE_EXTENSIONS.has(String(e)) && !String(e).startsWith('KHR_materials_'));
  }
  const loader = new GLTFLoader();
  let gltf: Awaited<ReturnType<GLTFLoader['parseAsync']>>;
  try {
    gltf = await loader.parseAsync(container(lean, bin), '');
  } catch (e) {
    throw refuse(`it could not be read as a GLB file (${message(e)})`);
  }

  const materials: SourceMaterial[] = [];
  const byKey = new Map<string | Material, number>();
  const materialOf = (m: Material): number => {
    const ref = gltf.parser.associations.get(m) as { materials?: number } | undefined;
    const key: string | Material = typeof ref?.materials === 'number' ? `g${ref.materials}` : m;
    let i = byKey.get(key);
    if (i === undefined) {
      i = materials.length;
      materials.push(sourceMaterial(m, typeof ref?.materials === 'number' ? mapOf.get(ref.materials) ?? null : null));
      byKey.set(key, i);
    }
    return i;
  };
  const parts: SourcePart[] = [];
  const triangles = bake(gltf.scene, materialOf, parts);
  return { format: 'glb', parts, materials, images, triangles, unitScale: null, notes };
}

// ------------------------------------------------------------------------------------------------ FBX
const startsWithText = (b: Uint8Array, text: string): boolean => {
  if (b.length < text.length) return false;
  for (let i = 0; i < text.length; i++) if (b[i] !== text.charCodeAt(i)) return false;
  return true;
};

/** The API's FBX check (library/glb.py fbx_problem): null for an FBX by its header. */
export function fbxProblem(bytes: Uint8Array): string | null {
  if (startsWithText(bytes, 'Kaydara FBX Binary')) return null;
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 262144)));
  if (head.includes('FBXHeaderExtension')) return null;
  return "it is not an FBX file: it neither starts with 'Kaydara FBX Binary' nor holds an FBXHeaderExtension";
}

function readFbxModel(bytes: Uint8Array): ReadModel {
  const problem = fbxProblem(bytes);
  if (problem) throw refuse(problem);
  // every texture the file names is answered with an empty one: nothing is fetched
  const manager = new LoadingManager();
  const stub = {
    path: '',
    crossOrigin: 'anonymous',
    setPath(p?: string) { this.path = p ?? ''; return this; },
    setCrossOrigin() { return this; },
    load: () => new Texture(),
  };
  manager.addHandler(/.*/, stub as unknown as Loader);
  let root: Object3D;
  try {
    root = new FBXLoader(manager).parse(bytes.slice().buffer, '');
  } catch (e) {
    throw refuse(`it could not be read as an FBX file (${message(e)})`);
  }
  const notes: string[] = [];
  const materials: SourceMaterial[] = [];
  const byMaterial = new Map<Material, number>();
  let mapped = false;
  const materialOf = (m: Material): number => {
    let i = byMaterial.get(m);
    if (i === undefined) {
      if ((m as Material & { map?: unknown }).map) mapped = true;
      i = materials.length;
      materials.push(sourceMaterial(m, null));
      byMaterial.set(m, i);
    }
    return i;
  };
  const parts: SourcePart[] = [];
  const triangles = bake(root, materialOf, parts);
  if (mapped) notes.push("the FBX file's textures are not carried (their files are outside it): its materials' colours are shown");
  const usf = (root.userData as { unitScaleFactor?: unknown }).unitScaleFactor;
  const unitScale = typeof usf === 'number' && Number.isFinite(usf) && usf > 0 ? usf : null;
  return { format: 'fbx', parts, materials, images: [], triangles, unitScale, notes };
}

// ------------------------------------------------------------------------------------------------ either
/** 'glb' or 'fbx' by the bytes (and the name when the bytes are neither); a refusal for anything else. */
export function formatOf(name: string, bytes: Uint8Array): ModelFormat {
  if (startsWithText(bytes, 'glTF')) return 'glb';
  if (startsWithText(bytes, 'Kaydara FBX Binary')) return 'fbx';
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  if (ext === 'glb') return 'glb';                         // not 'glTF': readContainer says so
  if (ext === 'fbx') return 'fbx';                         // an ASCII FBX, or not one: fbxProblem says so
  throw refuse('only a .glb or an .fbx file can be imported');
}

/** The file's parts, materials and images (FV-2.3 step 1). ImportRefused, with plain sentences, for a file it cannot take. */
export async function readModel(name: string, bytes: Uint8Array): Promise<ReadModel> {
  const format = formatOf(name, bytes);
  const model = format === 'glb' ? await readGlbModel(bytes) : readFbxModel(bytes);
  if (!model.parts.length || model.triangles < 1) throw refuse('it holds no triangles');
  return model;
}
