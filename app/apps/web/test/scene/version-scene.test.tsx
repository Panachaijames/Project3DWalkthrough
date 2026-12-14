// Step FV on the version page (docs/fv/FV-DESIGN.md FV-4, FV-5; work order M2b; lib/sceneEdits.ts), over the mock API and the
// fake viewer: the viewer starts with the saved looks and views (this browser's unsaved ones first), a scenechange is saved with
// the same PUT as the furniture edits (and a version without furniture takes a PUT with the scene members only), an answer or a
// takeover with other looks or views reaches setSceneEdits, a viewer without getSceneEdits is not listened to; and the mock API
// checks looks and views as the API's fv_scene does.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { SceneEdits } from '@walkthrough/viewer';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { act } from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { getFurnitureHeightsQueryKey } from '@/api/generated/@tanstack/react-query.gen';
import { createRoutes } from '@/router';
import { fakeViewerLog, resetFakeViewer, setFakeSceneSupport } from '../fake-viewer';
import { render, settle, stubWebGL, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { mockFetch } from '../mock-api/fetch';
import { lightsModelFile } from './light-fixtures';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));

const BANK = '/api/projects/bank-sampeng/versions/2';
const lights = lightsModelFile();                                          // the bank's model with light fittings (M6b), a file in WT_TMP
const LOOKS = { walls: '#aabbcc', glass: '#112233' };

let restoreWebGL: () => void = () => undefined;
beforeEach(() => { resetFakeViewer(); restoreWebGL = stubWebGL(); localStorage.clear(); });
const opened: { unmount(): Promise<void> }[] = [];
afterAll(() => lights.remove());
afterEach(async () => {
  while (opened.length) await opened.pop()!.unmount();
  restoreWebGL();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

async function openPage(mock: MockApi = createMockApi(), page = '/projects/bank-sampeng/v/2') {
  vi.stubGlobal('fetch', mockFetch(mock));
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [page] });
  const v = await render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  opened.push(v);
  await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
  return { v, mock, queryClient };
}

const viewer = () => window.__fakeViewer!.viewers.at(-1)!;
const floorOf = (mock: MockApi, project = 'bank-sampeng', version = 2) => mock.version(project, version)!.floors[0]!.key;
const view = (floor: string, id: string, over: Record<string, unknown> = {}) =>
  ({ id, name: `View ${id}`, mode: 'orbit', floor, floors: 'all', at: [1, 2, 3], yaw: 10, pitch: -5, lens: 35, ...over }) as never;
const puts = (mock: MockApi, path = BANK) => mock.requests
  .filter(r => r.method === 'PUT' && r.path === `${path}/furniture-heights`).map(r => JSON.parse(r.body ?? '') as Record<string, unknown>);
const stage = async (edits: SceneEdits) => { await act(async () => { viewer().changeScene(edits); }); };

describe('the viewer starts with the saved looks and views', () => {
  it('the saved ones of the version detail, each key only when there is one; none: no scene at all', async () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    mock.setScene('bank-sampeng', 2, { looks: LOOKS, views: [view(floor, 'v1'), view(floor, 'v2', { mode: 'walk', eye: 1.6 })] });
    await openPage(mock);
    const made = fakeViewerLog.filter(r => r.event === 'create').at(-1)!;
    expect(made.scene).toEqual({ looks: LOOKS, views: [view(floor, 'v1'), view(floor, 'v2', { mode: 'walk', eye: 1.6 })] });
    expect(viewer().getSceneEdits!()).toEqual(made.scene);
    expect(viewer().scenes).toEqual([]);                                   // nothing to bring up: the page's start is the saver's
  });

  it('only looks saved: no views key; nothing saved: none', async () => {
    const mock = createMockApi();
    mock.setScene('bank-sampeng', 2, { looks: { stairs: '#00ff00' } });
    await openPage(mock);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.scene).toStrictEqual({ looks: { stairs: '#00ff00' } });
    await opened.pop()!.unmount();
    resetFakeViewer();
    await openPage();
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.scene).toBeNull();
  });

  it("the looks and views typed earlier in this browser and not saved are the start (and are sent at once)", async () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    const scene = { looks: { walls: '#aabbcc' }, views: [view(floor, 'v1')] };
    localStorage.setItem('walkthrough-unsaved-heights:bank-sampeng:2', JSON.stringify({ heights: {}, scene, base: { revision: 0, heights: {} }, at: '2026-12-11T05:00:00Z' }));
    await openPage(mock);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.scene).toEqual(scene);
    await waitFor(() => mock.saved('bank-sampeng', 2).looks?.walls === '#aabbcc');
    expect(mock.saved('bank-sampeng', 2).views).toEqual(scene.views);
    expect(puts(mock)[0]).toEqual({ heights: {}, ...scene });
    await waitFor(() => localStorage.getItem('walkthrough-unsaved-heights:bank-sampeng:2') === null);
  });
});

