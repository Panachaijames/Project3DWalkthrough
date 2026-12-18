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
import { SCALE_MAX, SCALE_MIN, setPdf } from './settingsEdit';
import { proposalIn } from './steps';

/** The API refuses more pages than this in one choice (and a scale outside 20 - 1000, or one that is not whole). */
export const MAX_PDF_PAGES = 50;
export const MIN_PDF_SCALE = SCALE_MIN;
export const MAX_PDF_SCALE = SCALE_MAX;
export const DEFAULT_PDF_SCALE = 100;
export const PDF_SCALE_ERROR = 'A whole number from 20 to 1000';
/** In place of "Reading the pages..." when the reading stopped before the page list was written (the run panel above says why). */
export const PDF_PAGES_STOPPED = 'The pages were not listed: the reading stopped (see the message above).';
/** The Files step's intro to a PDF, and the sentence after it that holds only while some page is not a picture (a picture has
 *  no lines to read doors from: `PICTURE_INTRO` says what a picture gives). */
export const PDF_INTRO = 'Tick the plan pages to read, one floor per page, and confirm the drawing scale.';
export const PDF_NO_BLOCKS = 'A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG without blocks.';
/** The note under the intro while the proposal is unconfirmed: which pages were proposed (a picture proposes its first page;
 *  a page with no layers, a PDF printed without them, has no room names to go by: it is the page with the most lines). */
export const PDF_PROPOSED = 'Proposed: the pages that name rooms.';
export const PDF_PROPOSED_PICTURE = 'Proposed: the first picture page.';
export const PDF_PROPOSED_LINES = 'Proposed: the page with the most lines.';
export const PDF_PROPOSED_LINES_MANY = 'Proposed: the pages with the most lines.';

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

// ---- A picture page (step PI, 17 Dec). A PDF that holds only a picture (saved from Photoshop: one page, one JPEG) is read by
// its colours. The page list marks such a page by its title alone: `Picture <W> × <H> px` (U+00D7) with no paths and no
// layers. A picture has no scale of its own: the proposed scale is a guess from the furniture's size, and staff correct it
// here by the real width of the whole picture. The scale stays what it is for a vector PDF: 1:N of the PAGE in points.

export const PICTURE_INTRO = 'A picture page is read by its colours: solid black as walls and columns, each flat coloured area as a floor, '
  + 'each white shape on a coloured floor as a furniture box. Doors, glass and room names cannot be read from a picture.';
export const PICTURE_SCALE_NOTE = 'A picture has no scale of its own: the proposed scale is a guess from the furniture\'s size. '
  + 'Type the real width of the whole picture, a scale you know, or set it on the Floors step from a length you know.';

/** The pixel size a picture page's title names, or null when the page is not a picture page: the title must be exactly
 *  `Picture <W> × <H> px` and the page must have no paths (a vector page that happens to be titled so is not a picture). */
