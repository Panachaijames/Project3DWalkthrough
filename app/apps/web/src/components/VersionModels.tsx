// Step FV on the version page (docs/fv/FV-DESIGN.md FV-2.1 items 3, 4 and 6, FV-2.8): the furniture models.
//   * useVersionModels  the company library (one cached query, read again on focus and every 30 s at most): the viewer
//                       starts with the library the loader read (ViewerProject.library) and gets every newer revision
//                       through viewer.setLibrary; after a family choice made in this viewer it asks once per family and
//                       model and visit "Use <model> for this family (<family>) in every project?", whose Yes adds the
//                       drawing's family to the model's families in the library (If-Match; a stale revision is read again
//                       and the write sent once more; family_taken's sentence shown as it is)
//   * FamilyAskLine     that question, a line under the app bar, until closed
//   * BudgetLine        "Furniture 0.71 M · structure 0.06 M of 2 M triangles" beside the save line, amber from 1.5 M, red
//                       above 2 M, the heaviest model named in its title; read from the viewer once a second (the model
//                       copies load, and the legend's ticks change what shows, without an event)
// Library texts (model names, families) and drawing texts are untrusted: React text only.
import { useQuery } from '@tanstack/react-query';
import type { FurnitureEdits, Viewer } from '@walkthrough/viewer';
import { Armchair, Check, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { listLibraryOptions } from '@/api/generated/@tanstack/react-query.gen';
import type { LibraryIndex } from '@/api/generated/types.gen';
import { Button } from '@/components/ui/button';
import { STALE_TEXT } from '@/library/text';
import { useLibraryWriter } from '@/library/useLibraryWriter';
import { cn } from '@/lib/utils';
import { budgetOf, drawingFamily, holdsFamily, newFamilyChoice, toViewerLibrary, type BudgetLevel } from '@/lib/viewerLibrary';

/** The question's line under the app bar (px), as the 3ds Max line's. */
export const FAMILY_ASK_PX = 32;
/** How often the budget line reads the viewer (ms). */
export const BUDGET_EVERY_MS = 1000;

export const familyAskText = (name: string, family: string): string => `Use ${name} for this family (${family}) in every project?`;
export const familyDoneText = (name: string, family: string): string => `Saved in the library: boxes of ${family} show ${name} in every project.`;
export const familyFailedText = (message: string): string => `Not saved in the library: ${message}`;
export const MODEL_GONE_TEXT = 'This model is no longer in the library.';

export interface FamilyAsk {
  /** The family's form (the choice's key) and as the drawing writes it. */
  form: string;
  family: string;
  /** The model chosen for it, and its name. */
  key: string;
  name: string;
  state: 'ask' | 'saving' | 'done' | 'failed';
  message: string | null;
}

export interface VersionModelsOptions {
  /** The version has furniture (else nothing is read). */
  enabled: boolean;
  /** The live viewer, or null. */
  getViewer: () => Viewer | null;
  /** The version on screen: a new one forgets the question and what was asked. */
  projectKey: string;
  /** The library revision the viewer's project started with (null: none). */
  startRevision: number | null;
}

export function useVersionModels({ enabled, getViewer, projectKey, startRevision }: VersionModelsOptions) {
  const library = useQuery({ ...listLibraryOptions(), enabled, staleTime: 30_000, refetchOnWindowFocus: true, retry: false });
  const writer = useLibraryWriter();
  const data = useRef<LibraryIndex | null>(null);
  data.current = library.data ?? null;
  const viewerOf = useRef(getViewer);
  viewerOf.current = getViewer;
  /** The library revision the viewer on screen has (null: none or not known). */
  const given = useRef<number | null>(null);
  /** The furniture record this viewer showed last (to see what an edit chose). */
  const last = useRef<FurnitureEdits | null>(null);
  /** `${form}\n${key}` asked this visit of the version. */
  const asked = useRef(new Set<string>());
  const [ask, setAsk] = useState<FamilyAsk | null>(null);

  /** The newest library to the viewer, when it has another revision. */
  const push = useCallback(() => {
    const v = viewerOf.current(), lib = data.current;
    if (!v?.setLibrary || !lib || given.current === lib.revision) return;
    v.setLibrary(toViewerLibrary(lib));
    given.current = lib.revision;
  }, []);
  useEffect(() => { push(); }, [library.data, push]);

  // FVR R3-5: a layout effect, so it runs before the passive effect that makes the viewer (ViewerHost, a child: its create
  // effect calls viewerCreated, which sets `last`). As a passive effect it ran after the child's and wiped `last` at each
  // visit's start, so the first unrelated edit counted every saved family choice as new and asked about it again.
  useLayoutEffect(() => {
    asked.current = new Set();
    last.current = null;
    setAsk(null);
  }, [projectKey]);

  /** A viewer was made (or made again) from the page's project: it has the loader's library; a newer one follows. */
  const viewerCreated = useCallback((record: FurnitureEdits) => {
    given.current = startRevision;
    last.current = record;
    push();
  }, [startRevision, push]);

  /** The furniture record after an edit made in this viewer (boxeschange). */
  const edited = useCallback((after: FurnitureEdits) => {
    const before = last.current;
    last.current = after;
    const families = after.modelChoices?.families ?? {};
    setAsk(a => (a && a.state === 'ask' && families[a.form] !== a.key ? null : a));      // its choice undone: not asked any more
    const made = newFamilyChoice(before, after);
    if (!made) return;
    const id = `${made.form}\n${made.key}`;
    const model = data.current?.models.find(m => m.key === made.key);
    if (asked.current.has(id) || !model || holdsFamily(model.families, made.form)) return;
    asked.current.add(id);
    const family = drawingFamily(viewerOf.current()?.furniture?.pieces() ?? [], made.form);
    setAsk({ form: made.form, family, key: made.key, name: model.name, state: 'ask', message: null });
  }, []);

  /** The record shown after edits from elsewhere (no question for those). */
  const remote = useCallback((record: FurnitureEdits) => { last.current = record; }, []);

  const close = useCallback(() => setAsk(null), []);

  /** Yes: the drawing's family added to the model's families (one more try after a stale revision). */
  const answer = useCallback(async () => {
    const a = ask;
    if (!a || a.state !== 'ask') return;
    const same = (x: FamilyAsk | null) => !!x && x.form === a.form && x.key === a.key;
    const set = (state: FamilyAsk['state'], message: string | null = null) => setAsk(x => (same(x) ? { ...x!, state, message } : x));
    set('saving');
    for (let attempt = 0; attempt < 2; attempt++) {
      const model = data.current?.models.find(m => m.key === a.key);
      if (!model) { set('failed', MODEL_GONE_TEXT); return; }
      if (holdsFamily(model.families, a.form)) { set('done'); return; }       // saved meanwhile (another tab)
      const out = await writer.change(a.key, { families: [...model.families, a.family] });
      if (out.ok) { set('done'); return; }
      if (out.aborted) return;
      if (!out.stale) { set('failed', out.failure.message); return; }
      if (out.library) data.current = out.library;                         // read again: the next try works on it
    }
    set('failed', STALE_TEXT);
  }, [ask, writer]);

  return { library: library.data ?? null, ask, answer, close, viewerCreated, edited, remote };
}

/** The question's line (role status), at `top` under the app bar. */
export function FamilyAskLine({ ask, top, onYes, onClose }: { ask: FamilyAsk; top: number; onYes: () => void; onClose: () => void }) {
  const text = ask.state === 'done' ? familyDoneText(ask.name, ask.family)
    : ask.state === 'failed' ? familyFailedText(ask.message ?? '')
      : familyAskText(ask.name, ask.family);
  return (
    <div
      role="status"
      className={cn(
        'fixed inset-x-0 z-10 flex items-center gap-2 border-b px-4 text-sm',
        ask.state === 'failed' ? 'border-red-200 bg-red-50 text-red-950' : 'border-violet-200 bg-violet-50 text-violet-950',
      )}
      style={{ top, height: FAMILY_ASK_PX }}
      data-testid="family-ask"
      data-state={ask.state}
    >
      {ask.state === 'done' ? <Check className="size-4 shrink-0" aria-hidden="true" /> : <Armchair className="size-4 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 truncate" title={text} data-testid="family-ask-text">{text}</span>
      {(ask.state === 'ask' || ask.state === 'saving') && (
        <Button size="xs" variant="outline" className="shrink-0 bg-background" disabled={ask.state === 'saving'} onClick={onYes} data-testid="family-ask-yes"
          title="Add this family to the model's families in the library">
          {ask.state === 'saving' && <Loader2 className="animate-spin" aria-hidden="true" />}
          Yes
        </Button>
      )}
      <Button variant="ghost" size="icon" className="ml-auto size-6 shrink-0" aria-label="Close this line" title="Close this line" onClick={onClose}
        data-testid="family-ask-close">
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

const LEVEL_CLASS: Record<BudgetLevel, string> = {
  ok: 'text-muted-foreground',
  amber: 'rounded bg-amber-100 px-1.5 text-amber-900',
  red: 'rounded bg-red-100 px-1.5 font-medium text-red-900',
};

/**
 * FVR R5-2: the budget line's flex-shrink is 100000 against the app bar title's 1, so when the bar is crowded the browser takes the
 * whole shortfall from this line until it is 0 px wide (the title's share rounds to nothing), and only then from the title. Only
 * while the line is quiet (level 'ok'): a warning is never the first to go, so at amber or red the line keeps the default
 * flex-shrink 1 and the line and the project's name give way together. The full literal is kept here: Tailwind finds a class
 * only as literal text in a source file.
 */
export const BUDGET_SHRINK = 'shrink-[100000]';

/** The budget line (nothing until the viewer counts: a viewer of before step FV has no budget). */
export function BudgetLine({ getViewer }: { getViewer: () => Viewer | null }) {
  const [shown, setShown] = useState<ReturnType<typeof budgetOf> | null>(null);
  useEffect(() => {
    const read = () => {
      const b = getViewer()?.furniture?.budget?.();
      const next = b ? budgetOf(b) : null;
      setShown(s => (s?.text === next?.text && s?.level === next?.level && s?.heaviest === next?.heaviest ? s : next));
    };
    read();
    const t = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') read(); }, BUDGET_EVERY_MS);
    return () => clearInterval(t);
  }, [getViewer]);
  if (!shown) return null;
  const title = shown.heaviest ? `${shown.text}. ${shown.heaviest}` : shown.text;
  return (
    <span className={cn('hidden min-w-0 truncate text-xs whitespace-nowrap xl:inline', shown.level === 'ok' && BUDGET_SHRINK, LEVEL_CLASS[shown.level])} title={title} data-testid="budget-line" data-level={shown.level}>
      {shown.text}
    </span>
  );
}
