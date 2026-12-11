// The model copies' files (step FV1, docs/fv/FV-DESIGN.md FV-2.6 "Load"). Written by the main session, 11 Dec 2026.
//   One fetch and one parse per copy URL, shared by every box that shows it: each box shows a clone (three's clone shares
//   the geometries and the materials; plain copies, not instancing: plan 2.5). A file starts loading when a box first
//   wants it; its geometries, materials and textures are this cache's, freed when the library no longer names the file
//   (keepOnly) or when the viewer goes (dispose: pending fetches aborted, late results freed at once).
//   A file that fails leaves the boxes (the card says so) and is logged once.
//   The look of every material (opacity, transparency) is recorded at load: the build replay's fade reaches whatever hangs
//   under a box before the model layer can take the models off (replay/index.ts enter, apply(0)), so restoreLooks puts the
//   recorded look back (FV-2.6 "Models are detached while a build replay plays").
import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface CopyFile {
  readonly url: string;
  state: 'loading' | 'ready' | 'failed';
  /** The parsed scene (never shown itself: boxes show clones of it). */
  scene: Object3D | null;
  /** Triangles of the file as drawn (every mesh of the scene, triangle lists). */
  triangles: number;
  error: string | null;
}

/** Reads one copy: the bytes at `url` parsed into a scene. Aborted through `signal` when the viewer goes. */
export type ReadCopy = (url: string, signal: AbortSignal) => Promise<Object3D>;

/** The viewer's reader: fetch (http(s):, data: or blob:) and three's GLTFLoader. */
export const readGlb: ReadCopy = async (url, signal) => {
  const r = await fetch(url, { signal, credentials: 'same-origin' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const bytes = await r.arrayBuffer();
  if (signal.aborted) throw new DOMException('aborted', 'AbortError');
  return (await new GLTFLoader().parseAsync(bytes, '')).scene;
};

export interface CopyCache {
  /** The file at `url`, loading it when it is new. */
  get(url: string): CopyFile;
  /** Whether a file is known (loading, ready or failed). */
  has(url: string): boolean;
  /** Frees every file whose URL is not in `keep` (the library changed). */
  keepOnly(keep: ReadonlySet<string>): void;
  /** Every ready file's materials back to the look they loaded with. */
  restoreLooks(): void;
  dispose(): void;
}

interface Owned { geometries: Set<BufferGeometry>; materials: Set<Material>; textures: Set<Texture> }
interface Entry extends CopyFile { abort: AbortController; owned: Owned | null; looks: Map<Material, { opacity: number; transparent: boolean }> }

const materialsOf = (o: Object3D): Material[] => {
  const m = (o as Object3D & { material?: Material | Material[] }).material;
  return m ? (Array.isArray(m) ? m : [m]) : [];
};

/** Everything of a parsed scene that holds GPU memory, each once. */
function ownedOf(scene: Object3D): Owned {
  const owned: Owned = { geometries: new Set(), materials: new Set(), textures: new Set() };
  scene.traverse(o => {
    const g = (o as Object3D & { geometry?: BufferGeometry }).geometry;
    if (g) owned.geometries.add(g);
    for (const m of materialsOf(o)) {
      owned.materials.add(m);
      for (const v of Object.values(m)) if (v && (v as Texture).isTexture) owned.textures.add(v as Texture);
    }
  });
  return owned;
}

/** Triangles a scene draws (triangle lists; a mesh without an index counts its vertices). */
export function trianglesOf(scene: Object3D): number {
  let n = 0;
  scene.traverse(o => {
    const m = o as Object3D & { isMesh?: boolean; geometry?: BufferGeometry };
    if (!m.isMesh || !m.geometry) return;
    const g = m.geometry, count = g.index ? g.index.count : g.getAttribute('position')?.count ?? 0;
    n += Math.floor(count / 3);
  });
  return n;
}

const free = (o: Owned) => {
  for (const g of o.geometries) g.dispose();
  for (const m of o.materials) m.dispose();
  for (const t of o.textures) t.dispose();
};

/**
 * The cache. `settled(file)` is called once per file when it is ready or failed (never after dispose); `warn` logs a
 * failure once per URL.
 */
export function makeCopyCache(read: ReadCopy, settled: (f: CopyFile) => void, warn: (message: string) => void): CopyCache {
  const files = new Map<string, Entry>();
  let disposed = false;

  function load(e: Entry): void {
    read(e.url, e.abort.signal).then(scene => {
      const owned = ownedOf(scene);
      if (disposed || files.get(e.url) !== e) { free(owned); return; }      // the viewer or the file went meanwhile
      e.owned = owned;
      for (const m of owned.materials) e.looks.set(m, { opacity: m.opacity, transparent: m.transparent });
      e.scene = scene;
      e.triangles = trianglesOf(scene);
      e.state = 'ready';
      settled(e);
    }, (err: unknown) => {
      if (disposed || files.get(e.url) !== e) return;
      e.state = 'failed';
      e.error = err instanceof Error ? err.message : String(err);
      warn(`[viewer] a furniture model did not load (${e.url.slice(0, 120)}): ${e.error}`);
      settled(e);
    });
  }

  function drop(e: Entry): void {
    files.delete(e.url);
    e.abort.abort();
    if (e.owned) free(e.owned);
    e.owned = null; e.scene = null;
  }

  return {
    get(url) {
      let e = files.get(url);
      if (!e) {
        e = { url, state: 'loading', scene: null, triangles: 0, error: null, abort: new AbortController(), owned: null, looks: new Map() };
        files.set(url, e);
        if (!disposed) load(e);
      }
      return e;
    },
    has: url => files.has(url),
    keepOnly(keep) {
      for (const e of [...files.values()]) if (!keep.has(e.url)) drop(e);
    },
    restoreLooks() {
      for (const e of files.values()) for (const [m, look] of e.looks) {
        m.opacity = look.opacity;
        if (m.transparent !== look.transparent) { m.transparent = look.transparent; m.needsUpdate = true; }
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const e of [...files.values()]) drop(e);
    },
  };
}
