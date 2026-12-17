// Fix step (3 Nov review, findings "adversarial" 1, 3, 4): the heights saver never loses a typed height (the outbox in
// this browser until the API has it), sends a save the API did not answer again by itself, names the revision it was typed
// over (If-Match) and merges this tab's changes into heights saved elsewhere, and takes over heights saved elsewhere when
// it has nothing unsaved.
import { QueryClient } from '@tanstack/react-query';
import type { FurnitureEdits, HeightMap, PieceEditMap } from '@walkthrough/viewer';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getFurnitureHeightsQueryKey } from '@/api/generated/@tanstack/react-query.gen';
import type { HeightOverrides } from '@/api/generated/types.gen';
import { ApiError } from '@/api/client';
import { allUnsent, editsOf, mergeChanges, mergeEdits, readUnsent, sameEdits, writeUnsent, type UnsentEntry } from '@/lib/heightsOutbox';
import { createHeightsSaver, sendUnsent, type PutHeights, type SaverEntry, type SendInit } from '@/lib/useHeightsSaver';

vi.mock('@walkthrough/viewer', async () => vi.importActual('./fake-viewer'));

interface Call { heights: HeightMap; init: SendInit; resolve(r?: Partial<HeightOverrides>): void; reject(e: unknown): void }

function manualPut() {
  const calls: Call[] = [];
  let revision = 0;
  const put = vi.fn((heights: HeightMap, init: SendInit) => new Promise<HeightOverrides>((resolve, reject) => {
    calls.push({ heights, init, resolve: r => resolve({ heights, revision: ++revision, updatedAt: '2026-11-03T05:00:00Z', ...r }), reject });
  }));
  return { put, calls };
}
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const conflict = (revision: number, heights: HeightMap) =>
  new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision, heights, updatedAt: null });
const NOT_ANSWERING = 'the API did not answer (is it running?)';

describe('createHeightsSaver: two tabs, the API coming back, nothing dropped', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('every PUT names the revision it was typed over (If-Match): the base first, then each answer', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put, base: { revision: 4, heights: { seat: 300 } } });
    s.change({ seat: 300, table: 600 });
    vi.advanceTimersByTime(600);
    expect(calls[0]!.init).toEqual({ ifRevision: 4 });
    calls[0]!.resolve({ revision: 5 });
    await flush();
    expect(s.base.revision).toBe(5);
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    expect(calls[1]!.init).toEqual({ ifRevision: 5 });
  });

  it("heights saved elsewhere since (412): this tab's changes are merged into them, shown, and sent again", async () => {
    const { put, calls } = manualPut();
    const remote = vi.fn();
    const s = createHeightsSaver({ put, onRemote: remote, base: { revision: 1, heights: { table: 600 } } });
    s.change({ table: 600, seat: 300 });                              // this tab: seat typed (table as saved)
    vi.advanceTimersByTime(600);
    calls[0]!.reject(conflict(2, { table: 640, cabinet: 1000 }));     // meanwhile another tab saved table 640, cabinet 1000
    await flush();
    expect(remote).toHaveBeenCalledWith({ table: 640, cabinet: 1000, seat: 300 });
    expect(calls).toHaveLength(2);
    expect([calls[1]!.heights, calls[1]!.init]).toEqual([{ table: 640, cabinet: 1000, seat: 300 }, { ifRevision: 2 }]);
    calls[1]!.resolve({ revision: 3 });
    await flush();
    expect(s.state.status).toBe('saved');
  });

  it("a reset in this tab survives the merge (the kind goes back to the model's); the other kinds are theirs", async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put, base: { revision: 1, heights: { table: 600, seat: 300 } } });
    s.change({ seat: 300 });                                           // table reset to the model's
    vi.advanceTimersByTime(600);
    calls[0]!.reject(conflict(2, { table: 600, seat: 320 }));
    await flush();
    expect(calls[1]!.heights).toEqual({ seat: 320 });
    expect(s.state.status).toBe('saving');
  });

  it('a save the API did not answer is sent again by itself, sooner when the window comes back', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put, retryDelaysMs: [2_000, 5_000] });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(502, 'network_error', NOT_ANSWERING));
    await flush();
    expect(s.state).toEqual({ status: 'error', reason: NOT_ANSWERING, unreachable: true });
    vi.advanceTimersByTime(1_999);
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(2);                                     // by itself, after 2 s
    calls[1]!.reject(new ApiError(0, 'network_error', NOT_ANSWERING));
    await flush();
    vi.advanceTimersByTime(4_000);
    expect(calls).toHaveLength(2);                                     // the next wait is 5 s ...
    s.retrySoon();                                                     // ... but the window came back online
    expect(calls).toHaveLength(3);
    calls[2]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    vi.advanceTimersByTime(60_000);
    expect(calls).toHaveLength(3);                                     // nothing more
  });

  it('a save the API refused (422) is not sent again by itself; Retry still sends it', async () => {
    const { put, calls } = manualPut();
    const s = createHeightsSaver({ put });
    s.change({ nope: 600 });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(422, 'invalid_heights', 'unknown kind'));
    await flush();
    vi.advanceTimersByTime(120_000);
    s.retrySoon();
    expect(calls).toHaveLength(1);
    s.retry();
    expect(calls).toHaveLength(2);
  });

  it('the newest unsaved map is kept (the outbox) until the API has it; the next visit starts from it and sends it', async () => {
    const { put, calls } = manualPut();
    const kept: (UnsentEntry | null)[] = [];
    const s = createHeightsSaver({ put, onUnsent: e => kept.push(e), base: { revision: 2, heights: {} } });
    s.change({ table: 600 });
    expect(kept.at(-1)).toMatchObject({ heights: { table: 600 }, base: { revision: 2, heights: {} } });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new Error('offline'));
    await flush();
    expect(kept.at(-1)).toMatchObject({ heights: { table: 600 } });
    s.close();                                                         // the page goes (its keepalive failed too)
    vi.advanceTimersByTime(120_000);
    expect(calls).toHaveLength(1);                                     // no retry after close: the outbox keeps it
    expect(kept.at(-1)).not.toBeNull();
    const t = createHeightsSaver({ put, onUnsent: e => kept.push(e), unsent: kept.at(-1)!, base: { revision: 9, heights: {} } });
    expect(calls).toHaveLength(2);                                     // at once, over the base it was typed on
    expect([calls[1]!.heights, calls[1]!.init]).toEqual([{ table: 600 }, { ifRevision: 2 }]);
    expect(t.state.status).toBe('saving');
    calls[1]!.resolve();
    await flush();
    expect(kept.at(-1)).toBeNull();
    expect(t.state.status).toBe('saved');
  });

  it('heights saved elsewhere are taken over when this tab has nothing unsaved, and left to the merge while it has', async () => {
    const { put, calls } = manualPut();
    const remote = vi.fn();
    const s = createHeightsSaver({ put, onRemote: remote, base: { revision: 1, heights: { table: 600 } } });
    s.adopt({ revision: 1, heights: { table: 600 } });
    expect(remote).not.toHaveBeenCalled();
    s.adopt({ revision: 2, heights: { seat: 300 } });
    expect(remote).toHaveBeenCalledWith({ seat: 300 });
    expect(s.base).toEqual({ revision: 2, heights: { seat: 300 } });
    s.change({ seat: 300, cabinet: 1000 });
    s.adopt({ revision: 3, heights: { table: 700 } });                // unsaved here: ignored (the PUT meets it, merges)
    expect(remote).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600);
    expect(calls[0]!.init).toEqual({ ifRevision: 2 });
  });

  it('a refetch older than what this tab saved (it started before the save) is not taken over', async () => {
    const { put, calls } = manualPut();
    const remote = vi.fn();
    const s = createHeightsSaver({ put, onRemote: remote, base: { revision: 4, heights: { table: 600 } } });
    s.change({ table: 640 });
    vi.advanceTimersByTime(600);
    calls[0]!.resolve({ revision: 5 });
    await flush();
    expect(s.base).toEqual({ revision: 5, heights: { table: 640 } });
    s.adopt({ revision: 4, heights: { table: 600 } });                // the refetch of before the save, landing after it
    expect(remote).not.toHaveBeenCalled();
    expect(s.base).toEqual({ revision: 5, heights: { table: 640 } });
    s.adopt({ revision: 6, heights: { table: 700 } });                // newer: taken over
    expect(remote).toHaveBeenCalledWith({ table: 700 });
  });
});

