// The fake viewer's furniture edits (step BE, docs/boxes/BE-DESIGN.md BE-6, BE-9; the staff-app step BE3): the state the
// real viewer keeps for box editing, without any 3D, so the staff app's page flow (the saver, the counts, the From 3ds Max
// panel's Apply and Undo, the carried-edits note's "Apply my edit to it") can be tested against it. One record
// (FurnitureEdits) normalised the way the viewer's contract says, lightly:
//   * pieceEdits: model piece ids only; `removed` closed over the model's `on` links (BX's closure: a piece standing on a
//     deleted one goes with it); a `kind` that is a known kind and not the piece's own; a `name` trimmed, 1 - 60
//     characters, no control characters; a `place` normalised (mm, 0.01 degree, w >= d, the turn modulo 360) and dropped when
//     it is the model's (drawing frame = model + offset); `floor` kept only when it is another floor of the model;
//   * kindEdits: model kinds only, a label 1 - 40 characters, a colour '#rrggbb' (lower case, never '#ff2bd6'), each
//     dropped when it is the model's;
//   * addedKinds: keys that are not model kinds ('custom-<n>' or a built-in key, fixtures/boxes/builtin-kinds.json);
//     addedBoxes: ids that are not model ids, on a floor of the model, of a known kind; lastAdded: never lower than any
//     number handed out; maxScenes: passed through; step FV's modelChoices: passed through (read leniently);
//   * every key absent when empty; pieceEdits in the model's order.
// No support rule (BE-3.7): the fake has no followers and no derived `on` beyond the model's; that is the real viewer's.
import type {
  AddedBox, AddedKind, BuiltModel, FurnitureEdits, FurniturePiece, KindEdit, NewBox, PieceEdit, PieceEditMap, PiecePlace,
  PlaceChange,
} from '../../../packages/viewer/src/contracts';
import builtinKinds from '../../../fixtures/boxes/builtin-kinds.json';
import { furnitureEditsOf, sameFurnitureEdits, withRemoved } from '../src/lib/furnitureEdits';

/** The 22 built-in kinds (furniture_kit.KINDS) the card offers as "Other kinds" when the model does not use them. */
export const BUILTIN_KINDS: readonly AddedKind[] = (builtinKinds as { kinds: AddedKind[] }).kinds;
export const SELECTION_COLOUR = '#ff2bd6';

const mm = (v: number) => Math.floor(v * 1000 + 0.5) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** A place as the viewer keeps it (BE-9.4): mm, 0.01 degree, w >= d (swapped, the turn + 90), the real turn modulo 360 into [0, 360) (no fold: WO-4 / F6). */
export function normalisePlace(x: number, y: number, rot: number, w: number, d: number): Omit<PiecePlace, 'floor'> {
  let W = mm(w), D = mm(d), R = rot;
  if (D > W) { [W, D] = [D, W]; R += 90; }
  W = clamp(W, 0.01, 30);
  D = clamp(D, 0.01, 30);
  R = ((R % 360) + 360) % 360;
  R = Math.floor(R * 100 + 0.5) / 100;
  if (R >= 360) R = 0;
  return { x: mm(x), y: mm(y), rot: R, w: W, d: D };
}

/** R4 (WO-4 / F6): the same box within 1 mm and 0.01 degree, the turn modulo 360 (a place turned by 180 is another place). */
function samePlace(a: Omit<PiecePlace, 'floor'>, b: Omit<PiecePlace, 'floor'>): boolean {
  const dr = Math.abs(a.rot - b.rot) % 360;
  return Math.abs(a.x - b.x) <= 0.0011 && Math.abs(a.y - b.y) <= 0.0011 && Math.abs(a.w - b.w) <= 0.0011
    && Math.abs(a.d - b.d) <= 0.0011 && Math.min(dr, 360 - dr) <= 0.011;
}

const goodLabel = (s: unknown, max: number): s is string => typeof s === 'string' && s.trim().length >= 1 && s.trim().length <= max && !CONTROL.test(s);
const goodColour = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/.test(s) && s !== SELECTION_COLOUR;

export interface FakeEditState {
  /** The model pieces the legend lists (kinds that have pieces), in the model's order. */
  readonly listed: readonly FurniturePiece[];
  /** The record now (canonical; a copy). */
  edits(): FurnitureEdits;
  /** Normalises a record against the model (see the head of this file). */
  normalise(raw: unknown): FurnitureEdits;
  /** The deleted model pieces (closed). */
  removed(): Set<string>;
  /** BX's map: deleted ids -> {removed: true}, in the model's order. */
  removedMap(): PieceEditMap;
  /** Replaces the record (normalised); whether it changed. */
  replace(raw: unknown): boolean;
  /** The drawn piece's place now (drawing frame): its edit's, else the model's. */
  placeOf(id: string): (PiecePlace & { floor: string }) | null;
  /** A kind's row as it shows: the model's (with its kindEdit) or the added one. */
  kindOf(key: string): (AddedKind & { added?: true }) | null;
  /** Every kind key the record may name: the model's kinds and the added kinds. */
  kindKeys(): string[];
  /** The model's drawing-frame offset. */
  readonly offset: readonly [number, number];
}

