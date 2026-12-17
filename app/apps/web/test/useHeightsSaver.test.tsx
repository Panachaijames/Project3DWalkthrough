// The heights saver (DESIGN.md 15.5, 17.2 web): debounce 600 ms, one request in flight, the newest map wins, Retry
// re-sends the newest map, a pending save is flushed on unmount / version change / pagehide, and the caches updated.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FaceFinish, Finishes, HeightMap, LightKindEdit, LightSetting, PieceEditMap, RoomFinish, SavedView, SceneEdits } from '@walkthrough/viewer';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getFurnitureHeightsQueryKey, getVersionQueryKey, listProjectsQueryKey } from '@/api/generated/@tanstack/react-query.gen';
import type { HeightOverrides, VersionDetail } from '@/api/generated/types.gen';
import { ApiError, client } from '@/api/client';
import {
  createHeightsSaver,
  heightsBody,
  keepaliveFits,
  putHeights,
  readUnsentScene,
  sceneOfEntryText,
  useHeightsSaver,
  type HeightsSaver,
  type PutHeights,
  type SaverEntry,
  type SaverState,
  type SendInit,
  type VersionPath,
} from '@/lib/useHeightsSaver';
import type { SceneBody } from '@/lib/sceneEdits';
import { render, waitFor } from './helpers';

vi.mock('@walkthrough/viewer', async () => vi.importActual('./fake-viewer'));

interface Call { heights: HeightMap; init: SendInit; resolve(r?: Partial<HeightOverrides>): void; reject(e: unknown): void }

function manualPut() {
  const calls: Call[] = [];
  let revision = 0;
  const put = vi.fn((heights: HeightMap, init: SendInit) => new Promise<HeightOverrides>((resolve, reject) => {
    calls.push({
      heights, init,
      resolve: r => resolve({ heights, revision: ++revision, updatedAt: '2026-11-03T05:00:00Z', ...r }),
      reject,
    });
  }));
  return { put, calls };
}

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('createHeightsSaver', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('waits for 600 ms of quiet and sends the newest map once', async () => {
    const { put, calls } = manualPut();
    const states: SaverState[] = [];
    const onSaved = vi.fn();
    const s = createHeightsSaver({ put, onSaved, onState: st => states.push(st) });
    s.change({ table: 60 });
    expect(s.state.status).toBe('saving');
    vi.advanceTimersByTime(300);
    s.change({ table: 600 });
    vi.advanceTimersByTime(599);
    expect(put).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(put).toHaveBeenCalledTimes(1);
    expect(calls[0]!.heights).toEqual({ table: 600 });
    expect(s.state.status).toBe('saving');
    calls[0]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(onSaved).toHaveBeenCalledWith({ heights: { table: 600 }, revision: 1, updatedAt: '2026-11-03T05:00:00Z' }, { table: 600 });
    expect(states.map(st => st.status)).toEqual(['saving', 'saved']);
  });

  it('keeps one request in flight; the newest map goes next', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    expect(put).toHaveBeenCalledTimes(1);
    s.change({ table: 600, seat: 30 });
    vi.advanceTimersByTime(600);
    s.change({ table: 600, seat: 300 });
    vi.advanceTimersByTime(600);
    expect(put).toHaveBeenCalledTimes(1);   // still the first in flight
    calls[0]!.resolve();
    await flush();
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.heights).toEqual({ table: 600, seat: 300 });   // the older pending map was replaced
    expect(s.state.status).toBe('saving');
    calls[1]!.resolve();
    await flush();
    expect(s.state.status).toBe('saved');
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('a change while in flight waits for its own debounce', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.change({ a: 1 });
    vi.advanceTimersByTime(600);
    s.change({ a: 2 });
    calls[0]!.resolve();
    await flush();
    expect(put).toHaveBeenCalledTimes(1);   // the debounce of { a: 2 } is still running
    vi.advanceTimersByTime(600);
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.heights).toEqual({ a: 2 });
  });

  it('shows the reason of a failure and Retry sends the newest map again', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(503, 'unavailable', 'the store is busy'));
    await flush();
    expect(s.state).toEqual({ status: 'error', reason: 'the store is busy' });
    s.retry();
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.heights).toEqual({ table: 600 });
    expect(s.state.status).toBe('saving');
    calls[1]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
  });

  it('a newer map after a failure replaces the failed one', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new Error('offline'));
    await flush();
    expect(s.state.status).toBe('error');
    s.change({ table: 700 });
    expect(s.state.status).toBe('saving');
    vi.advanceTimersByTime(600);
    expect(calls[1]!.heights).toEqual({ table: 700 });
  });

  it('a failure superseded by a newer map in flight sends the newer one', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.change({ a: 1 });
    vi.advanceTimersByTime(600);
    s.change({ a: 2 });
    vi.advanceTimersByTime(600);          // its debounce ended while the first was in flight
    calls[0]!.reject(new Error('lost'));
    await flush();
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.heights).toEqual({ a: 2 });
    expect(s.state.status).toBe('saving');
  });

  it('a put that throws at once counts as a failure', async () => {
    const put = vi.fn(() => { throw new Error('bad options'); });
    const s = createHeightsSaver({ put });
    s.change({ a: 1 });
    vi.advanceTimersByTime(600);
    await flush();
    expect(s.state).toEqual({ status: 'error', reason: 'bad options' });
  });

  it('flush sends a debounced or failed map now (with keepalive), and nothing else', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.flush();
    expect(put).not.toHaveBeenCalled();
    s.change({ table: 600 });
    s.flush({ keepalive: true });
    expect(put).toHaveBeenCalledTimes(1);
    expect(calls[0]!.init).toEqual({ keepalive: true, ifRevision: 0 });
    vi.advanceTimersByTime(1000);
    expect(put).toHaveBeenCalledTimes(1);   // the debounce was cut short, not repeated
    calls[0]!.reject(new Error('offline'));
    await flush();
    s.flush();
    expect(put).toHaveBeenCalledTimes(2);   // the failed map gets one more try
    calls[1]!.resolve();
    await flush();
    s.flush();
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('a flush while a request is in flight sends the queued map right after it, with keepalive', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.change({ a: 1 });
    vi.advanceTimersByTime(600);          // { a: 1 } in flight
    s.change({ a: 2 });
    vi.advanceTimersByTime(600);          // its debounce ended while { a: 1 } was in flight: queued behind it
    s.flush({ keepalive: true });         // pagehide
    expect(put).toHaveBeenCalledTimes(1);
    calls[0]!.resolve();
    await flush();
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.heights).toEqual({ a: 2 });
    expect(calls[1]!.init).toEqual({ keepalive: true, ifRevision: 1 });
    calls[1]!.resolve();
    await flush();
    expect(s.state.status).toBe('saved');
  });

  it('after close no more states, but the request in flight and the map queued behind it still go out', async () => {
    const { put, calls } = manualPut();
    const onState = vi.fn();
    const onSaved = vi.fn();
    const s = createHeightsSaver({ put, onState, onSaved });
    s.change({ a: 1 });
    vi.advanceTimersByTime(600);
    s.change({ a: 2 });
    s.flush({ keepalive: true });        // an unmount: the newest map is queued behind the one in flight
    s.close();
    const statesBefore = onState.mock.calls.length;
    calls[0]!.resolve();
    await flush();
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.heights).toEqual({ a: 2 });
    expect(calls[1]!.init).toEqual({ keepalive: true, ifRevision: 1 });
    calls[1]!.resolve();
    await flush();
    expect(onSaved).toHaveBeenCalledTimes(2);
    expect(onState.mock.calls.length).toBe(statesBefore);
  });
});

