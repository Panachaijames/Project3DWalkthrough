// The layered PDF in the staff app (step FV, FV-6; work order M5w): the upload page takes a .pdf, a PDF's card on the Files
// step lists its pages (the scan's list: ticks, titles, paper size, paths and layers, the scale its text says) in place of
// the units select, ticks and the scale stay local until "Read these pages" / "Confirm pages", a saved change of pages or
// scale reads that one file again, and a page title is drawing text (React text only). DWG and DXF cards stay as they were.
// 17 Dec: a PDF whose reading failed (a picture saved as PDF) says so in its own words: the run's advice, the bottom alert and
// the card's page list ("The pages were not listed" instead of "Reading the pages..." for ever).
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proposalNote } from '@/build/PdfPages';
import { setPdf } from '@/build/settingsEdit';
import { setUploadOptionsForTests } from '@/pages/UploadPage';
import type { ConversionReport, PdfPage } from '@/upload/contracts';
import { click, text, typeInto, waitFor } from '../helpers';
import { checkMagic, PDF_PAGES } from '../mock-api/builds';
import { createMockApi, type MockApi } from '../mock-api/core';
import type { MockFetchOptions } from '../mock-api/fetch';
import { closeAll, draftOf, fastClocks, openApp, q, qa, settingsPuts, waitForPut } from './app';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));
vi.setConfig({ testTimeout: 60_000 });

let restoreClocks = () => undefined as void;
beforeEach(() => {
  restoreClocks = fastClocks();
  setUploadOptionsForTests({ sleep: async () => undefined, storage: () => null });
  localStorage.clear();
});
afterEach(async () => { restoreClocks(); setUploadOptionsForTests(null); await closeAll(); });

const pdfFile = (name: string, body = '%PDF-1.7\n%âãÏÓ\n1 0 obj\n<< >>\nendobj\n') => new File([new TextEncoder().encode(body)], name, { lastModified: 1 });

