// Step FV on the version page (docs/fv/FV-DESIGN.md FV-2.1 items 4 and 6, FV-2.8; components/VersionModels.tsx), over the
// mock API and the fake viewer: the viewer starts with the company library and the version's block placements, a newer
// library goes to setLibrary, the record's modelChoices are saved with the other edits, a family choice asks once "Use
// <model> for this family in every project?" (Yes adds the drawing's family to the model's families; undoing the choice
// takes the question away; a family the library has already is not asked; a refusal shows its sentence), and the budget
// line beside the save line (amber from 1.5 M, red above 2 M, the heaviest model named).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { listLibraryQueryKey } from '@/api/generated/@tanstack/react-query.gen';
import { familyForm } from '@/build/settingsEdit';
import { budgetOf, drawingFamily, megabytes, millions, newFamilyChoice, offlineModelsNote, toViewerPlacements } from '@/lib/viewerLibrary';
import { createRoutes } from '@/router';
import { fakeViewerLog, resetFakeViewer, setFakeBudget, setFakeModelFiles } from '../fake-viewer';
import { click, render, settle, stubWebGL, text, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { mockFetch } from '../mock-api/fetch';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));

const PAGE = '/projects/bank-sampeng/v/2';
const MOLLIE = 'mollie_chair_a685_revit - A685 2';                    // 19 seats of the bank's v2
const FORM = familyForm(MOLLIE);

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

async function openPage(mock: MockApi = createMockApi()) {
  vi.stubGlobal('fetch', mockFetch(mock));
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [PAGE] });
  const v = await render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  opened.push(v);
  await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
  return { v, mock, queryClient };
}

const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);
const viewer = () => window.__fakeViewer!.viewers.at(-1)!;
/** One undoable step in the viewer, as the card's Model row makes (a boxeschange 'edited' follows). */
const choose = async (modelChoices: Record<string, unknown>) => {
  await act(async () => { viewer().setFurnitureEdits!({ ...viewer().getFurnitureEdits!(), modelChoices }, { undoable: true }); });
};
const libraryPuts = (mock: MockApi) => mock.requests.filter(r => r.method === 'PUT' && r.path.startsWith('/api/library/models/'));

describe('the version page gives the viewer the library and the placements (FV-2.8)', () => {
  it('starts the viewer with both; a newer library goes to setLibrary; a version without placements starts without them', async () => {
    const mock = createMockApi();
    const [mollie] = mock.library.seed([{ name: 'Mollie chair', families: [MOLLIE] }]);
    mock.setPlacements('bank-sampeng', 2, { 'L1-seat-004': { x: 5.6, y: -4.9, turn: 90, variant: 'mirrorX' } });
    const { queryClient } = await openPage(mock);
    const made = fakeViewerLog.filter(r => r.event === 'create').at(-1)!;
    expect(made.library?.models.map(m => [m.key, m.name, m.families])).toEqual([[mollie!.key, 'Mollie chair', [MOLLIE]]]);
    expect(made.library?.models[0]!.copies.piece).toEqual({ url: `/api/library/blobs/${mollie!.copies.piece.sha1}`, triangles: 4998, bytes: mollie!.copies.piece.bytes });
    expect(made.placements).toEqual({ 'L1-seat-004': { x: 5.6, y: -4.9, turn: 90, variant: 'mirrorX' } });
    expect(viewer().libraries).toEqual([]);                          // it has this revision already
    mock.library.seed([{ name: 'Visitor chair' }]);
    await act(async () => { await queryClient.invalidateQueries({ queryKey: listLibraryQueryKey() }); });
    await waitFor(() => viewer().libraries.length === 1);
    expect(viewer().libraries[0]!.models.map(m => m.name)).toEqual(['Mollie chair', 'Visitor chair']);
    // the placements' own reader keeps each member only when set
    expect(toViewerPlacements({ format: 'model-placements/1', pieces: { a: { x: 1, y: 2, turn: 0, flip: null, variant: null } } })).toEqual({ a: { x: 1, y: 2, turn: 0 } });
  });

  it('no placements (404) and no library model: the viewer starts with no models and none', async () => {
    await openPage();
    const made = fakeViewerLog.filter(r => r.event === 'create').at(-1)!;
    expect(made.placements).toBeNull();
    // the mock answers like the API since M3a: the ten seeded finishes and seven name rules (main session, 14 Dec)
    expect(made.library).toMatchObject({ models: [] });
    expect([made.library!.materials.length, made.library!.nameRules.length]).toEqual([10, 7]);
  });
});