describe('useHeightsSaver', () => {
  const putCalls: { path: VersionPath; heights: HeightMap; init: SendInit }[] = [];
  let answer: (path: VersionPath, heights: HeightMap) => Promise<HeightOverrides>;
  const put: PutHeights = (path, heights, init) => { putCalls.push({ path, heights, init }); return answer(path, heights); };

  beforeEach(() => {
    putCalls.length = 0;
    localStorage.clear();                       // the outbox (an unsaved map of an earlier test would be sent at mount)
    answer = async (_p, heights) => ({ heights, revision: 7, updatedAt: '2026-11-03T05:00:00Z' });
  });
  afterEach(() => { localStorage.clear(); });

  function Probe({ projectId, version, debounceMs, onSaver }: { projectId: string; version: number; debounceMs: number; onSaver: (s: HeightsSaver) => void }) {
    const saver = useHeightsSaver(projectId, version, { put, debounceMs });
    onSaver(saver);
    return <span data-status={saver.state.status}>{saver.state.reason ?? ''}</span>;
  }

  /** debounceMs: 50 for the saves; a minute where a test flushes (so a busy machine cannot let the debounce end first). */
  async function mount(queryClient: QueryClient, projectId: string, version: number, debounceMs = 50) {
    let saver!: HeightsSaver;
    const ui = (id: string, n: number) => (
      <QueryClientProvider client={queryClient}>
        <Probe projectId={id} version={n} debounceMs={debounceMs} onSaver={s => { saver = s; }} />
      </QueryClientProvider>
    );
    const v = await render(ui(projectId, version));
    return { v, saver: () => saver, rerender: (id: string, n: number) => v.rerender(ui(id, n)) };
  }

  const wait = (ms: number) => act(async () => { await new Promise(r => setTimeout(r, ms)); });

  it('saves after the debounce and updates the cached heights and version detail', async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    qc.setQueryData<VersionDetail>(getVersionQueryKey({ path }), { overrides: { heights: {}, revision: 0, updatedAt: null } } as VersionDetail);
    qc.setQueryData(listProjectsQueryKey(), { projects: [] });
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    answer = async (_p, heights) => { await gate; return { heights, revision: 7, updatedAt: '2026-11-03T05:00:00Z' }; };
    const m = await mount(qc, 'bank-sampeng', 2);
    const status = () => m.v.host.querySelector('span')!.getAttribute('data-status');
    expect(status()).toBe('saved');
    await act(async () => { m.saver().change({ table: 600 }); });
    expect(status()).toBe('saving');                 // waiting for the debounce, or in flight (held by the gate)
    await waitFor(() => putCalls.length === 1);
    expect(putCalls).toEqual([{ path, heights: { table: 600 }, init: { ifRevision: 0 } }]);
    expect(status()).toBe('saving');
    await act(async () => { release(); await gate; });
    await waitFor(() => status() === 'saved');
    expect(qc.getQueryData(getFurnitureHeightsQueryKey({ path }))).toEqual({ heights: { table: 600 }, revision: 7, updatedAt: '2026-11-03T05:00:00Z' });
    expect(qc.getQueryData<VersionDetail>(getVersionQueryKey({ path }))?.overrides).toEqual({ heights: { table: 600 }, revision: 7, updatedAt: '2026-11-03T05:00:00Z' });
    expect(qc.getQueryState(listProjectsQueryKey())?.isInvalidated).toBe(true);
    await m.v.unmount();
  });

  it('shows Not saved with the reason; retry re-sends', async () => {
    const qc = new QueryClient();
    let fail = true;
    answer = async (_p, heights) => {
      if (fail) throw new ApiError(422, 'invalid_heights', 'unknown kind');
      return { heights, revision: 1, updatedAt: null };
    };
    const m = await mount(qc, 'bank-sampeng', 2);
    await act(async () => { m.saver().change({ nope: 600 }); });
    await wait(80);
    const span = m.v.host.querySelector('span')!;
    expect(span.getAttribute('data-status')).toBe('error');
    expect(span.textContent).toBe('unknown kind');
    fail = false;
    await act(async () => { m.saver().retry(); });
    await wait(10);
    expect(span.getAttribute('data-status')).toBe('saved');
    expect(putCalls.map(c => c.heights)).toEqual([{ nope: 600 }, { nope: 600 }]);
    await m.v.unmount();
  });

  it('flushes a pending save when the version changes and when the page unmounts', async () => {
    const qc = new QueryClient();
    const m = await mount(qc, 'bank-sampeng', 2, 60_000);
    await act(async () => { m.saver().change({ table: 600 }); });
    await m.rerender('bank-sampeng', 1);
    expect(putCalls.map(c => [c.path.version, c.heights])).toEqual([[2, { table: 600 }]]);   // flushed at once, for v2
    expect(m.v.host.querySelector('span')!.getAttribute('data-status')).toBe('saved');      // v1 starts clean
    await act(async () => { m.saver().change({ seat: 300 }); });
    await m.v.unmount();
    expect(putCalls.map(c => [c.path.version, c.heights, c.init])).toEqual([[2, { table: 600 }, { keepalive: true, ifRevision: 0 }], [1, { seat: 300 }, { keepalive: true, ifRevision: 0 }]]);
  });

  it('flushes on pagehide with keepalive, and removes its listener on unmount', async () => {
    const qc = new QueryClient();
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const m = await mount(qc, 'hotel-lobby', 1, 60_000);
    await act(async () => { m.saver().change({ table: 600 }); });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    expect(putCalls).toEqual([{ path: { projectId: 'hotel-lobby', version: 1 }, heights: { table: 600 }, init: { keepalive: true, ifRevision: 0 } }]);
    await m.v.unmount();
    const added = add.mock.calls.filter(c => c[0] === 'pagehide').map(c => c[1]);
    const removed = remove.mock.calls.filter(c => c[0] === 'pagehide').map(c => c[1]);
    expect(added.length).toBeGreaterThan(0);
    expect(new Set(removed)).toEqual(new Set(added));   // StrictMode's two mounts, both taken off
    add.mockRestore();
    remove.mockRestore();
  });
});

// ------------------------------------------------------------------------------------------- step BX: the deleted boxes
describe('useHeightsSaver and putHeights: the deleted boxes (step BX)', () => {
  const R = { removed: true } as const;
  const calls: { path: VersionPath; heights: HeightMap; init: SendInit; edits?: PieceEditMap }[] = [];
  const put: PutHeights = async (path, heights, init, pieceEdits) => {
    calls.push({ path, heights, init, ...(pieceEdits ? { edits: pieceEdits } : {}) });
    return { heights, pieceEdits: pieceEdits ?? {}, revision: 3, updatedAt: '2026-11-16T05:00:00Z' };
  };
  beforeEach(() => { calls.length = 0; localStorage.clear(); });
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

  function Probe({ projectId, version, onSaver, onRemoteEdits }: { projectId: string; version: number; onSaver: (s: HeightsSaver) => void; onRemoteEdits?: (e: PieceEditMap) => void }) {
    const saver = useHeightsSaver(projectId, version, { put, debounceMs: 60_000, onRemoteEdits });
    onSaver(saver);
    return <span data-status={saver.state.status} data-edits={saver.state.editsUnsaved ? '' : undefined} />;
  }

  it('a version switch sends the deleted boxes at once, to the version they were deleted in', async () => {
    const qc = new QueryClient();
    let saver!: HeightsSaver;
    const ui = (n: number) => <QueryClientProvider client={qc}><Probe projectId="bank-sampeng" version={n} onSaver={s => { saver = s; }} /></QueryClientProvider>;
    const v = await render(ui(2));
    await act(async () => { saver.changeEdits({ 'L1-seat-001': R }); });
    expect(v.host.querySelector('span')!.hasAttribute('data-edits')).toBe(true);
    await v.rerender(ui(1));
    expect(calls).toEqual([{ path: { projectId: 'bank-sampeng', version: 2 }, heights: {}, init: { keepalive: true, ifRevision: 0 }, edits: { 'L1-seat-001': R } }]);
    expect(v.host.querySelector('span')!.hasAttribute('data-edits')).toBe(false);   // v1 starts clean
    await v.unmount();
  });

  it('the answer goes into the cached heights and the version detail (pieceEdits included); the closure reaches onRemoteEdits', async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    qc.setQueryData<VersionDetail>(getVersionQueryKey({ path }), { overrides: { heights: {}, pieceEdits: {}, revision: 0, updatedAt: null } } as VersionDetail);
    const remoteEdits = vi.fn();
    let saver!: HeightsSaver;
    const closing: PutHeights = async (p, heights, init, pieceEdits) => {
      calls.push({ path: p, heights, init, ...(pieceEdits ? { edits: pieceEdits } : {}) });
      return { heights, pieceEdits: { 'L1-computer-001': R, 'L1-table-005': R }, revision: 1, updatedAt: null };   // the API closed it
    };
    function Closing() {
      const s = useHeightsSaver('bank-sampeng', 2, { put: closing, debounceMs: 10, onRemoteEdits: remoteEdits });
      saver = s;
      return <span data-status={s.state.status} />;
    }
    const v = await render(<QueryClientProvider client={qc}><Closing /></QueryClientProvider>);
    await act(async () => { saver.changeEdits({ 'L1-table-005': R }); });
    await waitFor(() => v.host.querySelector('span')!.getAttribute('data-status') === 'saved' && calls.length === 1);
    expect(calls[0]!.edits).toEqual({ 'L1-table-005': R });
    expect(remoteEdits).toHaveBeenCalledWith({ 'L1-computer-001': R, 'L1-table-005': R });
    const want = { heights: {}, pieceEdits: { 'L1-computer-001': R, 'L1-table-005': R }, revision: 1, updatedAt: null };
    expect(qc.getQueryData(getFurnitureHeightsQueryKey({ path }))).toEqual(want);
    expect(qc.getQueryData<VersionDetail>(getVersionQueryKey({ path }))?.overrides).toEqual(want);
    await v.unmount();
  });

  it('putHeights: the body is {heights}, or {heights, pieceEdits}; a keepalive body over 60 KiB goes without keepalive', async () => {
    const seen: { body: unknown; keepalive: unknown; ifMatch: string | null }[] = [];
    const id = client.interceptors.request.use((req, opts) => { seen.push({ body: null, keepalive: (opts as { keepalive?: unknown }).keepalive, ifMatch: req.headers.get('if-match') }); return req; });
    vi.stubGlobal('fetch', async (req: Request) => {
      seen.at(-1)!.body = JSON.parse(await req.text());
      return new Response(JSON.stringify({ heights: {}, pieceEdits: {}, revision: 1, updatedAt: null }), { headers: { 'content-type': 'application/json' } });
    });
    try {
      const path = { projectId: 'bank-sampeng', version: 2 };
      await putHeights(path, { table: 600 }, { ifRevision: 4, keepalive: true });
      await putHeights(path, { table: 600 }, { ifRevision: 5, keepalive: true }, { 'L1-seat-001': R });
      const many: PieceEditMap = {};
      for (let i = 0; i < 2500; i++) many[`L1-seat-${String(i).padStart(4, '0')}-a-long-test-id`] = R;   // about 115 KB of JSON
      expect(keepaliveFits(heightsBody({}, many))).toBe(false);
      expect(keepaliveFits(heightsBody({ table: 600 }, { 'L1-seat-001': R }))).toBe(true);
      await putHeights(path, {}, { ifRevision: 6, keepalive: true }, many);
      expect(seen.map(x => [x.keepalive, x.ifMatch])).toEqual([[true, '"4"'], [true, '"5"'], [undefined, '"6"']]);
      expect(seen[0]!.body).toEqual({ heights: { table: 600 } });
      expect(seen[1]!.body).toEqual({ heights: { table: 600 }, pieceEdits: { 'L1-seat-001': R } });
      expect(Object.keys((seen[2]!.body as { pieceEdits: PieceEditMap }).pieceEdits)).toHaveLength(2500);
    } finally {
      client.interceptors.request.eject(id);
    }
  });
});

