// =====================================================================================================================
// app/docs/upload/upload-contracts.ts -- TypeScript DECLARATIONS ONLY for the "upload a DWG and build it" milestone
// (app/docs/upload/DESIGN.md, cited U-n). Additive: nothing in app/docs/contracts.ts changes.
//
// The scaffold copies this file verbatim to app/apps/web/src/upload/contracts.ts (a test compares the two). The API's
// pydantic models (services/api/walkthrough_api/models_upload.py) and the builder's JSON writers
// (services/builder/walkthrough_builder) follow it field for field: camelCase JSON, the same optionality. Where this file
// and DESIGN.md disagree, this file wins for shapes and DESIGN.md for behaviour (U-18.0).
//
// Sections: 1 roles, units, settings (BuildSettings = versions/<n>/project-data.json) . 2 store records . 3 worker files
//           (job spec, launch record, the API's run record, job status) . 4 raw files the worker writes and the web app
//           reads (conversion report, drawing read,
//           plan geometry, suggestions, overlay, flags, diff, placements, openings) . 5 API bodies and responses (the
//           generated client is the web app's source for these; listed here so every builder sees one shape)
// Units: metres. "Sheet" coordinates = the drawing's own coordinates in metres (DXF units x the unit factor), per source.
// Drawing text (layer, block, family, file, room and floor names, evidence strings, flag texts) is UNTRUSTED: DOM text
// only (React text nodes, textContent, canvas fillText), never HTML.
//
// The rooms milestone (app/docs/rooms/DESIGN.md R-12.4; its scaffold R0, 11 Nov 2026) added, every member OPTIONAL
// (a missing key is the old rule or an empty list, so every settings document and fixture of before still type-checks):
// FloorSetup.ceilingHeight, BuilderOptions.slabs / ceilings / stairs, SetAside.floorPast, Fixes.closings / rooms / stairs
// (ClosingFix, RoomFix, StairFix), OverlayFloor.spaces / holes / stairs / closings / unfloored, eight flag kinds, four
// Flag.ref members, the build report's new floor keys (FloorReportRooms), and the two rule sets OLD_RULES and NEW_RULES:
// the file's only run-time values (import them as values; everything else is a type).
//
// The door finder's second round (app/docs/doors/DESIGN.md DR-4; its scaffold O0, 17 Nov 2026) added, again every member
// OPTIONAL (a missing key is the first door finder, no memory, no added opening, no declared layer or not reported):
// BuilderOptions.openings, BuildSettings.wallsWithFurniture, RoomFix.of (RoomFixMemory), Fixes.addedOpenings
// (AddedOpening), three flag kinds, Flag.ref.across, BuildResultInfo.doorFinder, and the two finder sets OLD_FINDER and
// NEW_FINDER, run-time values like the rule sets.
//
// The rest of the first working version (docs/fv/FV-DESIGN.md FV-8; its scaffold FV0, 10 Dec 2026) added, every member
// OPTIONAL except one recorded widening (docs/contract-issues/FV0.md): SourceKind (the alias of the three file kinds) gains
// 'pdf' (a layered PDF, tier 2; SourceRecord.file gains 'original.pdf'), SourceSetting.pdf (PdfSetting), ConversionReport.pdf
// (PdfPage), BuilderOptions.lights (a missing key or null: no light fittings are read), BuildResultInfo.lights, and the two
// light sets OLD_LIGHTS and NEW_LIGHTS, run-time values like the rule sets and the finder sets.
// =====================================================================================================================

import type { FloorKey, PartKind, Vec2, VersionCounts } from '@walkthrough/viewer';

/**
 * The kind of an uploaded drawing file. Step FV: 'pdf' joins 'dwg' and 'dxf' (a PDF printed from CAD with its layers; tier 2,
 * FV-6). Not the viewer's SourceKind ('cad' | 'pictures'), which is about a whole project.
 */
export type SourceKind = 'dwg' | 'dxf' | 'pdf';

/** [x0, y0, x1, y1], x0 <= x1, y0 <= y1. */
export type Bbox = [number, number, number, number];
/** 40 hex, lower case. */
export type Sha1 = string;

// =====================================================================================================================
// 1. Roles, units and the build settings
// =====================================================================================================================

/** The layer-mapping screen's roles (U-8.1). Derived builder and detector roles: U-8.2. */
export type LayerRole =
  | 'wall' | 'column' | 'glass' | 'window' | 'door' | 'screen' | 'stair' | 'stair-above' | 'railing'
  | 'furniture' | 'room-name' | 'room-outline' | 'level' | 'grid' | 'light' | 'other' | 'ignore';

export type Units = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export interface ProjectNaming {
  /** ^[A-Za-z0-9_.-]{1,64}$ (BuiltModel photoName). */
  photoName: string;
  /** ^[A-Z]{2,4}$ (BuiltModel maxPrefix). */
  maxPrefix: string;
  /** ^[A-Za-z0-9_.-]{1,60}\.ms$ (the stored Max script; the download adds _v<n>). */
  maxFileName: string;
}

export interface SourceSetting {
  sha1: Sha1;
  /** The uploaded file's own name (untrusted; goes into model.source as it is). */
  name: string;
  kind: SourceKind;
  /** Starts as the reader's `used` units (U-7.4); staff confirm or change them on the Files step (a change rescales this
   *  source's boxes and points and re-reads it, U-7.4). null only in revision-0 settings, before the prepare's proposal is
   *  adopted (U-3.3); every later revision has a value. */
  units: Units | null;
  /** false while the reader's verdict was 'votes-win' or 'unknown' and staff have not confirmed: runBuild refuses. */
  unitsConfirmed: boolean;
  /** Step FV (FV-6): only on a PDF source: the plan pages staff ticked and the scale they confirmed. Absent: none chosen yet. */
  pdf?: PdfSetting | null;
}
/** The Files step's choices for a PDF (FV-6 point 3): `pages` 1-based page numbers (the chosen plan pages), `scale` the
 *  drawing scale's denominator, 20 - 1000 (1:100 is 100). */
