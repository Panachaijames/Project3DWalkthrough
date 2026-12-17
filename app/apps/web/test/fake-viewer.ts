// The fake @walkthrough/viewer (WORK_BREAKDOWN F, DESIGN.md 17.4). With VITE_FAKE_VIEWER=1 the web app's Vite config and
// vitest's web project alias `@walkthrough/viewer` to this file, so the staff app's page flow can be tested before the
// real viewer exists. It exports the names packages/viewer/src/index.ts exports:
//   createViewer         a root div with a canvas (a real WebGL context, lost on dispose), a small panel (the heading) and,
//                        when the model has furniture, a legend with a height box per kind ([data-wt=kind-height], typing
//                        rules of furniture_boxes.js) that emits `heightschange`; it records every create / dispose
//                        (fakeViewerLog, window.__fakeViewer) and keeps the real viewer's life cycle: a constructed
//                        stylesheet in document.adoptedStyleSheets, a window and a document listener, the test hook
//                        (window.__walkthrough with live() / created(), a partial __host) when testHook is on, and on
//                        dispose (idempotent) or on a failed create everything taken back
//   parse*               plain casts (an object check, so a model that is not even an object throws ModelError)
//   parseAddressOptions  DESIGN.md 11.3's rules
//   ModelError, VIEWER_VERSION
// Drawing text goes into the DOM with textContent only, as in the real viewer.
// Step BX (docs/boxes/DESIGN.md 6.2): the deleted furniture boxes as the real viewer keeps them, without any 3D: the
// starting map from project.pieceEdits (read leniently), the closure (a piece standing on a deleted one goes with it),
// getPieceEdits / setPieceEdits (no event), the FurnitureApi's pieceEdits / setPieceEdits / removePiece / restorePiece /
// restoreAll (`boxeschange` for the last three, sources 'removed' / 'restored'), and a control for mock runs:
// [data-wt=fake-remove-box] deletes the first box not deleted yet (and what stands on it), as a click and Delete would.
// Step BE (docs/boxes/BE-DESIGN.md BE-6, BE-9; completed by the staff-app step BE3): every furniture edit as the real viewer
// keeps it, without any 3D (test/fake-furniture.ts: one record, normalised against the model): getFurnitureEdits /
// setFurnitureEdits (plain: no event, the undo stack cleared only when the edits change; { undoable: true }: one undo
// step and a boxeschange 'edited'), the FurnitureApi's edits / setEdits / select / selected / setKind / addKind /
// editKind / setName / setPlace / addBox / moveMode / preview (each write that changes something is one undo step and a
// boxeschange 'edited'), Ctrl+Z (one undo step; also viewer.undo() for tests), every boxeschange with `edits`, pieces()
// and kinds() from the edits (names, added boxes, placed boxes, renamed and added kinds, live counts), and controls for
// mock runs: [data-wt=fake-edit-box] names the first live drawn box and moves it 1 m in x (one undo step),
// [data-wt=fake-add-box] adds a box on the first floor, [data-wt=fake-undo] undoes, [data-wt=fake-outlines] shows how many
// outlines preview() draws (data-count) and [data-wt=fake-selected] the selected ids (data-ids).
// Step FV (docs/fv/FV-DESIGN.md FV-2.6, FV-2.8): the record's modelChoices are kept with the other edits (passed through),
// every create records the project's library and placements, setLibrary records each library it is given (`libraries`),
// and the FurnitureApi counts a budget only when a test set one (setFakeBudget) before the viewer was made; likewise
// modelFiles (setFakeModelFiles: the offline file's models, FV-2.9), read at every call.
// Step FV (FV-4, FV-5, M2b): the scene edits (looks, views; the other members pass through) start from the project's, every
// create records them (`scene`), getSceneEdits answers them canonical (each key only when not empty), setSceneEdits replaces
// them without an event and records each call (`scenes`), and `changeScene(edits)` is a staff edit in the viewer: it replaces
// them and fires `scenechange` {edits}. setFakeSceneSupport(false) makes viewers that have neither getSceneEdits nor
// setSceneEdits (a viewer of before step FV); the switch is reset with the rest.
// Step FV (M3c): the matching rules and lenient readers the staff app imports from the viewer package (faceOf, matchFinishes,
// nameWords, roomIndexOf, ruleOf, finishesOf, surfacesOf, lightOf, sunAt, MAX_ROOM_ENTRIES, MAX_FACE_ENTRIES) are the REAL ones,
// re-exported from the viewer's pure scene modules (the rules are written once); the scene edits keep `finishes` and `light` with
// the rest (setSceneEdits / getSceneEdits pass every member), and `pickRoom(floor, at, face?)` emits `roompick` as a click on a floor
// or a wall in Orbit does.
// Step FV (M6b): the light fittings' lenient readers (lightKindEditsOf, lightKindEditOf, lightLabel, LIGHT_LABEL_MAX, LIGHT_Z_MAX,
// FITTINGS_FORMAT) are the real ones too, from the viewer's scene/fittings module; the scene edits keep `lightKindEdits` with the
// rest as the real viewer does (the project's start, getSceneEdits, setSceneEdits, the `scenechange` event's `edits`), so a test
// that calls `changeScene({lightKindEdits: ...})` is the staff edit of a kind in the viewer's legend.
import type {
  AddressOptions,
  BuiltModel,
  CreateViewer,
  FinishSurfaces,
  FloorKey,
  BoxOutline,
  FurnitureApi,
  FurnitureBudget,
  ModelFiles,
  FurnitureEdits,
  FurnitureKindView,
  NewBox,
  FurniturePieceView,
  HeightMap,
  ModelErrorLike,
  ModelIssue,
  ParseAddressOptions,
  ParseBuiltModel,
  ParsePresentation,
  ParseReplayData,
  PhotoFrame,
  PieceEditMap,
  Placement,
  Presentation,
  ReplayData,
  ReplayPhase,
  SceneEdits,
  TestHookHost,
  TestHookThree,
  ToggleName,
  Vec2,
  Viewer,
  ViewerEvents,
  ViewerLibrary,
  ViewerOptions,
  ViewMode,
} from '../../../packages/viewer/src/contracts';
import { furnitureEditsOf, sameFurnitureEdits, withRemoved } from '../src/lib/furnitureEdits';
import { createFakeEditState, fakeEditOps } from './fake-furniture';

