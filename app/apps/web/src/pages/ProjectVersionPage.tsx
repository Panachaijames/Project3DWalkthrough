// /projects/:projectId/v/:n (DESIGN.md 15.1, 15.3): the 48 px app bar (back to the projects, the project's name, New version
// and the Drafts menu of docs/upload/DESIGN.md U-2 screen 3, the version picker, the "..." menu that deletes this version
// or the project (12 Nov 2026, docs/contract-issues/DEL.md), the Downloads menu, the heights status) and the viewer
// filling the window below it.
// The loader reads the project (its versions for the picker), the version detail, then the model and (with a replay) the
// stages. The ViewerProject is memoised on (projectId, version, stamp), the options on the address: a heights save (which
// updates the cached version detail) never re-creates the viewer; a version change does, disposing the old one first.
// Step BX (docs/boxes/DESIGN.md 6.2): the viewer edits the furniture boxes here (options.editBoxes: delete, restore); its
// boxeschange goes to the same saver as the heights, the deleted boxes start from this browser's unsent map or the saved
// one, edits merged or taken over from elsewhere are shown through viewer.setPieceEdits, the app bar counts the deleted
// boxes beside the status, and a version whose deleted boxes of the previous version did not all carry over says so in one
// line under the app bar (VersionDetail.carriedEdits; the main session's decision 2).
// Step BE (docs/boxes/BE-DESIGN.md BE-8.2, BE-8.3, BE-4): every furniture edit goes the same way: the viewer starts from
// this browser's unsent record or the saved one (pieceEdits with kinds, names and places, and the five other members), its
// boxeschange gives the saver the whole record, edits from elsewhere are shown through viewer.setFurnitureEdits (plain: no
// event back), and the app bar counts the edited boxes beside the deleted ones ('· 5 changed · 2 added'). "From 3ds Max…"
// (beside Downloads, for a version with furniture) opens the panel at the left of the viewer (components/MaxSendPanel.tsx):
// its Apply puts the file's record into the viewer as one undoable step (setFurnitureEdits with undoable) and the saver
// sends it at once; a line under the app bar then says so until the page is left, with an Undo that puts back only what
// the file changed and still holds its value (lib/maxSend.ts inverse). The carried-edits note names each box whose edits
// did not carry over, with "Apply my edit to it" on a row that has a candidate (an ordinary edit: undoable, saved).
// Hosting (step H2): "Client link" (beside Downloads) opens a small panel to switch this version's public link on and off
// and copy its address (components/ClientLink.tsx); it asks the server only when opened.
// Step FV (docs/fv/FV-DESIGN.md FV-2.1 items 3, 4 and 6, FV-2.8; components/VersionModels.tsx): the loader also reads the
// company library and the version's block placements (each null when there is none); the viewer starts with them, gets
// every newer library (setLibrary), and the record's modelChoices go to the saver with the other edits. The budget line
// sits beside the save line; after a family choice a line under the app bar asks "Use <model> for this family in every
// project?".
// Step FV, work order M2b (FV-4, FV-5; lib/sceneEdits.ts): the viewer's `scenechange` (a colour per kind of structure, the saved
// views) goes to the saver's changeScene (listened to only when the viewer has getSceneEdits; they are not furniture edits and
// not on its undo stack); the viewer starts with the saved looks and views (this browser's unsaved ones first), and looks or
// views saved elsewhere, merged or normalised by the API are shown through setSceneEdits (plain: no event back, no save loop).
// Step FV, work order M3c (FV-3.1 items 2 and 3, FV-3.4, FV-3.8): the record's `finishes` and `light` travel the same way, the loader
// also reads the library for a version with rooms (model.spaces) and its finish surfaces (null on a 404 or any failure: no finishes,
// nothing breaks), the viewer starts with them, and "Finishes…" and "Light…" (beside Downloads) open the panels at the left of the
// viewer (components/FinishesPanel.tsx, components/LightPanel.tsx; one side panel at a time, with From 3ds Max). The viewer's
// `roompick` (a click on a floor or a wall in Orbit) is listened to like `scenechange` and given to the Finishes panel.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { surfacesOf, type FurnitureEdits, type HeightMap, type PieceEditMap, type Viewer, type ViewerProject } from '@walkthrough/viewer';
import { CircleAlert, FileUp, Info, Palette, RotateCw, Sun, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData, useLocation, type LoaderFunctionArgs } from 'react-router';
import { AppBar } from '@/components/AppBar';
import { ClientLink } from '@/components/ClientLink';
import { ProjectActionsMenu } from '@/components/DeleteActions';
import { DownloadsMenu } from '@/components/DownloadsMenu';
import { DraftsMenu, NewVersionButton } from '@/components/DraftsMenu';
import { FinishesPanel, type RoomPick } from '@/components/FinishesPanel';
import { LightPanel } from '@/components/LightPanel';
import { BoxesDeleted, BoxesEdited, HeightsStatus } from '@/components/HeightsStatus';
import { MaxSendPanel } from '@/components/MaxSendPanel';
import { BudgetLine, FAMILY_ASK_PX, FamilyAskLine, useVersionModels } from '@/components/VersionModels';
import { VersionPicker } from '@/components/VersionPicker';
import { ViewerHost } from '@/components/ViewerHost';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  getFinishSurfacesOptions,
  getFurnitureHeightsOptions,
  getFurnitureHeightsQueryKey,
  getModelOptions,
  getPlacementsOptions,
  getProjectOptions,
  getStagesOptions,
  getVersionOptions,
  listLibraryOptions,
} from '@/api/generated/@tanstack/react-query.gen';
import type { FinishSurfaces, LibraryIndex, MaxSendAnswer, NotCarriedBox, Placements, ProjectDetail, VersionDetail } from '@/api/generated/types.gen';
import {
  APPLY_MY_EDIT, applyMyEditTitle, carriedEditsHead, carriedEditsLines, errorReason, isEditsNote, isKeptRow, MAX_NOTE_BOXES,
  MAX_SEND_OPEN, MAX_SEND_OPEN_TITLE, maxSendAppliedText, maxSendKeptText, maxSendUndoneText, MY_EDIT_APPLIED, notCarriedEditText,
  versionTitle,
} from '@/lib/format';
import { applyEditTo, countEdits, furnitureEditsOf, sameFurnitureEdits } from '@/lib/furnitureEdits';
import { FINISHES_OPEN, FINISHES_OPEN_TITLE, LIGHT_OPEN, LIGHT_OPEN_TITLE } from '@/lib/finishesPanel';
import { readUnsent, sameEdits, sameHeights } from '@/lib/heightsOutbox';
import { appliedEdits, changeCount, fileState, inverse, proposedHeights, swapHeights } from '@/lib/maxSend';
import { checkProjectId, checkVersion, fetchOrCached, loadOr404 } from '@/lib/routeData';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { overScene, sameScene } from '@/lib/sceneEdits';
import { readUnsentScene, useHeightsSaver } from '@/lib/useHeightsSaver';
import { cn } from '@/lib/utils';
import { offlineModelsNote, toViewerLibrary, toViewerPlacements } from '@/lib/viewerLibrary';
import { buildViewerProject, issueLines, modelHasRooms, viewerOptions } from '@/lib/viewerProject';

