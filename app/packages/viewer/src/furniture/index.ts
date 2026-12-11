// installFurniture: the port of furniture/furniture_boxes.js (DESIGN.md 5.6, 11.2, 11.5, 12, 13). Owner: builder C; step BE:
// the viewer step BE1.
//   One coloured box per piece (boxes.ts), a legend with a height text box per kind (legend.ts), Walk stopped by the boxes
//   (Ghost is not), the doorways rule, the hover label in Orbit (hover.ts), the family list as CSV (logic.ts), the typed
//   heights and the doorways tick kept per browser (storage.ts). Returns null when the model has no furniture (nothing added).
// Heights. The starting heights are the model's, then project.heights (the saved ones) over them, then (furnitureHeights
// 'local' only) what this browser stored; Reset goes back to the model's in the staff app ('host') and to the starting
// heights, the file's own, in the offline file ('local'; fix step). Every change goes out on bus
// 'furniture' with its source ('typed', 'reset', 'api' = setHeights, 'tick' = the show / stops / doorways ticks); viewer.ts
// turns only 'typed' and 'reset' into the public heightschange.
// Leniency (DESIGN.md 5.6): a piece whose kind or floor is unknown is left out with a warning; a piece whose `on` names no
// piece stands on its kind's base; approach ids are kept as they are; a kind's count is ignored (the legend counts pieces).
// Deleted boxes (docs/boxes/DESIGN.md 2.4 - 2.8; step BX). A deleted box keeps its mesh and its item: it is hidden, never a
// collider, out of its floor's 'late' list, out of the CSV and out of its kind's count; what stands on it goes with it.
// Step BE (docs/boxes/BE-DESIGN.md BE-9.1): the state is the derived view (effective.ts) of the model and the record (the
//   project's pieceEdits, kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes, read leniently: the live record). ONE
//   change function, `change(next, source)`, takes a whole new record, derives it and applies only what changed: a box's
//   kind (its materials, its legend row), place, floor (its group, 'late' list, colliders), support (its underside),
//   deleted or back, an added box made or gone; a kind's label and colour; then the legend, the doorways tick, bus 'pieces'
//   with the whole record (`edits`) and the deleted boxes (`pieceEdits`, BX's map), and the module's listeners. Sources:
//   'removed' (a delete), 'restored' (a restore), 'edited' (any other edit made in the viewer, and the host's undoable
//   setFurnitureEdits), 'api' (the host's plain setFurnitureEdits / setPieceEdits). Every step of the visit is one undo
//   entry holding the record before it ({before}); Ctrl+Z puts it back (the counter lastAdded never goes down). The host's
//   plain set clears the stack only when the edits really change (BX's setPieceEdits always did, and still does).
//   With options.editBoxes (the staff app's version page) the boxes are edited on screen (select.ts, the card, move.ts,
//   frame.ts, add.ts, the legend's rename and palette); without it there is no control, and the legend is the live kinds.
// Step FV1 (docs/fv/FV-DESIGN.md FV-2.5, FV-2.6; docs/contract-issues/FV1.md): the record carries `modelChoices`
//   (canonicalChoices); chooseModel / flipModels write them, one undo step each; the model layer (models/index.ts) reads
//   this module's state through `furnitureHooks` (never exported from the package) and follows every placing (onPlaced);
//   budget() is the triangle line (FV-2.1 item 6).
import type { BufferGeometry, Material, Object3D } from 'three';
import type {
  AddedBox, AddedKind, BuiltModel, EffectiveKind, EffectivePiece, FurnitureApi, FurnitureBudget, FurnitureEdits, FurnitureKindView,
  FurniturePiece, FurniturePieceView, HeightMap, InstallFurniture, ModelChoices, NewBox, PieceEdit, PieceEditMap, PlaceChange,
  ViewerContext,
} from '../contracts';
import { familyForm } from '../models/resolve';
import { builtinKind, DEFAULT_ADD_KIND } from './builtin';
import { dropBox, makeBox, makeBoxKit, makeKindLook, paintKind, placeBox, restoreLook, setFloorOf, setKindOf, setRemoved, syncKind } from './boxes';
import { FURNITURE_CSS } from './css';
import {
  MAX_ADDED_BOXES, MAX_ADDED_KINDS, MAX_LABEL, MAX_NAME, canonicalEdits, copyEdits, derive, goodChoice, goodColour, goodText,
  maxCounters, nextAddedId, nextCustomKey, normalisePlace, pyStrip, sameEdits, type Derived,
} from './effective';
import { installHover } from './hover';
import { makeLegend } from './legend';
import { MAX_H, MIN_H, closeRemoved, csvFileName, furnitureCsv, groupsOf, heightFromData, stopsWalk, undersideOf, wholeMm } from './logic';
import { makePicker } from './pick';
import { installPreview } from './preview';
import { installSelect } from './select';
import { loadStored, readStoredState, saveStored, writeStoredState } from './storage';
import type { DryRun, EditEvent, FurnitureState, ItemState, KindState, LegendActions, UndoEntry } from './types';

const hasOwn = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The triangle budget (FV-2.1 item 6): amber from 1.5 M, red above. */
export const TRIANGLE_LIMIT = 2_000_000;

/** Step FV1: what the model layer reads of this module, by viewer context (set by installFurniture). */
export const furnitureHooks = new WeakMap<ViewerContext, FurnitureState>();