describe('the outbox', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); });

  it('reads back what it wrote, drops junk, lists every version', () => {
    const entry: UnsentEntry = { heights: { table: 600 }, base: { revision: 3, heights: { seat: 300 } }, at: '2026-11-03T05:00:00Z' };
    writeUnsent({ projectId: 'bank-sampeng', version: 2 }, entry);
    expect(readUnsent({ projectId: 'bank-sampeng', version: 2 })).toEqual(entry);
    localStorage.setItem('walkthrough-unsaved-heights:hotel-lobby:1', '{"heights":{"a":"x"},"base":{"revision":-1,"heights":{}}}');
    expect(readUnsent({ projectId: 'hotel-lobby', version: 1 })).toBeNull();
    expect(allUnsent().map(x => x.path)).toEqual([{ projectId: 'bank-sampeng', version: 2 }]);
    writeUnsent({ projectId: 'bank-sampeng', version: 2 }, null);
    expect(readUnsent({ projectId: 'bank-sampeng', version: 2 })).toBeNull();
  });

  it("mergeChanges: this tab's value where it changed a kind, theirs elsewhere", () => {
    expect(mergeChanges({ table: 600 }, { table: 600, seat: 300 }, { table: 640 })).toEqual({ table: 640, seat: 300 });
    expect(mergeChanges({ table: 600 }, {}, { table: 640, seat: 1 })).toEqual({ seat: 1 });
    expect(mergeChanges({}, { table: 500 }, { table: 640 })).toEqual({ table: 500 });
  });

  it('sendUnsent (another version than the one on screen): If-Match, a merge, then the entry is gone', async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    const entry: UnsentEntry = { heights: { table: 600 }, base: { revision: 1, heights: {} }, at: '' };
    writeUnsent(path, entry);
    const seen: SendInit[] = [];
    let first = true;
    const put: PutHeights = async (_p, heights, init) => {
      seen.push(init);
      if (first) { first = false; throw conflict(4, { seat: 300 }); }
      return { heights, revision: 5, updatedAt: null };
    };
    expect(await sendUnsent(path, entry, put, qc)).toBe(true);
    expect(seen).toEqual([{ ifRevision: 1 }, { ifRevision: 4 }]);
    expect(readUnsent(path)).toBeNull();
    expect(qc.getQueryData(getFurnitureHeightsQueryKey({ path }))).toEqual({ heights: { seat: 300, table: 600 }, revision: 5, updatedAt: null });
    writeUnsent(path, entry);
    expect(await sendUnsent(path, entry, async () => { throw new ApiError(0, 'network_error', NOT_ANSWERING); }, qc)).toBe(false);
    expect(readUnsent(path)).toEqual(entry);                          // kept for the next try
  });
});

// ------------------------------------------------------------------------------------------- step BX: the deleted boxes
// docs/boxes/DESIGN.md 6.1: the deleted furniture boxes go through the same core (one PUT, one revision, If-Match), sent
// only while the tab's own change is unsaved (the dirty flag), merged per id on a 412, taken over when idle; onRemoteEdits
// shows a map the viewer did not make.
interface EditsCall { heights: HeightMap; init: SendInit; edits: PieceEditMap | undefined; args: number; resolve(r?: Partial<HeightOverrides>): void; reject(e: unknown): void }

/** A put that records its third argument (the edits) and answers with what it was sent unless told otherwise. */
function editsPut(start = 0) {
  const calls: EditsCall[] = [];
  let revision = start;
  let saved: PieceEditMap = {};
  const put = vi.fn((...a: [HeightMap, SendInit, PieceEditMap?]) => new Promise<HeightOverrides>((resolve, reject) => {
    const [heights, init, edits] = a;
    calls.push({
      heights, init, edits, args: a.length,
      resolve: r => {
        if (edits) saved = edits;
        resolve({ heights, pieceEdits: saved, revision: ++revision, updatedAt: '2026-11-16T05:00:00Z', ...r });
      },
      reject,
    });
  }));
  return { put, calls };
}
const R = { removed: true } as const;
const conflictWith = (revision: number, heights: HeightMap, pieceEdits?: PieceEditMap) =>
  new ApiError(412, 'revision_conflict', 'changed elsewhere', { revision, heights, updatedAt: null, ...(pieceEdits ? { pieceEdits } : {}) });

