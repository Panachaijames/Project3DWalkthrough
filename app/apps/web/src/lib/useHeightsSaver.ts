// Saving the furniture heights typed in the viewer (DESIGN.md 15.5): every `heightschange` map goes to
// PUT .../furniture-heights after 600 ms of quiet, one request at a time, the newest map winning; on success the cached
// furniture heights and the version detail's overrides are updated; on an error the status shows the reason and Retry
// sends the newest map again. A pending save is flushed when the page unmounts, when the version changes (the hook's
// effect is keyed on projectId + version) and when the page is hidden or unloaded (keepalive request).
//
// Fix step (review findings "adversarial" 1, 3 and 4), on top of that:
//  * nothing typed is ever dropped without a word: the newest unsaved map is kept in this browser (lib/heightsOutbox.ts)
//    until the API has it; the next visit of the version starts from it and sends it, and versions not on screen are sent
//    from main.tsx (sendUnsent) when the app starts or the window comes back;
//  * a save that failed because the API did not answer (or failed on its side) is sent again by itself, after 2, 5, 10,
//    20, then every 30 s, and at once when the window comes back online or into focus; Retry still sends it now;
//  * two tabs (or two people) never erase each other's heights: every PUT says which saved revision it was typed over
//    (If-Match); when the heights were saved elsewhere since (412 revision_conflict), this tab's own changes are merged
//    into what is saved now, shown in the viewer (onRemote) and sent again; and heights saved elsewhere while this tab has
//    nothing unsaved are taken over (adopt), so the tab never says "saved" over heights the API no longer has.
//
// Step BX (docs/boxes/DESIGN.md 6.1), the same core for the deleted furniture boxes (`boxeschange` -> changeEdits): one
// PUT carries both (a delete and a typed height in the same 600 ms go together). The tab's edits map is sent ONLY while
// it holds a change of this tab not saved yet (an explicit dirty flag, never a comparison with a copy that may be stale):
// every other PUT is `{heights}`, which keeps the saved deletions as they are, so an old tab, an outbox replay or a
// heights-only save can never erase deletions made elsewhere. A 412 merges the edits per id (mergeEdits: this tab's
// deletes and restores over theirs) while they are dirty, else takes theirs; edits saved elsewhere are taken over when
// the tab is idle (adopt); whenever the tab's map becomes something the viewer did not make (a merge, a takeover, the
// server's closure), onRemoteEdits shows it (viewer.setPieceEdits: no event back, no save loop). The state says
// `editsUnsaved` while they are dirty (the Downloads menu's Max script waits only for those).
//
// Step BE (docs/boxes/BE-DESIGN.md BE-8.1), the same core for every furniture edit: the tab's edits are a FurnitureEdits
// (pieceEdits with kinds, names and places, and kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes), still one dirty
// flag and one debounce, so a rename, a move and a typed height go in one PUT. While dirty the body is BX's
// `{heights, pieceEdits}` when the tab's edits and the saved ones hold deleted boxes only (BX's pins), else
// `{heights, pieceEdits, kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes}`, every key sent (empty = none). The
// answer is compared in one canonical form (lib/furnitureEdits.ts: keys sorted at every depth, numbers to 1e-6): an answer
// that means what the tab sent is not shown again (onRemoteFurniture -> viewer.setFurnitureEdits would clear the viewer's
// undo stack). A 412 merges per entry (mergeFurnitureEdits), an added id or custom kind key made in both tabs is minted
// again here, its references (and the heights' keys) rewritten. A viewer event without `edits` (BX's) sets and clears
// `removed` only (the server's body rule, BE-7.1). Before every PUT with edits, an added id or custom kind key the PUT
// would refuse as handed out before (not in the saved record, at or below its counter: Ctrl+Z brought back a box added
// by hand whose delete is saved already) is minted again and the viewer shown the record (remintRefused; the viewer's
// undo stack is then cleared, as for any record changed from outside); and a height of an added kind the record no longer
// has (Ctrl+Z took the kind away) leaves the tab's heights, as the PUT would refuse it (heightsFor).
//
// createHeightsSaver is the framework-free core (unit-tested with fake timers); useHeightsSaver wires it into React.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { FurnitureEdits, HeightMap, PieceEditMap } from '@walkthrough/viewer';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  getFurnitureHeightsQueryKey,
  getVersionQueryKey,
  listProjectsQueryKey,
} from '../api/generated/@tanstack/react-query.gen';
import { putFurnitureHeights } from '../api/generated/sdk.gen';
import type { HeightOverrides, HeightsUpdate, VersionDetail } from '../api/generated/types.gen';
import { conflictOf, isRetryable, isUnreachable } from '../api/client';
import { errorReason } from './format';
import {
  addedKindKeys, copyFurnitureEdits, deletionOnly, furnitureEditsOf, heightsFor, mergeFurnitureEdits, moreBody, moreOf,
  remintRefused, sameFurnitureEdits, withRemoved, type MoreBody,
} from './furnitureEdits';
import {
  allUnsent, baseOf, copyEdits, mergeChanges, readUnsent, recordOf, sameEdits, sameHeights, writeUnsent,
  type SavedBase, type UnsentEntry, type VersionKey,
} from './heightsOutbox';