// ------------------------------------------------------------------------------------------- step BE: every furniture edit
describe('useHeightsSaver and putHeights: every furniture edit (step BE)', () => {
  const PLACE = { x: 5.612, y: -4.98, rot: 90, w: 0.62, d: 0.6 };
  const ADDED = { id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7.1, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' as const };
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

  it('putHeights: with the five keys the body is {heights, pieceEdits, kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes}', async () => {
    const seen: unknown[] = [];
    vi.stubGlobal('fetch', async (req: Request) => {
      seen.push(JSON.parse(await req.text()));
      return new Response(JSON.stringify({ heights: {}, pieceEdits: {}, revision: 1, updatedAt: null }), { headers: { 'content-type': 'application/json' } });
    });
    const more = { kindEdits: { seat: { label: 'Stool' } }, addedKinds: [], addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 }, maxScenes: {} };
    await putHeights({ projectId: 'bank-sampeng', version: 2 }, { seat: 300 }, { ifRevision: 1 }, { 'L1-seat-004': { place: PLACE } }, more);
    expect(seen[0]).toEqual({ heights: { seat: 300 }, pieceEdits: { 'L1-seat-004': { place: PLACE } }, ...more });
    expect(heightsBody({}, {}, more)).toEqual({ heights: {}, pieceEdits: {}, ...more });
  });

  it('the hook gives the whole record to the PUT, the answer to the caches, the merged record to onRemoteFurniture; revision() follows the saves', async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    qc.setQueryData<VersionDetail>(getVersionQueryKey({ path }), { overrides: { heights: {}, pieceEdits: {}, revision: 0, updatedAt: null } } as VersionDetail);
    const calls: { pieceEdits?: PieceEditMap; more?: unknown }[] = [];
    const remoteFurniture = vi.fn();
    const put: PutHeights = async (_p, heights, _init, pieceEdits, more) => {
      calls.push({ pieceEdits, more });
      return { heights, pieceEdits: pieceEdits ?? {}, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 }, revision: 4, updatedAt: null };
    };
    let saver!: HeightsSaver;
    function Probe() {
      const s = useHeightsSaver('bank-sampeng', 2, { put, debounceMs: 10, onRemoteFurniture: remoteFurniture });
      saver = s;
      return <span data-status={s.state.status} />;
    }
    const v = await render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>);
    expect(saver.revision()).toBe(0);
    await act(async () => { saver.changeEdits({}, { addedBoxes: [ADDED] }); });
    await waitFor(() => v.host.querySelector('span')!.getAttribute('data-status') === 'saved' && calls.length === 1);
    expect(calls[0]!.more).toEqual({ kindEdits: {}, addedKinds: [], addedBoxes: [ADDED], lastAdded: {}, maxScenes: {} });
    expect(remoteFurniture).toHaveBeenCalledWith({ addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });   // the server's counter
    expect(saver.revision()).toBe(4);
    expect(saver.settled()).toEqual({ heights: {}, pieceEdits: {}, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });
    expect(qc.getQueryData<VersionDetail>(getVersionQueryKey({ path }))?.overrides).toMatchObject({ addedBoxes: [ADDED], revision: 4 });
    await v.unmount();
  });
});

// Step FV (docs/fv/FV-DESIGN.md FV-2.5): the record's modelChoices go with the furniture edits (the card's Model row
// writes them through the viewer's boxeschange): in the PUT while this tab or the saved record has some, {} clearing them.
describe('useHeightsSaver: the model choices (step FV)', () => {
  const M1 = 'm0123456789ab';
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); });

  it('a choice goes with the record and comes back settled; taking it away sends {}; a body without any stays step BE\'s', async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    qc.setQueryData<VersionDetail>(getVersionQueryKey({ path }), { overrides: { heights: {}, pieceEdits: {}, revision: 0, updatedAt: null } } as VersionDetail);
    const calls: unknown[] = [];
    let revision = 0;
    const put: PutHeights = async (_p, heights, _init, pieceEdits, more) => {
      calls.push(more);
      const choices = more?.modelChoices && Object.keys(more.modelChoices).length ? { modelChoices: more.modelChoices } : {};
      return { heights, pieceEdits: pieceEdits ?? {}, ...choices, revision: ++revision, updatedAt: null };
    };
    let saver!: HeightsSaver;
    function Probe() {
      const s = useHeightsSaver('bank-sampeng', 2, { put, debounceMs: 10 });
      saver = s;
      return <span data-status={s.state.status} />;
    }
    const v = await render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>);
    const saved = (n: number) => v.host.querySelector('span')!.getAttribute('data-status') === 'saved' && calls.length === n;
    const BE = { kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
    await act(async () => { saver.changeEdits({}, { modelChoices: { kinds: { seat: M1 } } }); });
    await waitFor(() => saved(1));
    expect(calls[0]).toEqual({ ...BE, modelChoices: { kinds: { seat: M1 } } });
    expect(saver.settled()).toEqual({ heights: {}, pieceEdits: {}, modelChoices: { kinds: { seat: M1 } } });
    expect(qc.getQueryData<VersionDetail>(getVersionQueryKey({ path }))?.overrides).toMatchObject({ modelChoices: { kinds: { seat: M1 } }, revision: 1 });
    await act(async () => { saver.changeEdits({}, { kindEdits: { seat: { label: 'Stool' } } }); });   // the choice taken away
    await waitFor(() => saved(2));
    expect(calls[1]).toEqual({ ...BE, kindEdits: { seat: { label: 'Stool' } }, modelChoices: {} });
    await act(async () => { saver.changeEdits({}, { kindEdits: { seat: { label: 'Chair' } } }); });   // none saved, none here
    await waitFor(() => saved(3));
    expect(calls[2]).toEqual({ ...BE, kindEdits: { seat: { label: 'Chair' } } });
    await v.unmount();
  });
});