describe('a scenechange is saved with the furniture PUT', () => {
  it('looks and views go in the body beside heights {}; taking them all away sends {} and []; no echo to the viewer', async () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    await openPage(mock);
    await stage({ looks: LOOKS });
    await waitFor(() => mock.saved('bank-sampeng', 2).looks?.walls === '#aabbcc');
    expect(puts(mock).at(-1)).toEqual({ heights: {}, looks: LOOKS });
    expect(Object.keys(puts(mock).at(-1)!).sort()).toEqual(['heights', 'looks']);   // no pieceEdits, no furniture member
    await stage({ looks: LOOKS, views: [view(floor, 'v1', { name: '  Lobby  ' })] });
    await waitFor(() => mock.saved('bank-sampeng', 2).views?.length === 1);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, looks: LOOKS, views: [view(floor, 'v1', { name: 'Lobby' })] });
    expect(mock.saved('bank-sampeng', 2).views![0]!.name).toBe('Lobby');
    await stage({});
    await waitFor(() => mock.saved('bank-sampeng', 2).looks === undefined && mock.saved('bank-sampeng', 2).views === undefined);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, looks: {}, views: [] });
    expect(viewer().scenes).toEqual([]);                                    // every answer meant what the viewer shows
    expect(mock.saved('bank-sampeng', 2).revision).toBe(3);
  });

  it('with a furniture edit in the same moment: one PUT, the scene beside the five keys; a scene change alone leaves the saved boxes as they are', async () => {
    const mock = createMockApi();
    await openPage(mock);
    await act(async () => { viewer().setFurnitureEdits!({ ...viewer().getFurnitureEdits!(), kindEdits: { seat: { label: 'Stool' } } }, { undoable: true }); });
    await stage({ looks: LOOKS });
    await waitFor(() => mock.saved('bank-sampeng', 2).looks?.walls === '#aabbcc');
    expect(puts(mock)).toHaveLength(1);
    expect(Object.keys(puts(mock)[0]!).sort()).toEqual(['addedBoxes', 'addedKinds', 'heights', 'kindEdits', 'lastAdded', 'looks', 'maxScenes', 'pieceEdits']);
    expect(puts(mock)[0]).toMatchObject({ heights: {}, kindEdits: { seat: { label: 'Stool' } }, looks: LOOKS });
    const before = mock.saved('bank-sampeng', 2);
    expect(before.kindEdits).toEqual({ seat: { label: 'Stool' } });
    await stage({ looks: { walls: '#010101' } });
    await waitFor(() => mock.saved('bank-sampeng', 2).looks?.walls === '#010101');
    expect(puts(mock)).toHaveLength(2);
    expect(puts(mock)[1]).toEqual({ heights: {}, looks: { walls: '#010101' } });      // no pieceEdits: the saved boxes are not sent again
    const after = mock.saved('bank-sampeng', 2);
    expect(after.kindEdits).toEqual({ seat: { label: 'Stool' } });
    expect({ ...after, looks: null, revision: 0, updatedAt: null }).toEqual({ ...before, looks: null, revision: 0, updatedAt: null });
    expect(after.revision).toBe(before.revision + 1);
  });

  it('a viewer without getSceneEdits (a viewer of before step FV) is not listened to', async () => {
    setFakeSceneSupport(false);
    const mock = createMockApi();
    await openPage(mock);
    expect(viewer().getSceneEdits).toBeUndefined();
    await stage({ looks: LOOKS });
    await settle(900);                                                      // past the 600 ms debounce
    expect(puts(mock)).toEqual([]);
    expect(mock.saved('bank-sampeng', 2).looks).toBeUndefined();
  });
});