export interface PdfSetting { pages: number[]; scale: number }

export type FloorArea =
  | { kind: 'wholeFile' }
  /** Sheet metres. match 'all': every point of an item inside bbox +- pad; 'any': one point is enough (U-9.1). */
  | { kind: 'box'; bbox: Bbox; pad: number; match: 'all' | 'any' };

export type FloorAlign =
  /** auto: grid when at least two grid lines are shared with floor 0, else origin (U-9.4). */
  | { method: 'auto' | 'grid' | 'origin' }
  /** pairs[i] = [a point on floor 0's sheet, the same point on this floor's sheet] (sheet m). */
  | { method: 'points'; pairs: [[Vec2, Vec2], [Vec2, Vec2]] };

export interface FloorSetup {
  /** ^[A-Za-z0-9_]{1,32}$, unique. */
  key: FloorKey;
  name: string;
  /** sha1 of one of settings.sources. */
  source: Sha1;
  area: FloorArea;
  /** m above the datum; floors are listed lowest first, levels strictly increasing. */
  level: number;
  /** m, > 0. */
  wallHeight: number;
  /** null: defaults.slabThickness (a plinth floor ignores it: its slab reaches the ground, U-9.5). */
  slabThickness: number | null;
  /** null: the project defaults. Order per door: its own name, then this, then the drawing's most common named height,
   *  then defaults.doorHead (U-10.4). */
  doorHead: number | null;
  windowSill: number | null;
  windowHead: number | null;
  /** Ignored on floors[0] (the reference). */
  align: FloorAlign;
  /** Rooms milestone: m above the level, 0.5 - 20; null or absent: the default rule (R-5.1). Read only with ceilings 'auto'. */
  ceilingHeight?: number | null;
}

export interface BuildDefaults {
  doorHead: number;          // 2.1
  windowSill: number;        // 0.9
  windowHead: number;        // 2.1
  railingHeight: number;     // 1.1
  slabThickness: number;     // 0.25
  singleLineHeight: number;  // 1.0
}

export interface FurnitureSettings {
  /** kind -> mm, only kinds this project wants different from furniture_kit.py's office defaults. */
  heights: Record<string, number>;
  bases: Record<string, number>;
  /** kind -> extra words (block / family names) that win over the kit's vocabulary. */
  words: Record<string, string[]>;
  skip: string[];
  /** m: a piece whose long side is shorter is left out (bank 0.08). */
  minSize: number;
  /** m or null (house 0.25). */
  minDepth: number | null;
  /** Layers whose loose lines become boxes (suite); empty: the furniture layers themselves (bank rule). */
  looseLayers: string[];
  /** 'insert' (default, the bank): a piece is an INSERT on a furniture layer and keeps that layer. 'drawn' (the suite):
   *  also an INSERT whose own layer has no furniture role but whose drawing is mostly on furniture layers, taking that
   *  majority layer; never a block that holds furniture inserts (U-10.5). */
  pieceLayer: 'insert' | 'drawn';
}

/** Regular expressions (Python `re` syntax, case-insensitive) as strings; a missing key = the builder's default, which is
 *  the bank builder's own pattern (U-10.3). Not shown on any screen in this milestone. */
export interface Vocabulary {
  stairUp?: string;
  stairDown?: string;
  glassWord?: string;
  liftWord?: string;
  roomTagLine?: string;
  sizeInName?: string;
  typeHeight?: string;
}

export interface BuilderOptions {
  /** Revit glass wall types on the wall layers become glass panes of the type's height (bank). */
  revitWallTypes: 'auto' | 'off';
  /** auto: the parapet rule runs only on floors whose wall layers carry solid fills (U-10.5). */
  parapets: 'auto' | 'off';
  objectClosures: boolean;
  liftShafts: boolean;
  /** auto: a lowest floor above level 0 stands on a plinth slab down to the ground. */
  plinth: 'auto' | 'off';
  /** suggest: free edges of room-outline layers become flagged suggestions (U-10.5); nothing is built until accepted. */
  outlineWalls: 'off' | 'suggest';
  /** auto: the bank rule (centre of all slabs, 3 decimals), unless project-settings.json pins one (U-9.6). */
  offset: 'auto' | Vec2;
  /** Rooms milestone (R-1.2). A missing key is the old rule. 'network': floor plates from the wall network, rooms, names,
   *  holes, flags and fixes (R-2 - R-4, R-6); 'closed-rooms': a plate only where walls close a room. */
  slabs?: 'closed-rooms' | 'network';
  /** 'auto': ceilings (R-5); needs slabs 'network'. A missing key is 'off'. */
  ceilings?: 'off' | 'auto';
  /** 'climb': stairs you can climb (R-7, R-8); needs slabs 'network'. A missing key is 'lines'. */
  stairs?: 'lines' | 'climb';
  /** The door finder's second round (DR-3.1). The door finder. 'v2': detector/openings_v2.py with the floors rules that
   *  read it. Missing or null: 'v1', the 28 Oct finder. */
  openings?: 'v1' | 'v2' | null;
  /** Step FV (FV-3.7): light fittings. 'read': the fittings are read from the drawing's lighting layers (a block by its name,
   *  loose circles and shapes by their size) and written to the model as `lights` and `lightKinds`. Missing or null: none are
   *  read, today's build byte for byte. */
  lights?: 'read' | null;
}

/** The three rooms-milestone options at their old values: what a missing key means (R-1.2). */
export const OLD_RULES = { slabs: 'closed-rooms', ceilings: 'off', stairs: 'lines' } as const;
/** The three options as every new draft gets them (R-1.3). */
export const NEW_RULES = { slabs: 'network', ceilings: 'auto', stairs: 'climb' } as const;
/** The door finder's second round (DR-3.1): the first door finder, what a missing or null `openings` means; the earlier
 *  way writes it together with OLD_RULES. A pair of its own: the rule sets above are pinned exactly. */