// Step FV (docs/fv/FV-DESIGN.md FV-4, FV-5; work order M2b; lib/sceneEdits.ts): the viewer's looks and views go through the
// same core as the furniture edits (changeScene), in the same PUT, outbox entry, 412 merge and adopt, and never disturb them.
describe('createHeightsSaver: looks and views (step FV, M2b)', () => {
  const R = { removed: true } as const;
  const V = (id: string, over: Record<string, unknown> = {}): SavedView =>
    ({ id, name: `View ${id}`, mode: 'orbit', floor: 'L1', floors: 'all', at: [1, 2, 3], yaw: 10, pitch: -5, lens: 35, ...over }) as SavedView;

  interface SCall { heights: HeightMap; init: SendInit; pieceEdits?: PieceEditMap; more?: unknown; scene?: SceneBody; resolve(r?: Partial<HeightOverrides>): void; reject(e: unknown): void }
  /** A put that answers as the API does: the scene it was sent replaces the saved one (`api.saved`), a member left out keeps it. */
  function scenePut(saved: SceneEdits = {}, savedBoxes: PieceEditMap = {}) {
    const api = { saved: { ...saved } as SceneEdits, boxes: { ...savedBoxes }, revision: 0 };
    const calls: SCall[] = [];
    const put = vi.fn((heights: HeightMap, init: SendInit, pieceEdits?: PieceEditMap, more?: unknown, scene?: SceneBody) => new Promise<HeightOverrides>((resolve, reject) => {
      calls.push({
        heights, init, pieceEdits, more, scene,
        resolve: r => {
          if (scene?.looks) { if (Object.keys(scene.looks).length) api.saved.looks = scene.looks; else delete api.saved.looks; }
          if (scene?.views) { if (scene.views.length) api.saved.views = scene.views; else delete api.saved.views; }
          if (pieceEdits) api.boxes = { ...pieceEdits };
          resolve({ heights, pieceEdits: api.boxes, ...api.saved, revision: ++api.revision, updatedAt: '2026-12-11T05:00:00Z', ...r } as HeightOverrides);
        },
        reject,
      });
    }));
    return { put: put as unknown as PutHeights & typeof put, calls, api };
  }
  const args = (put: { mock: { calls: unknown[][] } }, i: number) => put.mock.calls[i]!;
  const LOOKS = { walls: '#aabbcc' };

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a scene change is saved after the debounce: {heights: {}} and the scene members, no pieceEdits, no furniture member', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene });
    s.changeScene({ looks: LOOKS, views: [V('v1')] });
    expect(s.state).toEqual({ status: 'saving', reason: null });          // the furniture edits are not unsaved
    vi.advanceTimersByTime(599);
    expect(put).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(args(put, 0)).toEqual([{}, { ifRevision: 0 }, undefined, undefined, { looks: LOOKS, views: [V('v1')] }]);
    calls[0]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(onRemoteScene).not.toHaveBeenCalled();                          // the answer means what the tab shows
    expect(s.settledScene()).toEqual({ looks: LOOKS, views: [V('v1')] });
    expect(s.base.revision).toBe(1);
  });

  // FVR R3-2: a version without furniture answers 404 no_furniture to a PUT with nothing to save; the saver never sends one.
  it('FVR R3-2: a scene change undone within the debounce sends nothing: no PUT, the outbox entry removed, saved', async () => {
    const { put } = scenePut();
    const onUnsent = vi.fn();
    const onState = vi.fn();
    const s = createHeightsSaver({ put, onUnsent, onState });
    s.changeScene({ looks: LOOKS });
    expect(onUnsent).toHaveBeenLastCalledWith(expect.objectContaining({ scene: { looks: LOOKS } }));   // kept while typed
    s.changeScene({});                                                     // back to what is saved
    expect(s.state).toEqual({ status: 'saving', reason: null });
    vi.advanceTimersByTime(600);
    await flush();
    expect(put).not.toHaveBeenCalled();
    expect(onUnsent).toHaveBeenLastCalledWith(null);                       // nothing left to send
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(s.settledScene()).toEqual({});
    expect(s.settled()).not.toBeNull();
    expect(s.base.revision).toBe(0);
  });

  it('FVR R3-2: a scene put back to the saved one (the saved holds some) sends nothing either; flush and retry send nothing; a real change still goes', async () => {
    const { put, calls } = scenePut({ looks: LOOKS });
    const s = createHeightsSaver({ put, base: { revision: 3, heights: {} }, baseScene: { looks: LOOKS } });
    s.changeScene({ looks: { walls: '#000000' } });
    s.changeScene({ looks: LOOKS });
    s.flush();
    s.retry();
    vi.advanceTimersByTime(600);
    expect(put).not.toHaveBeenCalled();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    s.changeScene({ looks: { walls: '#111111' } });
    vi.advanceTimersByTime(600);
    expect(put).toHaveBeenCalledTimes(1);
    expect(calls[0]!.scene).toEqual({ looks: { walls: '#111111' } });
  });

  it('FVR R3-2: with the furniture heights changed as well, the heights still go (only a send with nothing in it is skipped)', async () => {
    const { put } = scenePut();
    const s = createHeightsSaver({ put, base: { revision: 0, heights: { seat: 300 } } });
    s.changeScene({ looks: LOOKS });
    s.changeScene({});
    s.change({ seat: 320 });
    vi.advanceTimersByTime(600);
    expect(args(put, 0)).toEqual([{ seat: 320 }, { ifRevision: 0 }, undefined, undefined, {}]);
  });

  it('a body without scene edits stays what it was: heights alone, BX\'s pieceEdits, the five keys', async () => {
    const { put, calls } = scenePut();
    const s = createHeightsSaver({ put });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    expect(args(put, 0)).toEqual([{ table: 600 }, { ifRevision: 0 }]);
    expect(args(put, 0)).toHaveLength(2);
    calls[0]!.resolve();
    await flush();
    s.changeEdits({ 'L1-seat-001': R });
    vi.advanceTimersByTime(600);
    expect(args(put, 1)).toEqual([{ table: 600 }, { ifRevision: 1 }, { 'L1-seat-001': R }]);
    expect(args(put, 1)).toHaveLength(3);
    calls[1]!.resolve();
    await flush();
    s.changeEdits({}, { kindEdits: { seat: { label: 'Stool' } } });
    vi.advanceTimersByTime(600);
    expect(args(put, 2)).toHaveLength(4);
    expect(args(put, 2)[3]).toEqual({ kindEdits: { seat: { label: 'Stool' } }, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} });
  });

  it('a scene change with the saved record holding some: {} and [] clear; a scene change leaves heights and saved furniture edits as they are, and the other way round', async () => {
    const { put, calls } = scenePut({ looks: LOOKS, views: [V('v1')] }, { 'L1-seat-001': R });
    const s = createHeightsSaver({
      put, base: { revision: 2, heights: { seat: 300 }, pieceEdits: { 'L1-seat-001': R } }, baseScene: { looks: LOOKS, views: [V('v1')] },
    });
    s.changeScene({ views: [V('v1')] });                                   // the looks taken away, the views as they were
    vi.advanceTimersByTime(600);
    expect(args(put, 0)).toEqual([{ seat: 300 }, { ifRevision: 2 }, undefined, undefined, { looks: {}, views: [V('v1')] }]);
    calls[0]!.resolve();
    await flush();
    expect(s.settled()).toEqual({ heights: { seat: 300 }, pieceEdits: { 'L1-seat-001': R } });   // the same heights and deleted boxes
    expect(s.settledScene()).toEqual({ views: [V('v1')] });
    s.changeScene({});                                                     // every view taken away: [] clears
    vi.advanceTimersByTime(600);
    expect(args(put, 1)[4]).toEqual({ views: [] });
    calls[1]!.resolve();
    await flush();
    s.changeEdits({ 'L1-seat-001': R, 'L1-seat-002': R });                // a furniture edit: no scene member
    vi.advanceTimersByTime(600);
    expect(args(put, 2)).toHaveLength(3);
    expect(args(put, 2)[2]).toEqual({ 'L1-seat-001': R, 'L1-seat-002': R });
  });

  it('a scene change and a furniture edit in the same debounce go in one PUT, the scene last', async () => {
    const { put } = scenePut();
    const s = createHeightsSaver({ put });
    s.changeEdits({ 'L1-seat-001': R });
    s.changeScene({ looks: LOOKS });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    expect(put).toHaveBeenCalledTimes(1);
    expect(args(put, 0)).toEqual([{ table: 600 }, { ifRevision: 0 }, { 'L1-seat-001': R }, undefined, { looks: LOOKS }]);
    expect(s.state).toEqual({ status: 'saving', reason: null, editsUnsaved: true });
  });

  it('a 412 merges the scene edits: looks per group, views per id; the merged record is sent and shown', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({
      put, onRemoteScene, base: { revision: 2, heights: {} }, baseScene: { looks: { walls: '#111111', glass: '#222222' }, views: [V('v1')] },
    });
    s.changeScene({ looks: { walls: '#aaaaaa', glass: '#222222' }, views: [V('v1'), V('v2')] });
    vi.advanceTimersByTime(600);
    expect(args(put, 0)[4]).toEqual({ looks: { walls: '#aaaaaa', glass: '#222222' }, views: [V('v1'), V('v2')] });
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', {
      revision: 3, heights: {}, updatedAt: null, looks: { walls: '#333333', glass: '#444444' }, views: [V('v1', { name: 'Renamed there' }), V('v3')],
    }));
    await flush();
    const merged = { looks: { walls: '#aaaaaa', glass: '#444444' }, views: [V('v1', { name: 'Renamed there' }), V('v2'), V('v3')] };
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.init.ifRevision).toBe(3);
    expect(calls[1]!.scene).toEqual(merged);
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
    expect(onRemoteScene).toHaveBeenCalledWith(merged);
    calls[1]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(onRemoteScene).toHaveBeenCalledTimes(1);                         // saved as shown
  });

  it('a 412 while the scene is not dirty takes theirs and shows it; a heights-only save then sends no scene member', async () => {
    const { put, calls, api } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene, base: { revision: 1, heights: {} } });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision: 2, heights: {}, updatedAt: null, looks: LOOKS, views: [V('v1')] }));
    api.saved = { looks: LOOKS, views: [V('v1')] };                          // what the API has: a body without scene members keeps it
    await flush();
    expect(onRemoteScene).toHaveBeenCalledWith({ looks: LOOKS, views: [V('v1')] });
    expect(args(put, 1)).toEqual([{ table: 600 }, { ifRevision: 2 }]);
    calls[1]!.resolve();
    await flush();
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
    // a 412 without looks or views in its details: nothing saved there, nothing to show
    const t = createHeightsSaver({ put, onRemoteScene, base: { revision: 1, heights: {} } });
    t.change({ seat: 300 });
    vi.advanceTimersByTime(600);
    calls[2]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision: 2, heights: {}, updatedAt: null }));
    await flush();
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
  });

  it('what the answer says reaches onRemoteScene when it differs from what the tab shows (canonical comparison)', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene });
    s.changeScene({ looks: LOOKS });
    vi.advanceTimersByTime(600);
    calls[0]!.resolve({ views: [V('v9')] });                               // the server kept views saved elsewhere
    await flush();
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
    expect(onRemoteScene).toHaveBeenCalledWith({ looks: LOOKS, views: [V('v9')] });
    s.changeScene({ looks: LOOKS, views: [V('v9', { yaw: 10.0000001 }), V('v10')] });
    vi.advanceTimersByTime(600);
    calls[1]!.resolve({ views: [V('v9'), V('v10')] });                      // the answer's yaw is 1e-7 off: the same
    await flush();
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
  });

  it('a scene change made while a save is out waits for its own debounce and is not shown over by the first answer', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene });
    s.changeScene({ looks: { walls: '#111111' } });
    vi.advanceTimersByTime(600);
    s.changeScene({ looks: { walls: '#222222' } });                         // while the first is in flight
    calls[0]!.resolve();
    await flush();
    expect(onRemoteScene).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(1);
    expect(s.settledScene()).toBeNull();                                    // still unsaved
    vi.advanceTimersByTime(600);
    expect(args(put, 1)).toEqual([{}, { ifRevision: 1 }, undefined, undefined, { looks: { walls: '#222222' } }]);
    calls[1]!.resolve();
    await flush();
    expect(s.settledScene()).toEqual({ looks: { walls: '#222222' } });
    expect(onRemoteScene).not.toHaveBeenCalled();
  });

  it('adopt: looks and views saved elsewhere are shown while nothing is unsaved; ignored while this tab has scene edits unsaved', async () => {
    const { put } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene, base: { revision: 1, heights: {} } });
    s.adopt({ revision: 2, heights: {}, looks: LOOKS });
    expect(onRemoteScene).toHaveBeenCalledWith({ looks: LOOKS });
    s.adopt({ revision: 2, heights: {}, looks: { walls: '#ffffff' } });      // not newer
    s.adopt({ revision: 3, heights: {}, looks: LOOKS });                     // newer, the same scene
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
    s.adopt({ revision: 4, heights: {} });                                   // taken away elsewhere
    expect(onRemoteScene).toHaveBeenLastCalledWith({});
    s.changeScene({ views: [V('v1')] });
    s.adopt({ revision: 5, heights: {}, looks: { glass: '#ffffff' } });
    expect(onRemoteScene).toHaveBeenCalledTimes(2);
    expect(s.base.revision).toBe(4);
  });

  it("a scene change that repeats what the tab holds is not saved; a light fitting's edit is (M6b: lightKindEdits was not this saver's member, so it was ignored)", async () => {
    const { put } = scenePut();
    const s = createHeightsSaver({ put, baseScene: { looks: LOOKS } });
    s.changeScene({ looks: LOOKS });                                        // the same as the tab holds: nothing to save
    vi.advanceTimersByTime(1000);
    expect(put).not.toHaveBeenCalled();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    s.changeScene({ looks: { walls: '#AABBCC' } });                         // not a colour of the form: read as none... and so a change
    expect(s.state.status).toBe('saving');
    vi.advanceTimersByTime(600);
    expect(args(put, 0)[4]).toEqual({ looks: {} });
    const other = scenePut();
    const t = createHeightsSaver({ put: other.put });
    t.changeScene({ lightKindEdits: { downlight: { label: 'Spot' } } });    // M6b: saved now
    expect(t.state.status).toBe('saving');
    vi.advanceTimersByTime(600);
    expect(args(other.put, 0)[4]).toEqual({ lightKindEdits: { downlight: { label: 'Spot' } } });
  });

  it('the outbox entry keeps the scene edits while unsaved (and the saved ones they were typed over), and goes once the API has them', async () => {
    const { put, calls } = scenePut();
    const kept: (SaverEntry | null)[] = [];
    const s = createHeightsSaver({ put, onUnsent: e => kept.push(e), base: { revision: 2, heights: {} }, baseScene: { looks: { glass: '#222222' } } });
    s.changeScene({ looks: { glass: '#222222', walls: '#111111' }, views: [V('v1')] });
    const entry = kept.at(-1)!;
    expect(entry).toMatchObject({
      heights: {}, scene: { looks: { glass: '#222222', walls: '#111111' }, views: [V('v1')] }, baseScene: { looks: { glass: '#222222' } },
      base: { revision: 2, heights: {} },
    });
    expect(entry).not.toHaveProperty('pieceEdits');                           // the furniture edits are not unsaved
    // what the page's reload reads back, and a saver started from it sends it at once
    const stored = sceneOfEntryText(JSON.stringify(entry));
    expect(stored).toEqual({ scene: entry.scene, baseScene: entry.baseScene });
    const t = createHeightsSaver({ put, unsent: { ...entry, ...stored } });
    expect(put).toHaveBeenCalledTimes(1);
    expect(calls[0]!.init.ifRevision).toBe(2);
    expect(calls[0]!.scene).toEqual({ looks: { glass: '#222222', walls: '#111111' }, views: [V('v1')] });
    expect(t.state.status).toBe('saving');
    vi.advanceTimersByTime(600);
    s.flush();
    calls[1]!.resolve();
    await flush();
    expect(kept.at(-1)).toBeNull();
  });

  it('the stored scene: {} when everything was taken away; nothing for an entry of before; odd text gives {}', () => {
    expect(sceneOfEntryText(JSON.stringify({ heights: {}, scene: {}, base: { revision: 1, heights: {} } }))).toEqual({ scene: {} });
    expect(sceneOfEntryText(JSON.stringify({ heights: {}, base: { revision: 1, heights: {} } }))).toEqual({});
    expect(sceneOfEntryText(JSON.stringify({ scene: { looks: { walls: 'red' }, views: [{}] }, baseScene: { views: 'x' } }))).toEqual({ scene: {} });
    expect([sceneOfEntryText(null), sceneOfEntryText('not json'), sceneOfEntryText('[]'), sceneOfEntryText('3')]).toEqual([{}, {}, {}, {}]);
  });

  it('a failed scene save says why, never throws, goes again by itself and on Retry with the same scene; a put that throws counts too', async () => {
    const { put, calls } = scenePut();
    const s = createHeightsSaver({ put, retryDelaysMs: [2_000] });
    s.changeScene({ looks: LOOKS });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(503, 'unavailable', 'the store is busy'));
    await flush();
    expect(s.state).toEqual({ status: 'error', reason: 'the store is busy' });
    expect(s.settledScene()).toBeNull();
    vi.advanceTimersByTime(2_000);
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.scene).toEqual({ looks: LOOKS });
    calls[1]!.reject(new ApiError(503, 'unavailable', 'the store is busy'));
    await flush();
    s.retry();
    expect(calls[2]!.scene).toEqual({ looks: LOOKS });
    calls[2]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    const bad = createHeightsSaver({ put: vi.fn(() => { throw new Error('bad options'); }) });
    bad.changeScene({ looks: LOOKS });
    vi.advanceTimersByTime(600);
    await flush();
    expect(bad.state).toEqual({ status: 'error', reason: 'bad options' });
  });
});

