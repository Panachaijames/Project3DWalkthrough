// The Files step's panel for a layered PDF (docs/fv/FV-DESIGN.md FV-6 point 3): in place of the units select. The file's
// pages as the prepare run's scan listed them (`conversion.pdf.pages`: a real file has about 100), a tick per plan page (one
// floor per page), the drawing scale, and one button that saves the choice. Ticks and scale are LOCAL until the button is
// pressed: every save of a changed choice reads the file again (about a minute on a real file), so nothing is saved per tick.
// A PDF is read in millimetres always (setPdf writes that with the choice). The page titles are drawing text: React text only.
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatNumber } from '@/lib/format';
import type { BuildSourceInfo, PdfPage, SourceSetting } from '@/upload/contracts';
import { useBuildContext, useConversion } from './context';
import { setPdf } from './settingsEdit';
import { proposalIn } from './steps';

/** The API refuses more pages than this in one choice (and a scale outside 20 - 1000, or one that is not whole). */
export const MAX_PDF_PAGES = 50;
export const MIN_PDF_SCALE = 20;
export const MAX_PDF_SCALE = 1000;
export const DEFAULT_PDF_SCALE = 100;
export const PDF_SCALE_ERROR = 'A whole number from 20 to 1000';
/** In place of "Reading the pages..." when the reading stopped before the page list was written (the run panel above says why). */
export const PDF_PAGES_STOPPED = 'The pages were not listed: the reading stopped (see the message above).';

/** The scale as a number when the text is a whole number from 20 to 1000, else null. */
export function parsePdfScale(text: string): number | null {
  const t = text.trim();
  if (!/^[0-9]+$/.test(t)) return null;
  const n = Number(t);
  return n >= MIN_PDF_SCALE && n <= MAX_PDF_SCALE ? n : null;
}

/** A page's paper size in millimetres from points (1 pt = 25.4 / 72 mm), '420 × 297 mm'; '' when the size is unreadable. */
export function paperSize(size: PdfPage['size']): string {
  const [w, h] = size ?? [];
  if (!Number.isFinite(w) || !Number.isFinite(h)) return '';
  return `${Math.round((w! * 25.4) / 72)} × ${Math.round((h! * 25.4) / 72)} mm`;
}

const plural = (n: number, one: string) => `${formatNumber(n)} ${one}${n === 1 ? '' : 's'}`;
const byNumber = (a: number, b: number) => a - b;

interface Edit { pages: number[]; scale: string }

