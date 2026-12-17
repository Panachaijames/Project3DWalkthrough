// A mock of the API (DESIGN.md 10.2) over the typed fixtures, for the web app's tests: the same routes, JSON shapes
// (the generated types), error bodies and download headers as the real API, with the saved heights kept in memory
// (PUT semantics of 10.2: kinds of the model only, whole mm 10 - 5000, values equal to the model's dropped, revision + 1).
// The furniture CSV is a fixture: the prototype's CSV with no saved heights, the typed golden when the saved heights are
// exactly the golden's (fixtures/csv), else a 500 (`mock_no_golden`, so a test never reads a made-up CSV). The offline
// HTML is a stand-in page that carries the offline payload (DESIGN.md 16: format, project, version, model, stages,
// pictures, overrides; `<` escaped) but no viewer.
// Adapters: server.ts (HTTP, behind the Vite proxy: the Playwright specs) and fetch.ts (vitest's fetch).
// The upload milestone (docs/upload/DESIGN.md U-13.1, WORK_BREAKDOWN U6) adds createProject, listOffices, the uploads and
// the builds (builds.ts): projects made in memory (no version until a build is saved) and versions saved from builds.
// The deletes of 12 Nov 2026 (docs/contract-issues/DEL.md): deleteProject and deleteVersion as the API answers them (204;
// 404; 409 only_version; 409 busy while a draft of the project has a run queued or running); a deleted version's number
// is never given again.
// Step BX (docs/boxes/DESIGN.md 3.2, 4, 6.2; docs/contract-issues/BX.md 1): the deleted furniture boxes are kept with the
// heights, as the API keeps them: a PUT's `pieceEdits` replaces them (left out or null: kept), refused as the API refuses
// (FastAPI's 422 for a malformed edit, 422 invalid_piece_edits for an id that is not a piece of the model), `removed:
// false` and `{}` dropped, closed (what stands on a deleted piece goes with it) and in the CSV order; every answer carries
// `pieceEdits` ({} when none). The downloads leave them out: the CSV is its golden without their rows, the Max script the
// stored file without their furnBox lines and with the API's line-3 comment (piece_edits.filter_max_script), the offline
// stand-in's overrides carry them (absent when none, as the store's file).
// Step BE (docs/boxes/BE-DESIGN.md BE-3, BE-7; the staff-app step BE3): every furniture edit is kept with the heights
// (mock-api/edits.ts: the PUT's shape, its checks, 422 invalid_furniture_edits, the body rule of an older tab, the
// normalised record; every answer carries pieceEdits and the five other keys when not empty; heights of added kinds are
// taken); the 3ds Max download is the stored script with the Send to walkthrough additions B (BE-5.2 B, mirrored from
// services/api/walkthrough_api/max_send_block.py, whose MAXScript template it reads) and then BX's filter for deleted
// boxes; with any other edit (or a saved height, which the API's script carries in its spinners) the CSV and the 3ds Max
// script have no golden here (500 mock_no_golden: the API's max_edits.py and the derived view are BE2's); the offline
// stand-in carries the whole record; POST .../furniture-max-send answers with mock-api/maxSend.ts's simple reader.
// Step FV (docs/fv/FV-DESIGN.md FV-2.5, FV-2.7): the furniture library's routes (mock-api/library.ts); the record's
// modelChoices kept and checked as the API does (mock-api/edits.ts); GET .../placements answers what a test set with
// setPlacements (else 404 no_placements).
// Step FV (FV-4, FV-5, M2b): the record's `looks` and `views` are kept beside it and answered (the version detail's overrides, the
// offline stand-in's), checked as the API's fv_scene does (mock-api/edits.ts: left out keeps, {} / [] clears; 422
// invalid_furniture_edits, after the request model's own 422s); a version WITHOUT furniture takes a PUT that saves them only
// (heights empty, no furniture member, looks or views sent: the API's scene_only_body; any other body is still 404 no_furniture);
// setScene sets them directly. The mock has no 412 on
// this PUT (If-Match is read only for an id the record once held) unless a test turns `strictIfMatch` on (step FV, M3c).
// Step FV (FV-3.4, FV-3.6, M3c): the record's `finishes` and `light` go the same way (left out keeps, an object replaces, an explicit
// null REMOVES; checked as fv_scene's canonical_finishes / canonical_light: mock-api/edits.ts, the finish keys against the mock
// library's finishes now); a version without furniture takes a PUT whose scene members are finishes or light too; every answer, the
// version detail's overrides, the 412's details (strictIfMatch) and the offline stand-in carry them; GET .../finish-surfaces answers
// what a test set with setSurfaces (else 404 no_rooms); the version's rooms are not computed by the mock.
// Step FV (FV-3.7, M6b): `lightKindEdits` (staff's colour, name and height of a kind of light fitting) goes the same way: left out keeps,
// an object replaces, null (or {}) removes; checked as fv_lights does (mock-api/edits.ts checkLightKindEdits: the keys against the
// version model's `lightKinds`, so a version without fittings refuses any entry); answered, carried by the 412's details and
// the offline stand-in like the other members.
import type {
  AssetInfo,
  FinishSurfaces,
  HeightOverrides,
  Placements,
  ProjectDetail,
  ProjectList,
  ProjectSummary,
  VersionCounts,
  VersionDetail,
  VersionSummary,
} from '../../src/api/generated/types.gen';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { BuiltModel, FurnitureEdits, HeightMap, PieceEditMap } from '../../../../packages/viewer/src/contracts';
import { createUploadMock, type UploadMock } from './builds';
import { beyondDeletions, checkPut, checkScene, kindKeys, MORE_KEYS, sceneOnlyBody, shapeProblem, type MockRecord, type MockScene } from './edits';
import { APP_DIR, MOCK_VERSIONS, readBytes, readJson, sha1, type MockVersionSource } from './fixtures';
import { createHostingMock, type HostingMock } from './hosting';
import { createLibraryMock, type LibraryMock } from './library';
import { readMaxSendMock } from './maxSend';
import { error, file, json, JSON_TYPE, noContent, type MockRequest, type MockResponse } from './http';