describe('useHeightsSaver and putHeights: looks and views (step FV, M2b)', () => {
  const V = (id: string, over: Record<string, unknown> = {}): SavedView =>
    ({ id, name: `View ${id}`, mode: 'orbit', floor: 'L1', floors: 'all', at: [1, 2, 3], yaw: 10, pitch: -5, lens: 35, ...over }) as SavedView;
  const LOOKS = { walls: '#aabbcc' };
  const path = { projectId: 'bank-sampeng', version: 2 };
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

  it('heightsBody and putHeights: the scene members go beside the others, only when given', async () => {
    expect(heightsBody({ a: 1 })).toEqual({ heights: { a: 1 } });
    expect(heightsBody({ a: 1 }, undefined, undefined, { looks: LOOKS })).toEqual({ heights: { a: 1 }, looks: LOOKS });
    expect(heightsBody({}, {}, undefined, { views: [] })).toEqual({ heights: {}, pieceEdits: {}, views: [] });
    const more = { kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
    expect(heightsBody({}, {}, more, { looks: {}, views: [V('v1')] })).toEqual({ heights: {}, pieceEdits: {}, ...more, looks: {}, views: [V('v1')] });
    const seen: unknown[] = [];
    vi.stubGlobal('fetch', async (req: Request) => {
      seen.push(JSON.parse(await req.text()));
      return new Response(JSON.stringify({ heights: {}, pieceEdits: {}, revision: 1, updatedAt: null }), { headers: { 'content-type': 'application/json' } });
    });
    await putHeights(path, {}, { ifRevision: 1 }, undefined, undefined, { looks: LOOKS, views: [V('v1')] });
    await putHeights(path, { table: 600 }, { ifRevision: 2 });
    expect(seen[0]).toEqual({ heights: {}, looks: LOOKS, views: [V('v1')] });          // exactly this: no pieceEdits, no furniture member
    expect(Object.keys(seen[0] as object).sort()).toEqual(['heights', 'looks', 'views']);
    expect(seen[1]).toEqual({ heights: { table: 600 } });
  });

  it('the hook: changeScene is saved, the answer goes into the caches, a different answer reaches onRemoteScene', async () => {
    const qc = new QueryClient();
    qc.setQueryData<VersionDetail>(getVersionQueryKey({ path }), { overrides: { heights: {}, revision: 0, updatedAt: null } } as VersionDetail);
    const calls: { scene?: SceneBody; pieceEdits?: PieceEditMap }[] = [];
    const put: PutHeights = async (_p, heights, _init, pieceEdits, _more, scene) => {
      calls.push({ scene, pieceEdits });
      return { heights, looks: LOOKS, views: [V('v9')], revision: 5, updatedAt: null };
    };
    const onRemoteScene = vi.fn();
    let saver!: HeightsSaver;
    function Probe() {
      const s = useHeightsSaver('bank-sampeng', 2, { put, debounceMs: 10, onRemoteScene });
      saver = s;
      return <span data-status={s.state.status} />;
    }
    const v = await render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>);
    expect(saver.settledScene()).toEqual({});
    await act(async () => { saver.changeScene({ looks: LOOKS }); });
    await waitFor(() => v.host.querySelector('span')!.getAttribute('data-status') === 'saved' && calls.length === 1);
    expect(calls[0]).toEqual({ scene: { looks: LOOKS }, pieceEdits: undefined });
    expect(onRemoteScene).toHaveBeenCalledWith({ looks: LOOKS, views: [V('v9')] });
    expect(saver.settledScene()).toEqual({ looks: LOOKS, views: [V('v9')] });
    expect(qc.getQueryData<VersionDetail>(getVersionQueryKey({ path }))?.overrides).toMatchObject({ looks: LOOKS, views: [V('v9')], revision: 5 });
    await v.unmount();
  });

  it('the hook: an unsaved scene survives a reload (the stored entry), is read back for the viewer and sent at once by the next saver', async () => {
    const qc = new QueryClient();
    let fail = true;
    const calls: { scene?: SceneBody; ifRevision?: number }[] = [];
    const put: PutHeights = async (_p, heights, init, _pe, _more, scene) => {
      calls.push({ scene, ifRevision: init.ifRevision });
      if (fail) throw new ApiError(503, 'unavailable', 'the store is busy');
      return { heights, ...(scene?.looks && Object.keys(scene.looks).length ? { looks: scene.looks } : {}), revision: 6, updatedAt: null };
    };
    let saver!: HeightsSaver;
    const noRetry = [60_000];                                                // a stable array: the hook restarts its saver on a new one
    const Probe = ({ base }: { base?: HeightOverrides }) => {
      saver = useHeightsSaver('bank-sampeng', 2, { put, debounceMs: 10, retryDelaysMs: noRetry, ...(base ? { base } : {}) });
      return <span data-status={saver.state.status} />;
    };
    const v = await render(<QueryClientProvider client={qc}><Probe base={{ heights: {}, revision: 5, updatedAt: null, views: [V('v1')] }} /></QueryClientProvider>);
    await act(async () => { saver.changeScene({ looks: LOOKS, views: [V('v1')] }); });
    await waitFor(() => v.host.querySelector('span')!.getAttribute('data-status') === 'error');
    expect(calls[0]).toEqual({ scene: { looks: LOOKS, views: [V('v1')] }, ifRevision: 5 });
    const stored = JSON.parse(localStorage.getItem(`walkthrough-unsaved-heights:${path.projectId}:${path.version}`)!) as Record<string, unknown>;
    expect(stored.scene).toEqual({ looks: LOOKS, views: [V('v1')] });
    expect(stored.baseScene).toEqual({ views: [V('v1')] });
    expect(stored).not.toHaveProperty('pieceEdits');
    expect(readUnsentScene(path)).toEqual({ looks: LOOKS, views: [V('v1')] });
    await v.unmount();
    // the next visit: a saver started from the entry sends it at once, with the saved scene it was typed over
    fail = false;
    const w = await render(<QueryClientProvider client={qc}><Probe base={{ heights: {}, revision: 5, updatedAt: null, views: [V('v1')] }} /></QueryClientProvider>);
    await waitFor(() => calls.length >= 2 && w.host.querySelector('span')!.getAttribute('data-status') === 'saved');
    expect(calls.at(-1)).toEqual({ scene: { looks: LOOKS, views: [V('v1')] }, ifRevision: 5 });
    expect(localStorage.getItem(`walkthrough-unsaved-heights:${path.projectId}:${path.version}`)).toBeNull();
    expect(readUnsentScene(path)).toBeUndefined();
    await w.unmount();
  });
});