export const OLD_FINDER = { openings: 'v1' } as const;
/** Door finder 2, as every new draft gets it (DR-3.1.2); the new rules write it together with NEW_RULES. */
export const NEW_FINDER = { openings: 'v2' } as const;
/** Step FV (FV-3.7): what a missing or null `lights` means, no fittings read; the earlier way writes it. A pair of its own,
 *  like the finder sets: the rule sets and the finder sets stay as pinned. */
export const OLD_LIGHTS = { lights: null } as const;
/** Fittings read from the lighting layers, as every new draft gets it. */
export const NEW_LIGHTS = { lights: 'read' } as const;

/** A drawing item, as staff picked it on the plan (U-7.2 for the key and signatures, U-10.6 for matching). Every field is
 *  copied from the plan geometry's entry for the key (PlanGeometry.items: sig, rsig, eid), never derived in the browser. */
export interface ItemRef {
  floor: FloorKey;
  source: Sha1;
  /** Nested handle key, e.g. "BA/2C4/1F3". The key of an INSERT (an anchor, type 5) covers the INSERT and every item whose
   *  key starts with key + '/'. */
  key: string;
  /** 12 hex: the item's geometry signature (type, layer, points rounded to 1 mm, sheet m). */
  sig: string;
  /** 12 hex, or '' when elementId is null: the same hash with the points relative to the element's INSERT (minus its
   *  insertion point, turned back by its world turn). */
  rsig: string;
  /** Revit element id from the innermost block name that carries one, else null. Never matched alone (U-10.6). */
  elementId: string | null;
  layer: string;
}

export interface SetAside extends ItemRef {
  note: string;
  /** Rooms milestone (R-2.1 point 7): true = the floor runs past the line (it no longer bounds a room). Default false:
   *  a set-aside line is not built and not read by the door finder, but still bounds the floor. */
  floorPast?: boolean;
}

/** Matched to a detected opening by geometry (U-10.6); a and b in sheet m as detected. */
export interface OpeningFix {
  floor: FloorKey;
  a: Vec2;
  b: Vec2;
  /** null: keep the detector's; 'none': not an opening (nothing cut). */
  kind: 'door' | 'window' | 'passage' | 'none' | null;
  head: number | null;
  sill: number | null;
}

/** An outline suggestion staff accepted or refused (sheet m). */
export interface OutlineEdgeFix { floor: FloorKey; a: Vec2; b: Vec2; as: 'wall' | 'glass' | 'none' }

/** Rooms milestone (R-6.2), sheet m. 'line': a closing line staff drew (a 2 cm strip added to the wall network; it builds
 *  nothing). 'none': leave out the app's bridge or doorway closing whose two ends lie within 0.3 m of a and b. */
export interface ClosingFix { floor: FloorKey; a: Vec2; b: Vec2; use: 'line' | 'none' }
/** The door finder's second round (DR-3.5, L): what a room fix was made for, written by the Check step with the fix.
 *  area: m2 of the room or of the unfloored area; names: the room's names by the one names rule (none for an unfloored
 *  area); c: the centre of its polygon (sheet m, as `at`); source: the sha1 of the floor's source file at the time. */
export interface RoomFixMemory { area: number; names: string[]; c: Vec2; source: string }
/** Rooms milestone (R-6.2): the room (or the unfloored area) that contains `at` (sheet m). name: at most 200 characters,
 *  text only, null = no name given. slab 'none': no floor here (a hole), or "it is outdoors" for an unfloored area;
 *  'floor': floor here. ceiling 'none': no ceiling. */
export interface RoomFix {
  floor: FloorKey; at: Vec2; name: string | null; slab: 'auto' | 'none' | 'floor'; ceiling: 'auto' | 'none';
  /** The door finder's second round (DR-3.5): what the fix was made for: m2, the room's names (none for an unfloored
   *  area), its centre (sheet m) and the floor's source file. Missing or null: not checked. */
  of?: RoomFixMemory | null;
}
/** Rooms milestone (R-6.2, R-7.6): the stair whose outline contains `at` (sheet m). bottom: a point on its bottom tread
 *  (it decides the direction) or null. 'lines': keep it as lines; 'climb': build it although its riser is outside
 *  0.14 - 0.21 m (up to 0.25 m). */
export interface StairFix { floor: FloorKey; at: Vec2; bottom: Vec2 | null; use: 'auto' | 'lines' | 'climb' }
/** The door finder's second round (DR-3.2.6, question 2): a door or window staff added by hand, sheet m. The builder
 *  moves a and b onto the centre line of the wall the segment crosses and cuts it there; head and sill null: the
 *  floor's or the project's. */
export interface AddedOpening { floor: FloorKey; a: Vec2; b: Vec2; kind: 'door' | 'window'; head: number | null; sill: number | null }

export interface Fixes {
  setAside: SetAside[];
  openings: OpeningFix[];
  outlineEdges: OutlineEdgeFix[];
  /** Rooms milestone: absent = none. The cap of 5,000 "other fixes" (U-13.2) counts these three lists too. */
  closings?: ClosingFix[];
  rooms?: RoomFix[];
  stairs?: StairFix[];
  /** The door finder's second round (question 2): absent = none; counted in the 5,000 "other fixes" too. */
  addedOpenings?: AddedOpening[];
}

/** The build's whole recipe. Stored as builds/<id>/settings.json (inside BuildSettingsFile) while a draft is open and as
 *  versions/<n>/project-data.json when the version is saved; the next build of the project starts from it (U-4.1). */
