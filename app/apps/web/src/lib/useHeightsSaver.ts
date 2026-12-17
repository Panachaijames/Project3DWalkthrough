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
// `removed` only (the server's body rule, BE-7.1). A box Ctrl+Z brings back after its delete was saved goes back under
// its own id: the API takes an id the saved record once held when the PUT's If-Match names the saved revision (the review
// BER's decision on BE-GAPS 4 item 1, BE1's way; it was minted again here before, which cleared the viewer's undo stack);
// and a height of an added kind the record no longer has (Ctrl+Z took the kind away) leaves the tab's heights, as the
// PUT would refuse it (heightsFor).
//
// Step FV (docs/fv/FV-DESIGN.md FV-4, FV-5; work order M2b), the same core for the scene edits (lib/sceneEdits.ts): the viewer's
// `scenechange` (a colour per kind of structure, the saved views) goes to changeScene. They are not furniture edits (not on
// the furniture's undo stack, not in FurnitureEdits) but travel in the same PUT after the same debounce, the same outbox
// entry (`scene`: the tab's looks and views while unsaved; `baseScene`: the saved ones it was typed over), the same 412 merge
// (mergeScene: looks per group, views per id, this tab's own changes over theirs, read from the 412's details) and the same
// adopt; `looks` / `views` are in the body only while this tab or the saved record has some ({} / [] clears), so a body
// without scene edits stays what it was. A scene-only change leaves the heights and the furniture edits as they are, and the
// other way round. Whenever the tab's scene edits become something the viewer did not make (a merge, a takeover, the server's
// answer), onRemoteScene shows them (viewer.setSceneEdits: plain, no event back, no save loop). A version without furniture
// takes the same save: `{heights: {}, looks?, views?}`, no furniture member.
// Work order M3c (FV-3.4, FV-3.8): `finishes` and `light` join looks and views in every one of those paths (the lenient read is
// the viewer package's finishesOf / lightOf). The body carries each as an object when the tab has it and as an explicit `null`
// when the tab has none and the saved record has one (the removal: finishes off, light "as built"); else the key is left out.
// The 412 merge keeps this tab's own room entries (by floor and point), face entries (by floor, point and normal) and its light
// over the newer record; the outbox entry's `scene` and `baseScene` carry both members, a removal included.
// Work order M6b (FV-3.7, docs/contract-issues/FV5.md part 2 decision 5): `lightKindEdits` (staff's colour, name and height of a
// kind of light fitting, edited in the viewer's legend) is the fifth scene member, in the same paths (lenient read through the
// viewer's lightKindEditsOf, an object or an explicit `null` in the body, a 412 merge per kind key, the outbox entry). Every
// member of the viewer's `scenechange` edits is the saver's now, so a light-fitting edit is saved like a wall colour.
//
// createHeightsSaver is the framework-free core (unit-tested with fake timers); useHeightsSaver wires it into React.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { FurnitureEdits, HeightMap, PieceEditMap, SceneEdits } from '@walkthrough/viewer';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  getFurnitureHeightsQueryKey,
  getVersionQueryKey,
  listProjectsQueryKey,
} from '../api/generated/@tanstack/react-query.gen';
import { putFurnitureHeights } from '../api/generated/sdk.gen';
import type { HeightOverrides, HeightsUpdate, VersionDetail } from '../api/generated/types.gen';
import { ApiError, conflictOf, isRetryable, isUnreachable } from '../api/client';
import { errorReason } from './format';
import {
  addedKindKeys, copyFurnitureEdits, deletionOnly, furnitureEditsOf, heightsFor, mergeFurnitureEdits, moreBody, moreOf,
  sameFurnitureEdits, withRemoved, type MoreBody,
} from './furnitureEdits';
import {
  allUnsent, baseOf, copyEdits, mergeChanges, readUnsent, recordOf, sameEdits, sameHeights, UNSENT_PREFIX, writeUnsent,
  type SavedBase, type UnsentEntry, type VersionKey,
} from './heightsOutbox';
import { hasScene, mergeScene, sameScene, sceneBody, sceneEditsOf, type SceneBody } from './sceneEdits';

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
type SavedNow = Pick<HeightOverrides, 'revision' | 'heights' | 'pieceEdits' | 'kindEdits' | 'addedKinds' | 'addedBoxes' | 'lastAdded' | 'maxScenes' | 'looks' | 'views' | 'finishes' | 'light' | 'lightKindEdits'>;