// Step FV (work order M3c; lib/sceneEdits.ts): the viewer's finishes and light are two more scene members, saved by the same core.
// The body rule: an object when the tab has the member; an explicit `null` when the tab has none and the saved record has one;
// else the key left out (so a body of before stays byte for byte what it was).
describe('createHeightsSaver and the hook: finishes and light (step FV, M3c)', () => {
  const FIN = (over: Partial<Finishes> = {}): Finishes => ({ on: true, ...over });
  const ROOM = (x: number, finish: Partial<RoomFinish> = { wallFinish: 'oak' }): RoomFinish => ({ floor: 'L1', at: [x, 2], ...finish });
  const FACE = (x: number, finish = 'brick'): FaceFinish => ({ floor: 'L1', at: [x, 2], n: [0, 1], finish });
  const LIGHT: LightSetting = { mode: 'day', north: 30, hour: 9.25, shadows: true };
  const NIGHT: LightSetting = { mode: 'night', north: 0, hour: 12 };

  interface SCall { heights: HeightMap; init: SendInit; pieceEdits?: PieceEditMap; more?: unknown; scene?: SceneBody; resolve(r?: Partial<HeightOverrides>): void; reject(e: unknown): void }
  /** A put that answers as the API does: a member left out keeps the saved one, an object replaces it, an explicit null removes it. */
  function scenePut(saved: SceneEdits = {}) {
    const api = { saved: { ...saved } as SceneEdits, revision: 0 };
    const calls: SCall[] = [];
    const put = vi.fn((heights: HeightMap, init: SendInit, pieceEdits?: PieceEditMap, more?: unknown, scene?: SceneBody) => new Promise<HeightOverrides>((resolve, reject) => {
      calls.push({
        heights, init, pieceEdits, more, scene,
        resolve: r => {
          if (scene) {
            for (const k of ['finishes', 'light'] as const) {
              if (scene[k] === null) delete api.saved[k];
              else if (scene[k]) (api.saved as Record<string, unknown>)[k] = scene[k];
            }
          }
          resolve({ heights, ...api.saved, revision: ++api.revision, updatedAt: '2026-12-14T05:00:00Z', ...r } as HeightOverrides);
        },
        reject,
      });
    }));
    return { put: put as unknown as PutHeights & typeof put, calls, api };
  }
  const args = (put: { mock: { calls: unknown[][] } }, i: number) => put.mock.calls[i]!;

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('the body: an object when the tab has the member, one key at a time, nothing else sent with it', async () => {
    const { put, calls } = scenePut();
    const s = createHeightsSaver({ put });
    s.changeScene({ finishes: FIN({ rooms: [ROOM(1)] }) });
    vi.advanceTimersByTime(600);
    expect(args(put, 0)).toEqual([{}, { ifRevision: 0 }, undefined, undefined, { finishes: FIN({ rooms: [ROOM(1)] }) }]);
    expect(Object.keys(calls[0]!.scene!)).toEqual(['finishes']);               // looks, views and light left out
    calls[0]!.resolve();
    await flush();
    s.changeScene({ finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT });
    vi.advanceTimersByTime(600);
    expect(args(put, 1)[4]).toEqual({ finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT });
    expect(s.state.status).toBe('saving');
    calls[1]!.resolve();
    await flush();
    expect(s.settledScene()).toEqual({ finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT });
  });

  it('the body: an explicit null for a member the tab has taken away while the saved record has it; a member neither has is left out', async () => {
    const { put, calls } = scenePut({ finishes: FIN(), light: LIGHT, looks: { walls: '#aabbcc' } });
    const s = createHeightsSaver({
      put, base: { revision: 3, heights: {} }, baseScene: { finishes: FIN(), light: LIGHT, looks: { walls: '#aabbcc' } },
    });
    s.changeScene({ looks: { walls: '#aabbcc' }, light: LIGHT });              // the finishes taken away
    vi.advanceTimersByTime(600);
    expect(args(put, 0)[4]).toEqual({ looks: { walls: '#aabbcc' }, views: undefined, finishes: null, light: LIGHT });
    expect(JSON.parse(JSON.stringify(args(put, 0)[4]))).toEqual({ looks: { walls: '#aabbcc' }, finishes: null, light: LIGHT });
    calls[0]!.resolve();
    await flush();
    expect(s.settledScene()).toEqual({ looks: { walls: '#aabbcc' }, light: LIGHT });
    s.changeScene({ looks: { walls: '#aabbcc' } });                            // the light taken away too
    vi.advanceTimersByTime(600);
    const sent = JSON.parse(JSON.stringify(args(put, 1)[4])) as Record<string, unknown>;
    expect(sent).toEqual({ looks: { walls: '#aabbcc' }, light: null });         // finishes: the saved record has none now: left out
    expect('finishes' in sent).toBe(false);
    calls[1]!.resolve();
    await flush();
    // nothing in the tab, nothing saved: no member of either kind in the body (a body of before)
    const t = createHeightsSaver({ put });
    t.changeScene({ views: [] });
    t.changeScene({});
    vi.advanceTimersByTime(1000);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('a 412 merges finishes and light: room keys, face keys, the switch, the light as a whole; the merged record is sent and shown', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const base: SceneEdits = { finishes: FIN({ rooms: [ROOM(1, { wallFinish: 'oak' }), ROOM(2, { wallFinish: 'oak' })], faces: [FACE(1)] }), light: LIGHT };
    const s = createHeightsSaver({ put, onRemoteScene, base: { revision: 2, heights: {} }, baseScene: base });
    // this tab: room 1 changed, a feature wall added, the light turned to night
    s.changeScene({
      finishes: FIN({ rooms: [ROOM(1, { wallFinish: 'plaster' }), ROOM(2, { wallFinish: 'oak' })], faces: [FACE(1), FACE(5, 'glass')] }),
      light: NIGHT,
    });
    vi.advanceTimersByTime(600);
    // elsewhere: room 2 changed, a room 3 added, the face 1 changed
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', {
      revision: 3, heights: {}, updatedAt: null,
      finishes: FIN({ rooms: [ROOM(1, { wallFinish: 'oak' }), ROOM(2, { wallFinish: 'marble' }), ROOM(3, { wallFinish: 'oak' })], faces: [FACE(1, 'steel')] }),
      light: LIGHT,
    }));
    await flush();
    const merged = {
      finishes: FIN({
        rooms: [ROOM(1, { wallFinish: 'plaster' }), ROOM(2, { wallFinish: 'marble' }), ROOM(3, { wallFinish: 'oak' })],
        faces: [FACE(1, 'steel'), FACE(5, 'glass')],
      }),
      light: NIGHT,
    };
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.init.ifRevision).toBe(3);
    expect(calls[1]!.scene).toEqual(merged);
    expect(onRemoteScene).toHaveBeenCalledWith(merged);
    calls[1]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
  });

  it('a 412 with the light changed only elsewhere takes theirs whole; a 412 while finishes and light are not dirty takes theirs and shows it', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene, base: { revision: 1, heights: {} }, baseScene: { light: LIGHT } });
    s.changeScene({ light: LIGHT, finishes: FIN({ rooms: [ROOM(1)] }) });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision: 2, heights: {}, updatedAt: null, light: NIGHT }));
    await flush();
    expect(calls[1]!.scene).toEqual({ finishes: FIN({ rooms: [ROOM(1)] }), light: NIGHT });
    calls[1]!.resolve();
    await flush();
    // heights only: the 412 brings finishes saved elsewhere to the viewer
    const t = createHeightsSaver({ put, onRemoteScene, base: { revision: 1, heights: {} } });
    t.change({ table: 600 });
    vi.advanceTimersByTime(600);
    calls[2]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision: 2, heights: {}, updatedAt: null, finishes: FIN({ rooms: [ROOM(4)] }) }));
    await flush();
    expect(onRemoteScene).toHaveBeenLastCalledWith({ finishes: FIN({ rooms: [ROOM(4)] }) });
    expect(args(put, 3)).toEqual([{ table: 600 }, { ifRevision: 2 }]);            // no scene member in a heights-only save
  });

  it('a removal made here is kept through a 412 where the saved record still has the member', async () => {
    const { put, calls } = scenePut();
    const s = createHeightsSaver({
      put, base: { revision: 2, heights: {} }, baseScene: { finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT },
    });
    s.changeScene({ light: LIGHT });                                           // finishes taken away here
    vi.advanceTimersByTime(600);
    expect(JSON.parse(JSON.stringify(args(put, 0)[4]))).toEqual({ light: LIGHT, finishes: null });
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', {
      revision: 3, heights: {}, updatedAt: null, finishes: FIN({ rooms: [ROOM(1), ROOM(2)] }), light: LIGHT,
    }));
    await flush();
    expect(JSON.parse(JSON.stringify(calls[1]!.scene))).toEqual({ light: LIGHT, finishes: null });   // still taken away; theirs' room 2 is lost with it
  });

  it('the outbox entry keeps finishes and light, and a removal, while unsaved; a saver started from it sends them at once', async () => {
    const { put, calls } = scenePut();
    const kept: (SaverEntry | null)[] = [];
    const s = createHeightsSaver({
      put, onUnsent: e => kept.push(e), base: { revision: 2, heights: {} }, baseScene: { finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT },
    });
    s.changeScene({ light: NIGHT });                               // the finishes taken away, the light changed
    const entry = kept.at(-1)!;
    expect(entry).toMatchObject({
      scene: { light: NIGHT }, baseScene: { finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT }, base: { revision: 2, heights: {} },
    });
    const stored = sceneOfEntryText(JSON.stringify(entry));
    expect(stored).toEqual({ scene: { light: NIGHT }, baseScene: { finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT } });
    const t = createHeightsSaver({ put, unsent: { ...entry, ...stored } });
    expect(put).toHaveBeenCalledTimes(1);
    expect(JSON.parse(JSON.stringify(calls[0]!.scene))).toEqual({ light: NIGHT, finishes: null });   // the removal survived the reload
    expect(t.state.status).toBe('saving');
    s.flush();
    calls[1]!.resolve();
    await flush();
    expect(kept.at(-1)).toBeNull();
  });

  it('the stored scene: finishes and light that do not read are dropped, the rest kept', () => {
    const text = JSON.stringify({
      scene: { finishes: { on: true, rooms: [{ floor: 'L1', at: [1, 2], wallFinish: 'oak' }, { floor: 3 }] }, light: { mode: 'weird' } },
      baseScene: { light: NIGHT },
    });
    expect(sceneOfEntryText(text)).toEqual({
      scene: { finishes: { on: true, rooms: [{ floor: 'L1', at: [1, 2], wallFinish: 'oak' }] } },
      baseScene: { light: NIGHT },
    });
  });

  it('a failed save with finishes keeps them for Retry; the answer with a different light reaches onRemoteScene', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene, retryDelaysMs: [2_000] });
    s.changeScene({ finishes: FIN() });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(503, 'unavailable', 'the store is busy'));
    await flush();
    expect(s.state).toEqual({ status: 'error', reason: 'the store is busy' });
    s.retry();
    expect(calls[1]!.scene).toEqual({ finishes: FIN() });
    calls[1]!.resolve({ light: LIGHT });                                       // the server kept a light saved elsewhere
    await flush();
    expect(onRemoteScene).toHaveBeenCalledWith({ finishes: FIN(), light: LIGHT });
  });

  it('adopt: finishes and light saved elsewhere are shown while nothing is unsaved', () => {
    const { put } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene, base: { revision: 1, heights: {} } });
    s.adopt({ revision: 2, heights: {}, finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT });
    expect(onRemoteScene).toHaveBeenCalledWith({ finishes: FIN({ rooms: [ROOM(1)] }), light: LIGHT });
    s.adopt({ revision: 3, heights: {} });                                      // taken away elsewhere
    expect(onRemoteScene).toHaveBeenLastCalledWith({});
  });
});

