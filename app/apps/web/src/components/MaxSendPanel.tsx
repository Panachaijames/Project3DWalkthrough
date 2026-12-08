// From 3ds Max (step BE, docs/boxes/BE-DESIGN.md BE-2.9, BE-8.3): the panel at the left of the version page's viewer area
// (480 px, under the app bar and the carried-edits note; no overlay, so the viewer stays usable beside it; Esc, × and
// Cancel close it). Steps:
//   1. a file input (.json; over 2 MiB, not JSON or not an object: "This is not a Send to walkthrough file");
//   2. the page's furniture saver must be idle and clean (settled()): a change on screen is sent first, then the file is
//      posted to readMaxSend (which writes nothing);
//   3. the summary, the read-as line (a version select for a scene built before the Send button), the sections as tables
//      (Conflicts with "keep the app's", Changes and what follows from them, Heights with "take 3ds Max's", Kept from the
//      app, Not applied, Notes); a tick or a version change posts again; the 3ds Max place of every changed or new box is
//      outlined in the viewer (FurnitureApi.preview); a row's click selects its box and shows its floor;
//   4. Apply (disabled when nothing would change): when the furniture was saved since the answer was worked out, the file is
//      read again ("The furniture changed while this was open: read again"; also by itself while the panel is open); when
//      the answer was worked against a revision newer than this tab's (saved in another tab), the page first takes it over
//      (refresh: the saver adopts it when idle), then the answer is current; else the page applies it (one undoable step,
//      one PUT) and the panel closes;
//   5. Cancel changes nothing. A refused file shows the API's sentence; a file of a later version links to it; a refusal
//      of a scene read by its script's version (a scene built before the button) keeps the version select, so staff can
//      answer it by choosing another version (the review BER, R2-5). The select offers this page's version and earlier
//      ones with furniture (a later one is always refused).
// Every text from the drawing, the record or the file (kind labels, names, families, the scene's name, the API's
// sentences) is React text only.
import type { Viewer } from '@walkthrough/viewer';
import { FileUp, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ApiError } from '@/api/client';
import { readMaxSend } from '@/api/generated/sdk.gen';
import type { MaxSendAnswer, MaxSendRequest, MaxSendRow } from '@/api/generated/types.gen';
import {
  errorReason, MAX_SEND_NOTHING, MAX_SEND_READING, MAX_SEND_REREAD, MAX_SEND_WAITING, maxSendHeightText, maxSendNotSaved,
  maxSendReadAsText, maxSendSummaryText,
} from '@/lib/format';
import { applyDecision, outlinesOf, readSendText, sectionsOf, type ApplyDecision } from '@/lib/maxSend';
import type { HeightsSaver, SaverState } from '@/lib/useHeightsSaver';
import { cn } from '@/lib/utils';

export const MAX_SEND_PANEL_PX = 480;

/** The post (the generated client's readMaxSend; tests pass their own). */
export type ReadMaxSend = (path: { projectId: string; version: number }, body: MaxSendRequest) => Promise<MaxSendAnswer>;
export const postMaxSend: ReadMaxSend = async (path, body) => (await readMaxSend({ path, body, throwOnError: true })).data;

export interface MaxSendPanelProps {
  projectId: string;
  version: number;
  /** The project's versions (the read-as select offers those with furniture). */
  versions: readonly { version: number; hasFurniture: boolean }[];
  /** The panel's top in px (under the app bar, the carried-edits note and the applied line). */
  top: number;
  /** The saver's state (the panel renders again on each change: it waits for a clean saver). */
  saverState: SaverState;
  saver: Pick<HeightsSaver, 'settled' | 'revision' | 'flush'>;
  /** The viewer on screen, or null. */
  viewer: () => Viewer | null;
  /** Apply the answer (the page: one undoable step, the saver, the line under the app bar). */
  onApply: (answer: MaxSendAnswer) => void;
  onClose: () => void;
  /** This tab is behind the saved revision the answer names: read the saved record again (the saver takes it over). */
  refresh?: () => void;
  read?: ReadMaxSend;
}

/** A refusal's words; `later`: the version a later-version file is from (a link); `choose`: the version a scene built
 * before the button was read as (the version select stays, so another can be chosen). */
type Problem = { message: string; later?: number; choose?: number };
type Phase = 'pick' | 'waiting' | 'reading' | 'answer' | 'problem';

