// The Build page's six steps (docs/upload/DESIGN.md U-2 screen 5, U-14.3): which are reachable, and the pre-build
// checklist. Pure functions of the BuildDetail and the settings on screen. The rooms milestone (R-12.6) adds the
// checklist's warning line when the draft is built the earlier way, and the API's refusals of its settings.
// The door finder's second round (docs/doors/DESIGN.md DR-3.1.5; O3): the API's refusals of the round's settings, and the
// advice after door finder 2 failed ("or build with the first door finder", with its button on the run panel).
import type { BuildDetail, BuildSettings, BuildSourceInfo, RunInfo, Units } from '@/upload/contracts';
import { roleLabel, WALL_ROLES } from './roles';
import {
  doorsIssues, finderOf, floorIssues, furnitureIssues, namingIssues, roomsIssues, rulesOf, RULES_EARLIER_TEXT, UNIT_NAMES, UNITS,
} from './settingsEdit';

export const STEPS = ['files', 'layers', 'floors', 'build', 'check', 'save'] as const;
export type StepId = (typeof STEPS)[number];
export const STEP_LABELS: Record<StepId, string> = {
  files: 'Files', layers: 'Layers', floors: 'Floors', build: 'Build', check: 'Check', save: 'Save',
};
export const isStep = (v: string | null | undefined): v is StepId => !!v && (STEPS as readonly string[]).includes(v);

/** The proposal is in (revision >= 1, U-3.3): the settings can be saved. */
export const proposalIn = (d: Pick<BuildDetail, 'settingsRevision'>) => d.settingsRevision >= 1;

/** A prepare run going now: the first reading, or a one-source re-read after a units change (U-7.4). */
export function readingNow(run: RunInfo | null | undefined): RunInfo | null {
  return run && run.kind === 'prepare' && (run.status === 'queued' || run.status === 'running') ? run : null;
}

/** Any run going now (the units select and other settings that start a run wait for it: UR, V2-11). */
export const runGoing = (run: RunInfo | null | undefined): boolean => run?.status === 'queued' || run?.status === 'running';

/** The draft's first reading ended without a proposal (failed, cancelled or interrupted): "Read the drawings again"
 *  (runBuild then reads them again, UR V3-4) or delete the draft. */
export function firstReadingEnded(d: Pick<BuildDetail, 'run' | 'settingsRevision' | 'status'>): boolean {
  const r = d.run;
  return d.status === 'open' && d.settingsRevision === 0 && !!r && r.kind === 'prepare' && !r.only
    && (r.status === 'failed' || r.status === 'cancelled' || r.status === 'interrupted');
}

/** The units chosen for a source against its door votes (U-7.4): a warning when the chosen units have no door votes
 *  while another unit has at least 3 (metres on a millimetre drawing showed 'agree' and 'Confirmed': UR, V2-11). */
export function unitsAgainstVotes(chosen: Units | null | undefined, votes: Partial<Record<Units, number>> | null | undefined): string | null {
  if (!chosen || !votes) return null;
  let best: Units | null = null;
  for (const u of UNITS) if ((votes[u] ?? 0) > (best ? votes[best] ?? 0 : 0)) best = u;
  if (!best || best === chosen || (votes[best] ?? 0) < 3 || (votes[chosen] ?? 0) > 0) return null;
  return `its door symbols measure right in ${UNIT_NAMES[best]} (${votes[best]} doors), none in ${UNIT_NAMES[chosen]}: check the units`;
}

/** A step is reachable once its inputs exist (U-2 screen 5). */
export function reachable(step: StepId, d: BuildDetail): boolean {
  switch (step) {
    case 'files': return true;
    case 'layers':
    case 'floors':
    case 'build': return proposalIn(d);
    case 'check':
    case 'save': return d.result !== null;
  }
}

/** "Reading <file> again in <units>..." while a one-source prepare runs (U-7.4), else null. */
export function rereadText(d: BuildDetail, settings: BuildSettings | null): string | null {
  const run = readingNow(d.run);
  if (!run || !run.only || !run.only.length) return null;
  const names = run.only.map(sha1 => {
    const src = settings?.sources.find(s => s.sha1 === sha1);
    const name = src?.name ?? d.sources.find(s => s.sha1 === sha1)?.name ?? sha1.slice(0, 12);
    return src?.units ? `${name} again in ${UNIT_NAMES[src.units]}` : `${name} again`;
  });
  return `Reading ${names.join(', ')}...`;
}

export interface ChecklistItem {
  id: string;
  /** The step that fixes it. */
  step: StepId;
  text: string;
  /** 'block': Build stays disabled; 'warn': said, never blocks (a conversion loss, U-3.4). */
  level: 'block' | 'warn';
}

export const LOSS_WARNING = 'parts of the drawing were lost in conversion; export a DXF from AutoCAD for a complete build';

/** The checklist item that says no layer is a wall or a column (the builder's `area_empty`: a floor needs an item on a layer
 *  of the role wall or column). */
export const NO_WALLS_ITEM = 'no-walls';
export const NO_WALLS_TEXT = `No layer is marked as walls or columns, so there is nothing to build: give the layers that draw the walls the role ${roleLabel('wall')}.`;

