// Step FV (docs/fv/FV-DESIGN.md FV-2.3 and FV-2.8): the small 3D preview of ONE furniture model, for the staff app's Library page.
// The staff app never imports three itself; it gets this from the './import' entry (re-exported by models/import.ts).
//
//   const preview = createModelPreview(hostElement);
//   const info = await preview.show(bytesOrUrl);     // { triangles, size: [w, h, d] mm } or null (a newer show came first)
//   preview.setFront(false); preview.resize(); preview.dispose();
//
// The files shown are plain GLBs (models/glb-writer.ts: metres, y up, the front of the model is three +z = CAD -Y, base on
// y = 0, identity nodes, optional base-colour textures) or the library's saved copies (the same format). Render on demand only:
// after a show, a resize, setFront and the controls' 'change'; requests of one frame make one render. Written by Sonnet, 11 Dec 2026.
import {
  Box3, Color, DirectionalLight, DoubleSide, GridHelper, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial,
  PerspectiveCamera, Scene, Shape, ShapeGeometry, Sphere, Vector3, WebGLRenderer,
  type BufferGeometry, type Camera, type Material, type Object3D, type Texture,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { trianglesOf } from './load';

export interface PreviewInfo {
  /** Triangles drawn. */
  triangles: number;
  /** [w, h, d] mm of what is shown: its x, y, z extents, rounded to 0.1 mm. */
  size: [number, number, number];
}
export interface PreviewRenderer {
  readonly domElement: HTMLCanvasElement;
  setPixelRatio(ratio: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  render(scene: Object3D, camera: Camera): void;
  dispose(): void;
  forceContextLoss?(): void;
}
export interface ModelPreviewOptions {
  /** Draw the front arrow on the floor (default true). */
  front?: boolean;
  /** Test seam: makes the renderer (default: three's `new WebGLRenderer({ antialias: true })`). */
  makeRenderer?: () => PreviewRenderer;
  /** Test seam: the fetch used for URL sources (default globalThis.fetch). */
  fetch?: typeof fetch;
}
export interface ModelPreview {
  /** Shows one GLB: its bytes, or a URL fetched with the page's cookies (same origin); null shows nothing.
   *  Resolves with what is shown, or null when a later show() or dispose() came first (that result is thrown away and freed).
   *  Rejects with an Error whose message is a plain sentence when the file cannot be fetched or read; the preview is then empty. */
  show(source: Uint8Array | string | null): Promise<PreviewInfo | null>;
  /** The front arrow on or off. */
  setFront(on: boolean): void;
  /** Fits the canvas to the host's size now (a ResizeObserver does it too, where one exists). */
  resize(): void;
  /** Frees everything (GPU resources, listeners, observers, the canvas). Idempotent. */
  dispose(): void;
}

const BACKGROUND = 0xf4f4f5;
const ARROW_COLOUR = 0xe0662f;
const FALLBACK_SIZE = { width: 300, height: 200 } as const;
/** The grid: 0.5 m squares, at least 2 m across, at most 200 m (a file far from its origin does not make a grid of millions of lines). */
const CELL = 0.5;
const MIN_HALF_CELLS = 2;
const MAX_HALF_CELLS = 400;
/** The front arrow: 0.05 m in front of the model, a quarter of its larger floor side long (0.15 - 0.6 m), flat at this height. */
const ARROW_GAP = 0.05;
const ARROW_LIFT = 0.001;
const ARROW_MIN = 0.15;
const ARROW_MAX = 0.6;
/** The camera: looks from the front (+z), right (+x) and above; fov in degrees; the margin around the bounding sphere. */
const FOV = 35;
const MARGIN = 1.12;
const VIEW_DIRECTION = new Vector3(1, 0.8, 1.6).normalize();
/** Nothing shown: the camera frames a 2 m grid (its bounding sphere). */
const EMPTY_RADIUS = 1.2;

const sentence = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').trim();

/** Everything of a scene that holds GPU memory, freed: geometries, materials, textures (an ImageBitmap closed too). */
function freeObject(root: Object3D): void {
  const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), textures = new Set<Texture>();
  root.traverse(o => {
    const g = (o as Object3D & { geometry?: BufferGeometry }).geometry;
    if (g) geometries.add(g);
    const m = (o as Object3D & { material?: Material | Material[] }).material;
    for (const material of m ? (Array.isArray(m) ? m : [m]) : []) {
      materials.add(material);
      for (const v of Object.values(material)) if (v && (v as Texture).isTexture) textures.add(v as Texture);
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const t of textures) {
    t.dispose();
    const image = t.image as { close?: () => void } | null | undefined;
    if (image && typeof image.close === 'function') { try { image.close(); } catch { /* already closed */ } }
  }
}

/** The flat arrow, pointing +y in its own plane, `length` long. */
function arrowGeometry(length: number): ShapeGeometry {
  const head = length * 0.4, halfShaft = length * 0.09, halfHead = length * 0.24, neck = length - head;
  const s = new Shape();
  s.moveTo(-halfShaft, 0);
  s.lineTo(halfShaft, 0);
  s.lineTo(halfShaft, neck);
  s.lineTo(halfHead, neck);
  s.lineTo(0, length);
  s.lineTo(-halfHead, neck);
  s.lineTo(-halfShaft, neck);
  s.closePath();
  return new ShapeGeometry(s);
}

/** Copies the exact range of the bytes into a fresh ArrayBuffer (a Node Buffer or a view may sit in a bigger one). */
function copyOf(bytes: Uint8Array): ArrayBuffer {
  const out = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(out).set(bytes);
  return out;
}

export function createModelPreview(host: HTMLElement, options: ModelPreviewOptions = {}): ModelPreview {
  const pixelRatio = (): number => Math.min((globalThis as { devicePixelRatio?: number }).devicePixelRatio || 1, 2);
  const hostSize = (): { width: number; height: number } => ({
    width: host.clientWidth || FALLBACK_SIZE.width, height: host.clientHeight || FALLBACK_SIZE.height,
  });

  let renderer: PreviewRenderer;
  try {
    renderer = (options.makeRenderer ?? (() => new WebGLRenderer({ antialias: true })))();
  } catch (e) {
    throw new Error(`the preview cannot start: ${sentence(e)}`);
  }
  const canvas = renderer.domElement;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1.5, 0.01, 100);
  const arrowMaterial = new MeshBasicMaterial({ color: ARROW_COLOUR, side: DoubleSide });
  let controls: OrbitControls | null = null;
  let observer: ResizeObserver | null = null;
  let keyRoot: Node | null = null;
  let grid: GridHelper | null = null;
  let arrow: Mesh | null = null;
  let model: Object3D | null = null;
  let frontOn = options.front !== false;
  let disposed = false;
  let userMoved = false;
  let framing = false;
  let shownSize = hostSize(), shownRatio = pixelRatio();
  let fit = { centre: new Vector3(), radius: EMPTY_RADIUS, extent: CELL * MIN_HALF_CELLS };
  let queued: (() => void) | null = null;
  let seq = 0;
  let loading: AbortController | null = null;

  // ------------------------------------------------------------------------------------------------ render on demand
  function request(): void {
    if (disposed || queued) return;
    const run = (): void => { queued = null; if (!disposed) renderer.render(scene, camera); };
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number; cancelAnimationFrame?: (id: number) => void };
    if (typeof g.requestAnimationFrame === 'function') {
      const id = g.requestAnimationFrame(run);
      queued = () => g.cancelAnimationFrame?.(id);
    } else {
      const id = setTimeout(run, 0);
      queued = () => clearTimeout(id);
    }
  }

  // ------------------------------------------------------------------------------------------------ camera
  /** Far enough that the bounding sphere fits both the vertical and the horizontal field of view, with a margin. */
  function distance(radius: number): number {
    const halfV = MathUtils.degToRad(camera.fov / 2);
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    return (radius / Math.sin(Math.min(halfV, halfH))) * MARGIN;
  }

  function setLimits(dist: number): void {
    camera.near = Math.max(dist * 0.02, 0.001);
    camera.far = Math.max(dist * 30, (dist + fit.centre.length() + fit.extent * 1.5) * 1.5);
    camera.updateProjectionMatrix();
    if (controls) {
      controls.minDistance = fit.radius * 0.5;
      controls.maxDistance = Math.max(fit.radius * 10, dist * 2.5);
    }
  }

  /** Puts the camera in front of `fit` (the target, the limits, the position) and tells the controls. */
  function frame(): void {
    const dist = distance(fit.radius);
    setLimits(dist);
    camera.position.copy(fit.centre).addScaledVector(VIEW_DIRECTION, dist);
    if (controls) {
      controls.target.copy(fit.centre);
      framing = true;                                                     // this update's 'change' asks for no render by itself
      try { controls.update(); } finally { framing = false; }
    } else {
      camera.lookAt(fit.centre);
    }
    userMoved = false;
  }

  // ------------------------------------------------------------------------------------------------ the scene's parts
  function dropGrid(): void {
    if (!grid) return;
    scene.remove(grid);
    grid.dispose();
    grid = null;
  }

  function setGrid(half: number): void {
    dropGrid();
    const halfCells = Math.min(Math.max(MIN_HALF_CELLS, Math.ceil(half / CELL - 1e-9)), MAX_HALF_CELLS);
    grid = new GridHelper(halfCells * 2 * CELL, halfCells * 2, 0xb4b4bc, 0xd8d8de);
    scene.add(grid);
  }

  function dropArrow(): void {
    if (!arrow) return;
    scene.remove(arrow);
    arrow.geometry.dispose();
    arrow = null;
  }

  function dropModel(): void {
    if (!model) return;
    scene.remove(model);
    freeObject(model);
    model = null;
  }

  function clearView(): void {
    dropModel();
    dropArrow();
    setGrid(CELL * MIN_HALF_CELLS);
    fit = { centre: new Vector3(), radius: EMPTY_RADIUS, extent: CELL * MIN_HALF_CELLS };
    frame();
  }

  /** Puts a parsed scene on the stage (the old model, arrow and grid go), frames the camera on it. */
  function place(root: Object3D, box: Box3): void {
    dropModel();
    dropArrow();
    root.name = 'model';
    model = root;
    scene.add(root);

    const size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3());
    const length = MathUtils.clamp(0.25 * Math.max(size.x, size.z), ARROW_MIN, ARROW_MAX);
    arrow = new Mesh(arrowGeometry(length), arrowMaterial);
    arrow.name = 'front-arrow';
    arrow.rotation.x = Math.PI / 2;                                       // the arrow's +y becomes +z, flat on the floor
    arrow.position.set(centre.x, ARROW_LIFT, box.max.z + ARROW_GAP);
    arrow.visible = frontOn;
    scene.add(arrow);

    const half = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z), box.max.z + ARROW_GAP + length);
    setGrid(half);
    fit = { centre, radius: Math.max(box.getBoundingSphere(new Sphere()).radius, 0.01), extent: half };
    frame();
  }

  // ------------------------------------------------------------------------------------------------ size
  function resize(): void {
    if (disposed) return;
    const s = hostSize(), r = pixelRatio();
    if (r !== shownRatio) { shownRatio = r; renderer.setPixelRatio(r); }
    shownSize = s;
    renderer.setSize(s.width, s.height, false);
    camera.aspect = s.width / s.height;
    camera.updateProjectionMatrix();
    if (userMoved) setLimits(distance(fit.radius)); else frame();
    request();
  }

  // ------------------------------------------------------------------------------------------------ start
  try {
    renderer.setPixelRatio(shownRatio);
    renderer.setSize(shownSize.width, shownSize.height, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    camera.aspect = shownSize.width / shownSize.height;

    scene.background = new Color(BACKGROUND);
    scene.add(new HemisphereLight(0xffffff, 0xb8b4ac, 1.5));
    const sun = new DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 4, 3);                                            // above, in front, to the right
    scene.add(sun);
    setGrid(CELL * MIN_HALF_CELLS);

    host.appendChild(canvas);
    keyRoot = canvas.getRootNode();
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;
    controls.addEventListener('start', () => { userMoved = true; });
    controls.addEventListener('change', () => { if (!framing) request(); });
    frame();
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(() => resize());
      observer.observe(host);
    }
  } catch (e) {
    try { observer?.disconnect(); } catch { /* nothing to undo */ }
    stopControls();
    dropGrid();
    arrowMaterial.dispose();
    try { renderer.dispose(); renderer.forceContextLoss?.(); } catch { /* the renderer was never usable */ }
    canvas.remove();
    throw new Error(`the preview cannot start: ${sentence(e)}`);
  }

  /** OrbitControls hangs a capturing key listener on the canvas's root node and asks for it again on dispose; a host
   *  detached meanwhile would leave it in the document (core/context.ts has the same). */
  function stopControls(): void {
    const c = controls;
    controls = null;
    if (!c) return;
    const own = Object.prototype.hasOwnProperty.call(canvas, 'getRootNode');
    if (keyRoot) { const root = keyRoot; canvas.getRootNode = () => root; }
    try { c.dispose(); } finally { if (!own) delete (canvas as { getRootNode?: unknown }).getRootNode; }
  }

  // ------------------------------------------------------------------------------------------------ show
  async function show(source: Uint8Array | string | null): Promise<PreviewInfo | null> {
    if (disposed) return null;
    const mine = ++seq;
    loading?.abort();
    loading = null;
    if (source === null) {
      clearView();
      request();
      return null;
    }

    let buffer: ArrayBuffer;
    if (typeof source === 'string') {
      const ctl = new AbortController();
      loading = ctl;
      try {
        const get = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
        const r = await get(source, { signal: ctl.signal, credentials: 'same-origin' });
        if (mine !== seq) return null;
        if (!r.ok) throw new Error(`the model file could not be fetched (${r.status})`);
        buffer = await r.arrayBuffer();
      } catch (e) {
        if (mine !== seq) return null;
        failed();
        throw e instanceof Error && e.message.startsWith('the model file could not be fetched')
          ? e : new Error(`the model file could not be fetched (${sentence(e)})`);
      } finally {
        if (loading === ctl) loading = null;
      }
      if (mine !== seq) return null;
    } else {
      buffer = copyOf(source);
    }

    let root: Object3D;
    try {
      root = (await new GLTFLoader().parseAsync(buffer, '')).scene;
    } catch (e) {
      if (mine !== seq) return null;
      failed();
      throw new Error(`the file is not a model the preview can read: ${sentence(e)}`);
    }
    if (mine !== seq) { freeObject(root); return null; }                  // a newer show or dispose came first

    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root, true);
    const triangles = trianglesOf(root);
    const size = box.getSize(new Vector3());
    if (box.isEmpty() || triangles === 0 || ![size.x, size.y, size.z].every(Number.isFinite)) {
      freeObject(root);
      failed();
      throw new Error('the file is not a model the preview can read: it holds nothing to draw');
    }
    place(root, box);
    request();
    const mm = (m: number): number => Math.round(m * 10_000) / 10;       // metres to mm, 0.1 mm steps
    return { triangles, size: [mm(size.x), mm(size.y), mm(size.z)] };
  }

  /** A show that failed leaves the preview empty. */
  function failed(): void {
    clearView();
    request();
  }

  function setFront(on: boolean): void {
    if (disposed) return;
    frontOn = on;
    if (arrow) arrow.visible = on;
    request();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    seq++;
    loading?.abort();
    loading = null;
    queued?.();
    queued = null;
    observer?.disconnect();
    observer = null;
    stopControls();
    dropModel();
    dropArrow();
    dropGrid();
    arrowMaterial.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
    canvas.remove();
  }

  return { show, setFront, resize, dispose };
}

