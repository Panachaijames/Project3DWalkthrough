// =====================================================================================================================
// app/docs/contracts.ts -- TypeScript DECLARATIONS ONLY (no runtime code) for the walkthrough foundation milestone.
//
// The scaffold copies this file verbatim to app/packages/viewer/src/contracts.ts; every module of packages/viewer imports
// its types from there and implements the function TYPES declared here (each module exports a const or function whose
// type is the named alias, checked by test/contracts.test-d.ts). Builders never edit contracts.ts: a change needs the
// architect (DESIGN.md section 18) and goes to app/docs/contracts.ts first.
//
// Sections: 1 BuiltModel v1 / v2 . 2 ReplayData v1 . 3 Presentation v1 . 4 store files . 5 viewer public API .
//           6 context and core . 7 UI . 8 modes . 9 furniture (9b: the two modules of step FV) . 10 replay . 11 offline
//           payload . 12 test hook
// Units: metres; plan (x, y) maps to three.js (x, z = -y); heights z0 / z1 above the floor level unless said otherwise.
//
// Step FV (the rest of the first working version, 10 Dec 2026; docs/fv/FV-DESIGN.md FV-8; its scaffold FV0, docs/contract-
// issues/FV0.md) added, every member OPTIONAL and nothing renamed, retyped or made required: ModelChoices, LookGroup, Looks,
// RoomFinish, FaceFinish, Finishes, LightSetting, LightKindEdit, SavedView, ViewPose, SceneEdits (the record's new keys,
// on FurnitureEdits, HeightOverridesFile and ViewerProject); ViewerLibrary, LibraryModelView, LibraryCopyView,
// LibraryMaterialView, NameRule, Placement, FinishSurfaces (FinishRoom, FinishFace); BuiltModel.lights / lightKinds
// (LightFitting, LightKind); the Viewer members getSceneEdits, setSceneEdits, getView, goToView, present, presenting,
// setLibrary; the events scenechange, roompick, presentchange; FurnitureApi.budget (FurnitureBudget); the panel slots
// 'views' and 'lights'; ModelsApi, SceneApi, InstallModels, InstallScene, ViewerContext.models and .scenery (named so
// because ViewerContext.scene is three's Scene); TestHookHost.models / .scenery; OfflinePayload.library / placements /
// surfaces. As in step BE, the new members of Viewer, FurnitureApi, ViewerContext and TestHookHost are optional in the
// type only, so that the typed literals of the other steps still compile; the viewer of step FV has every one.
// =====================================================================================================================