/** A refusal's or a fault's words, and the version a later-version file is from. */
function problemOf(err: unknown): Problem {
  if (err instanceof ApiError && err.code === 'max_send_refused') {
    const d = err.details as { reason?: unknown; version?: unknown; identity?: unknown } | null;
    const script = d?.identity === 'script', version = typeof d?.version === 'number' ? d.version : undefined;
    const later = d?.reason === 'later-version' && !script ? version : undefined;
    const choose = script ? version : undefined;
    return { message: err.message, ...(later !== undefined ? { later } : {}), ...(choose !== undefined ? { choose } : {}) };
  }
  return { message: errorReason(err) };
}

function Section({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section className="grid gap-1" data-testid={testId}>
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** The box a row names: '<kind> · <name or family>'; the id (or the id it gets) muted. */
function BoxCell({ row }: { row: MaxSendRow }) {
  const label = [row.kindLabel, row.name || row.family].filter(Boolean).join(' · ');
  const id = row.id ?? row.newId ?? '';
  return (
    <TableCell className="max-w-56 whitespace-normal">
      <span className="block truncate" title={label}>{label}</span>
      {id && <span className="block truncate text-xs text-muted-foreground">{row.id ? id : `new: ${id}`}</span>}
    </TableCell>
  );
}

export function MaxSendPanel({ projectId, version, versions, top, saverState, saver, viewer, onApply, onClose, refresh, read = postMaxSend }: MaxSendPanelProps) {
  const [file, setFile] = useState<{ name: string; json: Record<string, unknown> } | null>(null);
  const [phase, setPhase] = useState<Phase>('pick');
  const [answer, setAnswer] = useState<MaxSendAnswer | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [keepApp, setKeepApp] = useState<string[]>([]);
  const [takeHeights, setTakeHeights] = useState<string[]>([]);
  const [asVersion, setAsVersion] = useState<number | null>(null);
  const [reread, setReread] = useState(false);
  const seq = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  // the outlines of the 3ds Max places while an answer is shown; none when the panel goes
  useEffect(() => {
    const f = viewer()?.furniture;
    if (!f?.preview) return;
    f.preview(answer ? outlinesOf(answer, viewer()?.getFurnitureEdits?.() ?? {}) : null);
  }, [answer, viewer]);
  useEffect(() => () => { viewer()?.furniture?.preview?.(null); seq.current++; }, [viewer]);

  // step 2: post once the saver is idle and clean; again after a tick, a version change, or a save made meanwhile
  const options = useMemo(() => ({ keepApp, takeHeights, asVersion }), [keepApp, takeHeights, asVersion]);
  const settledNow = saver.settled() !== null;
  useEffect(() => {
    if (phase !== 'waiting' || !file || !settledNow) return;
    const n = ++seq.current;
    setPhase('reading');
    const body: MaxSendRequest = {
      file: file.json,
      ...(options.keepApp.length ? { keepApp: options.keepApp } : {}),
      ...(options.takeHeights.length ? { takeHeights: options.takeHeights } : {}),
      ...(options.asVersion !== null ? { asVersion: options.asVersion } : {}),
    };
    read({ projectId, version }, body).then(
      a => { if (seq.current !== n) return; setAnswer(a); setProblem(null); setPhase('answer'); },
      err => { if (seq.current !== n) return; setAnswer(null); setProblem(problemOf(err)); setPhase('problem'); },
    );
  }, [phase, file, settledNow, options, read, projectId, version]);

  // the furniture was saved in this tab since the answer was worked out: read again, and say so; the answer names a newer
  // revision than this tab knows (saved in another tab): take that over first (once per answer), the answer is then current
  const revisionNow = saver.revision();
  const refreshed = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== 'answer' || !answer || !settledNow) return;
    if (revisionNow > answer.revision) {
      setReread(true);
      setPhase('waiting');
    } else if (revisionNow < answer.revision && refreshed.current !== answer.revision) {
      refreshed.current = answer.revision;
      refresh?.();
    }
  }, [phase, answer, settledNow, revisionNow, refresh]);

  const again = () => { if (file) { setPhase('waiting'); } };
  const chooseFile = async (f: File | undefined) => {
    seq.current++;
    setAnswer(null);
    setReread(false);
    setKeepApp([]);
    setTakeHeights([]);
    setAsVersion(null);
    if (!f) { setFile(null); setPhase('pick'); return; }
    const r = readSendText(await f.text(), f.size);
    if (!r.ok) { setFile(null); setProblem({ message: r.error }); setPhase('problem'); return; }
    setProblem(null);
    setFile({ name: f.name, json: r.file });
    setPhase('waiting');
    saver.flush();                                    // a change on screen not sent yet goes now
  };
  const toggle = (list: string[], key: string, on: boolean) => (on ? [...new Set([...list, key])] : list.filter(k => k !== key));

  const v = viewer();
  const decision: ApplyDecision | null = answer && v
    ? applyDecision(answer, revisionNow, v.getFurnitureEdits?.() ?? {}, v.getHeights())
    : null;
  const canApply = phase === 'answer' && !!answer && decision !== null && decision !== 'nothing' && !!v?.setFurnitureEdits;
  const apply = () => {
    if (!answer || !v) return;
    const d = applyDecision(answer, saver.revision(), v.getFurnitureEdits?.() ?? {}, v.getHeights());
    if (d === 'nothing') return;
    if (d === 'reread' || saver.settled() === null) {
      setReread(true);
      if (saver.revision() < answer.revision) refresh?.();          // behind another tab's save: take it over first
      else { setPhase('waiting'); saver.flush(); }                   // saved here since: read the file again
      return;
    }
    onApply(answer);
    onClose();
  };
  const selectRow = (row: MaxSendRow) => {
    const id = row.id;
    const f = v?.furniture;
    if (!id || !f) return;
    const floor = f.pieces().find(p => p.id === id)?.floor;
    if (floor) v.showFloors(floor);
    f.select?.([id]);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };

  const sections = answer ? sectionsOf(answer.rows) : null;
  const furnished = versions.filter(x => x.hasFurniture && x.version <= version);
  /** The read-as version select (a scene built before the button): beside the answer, or under a refusal it can answer. */
  const versionSelect = (shown: number) => (
    <select
      className="h-7 rounded-md border px-1 text-xs"
      aria-label="Read the file as version"
      data-testid="max-send-version"
      value={String(asVersion ?? shown)}
      disabled={phase !== 'answer' && phase !== 'problem'}
      onChange={e => { setAsVersion(Number(e.target.value)); again(); }}
    >
      {furnished.map(x => <option key={x.version} value={String(x.version)}>{`v${x.version}`}</option>)}
    </select>
  );
  const status = phase === 'waiting'
    ? (saverState.status === 'error' ? maxSendNotSaved(saverState.reason ?? 'unknown error') : MAX_SEND_WAITING)
    : phase === 'reading' ? MAX_SEND_READING : null;
  const rowsTable = (rows: MaxSendRow[], tick?: boolean) => (
    <Table className="text-xs">
      <TableHeader>
        <TableRow>
          {tick && <TableHead className="w-10" title="Keep the app's value (off: 3ds Max's)">App's</TableHead>}
          <TableHead>Box</TableHead>
          <TableHead>Floor</TableHead>
          <TableHead>What</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(r => (
          <TableRow
            key={`${r.group}:${r.key}`}
            data-testid="max-send-row"
            data-key={r.key}
            data-group={r.group}
            data-id={r.id ?? undefined}
            className={cn(r.id && 'cursor-pointer')}
            title={r.id ? 'Select this box in the viewer' : r.newId ? 'A new box: it is made when the file is applied' : undefined}
            onClick={() => selectRow(r)}
          >
            {tick && (
              <TableCell onClick={e => e.stopPropagation()}>
                <Checkbox
                  checked={keepApp.includes(r.key)}
                  aria-label="Keep the app's"
                  data-testid="max-send-keep-app"
                  data-key={r.key}
                  disabled={phase !== 'answer'}
                  onCheckedChange={on => { setKeepApp(k => toggle(k, r.key, on === true)); again(); }}
                />
              </TableCell>
            )}
            <BoxCell row={r} />
            <TableCell className="max-w-24 truncate" title={r.floorName}>{r.floorName}</TableCell>
            <TableCell className="max-w-48 whitespace-normal" data-testid="max-send-detail">{r.detail}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <aside
      className="fixed left-0 bottom-0 z-20 flex flex-col border-r bg-background shadow-lg"
      style={{ top, width: MAX_SEND_PANEL_PX }}
      aria-label="From 3ds Max"
      data-testid="max-send-panel"
      data-phase={phase}
      onKeyDown={onKeyDown}
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <FileUp className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 className="text-sm font-semibold">From 3ds Max</h2>
        <Button variant="ghost" size="icon" className="ml-auto size-7" aria-label="Close" title="Close (Esc): nothing is applied" onClick={onClose} data-testid="max-send-close">
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="grid gap-2 border-b px-3 py-2 text-sm">
        <label className="text-xs text-muted-foreground" htmlFor="max-send-file">
          The .json file the button "Send to walkthrough..." of the 3ds Max script wrote
        </label>
        <input
          ref={input}
          id="max-send-file"
          type="file"
          accept=".json,application/json"
          className="text-xs"
          data-testid="max-send-file"
          onChange={e => { void chooseFile(e.target.files?.[0]); }}
        />
        {status && <p className="text-xs text-muted-foreground" data-testid="max-send-status">{status}</p>}
        {reread && phase !== 'pick' && <p className="text-xs text-amber-800" data-testid="max-send-reread">{MAX_SEND_REREAD}</p>}
        {problem && (
          <p className="text-sm text-destructive" role="alert" data-testid="max-send-error">
            {problem.message}
            {problem.later !== undefined && (
              <>
                {' '}
                <Link className="underline" to={`/projects/${projectId}/v/${problem.later}`} data-testid="max-send-open-version">{`Open v${problem.later}`}</Link>
              </>
            )}
          </p>
        )}
        {problem?.choose !== undefined && file && furnished.length > 1 && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="max-send-read-as">
            <span className="min-w-0 flex-1">Read the file as another version:</span>
            {versionSelect(problem.choose)}
          </p>
        )}
      </div>
      {answer && sections && (
        <>
          <div className="grid gap-1 border-b px-3 py-2 text-sm">
            <p data-testid="max-send-summary">{maxSendSummaryText(answer.sent, answer.readAs.version, answer.counts)}</p>
            <p className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="max-send-read-as">
              <span className="min-w-0 flex-1">{maxSendReadAsText(answer.readAs.version, answer.readAs.why)}</span>
              {answer.readAs.identity === 'script' && furnished.length > 1 && versionSelect(answer.readAs.version)}
            </p>
          </div>
          <ScrollArea className="min-h-0 flex-1">
            <div className="grid gap-3 px-3 py-2">
              {sections.conflicts.length > 0 && (
                <Section title="Conflicts: changed in 3ds Max and in the app" testId="max-send-conflicts">
                  <p className="text-xs text-muted-foreground">3ds Max's change is applied unless "App's" is ticked.</p>
                  {rowsTable(sections.conflicts, true)}
                </Section>
              )}
              {sections.changes.length > 0 && <Section title="Changes" testId="max-send-changes">{rowsTable(sections.changes)}</Section>}
              {answer.heights.length > 0 && (
                <Section title="Heights" testId="max-send-heights">
                  <ul className="grid gap-1 text-xs">
                    {answer.heights.map(h => (
                      <li key={h.kind} className="flex items-center gap-2">
                        <Checkbox
                          checked={takeHeights.includes(h.kind)}
                          aria-label={`Take 3ds Max's height for ${h.label}`}
                          data-testid="max-send-take-height"
                          data-kind={h.kind}
                          disabled={phase !== 'answer'}
                          onCheckedChange={on => { setTakeHeights(k => toggle(k, h.kind, on === true)); again(); }}
                        />
                        <span>{maxSendHeightText(h)}</span>
                        <span className="text-muted-foreground">take 3ds Max's</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
              {sections.kept.length > 0 && <Section title="Kept from the app" testId="max-send-kept">{rowsTable(sections.kept)}</Section>}
              {sections.notApplied.length > 0 && <Section title="Not applied" testId="max-send-not-applied">{rowsTable(sections.notApplied)}</Section>}
              {answer.notes.length > 0 && (
                <Section title="Notes" testId="max-send-notes">
                  <ul className="list-disc pl-4 text-xs">{answer.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                </Section>
              )}
              {decision === 'nothing' && <p className="text-xs text-muted-foreground" data-testid="max-send-nothing">{MAX_SEND_NOTHING}</p>}
            </div>
          </ScrollArea>
        </>
      )}
      {!answer && <div className="flex-1" />}
      <footer className="flex items-center justify-end gap-2 border-t px-3 py-2">
        <Button variant="outline" size="sm" onClick={onClose} data-testid="max-send-cancel">Cancel</Button>
        <Button size="sm" disabled={!canApply} onClick={apply} data-testid="max-send-apply" title={decision === 'nothing' ? MAX_SEND_NOTHING : undefined}>
          Apply
        </Button>
      </footer>
    </aside>
  );
}
