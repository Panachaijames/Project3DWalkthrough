// @vitest-environment happy-dom
// Step FV (docs/fv/FV-DESIGN.md FV-2.3, FV-2.8): createModelPreview (src/models/preview.ts), the Library page's small 3D view of
// one furniture model, on a fake renderer (no WebGL): what a show gives, the camera framing every corner, the front arrow, the
// freeing of every geometry, material and texture, superseded shows, URL sources, render on demand, dispose, a start that fails.
// Written by Sonnet, 11 Dec 2026.
import { mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Texture, Vector3,
  type Camera, type GridHelper, type Object3D, type PerspectiveCamera,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { writeGlb, type GlbPart } from '../../../src/models/glb-writer';
import { createModelPreview, type ModelPreview, type ModelPreviewOptions, type PreviewRenderer } from '../../../src/models/import';
import { APP } from '../furniture/util';

// ------------------------------------------------------------------------------------------------ fakes
class FakeRenderer implements PreviewRenderer {
  readonly domElement = document.createElement('canvas');
  readonly renders: { scene: Object3D; camera: Camera }[] = [];
  readonly sizes: [number, number, boolean | undefined][] = [];
  readonly ratios: number[] = [];
  readonly calls: string[] = [];
  disposed = 0;
  lost = 0;
  setPixelRatio(ratio: number): void { this.ratios.push(ratio); }
  setSize(width: number, height: number, updateStyle?: boolean): void { this.sizes.push([width, height, updateStyle]); }
  render(scene: Object3D, camera: Camera): void { this.renders.push({ scene, camera }); }
  dispose(): void { this.disposed++; this.calls.push('dispose'); }
  forceContextLoss(): void { this.lost++; this.calls.push('forceContextLoss'); }
  get last(): { scene: Object3D; camera: PerspectiveCamera } {
    const r = this.renders[this.renders.length - 1]!;
    return { scene: r.scene, camera: r.camera as PerspectiveCamera };
  }
}

/** requestAnimationFrame by hand: nothing renders until a test runs the frame. */
let frames: { id: number; cb: () => void }[] = [];
let frameId = 0;
const runFrame = (): void => { const now = frames.splice(0); for (const f of now) f.cb(); };

function stubFrames(): void {
  frames = []; frameId = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => { const id = ++frameId; frames.push({ id, cb: () => cb(0) }); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => { frames = frames.filter(f => f.id !== id); });
}

function setHostSize(host: HTMLElement, width: number, height: number): void {
  Object.defineProperty(host, 'clientWidth', { value: width, configurable: true });
  Object.defineProperty(host, 'clientHeight', { value: height, configurable: true });
}

interface Made { preview: ModelPreview; r: FakeRenderer; host: HTMLElement }
const hosts: HTMLElement[] = [];
const previews: ModelPreview[] = [];
function make(options: ModelPreviewOptions = {}, size: [number, number] = [600, 400]): Made {
  const host = document.createElement('div');
  setHostSize(host, size[0], size[1]);
  document.body.appendChild(host);
  hosts.push(host);
  const r = new FakeRenderer();
  const preview = createModelPreview(host, { makeRenderer: () => r, ...options });
  previews.push(preview);
  return { preview, r, host };
}

// ------------------------------------------------------------------------------------------------ GLBs
const wood = { name: 'wood', color: [0.6, 0.4, 0.2, 1] as [number, number, number, number], metallic: 0, roughness: 0.7 };

/** A hand-made box: 24 vertices, 12 triangles, base on y = 0, centred on (cx, cz). */
function boxPart(w: number, h: number, d: number, cx = 0, cz = 0, name = 'box'): GlbPart {
  const half = [w / 2, h / 2, d / 2];
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  for (let a = 0; a < 3; a++) {
    for (const s of [-1, 1]) {
      const b = (a + 1) % 3, c = (a + 2) % 3, first = positions.length / 3;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const p = [0, 0, 0], n = [0, 0, 0];
        p[a] = s * half[a]!; p[b] = i * half[b]!; p[c] = j * half[c]!;
        n[a] = s;
        positions.push(p[0]! + cx, p[1]! + h / 2, p[2]! + cz);
        normals.push(...n);
      }
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  return { name, positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices), material: wood };
}
const boxGlb = (w = 0.6, h = 0.75, d = 0.4, cx = 0, cz = 0): Uint8Array => writeGlb([boxPart(w, h, d, cx, cz)], 'preview-test');

let tinyGlb: Uint8Array;
beforeAll(async () => {
  const { makeAll } = await import(path.join(APP, 'tools/fv/make-test-glb.mjs')) as { makeAll(dir: string): unknown };
  const dir = path.join(process.env.WT_TMP || os.tmpdir(), `wt-fv-preview-glb-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  makeAll(dir);
  tinyGlb = new Uint8Array(readFileSync(path.join(dir, 'tiny.glb')));
});

// ------------------------------------------------------------------------------------------------ watching the parser
/** Which geometries and materials of a parsed scene were freed (their 'dispose' events). */
interface Watch { total: number; freed: () => number; scene: Object3D }
function watch(root: Object3D): Watch {
  let total = 0, freed = 0;
  const once = (o: { addEventListener(t: 'dispose', f: () => void): void }) => { total++; o.addEventListener('dispose', () => { freed++; }); };
  const seen = new Set<unknown>();
  root.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    for (const x of [m.geometry, ...(Array.isArray(m.material) ? m.material : [m.material])]) if (!seen.has(x)) { seen.add(x); once(x); }
  });
  return { total, freed: () => freed, scene: root };
}

const watched: Watch[] = [];
let gates: Promise<void>[] = [];
const realParse = GLTFLoader.prototype.parseAsync;
function spyParser(): void {
  watched.length = 0; gates = [];
  let calls = 0;
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockImplementation(async function (this: GLTFLoader, data: ArrayBuffer | string, p: string) {
    const index = calls++, gate = gates[index];
    if (gate) await gate;
    const gltf = await realParse.call(this, data, p);
    watched[index] = watch(gltf.scene);
    return gltf;
  });
}
function gate(index: number): () => void {
  let release!: () => void;
  gates[index] = new Promise<void>(r => { release = r; });
  return release;
}

const modelOf = (r: FakeRenderer): Object3D | undefined => r.last.scene.getObjectByName('model');
const arrowOf = (r: FakeRenderer): Mesh | undefined => r.last.scene.getObjectByName('front-arrow') as Mesh | undefined;
const gridsOf = (scene: Object3D): Object3D[] => scene.children.filter(o => o.type === 'GridHelper');
const boundsOf = (o: Object3D): Box3 => { o.updateMatrixWorld(true); return new Box3().setFromObject(o, true); };

function expectInView(r: FakeRenderer, box: Box3): void {
  const camera = r.last.camera;
  camera.updateMatrixWorld(true);
  const { min, max } = box;
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const p = new Vector3(x, y, z).project(camera);
    expect(Math.abs(p.x), `corner ${x} ${y} ${z}: x`).toBeLessThanOrEqual(1);
    expect(Math.abs(p.y), `corner ${x} ${y} ${z}: y`).toBeLessThanOrEqual(1);
    expect(p.z, `corner ${x} ${y} ${z}: depth`).toBeGreaterThanOrEqual(-1);
    expect(p.z, `corner ${x} ${y} ${z}: depth`).toBeLessThanOrEqual(1);
  }
}

beforeEach(() => { stubFrames(); });
afterEach(() => {
  for (const p of previews.splice(0)) p.dispose();
  for (const h of hosts.splice(0)) h.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ------------------------------------------------------------------------------------------------ the tests
describe('show(bytes)', () => {
  it('gives the triangles and the size, puts the canvas in the host and renders once, after the frame', async () => {
    const { preview, r, host } = make();
    expect(host.contains(r.domElement)).toBe(true);
    expect(r.domElement.style.width).toBe('100%');
    expect(r.domElement.style.height).toBe('100%');
    expect(r.domElement.style.display).toBe('block');
    expect(r.sizes).toEqual([[600, 400, false]]);
    expect(r.ratios).toEqual([1]);
    const info = await preview.show(boxGlb());
    expect(info).toEqual({ triangles: 12, size: [600, 750, 400] });
    expect(r.renders.length).toBe(0);                    // nothing yet: the render waits for the frame
    runFrame();
    expect(r.renders.length).toBe(1);
    const model = modelOf(r)!;
    expect(model).toBeDefined();
    const b = boundsOf(model);
    expect(b.min.y).toBeCloseTo(0, 6);
    expect(b.max.y).toBeCloseTo(0.75, 6);
  });

  it('copies the exact range of a view into a bigger buffer', async () => {
    const glb = boxGlb();
    const big = new Uint8Array(glb.length + 40);
    big.fill(0xaa);
    big.set(glb, 16);
    const { preview } = make();
    expect(await preview.show(big.subarray(16, 16 + glb.length))).toEqual({ triangles: 12, size: [600, 750, 400] });
  });

  it('shows the scaffold\'s tiny.glb (one 0.3 m box) with every corner in view', async () => {
    const { preview, r } = make();
    expect(await preview.show(tinyGlb)).toEqual({ triangles: 12, size: [300, 300, 300] });
    runFrame();
    expectInView(r, boundsOf(modelOf(r)!));
  });

  it('frames every corner of the bounds inside the view, wide or tall, near or far from the origin', async () => {
    for (const [w, h, cx, cz, size] of [
      [0.6, 0.75, 0, 0, [600, 400]], [0.6, 0.75, 0, 0, [100, 600]], [0.6, 0.75, 0, 0, [900, 120]],
      [3, 0.9, 1.2, -0.8, [500, 500]], [0.12, 0.3, -0.5, 0.4, [300, 200]], [0.6, 2.4, 0, 0, [200, 700]],
    ] as const) {
      const { preview, r } = make({}, [size[0], size[1]]);
      await preview.show(boxGlb(w, h, 0.4, cx, cz));
      runFrame();
      expectInView(r, boundsOf(modelOf(r)!));
      preview.dispose();
    }
  });

  it('looks from the front, right and above, from outside the model, with near and far from that distance', async () => {
    const { preview, r } = make();
    await preview.show(boxGlb());
    runFrame();
    const box = boundsOf(modelOf(r)!), centre = box.getCenter(new Vector3());
    const camera = r.last.camera;
    const dir = camera.position.clone().sub(centre);
    const dist = dir.length();
    dir.normalize();
    const want = new Vector3(1, 0.8, 1.6).normalize();
    expect(dir.distanceTo(want)).toBeLessThan(1e-6);
    expect(camera.fov).toBe(35);
    expect(camera.near).toBeGreaterThan(0);
    expect(camera.near).toBeLessThan(dist - box.getSize(new Vector3()).length() / 2);
    expect(camera.far).toBeGreaterThan(dist + box.getSize(new Vector3()).length());
  });

  it('puts the grid on y = 0 in 0.5 m squares, at least 2 m, and larger when the model needs it', async () => {
    const { preview, r } = make();
    await preview.show(boxGlb());
    runFrame();
    const grid = gridsOf(r.last.scene)[0]!;
    expect(grid.position.y).toBe(0);
    let g = new Box3().setFromObject(grid).getSize(new Vector3());
    expect(g.x).toBe(2);
    expect(g.z).toBe(2);
    await preview.show(boxGlb(3, 0.9, 0.5, 1.2, 0));        // reaches x = 2.7
    runFrame();
    const grid2 = gridsOf(r.last.scene);
    expect(grid2.length).toBe(1);                              // the old grid is gone
    const gb = new Box3().setFromObject(grid2[0]!);
    g = gb.getSize(new Vector3());
    expect(g.x % 0.5).toBe(0);
    expect(gb.max.x).toBeGreaterThanOrEqual(2.7);
    expect(gb.min.x).toBeLessThanOrEqual(-2.7);
  });
});

describe('the front arrow', () => {
  it('lies flat on the floor in front of the +z face, pointing +z, 0.25 x the larger floor side long (0.15 - 0.6 m)', async () => {
    for (const [w, d, length] of [[1.2, 0.8, 0.3], [3, 1, 0.6], [0.2, 0.2, 0.15], [0.6, 0.4, 0.15]] as const) {
      const { preview, r } = make();
      await preview.show(boxGlb(w, 0.7, d, 0.1, -0.2));
      runFrame();
      const model = boundsOf(modelOf(r)!), arrow = arrowOf(r)!;
      expect(arrow).toBeDefined();
      expect(arrow.visible).toBe(true);
      const a = boundsOf(arrow);
      expect(a.min.z).toBeCloseTo(model.max.z + 0.05, 5);
      expect(a.max.z - a.min.z).toBeCloseTo(length, 5);
      expect(a.min.y).toBeCloseTo(0.001, 6);
      expect(a.max.y).toBeCloseTo(0.001, 6);
      expect(a.getCenter(new Vector3()).x).toBeCloseTo(model.getCenter(new Vector3()).x, 5);
      // it points +z: the wide end (the head) is at the far side
      const geo = arrow.geometry;
      const pos = geo.getAttribute('position');
      const wide = (z: number) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < pos.count; i++) { const p = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(arrow.matrixWorld); if (Math.abs(p.z - z) < 1e-6) { lo = Math.min(lo, p.x); hi = Math.max(hi, p.x); } } return hi - lo; };
      expect(wide(a.max.z)).toBe(0);                             // the tip is a point at the far end
      expect(wide(a.min.z)).toBeGreaterThan(0);                  // the shaft's blunt end at the near one
      const mat = arrow.material as MeshBasicMaterial;
      expect(mat.color.getHex()).toBe(0xe0662f);
      expect(mat.side).toBe(2);                                  // DoubleSide
      preview.dispose();
    }
  });

  it('setFront(false / true) hides and shows it, one render each, and the choice survives a new model', async () => {
    const { preview, r } = make();
    await preview.show(boxGlb());
    runFrame();
    preview.setFront(false);
    runFrame();
    expect(r.renders.length).toBe(2);
    expect(arrowOf(r)!.visible).toBe(false);
    await preview.show(boxGlb(0.5, 0.5, 0.5));
    runFrame();
    expect(arrowOf(r)!.visible).toBe(false);
    preview.setFront(true);
    runFrame();
    expect(arrowOf(r)!.visible).toBe(true);
  });

  it('the option front: false starts without it', async () => {
    const { preview, r } = make({ front: false });
    await preview.show(boxGlb());
    runFrame();
    expect(arrowOf(r)!.visible).toBe(false);
    preview.setFront(true);
    runFrame();
    expect(arrowOf(r)!.visible).toBe(true);
  });
});

describe('what a show frees', () => {
  it('show(null) resolves null, takes the model and the arrow off and frees its geometries and materials', async () => {
    spyParser();
    const { preview, r } = make();
    await preview.show(boxGlb());
    runFrame();
    expect(watched[0]!.total).toBe(2);                          // one geometry, one material
    expect(watched[0]!.freed()).toBe(0);
    expect(await preview.show(null)).toBeNull();
    expect(watched[0]!.freed()).toBe(2);
    runFrame();
    expect(r.renders.length).toBe(2);
    expect(modelOf(r)).toBeUndefined();
    expect(arrowOf(r)).toBeUndefined();
    const grid = gridsOf(r.last.scene)[0]!;
    expect(new Box3().setFromObject(grid).getSize(new Vector3()).x).toBe(2);   // the camera looks at a 2 m grid
    const camera = r.last.camera;
    camera.updateMatrixWorld(true);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p = new Vector3(x, 0, z).project(camera);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
    }
  });

  it('a new model frees the old one', async () => {
    spyParser();
    const { preview } = make();
    await preview.show(boxGlb());
    await preview.show(boxGlb(0.5, 0.5, 0.5));
    expect(watched[0]!.freed()).toBe(2);
    expect(watched[1]!.freed()).toBe(0);
  });

  it('frees a texture and closes its ImageBitmap', async () => {
    const texture = new Texture();
    const close = vi.fn();
    (texture as unknown as { image: unknown }).image = { width: 1, height: 1, close };
    const onDispose = vi.fn();
    texture.addEventListener('dispose', onDispose);
    const group = new Group();
    group.add(new Mesh(new BoxGeometry(0.5, 0.5, 0.5).translate(0, 0.25, 0), new MeshStandardMaterial({ map: texture })));
    vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({ scene: group } as unknown as GLTF);
    const { preview } = make();
    expect(await preview.show(new Uint8Array(4))).toEqual({ triangles: 12, size: [500, 500, 500] });
    expect(close).not.toHaveBeenCalled();
    await preview.show(null);
    expect(onDispose).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('a later show comes first', () => {
  it('the first of two shows without awaiting resolves null (its parse ending first), the second shows, the first is freed', async () => {
    spyParser();
    const { preview, r } = make();
    const first = preview.show(boxGlb(0.6, 0.75, 0.4));
    const second = preview.show(boxGlb(0.5, 0.5, 0.5));
    expect(await first).toBeNull();
    expect(await second).toEqual({ triangles: 12, size: [500, 500, 500] });
    runFrame();
    expect(watched[0]!.freed()).toBe(2);
    expect(watched[1]!.freed()).toBe(0);
    expect(modelOf(r)).toBe(watched[1]!.scene);
  });

  it('the first\'s result never appears even when its parse ends after the second\'s', async () => {
    spyParser();
    const release = gate(0);
    const { preview, r } = make();
    const first = preview.show(boxGlb(0.6, 0.75, 0.4));
    const info = await preview.show(boxGlb(0.5, 0.5, 0.5));
    expect(info).toEqual({ triangles: 12, size: [500, 500, 500] });
    release();
    expect(await first).toBeNull();
    runFrame();
    expect(modelOf(r)).toBe(watched[1]!.scene);
    expect(r.last.scene.children.filter(o => o.name === 'model').length).toBe(1);
    expect(watched[0]!.freed()).toBe(2);
    expect(watched[1]!.freed()).toBe(0);
  });

  it('a show(null) while a parse runs cancels it: the late result is freed, nothing is shown', async () => {
    spyParser();
    const release = gate(0);
    const { preview, r } = make();
    const first = preview.show(boxGlb());
    expect(await preview.show(null)).toBeNull();
    release();
    expect(await first).toBeNull();
    runFrame();
    expect(modelOf(r)).toBeUndefined();
    expect(watched[0]!.freed()).toBe(2);
  });

  it('a show whose parse ends after dispose is freed and resolves null', async () => {
    spyParser();
    const release = gate(0);
    const { preview } = make();
    const first = preview.show(boxGlb());
    preview.dispose();
    release();
    expect(await first).toBeNull();
    expect(watched[0]!.freed()).toBe(2);
  });
});

describe('URL sources', () => {
  const okFetch = (bytes: Uint8Array) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(bytes as BodyInit, { status: 200 }));

  it('fetches with the cookies of the page and shows the file', async () => {
    const fetch = okFetch(boxGlb());
    const { preview } = make({ fetch });
    expect(await preview.show('/api/library/blobs/abc123')).toEqual({ triangles: 12, size: [600, 750, 400] });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe('/api/library/blobs/abc123');
    const init = fetch.mock.calls[0]![1]!;
    expect(init.credentials).toBe('same-origin');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal!.aborted).toBe(false);
  });

  it('a 404 rejects with the sentence and leaves the preview empty (the old model is freed)', async () => {
    spyParser();
    const { preview, r } = make({ fetch: vi.fn(async () => new Response('gone', { status: 404 })) });
    await preview.show(boxGlb());
    runFrame();
    await expect(preview.show('/api/library/blobs/missing')).rejects.toThrow('the model file could not be fetched (404)');
    runFrame();
    expect(modelOf(r)).toBeUndefined();
    expect(arrowOf(r)).toBeUndefined();
    expect(watched[0]!.freed()).toBe(2);
    expect(r.renders.length).toBe(2);
  });

  it('a network failure rejects with a sentence too', async () => {
    const { preview } = make({ fetch: vi.fn(async () => { throw new TypeError('network down'); }) });
    const error = await preview.show('/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('the model file could not be fetched (network down)');
  });

  it('aborts the fetch when another show comes; the abandoned show resolves null', async () => {
    let signal: AbortSignal | undefined;
    const hang = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      signal = init!.signal!;
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    const { preview } = make({ fetch: hang });
    const first = preview.show('/slow');
    expect(signal!.aborted).toBe(false);
    const second = preview.show(boxGlb());
    expect(signal!.aborted).toBe(true);
    expect(await first).toBeNull();
    expect(await second).toEqual({ triangles: 12, size: [600, 750, 400] });
  });

  it('aborts the fetch on dispose', async () => {
    let signal: AbortSignal | undefined;
    const hang = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      signal = init!.signal!;
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    const { preview } = make({ fetch: hang });
    const first = preview.show('/slow');
    preview.dispose();
    expect(signal!.aborted).toBe(true);
    expect(await first).toBeNull();
  });

  it('a late answer to a superseded fetch is thrown away', async () => {
    let answer!: (r: Response) => void;
    const slow = vi.fn(() => new Promise<Response>(resolve => { answer = resolve; }));   // ignores its signal
    spyParser();
    const { preview, r } = make({ fetch: slow });
    const first = preview.show('/slow');
    const second = preview.show(boxGlb(0.5, 0.5, 0.5));
    answer(new Response(boxGlb() as BodyInit, { status: 200 }));
    expect(await first).toBeNull();
    expect(await second).toEqual({ triangles: 12, size: [500, 500, 500] });
    runFrame();
    expect(r.last.scene.children.filter(o => o.name === 'model').length).toBe(1);
    expect(watched.length).toBe(1);                              // the late file was never even parsed
  });
});

describe('files that cannot be read', () => {
  it('bad bytes reject with the sentence and leave the preview empty', async () => {
    spyParser();
    const { preview, r } = make();
    await preview.show(boxGlb());
    runFrame();
    const error = await preview.show(new TextEncoder().encode('this is not a glb')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message.startsWith('the file is not a model the preview can read: ')).toBe(true);
    expect((error as Error).message.length).toBeGreaterThan('the file is not a model the preview can read: '.length);
    runFrame();
    expect(modelOf(r)).toBeUndefined();
    expect(watched[0]!.freed()).toBe(2);
    // and the preview still works
    expect(await preview.show(boxGlb())).toEqual({ triangles: 12, size: [600, 750, 400] });
  });

  it('empty bytes reject too', async () => {
    const { preview } = make();
    await expect(preview.show(new Uint8Array(0))).rejects.toThrow(/^the file is not a model the preview can read: /);
  });

  it('a file with nothing to draw rejects and is freed', async () => {
    const group = new Group();
    group.add(new Group());                                      // a scene of one empty node
    vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({ scene: group } as unknown as GLTF);
    const { preview } = make();
    await expect(preview.show(new Uint8Array(4))).rejects.toThrow('the file is not a model the preview can read: it holds nothing to draw');
  });
});

describe('render on demand', () => {
  it('renders nothing without a request, and one per frame however many requests', async () => {
    const { preview, r } = make();
    runFrame();
    expect(frames.length).toBe(0);
    expect(r.renders.length).toBe(0);
    await preview.show(boxGlb());
    expect(frames.length).toBe(1);
    preview.setFront(false);
    preview.setFront(true);
    preview.resize();
    preview.resize();
    expect(frames.length).toBe(1);                               // all coalesced into the one frame
    runFrame();
    expect(r.renders.length).toBe(1);
    runFrame();
    expect(r.renders.length).toBe(1);                            // nothing asked: nothing drawn
    preview.setFront(false);
    runFrame();
    expect(r.renders.length).toBe(2);
  });

  it('uses setTimeout 0 where there is no requestAnimationFrame', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { preview, r } = make();
    await preview.show(boxGlb());
    preview.setFront(false);
    expect(r.renders.length).toBe(0);
    vi.advanceTimersByTime(0);
    expect(r.renders.length).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(r.renders.length).toBe(1);
    preview.setFront(true);
    preview.dispose();
    vi.advanceTimersByTime(10);
    expect(r.renders.length).toBe(1);                            // the timer was cancelled
  });

  it('renders when the controls change (a wheel turn on the canvas)', async () => {
    const { preview, r } = make();
    await preview.show(boxGlb());
    runFrame();
    const before = r.last.camera.position.clone();
    r.domElement.dispatchEvent(new WheelEvent('wheel', { deltaY: 200, cancelable: true }));
    expect(frames.length).toBe(1);
    runFrame();
    expect(r.renders.length).toBe(2);
    expect(r.last.camera.position.distanceTo(before)).toBeGreaterThan(1e-6);
  });
});

describe('size and pixel ratio', () => {
  it('falls back to 300 x 200 for a host without size', () => {
    const { r, preview } = make({}, [0, 0]);
    expect(r.sizes).toEqual([[300, 200, false]]);
    preview.resize();
    expect(r.sizes[1]).toEqual([300, 200, false]);
  });

  it('caps the pixel ratio at 2 and uses 1 when there is none', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    expect(make().r.ratios).toEqual([2]);
    vi.stubGlobal('devicePixelRatio', 1.5);
    expect(make().r.ratios).toEqual([1.5]);
    vi.stubGlobal('devicePixelRatio', 0);
    expect(make().r.ratios).toEqual([1]);
  });

  it('resize() fits the canvas to the host, updates the aspect, reframes an untouched view and renders', async () => {
    const { preview, r, host } = make();
    await preview.show(boxGlb());
    runFrame();
    const before = r.renders.length;
    setHostSize(host, 120, 500);
    preview.resize();
    expect(r.sizes[r.sizes.length - 1]).toEqual([120, 500, false]);
    runFrame();
    expect(r.renders.length).toBe(before + 1);
    expect(r.last.camera.aspect).toBeCloseTo(120 / 500, 9);
    expectInView(r, boundsOf(modelOf(r)!));
  });

  it('resize() keeps a view the user has moved', async () => {
    const { preview, r, host } = make();
    await preview.show(boxGlb());
    runFrame();
    r.domElement.dispatchEvent(new WheelEvent('wheel', { deltaY: 200, cancelable: true }));
    runFrame();
    const moved = r.last.camera.position.clone();
    setHostSize(host, 800, 300);
    preview.resize();
    runFrame();
    expect(r.last.camera.position.distanceTo(moved)).toBeLessThan(1e-9);
    expect(r.last.camera.aspect).toBeCloseTo(800 / 300, 9);
  });

  it('a ResizeObserver, where there is one, calls resize and is disconnected on dispose', async () => {
    const made: { callback: () => void; observed: Element[]; disconnected: number }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      readonly entry: { callback: () => void; observed: Element[]; disconnected: number };
      constructor(callback: () => void) { this.entry = { callback, observed: [], disconnected: 0 }; made.push(this.entry); }
      observe(el: Element): void { this.entry.observed.push(el); }
      unobserve(): void { /* unused */ }
      disconnect(): void { this.entry.disconnected++; }
    });
    const { preview, r, host } = make();
    expect(made.length).toBe(1);
    expect(made[0]!.observed).toEqual([host]);
    setHostSize(host, 333, 222);
    made[0]!.callback();
    expect(r.sizes[r.sizes.length - 1]).toEqual([333, 222, false]);
    expect(frames.length).toBe(1);
    preview.dispose();
    preview.dispose();
    expect(made[0]!.disconnected).toBe(1);
  });
});

describe('dispose', () => {
  it('is idempotent, removes the canvas, frees the renderer once (dispose, then forceContextLoss) and the model', async () => {
    spyParser();
    const { preview, r, host } = make();
    await preview.show(boxGlb());
    runFrame();
    const scene = r.last.scene;
    const grid = gridsOf(scene)[0] as GridHelper;
    const gridDispose = vi.spyOn(grid, 'dispose');
    const arrowGeometry = arrowOf(r)!.geometry;
    const arrowFreed = vi.fn();
    arrowGeometry.addEventListener('dispose', arrowFreed);
    preview.dispose();
    preview.dispose();
    expect(host.contains(r.domElement)).toBe(false);
    expect(r.domElement.isConnected).toBe(false);
    expect(r.disposed).toBe(1);
    expect(r.lost).toBe(1);
    expect(r.calls).toEqual(['dispose', 'forceContextLoss']);
    expect(watched[0]!.freed()).toBe(2);
    expect(gridDispose).toHaveBeenCalledTimes(1);
    expect(arrowFreed).toHaveBeenCalledTimes(1);
    expect(scene.getObjectByName('model')).toBeUndefined();
  });

  it('show after it resolves null and does nothing; setFront and resize do nothing', async () => {
    const fetch = vi.fn(async () => new Response(boxGlb() as BodyInit));
    const { preview, r } = make({ fetch });
    preview.dispose();
    spyParser();
    expect(await preview.show(boxGlb())).toBeNull();
    expect(await preview.show('/x')).toBeNull();
    expect(await preview.show(null)).toBeNull();
    preview.setFront(false);
    preview.resize();
    expect(fetch).not.toHaveBeenCalled();
    expect(watched.length).toBe(0);
    expect(frames.length).toBe(0);
    expect(r.renders.length).toBe(0);
    expect(r.sizes.length).toBe(1);
  });

  it('cancels a render that was waiting for its frame', async () => {
    const { preview, r } = make();
    await preview.show(boxGlb());
    expect(frames.length).toBe(1);
    preview.dispose();
    expect(frames.length).toBe(0);
    runFrame();
    expect(r.renders.length).toBe(0);
  });

  it('takes OrbitControls\' key listener off the document, also when the host was detached first', async () => {
    const adds: unknown[] = [], removes: unknown[] = [];
    const add = document.addEventListener.bind(document), remove = document.removeEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation(((type: string, l: unknown, o?: unknown) => { if (type === 'keydown') adds.push(l); add(type, l as EventListener, o as AddEventListenerOptions); }) as typeof document.addEventListener);
    vi.spyOn(document, 'removeEventListener').mockImplementation(((type: string, l: unknown, o?: unknown) => { if (type === 'keydown') removes.push(l); remove(type, l as EventListener, o as AddEventListenerOptions); }) as typeof document.removeEventListener);
    const { preview, host } = make();
    expect(adds.length).toBe(1);
    removes.length = 0;                                          // (three's connect() first disconnects: not counted)
    host.remove();                                               // React removes a page's DOM before the cleanups run
    preview.dispose();
    expect(adds.length).toBe(1);
    expect(adds.every(a => removes.includes(a))).toBe(true);
  });
});

describe('a preview that cannot start', () => {
  it('a renderer that throws makes createModelPreview throw a sentence and leaves the host as it was', () => {
    const observers: unknown[] = [];
    vi.stubGlobal('ResizeObserver', class { constructor() { observers.push(this); } observe(): void { /* */ } disconnect(): void { /* */ } });
    const host = document.createElement('div');
    host.innerHTML = '<p>before</p>';
    document.body.appendChild(host);
    hosts.push(host);
    const added = vi.spyOn(host, 'appendChild');
    expect(() => createModelPreview(host, { makeRenderer: () => { throw new Error('WebGL is not available'); } }))
      .toThrow('the preview cannot start: WebGL is not available');
    expect(host.innerHTML).toBe('<p>before</p>');
    expect(added).not.toHaveBeenCalled();
    expect(observers.length).toBe(0);
    expect(frames.length).toBe(0);
  });

  it('a renderer that fails while it is set up is freed and the host stays as it was', () => {
    const r = new FakeRenderer();
    r.setSize = () => { throw new Error('the canvas has no context'); };
    const host = document.createElement('div');
    document.body.appendChild(host);
    hosts.push(host);
    expect(() => createModelPreview(host, { makeRenderer: () => r })).toThrow('the preview cannot start: the canvas has no context');
    expect(host.childNodes.length).toBe(0);
    expect(r.disposed).toBe(1);
    expect(frames.length).toBe(0);
  });
});
