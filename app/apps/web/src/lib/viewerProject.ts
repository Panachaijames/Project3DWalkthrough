// From the API's version detail + model + stages to the viewer's ViewerProject and ViewerOptions (DESIGN.md 15.3, 11.2).
// The page memoises the project on (projectId, version, stamp): a heights save that updates the cached version detail
// must not re-create the viewer (it already shows those heights). Step BX (docs/boxes/DESIGN.md 2.1, 6.2): the project
// carries the deleted furniture boxes (the unsent map of this browser, else the saved one), and only the version page's
// options switch the viewer's box editing on. Step BE (docs/boxes/BE-DESIGN.md BE-8.2): the project carries every
// furniture edit (pieceEdits with kinds, names and places; kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes), the
// unsent record of this browser, else the saved one, each key only when not empty. Step FV (docs/fv/FV-DESIGN.md FV-2.6,
// FV-2.8): the record's modelChoices go the same way, and the project carries the company library and the version's block
// placements (lib/viewerLibrary.ts), each only when there is one. Step FV, work order M2b (FV-4, FV-5): the record's `looks` and
// `views` (lib/sceneEdits.ts) go to the project the same way: this browser's unsaved ones (the outbox entry's `scene`), else
// the saved ones of the version detail, each key only when not empty. Work order M3c (FV-3.4, FV-3.8): the record's `finishes`
// and `light` go with them, and the project carries the version's finish surfaces (ModelsAndSurfaces.surfaces) when it has
// rooms, as it carries the library and the placements.
import {
  parseAddressOptions,
  parseBuiltModel,
  parsePresentation,
  parseReplayData,
  type FinishSurfaces,
  type FloorKey,
  type HeightMap,
  type PieceEditMap,
  type Placement,
  type ViewerLibrary,
  type ViewerOptions,
  type ViewerProject,
} from '@walkthrough/viewer';
import { apiUrl } from '../api/client';
import type { AssetInfo, HeightOverrides, VersionDetail } from '../api/generated/types.gen';
import { moreOf } from './furnitureEdits';
import { editsOf } from './heightsOutbox';
import { sceneEditsOf } from './sceneEdits';

/** The piece edits a project starts from: the viewer's map (the outbox) or the API's (read leniently). */
type StartEdits = PieceEditMap | HeightOverrides['pieceEdits'] | null;
/**
 * Step FV: the company library and the version's block placements (lib/viewerLibrary.ts), when there are some; M3c: the
 * version's finish surfaces (the API's getFinishSurfaces answer), set on the project only when they hold a room.
 */
export interface ProjectModels {
  library?: ViewerLibrary | null;
  placements?: Record<string, Placement> | null;
  surfaces?: FinishSurfaces | null;
}

/** Plan-picture assets by floor -> their URLs (the viewer loads each as its floor's sheet; DESIGN.md 5.7). */
export function picturesByFloor(assets: readonly AssetInfo[]): Partial<Record<FloorKey, string>> {
  const out: Partial<Record<FloorKey, string>> = {};
  for (const a of assets) {
    if (a.role === 'plan-picture' && a.floor && !(a.floor in out)) out[a.floor] = apiUrl(a.url);
  }
  return out;
}

/**
 * The ViewerProject of a version. Throws what the viewer's parsers throw (ModelError for a model that is not BuiltModel
 * v1): the page shows it instead of a viewer. `heights` / `pieceEdits`: typed or deleted earlier in this browser and
 * not saved yet (heightsOutbox.ts), else the version detail's saved ones; `pieceEdits` is set only when a box has an edit.
 * Step BE: `more`, the five other members of the furniture edits that go with an unsent `pieceEdits` (the outbox entry);
 * without an unsent `pieceEdits` they are the version detail's saved ones. Each key is set only when not empty. Step FV:
 * modelChoices with them; `models`, the library and the placements (each key only when given). `scene`: the looks and views
 * typed earlier in this browser and not saved yet (an outbox entry's `scene`, {} when they were all taken away); left out,
 * the version detail's saved ones. Each of `looks`, `views`, `finishes`, `light` and (M6b) `lightKindEdits` is set only when not
 * empty (all five through sceneEditsOf).
 */