export function createFakeEditState(model: BuiltModel, start: unknown): FakeEditState {
  const kindsWithPieces = new Set((model.furniture ?? []).map(p => p.kind));
  const modelKinds = new Map((model.furnitureKinds ?? []).map(k => [k.key, k]));
  const listed = (model.furniture ?? []).filter(p => kindsWithPieces.has(p.kind) && modelKinds.has(p.kind));
  const byId = new Map(listed.map(p => [p.id, p]));
  const floors = new Set(model.floors.map(f => f.key));
  const builtin = new Map(BUILTIN_KINDS.map(k => [k.key, k]));
  const [ox, oy] = [model.offset?.[0] ?? 0, model.offset?.[1] ?? 0];
  const standing = new Map<string, string[]>();
  for (const p of listed) if (p.on) standing.set(p.on, [...(standing.get(p.on) ?? []), p.id]);
  const modelPlace = (p: FurniturePiece) => normalisePlace(p.x + ox, p.y + oy, p.rot, p.w, p.d);

  function normalise(raw: unknown): FurnitureEdits {
    const r = furnitureEditsOf(raw);
    // kinds
    const addedKinds: AddedKind[] = [];
    for (const k of r.addedKinds ?? []) {
      if (modelKinds.has(k.key) || !(/^custom-\d+$/.test(k.key) || builtin.has(k.key))) continue;
      if (addedKinds.some(x => x.key === k.key) || !goodLabel(k.label, 40) || !goodColour(k.colour)) continue;
      addedKinds.push({ ...k, label: k.label.trim(), height: clamp(Math.round(k.height), 10, 5000), base: clamp(Math.round(k.base), 0, 5000) });
    }
    const known = new Set([...modelKinds.keys(), ...addedKinds.map(k => k.key)]);
    const kindEdits: Record<string, KindEdit> = {};
    for (const [key, e] of Object.entries(r.kindEdits ?? {})) {
      const m = modelKinds.get(key);
      if (!m) continue;
      const x: KindEdit = {};
      if (goodLabel(e.label, 40) && e.label.trim() !== m.label) x.label = e.label.trim();
      if (goodColour(e.colour) && e.colour !== m.colour) x.colour = e.colour;
      if (Object.keys(x).length) kindEdits[key] = x;
    }
    // piece edits, then the closure of the deleted ones
    const pieceEdits: PieceEditMap = {};
    for (const p of listed) {
      const e = r.pieceEdits?.[p.id];
      if (!e) continue;
      const x: PieceEdit = {};
      if (e.removed) x.removed = true;
      if (e.kind && known.has(e.kind) && e.kind !== p.kind) x.kind = e.kind;
      if (goodLabel(e.name, 60)) x.name = e.name.trim();
      if (e.place) {
        const place = normalisePlace(e.place.x, e.place.y, e.place.rot, e.place.w, e.place.d);
        const floor = e.place.floor && floors.has(e.place.floor) && e.place.floor !== p.floor ? e.place.floor : undefined;
        if (floor || !samePlace(place, modelPlace(p))) x.place = floor ? { ...place, floor } : place;
      }
      if (Object.keys(x).length) pieceEdits[p.id] = x;
    }
    const todo = Object.keys(pieceEdits).filter(id => pieceEdits[id]!.removed);
    const closed = new Set(todo);
    while (todo.length) for (const c of standing.get(todo.pop()!) ?? []) if (!closed.has(c)) { closed.add(c); todo.push(c); }
    for (const id of closed) pieceEdits[id] = { ...(pieceEdits[id] ?? {}), removed: true };
    const ordered: PieceEditMap = {};
    for (const p of listed) if (pieceEdits[p.id]) ordered[p.id] = pieceEdits[p.id]!;
    // added boxes and the counter
    const addedBoxes: AddedBox[] = [];
    for (const b of r.addedBoxes ?? []) {
      if (byId.has(b.id) || addedBoxes.some(x => x.id === b.id) || !floors.has(b.floor) || !known.has(b.kind)) continue;
      const place = normalisePlace(b.x, b.y, b.rot, b.w, b.d);
      const x: AddedBox = { id: b.id, floor: b.floor, kind: b.kind, ...place, by: b.by };
      if (goodLabel(b.name, 60)) x.name = b.name.trim();
      if (b.family) x.family = b.family;
      if (b.copyOf) x.copyOf = b.copyOf;
      if (b.maxKey) x.maxKey = b.maxKey;
      addedBoxes.push(x);
    }
    const lastAdded: Record<string, number> = { ...(r.lastAdded ?? {}) };
    const up = (k: string, n: number) => { if (!(k in lastAdded) || n > lastAdded[k]!) lastAdded[k] = n; };
    for (const b of addedBoxes) { const m = /^(.+)-(\d+)$/.exec(b.id); if (m) up(m[1]!, Number(m[2])); }
    for (const k of addedKinds) { const m = /^custom-(\d+)$/.exec(k.key); if (m) up('custom', Number(m[1])); }
    return furnitureEditsOf({ pieceEdits: ordered, kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes: r.maxScenes, modelChoices: r.modelChoices });
  }

  let state = normalise(start);
  const removed = () => new Set(Object.entries(state.pieceEdits ?? {}).filter(([, e]) => e.removed).map(([id]) => id));
  const kindOf = (key: string): (AddedKind & { added?: true }) | null => {
    const m = modelKinds.get(key);
    if (m) {
      const e = state.kindEdits?.[key];
      return { key, label: e?.label ?? m.label, colour: e?.colour ?? m.colour, height: m.height, base: m.base, onTop: m.onTop, support: m.support, blocks: m.blocks };
    }
    const a = state.addedKinds?.find(k => k.key === key);
    return a ? { ...a, added: true } : null;
  };
  return {
    listed,
    offset: [ox, oy],
    edits: () => furnitureEditsOf(state),
    normalise,
    removed,
    removedMap: () => {
      const gone = removed();
      return Object.fromEntries(listed.filter(p => gone.has(p.id)).map(p => [p.id, { removed: true as const }]));
    },
    replace: raw => {
      const next = normalise(raw);
      if (sameFurnitureEdits(next, state)) return false;
      state = next;
      return true;
    },
    placeOf: id => {
      const p = byId.get(id);
      if (!p) return null;
      const e = state.pieceEdits?.[id]?.place;
      return e ? { ...e, floor: e.floor ?? p.floor } : { ...modelPlace(p), floor: p.floor };
    },
    kindOf,
    kindKeys: () => [...modelKinds.keys(), ...(state.addedKinds ?? []).map(k => k.key)],
  };
}