/** The record of a project: its furniture edits as given (read leniently by canonicalEdits). */
const recordOf = (p: { [k: string]: unknown }): unknown => ({
  pieceEdits: p.pieceEdits, kindEdits: p.kindEdits, addedKinds: p.addedKinds, addedBoxes: p.addedBoxes, lastAdded: p.lastAdded,
  maxScenes: p.maxScenes, modelChoices: p.modelChoices,
});
const trianglesOf = (g: BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3;
const drawn = (m: Material | Material[]): boolean => (Array.isArray(m) ? m.some(x => x.visible) : m.visible);
/** The record holds an edit beyond deletions (BE-8.1's body rule; the CSV keeps BX's text otherwise). */
export function beyondDeletions(e: FurnitureEdits): boolean {
  if (e.kindEdits || e.addedKinds || e.addedBoxes || e.maxScenes) return true;
  return Object.values(e.pieceEdits ?? {}).some(x => Object.keys(x).some(k => k !== 'removed'));
}

export const installFurniture: InstallFurniture = ctx => {
  const model: BuiltModel = ctx.model;
  const editBoxes = ctx.options.editBoxes === true;

  // ---------------------------------------------------------------- the model's kinds and pieces
  const newKind = (k: { key: string; label: string; colour: string; height: number; base: number; blocks: boolean; onTop: boolean; support: boolean }, added: boolean): KindState => ({
    key: k.key, label: k.label, colour: k.colour, height: wholeMm(k.height), base: wholeMm(k.base), defaultHeight: wholeMm(k.height),
    visible: true, blocks: k.blocks !== false, items: [], onTop: k.onTop === true, support: k.support === true, modelLabel: k.label,
    modelColour: k.colour, added, used: false,
  });
  const kindOf = new Map<string, KindState>();
  for (const k of model.furnitureKinds ?? []) kindOf.set(k.key, newKind(k, false));
  let drawnCount = 0;
  for (const d of model.furniture ?? []) {
    if (!kindOf.has(d.kind) || !ctx.floorByKey.has(d.floor)) { console.warn('furniture box left out (unknown kind or level):', d.id); continue; }
    kindOf.get(d.kind)!.used = true;
    drawnCount++;
  }
  if (!drawnCount) return null;
  const modelKindCount = (model.furnitureKinds ?? []).length;

  // ---------------------------------------------------------------- the record the project carries (the live record)
  let edits: FurnitureEdits = canonicalEdits(model, recordOf(ctx.project as unknown as Record<string, unknown>));
  let view: Derived = derive(model, edits);
  let lastKind = DEFAULT_ADD_KIND;

  // ---------------------------------------------------------------- the boxes
  const kit = makeBoxKit(ctx);
  const drawnItems: ItemState[] = [];                                  // the model's order
  let items: ItemState[] = [];                                        // drawn (model order), then added (list order)
  const itemOf = new Map<string, ItemState>();
  let listed: ItemState[] = [];                                       // the furniture list's order (BE-3.7 R9)
  const kindRow = (key: string): EffectiveKind => view.kinds.find(k => k.key === key)!;
  /** The KindState of a derived kind: the model's, or an added kind's (made on first sight, then kept for the visit). */
  function stateOf(k: EffectiveKind): KindState {
    let s = kindOf.get(k.key);
    if (!s) { s = newKind(k, true); kindOf.set(k.key, s); }
    if (s.added) {                                                    // an added kind's row may change (another tab, an undo)
      if (s.height === s.defaultHeight) s.height = wholeMm(k.height);
      s.defaultHeight = wholeMm(k.height); s.base = wholeMm(k.base); s.onTop = k.onTop; s.support = k.support;
      s.modelLabel = k.label;
    }
    if (s.label !== k.label) s.label = k.label;
    if (s.colour !== k.colour) { s.colour = k.colour; if (s.added) s.modelColour = k.colour; paintKind(s); }
    return s;
  }
  const editOf = (p: EffectivePiece): PieceEdit | AddedBox | null =>
    p.added ? view.added.find(b => b.id === p.id) ?? null : edits.pieceEdits?.[p.id] ?? null;
  const pieceOfAdded = (p: EffectivePiece): FurniturePiece => ({
    id: p.id, floor: p.floor, kind: p.kind, family: p.family, block: p.block, layer: p.layer, handle: p.handle, x: p.x, y: p.y, w: p.w,
    d: p.d, rot: p.rot, on: p.on, approach: [], n: p.n, note: p.note,
  });
  // first build: kind by kind (the kinds' materials first, then their boxes in the model's order), as makeBoxes did
  {
    const byKind = new Map<string, EffectivePiece[]>();
    for (const p of view.pieces) { const l = byKind.get(p.kind); if (l) l.push(p); else byKind.set(p.kind, [p]); }
    const modelOrder = new Map((model.furniture ?? []).map((d, i) => [d.id, i]));
    for (const k of view.kinds) {
      const list = byKind.get(k.key);
      if (!list) continue;
      const s = stateOf(k);
      makeKindLook(ctx, s);
      for (const p of list.slice().sort((a, b) => (modelOrder.get(a.id) ?? 1e9) - (modelOrder.get(b.id) ?? 1e9))) {
        const d = view.drawn.get(p.id);
        const it = makeBox(kit, {
          d: d ?? pieceOfAdded(p), e: p, kind: s, fl: ctx.floorByKey.get(p.floor)!, approach: p.approach.slice(), removed: !!p.removed,
          edit: editOf(p), follows: p.follows ?? null, added: p.added ?? null,
        });
        if (it.removed) it.mesh.visible = false;
        itemOf.set(p.id, it);
      }
    }
    for (const k of view.kinds) if (k.added) makeKindLook(ctx, stateOf(k));   // an added kind with no box keeps its row
    for (const d of model.furniture ?? []) { const it = itemOf.get(d.id); if (it && !it.added && !drawnItems.includes(it)) drawnItems.push(it); }
    items = [...drawnItems, ...view.added.map(b => itemOf.get(b.id)!).filter(Boolean)];
    listed = view.pieces.map(p => itemOf.get(p.id)!);
  }
  /** The kinds with a row (live): the kinds a model piece had, the added kinds, and any kind with a box now. */
  let kinds: KindState[] = [];
  const orderKinds = () => {
    const has = new Set(items.map(p => p.kind));
    kinds = view.kinds.map(k => kindOf.get(k.key)).filter((s): s is KindState => !!s && (s.used || s.added || has.has(s)));
    state.kinds = kinds;
  };
  let keepDoorways = true;                                            // 'Keep doorways clear': the pieces in an approach do not stop Walk
  const liveCount = (k: KindState) => k.items.reduce((n, p) => n + (p.removed ? 0 : 1), 0);
  const removedIds = () => new Set(listed.filter(p => p.removed).map(p => p.e.id));
  const pieceEdits = (): PieceEditMap => Object.fromEntries(listed.filter(p => p.removed).map(p => [p.e.id, { removed: true as const }]));

  // ---------------------------------------------------------------- the starting heights, and what this browser kept
  const saved = ctx.project.heights ?? {};
  const savedHeight = (k: KindState) => { const v = hasOwn(saved, k.key) ? heightFromData(saved[k.key]) : null; if (v !== null) k.height = v; };
  for (const k of kindOf.values()) if (k.items.length || k.added) savedHeight(k);
  const baseline: HeightMap = Object.fromEntries([...kindOf.values()].map(k => [k.key, k.height]));
  const mode = ctx.options.furnitureHeights, storeKey = ctx.options.storageKey;
  const stored = readStoredState(loadStored(storeKey), [...kindOf.values()].filter(k => k.items.length).map(k => ({ ...kindRow(k.key) })));
  if (mode === 'local') for (const k of kindOf.values()) if (hasOwn(stored.heights, k.key)) k.height = stored.heights[k.key]!;
  if (!stored.keepDoorways) keepDoorways = false;
  const persist = () => {
    const now: HeightMap = Object.fromEntries(kinds.map(k => [k.key, k.height]));
    saveStored(storeKey, writeStoredState({ heights: now, keepDoorways }, mode, baseline));
  };

  // ---------------------------------------------------------------- placing and the colliders
  // the underside from the derived support (BE-3.7): its kind's base and height, else the piece's own kind's base (BX's rule)
  const placedListeners: (() => void)[] = [];
  const placeAll = () => {
    const byId = new Map(listed.map(q => [q.e.id, q.e as FurniturePiece]));
    for (const p of items) placeBox(p, undersideOf(p.e, byId, kind => kindOf.get(kind)?.height ?? 0, kind => kindOf.get(kind)?.base ?? 0));
    for (const fn of placedListeners.slice()) { try { fn(); } catch (err) { ctx.reportError(err); } }
  };
  const stops = (p: ItemState) => !p.removed && stopsWalk(p.kind, p.approach, keepDoorways);
  const sync = (k: KindState) => syncKind(k, stops);

  // ---------------------------------------------------------------- what changed goes out on the bus
  const heights = (): HeightMap => Object.fromEntries(kinds.filter(k => k.height !== k.defaultHeight).map(k => [k.key, k.height]));
  const changed = (source: 'typed' | 'reset' | 'api' | 'tick') => ctx.bus.emit('furniture', { heights: heights(), source });

  // ---------------------------------------------------------------- the one change function
  let undoStack: UndoEntry[] = [], restoredAll = 0;
  const editListeners: ((e: EditEvent) => void)[] = [];
  // the build replay owns the late objects' visibility while it runs; its closing apply() shows what is back
  const replayRunning = () => { const phase = ctx.replay?.phase; return phase === 'settings' || phase === 'play'; };
  /** The derived view of a record put onto the boxes: only what changed. */
  function applyView(next: Derived): void {
    view = next;
    for (const k of next.kinds) if (k.added || kindOf.has(k.key)) { const s = stateOf(k); if (s.added) makeKindLook(ctx, s); }
    const seen = new Set<string>();
    for (const p of next.pieces) {
      seen.add(p.id);
      const k = stateOf(next.kinds.find(x => x.key === p.kind)!);
      makeKindLook(ctx, k);
      const fl = ctx.floorByKey.get(p.floor)!;
      let it = itemOf.get(p.id);
      if (!it) {                                                      // an added box appears
        it = makeBox(kit, { d: pieceOfAdded(p), e: p, kind: k, fl, approach: [], removed: !!p.removed, edit: null, follows: null, added: p.added ?? 'app' });
        itemOf.set(p.id, it);
      }
      setKindOf(it, k);
      setFloorOf(it, fl);
      if (it.removed !== !!p.removed) setRemoved(it, !!p.removed);
      it.e = p;
      it.approach = p.approach.slice();
      it.follows = p.follows ?? null;
      if (it.added) it.d = pieceOfAdded(p);
      it.mesh.userData.family = p.family;
    }
    for (const it of [...itemOf.values()]) {
      if (seen.has(it.e.id)) continue;                                // an added box that went (deleted, undone, from the host)
      dropBox(it);
      itemOf.delete(it.e.id);
    }
    for (const it of itemOf.values()) it.edit = editOf(it.e);
    items = [...drawnItems, ...next.added.map(b => itemOf.get(b.id)!)];
    listed = next.pieces.map(p => itemOf.get(p.id)!);
    orderKinds();
    placeAll();
    const running = replayRunning();
    for (const k of kindOf.values()) syncKind(k, stops, running);
  }
  /** The ids whose deleted state changed between two views (became deleted or gone / became live or came back). */
  function removedDiff(a: Derived, b: Derived): { removed: string[]; restored: string[] } {
    const live = (v: Derived) => new Set(v.pieces.filter(p => !p.removed).map(p => p.id));
    const la = live(a), lb = live(b), order = [...b.pieces.map(p => p.id), ...a.pieces.map(p => p.id)];
    const uniq = (ids: string[]) => [...new Set(ids)];
    return { removed: uniq(order.filter(id => la.has(id) && !lb.has(id))), restored: uniq(order.filter(id => !la.has(id) && lb.has(id))) };
  }
  /** The ids whose derived piece changed in any way, in the new list's order (then the ones that went). */
  function pieceDiff(a: Derived, b: Derived): string[] {
    const ja = new Map(a.pieces.map(p => [p.id, JSON.stringify(p)])), out: string[] = [];
    for (const p of b.pieces) if (ja.get(p.id) !== JSON.stringify(p)) out.push(p.id);
    const bb = new Set(b.pieces.map(p => p.id));
    for (const p of a.pieces) if (!bb.has(p.id)) out.push(p.id);
    return out;
  }
  interface ChangeOptions { push?: boolean; all?: boolean; first?: string; undo?: boolean; clear?: 'always' | 'changed' }
  /**
   * The record becomes `next` (read as the live record; the counter never goes down). Nothing changed and not 'api':
   * nothing happens. `push`: the change is an undo step. Returns the ids whose state changed (`first` first).
   */
  function change(nextRaw: FurnitureEdits, source: EditEvent['source'], o: ChangeOptions = {}): string[] {
    const prev = edits, prevView = view, prevItems = new Map(itemOf);
    const next = canonicalEdits(model, nextRaw);
    const counters = maxCounters(prev.lastAdded, next.lastAdded);
    if (counters) next.lastAdded = counters; else delete next.lastAdded;
    const same = sameEdits(prev, next);
    // nothing changed: nothing happens, a plain set from the host included (a colleague's save adopted, an answer that
    // means the same): the legend and the card are not drawn again, so text typed there stays (review R2-6); BX's
    // setPieceEdits still clears the undo stack every time (`clear: 'always'`, as BX pins it)
    if (same && (source !== 'api' || o.clear !== 'always')) return [];
    const nextView = same ? prevView : derive(model, next);
    edits = next;
    if (!same) applyView(nextView);
    // the kind Add box uses went away (Ctrl+Z of "New kind…", a record from elsewhere): the default again (review R2-3)
    if (!view.kinds.some(k => k.key === lastKind) && !builtinKind(lastKind)) lastKind = DEFAULT_ADD_KIND;
    let ids: string[];
    if (source === 'removed' || source === 'restored') {
      const d = removedDiff(prevView, nextView);
      ids = source === 'removed' ? d.removed : d.restored;
      if (!ids.length) ids = [...d.removed, ...d.restored];
    } else ids = pieceDiff(prevView, nextView);
    if (o.first !== undefined && ids.includes(o.first)) { ids.splice(ids.indexOf(o.first), 1); ids.unshift(o.first); }
    let entry: UndoEntry | null = null;
    if (source === 'api') {
      if (o.clear === 'always' || !sameEdits(prev, next, false)) undoStack = [];   // remote changes make the steps ambiguous
    } else if (o.push) undoStack.push(entry = { before: prev, dir: source, ids: ids.slice(), all: o.all === true });
    restoredAll = source === 'restored' && o.push && o.all ? ids.length : 0;
    legend.sync();
    for (const k of legendKinds()) legend.showRow(k, true);
    legend.showKeep(); legend.showRemoved();
    ctx.bus.emit('pieces', { pieceEdits: pieceEdits(), edits: copyEdits(edits), source });
    const event: EditEvent = {
      source, ids, entry, all: o.all === true, undo: o.undo === true,
      items: ids.map(id => itemOf.get(id) ?? prevItems.get(id)).filter((p): p is ItemState => !!p),
    };
    for (const fn of editListeners.slice()) fn(event);
    return ids;
  }
  /** The top of a deleted piece's group: its support while that is deleted too (supports never stand on anything: 3 steps at most). */
  const topOf = (p: ItemState): ItemState => {
    let at = p;
    for (let i = 0; i < 3; i++) {
      const s = at.e.on ? itemOf.get(at.e.on) : undefined;
      if (!s || !s.removed) break;
      at = s;
    }
    return at;
  };

  // ---------------------------------------------------------------- the writes, as records (plan) and as steps
  const draft = (): FurnitureEdits => copyEdits(edits);
  const entryOf = (e: FurnitureEdits, id: string): PieceEdit => { const m = e.pieceEdits ?? (e.pieceEdits = {}); return m[id] ?? (m[id] = {}); };
  const rowOf = (e: FurnitureEdits, id: string): AddedBox | undefined => e.addedBoxes?.find(b => b.id === id);
  const [ox, oy] = model.offset ?? [0, 0];
  /** A box's place now, drawing frame. */
  const placeNow = (p: ItemState) => ({ x: p.e.x + ox, y: p.e.y + oy, rot: p.e.rot, w: p.e.w, d: p.e.d, floor: p.e.floor });
  /** Makes sure the kind exists in the record: a built-in kind the version lacks becomes an addedKinds row. false: unknown. */
  function ensureKind(e: FurnitureEdits, key: string): boolean {
    if (view.kinds.some(k => k.key === key) || e.addedKinds?.some(k => k.key === key)) return true;
    const b = builtinKind(key);
    if (!b || (e.addedKinds?.length ?? 0) >= MAX_ADDED_KINDS) return false;
    (e.addedKinds ??= []).push({ ...b });
    return true;
  }
  const plan = {
    setKind(ids: readonly string[], key: string): FurnitureEdits | null {
      const next = draft();
      if (typeof key !== 'string' || !ensureKind(next, key)) return null;
      for (const id of ids) {
        const p = itemOf.get(id);
        if (!p || p.removed) continue;
        if (p.added) { const r = rowOf(next, id); if (r) r.kind = key; }
        else { const pe = entryOf(next, id); if (key === p.d.kind) delete pe.kind; else pe.kind = key; }
      }
      return next;
    },
    setPlace(ids: readonly string[], place: PlaceChange | null): FurnitureEdits | null {
      const next = draft();
      if (place !== null && (typeof place !== 'object' || Array.isArray(place))) return null;
      const shift = place !== null && 'dx' in place ? place : null, whole = place !== null && !('dx' in place) ? place : null;
      for (const id of ids) {
        const p = itemOf.get(id);
        if (!p || p.removed) continue;
        if (place === null) { if (!p.added) delete entryOf(next, id).place; continue; }
        const now = placeNow(p);
        const want = shift
          ? { x: now.x + Number(shift.dx), y: now.y + Number(shift.dy), rot: now.rot, w: now.w, d: now.d, floor: now.floor }
          : { x: whole!.x, y: whole!.y, rot: whole!.rot, w: whole!.w, d: whole!.d, floor: whole!.floor ?? now.floor };
        const n = normalisePlace(want.x, want.y, want.rot, want.w, want.d);
        if (!n || typeof want.floor !== 'string' || !ctx.floorByKey.has(want.floor)) return null;
        if (p.added) { const r = rowOf(next, id); if (r) Object.assign(r, n, { floor: want.floor }); }
        else entryOf(next, id).place = { ...n, ...(want.floor !== p.d.floor ? { floor: want.floor } : {}) };
      }
      return next;
    },
  };
  /** The record of a new custom kind (one step with the re-kind of `ids` when given). */
  function kindRecord(label: string, colour: string, like: string | undefined, ids: readonly string[]): { next: FurnitureEdits; key: string } | null {
    const lab = goodText(label, MAX_LABEL), col = typeof colour === 'string' ? colour.trim().toLowerCase() : '';
    if (lab === null || !goodColour(col)) return null;
    const next = draft();
    if ((next.addedKinds?.length ?? 0) >= MAX_ADDED_KINDS) return null;
    const first = ids[0] ?? st.select?.selected()[0];
    const likeKey = like ?? (first !== undefined ? itemOf.get(first)?.e.kind : undefined);
    const from = (likeKey && view.kinds.find(k => k.key === likeKey)) || builtinKind(DEFAULT_ADD_KIND)!;
    const height = kindOf.get(from.key)?.height ?? wholeMm(from.height);
    const { key, n } = nextCustomKey(model, next);
    const row: AddedKind = { key, label: lab, colour: col, height: Math.min(MAX_H, Math.max(MIN_H, height)), base: Math.max(0, Math.min(5000, wholeMm(from.base))), onTop: from.onTop, support: from.support, blocks: from.blocks };
    (next.addedKinds ??= []).push(row);
    next.lastAdded = { ...(next.lastAdded ?? {}), custom: n };
    for (const id of ids) {
      const p = itemOf.get(id);
      if (!p || p.removed) continue;
      if (p.added) { const r = rowOf(next, id); if (r) r.kind = key; } else entryOf(next, id).kind = key;
    }
    return { next, key };
  }
  /** What a record would do to what stands on what (the card says so first). */
  function dryRun(next: FurnitureEdits): DryRun {
    const then = derive(model, canonicalEdits(model, next));
    const nowOn = new Map(view.pieces.filter(p => !p.removed).map(p => [p.id, p.on]));
    const supports = new Map<string, [string | null, string | null]>(), removed: string[] = [];
    const goesWith = new Map<string, string | null>(), gone = new Set(then.pieces.filter(p => p.removed).map(p => p.id));
    for (const p of then.pieces) {
      if (!nowOn.has(p.id)) continue;
      if (p.removed) { removed.push(p.id); goesWith.set(p.id, p.on !== null && gone.has(p.on) ? p.on : null); continue; }
      const was = nowOn.get(p.id) ?? null;
      if (was !== p.on) supports.set(p.id, [was, p.on]);
    }
    return { supports, removed, goesWith };
  }

  const st: FurnitureState = {
    kinds, kindOf, items, itemOf,
    inApproach: () => items.filter(p => p.approach.length),
    keepDoorways: () => keepDoorways, stops, editBoxes,
    legendKinds: () => legendKinds(),
    liveCount, removedIds,
    groups: () => groupsOf(removedIds(), listed.map(p => p.e)),
    undoTop: () => undoStack.at(-1) ?? null,
    restoredAll: () => restoredAll,
    onEdit: fn => { editListeners.push(fn); },
    select: null,
    edits: () => edits,
    lastKind: () => lastKind,
    onPlaced: fn => { placedListeners.push(fn); },
    actions: null,
  };
  const state = st;
  orderKinds();
  // the client's file (no editBoxes): the edits are fixed when the file loads, so a kind without a live piece gets no row
  const clientKinds = editBoxes ? null : kinds.filter(k => liveCount(k) > 0);
  const legendKinds = () => clientKinds ?? kinds;
  // keep the live lists on the state object (they are replaced by every change)
  Object.defineProperty(st, 'items', { get: () => items });

  const actions: LegendActions = {
    setHeight(key, mm, keepText) {
      const k = kindOf.get(key), v = wholeMm(Number(mm));
      if (!k || !kinds.includes(k) || !(v >= MIN_H && v <= MAX_H)) return false;
      k.height = v;
      placeAll(); persist(); legend.showRow(k, keepText); changed('typed');
      return true;
    },
    setVisible(key, on) {
      const k = kindOf.get(key);
      if (!k || !kinds.includes(k)) return false;
      k.visible = !!on; sync(k); legend.showRow(k, true); changed('tick');
      return true;
    },
    setBlocks(key, on) {
      const k = kindOf.get(key);
      if (!k || !kinds.includes(k)) return false;
      k.blocks = !!on; sync(k); legend.showRow(k, true); changed('tick');
      return true;
    },
    setAllVisible(on) {
      for (const k of kinds) { k.visible = !!on; sync(k); legend.showRow(k, true); }
      changed('tick');
    },
    setKeepDoorways(on) {
      keepDoorways = !!on; kinds.forEach(sync); legend.showKeep(); persist(); changed('tick');
      return true;
    },
    reset() {                                                       // the heights only: the ticks stay as they are
      // the staff app ('host'): the model's heights (then saved); the offline file ('local'): the heights the file
      // carries, the model's with the saved ones over them, so a client's Reset never throws the owner's heights away
      // (fix step, review finding "adversarial" 7; with no saved heights both are the model's, as the prototypes')
      for (const k of kinds) k.height = mode === 'local' && hasOwn(baseline, k.key) ? baseline[k.key]! : k.defaultHeight;
      placeAll(); persist(); for (const k of kinds) legend.showRow(k); changed('reset');
    },
    saveCsv() {
      const text = csv();
      if (ctx.options.noDownload) return text;
      // UTF-8 with a byte-order mark: Excel then reads Thai text right
      const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), text], { type: 'text/csv;charset=utf-8' });
      ctx.options.download(blob, csvFileName(model.photoName));
      return text;
    },
    removePiece(id) {                                               // the box and what follows it
      const p = itemOf.get(id);
      if (!p || p.removed) return [];
      return actions.removeMany([id]);
    },
    removeMany(ids) {
      const next = draft(), first = ids.find(id => { const p = itemOf.get(id); return p && !p.removed; });
      if (first === undefined) return [];
      for (const id of ids) {
        const p = itemOf.get(id);
        if (!p || p.removed) continue;
        if (p.added) next.addedBoxes = (next.addedBoxes ?? []).filter(b => b.id !== id);   // an added box leaves the record
        else entryOf(next, id).removed = true;
      }
      return change(next, 'removed', { push: true, first });
    },
    restorePiece(id) {                                              // the box's group: its top and every deleted piece on it
      const p = itemOf.get(id);
      if (!p || !p.removed) return [];
      const top = topOf(p), group = closeRemoved([top.e.id], listed.map(q => q.e)), next = draft();
      for (const x of group) { const pe = next.pieceEdits?.[x]; if (pe) delete pe.removed; }
      return change(next, 'restored', { push: true, first: top.e.id });
    },
    restoreAll() {
      const next = draft();
      for (const pe of Object.values(next.pieceEdits ?? {})) delete pe.removed;
      change(next, 'restored', { push: true, all: true });
    },
    undo() {                                                        // the record before the last step (the counter stays up)
      const step = undoStack.pop();
      if (!step) return false;
      const back: FurnitureEdits = { ...copyEdits(step.before) };
      const counters = maxCounters(step.before.lastAdded, edits.lastAdded);
      if (counters) back.lastAdded = counters;
      change(back, step.dir === 'removed' ? 'restored' : step.dir === 'restored' ? 'removed' : 'edited', { all: step.all, first: step.ids[0], undo: true });
      return true;
    },
    setKind(ids, key) {
      const next = plan.setKind(ids, key);
      if (!next) return [];
      const before = view;
      change(next, 'edited', { push: true, first: ids[0] });
      lastKind = key;
      const now = new Map(view.pieces.map(p => [p.id, p.kind]));
      return ids.filter(id => before.pieces.some(p => p.id === id && now.has(id) && now.get(id) !== p.kind));
    },
    newKindFor(ids, label, colour) {
      const r = kindRecord(label, colour, undefined, ids);
      if (!r) return null;
      change(r.next, 'edited', { push: true, first: ids[0] });
      lastKind = r.key;
      return r.key;
    },
    addKind(label, colour, like) {
      const r = kindRecord(label, colour, like, []);
      if (!r) return null;
      change(r.next, 'edited', { push: true });
      return r.key;
    },
    editKind(key, e) {
      const k = kindOf.get(key);
      if (!k || !isObj(e) || !view.kinds.some(x => x.key === key)) return false;
      const next = draft();
      const row = next.addedKinds?.find(r => r.key === key);
      if (e.label !== undefined) {
        if (typeof e.label !== 'string') return false;
        const t = pyStrip(e.label);
        if (t === '') {
          if (row) return false;                                       // an added kind has no drawing name to go back to
          if (next.kindEdits?.[key]) delete next.kindEdits[key]!.label;
        } else {
          const lab = goodText(t, MAX_LABEL);
          if (lab === null) return false;
          if (row) row.label = lab;
          else if (lab === k.modelLabel) { if (next.kindEdits?.[key]) delete next.kindEdits[key]!.label; }
          else ((next.kindEdits ??= {})[key] ??= {}).label = lab;
        }
      }
      if (e.colour !== undefined) {
        const col = typeof e.colour === 'string' ? e.colour.trim().toLowerCase() : '';
        if (!goodColour(col)) return false;
        if (row) row.colour = col;
        else if (col === k.modelColour) { if (next.kindEdits?.[key]) delete next.kindEdits[key]!.colour; }
        else ((next.kindEdits ??= {})[key] ??= {}).colour = col;
      }
      for (const [kk, v] of Object.entries(next.kindEdits ?? {})) if (!Object.keys(v).length) delete next.kindEdits![kk];
      change(next, 'edited', { push: true });
      return true;
    },
    setName(id, name) {
      const p = itemOf.get(id);
      if (!p || typeof name !== 'string') return false;
      const t = pyStrip(name), good = t === '' ? '' : goodText(t, MAX_NAME);
      if (good === null) return false;
      const next = draft();
      if (p.added) { const r = rowOf(next, id); if (!r) return false; if (good) r.name = good; else delete r.name; }
      else { const pe = entryOf(next, id); if (good) pe.name = good; else delete pe.name; }
      change(next, 'edited', { push: true, first: id });
      return true;
    },
    setPlace(ids, place) {
      const next = plan.setPlace(ids, place);
      if (!next) return [];
      const before = new Map(view.pieces.map(p => [p.id, p]));
      change(next, 'edited', { push: true, first: ids[0] });
      return ids.filter(id => {
        const a = before.get(id), b = view.pieces.find(p => p.id === id);
        return !!a && !!b && (a.x !== b.x || a.y !== b.y || a.rot !== b.rot || a.w !== b.w || a.d !== b.d || a.floor !== b.floor);
      });
    },
    addBox(box: NewBox) {
      if (!isObj(box) || typeof box.floor !== 'string' || !ctx.floorByKey.has(box.floor)) return null;
      const next = draft();
      if ((next.addedBoxes?.length ?? 0) >= MAX_ADDED_BOXES) return null;
      if (box.kind === undefined && !view.kinds.some(k => k.key === lastKind) && !builtinKind(lastKind)) lastKind = DEFAULT_ADD_KIND;
      const kind = box.kind ?? lastKind;
      if (typeof kind !== 'string' || !ensureKind(next, kind)) return null;
      const n = normalisePlace(box.x, box.y, box.rot ?? 0, box.w ?? 0.6, box.d ?? 0.6);
      if (!n) return null;
      let name: string | null = null;
      if (box.name !== undefined && pyStrip(String(box.name)) !== '') { name = goodText(box.name, MAX_NAME); if (name === null) return null; }
      const { id, prefix, n: num } = nextAddedId(model, next, box.floor, kind);
      (next.addedBoxes ??= []).push({ id, floor: box.floor, kind, ...n, by: 'app', ...(name !== null ? { name } : {}) });
      next.lastAdded = { ...(next.lastAdded ?? {}), [prefix]: num };
      change(next, 'edited', { push: true, first: id });
      lastKind = kind;
      st.select?.select([id]);
      return itemOf.has(id) ? id : null;
    },
    dryRun,
    plan,
    chooseModel(target, value) {                                     // FV-2.5: a box's, a family's or a kind's choice
      if (!isObj(target) || (value !== null && !goodChoice(value))) return false;
      const next = draft(), mc: ModelChoices = next.modelChoices ?? {};
      const put = (map: 'pieces' | 'families' | 'kinds', key: string) => {
        const m: Record<string, string> = { ...(mc[map] ?? {}) };
        if (value === null) delete m[key]; else m[key] = value;
        if (Object.keys(m).length) mc[map] = m; else delete mc[map];
      };
      let first: string | undefined;
      if ('pieces' in target) {
        const ids = Array.isArray(target.pieces) ? target.pieces.filter(id => typeof id === 'string' && itemOf.has(id) && !itemOf.get(id)!.removed) : [];
        if (!ids.length) return false;
        for (const id of ids) put('pieces', id);
        first = ids[0];
      } else if ('family' in target) {
        const form = typeof target.family === 'string' ? familyForm(target.family) : '';
        if (!form || !view.pieces.some(p => familyForm(p.family) === form)) return false;
        put('families', form);
      } else if ('kind' in target) {
        if (typeof target.kind !== 'string' || !view.kinds.some(k => k.key === target.kind)) return false;
        put('kinds', target.kind);
      } else return false;
      if (Object.keys(mc).length) next.modelChoices = mc; else delete next.modelChoices;
      const before = edits;
      change(next, 'edited', { push: true, ...(first !== undefined ? { first } : {}) });
      return edits !== before;
    },
    flipModels(ids, on) {                                            // FV-2.1 item 5: the staff flip
      const next = draft(), mc: ModelChoices = next.modelChoices ?? {}, flips: Record<string, true> = { ...(mc.flips ?? {}) };
      const changed: string[] = [];
      for (const id of Array.isArray(ids) ? ids : []) {
        const p = typeof id === 'string' ? itemOf.get(id) : undefined;
        if (!p || p.removed || flips[id] === true === !!on || changed.includes(id)) continue;
        if (on) flips[id] = true; else delete flips[id];
        changed.push(id);
      }
      if (!changed.length) return [];
      if (Object.keys(flips).length) mc.flips = flips; else delete mc.flips;
      if (Object.keys(mc).length) next.modelChoices = mc; else delete next.modelChoices;
      change(next, 'edited', { push: true, first: changed[0] });
      return changed;
    },
  };
  st.actions = actions;
  /** The family list: BX's text while the record holds deletions only (byte for byte as before), else the derived view's.
   *  Step FV (FV-2.9): a live box that shows a library model (the model layer's infoOf) brings the derived view's list with the
   *  trailing `model` column, whatever the record holds. */
  const csv = () => {
    const h = Object.fromEntries(kinds.map(k => [k.key, k.height]));
    const names: Record<string, string> = {};
    for (const p of listed) {
      const name = p.removed ? null : ctx.models?.infoOf?.(p.e.id)?.name;
      if (name) names[p.e.id] = name;
    }
    if (Object.keys(names).length) return furnitureCsv(model, h, undefined, edits, names);
    return beyondDeletions(edits) ? furnitureCsv(model, h, undefined, edits) : furnitureCsv(model, h, removedIds());
  };

  ctx.ui.addStyle(FURNITURE_CSS);
  const legend = makeLegend(ctx, st, actions);
  ctx.panel.slot('furniture').append(legend.el);
  const picker = makePicker(ctx, st);
  const hover = installHover(ctx, st, picker);
  const preview = installPreview(ctx);
  if (editBoxes) installSelect(ctx, st, actions, picker, hover, legend.addButton);

  placeAll(); for (const k of kindOf.values()) sync(k); for (const k of legendKinds()) legend.showRow(k); legend.showKeep(); legend.showRemoved();
  furnitureHooks.set(ctx, st);

  /** The structure's triangles (FV-2.1 item 6): every drawn mesh of the floors and the ground, the boxes and their models
   *  left out; counted once (the structure does not change during a visit). */
  let structure: number | null = null;
  const structureTriangles = (): number => {
    if (structure !== null) return structure;
    let n = 0;
    const boxes = new Set<Object3D>(items.map(p => p.mesh));
    const walk = (o: Object3D) => {
      if (boxes.has(o)) return;
      const m = o as Object3D & { isMesh?: boolean; geometry?: BufferGeometry; material?: Material | Material[] };
      if (m.isMesh && m.geometry && m.material && drawn(m.material)) n += trianglesOf(m.geometry);
      for (const c of o.children) walk(c);
    };
    for (const f of ctx.floors) walk(f.group);
    if (ctx.built.groundPlane) walk(ctx.built.groundPlane);
    return (structure = Math.round(n));
  };

  /** setFurnitureEdits / setEdits: plain from the host ('api'), or one undo step ('edited'). */
  const setFromHost = (e: FurnitureEdits, o?: { undoable?: true }) => {
    if (o?.undoable === true) change(isObj(e) ? e : {}, 'edited', { push: true });
    else change(isObj(e) ? e : {}, 'api', { clear: 'changed' });
  };
  const api: FurnitureApi = {
    // visible / blocks are the kind's ticks; blocking is what Walk does now (the box is in its floor's colliders)
    pieces: () => items.map((p): FurniturePieceView => {
      const { removed: _r, name, added, placed, follows, copyOf: _c, ...piece } = p.e;
      void _r; void _c;
      return {
        ...piece, approach: p.approach.slice(), z0: p.z0mm / 1000, z1: (p.z0mm + p.kind.height) / 1000,
        visible: p.kind.visible && !p.removed, blocks: p.kind.blocks, blocking: stops(p),
        ...(p.removed ? { removed: true as const } : {}),              // only on a deleted box
        ...(name !== undefined ? { name } : {}), ...(added ? { added } : {}), ...(placed ? { placed } : {}), ...(follows !== undefined ? { follows } : {}),
      };
    }),
    kinds: () => kinds.map((k): FurnitureKindView => ({
      key: k.key, label: k.label, colour: k.colour, height: k.height, defaultHeight: k.defaultHeight, count: liveCount(k),
      visible: k.visible, blocks: k.blocks, ...(k.added ? { added: true as const } : {}),
    })),
    setHeight: (key, mm) => actions.setHeight(key, Number(mm)),
    setVisible: (key, on) => actions.setVisible(key, on),
    setBlocks: (key, on) => actions.setBlocks(key, on),
    setKeepDoorways: on => actions.setKeepDoorways(on),
    keepDoorways: () => keepDoorways,
    reset: () => actions.reset(),
    csv,
    saveCsv: () => actions.saveCsv(),
    meshOf: id => itemOf.get(id)?.mesh ?? null,
    apply: () => { for (const k of kindOf.values()) { sync(k); restoreLook(k); } },
    heights,
    setHeights(h) {                                                 // the map replaces the typed set; missing kinds go back to the model's
      const given = h ?? {};
      for (const k of kinds) {
        const v = hasOwn(given, k.key) ? heightFromData(given[k.key]) : null;
        k.height = v ?? k.defaultHeight;
      }
      placeAll(); persist(); for (const k of kinds) legend.showRow(k); changed('api');
    },
    pieceEdits,
    setPieceEdits(e) {                                              // BX: the map replaces the deleted set (the other edits stay)
      const want = new Set(Object.entries(isObj(e) ? e : {}).filter(([, v]) => isObj(v) && v.removed === true).map(([id]) => id));
      const next = draft();
      for (const p of listed) {
        if (p.added) continue;
        const id = p.e.id;
        if (want.has(id)) entryOf(next, id).removed = true;
        else if (next.pieceEdits?.[id]) delete next.pieceEdits[id]!.removed;
      }
      change(next, 'api', { clear: 'always' });
    },
    removePiece: id => actions.removePiece(id),
    restorePiece: id => actions.restorePiece(id),
    restoreAll: () => actions.restoreAll(),
    // ---- step BE
    edits: () => copyEdits(edits),
    setEdits: (e, o) => setFromHost(e, o),
    select: ids => st.select?.select(Array.isArray(ids) ? ids : [], true) ?? [],     // the host's select frames the boxes (BE-2.9)
    selected: () => st.select?.selected() ?? [],
    setKind: (ids, key) => actions.setKind(Array.isArray(ids) ? ids : [], key),
    addKind: (label, colour, like) => actions.addKind(label, colour, like),
    editKind: (key, e) => actions.editKind(key, e),
    setName: (id, name) => actions.setName(id, name),
    setPlace: (ids, place) => actions.setPlace(Array.isArray(ids) ? ids : [], place),
    addBox: box => actions.addBox(box),
    moveMode: on => st.select?.moveMode(on) ?? false,
    preview: places => preview.show(places),
    // ---- step FV1
    budget(): FurnitureBudget {
      const shown = ctx.models?.shown() ?? { triangles: 0, heaviest: null };
      const boxes = items.reduce((n, p) => n + (!p.removed && p.kind.visible && !p.veil ? 12 : 0), 0);
      return { structure: structureTriangles(), furniture: boxes + shown.triangles, limit: TRIANGLE_LIMIT, heaviest: shown.heaviest };
    },
    chooseModel: (target, value) => actions.chooseModel(target, value),
    flipModels: (ids, on) => actions.flipModels(Array.isArray(ids) ? ids : [], on),
    modelFiles: () => ctx.models?.files?.() ?? { models: 0, bytes: 0, closeBytes: 0 },
  };
  return api;
};
