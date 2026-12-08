// Step BE (docs/boxes/BE-DESIGN.md BE-2.9, BE-8.3; BEA-4, BEA-13): "From 3ds Max…" on the version page, over the mock API
// (its simple Send reader, mock-api/maxSend.ts) and the fake viewer: the panel at the left of the viewer (no overlay: the
// viewer stays usable), a file picked, read once the saver is clean, the summary and the sections, the outlines, a row's
// click, the conflict and height ticks (each posts again), Apply (one undoable step in the viewer, one PUT, the line under
// the app bar), its Undo (only what the file changed and still holds its value), a reload that starts from it, refusals in
// words (a later version's file links to it), and texts from the file as text.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { ApiError } from '@/api/client';
import type { MaxSendAnswer, MaxSendRequest } from '@/api/generated/types.gen';
import { MaxSendPanel, type ReadMaxSend } from '@/components/MaxSendPanel';
import { createRoutes } from '@/router';
import { fakeViewerLog, resetFakeViewer } from './fake-viewer';
import { all, click, render, settle, stubWebGL, text, waitFor } from './helpers';
import { createMockApi, type MockApi } from './mock-api/core';
import { mockFetch, type MockFetchOptions } from './mock-api/fetch';
import { FIXTURES_DIR } from './mock-api/fixtures';

vi.mock('@walkthrough/viewer', async () => vi.importActual('./fake-viewer'));

const PAGE = '/projects/bank-sampeng/v/2';
const SEND = '/api/projects/bank-sampeng/versions/2/furniture-max-send';
const sendText = (name: string) => readFileSync(path.join(FIXTURES_DIR, 'boxes', 'max-send', name), 'utf8');
const R = { removed: true } as const;

let restoreWebGL: () => void = () => undefined;
beforeEach(() => { resetFakeViewer(); restoreWebGL = stubWebGL(); localStorage.clear(); });
const opened: { unmount(): Promise<void> }[] = [];
afterEach(async () => {
  while (opened.length) await opened.pop()!.unmount();
  restoreWebGL();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

async function openPage(opts: { mock?: MockApi; fetch?: MockFetchOptions } = {}) {
  const mock = opts.mock ?? createMockApi();
  vi.stubGlobal('fetch', mockFetch(mock, opts.fetch));
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [PAGE] });
  const v = await render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  opened.push(v);
  await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
  return { v, router, mock, queryClient };
}

const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);
const viewer = () => window.__fakeViewer!.viewers.at(-1)!;
const posts = (mock: MockApi) => mock.requests.filter(r => r.method === 'POST' && r.path === SEND).map(r => JSON.parse(r.body ?? '') as Record<string, unknown>);
const puts = (mock: MockApi) => mock.requests.filter(r => r.method === 'PUT').map(r => JSON.parse(r.body ?? '') as Record<string, unknown>);
const statusText = () => text(q('[data-testid=heights-status-text]'));
const rows = (section: string) => all(document.body, `[data-testid=${section}] [data-testid=max-send-row]`);