export type { MockRequest, MockResponse } from './http';

interface SavedHeights {
  heights: HeightMap; pieceEdits: PieceEditMap; revision: number; updatedAt: string | null;
  /** Step BE: the five other members of the record (each absent when empty). */
  more: Omit<MockRecord, 'pieceEdits'>;
  /** Step FV: the looks and views (each absent when empty). */
  scene: MockScene;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The ids `ids` delete in `m`, closed (a piece whose `on` names a deleted one goes too) and in the CSV order (step BX). */
export function closedEdits(m: BuiltModel, ids: Iterable<string>): PieceEditMap {
  const pieces = m.furniture ?? [];
  const standing = new Map<string, string[]>();
  for (const p of pieces) if (p.on) standing.set(p.on, [...(standing.get(p.on) ?? []), p.id]);
  const out = new Set(ids);
  const todo = [...out];
  while (todo.length) for (const c of standing.get(todo.pop()!) ?? []) if (!out.has(c)) { out.add(c); todo.push(c); }
  const floor = new Map(m.floors.map((f, i) => [f.key, i]));
  const kind = new Map((m.furnitureKinds ?? []).map((k, i) => [k.key, i]));
  const rank = (id: string): [number, number, string] => {
    const p = pieces.find(q => q.id === id);
    return p ? [floor.get(p.floor) ?? floor.size, kind.get(p.kind) ?? kind.size, id] : [floor.size + 1, kind.size + 1, id];
  };
  const sorted = [...out].sort((a, b) => {
    const [fa, ka, ia] = rank(a), [fb, kb, ib] = rank(b);
    return fa - fb || ka - kb || (ia < ib ? -1 : ia > ib ? 1 : 0);
  });
  return Object.fromEntries(sorted.map(id => [id, { removed: true as const }]));
}

/**
 * The stored 3ds Max script without the furnBox lines of the removed ids, and the comment naming their Max objects as the
 * new line 3 (the API's piece_edits.filter_max_script, byte for byte); null when an id has not exactly one line.
 */
export function filterMaxScript(script: Buffer, prefix: string, removed: readonly string[]): Buffer | null {
  const want = new Set(removed);
  if (!want.size) return script;
  const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const line = new RegExp(`^    ${esc}_furnBox "[^"]*" "([^"]*)" \\d+ "([^"]*)" `);
  const lines = script.toString('latin1').split('\n');
  const kept: string[] = [], names: string[] = [], seen = new Map<string, number>();
  for (const text of lines) {
    const m = line.exec(text);
    if (m && want.has(m[2]!)) {
      seen.set(m[2]!, (seen.get(m[2]!) ?? 0) + 1);
      names.push(m[1]!);
      continue;
    }
    kept.push(text);
  }
  if ([...want].some(id => seen.get(id) !== 1)) return null;
  const n = names.length;
  const listed = names.slice(0, 30).join(', ') + (n > 30 ? `, and ${n - 30} more` : '');
  const comment = `-- ${n} furniture box${n !== 1 ? 'es' : ''} deleted in the walkthrough app ${n !== 1 ? 'are' : 'is'} left out: ${listed}`;
  kept.splice(Math.min(2, kept.length), 0, comment + (lines[0]?.endsWith('\r') ? '\r' : ''));
  return Buffer.from(kept.join('\n'), 'latin1');
}

/**
 * The Send to walkthrough additions B (BE-5.2 B): the stored script with the API's four insertions, from the MAXScript
 * template of services/api/walkthrough_api/max_send_block.py (read once; SEND_BLOCK, the anchors and the lines are the same
 * as there); null when an anchor is not there exactly once (the API answers 500 store_error then).
 */
export function addSend(script: Buffer, prefix: string, project: string, version: number, modelSha1: string, stamp: string): Buffer | null {
  const t = sendTemplate();
  const text = script.toString('latin1');
  if (!text.endsWith('\r\n')) return null;
  const lines = text.slice(0, -2).split('\r\n');
  const one = (line: string) => { const at = lines.flatMap((x, i) => (x === line ? [i] : [])); return at.length === 1 ? at[0]! : -1; };
  if (lines.some(x => x.startsWith(`fn ${prefix}_wtSend`) || x.startsWith(`global ${prefix}_wtInfo`))) return null;
  const fnAt = one(`fn ${prefix}_furnAll =`);
  if (fnAt < 0 || lines[fnAt + 1] !== '(') return null;
  const closeAt = lines.findIndex((x, i) => i > fnAt + 1 && x === ')');
  const fapAt = one(t.fap);
  const dialogAt = one(`createDialog ${prefix}_UI`);
  if (closeAt < 0 || fapAt < 0 || dialogAt < 1 || lines[dialogAt - 1] !== ')' || !(fnAt < closeAt && closeAt < fapAt && fapAt < dialogAt - 1)) return null;
  const info = `#("${project}", ${version}, "${modelSha1}", "${stamp}")`;
  const block = t.block.replaceAll('__WTINFO__', info).replaceAll('__PX__', prefix).split('\n');
  const out = [...lines.slice(0, fnAt), ...block, ...lines.slice(fnAt, closeAt), t.mark.replaceAll('__PX__', prefix), ...lines.slice(closeAt, fapAt + 1),
    t.button, ...lines.slice(fapAt + 1, dialogAt - 1), t.handler.replaceAll('__PX__', prefix), ...lines.slice(dialogAt - 1)];
  return Buffer.from(out.join('\r\n') + '\r\n', 'latin1');
}

let templateCache: { block: string; mark: string; button: string; handler: string; fap: string } | null = null;
/** max_send_block.py's SEND_BLOCK and its four lines, read from the API's source (Python raw strings, read as they are). */
function sendTemplate() {
  if (templateCache) return templateCache;
  const py = readFileSync(path.join(APP_DIR, 'services', 'api', 'walkthrough_api', 'max_send_block.py'), 'utf8').replace(/\r\n/g, '\n');
  const block = /\nSEND_BLOCK = r'''([\s\S]*?)'''\n/.exec(py)?.[1];
  const line = (name: string) => new RegExp(`\\n${name} = '([^'\\n]*)'\\n`).exec(py)?.[1];
  const [mark, button, handler, fap] = [line('MARK_LINE'), line('BUTTON_LINE'), line('HANDLER_LINE'), line('FAP_LINE')];
  if (!block || !mark || !button || !handler || !fap) throw new Error('mock API: max_send_block.py has no SEND_BLOCK or anchor lines');
  templateCache = { block, mark, button, handler, fap };
  return templateCache;
}

/** The CSV without the rows of the removed ids (the golden minus rows: the other rows do not change, BX 4). */
export function csvWithout(csv: Buffer, removed: readonly string[]): Buffer {
  if (!removed.length) return csv;
  const ids = new Set(removed);
  const rows = csv.toString('utf8').split('\r\n');
  return Buffer.from(rows.filter((row, i) => i === 0 || !ids.has(row.slice(0, row.indexOf(',')))).join('\r\n'), 'utf8');
}

export interface MockApi {
  handle(req: MockRequest): MockResponse;
  /** Every request handled, in order. */
  readonly requests: MockRequest[];
  /** The saved heights (and deleted boxes) of a version (a copy). */
  saved(projectId: string, version: number): HeightOverrides;
  /**
   * Sets the saved heights directly (as if saved earlier); with `pieceEdits`, the deleted boxes too (closed, ordered);
   * step BE: with `more`, the five other members (normalised as a PUT would; `pieceEdits` may then hold kinds, names
   * and places too).
   */
  setSaved(projectId: string, version: number, heights: HeightMap, pieceEdits?: PieceEditMap, more?: Omit<FurnitureEdits, 'pieceEdits'>): void;
  /**
   * Step FV: sets the saved scene edits directly (looks, views, (M3c) finishes and light and (M6b) lightKindEdits: as if saved earlier; checked as a PUT
   * checks them, a problem throws; the furniture record and the heights stay; a member left out is none), revision + 1.
   */
  setScene(projectId: string, version: number, scene: MockScene): void;
  /**
   * Step FV (M3c): when true, a furniture PUT whose If-Match names another revision than the saved one answers 412 revision_conflict
   * with the live record as details (revision, heights, pieceEdits, the furniture members, looks, finishes, light, lightKindEdits, views, updatedAt),
   * as the API does. Default false: the mock then reads If-Match only for an id the record once held (as before).
   */
  strictIfMatch: boolean;
  /**
   * Step FV (M3c): a version's finish surfaces, which getFinishSurfaces answers (format finish-surfaces/1); null or never set: 404
   * no_rooms, as for a version without rooms (built before 11 Nov) or whose surfaces a test did not set.
   */
  setSurfaces(projectId: string, version: number, surfaces: FinishSurfaces | null): void;
  /**
   * Step FV (M6b): serves another model file for one version of this mock (a path to a BuiltModel JSON, e.g. the bank's with `lights` and
   * `lightKinds` added: no fixture model has fittings); null puts the fixture back. Every read of the version's model (the raw route,
   * the PUT's checks, the downloads) follows it; the stamp is the new file's.
   */
  setModelFile(projectId: string, version: number, file: string | null): void;
  /** Projects as the list returns them (newest first). */
  list(): ProjectSummary[];
  project(projectId: string): ProjectDetail | null;
  version(projectId: string, version: number): VersionDetail | null;
  /** The source of a version (its fixture files). */
  source(projectId: string, version: number): MockVersionSource | null;
  /** The upload milestone's routes and their state (uploads, sources, builds, offices). */
  readonly uploads: UploadMock;
  /** Hosting (step H2): the session routes (sign-in OFF unless a test turns it on) and the client links. */
  readonly hosting: HostingMock;
  /** Step FV: the furniture library's routes (mock-api/library.ts) and their state (models, blobs, the revision). */
  readonly library: LibraryMock;
  /**
   * Step FV: a version's block placements, which getPlacements answers (format model-placements/1); null or never set: 404
   * no_placements, as for a version built before 9 Nov or seeded.
   */
  setPlacements(projectId: string, version: number, pieces: Placements['pieces'] | null): void;
}

interface CreatedProject { id: string; name: string; shortName: string; projectNo: string | null; createdAt: string }

/** The Max script's attachment name, as the API gives it: the stored name with the version (Bangkok_Bank_Sampeng_v2.ms). */
const maxScriptName = (stored: string, version: number) => {
  const dot = stored.lastIndexOf('.');                    // Python's Path stem + suffix (views.max_script_file_name)
  return dot > 0 ? `${stored.slice(0, dot)}_v${version}${stored.slice(dot)}` : `${stored}_v${version}`;
};
const enc = (s: string) => Buffer.from(s, 'utf8');
/** The day the builder began to write block placements (9 Nov 2026): a version with placements is not older (see createdOf). */
const PLACEMENTS_FROM = '2026-11-09T00:00:00Z';

const countsOf = (m: BuiltModel): VersionCounts => ({
  floors: m.floors.length,
  parts: m.parts.length,
  openings: m.openings.length,
  furniture: (m.furniture ?? []).length,
  furnitureKinds: (m.furnitureKinds ?? []).length,
  rooms: m.rooms.length,
});

export function createMockApi(): MockApi {
  const requests: MockRequest[] = [];
  let strictIfMatch = false;
  const saved = new Map<string, SavedHeights>();
  const updated = new Map<string, string>();   // projectId -> a later save's time
  const keyOf = (id: string, n: number) => `${id}/${n}`;
  const modelOf = (s: MockVersionSource) => readJson(s.model) as BuiltModel;
  const stampOf = (s: MockVersionSource) => s.stamp ?? sha1(readBytes(s.model)).slice(0, 12);
  const added: MockVersionSource[] = [];
  const modelFiles = new Map<string, string>();                  // step FV (M6b): `${projectId}/${n}` -> another model file (setModelFile)
  const created = new Map<string, CreatedProject>();
  const deletedProjects = new Set<string>();                     // seeded (fixture) projects deleted
  const deletedVersions = new Set<string>();                     // `${projectId}/${n}`
  const everyVersion = () => [...MOCK_VERSIONS.filter(v => !deletedProjects.has(v.projectId)), ...added]
    .map((v): MockVersionSource => {
      const file = modelFiles.get(keyOf(v.projectId, v.version));
      if (!file) return v;
      const { stamp: _stamp, ...rest } = v;          // the stamp of the fixture is not the new file's
      return { ...rest, model: file };
    });
  const allVersions = () => everyVersion().filter(v => !deletedVersions.has(keyOf(v.projectId, v.version)));
  const source = (id: string, n: number) => allVersions().find(v => v.projectId === id && v.version === n) ?? null;
  const versionsOf = (id: string) => allVersions().filter(v => v.projectId === id).sort((a, b) => a.version - b.version);
  const savedOf = (id: string, n: number): SavedHeights => saved.get(keyOf(id, n)) ?? { heights: {}, pieceEdits: {}, more: {}, scene: {}, revision: 0, updatedAt: null };
  const recordOf = (sv: SavedHeights): MockRecord => ({ ...(Object.keys(sv.pieceEdits).length ? { pieceEdits: sv.pieceEdits } : {}), ...sv.more });
  const overridesOf = (id: string, n: number): HeightOverrides => {
    const s = savedOf(id, n);
    return {
      heights: { ...s.heights }, pieceEdits: JSON.parse(JSON.stringify(s.pieceEdits)) as PieceEditMap,
      ...(JSON.parse(JSON.stringify(s.more)) as Omit<MockRecord, 'pieceEdits'>),
      ...(JSON.parse(JSON.stringify(s.scene)) as MockScene), revision: s.revision, updatedAt: s.updatedAt,
    };
  };
  /** Stores a checked record (the pieceEdits map always there, {} when none; the five each when not empty); the scene stays unless one is given. */
  const store = (id: string, n: number, heights: HeightMap, r: MockRecord, revision: number, updatedAt: string | null, scene?: MockScene) => {
    const { pieceEdits = {}, ...more } = r;
    saved.set(keyOf(id, n), { heights, pieceEdits, more, scene: scene ?? savedOf(id, n).scene, revision, updatedAt });
  };

  /**
   * When the version was made, as the page reads it: a version a test gave block placements (setPlacements) was made by a build that
   * wrote them, so it is not dated before 9 Nov 2026 (the page does not ask a version made before for them: FVR, FVI item 3).
   */
  const createdOf = (s: MockVersionSource): string =>
    placements.has(keyOf(s.projectId, s.version)) && s.createdAt < PLACEMENTS_FROM ? PLACEMENTS_FROM : s.createdAt;

  function versionSummary(s: MockVersionSource): VersionSummary {
    const m = modelOf(s);
    return {
      version: s.version,
      label: s.label,
      createdAt: createdOf(s),
      stamp: stampOf(s),
      sourceKind: s.sourceKind,
      counts: countsOf(m),
      hasStages: s.stages !== null,
      hasMaxScript: s.maxScript !== null,
      hasFurniture: (m.furniture ?? []).length > 0,
      url: `/api/projects/${s.projectId}/versions/${s.version}`,
    };
  }

  function versionDetail(s: MockVersionSource): VersionDetail {
    const m = modelOf(s);
    const sum = versionSummary(s);
    const base = sum.url;
    const assets: AssetInfo[] = s.pictures.map(p => {
      const b = readBytes(p.file);
      return { name: p.name, role: 'plan-picture', floor: p.floor, mediaType: 'image/png', bytes: b.length, sha1: sha1(b), url: `${base}/assets/${p.name}` };
    });
    if (s.thumbnail) {
      const b = readBytes(s.thumbnail);
      assets.push({ name: 'topview.png', role: 'thumbnail', floor: null, mediaType: 'image/png', bytes: b.length, sha1: sha1(b), url: `${base}/assets/topview.png` });
    }
    return {
      ...sum,
      projectId: s.projectId,
      modelSha1: sha1(readBytes(s.model)),
      stampSource: s.stampSource,
      floors: m.floors.map(f => ({ key: f.key, name: f.name, level: f.level })),
      urls: { model: `${base}/model`, stages: s.stages ? `${base}/stages` : null },
      assets,
      downloads: {
        maxScript: s.maxScript ? { url: `${base}/downloads/max-script`, fileName: maxScriptName(s.maxScript.name, s.version), mediaType: 'text/plain; charset=utf-8' } : null,
        furnitureCsv: sum.hasFurniture
          ? { url: `${base}/downloads/furniture-csv`, fileName: `${m.photoName}_furniture_list.csv`, mediaType: 'text/csv; charset=utf-8' }
          : null,
        offlineHtml: { url: `${base}/downloads/offline-html`, fileName: `${s.projectId}-v${s.version}.html`, mediaType: 'text/html; charset=utf-8' },
      },
      presentation: readJson(s.presentation) as Record<string, unknown>,
      overrides: overridesOf(s.projectId, s.version),
    };
  }

  function projectSummary(id: string): ProjectSummary | null {
    const vs = versionsOf(id);
    const first = vs[0];
    const latest = vs[vs.length - 1];
    const made = created.get(id);
    if (!first || !latest) {
      if (!made) return null;
      // a project made by createProject, before its first version (U-14.1)
      return {
        id, name: made.name, shortName: made.shortName, projectNo: made.projectNo, sourceKind: 'cad', floors: [],
        furnitureCount: 0, openingsCount: 0, stamp: '', latestVersion: 0, versionCount: 0,
        createdAt: made.createdAt, updatedAt: updated.get(id) ?? made.createdAt, thumbnailUrl: null, url: `/api/projects/${id}`,
      };
    }
    const m = modelOf(latest);
    const later = updated.get(id);
    return {
      id,
      name: made?.name ?? latest.projectName ?? m.project,
      shortName: made?.shortName ?? latest.shortName ?? m.shortName,
      projectNo: made ? made.projectNo : latest.projectNo !== undefined ? latest.projectNo : m.projectNo ?? null,
      sourceKind: latest.sourceKind,
      floors: m.floors.map(f => ({ key: f.key, name: f.name, level: f.level })),
      furnitureCount: (m.furniture ?? []).length,
      openingsCount: m.openings.length,
      stamp: stampOf(latest),
      latestVersion: latest.version,
      versionCount: vs.length,
      createdAt: made?.createdAt ?? first.createdAt,
      updatedAt: later && later > latest.createdAt ? later : latest.createdAt,
      thumbnailUrl: latest.thumbnail ? `/api/projects/${id}/thumbnail` : null,
      url: `/api/projects/${id}`,
    };
  }

  const projectIds = () => [...new Set([...allVersions().map(v => v.projectId), ...created.keys()])];
  const list = () => projectIds().map(projectSummary).filter((p): p is ProjectSummary => !!p)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  const project = (id: string): ProjectDetail | null => {
    const p = projectSummary(id);
    return p ? { ...p, versions: versionsOf(id).map(versionSummary) } : null;
  };

  function putHeights(s: MockVersionSource, body: string | null | undefined, ifMatch?: string): MockResponse {
    const m = modelOf(s);
    // step FV (M2b): a version without furniture takes only a body that saves looks and views (the API's scene_only_body)
    const noFurniture = !(m.furniture ?? []).length;
    let parsed: unknown;
    let undecodable = false;
    try { parsed = JSON.parse(body ?? ''); } catch { undecodable = true; }
    if (noFurniture && (undecodable || !sceneOnlyBody(parsed))) return error(404, 'no_furniture', 'This version has no furniture.');
    if (undecodable) return json(422, { detail: [{ loc: ['body'], msg: 'JSON decode error', type: 'json_invalid' }] });
    const heights = (parsed as { heights?: unknown } | null)?.heights;
    if (!heights || typeof heights !== 'object' || Array.isArray(heights)) {
      return json(422, { detail: [{ loc: ['body', 'heights'], msg: 'Field required', type: 'missing' }] });
    }
    // step BX / BE: the furniture edits, as the request model reads them (left out or null: the saved ones stay)
    const shape = shapeProblem(parsed as Record<string, unknown>);
    if (shape) return json(422, { detail: [shape] });
    const prev = savedOf(s.projectId, s.version);
    // step FV (M3c): a stale If-Match is 412 before anything else, as the API's (only when a test asks for it: strictIfMatch)
    if (strictIfMatch && ifMatch !== undefined && ifMatch !== `"${prev.revision}"`) {
      return error(412, 'revision_conflict', `The saved heights are at revision ${prev.revision}, not the one If-Match names: they were changed elsewhere.`,
        overridesOf(s.projectId, s.version) as unknown as Record<string, unknown>);
    }
    const materialKeys = new Set(library.materials().map(x => x.key));
    if (noFurniture) {                                 // scene edits only: no heights, no record to check
      const sceneChecked = checkScene(m, prev.scene, parsed as Record<string, unknown>, materialKeys);
      const refused = sceneRefusal(sceneChecked);
      if (refused) return refused;
      const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      store(s.projectId, s.version, {}, {}, prev.revision + 1, stamp, sceneChecked.scene);
      updated.set(s.projectId, stamp);
      return json(200, overridesOf(s.projectId, s.version));
    }
    // as the API since the review BER (R4-3): an If-Match naming the saved revision takes back an id the record once held
    const checked = checkPut(m, recordOf(prev), parsed as Record<string, unknown>, ifMatch === `"${prev.revision}"`);
    // heights: kinds of the model, or (step BE) of the record's added kinds
    const kinds = kindKeys(m, checked.record);
    const unknownKinds: string[] = [];
    const outOfRange: string[] = [];
    const out: HeightMap = {};
    for (const [k, v] of Object.entries(heights as Record<string, unknown>)) {
      if (!kinds.has(k)) { unknownKinds.push(k); continue; }
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 10 || v > 5000) { outOfRange.push(k); continue; }
      if (v !== kinds.get(k)) out[k] = v;
    }
    if (unknownKinds.length || outOfRange.length) {
      return error(422, 'invalid_heights', 'Every key must be a furniture kind of the model and every value a whole number of mm, 10 - 5000.',
        { unknownKinds, outOfRange });
    }
    if (checked.unknownIds.length) {
      const shown = checked.unknownIds.slice(0, 20);
      return error(422, 'invalid_piece_edits', `not a furniture piece of the model: ${shown.join(', ')}${checked.unknownIds.length > 20 ? ` and ${checked.unknownIds.length - 20} more` : ''}`,
        { unknownIds: shown, count: checked.unknownIds.length });
    }
    if (checked.problems.length) {
      return error(422, 'invalid_furniture_edits', `The furniture edits are not valid: ${checked.problems[0]}${checked.problems.length > 1 ? ` and ${checked.problems.length - 1} more` : ''}`,
        { problems: checked.problems.slice(0, 20), count: checked.problems.length });
    }
    // step FV (M2b): after the record's and the choices' checks, looks and then views (each its own 422)
    const sceneChecked = checkScene(m, prev.scene, parsed as Record<string, unknown>, materialKeys);
    const refused = sceneRefusal(sceneChecked);
    if (refused) return refused;
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    store(s.projectId, s.version, out, checked.record, prev.revision + 1, now, sceneChecked.scene);
    updated.set(s.projectId, now);
    return json(200, overridesOf(s.projectId, s.version));
  }