/** At least one layer of the settings has a wall-building role (wall or column). A layer the settings do not list is 'other'. */
export const hasWallLayer = (s: Pick<BuildSettings, 'layers'>): boolean => Object.values(s.layers).some(r => WALL_ROLES.has(r));

/** The pre-build checklist (U-14.3), each line naming the step that fixes it. `votes`: each source's door votes (its
 *  drawing read), for the units warning. */
export function checklist(d: BuildDetail, s: BuildSettings | null,
  opts: { reviewPending?: boolean; votes?: Record<string, Partial<Record<Units, number>> | undefined> } = {}): ChecklistItem[] {
  const out: ChecklistItem[] = [];
  if (!proposalIn(d) || !s) {
    out.push({ id: 'reading', step: 'files', text: 'Reading the drawings...', level: 'block' });
    return out;
  }
  const reread = rereadText(d, s);
  if (reread) out.push({ id: 'reread', step: 'files', text: reread, level: 'block' });
  for (const src of s.sources) {
    if (!src.unitsConfirmed) {
      out.push({ id: `units:${src.sha1}`, step: 'files', level: 'block',
                 text: src.kind === 'pdf' ? `Tick the plan pages of ${src.name} and confirm its scale` : `Confirm the units of ${src.name}` });
    }
    const against = unitsAgainstVotes(src.units, opts.votes?.[src.sha1]);
    if (against) out.push({ id: `units-votes:${src.sha1}`, step: 'files', text: `${src.name}: ${against}`, level: 'warn' });
  }
  if (!d.layersReviewedAt && !opts.reviewPending) {
    out.push({ id: 'layers', step: 'layers', text: 'Look through the Layers step once (nothing is built before)', level: 'block' });
  } else if (!reread && !hasWallLayer(s)) {
    // the layers are known (the proposal is in, no source is being read again) and the Layers step was seen, yet none is a wall
    // or a column: the builder stops on every floor with `area_empty` (a PDF with no CAD layers: every layer came as 'other')
    out.push({ id: NO_WALLS_ITEM, step: 'layers', text: NO_WALLS_TEXT, level: 'block' });
  }
  if (!s.floors.length) out.push({ id: 'floors', step: 'floors', text: 'Add a floor', level: 'block' });
  const sources = new Set(s.sources.map(x => x.sha1));
  s.floors.forEach((f, i) => {
    const name = f.name || f.key;
    if (!(f.wallHeight > 0)) out.push({ id: `height:${i}`, step: 'floors', text: `${name} has no wall height`, level: 'block' });
    if (!sources.has(f.source)) out.push({ id: `source:${i}`, step: 'floors', text: `${name} has no source file`, level: 'block' });
    if (f.area.kind === 'box') {
      const [x0, y0, x1, y1] = f.area.bbox;
      if (!(x0 < x1 && y0 < y1)) out.push({ id: `area:${i}`, step: 'floors', text: `${name}'s area is empty`, level: 'block' });
    }
  });
  const seen = new Set(out.map(i => i.text));
  for (const issue of [...floorIssues(s), ...namingIssues(s), ...furnitureIssues(s), ...roomsIssues(s), ...doorsIssues(s)]) {
    if (seen.has(issue.message)) continue;
    seen.add(issue.message);
    out.push({ id: `issue:${issue.path}`, step: 'floors', text: issue.message, level: 'block' });
  }
  for (const src of d.sources) {
    if (src.conversion?.verdict === 'loss') out.push({ id: `loss:${src.sha1}`, step: 'files', text: `${src.name}: ${LOSS_WARNING}`, level: 'warn' });
    if (src.conversion?.verdict === 'failed') out.push({ id: `failed:${src.sha1}`, step: 'files', text: `${src.name} could not be converted`, level: 'block' });
  }
  // the rooms milestone (R-12.6): the same sentence as the line on the Floors, Build and Check steps, last, a warning
  if (rulesOf(s) === 'earlier') out.push({ id: RULES_ITEM, step: 'floors', text: RULES_EARLIER_TEXT, level: 'warn' });
  return out;
}

/** The checklist item that says the draft is built the earlier way (rooms R-12.6; its line carries TID.checklistRules). */
export const RULES_ITEM = 'rules';

/** The file kind of the source a failed run stopped on: the failed step is `convert:<i>`, `check:<i>` or `read:<i>` (the
 *  i-th source of the draft). A step that names no source (`suggest`, none): 'pdf' only when every source of the draft is a
 *  PDF, else undefined (the advice then stays the general one). */
export function failedSourceKind(run: Pick<RunInfo, 'error'> | null | undefined,
  sources: readonly Pick<BuildSourceInfo, 'kind'>[]): BuildSourceInfo['kind'] | undefined {
  if (!run) return undefined;
  const m = /^(?:convert|check|read):(\d+)$/.exec(run.error?.step ?? '');
  const named = m ? sources[Number(m[1])] : undefined;
  if (named) return named.kind;
  return sources.length > 0 && sources.every(s => s.kind === 'pdf') ? 'pdf' : undefined;
}