describe('looks and views saved elsewhere or normalised reach the viewer (setSceneEdits)', () => {
  it('an answer with other scene edits than the tab shows: the viewer is given them, plain', async () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    await openPage(mock);
    await stage({ looks: LOOKS });
    mock.setScene('bank-sampeng', 2, { views: [view(floor, 'v9')] });         // another tab saves a view before this tab's debounce ends
    await waitFor(() => viewer().scenes.length === 1);
    expect(viewer().scenes[0]).toEqual({ looks: LOOKS, views: [view(floor, 'v9')] });
    expect(viewer().getSceneEdits!()).toEqual({ looks: LOOKS, views: [view(floor, 'v9')] });
    expect(puts(mock)).toHaveLength(1);                                     // no event came back: no second save
    await settle(800);
    expect(puts(mock)).toHaveLength(1);
  });

  it('saved elsewhere while this tab has nothing unsaved: taken over on the next read of the saved record', async () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    const { queryClient } = await openPage(mock);
    expect(viewer().scenes).toEqual([]);
    mock.setScene('bank-sampeng', 2, { looks: { glass: '#123456' }, views: [view(floor, 'v1')] });
    await act(async () => { await queryClient.invalidateQueries({ queryKey: getFurnitureHeightsQueryKey({ path: { projectId: 'bank-sampeng', version: 2 } }) }); });
    await waitFor(() => viewer().scenes.length === 1);
    expect(viewer().scenes[0]).toEqual({ looks: { glass: '#123456' }, views: [view(floor, 'v1')] });
    expect(puts(mock)).toEqual([]);                                         // a takeover is not a save
  });

  it("a takeover brings lightKindEdits saved elsewhere to the viewer and takes them away when they were removed there (M6b: the saver's member now; before it stayed as the viewer had it)", async () => {
    const mock = createMockApi();
    mock.setModelFile('bank-sampeng', 2, lights.file);
    const { queryClient } = await openPage(mock);
    const kinds = { downlight: { label: 'Spot' } };
    await act(async () => { viewer().setSceneEdits!({ lightKindEdits: kinds }); });           // a plain set: the viewer shows it, the saver was not told
    mock.setScene('bank-sampeng', 2, { looks: { glass: '#123456' } });
    await act(async () => { await queryClient.invalidateQueries({ queryKey: getFurnitureHeightsQueryKey({ path: { projectId: 'bank-sampeng', version: 2 } }) }); });
    await waitFor(() => viewer().scenes.length === 2);
    expect(viewer().scenes.at(-1)).toEqual({ looks: { glass: '#123456' } });                  // the saved record is the whole truth: no lightKindEdits
    mock.setScene('bank-sampeng', 2, { looks: { glass: '#123456' }, lightKindEdits: { pendant: { z: 700 } } });
    await act(async () => { await queryClient.invalidateQueries({ queryKey: getFurnitureHeightsQueryKey({ path: { projectId: 'bank-sampeng', version: 2 } }) }); });
    await waitFor(() => viewer().scenes.length === 3);
    expect(viewer().scenes.at(-1)).toEqual({ looks: { glass: '#123456' }, lightKindEdits: { pendant: { z: 700 } } });
    expect(puts(mock)).toEqual([]);                                                          // a takeover is not a save
  });

  it('a takeover brings finishes and light saved elsewhere to the viewer, and takes them away when they were removed there', async () => {
    const mock = createMockApi();
    const { queryClient } = await openPage(mock);
    const refetch = async () => { await act(async () => { await queryClient.invalidateQueries({ queryKey: getFurnitureHeightsQueryKey({ path: { projectId: 'bank-sampeng', version: 2 } }) }); }); };
    mock.setScene('bank-sampeng', 2, { finishes: { on: true }, light: { mode: 'day', north: 90, hour: 9.25, shadows: true } });
    await refetch();
    await waitFor(() => viewer().scenes.length === 1);
    expect(viewer().scenes[0]).toEqual({ finishes: { on: true }, light: { mode: 'day', north: 90, hour: 9.25, shadows: true } });
    mock.setScene('bank-sampeng', 2, { looks: { glass: '#123456' } });
    await refetch();
    await waitFor(() => viewer().scenes.length === 2);
    expect(viewer().scenes[1]).toEqual({ looks: { glass: '#123456' } });
    expect(puts(mock)).toEqual([]);                                         // a takeover is not a save
  });
});