describe('createHeightsSaver: the deleted boxes (step BX)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a delete and a typed height in the same 600 ms go in one PUT, {heights, pieceEdits}', async () => {
    const { put, calls } = editsPut(3);
    const s = createHeightsSaver({ put, base: { revision: 3, heights: { seat: 300 } } });
    s.changeEdits({ 'L1-seat-001': R });
    vi.advanceTimersByTime(300);
    s.change({ seat: 300, table: 600 });
    vi.advanceTimersByTime(599);
    expect(put).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(1);
    expect([calls[0]!.heights, calls[0]!.init, calls[0]!.edits]).toEqual([{ seat: 300, table: 600 }, { ifRevision: 3 }, { 'L1-seat-001': R }]);
    expect(s.state).toEqual({ status: 'saving', reason: null, editsUnsaved: true });
    calls[0]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(s.base).toEqual({ revision: 4, heights: { seat: 300, table: 600 }, pieceEdits: { 'L1-seat-001': R } });
  });

  it("a delete alone sends the tab's latest heights with it (the last typed map, else the saved one)", async () => {
    const { put, calls } = editsPut(1);
    const s = createHeightsSaver({ put, base: { revision: 1, heights: { seat: 300 } } });
    s.changeEdits({ 'L1-seat-001': R });
    vi.advanceTimersByTime(600);
    expect([calls[0]!.heights, calls[0]!.edits]).toEqual([{ seat: 300 }, { 'L1-seat-001': R }]);
    calls[0]!.resolve();
    await flush();
    s.change({ table: 600 });                                          // typed, still waiting ...
    s.changeEdits({});                                                 // ... when the box is restored
    vi.advanceTimersByTime(600);
    expect([calls[1]!.heights, calls[1]!.edits]).toEqual([{ table: 600 }, {}]);   // {} = every box back
  });

  it('a heights-only PUT has no pieceEdits (two arguments: the body {heights}); no editsUnsaved', async () => {
    const { put, calls } = editsPut();
    const s = createHeightsSaver({ put, base: { revision: 2, heights: {}, pieceEdits: { 'L1-seat-001': R } } });
    s.change({ table: 600 });
    expect(s.state).toEqual({ status: 'saving', reason: null });
    vi.advanceTimersByTime(600);
    expect([calls[0]!.args, calls[0]!.edits]).toEqual([2, undefined]);
    calls[0]!.resolve({ pieceEdits: { 'L1-seat-001': R } });         // the API kept them
    await flush();
    expect(s.base).toEqual({ revision: 1, heights: { table: 600 }, pieceEdits: { 'L1-seat-001': R } });
  });

  it('settled(): what the tab shows when nothing is unsaved (a takeover included); null while anything is (fix of 17 Nov)', async () => {
    const { put, calls } = editsPut(2);
    const s = createHeightsSaver({ put, base: { revision: 1, heights: { seat: 300 } } });
    expect(s.settled()).toEqual({ heights: { seat: 300 }, pieceEdits: {} });
    s.adopt({ revision: 2, heights: { seat: 310 }, pieceEdits: { 'L1-table-005': R } });   // another tab's
    expect(s.settled()).toEqual({ heights: { seat: 310 }, pieceEdits: { 'L1-table-005': R } });
    s.changeEdits({ 'L1-table-005': R, 'L1-atm-001': R });
    expect(s.settled()).toBeNull();                                    // debouncing, dirty
    vi.advanceTimersByTime(600);
    expect(s.settled()).toBeNull();                                    // in flight
    calls[0]!.resolve({ pieceEdits: { 'L1-atm-001': R, 'L1-table-005': R } });
    await flush();
    expect(s.settled()).toEqual({ heights: { seat: 310 }, pieceEdits: { 'L1-atm-001': R, 'L1-table-005': R } });
    s.change({ seat: 320 });
    expect(s.settled()).toBeNull();                                    // a height typed, not sent yet
  });

  it("B takes over A's deletion when idle, then types a height: the body is {heights}, the deletion stays", async () => {
    const { put, calls } = editsPut(2);
    const remoteEdits = vi.fn();
    const s = createHeightsSaver({ put, onRemoteEdits: remoteEdits, base: { revision: 1, heights: {} } });
    s.adopt({ revision: 2, heights: {}, pieceEdits: { 'L1-table-005': R, 'L1-computer-001': R } });   // A deleted a table
    expect(remoteEdits).toHaveBeenCalledWith({ 'L1-table-005': R, 'L1-computer-001': R });
    s.change({ seat: 320 });
    vi.advanceTimersByTime(600);
    expect([calls[0]!.args, calls[0]!.init]).toEqual([2, { ifRevision: 2 }]);
    calls[0]!.resolve({ pieceEdits: { 'L1-computer-001': R, 'L1-table-005': R } });   // kept as they were (another order)
    await flush();
    expect(remoteEdits).toHaveBeenCalledTimes(1);                     // nothing new to show
    expect(s.base.pieceEdits).toEqual({ 'L1-table-005': R, 'L1-computer-001': R });
  });

  it('a revisit replays a heights-only outbox entry on a version with saved deletions, then a height is typed: the deletions stay', async () => {
    const { put, calls } = editsPut(3);
    const remoteEdits = vi.fn();
    const saved = { 'L1-seat-001': R };
    const entry: UnsentEntry = { heights: { seat: 300 }, base: { revision: 1, heights: {} }, at: '' };   // from before the deletion
    const s = createHeightsSaver({ put, onRemoteEdits: remoteEdits, unsent: entry, base: { revision: 3, heights: {}, pieceEdits: saved } });
    expect([calls[0]!.heights, calls[0]!.init, calls[0]!.args]).toEqual([{ seat: 300 }, { ifRevision: 1 }, 2]);   // {heights}
    calls[0]!.reject(conflictWith(3, {}, saved));
    await flush();
    expect([calls[1]!.heights, calls[1]!.init, calls[1]!.args]).toEqual([{ seat: 300 }, { ifRevision: 3 }, 2]);   // still {heights}
    expect(remoteEdits).not.toHaveBeenCalled();                       // the viewer already shows the saved deletions
    calls[1]!.resolve({ pieceEdits: saved });
    await flush();
    s.change({ seat: 300, table: 600 });
    vi.advanceTimersByTime(600);
    expect(calls[2]!.args).toBe(2);
    expect(s.base.pieceEdits).toEqual(saved);
  });

  it("a 412 merges per id: the other tab's deletion and this tab's restore both stay; the merged map is shown and sent", async () => {
    const { put, calls } = editsPut(2);
    const remoteEdits = vi.fn();
    const s = createHeightsSaver({ put, onRemoteEdits: remoteEdits, base: { revision: 1, heights: {}, pieceEdits: { a: R, b: R } } });
    s.changeEdits({ a: R });                                           // this tab restores b
    vi.advanceTimersByTime(600);
    expect(calls[0]!.edits).toEqual({ a: R });
    calls[0]!.reject(conflictWith(2, {}, { a: R, b: R, c: R }));       // meanwhile the other tab deleted c
    await flush();
    expect(remoteEdits).toHaveBeenCalledWith({ a: R, c: R });
    expect([calls[1]!.init, calls[1]!.edits]).toEqual([{ ifRevision: 2 }, { a: R, c: R }]);
    expect(s.state.editsUnsaved).toBe(true);
    calls[1]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(s.base.pieceEdits).toEqual({ a: R, c: R });
    expect(remoteEdits).toHaveBeenCalledTimes(1);
  });

  it('a 412 while the edits are not dirty takes theirs, shows them, and sends {heights} again', async () => {
    const { put, calls } = editsPut(1);
    const remoteEdits = vi.fn();
    const s = createHeightsSaver({ put, onRemoteEdits: remoteEdits, base: { revision: 1, heights: {} } });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(conflictWith(2, {}, { x: R }));
    await flush();
    expect(remoteEdits).toHaveBeenCalledWith({ x: R });
    expect([calls[1]!.heights, calls[1]!.args]).toEqual([{ table: 600 }, 2]);
    // a 412 without pieceEdits in its details (none saved: read as {}): the tab's empty map stays, nothing to show
    const t = createHeightsSaver({ put, onRemoteEdits: remoteEdits, base: { revision: 5, heights: {} } });
    t.change({ seat: 300 });
    vi.advanceTimersByTime(600);
    calls[2]!.reject(conflictWith(6, { table: 640 }));
    await flush();
    expect(remoteEdits).toHaveBeenCalledTimes(1);
    expect(t.base).toEqual({ revision: 6, heights: { table: 640 } });
  });

  it('a success whose map differs from the one sent (the API closed it) shows the saved map', async () => {
    const { put, calls } = editsPut();
    const remoteEdits = vi.fn();
    const s = createHeightsSaver({ put, onRemoteEdits: remoteEdits });
    s.changeEdits({ 'L1-table-005': R });
    vi.advanceTimersByTime(600);
    calls[0]!.resolve({ pieceEdits: { 'L1-computer-001': R, 'L1-table-005': R } });
    await flush();
    expect(remoteEdits).toHaveBeenCalledWith({ 'L1-computer-001': R, 'L1-table-005': R });
    // the same map back in another order: nothing to show
    s.changeEdits({ 'L1-table-005': R, 'L1-computer-001': R, 'L1-seat-002': R });
    vi.advanceTimersByTime(600);
    calls[1]!.resolve({ pieceEdits: { 'L1-computer-001': R, 'L1-seat-002': R, 'L1-table-005': R } });
    await flush();
    expect(remoteEdits).toHaveBeenCalledTimes(1);
  });

  it('a delete while a save is out stays unsaved (editsUnsaved) and goes next, after its own debounce', async () => {
    const { put, calls } = editsPut();
    const s = createHeightsSaver({ put });
    s.changeEdits({ a: R });
    vi.advanceTimersByTime(600);
    s.changeEdits({ a: R, b: R });
    calls[0]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saving', reason: null, editsUnsaved: true });
    vi.advanceTimersByTime(600);
    expect(calls[1]!.edits).toEqual({ a: R, b: R });
    calls[1]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
  });

  it('a failed save of deleted boxes: Not saved with editsUnsaved; the next save carries them with a height typed meanwhile', async () => {
    const { put, calls } = editsPut();
    const s = createHeightsSaver({ put, retryDelaysMs: [] });
    s.changeEdits({ a: R });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(500, 'store_error', 'the store is busy'));
    await flush();
    expect(s.state).toEqual({ status: 'error', reason: 'the store is busy', editsUnsaved: true });
    s.change({ table: 600 });
    vi.advanceTimersByTime(600);
    expect([calls[1]!.heights, calls[1]!.edits]).toEqual([{ table: 600 }, { a: R }]);
  });

  it('the outbox keeps unsaved deleted boxes (and only then); the next visit starts from them and sends them', async () => {
    const { put, calls } = editsPut(2);
    const kept: (UnsentEntry | null)[] = [];
    const s = createHeightsSaver({ put, onUnsent: e => kept.push(e), base: { revision: 2, heights: { seat: 300 }, pieceEdits: { a: R } } });
    s.change({ seat: 320 });
    expect(kept.at(-1)).toMatchObject({ heights: { seat: 320 }, base: { revision: 2, heights: { seat: 300 }, pieceEdits: { a: R } } });
    expect(kept.at(-1)).not.toHaveProperty('pieceEdits');            // a heights-only entry
    s.changeEdits({});                                                 // every box restored
    expect(kept.at(-1)).toMatchObject({ heights: { seat: 320 }, pieceEdits: {} });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new Error('offline'));
    await flush();
    s.close();
    const entry = kept.at(-1)!;
    expect(entry.pieceEdits).toEqual({});
    const t = createHeightsSaver({ put, onUnsent: e => kept.push(e), unsent: entry, base: { revision: 9, heights: {} } });
    expect([calls[1]!.heights, calls[1]!.init, calls[1]!.edits]).toEqual([{ seat: 320 }, { ifRevision: 2 }, {}]);
    expect(t.state.editsUnsaved).toBe(true);
    calls[1]!.resolve();
    await flush();
    expect(kept.at(-1)).toBeNull();
    expect(t.state).toEqual({ status: 'saved', reason: null });
  });

  it('adopt takes over deleted boxes only when idle and not dirty; the same map again shows nothing', async () => {
    const { put, calls } = editsPut(1);
    const remoteEdits = vi.fn();
    const s = createHeightsSaver({ put, onRemoteEdits: remoteEdits, base: { revision: 1, heights: {} } });
    s.changeEdits({ a: R });
    s.adopt({ revision: 5, heights: {}, pieceEdits: { b: R } });       // dirty: ignored (the PUT meets it, merges)
    expect(remoteEdits).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    s.adopt({ revision: 6, heights: {}, pieceEdits: { b: R } });       // in flight: ignored
    calls[0]!.resolve();                                               // saved as revision 2, {a}
    await flush();
    expect(remoteEdits).not.toHaveBeenCalled();
    s.adopt({ revision: 7, heights: {}, pieceEdits: { a: R } });       // idle, the same map: nothing to show
    expect(remoteEdits).not.toHaveBeenCalled();
    expect(s.base.revision).toBe(7);
    s.adopt({ revision: 8, heights: {}, pieceEdits: { a: R, b: R } });
    expect(remoteEdits).toHaveBeenCalledWith({ a: R, b: R });
    s.adopt({ revision: 9, heights: {} });                             // every box restored elsewhere
    expect(remoteEdits).toHaveBeenLastCalledWith({});
  });

  it('after close (the page went to another version) neither onRemote nor onRemoteEdits is called; the merged save still goes', async () => {
    const { put, calls } = editsPut(1);
    const remote = vi.fn(), remoteEdits = vi.fn();
    const s = createHeightsSaver({ put, onRemote: remote, onRemoteEdits: remoteEdits, base: { revision: 1, heights: {} } });
    s.changeEdits({ a: R });
    s.flush({ keepalive: true });
    s.close();
    calls[0]!.reject(conflictWith(2, { table: 640 }, { b: R }));
    await flush();
    expect([remote.mock.calls.length, remoteEdits.mock.calls.length]).toEqual([0, 0]);
    expect([calls[1]!.init, calls[1]!.edits]).toEqual([{ ifRevision: 2 }, { b: R, a: R }]);   // the page is still there: no keepalive needed
  });
});