export interface BuildSettings {
  format: 'build-settings/1';
  /** Office id (^[a-z0-9][a-z0-9-]{1,62}$) whose layer memory is read and, at save, updated; null: none. */
  office: string | null;
  project: ProjectNaming & {
    name: string;
    shortName: string;
    projectNo: string | null;
    /** e.g. "Revit"; null when unknown. Only ever quoted in texts. */
    exportedFrom: string | null;
  };
  sources: SourceSetting[];
  /** Exact layer name (as in the drawing) -> role. A layer of a source that is not listed is 'other'. */
  layers: Record<string, LayerRole>;
  floors: FloorSetup[];
  defaults: BuildDefaults;
  furniture: FurnitureSettings;
  vocabulary: Vocabulary;
  options: BuilderOptions;
  fixes: Fixes;
  /** The door finder's second round (DR-3.7, question 1): wall-role layers that also hold loose furniture (door finder
   *  2). Absent = none. */
  wallsWithFurniture?: string[];
}

// =====================================================================================================================
// 2. Store records (app/data; U-4.1). JSON UTF-8 without BOM, indent 2 + "\n", written atomically.
// =====================================================================================================================

/** projects/<id>/project-settings.json */
export interface ProjectSettingsFile {
  format: 'walkthrough-project-settings/1';
  office: string | null;
  naming: ProjectNaming;
  /** Pinned model offset (sheet m of floor 0) once a version was saved from an upload; null until then. */
  offset: Vec2 | null;
  updatedAt: string;
}

/** projects/<id>/sources/<sha1>/source.json */
export interface SourceRecord {
  format: 'walkthrough-source/1';
  sha1: Sha1;
  name: string;
  bytes: number;
  kind: SourceKind;
  /** DWG: the version string of its first 6 bytes (AC1032 ...); DXF: $ACADVER when found, else null; PDF: the %PDF-x.y
   *  header's number, else null. */
  formatVersion: string | null;
  uploadedAt: string;
  /** The stored file's name inside the folder. */
  file: 'original.dwg' | 'original.dxf' | 'original.pdf';
}

/** data/.uploads/<uploadId>/session.json */
export interface UploadSessionFile {
  format: 'walkthrough-upload/1';
  /** ^u[0-9a-f]{24}$ */
  id: string;
  projectId: string;
  fileName: string;
  bytes: number;
  partBytes: number;
  parts: number;
  /** 1-based part numbers received, ascending. */
  received: number[];
  createdAt: string;
  expiresAt: string;
}

/** projects/<id>/builds/<buildId>/build.json (buildId ^[0-9]{8}T[0-9]{6}-[0-9a-f]{6}$). Written by the API only. */
export interface BuildRecord {
  format: 'walkthrough-build/1';
  id: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
  status: 'open' | 'saved';
  /** sha1s, in upload order. */
  sources: Sha1[];
  /** Where the starting settings came from. */
  from: { kind: 'none' } | { kind: 'version'; version: number } | { kind: 'build'; build: string };
  savedVersion: number | null;
  /** When staff first saved from the Layers step (BuildSettingsUpdate.layersReviewed); runBuild answers 409
   *  layers_not_reviewed while null. A build started from a reviewed build or a version starts with it set (U-8.3). */
  layersReviewedAt: string | null;
}

/** projects/<id>/builds/<buildId>/settings.json. Written by the API only (PUT with If-Match on revision). */
export interface BuildSettingsFile {
  format: 'walkthrough-build-settings/1';
  /** 0 until the prepare run's proposal is adopted (U-3.3); +1 per save. */
  revision: number;
  updatedAt: string;
  settings: BuildSettings;
}

/** data/mappings/<officeId>.json: what an office's layers are (U-8.4). */
export interface OfficeMapping {
  format: 'office-mapping/1';
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** Key: the normalised layer name (U-8.4). */
  layers: Record<string, {
    role: LayerRole;
    /** Exact names seen with this normalised name (at most 10). */
    names: string[];
    uses: number;
    lastProject: string;
    lastUsedAt: string;
    /** The role it had before the last change, if it ever changed. */
    was: LayerRole | null;
  }>;
  /** Furniture words staff chose to remember for the office (kind -> words). */
  furnitureWords: Record<string, string[]>;
}

/** versions/<n>/source/inputs.json: what a version was built from (provenance; never served). */
export interface VersionInputs {
  format: 'version-inputs/1';
  buildId: string;
  runId: string;
  settingsRevision: number;
  builtAt: string;
  sources: { sha1: Sha1; name: string; bytes: number; kind: SourceKind; units: Units; verdict: ConversionVerdict; dxfSha1: Sha1 | null }[];
  converter: { name: 'libredwg'; version: string; exeSha1: Sha1 } | null;
  builder: { version: string; python: string; packages: Record<string, string>; vendor: Record<string, Sha1> };
  seconds: Record<string, number>;
}

// =====================================================================================================================
// 3. Worker files: builds/<buildId>/runs/<runId>/ (runId ^[0-9]{4}-(prepare|build)$; U-3)
// =====================================================================================================================

export type RunKind = 'prepare' | 'build';
export type RunStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';

/** spec.json: written once by the API before it starts the worker; the worker only reads it. */
export interface JobSpec {
  format: 'job-spec/1';
  kind: RunKind;
  runId: string;
  buildId: string;
  projectId: string;
  /** The settings snapshot the run uses (a later PUT does not change a running build). */
  settings: BuildSettings;
  settingsRevision: number;
  /** Absolute paths of the stored originals. */
  sources: { sha1: Sha1; name: string; kind: SourceKind; path: string; units: Units | null }[];
  /** prepare only: the sources to (re-)read after a units change (U-3.1, U-7.4); null: every source, then `suggest`. */
  only: Sha1[] | null;
  /** The office's memory at the time (prepare only; null otherwise). */
  office: OfficeMapping | null;
  /** Absolute paths. */
  paths: { out: string; cache: string; libredwg: string; previousRun: string | null; versionModel: string | null };
  limits: Record<'convert' | 'check' | 'read' | 'build', { seconds: number; memoryMB: number }>;
  /** Whole run, queue time included (U-3.4): the worker stops itself past it. */
  wallClockSeconds: number;
}