/**
 * Step FV (M2b, M3c): the scene edits an outbox entry carries beside the furniture record (heightsOutbox.ts does not read them:
 * this module writes and reads them on the same stored entry).
 */
export interface SceneEntry {
  /** The tab's looks, views, finishes, light and light-kind edits, present only while they are unsaved ({} then: everything taken away). */
  scene?: SceneEdits;
  /** The saved looks, views, finishes, light and light-kind edits the entry was typed over (the merge's base), present only when there are some. */
  baseScene?: SceneEdits;
}
/** An outbox entry with its scene edits. */
export type SaverEntry = UnsentEntry & SceneEntry;

/** What the tab shows when nothing is unsaved (settled): the heights, the piece edits and the five other members. */
export type SettledFurniture = { heights: HeightMap; pieceEdits: PieceEditMap } & Omit<FurnitureEdits, 'pieceEdits'>;

export interface SaverDeps {
  /**
   * One PUT: `pieceEdits` is given only while the tab's furniture edits are unsaved (else the body is `{heights}`); step
   * BE: `more` (the five other members, every one present) only when the tab's edits or the saved ones hold more than
   * deleted boxes (else the body is BX's `{heights, pieceEdits}`).
   */
  put(heights: HeightMap, init: SendInit, pieceEdits?: PieceEditMap, more?: MoreBody, scene?: SceneBody): Promise<HeightOverrides>;
  /** The saved heights the page started from (the version detail's overrides). Default: none saved (revision 0). */
  base?: SavedBase;
  /** Step FV: the saved looks, views, finishes and light the page started from (the version detail's overrides). Default: none. */
  baseScene?: SceneEdits;
  /** A map typed before and never saved (the outbox): it is the tab's map from the start and goes out at once. */
  unsent?: SaverEntry | null;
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
  /**
   * Step FV: the tab's looks, views, finishes and light became these without the viewer making them (a merge, a takeover, the
   * server's answer): show them (viewer.setSceneEdits, plain: no event back). Never after close(); called only when they changed.
   */
  onRemoteScene?(edits: SceneEdits): void;
  /** The newest unsaved map and its base, or null once the API has it (the outbox). Also called after close(). */
  onUnsent?(entry: SaverEntry | null): void;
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
  /**
   * Step FV: new scene edits from the viewer (scenechange: the looks, views, finishes, light and lightKindEdits of the event's
   * `edits`), sent with the same debounce. An event that leaves the tab's five as they are is ignored while none of this tab's
   * are unsaved.
   */
  changeScene(edits: SceneEdits): void;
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
  /** Step FV: the looks, views, finishes and light this tab shows, when nothing is unsaved (as settled); else null. */
  settledScene(): SceneEdits | null;
  /** No more state callbacks or retries; requests already started (and a newest map queued behind them) still go out. */
  close(): void;
}

const copyBase = (b: SavedBase): SavedBase => baseOf(b);