export const SAVE_DEBOUNCE_MS = 600;
/** When a failed save is sent again by itself (ms after each failure; the last one repeats). */
export const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 20_000, 30_000];
/** A save that meets heights changed elsewhere this many times in a row stops and says so. */
const MAX_CONFLICTS = 5;
/**
 * Browsers refuse a keepalive request once the bodies in flight pass 64 KiB (docs/boxes/DESIGN.md 3.4): a bigger body goes
 * without keepalive (a page that closes meanwhile loses that request, and the outbox still has the change).
 */
export const KEEPALIVE_MAX_BYTES = 60 * 1024;

export type SaverStatus = 'saved' | 'saving' | 'error';
export interface SaverState {
  status: SaverStatus;
  /** Why the last save failed (status 'error'), else null. */
  reason: string | null;
  /** Status 'error' because the API did not answer at all (the downloads cannot work either). */
  unreachable?: boolean;
  /**
   * The tab's furniture edits (step BX: deleted boxes; step BE: every edit of the boxes) are not saved yet: present only
   * then. The downloads wait for them.
   */
  editsUnsaved?: true;
}
export const SAVED_STATE: SaverState = { status: 'saved', reason: null };

export interface SendInit {
  /** fetch keepalive: the request outlives the page (pagehide). */
  keepalive?: boolean;
  /** If-Match: the saved revision the map was typed over (set by the core). */
  ifRevision?: number;
}

/** What a 412, a refetch or an answer says is saved now (the furniture edits read leniently). */
type SavedNow = Pick<HeightOverrides, 'revision' | 'heights' | 'pieceEdits' | 'kindEdits' | 'addedKinds' | 'addedBoxes' | 'lastAdded' | 'maxScenes'>;

/** What the tab shows when nothing is unsaved (settled): the heights, the piece edits and the five other members. */
export type SettledFurniture = { heights: HeightMap; pieceEdits: PieceEditMap } & Omit<FurnitureEdits, 'pieceEdits'>;

export interface SaverDeps {
  /**
   * One PUT: `pieceEdits` is given only while the tab's furniture edits are unsaved (else the body is `{heights}`); step
   * BE: `more` (the five other members, every one present) only when the tab's edits or the saved ones hold more than
   * deleted boxes (else the body is BX's `{heights, pieceEdits}`).
   */
  put(heights: HeightMap, init: SendInit, pieceEdits?: PieceEditMap, more?: MoreBody): Promise<HeightOverrides>;
  /** The saved heights the page started from (the version detail's overrides). Default: none saved (revision 0). */
  base?: SavedBase;
  /** A map typed before and never saved (the outbox): it is the tab's map from the start and goes out at once. */
  unsent?: UnsentEntry | null;
  /** After each successful save, with the API's answer. Also called after close() (the cache outlives the page). */
  onSaved?(result: HeightOverrides, sent: HeightMap): void;
  /** Every state change until close(). */
  onState?(state: SaverState): void;
  /** The tab's heights became these without the viewer typing them (a merge, heights saved elsewhere): show them. */
  onRemote?(heights: HeightMap): void;
  /**
   * The tab's piece edits became these without the viewer changing them (a merge, edits saved elsewhere, the server's
   * closure of what was sent): show them (viewer.setPieceEdits). Never after close(). Called only when the piece edits
   * changed (step BE: onRemoteFurniture is told of every change).
   */
  onRemoteEdits?(pieceEdits: PieceEditMap): void;
  /**
   * Step BE: the tab's furniture edits became these without the viewer making them (a merge, edits saved elsewhere, the
   * server's normalisation): show them (viewer.setFurnitureEdits, plain: no event back, no save loop). Never after close().
   */
  onRemoteFurniture?(edits: FurnitureEdits): void;
  /** The newest unsaved map and its base, or null once the API has it (the outbox). Also called after close(). */
  onUnsent?(entry: UnsentEntry | null): void;
  debounceMs?: number;
  retryDelaysMs?: readonly number[];
}

