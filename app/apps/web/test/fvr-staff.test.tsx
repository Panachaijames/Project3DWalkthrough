// FVR (14 Dec 2026) fixes in the staff app, each reproduced here first (FV-10.2), over the mock API and the fake viewer:
//   R3-1  Apply of a 3ds Max file, and its line's Undo, keep the version's model choices (the API's proposed record has none)
//   R3-2  a scene change undone inside the saver's debounce sends nothing (no empty PUT on a version without furniture)
//   R3-3  a version without furniture shows its save state for scene edits, and its downloads wait for them
//   R3-5  "Use <model> for this family in every project?" does not come back on the first unrelated edit of a visit
//   R5-2  the app bar at 1366 px: the budget line gives way first, then the project's name, the controls never (layout itself: probe-bar.mjs in .claude/scratch/fv/fvr/fixA, and the 1366 px checks of tests/e2e; here the rule)
//   FVI item 3  a version built before the builder wrote block placements (9 Nov 2026: every seeded one) is not asked for them
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { familyForm } from '@/build/settingsEdit';
import { createRoutes } from '@/router';
import { fakeViewerLog, resetFakeViewer, setFakeBudget } from './fake-viewer';
import { click, render, settle, stubWebGL, text, waitFor } from './helpers';
import { createMockApi, type MockApi } from './mock-api/core';
import { mockFetch, type MockFetchOptions } from './mock-api/fetch';
import { FIXTURES_DIR } from './mock-api/fixtures';

vi.mock('@walkthrough/viewer', async () => vi.importActual('./fake-viewer'));
vi.setConfig({ testTimeout: 30_000 });                                // a wait that never ends should fail on its own message

const BANK = '/api/projects/bank-sampeng/versions/2';
const NO_FURNITURE = '/projects/bank-sampeng/v/1';
const M1 = 'm0123456789ab';
const MOLLIE = 'mollie_chair_a685_revit - A685 2';                    // 19 seats of the bank's v2
const FORM = familyForm(MOLLIE);
const sendText = (name: string) => readFileSync(path.join(FIXTURES_DIR, 'boxes', 'max-send', name), 'utf8');

let restoreWebGL: () => void = () => undefined;
beforeEach(() => { resetFakeViewer(); restoreWebGL = stubWebGL(); localStorage.clear(); });
const opened: { unmount(): Promise<void> }[] = [];
afterEach(async () => {
  while (opened.length) await opened.pop()!.unmount();
  restoreWebGL();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

async function openPage(opts: { mock?: MockApi; page?: string; fetch?: MockFetchOptions } = {}) {
  const mock = opts.mock ?? createMockApi();
  vi.stubGlobal('fetch', mockFetch(mock, opts.fetch));
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [opts.page ?? '/projects/bank-sampeng/v/2'] });
  const v = await render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  opened.push(v);
  await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length >= 1);
  return { v, router, mock, queryClient };
}