async function pick(files: File[]) {
  const input = await waitFor(() => q('[data-testid=file-input]') as HTMLInputElement | null);
  await act(async () => {
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const tick = (n: number) => q(`[data-testid=pdf-page][data-n="${n}"] [data-testid=pdf-page-tick]`) as HTMLInputElement;
const confirmButton = () => q('[data-testid=pdf-confirm]') as HTMLButtonElement | null;
const ticked = () => qa('[data-testid=pdf-page]').filter(r => (r.querySelector('[data-testid=pdf-page-tick]') as HTMLInputElement).checked).map(r => Number(r.dataset.n));

/** A fetch interceptor that serves every conversion report with another page list (or the first page's title changed). */
function listPages(mock: MockApi, pages: PdfPage[] | null, firstTitle?: string): NonNullable<MockFetchOptions['intercept']> {
  return (m, p) => {
    if (m !== 'GET' || !p.endsWith('/conversion') || !p.includes('/sources/')) return undefined;
    const real = JSON.parse(mock.handle({ method: 'GET', path: p, headers: {} }).body.toString('utf8')) as ConversionReport;
    const list = pages ?? real.pdf!.pages.map((pg, i) => (i === 0 && firstTitle !== undefined ? { ...pg, title: firstTitle } : pg));
    return new Response(JSON.stringify({ ...real, pdf: { pages: list } }), { headers: { 'content-type': 'application/json' } });
  };
}

/** A draft of one PDF (and optionally more files), read once, its proposal adopted; the Files step open and the page list in. */
async function openPdf(opts: { names?: string[]; mock?: MockApi; fetch?: MockFetchOptions } = {}) {
  const mock = opts.mock ?? createMockApi();
  const { build, sources } = draftOf(mock, 'bank-sampeng', opts.names ?? ['plans.pdf'], { finish: true });
  const app = await openApp(`/projects/bank-sampeng/builds/${build.id}?step=files`, { mock, fetch: opts.fetch });
  await waitFor(() => qa('[data-testid=pdf-page]').length > 0);
  await waitFor(() => confirmButton() && !confirmButton()!.disabled);
  const pdfSha = sources.find(s => s.kind === 'pdf')!.sha1;
  return { app, mock, build, sources, pdfSha };
}

describe('the upload page', () => {
  it('takes a .pdf (the mock reads the %PDF- header and keeps its version), refuses a .png by name, and refuses a .pdf with no header', async () => {
    const mock = createMockApi();
    await openApp('/projects/bank-sampeng/builds/new', { mock });
    await waitFor(() => q('[data-testid=upload-page]'));
    expect(q('[data-testid=file-input]')?.getAttribute('accept')).toBe('.dwg,.dxf,.pdf');
    expect(text(q('[data-testid=drop-zone]'))).toContain('Drop .dwg, .dxf or .pdf files here, or');
    expect(text(q('[data-testid=upload-page]'))).toContain('a PDF of the plan (printed from CAD, or a coloured plan saved as a picture)');
    await pick([pdfFile('GF plans.pdf'), new File(['x'], 'picture.png')]);
    expect(text(q('[data-testid=upload-refused]'))).toBe('Only .dwg, .dxf and .pdf files can be uploaded: picture.png');
    await waitFor(() => q('[data-testid=upload-row][data-state=done]'));
    expect(mock.uploads.sources('bank-sampeng')).toMatchObject([{ name: 'GF plans.pdf', kind: 'pdf', formatVersion: '1.7' }]);
    await pick([pdfFile('fake.pdf', 'not a pdf at all')]);
    const failed = await waitFor(() => q('[data-testid=upload-row][data-name="fake.pdf"][data-state=failed]'));
    expect(text(failed.querySelector('[data-testid=upload-error]'))).toContain('not a PDF');
    expect(failed.querySelector('[data-testid=upload-retry]')).toBeNull();                 // bad_kind is final
    expect(mock.uploads.sources('bank-sampeng').length).toBe(1);
  });

  it('the mock\'s magic check: %PDF- within the first 1,024 bytes, the header\'s number as the version', () => {
    const lead = Buffer.alloc(1000, 0x20);
    expect(checkMagic('pdf', Buffer.from('%PDF-1.4\n...'))).toEqual({ ok: true, formatVersion: '1.4' });
    expect(checkMagic('pdf', Buffer.concat([lead, Buffer.from('%PDF-2.0\n')]))).toEqual({ ok: true, formatVersion: '2.0' });
    expect(checkMagic('pdf', Buffer.concat([Buffer.alloc(1100, 0x20), Buffer.from('%PDF-1.7\n')]))).toMatchObject({ ok: false, code: 'bad_kind' });
    expect(checkMagic('pdf', Buffer.from('AC1032'))).toMatchObject({ ok: false, code: 'bad_kind' });
    expect(checkMagic('pdf', Buffer.from('%PDF-x'))).toEqual({ ok: true, formatVersion: null });
  });
});

describe('setPdf', () => {
  it('sets one source\'s pages (sorted, once each) and scale, millimetres and confirmed; the others and the input stay as they are', () => {
    const mock = createMockApi();
    const { build, sources } = draftOf(mock, 'bank-sampeng', ['I1201.dwg', 'plans.pdf'], { finish: true });
    const before = structuredClone(build.settings);
    const after = setPdf(sources[1]!.sha1, { pages: [3, 1, 3, 2], scale: 200 })(build.settings);
    expect(after).not.toBe(build.settings);
    expect(build.settings).toEqual(before);                                                // no mutation
    expect(after.sources[0]).toBe(build.settings.sources[0]);                              // the DWG is the same object
    expect(after.sources[1]).toMatchObject({ sha1: sources[1]!.sha1, kind: 'pdf', units: 'mm', unitsConfirmed: true, pdf: { pages: [1, 2, 3], scale: 200 } });
    expect(after.floors).toBe(build.settings.floors);
  });
});

describe('a PDF\'s card on the Files step', () => {
  it('lists the three pages with the proposed ones ticked and the proposal noted; no units select; a DWG beside it keeps its select', async () => {
    const { pdfSha } = await openPdf({ names: ['I1201 - LEVEL 1.dwg', 'plans.pdf'] });
    const cards = qa('[data-testid=source-card]');
    expect(cards.length).toBe(2);
    const dwg = cards.find(c => c.dataset.sha1 !== pdfSha)!;
    const pdf = cards.find(c => c.dataset.sha1 === pdfSha)!;
    expect(dwg.querySelector('[data-testid=units-select]')).not.toBeNull();
    expect(dwg.querySelector('[data-testid=pdf-pages]')).toBeNull();
    expect(pdf.querySelector('[data-testid=units-select]')).toBeNull();
    expect(pdf.querySelector('[data-testid=units-info]')).toBeNull();
    expect(text(pdf.querySelector('[data-testid=source-meta]'))).toContain('PDF');
    const panel = pdf.querySelector('[data-testid=pdf-pages]')!;
    expect(text(panel)).toContain('Tick the plan pages to read, one floor per page, and confirm the drawing scale. A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG without blocks.');   // FVR R5-4: the API's sentence
    const rows = qa('[data-testid=pdf-page]');
    expect(rows.map(r => r.dataset.n)).toEqual(['1', '2', '3']);
    expect(ticked()).toEqual([1, 2]);
    expect(tick(1).getAttribute('aria-label')).toBe('Page 1');
    expect(text(rows[0])).toContain('Page 1');
    expect(text(rows[0])).toContain('GROUND FLOOR PLAN');
    expect(text(rows[0])).toContain('420 × 297 mm');
    expect(text(rows[0])).toContain('5,200 paths · 30 layers');
    expect(text(rows[0])).toContain('1:100');
    expect(text(rows[2])).toContain('1:50');
    expect(text(q('[data-testid=pdf-proposed]'))).toBe('Proposed: the pages that name rooms.');
    expect((q('[data-testid=pdf-scale]') as HTMLInputElement).value).toBe('100');
    expect(text(confirmButton())).toBe('Confirm pages');
    expect(q('[data-testid=pdf-confirmed]')).toBeNull();
    expect(PDF_PAGES.length).toBe(3);
  });

  it('ticking page 3 changes the button to "Read these pages" and saves nothing; pressing it saves pages 1, 2, 3 at 1:100 in mm, confirmed, and reads that file again', async () => {
    const { mock, build, pdfSha } = await openPdf();
    await click(tick(3));
    expect(ticked()).toEqual([1, 2, 3]);
    expect(text(confirmButton())).toBe('Read these pages');
    await click(tick(1));
    expect(text(confirmButton())).toBe('Read these pages');
    await click(tick(1));
    await new Promise(r => setTimeout(r, 120));                                            // well past the saver's debounce
    expect(settingsPuts(mock, build.id).length).toBe(0);                                   // no save per tick
    expect(mock.uploads.build('bank-sampeng', build.id)!.runs.length).toBe(1);
    const drawingGets = () => mock.requests.filter(r => r.method === 'GET' && r.path.endsWith(`/sources/${pdfSha}/drawing`)).length;
    const before = drawingGets();
    mock.uploads.config.hold = true;
    await click(confirmButton());
    const put = await waitForPut(mock, s => s.sources[0]!.pdf?.pages.length === 3);
    expect(put.settings.sources[0]).toMatchObject({ sha1: pdfSha, units: 'mm', unitsConfirmed: true, pdf: { pages: [1, 2, 3], scale: 100 } });
    await waitFor(() => q('[data-testid=pdf-rereading]'));
    expect(text(q('[data-testid=pdf-rereading]'))).toBe('Reading the chosen pages again...');
    expect(confirmButton()).toBeNull();                                                    // the saved choice is the ticked one: nothing to press
    await click(tick(3));                                                                   // a new tick while the file is read: the button is back, but disabled
    expect(confirmButton()!.disabled).toBe(true);
    await click(tick(3));
    mock.uploads.config.hold = false;
    await waitFor(() => !q('[data-testid=pdf-rereading]'));
    const runs = mock.uploads.build('bank-sampeng', build.id)!.runs;
    expect(runs.length).toBe(2);
    expect(runs.at(-1)!.info.only).toEqual([pdfSha]);
    expect(runs.at(-1)!.info.steps.map(s => s.name)).toEqual(['convert:0', 'read:0']);
    expect(text(q('[data-testid=pdf-confirmed]'))).toBe('Confirmed: pages 1, 2, 3 at 1:100');
    expect(confirmButton()).toBeNull();
    expect(ticked()).toEqual([1, 2, 3]);
    await waitFor(() => drawingGets() > before);                                           // the re-read file's raw files are fetched again
  });

  it('confirming the proposal as it is saves it confirmed and reads nothing again', async () => {
    const { mock, build, pdfSha } = await openPdf();
    await click(confirmButton());
    const put = await waitForPut(mock, s => s.sources[0]!.unitsConfirmed === true);
    expect(put.settings.sources[0]).toMatchObject({ sha1: pdfSha, units: 'mm', unitsConfirmed: true, pdf: { pages: [1, 2], scale: 100 } });
    await waitFor(() => q('[data-testid=pdf-confirmed]'));
    expect(text(q('[data-testid=pdf-confirmed]'))).toBe('Confirmed: pages 1, 2 at 1:100');
    expect(confirmButton()).toBeNull();
    expect(q('[data-testid=pdf-proposed]')).toBeNull();
    await new Promise(r => setTimeout(r, 150));
    expect(mock.uploads.build('bank-sampeng', build.id)!.runs.length).toBe(1);             // same pages, same scale: no re-reading
    // ticking away from the confirmed choice brings the button back, and ticking back hides it again
    await click(tick(2));
    expect(q('[data-testid=pdf-confirmed]')).toBeNull();
    expect(text(confirmButton())).toBe('Read these pages');
    await click(tick(2));
    expect(text(q('[data-testid=pdf-confirmed]'))).toBe('Confirmed: pages 1, 2 at 1:100');
  });

  it('a new scale alone also reads the file again (and the sheet is rescaled by the ratio)', async () => {
    const { mock, build, pdfSha } = await openPdf();
    await typeInto(q('[data-testid=pdf-scale]'), '200');
    expect(text(confirmButton())).toBe('Read these pages');
    await click(confirmButton());
    const put = await waitForPut(mock, s => s.sources[0]!.pdf?.scale === 200);
    expect(put.settings.sources[0]).toMatchObject({ units: 'mm', unitsConfirmed: true, pdf: { pages: [1, 2], scale: 200 } });
    await waitFor(() => mock.uploads.build('bank-sampeng', build.id)!.runs.length === 2);
    expect(mock.uploads.build('bank-sampeng', build.id)!.runs.at(-1)!.info.only).toEqual([pdfSha]);
    await waitFor(() => text(q('[data-testid=pdf-confirmed]')) === 'Confirmed: pages 1, 2 at 1:200');
  });

  it('a scale that is not a whole number from 20 to 1000 shows the error and disables the button', async () => {
    const { mock, build } = await openPdf();
    for (const bad of ['15', '75.5', '1001', '']) {
      await typeInto(q('[data-testid=pdf-scale]'), bad);
      expect(text(q('[data-testid=pdf-scale-error]'))).toBe('A whole number from 20 to 1000');
      expect(confirmButton()!.disabled).toBe(true);
    }
    await typeInto(q('[data-testid=pdf-scale]'), '20');
    expect(q('[data-testid=pdf-scale-error]')).toBeNull();
    expect(confirmButton()!.disabled).toBe(false);
    await typeInto(q('[data-testid=pdf-scale]'), '100');
    expect(q('[data-testid=pdf-scale-error]')).toBeNull();
    expect(text(confirmButton())).toBe('Confirm pages');                                   // back at the saved scale
    await new Promise(r => setTimeout(r, 100));
    expect(settingsPuts(mock, build.id).length).toBe(0);
  });

  it('no page ticked: the button is disabled; more than 50 ticked: it is disabled and the card says so', async () => {
    const pages = Array.from({ length: 60 }, (_, i) => ({ n: i + 1, title: `PAGE ${i + 1}`, size: [1191, 842] as [number, number], paths: 10, layers: 1, scaleText: null }));
    const mock = createMockApi();
    await openPdf({ mock, fetch: { intercept: listPages(mock, pages) } });
    expect(qa('[data-testid=pdf-page]').length).toBe(60);
    expect(text(q('[data-testid=pdf-ticked]'))).toBe('2 of 60 pages ticked');
    await click(tick(1));
    await click(tick(2));
    expect(ticked()).toEqual([]);
    expect(confirmButton()!.disabled).toBe(true);
    for (let n = 1; n <= 51; n++) await click(tick(n));
    expect(ticked().length).toBe(51);
    expect(text(q('[data-testid=pdf-pages-error]'))).toBe('At most 50 pages can be read at once.');
    expect(confirmButton()!.disabled).toBe(true);
    await click(tick(51));
    expect(q('[data-testid=pdf-pages-error]')).toBeNull();
    expect(confirmButton()!.disabled).toBe(false);
  });

  it('ticking pages differently from the saved choice says that floors are not changed by it; the note goes when the ticks match again; a scale alone does not show it', async () => {
    const { mock } = await openPdf();
    const note = 'Floors are not changed by ticking pages: add or remove a floor for a page on the Floors step.';
    expect(q('[data-testid=pdf-floors-note]')).toBeNull();
    await click(tick(3));
    expect(text(q('[data-testid=pdf-floors-note]'))).toBe(note);
    await click(tick(3));
    expect(q('[data-testid=pdf-floors-note]')).toBeNull();
    await click(tick(1));
    expect(text(q('[data-testid=pdf-floors-note]'))).toBe(note);
    await click(tick(1));
    await typeInto(q('[data-testid=pdf-scale]'), '200');
    expect(q('[data-testid=pdf-floors-note]')).toBeNull();
    await new Promise(r => setTimeout(r, 100));
    expect(settingsPuts(mock).length).toBe(0);
  });

  it('the mock\'s proposal for a PDF read at pages 1 and 2 has two floors, L1 and L2, with a box each on the sheet', () => {
    const mock = createMockApi();
    const { build, sources } = draftOf(mock, 'bank-sampeng', ['plans.pdf'], { finish: true });
    expect(build.settings.sources[0]).toMatchObject({ sha1: sources[0]!.sha1, kind: 'pdf', units: 'mm', unitsConfirmed: false, pdf: { pages: [1, 2], scale: 100 } });
    expect(build.settings.floors.map(f => [f.key, f.source, f.area])).toEqual([
      ['L1', sources[0]!.sha1, { kind: 'box', bbox: [0, 0, 42.0, 29.7], pad: 0.5, match: 'all' }],
      ['L2', sources[0]!.sha1, { kind: 'box', bbox: [47.0, 0, 89.0, 29.7], pad: 0.5, match: 'all' }],
    ]);
    const mixed = draftOf(mock, 'bank-sampeng', ['I1201.dwg', 'more plans.pdf'], { finish: true }).build.settings.floors;
    expect(mixed.map(f => f.key)).toEqual(['L1', 'L2', 'L3']);                             // no key twice
    expect(mixed.every((f, i) => i === 0 || f.level > mixed[i - 1]!.level)).toBe(true);
  });

  it('a page title is drawing text: it shows as text, never as an element', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    const mock = createMockApi();
    await openPdf({ mock, fetch: { intercept: listPages(mock, null, evil) } });
    const row = q('[data-testid=pdf-page][data-n="1"]')!;
    expect(text(row.querySelector('[data-testid=pdf-page-title]'))).toBe(evil);
    expect(row.querySelector('img')).toBeNull();
    expect(q('[data-testid=pdf-pages]')!.querySelector('img')).toBeNull();
  });

  it('before the proposal is in the button is disabled and the page list is not needed to render', async () => {
    const mock = createMockApi();
    mock.uploads.config.adopt = false;
    const { build } = draftOf(mock, 'bank-sampeng', ['plans.pdf'], { finish: true });
    await openApp(`/projects/bank-sampeng/builds/${build.id}?step=files`, { mock });
    await waitFor(() => q('[data-testid=pdf-pages]'));
    expect(confirmButton()?.disabled).toBe(true);
    expect(ticked()).toEqual([]);
    expect(q('[data-testid=pdf-proposed]')).toBeNull();
    mock.uploads.config.adopt = true;
    await waitFor(() => confirmButton() && !confirmButton()!.disabled);
    expect(ticked()).toEqual([1, 2]);
  });
});

describe('a PDF whose reading did not finish (17 Dec)', () => {
  const PICTURE = 'Page 1 of photo.pdf holds no lines or texts to read: the file is a picture (a scan, or an image saved as PDF) or blank, not a drawing plotted from CAD. '
    + 'Upload the DWG or DXF, or a PDF plotted from AutoCAD or Revit.';
  // step PI (17 Dec): a picture is read by its colours now, so the sentence no longer says it has no lines
  const PDF_ADVICE = 'This PDF could not be read as a drawing: upload the DWG or DXF instead, a PDF plotted from AutoCAD or Revit, '
    + 'or a clearer picture of the plan (solid black walls on a light background).';
  const STOPPED = 'The pages were not listed: the reading stopped (see the message above).';
  const alertText = () => text(q('[data-testid=files-failed-alert] [data-slot=alert-description]') ?? q('[data-testid=files-failed-alert]'));

  async function openFailed(names: string[]) {
    const mock = createMockApi();
    mock.uploads.config.failPrepare = { code: 'convert_failed', message: PICTURE };
    const { build } = draftOf(mock, 'bank-sampeng', names);
    await openApp(`/projects/bank-sampeng/builds/${build.id}?step=files`, { mock });
    await waitFor(() => q('[data-testid=run-panel][data-status=failed]'));
    return { mock, build };
  }

  it('a failed reading of a PDF: the run\'s advice and the bottom alert are about a PDF, the card says the pages were not listed, and no "Reading ..." stays', async () => {
    await openFailed(['photo.pdf']);
    expect(text(q('[data-testid=run-error-message]'))).toBe(PICTURE);
    expect(text(q('[data-testid=run-advice]'))).toBe(PDF_ADVICE);
    expect(text(q('[data-testid=run-advice]'))).not.toContain('DWG: export');
    expect(alertText()).toContain('Start again with other files: the DWG or DXF, or a PDF plotted from AutoCAD or Revit.');
    expect(alertText()).not.toContain('reads without conversion');
    await waitFor(() => q('[data-testid=pdf-pages-stopped]'));
    expect(text(q('[data-testid=pdf-pages-stopped]'))).toBe(STOPPED);
    const panel = q('[data-testid=pdf-pages]')!;
    expect(q('[data-testid=pdf-pages-loading]')).toBeNull();
    expect(text(panel)).not.toContain('Reading the pages...');
    expect(text(panel)).not.toContain('Reading the drawings...');
    expect(confirmButton()!.disabled).toBe(true);
    expect(qa('[data-testid=pdf-page]').length).toBe(0);
  });

  it('a failed reading of a DWG keeps today\'s advice and alert; a PDF beside it still says its pages were not listed', async () => {
    await openFailed(['I1201.dwg', 'plans.pdf']);                                         // the first step to fail is convert:0, the DWG's
    expect(text(q('[data-testid=run-advice]'))).toBe('The converter could not read this DWG: export a DXF from AutoCAD and start again with it.');
    expect(alertText()).toContain('Start again with other files (a DXF exported from AutoCAD reads without conversion).');
    expect(text(q('[data-testid=pdf-pages-stopped]'))).toBe(STOPPED);
  });

  it('a failed reading of a DWG alone: no PDF card, today\'s advice and alert', async () => {
    await openFailed(['I1201.dwg']);
    expect(text(q('[data-testid=run-advice]'))).toBe('The converter could not read this DWG: export a DXF from AutoCAD and start again with it.');
    expect(alertText()).toContain('Start again with other files (a DXF exported from AutoCAD reads without conversion).');
    expect(q('[data-testid=pdf-pages]')).toBeNull();
  });

  it('while the reading goes the card still says "Reading the pages..." and "Reading the drawings..."; cancelling it turns that into the stopped line', async () => {
    const mock = createMockApi();
    mock.uploads.config.hold = true;
    const { build } = draftOf(mock, 'bank-sampeng', ['plans.pdf']);
    await openApp(`/projects/bank-sampeng/builds/${build.id}?step=files`, { mock });
    const cancel = await waitFor(() => q('[data-testid=run-panel][data-kind=prepare] [data-testid=cancel-run]'));
    await waitFor(() => q('[data-testid=pdf-pages-loading]'));
    expect(text(q('[data-testid=pdf-pages-loading]'))).toBe('Reading the pages...');
    expect(text(q('[data-testid=pdf-pages]'))).toContain('Reading the drawings...');
    expect(q('[data-testid=pdf-pages-stopped]')).toBeNull();
    await click(cancel);
    await waitFor(() => q('[data-testid=run-panel][data-kind=prepare][data-status=cancelled]'));
    await waitFor(() => q('[data-testid=pdf-pages-stopped]'));
    expect(text(q('[data-testid=pdf-pages-stopped]'))).toBe(STOPPED);
    expect(q('[data-testid=pdf-pages-loading]')).toBeNull();
    expect(text(q('[data-testid=pdf-pages]'))).not.toContain('Reading the drawings...');
    expect(text(q('[data-testid=run-advice]'))).toBe('The reading was cancelled: read the drawings again, or delete this draft.');   // the prepare codes stay first
    expect(q('[data-testid=files-failed-alert]')).toBeNull();
  });

  it('a PDF that reads fine shows no stopped line and no failure text', async () => {
    await openPdf();
    expect(q('[data-testid=pdf-pages-stopped]')).toBeNull();
    expect(q('[data-testid=pdf-pages-loading]')).toBeNull();
    expect(q('[data-testid=files-failed-alert]')).toBeNull();
    expect(text(q('[data-testid=pdf-pages]'))).not.toContain('Reading the drawings...');
  });
});

describe('a picture page (step PI, 17 Dec)', () => {
  // A picture page is marked by its title alone ("Picture <W> × <H> px", no paths, no layers); a picture has no scale of its own.
  const picturePage = (n: number, w: number, h: number): PdfPage => ({ n, title: `Picture ${w} \u00D7 ${h} px`, size: [w, h], paths: 0, layers: 0, scaleText: null });
  const vectorPage = (n: number, title: string): PdfPage => ({ n, title, size: [1191, 842], paths: 4100, layers: 28, scaleText: '1:100' });
  const INTRO = 'A picture page is read by its colours: solid black as walls and columns, each flat coloured area as a floor, each white shape on a coloured floor as a furniture box. '
    + 'Doors, glass and room names cannot be read from a picture.';
  const NOTE = 'A picture has no scale of its own: the proposed scale is a guess from the furniture\'s size. Type the real width of the whole picture, a scale you know, or set it on the Floors step from a length you know.';
  // page 1 is the picture (1472 x 872 points = 519.3 x 307.6 mm: 51.9 x 30.8 m at 1:100); the mock proposes pages 1 and 2 at 1:100
  const MIXED = [picturePage(1, 1472, 872), vectorPage(2, 'FIRST FLOOR PLAN'), picturePage(3, 1000, 600)];
  const scaleField = () => q('[data-testid=pdf-scale]') as HTMLInputElement;
  const widthField = () => q('[data-testid=pdf-picture-width]') as HTMLInputElement | null;
  const sizeLine = () => text(q('[data-testid=pdf-picture-size]'));
  const none = (...ids: string[]) => { for (const id of ids) expect(q(`[data-testid=${id}]`), id).toBeNull(); };

  async function openPictures(pages: PdfPage[]) {
    const mock = createMockApi();
    return openPdf({ mock, fetch: { intercept: listPages(mock, pages) } });
  }

  it('the row of a picture page says "picture, <W> × <H> px" in place of the paths and layers, and shows no title; a vector row stays as it was', async () => {
    await openPictures(MIXED);
    const row = q('[data-testid=pdf-page][data-n="1"]')!;
    expect(text(row.querySelector('[data-testid=pdf-page-picture]'))).toBe('picture, 1472 \u00D7 872 px');
    expect(text(row.querySelector('[data-testid=pdf-page-title]'))).toBe('');
    expect(text(row)).not.toContain('Picture 1472');                                         // the marker is not a drawing title
    expect(text(row)).not.toContain('paths');
    expect(text(row)).not.toContain('layers');
    expect(text(row)).toContain('519 \u00D7 308 mm');                                         // the paper size is shown as for any page
    expect(tick(1).checked).toBe(true);
    const vector = q('[data-testid=pdf-page][data-n="2"]')!;
    expect(vector.querySelector('[data-testid=pdf-page-picture]')).toBeNull();
    expect(text(vector.querySelector('[data-testid=pdf-page-title]'))).toBe('FIRST FLOOR PLAN');
    expect(text(vector)).toContain('4,100 paths \u00B7 28 layers');
    expect(text(vector)).toContain('1:100');
    expect(qa('[data-testid=pdf-page-picture]').map(e => text(e))).toEqual(['picture, 1472 \u00D7 872 px', 'picture, 1000 \u00D7 600 px']);
  });

  it('a "Picture W × H px" title on a page with paths is a vector page, and a title with other text is not a picture', async () => {
    const odd = [
      { ...picturePage(1, 100, 200), paths: 3 },
      { ...picturePage(2, 100, 200), title: 'Picture 100 \u00D7 200 px, ground floor' },
      vectorPage(3, 'Picture 1 x 2 px'),
    ];
    await openPictures(odd);
    expect(qa('[data-testid=pdf-page]').length).toBe(3);
    none('pdf-page-picture', 'pdf-picture-intro', 'pdf-picture-scale', 'pdf-picture-size', 'pdf-picture-width');
    expect(text(q('[data-testid=pdf-page][data-n="1"]'))).toContain('3 paths \u00B7 0 layers');
    expect(text(q('[data-testid=pdf-page][data-n="1"] [data-testid=pdf-page-title]'))).toBe('Picture 100 \u00D7 200 px');
  });

  it('the intro under the usual one appears when any listed page is a picture, ticked or not, and the usual intro stays', async () => {
    await openPictures([vectorPage(1, 'GROUND FLOOR PLAN'), vectorPage(2, 'FIRST FLOOR PLAN'), picturePage(3, 1000, 600)]);
    expect(ticked()).toEqual([1, 2]);                                                       // the picture page is listed, not ticked
    expect(text(q('[data-testid=pdf-picture-intro]'))).toBe(INTRO);
    expect(text(q('[data-testid=pdf-pages]'))).toContain('Tick the plan pages to read, one floor per page, and confirm the drawing scale. A PDF has lines and texts only, no blocks');
    expect(q('[data-testid=pdf-pages] > p:first-child')!.nextElementSibling).toBe(q('[data-testid=pdf-picture-intro]'));   // directly under it
    none('pdf-picture-scale', 'pdf-picture-size', 'pdf-picture-width');                      // no picture page is ticked
  });

  it('a vector-only PDF shows none of the picture elements, ticked or not', async () => {
    await openPdf();
    none('pdf-picture-intro', 'pdf-picture-scale', 'pdf-picture-size', 'pdf-picture-width', 'pdf-picture-width-error', 'pdf-page-picture');
    expect(text(q('[data-testid=pdf-pages]'))).not.toContain('Real width');
    expect(text(q('[data-testid=pdf-pages]'))).not.toContain('A picture');
    await click(tick(3));
    none('pdf-picture-intro', 'pdf-picture-size', 'pdf-picture-width');
  });

  // 18 Dec: two sentences that were wrong for a picture. The intro's "no blocks, doors from lines" sentence holds for a vector page only;
  // the proposal note says "the first picture page" when every page of the saved proposal (the mock proposes pages 1 and 2) is one.
  const FIRST_SENTENCE = 'Tick the plan pages to read, one floor per page, and confirm the drawing scale.';
  const NO_BLOCKS = 'A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG without blocks.';
  const introText = () => text(q('[data-testid=pdf-pages] > p:first-child'));
  const proposedText = () => text(q('[data-testid=pdf-proposed]'));

  it('every page of the PDF is a picture: the intro stops after its first sentence and the proposal is "the first picture page"; the picture intro stays', async () => {
    await openPictures([picturePage(1, 1472, 872), picturePage(2, 1000, 600), picturePage(3, 1000, 600)]);
    expect(introText()).toBe(FIRST_SENTENCE);
    expect(text(q('[data-testid=pdf-pages]'))).not.toContain('lines and texts only');
    expect(text(q('[data-testid=pdf-pages]'))).not.toContain('as in a DWG without blocks');
    expect(text(q('[data-testid=pdf-picture-intro]'))).toBe(INTRO);
    expect(proposedText()).toBe('Proposed: the first picture page.');
  });

  it('a vector page in the PDF keeps the "no blocks" sentence even when every proposed page is a picture; the proposal then still names the first picture page', async () => {
    await openPictures([picturePage(1, 1472, 872), picturePage(2, 1000, 600), vectorPage(3, 'SECTIONS')]);
    expect(ticked()).toEqual([1, 2]);
    expect(introText()).toBe(`${FIRST_SENTENCE} ${NO_BLOCKS}`);
    expect(text(q('[data-testid=pdf-picture-intro]'))).toBe(INTRO);
    expect(proposedText()).toBe('Proposed: the first picture page.');
  });

  it('a vector page among the proposed pages: both sentences stay as they were for a vector PDF', async () => {
    await openPictures(MIXED);                                                                // proposed 1 (picture) and 2 (vector)
    expect(introText()).toBe(`${FIRST_SENTENCE} ${NO_BLOCKS}`);
    expect(proposedText()).toBe('Proposed: the pages that name rooms.');
  });

  it('a vector-only PDF keeps both sentences', async () => {
    await openPdf();
    expect(introText()).toBe(`${FIRST_SENTENCE} ${NO_BLOCKS}`);
    expect(proposedText()).toBe('Proposed: the pages that name rooms.');
  });

  // 18 Dec (step PV): a PDF printed without layers has no layers and no texts to name rooms by, so its proposal is the busiest page
  const printedPage = (n: number): PdfPage => ({ n, title: '', size: [1191, 842], paths: 3800, layers: 0, scaleText: null });

  it('a proposal of pages with no layers (a PDF printed without them) says "the pages with the most lines", never "name rooms"; one page with layers brings the old sentence back', async () => {
    await openPictures([printedPage(1), printedPage(2), printedPage(3)]);                    // the mock proposes pages 1 and 2
    expect(ticked()).toEqual([1, 2]);
    expect(proposedText()).toBe('Proposed: the pages with the most lines.');
    expect(introText()).toBe(`${FIRST_SENTENCE} ${NO_BLOCKS}`);                             // a vector page: the "no blocks" sentence stays
    expect(text(q('[data-testid=pdf-page][data-n="1"]'))).toContain('3,800 paths \u00B7 0 layers');
    await closeAll();
    await openPictures([printedPage(1), vectorPage(2, 'FIRST FLOOR PLAN'), printedPage(3)]);
    expect(proposedText()).toBe('Proposed: the pages that name rooms.');
  });

  it('the proposal note by what the page list says: one / several pages with no layers, a picture, vector pages with layers, and nothing before the list is in', () => {
    const list = [printedPage(1), printedPage(2), vectorPage(3, 'PLAN'), picturePage(4, 1000, 600)];
    expect(proposalNote(list, [1])).toBe('Proposed: the page with the most lines.');
    expect(proposalNote(list, [1, 2])).toBe('Proposed: the pages with the most lines.');
    expect(proposalNote(list, [3])).toBe('Proposed: the pages that name rooms.');
    expect(proposalNote(list, [2, 3])).toBe('Proposed: the pages that name rooms.');
    expect(proposalNote(list, [4])).toBe('Proposed: the first picture page.');
    expect(proposalNote(list, [1, 4])).toBe('Proposed: the pages that name rooms.');          // no single rule proposes both: the old sentence
    expect(proposalNote(null, [1])).toBeNull();                                              // the list is not in: nothing is claimed
    expect(proposalNote(list, [9])).toBeNull();                                              // a proposed page the list does not hold
    expect(proposalNote(list, [])).toBeNull();
  });

  it('the size line follows the scale field live (one decimal) and shows nothing for a scale that is not valid; the note is shown with it', async () => {
    await openPictures(MIXED);
    expect(sizeLine()).toBe('At 1:100 this picture is 51.9 m wide and 30.8 m high.');
    expect(text(q('[data-testid=pdf-picture-scale]'))).toContain(NOTE);
    expect(widthField()!.getAttribute('step')).toBe('0.1');
    expect(widthField()!.getAttribute('type')).toBe('number');
    expect(text(q('[data-testid=pdf-picture-scale] label'))).toBe('Real width (m)');
    await typeInto(scaleField(), '200');
    expect(sizeLine()).toBe('At 1:200 this picture is 103.9 m wide and 61.5 m high.');
    await typeInto(scaleField(), '1000');
    expect(sizeLine()).toBe('At 1:1000 this picture is 519.3 m wide and 307.6 m high.');
    for (const bad of ['15', '75.5', '1001', '']) {
      await typeInto(scaleField(), bad);
      expect(q('[data-testid=pdf-picture-size]'), JSON.stringify(bad)).toBeNull();
      expect(text(q('[data-testid=pdf-scale-error]'))).toBe('A whole number from 20 to 1000');
    }
    await typeInto(scaleField(), '20');
    expect(sizeLine()).toBe('At 1:20 this picture is 10.4 m wide and 6.2 m high.');
  });

  it('the block is for the first ticked picture page: ticking page 1 away shows the size of page 3 once that is ticked, and ticking all pictures away hides the block', async () => {
    await openPictures(MIXED);
    expect(sizeLine()).toBe('At 1:100 this picture is 51.9 m wide and 30.8 m high.');   // page 1 (1472 pt wide)
    await click(tick(3));                                                                   // pages 1 and 3 ticked: still the first, page 1
    expect(sizeLine()).toBe('At 1:100 this picture is 51.9 m wide and 30.8 m high.');
    await click(tick(1));                                                                   // pages 2 and 3: page 3 (1000 x 600 pt = 352.8 x 211.7 mm)
    expect(sizeLine()).toBe('At 1:100 this picture is 35.3 m wide and 21.2 m high.');
    await click(tick(3));
    none('pdf-picture-scale', 'pdf-picture-size', 'pdf-picture-width');                      // only the vector page is ticked
    expect(text(q('[data-testid=pdf-picture-intro]'))).toBe(INTRO);                          // the intro needs a listed picture only
  });

  it('typing a real width sets the scale text, enables "Read these pages" and saves nothing until the button is pressed; the scale is then saved', async () => {
    const { mock, build } = await openPictures(MIXED);
    expect(text(confirmButton())).toBe('Confirm pages');
    expect(widthField()!.value).toBe('51.9');                                               // the width at the scale shown, to be overwritten
    await typeInto(widthField(), '20');                                                      // 20 * 1000 / 519.29 = 38.5 -> 39
    expect(scaleField().value).toBe('39');
    expect(widthField()!.value).toBe('20');                                                 // what was typed stays in the field
    expect(sizeLine()).toBe('At 1:39 this picture is 20.3 m wide and 12.0 m high.');
    expect(q('[data-testid=pdf-picture-width-error]')).toBeNull();
    expect(q('[data-testid=pdf-scale-error]')).toBeNull();
    expect(text(confirmButton())).toBe('Read these pages');
    expect(confirmButton()!.disabled).toBe(false);
    await new Promise(r => setTimeout(r, 120));
    expect(settingsPuts(mock, build.id).length).toBe(0);                                    // local, like the ticks and the scale
    await typeInto(widthField(), '51.9');                                                    // back to 1:100, the saved scale
    expect(scaleField().value).toBe('100');
    expect(text(confirmButton())).toBe('Confirm pages');
    await typeInto(widthField(), '103.9');
    expect(scaleField().value).toBe('200');
    await click(confirmButton());
    const put = await waitForPut(mock, s => s.sources[0]!.pdf?.scale === 200);
    expect(put.settings.sources[0]).toMatchObject({ units: 'mm', unitsConfirmed: true, pdf: { pages: [1, 2], scale: 200 } });
  });

  it('a width no scale from 20 to 1000 gives shows the range and leaves the scale alone; a width that fits clears it; an empty field says nothing', async () => {
    await openPictures(MIXED);
    const RANGE = 'A picture this size can be 10.4 m to 519.3 m wide.';
    await typeInto(scaleField(), '150');
    for (const bad of ['5', '10', '600', '0', '-3']) {
      await typeInto(widthField(), bad);
      expect(text(q('[data-testid=pdf-picture-width-error]')), bad).toBe(RANGE);
      expect(scaleField().value, bad).toBe('150');
      expect(widthField()!.value).toBe(bad);
      expect(sizeLine()).toBe('At 1:150 this picture is 77.9 m wide and 46.1 m high.');
    }
    await typeInto(widthField(), '');
    expect(q('[data-testid=pdf-picture-width-error]')).toBeNull();
    expect(scaleField().value).toBe('150');
    await typeInto(widthField(), '5');
    expect(q('[data-testid=pdf-picture-width-error]')).not.toBeNull();
    await typeInto(widthField(), '10.4');                                                   // the narrowest: 1:20
    expect(q('[data-testid=pdf-picture-width-error]')).toBeNull();
    expect(scaleField().value).toBe('20');
    await typeInto(widthField(), '519.3');                                                  // the widest: 1:1000
    expect(scaleField().value).toBe('1000');
    await typeInto(widthField(), '5');
    expect(q('[data-testid=pdf-picture-width-error]')).not.toBeNull();
    await typeInto(scaleField(), '120');                                                    // the scale field wins again: the width error goes
    expect(q('[data-testid=pdf-picture-width-error]')).toBeNull();
    expect(widthField()!.value).toBe('62.3');                                               // and the width field follows the scale
  });

  it('a width with a scale that is not valid yet: the width sets a valid one; nothing else is saved', async () => {
    const { mock, build } = await openPictures(MIXED);
    await typeInto(scaleField(), '');
    expect(widthField()!.value).toBe('');
    expect(q('[data-testid=pdf-picture-size]')).toBeNull();
    await typeInto(widthField(), '40');
    expect(scaleField().value).toBe('77');
    expect(q('[data-testid=pdf-scale-error]')).toBeNull();
    expect(sizeLine()).toBe('At 1:77 this picture is 40.0 m wide and 23.7 m high.');
    await new Promise(r => setTimeout(r, 100));
    expect(settingsPuts(mock, build.id).length).toBe(0);
  });

  it('the width field is disabled when the scale field is (a saved draft)', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, 'bank-sampeng', ['plans.pdf'], { finish: true });
    await openApp(`/projects/bank-sampeng/builds/${build.id}?step=files`, { mock, fetch: { intercept: listPages(mock, MIXED) } });
    await waitFor(() => widthField());
    expect(widthField()!.disabled).toBe(false);
    expect(scaleField().disabled).toBe(false);
    build.status = 'saved';
    build.savedVersion = 1;
    await closeAll();
    await openApp(`/projects/bank-sampeng/builds/${build.id}?step=files`, { mock, fetch: { intercept: listPages(mock, MIXED) } });
    await waitFor(() => qa('[data-testid=pdf-page]').length > 0);
    expect(scaleField().disabled).toBe(true);
    expect(widthField()!.disabled).toBe(true);
  });

  it('a page title that looks like markup next to a picture page is still text', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    await openPictures([picturePage(1, 1472, 872), vectorPage(2, evil), picturePage(3, 1000, 600)]);
    expect(text(q('[data-testid=pdf-page][data-n="2"] [data-testid=pdf-page-title]'))).toBe(evil);
    expect(q('[data-testid=pdf-pages]')!.querySelector('img')).toBeNull();
  });
});