describe('putHeights and the hook: finishes and light on the wire (step FV, M3c)', () => {
  const path = { projectId: 'bank-sampeng', version: 2 };
  const LIGHT: LightSetting = { mode: 'night', north: 0, hour: 12 };
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

  it('heightsBody: finishes and light beside the others when given; an explicit null stays a null', async () => {
    expect(heightsBody({ a: 1 }, undefined, undefined, { finishes: { on: true } })).toEqual({ heights: { a: 1 }, finishes: { on: true } });
    expect(heightsBody({}, undefined, undefined, { finishes: null, light: null })).toEqual({ heights: {}, finishes: null, light: null });
    expect(heightsBody({}, undefined, undefined, { light: LIGHT })).toEqual({ heights: {}, light: LIGHT });
    const seen: unknown[] = [];
    vi.stubGlobal('fetch', async (req: Request) => {
      seen.push(JSON.parse(await req.text()));
      return new Response(JSON.stringify({ heights: {}, revision: 1, updatedAt: null }), { headers: { 'content-type': 'application/json' } });
    });
    await putHeights(path, {}, { ifRevision: 1 }, undefined, undefined, { finishes: null, light: LIGHT });
    expect(seen[0]).toEqual({ heights: {}, finishes: null, light: LIGHT });
    expect(Object.keys(seen[0] as object).sort()).toEqual(['finishes', 'heights', 'light']);
  });

  it('the hook: unsent finishes and a removal survive a reload and are read back for the viewer', async () => {
    const qc = new QueryClient();
    const calls: { scene?: SceneBody; ifRevision?: number }[] = [];
    const put: PutHeights = async (_p, _heights, init, _pe, _more, scene) => {
      calls.push({ scene, ifRevision: init.ifRevision });
      throw new ApiError(503, 'unavailable', 'the store is busy');
    };
    let saver!: HeightsSaver;
    const noRetry = [60_000];
    const Probe = ({ base }: { base?: HeightOverrides }) => {
      saver = useHeightsSaver('bank-sampeng', 2, { put, debounceMs: 10, retryDelaysMs: noRetry, ...(base ? { base } : {}) });
      return <span data-status={saver.state.status} />;
    };
    const saved: HeightOverrides = { heights: {}, revision: 5, updatedAt: null, finishes: { on: true, rooms: [{ floor: 'L1', at: [1, 2], wallFinish: 'oak' }] } };
    const v = await render(<QueryClientProvider client={qc}><Probe base={saved} /></QueryClientProvider>);
    await act(async () => { saver.changeScene({ light: LIGHT }); });                  // the finishes taken away here, a light set
    await waitFor(() => v.host.querySelector('span')!.getAttribute('data-status') === 'error');
    expect(JSON.parse(JSON.stringify(calls[0]!.scene))).toEqual({ light: LIGHT, finishes: null });
    const stored = JSON.parse(localStorage.getItem(`walkthrough-unsaved-heights:${path.projectId}:${path.version}`)!) as Record<string, unknown>;
    expect(stored.scene).toEqual({ light: LIGHT });
    expect(stored.baseScene).toEqual({ finishes: saved.finishes });
    expect(readUnsentScene(path)).toEqual({ light: LIGHT });
    await v.unmount();
  });
});

