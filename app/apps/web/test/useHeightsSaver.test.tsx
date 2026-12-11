// The heights saver (DESIGN.md 15.5, 17.2 web): debounce 600 ms, one request in flight, the newest map wins, Retry
// re-sends the newest map, a pending save is flushed on unmount / version change / pagehide, and the caches updated.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { HeightMap, PieceEditMap } from '@walkthrough/viewer';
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
  useHeightsSaver,
  type HeightsSaver,
  type PutHeights,
  type SaverState,
  type SendInit,
  type VersionPath,
} from '@/lib/useHeightsSaver';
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