/** launch.json: written by the API right after it started the worker (U-3.4). */
export interface LaunchRecord {
  format: 'launch/1';
  pid: number;
  /** Same definition as JobRecord.procStart. */
  procStart: string;
  launchedAt: string;
}

/** api.json: the API's own record of what it did with a finished run (U-3.2), written under the per-build lock. */
export interface RunApiRecord {
  format: 'run-api/1';
  /** null: not yet checked; true: the outputs passed; false: the run was marked invalid_output. */
  validated: boolean | null;
  issues: string[];
  /** The settings revision this prepare's proposal became (U-3.3), or null. */
  adoptedRevision: number | null;
  at: string;
}

/** job.json: written only by the worker (atomically with retries on sharing violations, after every status or step
 *  change; progress at most twice a second), except that the API marks a run 'interrupted' when its worker is gone, or
 *  'cancelled' after it had to kill it and the pid has exited (U-3.4). After writing 'cancelled' the worker writes
 *  nothing more. */
export interface JobRecord {
  format: 'job/1';
  kind: RunKind;
  runId: string;
  status: RunStatus;
  pid: number | null;
  /** The worker's process creation time: the raw FILETIME from GetProcessTimes (100 ns ticks since 1601-01-01 UTC) as a
   *  decimal string, compared exactly, to tell a reused pid from the worker. */
  procStart: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** The step running now, or the last one. */
  step: string | null;
  /** 0 - 1. */
  progress: number;
  steps: { name: string; label: string; status: 'waiting' | 'running' | 'done' | 'failed' | 'skipped'; seconds: number | null; note: string }[];
  /** The last 200, oldest first. Plain sentences, no server paths. */
  messages: { at: string; level: 'info' | 'warn' | 'error'; text: string }[];
  error: { code: RunErrorCode; message: string; step: string | null } | null;
  /** Output file name (relative to out/) -> size and sha1, written when the run is done. */
  outputs: Record<string, { bytes: number; sha1: Sha1 }>;
}

export type RunErrorCode =
  | 'not_a_drawing' | 'unsupported_version' | 'convert_failed' | 'convert_timeout' | 'convert_memory'
  | 'check_failed' | 'read_failed' | 'read_timeout' | 'read_memory'
  | 'no_floors' | 'bad_settings' | 'area_empty' | 'align_failed'
  | 'detect_failed' | 'build_failed' | 'build_timeout' | 'build_memory' | 'invalid_output'
  | 'cancelled' | 'interrupted' | 'internal';

// =====================================================================================================================
// 4. Raw files the worker writes (run out/ folder) and the API serves as stored (ETag = sha1)
// =====================================================================================================================

export type ConversionVerdict = 'ok' | 'minor' | 'loss' | 'failed' | 'not-converted';

/** out/sources/<sha1>/conversion.json (prepare). U-6.3. */
export interface ConversionReport {
  format: 'conversion-report/1';
  source: { sha1: Sha1; name: string; bytes: number; kind: SourceKind; formatVersion: string | null };
  /** null for a DXF upload (verdict 'not-converted'), and for a PDF (no LibreDWG run: its pages are read by pypdf, `pdf`). */
  converter: { name: 'libredwg'; version: string; exeSha1: Sha1 } | null;
  dxf: { sha1: Sha1; bytes: number; acadVersion: string | null; insUnits: number | null; auditErrors: number; auditFixes: number } | null;
  seconds: number;
  peakMemoryMB: number | null;
  exitCode: number | null;
  /** The converter's messages by class (U-6.3), with one example line each (paths removed). */
  messages: { class: string; count: number; example: string }[];
  totals: { dwgEntities: number | null; dxfEntities: number | null; missing: number; extra: number; layerChanged: number; emptyLayer: number };
  /** Only layers whose counts differ. */
  byLayer: { layer: string; dwg: number; dxf: number }[];
  /** Blocks whose definition came out empty or short while the DWG has content. */
  lostBlocks: {
    name: string;
    entities: number;
    byLayer: Record<string, number>;
    /** Model-space inserts of it (sheet m, composed through nested inserts), at most 200. */
    inserts: { x: number; y: number; layer: string }[];
  }[];
  renamedBlocks: { dwg: string; dxf: string }[];
  unknownObjects: number;
  verdict: ConversionVerdict;
  /** Plain sentences for the Files step. */
  notes: string[];
  /** Step FV (FV-6 point 2): only for a PDF source: the page list the prepare run's scan found. */
  pdf?: { pages: PdfPage[] };
}
/**
 * One page of an uploaded PDF as the prepare run's scan found it (FV-6): `n` the 1-based page number; `title` the largest
 * words on the page ('' when none; drawing text, untrusted); `size` [width, height] in points; `paths` the drawn paths and
 * `layers` the optional-content layers on the page; `scaleText` the scale its text says, such as '1:100', else null.
 */
export interface PdfPage { n: number; title: string; size: [number, number]; paths: number; layers: number; scaleText: string | null }

/** out/sources/<sha1>/drawing.json (prepare): what the layer-mapping and floors screens show. U-7.3. */
export interface DrawingRead {
  format: 'drawing-read/1';
  source: { sha1: Sha1; name: string };
  reader: { version: string; seconds: number; peakMemoryMB: number | null };
  dxf: { acadVersion: string | null; insUnits: number | null; auditErrors: number; auditFixes: number };
  units: {
    declared: Units | null;
    /** Door votes per unit hypothesis (quarter arcs with a leaf, 0.6 - 1.25 m in that unit). */
    votes: Record<Units, number>;
    /** Median DIMENSION measurement in the declared unit, or null. */
    dimensionMedian: number | null;
    /** What the reader used (declared unless the votes clearly disagree). */
    used: Units;
    verdict: 'agree' | 'votes-win' | 'declared-only' | 'unknown';
    note: string;
  };
  /** Sheet m: the 1 - 99 % box of all item points. */
  extents: Bbox | null;
  counts: { items: number; byType: Record<string, number>; dimensions: number };
  layers: LayerRead[];
  /** By insert count, at most 2000. */
  blocks: BlockRead[];
  /** At most 5000, longest first; text untrusted. */
  texts: TextRead[];
  levelTags: LevelTag[];
  gridLabels: GridLabel[];
  areas: AreaProposal[];
}