describe('the outbox and the merge: the deleted boxes (step BX)', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); });

  it('an entry with deleted boxes reads back as written; an old entry parses as before; odd edits are dropped', () => {
    const p = { projectId: 'bank-sampeng', version: 2 };
    const entry: UnsentEntry = { heights: { table: 600 }, pieceEdits: { a: R }, base: { revision: 3, heights: {}, pieceEdits: { b: R } }, at: 'x' };
    writeUnsent(p, entry);
    expect(readUnsent(p)).toEqual(entry);
    const restoredAll: UnsentEntry = { heights: {}, pieceEdits: {}, base: { revision: 1, heights: {}, pieceEdits: { b: R } }, at: '' };
    writeUnsent(p, restoredAll);
    expect(readUnsent(p)).toEqual(restoredAll);                         // {} kept: "every box back" is a change too
    localStorage.setItem('walkthrough-unsaved-heights:bank-sampeng:2', '{"heights":{"seat":300},"base":{"revision":1,"heights":{}},"at":"t"}');
    expect(readUnsent(p)).toEqual({ heights: { seat: 300 }, base: { revision: 1, heights: {} }, at: 't' });
    localStorage.setItem('walkthrough-unsaved-heights:bank-sampeng:2',
      '{"heights":{},"pieceEdits":{"a":{"removed":true},"b":{"removed":"yes"},"c":7,"d":{"removed":false}},"base":{"revision":1,"heights":{},"pieceEdits":[1]},"at":""}');
    expect(readUnsent(p)).toEqual({ heights: {}, pieceEdits: { a: R }, base: { revision: 1, heights: {} }, at: '' });
  });

  it('mergeEdits: mine where this tab changed an id (absent = restored), theirs elsewhere; sameEdits ignores the order', () => {
    expect(mergeEdits({ a: R, b: R }, { a: R }, { a: R, b: R, c: R })).toEqual({ a: R, c: R });
    expect(mergeEdits({}, { a: R }, { b: R })).toEqual({ b: R, a: R });
    expect(mergeEdits({ a: R }, { a: R }, {})).toEqual({});              // restored there, untouched here: theirs
    expect(mergeEdits({ a: R }, {}, { a: R, b: R })).toEqual({ b: R });
    expect(sameEdits({ a: R, b: R }, { b: R, a: R })).toBe(true);
    expect(sameEdits({ a: R }, { a: R, b: R })).toBe(false);
    expect(editsOf({ a: { removed: true }, b: { removed: false }, c: null, d: 'x' })).toEqual({ a: R });
    expect(editsOf([1, 2])).toEqual({});
  });

  it("sendUnsent carries the entry's deleted boxes with the same merge; a heights-only entry sends {heights}", async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    const entry: UnsentEntry = { heights: {}, pieceEdits: { a: R }, base: { revision: 1, heights: {} }, at: '' };
    writeUnsent(path, entry);
    const seen: [SendInit, PieceEditMap | undefined][] = [];
    let first = true;
    const put: PutHeights = async (_p, heights, init, pieceEdits) => {
      seen.push([init, pieceEdits]);
      if (first) { first = false; throw conflictWith(4, {}, { b: R }); }
      return { heights, pieceEdits: pieceEdits ?? {}, revision: 5, updatedAt: null };
    };
    expect(await sendUnsent(path, entry, put, qc)).toBe(true);
    expect(seen).toEqual([[{ ifRevision: 1 }, { a: R }], [{ ifRevision: 4 }, { b: R, a: R }]]);
    expect(readUnsent(path)).toBeNull();
    expect(qc.getQueryData(getFurnitureHeightsQueryKey({ path }))).toEqual({ heights: {}, pieceEdits: { b: R, a: R }, revision: 5, updatedAt: null });
    seen.length = 0;
    expect(await sendUnsent(path, { heights: { seat: 300 }, base: { revision: 5, heights: {} }, at: '' }, put, qc)).toBe(true);
    expect(seen).toEqual([[{ ifRevision: 5 }, undefined]]);
  });
});