describe('the model choices are saved with the furniture edits (FV-2.5)', () => {
  it("a choice made in the viewer goes in the PUT and is saved; its undo sends {} and the saved record has none", async () => {
    const mock = createMockApi();
    const [mollie] = mock.library.seed([{ name: 'Mollie chair' }]);
    await openPage(mock);
    await choose({ pieces: { 'L1-seat-004': mollie!.key } });
    await waitFor(() => mock.saved('bank-sampeng', 2).modelChoices?.pieces?.['L1-seat-004'] === mollie!.key);
    const puts = mock.requests.filter(r => r.method === 'PUT' && r.path.endsWith('/furniture-heights')).map(r => JSON.parse(r.body ?? '') as Record<string, unknown>);
    expect(puts.at(-1)!.modelChoices).toEqual({ pieces: { 'L1-seat-004': mollie!.key } });
    await act(async () => { viewer().undo(); });
    await waitFor(() => mock.saved('bank-sampeng', 2).modelChoices === undefined);
    const last = JSON.parse(mock.requests.filter(r => r.method === 'PUT' && r.path.endsWith('/furniture-heights')).at(-1)!.body ?? '') as Record<string, unknown>;
    expect(last.modelChoices).toEqual({});
  });
});

describe('"Use <model> for this family in every project?" (FV-2.1 item 4)', () => {
  it("asks after a family choice; Yes adds the drawing's family to the model's families (If-Match); asked once", async () => {
    const mock = createMockApi();
    const [mollie] = mock.library.seed([{ name: 'Mollie chair', families: ['another family'] }]);
    await openPage(mock);
    expect(q('[data-testid=family-ask]')).toBeNull();
    await choose({ families: { [FORM]: mollie!.key } });
    const line = await waitFor(() => q('[data-testid=family-ask]'));
    expect(text(q('[data-testid=family-ask-text]'))).toBe(`Use Mollie chair for this family (${MOLLIE}) in every project?`);
    expect(line.getAttribute('data-state')).toBe('ask');
    await click(q('[data-testid=family-ask-yes]'));
    await waitFor(() => q('[data-testid=family-ask]')?.getAttribute('data-state') === 'done');
    expect(text(q('[data-testid=family-ask-text]'))).toBe(`Saved in the library: boxes of ${MOLLIE} show Mollie chair in every project.`);
    expect(mock.library.models()[0]!.families).toEqual(['another family', MOLLIE]);
    const put = libraryPuts(mock).at(-1)!;
    expect(put.headers?.['if-match']).toBe('"1"');
    expect(JSON.parse(put.body ?? '')).toEqual({ families: ['another family', MOLLIE] });
    await waitFor(() => viewer().libraries.at(-1)?.models[0]?.families.includes(MOLLIE));   // the viewer has it at once
    // closed; the same family and model chosen again: not asked again
    await click(q('[data-testid=family-ask-close]'));
    expect(q('[data-testid=family-ask]')).toBeNull();
    await choose({ families: { [FORM]: 'box' } });
    await choose({ families: { [FORM]: mollie!.key } });
    await settle(20);
    expect(q('[data-testid=family-ask]')).toBeNull();
    expect(libraryPuts(mock)).toHaveLength(1);
  });

  it('not asked when the model has the family already (in its form); undoing the choice takes the question away', async () => {
    const mock = createMockApi();
    const [mollie, other] = mock.library.seed([{ name: 'Mollie chair', families: ['MOLLIE_CHAIR_A685_REVIT - A6852'] }, { name: 'Visitor chair' }]);
    await openPage(mock);
    await choose({ families: { [FORM]: mollie!.key } });
    await settle(20);
    expect(q('[data-testid=family-ask]')).toBeNull();
    await choose({ families: { [FORM]: other!.key } });
    await waitFor(() => q('[data-testid=family-ask]'));
    await act(async () => { viewer().undo(); });
    await waitFor(() => q('[data-testid=family-ask]') === null);
    expect(libraryPuts(mock)).toHaveLength(0);
  });

  it("a refusal shows the API's sentence (family_taken: another model holds it); a stale revision is read again and sent once more", async () => {
    const mock = createMockApi();
    const [holder, other] = mock.library.seed([{ name: 'Mollie chair', families: [MOLLIE] }, { name: 'Visitor chair' }]);
    await openPage(mock);
    await choose({ families: { [FORM]: other!.key } });
    await waitFor(() => q('[data-testid=family-ask]'));
    mock.library.bumpRevision();                                     // changed elsewhere: the first PUT is a 412
    await click(q('[data-testid=family-ask-yes]'));
    await waitFor(() => q('[data-testid=family-ask]')?.getAttribute('data-state') === 'failed');
    expect(text(q('[data-testid=family-ask-text]'))).toBe(
      `Not saved in the library: the family '${MOLLIE}' already belongs to the model 'Mollie chair' (${holder!.key}): a family belongs to at most one model`);
    expect(libraryPuts(mock).map(r => r.headers?.['if-match'])).toEqual(['"1"', '"2"']);
  });
});