export interface LayerRead {
  name: string;
  /** Upper case, xref prefix up to the last '$0$' removed, spaces collapsed (U-8.4). */
  normalised: string;
  state: { on: boolean; frozen: boolean; locked: boolean; plot: boolean };
  linetype: string;
  colour: number | null;
  /** Items on the layer (after unpacking blocks). */
  items: number;
  byType: Record<string, number>;
  inBlocks: number;
  closedShapes: number;
  solidHatches: number;
  hatchPatterns: Record<string, number>;
  /** m of line work. */
  length: number;
  /** Arcs 0.28 - 2 m radius, 20 - 125 deg; and those with a leaf line from the centre. */
  doorArcs: number;
  doorArcsWithLeaf: number;
  texts: number;
  inserts: number;
  /** Most inserted block families on the layer, at most 10. */
  topBlocks: { family: string; count: number }[];
  linetypes: Record<string, number>;
  /** Parallel-line spacing classes: glass-like 0.5 - 7 cm, wall-like 7 - 45 cm (hints only). */
  pairs: { glassLike: number; wallLike: number };
  extents: Bbox | null;
}

export interface BlockRead {
  name: string;
  /** Xref prefix and the Revit "-<element id or V#>-<view>" suffix removed. */
  family: string;
  inserts: number;
  byLayer: Record<string, number>;
  mirrored: number;
  maxDepth: number;
  attribTags: string[];
}

export interface TextRead {
  layer: string;
  x: number;
  y: number;
  height: number | null;
  text: string;
  kind: 'TEXT' | 'MTEXT' | 'ATTRIB';
  tag: string | null;
  block: string | null;
}

export interface LevelTag {
  x: number;
  y: number;
  /** m. */
  value: number;
  text: string;
  layer: string;
  source: 'attrib' | 'text';
  /** The nearest other text within 3 m (e.g. a floor's name in the elevation), or null. */
  label: string | null;
}

export interface GridLabel {
  text: string;
  x: number;
  y: number;
  layer: string;
  block: string | null;
  /** Unit direction of the grid line ending at this bubble, or null when none was found. */
  direction: Vec2 | null;
  /** Sheet m: the grid line itself (two end points), or null. */
  line: [Vec2, Vec2] | null;
}

export interface AreaProposal {
  /** a1, a2 ... in reading order (top-left first). */
  id: string;
  bbox: Bbox;
  items: number;
  /** Items on layers that look like walls (fills or wall-like pairs). */
  wallItems: number;
  /** A guess for the Floors step: plans hold door arcs and wall pairs, elevations level tags and long horizontals. */
  looks: 'plan' | 'elevation' | 'other';
}

/** out/sources/<sha1>/plan.json.gz (prepare): the whole sheet for the canvas (U-7.5). Gzip of the UTF-8 JSON. */
export interface PlanGeometry {
  format: 'plan-geometry/1';
  source: Sha1;
  units: Units;
  /** Sheet m; every coordinate is an integer number of quanta from here. */
  origin: Vec2;
  /** 0.01: centimetres. */
  quantum: number;
  layers: string[];
  /** One entry per polyline (a hatch gives one per loop; a text or an insert one point; every INSERT, at every depth,
   *  one anchor). Parallel arrays. */
  items: {
    key: string[];
    layer: number[];
    /** 0 open line or polyline, 1 closed polyline or circle, 2 solid hatch loop, 3 pattern hatch loop, 4 text anchor,
     *  5 insert anchor. */
    type: number[];
    /** Index of the first point in pts (in points, not numbers). */
    first: number[];
    count: number[];
    /** The item's ItemRef.sig (12 hex), computed by the reader from the cache item (hatch loops repeat their hatch's). */
    sig: string[];
    /** The item's ItemRef.rsig (12 hex, '' without an element id). */
    rsig: string[];
    /** Index into elementIds, -1 for none. */
    eid: number[];
  };
  /** Revit element ids met in this source (U-7.2). */
  elementIds: string[];
  /** x, y, x, y ... integers. Curves flattened at 10 mm, then simplified at 5 mm. */
  pts: number[];
}

/** out/suggestions.json (prepare): one suggestion per layer name across the build's sources (U-8.3). */
export interface LayerSuggestions {
  format: 'layer-suggestions/1';
  office: string | null;
  layers: Record<string, LayerSuggestion>;
}
export interface LayerSuggestion {
  role: LayerRole;
  from: 'office' | 'office-similar' | 'name' | 'contents' | 'default';
  /** Plain sentences (they quote layer and block names: untrusted). */
  evidence: string[];
}