describe('sendUnsent: an entry with nothing to save (FVR R3-2)', () => {
  it('a scene that is the saved scene, the saved heights: no PUT (a version without furniture answers 404), the entry is gone', async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    const entry: SaverEntry = { heights: {}, scene: {}, base: { revision: 0, heights: {} }, at: '' };
    writeUnsent(path, entry);
    const put = vi.fn<PutHeights>(async (_p, heights) => ({ heights, revision: 1, updatedAt: null }));
    expect(await sendUnsent(path, entry, put, qc)).toBe(true);
    expect(put).not.toHaveBeenCalled();
    expect(readUnsent(path)).toBeNull();
    const withLooks: SaverEntry = { heights: {}, scene: { looks: { walls: '#aabbcc' } }, baseScene: { looks: { walls: '#aabbcc' } }, base: { revision: 2, heights: {} }, at: '' };
    writeUnsent(path, withLooks);
    expect(await sendUnsent(path, withLooks, put, qc)).toBe(true);
    expect(put).not.toHaveBeenCalled();
    expect(readUnsent(path)).toBeNull();
    const real: SaverEntry = { heights: {}, scene: { looks: { walls: '#111111' } }, baseScene: { looks: { walls: '#aabbcc' } }, base: { revision: 2, heights: {} }, at: '' };
    expect(await sendUnsent(path, real, put, qc)).toBe(true);
    expect(put).toHaveBeenCalledTimes(1);
  });
});