describe('the budget line (FV-2.1 item 6)', () => {
  it("beside the save line: the viewer's numbers, amber from 1.5 M, red above 2 M, the heaviest model named", async () => {
    setFakeBudget({ structure: 60_000, furniture: 710_000, limit: 2_000_000, heaviest: { name: 'Mollie chair', triangles: 94_962 } });
    await openPage();
    const line = await waitFor(() => q('[data-testid=budget-line]'));
    expect(text(line)).toBe('Furniture 0.71 M · structure 0.06 M of 2 M triangles');
    expect(line.getAttribute('data-level')).toBe('ok');
    expect(line.title).toBe('Furniture 0.71 M · structure 0.06 M of 2 M triangles. Heaviest model: Mollie chair (94,962 triangles on screen)');
    setFakeBudget({ structure: 60_000, furniture: 2_100_000, limit: 2_000_000, heaviest: { name: 'Mollie chair', triangles: 94_962 } });
    await waitFor(() => q('[data-testid=budget-line]')?.getAttribute('data-level') === 'red', { timeout: 5000 });
    expect(text(q('[data-testid=budget-line]'))).toBe('Furniture 2.10 M · structure 0.06 M of 2 M triangles · heaviest: Mollie chair');
  });

  it('none while the viewer counts nothing (a viewer of before step FV)', async () => {
    await openPage();
    await settle(20);
    expect(q('[data-testid=budget-line]')).toBeNull();
  });

  it('the pure helpers: millions, the levels, the family choice an edit made, the drawing\'s family', () => {
    expect([millions(712_345), millions(2_000_000), millions(60_000), millions(0)]).toEqual(['0.71 M', '2 M', '0.06 M', '0 M']);
    const at = (furniture: number) => budgetOf({ structure: 0, furniture, limit: 2_000_000, heaviest: null }).level;
    expect([at(1_499_999), at(1_500_000), at(2_000_000), at(2_000_001)]).toEqual(['ok', 'amber', 'amber', 'red']);
    const M1 = 'm0123456789ab', M2 = 'mba9876543210';
    expect(newFamilyChoice(null, { modelChoices: { families: { a: M1 } } })).toEqual({ form: 'a', key: M1 });
    expect(newFamilyChoice({ modelChoices: { families: { a: M1 } } }, { modelChoices: { families: { a: M1, b: 'box' } } })).toBeNull();
    expect(newFamilyChoice({ modelChoices: { families: { a: M1 } } }, { modelChoices: { families: { a: M2 } } })).toEqual({ form: 'a', key: M2 });
    expect(drawingFamily([{ family: 'x' }, { family: 'TF2092 P' }], 'tf2092p')).toBe('TF2092 P');
    expect(drawingFamily([], 'tf2092p')).toBe('tf2092p');
  });
});

describe("the offline file's models on the Downloads line (FV-2.9)", () => {
  const openMenu = async () => {
    const trigger = q('[data-testid=downloads-menu]')!;
    await act(async () => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
    return waitFor(() => q('[data-testid=downloads-list] [data-download=offlineHtml]'));
  };
  const closeMenu = async () => {
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await waitFor(() => !q('[data-testid=downloads-list]'));
  };

  it('says how many models the file carries and their size, asked again at every opening; nothing without models', async () => {
    setFakeModelFiles({ models: 2, bytes: 3_250_000, closeBytes: 9_600_000 });
    await openPage();
    const offline = await openMenu();
    expect(text(q('[data-testid=offline-models-note]'))).toBe('With 2 furniture models (12.3 MB)');
    expect(text(offline).startsWith('Offline viewer (HTML)')).toBe(true);
    await closeMenu();
    setFakeModelFiles({ models: 0, bytes: 0, closeBytes: 0 });
    await openMenu();
    expect(q('[data-testid=offline-models-note]')).toBeNull();
    expect(text(q('[data-testid=downloads-list] [data-download=offlineHtml]'))).toBe('Offline viewer (HTML)');
  });

  it('no line with a viewer that does not count them (before step FV)', async () => {
    await openPage();
    await openMenu();
    expect(q('[data-testid=offline-models-note]')).toBeNull();
  });

  it('the words: one model, the size, and above 40 MiB the close-up copies left out', () => {
    expect(offlineModelsNote(null)).toBeNull();
    expect(offlineModelsNote({ models: 0, bytes: 0, closeBytes: 0 })).toBeNull();
    expect(offlineModelsNote({ models: 1, bytes: 120_000, closeBytes: 0 })).toBe('With 1 furniture model (0.1 MB)');
    const limit = 40 * 1024 * 1024;
    expect(offlineModelsNote({ models: 3, bytes: limit / 2, closeBytes: limit / 2 })).toBe('With 3 furniture models (40.0 MB)');
    expect(offlineModelsNote({ models: 9, bytes: 31 * 1024 * 1024, closeBytes: 20 * 1024 * 1024 }))
      .toBe('With 9 furniture models (31.0 MB): the close-up copies are left out (over 40 MB)');
    expect([megabytes(0), megabytes(1_048_576), megabytes(14_889_779)]).toEqual(['0.1 MB', '1.0 MB', '14.2 MB']);
  });
});