describe('a version without furniture', () => {
  const find = (mock: MockApi) => {
    for (const p of mock.list()) for (const v of mock.project(p.id)!.versions) if (!v.hasFurniture) return { id: p.id, version: v.version };
    return null;
  };

  it('saves a scene change with heights {} and no furniture member; the saver status is not shown', async () => {
    const mock = createMockApi();
    const none = find(mock);
    expect(none, 'a fixture version without furniture').not.toBeNull();
    const { id, version } = none!;
    const floor = floorOf(mock, id, version);
    await openPage(mock, `/projects/${id}/v/${version}`);
    expect(document.body.querySelector('[data-testid=heights-status]')).toBeNull();
    await stage({ looks: LOOKS, views: [view(floor, 'v1')] });
    const path = `/api/projects/${id}/versions/${version}`;
    await waitFor(() => mock.saved(id, version).looks?.walls === '#aabbcc');
    expect(puts(mock, path)).toEqual([{ heights: {}, looks: LOOKS, views: [view(floor, 'v1')] }]);
    expect(mock.saved(id, version).views).toEqual([view(floor, 'v1')]);
    await stage({});
    await waitFor(() => mock.saved(id, version).looks === undefined);
    expect(puts(mock, path).at(-1)).toEqual({ heights: {}, looks: {}, views: [] });
  });

  it('a failed scene save does not throw: the page stays, the change is kept in this browser for the next try', async () => {
    const mock = createMockApi();
    const { id, version } = find(mock)!;
    await openPage(mock, `/projects/${id}/v/${version}`);
    const real = mockFetch(mock);
    vi.stubGlobal('fetch', (input: Request | string, init?: RequestInit) => {
      const req = input instanceof Request ? input : null;
      if ((req?.method ?? init?.method) === 'PUT') return Promise.resolve(new Response(JSON.stringify({ error: { code: 'store_error', message: 'the store is busy', details: null } }), { status: 503, headers: { 'content-type': 'application/json' } }));
      return real(input as never, init as never);
    });
    await stage({ looks: LOOKS });
    await waitFor(() => localStorage.getItem(`walkthrough-unsaved-heights:${id}:${version}`));
    const stored = JSON.parse(localStorage.getItem(`walkthrough-unsaved-heights:${id}:${version}`)!) as Record<string, unknown>;
    expect(stored.scene).toEqual({ looks: LOOKS });
    expect(document.body.querySelector('[data-testid=project-page]')).not.toBeNull();
    expect(mock.saved(id, version).looks).toBeUndefined();
  });
});