/**
 * The app bar's height (h-12) and the carried-over note's: 4 px above, 3 px and the 1 px border below, 24 px per line
 * (one line: 32 px, as before).
 */
const APP_BAR_PX = 48;
const NOTE_PAD_PX = 8;
const NOTE_LINE_PX = 24;
/** Step BE: the line under the app bar after a 3ds Max file was applied. */
const APPLIED_PX = 32;
/**
 * The app bar's Finishes, Light and From 3ds Max buttons show their words only on a wide screen (2xl, 1536 px); narrower
 * they are icons (the name stays: aria-label and title), so the bar's counts stay inside a 1366 px window (FV7 fault 2).
 */
const BAR_LABEL = 'hidden 2xl:inline';

/** Every furniture edit a viewer holds (step BE; a viewer without getFurnitureEdits: its deleted boxes). */
const viewerEdits = (v: Viewer): FurnitureEdits => (v.getFurnitureEdits ? v.getFurnitureEdits() : furnitureEditsOf({ pieceEdits: v.getPieceEdits() }));

/** A line of the carried-edits note; step BE: a box row with its choice. */
interface NoteLine { text: string; box?: NotCarriedBox; index?: number }

/** The note's lines: BX's (deleted boxes only) as before; step BE's: the head, then one row per box (at most 5), then "and N more". */
function noteLinesOf(c: NonNullable<VersionDetail['carriedEdits']>): NoteLine[] {
  if (!isEditsNote(c.boxes)) return carriedEditsLines(c).map(text => ({ text }));
  const boxes = c.boxes ?? [];
  const shown = boxes.slice(0, MAX_NOTE_BOXES).map((box, index) => ({ text: notCarriedEditText(box), box, index }));
  const more = Math.max(0, c.notCarried - shown.length);
  return [{ text: `${carriedEditsHead(c.notCarried, c.from, boxes.filter(isKeptRow).length)}:` }, ...shown, ...(more ? [{ text: `and ${more} more` }] : [])];
}