export interface HeightsSaverCore {
  readonly state: SaverState;
  /** The saved revision and heights (and furniture edits, each member when it has some) the tab's map is based on. */
  readonly base: SavedBase;
  /** A new map from the viewer: replaces any map not yet sent and (re)starts the debounce. */
  change(heights: HeightMap): void;
  /**
   * New furniture edits from the viewer (boxeschange): sent with the tab's heights after the same debounce. `edits` (step
   * BE: the event's whole record) replaces the tab's edits; without it (BX's event) the map sets and clears `removed`
   * only and every other edit stays.
   */
  changeEdits(pieceEdits: PieceEditMap, edits?: FurnitureEdits): void;
  /** Send the newest map now (after an error; also cuts a running debounce short). */
  retry(): void;
  /** A failed save that may go again by itself goes now (the window came back online or into focus). */
  retrySoon(): void;
  /**
   * Send the newest unsaved map now (debounced or failed; unmount, version change, pagehide). With a request in flight it
   * goes right after that one, with this init.
   */
  flush(init?: SendInit): void;
  /**
   * The saved heights as the API has them now (a refetch). Taken over (onRemote, onRemoteEdits, onRemoteFurniture) when
   * they were saved elsewhere and this tab has nothing unsaved; ignored otherwise (this tab's next save meets them through
   * If-Match and merges).
   */
  adopt(saved: SavedNow): void;
  /**
   * The saved heights and furniture edits this tab shows, when it has nothing unsaved (nothing pending, debouncing, in
   * flight or failed, the edits not dirty); else null. A viewer re-created on the same version (Try again, an address
   * change) starts from the page's memoised detail, which can be older (a takeover from another tab since): the page
   * brings it to this (fix of 17 Nov 2026). Step BE: the five other members beside pieceEdits, each when not empty; the
   * From 3ds Max panel reads a file only while this is not null (BE-8.3).
   */
  settled(): SettledFurniture | null;
  /** No more state callbacks or retries; requests already started (and a newest map queued behind them) still go out. */
  close(): void;
}

const copyBase = (b: SavedBase): SavedBase => baseOf(b);

/** The edits an outbox entry carries while they are unsaved: pieceEdits always (the dirty mark), the five when not empty. */
const entryEdits = (e: FurnitureEdits): Pick<UnsentEntry, 'pieceEdits' | 'kindEdits' | 'addedKinds' | 'addedBoxes' | 'lastAdded' | 'maxScenes'> =>
  ({ pieceEdits: copyEdits(e.pieceEdits ?? {}), ...moreOf(e) });