// ------------------------------------------------------------------------------------------- step BE: every furniture edit
// docs/boxes/BE-DESIGN.md BE-8.1 (BEA-8): the same core for kinds, names, places, added kinds and boxes: one dirty flag and
// one debounce; BX's body while the tab's edits and the saved ones hold deleted boxes only, else the five keys too (empty =
// none); one canonical form (an answer that means the same is not shown again: the viewer's undo stack stays); the 412
// merge per entry with re-mint; the outbox; adopt and settled with the whole record.
interface BeCall {
  heights: HeightMap; init: SendInit; pieceEdits: PieceEditMap | undefined; more: unknown; args: number;
  resolve(r?: Partial<HeightOverrides>): void; reject(e: unknown): void;
}
function bePut(start = 0) {
  const calls: BeCall[] = [];
  let revision = start;
  const put = vi.fn((...a: [HeightMap, SendInit, PieceEditMap?, unknown?]) => new Promise<HeightOverrides>((resolve, reject) => {
    const [heights, init, pieceEdits, more] = a;
    calls.push({
      heights, init, pieceEdits, more, args: a.length,
      // by default the answer is what was sent (the five keys only when not empty, as the API answers)
      resolve: r => resolve({
        heights, pieceEdits: pieceEdits ?? {}, ...(more ? Object.fromEntries(Object.entries(more as Record<string, object>).filter(([, v]) => Object.keys(v).length)) : {}),
        revision: ++revision, updatedAt: '2026-11-25T05:00:00Z', ...r,
      }),
      reject,
    });
  }));
  return { put, calls };
}
const PLACE = { x: 5.612, y: -4.98, rot: 90, w: 0.62, d: 0.6 };
const ADDED = { id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7.1, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' as const };
const EMPTY_MORE = { kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
const BAR = { key: 'custom-1', label: 'Bar', colour: '#000000', height: 1100, base: 0, onTop: false, support: false, blocks: true };

describe('createHeightsSaver: every furniture edit (step BE)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a rename, a move, an added box and a typed height in the same 600 ms go in one PUT with every key (empty = none)', async () => {
    const { put, calls } = bePut(3);
    const s = createHeightsSaver({ put, base: { revision: 3, heights: {} } });
    const edits: FurnitureEdits = { pieceEdits: { 'L1-seat-004': { place: PLACE } }, kindEdits: { computer: { label: 'Seat back' } }, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } };
    s.changeEdits({}, edits);
    s.change({ seat: 300 });
    vi.advanceTimersByTime(600);
    expect(calls).toHaveLength(1);
    expect([calls[0]!.args, calls[0]!.heights, calls[0]!.init, calls[0]!.pieceEdits]).toEqual([4, { seat: 300 }, { ifRevision: 3 }, { 'L1-seat-004': { place: PLACE } }]);
    expect(calls[0]!.more).toEqual({ ...EMPTY_MORE, kindEdits: { computer: { label: 'Seat back' } }, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });
    calls[0]!.resolve();
    await flush();
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(s.base).toMatchObject({ revision: 4, pieceEdits: { 'L1-seat-004': { place: PLACE } }, addedBoxes: [ADDED] });
  });

  it("BX's body while both records hold deleted boxes only; the five keys as soon as either holds more (so the server can clear them)", async () => {
    const { put, calls } = bePut(1);
    const s = createHeightsSaver({ put, base: { revision: 1, heights: {}, addedBoxes: [ADDED] } });
    s.changeEdits({ a: R }, { pieceEdits: { a: R } });                 // the added box deleted, a box deleted: deletions only here ...
    vi.advanceTimersByTime(600);
    expect([calls[0]!.args, calls[0]!.more]).toEqual([4, EMPTY_MORE]);  // ... but the saved record had an added box: every key
    calls[0]!.resolve();
    await flush();
    s.changeEdits({ a: R, b: R }, { pieceEdits: { a: R, b: R } });
    vi.advanceTimersByTime(600);
    expect([calls[1]!.args, calls[1]!.pieceEdits]).toEqual([3, { a: R, b: R }]);   // both deletion-only now: BX's body
  });

  it("a viewer event without the record (BX's) sets and clears removed only: names and places stay and are sent", async () => {
    const { put, calls } = bePut(1);
    const s = createHeightsSaver({ put, base: { revision: 1, heights: {}, pieceEdits: { a: { name: 'Mollie' } } } });
    s.changeEdits({ b: R });
    vi.advanceTimersByTime(600);
    expect([calls[0]!.pieceEdits, calls[0]!.more]).toEqual([{ a: { name: 'Mollie' }, b: R }, EMPTY_MORE]);
  });

  it('an answer that means the same (another order, float noise) is not shown again; one that differs is (the server normalised it)', async () => {
    const { put, calls } = bePut();
    const remoteFurniture = vi.fn(), remoteEdits = vi.fn();
    const s = createHeightsSaver({ put, onRemoteFurniture: remoteFurniture, onRemoteEdits: remoteEdits });
    s.changeEdits({}, { pieceEdits: { b: { name: 'x', place: PLACE } }, kindEdits: { seat: { colour: '#000000' } } });
    vi.advanceTimersByTime(600);
    calls[0]!.resolve({ kindEdits: { seat: { colour: '#000000' } }, pieceEdits: { b: { place: { ...PLACE, x: PLACE.x + 1e-9 }, name: 'x' } } });
    await flush();
    expect(remoteFurniture).not.toHaveBeenCalled();                     // the viewer's undo stack stays
    s.changeEdits({}, { addedBoxes: [ADDED] });
    vi.advanceTimersByTime(600);
    calls[1]!.resolve({ addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });   // the server raised the counter
    await flush();
    expect(remoteFurniture).toHaveBeenCalledWith({ addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });
    expect(remoteEdits).not.toHaveBeenCalled();                         // the piece edits did not change: BX's callback stays quiet
  });

  it('a 412 merges per entry, re-minting an added box made in both tabs; the merged record is shown and sent', async () => {
    const { put, calls } = bePut(1);
    const remoteFurniture = vi.fn();
    const s = createHeightsSaver({ put, onRemoteFurniture: remoteFurniture, base: { revision: 1, heights: {} } });
    s.changeEdits({}, { addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 }, pieceEdits: { c: { kind: 'sofa' } } });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new ApiError(412, 'revision_conflict', 'changed elsewhere', {
      revision: 2, heights: { table: 600 }, updatedAt: null, pieceEdits: { d: R }, addedBoxes: [{ ...ADDED, x: 3 }], lastAdded: { 'L1-seat': 901 },
    }));
    await flush();
    const merged = { pieceEdits: { d: R, c: { kind: 'sofa' } }, addedBoxes: [{ ...ADDED, x: 3 }, { ...ADDED, id: 'L1-seat-902' }], lastAdded: { 'L1-seat': 902 } };
    expect(remoteFurniture).toHaveBeenCalledWith(merged);
    expect([calls[1]!.init, calls[1]!.heights, calls[1]!.pieceEdits, calls[1]!.more]).toEqual([
      { ifRevision: 2 }, { table: 600 }, merged.pieceEdits, { ...EMPTY_MORE, addedBoxes: merged.addedBoxes, lastAdded: merged.lastAdded }]);
  });

  it('the outbox keeps the whole record while it is unsaved; the next visit starts from it and sends it', async () => {
    const { put, calls } = bePut(2);
    const kept: (UnsentEntry | null)[] = [];
    const s = createHeightsSaver({ put, onUnsent: e => kept.push(e), base: { revision: 2, heights: {}, kindEdits: { seat: { label: 'Stool' } } } });
    s.changeEdits({}, { kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [ADDED] });
    expect(kept.at(-1)).toMatchObject({ pieceEdits: {}, kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [ADDED], base: { revision: 2, kindEdits: { seat: { label: 'Stool' } } } });
    vi.advanceTimersByTime(600);
    calls[0]!.reject(new Error('offline'));
    await flush();
    s.close();
    const t = createHeightsSaver({ put, onUnsent: e => kept.push(e), unsent: kept.at(-1)!, base: { revision: 9, heights: {} } });
    expect([calls[1]!.init, calls[1]!.more]).toEqual([{ ifRevision: 2 }, { ...EMPTY_MORE, kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [ADDED] }]);
    calls[1]!.resolve();
    await flush();
    expect(kept.at(-1)).toBeNull();
    expect(t.state).toEqual({ status: 'saved', reason: null });
  });

  it('adopt takes over the whole record when idle; settled() gives it (each of the five keys only when not empty)', () => {
    const { put } = bePut(1);
    const remoteFurniture = vi.fn();
    const s = createHeightsSaver({ put, onRemoteFurniture: remoteFurniture, base: { revision: 1, heights: {} } });
    s.adopt({ revision: 2, heights: { seat: 300 }, pieceEdits: {}, addedKinds: [BAR] });
    expect(remoteFurniture).toHaveBeenCalledTimes(1);
    expect(s.settled()).toEqual({ heights: { seat: 300 }, pieceEdits: {}, addedKinds: [BAR] });
    s.adopt({ revision: 3, heights: { seat: 300 }, addedKinds: [BAR] });
    expect(remoteFurniture).toHaveBeenCalledTimes(1);                   // the same record: nothing to show
  });
});