describe("the mock API's looks and views (as the API's fv_scene)", () => {
  const put = (mock: MockApi, body: unknown, path = BANK) => mock.handle({ method: 'PUT', path: `${path}/furniture-heights`, body: JSON.stringify(body) });
  /** FastAPI's own 422 (HTTPValidationError): the type of the first problem. */
  const shape = (r: { status: number; body: Buffer }) => {
    const j = JSON.parse(r.body.toString('utf8')) as { detail?: { type: string }[]; error?: unknown };
    expect(r.status).toBe(422);
    expect(j.error).toBeUndefined();
    return j.detail?.[0]?.type;
  };
  const refusal = (r: { status: number; body: Buffer }) => {
    const e = (JSON.parse(r.body.toString('utf8')) as { error: { code: string; message: string; details: { problems: string[]; count: number } } }).error;
    return { status: r.status, code: e.code, message: e.message, problems: e.details.problems, count: e.details.count };
  };

  it('left out keeps, a value replaces, {} and [] clear; the version detail and the offline stand-in carry them', () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    expect(put(mock, { heights: {}, looks: LOOKS, views: [view(floor, 'v1')] }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ looks: LOOKS, views: [view(floor, 'v1')], revision: 1 });
    expect(put(mock, { heights: {} }).status).toBe(200);                      // a heights-only body keeps both
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ looks: LOOKS, views: [view(floor, 'v1')], revision: 2 });
    expect(put(mock, { heights: {}, looks: null, views: null }).status).toBe(200);   // null: left out
    expect(mock.version('bank-sampeng', 2)!.overrides).toMatchObject({ looks: LOOKS, views: [view(floor, 'v1')] });
    expect(put(mock, { heights: {}, looks: { glass: '#445566' } }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ looks: { glass: '#445566' }, views: [view(floor, 'v1')] });
    const offline = mock.handle({ method: 'GET', path: `${BANK}/downloads/offline-html` });
    expect(offline.status).toBe(200);
    expect(offline.body.toString('utf8')).toContain('"looks":{"glass":"#445566"}');
    expect(put(mock, { heights: {}, looks: {}, views: [] }).status).toBe(200);
    const saved = mock.saved('bank-sampeng', 2);
    expect(saved).not.toHaveProperty('looks');
    expect(saved).not.toHaveProperty('views');
  });

  it('a name is stored trimmed; nothing else is rounded or normalised', () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    put(mock, { heights: {}, views: [view(floor, 'v1', { name: '  Lobby  ', yaw: 12.3456789, at: [1.23456789, -2, 0.5], straight: true, target: [0, 0, 0], eye: 1.6 })] });
    expect(mock.saved('bank-sampeng', 2).views).toEqual([view(floor, 'v1', { name: 'Lobby', yaw: 12.3456789, at: [1.23456789, -2, 0.5], straight: true, target: [0, 0, 0], eye: 1.6 })]);
  });

  it('looks: only the seven groups with a lower-case #rrggbb, never the selection colour: 422 invalid_furniture_edits {problems, count}', () => {
    const mock = createMockApi();
    const r = refusal(put(mock, { heights: {}, looks: { walls: '#AABBCC', glass: '#ff2bd6', columns: 'red', lintels: '#abc', stairs: '#00ff00' } }));
    expect(r).toMatchObject({ status: 422, code: 'invalid_furniture_edits', count: 4 });
    expect(r.problems.map(s => s.split(':')[0])).toEqual(['looks.walls', 'looks.glass', 'looks.columns', 'looks.lintels']);
    expect(r.problems.join(' ')).toMatch(/looks\.walls[^;]*#rrggbb/);
    expect(mock.saved('bank-sampeng', 2).revision).toBe(0);                  // nothing was stored
    expect(shape(put(mock, { heights: {}, looks: 'red' }))).toBe('model_type');                 // the request model's own 422 (extra='forbid')
    expect(shape(put(mock, { heights: {}, looks: { single: '#112233' } }))).toBe('extra_forbidden');   // single and ceiling are not groups
    expect(shape(put(mock, { heights: {}, looks: { walls: 5 } }))).toBe('string_type');
    expect(put(mock, { heights: {}, looks: { walls: '#aabbcc', glass: null } }).status).toBe(200);   // a group null is a group left out
  });

  it('views: each rule refuses with its own sentence; the edges of every range pass', () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    const bad = (over: Record<string, unknown>, id = 'v1') => refusal(put(mock, { heights: {}, views: [view(floor, id, over)] }));
    const cases: [Record<string, unknown>, string][] = [
      [{ id: 'x1' }, '.id:'], [{ id: 'v01' }, '.id:'], [{ id: 'v1234567890' }, '.id:'],
      [{ name: '' }, '.name:'], [{ name: '   ' }, '.name:'], [{ name: 'a'.repeat(61) }, '.name:'], [{ name: 'tab\there' }, '.name:'],
      [{ floor: 'nowhere' }, '.floor: not a floor of this version'], [{ floors: 'nowhere' }, '.floors:'],
      [{ at: [10_000_001, 0, 0] }, '.at:'], [{ at: [0, -10_000_001, 0] }, '.at:'], [{ at: [0, 0, 1001] }, '.at:'], [{ at: [0, 0, -1001] }, '.at:'],
      [{ target: [0, 0, 1001] }, '.target:'], [{ yaw: 360 }, '.yaw:'], [{ yaw: -0.1 }, '.yaw:'], [{ pitch: 90.1 }, '.pitch:'], [{ pitch: -91 }, '.pitch:'],
      [{ lens: 11.9 }, '.lens:'], [{ lens: 85.1 }, '.lens:'], [{ eye: 0.79 }, '.eye:'], [{ eye: 2.21 }, '.eye:'],
    ];
    for (const [over, fragment] of cases) {
      const r = bad(over);
      expect(r, JSON.stringify(over)).toMatchObject({ status: 422, code: 'invalid_furniture_edits' });
      expect(r.problems.join(' | '), JSON.stringify(over)).toContain(fragment);
    }
    // what the request model refuses first (FastAPI's 422): a mode of other words, straight false, a short or odd point, another member, the types
    const shaped: [Record<string, unknown>, string][] = [
      [{ mode: 'fly' }, 'literal_error'], [{ straight: false }, 'literal_error'], [{ at: [1, 2] }, 'missing'], [{ at: [null, 0, 0] }, 'float_type'],
      [{ at: [1, 2, 3, 4] }, 'too_long'], [{ target: 'x' }, 'tuple_type'], [{ extra: 1 }, 'extra_forbidden'], [{ name: 5 }, 'string_type'], [{ yaw: '10' }, 'float_type'],
    ];
    for (const [over, type] of shaped) expect(shape(put(mock, { heights: {}, views: [view(floor, 'v1', over)] })), JSON.stringify(over)).toBe(type);
    expect(mock.saved('bank-sampeng', 2).revision).toBe(0);
    const edges = [
      view(floor, 'v1', { yaw: 0, pitch: -90, lens: 12, eye: 0.8, at: [-10_000_000, 10_000_000, -1000], target: [0, 0, 1000], name: 'a'.repeat(60), straight: true }),
      view(floor, 'v999999999', { yaw: 359.99, pitch: 90, lens: 85, eye: 2.2, at: [10_000_000, -10_000_000, 1000], floors: floor, mode: 'ghost' }),
    ];
    expect(put(mock, { heights: {}, views: edges }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2).views).toEqual(edges);
  });

  it('views: at most 50, ids unique; not a list or an entry that is not an object is the request shape (422); 20 problems named, all counted', () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    const fifty = Array.from({ length: 50 }, (_, i) => view(floor, `v${i + 1}`));
    expect(put(mock, { heights: {}, views: fifty }).status).toBe(200);
    const r51 = refusal(put(mock, { heights: {}, views: [...fifty, view(floor, 'v51')] }));
    expect(r51.problems).toEqual(['views: more than 50 views (51)']);
    const twice = refusal(put(mock, { heights: {}, views: [view(floor, 'v1'), view(floor, 'v2'), view(floor, 'v1')] }));
    expect(twice.problems).toEqual(['views[2] (v1).id: not unique (views[0] has it)']);
    expect(put(mock, { heights: {}, views: 'x' }).status).toBe(422);
    expect(put(mock, { heights: {}, views: [3] }).status).toBe(422);
    const many = refusal(put(mock, { heights: {}, views: Array.from({ length: 25 }, (_, i) => view(floor, `v${i + 1}`, { yaw: 400 })) }));
    expect([many.problems.length, many.count]).toEqual([20, 25]);
    expect(many.message).toMatch(/^the views do not pass: .* and 5 more$/);
    expect(mock.saved('bank-sampeng', 2).views).toHaveLength(50);              // the refusals changed nothing
  });

  it('looks are raised before views; the furniture record is checked before both', () => {
    const mock = createMockApi();
    const floor = floorOf(mock);
    const both = refusal(put(mock, { heights: {}, looks: { walls: 'red' }, views: [view(floor, 'v1', { yaw: 400 })] }));
    expect(both.message).toMatch(/^the looks do not pass/);
    const withKind = refusal(put(mock, { heights: {}, pieceEdits: {}, kindEdits: { nope: { label: 'x' } }, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {}, looks: { walls: 'red' } }));
    expect(withKind.message).toMatch(/^The furniture edits are not valid/);
  });

  it('a version without furniture takes a PUT with looks and views only; any other body, and the GET, are 404 no_furniture', () => {
    const mock = createMockApi();
    const none = (() => { for (const p of mock.list()) for (const v of mock.project(p.id)!.versions) if (!v.hasFurniture) return { id: p.id, version: v.version }; return null; })();
    expect(none, 'a fixture version without furniture').not.toBeNull();
    const { id, version } = none!;
    const path = `/api/projects/${id}/versions/${version}`;
    const floor = floorOf(mock, id, version);
    const code = (r: { body: Buffer }) => (JSON.parse(r.body.toString('utf8')) as { error?: { code: string } }).error?.code;
    expect(code(mock.handle({ method: 'GET', path: `${path}/furniture-heights` }))).toBe('no_furniture');
    for (const body of [{ heights: { table: 600 } }, { heights: {}, pieceEdits: { x: { removed: true } } }, { heights: {}, kindEdits: { a: { label: 'x' } } },
      { heights: {}, addedBoxes: [{ id: 'a' }] }, { heights: {}, modelChoices: { kinds: { seat: 'box' } } },
      { heights: {} }, { heights: {}, looks: null, views: null }, { heights: { table: 600 }, looks: LOOKS }]) {   // no scene member, or a furniture one
      expect(code(put(mock, body, path)), JSON.stringify(body)).toBe('no_furniture');
    }
    expect(mock.saved(id, version).revision).toBe(0);
    const ok = put(mock, { heights: {}, pieceEdits: {}, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {}, modelChoices: {}, looks: LOOKS, views: [view(floor, 'v1')] }, path);
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body.toString('utf8'))).toMatchObject({ heights: {}, pieceEdits: {}, looks: LOOKS, views: [view(floor, 'v1')], revision: 1 });
    expect(mock.version(id, version)!.overrides).toMatchObject({ looks: LOOKS, views: [view(floor, 'v1')] });
    expect(put(mock, { heights: {}, looks: { walls: 'red' } }, path).status).toBe(422);
    expect(refusal(put(mock, { heights: {}, views: [view(floor, 'v2', { floor: 'nowhere' })] }, path)).code).toBe('invalid_furniture_edits');
    expect(put(mock, { heights: {}, looks: {}, views: [] }, path).status).toBe(200);
    expect(mock.saved(id, version)).not.toHaveProperty('looks');
  });
});