// Step FV (work order M6b; FV-3.7, docs/contract-issues/FV5.md part 2 decision 5): the fittings legend's `lightKindEdits` is the fifth scene
// member: in the same PUT (an object, or an explicit null for the removal), the same outbox entry, the same 412 merge (per kind key) and adopt.
describe('createHeightsSaver and the hook: light-kind edits (step FV, M6b)', () => {
  type Kinds = Record<string, LightKindEdit>;
  const K = (label: string, over: LightKindEdit = {}): LightKindEdit => ({ label, ...over });
  const SPOT: Kinds = { downlight: K('Spot') };

  interface SCall { heights: HeightMap; init: SendInit; pieceEdits?: PieceEditMap; more?: unknown; scene?: SceneBody; resolve(r?: Partial<HeightOverrides>): void; reject(e: unknown): void }
  /** A put that answers as the API does: an object replaces `lightKindEdits`, an explicit null removes it, a key left out keeps it. */
  function scenePut(saved: SceneEdits = {}) {
    const api = { saved: { ...saved } as SceneEdits, revision: 0 };
    const calls: SCall[] = [];
    const put = vi.fn((heights: HeightMap, init: SendInit, pieceEdits?: PieceEditMap, more?: unknown, scene?: SceneBody) => new Promise<HeightOverrides>((resolve, reject) => {
      calls.push({
        heights, init, pieceEdits, more, scene,
        resolve: r => {
          if (scene?.lightKindEdits === null) delete api.saved.lightKindEdits;
          else if (scene?.lightKindEdits) api.saved.lightKindEdits = scene.lightKindEdits;
          resolve({ heights, ...api.saved, revision: ++api.revision, updatedAt: '2026-12-14T05:00:00Z', ...r } as HeightOverrides);
        },
        reject,
      });
    }));
    return { put: put as unknown as PutHeights & typeof put, calls, api };
  }
  const args = (put: { mock: { calls: unknown[][] } }, i: number) => put.mock.calls[i]!;

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a scenechange with only lightKindEdits is saved after the debounce: {heights: {}, lightKindEdits}, nothing else, no furniture member', async () => {
    const { put, calls } = scenePut();
    const s = createHeightsSaver({ put });
    s.changeScene({ lightKindEdits: SPOT });
    expect(s.state.status).toBe('saving');
    expect(put).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(args(put, 0)).toEqual([{}, { ifRevision: 0 }, undefined, undefined, { lightKindEdits: SPOT }]);
    expect(Object.keys(calls[0]!.scene!)).toEqual(['lightKindEdits']);
    calls[0]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(s.settledScene()).toEqual({ lightKindEdits: SPOT });
  });

  it('the body carries the whole map (an object replaces): a second kind is added to the first; the map is the lenient read (a bad member is not sent)', async () => {
    const { put, calls } = scenePut();
    const s = createHeightsSaver({ put });
    s.changeScene({ lightKindEdits: SPOT });
    vi.advanceTimersByTime(600);
    calls[0]!.resolve();
    await flush();
    s.changeScene({ lightKindEdits: { ...SPOT, pendant: { z: 900, colour: 'RED' } as LightKindEdit } });
    vi.advanceTimersByTime(600);
    expect(args(put, 1)[4]).toEqual({ lightKindEdits: { downlight: K('Spot'), pendant: { z: 900 } } });
  });

  it('"As drawn" (every edit taken away) sends an explicit null while the saved record has some; nothing sent when it has none', async () => {
    const { put, calls } = scenePut({ lightKindEdits: SPOT });
    const s = createHeightsSaver({ put, base: { revision: 3, heights: {} }, baseScene: { lightKindEdits: SPOT } });
    s.changeScene({});
    vi.advanceTimersByTime(600);
    expect(JSON.parse(JSON.stringify(args(put, 0)[4]))).toEqual({ lightKindEdits: null });
    expect(args(put, 0)[1]).toEqual({ ifRevision: 3 });
    calls[0]!.resolve();
    await flush();
    expect(s.settledScene()).toEqual({});
    s.changeScene({ lightKindEdits: SPOT });                                // set again: the object
    s.changeScene({});                                                      // and taken away again before it went: the saved record has none now
    vi.advanceTimersByTime(600);
    await flush();
    expect(put).toHaveBeenCalledTimes(1);                                   // FVR R3-2: a scene body with no key is nothing to say: no PUT (it was an empty one)
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(s.settledScene()).toEqual({});
  });

  it('one scenechange with every member: the five keys in the body in order, a removed member as null', async () => {
    const { put, calls } = scenePut({ lightKindEdits: SPOT, finishes: { on: true } });
    const s = createHeightsSaver({ put, base: { revision: 1, heights: {} }, baseScene: { lightKindEdits: SPOT, finishes: { on: true } } });
    s.changeScene({ looks: { walls: '#112233' }, light: { mode: 'night', north: 0, hour: 12 }, lightKindEdits: { pendant: { z: 700 } } });
    vi.advanceTimersByTime(600);
    expect(Object.keys(calls[0]!.scene!)).toEqual(['looks', 'finishes', 'light', 'lightKindEdits']);
    expect(calls[0]!.scene).toEqual({ looks: { walls: '#112233' }, finishes: null, light: { mode: 'night', north: 0, hour: 12 }, lightKindEdits: { pendant: { z: 700 } } });
  });

  it('a 412 merges light-kind edits per kind: this tab\'s changed kind wins whole, theirs\' other kinds stay; the merged record is sent and shown', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const base: Kinds = { downlight: K('Spot'), pendant: { z: 600 } };
    const s = createHeightsSaver({ put, onRemoteScene, base: { revision: 2, heights: {} }, baseScene: { lightKindEdits: base } });
    s.changeScene({ lightKindEdits: { downlight: K('Mine', { colour: '#112233' }), pendant: { z: 600 } } });   // downlight changed here
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', {
      revision: 3, heights: {}, updatedAt: null,
      lightKindEdits: { downlight: { z: 300 }, pendant: { z: 900 }, strip: { colour: '#445566' } },           // downlight changed there too, pendant changed there, strip added there
    }));
    await flush();
    const merged = { lightKindEdits: { downlight: K('Mine', { colour: '#112233' }), pendant: { z: 900 }, strip: { colour: '#445566' } } };
    expect(put).toHaveBeenCalledTimes(2);
    expect(calls[1]!.init.ifRevision).toBe(3);
    expect(calls[1]!.scene).toEqual(merged);
    expect(onRemoteScene).toHaveBeenCalledWith(merged);
    calls[1]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(onRemoteScene).toHaveBeenCalledTimes(1);
  });

  it('a removal made here is kept through a 412 where the saved record still has the member; a 412 with the member only there takes theirs', async () => {
    const { put, calls } = scenePut();
    const s = createHeightsSaver({ put, base: { revision: 2, heights: {} }, baseScene: { lightKindEdits: SPOT } });
    s.changeScene({});                                                      // every edit taken away here
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision: 3, heights: {}, updatedAt: null, lightKindEdits: { downlight: K('Theirs'), strip: { z: 5 } } }));
    await flush();
    expect(JSON.parse(JSON.stringify(calls[1]!.scene))).toEqual({ lightKindEdits: { strip: { z: 5 } } });   // the base's downlight stays removed; their new strip is kept
    calls[1]!.resolve();
    await flush();
    // heights only: a 412 brings the legend's edits saved elsewhere to the viewer, and the body has no scene member
    const onRemoteScene = vi.fn();
    const t = createHeightsSaver({ put, onRemoteScene, base: { revision: 5, heights: {} } });
    t.change({ table: 600 });
    vi.advanceTimersByTime(600);
    calls[2]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision: 6, heights: {}, updatedAt: null, lightKindEdits: SPOT }));
    await flush();
    expect(onRemoteScene).toHaveBeenLastCalledWith({ lightKindEdits: SPOT });
    expect(args(put, 3)).toEqual([{ table: 600 }, { ifRevision: 6 }]);
  });

  it('the outbox entry keeps lightKindEdits (and a removal) while unsaved; a saver started from the stored text sends them at once', async () => {
    const { put, calls } = scenePut();
    const kept: (SaverEntry | null)[] = [];
    const s = createHeightsSaver({ put, onUnsent: e => kept.push(e), base: { revision: 2, heights: {} }, baseScene: { lightKindEdits: SPOT } });
    s.changeScene({ lightKindEdits: { pendant: { z: 700 } } });
    const entry = kept.at(-1)!;
    expect(entry).toMatchObject({ scene: { lightKindEdits: { pendant: { z: 700 } } }, baseScene: { lightKindEdits: SPOT }, base: { revision: 2, heights: {} } });
    const stored = sceneOfEntryText(JSON.stringify(entry));
    expect(stored).toEqual({ scene: { lightKindEdits: { pendant: { z: 700 } } }, baseScene: { lightKindEdits: SPOT } });
    const t = createHeightsSaver({ put, unsent: { ...entry, ...stored } });
    expect(put).toHaveBeenCalledTimes(1);
    expect(calls[0]!.scene).toEqual({ lightKindEdits: { pendant: { z: 700 } } });
    expect(t.state.status).toBe('saving');
    // a removal: the entry's scene has no key, its baseScene has the saved member, so the reload sends the null again
    const gone: (SaverEntry | null)[] = [];
    const u = createHeightsSaver({ put, onUnsent: e => gone.push(e), base: { revision: 2, heights: {} }, baseScene: { lightKindEdits: SPOT } });
    u.changeScene({});
    expect(sceneOfEntryText(JSON.stringify(gone.at(-1)))).toEqual({ scene: {}, baseScene: { lightKindEdits: SPOT } });
    createHeightsSaver({ put, unsent: { ...gone.at(-1)!, ...sceneOfEntryText(JSON.stringify(gone.at(-1))) } });
    expect(JSON.parse(JSON.stringify(calls[1]!.scene))).toEqual({ lightKindEdits: null });
    s.flush();
    calls[0]!.resolve();
    await flush();
  });

  it('the stored scene: a bad light-kind member is dropped, the rest kept', () => {
    const text = JSON.stringify({ scene: { lightKindEdits: { downlight: { label: '', colour: '#112233' }, pendant: { z: -3 }, strip: 5 } }, baseScene: { lightKindEdits: { spot: { z: 100, junk: 1 } } } });
    expect(sceneOfEntryText(text)).toEqual({ scene: { lightKindEdits: { downlight: { colour: '#112233' } } }, baseScene: { lightKindEdits: { spot: { z: 100 } } } });
  });

  it('adopt: legend edits saved elsewhere are shown while nothing is unsaved, ignored while this tab has scene edits unsaved', () => {
    const { put } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene, base: { revision: 1, heights: {} } });
    s.adopt({ revision: 2, heights: {}, lightKindEdits: SPOT });
    expect(onRemoteScene).toHaveBeenCalledWith({ lightKindEdits: SPOT });
    s.adopt({ revision: 3, heights: {} });                                   // taken away elsewhere
    expect(onRemoteScene).toHaveBeenLastCalledWith({});
    s.changeScene({ lightKindEdits: { pendant: { z: 700 } } });
    s.adopt({ revision: 4, heights: {}, lightKindEdits: SPOT });
    expect(onRemoteScene).toHaveBeenCalledTimes(2);
    expect(s.base.revision).toBe(3);
  });

  it('an answer with other light-kind edits than the tab sent reaches onRemoteScene (the server kept what was saved elsewhere)', async () => {
    const { put, calls } = scenePut();
    const onRemoteScene = vi.fn();
    const s = createHeightsSaver({ put, onRemoteScene });
    s.changeScene({ lightKindEdits: SPOT });
    vi.advanceTimersByTime(600);
    calls[0]!.resolve({ lightKindEdits: { downlight: K('Spot'), strip: { z: 5 } } });
    await flush();
    expect(onRemoteScene).toHaveBeenCalledWith({ lightKindEdits: { downlight: K('Spot'), strip: { z: 5 } } });
  });
});

describe('putHeights and the hook: lightKindEdits on the wire (step FV, M6b)', () => {
  const path = { projectId: 'bank-sampeng', version: 2 };
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

  it('heightsBody: lightKindEdits beside the others when given; an explicit null stays a null; the key is left out when not given', async () => {
    expect(heightsBody({ a: 1 }, undefined, undefined, { lightKindEdits: { downlight: { z: 100 } } })).toEqual({ heights: { a: 1 }, lightKindEdits: { downlight: { z: 100 } } });
    expect(heightsBody({}, undefined, undefined, { lightKindEdits: null })).toEqual({ heights: {}, lightKindEdits: null });
    expect('lightKindEdits' in heightsBody({}, undefined, undefined, { light: null })).toBe(false);
    const seen: unknown[] = [];
    vi.stubGlobal('fetch', async (req: Request) => {
      seen.push(JSON.parse(await req.text()));
      return new Response(JSON.stringify({ heights: {}, revision: 1, updatedAt: null }), { headers: { 'content-type': 'application/json' } });
    });
    await putHeights(path, {}, { ifRevision: 1 }, undefined, undefined, { lightKindEdits: null });
    await putHeights(path, {}, { ifRevision: 1 }, undefined, undefined, { lightKindEdits: { pendant: { label: 'Lamps', colour: '#ffd98a', z: 700 } } });
    expect(seen[0]).toEqual({ heights: {}, lightKindEdits: null });
    expect(Object.keys(seen[0] as object).sort()).toEqual(['heights', 'lightKindEdits']);
    expect(seen[1]).toEqual({ heights: {}, lightKindEdits: { pendant: { label: 'Lamps', colour: '#ffd98a', z: 700 } } });
  });

  it('the hook: unsent light-kind edits survive a reload and are read back for the viewer', async () => {
    const qc = new QueryClient();
    const calls: { scene?: SceneBody; ifRevision?: number }[] = [];
    const put: PutHeights = async (_p, _heights, init, _pe, _more, scene) => {
      calls.push({ scene, ifRevision: init.ifRevision });
      throw new ApiError(503, 'unavailable', 'the store is busy');
    };
    let saver!: HeightsSaver;
    const noRetry = [60_000];                                                // a stable array: the hook's effect depends on it
    const Probe = ({ base }: { base?: HeightOverrides }) => {
      saver = useHeightsSaver('bank-sampeng', 2, { put, debounceMs: 10, retryDelaysMs: noRetry, ...(base ? { base } : {}) });
      return <span data-status={saver.state.status} />;
    };
    const saved: HeightOverrides = { heights: {}, revision: 5, updatedAt: null, lightKindEdits: { downlight: { label: 'Spot' } } };
    const v = await render(<QueryClientProvider client={qc}><Probe base={saved} /></QueryClientProvider>);
    await act(async () => { saver.changeScene({ lightKindEdits: { pendant: { z: 700 } } }); });
    await waitFor(() => v.host.querySelector('span')!.getAttribute('data-status') === 'error');
    expect(calls[0]!.scene).toEqual({ lightKindEdits: { pendant: { z: 700 } } });
    expect(calls[0]!.ifRevision).toBe(5);
    const stored = JSON.parse(localStorage.getItem(`walkthrough-unsaved-heights:${path.projectId}:${path.version}`)!) as Record<string, unknown>;
    expect(stored.scene).toEqual({ lightKindEdits: { pendant: { z: 700 } } });
    expect(stored.baseScene).toEqual({ lightKindEdits: { downlight: { label: 'Spot' } } });
    expect(readUnsentScene(path)).toEqual({ lightKindEdits: { pendant: { z: 700 } } });
    await v.unmount();
  });
});