const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);
const viewer = () => window.__fakeViewer!.viewers.at(-1)!;
const puts = (mock: MockApi) => mock.requests.filter(r => r.method === 'PUT').map(r => JSON.parse(r.body ?? '') as Record<string, unknown>);
const gets = (mock: MockApi, p: string) => mock.requests.filter(r => r.method === 'GET' && r.path === p);
const statusText = () => text(q('[data-testid=heights-status-text]'));
/** Opens the Downloads menu as DownloadsMenu.test does (Radix opens on keydown, a click does nothing in happy-dom). */
const openDownloads = async () => {
  await act(async () => { q('[data-testid=downloads-menu]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
  await waitFor(() => document.body.querySelector('[data-testid=downloads-list]'));
};
async function pick(name: string) {
  const input = q('[data-testid=max-send-file]') as HTMLInputElement;
  const file = new File([sendText(name)], name, { type: 'application/json' });
  await act(async () => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const KIND_CHOICE = { kinds: { seat: M1 } };

describe('FVR R3-1: a 3ds Max file keeps the version\'s model choices', () => {
  it('Apply puts the file\'s record on screen with the choices that were there; the PUT and the saved record keep them; Undo keeps them too', async () => {
    const mock = createMockApi();
    mock.library.seed([{ name: 'Mollie chair' }]);
    mock.setSaved('bank-sampeng', 2, {}, undefined, { modelChoices: KIND_CHOICE });
    await openPage({ mock, page: '/projects/bank-sampeng/v/2' });
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    expect(viewer().getFurnitureEdits!().modelChoices).toEqual(KIND_CHOICE);
    await click(q('[data-testid=max-send-open]'));
    await waitFor(() => q('[data-testid=max-send-panel]'));
    await pick('moved.json');
    await waitFor(() => q('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'answer');
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => puts(mock).length === 1 && statusText() === 'Furniture saved');
    expect(puts(mock).at(-1)!.modelChoices).toEqual(KIND_CHOICE);        // not {}: the file says nothing of the choices
    expect(mock.saved('bank-sampeng', 2).modelChoices).toEqual(KIND_CHOICE);
    expect(mock.saved('bank-sampeng', 2).pieceEdits?.['L1-seat-004']?.place).toBeDefined();   // the file's change was applied
    expect(viewer().getFurnitureEdits!().modelChoices).toEqual(KIND_CHOICE);
    // the line's Undo puts back what the file changed and leaves the choices as they were
    await click(q('[data-testid=max-send-undo]'));
    await waitFor(() => puts(mock).length === 2 && statusText() === 'Furniture saved');
    expect(puts(mock).at(-1)!.modelChoices).toEqual(KIND_CHOICE);
    expect(mock.saved('bank-sampeng', 2).modelChoices).toEqual(KIND_CHOICE);
    expect(mock.saved('bank-sampeng', 2).pieceEdits?.['L1-seat-004']?.place).toBeUndefined();
    expect(viewer().getFurnitureEdits!().modelChoices).toEqual(KIND_CHOICE);
  });

  it('a version with no choices still sends none (the body of before) and the same file read again says nothing would change', async () => {
    const mock = createMockApi();
    await openPage({ mock });
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    await click(q('[data-testid=max-send-open]'));
    await waitFor(() => q('[data-testid=max-send-panel]'));
    await pick('moved.json');
    await waitFor(() => q('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'answer');
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => puts(mock).length === 1 && statusText() === 'Furniture saved');
    expect(puts(mock).at(-1)).not.toHaveProperty('modelChoices');
  });

  it('the same file read again after an Apply on a version WITH choices: Apply is disabled (nothing would change)', async () => {
    const mock = createMockApi();
    mock.library.seed([{ name: 'Mollie chair' }]);
    mock.setSaved('bank-sampeng', 2, {}, undefined, { modelChoices: KIND_CHOICE });
    await openPage({ mock });
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    await click(q('[data-testid=max-send-open]'));
    await waitFor(() => q('[data-testid=max-send-panel]'));
    await pick('moved.json');
    await waitFor(() => q('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'answer');
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => puts(mock).length === 1 && statusText() === 'Furniture saved');
    await waitFor(() => q('[data-testid=max-send-panel]') === null);     // Apply closes the panel
    await click(q('[data-testid=max-send-open]'));
    await waitFor(() => q('[data-testid=max-send-panel]'));
    await pick('moved.json');
    await waitFor(() => q('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'answer');
    expect((q('[data-testid=max-send-apply]') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('FVR R3-2: a scene change undone inside the debounce sends nothing', () => {
  it('Light Daylight then As built on a version without furniture: no PUT, nothing in the outbox, no beforeunload prompt', async () => {
    const mock = createMockApi();
    const added: string[] = [];
    const add = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, fn: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
      if (type === 'beforeunload') added.push(type);
      add(type, fn, o);
    }) as typeof window.addEventListener);
    await openPage({ mock, page: NO_FURNITURE });
    await click(q('[data-testid=light-open]'));
    await waitFor(() => q('[data-testid=light-panel]'));
    await click(q('[data-testid=light-mode][data-mode=day]'));
    await click(q('[data-testid=light-mode][data-mode=asbuilt]'));
    await settle(1200);                                                  // past the 600 ms debounce
    expect(puts(mock)).toEqual([]);
    expect(localStorage.getItem('walkthrough-unsaved-heights:bank-sampeng:1')).toBeNull();
    expect(added).toEqual([]);
    expect(q('[data-testid=heights-status]')).toBeNull();                // saved: nothing to say on a version without furniture
  });
});

describe('FVR R3-3: a version without furniture shows its save state for scene edits', () => {
  const refuse: MockFetchOptions = {
    intercept: method => (method === 'PUT'
      ? new Response(JSON.stringify({ error: { code: 'invalid_furniture_edits', message: 'Not saved: refused', details: { problems: ['x'], count: 1 } } }), { status: 422, headers: { 'content-type': 'application/json' } })
      : undefined),
  };

  it('a refused light save shows "Not saved" with Retry; the offline file waits until it is saved', async () => {
    const mock = createMockApi();
    await openPage({ mock, page: NO_FURNITURE, fetch: refuse });
    expect(q('[data-testid=heights-status]')).toBeNull();                // nothing to say before a change
    await click(q('[data-testid=light-open]'));
    await waitFor(() => q('[data-testid=light-panel]'));
    await click(q('[data-testid=light-mode][data-mode=night]'));
    await waitFor(() => q('[data-testid=heights-status]')?.getAttribute('data-state') === 'error', { timeout: 3000 });
    expect(statusText()).toMatch(/^Not saved/);
    expect(q('[data-testid=heights-retry]')).not.toBeNull();
    await openDownloads();
    const offline = document.body.querySelector<HTMLElement>('[data-testid=downloads-list] [data-download=offlineHtml]')!;
    expect(offline.hasAttribute('data-waiting')).toBe(true);
    expect(offline.getAttribute('title')).toMatch(/not saved/i);
  });

  it('a save in progress shows "Saving…" and the offline file waits for it; saved: the status goes and the file is offered', async () => {
    let release!: () => void;
    let gate: Promise<void> | null = new Promise<void>(r => { release = r; });
    const mock = createMockApi();
    await openPage({ mock, page: NO_FURNITURE, fetch: { intercept: async m => { if (m === 'PUT' && gate) await gate; return undefined; } } });
    await click(q('[data-testid=light-open]'));
    await waitFor(() => q('[data-testid=light-panel]'));
    await click(q('[data-testid=light-mode][data-mode=night]'));
    await waitFor(() => q('[data-testid=heights-status]')?.getAttribute('data-state') === 'saving', { timeout: 3000 });
    await openDownloads();
    const item = () => document.body.querySelector<HTMLElement>('[data-testid=downloads-list] [data-download=offlineHtml]')!;
    expect(item().hasAttribute('data-waiting')).toBe(true);
    gate = null;
    release();
    await waitFor(() => mock.saved('bank-sampeng', 1).light?.mode === 'night');
    await waitFor(() => !item().hasAttribute('data-waiting'));
    expect(q('[data-testid=heights-status]')).toBeNull();
  });

  it('a version with furniture keeps showing "Furniture saved" as before', async () => {
    const mock = createMockApi();
    await openPage({ mock });
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    expect(statusText()).toBe('Furniture saved');
  });
});

describe('FVR R3-5: the family question does not come back for a choice made on an earlier visit', () => {
  it('a saved family choice (a model that does not hold the family yet) is not asked about again after an unrelated edit; a new one is', async () => {
    const mock = createMockApi();
    const [mollie, visitor] = mock.library.seed([{ name: 'Mollie chair', families: ['another family'] }, { name: 'Visitor chair', families: ['x'] }]);
    mock.setSaved('bank-sampeng', 2, {}, undefined, { modelChoices: { families: { [FORM]: mollie!.key } } });
    await openPage({ mock });
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    expect(viewer().getFurnitureEdits!().modelChoices).toEqual({ families: { [FORM]: mollie!.key } });   // the viewer starts with it
    expect(q('[data-testid=family-ask]')).toBeNull();
    await click(q('[data-wt=fake-remove-box]'));                         // a box deleted: nothing to do with the family choice
    await settle(100);
    expect(q('[data-testid=family-ask]')).toBeNull();
    // an actual new family choice is still asked
    await act(async () => { viewer().setFurnitureEdits!({ ...viewer().getFurnitureEdits!(), modelChoices: { families: { [FORM]: visitor!.key } } }, { undoable: true }); });
    const line = await waitFor(() => q('[data-testid=family-ask]'));
    expect(line.getAttribute('data-state')).toBe('ask');
  });
});

describe('FVI item 3: no request for the placements of a version that cannot have them', () => {
  it('a seeded version (made before the builder wrote placements) is not asked; one built since 9 Nov with placements is, and the viewer gets them', async () => {
    const seeded = createMockApi();
    await openPage({ mock: seeded });
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    expect(gets(seeded, `${BANK}/placements`)).toHaveLength(0);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.placements).toBeNull();
    await opened.pop()!.unmount();
    resetFakeViewer();
    document.body.replaceChildren();
    const built = createMockApi();
    built.setPlacements('bank-sampeng', 2, { 'L1-seat-004': { x: 5.6, y: -4.9, turn: 90, variant: 'mirrorX' } });
    await openPage({ mock: built });
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    expect(gets(built, `${BANK}/placements`).length).toBeGreaterThan(0);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.placements).toEqual({ 'L1-seat-004': { x: 5.6, y: -4.9, turn: 90, variant: 'mirrorX' } });
  });
});

describe('FVR R5-2: the app bar, when crowded', () => {
  it('the budget line gives way first, then the name; the controls are items of the bar itself; a spacer, not the title, pushes them right', async () => {
    setFakeBudget({ structure: 60_000, furniture: 710_000, limit: 2_000_000, heaviest: null });
    await openPage({});
    const title = q('[data-testid=app-bar-title]')!;
    expect(text(title)).toBe('Bangkok Bank, Sampeng Branch');
    expect(title.classList.contains('min-w-0') && title.classList.contains('truncate')).toBe(true);   // it may shrink, and shows an ellipsis
    expect(title.classList.contains('flex-1')).toBe(false);            // flex-1 (basis 0) left it whatever the controls did not take: 0 - 60 px
    expect(title.classList.contains('min-w-40')).toBe(false);          // no floor: the floor pushed the counts out of the window at 1366 px (BEA-16)
    const spacer = title.nextElementSibling as HTMLElement;
    expect(spacer.classList.contains('flex-1')).toBe(true);
    const budget = await waitFor(() => q('[data-testid=budget-line]'));
    expect(budget.classList.contains('shrink-[100000]')).toBe(true);   // BUDGET_SHRINK: its shortfall share is 100000 against the title's 1
    const wrapper = budget.parentElement!;
    expect(wrapper.classList.contains('contents')).toBe(true);         // no box of its own: the budget line and the title share one line
    expect(q('[data-testid=app-bar]')!.contains(wrapper)).toBe(true);
    expect(wrapper.parentElement).toBe(q('[data-testid=app-bar]'));
    expect(budget.getAttribute('data-level')).toBe('ok');
  });

  it('a budget warning is never the first to go: at amber and at red the line keeps the default shrink, so it and the name give way together', async () => {
    setFakeBudget({ structure: 60_000, furniture: 1_600_000, limit: 2_000_000, heaviest: null });   // 1.66 M of 2 M: amber from 1.5 M
    await openPage({});
    await waitFor(() => q('[data-testid=budget-line]')?.getAttribute('data-level') === 'amber');
    const amber = q('[data-testid=budget-line]')!;
    expect(amber.classList.contains('shrink-[100000]')).toBe(false);
    expect(amber.classList.contains('min-w-0') && amber.classList.contains('truncate')).toBe(true);
    setFakeBudget({ structure: 60_000, furniture: 2_100_000, limit: 2_000_000, heaviest: null });   // above the limit: red
    await waitFor(() => q('[data-testid=budget-line]')?.getAttribute('data-level') === 'red', { timeout: 5000 });
    const red = q('[data-testid=budget-line]')!;
    expect(red.classList.contains('shrink-[100000]')).toBe(false);
    expect(red.classList.contains('min-w-0') && red.classList.contains('truncate')).toBe(true);
  });
});