export function createHeightsSaver(deps: SaverDeps): HeightsSaverCore {
  const debounceMs = deps.debounceMs ?? SAVE_DEBOUNCE_MS;
  const retryDelays = deps.retryDelaysMs ?? RETRY_DELAYS_MS;
  let base: SavedBase = deps.unsent ? copyBase(deps.unsent.base) : deps.base ? copyBase(deps.base) : { revision: 0, heights: {} };
  let pending: HeightMap | null = null;  // the newest map not sent yet (or the one whose save failed)
  let unsaved: HeightMap | null = null;  // the newest map the API does not have yet (sent, waiting, or failed)
  // The tab's furniture edits as the viewer shows them: the outbox's unsaved ones, else the saved ones the page started
  // from (the page gives the viewer the same: ProjectVersionPage). Dirty while they hold a change of this tab not saved yet.
  const unsentEdits = deps.unsent?.pieceEdits !== undefined;
  let edits: FurnitureEdits = unsentEdits ? recordOf(deps.unsent) : recordOf(deps.base ?? base);
  let editsDirty = unsentEdits;
  let editsSeq = 0;                                  // + 1 per changeEdits: a save clears the dirty flag only if none came since
  // Every key this tab has known as an added kind (saved, sent, from the viewer or elsewhere): when the record no longer
  // has the kind (Ctrl+Z took it away), its height leaves the tab's heights, as the PUT would refuse it (heightsFor).
  const addedSeen = new Set<string>();
  const seeAdded = (...records: unknown[]) => { for (const r of records) for (const k of addedKindKeys(r)) addedSeen.add(k); };
  seeAdded(deps.base, deps.unsent, deps.unsent?.base, edits);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retries = 0;
  let conflicts = 0;
  let inFlight = false;
  let failed: { reason: string; retryable: boolean; unreachable: boolean } | null = null;
  let closed = false;
  let queuedInit: SendInit = {};                     // for the map queued behind a request in flight (a flush's keepalive)
  let state: SaverState = SAVED_STATE;

  const compute = (): SaverState => {
    const s: SaverState = timer !== null || inFlight ? { status: 'saving', reason: null }
      : failed !== null ? { status: 'error', reason: failed.reason, ...(failed.unreachable ? { unreachable: true } : {}) }
        : SAVED_STATE;
    return editsDirty ? { ...s, editsUnsaved: true } : s;
  };

  function emit() {
    const next = compute();
    if (next.status === state.status && next.reason === state.reason && !!next.unreachable === !!state.unreachable
      && !!next.editsUnsaved === !!state.editsUnsaved) return;
    state = next;
    if (!closed) deps.onState?.(state);
  }

  /** The outbox follows `unsaved` and the dirty edits (also after close: a keepalive that lands removes the entry). */
  function keep() {
    deps.onUnsent?.(unsaved || editsDirty ? {
      heights: { ...(unsaved ?? base.heights) },
      ...(editsDirty ? entryEdits(edits) : {}),
      base: copyBase(base),
      at: new Date().toISOString(),
    } : null);
  }

  /**
   * The viewer is told only while this saver is the page's (after close the page shows another version, or none): the
   * whole record (onRemoteFurniture), and the piece edits when they changed (onRemoteEdits, BX's).
   */
  function showEdits(next: FurnitureEdits, prev: FurnitureEdits) {
    if (closed) return;
    deps.onRemoteFurniture?.(copyFurnitureEdits(next));
    if (!sameEdits(next.pieceEdits ?? {}, prev.pieceEdits ?? {})) deps.onRemoteEdits?.(copyEdits(next.pieceEdits ?? {}));
  }

  /**
   * The tab's heights without those of added kinds its record no longer has (BE2's note, decision 4: the PUT refuses a
   * height of a kind that does not exist, 422 invalid_heights). The viewer's own map has none of them already.
   */
  function tidyHeights() {
    if (!pending) return;
    const kept = heightsFor(pending, editsDirty ? edits : recordOf(base), addedSeen);
    if (sameHeights(kept, pending)) return;
    if (unsaved === pending) unsaved = kept;
    pending = kept;
  }

  /**
   * Before a PUT with the tab's edits: an added box id or custom kind key the PUT would refuse as handed out before (not
   * in the saved record, at or below its counter: Ctrl+Z brought back a box whose delete is saved already; BE2's note,
   * decision 2) is minted again, and the viewer shown the record (and the heights, when a kind's key moved).
   */
  function remintNow() {
    const f = remintRefused(base, edits, pending ?? {});
    if (!Object.keys(f.renamed).length) return;
    const prev = edits;
    edits = f.edits;
    seeAdded(edits);
    showEdits(edits, prev);                          // the record first: a height reaches only a kind the viewer has
    if (pending && !sameHeights(pending, f.heights)) {
      if (unsaved === pending) unsaved = f.heights;
      pending = f.heights;
      if (!closed) deps.onRemote?.({ ...pending });
    }
  }

  function stopTimer() {
    if (timer !== null) { clearTimeout(timer); timer = null; }
  }
  function stopRetry() {
    if (retryTimer !== null) { clearTimeout(retryTimer); retryTimer = null; }
  }
  function scheduleRetry() {
    stopRetry();
    if (closed || !retryDelays.length) return;
    const delay = retryDelays[Math.min(retries, retryDelays.length - 1)]!;
    retries++;
    retryTimer = setTimeout(() => { retryTimer = null; if (failed?.retryable && !closed) send(); }, delay);
  }

  function send(init: SendInit = {}) {
    if (inFlight) {                                  // the completion sends the newest map
      if (init.keepalive) queuedInit = init;
      emit();
      return;
    }
    if (!pending) { emit(); return; }
    if (editsDirty) remintNow();                     // ids the PUT would refuse as handed out before: minted again
    tidyHeights();                                   // no height of an added kind the record no longer has
    const heights = pending;
    const sentEdits = editsDirty ? copyFurnitureEdits(edits) : undefined;   // only a change of this tab goes out (else `{heights}`)
    const sentSeq = editsSeq;
    pending = null;
    failed = null;
    stopRetry();
    inFlight = true;
    emit();
    let request: Promise<HeightOverrides>;
    try {
      const init2: SendInit = { ...init, ifRevision: base.revision };
      request = !sentEdits ? deps.put(heights, init2)
        : deletionOnly(sentEdits) && deletionOnly(base) ? deps.put(heights, init2, sentEdits.pieceEdits ?? {})
          : deps.put(heights, init2, sentEdits.pieceEdits ?? {}, moreBody(sentEdits));
    } catch (err) {
      request = Promise.reject(err);
    }
    const next = () => { const i = queuedInit; queuedInit = {}; send(i); };
    request.then(
      result => {
        inFlight = false;
        base = baseOf(result);
        seeAdded(base);
        retries = 0;
        conflicts = 0;
        if (unsaved === heights) unsaved = null;     // a newer map (or a merge) is still unsaved otherwise
        if (editsSeq === sentSeq) {                  // no newer edits from the viewer while this one was out
          const saved = recordOf(base);
          const shown = edits;
          editsDirty = false;
          edits = copyFurnitureEdits(saved);
          // the server closed or normalised what was sent, or kept edits made elsewhere: shown; the same: nothing
          if (!sameFurnitureEdits(saved, shown)) showEdits(saved, shown);
        }
        deps.onSaved?.(result, heights);
        keep();
        if (pending && timer === null) next();      // a newer map came while this one was in flight
        else emit();
      },
      err => {
        inFlight = false;
        const now = conflictOf(err);
        if (now && conflicts < MAX_CONFLICTS) {      // saved elsewhere since: this tab's changes over what is saved now
          conflicts++;
          const mine = pending ?? heights;
          const theirs = recordOf(now);
          // the furniture edits: this tab's own changes over theirs while dirty (the merged record is sent), else theirs
          const m = editsDirty ? mergeFurnitureEdits(recordOf(base), edits, theirs, mine) : null;
          const merged = mergeChanges(base.heights, m ? m.heights : mine, now.heights);
          const nextEdits = m ? m.edits : theirs;
          const prev = edits;
          const editsMoved = !sameFurnitureEdits(nextEdits, edits);
          edits = copyFurnitureEdits(nextEdits);
          base = baseOf(now);
          seeAdded(base, edits);
          pending = merged;
          unsaved = merged;
          stopTimer();
          // the record first (step BE): the viewer takes a height only for a kind it has (a merged-in added kind)
          if (editsMoved) showEdits(edits, prev);
          if (!closed) deps.onRemote?.({ ...merged });
          keep();
          next();
          return;
        }
        if (pending) {                               // a newer map supersedes the one that failed
          if (timer === null) next(); else emit();
          return;
        }
        pending = heights;                           // kept for Retry (and for a flush)
        failed = { reason: errorReason(err), retryable: isRetryable(err), unreachable: isUnreachable(err) };
        keep();
        if (failed.retryable) scheduleRetry();
        emit();
      },
    );
  }

  if (deps.unsent) {                                 // typed before, never saved: the tab's map, sent at once
    pending = { ...deps.unsent.heights };
    unsaved = pending;
    send();
  }

  /** A change from the viewer: the debounce (re)starts; after close it goes straight out. */
  function changed() {
    failed = null;
    stopRetry();
    stopTimer();
    keep();
    if (closed) { send(); return; }               // after close: no debounce, straight out
    timer = setTimeout(() => { timer = null; send(); }, debounceMs);
    emit();
  }

  return {
    get state() { return state; },
    get base() { return copyBase(base); },
    change(heights) {
      pending = { ...heights };
      unsaved = pending;
      changed();
    },
    changeEdits(pieceEdits, all) {
      edits = all !== undefined ? furnitureEditsOf(all) : withRemoved(edits, pieceEdits);
      seeAdded(edits);
      editsDirty = true;
      editsSeq++;
      if (!pending) pending = { ...(unsaved ?? base.heights) };   // the tab's latest heights go with them
      unsaved = pending;
      tidyHeights();                                 // an added kind gone (Ctrl+Z): its height goes too
      changed();
    },
    retry() {
      stopTimer();
      retries = 0;
      send();
    },
    retrySoon() {
      if (failed?.retryable && !inFlight && timer === null) send();
    },
    flush(init = {}) {
      stopTimer();
      if (pending) send(init);   // in flight: it goes right after the request in flight, with this init (keepalive)
      else emit();
    },
    adopt(saved) {
      // only newer heights: a refetch that started before this tab's own save can land after it with the revision before
      // (revisions only grow; a store reset by the seed's --reset-overrides meets this tab's next save as a 412 instead)
      if (saved.revision <= base.revision) return;
      if (unsaved || pending || inFlight || timer !== null || editsDirty) return;
      const was = base.heights;
      base = baseOf(saved);
      seeAdded(base);
      failed = null;
      // the record first (step BE): the viewer takes a height only for a kind it has (an added kind saved elsewhere)
      const theirs = recordOf(base);
      if (!sameFurnitureEdits(edits, theirs)) {
        const prev = edits;
        edits = copyFurnitureEdits(theirs);
        showEdits(edits, prev);
      }
      if (!sameHeights(was, base.heights) && !closed) deps.onRemote?.({ ...base.heights });
      emit();
    },
    settled() {
      if (unsaved || pending || inFlight || timer !== null || failed !== null || editsDirty) return null;
      return { heights: { ...base.heights }, pieceEdits: copyEdits(edits.pieceEdits ?? {}), ...moreOf(edits) };
    },
    close() {
      closed = true;
      stopRetry();
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ React hook

export type VersionPath = VersionKey;
/**
 * The PUT of one version: `pieceEdits` only while the tab's furniture edits are unsaved (the body is then
 * `{heights, pieceEdits}`); step BE: with `more` the body is `{heights, pieceEdits, ...more}` (every one of the five keys).
 */
export type PutHeights = (path: VersionPath, heights: HeightMap, init: SendInit, pieceEdits?: PieceEditMap, more?: MoreBody) => Promise<HeightOverrides>;

/** The PUT's body: `{heights}`, or `{heights, pieceEdits}` when the edits go too, or (step BE) with the five other keys. */
export const heightsBody = (heights: HeightMap, pieceEdits?: PieceEditMap, more?: MoreBody): HeightsUpdate =>
  (pieceEdits ? (more ? { heights, pieceEdits, ...more } : { heights, pieceEdits }) : { heights });

/** Whether a body may go as a keepalive request (at most KEEPALIVE_MAX_BYTES of JSON, UTF-8). */
export const keepaliveFits = (body: unknown): boolean => new TextEncoder().encode(JSON.stringify(body)).length <= KEEPALIVE_MAX_BYTES;

/**
 * The generated client's PUT (DESIGN.md 10.2), with If-Match: "<revision>" when the core gives one. A keepalive asked for
 * with a body over KEEPALIVE_MAX_BYTES goes as an ordinary request (the browser would refuse it).
 */
export const putHeights: PutHeights = async (path, heights, init, pieceEdits, more) => {
  const headers = init.ifRevision !== undefined ? { 'If-Match': `"${init.ifRevision}"` } : undefined;
  const body = heightsBody(heights, pieceEdits, more);
  const keepalive = init.keepalive && !keepaliveFits(body) ? undefined : init.keepalive;
  const { data } = await putFurnitureHeights({ path, body, throwOnError: true, keepalive, headers });
  return data;
};

/** One PUT of an unsaved record with the body the core would choose (BX's while both records hold deleted boxes only). */
function putRecord(put: PutHeights, path: VersionPath, heights: HeightMap, init: SendInit, edits: FurnitureEdits, base: SavedBase) {
  return deletionOnly(edits) && deletionOnly(base)
    ? put(path, heights, init, edits.pieceEdits ?? {})
    : put(path, heights, init, edits.pieceEdits ?? {}, moreBody(edits));
}

/**
 * After a save: the cached furniture heights and the version detail's overrides (the API's answer: the saved heights and
 * every furniture edit, so a viewer re-created from the cached detail starts from them); the project list is now stale.
 */
export function updateHeightCaches(queryClient: QueryClient, path: VersionPath, result: HeightOverrides): void {
  queryClient.setQueryData<HeightOverrides>(getFurnitureHeightsQueryKey({ path }), result);
  queryClient.setQueryData<VersionDetail>(getVersionQueryKey({ path }), old => (old ? { ...old, overrides: result } : old));
  void queryClient.invalidateQueries({ queryKey: listProjectsQueryKey() });
}

/** The versions a mounted saver looks after (sendUnsent leaves them to it). */
const claimed = new Map<string, number>();
const claimKey = (p: VersionKey) => `${p.projectId}:${p.version}`;
export const isClaimed = (p: VersionKey) => (claimed.get(claimKey(p)) ?? 0) > 0;

export interface HeightsSaver {
  state: SaverState;
  /** Give it the viewer's heightschange maps (stable identity). */
  change: (heights: HeightMap) => void;
  /** Give it the viewer's boxeschange maps and (step BE) the event's whole record (stable identity). */
  changeEdits: (pieceEdits: PieceEditMap, edits?: FurnitureEdits) => void;
  /** Re-send the newest map (stable identity). */
  retry: () => void;
  /** Send a debounced map now, e.g. before a download that carries the saved heights (stable identity). */
  flush: () => void;
  /** The saved heights as the API has them now (a refetch): see HeightsSaverCore.adopt (stable identity). */
  adopt: (saved: SavedNow) => void;
  /** What the tab shows when nothing is unsaved, else null: see HeightsSaverCore.settled (stable identity). */
  settled: () => SettledFurniture | null;
  /** Step BE: the saved revision the tab's state is based on (the From 3ds Max panel's check, BE-8.3; stable identity). */
  revision: () => number;
}

export interface HeightsSaverOptions {
  /** Tests: a stable put (a new one each render would restart the saver every render). */
  put?: PutHeights;
  debounceMs?: number;
  retryDelaysMs?: readonly number[];
  /** The saved heights the page shows (version detail overrides), read when the version's saver starts. */
  base?: SavedNow;
  /** The tab's heights changed without the viewer typing them: the page shows them (viewer.setHeights). */
  onRemote?: (heights: HeightMap) => void;
  /** The tab's deleted boxes changed without the viewer changing them: the page shows them (viewer.setPieceEdits). */
  onRemoteEdits?: (pieceEdits: PieceEditMap) => void;
  /** Step BE: the tab's furniture edits changed without the viewer making them: the page shows them (viewer.setFurnitureEdits). */
  onRemoteFurniture?: (edits: FurnitureEdits) => void;
}

/** The heights saver of one version. */
export function useHeightsSaver(projectId: string, version: number, opts: HeightsSaverOptions = {}): HeightsSaver {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SaverState>(SAVED_STATE);
  const coreRef = useRef<HeightsSaverCore | null>(null);
  const put = opts.put ?? putHeights;
  const debounceMs = opts.debounceMs ?? SAVE_DEBOUNCE_MS;
  const retryDelaysMs = opts.retryDelaysMs ?? RETRY_DELAYS_MS;
  const remote = useEffectEvent((heights: HeightMap) => opts.onRemote?.(heights));
  const remoteEdits = useEffectEvent((pieceEdits: PieceEditMap) => opts.onRemoteEdits?.(pieceEdits));
  const remoteFurniture = useEffectEvent((edits: FurnitureEdits) => opts.onRemoteFurniture?.(edits));
  const startBase = useEffectEvent((): SavedBase => (opts.base ? baseOf(opts.base) : { revision: 0, heights: {} }));

  useEffect(() => {
    const path: VersionPath = { projectId, version };
    const key = claimKey(path);
    claimed.set(key, (claimed.get(key) ?? 0) + 1);
    const core = createHeightsSaver({
      debounceMs,
      retryDelaysMs,
      base: startBase(),
      unsent: readUnsent(path),
      put: (heights, init, pieceEdits, more) => (!pieceEdits ? put(path, heights, init)
        : more ? put(path, heights, init, pieceEdits, more) : put(path, heights, init, pieceEdits)),
      onSaved: result => updateHeightCaches(queryClient, path, result),
      onState: setState,
      onRemote: heights => remote(heights),
      onRemoteEdits: pieceEdits => remoteEdits(pieceEdits),
      onRemoteFurniture: edits => remoteFurniture(edits),
      onUnsent: entry => writeUnsent(path, entry),
    });
    coreRef.current = core;
    setState(core.state);
    const onPageHide = () => core.flush({ keepalive: true });
    const onBack = () => core.retrySoon();
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onBack);
    window.addEventListener('focus', onBack);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('online', onBack);
      window.removeEventListener('focus', onBack);
      core.flush({ keepalive: true });
      core.close();
      const n = (claimed.get(key) ?? 1) - 1;
      if (n > 0) claimed.set(key, n); else claimed.delete(key);
      if (coreRef.current === core) coreRef.current = null;
    };
  }, [projectId, version, queryClient, put, debounceMs, retryDelaysMs]);

  const change = useCallback((heights: HeightMap) => { coreRef.current?.change(heights); }, []);
  const changeEdits = useCallback((pieceEdits: PieceEditMap, edits?: FurnitureEdits) => { coreRef.current?.changeEdits(pieceEdits, edits); }, []);
  const retry = useCallback(() => { coreRef.current?.retry(); }, []);
  const flush = useCallback(() => { coreRef.current?.flush(); }, []);
  const adopt = useCallback((saved: SavedNow) => { coreRef.current?.adopt(saved); }, []);
  const settled = useCallback(() => coreRef.current?.settled() ?? null, []);
  const revision = useCallback(() => coreRef.current?.base.revision ?? 0, []);
  return { state, change, changeEdits, retry, flush, adopt, settled, revision };
}

// ------------------------------------------------------------------------------------------------------- other versions

/**
 * Sends the unsaved map of a version that is not on screen (the outbox entry of a tab that left it, closed or reloaded
 * while the API did not answer), with If-Match and the same merge as the saver (the furniture edits too, when the entry
 * carries them). Resolves true once the API has it (the entry is then removed), false while it cannot (the entry stays
 * for the next try).
 */
export async function sendUnsent(path: VersionKey, entry: UnsentEntry, put: PutHeights, queryClient: QueryClient): Promise<boolean> {
  let base = entry.base, heights = entry.heights;
  let edits = entry.pieceEdits !== undefined ? recordOf(entry) : undefined;
  const known = new Set([...addedKindKeys(entry), ...addedKindKeys(entry.base)]);
  for (let i = 0; i < MAX_CONFLICTS; i++) {
    try {
      const init: SendInit = { ifRevision: base.revision };
      if (edits) {                                        // as the saver: ids the PUT would refuse as handed out before
        const f = remintRefused(base, edits, heights);
        edits = f.edits;
        heights = f.heights;
      }
      heights = heightsFor(heights, edits ?? recordOf(base), known);   // no height of an added kind the record lacks
      const result = await (edits ? putRecord(put, path, heights, init, edits, base) : put(path, heights, init));
      if (!isClaimed(path)) writeUnsent(path, null);      // a saver that opened meanwhile keeps its own entry
      updateHeightCaches(queryClient, path, result);
      return true;
    } catch (err) {
      const now = conflictOf(err);
      if (!now) return false;
      let mine = heights;
      if (edits) {
        const m = mergeFurnitureEdits(recordOf(base), edits, recordOf(now), heights);
        edits = m.edits;
        mine = m.heights;
      }
      heights = mergeChanges(base.heights, mine, now.heights);
      base = baseOf(now);
      for (const k of [...addedKindKeys(base), ...addedKindKeys(edits)]) known.add(k);
      if (!isClaimed(path)) writeUnsent(path, { heights, ...(edits ? entryEdits(edits) : {}), base, at: new Date().toISOString() });
    }
  }
  return false;
}

/**
 * Sends every unsaved map of a version not on screen (main.tsx): a little after start-up, whenever the window comes back
 * online or into focus, and every 30 s while there is one. Returns the stop function.
 */
export function startUnsentSender(queryClient: QueryClient, put: PutHeights = putHeights): () => void {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      for (const { path, entry } of allUnsent()) if (!isClaimed(path)) await sendUnsent(path, entry, put, queryClient);
    } finally {
      running = false;
    }
  };
  const go = () => { void run(); };
  const first = setTimeout(go, 1_000);
  const every = setInterval(go, 30_000);
  window.addEventListener('online', go);
  window.addEventListener('focus', go);
  return () => {
    clearTimeout(first);
    clearInterval(every);
    window.removeEventListener('online', go);
    window.removeEventListener('focus', go);
  };
}