describe('the outbox and sendUnsent: every furniture edit (step BE)', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); });

  it('an entry with the five keys reads back as written; a BX entry parses as before', () => {
    const p = { projectId: 'bank-sampeng', version: 2 };
    const entry: UnsentEntry = { heights: {}, pieceEdits: { a: { name: 'x' } }, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 }, base: { revision: 3, heights: {}, addedKinds: [BAR] }, at: 'x' };
    writeUnsent(p, entry);
    expect(readUnsent(p)).toEqual(entry);
    localStorage.setItem('walkthrough-unsaved-heights:bank-sampeng:2', '{"heights":{},"addedBoxes":[1],"base":{"revision":1,"heights":{}},"at":""}');
    expect(readUnsent(p)).toEqual({ heights: {}, base: { revision: 1, heights: {} }, at: '' });   // no pieceEdits: heights only
  });

  it('an entry with the five keys goes with every key; a 412 merges per entry', async () => {
    const qc = new QueryClient();
    const path = { projectId: 'bank-sampeng', version: 2 };
    const entry: UnsentEntry = { heights: {}, pieceEdits: {}, addedBoxes: [ADDED], base: { revision: 1, heights: {} }, at: '' };
    const seen: [SendInit, PieceEditMap | undefined, unknown][] = [];
    let first = true;
    const put: PutHeights = async (_p, heights, init, pieceEdits, more) => {
      seen.push([init, pieceEdits, more]);
      if (first) { first = false; throw new ApiError(412, 'revision_conflict', 'x', { revision: 4, heights: {}, updatedAt: null, kindEdits: { seat: { label: 'Stool' } } }); }
      return { heights, pieceEdits: pieceEdits ?? {}, ...(more as object), revision: 5, updatedAt: null };
    };
    expect(await sendUnsent(path, entry, put, qc)).toBe(true);
    expect(seen).toEqual([
      [{ ifRevision: 1 }, {}, { ...EMPTY_MORE, addedBoxes: [ADDED] }],
      [{ ifRevision: 4 }, {}, { ...EMPTY_MORE, kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } }],
    ]);
  });
});