/** The advice when a PDF could not be read as a drawing (the DWG's "export a DXF from AutoCAD" sentence would be wrong
 *  for it). Since step PI (17 Dec) a picture saved as PDF is read by its colours, so the sentence asks for a clearer one. */
export const PDF_UNREADABLE_ADVICE = 'This PDF could not be read as a drawing: upload the DWG or DXF instead, a PDF plotted from '
  + 'AutoCAD or Revit, or a clearer picture of the plan (solid black walls on a light background).';
export const PDF_READ_FAILED_ADVICE = 'The PDF could not be read: tick fewer pages on the Files step, or upload the DWG or DXF instead.';

/** The Files step's bottom alert after the first reading failed; the PDF's sentence when the failed file is a PDF. */
export const START_AGAIN_ADVICE = 'Start again with other files (a DXF exported from AutoCAD reads without conversion).';
export const START_AGAIN_PDF_ADVICE = 'Start again with other files: the DWG or DXF, or a PDF plotted from AutoCAD or Revit.';

/** What to change after a failed run (RunErrorCode, U-3.4 / contracts section 3), in a plain sentence. A reading run
 *  (prepare) that stopped is read again from the Files step, not built (UR, V3-4). `opts.source`: the kind of the file the
 *  run stopped on (`failedSourceKind`): a PDF has its own sentences for the reading and converting codes. */
export function errorAdvice(code: string, kind: RunInfo['kind'] = 'build', opts: { finder2?: boolean; source?: BuildSourceInfo['kind'] } = {}): string {
  // the door finder's round (DR-3.1.5): door finder 2 failed on a floor: the first door finder is the way round
  if (kind === 'build' && code === 'detect_failed' && opts.finder2) return DETECT_FAILED_V2_ADVICE;
  if (kind === 'prepare') {
    switch (code) {
      case 'cancelled': return 'The reading was cancelled: read the drawings again, or delete this draft.';
      case 'interrupted': return 'The reading stopped (the API or the computer restarted): read the drawings again.';
      case 'invalid_output':
      case 'internal': return 'Read the drawings again; if it fails again, report it with the message above.';
      default: break;
    }
  }
  if (opts.source === 'pdf') {
    switch (code) {
      case 'not_a_drawing':
      case 'unsupported_version':
      case 'convert_failed':
      case 'convert_timeout':
      case 'convert_memory':
      case 'check_failed': return PDF_UNREADABLE_ADVICE;
      case 'read_failed':
      case 'read_timeout':
      case 'read_memory': return PDF_READ_FAILED_ADVICE;
      default: break;
    }
  }
  switch (code) {
    case 'not_a_drawing':
    case 'unsupported_version': return 'Save the drawing as a newer DWG, or export a DXF, and start again with that file.';
    case 'convert_failed':
    case 'convert_timeout':
    case 'convert_memory':
    case 'check_failed': return 'The converter could not read this DWG: export a DXF from AutoCAD and start again with it.';
    case 'read_failed':
    case 'read_timeout':
    case 'read_memory': return 'The drawing could not be read: check it opens in AutoCAD, or export a smaller DXF.';
    case 'no_floors': return 'Add a floor on the Floors step.';
    case 'bad_settings': return 'Check the Floors step: a value is out of range.';
    case 'area_empty': return 'A floor has no walls in its area: check its area on the Floors step, or the wall layers on the Layers step.';
    case 'align_failed': return 'Pick grid or two points for the alignment on the Floors step.';
    case 'detect_failed':
    case 'build_failed':
    case 'build_timeout':
    case 'build_memory': return 'Check the Layers step (a hatch or symbol layer set to walls can do this), then build again.';
    case 'invalid_output': return 'The build made a model that did not pass its checks: build again, and report it if it happens again.';
    case 'cancelled': return 'The run was cancelled: build again when ready.';
    case 'interrupted': return 'The run stopped (the API or the computer restarted): build again.';
    default: return 'Build again; if it fails again, report it with the message above.';
  }
}

/** DR-3.1.5: the advice after door finder 2 failed (`detect_failed` on a v2 run): the Layers step's, "or build with the
 *  first door finder" (the run panel's button "Build with the first door finder" saves openings 'v1' and runs again). */
export const DETECT_FAILED_V2_ADVICE = 'Check the Layers step (a hatch or symbol layer set to walls can do this), then build again, '
  + 'or build with the first door finder.';

/** The run failed in door finder 2 (DR-3.1.5): `detect_failed`, and the wrapper's message names it ("door finder 2 failed
 *  on <floor>: ...") or the draft is built with it (a run of before the round names no finder). */
export function failedInFinder2(run: Pick<RunInfo, 'kind' | 'status' | 'error'> | null | undefined, settings: Pick<BuildSettings, 'options'> | null): boolean {
  if (!run || run.kind !== 'build' || run.status !== 'failed' || run.error?.code !== 'detect_failed') return false;
  return /door finder 2/i.test(run.error.message) || (!!settings && finderOf(settings) === 'v2');
}