async function openPanel() {
  await click(q('[data-testid=max-send-open]'));
  return waitFor(() => q('[data-testid=max-send-panel]'));
}
async function pick(name: string, content = sendText(name)) {
  const input = q('[data-testid=max-send-file]') as HTMLInputElement;
  const file = new File([content], name, { type: 'application/json' });
  await act(async () => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const answered = () => waitFor(() => q('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'answer');

describe('From 3ds Max: the panel', () => {
  it('opens at the left of the viewer area with no overlay; the viewer stays usable; Esc and Cancel close it; no file, no post', async () => {
    const app = await openPage();
    expect(text(q('[data-testid=max-send-open]'))).toBe('From 3ds Max…');
    const panel = await openPanel();
    expect(panel.style.width).toBe('480px');
    expect(panel.style.top).toBe('48px');
    expect(q('[data-slot=dialog-overlay]')).toBeNull();
    // the viewer beside it still edits and saves
    await click(q('[data-wt=fake-remove-box]'));
    await waitFor(() => puts(app.mock).length === 1 && statusText() === 'Furniture saved');
    await act(async () => { panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(q('[data-testid=max-send-panel]')).toBeNull();
    await openPanel();
    await click(q('[data-testid=max-send-cancel]'));
    expect(q('[data-testid=max-send-panel]')).toBeNull();
    expect(posts(app.mock)).toEqual([]);
    // a version without furniture has no button
    await act(async () => { await app.router.navigate('/projects/bank-sampeng/v/1'); });
    await waitFor(() => fakeViewerLog.at(-1)?.version === 1);
    expect(q('[data-testid=max-send-open]')).toBeNull();
  });

  it('a moved box: read once the saver is clean, the summary, the row, the outline; a row click selects it; Apply: one undoable step, one PUT, the line; a reload starts from it', async () => {
    let release!: () => void;
    let gate: Promise<void> | null = new Promise<void>(r => { release = r; });
    const app = await openPage({ fetch: { intercept: async m => { if (m === 'PUT' && gate) await gate; return undefined; } } });
    await act(async () => { viewer().emit('heightschange', { heights: { seat: 300 }, source: 'typed' }); });   // a change on screen, held at the gate
    await openPanel();
    await pick('moved.json');
    await waitFor(() => text(q('[data-testid=max-send-status]')) === 'Waiting for the furniture changes on screen to be saved…');
    await settle(50);
    expect(posts(app.mock)).toEqual([]);                                // not read while the change on screen is unsaved
    gate = null;
    release();
    await answered();
    expect(posts(app.mock)).toHaveLength(1);
    expect(Object.keys(posts(app.mock)[0]!)).toEqual(['file']);
    // the seat height typed here (300) is not the boxes' in 3ds Max (450): a height row too
    expect(text(q('[data-testid=max-send-summary]'))).toBe('From 3ds Max, sent 25 Nov 09:02, scene bank_send_test.max, read as v2: 1 moved · 1 height differs');
    expect(text(q('[data-testid=max-send-read-as]'))).toBe("Read as v2: the scene's hidden point names v2");
    expect(rows('max-send-changes').map(r => [r.getAttribute('data-key'), text(r.querySelector('[data-testid=max-send-detail]'))])).toEqual([['L1-seat-004', 'moved 1.12 m']]);
    expect(viewer().outlines()).toEqual([{ floor: 'L1', x: -1.147, y: 1.668, rot: 90, w: 0.613, d: 0.535 }]);
    await click(rows('max-send-changes')[0]);
    expect(viewer().furniture!.selected!()).toEqual(['L1-seat-004']);
    // Apply
    const putsBefore = puts(app.mock).length;
    await click(q('[data-testid=max-send-apply]'));
    expect(q('[data-testid=max-send-panel]')).toBeNull();
    expect(viewer().outlines()).toEqual([]);
    expect(viewer().getFurnitureEdits!().pieceEdits?.['L1-seat-004']?.place).toEqual({ x: -1.147, y: 1.668, rot: 90, w: 0.613, d: 0.535 });
    expect(text(q('[data-testid=max-send-applied-text]'))).toBe('Applied the 3ds Max file of 25 Nov 09:02: 1 change');
    await waitFor(() => puts(app.mock).length === putsBefore + 1 && statusText() === 'Furniture saved');
    expect(puts(app.mock).at(-1)).toMatchObject({ heights: { seat: 300 }, pieceEdits: { 'L1-seat-004': { place: { x: -1.147, y: 1.668 } } }, maxScenes: { k5f3a9c2e1b7d4: {} } });
    expect(app.mock.saved('bank-sampeng', 2).maxScenes).toHaveProperty('k5f3a9c2e1b7d4');
    // the viewer area starts below the line
    expect(q('[data-testid=viewer-area]')!.style.top).toBe('80px');
    // Ctrl+Z in the viewer undoes the whole file (one step)
    expect(viewer().undo()).toBe(true);
    expect(viewer().getFurnitureEdits!()).toEqual({});
    await waitFor(() => puts(app.mock).length === putsBefore + 2 && statusText() === 'Furniture saved');
    // a reload (another page and back) starts from what is saved
    expect(viewer().undo()).toBe(false);
    await click(q('[data-testid=max-send-open]'));
    await pick('moved.json');
    await answered();
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => puts(app.mock).length === putsBefore + 3 && statusText() === 'Furniture saved');
    await act(async () => { await app.router.navigate('/projects'); });
    await act(async () => { await app.router.navigate(PAGE); });
    await waitFor(() => fakeViewerLog.at(-1)?.event === 'create' && fakeViewerLog.at(-1)?.version === 2 && fakeViewerLog.filter(r => r.event === 'create').length >= 4);
    expect(fakeViewerLog.at(-1)!.edits?.pieceEdits?.['L1-seat-004']?.place).toMatchObject({ x: -1.147, y: 1.668 });
    expect(q('[data-testid=max-send-applied]')).toBeNull();            // the line lasts until the page is left
  });

  it("Undo puts back only what the file changed and still holds its value: a delete made after the Apply stays; a box changed since is kept and named", async () => {
    const app = await openPage();
    await openPanel();
    await pick('copied-twice.json');
    await answered();
    expect(text(q('[data-testid=max-send-summary]'))).toContain('2 added (2 copies)');
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => statusText() === 'Furniture saved' && puts(app.mock).length === 1);
    expect(viewer().getFurnitureEdits!().addedBoxes?.map(b => b.id)).toEqual(['L1-seat-901', 'L1-seat-902']);
    expect(text(q('[data-testid=boxes-edited]'))).toBe('· 2 added');
    // after the Apply: a box deleted, and one of the file's boxes renamed
    await click(q('[data-wt=fake-remove-box]'));
    await act(async () => { viewer().furniture!.setName!('L1-seat-902', 'Renamed since'); });
    await waitFor(() => statusText() === 'Furniture saved' && puts(app.mock).length >= 2);
    await click(q('[data-testid=max-send-undo]'));
    const after = viewer().getFurnitureEdits!();
    expect(after.addedBoxes?.map(b => [b.id, b.name])).toEqual([['L1-seat-902', 'Renamed since']]);   // changed since: kept
    expect(after.pieceEdits).toEqual({ 'L1-atm-001': R });              // the delete made after the Apply stays
    expect(after.maxScenes).toBeUndefined();                            // the scene's entry is put back
    expect(text(q('[data-testid=max-send-applied-text]'))).toBe('The 3ds Max file of 25 Nov 09:30 is undone · 1 box changed since: kept');
    expect(q('[data-testid=max-send-undo]')).toBeNull();
    await waitFor(() => statusText() === 'Furniture saved' && app.mock.saved('bank-sampeng', 2).addedBoxes?.length === 1);
  });

  it('a conflict: 3ds Max wins unless "App\'s" is ticked; the tick posts again; Apply keeps the app\'s', async () => {
    const mock = createMockApi();
    const APP = { x: -2, y: 2, rot: 90, w: 0.613, d: 0.535 };
    mock.setSaved('bank-sampeng', 2, {}, { 'L1-seat-004': { place: APP } }, {});
    const app = await openPage({ mock });
    await openPanel();
    await pick('app-moved-max-deleted.json');
    await answered();
    expect(rows('max-send-conflicts').map(r => r.getAttribute('data-key'))).toEqual(['L1-seat-004']);
    expect(text(q('[data-testid=max-send-summary]'))).toContain('1 conflict');
    const tick = q('[data-testid=max-send-keep-app]')!;
    expect(tick.getAttribute('data-state')).toBe('unchecked');
    await click(tick);
    await waitFor(() => posts(mock).length === 2);
    await answered();
    expect(posts(mock)[1]).toMatchObject({ keepApp: ['L1-seat-004'] });
    expect(q('[data-testid=max-send-keep-app]')!.getAttribute('data-state')).toBe('checked');
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => statusText() === 'Furniture saved' && puts(mock).length === 1);
    expect(mock.saved('bank-sampeng', 2).pieceEdits).toEqual({ 'L1-seat-004': { place: APP } });
    expect(app.router.state.location.pathname).toBe(PAGE);
  });

  it("a kind's height in 3ds Max: a height row with \"take 3ds Max's\"; ticked, Apply takes it (the PUT's heights, the viewer's)", async () => {
    const app = await openPage();
    await openPanel();
    await pick('height-changed.json');
    await answered();
    expect(all(document.body, '[data-testid=max-send-heights] li span').map(e => text(e))).toEqual(['Chair / stool: 480 mm in 3ds Max, 450 mm in the app', "take 3ds Max's"]);
    await click(q('[data-testid=max-send-take-height][data-kind=seat]'));
    await waitFor(() => posts(app.mock).length === 2);
    await answered();
    expect(posts(app.mock)[1]).toMatchObject({ takeHeights: ['seat'] });
    await click(q('[data-testid=max-send-apply]'));
    expect(viewer().getHeights()).toEqual({ seat: 480 });
    await waitFor(() => statusText() === 'Furniture saved' && puts(app.mock).length === 1);
    expect(app.mock.saved('bank-sampeng', 2).heights).toEqual({ seat: 480 });
  });

  it('the same file read again after its Apply: nothing would change, Apply is disabled and says so', async () => {
    const app = await openPage();
    await openPanel();
    await pick('moved.json');
    await answered();
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => statusText() === 'Furniture saved' && puts(app.mock).length === 1);
    await openPanel();
    await pick('moved.json');
    await answered();
    expect(text(q('[data-testid=max-send-summary]'))).toMatch(/: no changes$/);
    expect((q('[data-testid=max-send-apply]') as HTMLButtonElement).disabled).toBe(true);
    expect(text(q('[data-testid=max-send-nothing]'))).toBe('Nothing in this file changes the furniture of this version');
  });

  it('refused files say why, nothing is applied; a file of a later version links to it; a file that is not JSON is refused in the browser', async () => {
    let refusedLater = 0;
    const app = await openPage({
      fetch: {
        intercept: (m, p, body) => (m === 'POST' && p === SEND && body?.includes('"later-test"') && ++refusedLater
          ? new Response(JSON.stringify({ error: { code: 'max_send_refused', message: 'This file is from v3: open v3', details: { reason: 'later-version', version: 3 } } }), { status: 422, headers: { 'content-type': 'application/json' } })
          : undefined),
      },
    });
    await openPanel();
    await pick('units-cm.json');
    await waitFor(() => q('[data-testid=max-send-error]'));
    expect(text(q('[data-testid=max-send-error]'))).toMatch(/^The scene's units are .*, not metres/);
    expect((q('[data-testid=max-send-apply]') as HTMLButtonElement).disabled).toBe(true);
    await pick('not-a-send-file.json');
    await waitFor(() => text(q('[data-testid=max-send-error]')).startsWith('This is not a Send to walkthrough file'));
    await pick('broken.json', '{"format": ');
    await waitFor(() => text(q('[data-testid=max-send-error]')) === 'This is not a Send to walkthrough file');
    await pick('later.json', JSON.stringify({ ...JSON.parse(sendText('moved.json')), scene: 'later-test' }));
    await waitFor(() => q('[data-testid=max-send-open-version]'));
    expect(refusedLater).toBe(1);
    expect(text(q('[data-testid=max-send-error]'))).toBe('This file is from v3: open v3 Open v3');
    expect(q('[data-testid=max-send-open-version]')!.getAttribute('href')).toBe('/projects/bank-sampeng/v/3');
    expect(puts(app.mock)).toEqual([]);
  });

  it('the furniture saved while the panel is open: the file is read again by itself, and the panel says so', async () => {
    const app = await openPage();
    await openPanel();
    await pick('moved.json');
    await answered();
    await click(q('[data-wt=fake-remove-box]'));                       // the viewer beside the panel: a box deleted, saved
    await waitFor(() => posts(app.mock).length === 2);
    await answered();
    expect(text(q('[data-testid=max-send-reread]'))).toBe('The furniture changed while this was open: read again');
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => statusText() === 'Furniture saved' && puts(app.mock).length === 2);
    expect(app.mock.saved('bank-sampeng', 2).pieceEdits).toMatchObject({ 'L1-atm-001': R, 'L1-seat-004': { place: { x: -1.147 } } });
  });

  it('texts from the file and the record are text: a hostile name, family and scene stay text (BEA-4)', async () => {
    const hostile = `" \\ <img src=x onerror="window.__pwned=1"> =cmd|' /C calc'!A0`;
    const answer: MaxSendAnswer = {
      revision: 0, sent: { at: '2026-11-25T09:02:00', scene: hostile, maxVersion: '27000 2025' },
      readAs: { version: 2, identity: 'point', why: hostile },
      counts: { moved: 1, turned: 0, resized: 0, deleted: 0, added: 0, copies: 0, otherFloor: 0, conflicts: 0, kept: 0, follows: 0, notApplied: 0, heights: 0 },
      rows: [{ key: 'L1-seat-004', id: 'L1-seat-004', group: 'change', what: ['moved'], kindLabel: hostile, family: hostile, name: hostile, floorName: hostile, detail: hostile }],
      heights: [{ kind: 'seat', label: hostile, maxMm: 480, appMm: 450, take: false }], notes: [hostile],
      proposed: { pieceEdits: { 'L1-seat-004': { place: { x: -1.147, y: 1.668, rot: 90, w: 0.613, d: 0.535 } } } },
    };
    await openPage({ fetch: { intercept: (m, p) => (m === 'POST' && p === SEND ? new Response(JSON.stringify(answer), { headers: { 'content-type': 'application/json' } }) : undefined) } });
    await openPanel();
    await pick('moved.json');
    await answered();
    const panel = q('[data-testid=max-send-panel]')!;
    expect(panel.querySelector('img')).toBeNull();
    expect(text(q('[data-testid=max-send-summary]'))).toContain(`scene ${hostile}`.replace(/\s+/g, ' '));
    expect(text(rows('max-send-changes')[0]!.querySelector('[data-testid=max-send-detail]'))).toBe(hostile.replace(/\s+/g, ' '));
    expect((window as { __pwned?: number }).__pwned).toBeUndefined();
  });
});

// The panel on its own (a stub post, a stub saver and viewer): the read-as select of a scene built before the Send button,
// and an answer worked against a newer revision than this tab knows (another tab saved): taken over first, never a loop.
describe('From 3ds Max: the panel on its own', () => {
  const ANSWER: MaxSendAnswer = {
    revision: 3, sent: { at: '2026-11-25T09:02:00', scene: 'old.max', maxVersion: '27000 2025' },
    readAs: { version: 2, identity: 'script', why: 'a scene built before the Send button: read as v2, the version of its script' },
    counts: { moved: 1, turned: 0, resized: 0, deleted: 0, added: 0, copies: 0, otherFloor: 0, conflicts: 0, kept: 0, follows: 0, notApplied: 0, heights: 0 },
    rows: [{ key: 'L1-seat-004', id: 'L1-seat-004', group: 'change', what: ['moved'], kindLabel: 'Chair / stool', family: 'f', floorName: 'Level 1', detail: 'moved 1.12 m' }],
    heights: [], notes: ['read as v2 because the scene was built before the Send button'],
    proposed: { pieceEdits: { 'L1-seat-004': { place: { x: -1.147, y: 1.668, rot: 90, w: 0.613, d: 0.535 } } } },
  };
  function stubs(revision: { now: number }) {
    const selected: string[][] = [];
    const v = {
      disposed: false, getHeights: () => ({}), getFurnitureEdits: () => ({}), setFurnitureEdits: () => undefined, showFloors: () => undefined,
      furniture: { preview: () => undefined, select: (ids: string[]) => { selected.push(ids); return ids; }, pieces: () => [] },
    } as unknown as import('@walkthrough/viewer').Viewer;
    const saver = { settled: () => ({ heights: {}, pieceEdits: {} }), revision: () => revision.now, flush: vi.fn() };
    return { v, saver, selected };
  }

  it('a scene built before the Send button: the read-as line has a version select; a change posts again with asVersion', async () => {
    const { MaxSendPanel } = await import('@/components/MaxSendPanel');
    const read = vi.fn(async (_p: unknown, body: Record<string, unknown>) => ({ ...ANSWER, readAs: { ...ANSWER.readAs, version: (body.asVersion as number | undefined) ?? 2 } }));
    const { v, saver } = stubs({ now: 3 });
    const m = await render(
      <MaxSendPanel projectId="bank-sampeng" version={2} versions={[{ version: 1, hasFurniture: true }, { version: 2, hasFurniture: true }, { version: 3, hasFurniture: false }]}
        top={48} saverState={{ status: 'saved', reason: null }} saver={saver} viewer={() => v} onApply={vi.fn()} onClose={vi.fn()} read={read} />,
    );
    opened.push(m);
    await pick('no-marks.json');
    await answered();
    const select = q('[data-testid=max-send-version]') as HTMLSelectElement;
    expect([...select.options].map(o => o.textContent)).toEqual(['v1', 'v2']);
    expect(select.value).toBe('2');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, '1');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await waitFor(() => read.mock.calls.length === 2);
    await answered();
    expect(read.mock.calls[1]![1]).toMatchObject({ asVersion: 1 });
    expect(text(q('[data-testid=max-send-read-as]'))).toContain('Read as v1');
  });

  it("an answer worked against a newer revision than this tab's: the page takes it over (refresh, once), Apply waits for it; then applies", async () => {
    const { MaxSendPanel } = await import('@/components/MaxSendPanel');
    const read = vi.fn(async () => ({ ...ANSWER, readAs: { ...ANSWER.readAs, identity: 'point' as const } }));
    const revision = { now: 2 };
    const { v, saver, selected } = stubs(revision);
    const refresh = vi.fn(), onApply = vi.fn(), onClose = vi.fn();
    const ui = (_rev: number) => (
      <MaxSendPanel projectId="bank-sampeng" version={2} versions={[{ version: 2, hasFurniture: true }]} top={48}
        saverState={{ status: 'saved', reason: null }} saver={saver} viewer={() => v} onApply={onApply} onClose={onClose} refresh={refresh} read={read} />
    );
    const m = await render(ui(2));
    opened.push(m);
    await pick('moved.json');
    await answered();
    await settle(30);
    expect(refresh).toHaveBeenCalledTimes(1);                            // behind: take the saved record over (once)
    expect(read).toHaveBeenCalledTimes(1);                               // ... and no loop of reads
    await click(q('[data-testid=max-send-apply]'));
    expect(onApply).not.toHaveBeenCalled();                              // still behind: refresh again, no Apply
    expect(refresh).toHaveBeenCalledTimes(2);
    revision.now = 3;                                                     // the saver took revision 3 over
    await m.rerender(ui(3));
    await click(q('[data-testid=max-send-row]'));
    expect(selected).toEqual([['L1-seat-004']]);
    await click(q('[data-testid=max-send-apply]'));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ revision: 3 }));
    expect(onClose).toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
  });
});