export type * from '../../../packages/viewer/src/contracts';
export { faceOf, matchFinishes, nameWords, roomIndexOf, ruleOf } from '../../../packages/viewer/src/scene/match';
export type { FinishMatch, MatchRoom, RoomShows } from '../../../packages/viewer/src/scene/match';
export { finishesOf, MAX_FACE_ENTRIES, MAX_ROOM_ENTRIES, surfacesOf } from '../../../packages/viewer/src/scene/finishes';
export { lightOf, sunAt } from '../../../packages/viewer/src/scene/light';
export { FITTINGS_FORMAT, LIGHT_LABEL_MAX, LIGHT_Z_MAX, lightKindEditOf, lightKindEditsOf, lightLabel } from '../../../packages/viewer/src/scene/fittings';

export const VIEWER_VERSION = '0.0.0-fake';

/** As the real one: `issues` carry JSON Pointer paths. */
export class ModelError extends Error implements ModelErrorLike {
  readonly issues: ModelIssue[];

  constructor(issues: ModelIssue[], message?: string) {
    super(message ?? `[viewer] model: ${issues.length} issue(s)` +
      (issues.length ? `: ${issues.slice(0, 3).map(i => `${i.path}: ${i.message}`).join('; ')}` : ''));
    this.name = 'ModelError';
    this.issues = issues;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const parseBuiltModel: ParseBuiltModel = json => {
  if (!isObject(json)) throw new ModelError([{ path: '', message: 'must be an object' }]);
  if (!Array.isArray(json.floors)) throw new ModelError([{ path: '', message: "must have required property 'floors'" }]);
  return json as unknown as BuiltModel;
};

export const parseReplayData: ParseReplayData = json => {
  if (!isObject(json)) throw new ModelError([{ path: '', message: 'must be an object' }], '[viewer] stages: must be an object');
  return json as unknown as ReplayData;
};

export const parsePresentation: ParsePresentation = json => {
  if (!isObject(json)) throw new ModelError([{ path: '', message: 'must be an object' }], '[viewer] presentation: must be an object');
  return json as unknown as Presentation;
};

// -------------------------------------------------------------------------------------------- address options (D-11.3)
const FRAMES: PhotoFrame[] = ['screen', '16:9', '3:2', '4:3', '1:1', '4:5', '9:16'];
const num = (s: string | null): number | null => {
  if (s === null) return null;
  const v = Number.parseFloat(s);
  return Number.isFinite(v) ? v : null;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const parseAddressOptions: ParseAddressOptions = search => {
  const q = typeof search === 'string' ? new URLSearchParams(search) : search;
  const a: AddressOptions = {};
  if (q.has('mode') || q.get('build') === '0') a.build = 'skip';
  else if (q.get('build') === 'play') a.build = 'play';
  const speed = q.get('speed');
  if (speed === 'quick' || speed === 'normal' || speed === 'slow') a.speed = speed;
  if (q.get('captions') === '0') a.captions = false;
  const mode = q.get('mode');
  if (mode === 'walk' || mode === 'ghost') a.mode = mode;
  const floor = q.get('floor');
  if (floor) a.floor = floor;   // an empty floor= is dropped, as packages/viewer/src/address.ts does
  if (q.has('x')) a.point = { x: num(q.get('x')), y: num(q.get('y')), z: num(q.get('z')) };
  const yaw = num(q.get('yaw'));
  if (yaw !== null) a.yaw = yaw;
  const pitch = num(q.get('pitch'));
  if (pitch !== null) a.pitch = pitch;
  const lens = num(q.get('lens'));
  if (lens !== null) a.lens = clamp(lens, 12, 85);
  const eye = num(q.get('eye'));
  if (eye !== null) a.eye = clamp(eye, 0.8, 2.2);
  if (q.get('cam') === '1') a.cam = true;
  const frame = q.get('frame');
  if (frame && (FRAMES as string[]).includes(frame)) a.frame = frame as PhotoFrame;
  if (q.get('size') === '4k') a.size = 3840;
  if (q.get('straight') === '1') a.straight = true;
  if (q.get('touch') === '1') a.touch = true;
  if (q.get('nodownload') === '1') a.nodownload = true;
  if (q.get('shot') === '1') a.shot = true;
  if (q.get('picture') === '1') a.picture = true;
  else if (q.get('picture') === '0') a.picture = false;
  if (q.get('test') === '1') a.test = true;
  return a;
};

// --------------------------------------------------------------------------------------------------------- the record
export interface FakeViewerRecord {
  event: 'create' | 'dispose' | 'fail';
  /** The created-counter value of the viewer (0 for a failed create). */
  n: number;
  projectId: string | null;
  version: number | null;
  stamp: string;
  options: ViewerOptions | null;
  heights: HeightMap | null;
  /** project.pieceEdits as given (step BX), or null. */
  pieceEdits: PieceEditMap | null;
  /** Step BE: the project's furniture edits as given (pieceEdits and the five other members, each when present), or null. */
  edits: FurnitureEdits | null;
  /** Step FV: the project's library and placements as given, or null. */
  library: ViewerLibrary | null;
  placements: Record<string, Placement> | null;
  /** Step FV: the project's scene edits as given (looks, views, ...), or null when it has none. */
  scene: SceneEdits | null;
  /** Step FV (M3c): the project's finish surfaces as given, or null when it has none. */
  surfaces: FinishSurfaces | null;
  pictures: Partial<Record<FloorKey, string>>;
  hasStages: boolean;
  error?: string;
}

/** Every create / dispose / failed create in this page, in order. */
export const fakeViewerLog: FakeViewerRecord[] = [];
let liveCount = 0;
let createdCount = 0;

export interface FakeViewerGlobal {
  log: FakeViewerRecord[];
  live(): number;
  created(): number;
  /** The live viewers (newest last). */
  viewers: FakeViewer[];
}
export interface FakeViewer extends Viewer {
  /** Tests: emit a public event as the real viewer would. */
  emit<E extends keyof ViewerEvents>(event: E, payload: ViewerEvents[E]): void;
  /** Tests (step BE): Ctrl+Z, one undo step of the furniture edits; false when there is none. */
  undo(): boolean;
  /** Tests (step BE): the outlines preview() draws now. */
  outlines(): readonly BoxOutline[];
  /** Tests (step FV): every library setLibrary was given, in order. */
  readonly libraries: (ViewerLibrary | null)[];
  /** Tests (step FV, M2b): every scene edits setSceneEdits was given, in order (as the fake keeps them: canonical). */
  readonly scenes: SceneEdits[];
  /** Tests (step FV, M2b): a staff edit of the scene in the viewer: replaces the viewer's scene edits and fires scenechange. */
  changeScene(edits: SceneEdits): void;
  /** Tests (step FV, M3c): a click on a floor (or, with `face`, a wall) in Orbit: fires roompick {floor, at, face?} (drawing frame). */
  pickRoom(floor: FloorKey, at: Vec2, face?: { at: Vec2; n: Vec2 }): void;
  readonly fake: true;
}

declare global {
  interface Window { __fakeViewer?: FakeViewerGlobal }
}

const liveViewers: FakeViewer[] = [];
function globalRecord(): FakeViewerGlobal {
  return { log: fakeViewerLog, live: () => liveCount, created: () => createdCount, viewers: liveViewers };
}
if (typeof window !== 'undefined') window.__fakeViewer = globalRecord();

/** Tests: the counters back to zero (a fresh page). */
export function resetFakeViewer(): void {
  fakeViewerLog.length = 0;
  liveViewers.length = 0;
  liveCount = 0;
  createdCount = 0;
  fakeBudget = null;
  fakeModelFiles = null;
  fakeSceneSupport = true;
}

/** Step FV (M2b): whether viewers made now have getSceneEdits and setSceneEdits (true: a viewer of step FV). */
let fakeSceneSupport = true;
export function setFakeSceneSupport(on: boolean): void { fakeSceneSupport = on; }
/** Scene edits as the viewer keeps them: a deep copy, every key only when not empty (an array or an object with something in it). */
const canonicalScene = (e: unknown): SceneEdits => {
  const out: Record<string, unknown> = {};
  if (typeof e !== 'object' || e === null) return out as SceneEdits;
  for (const [k, v] of Object.entries(e)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'object' && Object.keys(v).length === 0) continue;
    out[k] = JSON.parse(JSON.stringify(v)) as unknown;
  }
  return out as SceneEdits;
};

/** Step FV: what FurnitureApi.budget answers (viewers made while it is null have no budget()); read at every call. */
let fakeBudget: FurnitureBudget | null = null;
export function setFakeBudget(b: FurnitureBudget | null): void { fakeBudget = b ? { ...b } : null; }
/** Step FV: what FurnitureApi.modelFiles answers (viewers made while it is null have no modelFiles()); read at every call. */
let fakeModelFiles: ModelFiles | null = null;
export function setFakeModelFiles(f: ModelFiles | null): void { fakeModelFiles = f ? { ...f } : null; }

// ------------------------------------------------------------------------------------------------------------- styles
const FAKE_CSS = `
.wtv[data-fake-viewer] { position: relative; width: 100%; height: 100%; overflow: hidden; background: #eef0f2;
  font: 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1d2329; container: wtv / size; }
.wtv[data-fake-viewer] canvas { display: block; width: 100%; height: 100%; }
.wtv[data-fake-viewer] .fake-panel { position: absolute; top: 12px; left: 12px; width: min(330px, calc(100% - 48px));
  max-height: calc(100% - 60px); overflow: auto; padding: 12px 14px; border-radius: 10px; background: #ffffffee;
  box-shadow: 0 1px 6px #0002; }
.wtv[data-fake-viewer] .fake-panel h1 { font-size: 15px; margin: 0 0 6px; }
.wtv[data-fake-viewer] .fake-note { color: #5b6670; font-size: 12px; margin: 0 0 8px; }
.wtv[data-fake-viewer] .fake-row { display: grid; grid-template-columns: minmax(0, 1fr) 64px; gap: 6px; align-items: center;
  font-size: 12.5px; padding: 1px 0; }
.wtv[data-fake-viewer] .fake-row input { font: inherit; text-align: right; padding: 2px 5px; border: 1px solid #d5dade;
  border-radius: 5px; }
.wtv[data-fake-viewer] .fake-row input[data-bad] { border-color: #b42318; background: #fdecea; }
.wtv[data-fake-viewer] .fake-row input[data-edited] { border-color: var(--accent, #2f6f8f); }
.wtv[data-fake-viewer] .fake-badge { position: absolute; right: 12px; bottom: 10px; color: #5b6670; font-size: 12px; }
`;

// --------------------------------------------------------------------------------------------------- the fake viewer
const MIN_H = 10;
const MAX_H = 5000;
const whole = (v: number) => Math.floor(v + 0.5);
/** furniture_boxes.js `typed`: whole mm 10 - 5000, or null ('', '4,5', '-3', 'abc', 6, 9999). */
export function typedHeight(s: string): number | null {
  const v = /^\s*\d+(\.\d*)?\s*$/.test(s) ? whole(Number(s)) : Number.NaN;
  return v >= MIN_H && v <= MAX_H ? v : null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

export const createViewer: CreateViewer = (container, project, options = {}) => {
  // 1. Parse before touching the DOM; the container must be in the document (DESIGN.md 11.2).
  const model = parseBuiltModel(project.model);
  const presentation = parsePresentation(project.presentation);
  const stages = project.stages ? parseReplayData(project.stages, model) : null;
  if (!container.isConnected) throw new Error('[viewer] createViewer: the container is not in the document');

  /** Step FV: the project's scene edits as given (each key only when set), kept and changed by the viewer. */
  const startScene = canonicalScene({
    looks: project.looks, finishes: project.finishes, light: project.light, lightKindEdits: project.lightKindEdits, views: project.views,
  });
  let scene: SceneEdits = canonicalScene(startScene);
  const scenes: SceneEdits[] = [];
  /** The project's furniture edits as given (step BE), or null when it has none. */
  const startRecord = (): FurnitureEdits | null => {
    const r: Record<string, unknown> = {};
    for (const k of ['pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded', 'maxScenes', 'modelChoices'] as const) {
      if (project[k] != null) r[k] = JSON.parse(JSON.stringify(project[k])) as unknown;
    }
    return Object.keys(r).length ? r as FurnitureEdits : null;
  };
  const record = (event: FakeViewerRecord['event'], n: number, error?: string): FakeViewerRecord => ({
    event, n, projectId: project.ids?.projectId ?? null, version: project.ids?.version ?? null, stamp: project.stamp,
    options: options ?? null, heights: project.heights ? { ...project.heights } : null,
    pieceEdits: project.pieceEdits ? JSON.parse(JSON.stringify(project.pieceEdits)) as PieceEditMap : null, pictures: { ...(project.pictures ?? {}) },
    edits: startRecord(), hasStages: !!stages, ...(error ? { error } : {}),
    library: project.library ? JSON.parse(JSON.stringify(project.library)) as ViewerLibrary : null,
    placements: project.placements ? JSON.parse(JSON.stringify(project.placements)) as Record<string, Placement> : null,
    scene: Object.keys(startScene).length ? canonicalScene(startScene) : null,
    surfaces: project.surfaces ? JSON.parse(JSON.stringify(project.surfaces)) as FinishSurfaces : null,
  });

  const undo: (() => void)[] = [];
  const runUndo = () => {
    while (undo.length) {
      try { undo.pop()!(); } catch { /* keep going */ }
    }
  };
  const listeners = new Map<keyof ViewerEvents, Set<(p: never) => void>>();
  const emit = <E extends keyof ViewerEvents>(event: E, payload: ViewerEvents[E]) => {
    for (const fn of [...(listeners.get(event) ?? [])]) (fn as (p: ViewerEvents[E]) => void)(payload);
  };

  // Furniture state (the real viewer's starting heights: the model's, then project.heights over them). Step BE: the
  // furniture edits (test/fake-furniture.ts); an added kind has a height of its own (its row's, typed over it).
  const kindsWithPieces = (model.furnitureKinds ?? [])
    .map(k => ({ k, count: (model.furniture ?? []).filter(p => p.kind === k.key).length }))
    .filter(x => x.count > 0);
  const modelHeight = new Map(kindsWithPieces.map(({ k }) => [k.key, whole(k.height)]));
  const fe = createFakeEditState(model, {
    pieceEdits: project.pieceEdits, kindEdits: project.kindEdits, addedKinds: project.addedKinds, addedBoxes: project.addedBoxes,
    lastAdded: project.lastAdded, maxScenes: project.maxScenes,
    modelChoices: project.modelChoices,                  // FVR R3-6: the real viewer keeps them at start (furniture/index.ts)
  });
  const listed = fe.listed;
  const listedIds = new Set(listed.map(p => p.id));
  /** The kinds the legend shows: the model's kinds that have pieces, then the added kinds. */
  const legendKeys = () => [...kindsWithPieces.map(({ k }) => k.key), ...(fe.edits().addedKinds ?? []).map(k => k.key)];
  const defaultHeight = (key: string): number | undefined =>
    modelHeight.get(key) ?? (fe.edits().addedKinds ?? []).find(k => k.key === key)?.height;
  const typed = new Map<string, number>();            // heights typed or set from outside, by kind
  const heightOf = (key: string) => typed.get(key) ?? defaultHeight(key) ?? 0;
  const applyMap = (map: HeightMap | null | undefined, resetMissing: boolean) => {
    if (resetMissing) typed.clear();
    for (const [k, v] of Object.entries(map ?? {})) {
      const mm = whole(Number(v));
      if (defaultHeight(k) !== undefined && mm >= MIN_H && mm <= MAX_H) typed.set(k, mm);
    }
  };
  applyMap(project.heights, false);
  const differences = (): HeightMap => {
    const out: HeightMap = {};
    for (const key of legendKeys()) { const v = heightOf(key); if (v !== defaultHeight(key)) out[key] = v; }
    for (const [k, v] of typed) if (!(k in out) && v !== defaultHeight(k) && defaultHeight(k) !== undefined) out[k] = v;
    return out;
  };

  // The deleted boxes (step BX) and every other edit (step BE): one record; ids of the pieces the legend lists.
  const pieceEdits = (): PieceEditMap => fe.removedMap();
  const furnitureEditsNow = (): FurnitureEdits => fe.edits();
  const removedNow = () => fe.removed();
  const inOrder = (ids: Set<string>) => listed.filter(p => ids.has(p.id)).map(p => p.id);
  const supportOf = new Map(listed.map(p => [p.id, p.on ?? null]));
  const standing = new Map<string, string[]>();
  for (const p of listed) if (p.on) standing.set(p.on, [...(standing.get(p.on) ?? []), p.id]);
  const closeIds = (ids: Iterable<string>): Set<string> => {
    const out = new Set<string>(), todo = [...ids].filter(id => listedIds.has(id));
    for (const id of todo) out.add(id);
    while (todo.length) for (const child of standing.get(todo.pop()!) ?? []) if (!out.has(child)) { out.add(child); todo.push(child); }
    return out;
  };
  const undoStack: FurnitureEdits[] = [];
  let selection: string[] = [];
  let moving = false;
  let outlines: BoxOutline[] = [];
  let lastKind: string | null = null;
  const ops = fakeEditOps(fe, () => lastKind);
  let showRemoved = () => undefined as void;          // the legend's lines, once they exist
  let showLegend = () => undefined as void;
  const inputs = new Map<string, HTMLInputElement>();
  const showRow = (key: string, keepText = false) => {
    const input = inputs.get(key);
    if (!input) return;
    const v = heightOf(key);
    if (!keepText) { input.value = String(v); input.removeAttribute('data-bad'); }
    if (v !== defaultHeight(key)) input.setAttribute('data-edited', ''); else input.removeAttribute('data-edited');
  };
  let mode: ViewMode = 'orbit';
  let floorKey: FloorKey = model.floors[0]?.key ?? '';
  let phase: ReplayPhase = 'off';
  const toggles: Record<ToggleName, boolean> = { plates: true, glass: true, rooms: true, single: true, picture: false, ceilings: true };
  let disposed = false;
  let n = 0;

  try {
    // 2. The root, its stylesheet, the canvas with a WebGL context.
    const root = el('div', { class: 'wtv', 'data-wt': 'root', 'data-model-stamp': project.stamp, 'data-fake-viewer': '' });
    container.append(root);
    undo.push(() => root.remove());
    if (typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype && 'adoptedStyleSheets' in document) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(FAKE_CSS);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      undo.push(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); });
    } else {
      root.append(el('style', {}, FAKE_CSS));
    }
    root.style.setProperty('--accent', presentation.accent ?? '#2f6f8f');
    const canvas = el('canvas', { 'data-fake-canvas': '' });
    root.append(canvas);
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;   // as three r186: WebGL 2 only, one try
    if (!gl) throw new Error('[viewer] WebGL is not available (the fake viewer could not get a context)');
    undo.push(() => { gl.getExtension('WEBGL_lose_context')?.loseContext(); });
    const draw = () => {
      if (gl.isContextLost()) return;
      gl.clearColor(0xee / 255, 0xf0 / 255, 0xf2 / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };
    draw();

    // 3. A window and a document listener, as the real viewer has (resize; keys).
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    undo.push(() => window.removeEventListener('resize', onResize));
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as Node | null;
      if (t && t !== document.body && t !== document.documentElement && !root.contains(t)) return;   // the app's controls keep their keys
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z')) { if (undoEdit()) e.preventDefault(); return; }   // step BE
      if (e.code === 'Digit1') setMode('orbit');
      else if (e.code === 'Digit2') setMode('walk');
      else if (e.code === 'Digit3') setMode('ghost');
    };
    document.addEventListener('keydown', onKey);
    undo.push(() => document.removeEventListener('keydown', onKey));

    // 4. The panel: the heading, and the furniture legend.
    const panel = el('div', { class: 'fake-panel', 'data-wt': 'panel' });
    panel.append(el('h1', { 'data-wt': 'heading' }, presentation.heading ?? ''));
    panel.append(el('p', { class: 'fake-note' }, 'Fake viewer (VITE_FAKE_VIEWER=1): the page flow without the 3D viewer.'));
    if (kindsWithPieces.length) {
      const block = el('div', { 'data-wt': 'furniture' });
      block.append(el('div', { 'data-wt': 'furniture-title' }, 'Furniture boxes'));
      const rowsBox = el('div', { 'data-wt': 'fake-rows' });
      block.append(rowsBox);
      const before = new Map<string, number>();
      const rows = new Map<string, { row: HTMLElement; label: HTMLElement }>();
      const makeRow = (key: string) => {
        const row = el('div', { class: 'fake-row', 'data-wt': 'furniture-row', 'data-kind': key });
        const label = el('span', { 'data-wt': 'kind-label' });
        row.append(label);
        const input = el('input', {
          type: 'text', 'data-wt': 'kind-height', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false',
          title: `Height in mm, ${MIN_H} to ${MAX_H}`,
        });
        inputs.set(key, input);
        row.append(input);
        const commit = (cancel: boolean) => {
          const v = cancel ? null : typedHeight(input.value);
          const to = v ?? before.get(key) ?? heightOf(key);
          if (to !== heightOf(key)) setTyped(key, to, false); else showRow(key);
        };
        input.addEventListener('focus', () => {
          before.set(key, heightOf(key));
          const v0 = input.value;
          setTimeout(() => { if (document.activeElement === input && input.value === v0) input.select(); }, 0);
        });
        input.addEventListener('input', () => {
          const v = typedHeight(input.value);
          if (v === null && input.value.trim() !== '') input.setAttribute('data-bad', ''); else input.removeAttribute('data-bad');
          if (v !== null && v !== heightOf(key)) setTyped(key, v, true);
        });
        input.addEventListener('blur', () => commit(false));
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter') { commit(false); input.blur(); }
          else if (e.key === 'Escape') { commit(true); input.blur(); }
        });
        rows.set(key, { row, label });
        return row;
      };
      showLegend = () => {
        const keys = legendKeys();
        for (const [key, r] of rows) if (!keys.includes(key)) { r.row.remove(); rows.delete(key); inputs.delete(key); }
        const views = furniture?.kinds() ?? [];
        for (const key of keys) {
          if (!rows.has(key)) rowsBox.append(makeRow(key));
          const v = views.find(k => k.key === key);
          const r = rows.get(key)!;
          const text = v ? `${v.label} (${v.count})` : key;
          if (r.label.textContent !== text) r.label.textContent = text;
          r.label.setAttribute('title', v?.label ?? key);
          inputs.get(key)!.setAttribute('aria-label', `${v?.label ?? key}: height in mm`);
          showRow(key, document.activeElement === inputs.get(key));
        }
      };
      const reset = el('button', { type: 'button', 'data-wt': 'furniture-reset' }, 'Reset heights');
      reset.addEventListener('click', () => {
        applyMap(null, true);
        for (const key of inputs.keys()) showRow(key);
        emit('heightschange', { heights: differences(), source: 'reset' });
      });
      // step BX: the mock runs' stand-in for "click a box, press Delete" (the first box not deleted yet)
      const removeBox = el('button', { type: 'button', 'data-wt': 'fake-remove-box' }, 'Delete a box (fake)');
      removeBox.addEventListener('click', () => {
        const gone = removedNow();
        const first = listed.find(p => !gone.has(p.id));
        if (first) removePieces(first.id);
      });
      // step BE: the mock runs' stand-ins for an edit on the card, Add box and Ctrl+Z
      const editBox = el('button', { type: 'button', 'data-wt': 'fake-edit-box' }, 'Edit a box (fake)');
      editBox.addEventListener('click', () => {
        const gone = removedNow();
        const first = listed.find(p => !gone.has(p.id));
        if (!first) return;
        const before = undoStackTop();                                 // name and move are one step here
        const named = ops.setName(first.id, 'Named (fake)');
        if (named) fe.replace(named);
        const moved = ops.setPlace([first.id], { dx: 1, dy: 0 });
        if (moved) fe.replace(moved.next);
        commitDone(before, 'edited');
      });
      const addBoxButton = el('button', { type: 'button', 'data-wt': 'fake-add-box' }, 'Add a box (fake)');
      addBoxButton.addEventListener('click', () => {
        const f = model.floors[0];
        if (f) addOne({ floor: f.key, x: fe.offset[0], y: fe.offset[1] });
      });
      const undoButton = el('button', { type: 'button', 'data-wt': 'fake-undo' }, 'Undo (fake)');
      undoButton.addEventListener('click', () => { undoEdit(); });
      const buttons = el('div', { 'data-wt': 'furniture-buttons' });
      buttons.append(reset, removeBox, editBox, addBoxButton, undoButton);
      const line = el('div', { class: 'fake-note', 'data-wt': 'fake-removed' });
      const outlinesLine = el('div', { class: 'fake-note', 'data-wt': 'fake-outlines', 'data-count': '0' });
      const selectedLine = el('div', { class: 'fake-note', 'data-wt': 'fake-selected', 'data-ids': '' });
      showRemoved = () => {
        const n = removedNow().size;
        line.textContent = n ? `${n} deleted (fake)` : '';
        outlinesLine.setAttribute('data-count', String(outlines.length));
        outlinesLine.textContent = outlines.length ? `${outlines.length} outlines (fake)` : '';
        selectedLine.setAttribute('data-ids', selection.join(' '));
      };
      block.append(buttons, line, outlinesLine, selectedLine);
      panel.append(block);
    }
    root.append(panel);
    root.append(el('div', { class: 'fake-badge', 'data-wt': 'hint' }, `fake viewer · ${project.stamp}`));
  } catch (err) {
    runUndo();
    fakeViewerLog.push(record('fail', 0, err instanceof Error ? err.message : String(err)));
    throw err;
  }

  function setTyped(key: string, mm: number, keepText: boolean) {
    typed.set(key, mm);
    showRow(key, keepText);
    emit('heightschange', { heights: differences(), source: 'typed' });
  }
  // Every change of the furniture edits made in the viewer: one undo step (the record before it) and a boxeschange with the
  // whole record (step BE); BX's sources for deletes and restores.
  type Source = 'removed' | 'restored' | 'edited';
  function undoStackTop(): FurnitureEdits { return fe.edits(); }
  function refresh() {
    selection = selection.filter(id => live(id));
    showRemoved();
    showLegend();
  }
  function commitDone(before: FurnitureEdits, source: Source) {
    if (sameFurnitureEdits(before, fe.edits())) return false;
    undoStack.push(before);
    refresh();
    emit('boxeschange', { pieceEdits: pieceEdits(), edits: furnitureEditsNow(), source });
    return true;
  }
  /** One step: the next record (normalised) replaces the edits; whether anything changed. */
  function commit(next: FurnitureEdits, source: Source): boolean {
    if (disposed) return false;
    const before = fe.edits();
    if (!fe.replace(next)) return false;
    return commitDone(before, source);
  }
  function live(id: string): boolean {
    if (listedIds.has(id)) return !removedNow().has(id);
    return (fe.edits().addedBoxes ?? []).some(b => b.id === id);
  }
  function undoEdit(): boolean {
    if (disposed) return false;
    const before = undoStack.pop();
    if (!before) return false;
    fe.replace(before);
    refresh();
    emit('boxeschange', { pieceEdits: pieceEdits(), edits: furnitureEditsNow(), source: 'edited' });
    return true;
  }
  // step BX: deletes and restores, each with its boxeschange (the whole map), as the real viewer's do
  function removePieces(id: string): string[] {
    const gone = removedNow();
    if (disposed || !listedIds.has(id) || gone.has(id)) return [];
    const ids = inOrder(new Set([...closeIds([id])].filter(x => !gone.has(x))));
    commit(withRemoved(fe.edits(), Object.fromEntries([...gone, ...ids].map(x => [x, { removed: true }]))), 'removed');
    return ids;
  }
  function restoreGroup(id: string): string[] {
    const gone = removedNow();
    if (disposed || !gone.has(id)) return [];
    const support = supportOf.get(id) ?? null;
    const top = support && gone.has(support) ? support : id;
    const ids = inOrder(new Set([...closeIds([top])].filter(x => gone.has(x))));
    const keep = [...gone].filter(x => !ids.includes(x));
    commit(withRemoved(fe.edits(), Object.fromEntries(keep.map(x => [x, { removed: true }]))), 'restored');
    return ids;
  }
  function restoreEvery(): void {
    if (disposed || !removedNow().size) return;
    commit(withRemoved(fe.edits(), {}), 'restored');
  }
  /** From outside (the host, BX): the map sets and clears the deleted boxes, closed; every other edit stays; no event. */
  function setEdits(e: PieceEditMap): void {
    if (disposed) return;
    if (fe.replace(withRemoved(fe.edits(), e))) { undoStack.length = 0; refresh(); }
  }
  /** From outside (step BE): the record replaces the edits (normalised); plain: no event; undoable: one step and 'edited'. */
  function setAllEdits(e: FurnitureEdits | null | undefined, o?: { undoable?: true }): void {
    if (disposed) return;
    if (o?.undoable) { commit(furnitureEditsOf(e), 'edited'); return; }
    if (fe.replace(furnitureEditsOf(e))) { undoStack.length = 0; refresh(); }
  }
  function addOne(box: NewBox): string | null {
    const r = ops.addBox(box);
    if (!r || !commit(r.next, 'edited')) return null;
    lastKind = (fe.edits().addedBoxes ?? []).find(b => b.id === r.id)?.kind ?? lastKind;
    selection = [r.id];
    showRemoved();
    return r.id;
  }
  function setMode(m: ViewMode) {
    if (m === mode) return;
    mode = m;
    emit('modechange', { mode, floor: floorKey });
  }
  const setPhase = (p: ReplayPhase) => {
    if (p === phase) return;
    phase = p;
    emit('replayphase', { phase });
  };
  if (stages) {
    const build = options.build ?? options.address?.build ?? 'settings';
    phase = build === 'skip' ? 'done' : build;
  }

  const furniture: FurnitureApi | null = kindsWithPieces.length ? {
    pieces: () => {
      const e = fe.edits();
      const gone = removedNow();
      const [ox, oy] = fe.offset;
      const drawn = listed.map(p => {
        const x = e.pieceEdits?.[p.id];
        const kind = x?.kind ?? p.kind;
        const place = x?.place;
        const h = heightOf(kind) / 1000;
        const isGone = gone.has(p.id);
        return {
          ...p, kind, approach: place ? [] : [...p.approach],
          ...(place ? { x: place.x - ox, y: place.y - oy, rot: place.rot, w: place.w, d: place.d, floor: place.floor ?? p.floor } : {}),
          z0: 0, z1: h, visible: !isGone, blocks: true, blocking: !isGone,
          ...(isGone ? { removed: true as const } : {}), ...(x?.name ? { name: x.name } : {}), ...(place ? { placed: true as const } : {}),
        } satisfies FurniturePieceView;
      });
      const added = (e.addedBoxes ?? []).map(b => ({
        id: b.id, floor: b.floor, kind: b.kind, family: b.family ?? '', block: '', layer: '', handle: '', x: b.x - ox, y: b.y - oy,
        w: b.w, d: b.d, rot: b.rot, on: null, approach: [], n: 0, note: b.by === 'max' ? 'added in 3ds Max' : 'added by hand',
        z0: 0, z1: heightOf(b.kind) / 1000, visible: true, blocks: true, blocking: true, added: b.by, ...(b.name ? { name: b.name } : {}),
      }) satisfies FurniturePieceView);
      return [...drawn, ...added];
    },
    kinds: () => {
      const all = furniture!.pieces().filter(p => !p.removed);
      return legendKeys().map(key => {
        const k = fe.kindOf(key)!;
        return {
          key, label: k.label, colour: k.colour, height: heightOf(key), defaultHeight: defaultHeight(key)!,
          count: all.filter(p => p.kind === key).length,   // live, as the real viewer's
          visible: true, blocks: k.blocks, ...(k.added ? { added: true as const } : {}),
        } satisfies FurnitureKindView;
      });
    },
    setHeight: (key, mm) => {
      const v = whole(Number(mm));
      if (defaultHeight(key) === undefined || !(v >= MIN_H && v <= MAX_H)) return false;
      setTyped(key, v, false);
      return true;
    },
    setVisible: key => defaultHeight(key) !== undefined,
    setBlocks: key => defaultHeight(key) !== undefined,
    setKeepDoorways: () => true,
    keepDoorways: () => true,
    reset: () => {
      applyMap(null, true);
      for (const key of inputs.keys()) showRow(key);
      emit('heightschange', { heights: differences(), source: 'reset' });
    },
    csv: () => '',
    saveCsv: () => '',
    meshOf: () => null,
    apply: () => undefined,
    heights: () => differences(),
    setHeights: map => {
      applyMap(map, true);
      for (const key of inputs.keys()) showRow(key);
    },
    // step BX (docs/boxes/DESIGN.md 3.3, 6.2): the deleted boxes
    pieceEdits: () => pieceEdits(),
    setPieceEdits: e => setEdits(e),
    removePiece: id => removePieces(id),
    restorePiece: id => restoreGroup(id),
    restoreAll: () => restoreEvery(),
    // step BE (docs/boxes/BE-DESIGN.md BE-6, BE-9): every other edit, each write one undo step and a boxeschange 'edited'
    edits: () => furnitureEditsNow(),
    setEdits: (e, o) => setAllEdits(e, o),
    select: ids => {
      if (disposed) return [];
      selection = [...new Set(ids)].filter(live);
      showRemoved();
      return [...selection];
    },
    selected: () => [...selection],
    setKind: (ids, key) => {
      const r = ops.setKind(ids, key);
      if (!r || !commit(r.next, 'edited')) return [];
      lastKind = key;
      return r.ids;
    },
    addKind: (label, colour, like) => {
      const firstSelected = selection[0];
      const likeKey = like ?? (firstSelected ? furniture!.pieces().find(p => p.id === firstSelected)?.kind ?? null : null);
      const r = ops.addKind(label, colour, likeKey);
      return r && commit(r.next, 'edited') ? r.key : null;
    },
    editKind: (key, change) => {
      const next = ops.editKind(key, change);
      return !!next && commit(next, 'edited');
    },
    setName: (id, name) => {
      const next = ops.setName(id, name);
      return !!next && commit(next, 'edited');
    },
    setPlace: (ids, place) => {
      const r = ops.setPlace(ids, place);
      return r && commit(r.next, 'edited') ? r.ids : [];
    },
    addBox: box => addOne(box),
    moveMode: on => { moving = on ?? !moving; return moving; },
    preview: places => { outlines = places ? places.map(o => ({ ...o })) : []; showRemoved(); },
    ...(fakeBudget ? { budget: () => ({ ...(fakeBudget ?? { structure: 0, furniture: 0, limit: 2_000_000, heaviest: null }) }) } : {}),
    ...(fakeModelFiles ? { modelFiles: () => ({ ...(fakeModelFiles ?? { models: 0, bytes: 0, closeBytes: 0 }) }) } : {}),
  } : null;
  showLegend();
  showRemoved();

  let resolveReady!: () => void;
  const ready = new Promise<void>(r => { resolveReady = r; });
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn: () => void) => setTimeout(fn, 16);
  raf(() => resolveReady());

  n = ++createdCount;
  liveCount++;

  const viewer: FakeViewer = {
    fake: true,
    ready,
    get mode() { return mode; },
    get disposed() { return disposed; },
    setMode,
    goToFloor: key => { if (model.floors.some(f => f.key === key)) { floorKey = key; emit('modechange', { mode, floor: key }); } },
    showFloors: () => undefined,
    setToggle: (name, on) => { toggles[name] = on; },
    getToggles: () => ({ ...toggles }),
    openCamera: () => undefined,
    takePhoto: async () => null,
    replay: stages ? {
      get phase() { return phase; },
      generate: () => setPhase('play'),
      skip: () => setPhase('done'),
      openSettings: () => setPhase('settings'),
    } : null,
    furniture,
    getHeights: () => differences(),
    setHeights: map => {
      applyMap(map, true);
      for (const key of inputs.keys()) showRow(key);
    },
    getPieceEdits: () => pieceEdits(),                              // step BX: the deleted boxes (see the furniture literal)
    setPieceEdits: e => setEdits(e ?? {}),
    getFurnitureEdits: () => (furniture ? furnitureEditsNow() : {}),  // step BE: every furniture edit (the fake's record)
    setFurnitureEdits: (e, o) => setAllEdits(e, o),
    undo: () => undoEdit(),
    outlines: () => outlines.map(o => ({ ...o })),
    libraries: [],
    setLibrary: lib => { if (!disposed) viewer.libraries.push(lib ? JSON.parse(JSON.stringify(lib)) as ViewerLibrary : null); },
    ...(fakeSceneSupport ? {
      getSceneEdits: () => canonicalScene(scene),
      setSceneEdits: (e: SceneEdits) => { if (!disposed) { scene = canonicalScene(e); scenes.push(canonicalScene(scene)); } },
    } : {}),
    scenes,
    changeScene: edits => { if (!disposed) { scene = canonicalScene(edits); emit('scenechange', { edits: canonicalScene(scene) }); } },
    pickRoom: (floor, at, face) => { if (!disposed) emit('roompick', { floor, at: [at[0], at[1]], ...(face ? { face: { at: [face.at[0], face.at[1]], n: [face.n[0], face.n[1]] } } : {}) }); },
    on: (event, fn) => {
      let set = listeners.get(event);
      if (!set) { set = new Set(); listeners.set(event, set); }
      set.add(fn as (p: never) => void);
      return () => { set.delete(fn as (p: never) => void); };
    },
    emit,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      runUndo();
      listeners.clear();
      liveCount--;
      const i = liveViewers.indexOf(viewer);
      if (i >= 0) liveViewers.splice(i, 1);
      if (typeof window !== 'undefined' && window.__walkthrough?.viewer === viewer) {
        delete window.__walkthrough;
        delete window.__host;
      }
      fakeViewerLog.push(record('dispose', n));
    },
  };

  liveViewers.push(viewer);
  if (options.testHook && typeof window !== 'undefined') {
    window.__walkthrough = {
      THREE: {} as TestHookThree,
      viewer,
      version: VIEWER_VERSION,
      live: () => liveCount,
      created: () => createdCount,
      gpu: () => ({ geometries: 0, textures: 0, programs: 0 }),
    };
    window.__host = {
      model,
      furniture,
      pictures: {
        objs: [],
        ready: Promise.resolve(Object.keys(project.pictures ?? {}).map(() => true)),
        src: { ...(project.pictures ?? {}) },
        show: () => undefined,
      },
    } as unknown as TestHookHost;
  }
  fakeViewerLog.push(record('create', n));
  return viewer;
};