/** What an Apply of a 3ds Max file changed, for its line and its Undo (step BE). */
interface Applied {
  key: string;
  at: string;
  changes: number;
  before: FurnitureEdits;
  /** The record the viewer held right after the Apply (the file's values, as the viewer normalised them). */
  after: FurnitureEdits;
  heights: { before: HeightMap; after: HeightMap | null };
  undone: { kept: number } | null;
  /** The record on screen when the line's own Undo was pressed (Ctrl+Z of that Undo brings the file back); null otherwise. */
  atUndo: FurnitureEdits | null;
}

export interface VersionPageData {
  project: ProjectDetail;
  detail: VersionDetail;
  /** model.json as the API sent it (parsed by the viewer's parseBuiltModel on the page). */
  model: unknown;
  /** stages.json, or null when the version has no replay. */
  stages: unknown;
  /** Step FV: the company library, or null (no furniture, or it could not be read: the boxes show). */
  library: LibraryIndex | null;
  /** Step FV: the version's block placements, or null (none: a version built before 9 Nov, or seeded). */
  placements: Placements | null;
  /** Step FV (M3c): the version's finish surfaces, or null (no rooms: built before 11 Nov; or they could not be read: no finishes). */
  surfaces: FinishSurfaces | null;
}

/**
 * FVR (FVI item 3): the builder writes a version's block placements (source/pieces.json) since 9 Nov 2026 (the upload milestone,
 * commit d946f56); a version made before has none, and getPlacements answers it 404 no_placements: every seeded version (their
 * createdAt is the source file's mtime, 27 Oct - 2 Nov), which logged a 404 in the console on each load. VersionDetail has no flag
 * for it (stampSource 'model.json' is also what every built draft has), so the date decides: made before 9 Nov, not asked. A date
 * that cannot be read is asked as before. A version made since 9 Nov whose build wrote no pieces.json still answers 404, by design.
 */
const PLACEMENTS_SINCE = Date.UTC(2026, 10, 9);
export const placementsPossible = (createdAt: string): boolean => {
  const t = Date.parse(createdAt);
  return !Number.isFinite(t) || t >= PLACEMENTS_SINCE;
};

export function versionLoader(queryClient: QueryClient) {
  return async ({ params }: LoaderFunctionArgs): Promise<VersionPageData> => {
    const projectId = checkProjectId(params.projectId);
    const version = checkVersion(params.n);
    const path = { projectId, version };
    // the cached data when only a refresh fails because the API does not answer (fetchOrCached): the version stays
    const [project, detail] = await loadOr404(() => Promise.all([
      fetchOrCached(queryClient, getProjectOptions({ path: { projectId } })),
      fetchOrCached(queryClient, getVersionOptions({ path })),
    ]));
    // Step FV: the library and the placements beside them, each null when it cannot be read (the boxes show then).
    const libraryOf = () => queryClient.ensureQueryData(listLibraryOptions()).catch(() => null);
    const fv = detail.hasFurniture
      ? Promise.all([
        libraryOf(),
        placementsPossible(detail.createdAt)
          ? queryClient.ensureQueryData({ ...getPlacementsOptions({ path }), staleTime: Infinity }).catch(() => null)
          : Promise.resolve(null),
      ])
      : Promise.resolve([null, null] as const);
    // A version's files never change (a fix is a new version, DESIGN.md 9.5): cached, never stale.
    const [model, stages] = await loadOr404(() => Promise.all([
      queryClient.ensureQueryData({ ...getModelOptions({ path }), staleTime: Infinity }),
      detail.hasStages ? queryClient.ensureQueryData({ ...getStagesOptions({ path }), staleTime: Infinity }) : Promise.resolve(null),
    ]));
    // Step FV (M3c): a version with rooms (model.spaces) also reads the library (its finishes) and its finish surfaces, each null
    // on a 404 or any failure (no finishes, nothing breaks); a version's surfaces never change (a fix is a new version).
    const rooms = modelHasRooms(model);
    const [[furnitureLibrary, placements], roomsLibrary, surfaces] = await Promise.all([
      fv,
      rooms && !detail.hasFurniture ? libraryOf() : Promise.resolve(null),
      rooms
        ? queryClient.ensureQueryData({ ...getFinishSurfacesOptions({ path }), staleTime: Infinity, retry: false }).catch(() => null)
        : Promise.resolve(null),
    ]);
    return { project, detail, model, stages, library: furnitureLibrary ?? roomsLibrary, placements, surfaces };
  };
}

function ViewerFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#eef0f2]/80 p-6">
      <Alert variant="destructive" className="max-w-lg bg-background" data-testid="viewer-error">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>The viewer could not start</AlertTitle>
        <AlertDescription>
          <p data-testid="viewer-error-reason">{errorReason(error)}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={onRetry} data-testid="viewer-retry">
            <RotateCw aria-hidden="true" />
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  );
}