/** The edit operations of FurnitureApi (BE-6) as records: each returns the next record (or null: refused, nothing to do). */
export function fakeEditOps(s: FakeEditState, lastKind: () => string | null) {
  const isAdded = (id: string) => (s.edits().addedBoxes ?? []).some(b => b.id === id);
  const isDrawn = (id: string) => s.listed.some(p => p.id === id);
  const withKind = (e: FurnitureEdits, key: string): FurnitureEdits | null => {
    if (s.kindOf(key)) return e;
    const b = BUILTIN_KINDS.find(k => k.key === key);                // a built-in kind the model does not use: added first
    return b ? { ...e, addedKinds: [...(e.addedKinds ?? []), { ...b }] } : null;
  };
  return {
    setKind(ids: readonly string[], key: string): { next: FurnitureEdits; ids: string[] } | null {
      const base = withKind(s.edits(), key);
      if (!base) return null;
      const next = furnitureEditsOf(base);
      const changed: string[] = [];
      for (const id of ids) {
        if (isDrawn(id)) {
          const p = s.listed.find(q => q.id === id)!;
          const pe = next.pieceEdits ?? (next.pieceEdits = {});
          const e = { ...(pe[id] ?? {}) };
          if ((e.kind ?? p.kind) === key) continue;
          if (key === p.kind) delete e.kind; else e.kind = key;
          if (Object.keys(e).length) pe[id] = e; else delete pe[id];
          changed.push(id);
        } else if (isAdded(id)) {
          const b = next.addedBoxes!.find(x => x.id === id)!;
          if (b.kind === key) continue;
          b.kind = key;
          changed.push(id);
        }
      }
      return changed.length ? { next, ids: changed } : null;
    },
    addKind(label: string, colour: string, like: string | null): { next: FurnitureEdits; key: string } | null {
      if (!goodLabel(label, 40) || !goodColour(colour)) return null;
      const e = s.edits();
      const n = Math.max(0, e.lastAdded?.custom ?? 0, ...(e.addedKinds ?? []).map(k => Number(/^custom-(\d+)$/.exec(k.key)?.[1] ?? 0))) + 1;
      const from = (like && s.kindOf(like)) || BUILTIN_KINDS.find(k => k.key === 'other')!;
      const key = `custom-${n}`;
      const row: AddedKind = { key, label: label.trim(), colour, height: from.height, base: from.base, onTop: from.onTop, support: from.support, blocks: from.blocks };
      return { next: { ...e, addedKinds: [...(e.addedKinds ?? []), row], lastAdded: { ...(e.lastAdded ?? {}), custom: n } }, key };
    },
    editKind(key: string, change: { label?: string; colour?: string }): FurnitureEdits | null {
      const k = s.kindOf(key);
      if (!k) return null;
      if (change.colour !== undefined && !goodColour(change.colour)) return null;
      if (change.label !== undefined && change.label.trim() !== '' && !goodLabel(change.label, 40)) return null;
      const e = s.edits();
      if (k.added) {
        const rows = (e.addedKinds ?? []).map(r => (r.key !== key ? r : {
          ...r, ...(change.label !== undefined && change.label.trim() ? { label: change.label.trim() } : {}),
          ...(change.colour !== undefined ? { colour: change.colour } : {}),
        }));
        return { ...e, addedKinds: rows };
      }
      const ke = { ...(e.kindEdits ?? {}) };
      const x: KindEdit = { ...(ke[key] ?? {}) };
      if (change.label !== undefined) { if (change.label.trim()) x.label = change.label.trim(); else delete x.label; }
      if (change.colour !== undefined) x.colour = change.colour;
      ke[key] = x;
      return { ...e, kindEdits: ke };
    },
    setName(id: string, name: string): FurnitureEdits | null {
      const t = name.trim();
      if (t.length > 60 || CONTROL.test(t)) return null;
      const e = s.edits();
      if (isDrawn(id)) {
        const pe = { ...(e.pieceEdits ?? {}) };
        const x = { ...(pe[id] ?? {}) };
        if (t) x.name = t; else delete x.name;
        pe[id] = x;
        return { ...e, pieceEdits: pe };
      }
      if (isAdded(id)) {
        return { ...e, addedBoxes: (e.addedBoxes ?? []).map(b => (b.id !== id ? b : (({ name: _n, ...rest }) => (t ? { ...rest, name: t } : rest))(b))) };
      }
      return null;
    },
    setPlace(ids: readonly string[], place: PlaceChange | null): { next: FurnitureEdits; ids: string[] } | null {
      const e = s.edits();
      const pe = { ...(e.pieceEdits ?? {}) };
      const boxes = [...(e.addedBoxes ?? [])];
      const changed: string[] = [];
      for (const id of ids) {
        if (isDrawn(id)) {
          const x = { ...(pe[id] ?? {}) };
          if (place === null) { if (!x.place) continue; delete x.place; }
          else if ('dx' in place) { const at = s.placeOf(id)!; x.place = { ...at, x: at.x + place.dx, y: at.y + place.dy }; }
          else x.place = { ...place };
          pe[id] = x;
          changed.push(id);
        } else if (isAdded(id) && place !== null) {
          const i = boxes.findIndex(b => b.id === id);
          const b = boxes[i]!;
          boxes[i] = 'dx' in place ? { ...b, x: b.x + place.dx, y: b.y + place.dy }
            : { ...b, x: place.x, y: place.y, rot: place.rot, w: place.w, d: place.d, ...(place.floor ? { floor: place.floor } : {}) };
          changed.push(id);
        }
      }
      return changed.length ? { next: { ...e, pieceEdits: pe, addedBoxes: boxes }, ids: changed } : null;
    },
    addBox(box: NewBox): { next: FurnitureEdits; id: string } | null {
      const e = s.edits();
      let base: FurnitureEdits | null = e;
      const kind = box.kind ?? lastKind() ?? 'other';
      base = withKind(e, kind);
      if (!base) return null;
      const prefix = `${box.floor}-${kind}`;
      const used = [...(base.addedBoxes ?? [])].map(b => /^(.+)-(\d+)$/.exec(b.id)).filter(m => m && m[1] === prefix).map(m => Number(m![2]));
      const n = Math.max(900, base.lastAdded?.[prefix] ?? 0, ...used) + 1;
      const id = `${prefix}-${String(n).padStart(3, '0')}`;
      const added: AddedBox = {
        id, floor: box.floor, kind, ...normalisePlace(box.x, box.y, box.rot ?? 0, box.w ?? 0.6, box.d ?? 0.6), by: 'app',
        ...(box.name && goodLabel(box.name, 60) ? { name: box.name.trim() } : {}),
      };
      return { next: { ...base, addedBoxes: [...(base.addedBoxes ?? []), added], lastAdded: { ...(base.lastAdded ?? {}), [prefix]: n } }, id };
    },
    remove(ids: readonly string[]): FurnitureEdits {
      // drawn boxes: removed (BX); added boxes: taken out of the record (BE-2.5)
      const e = s.edits();
      const drawn = Object.fromEntries([...s.removed(), ...ids.filter(isDrawn)].map(id => [id, { removed: true as const }]));
      const next = withRemoved(e, drawn);
      return { ...next, addedBoxes: (next.addedBoxes ?? []).filter(b => !ids.includes(b.id)) };
    },
  };
}