// Step FV, work order M6b (FV-3.7; docs/contract-issues/FV5.md part 2 decisions 5 and 6): the fittings legend's colour, name and height are
// `lightKindEdits` in the viewer's scenechange; the page saves them like any scene member, over the mock API with the bank's model plus fittings.
describe('light-kind edits (the fittings legend) are saved like the other scene members', () => {
  const SPOT = { label: 'Warm spots', colour: '#ffd98a', z: 300 };
  const withLights = () => { const mock = createMockApi(); mock.setModelFile('bank-sampeng', 2, lights.file); return mock; };

  it('the viewer starts with the saved lightKindEdits (and the model with its fittings); none: no key', async () => {
    const mock = withLights();
    mock.setScene('bank-sampeng', 2, { lightKindEdits: { downlight: SPOT, pendant: { z: 700 } } });
    await openPage(mock);
    const made = fakeViewerLog.filter(r => r.event === 'create').at(-1)!;
    expect(made.scene).toEqual({ lightKindEdits: { downlight: SPOT, pendant: { z: 700 } } });
    expect(viewer().getSceneEdits!()).toEqual(made.scene);
    expect(viewer().scenes).toEqual([]);                                                    // nothing to bring up
    await opened.pop()!.unmount();
    resetFakeViewer();
    await openPage(withLights());
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.scene).toBeNull();
  });

  it('a scenechange with only lightKindEdits is saved: {heights: {}, lightKindEdits}, no echo to the viewer; taking them all away sends null', async () => {
    const mock = withLights();
    await openPage(mock);
    await stage({ lightKindEdits: { downlight: SPOT } });
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits !== undefined);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, lightKindEdits: { downlight: SPOT } });
    expect(Object.keys(puts(mock).at(-1)!).sort()).toEqual(['heights', 'lightKindEdits']);   // no pieceEdits, no furniture member, no other scene member
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toEqual({ downlight: SPOT });
    await stage({ lightKindEdits: { downlight: SPOT, pendant: { z: 700 } } });               // a second kind: the whole map goes
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits?.pendant !== undefined);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, lightKindEdits: { downlight: SPOT, pendant: { z: 700 } } });
    await stage({});                                                                         // "As drawn": every edit dropped
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits === undefined);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, lightKindEdits: null });
    expect(viewer().scenes).toEqual([]);                                                     // every answer meant what the viewer shows
    expect(mock.saved('bank-sampeng', 2).revision).toBe(3);
    expect(mock.version('bank-sampeng', 2)!.overrides).not.toHaveProperty('lightKindEdits');
  });

  it('with the other scene members in one moment: one PUT; a legend edit alone never sends the others again', async () => {
    const mock = withLights();
    await openPage(mock);
    await stage({ looks: LOOKS, lightKindEdits: { strip: { colour: '#445566' } } });
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits !== undefined);
    expect(puts(mock)).toHaveLength(1);
    expect(puts(mock)[0]).toEqual({ heights: {}, looks: LOOKS, lightKindEdits: { strip: { colour: '#445566' } } });
    await stage({ looks: LOOKS, lightKindEdits: { strip: { colour: '#445566', z: 40 } } });
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits?.strip?.z === 40);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, looks: LOOKS, lightKindEdits: { strip: { colour: '#445566', z: 40 } } });   // looks are sent while this tab has them
    expect(mock.saved('bank-sampeng', 2).looks).toEqual(LOOKS);
  });

  it('a 412 (another tab edited another kind meanwhile) is merged per kind: both kinds saved, the viewer shown the merged map', async () => {
    const mock = withLights();
    mock.strictIfMatch = true;
    await openPage(mock);
    await stage({ lightKindEdits: { downlight: { label: 'Mine' } } });
    mock.setScene('bank-sampeng', 2, { lightKindEdits: { pendant: { z: 900 } } });           // the other tab, before this tab's debounce ends
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits?.downlight !== undefined);
    expect(puts(mock).map(b => b.lightKindEdits)).toEqual([{ downlight: { label: 'Mine' } }, { downlight: { label: 'Mine' }, pendant: { z: 900 } }]);
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toEqual({ downlight: { label: 'Mine' }, pendant: { z: 900 } });
    await waitFor(() => viewer().scenes.length === 1);
    expect(viewer().scenes[0]).toEqual({ lightKindEdits: { downlight: { label: 'Mine' }, pendant: { z: 900 } } });
  });

  it('an edit of the same kind in both tabs: this tab\'s entry wins whole (the later change wins within a kind)', async () => {
    const mock = withLights();
    mock.strictIfMatch = true;
    await openPage(mock);
    await stage({ lightKindEdits: { downlight: { label: 'Mine' } } });
    mock.setScene('bank-sampeng', 2, { lightKindEdits: { downlight: { colour: '#445566' } } });
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits?.downlight?.label === 'Mine');
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toEqual({ downlight: { label: 'Mine' } });
  });

  it('a refused edit (the model has no such kind) is not thrown: the page stays and keeps the change in this browser', async () => {
    const mock = createMockApi();                                                            // the bank's own model: no fittings
    await openPage(mock);
    await stage({ lightKindEdits: { downlight: SPOT } });
    await waitFor(() => puts(mock).length === 1);
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toBeUndefined();
    expect(document.body.querySelector('[data-testid=project-page]')).not.toBeNull();
    await waitFor(() => localStorage.getItem('walkthrough-unsaved-heights:bank-sampeng:2'));
    expect((JSON.parse(localStorage.getItem('walkthrough-unsaved-heights:bank-sampeng:2')!) as Record<string, unknown>).scene).toEqual({ lightKindEdits: { downlight: SPOT } });
  });

  it('light-kind edits typed earlier in this browser and not saved are the start, and are sent at once', async () => {
    const mock = withLights();
    const scene = { lightKindEdits: { pendant: { label: 'Lamps', z: 650 } } };
    localStorage.setItem('walkthrough-unsaved-heights:bank-sampeng:2', JSON.stringify({ heights: {}, scene, base: { revision: 0, heights: {} }, at: '2026-12-14T05:00:00Z' }));
    await openPage(mock);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.scene).toEqual(scene);
    await waitFor(() => mock.saved('bank-sampeng', 2).lightKindEdits !== undefined);
    expect(puts(mock)[0]).toEqual({ heights: {}, ...scene });
    await waitFor(() => localStorage.getItem('walkthrough-unsaved-heights:bank-sampeng:2') === null);
  });
});