/** out/overlay.json (build): what the check screen draws over each floor's plan, in that floor's sheet coordinates. */
export interface BuildOverlay {
  format: 'build-overlay/1';
  floors: OverlayFloor[];
  flags: Flag[];
}
export interface OverlayFloor {
  key: FloorKey;
  source: Sha1;
  /** sheet = model + toSheet (= model offset + sheetShift). */
  toSheet: Vec2;
  area: FloorArea;
  /** Footprints of the floor's parts (no slabs), sheet m. */
  parts: { i: number; kind: PartKind; label: string | null; o: Vec2[]; h: Vec2[][] }[];
  slabs: { o: Vec2[]; h: Vec2[][] }[];
  openings: { id: string; kind: 'door' | 'window' | 'passage'; a: Vec2; b: Vec2; flagged: boolean; fixed: boolean }[];
  furniture: { id: string; kind: string; x: number; y: number; w: number; d: number; rot: number }[];
  rooms: { name: string; x: number; y: number }[];
  /** Items the build set aside (matched fixes). */
  setAside: string[];
  // Rooms milestone (R-12.4): all optional, absent with the old rule; sheet m.
  /** The rooms with their outlines (BuiltModel.spaces, in sheet coordinates). */
  spaces?: { id: string; name: string; names: string[]; area: number; o: Vec2[]; h: Vec2[][]; ceiling: boolean; source: 'network' | 'outline' | 'staff' }[];
  /** The holes cut in the plate; `what` as voids[].what ('stair well', 'stair', 'lift shaft', 'shaft', 'void', 'no floor'). */
  holes?: { what: string; o: Vec2[]; h: Vec2[][] }[];
  /** Every stair group: built climbable ('climb', with its walking line) or kept as lines ('lines', with why and the flag's text). */
  stairs?: {
    id: string; state: 'climb' | 'lines'; why: string | null; text: string | null; outline: Vec2[]; walk: Vec2[] | null;
    bottom: Vec2 | null; to: FloorKey | null; risers: number | null; riser: number | null;
  }[];
  /** The 2 cm strips added to the wall network: staff closing lines, the app's bridges and doorway closings. `fix`: the
   *  index into fixes.closings of a staff line. */
  closings?: { kind: 'staff' | 'bridge' | 'doorway'; a: Vec2; b: Vec2; fix?: number }[];
  /** Places beside the walls with no floor that are nearly closed; mouth: the two ends of the opening, or null. */
  unfloored?: { area: number; o: Vec2[]; mouth: [Vec2, Vec2] | null; answered: boolean }[];
}

export type FlagKind =
  | 'opening' | 'single-line' | 'lost' | 'outline-wall' | 'outline-glass' | 'grey-furniture' | 'rail-left-out'
  | 'room-label' | 'plate-dropped' | 'alignment' | 'units' | 'fix-unmatched' | 'detector-skipped' | 'slow'
  // rooms milestone (R-6.1)
  | 'slab-gap' | 'room-open' | 'room-names' | 'doorway' | 'stair' | 'stairs-none' | 'stair-clash' | 'hole-skipped'
  // the door finder's second round (DR-3.2, DR-3.5, DR-3.7)
  | 'door-symbol' | 'room-fix-moved' | 'loose-furniture';

export interface Flag {
  /** Stable for the same drawing and settings: <kind>:<floor>:<12 hex of what it is about>. */
  id: string;
  kind: FlagKind;
  floor: FloorKey | null;
  severity: 'check' | 'info';
  /** Untrusted text: may quote drawing names. */
  title: string;
  detail: string;
  /** Sheet m of the flag's floor (null: not a place). */
  at: Vec2 | null;
  bbox: Bbox | null;
  ref: {
    openingId?: string;
    keys?: string[];
    family?: string;
    fix?: number;
    edge?: [Vec2, Vec2];
    /** Rooms milestone: a space id; a stair id; the two ends of a mouth or of a doorway closing (sheet m). */
    room?: string;
    stair?: string;
    a?: Vec2;
    b?: Vec2;
    /** The door finder's second round (DR-3.2): the wall lines across a door symbol's opening (item keys). */
    across?: string[];
  };
}

/** out/report.json (build) -> versions/<n>/source/build-report.json, floors[<key>]: the keys the new rule adds to a
 *  floor's report (rooms milestone, R-12.3, R-12.4; absent with the old rule). The lists' rows are the builder's. */
export interface FloorReportRooms {
  rooms?: { spaces: number; named: number; shapes: number; open: unknown[]; several: unknown[] };
  slab?: { ring: number; terraces: number; old: number; plate: number; holes: unknown[]; unfloored: unknown[]; closings: unknown[]; dropped: unknown[] };
  stairways?: unknown[];
  stairClash?: unknown[];
}

/** out/diff.json (build): this build against the previous build of the draft and against the latest version (U-12.4),
 *  compared in sheet coordinates (model + offset + sheetShift); outlines below are in the floor's sheet metres. */
export interface BuildDiff {
  format: 'build-diff/1';
  against: { kind: 'previous-run' | 'version'; ref: string; diff: DiffBody }[];
}
export interface DiffBody {
  counts: Record<FloorKey, Record<string, [number, number]>>;
  partsAdded: { floor: FloorKey; kind: PartKind; o: Vec2[] }[];
  partsRemoved: { floor: FloorKey; kind: PartKind; o: Vec2[] }[];
  openingsAdded: { floor: FloorKey; id: string; kind: string; a: Vec2; b: Vec2 }[];
  openingsRemoved: { floor: FloorKey; id: string; kind: string; a: Vec2; b: Vec2 }[];
  openingsChanged: { floor: FloorKey; id: string; field: string; before: unknown; after: unknown }[];
  furnitureByKind: Record<string, [number, number]>;
  roomsAdded: string[];
  roomsRemoved: string[];
}

/** out/pieces.json (build) -> versions/<n>/source/pieces.json: each furniture piece's own block placement, kept for
 *  placing real models later (plan 2.5; furniture_test/bank_furnished/analysis.md). Not read by the viewer. */
export interface FurniturePlacements {
  format: 'furniture-placements/1';
  pieces: {
    /** The model's furniture id. */
    id: string;
    floor: FloorKey;
    source: Sha1;
    /** Nested key of the INSERT; null for a piece made of loose lines. */
    key: string | null;
    block: string | null;
    family: string | null;
    elementId: string | null;
    /** Sheet m of the INSERT's insertion point; null for loose lines. */
    ins: Vec2 | null;
    /** The INSERT's world turn (deg) and world scale factors incl. sign. */
    rot: number | null;
    sx: number | null;
    sy: number | null;
    /** sx * sy < 0 on the INSERT itself. Always false in a Revit export: Revit draws a flipped instance into the block
     *  definition, which only drawnVariant shows. null for loose lines. */
    insertMirrored: boolean | null;
    /** The piece's drawing against its family's first piece (U-11.7, a port of block_variants.py): 'same', mirrored in x
     *  or y, or turned 180 degrees. null: loose lines, a family of one, or not computed in this milestone. */
    drawnVariant: 'same' | 'mirrorX' | 'mirrorY' | 'turned180' | null;
    /** The box's own turn in the model (0 - 180). */
    boxRot: number;
  }[];
}