  /**
   * 422 invalid_furniture_edits for a looks, views, finishes, light or (M6b) light-kind problem (in that order, each its own), as the
   * API's _refuse: the sentence and {problems: the first 20, count}.
   */
  function sceneRefusal(c: { looksProblems: string[]; viewsProblems: string[]; finishesProblems: string[]; lightProblems: string[]; lightKindProblems: string[] }): MockResponse | null {
    for (const [what, problems] of [['looks', c.looksProblems], ['views', c.viewsProblems], ['finishes', c.finishesProblems], ['light', c.lightProblems],
      ['light kind edits', c.lightKindProblems]] as const) {
      if (!problems.length) continue;
      const shown = problems.slice(0, 20);
      return error(422, 'invalid_furniture_edits', `${what === 'light' ? 'the light values' : `the ${what}`} do not pass: ${shown.join('; ')}${problems.length > shown.length ? ` and ${problems.length - shown.length} more` : ''}`,
        { problems: shown, count: problems.length });
    }
    return null;
  }

  /** POST .../furniture-max-send (step BE): the mock's simple reader over the version's saved record. */
  function maxSend(s: MockVersionSource, body: string | null | undefined): MockResponse {
    const m = modelOf(s);
    if (!(m.furniture ?? []).length) return error(404, 'no_furniture', 'This version has no furniture.');
    let parsed: unknown;
    try { parsed = JSON.parse(body ?? ''); } catch { return json(422, { detail: [{ loc: ['body'], msg: 'JSON decode error', type: 'json_invalid' }] }); }
    const sv = savedOf(s.projectId, s.version);
    const sendVersion = (v: MockVersionSource) => ({ version: v.version, model: modelOf(v), modelSha1: sha1(readBytes(v.model)) });
    return readMaxSendMock({
      projectId: s.projectId, page: sendVersion(s), versions: versionsOf(s.projectId).map(sendVersion), record: recordOf(sv),
      heights: { ...sv.heights }, revision: sv.revision, body: parsed,
    });
  }