// The review BER (docs/contract-issues/BER.md): the staff app's findings on the panel and its line.
describe('From 3ds Max: the review BER', () => {
  it('R2-4, R4-7: Ctrl+Z of an Apply puts the heights it took back and the line reads undone; Ctrl+Z of the line\'s Undo brings both back', async () => {
    const mock = createMockApi();
    mock.setSaved('bank-sampeng', 2, { seat: 300 }, {}, {});           // the app's seats 300 mm; the file's boxes 450
    const app = await openPage({ mock });
    const applyWithHeight = async () => {
      await openPanel();
      await pick('moved.json');
      await answered();
      await click(q('[data-testid=max-send-take-height][data-kind=seat]'));
      await waitFor(() => posts(mock).at(-1)?.takeHeights !== undefined);
      await answered();
      await click(q('[data-testid=max-send-apply]'));
      await waitFor(() => statusText() === 'Furniture saved');
    };
    const h0 = viewer().getHeights();
    await applyWithHeight();
    const h1 = viewer().getHeights();
    expect(h1).not.toEqual(h0);
    expect(text(q('[data-testid=max-send-applied-text]'))).toBe('Applied the 3ds Max file of 25 Nov 09:02: 2 changes');
    // Ctrl+Z in the viewer: the whole file, its heights included; the line says so and offers no Undo
    await act(async () => { expect(viewer().undo()).toBe(true); });
    expect(viewer().getFurnitureEdits!()).toEqual({});
    expect(viewer().getHeights()).toEqual(h0);
    expect(text(q('[data-testid=max-send-applied-text]'))).toBe('The 3ds Max file of 25 Nov 09:02 is undone');
    expect(q('[data-testid=max-send-undo]')).toBeNull();
    await waitFor(() => statusText() === 'Furniture saved' && JSON.stringify(mock.saved('bank-sampeng', 2).heights) === JSON.stringify(h0));
    // again, then the line's own Undo, then Ctrl+Z of that Undo: the file, its heights and the line come back
    await applyWithHeight();
    await click(q('[data-testid=max-send-undo]'));
    expect(viewer().getHeights()).toEqual(h0);
    await act(async () => { expect(viewer().undo()).toBe(true); });
    expect(viewer().getFurnitureEdits!().pieceEdits?.['L1-seat-004']?.place).toMatchObject({ x: -1.147, y: 1.668 });
    expect(viewer().getHeights()).toEqual(h1);
    expect(text(q('[data-testid=max-send-applied-text]'))).toBe('Applied the 3ds Max file of 25 Nov 09:02: 2 changes');
    expect(q('[data-testid=max-send-undo]')).not.toBeNull();
    expect(app.router.state.location.pathname).toBe(PAGE);
  });

  it('R2-5: a refusal a version choice can answer keeps the version select (this page\'s version and earlier ones); a choice reads the file again', async () => {
    const calls: MaxSendRequest[] = [];
    const answerFor = (n: number): MaxSendAnswer => ({
      revision: 0, sent: { at: '2026-11-25T09:02:00', scene: 'bank_send_test.max', maxVersion: '27000 2025' },
      readAs: { version: n, identity: 'script', why: `chosen on the panel: v${n}` },
      counts: { moved: 0, turned: 0, resized: 0, deleted: 0, added: 0, copies: 0, otherFloor: 0, conflicts: 0, kept: 0, follows: 0, notApplied: 0, heights: 0 },
      rows: [], heights: [], notes: [], proposed: {},
    });
    const read: ReadMaxSend = async (_path, body) => {
      calls.push(body);
      if (body.asVersion === undefined) {
        throw new ApiError(422, 'max_send_refused', "This scene's boxes are not the boxes of v3: 10 % of them have another family. Choose another version or build the scene again from a new download.",
          { reason: 'not-this-version', version: 3, identity: 'script' });
      }
      return answerFor(body.asVersion!);
    };
    const panel = (
      <MaxSendPanel projectId="bank-sampeng" version={3} top={0} saverState={{ status: 'saved', reason: null }}
        versions={[1, 2, 3, 4].map(version => ({ version, hasFurniture: version !== 1 }))}
        saver={{ settled: () => ({ heights: {}, pieceEdits: {} }), revision: () => 0, flush: () => undefined }}
        viewer={() => null} onApply={() => undefined} onClose={() => undefined} read={read} />
    );
    const router = createMemoryRouter([{ path: '/', element: panel }], { initialEntries: ['/'] });
    opened.push(await render(<RouterProvider router={router} />));
    await pick('no-marks.json');
    await waitFor(() => q('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'problem');
    expect(text(q('[data-testid=max-send-error]'))).toContain('Choose another version');
    expect(q('[data-testid=max-send-open-version]')).toBeNull();
    const select = q('[data-testid=max-send-version]') as HTMLSelectElement;
    expect([...select.options].map(o => o.text)).toEqual(['v2', 'v3']);   // furnished, and no later than this page's
    expect(select.value).toBe('3');
    await act(async () => { select.value = '2'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await answered();
    expect(calls.map(c => c.asVersion)).toEqual([undefined, 2]);
    expect(text(q('[data-testid=max-send-read-as]'))).toContain('v2');
  });
});

// The stopped check of 8 Dec (docs/FOCUS-AND-RISKS.md F2, docs/contract-issues/FX.md WO-3): the line follows the viewer's
// own Ctrl+Z steps (whole records compared), not a hand edit that happens to match one entry of the file.
describe("the stopped check's scenario, 8 Dec: the line follows Ctrl+Z, not a hand edit", () => {
  it("after the line's Undo, a box the file deleted is deleted by hand: the file's heights stay out, the line stays undone", async () => {
    const mock = createMockApi();
    mock.setSaved('bank-sampeng', 2, { seat: 300 }, {}, {});            // the app's seats 300 mm; the file's boxes 450
    await openPage({ mock });
    const h0 = viewer().getHeights();
    await openPanel();
    await pick('deleted.json');                                          // L1-seat-004 deleted in 3ds Max
    await answered();
    await click(q('[data-testid=max-send-take-height][data-kind=seat]'));
    await waitFor(() => posts(mock).at(-1)?.takeHeights !== undefined);
    await answered();
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => statusText() === 'Furniture saved');
    expect(viewer().getHeights()).not.toEqual(h0);
    // the line's Undo: the chair is back, the heights as they were
    await click(q('[data-testid=max-send-undo]'));
    await waitFor(() => statusText() === 'Furniture saved');
    const undone = text(q('[data-testid=max-send-applied-text]'));
    expect(viewer().getHeights()).toEqual(h0);
    // staff delete that one chair by hand (as a click on it and Delete)
    await act(async () => { viewer().furniture!.removePiece!('L1-seat-004'); });
    await waitFor(() => statusText() === 'Furniture saved');
    expect(viewer().getHeights()).toEqual(h0);                          // nobody asked for the file's heights again
    expect(text(q('[data-testid=max-send-applied-text]'))).toBe(undone);
    expect(q('[data-testid=max-send-undo]')).toBeNull();                // and the file's Undo is not offered again
    expect(mock.saved('bank-sampeng', 2).heights).toEqual(h0);
  });
});