export function pictureOf(page: Pick<PdfPage, 'title' | 'paths'>): { width: number; height: number } | null {
  if (page.paths !== 0 || typeof page.title !== 'string') return null;
  const m = /^Picture ([0-9]+) \u00D7 ([0-9]+) px$/.exec(page.title);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

/** A page's width in millimetres from its size in points; null when the size is unreadable. */
function pageWidthMm(size: PdfPage['size']): number | null {
  const w = (size ?? [])[0];
  return typeof w === 'number' && Number.isFinite(w) && w > 0 ? (w * 25.4) / 72 : null;
}
/** A page's height in millimetres, likewise. */
function pageHeightMm(size: PdfPage['size']): number | null {
  const h = (size ?? [])[1];
  return typeof h === 'number' && Number.isFinite(h) && h > 0 ? (h * 25.4) / 72 : null;
}

/** The real size in metres of a page of `size` points at 1:`scale` (width = points * 25.4 / 72 mm * scale / 1000); null when
 *  the size is unreadable or the scale is not a number. Not rounded. */
export function pictureMetres(size: PdfPage['size'], scale: number): { width: number; height: number } | null {
  const w = pageWidthMm(size);
  const h = pageHeightMm(size);
  if (w === null || h === null || !Number.isFinite(scale)) return null;
  return { width: (w * scale) / 1000, height: (h * scale) / 1000 };
}

/** The scale (whole, 20 - 1000) at which the page is `metres` wide, round(metres * 1000 / width in mm); null when that is
 *  outside 20 - 1000 or the size or the width is not a usable number. */
export function scaleForWidth(size: PdfPage['size'], metres: number): number | null {
  const w = pageWidthMm(size);
  if (w === null || !Number.isFinite(metres)) return null;
  const n = Math.round((metres * 1000) / w);
  return n >= MIN_PDF_SCALE && n <= MAX_PDF_SCALE ? n : null;
}

/** The widths in metres a page can have: at 1:20 and at 1:1000; null when the size is unreadable. */
export function pictureWidthRange(size: PdfPage['size']): { min: number; max: number } | null {
  const w = pageWidthMm(size);
  return w === null ? null : { min: (w * MIN_PDF_SCALE) / 1000, max: (w * MAX_PDF_SCALE) / 1000 };
}

/** `At 1:<N> this picture is <X> m wide and <Y> m high.` (one decimal); '' when the scale is not valid. */
export function pictureSizeText(size: PdfPage['size'], scale: number | null): string {
  const m = scale === null ? null : pictureMetres(size, scale);
  return m ? `At 1:${scale} this picture is ${m.width.toFixed(1)} m wide and ${m.height.toFixed(1)} m high.` : '';
}

/** `A picture this size can be <min> m to <max> m wide.`; '' when the size is unreadable. */
export function pictureWidthErrorText(size: PdfPage['size']): string {
  const r = pictureWidthRange(size);
  return r ? `A picture this size can be ${r.min.toFixed(1)} m to ${r.max.toFixed(1)} m wide.` : '';
}

/** The note under the intro, true of the pages that were proposed (`proposed`: the saved choice, still unconfirmed); null when
 *  nothing can be claimed yet: the page list is not in, a proposed page is not in it, or no page was proposed. Every proposed
 *  page a picture: the first picture page. Every one a vector page with no layers (a PDF printed without them; room names are
 *  read from layers, so such a page never "names rooms"): the page with the most lines. Anything else: the pages that name rooms. */
export function proposalNote(pages: readonly Pick<PdfPage, 'n' | 'title' | 'paths' | 'layers'>[] | null | undefined,
  proposed: readonly number[]): string | null {
  if (!pages || proposed.length === 0) return null;
  const listed = proposed.map(n => pages.find(p => p.n === n));
  if (listed.some(p => !p)) return null;
  if (listed.every(p => pictureOf(p!))) return PDF_PROPOSED_PICTURE;
  if (listed.every(p => !pictureOf(p!) && p!.layers === 0)) return proposed.length === 1 ? PDF_PROPOSED_LINES : PDF_PROPOSED_LINES_MANY;
  return PDF_PROPOSED;
}

const plural = (n: number, one: string) => `${formatNumber(n)} ${one}${n === 1 ? '' : 's'}`;
const byNumber = (a: number, b: number) => a - b;

/** `width`: the text in the real-width field (typed this edit); it clears with any other change, like the rest of the edit. */
interface Edit { pages: number[]; scale: string; width?: string }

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
  const widthId = useId();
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
  // picture pages (step PI): the intro when any LISTED page is one; the real-size block for the first TICKED one
  const anyPicture = !!pages && pages.some(p => pictureOf(p));
  // every listed page is a picture: the "no blocks, doors from lines" sentence does not apply
  const allPictures = !!pages && pages.length > 0 && pages.every(p => pictureOf(p));
  // what the SAVED proposal was (nothing is claimed until the list is in; `proposalNote`)
  const proposedNote = saved && !setting?.unitsConfirmed ? proposalNote(pages, savedPages) : null;
  const picturePage = pages?.find(p => ticked.has(p.n) && pictureOf(p)) ?? null;
  const widthText = edit?.width;
  const widthTyped = widthText === undefined || widthText.trim() === '' ? NaN : Number(widthText);
  const widthRefused = !!picturePage && Number.isFinite(widthTyped) && scaleForWidth(picturePage.size, widthTyped) === null;
  const widthShown = widthText ?? (picturePage && scale !== null ? (pictureMetres(picturePage.size, scale)?.width.toFixed(1) ?? '') : '');
  const pictureSize = picturePage ? pictureSizeText(picturePage.size, scale) : '';

  const toggle = (n: number, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(n); else next.delete(n);
    setEdit({ pages: [...next].sort(byNumber), scale: scaleText });
  };
  // typing the real width of the whole picture sets the scale (a width no scale from 20 to 1000 gives leaves it alone)
  const typeWidth = (text: string, page: PdfPage) => {
    const w = text.trim() === '' ? NaN : Number(text);
    const n = Number.isFinite(w) ? scaleForWidth(page.size, w) : null;
    setEdit({ pages: [...ticked].sort(byNumber), scale: n === null ? scaleText : String(n), width: text });
  };
  const confirm = () => {
    if (blocked || scale === null) return;
    change(setPdf(src.sha1, { pages: [...ticked].sort(byNumber), scale }));
  };

  return (
    <div className="grid gap-2 rounded-md bg-muted/40 p-3 text-sm" data-testid="pdf-pages">
      <p>{allPictures ? PDF_INTRO : `${PDF_INTRO} ${PDF_NO_BLOCKS}`}</p>
      {anyPicture && <p data-testid="pdf-picture-intro">{PICTURE_INTRO}</p>}
      {proposedNote && <p className="text-xs text-muted-foreground" data-testid="pdf-proposed">{proposedNote}</p>}

      {pages ? (
        <>
          <ul className="max-h-72 divide-y overflow-y-auto rounded-md border bg-background" aria-label="Pages of the PDF">
            {pages.map(p => {
              const picture = pictureOf(p);
              return (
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
                {/* a picture page's title is the marker, not a drawing title: nothing is shown for it */}
                <span className="min-w-0 flex-1 truncate text-muted-foreground" title={picture ? undefined : p.title} data-testid="pdf-page-title">{picture ? '' : p.title}</span>
                <span className="shrink-0 text-muted-foreground">{paperSize(p.size)}</span>
                {picture
                  ? <span className="shrink-0 text-muted-foreground" data-testid="pdf-page-picture">{`picture, ${picture.width} × ${picture.height} px`}</span>
                  : <span className="shrink-0 text-muted-foreground">{`${plural(p.paths, 'path')} · ${plural(p.layers, 'layer')}`}</span>}
                {p.scaleText && <span className="shrink-0 font-medium" data-testid="pdf-page-scale-text">{p.scaleText}</span>}
              </li>
              );
            })}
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
      {picturePage && (
        <div className="grid gap-1" data-testid="pdf-picture-scale">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {pictureSize && <p className="text-xs font-medium" data-testid="pdf-picture-size">{pictureSize}</p>}
            <label className="text-xs font-medium text-muted-foreground" htmlFor={widthId}>Real width (m)</label>
            <Input
              id={widthId}
              type="number"
              step={0.1}
              className="h-8 w-24"
              value={widthShown}
              disabled={locked}
              aria-invalid={widthRefused}
              onChange={e => typeWidth(e.target.value, picturePage)}
              data-testid="pdf-picture-width"
            />
          </div>
          {widthRefused && <p className="text-xs font-medium text-destructive" data-testid="pdf-picture-width-error">{pictureWidthErrorText(picturePage.size)}</p>}
          <p className="text-xs text-muted-foreground">{PICTURE_SCALE_NOTE}</p>
        </div>
      )}
      {reread && <p className="text-xs font-medium" data-testid="pdf-rereading">Reading the chosen pages again...</p>}
    </div>
  );
}