  function csv(s: MockVersionSource): MockResponse {
    const m = modelOf(s);
    if (!s.csv || !(m.furniture ?? []).length) return error(404, 'no_furniture', 'This version has no furniture.');
    const sv = savedOf(s.projectId, s.version), h = sv.heights, removed = Object.keys(sv.pieceEdits).filter(id => sv.pieceEdits[id]!.removed);
    const name = `${m.photoName}_furniture_list.csv`;
    if (beyondDeletions(recordOf(sv))) return error(500, 'mock_no_golden', 'The mock API has no CSV golden for kinds, names, places or added boxes (the API\'s derived view).');
    const same = (a: HeightMap, b: HeightMap) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);
    if (!Object.keys(h).length) return file(csvWithout(readBytes(s.csv.plain), removed), 'text/csv; charset=utf-8', name);
    if (same(h, s.csv.typedHeights)) return file(csvWithout(readBytes(s.csv.typed), removed), 'text/csv; charset=utf-8', name);
    return error(500, 'mock_no_golden', `The mock API has no CSV golden for the heights ${JSON.stringify(h)}.`);
  }

  function maxScript(s: MockVersionSource): MockResponse {
    if (!s.maxScript) return error(404, 'no_max_script', `Version ${s.version} has no 3ds Max script.`);
    const name = maxScriptName(s.maxScript.name, s.version);
    const m = modelOf(s);
    const stored = readBytes(s.maxScript.file);
    if (!(m.furniture ?? []).length) return file(stored, 'text/plain; charset=utf-8', name);   // no furniture: as stored
    // step BE: B, the Send to walkthrough additions, always; then BX's filter (the mock rewrites nothing else: A is the API's)
    const sv = savedOf(s.projectId, s.version);
    if (beyondDeletions(recordOf(sv)) || Object.keys(sv.heights).length) {
      return error(500, 'mock_no_golden', 'The mock API rewrites the 3ds Max script for deleted boxes only (saved heights and the other edits are the API\'s max_edits.py).');
    }
    const withSend = addSend(stored, m.maxPrefix, s.projectId, s.version, sha1(readBytes(s.model)), stampOf(s));
    if (!withSend) return error(500, 'store_error', 'the 3ds Max script does not match its model');
    const removed = Object.keys(sv.pieceEdits).filter(id => sv.pieceEdits[id]!.removed);
    if (!removed.length) return file(withSend, 'text/plain; charset=utf-8', name);
    const filtered = filterMaxScript(withSend, m.maxPrefix, removed);
    if (!filtered) return error(500, 'store_error', 'the 3ds Max script does not match its model');
    return file(filtered, 'text/plain; charset=utf-8', name);
  }

  function offlineHtml(s: MockVersionSource): MockResponse {
    const m = modelOf(s);
    const detail = versionDetail(s);
    const p = projectSummary(s.projectId)!;
    const meta = {
      format: 'walkthrough-project/1', id: p.id, name: p.name, shortName: p.shortName, projectNo: p.projectNo, sourceKind: p.sourceKind,
      createdAt: p.createdAt, updatedAt: p.updatedAt, latestVersion: p.latestVersion, versions: versionsOf(s.projectId).map(v => v.version),
    };
    const version = {
      format: 'walkthrough-version/1', projectId: s.projectId, version: s.version, label: s.label, createdAt: createdOf(s),
      sourceKind: s.sourceKind, sourceFiles: m.source, modelFormat: 'built-model/1', modelSha1: detail.modelSha1, stamp: detail.stamp,
      stampSource: s.stampSource, counts: detail.counts, floors: detail.floors, hasStages: detail.hasStages, assets: [],
      downloads: { maxScript: s.maxScript?.name ?? null, furnitureCsv: detail.hasFurniture }, presentation: detail.presentation,
    };
    const sv = savedOf(s.projectId, s.version);
    const overrides = sv.revision
      ? { format: 'walkthrough-overrides/1', heights: sv.heights, ...(Object.keys(sv.pieceEdits).length ? { pieceEdits: sv.pieceEdits } : {}), ...sv.more, ...sv.scene, revision: sv.revision, updatedAt: sv.updatedAt }
      : null;
    const pictures = Object.fromEntries(s.pictures.map(pic => [pic.floor, `data:image/png;base64,${readBytes(pic.file).toString('base64')}`]));
    const payload = `{"format":"walkthrough-offline/1","project":${JSON.stringify(meta)},"version":${JSON.stringify(version)},"model":${readBytes(s.model).toString('utf8')},`
      + `"stages":${s.stages ? readBytes(s.stages).toString('utf8') : 'null'},"pictures":${JSON.stringify(pictures)},"overrides":${JSON.stringify(overrides)}}`;
    const title = String((detail.presentation as { documentTitle?: unknown }).documentTitle ?? 'Walkthrough')
      .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
      + `<meta name="model-data" content="${detail.stamp}"><title>${title}</title></head>`
      + '<body><p>Stand-in offline file from the web tests\' mock API (no viewer in it).</p>'
      + `<script type="application/json" id="wtv-data">${payload.replaceAll('<', '\\u003c')}</script></body></html>`;
    return file(enc(html), 'text/html; charset=utf-8', `${s.projectId}-v${s.version}.html`);
  }

  const hosting: HostingMock = createHostingMock();
  const library: LibraryMock = createLibraryMock();
  const placements = new Map<string, Placements['pieces']>();     // step FV: `${projectId}/${n}` -> the block placements
  const surfaces = new Map<string, FinishSurfaces>();             // step FV (M3c): `${projectId}/${n}` -> the finish surfaces

  const uploads: UploadMock = createUploadMock({
    hasProject: id => !!project(id),
    createProject: p => {
      const t = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      created.set(p.id, { id: p.id, name: p.name, shortName: p.shortName, projectNo: p.projectNo, createdAt: t });
    },
    latestVersion: id => versionsOf(id).at(-1)?.version ?? 0,
    nextVersion: id => Math.max(0, ...everyVersion().filter(v => v.projectId === id).map(v => v.version)) + 1,
    addVersion: v => {
      added.push(v);
      updated.set(v.projectId, v.createdAt);
    },
    versionDetail: (id, n) => { const s = source(id, n); return s ? versionDetail(s) : null; },
    projectDetail: id => project(id),
    projectName: id => {
      const p = projectSummary(id);
      return p ? { name: p.name, shortName: p.shortName, projectNo: p.projectNo } : null;
    },
  });

  const BUSY = (what: string) => `Wait for the build to finish (or cancel it), then delete the ${what}.`;

  function deleteProject(id: string): MockResponse {
    const busy = uploads.busy(id);
    if (busy.length) return error(409, 'busy', BUSY('project'), { builds: busy });
    if (MOCK_VERSIONS.some(v => v.projectId === id)) deletedProjects.add(id);
    for (let i = added.length - 1; i >= 0; i--) if (added[i]!.projectId === id) added.splice(i, 1);
    for (const k of [...deletedVersions, ...saved.keys()]) if (k.startsWith(`${id}/`)) { deletedVersions.delete(k); saved.delete(k); }
    created.delete(id);
    updated.delete(id);
    uploads.dropProject(id);
    return noContent();
  }

  function deleteVersion(id: string, n: number): MockResponse {
    if (versionsOf(id).length <= 1) return error(409, 'only_version', "This is the project's only version: delete the project instead.");
    const busy = uploads.busy(id);
    if (busy.length) return error(409, 'busy', BUSY('version'), { builds: busy });
    deletedVersions.add(keyOf(id, n));
    saved.delete(keyOf(id, n));
    updated.set(id, new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
    uploads.dropSavedDraft(id, n);
    return noContent();
  }

  function handle(req: MockRequest): MockResponse {
    requests.push(req);
    const method = req.method.toUpperCase();
    const parts = req.path.replace(/\/+$/, '').split('/').slice(1).map(decodeURIComponent);   // ['api', ...]
    if (parts[0] !== 'api') return error(404, 'not_found', `No route ${req.path}.`);
    const gated = hosting.gate(req, method, parts);     // step H2: /api/session, and 401 signin_required while sign-in is on and no session
    if (gated) return gated;
    const upload = uploads.handle(req, method, parts);
    if (upload) return upload;
    const lib = library.handle(req, method, parts);     // step FV: /api/library/..., before the method gate below (it has PUT, POST and DELETE)
    if (lib) return lib;
    const [, a, id, b, n, c, d] = parts;
    const heightsRoute = parts.length === 6 && b === 'versions' && c === 'furniture-heights';
    const sendRoute = parts.length === 6 && b === 'versions' && c === 'furniture-max-send';
    const deleteRoute = a === 'projects' && (parts.length === 3 || (parts.length === 5 && b === 'versions'));
    const shareRoute = a === 'projects' && parts.length === 6 && b === 'versions' && c === 'share';     // step H2
    if (method !== 'GET' && !(method === 'PUT' && heightsRoute) && !(method === 'POST' && sendRoute) && !(method === 'DELETE' && deleteRoute)
      && !(shareRoute && (method === 'PUT' || method === 'DELETE'))) {
      return error(405, 'method_not_allowed', `${method} is not allowed here.`);
    }
    if (a === 'health' && parts.length === 2) return json(200, { status: 'ok', apiVersion: 'mock', projects: projectIds().length });
    if (a !== 'projects') return error(404, 'not_found', `No route ${req.path}.`);
    if (parts.length === 2) { const body: ProjectList = { projects: list() }; return json(200, body); }
    if (!id || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(id)) {
      return json(422, { detail: [{ loc: ['path', 'projectId'], msg: "String should match pattern '^[a-z0-9][a-z0-9-]{1,62}$'", type: 'string_pattern_mismatch' }] });
    }
    const proj = project(id);
    if (!proj) return error(404, 'project_not_found', `There is no project ${id}.`);
    if (parts.length === 3 && method === 'DELETE') return deleteProject(id);
    if (parts.length === 3) return json(200, proj);
    if (b === 'thumbnail' && parts.length === 4) {
      const latest = source(id, proj.latestVersion);
      return latest?.thumbnail ? file(readBytes(latest.thumbnail), 'image/png') : error(404, 'no_thumbnail', `Project ${id} has no thumbnail.`);
    }
    if (b !== 'versions' || !n) return error(404, 'not_found', `No route ${req.path}.`);
    const ver = Number(n);
    if (!/^\d+$/.test(n) || ver < 1) return json(422, { detail: [{ loc: ['path', 'version'], msg: 'Input should be greater than or equal to 1', type: 'greater_than_equal' }] });
    const s = source(id, ver);
    if (!s) {
      return error(404, 'version_not_found', deletedVersions.has(keyOf(id, ver)) ? `version ${ver} of '${id}' was deleted` : `Project ${id} has no version ${ver}.`);
    }
    if (parts.length === 5 && method === 'DELETE') return deleteVersion(id, ver);
    if (parts.length === 5) return json(200, versionDetail(s));
    if (c === 'model' && parts.length === 6) {
      const res = file(readBytes(s.model), JSON_TYPE);
      res.headers['x-model-stamp'] = stampOf(s);
      return res;
    }
    if (c === 'stages' && parts.length === 6) return s.stages ? file(readBytes(s.stages), JSON_TYPE) : error(404, 'no_stages', `Version ${ver} has no build replay.`);
    if (c === 'assets' && d && parts.length === 7) {
      const pic = s.pictures.find(p => p.name === d);
      if (pic) return file(readBytes(pic.file), 'image/png');
      if (d === 'topview.png' && s.thumbnail) return file(readBytes(s.thumbnail), 'image/png');
      return error(404, 'asset_not_found', `Version ${ver} has no asset ${d}.`);
    }
    if (c === 'downloads' && parts.length === 7) {
      if (d === 'max-script') return maxScript(s);
      if (d === 'furniture-csv') return csv(s);
      if (d === 'offline-html') return offlineHtml(s);
    }
    if (c === 'furniture-heights' && parts.length === 6) {
      // no furniture: the GET is 404, and so is the PUT unless it saves looks and views only (putHeights decides, step FV)
      if (!(modelOf(s).furniture ?? []).length && method !== 'PUT') return error(404, 'no_furniture', 'This version has no furniture.');
      return method === 'PUT' ? putHeights(s, req.body, req.headers?.['if-match']) : json(200, overridesOf(id, ver));
    }
    if (sendRoute) return method === 'POST' ? maxSend(s, req.body) : error(405, 'method_not_allowed', `${method} is not allowed here.`);
    if (shareRoute) return hosting.shareRoute(method, id, ver);
    if (c === 'finish-surfaces' && parts.length === 6) {            // step FV (M3c): getFinishSurfaces
      const f = surfaces.get(keyOf(id, ver));
      return f ? json(200, JSON.parse(JSON.stringify(f)) as FinishSurfaces)
        : error(404, 'no_rooms', 'This version has no rooms (built before 11 Nov 2026): a new version from the drawing gets them.');
    }
    if (c === 'placements' && parts.length === 6) {                 // step FV: getPlacements
      const p = placements.get(keyOf(id, ver));
      return p ? json(200, { format: 'model-placements/1', pieces: JSON.parse(JSON.stringify(p)) as Placements['pieces'] })
        : error(404, 'no_placements', 'This version has no block placements (built before 9 Nov 2026, or seeded).');
    }
    return error(404, 'not_found', `No route ${req.path}.`);
  }

  return {
    handle,
    requests,
    saved: (id, n) => overridesOf(id, n),
    setSaved: (id, n, heights, pieceEdits, more) => {
      const prev = savedOf(id, n);
      const s = source(id, n);
      if (more && s) {                                 // step BE: the whole record, normalised as a PUT would (a throw: a test's mistake)
        const r = checkPut(modelOf(s), {}, {
          pieceEdits: pieceEdits ?? {}, ...Object.fromEntries(MORE_KEYS.map(k => [k, more[k] ?? (k === 'addedKinds' || k === 'addedBoxes' ? [] : {})])),
          ...(more.modelChoices ? { modelChoices: more.modelChoices } : {}),                 // step FV
        });
        if (r.problems.length || r.unknownIds.length) throw new Error(`mock setSaved: ${[...r.problems, ...r.unknownIds].join('; ')}`);
        store(id, n, { ...heights }, r.record, prev.revision + 1, new Date().toISOString());
        return;
      }
      const edits = pieceEdits && s ? closedEdits(modelOf(s), Object.keys(pieceEdits).filter(k => pieceEdits[k]?.removed === true)) : prev.pieceEdits;
      saved.set(keyOf(id, n), { heights: { ...heights }, pieceEdits: edits, more: prev.more, scene: prev.scene, revision: prev.revision + 1, updatedAt: new Date().toISOString() });
    },
    setScene: (id, n, scene) => {
      const prev = savedOf(id, n);
      const s = source(id, n);
      if (!s) throw new Error(`mock setScene: no version ${n} of ${id}`);
      const checked = checkScene(modelOf(s), {}, {
        looks: scene.looks ?? null, views: scene.views ?? null, ...(scene.finishes ? { finishes: scene.finishes } : {}), ...(scene.light ? { light: scene.light } : {}),
        ...(scene.lightKindEdits ? { lightKindEdits: scene.lightKindEdits } : {}),
      }, new Set(library.materials().map(x => x.key)));
      const problems = [...checked.looksProblems, ...checked.viewsProblems, ...checked.finishesProblems, ...checked.lightProblems, ...checked.lightKindProblems];
      if (problems.length) throw new Error(`mock setScene: ${problems.join('; ')}`);
      saved.set(keyOf(id, n), { ...prev, scene: checked.scene, revision: prev.revision + 1, updatedAt: new Date().toISOString() });
    },
    list,
    project,
    version: (id, n) => { const s = source(id, n); return s ? versionDetail(s) : null; },
    source,
    uploads,
    hosting,
    library,
    get strictIfMatch() { return strictIfMatch; },
    set strictIfMatch(on: boolean) { strictIfMatch = on; },
    setModelFile: (id, n, file) => { if (file) modelFiles.set(keyOf(id, n), file); else modelFiles.delete(keyOf(id, n)); },
    setSurfaces: (id, n, f) => { if (f) surfaces.set(keyOf(id, n), JSON.parse(JSON.stringify(f)) as FinishSurfaces); else surfaces.delete(keyOf(id, n)); },
    setPlacements: (id, n, pieces) => { if (pieces) placements.set(keyOf(id, n), JSON.parse(JSON.stringify(pieces)) as Placements['pieces']); else placements.delete(keyOf(id, n)); },
  };
}