import type {
  Box3, Color, Euler, Group, LineSegments, MathUtils, Matrix4, Mesh, Object3D, PerspectiveCamera, Plane, Quaternion,
  Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// =====================================================================================================================
// 1. BuiltModel v1 and v2 (app/docs/built-model.schema.json; DESIGN.md section 5; rooms/DESIGN.md R-12.1)
//    v2 (the rooms milestone, 11 Nov 2026) only adds optional things: every v1 model is a valid v2 model. A model is v2
//    when it has the `stairways` key; version.json then says modelFormat 'built-model/2'.
// =====================================================================================================================

/** ^[A-Za-z0-9_]{1,32}$ (captions name floors as {<key>level}). */
export type FloorKey = string;
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
/** A closed outline, plan metres, last point not repeated. */
export type Ring = Vec2[];
/** x1, y1, x2, y2, ... (length a multiple of 4). */
export type FlatSegments = number[];

export type PartKind =
  | 'wall' | 'column' | 'lintel' | 'sill' | 'parapet' | 'glass' | 'mullion' | 'railing' | 'single' | 'step' | 'slab' // bank / hotel
  | 'pane'                                                                                                          // house (v1 extension)
  | 'balustrade' | 'low' | 'builtin' | 'deck' | 'post'                                                              // suite (v1 extension)
  | 'tread' | 'landing' | 'ceiling';                                                                                // v2: stairs you climb, ceilings

export interface BuiltFloor {
  key: FloorKey;
  name: string;
  /** Level (m) of the floor's top above the datum. */
  level: number;
  /** Wall height (m above the level). */
  wallHeight: number;
  slabThickness: number;
  /** v1 extension; default 'main'. */
  stack?: string;
  /** v1 extension (house), provenance only, not read by the viewer: sheet coordinates = model + offset + sheetShift. */
  sheetShift?: Vec2;
}

/**
 * How a part answers a wall-height change H0 -> H (DESIGN.md 5.5). Derived: fit ?? (follow ? 'scale' : 'fixed').
 * v2 'storey': the part scales with its stairway's storey, S = (L(to) - L(from)) / (L0(to) - L0(from)), when Build settings
 * change a level (treads, landings and the wall pieces cut under a stair; rooms/DESIGN.md R-9.6).
 */
export type FitMode = 'scale' | 'fixed' | 'top' | 'clip' | 'storey';

export interface Part {
  floor: FloorKey;
  kind: PartKind;
  z0: number;
  z1: number;
  /** Its top follows the wall height. */
  follow: boolean;
  o: Ring;
  h: Ring[];
  label?: string;
  /** v1 extension (house): 'top' = z0 stays, z1 becomes the wall top; 'clip' = kept, cut off at the wall top. v2: 'storey'. */
  fit?: 'top' | 'clip' | 'storey';
  /** v1 extension (house ground plate, slabs only): its foot stays at y = 0 when the level changes. */
  plinth?: boolean;
  /** v2: the id of the stairway the part belongs to (treads, landings, cut wall pieces); it lies on that stairway's `from` floor. */
  stair?: string;
}

export interface StairLines {
  /** Tread lines below the cut: strips lying on the floor. */
  below: FlatSegments;
  /** Flights above the cut: faint lines. */
  above: FlatSegments;
  /** v1 extension (house): tread lines as 0.15 m upright panels. */
  panels?: FlatSegments;
}

export interface VoidMark { what: string; x: number; y: number; area: number; [extra: string]: unknown }
export interface Closure { object: string; width: number; x: number; y: number; [extra: string]: unknown }
export interface StairOutline {
  id?: string; x: number; y: number; bbox: [number, number, number, number]; flights: number; withWord: number;
  [extra: string]: unknown;
}
export interface Room {
  floor: FloorKey; name: string;
  /** Drawing text: inserted with textContent only. */
  label: string;
  area: number | null; x: number; y: number; callout?: boolean;
  /** v2: the id of the space (room) this drawn name belongs to, on the same floor; absent when it belongs to none. */
  space?: string;
  [extra: string]: unknown;
}
/** v2: a stair that can be climbed in Walk (rooms/DESIGN.md R-8.5). Coordinates in the model frame. */
export interface Stairway {
  id: string;
  /** The lower floor (the treads and landings are its parts) and a higher floor of the same stack. */
  from: FloorKey; to: FloorKey;
  /** 'straight', 'L', 'U' ... */
  kind: string;
  risers: number;
  /** Riser height (m) = (level(to) - level(from)) / risers. */
  riser: number;
  going: number;
  width: number;
  /** The first and the last point of `walk`. */
  bottom: Vec2; top: Vec2;
  /** The walking line, bottom to top: at least 2 points. */
  walk: Vec2[];
  /** How the bottom end was found: 'word', 'arrow', 'cut', 'floors', 'staff' ... */
  direction: string;
  treads: number;
  landings: number;
  [extra: string]: unknown;
}
/** v2: one room with its outline, named or not (rooms/DESIGN.md R-3.4). Read by nothing in the viewer in this milestone. */
export interface Space {
  id: string; floor: FloorKey; o: Ring; h: Ring[];
  /** m2, to 0.1. */
  area: number;
  /** The room's own name ('' when none) and every drawn name in it. Drawing or staff text: textContent only. */
  name: string; names: string[];
  source: 'network' | 'outline' | 'staff';
  /** false when staff marked the room "no ceiling". */
  ceiling: boolean;
  [extra: string]: unknown;
}
export interface Opening {
  id: string; floor: FloorKey; kind: 'door' | 'window' | 'passage';
  x: number; y: number; nx: number; ny: number; width: number;
  subtype?: string; label?: string; wallThickness?: number; exterior?: boolean; inside?: (1 | -1)[];
  sill?: number; head?: number; lintel?: 'lintel' | 'transom' | null; lintelTop?: number; eitherKind?: boolean;
  /** Builders' evidence fields (glazed, jambs, leaves, a, b, floorSide, lintelDepth ...). */
  [extra: string]: unknown;
}
export interface Probe {
  floor: FloorKey; id: string; what: string; x: number; y: number; nx: number; ny: number; inside: (1 | -1)[];
  top?: number; label?: string | null;
  [extra: string]: unknown;
}
export interface ColliderSkin { o: Ring; h: Ring[]; z0: number; z1: number; glass: boolean }
export interface PictureFrame {
  file: string; size: [number, number]; pxPerMetreX: number; pxPerMetreY: number; originPx: Vec2; yDown: true; _?: string;
}
export interface FurnitureKind {
  key: string; label: string; colour: string; height: number; base: number;
  onTop: boolean; support: boolean; blocks: boolean; count: number;
}
export interface FurniturePiece {
  id: string; floor: FloorKey; kind: string; family: string; block: string; layer: string; handle: string;
  x: number; y: number; w: number; d: number; rot: number; on: string | null; approach: string[]; n: number; note: string;
}

export interface BuiltModel {
  project: string;
  shortName: string;
  projectNo?: string | null;
  source: string[];
  units: 'm';
  offset: Vec2;
  photoName: string;
  maxPrefix: string;
  floors: BuiltFloor[];
  railingHeight: number;
  singleLineHeight: number;
  doorHeadDefault: number;
  pictureFrame?: Record<FloorKey, PictureFrame>;
  parts: Part[];
  stairs: Record<FloorKey, StairLines>;
  voids: Record<FloorKey, VoidMark[]>;
  closures: Record<FloorKey, Closure[]>;
  stairOutlines: Record<FloorKey, StairOutline[]>;
  rooms: Room[];
  openings: Opening[];
  probes: Probe[];
  colliderSkins: Record<FloorKey, ColliderSkin[]>;
  furnitureKinds?: FurnitureKind[];
  furniture?: FurniturePiece[];
  /** v2. Present in every model built with the new rule, [] when no stair climbs: its presence switches the foot-based walker on (R-9.1). */
  stairways?: Stairway[];
  /** v2. */
  spaces?: Space[];
  /**
   * v2, optional (step FV, FV-3.7): the light fittings the builder read from the drawing's lighting layer, and their kinds.
   * Written only when at least one fitting was read (BuildSettings.options.lights 'read'); a model without them is every
   * model of before, byte for byte. The viewer ignores them until its fittings module reads them.
   */
  lights?: LightFitting[];
  lightKinds?: LightKind[];
}

/**
 * One light fitting (step FV, FV-3.7), plan metres in the MODEL frame (as the furniture's x, y): `kind` a key of
 * BuiltModel.lightKinds; `w`, `d` its size and `rot` its turn (degrees); `block`, `layer`, `handle` where it came from in the
 * drawing ('' for a loose shape; untrusted text); `n` how many drawing items it is made of.
 */
export interface LightFitting {
  id: string; floor: FloorKey; kind: string; x: number; y: number; w: number; d: number; rot: number;
  block: string; layer: string; handle: string; n: number;
}
/**
 * A kind of light fitting (step FV, FV-3.7): `colour` '#rrggbb'; `mount` where `z` is measured from: 'ceiling' = mm hanging
 * below the ceiling, 'wall' = mm above the floor (defaults: downlight 0, pendant 600, chandelier 800, wall light 1,800);
 * `count` the fittings of the kind.
 */
export interface LightKind { key: string; label: string; colour: string; mount: 'ceiling' | 'wall'; z: number; count: number }

// =====================================================================================================================
// 2. ReplayData v1 (versions/<n>/stages.json; DESIGN.md section 7). bank_stages.json is valid v1 as it is.
// =====================================================================================================================

/** In replay order: read, sort, align, pair, merge, raise, finish. */
export type StepKey = 'read' | 'sort' | 'align' | 'pair' | 'merge' | 'raise' | 'finish';

export interface ReplayRing { o: Ring; h: Ring[] }
export interface ReplayFloor {
  /** Where this plan sits on the drawing sheet, from its aligned place (plan m). */
  sheet: Vec2;
  /** Drawing lines per category (wall, glass, window, door, stair, railing, noise ...). */
  lines: Record<string, FlatSegments>;
  /** Wall pieces as flat quads x0, y0, ... x3, y3 per piece, per kind (wall, glass). */
  pieces: Record<string, number[]>;
  /** Merged outlines per kind. */
  rings: Record<string, ReplayRing[]>;
}
export interface ReplayData {
  source: { files?: string[]; file?: string; layersInUse?: number[]; layers?: number; units?: string; layersUsed?: number; [extra: string]: unknown };
  /** Legacy: the prototype panel's intro HTML. Not read by the viewer (presentation.intro is). */
  panelIntro?: string;
  /** The Build settings card's facts. */
  intro: string[];
  /** [label, detail] rows of 'How the drawing was read'. */
  layers: [string, string][];
  floors: Record<FloorKey, ReplayFloor>;
  /** Placeholders {<key>level}, {<key>height} (toFixed(2)) and {<key>level+} (signed when >= 0). */
  captions: Record<StepKey, string>;
  stats?: Record<string, unknown>;
  /** Optional; defaults (the bank page's): DEFAULT_REPLAY_TEXTS in DESIGN.md 7.2. */
  introTitle?: string;
  layersTitle?: string;
  stepTitles?: Partial<Record<StepKey, string>>;
  /** '#rrggbb' per line category, plus optional ink, faint, piece, pieceEdge, run, runEdge. */
  colors?: Record<string, string>;
}

// =====================================================================================================================
// 3. Presentation v1 (versions/<n>/version.json -> presentation; DESIGN.md section 8)
// =====================================================================================================================

export interface TextRun { text: string; bold?: boolean }
export interface LegendItem { colour: string; text: string }
export interface Legend { layout: 'inline' | 'lines'; items: LegendItem[] }

export type CameraStart =
  | { kind: 'fixed'; position: Vec3; target: Vec3; far?: number }
  /** The hotel's: target = middle of the slab bounds at targetY, camera = target + away, panned left by half the panel width. */
  | { kind: 'fitSlabs'; away: Vec3; targetY: number; panForPanel: boolean; far?: number };

export interface PartStyle {
  /** '#rrggbb' */
  color: string;
  edge: string;
  /** Merge group name: parts with the same mesh name and fit mode share one mesh per floor. */
  mesh: string;
  /** Transparent glass material, hidden by the Glass tick. */
  glass?: boolean;
  /** Half see-through metal (railings): its opacity. */
  see?: number;
  /** mesh.renderOrder. Defaults: glass, pane, balustrade 3; railing 2; others 0. The house's glass and pane: 0 (its page set none). */
  renderOrder?: number;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  edgeOpacity?: number;
  /** Default true; false: walked on or over, never into (decks). */
  collider?: boolean;
  /** Hidden by the Single-line tick. */
  single?: boolean;
}

/** 'ceilings' (v2, default on): shown only when the model has ceiling parts; ceilings show in Walk and Ghost only (R-9.7). */
export type ToggleName = 'plates' | 'glass' | 'rooms' | 'single' | 'picture' | 'ceilings';

export interface Presentation {
  /** The offline page's <title>. */
  documentTitle: string;
  /** The panel's heading (h1). */
  heading: string;
  intro: TextRun[];
  /** '#rrggbb' (--accent). */
  accent: string;
  legend: Legend;
  floorButtons?: { all?: string; labels?: Partial<Record<FloorKey, string>> };
  labels?: Partial<Record<ToggleName, string>> & { pictureTitle?: string };
  camera: CameraStart;
  partStyles?: Partial<Record<PartKind, Partial<PartStyle>>>;
  /** Degrees; toCreasedNormals and EdgesGeometry threshold. Default 25. */
  creaseAngle?: number;
  groundPlane?: { size: [number, number]; colour: string } | null;
  /** Initial tick states; default all true except picture (false). */
  toggles?: Partial<Record<ToggleName, boolean>>;
}

/** Presentation with every default applied (parsePresentation output used inside the viewer). */
export interface ResolvedPresentation {
  documentTitle: string;
  heading: string;
  intro: TextRun[];
  accent: string;
  legend: Legend;
  floorButtons: { all: string; labels: Partial<Record<FloorKey, string>> };
  labels: Record<ToggleName, string> & { pictureTitle: string };
  camera: CameraStart & { far: number };
  partStyles: Record<PartKind, PartStyle>;
  creaseAngle: number;
  groundPlane: { size: [number, number]; colour: string } | null;
  toggles: Record<ToggleName, boolean>;
}

// =====================================================================================================================
// 4. Store files (app/data; DESIGN.md section 9). The API returns camelCase JSON of the same shapes.
// =====================================================================================================================

export type SourceKind = 'cad' | 'pictures';

/** projects/<id>/meta.json (not 'project.json': that name is kept for the plan's project data, DESIGN.md 9.1). */
export interface ProjectMeta {
  format: 'walkthrough-project/1';
  id: string;
  name: string;
  shortName: string;
  projectNo: string | null;
  sourceKind: SourceKind;
  /** ISO 8601 UTC. */
  createdAt: string;
  updatedAt: string;
  latestVersion: number;
  versions: number[];
}

export interface AssetMeta {
  /** File name under versions/<n>/assets/ (^[A-Za-z0-9._-]+$). */
  name: string;
  role: 'plan-picture' | 'thumbnail';
  floor?: FloorKey;
  mediaType: string;
  bytes: number;
  sha1: string;
  /** For plan pictures: model.pictureFrame[floor].file. */
  modelRef?: string;
}

export interface VersionCounts { floors: number; parts: number; openings: number; furniture: number; furnitureKinds: number; rooms: number }

export interface VersionMeta {
  format: 'walkthrough-version/1';
  projectId: string;
  version: number;
  label: string;
  createdAt: string;
  sourceKind: SourceKind;
  sourceFiles: string[];
  /** 'built-model/2' when the model has the `stairways` key (rooms/DESIGN.md R-12.2). */
  modelFormat: 'built-model/1' | 'built-model/2';
  /** 40 hex: sha1 of versions/<n>/model.json. */
  modelSha1: string;
  /** 12 hex: the model-data stamp shared with the 3ds Max script. */
  stamp: string;
  /** The file (relative to the version folder) whose sha1 gives the stamp: 'model.json' or 'source/<file>'. */
  stampSource: string;
  counts: VersionCounts;
  floors: { key: FloorKey; name: string; level: number }[];
  hasStages: boolean;
  assets: AssetMeta[];
  downloads: { maxScript: string | null; furnitureCsv: boolean };
  presentation: Presentation;
  seed?: { from: string[]; seededAt: string; seedVersion: string };
}

export type HeightMap = Record<string, number>;

/**
 * Where a furniture box stands instead of the model's place (step BE, 24 Nov 2026; docs/boxes/BE-DESIGN.md BE-3.2).
 * `x`, `y`: metres in the DRAWING frame (model + `offset`, as the CSV's x_m / y_m), to the mm. `rot`: degrees from +x to the
 * long side, to 0.01, in [0, 360) (FV-7; the rule built on 8 Dec 2026, WO-4: a place keeps its real turn, so a chair turned
 * 180 degrees faces the other way; a record saved before holds turns in [0, 180), which stay valid and derive the same
 * places). `w` >= `d` (when d > w they swap and rot gains 90), each 0.01 - 30 m, to the mm. `floor`: only when it differs
 * from the piece's own floor. A place equal to the model's (1 mm, 0.01 degree, the turn modulo 360), or for a piece that
 * follows its support to where it follows to, is dropped. The furniture list and the 3ds Max script fold the turn when they
 * write a box (180, or 90 for a square box); nothing else does.
 */
export interface PiecePlace { x: number; y: number; rot: number; w: number; d: number; floor?: FloorKey }

/**
 * The edit of one built furniture piece (docs/boxes/DESIGN.md 3.1; step BX, 16 Nov 2026): `removed`, the box is deleted
 * from the version's view, furniture list, 3ds Max script and offline file. Step BE (BE-3.2) adds `kind` (a key of the
 * model's kinds or of `addedKinds`; the id keeps its old kind part), `name` (staff's name, 1 - 60 characters, trimmed, no
 * control characters; untrusted text) and `place`. A member that says nothing is absent (never null); a member equal to
 * the model's is dropped, an entry with nothing left too. A `removed` entry keeps its other members.
 */
export interface PieceEdit { removed?: true; kind?: string; name?: string; place?: PiecePlace }
/** Furniture piece id -> its edit. Closed: a piece standing on a removed piece is removed too. */
export type PieceEditMap = Record<string, PieceEdit>;

/**
 * A model kind's edit (BE-3.3; keys of the model's kinds only): `label` 1 - 40 characters, replacing the model's label
 * everywhere (legend, card, tip, CSV kind_label, 3ds Max spinner caption); `colour` '#rrggbb' in lower case, never the
 * selection colour '#ff2bd6'. A member equal to the model's is dropped.
 */
export interface KindEdit { label?: string; colour?: string }

/**
 * A kind the model does not have (BE-3.4): the shape of FurnitureKind without `count`. `key` is 'custom-<n>' (n from
 * lastAdded.custom) or a built-in key the model does not use; `height` 10 - 5000 and `base` 0 - 5000, whole mm. Legend, CSV
 * and 3ds Max order: the model's kinds, then this list's. At most 40.
 */
export interface AddedKind {
  key: string; label: string; colour: string; height: number; base: number; onTop: boolean; support: boolean; blocks: boolean;
}

/**
 * A box that is not in the drawing (BE-3.5), in the order added. `id` '<floor>-<kind at creation>-<n>' (n above 900 and
 * above every number handed out for that prefix, lastAdded; kept when its kind changes); `floor` a floor key; `kind` a model
 * kind or an added kind; `x`, `y`, `rot`, `w`, `d` as PiecePlace's (drawing frame); `name` as PieceEdit's; `family` and
 * `copyOf` for a box copied in 3ds Max (its original's family and id); `by` who added it; `maxKey` '<scene key>-<n>', the
 * key 3ds Max holds for a box made or copied there. At most 2,000.
 */
export interface AddedBox {
  id: string; floor: FloorKey; kind: string; x: number; y: number; rot: number; w: number; d: number;
  name?: string; family?: string; copyOf?: string; by: 'app' | 'max'; maxKey?: string;
}

/** A box's place as a 3ds Max scene held it: [x, y, rot, w, d, floor], drawing frame, as PiecePlace's (floor always given). */
export type MaxScenePlace = [x: number, y: number, rot: number, w: number, d: number, floor: FloorKey];
/**
 * One 3ds Max scene whose Send was applied in this version (BE-3.6), by its scene key: `sent` (ISO 8601 UTC), `boxes` (id,
 * or key for a box the scene made -> the place of every box it had changed from its build or made), `gone` (the built
 * boxes it had deleted), `keys` (each of its keys -> the added box's id it became). The base the next Send from that
 * scene is compared with. Written only by the Apply of a 3ds Max file and put back by its Undo; at most 8 scenes; the
 * viewer passes it through untouched; never carried into a new version.
 */
export interface MaxScene { sent: string; boxes: Record<string, MaxScenePlace>; gone: string[]; keys: Record<string, string> }

/**
 * Every furniture edit of a version (BE-3.1: overrides.json's keys beside `heights`; FurnitureEdits is also what the
 * viewer, the staff app's saver and the readMaxSend answer's `proposed` carry). Each key is absent when it is empty.
 */
export interface FurnitureEdits {
  pieceEdits?: PieceEditMap;
  kindEdits?: Record<string, KindEdit>;
  addedKinds?: AddedKind[];
  addedBoxes?: AddedBox[];
  /** '<floor>-<kind>' -> the highest n handed out for that id prefix, and 'custom' -> the highest custom-<n>; never lower. */
  lastAdded?: Record<string, number>;
  maxScenes?: Record<string, MaxScene>;
  /** Step FV (FV-2.5): which library model each box shows. Travels with the furniture edits (undo, boxeschange, the saver). */
  modelChoices?: ModelChoices;
}

/**
 * Which model a furniture box shows instead of its coloured box (step FV, FV-2.5). Each map absent when empty, the whole
 * member absent when every map is. A value is a library model's key ('m' + 12 hex) or 'box' (show the box, and stop the
 * search). Resolution for a live piece P, the first that applies: pieces[P.id]; families[form(P.family)] (this version's
 * choice); the library model whose `families` hold P's family; kinds[P's effective kind]; the box. A key the library lacks
 * counts as 'box'. `form` is the one family form (build/furniture.py:43-48, apps/web/src/build/settingsEdit.ts). The same
 * function in both languages (src/models/resolve.ts, fv_models.resolve) passes fixtures/fv/choices.cases.json.
 */
export interface ModelChoices {
  /** Piece id (a model piece or an added box) -> model key or 'box'. */
  pieces?: Record<string, string>;
  /** Family form -> model key or 'box'. */
  families?: Record<string, string>;
  /** Effective kind key -> model key or 'box'. */
  kinds?: Record<string, string>;
  /** Piece id -> true: its model is mirrored against the automatic rule of FV-2.4 (x -> -x in the block's frame: left-right, its front kept). */
  flips?: Record<string, true>;
}

/**
 * A colour per kind of structure (step FV, FV-4): walls = wall, sill, parapet, low, builtin; glass = glass, pane; columns =
 * column, post, mullion; lintels = lintel; slabs = slab, deck; railings = railing, balustrade; stairs = step, tread, landing.
 * `single` (a check cue) and `ceiling` (a finish) are not in a group.
 */
export type LookGroup = 'walls' | 'glass' | 'columns' | 'lintels' | 'slabs' | 'railings' | 'stairs';
/** Absent: as the drawing's own colours. '#rrggbb', lower case, never the selection colour '#ff2bd6'; carried as it is. */
export type Looks = Partial<Record<LookGroup, string>>;

/**
 * A room's own finishes (step FV, FV-3.4), found again in a new version by `at` (the room that contains it; entries that
 * match nothing are kept and listed). `floor` a floor key; `at` a point inside the room, drawing frame, to the mm. A finish
 * is a key of the library's materials; a member absent = "as its name says" (the library's name rules).
 */
export interface RoomFinish { floor: FloorKey; at: Vec2; floorFinish?: string; wallFinish?: string; ceilingFinish?: string }
/**
 * A feature wall (FV-3.4): one wall face of a room. `at` the face's middle 3 mm into the room, `n` its inward normal (to
 * 0.001), drawing frame; matched to the face within 5 cm whose normal is within 5 degrees.
 */
export interface FaceFinish { floor: FloorKey; at: Vec2; n: Vec2; finish: string }
/**
 * Finishes per room (FV-3.4). Absent: off, as built. At most 500 rooms and 1,000 faces. Matching (both languages,
 * finish-match.cases.json): a room entry belongs to the room containing `at`.
 */
export interface Finishes { on: true; rooms?: RoomFinish[]; faces?: FaceFinish[] }

/**
 * The light (step FV, FV-3.4, FV-3.6). Absent: as built (today's hemisphere light and sun, exactly). `mode` 'day' or
 * 'night'; `north` the compass bearing of the drawing's up, 0 - 359.99 degrees; `hour` 6 - 18 in quarters (Daylight only);
 * `shadows` the sun-shadows tick.
 */
export interface LightSetting { mode: 'day' | 'night'; north: number; hour: number; shadows?: true }
/**
 * Staff's edit of one light-fitting kind (FV-3.4; keys of BuiltModel.lightKinds): `label` 1 - 40 characters, `colour`
 * '#rrggbb', `z` mm (hanging below the ceiling, or above the floor for a wall light), `model` a library model's key.
 */
export interface LightKindEdit { label?: string; colour?: string; z?: number; model?: string }

/**
 * A saved view (step FV, FV-5): the Camera tool's settings. `id` 'v<n>'; `name` 1 - 60 characters (untrusted text);
 * `mode` the mode it was saved in; `floor` the floor walked or looked at; `floors` which floors showed ('all' or a key); `at`
 * the eye, x and y in the DRAWING frame, z above the view's floor level; `yaw`, `pitch` degrees; `target` the Orbit point
 * (same frame); `lens` mm; `eye` the eye height in Walk (m); `straight` the straight-verticals tick. At most 50, in tour order.
 */
export interface SavedView {
  id: string; name: string; mode: ViewMode; floor: FloorKey; floors: 'all' | FloorKey;
  at: Vec3; yaw: number; pitch: number; target?: Vec3; lens: number; eye?: number; straight?: true;
}
/** What Viewer.getView answers and goToView takes: a saved view without its id and name. */
export type ViewPose = Omit<SavedView, 'id' | 'name'>;
/**
 * ModesApi.goToView's answer (step FV2): 'ok'; 'moved' (a Walk view's spot is no longer free: the nearest free spot within
 * 1 m); 'blocked' (none within 1 m: the saved spot, the caller says so).
 */
export type ViewGo = 'ok' | 'moved' | 'blocked';

/**
 * The scene edits (step FV): the record's members that are not furniture edits (FV-3.4, FV-4, FV-5). Each absent when empty
 * or off; the viewer, the staff app's saver and overrides.json carry the same keys. Not on the furniture's undo stack.
 */
export interface SceneEdits {
  looks?: Looks;
  finishes?: Finishes;
  light?: LightSetting;
  lightKindEdits?: Record<string, LightKindEdit>;
  views?: SavedView[];
}

export interface HeightOverridesFile {
  format: 'walkthrough-overrides/1';
  /** kind key -> whole mm (10 - 5000); only kinds whose height differs from the model's (step BE: added kinds' too). */
  heights: HeightMap;
  /** The deleted boxes (step BX); the key is absent when there are none. Step BE: also re-kinded, named and placed boxes. */
  pieceEdits?: PieceEditMap;
  /** Step BE (BE-3.3 - 3.6), each key absent when empty. */
  kindEdits?: Record<string, KindEdit>;
  addedKinds?: AddedKind[];
  addedBoxes?: AddedBox[];
  lastAdded?: Record<string, number>;
  maxScenes?: Record<string, MaxScene>;
  /** Step FV (FV-2.5, FV-3.4, FV-4, FV-5), each key absent when empty or off. */
  modelChoices?: ModelChoices;
  looks?: Looks;
  finishes?: Finishes;
  light?: LightSetting;
  lightKindEdits?: Record<string, LightKindEdit>;
  views?: SavedView[];
  revision: number;
  updatedAt: string;
}

// =====================================================================================================================
// 5. Viewer public API (packages/viewer/src/index.ts; DESIGN.md 11.2)
// =====================================================================================================================

export type ViewMode = 'orbit' | 'walk' | 'ghost';
export type ReplayPhase = 'off' | 'settings' | 'play' | 'done';
export type BuildStart = 'settings' | 'play' | 'skip';
export type PhotoFrame = 'screen' | '16:9' | '3:2' | '4:3' | '1:1' | '4:5' | '9:16';
export type ReplaySpeed = 'quick' | 'normal' | 'slow';

/** Address options (the prototypes' ?query options; DESIGN.md 11.3). parseAddressOptions keeps only well-formed values. */
export interface AddressOptions {
  /** Any `mode` key (any value, even empty) -> 'skip', and it wins over build=play; else build=0 -> 'skip', build=play -> 'play'. */
  build?: BuildStart;
  speed?: ReplaySpeed;
  /** captions=0 -> false */
  captions?: boolean;
  /** Only walk / ghost are kept. */
  mode?: 'walk' | 'ghost';
  floor?: FloorKey;
  /**
   * Present whenever the address has an `x` key (three.js metres); each value is parseFloat's number, or null when that key
   * is missing or unreadable. Walk starts at (x ?? 0, z ?? 0); Ghost then sets its position to (x ?? current, y ?? current,
   * z ?? current), as viewer_modes.js applyUrl. Without an `x` key, y and z are not read.
   */
  point?: { x: number | null; y: number | null; z: number | null };
  /** Direction (degrees). parseFloat; unreadable values are dropped (the prototype then kept the current direction). */
  yaw?: number; pitch?: number;
  /** 12 - 85 mm (clamped). */
  lens?: number;
  /** 0.8 - 2.2 m (clamped). */
  eye?: number;
  /** cam=1 */
  cam?: boolean;
  frame?: PhotoFrame;
  /** size=4k -> 3840 (anything else ignored). */
  size?: 1920 | 3840;
  /** straight=1 */
  straight?: boolean;
  /** touch=1 */
  touch?: boolean;
  /** nodownload=1: photos and the CSV are not downloaded. */
  nodownload?: boolean;
  /** shot=1: take a photo 300 ms after start-up. */
  shot?: boolean;
  /** picture=1 / picture=0 */
  picture?: boolean;
  /** test=1 (the offline page maps it to ViewerOptions.testHook). */
  test?: boolean;
}

/**
 * The company furniture library as a viewer reads it (step FV, FV-2.2; the API's index.json without the originals, which are
 * never served). `models` the entries, `materials` the finishes, `nameRules` the room-name rules. Every URL is http(s):,
 * data: or blob:. Texts (names, families, notes) are untrusted: DOM text only.
 */
export interface ViewerLibrary { models: LibraryModelView[]; materials: LibraryMaterialView[]; nameRules: NameRule[] }
/** A served model copy: a plain GLB at `url`, with its triangle count (FV-2.3 step 8). */
export interface LibraryCopyView { url: string; triangles: number; bytes?: number }
/**
 * One library model (FV-2.2): `key` 'm' + 12 hex; `kind` a built-in kind key (its triangle budget); `families` the CAD
 * families it stands for (as drawings write them); `origin` 'insertion' (the file's origin is the block's insertion point) or
 * 'centre' (exported in place, centred on import); `size` [w, h, d] mm (w along plan x, d along plan y, h up); `copies` the
 * every-piece copy and the close-up copy (twice the detail); `review` and `notes` as the Library page shows them.
 */
export interface LibraryModelView {
  key: string; name: string; kind: string; families: string[]; origin: 'insertion' | 'centre';
  size: [number, number, number];
  copies: { piece: LibraryCopyView; close?: LibraryCopyView };
  review?: 'new' | 'ok' | 'flagged'; notes?: string[];
}
/**
 * One finish (FV-3.1): a `colour` '#rrggbb', a `roughness` 0 - 1 and optionally a photo `texture` at its real size in metres
 * (JPEG or PNG, at most 1,024 px on its long side).
 */
export interface LibraryMaterialView {
  key: string; name: string; colour: string; roughness: number;
  texture?: { url: string; width: number; height: number };
}
/**
 * A room-name rule (FV-3.1): a row of `words` (matched against a room's name, lower case) -> floor, walls and ceiling
 * finishes (keys of the materials). The last rule, with no words, is the default.
 */
export interface NameRule { words: string[]; floor?: string; walls?: string; ceiling?: string }
/**
 * Where a furniture box's block stood in the drawing (FV-2.4, FV-2.7 getPlacements; versions built through the upload only):
 * `x`, `y` the INSERT's insertion point in the DRAWING frame (metres), `turn` degrees, `flip` 'x' or 'y' for the mirrored
 * sign of the INSERT's scale, `variant` the block variant's mirror against the family's first piece ('mirrorX', 'mirrorY') or
 * 'turned180'. By piece id; pieces without an INSERT are left out.
 */
export interface Placement { x: number; y: number; turn: number; flip?: 'x' | 'y'; variant?: 'mirrorX' | 'mirrorY' | 'turned180' }
/**
 * The finish surfaces of a version (FV-3.3, `finish-surfaces/1`), computed once per model by the API (surfaces.py): per
 * room a floor (its rings `o`, `h`; level + 3 mm), a ceiling at `ceilingZ` (m above the floor level; null: none) and the
 * wall `faces` along structure, each cut into `pieces` [s0, s1, z0, z1] (metres along a -> b, and heights above the floor).
 * Model frame, except the keys `at` (drawing frame, to the mm).
 */
export interface FinishFace { at: Vec2; n: Vec2; a: Vec2; b: Vec2; pieces: [number, number, number, number][] }
export interface FinishRoom {
  id: string; floor: FloorKey; name: string; at: Vec2; o: Ring; h: Ring[]; ceilingZ: number | null; faces: FinishFace[];
}
export interface FinishSurfaces { format: 'finish-surfaces/1'; rooms: FinishRoom[] }

export interface ViewerProject {
  model: BuiltModel;
  /** Raw or resolved presentation; createViewer resolves defaults. */
  presentation: Presentation;
  stages?: ReplayData | null;
  /** Floor key -> URL (http(s): or data:) of the plan picture. */
  pictures?: Partial<Record<FloorKey, string>>;
  /** Saved heights (overrides.json heights). */
  heights?: HeightMap | null;
  /** Saved piece edits (overrides.json pieceEdits): the deleted boxes. Read leniently (odd values and unknown ids ignored). */
  pieceEdits?: PieceEditMap | null;
  /** Step BE: the saved furniture edits beyond pieceEdits (overrides.json), read leniently (an odd entry is ignored). */
  kindEdits?: Record<string, KindEdit> | null;
  addedKinds?: AddedKind[] | null;
  addedBoxes?: AddedBox[] | null;
  lastAdded?: Record<string, number> | null;
  /** Passed through untouched (the next save carries it). */
  maxScenes?: Record<string, MaxScene> | null;
  /** Step FV: the saved record's new members (overrides.json), read leniently like the rest; null = none. */
  modelChoices?: ModelChoices | null;
  looks?: Looks | null;
  finishes?: Finishes | null;
  light?: LightSetting | null;
  lightKindEdits?: Record<string, LightKindEdit> | null;
  views?: SavedView[] | null;
  /** Step FV: the company library (models, finishes, name rules), the block placements of the version's furniture (piece
   *  id -> Placement) and its finish surfaces. Absent: boxes only, no finishes (every version of before). */
  library?: ViewerLibrary | null;
  placements?: Record<string, Placement> | null;
  surfaces?: FinishSurfaces | null;
  /** 12 hex model-data stamp. */
  stamp: string;
  /** For storage keys and messages. */
  ids?: { projectId: string; version: number };
}

export type FurnitureHeightsMode = 'local' | 'host';

export interface ViewerOptions {
  address?: AddressOptions;
  /** Overrides address.build. Default: 'settings' when stages exist (prototype behaviour), else 'skip'. */
  build?: BuildStart;
  /**
   * 'local' (default): typed heights kept in localStorage under `<storageKeyPrefix><photoName>:<stamp>`, as the differences
   * from the starting heights (DESIGN.md 11.2). 'host': heightschange events only (only the doorways tick is stored).
   */
  furnitureHeights?: FurnitureHeightsMode;
  /** Default 'walkthrough-furniture-heights:'. */
  storageKeyPrefix?: string;
  /** Expose window.__viewer / __host / __build / __walkthrough (section 12). Default false. */
  testHook?: boolean;
  /** Default 2. */
  pixelRatioCap?: number;
  /** Default: an <a download> click inside the root. */
  download?: (blob: Blob, fileName: string) => void;
  /**
   * The staff app's version page only (docs/boxes/DESIGN.md 2.1): furniture boxes can be selected, deleted and restored.
   * Default false: no control appears; saved deletions (project.pieceEdits) are applied all the same. Step FV (FV-8): this is
   * the staff switch for EVERY edit, the model, finish, look, light and view edits too (no second flag); a client's offline
   * file shows what was saved and changes nothing.
   */
  editBoxes?: boolean;
  /**
   * Tests only, read only when testHook is true: createViewer throws Error('[viewer] testFailAt <step>') at the start of that
   * init step (DESIGN.md 11.4), after the earlier steps ran, so the leak spec can prove the failure cleanup.
   */
  testFailAt?: 'context' | 'build' | 'panel' | 'modes' | 'furniture' | 'replay' | 'labels' | 'start';
}

export interface PhotoResult { name: string; width: number; height: number }

export interface ViewerEvents {
  /** Emitted by viewer.ts from bus 'mode', only when the mode or the floor differs from the last one emitted. */
  modechange: { mode: ViewMode; floor: FloorKey };
  /**
   * A furniture height was typed or reset in the legend. Emitted by viewer.ts from bus 'furniture' for sources 'typed' and
   * 'reset' only (never 'api' = setHeights, never 'tick' = the doorways tick). heights = kinds differing from the model.
   */
  heightschange: { heights: HeightMap; source: 'typed' | 'reset' };
  /**
   * A furniture box was deleted or restored in the viewer (editBoxes). Emitted by viewer.ts from bus 'pieces' for sources
   * 'removed' and 'restored' only (never 'api' = setPieceEdits). pieceEdits = the whole map each time.
   * Step BE (BE-6, BE-9.1): also source 'edited' (any other edit made in the viewer, an undo of one, and
   * setFurnitureEdits with { undoable: true }); `edits` = every furniture edit, always sent by BE code (an old event
   * without it: read pieceEdits). Never for setFurnitureEdits without undoable (source 'api' on the bus).
   */
  boxeschange: { pieceEdits: PieceEditMap; edits?: FurnitureEdits; source: 'removed' | 'restored' | 'edited' };
  replayphase: { phase: ReplayPhase };
  photo: PhotoResult;
  error: { message: string };
  /** Step FV (FV-3.4, FV-4, FV-5): a scene edit was made in the viewer (looks, finishes, light, views); `edits` = all of them. */
  scenechange: { edits: SceneEdits };
  /** Step FV (FV-3.5): staff picked a room (or one of its wall faces) in Orbit; `at` and the face in the drawing frame. */
  roompick: { floor: FloorKey; at: Vec2; face?: { at: Vec2; n: Vec2 } };
  /** Step FV (FV-5): presentation mode went on or off. */
  presentchange: { on: boolean };
}

export interface Viewer {
  /** Resolves after the plan pictures are read (or failed) and the first frame is drawn. */
  readonly ready: Promise<void>;
  readonly mode: ViewMode;
  readonly disposed: boolean;
  setMode(mode: ViewMode): void;
  goToFloor(key: FloorKey): void;
  /** The floor buttons in Orbit / Ghost: which floors show. */
  showFloors(which: 'all' | FloorKey): void;
  setToggle(name: ToggleName, on: boolean): void;
  getToggles(): Record<ToggleName, boolean>;
  openCamera(open: boolean): void;
  takePhoto(): Promise<PhotoResult | null>;
  /** null when the project has no replay data. */
  readonly replay: { readonly phase: ReplayPhase; generate(): void; skip(): void; openSettings(): void } | null;
  /** null when the model has no furniture. */
  readonly furniture: FurnitureApi | null;
  /** Kinds whose height differs from the model's. */
  getHeights(): HeightMap;
  /** Apply heights from outside (kinds not in the map go back to the model's); unknown kinds and bad values are ignored; no heightschange event. */
  setHeights(heights: HeightMap): void;
  /** The deleted boxes: piece id -> {removed: true}, closed, in the furniture list's order. */
  getPieceEdits(): PieceEditMap;
  /** Apply piece edits from outside (the map replaces the deleted set); unknown ids are ignored, the map is closed; no boxeschange event. */
  setPieceEdits(e: PieceEditMap): void;
  /**
   * Step BE (BE-6): every furniture edit, canonical (each key absent when empty; {} without furniture). Optional in this
   * contract only so that the scaffold's typecheck holds before the viewer has it (docs/contract-issues/BE0.md); the viewer
   * of step BE always has it.
   */
  getFurnitureEdits?(): FurnitureEdits;
  /**
   * Step BE (BE-6, BE-9.1). Plain: edits from the host (the record replaces the viewer's edits; odd entries ignored; no
   * event; the undo stack is cleared only when the edits really change). { undoable: true }: one undo entry and a
   * boxeschange 'edited' (the 3ds Max file's Apply and its Undo, the carried-edits note's "Apply my edit to it").
   * BX's getPieceEdits / setPieceEdits stay and touch pieceEdits only. Optional as getFurnitureEdits.
   */
  setFurnitureEdits?(e: FurnitureEdits, o?: { undoable?: true }): void;
  // ---- Step FV (FV-8). Optional in this contract only, as getFurnitureEdits above (docs/contract-issues/FV0.md); the
  // viewer of step FV has every one.
  /** The scene edits (looks, finishes, light, light-kind edits, views), canonical (each key absent when empty); {} without them. */
  getSceneEdits?(): SceneEdits;
  /** Scene edits from the host (replaces the viewer's; odd entries ignored; no scenechange event). */
  setSceneEdits?(e: SceneEdits): void;
  /** The view on screen as a saved view's settings (any mode); null when the viewer has no scene module or is disposed. */
  getView?(): ViewPose | null;
  /** Goes to a view (a cut, no glide); false when refused (the build replay plays, a bad view). */
  goToView?(v: ViewPose): boolean;
  /** Presentation mode on or off: panel, hints and card hidden, full screen asked for (FV-5). */
  present?(on: boolean): void;
  readonly presenting?: boolean;
  /** The company library changed while the page is open (FV-2.6): swaps what changed; null = no library. */
  setLibrary?(lib: ViewerLibrary | null): void;
  on<E extends keyof ViewerEvents>(event: E, fn: (payload: ViewerEvents[E]) => void): () => void;
  /** Leaves nothing behind: DOM, listeners, timers, GPU memory, the WebGL context, window hooks. Idempotent. */
  dispose(): void;
}

export interface ModelIssue { path: string; message: string }
export interface ModelErrorLike extends Error { readonly issues: ModelIssue[] }

/**
 * Throws ModelError before touching the DOM when the project does not parse, and Error when the container is not in the
 * document. Either returns a handle or throws with nothing left behind: a failure in any later init step runs the viewer's
 * own disposer (root removed, context lost, listeners and timers off, stylesheet and window hooks removed, live counter
 * unchanged) before it rethrows. DESIGN.md 11.2, 11.4.
 */
export type CreateViewer = (container: HTMLElement, project: ViewerProject, options?: ViewerOptions) => Viewer;
export type ParseAddressOptions = (search: string | URLSearchParams) => AddressOptions;
/**
 * Hand-written (no validator library at run time). Throws ModelError (issues with JSON Pointer paths) when the JSON is not
 * BuiltModel v1 or breaks a cross-reference rule outside the furniture; the four furniture rules only console.warn
 * (DESIGN.md 5.6) and the furniture code then behaves as furniture_boxes.js did.
 */
export type ParseBuiltModel = (json: unknown) => BuiltModel;
export type ParseReplayData = (json: unknown, model: BuiltModel) => ReplayData;
export type ParsePresentation = (json: unknown) => Presentation;
export type ResolvePresentationFn = (p: Presentation, model: BuiltModel) => ResolvedPresentation;

// =====================================================================================================================
// 6. Context and core (packages/viewer/src/core; owner: builder A unless said)
// =====================================================================================================================

/** Everything a viewer registers goes through it; dispose() undoes in reverse order. Implemented by the scaffold. */
export interface Disposer {
  /** target.addEventListener now, removeEventListener on dispose. */
  listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  listen<K extends keyof DocumentEventMap>(target: Document, type: K, fn: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  listen(target: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions | boolean): void;
  timeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  /** Disposes geometry / material / texture (and three's dispose()-able objects) at the end. */
  track<T extends { dispose(): void }>(thing: T): T;
  /** Any other undo step. */
  add(undo: () => void): void;
  /** URL.revokeObjectURL on dispose. */
  objectUrl(url: string): string;
  readonly disposed: boolean;
  dispose(): void;
}

export interface EventBus<E> {
  on<K extends keyof E>(type: K, fn: (payload: E[K]) => void): () => void;
  emit<K extends keyof E>(type: K, payload: E[K]): void;
  clear(): void;
}

export interface FloorSettings { level: number; height: number }
export type SettingsMap = Record<FloorKey, FloorSettings>;

/** Internal events between modules (ctx.bus). */
export interface InternalEvents {
  mode: { mode: ViewMode; floor: FloorKey };
  floorMode: { floorMode: 'all' | FloorKey };
  toggles: { toggles: Record<ToggleName, boolean> };
  settings: { settings: SettingsMap };
  replayPhase: { phase: ReplayPhase };
  /** Every furniture change; viewer.ts turns only 'typed' and 'reset' into the public heightschange. */
  furniture: { heights: HeightMap; source: 'typed' | 'reset' | 'api' | 'tick' };
  /**
   * Every change of the deleted boxes; viewer.ts turns only 'removed' and 'restored' into the public boxeschange. Step BE:
   * every furniture edit ('edited': an edit in the viewer or setFurnitureEdits with undoable; 'api': plain from the host),
   * `edits` always sent by BE code; viewer.ts passes 'edited' on as well.
   */
  pieces: { pieceEdits: PieceEditMap; edits?: FurnitureEdits; source: 'removed' | 'restored' | 'api' | 'edited' };
  resize: { width: number; height: number };
}

/** Order of the per-frame hooks: replay -> modes -> sync -> (render) -> overlay. */
export type TickPhase = 'replay' | 'modes' | 'sync' | 'overlay';
/**
 * Only viewer.ts calls add(), at the end of init (DESIGN.md 11.4 step 8d): replay.tick, modes.tick, pictures.sync,
 * labels.place (step FV1: models.tick, in 'sync'). Modules never register their own frame hooks (nothing may run twice a
 * frame).
 */
export interface LoopApi {
  add(phase: TickPhase, fn: (now: number) => void): () => void;
  start(): void;
  stop(): void;
  /** One frame now, synchronously (tests). */
  frame(now?: number): void;
  readonly running: boolean;
}

export interface RiseItem {
  mesh: Mesh;
  edges: LineSegments | null;
  /** fit === 'scale': the replay's wall-height setting scales it about the floor level. */
  scales: boolean;
  fit: FitMode;
}

/** One per model floor, in model order. Shared by every module (the very arrays Walk, the furniture and the replay use). */
export interface FloorRecord {
  key: FloorKey;
  name: string;
  /** The level Walk uses now (Build settings may change it). */
  level: number;
  /** The model's level (never changes): where the floor's geometry and boxes were built. */
  modelLevel: number;
  wallHeight: number;
  stack: string;
  group: Group;
  colliders: Mesh[];
  /** The floor plates (slabs) only, for every reader of before the rooms milestone. */
  walkables: Mesh[];
  /**
   * v2 (rooms/DESIGN.md R-9.2): what the foot-based walker stands on: the meshes of the slab, tread and landing parts.
   * Treads and landings are never colliders. Empty for a model without stairways (the old walker reads `walkables`).
   */
  surfaces: Mesh[];
  /** Shown at the end of the replay (floor plates, stairs, furniture boxes). */
  late: Object3D[];
  rise: RiseItem[];
  /** Lazily set by modes (startPoint). */
  box?: Box3;
}

export interface BuiltScene {
  floors: FloorRecord[];
  /** Objects each tick switches (rooms and picture are handled by labels / pictures). */
  toggleObjects: { plates: Object3D[]; glass: Object3D[]; single: Object3D[] };
  /** Slabs with plinth: true. */
  plinths: Mesh[];
  groundPlane: Mesh | null;
  /** Meshes with fit 'top' / 'clip', per floor (core/heights refits their vertices). */
  fitted: Record<FloorKey, Mesh[]>;
}
/** Pure three.js (no DOM, no renderer): Node-testable. */
export type BuildScene = (model: BuiltModel, presentation: ResolvedPresentation) => BuiltScene;

export interface VisibilityApi {
  readonly floorMode: 'all' | FloorKey;
  setFloorMode(mode: 'all' | FloorKey): void;
  /** group.visible from floorMode (modes call it when leaving Walk: the prototypes' restoreVisibility). */
  applyFloor(): void;
  readonly toggles: Readonly<Record<ToggleName, boolean>>;
  setToggle(name: ToggleName, on: boolean): void;
  /** Re-apply the ticks to their objects (after the replay showed every 'late' object). */
  applyToggles(): void;
  /** Whether the project has anything this tick switches (a tick without anything is not shown). */
  has(name: ToggleName): boolean;
}

export interface HeightsApi {
  /** From the replay's settings: Walk levels, plinths, 'top' / 'clip' refits, picture sheets' y; emits bus 'settings'. */
  apply(settings: SettingsMap): void;
  readonly settings: Readonly<SettingsMap>;
}

export interface RoomLabel { el: HTMLDivElement; floor: FloorKey; area: number; p: Vector3; w?: number; h?: number; dy?: number }
export interface LabelsApi {
  readonly labels: RoomLabel[];
  /** Per frame (overlay phase): position, declutter, show / hide. */
  place(): void;
}
export interface LabelBox { l: number; r: number; t: number; b: number }
/** Pure: the declutter rule (rows 0, +1, -1, +2, -2 of h + 2 px); returns dy per label or null (hidden). */
export type LayoutLabels = (items: { x: number; y: number; w: number; h: number }[]) => (number | null)[];

export interface PicturesApi {
  readonly sheets: Mesh[];
  /** Resolves true per floor when its picture was read. */
  readonly ready: Promise<boolean[]>;
  /** Floor key -> the URL it was given. */
  readonly src: Partial<Record<FloorKey, string>>;
  /** sheet.visible = picture tick && its floor group visible (sync phase, every frame). */
  sync(): void;
}

export interface ReadoutsApi {
  /** Looking straight up from h0 above the level: height above the level of the first visible collider, or null. */
  upHit(floor: FloorKey, x: number, y: number, h0?: number): number | null;
  /** Looking straight down from h0 above the level: height above the level of the first thing below, or null. */
  downHit(floor: FloorKey, x: number, y: number, h0?: number): number | null;
  /** A level ray at height h above the level along plan (dx, dy): { d, name } of the first visible collider, or null. */
  rayHit(floor: FloorKey, x: number, y: number, h: number, dx: number, dy: number, far?: number): { d: number; name: string } | null;
  /** World-space ray (the house page's cast): from p along d up to far, visible colliders of the floor. */
  cast(floor: FloorKey, p: Vec3, d: Vec3, far: number): { d: number; name: string } | null;
  /**
   * v2 (rooms/DESIGN.md R-9.8): the height above the floor's level of the highest surface (slab, tread or landing of the
   * floor's stack) under plan (x, y), looking down from h0 (default 3.0) above the level, or null. downHit keeps reading
   * colliders.
   */
  groundAt(floor: FloorKey, x: number, y: number, h0?: number): number | null;
}

export interface ResolvedOptions {
  address: AddressOptions;
  build: BuildStart;
  furnitureHeights: FurnitureHeightsMode;
  /** `<storageKeyPrefix><photoName>:<stamp>`. */
  storageKey: string;
  testHook: boolean;
  pixelRatioCap: number;
  download: (blob: Blob, fileName: string) => void;
  noDownload: boolean;
  /** options.editBoxes === true; optional, read as `=== true` (a missing key is false). */
  editBoxes?: boolean;
  /** options.testFailAt when testHook is true, else null. */
  testFailAt: NonNullable<ViewerOptions['testFailAt']> | null;
}

export interface ViewerContext {
  readonly id: string;
  readonly container: HTMLElement;
  readonly ui: RootApi;
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly model: BuiltModel;
  readonly presentation: ResolvedPresentation;
  readonly stages: ReplayData | null;
  readonly project: ViewerProject;
  readonly options: ResolvedOptions;
  readonly floors: FloorRecord[];
  readonly floorByKey: ReadonlyMap<FloorKey, FloorRecord>;
  readonly built: BuiltScene;
  readonly disposer: Disposer;
  readonly events: EventBus<ViewerEvents>;
  readonly bus: EventBus<InternalEvents>;
  readonly loop: LoopApi;
  readonly visibility: VisibilityApi;
  readonly heights: HeightsApi;
  readonly readouts: ReadoutsApi;
  /** Root size in CSS px (canvas size). */
  size(): { width: number; height: number };
  /** Root-relative rectangle of an element (all screen maths is root-relative). */
  rectOf(el: Element): { left: number; top: number; right: number; bottom: number; width: number; height: number };
  /** Shows the error box and emits 'error' (never page-wide listeners). */
  reportError(err: unknown): void;
  // Set during createViewer, in init order (DESIGN.md 11.4). A module reads the fields set after its own install step only
  // inside handlers and tick functions, never while it installs (they are not there yet).
  panel: PanelApi;
  pictures: PicturesApi | null;
  modes: ModesApi;
  furniture: FurnitureApi | null;
  replay: ReplayApi | null;
  labels: LabelsApi;
  /**
   * Step FV (FV-8): the two new modules, set by viewer.ts after the furniture and before the replay. Optional in this
   * contract (a context built by a test need not have them). `scenery` is the scene module (FV-8 calls it `scene`, which is
   * already three's Scene above).
   */
  models?: ModelsApi | null;
  scenery?: SceneApi | null;
}

/** core/context.ts: renderer, scene, lights, camera, controls, root, resize; floors come from BuildScene. */
export type CreateContext = (container: HTMLElement, project: ViewerProject, options: ViewerOptions | undefined) => ViewerContext;
export type CreateVisibility = (ctx: ViewerContext) => VisibilityApi;
export type CreateHeights = (ctx: ViewerContext) => HeightsApi;
export type CreateLabels = (ctx: ViewerContext) => LabelsApi;
export type CreatePictures = (ctx: ViewerContext) => PicturesApi | null;
export type CreateReadouts = (ctx: ViewerContext) => ReadoutsApi;
export type CreateLoop = (ctx: Pick<ViewerContext, 'renderer' | 'scene' | 'camera' | 'disposer' | 'reportError'>) => LoopApi;
export type CreateDisposer = () => Disposer;
export type CreateEventBus = <E>() => EventBus<E>;
/** Per-mesh three-mesh-bvh: geometry.boundsTree = new MeshBVH(geometry); mesh.raycast = acceleratedRaycast. No prototype patching. */
export type WithBvh = (mesh: Mesh) => Mesh;
export type InstallTestHook = (ctx: ViewerContext, viewer: Viewer) => void;

// =====================================================================================================================
// 7. UI (packages/viewer/src/ui; owner: builder C). Plain DOM inside the container; CSS scoped under `.wtv`.
// =====================================================================================================================

export interface RootApi {
  /** <div class="wtv" data-wt="root" data-model-stamp="..."> inside the container; removed on dispose. */
  readonly root: HTMLDivElement;
  /** Bottom hint line ([data-wt=hint]). */
  readonly hint: HTMLDivElement;
  /** Error box ([data-wt=error]). */
  readonly errorBox: HTMLDivElement;
  /**
   * Appends CSS text to the viewer's one constructed CSSStyleSheet (document.adoptedStyleSheets, removed on dispose; a <style>
   * inside the root where constructed sheets are missing). Each module adds its chunk once. DESIGN.md 11.6.
   */
  addStyle(css: string): void;
  /** Root flags for CSS: fp, camopen, crowded, touchui, replay; step FV: present (data-<flag> attributes). */
  setFlag(flag: 'fp' | 'camopen' | 'crowded' | 'touchui' | 'replay' | 'present', on: boolean): void;
}
export type CreateRoot = (container: HTMLElement, accent: string, stamp: string, disposer: Disposer) => RootApi;

/**
 * Panel slots, in order; 'floors' only with more than one floor; 'modes' follows 'floors', or 'shows' when there is none.
 * Step FV: 'views' (saved views and Present) and 'lights' (the light fittings' legend) come last; step FV2 gives them their
 * place in ui/panel.ts.
 */
export type PanelSlot = 'title' | 'intro' | 'floors' | 'modes' | 'shows' | 'legend' | 'build' | 'furniture' | 'views' | 'lights';
export interface PanelApi {
  /** [data-wt=panel] */
  readonly el: HTMLDivElement;
  slot(name: PanelSlot): HTMLDivElement;
  /** Floor buttons follow the walked floor in Walk, else the floor mode. */
  markFloors(state: { mode: ViewMode; floor: FloorKey }): void;
}
export type CreatePanel = (ctx: ViewerContext) => PanelApi;

/** ui/dom.ts (scaffold): elements with text only; never innerHTML with data. */
export type El = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: { cls?: string; wt?: string; attrs?: Record<string, string>; text?: string; title?: string; style?: Partial<CSSStyleDeclaration> },
  children?: (Node | string | null | undefined)[],
) => HTMLElementTagNameMap[K];

// =====================================================================================================================
// 8. Modes (port of viewer-modes/viewer_modes.js; packages/viewer/src/modes; owner: builder B)
// =====================================================================================================================

/** The live state object (exposed as window.__viewer.state with testHook). Field names as the prototype's `s`. */
export interface ModesState {
  mode: ViewMode;
  floor: FloorRecord;
  pos: Vector3;
  /**
   * v2 (rooms/DESIGN.md R-9.2): the height of the walker's feet above the datum (m); the eye is foot + eye. On a model
   * without stairways it is always the current floor's level (the old walker never reads it).
   */
  foot: number;
  yaw: number;
  pitch: number;
  eye: number;
  lens: number;
  orbitLens: number;
  straight: boolean;
  ghostSpeed: number;
  keys: Set<string>;
  saved: { pos: Vector3; target: Vector3 } | null;
  drag: { id: number; x: number; y: number; x0: number; y0: number; touch: boolean } | null;
  dragMoved: boolean;
  frame: PhotoFrame;
  size: 1920 | 3840;
  grid: boolean;
  camOpen: boolean;
  last: number;
  touch: boolean;
  stick: { id: number | null; x: number; y: number };
  vert: number;
  locked: boolean;
  noDownload?: boolean;
  camWanted?: boolean;
}

/**
 * Read-outs for tests (window.__viewer.probe), exactly the prototype's, plus foot and ground (v2).
 * With climbing on (a model with stairways; rooms/DESIGN.md R-9.8): a probe call starts from where the test put the
 * walker. When state.pos.x / z differ from where the walker last put them, onFloor, clearance, open, crosses and walk first
 * put the foot back on the current floor's level (a teleport). Probe calls never ease the eye. `onFloor` means ground
 * within the step window; `walk` returns the horizontal distance walked (the same as before on flat floors). Models without
 * stairways are not touched.
 */
export interface ModesProbe {
  open(deg?: number): number;
  clearance(): number;
  onFloor(): boolean;
  crosses(x0: number, z0: number, x1: number, z1: number): boolean;
  walk(deg: number, metres: number): number;
  /** v2: the height of the walker's feet above the datum (m). */
  foot(): number;
  /** v2: the height above the datum of the surface under the walker (within the step window), or null. */
  ground(): number | null;
  visible(): FloorKey[];
  camera(): { x: number; y: number; z: number; fov: number; rx: number; offsetY: number | null; dir: Vec3 };
}

export interface ModesApi {
  readonly mode: ViewMode;
  readonly state: ModesState;
  readonly probe: ModesProbe;
  setMode(mode: ViewMode, opt?: { floor?: FloorRecord; point?: { x: number; z: number } }): void;
  goToFloor(key: FloorKey): void;
  changeFloor(step: 1 | -1): void;
  takePhoto(): Promise<PhotoResult | null>;
  openCam(open: boolean): void;
  /** The build replay is on: no keys, clicks or wheel; Orbit only (the prototype's lock). */
  lock(on: boolean): void;
  /**
   * Start-up address options (mode, floor, point, yaw, pitch, lens, eye, cam, frame, size, straight, touch, nodownload, shot),
   * exactly as viewer_modes.js applyUrl. Called once, after replay.start (DESIGN.md 11.4 step 8c): while the replay's settings
   * screen is up modes are locked, so cam=1 only sets camWanted and the panel opens at lock(false).
   */
  applyAddress(a: AddressOptions): void;
  /** Called by the loop in the 'modes' phase (registered by viewer.ts only). */
  tick(now: number): void;
  /** Step FV (FV-5): the view on screen as a saved view's settings (the scene module's Views). */
  view?(): ViewPose;
  /** Step FV (FV-5): a cut to a view; null when refused (the replay plays, an odd view, a floor this version lacks). */
  goToView?(v: ViewPose): ViewGo | null;
}
export type InstallModes = (ctx: ViewerContext) => ModesApi;

/** Pure helpers (modes/camera.ts), Node-testable. */
export type LensFov = (mm: number) => number;
export type ViewFov = (mm: number, aspect: number) => number;
export interface FrameRectInput {
  frame: PhotoFrame; camOpen: boolean; mode: ViewMode; touch: boolean; narrow: boolean;
  canvas: { width: number; height: number };
  camPanel: { left: number; bottom: number } | null;
  sidePanel: { right: number; width: number } | null;
}
export type FrameRect = (i: FrameRectInput) => { x: number; y: number; w: number; h: number };
export type OutSize = (r: { w: number; h: number }, long: 1920 | 3840) => { w: number; h: number };
export type PhotoName = (photoName: string, mode: ViewMode, where: string, lensMm: number, now: Date) => string;

// =====================================================================================================================
// 9. Furniture (port of furniture/furniture_boxes.js; packages/viewer/src/furniture; owner: builder C)
// =====================================================================================================================

export interface FurniturePieceView extends FurniturePiece {
  z0: number; z1: number;
  visible: boolean;
  blocks: boolean;
  /** Stops Walk now (in its floor's colliders). */
  blocking: boolean;
  /** Present only on a deleted box (its visible and blocking are then false). */
  removed?: true;
  /** Step BE (BE-6): staff's name; present only when set. The piece's own fields are the derived view's (BE-3.7). */
  name?: string;
  /** Step BE: present only on a box that is not in the drawing (added by hand in the app, or in 3ds Max). */
  added?: 'app' | 'max';
  /** Step BE: present only on a box with a place edit of its own. */
  placed?: true;
  /** Step BE: present only on a box that moved with its support: that support's id (BE-3.7 rule 2a). */
  follows?: string;
}
export interface FurnitureKindView {
  /** count: the kind's live pieces (the deleted boxes are not counted). */
  key: string; label: string; colour: string; height: number; defaultHeight: number; count: number; visible: boolean; blocks: boolean;
  /** Step BE: present only on a kind the model does not have (an addedKinds row). */
  added?: true;
}

/**
 * Step BE: FurnitureApi.setPlace's change (BE-2.6). A PiecePlace (drawing frame): every box given takes that place (the
 * card's turn, sides and typed direction, one box). { dx, dy }: every box given moves by that much in the plan, metres,
 * keeping its turn, size and floor (move mode's drag, one or several boxes; what stands on them follows).
 */
export type PlaceChange = PiecePlace | { dx: number; dy: number };
/**
 * Step BE: FurnitureApi.addBox's box (BE-2.5), drawing frame. `kind` defaults to the last kind used, else 'other'; `rot`
 * to 0; `w` and `d` to 0.6 m; normalised as a PiecePlace (w >= d, the turn folded). The id is minted by the viewer.
 */
export interface NewBox { floor: FloorKey; x: number; y: number; kind?: string; rot?: number; w?: number; d?: number; name?: string }
/** Step BE: one dashed outline FurnitureApi.preview draws (BE-9.2), drawing frame, as a box's place. */
export interface BoxOutline { floor: FloorKey; x: number; y: number; rot: number; w: number; d: number }
/** window.__host.furniture and Viewer.furniture; the prototype's API. */
export interface FurnitureApi {
  pieces(): FurniturePieceView[];
  kinds(): FurnitureKindView[];
  setHeight(key: string, mm: number | string): boolean;
  setVisible(key: string, on: boolean): boolean;
  setBlocks(key: string, on: boolean): boolean;
  setKeepDoorways(on: boolean): boolean;
  keepDoorways(): boolean;
  reset(): void;
  /** The family list without a byte-order mark. */
  csv(): string;
  /** Downloads it (BOM + csv()) unless nodownload; returns csv(). */
  saveCsv(): string;
  meshOf(id: string): Mesh | null;
  /** Re-sync colliders and visibility from the ticks (after the replay). */
  apply(): void;
  /** Kinds whose height differs from the model's. */
  heights(): HeightMap;
  /** Apply heights from outside (bus 'furniture' source 'api'): the map replaces the typed set; missing kinds go back to the model's. */
  setHeights(h: HeightMap): void;
  /** The deleted boxes: piece id -> {removed: true}, closed, in the furniture list's order. */
  pieceEdits(): PieceEditMap;
  /** Apply piece edits from outside (bus 'pieces' source 'api'): the map replaces the deleted set; unknown ids ignored; closed. */
  setPieceEdits(e: PieceEditMap): void;
  /** Deletes the box and every piece standing on it; the ids removed (the cascade included), [] when unknown or already removed. */
  removePiece(id: string): string[];
  /** Restores the box's group (its support when that is deleted, and every deleted piece on it); the ids restored. */
  restorePiece(id: string): string[];
  restoreAll(): void;
  // ---- Step BE (docs/boxes/BE-DESIGN.md BE-6, BE-9). Optional in this contract only so that the scaffold's typecheck holds
  // before the viewer has them (docs/contract-issues/BE0.md); the viewer of step BE has every one. The edits work in Orbit
  // with editBoxes; each write that changes something is one undo step and one bus 'pieces' 'edited'.
  /** Every furniture edit, canonical (each key absent when empty). */
  edits?(): FurnitureEdits;
  /** As Viewer.setFurnitureEdits (plain: bus 'pieces' 'api'; { undoable: true }: one undo step and 'edited'). */
  setEdits?(e: FurnitureEdits, o?: { undoable?: true }): void;
  /** Selects these boxes (live ones only, unknown ids ignored), in the order given; [] clears. The ids now selected. */
  select?(ids: readonly string[]): string[];
  /** The selected boxes, in the order picked. */
  selected?(): string[];
  /**
   * Moves the boxes to the kind `key`: a model kind, an added kind, or a built-in kind the model does not use (it becomes
   * an addedKinds row first). One undo step. The ids whose kind changed ([] when the key is unknown).
   */
  setKind?(ids: readonly string[], key: string): string[];
  /**
   * A new kind 'custom-<n>' with this label (1 - 40 characters) and colour ('#rrggbb', not '#ff2bd6'), its height, base and
   * flags copied from the kind `like` (default: the first selected box's kind, else 'other' from the built-in table). Its
   * key, or null when refused.
   */
  addKind?(label: string, colour: string, like?: string): string | null;
  /** Renames ('' gives back the model's label) or recolours a model kind or an added kind; false when refused. */
  editKind?(key: string, e: { label?: string; colour?: string }): boolean;
  /** Names a box (0 - 60 characters after trimming; '' takes the name away); false when refused. */
  setName?(id: string, name: string): boolean;
  /** A new place for the boxes (PlaceChange); null: back to the drawing. One undo step. The ids whose place changed. */
  setPlace?(ids: readonly string[], place: PlaceChange | null): string[];
  /** Adds a box (one undo step); it is selected. Its id ('<floor>-<kind>-<n>', n above 900), or null when refused. */
  addBox?(box: NewBox): string | null;
  /** Move mode (BE-2.6) on or off; without an argument it switches. Whether it is on now. */
  moveMode?(on?: boolean): boolean;
  /** Dashed magenta outlines at these places (the From 3ds Max panel's 3ds Max places); null clears them. */
  preview?(places: readonly BoxOutline[] | null): void;
  // ---- Step FV (FV-2.6). Optional in this contract only, as the members above; the viewer of step FV has it.
  /** The triangle budget line: the structure, the shown boxes and the resolved model copies (FV-2.1 item 6). */
  budget?(): FurnitureBudget;
  /**
   * Step FV1 (FV-2.1 item 4, FV-2.5): the model choice of these boxes, of a family (any spelling: kept in its form) or of
   * a kind: a library model's key, 'box', or null (no choice: the next level decides). One undo step; false when refused
   * (no such box, family or kind, or a value that is no key) or when nothing changed.
   */
  chooseModel?(target: { pieces: readonly string[] } | { family: string } | { kind: string }, value: string | null): boolean;
  /** Step FV1 (FV-2.1 item 5): these boxes' models mirrored against the automatic rule (on) or not. One undo step; the ids changed. */
  flipModels?(ids: readonly string[], on: boolean): string[];
  /**
   * Step FV1 (FV-2.9, docs/contract-issues/FV1.md): the library models the live boxes resolve to, each once (the show ticks
   * aside), and the bytes of their copies: the Downloads line's size of the offline file, which leaves the close-up copies
   * out above 40 MiB of copies. Zeros without models.
   */
  modelFiles?(): ModelFiles;
}
export type InstallFurniture = (ctx: ViewerContext) => FurnitureApi | null;

/**
 * Step FV: FurnitureApi.budget's answer: triangles of the structure (`structure`), of the shown boxes and the resolved model
 * copies (`furniture`), the budget (`limit`, 2,000,000: amber from 1,500,000, red above) and the heaviest model on screen.
 */
export interface FurnitureBudget {
  structure: number; furniture: number; limit: number; heaviest: { name: string; triangles: number } | null;
}

/**
 * Step FV1: FurnitureApi.modelFiles' answer: how many library models the live boxes show (each once), and the bytes of their
 * every-piece copies (`bytes`) and close-up copies (`closeBytes`), as the library counts them.
 */
export interface ModelFiles { models: number; bytes: number; closeBytes: number }

// =====================================================================================================================
// 9b. The two modules of step FV (docs/fv/FV-DESIGN.md FV-2.6, FV-3.5; packages/viewer/src/models and src/scene)
//     Their seams only: the scaffold FV0 installs stubs that answer null, so ctx.models and ctx.scenery are null until
//     steps FV1 (models) and FV2 (scene) write them. A module reads the fields set after its own install step only inside
//     handlers and tick functions, as everywhere (section 6).
// =====================================================================================================================

/** The model layer (FV-2.6): real furniture models in place of the boxes. Owner: FV1. */
export interface ModelsApi {
  /** The library changed while the page is open: swaps what changed. null = no library. */
  setLibrary(lib: ViewerLibrary | null): void;
  /** Triangles of the model copies on screen now and the heaviest model by name (the budget line's part). */
  shown(): { triangles: number; heaviest: { name: string; triangles: number } | null };
  // ---- Step FV1 (docs/contract-issues/FV1.md). Optional in this contract only, as the members of section 9.
  /** The frame hook (viewer.ts adds it to the loop's 'sync' phase): the close-up copies near the eye in Walk and Ghost. */
  tick?(now: number): void;
  /** The furniture legend's "Models" tick (FV-2.1 item 3; not saved): off shows the boxes instead. */
  setVisible?(on: boolean): void;
  readonly visible?: boolean;
  /** What the card's Model row says of a box (null: no such live box). */
  infoOf?(id: string): ModelInfo | null;
  /** The card's list of models: the library's usable models (each key once, with a copy), in the library's order. */
  library?(): readonly LibraryModelView[];
  /**
   * "Mirror like this one" (FV-2.1 item 5): the live boxes of this box's family (in its form) drawn the same way (the same
   * block variant in the version's placements; the boxes without a placement count as one way), this one included, in the
   * furniture list's order; [] for no such live box or a box without a family.
   */
  drawnLike?(id: string): string[];
  /** FurnitureApi.modelFiles' answer (FV-2.9). */
  files?(): ModelFiles;
}
/**
 * Step FV1: a box's model as the card says it. `key` the resolved model ('box' when none); `name` the library model's name
 * (null for a box or a key the library lacks); `from` the level that chose it (FV-2.5: its own choice, this version's family
 * choice, the library's family, the kind's choice, or none); `by` 'insert' (the drawing's block placement) or 'box'
 * ("placed by its box"), null without a model; `state` 'box', 'loading', 'shown', 'failed' (its file did not load: the box
 * shows) or 'gone' (a chosen key the library lacks: the box shows); `flipped` the staff flip.
 */
export interface ModelInfo {
  key: string; name: string | null; from: 'piece' | 'family' | 'library' | 'kind' | 'none';
  by: 'insert' | 'box' | null; state: 'box' | 'loading' | 'shown' | 'failed' | 'gone'; flipped: boolean;
}
/** The scene module (FV-3.5, FV-4, FV-5): looks, finishes, light, fittings, saved views, presentation mode. Owner: FV2. */
export interface SceneApi {
  /** Every scene edit, canonical (each key absent when empty or off). */
  edits(): SceneEdits;
  /** Replaces the scene edits (plain: no scenechange event); odd entries ignored. */
  setEdits(e: SceneEdits): void;
  /** The view on screen as a saved view's settings. */
  view(): ViewPose | null;
  /** A cut to the view; false when refused. */
  goToView(v: ViewPose): boolean;
  present(on: boolean): void;
  readonly presenting: boolean;
}
export type InstallModels = (ctx: ViewerContext) => ModelsApi | null;
export type InstallScene = (ctx: ViewerContext) => SceneApi | null;

/** Pure helpers (furniture/logic.ts), Node-testable, the CSV byte-identical to furniture_kit.csv_text. */
export type WholeMm = (v: number) => number;                                  // Math.floor(v + 0.5)
export type ParseTypedHeight = (s: string) => number | null;                  // /^\s*\d+(\.\d*)?\s*$/, whole, 10..5000
export type FixedDecimals = (v: number, n: number) => string;                 // Python f'{v:.nf}' digits, never -0.000
export type CsvField = (v: unknown) => string;                                // RFC 4180 quoting
/**
 * CSV text, CRLF, no BOM; the rows of the `removed` ids (the deleted boxes) are left out. Step BE (BE-5.1): with `edits`,
 * the rows are the derived view's live boxes (kinds, names, places, followers and added boxes applied; `removed` then
 * comes from edits.pieceEdits) and a trailing `name` column appears only when a live box has a name. Step FV (FV-2.9, rule
 * R10m of fixtures/fv/csv-models.cases.json): `models` = piece id -> the name of the library model the box shows (the model
 * layer's infoOf(id).name; boxes that show none are left out); when it names a live box the list is the derived view's, even
 * without `edits`, and ONE more trailing column `model` follows (after `name` when that is there): the model's name, '' for
 * the other boxes, formula guard and RFC 4180 quoting as for `name`. Without it, or naming no live box: as before.
 */
export type FurnitureCsv = (model: BuiltModel, heights: HeightMap, removed?: ReadonlySet<string>, edits?: FurnitureEdits,
  models?: Readonly<Record<string, string>>) => string;

/**
 * Step BE (BE-3.7): the derived view of a version's furniture, model + record, that every output reads (the viewer, both
 * CSVs, the 3ds Max rewriter, the carry, the Send reader), so they agree box for box. One function in each language
 * (furniture/effective.ts effectiveFurniture, Python furniture_edits.effective), tested against
 * packages/viewer/test/fixtures/furniture/effective.cases.json (its header states the rules).
 *   kinds:  the model's kinds in order with kindEdits applied, then addedKinds; `height` is the effective height (the saved
 *           height, else the kind's own), `count` the live pieces of that kind; `added` only on an added kind.
 *   pieces: the model's pieces with kind, name and place applied (x, y in the MODEL frame), followers moved with their
 *           support, then the added boxes as pieces (block, layer, handle '', n 0, approach [], note 'added by hand' /
 *           'added in 3ds Max'); `on` is the derived support (BE-3.7's rules 1 - 3); the removed set is closed; a moved or
 *           following piece's approach is []. In the furniture list's order (floor in model order, kind in these kinds'
 *           order, id).
 */
export interface EffectiveKind extends FurnitureKind { added?: true }
export interface EffectivePiece extends FurniturePiece {
  removed?: true; name?: string; added?: 'app' | 'max'; placed?: true; follows?: string; copyOf?: string;
}
export interface EffectiveFurniture { kinds: EffectiveKind[]; pieces: EffectivePiece[] }
/** The record the derived view reads: the saved heights and every furniture edit (an overrides.json or a viewer's state). */
export type FurnitureRecord = FurnitureEdits & { heights?: HeightMap | null };
export type EffectiveFurnitureFn = (model: BuiltModel, record: FurnitureRecord | null | undefined) => EffectiveFurniture;
export type UndersideMm = (piece: FurniturePiece, model: BuiltModel, heights: HeightMap) => number;
export type StopsWalk = (k: { visible: boolean; blocks: boolean }, approach: string[], keepDoorways: boolean) => boolean;
/** Stored under `<storageKeyPrefix><photoName>:<stamp>` (DESIGN.md 11.2; the prototypes' key had no stamp: 18.31). */
export interface StoredFurnitureState { heights: HeightMap; keepDoorways: boolean }
/** Junk ignored; heights whole mm 10 - 5000 for known kinds only; only `keepDoorways: false` keeps the tick off. */
export type ReadStoredState = (raw: string | null, kinds: FurnitureKind[]) => StoredFurnitureState;
/**
 * 'local': the kinds whose height differs from `baseline` (the starting heights: the model's, with project.heights over
 * them), plus keepDoorways: false when off; 'host': only keepDoorways: false. null: nothing to keep, remove the key.
 */
export type WriteStoredState = (s: StoredFurnitureState, mode: FurnitureHeightsMode, baseline: HeightMap) => string | null;

// =====================================================================================================================
// 10. Replay (port of viewer-modes/build_replay.js; packages/viewer/src/replay; owner: builder D)
// =====================================================================================================================

export interface ReplayStep { key: StepKey; title: string; caption: (settings: SettingsMap) => string; t0: number; t1: number }
export interface ReplayState {
  phase: ReplayPhase;
  T: number;
  speed: ReplaySpeed;
  captions: boolean;
  last: number;
  endAt: number;
  step: StepKey | null;
  paused?: boolean;
  settings: SettingsMap;
  captionDirty?: boolean;
  ended?: boolean;
}
/** window.__build; the prototype's API. */
export interface ReplayApi {
  readonly phase: ReplayPhase;
  readonly state: ReplayState;
  readonly steps: ReplayStep[];
  generate(): void;
  skip(): void;
  openSettings(): void;
  seek(T: number): void;
  /** 'replay' phase of the loop (registered by viewer.ts only). */
  tick(now: number): void;
  /**
   * Start-up (DESIGN.md 11.4), called before modes.applyAddress. Reads address speed / captions, then: 'settings' ->
   * openSettings(); 'play' -> openSettings() and generate(); 'skip' -> phase 'done' and ctx.heights.apply(the model's
   * settings), nothing else (no enter / finish, no camera pose, no controls change, no lock, no applyFloor / applyToggles /
   * furniture.apply), as build_replay.js's build=0 path.
   */
  start(build: BuildStart, address: AddressOptions): void;
}
export type InstallReplay = (ctx: ViewerContext) => ReplayApi | null;

/** Pure helpers (replay/timeline.ts). */
export type StepTimes = (titles: Record<StepKey, string>) => { key: StepKey; title: string; t0: number; t1: number }[];
export type FillCaption = (template: string, settings: SettingsMap) => string;
export type Ease = (t: number) => number;

// =====================================================================================================================
// 11. Offline payload (the template's <script type="application/json" id="wtv-data">; DESIGN.md section 16)
// =====================================================================================================================

export interface OfflinePayload {
  format: 'walkthrough-offline/1';
  /** The project's meta.json. */
  project: ProjectMeta;
  version: VersionMeta;
  model: BuiltModel;
  stages: ReplayData | null;
  /** Floor key -> data:image/...;base64 URL. */
  pictures: Record<FloorKey, string>;
  overrides: HeightOverridesFile | null;
  /**
   * Step FV (FV-2.9, FV-3.8): only what this version shows, each key present only when not empty, so a version without
   * them gives today's bytes. `library`: the models, finishes and name rules it uses, copies and textures as data: URLs;
   * `placements`: only the pieces that show a model; `surfaces`: when finishes are on.
   */
  library?: ViewerLibrary;
  placements?: Record<string, Placement>;
  surfaces?: FinishSurfaces;
}

// =====================================================================================================================
// 12. Test hook (only with ViewerOptions.testHook; DESIGN.md 11.7). Names kept from the prototypes.
// =====================================================================================================================

export interface TestHookViewer {
  readonly mode: ViewMode;
  readonly state: ModesState;
  readonly probe: ModesProbe;
  setMode: ModesApi['setMode'];
  goToFloor: ModesApi['goToFloor'];
  takePhoto: ModesApi['takePhoto'];
  lock: ModesApi['lock'];
}
export interface TestHookFloor {
  key: FloorKey; name: string;
  /** The MODEL level (the prototypes' FL records). */
  level: number;
  group: Group; colliders: Mesh[]; walkables: Mesh[]; late: Object3D[]; rise: RiseItem[];
  /** v2: FloorRecord.surfaces (optional here: a page of before the rooms milestone has none). */
  surfaces?: Mesh[];
}
export interface TestHookHost {
  FL: Record<FloorKey, TestHookFloor>;
  /** The FloorRecords (walk levels), the prototypes' FLOORS. */
  floors: FloorRecord[];
  model: BuiltModel;
  openings: Opening[];
  probes: Probe[];
  labels: RoomLabel[];
  upHit: ReadoutsApi['upHit'];
  downHit: ReadoutsApi['downHit'];
  rayHit: ReadoutsApi['rayHit'];
  cast: ReadoutsApi['cast'];
  furniture: FurnitureApi | null;
  camera: PerspectiveCamera;
  controls: OrbitControls;
  pictures: { objs: Mesh[]; ready: Promise<boolean[]>; src: Partial<Record<FloorKey, string>>; show: () => void } | null;
  rise: Record<FloorKey, RiseItem[]>;
  plinths: Mesh[];
  groups: Record<FloorKey, Group>;
  /** BuiltScene.fitted (meshes with fit 'top' / 'clip' per floor); replaces the house page's __host.pieces. */
  fitted: Record<FloorKey, Mesh[]>;
  /** Step FV: the two new modules (null until their steps write them); optional, a page of before has neither. */
  models?: ModelsApi | null;
  scenery?: SceneApi | null;
}
export interface TestHookBuild {
  readonly phase: ReplayPhase;
  readonly state: ReplayState;
  readonly steps: ReplayStep[];
  generate(): void; skip(): void; openSettings(): void; seek(T: number): void;
}
export interface TestHookThree {
  Vector2: typeof Vector2; Vector3: typeof Vector3; Raycaster: typeof Raycaster; Box3: typeof Box3; Plane: typeof Plane;
  Matrix4: typeof Matrix4; Quaternion: typeof Quaternion; Euler: typeof Euler; MathUtils: typeof MathUtils; Color: typeof Color;
}
export interface TestHookWalkthrough {
  THREE: TestHookThree;
  viewer: Viewer;
  version: string;
  /** Live viewers in this page (module counter) and viewers created so far. */
  live(): number;
  created(): number;
  /** renderer.info.memory and programs, now. */
  gpu(): { geometries: number; textures: number; programs: number };
}

declare global {
  interface Window {
    __viewer?: TestHookViewer;
    __host?: TestHookHost;
    __build?: TestHookBuild | null;
    __walkthrough?: TestHookWalkthrough;
  }
}