// BE2's note, decisions 2 and 4 (BE-2.5 against BE-7.1): the API refuses a height of a kind the record does not have (a
// new kind Ctrl+Z took away). An added id or custom key at or below the saved counter that the saved record does not hold
// (what Ctrl+Z sends once the delete of a box added by hand is saved) is taken back under a current If-Match since the
// review BER (BE-GAPS 4 item 1, BE1's way): the box keeps its id and nothing is minted again here.
describe('createHeightsSaver: what the PUT would refuse is never sent (step BE)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('Ctrl+Z after the delete of a box added by hand is saved: the box goes back under its own id, the viewer is shown nothing (review R4-3)', async () => {
    const { put, calls } = bePut(1);
    const remoteFurniture = vi.fn();
    const s = createHeightsSaver({ put, onRemoteFurniture: remoteFurniture, base: { revision: 1, heights: {}, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } } });
    s.changeEdits({}, { lastAdded: { 'L1-seat': 901 } });                       // the box deleted ...
    vi.advanceTimersByTime(600);
    calls[0]!.resolve();                                                        // ... and saved: the counter stays at 901
    await flush();
    expect(s.base).toEqual({ revision: 2, heights: {}, lastAdded: { 'L1-seat': 901 } });
    s.changeEdits({}, { addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });   // Ctrl+Z: the viewer brings it back, old id
    vi.advanceTimersByTime(600);
    const back = { addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } };
    expect([calls[1]!.init, calls[1]!.more]).toEqual([{ ifRevision: 2 }, { ...EMPTY_MORE, ...back }]);   // with If-Match
    expect(remoteFurniture).not.toHaveBeenCalled();                             // nothing minted: the undo stack stays
    calls[1]!.resolve();
    await flush();
    expect(remoteFurniture).not.toHaveBeenCalled();                             // the answer means the same: nothing
    expect(s.state).toEqual({ status: 'saved', reason: null });
    expect(s.settled()).toEqual({ heights: {}, pieceEdits: {}, ...back });
  });

  it('within the 600 ms (the delete not saved yet) the box keeps its id: the saved record still holds it', () => {
    const { put, calls } = bePut(1);
    const remoteFurniture = vi.fn();
    const s = createHeightsSaver({ put, onRemoteFurniture: remoteFurniture, base: { revision: 1, heights: {}, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } } });
    s.changeEdits({}, { lastAdded: { 'L1-seat': 901 } });
    s.changeEdits({}, { addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });
    vi.advanceTimersByTime(600);
    expect(calls[0]!.more).toEqual({ ...EMPTY_MORE, addedBoxes: [ADDED], lastAdded: { 'L1-seat': 901 } });
    expect(remoteFurniture).not.toHaveBeenCalled();
  });

  it('Ctrl+Z took away a new kind whose height was saved: its height leaves the PUT too', () => {
    const { put, calls } = bePut(1);
    const s = createHeightsSaver({ put, base: { revision: 1, heights: { seat: 300, 'custom-1': 1200 }, addedKinds: [BAR], lastAdded: { custom: 1 } } });
    s.changeEdits({}, { lastAdded: { custom: 1 } });
    vi.advanceTimersByTime(600);
    expect([calls[0]!.heights, calls[0]!.more]).toEqual([{ seat: 300 }, { ...EMPTY_MORE, lastAdded: { custom: 1 } }]);
  });

  it('a built-in kind added from "Other kinds", its height typed, both undone before a save: the height is not sent', () => {
    const { put, calls } = bePut(1);
    const s = createHeightsSaver({ put, base: { revision: 1, heights: { seat: 300 } } });
    const LAMP = { ...BAR, key: 'lamp', label: 'Lamp' };
    s.changeEdits({}, { addedKinds: [LAMP], pieceEdits: { a: { kind: 'lamp' } } });
    s.change({ seat: 300, lamp: 450 });
    s.changeEdits({}, {});                                                      // Ctrl+Z: the re-kind and its kind gone
    vi.advanceTimersByTime(600);
    expect([calls[0]!.heights, calls[0]!.pieceEdits, calls[0]!.args]).toEqual([{ seat: 300 }, {}, 3]);   // BX's body
  });
});

describe('sendUnsent: what the PUT would refuse is never sent (step BE)', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); });

  it('an entry holding a box brought back after its delete was saved, and the height of a kind it no longer has', async () => {
    const qc = new QueryClient();
    const entry: UnsentEntry = {
      heights: { seat: 300, 'custom-1': 1100 }, pieceEdits: {}, addedBoxes: [ADDED],
      base: { revision: 3, heights: {}, lastAdded: { 'L1-seat': 901, custom: 1 } }, at: '',
    };
    const seen: [HeightMap, unknown][] = [];
    const put: PutHeights = async (_p, heights, _init, pieceEdits, more) => {
      seen.push([heights, more]);
      return { heights, pieceEdits: pieceEdits ?? {}, ...(more as object), revision: 4, updatedAt: null };
    };
    expect(await sendUnsent({ projectId: 'bank-sampeng', version: 2 }, entry, put, qc)).toBe(true);
    expect(seen).toEqual([[{ seat: 300 }, { ...EMPTY_MORE, addedBoxes: [ADDED] }]]);   // its own id, under If-Match (R4-3)
  });
});