/** The edits an outbox entry carries while they are unsaved: pieceEdits always (the dirty mark), the others (step FV's modelChoices too) when not empty. */
const entryEdits = (e: FurnitureEdits): Pick<UnsentEntry, 'pieceEdits' | 'kindEdits' | 'addedKinds' | 'addedBoxes' | 'lastAdded' | 'maxScenes' | 'modelChoices'> =>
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
  // Step FV: the tab's looks and views as the viewer shows them (the outbox's unsaved ones, else the saved ones the page
  // started from), the saved ones this tab's revision stands for, and the same dirty flag and counter as the edits'.
  const sceneUnsent = deps.unsent?.scene !== undefined;
  let baseScene: SceneEdits = sceneEditsOf(deps.unsent ? deps.unsent.baseScene : deps.baseScene);
  let scene: SceneEdits = sceneEditsOf(sceneUnsent ? deps.unsent!.scene : deps.baseScene);
  let sceneDirty = sceneUnsent;
  let sceneSeq = 0;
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
    deps.onUnsent?.(unsaved || editsDirty || sceneDirty ? {
      heights: { ...(unsaved ?? base.heights) },
      ...(editsDirty ? entryEdits(edits) : {}),
      ...(sceneDirty ? { scene: sceneEditsOf(scene) } : {}),
      ...(hasScene(baseScene) ? { baseScene: sceneEditsOf(baseScene) } : {}),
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

  /** The viewer is told of looks and views it did not make, only when they differ from what it shows (step FV). */
  function showScene(next: SceneEdits, prev: SceneEdits) {
    if (closed || sameScene(next, prev)) return;
    deps.onRemoteScene?.(sceneEditsOf(next));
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

  /**
   * FVR R3-2: nothing to save: the tab's furniture edits are not dirty, its looks and views are the saved ones (a change
   * undone within the debounce) and the heights are the saved ones. The body would be `{heights}` or an empty scene: the API
   * answers a version without furniture 404 `no_furniture` to it, and the outbox entry would stay for ever.
   */
  function nothingToSend(heights: HeightMap): boolean {
    return !editsDirty && (!sceneDirty || sameScene(scene, baseScene)) && sameHeights(heights, base.heights);
  }

  function send(init: SendInit = {}) {
    if (inFlight) {                                  // the completion sends the newest map
      if (init.keepalive) queuedInit = init;
      emit();
      return;
    }
    if (!pending) { emit(); return; }
    tidyHeights();                                   // no height of an added kind the record no longer has
    if (nothingToSend(pending)) {                    // FVR R3-2: a PUT with nothing in it (a version without furniture answers 404)
      pending = null;
      unsaved = null;
      sceneDirty = false;
      scene = sceneEditsOf(baseScene);
      failed = null;
      stopRetry();
      keep();
      emit();
      return;
    }
    const heights = pending;
    const sentEdits = editsDirty ? copyFurnitureEdits(edits) : undefined;   // only a change of this tab goes out (else `{heights}`)
    const sentSeq = editsSeq;
    const sentScene = sceneDirty ? sceneBody(scene, baseScene) : undefined;   // only a change of this tab goes out (step FV)
    const sentSceneSeq = sceneSeq;
    pending = null;
    failed = null;
    stopRetry();
    inFlight = true;
    emit();
    let request: Promise<HeightOverrides>;
    try {
      const init2: SendInit = { ...init, ifRevision: base.revision };
      const pe = sentEdits ? (sentEdits.pieceEdits ?? {}) : undefined;
      const more = sentEdits && !(deletionOnly(sentEdits) && deletionOnly(base)) ? moreBody(sentEdits, base) : undefined;
      request = sentScene ? deps.put(heights, init2, pe, more, sentScene)       // the argument lists below are those of before step FV
        : more ? deps.put(heights, init2, pe, more)
          : pe ? deps.put(heights, init2, pe)
            : deps.put(heights, init2);
    } catch (err) {
      request = Promise.reject(err);
    }
    const next = () => { const i = queuedInit; queuedInit = {}; send(i); };
    request.then(
      result => {
        inFlight = false;
        base = baseOf(result);
        baseScene = sceneEditsOf(result);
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
        if (sceneSeq === sentSceneSeq) {             // no newer looks or views from the viewer while this one was out
          const shown = scene;
          sceneDirty = false;
          scene = sceneEditsOf(baseScene);
          showScene(baseScene, shown);               // the server's answer means something else (or others saved): shown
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
          // step FV: the looks and views of the 412's details; this tab's own over theirs while dirty, else theirs
          const theirsScene = sceneEditsOf(err instanceof ApiError ? err.details : null);
          const prevScene = scene;
          scene = sceneDirty ? mergeScene(baseScene, scene, theirsScene) : theirsScene;
          baseScene = theirsScene;
          const editsMoved = !sameFurnitureEdits(nextEdits, edits);
          edits = copyFurnitureEdits(nextEdits);
          base = baseOf(now);
          seeAdded(base, edits);
          pending = merged;
          unsaved = merged;
          stopTimer();
          // the record first (step BE): the viewer takes a height only for a kind it has (a merged-in added kind)
          if (editsMoved) showEdits(edits, prev);
          showScene(scene, prevScene);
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
    changeScene(next) {
      const s = sceneEditsOf(next);
      if (!sceneDirty && sameScene(s, scene)) return;   // nothing changed against what the tab holds (an event that repeats it)
      scene = s;
      sceneDirty = true;
      sceneSeq++;
      if (!pending) pending = { ...(unsaved ?? base.heights) };   // the tab's latest heights go with them
      unsaved = pending;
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
      if (unsaved || pending || inFlight || timer !== null || editsDirty || sceneDirty) return;
      const was = base.heights;
      base = baseOf(saved);
      seeAdded(base);
      failed = null;
      const theirsScene = sceneEditsOf(saved);          // step FV: looks and views saved elsewhere are shown
      baseScene = theirsScene;
      if (!sameScene(scene, theirsScene)) {
        const prevScene = scene;
        scene = sceneEditsOf(theirsScene);
        showScene(scene, prevScene);
      }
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
      if (unsaved || pending || inFlight || timer !== null || failed !== null || editsDirty || sceneDirty) return null;
      return { heights: { ...base.heights }, pieceEdits: copyEdits(edits.pieceEdits ?? {}), ...moreOf(edits) };
    },
    settledScene() {
      if (unsaved || pending || inFlight || timer !== null || failed !== null || editsDirty || sceneDirty) return null;
      return sceneEditsOf(scene);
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
export type PutHeights = (path: VersionPath, heights: HeightMap, init: SendInit, pieceEdits?: PieceEditMap, more?: MoreBody, scene?: SceneBody) => Promise<HeightOverrides>;

/**
 * The PUT's body: `{heights}`, or `{heights, pieceEdits}` when the edits go too, or (step BE) with the five other keys.
 * Step FV: `scene` (sceneBody: `looks`, `views`, `finishes`, `light` and / or `lightKindEdits`, each only when there is
 * something to say; the last three as an explicit `null` for a removal) goes beside them.
 */
export const heightsBody = (heights: HeightMap, pieceEdits?: PieceEditMap, more?: MoreBody, scene?: SceneBody): HeightsUpdate => {
  const body: HeightsUpdate = pieceEdits ? (more ? { heights, pieceEdits, ...more } : { heights, pieceEdits }) : { heights };
  return scene ? { ...body, ...scene } : body;
};

/** Whether a body may go as a keepalive request (at most KEEPALIVE_MAX_BYTES of JSON, UTF-8). */
export const keepaliveFits = (body: unknown): boolean => new TextEncoder().encode(JSON.stringify(body)).length <= KEEPALIVE_MAX_BYTES;

/**
 * The generated client's PUT (DESIGN.md 10.2), with If-Match: "<revision>" when the core gives one. A keepalive asked for
 * with a body over KEEPALIVE_MAX_BYTES goes as an ordinary request (the browser would refuse it).
 */
export const putHeights: PutHeights = async (path, heights, init, pieceEdits, more, scene) => {
  const headers = init.ifRevision !== undefined ? { 'If-Match': `"${init.ifRevision}"` } : undefined;
  const body = heightsBody(heights, pieceEdits, more, scene);
  const keepalive = init.keepalive && !keepaliveFits(body) ? undefined : init.keepalive;
  const { data } = await putFurnitureHeights({ path, body, throwOnError: true, keepalive, headers });
  return data;
};

/** One PUT of an unsaved record with the body the core would choose (BX's while both records hold deleted boxes only). */
function putRecord(put: PutHeights, path: VersionPath, heights: HeightMap, init: SendInit, edits: FurnitureEdits, base: SavedBase, scene?: SceneBody) {
  const more = deletionOnly(edits) && deletionOnly(base) ? undefined : moreBody(edits, base);
  return scene ? put(path, heights, init, edits.pieceEdits ?? {}, more, scene)
    : more ? put(path, heights, init, edits.pieceEdits ?? {}, more)
      : put(path, heights, init, edits.pieceEdits ?? {});
}

// ------------------------------------------------------------------------------------- the stored scene (step FV, M2b)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The scene members of a stored outbox entry's text (heightsOutbox.ts reads the furniture record only and drops these):
 * `scene` when the entry has it (an object: the tab's unsaved scene edits, {} included), `baseScene` when it has some.
 */
export function sceneOfEntryText(raw: string | null): SceneEntry {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (!isRecord(v)) return {};
    const out: SceneEntry = {};
    if (isRecord(v.scene)) out.scene = sceneEditsOf(v.scene);
    const base = sceneEditsOf(v.baseScene);
    if (hasScene(base)) out.baseScene = base;
    return out;
  } catch {
    return {};
  }
}

const unsentKey = (p: VersionKey) => `${UNSENT_PREFIX}${p.projectId}:${p.version}`;

/** The scene members stored with a version's outbox entry ({} without one, or when this browser's storage cannot be read). */
function storedScene(p: VersionKey): SceneEntry {
  try { return typeof localStorage === 'undefined' ? {} : sceneOfEntryText(localStorage.getItem(unsentKey(p))); } catch { return {}; }
}

/** The outbox entry of a version with its scene edits (readUnsent drops them); null without a valid entry. */
export function readUnsentWithScene(p: VersionKey): SaverEntry | null {
  const entry = readUnsent(p);
  return entry ? { ...entry, ...storedScene(p) } : null;
}

/** The looks, views, finishes and light an outbox entry holds unsaved (the viewer starts with them), or undefined: none unsaved. */
export function readUnsentScene(p: VersionKey): SceneEdits | undefined {
  return readUnsentWithScene(p)?.scene;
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
  /** Step FV: give it the viewer's scenechange edits (looks, views, finishes, light and light-kind edits; stable identity). */
  changeScene: (edits: SceneEdits) => void;
  /** Re-send the newest map (stable identity). */
  retry: () => void;
  /** Send a debounced map now, e.g. before a download that carries the saved heights (stable identity). */
  flush: () => void;
  /** The saved heights as the API has them now (a refetch): see HeightsSaverCore.adopt (stable identity). */
  adopt: (saved: SavedNow) => void;
  /** What the tab shows when nothing is unsaved, else null: see HeightsSaverCore.settled (stable identity). */
  settled: () => SettledFurniture | null;
  /** Step FV: the looks, views, finishes and light the tab shows when nothing is unsaved, else null (stable identity). */
  settledScene: () => SceneEdits | null;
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
  /** Step FV: the tab's looks, views, finishes or light changed without the viewer making them: the page shows them (viewer.setSceneEdits). */
  onRemoteScene?: (edits: SceneEdits) => void;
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
  const remoteScene = useEffectEvent((edits: SceneEdits) => opts.onRemoteScene?.(edits));
  const startBase = useEffectEvent((): SavedBase => (opts.base ? baseOf(opts.base) : { revision: 0, heights: {} }));
  const startScene = useEffectEvent((): SceneEdits => sceneEditsOf(opts.base));

  useEffect(() => {
    const path: VersionPath = { projectId, version };
    const key = claimKey(path);
    claimed.set(key, (claimed.get(key) ?? 0) + 1);
    const core = createHeightsSaver({
      debounceMs,
      retryDelaysMs,
      base: startBase(),
      baseScene: startScene(),
      unsent: readUnsentWithScene(path),
      put: (heights, init, pieceEdits, more, scene) => (scene ? put(path, heights, init, pieceEdits, more, scene)
        : !pieceEdits ? put(path, heights, init)
          : more ? put(path, heights, init, pieceEdits, more) : put(path, heights, init, pieceEdits)),
      onSaved: result => updateHeightCaches(queryClient, path, result),
      onState: setState,
      onRemote: heights => remote(heights),
      onRemoteEdits: pieceEdits => remoteEdits(pieceEdits),
      onRemoteFurniture: edits => remoteFurniture(edits),
      onRemoteScene: edits => remoteScene(edits),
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
  const changeScene = useCallback((edits: SceneEdits) => { coreRef.current?.changeScene(edits); }, []);
  const retry = useCallback(() => { coreRef.current?.retry(); }, []);
  const flush = useCallback(() => { coreRef.current?.flush(); }, []);
  const adopt = useCallback((saved: SavedNow) => { coreRef.current?.adopt(saved); }, []);
  const settled = useCallback(() => coreRef.current?.settled() ?? null, []);
  const settledScene = useCallback(() => coreRef.current?.settledScene() ?? null, []);
  const revision = useCallback(() => coreRef.current?.base.revision ?? 0, []);
  return { state, change, changeEdits, changeScene, retry, flush, adopt, settled, settledScene, revision };
}

// ------------------------------------------------------------------------------------------------------- other versions

/**
 * Sends the unsaved map of a version that is not on screen (the outbox entry of a tab that left it, closed or reloaded
 * while the API did not answer), with If-Match and the same merge as the saver (the furniture edits too, when the entry
 * carries them). Resolves true once the API has it (the entry is then removed), false while it cannot (the entry stays
 * for the next try).
 */
export async function sendUnsent(path: VersionKey, entry: SaverEntry, put: PutHeights, queryClient: QueryClient): Promise<boolean> {
  let base = entry.base, heights = entry.heights;
  let edits = entry.pieceEdits !== undefined ? recordOf(entry) : undefined;
  let scene = entry.scene !== undefined ? sceneEditsOf(entry.scene) : undefined;     // step FV: the unsaved looks and views
  let baseScene = sceneEditsOf(entry.baseScene);
  const known = new Set([...addedKindKeys(entry), ...addedKindKeys(entry.base)]);
  for (let i = 0; i < MAX_CONFLICTS; i++) {
    try {
      const init: SendInit = { ifRevision: base.revision };
      heights = heightsFor(heights, edits ?? recordOf(base), known);   // no height of an added kind the record lacks
      if (!edits && (!scene || sameScene(scene, baseScene)) && sameHeights(heights, base.heights)) {   // FVR R3-2: nothing in it
        if (!isClaimed(path)) writeUnsent(path, null);
        return true;
      }
      const body = scene ? sceneBody(scene, baseScene) : undefined;
      const result = await (edits ? putRecord(put, path, heights, init, edits, base, body)
        : body ? put(path, heights, init, undefined, undefined, body) : put(path, heights, init));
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
      const theirsScene = sceneEditsOf(err instanceof ApiError ? err.details : null);
      if (scene) scene = mergeScene(baseScene, scene, theirsScene);
      baseScene = theirsScene;
      for (const k of [...addedKindKeys(base), ...addedKindKeys(edits)]) known.add(k);
      if (!isClaimed(path)) {
        writeUnsent(path, {
          heights, ...(edits ? entryEdits(edits) : {}), ...(scene ? { scene } : {}), ...(hasScene(baseScene) ? { baseScene } : {}), base,
          at: new Date().toISOString(),
        });
      }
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
      for (const { path, entry } of allUnsent()) if (!isClaimed(path)) await sendUnsent(path, { ...entry, ...storedScene(path) }, put, queryClient);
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