/** out/openings.json (build) -> versions/<n>/source/openings.json: the detector's full records per floor, with the
 *  model's opening id each became (null: refused or fixed to 'none'). */
export interface OpeningsFile {
  format: 'openings/1';
  floors: Record<FloorKey, { record: Record<string, unknown>; modelId: string | null; fix: number | null }[]>;
}

// =====================================================================================================================
// 5. API bodies and responses (models_upload.py; the generated client in apps/web/src/api/generated is the web app's
//    source for these). Every URL is root-relative and comes from the API: the web app never builds an API path.
// =====================================================================================================================

export interface NewProjectRequest {
  name: string;
  shortName?: string | null;
  projectNo?: string | null;
  /** An existing office id, or null. */
  office?: string | null;
  /** A new office's name (creates it); ignored when office is given. */
  newOfficeName?: string | null;
  /** Wanted id, 2 - 40 characters (Windows path length, U-4.1); derived from the name when absent (U-13.3). */
  id?: string | null;
}

export interface OfficeInfo { id: string; name: string; layers: number; updatedAt: string }
export interface OfficeList { offices: OfficeInfo[] }

export interface UploadRequest { projectId: string; fileName: string; bytes: number }
export interface UploadSession {
  id: string;
  projectId: string;
  fileName: string;
  bytes: number;
  partBytes: number;
  parts: number;
  received: number[];
  expiresAt: string;
  /** partUrls[i] is part i + 1. */
  partUrls: string[];
  completeUrl: string;
  url: string;
}
export interface UploadPartResult { part: number; bytes: number }
export interface SourceFile { sha1: Sha1; name: string; bytes: number; kind: SourceKind; formatVersion: string | null; uploadedAt: string }

export interface NewBuildRequest {
  /** null: the sources of the version or build named by `from` (a rebuild of the same files). */
  sources: Sha1[] | null;
  /** Where the starting settings come from; default: the latest version (when it has project-data.json), else none. */
  from?: { kind: 'none' } | { kind: 'latest' } | { kind: 'version'; version: number } | { kind: 'build'; build: string } | null;
}

export interface RunStepInfo { name: string; label: string; status: 'waiting' | 'running' | 'done' | 'failed' | 'skipped'; seconds: number | null; note: string }
export interface RunInfo {
  id: string;
  kind: RunKind;
  status: RunStatus;
  step: string | null;
  progress: number;
  steps: RunStepInfo[];
  /** The last 50. */
  messages: { at: string; level: 'info' | 'warn' | 'error'; text: string }[];
  error: { code: string; message: string; step: string | null } | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** Cancel was asked and the run has not stopped yet: the UI shows "Stopping..." (U-3.4). */
  cancelRequested: boolean;
  /** prepare only: the sources it reads (null: all). */
  only: Sha1[] | null;
}

export interface BuildSourceInfo {
  sha1: Sha1;
  name: string;
  bytes: number;
  kind: SourceKind;
  /** null until the prepare run has read it. */
  conversion: { verdict: ConversionVerdict; notes: string[]; lostInModelSpace: number } | null;
  units: { declared: Units | null; used: Units; verdict: string; note: string } | null;
  urls: { conversion: string; drawing: string; plan: string } | null;
}

export interface BuildResultInfo {
  runId: string;
  finishedAt: string;
  /** The settings changed since this run: Save is refused until it runs again. */
  stale: boolean;
  settingsRevision: number;
  counts: VersionCounts;
  floors: { key: FloorKey; name: string; level: number; parts: number; openings: Record<'door' | 'window' | 'passage', number>; furniture: number; rooms: number }[];
  flags: { total: number; check: number; byKind: Record<string, number> };
  stamp: string;
  presentation: Record<string, unknown>;
  urls: { model: string; stages: string; overlay: string; diff: string; topview: string; maxScript: string };
  seconds: Record<string, number>;
  /** The door finder's second round (DR-3.1.4): the door finder the run used, from its spec ('v1' when the spec names
   *  none); null before a run. */
  doorFinder?: 'v1' | 'v2' | null;
  /** Step FV (FV-3.7): how many light fittings the run read (the model's `lights`); absent when none were read. */
  lights?: number | null;
}

export interface BuildSummary {
  id: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
  status: 'open' | 'saved';
  savedVersion: number | null;
  sourceNames: string[];
  runStatus: RunStatus | null;
  url: string;
}
export interface BuildList { builds: BuildSummary[] }

export interface BuildDetail extends BuildSummary {
  sources: BuildSourceInfo[];
  /** null only when asked with withSettings=false (the 1 s poll, U-14.2). */
  settings: BuildSettings | null;
  settingsRevision: number;
  /** BuildRecord.layersReviewedAt. */
  layersReviewedAt: string | null;
  /** Empty until the prepare run is done. */
  suggestions: Record<string, LayerSuggestion>;
  /** The run going now, else the last one. */
  run: RunInfo | null;
  /** The last finished build run, or null. */
  result: BuildResultInfo | null;
  urls: { settings: string; run: string; cancel: string; save: string };
}

export interface BuildSettingsUpdate {
  settings: BuildSettings;
  /** true from the Layers step's saves: sets BuildRecord.layersReviewedAt once (U-8.3). */
  layersReviewed?: boolean | null;
}
export interface RunBuildRequest { }
export interface CancelBuildRequest { }
export interface SaveBuildRequest {
  /** 1 - 200 characters. */
  label: string;
  /** Copy the latest version's saved furniture heights for the kinds that still exist (default true). */
  carryHeights: boolean;
  /** Remember the layer roles for the build's office (default true). */
  rememberMapping: boolean;
}