export function PdfPages({ src, setting, disabled, reread }: {
  src: BuildSourceInfo;
  setting: SourceSetting | null;
  /** The same condition that disables the units select of a DWG: not editable, no proposal, no setting, or a run going. */
  disabled: boolean;
  /** This file is being read again after a change of its pages or scale. */
  reread: boolean;
}) {
  const { change, detail } = useBuildContext();
  const conversion = useConversion(src);
  // the reading ended without finishing (failed, cancelled, interrupted): nothing is being read any more, so "Reading the
  // pages..." / "Reading the drawings..." would stay for ever. A prepare run that is done but whose proposal is still
  // being adopted is not stopped; a later build run (the proposal is in by then) is not either.
  const run = detail.run;
  const stopped = !!run && run.kind === 'prepare' && (run.status === 'failed' || run.status === 'cancelled' || run.status === 'interrupted');
  const scaleId = useId();
  // ticks and the scale stay free while a file is read (they are local); a saved draft is not changed at all
  const locked = detail.status !== 'open';
  const saved = setting?.pdf ?? null;
  const savedPages = saved ? [...new Set(saved.pages)].sort(byNumber) : [];
  const savedScale = saved?.scale ?? DEFAULT_PDF_SCALE;
  // what staff have changed and not confirmed yet; null: the panel shows the saved choice. A new saved choice (this
  // panel's own save, or another tab's after a conflict) clears it.
  const [edit, setEdit] = useState<Edit | null>(null);
  const savedKey = `${savedPages.join(',')}@${savedScale}`;
  useEffect(() => { setEdit(null); }, [savedKey]);

  // The plan, the layer read and the report of this file follow a new reading by their cache token (context.tsx
  // sourceToken: a PDF's token holds its conversion's first note, which names the pages and scale it was read at).

  // the file's page list does not change between readings: while a new reading's report loads (its cache token moved),
  // the last list stays up, so the ticks do not blink away
  const lastPages = useRef<readonly PdfPage[] | null>(null);
  if (conversion.data?.pdf?.pages) lastPages.current = conversion.data.pdf.pages;
  const pages = conversion.data?.pdf?.pages ?? lastPages.current;
  const ticked = new Set(edit?.pages ?? savedPages);
  const scaleText = edit?.scale ?? String(savedScale);
  const scale = parsePdfScale(scaleText);
  const pagesDiffer = ticked.size !== savedPages.length || savedPages.some(n => !ticked.has(n));
  const differs = pagesDiffer || scale !== savedScale;
  const confirmed = !!setting?.unitsConfirmed && !!saved && !differs;
  const tooMany = ticked.size > MAX_PDF_PAGES;
  const blocked = disabled || ticked.size === 0 || tooMany || scale === null;

  const toggle = (n: number, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(n); else next.delete(n);
    setEdit({ pages: [...next].sort(byNumber), scale: scaleText });
  };
  const confirm = () => {
    if (blocked || scale === null) return;
    change(setPdf(src.sha1, { pages: [...ticked].sort(byNumber), scale }));
  };

  return (
    <div className="grid gap-2 rounded-md bg-muted/40 p-3 text-sm" data-testid="pdf-pages">
      <p>
        Tick the plan pages to read, one floor per page, and confirm the drawing scale. A PDF has lines and texts only, no
        blocks: furniture and doors are read from their lines, as in a DWG without blocks.
      </p>
      {saved && !setting?.unitsConfirmed && <p className="text-xs text-muted-foreground" data-testid="pdf-proposed">Proposed: the pages that name rooms.</p>}

      {pages ? (
        <>
          <ul className="max-h-72 divide-y overflow-y-auto rounded-md border bg-background" aria-label="Pages of the PDF">
            {pages.map(p => (
              <li key={p.n} className="flex items-center gap-2 px-3 py-1.5 text-xs" data-testid="pdf-page" data-n={p.n}>
                <input
                  type="checkbox"
                  className="size-4 shrink-0"
                  aria-label={`Page ${p.n}`}
                  checked={ticked.has(p.n)}
                  disabled={locked}
                  onChange={e => toggle(p.n, e.target.checked)}
                  data-testid="pdf-page-tick"
                />
                <span className="shrink-0 font-medium">{`Page ${p.n}`}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground" title={p.title} data-testid="pdf-page-title">{p.title}</span>
                <span className="shrink-0 text-muted-foreground">{paperSize(p.size)}</span>
                <span className="shrink-0 text-muted-foreground">{`${plural(p.paths, 'path')} · ${plural(p.layers, 'layer')}`}</span>
                {p.scaleText && <span className="shrink-0 font-medium" data-testid="pdf-page-scale-text">{p.scaleText}</span>}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground" data-testid="pdf-ticked">{`${ticked.size} of ${pages.length} pages ticked`}</p>
        </>
      ) : stopped && !conversion.isError ? (
        <p className="text-xs text-muted-foreground" data-testid="pdf-pages-stopped">{PDF_PAGES_STOPPED}</p>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="pdf-pages-loading">
          {conversion.isError ? 'The pages of this file could not be listed.' : 'Reading the pages...'}
        </p>
      )}
      {pagesDiffer && (
        <p className="text-xs text-muted-foreground" data-testid="pdf-floors-note">
          Floors are not changed by ticking pages: add or remove a floor for a page on the Floors step.
        </p>
      )}
      {tooMany && <p className="text-xs font-medium text-destructive" data-testid="pdf-pages-error">{`At most ${MAX_PDF_PAGES} pages can be read at once.`}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-medium text-muted-foreground" htmlFor={scaleId}>Scale 1:</label>
        <Input
          id={scaleId}
          type="number"
          step={1}
          className="h-8 w-24"
          value={scaleText}
          disabled={locked}
          aria-invalid={scale === null}
          onChange={e => setEdit({ pages: [...ticked].sort(byNumber), scale: e.target.value })}
          data-testid="pdf-scale"
        />
        {!confirmed && (
          <Button size="sm" disabled={blocked} onClick={confirm} data-testid="pdf-confirm">
            {differs ? 'Read these pages' : 'Confirm pages'}
          </Button>
        )}
        {confirmed && saved && (
          <span className="text-xs text-emerald-700" data-testid="pdf-confirmed">{`Confirmed: pages ${savedPages.join(', ')} at 1:${saved.scale}`}</span>
        )}
        {!proposalIn(detail) && !stopped && <span className="text-xs text-muted-foreground">Reading the drawings...</span>}
      </div>
      {scale === null && <p className="text-xs font-medium text-destructive" data-testid="pdf-scale-error">{PDF_SCALE_ERROR}</p>}
      {reread && <p className="text-xs font-medium" data-testid="pdf-rereading">Reading the chosen pages again...</p>}
    </div>
  );
}