export function toViewerProject(
  detail: VersionDetail, model: unknown, stages: unknown, heights?: HeightMap | null, pieceEdits?: StartEdits, more?: unknown,
  models: ProjectModels = {}, scene?: unknown,
): ViewerProject {
  const parsedModel = parseBuiltModel(model);
  const presentation = parsePresentation(detail.presentation);
  const parsedStages = detail.hasStages && stages != null ? parseReplayData(stages, parsedModel) : null;
  const edits = editsOf(pieceEdits ?? detail.overrides.pieceEdits);
  const rest = moreOf(pieceEdits != null ? more : detail.overrides);   // the unsent record's, else the saved one's
  const looksAndViews = sceneEditsOf(scene !== undefined ? scene : detail.overrides);   // step FV: likewise
  return {
    model: parsedModel,
    presentation,
    stages: parsedStages,
    pictures: picturesByFloor(detail.assets),
    heights: { ...(heights ?? detail.overrides.heights) },   // heights typed earlier and not saved yet win (heightsOutbox.ts)
    ...(Object.keys(edits).length ? { pieceEdits: edits } : {}),
    ...rest,
    ...looksAndViews,
    ...(models.library ? { library: models.library } : {}),
    ...(models.placements ? { placements: models.placements } : {}),
    ...(models.surfaces && models.surfaces.rooms.length ? { surfaces: models.surfaces } : {}),
    stamp: detail.stamp,
    ids: { projectId: detail.projectId, version: detail.version },
  };
}

/** Whether a model (as the API sent it) holds rooms (`spaces`): its finish surfaces and library are then read (step FV, M3c). */
export function modelHasRooms(model: unknown): boolean {
  const spaces = typeof model === 'object' && model !== null ? (model as { spaces?: unknown }).spaces : undefined;
  return Array.isArray(spaces) && spaces.length > 0;
}

export type BuiltViewerProject = { ok: true; project: ViewerProject } | { ok: false; error: unknown };

/** toViewerProject without throwing. */
export function buildViewerProject(
  detail: VersionDetail, model: unknown, stages: unknown, heights?: HeightMap | null, pieceEdits?: StartEdits, more?: unknown,
  models: ProjectModels = {}, scene?: unknown,
): BuiltViewerProject {
  try {
    return { ok: true, project: toViewerProject(detail, model, stages, heights, pieceEdits, more, models, scene) };
  } catch (error) {
    return { ok: false, error };
  }
}

const TEST_HOOK = import.meta.env.VITE_WTV_TEST_HOOK === '1';

/**
 * The staff app's viewer options (DESIGN.md 15.3): the page's own address options, the finished model unless the address
 * says otherwise (build 'skip', 18.10), heights kept by the host (the API), the test hook when VITE_WTV_TEST_HOOK=1.
 * `editBoxes` (step BX): furniture boxes can be selected, deleted and restored; only the version page passes true (the
 * draft preview has no saver), and the key is there only then.
 */
export function viewerOptions(search: string, testHook: boolean = TEST_HOOK, editBoxes = false): ViewerOptions {
  const address = parseAddressOptions(search);
  return { address, build: address.build ?? 'skip', furnitureHeights: 'host', testHook, ...(editBoxes ? { editBoxes: true } : {}) };
}

/** Lines of a parse failure for the page ('/parts/12/z1: must be a number'), at most `max`. */
export function issueLines(err: unknown, max = 5): string[] {
  const issues = (err as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues)) return [];
  const lines = issues.slice(0, max).map(i => {
    const it = i as { path?: unknown; message?: unknown };
    return `${typeof it.path === 'string' && it.path ? it.path : '/'}: ${typeof it.message === 'string' ? it.message : 'invalid'}`;
  });
  if (issues.length > max) lines.push(`… and ${issues.length - max} more`);
  return lines;
}