function ModelFailed({ error }: { error: unknown }) {
  const lines = issueLines(error);
  return (
    <div className="flex size-full items-center justify-center p-6">
      <Alert variant="destructive" className="max-w-2xl bg-background" data-testid="model-error">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>This version's model could not be read</AlertTitle>
        <AlertDescription>
          <p>{errorReason(error)}</p>
          {lines.length > 0 && (
            <ul className="mt-1 list-disc pl-5 font-mono text-xs" data-testid="model-error-issues">
              {lines.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          )}
        </AlertDescription>
      </Alert>
    </div>
  );
}

export function ProjectVersionPage() {
  const { project, detail, model, stages, library, placements, surfaces } = useLoaderData<VersionPageData>();
  const location = useLocation();
  useDocumentTitle(versionTitle(project.name, detail.version));

  // Memoised on (projectId, version, stamp), not on the detail object: a save updates the cached detail's overrides and
  // must not re-create the viewer (it shows those heights already). A new address query re-creates it anyway (new
  // options), so the project is rebuilt with it, from the detail the loader read again: the heights saved since then.
  // Heights typed on an earlier visit and never saved (the API did not answer) are the start, and the saver sends them;
  // so are boxes deleted or restored then (the entry's pieceEdits, present only while they were unsaved).
  const projectKey = `${detail.projectId}\n${detail.version}\n${detail.stamp}`;
  // Step BE: the unsent record is the outbox entry's pieceEdits and the five other members (present only while unsaved).
  // Step FV: with the library the loader read (its revision kept: the viewer gets every newer one) and the placements.
  const { built, libraryRevision } = useMemo(() => {
    const unsent = readUnsent({ projectId: detail.projectId, version: detail.version });
    const dirty = unsent?.pieceEdits !== undefined;
    const models = { library: toViewerLibrary(library), placements: toViewerPlacements(placements), surfaces };
    const unsentScene = readUnsentScene({ projectId: detail.projectId, version: detail.version });   // step FV: unsaved looks and views
    return {
      built: buildViewerProject(detail, model, stages, unsent?.heights, dirty ? unsent!.pieceEdits : detail.overrides.pieceEdits, dirty ? unsent : detail.overrides, models, unsentScene),
      libraryRevision: library?.revision ?? null,
    };
  }, [projectKey, location.search]);
  const options = useMemo(() => viewerOptions(location.search, undefined, true), [location.search]);
  const viewerProject = built.ok ? built.project : null;

  // The deleted boxes' count in the app bar: the viewer's own map (closed, model ids only), read when it is made, on its
  // boxeschange and after a map set from elsewhere; kept with the project it belongs to, so a version switch never shows
  // the last version's count.
  // Step BE: the edited boxes too ('· 5 changed · 2 added'), counted from the viewer's record the same way.
  const [boxes, setBoxes] = useState<{ project: ViewerProject | null; n: number; changed: number; added: number }>({ project: null, n: 0, changed: 0, added: 0 });
  const countBoxes = (edits: FurnitureEdits) => {
    const c = countEdits(edits);
    setBoxes({ project: viewerProject, n: c.deleted, changed: c.changed, added: c.added });
  };

  // The live viewer (set in ViewerHost's effect, never during render): heights merged with, or taken over from, heights
  // saved elsewhere are shown through it (setHeights: no heightschange, so no save loop).
  const viewerRef = useRef<Viewer | null>(null);
  const getViewer = useCallback(() => { const v = viewerRef.current; return v && !v.disposed ? v : null; }, []);
  const rooms = useMemo(() => surfacesOf(surfaces, new Set(detail.floors.map(f => f.key))), [surfaces, detail.floors]);
  const hasRooms = modelHasRooms(model);
  // the library is read live for a version with furniture or with rooms (the Finishes panel lists its finishes; step FV, M3c)
  const models = useVersionModels({ enabled: detail.hasFurniture || hasRooms, getViewer, projectKey, startRevision: libraryRevision });
  const panelLibrary = useMemo(() => toViewerLibrary(models.library ?? library), [models.library, library]);
  const [sceneTick, setSceneTick] = useState(0);        // step FV (M3c): the scene edits changed without the panels (a merge, a takeover, a look)
  const saver = useHeightsSaver(detail.projectId, detail.version, {
    base: detail.overrides,
    onRemote: heights => { const v = viewerRef.current; if (v && !v.disposed) v.setHeights(heights); },
    onRemoteFurniture: edits => {
      const v = viewerRef.current;
      if (!v || v.disposed) return;
      if (v.setFurnitureEdits) v.setFurnitureEdits(edits);       // plain: no boxeschange back, no save loop
      else v.setPieceEdits(edits.pieceEdits ?? {});
      const shown = viewerEdits(v);
      countBoxes(shown);
      models.remote(shown);
    },
    onRemoteScene: edits => {
      const v = viewerRef.current;
      if (v && !v.disposed && v.setSceneEdits) v.setSceneEdits(overScene(v.getSceneEdits?.(), edits));   // plain: no scenechange back
      setSceneTick(t => t + 1);
    },
  });
  // Step FV (M2b): the viewer's scenechange goes to the saver; the listener of the viewer made last, taken off with the page.
  const sceneOff = useRef<(() => void) | null>(null);
  // Step FV (M3c): the viewer's roompick (a click on a floor or a wall in Orbit) is listened to the same way, for the Finishes panel.
  const pickOff = useRef<(() => void) | null>(null);
  const pickSeq = useRef(0);
  const [lastPick, setLastPick] = useState<{ key: string; pick: RoomPick } | null>(null);
  useEffect(() => () => { sceneOff.current?.(); sceneOff.current = null; pickOff.current?.(); pickOff.current = null; }, []);
  const onPieceEditsChange = (pieceEdits: PieceEditMap, edits?: FurnitureEdits) => {
    if (edits) saver.changeEdits(pieceEdits, edits); else saver.changeEdits(pieceEdits);
    const v = viewerRef.current;
    const now = edits ?? (v && !v.disposed ? viewerEdits(v) : { pieceEdits });
    countBoxes(now);
    followApplied(now);
    models.edited(now);                                // step FV: a family choice asks "every project?"
  };

  // Heights saved elsewhere (another tab, another person) while this tab has nothing unsaved: taken over on focus, and
  // every 30 s while the page is visible (fix step, review finding "adversarial" 3).
  const path = { projectId: detail.projectId, version: detail.version };
  const savedNow = useQuery({
    ...getFurnitureHeightsOptions({ path }),
    enabled: detail.hasFurniture,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchInterval: 30_000,
    retry: false,
  });
  const { adopt } = saver;
  useEffect(() => { if (savedNow.data) adopt(savedNow.data); }, [savedNow.data, adopt]);
  const queryClient = useQueryClient();
  const refreshSaved = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: getFurnitureHeightsQueryKey({ path: { projectId: detail.projectId, version: detail.version } }) });
  }, [queryClient, detail.projectId, detail.version]);

  // A save that failed is kept in this browser and sent again, but closing the tab now could leave it unsaved for long:
  // the browser asks first (fix step, review finding "adversarial" 1).
  const unsavedFailure = saver.state.status === 'error';
  useEffect(() => {
    if (!unsavedFailure) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsavedFailure]);

  // A failed create belongs to the project it was for; Try again mounts a new host (a fresh div and a new create).
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<{ project: ViewerProject; error: unknown } | null>(null);
  const onError = (error: unknown) => { if (viewerProject) setFailure({ project: viewerProject, error }); };
  const onCreated = (viewer: Viewer) => {
    viewerRef.current = viewer;
    setFailure(f => (f && f.project === viewerProject ? null : f));
    // A viewer re-created on this version (Try again, an address change within the cache's 30 s) starts from the memoised
    // detail, which can be older than the saver's state (heights or deleted boxes taken over from another tab since): with
    // nothing unsaved, it is brought to what the saver has, so its next change never undoes the other tab's (fix of 17
    // Nov 2026). With something unsaved the project already started from this tab's unsent map.
    const now = saver.settled();
    if (now) {
      // step BE: every furniture edit the saver has, before the heights (the viewer takes a height only for a kind it has)
      const record = furnitureEditsOf(now);
      if (viewer.getFurnitureEdits && viewer.setFurnitureEdits) {
        if (!sameFurnitureEdits(viewer.getFurnitureEdits(), record)) viewer.setFurnitureEdits(record);
      } else if (!sameEdits(viewer.getPieceEdits(), now.pieceEdits)) viewer.setPieceEdits(now.pieceEdits);
      if (!sameHeights(viewer.getHeights(), now.heights)) viewer.setHeights(now.heights);
    }
    // step FV: looks and views made in the viewer are saved with the rest; a viewer re-created with nothing unsaved is
    // brought to the looks and views the saver has (the same takeover as above)
    sceneOff.current?.();
    sceneOff.current = viewer.getSceneEdits ? viewer.on('scenechange', e => { saver.changeScene(e.edits); setSceneTick(t => t + 1); }) : null;
    pickOff.current?.();
    pickOff.current = viewer.getSceneEdits ? viewer.on('roompick', e => setLastPick({ key: projectKey, pick: { ...e, seq: ++pickSeq.current } })) : null;
    const nowScene = saver.settledScene();
    if (nowScene && viewer.getSceneEdits && viewer.setSceneEdits && !sameScene(viewer.getSceneEdits(), nowScene)) {
      viewer.setSceneEdits(overScene(viewer.getSceneEdits(), nowScene));
      setSceneTick(t => t + 1);
    }
    const shown = viewerEdits(viewer);
    countBoxes(shown);
    models.viewerCreated(shown);                       // step FV: a library newer than the project's goes to it
  };
  const mine = viewerProject && boxes.project === viewerProject;
  const boxCount = mine ? boxes.n : 0;

  // From 3ds Max (step BE): the panel (closed by a version change), the Apply, and its line with Undo until the page is left.
  const [panelFor, setPanelFor] = useState<string | null>(null);
  const panelOpen = panelFor === projectKey && detail.hasFurniture;
  // Finishes and Light (step FV, M3c): at the left of the viewer too, one side panel at a time (closed by a version change)
  const [side, setSide] = useState<{ key: string; which: 'finishes' | 'light' } | null>(null);
  const sideOpen = side && side.key === projectKey ? side.which : null;
  const openSide = (which: 'finishes' | 'light') => { setPanelFor(null); setSide(sideOpen === which ? null : { key: projectKey, which }); };
  const [applied, setApplied] = useState<Applied | null>(null);
  const appliedNow = applied && applied.key === projectKey ? applied : null;
  // another version on screen: the line (and the note's marks below) belong to the version they were made on
  useEffect(() => {
    setApplied(x => (x && x.key !== projectKey ? null : x));
    setMyEdits(m => (m.key && m.key !== projectKey ? { key: '', done: [] } : m));
  }, [projectKey]);
  /**
   * The line follows the viewer's own steps (the review BER, R2-4 and R4-7): Ctrl+Z of the Apply puts the heights the file
   * took back too and the line reads undone (its Undo gone); Ctrl+Z of the line's own Undo brings the file back, its
   * heights and the line with it. The page's own Apply and Undo say what they did themselves (`ownStep`). Whole records
   * are compared (F2 of FX): the record before the Apply, or the one the line's Undo was pressed on; any other edit (a
   * box deleted by hand that the file had deleted) changes neither the heights nor the line.
   */
  const ownStep = useRef(false);
  const followApplied = (now: FurnitureEdits) => {
    const a = appliedNow, v = getViewer();
    if (!a || !v || ownStep.current) return;
    const state = fileState(a.before, a.after, now, a.atUndo);
    const undone = state === 'undone' && !a.undone, again = state === 'applied' && !!a.undone;
    if (!undone && !again) return;
    const ph = a.heights.after;
    const h = ph ? (undone ? swapHeights(a.heights.before, ph, v.getHeights()) : swapHeights(ph, a.heights.before, v.getHeights())) : null;
    if (h) { v.setHeights(h); saver.change(v.getHeights()); }
    setApplied({ ...a, undone: undone ? { kept: 0 } : null, atUndo: undone ? null : a.atUndo });
  };
  /** One undoable step of the viewer's furniture edits, and the saver told at once (also when the viewer sends no event). */
  const setUndoable = (v: Viewer, next: FurnitureEdits): FurnitureEdits => {
    const before = viewerEdits(v);
    v.setFurnitureEdits?.(next, { undoable: true });
    const after = viewerEdits(v);
    if (!sameFurnitureEdits(after, before)) saver.changeEdits(v.getPieceEdits(), after);
    countBoxes(after);
    return after;
  };
  const applyMaxSend = (answer: MaxSendAnswer) => {
    const v = getViewer();
    if (!v?.setFurnitureEdits) return;
    const before = viewerEdits(v), beforeHeights = v.getHeights();
    ownStep.current = true;
    let after: FurnitureEdits;
    try { after = setUndoable(v, appliedEdits(answer, before)); } finally { ownStep.current = false; }
    const ph = proposedHeights(answer);
    if (ph && !sameHeights(ph, beforeHeights)) { v.setHeights(ph); saver.change(v.getHeights()); }
    saver.flush();
    setApplied({
      key: projectKey, at: answer.sent.at, changes: changeCount(before, after, beforeHeights, ph ? v.getHeights() : null), before, after,
      heights: { before: beforeHeights, after: ph ? v.getHeights() : null }, undone: null, atUndo: null,
    });
  };
  const undoMaxSend = () => {
    const v = getViewer();
    if (!appliedNow || appliedNow.undone || !v?.setFurnitureEdits) return;
    const atUndo = viewerEdits(v);                      // what Ctrl+Z of this Undo gives back
    const inv = inverse(appliedNow.before, appliedNow.after, atUndo,
      appliedNow.heights.after ? { before: appliedNow.heights.before, proposed: appliedNow.heights.after, now: v.getHeights() } : null);
    ownStep.current = true;
    try { setUndoable(v, inv.edits); } finally { ownStep.current = false; }
    if (inv.heights) { v.setHeights(inv.heights); saver.change(v.getHeights()); }
    saver.flush();
    setApplied({ ...appliedNow, undone: { kept: inv.kept }, atUndo });
  };
  const appliedText = appliedNow
    ? (appliedNow.undone
      ? `${maxSendUndoneText(appliedNow.at)}${appliedNow.undone.kept ? ` · ${maxSendKeptText(appliedNow.undone.kept)}` : ''}`
      : maxSendAppliedText(appliedNow.at, appliedNow.changes))
    : '';

  // The carried-edits note's choice (step BE, BE-4): a row's edit applied to its candidate, once per visit of the version.
  const [myEdits, setMyEdits] = useState<{ key: string; done: number[] }>({ key: '', done: [] });
  const myEditDone = (i: number) => myEdits.key === projectKey && myEdits.done.includes(i);
  const applyMyEdit = (box: NotCarriedBox, i: number) => {
    const v = getViewer();
    if (!v?.setFurnitureEdits || !box.candidate) return;
    const floor = v.furniture?.pieces().find(x => x.id === box.candidate)?.floor ?? null;
    const next = applyEditTo(viewerEdits(v), box.candidate, box.edit, floor, detail.floors.map(f => f.key));
    if (!next) return;
    setUndoable(v, next);
    setMyEdits(m => ({ key: projectKey, done: [...(m.key === projectKey ? m.done : []), i] }));
  };

  // Deleted boxes of the version this one was carried from that are back (not found one-to-one in the new drawing): a
  // note under the app bar naming each box and why (one line, or the head and one short line per box, at most five, then
  // "and N more"; fix of 17 Nov 2026), until closed (for this visit of the version). The viewer starts below it.
  const carried = detail.carriedEdits && detail.carriedEdits.notCarried > 0 ? detail.carriedEdits : null;
  const [noteClosed, setNoteClosed] = useState<string | null>(null);
  const showNote = !!carried && noteClosed !== projectKey;
  const noteLines = carried ? noteLinesOf(carried) : [];
  const noteHeight = showNote ? NOTE_PAD_PX + NOTE_LINE_PX * noteLines.length : 0;
  const appliedTop = APP_BAR_PX + noteHeight;
  const askTop = appliedTop + (appliedNow ? APPLIED_PX : 0);
  const areaTop = askTop + (models.ask ? FAMILY_ASK_PX : 0);

  return (
    <div className="h-svh overflow-hidden bg-[#eef0f2]" data-testid="project-page" data-project-id={detail.projectId} data-version={detail.version}>
      <AppBar back title={project.name} className="fixed inset-x-0 top-0">
        <NewVersionButton projectId={detail.projectId} />
        <DraftsMenu projectId={detail.projectId} />
        <VersionPicker projectId={detail.projectId} versions={project.versions} current={detail.version} />
        <ProjectActionsMenu project={project} version={detail.version} />
        <DownloadsMenu
          downloads={detail.downloads}
          heights={saver.state}                              // FVR R3-3: a version without furniture saves its scene edits too
          onOpen={saver.flush}
          offlineNote={() => offlineModelsNote(getViewer()?.furniture?.modelFiles?.())}
        />
        <Button
          variant={sideOpen === 'finishes' ? 'secondary' : 'outline'}
          size="sm"
          title={FINISHES_OPEN_TITLE}
          aria-label={FINISHES_OPEN}
          aria-pressed={sideOpen === 'finishes'}
          onClick={() => openSide('finishes')}
          data-testid="finishes-open"
        >
          <Palette aria-hidden="true" />
          <span className={BAR_LABEL}>{FINISHES_OPEN}</span>
        </Button>
        <Button
          variant={sideOpen === 'light' ? 'secondary' : 'outline'}
          size="sm"
          title={LIGHT_OPEN_TITLE}
          aria-label={LIGHT_OPEN}
          aria-pressed={sideOpen === 'light'}
          onClick={() => openSide('light')}
          data-testid="light-open"
        >
          <Sun aria-hidden="true" />
          <span className={BAR_LABEL}>{LIGHT_OPEN}</span>
        </Button>
        <ClientLink projectId={detail.projectId} version={detail.version} />
        {detail.hasFurniture && (
          <Button
            variant={panelOpen ? 'secondary' : 'outline'}
            size="sm"
            title={MAX_SEND_OPEN_TITLE}
            aria-label={MAX_SEND_OPEN}
            aria-pressed={panelOpen}
            onClick={() => { setSide(null); setPanelFor(panelOpen ? null : projectKey); }}
            data-testid="max-send-open"
          >
            <FileUp aria-hidden="true" />
            <span className={BAR_LABEL}>{MAX_SEND_OPEN}</span>
          </Button>
        )}
        {(detail.hasFurniture || saver.state.status !== 'saved') && <HeightsStatus state={saver.state} onRetry={saver.retry} />}   {/* FVR R3-3: without furniture, only while a scene save goes or has failed */}
        {detail.hasFurniture && <BoxesDeleted count={boxCount} />}
        {detail.hasFurniture && <BoxesEdited changed={mine ? boxes.changed : 0} added={mine ? boxes.added : 0} />}
        {detail.hasFurniture && <BudgetLine getViewer={getViewer} />}
      </AppBar>
      {showNote && carried && (
        <div
          role="note"
          className="fixed inset-x-0 top-12 z-10 flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 pt-1 pb-[3px] text-sm leading-6 text-amber-950"
          style={{ height: noteHeight }}
          data-testid="carried-edits-note"
        >
          <Info className="mt-1 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1" data-testid="carried-edits-text">
            {noteLines.map((line, i) => (
              <div key={i} className={cn('flex h-6 items-center gap-2', i > 0 && 'pl-3')}>
                <p className="min-w-0 truncate" title={line.text} data-testid="carried-edits-line">{line.text}</p>
                {!!line.box?.candidate && !!line.box.what?.length && !isKeptRow(line.box) && line.index !== undefined && (
                  myEditDone(line.index)
                    ? <span className="shrink-0 text-xs text-amber-800" data-testid="carried-edits-applied">{MY_EDIT_APPLIED}</span>
                    : (
                      <Button
                        size="xs"
                        variant="outline"
                        className="shrink-0 bg-background"
                        title={applyMyEditTitle(line.box.candidate)}
                        onClick={() => applyMyEdit(line.box!, line.index!)}
                        data-testid="carried-edits-apply"
                        data-candidate={line.box.candidate}
                      >
                        {APPLY_MY_EDIT}
                      </Button>
                    )
                )}
              </div>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto size-6 shrink-0"
            aria-label="Close this note"
            title="Close this note"
            onClick={() => setNoteClosed(projectKey)}
            data-testid="carried-edits-close"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
      {appliedNow && (
        <div
          role="status"
          className="fixed inset-x-0 z-10 flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 text-sm text-sky-950"
          style={{ top: appliedTop, height: APPLIED_PX }}
          data-testid="max-send-applied"
          data-undone={appliedNow.undone ? '' : undefined}
        >
          <FileUp className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate" title={appliedText} data-testid="max-send-applied-text">{appliedText}</span>
          {!appliedNow.undone && (
            <Button size="xs" variant="outline" className="shrink-0 bg-background" onClick={undoMaxSend} data-testid="max-send-undo"
              title="Put back what this file changed (boxes changed since stay as they are)">
              <Undo2 aria-hidden="true" />
              Undo
            </Button>
          )}
        </div>
      )}
      {models.ask && <FamilyAskLine ask={models.ask} top={askTop} onYes={() => void models.answer()} onClose={models.close} />}
      {panelOpen && (
        <MaxSendPanel
          projectId={detail.projectId}
          version={detail.version}
          versions={project.versions}
          top={areaTop}
          saverState={saver.state}
          saver={saver}
          viewer={getViewer}
          onApply={applyMaxSend}
          onClose={() => setPanelFor(null)}
          refresh={refreshSaved}
        />
      )}
      {sideOpen === 'finishes' && (
        <FinishesPanel
          top={areaTop}
          viewer={getViewer}
          saver={saver}
          rooms={rooms}
          floors={detail.floors}
          offset={viewerProject?.model.offset ?? [0, 0]}
          library={panelLibrary}
          pick={lastPick && lastPick.key === projectKey ? lastPick.pick : null}
          tick={sceneTick}
          onClose={() => setSide(null)}
        />
      )}
      {sideOpen === 'light' && <LightPanel top={areaTop} viewer={getViewer} saver={saver} tick={sceneTick} onClose={() => setSide(null)} />}
      <div
        className={cn('fixed inset-x-0 bottom-0', areaTop === APP_BAR_PX && 'top-12')}
        style={areaTop !== APP_BAR_PX ? { top: areaTop } : undefined}
        data-testid="viewer-area"
      >
        {viewerProject ? (
          <>
            <ViewerHost
              key={attempt}
              project={viewerProject}
              options={options}
              onHeightsChange={saver.change}
              onPieceEditsChange={onPieceEditsChange}
              onError={onError}
              onCreated={onCreated}
            />
            {failure && failure.project === viewerProject && (
              <ViewerFailed error={failure.error} onRetry={() => { setFailure(null); setAttempt(a => a + 1); }} />
            )}
          </>
        ) : (
          <ModelFailed error={built.ok ? null : built.error} />
        )}
      </div>
    </div>
  );
}
