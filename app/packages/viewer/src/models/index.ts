// installModels: the model layer of step FV (docs/fv/FV-DESIGN.md FV-2.6): real furniture models in place of the coloured
// boxes. Written by the main session on 11 Dec 2026 (step FV1; the scaffold FV0's tracer answered null). The signature
// (contracts.ts InstallModels) is the scaffold's; viewer.ts installs it after the furniture and before the replay, and adds
// its tick to the loop.
//   Which     every live box's model by resolveModels (resolve.ts: its own choice > this version's family choice > the
//             library model holding its family > its kind's choice > the box) from the record's modelChoices (the
//             furniture's record, so undo, boxeschange and the saver carry them) and the library (project.library, then
//             setLibrary).
//   Where     modelFrame (place.ts) from the box as drawn and as it stands now, the version's placements
//             (project.placements) and the library model's origin. The model hangs under its box mesh (after the outline,
//             which boxes.ts reads as children[0]) in a group whose matrix = boxLocal^-1 . frame, redone after every placing
//             of the boxes (furniture onPlaced): it follows the floor group, the kind's show tick, deletions and dropBox,
//             and never takes the box's scale. A negative determinant mirrors it (three turns the winding itself).
//   The box   stays, unseen: it wears two invisible materials (its `veil`, boxes.ts dress), so Walk still collides with it
//             and every pick still finds it (both read the box meshes only, never their children).
//   Replay    while the build replay is in its settings or plays, no model hangs under a box and the boxes wear their
//             kinds' look; at its end the models come back (each file's materials put back to the look they loaded with:
//             the replay's first fade reached them before its phase was told).
//   Close-up  in Walk and Ghost a box whose nearest point lies within 2 m of the eye shows the close-up copy (when its model
//             has one and it has loaded; the every-piece copy until then), checked every 10 frames; Orbit: every-piece.
//   Budget    shown(): the every-piece copies' triangles (the library's counts) of the boxes that show a model or wait for
//             one, and the heaviest model by its total (FurnitureApi.budget adds the structure and the plain boxes).
//   Card      infoOf(id): the Model row's facts; library(): its list; drawnLike(id): "Mirror like this one"'s boxes. After
//             every refresh the card is asked to look again (select.ts refresh: drawn only when what it says changed).
//   Tick      the legend's "Models" tick (setVisible, not saved), in the legend's title bar, only while a box resolves to a
//             library model. Its data-wt word `furniture-models-tick` is also how the API tells an offline template that
//             shows models (services/api walkthrough_api/offline.py VIEWER_OF_MODELS): keep the two the same.
//   Files     files(): the library models the live boxes resolve to (each once, the show ticks aside) and their copies'
//             bytes, for the Downloads line's size of the offline file (FV-2.9; FurnitureApi.modelFiles).
// Texts from the library (names, families) are untrusted: none goes into the DOM here.
import { Group, LineBasicMaterial, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import type { InstallModels, LibraryModelView, ModelFiles, ModelInfo, ModelsApi, Placement, ViewerContext, ViewerLibrary } from '../contracts';
import { dress } from '../furniture/boxes';
import { furnitureHooks } from '../furniture/index';
import { el } from '../ui/dom';
import type { FurnitureState, ItemState } from '../furniture/types';
import { makeCopyCache, readGlb, type ReadCopy } from './load';
import { modelFrame } from './place';
import { BOX, familyForm, resolveModels, type Resolution } from './resolve';

/** The close-up copy shows within this many metres of the eye (Walk and Ghost). */
export const NEAR_M = 2;
/** The close-up check runs every this many frames. */
export const NEAR_EVERY = 10;

const D2R = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A placement as served (lenient: an odd one is no placement). */
function placementOf(v: unknown): Placement | null {
  if (!isObj(v) || !finite(v.x) || !finite(v.y) || !finite(v.turn)) return null;
  const flip = v.flip === 'x' || v.flip === 'y' ? v.flip : undefined;
  const variant = v.variant === 'mirrorX' || v.variant === 'mirrorY' || v.variant === 'turned180' ? v.variant : undefined;
  return { x: v.x, y: v.y, turn: v.turn, ...(flip ? { flip } : {}), ...(variant ? { variant } : {}) };
}

/** The library's usable models by key, in library order (the first of a key kept; an entry without a copy left out). */
function modelsOf(lib: ViewerLibrary | null): Map<string, LibraryModelView> {
  const out = new Map<string, LibraryModelView>();
  for (const m of isObj(lib) && Array.isArray(lib.models) ? lib.models : []) {
    if (!isObj(m) || typeof m.key !== 'string' || out.has(m.key) || typeof m.copies?.piece?.url !== 'string') continue;
    out.set(m.key, m);
  }
  return out;
}

interface Hung { item: ItemState; key: string; url: string; wrap: Group }

/** The model layer on a furniture module's state (tests give their own reader). */
export function makeModels(ctx: ViewerContext, st: FurnitureState, read: ReadCopy = readGlb): ModelsApi {
  let byKey = modelsOf(ctx.project.library ?? null);
  const placements = new Map<string, Placement>();
  for (const [id, v] of Object.entries(isObj(ctx.project.placements) ? ctx.project.placements : {})) {
    const p = placementOf(v);
    if (p) placements.set(id, p);
  }
  const offset: [number, number] = [ctx.model.offset?.[0] ?? 0, ctx.model.offset?.[1] ?? 0];
  const veil = {
    face: ctx.disposer.track(new MeshBasicMaterial({ visible: false })),
    edge: ctx.disposer.track(new LineBasicMaterial({ visible: false })),
  };
  let visible = true, gone = false, frames = 0;
  let near = new Set<string>();
  let res: Resolution = { models: new Map(), gone: [], from: new Map(), missing: new Map() };
  const hung = new Map<string, Hung>();
  const files = makeCopyCache(read, () => { if (!gone) refresh(); }, message => console.warn(message));
  ctx.disposer.add(() => { gone = true; files.dispose(); });

  const running = () => { const phase = ctx.replay?.phase; return phase === 'settings' || phase === 'play'; };
  const modelOf = (id: string): LibraryModelView | undefined => { const key = res.models.get(id); return key && key !== BOX ? byKey.get(key) : undefined; };
  const copyUrl = (p: ItemState, m: LibraryModelView) => (near.has(p.e.id) && m.copies.close ? m.copies.close.url : m.copies.piece.url);

  function hang(id: string, item: ItemState, key: string, url: string): void {
    const scene = files.get(url).scene;
    if (!scene) return;
    const wrap = new Group();
    wrap.name = `model:${key}:${id}`;
    wrap.matrixAutoUpdate = false;
    wrap.userData = { model: key, piece: id };
    wrap.add(scene.clone(true));
    item.mesh.add(wrap);                                             // after the outline (children[0])
    item.veil = veil;
    dress(item);
    hung.set(id, { item, key, url, wrap });
  }
  function unhang(id: string): void {
    const h = hung.get(id);
    if (!h) return;
    h.wrap.removeFromParent();
    h.item.veil = null;
    dress(h.item);
    hung.delete(id);
  }

  /** Every box's model again: resolution, files asked for, models hung or taken off, then placed. */
  function refresh(): void {
    if (gone) return;
    const live = st.items.filter(p => !p.removed);
    res = resolveModels(live.map(p => ({ id: p.e.id, kind: p.e.kind, family: p.e.family })), st.edits().modelChoices, [...byKey.values()]);
    const on = visible && !running();
    const want = new Map<string, { item: ItemState; key: string; url: string }>();
    if (visible) for (const p of live) {
      const m = modelOf(p.e.id);
      if (!m) continue;
      const wanted = copyUrl(p, m), piece = m.copies.piece.url;
      let url: string | null = files.get(wanted).state === 'ready' ? wanted : null;
      if (!url && wanted !== piece && files.get(piece).state === 'ready') url = piece;   // the close-up copy is on its way
      if (url) want.set(p.e.id, { item: p, key: m.key, url });
    }
    for (const [id, h] of [...hung]) {
      const w = want.get(id);
      if (!on || !w || w.item !== h.item || w.key !== h.key || w.url !== h.url) unhang(id);
    }
    if (on) for (const [id, w] of want) if (!hung.has(id)) hang(id, w.item, w.key, w.url);
    place();
    showTick();
    st.select?.refresh?.();                                          // the card says what the boxes show now
  }

  // ---------------------------------------------------------------- the legend's "Models" tick (FV-2.1 item 3)
  let tickBox: HTMLInputElement | null = null, tickLine: HTMLLabelElement | null = null;
  function showTick(): void {
    const any = [...res.models.values()].some(k => k !== BOX && byKey.has(k));
    if (!any && !tickLine) return;
    if (!tickLine) {
      const box = el('input', { wt: 'furniture-models-tick', attrs: { type: 'checkbox', 'aria-label': 'Show the models' } });
      const line = el('label', { wt: 'furniture-models', title: "The library's models in place of the boxes (not saved)" }, [box, ' Models']);
      const slot = ctx.panel.slot('furniture');
      (slot.querySelector('[data-wt=furniture-titlebar]') ?? slot).append(line);
      ctx.disposer.listen(box, 'change', () => api.setVisible?.(box.checked));
      ctx.disposer.add(() => line.remove());
      tickBox = box; tickLine = line;
    }
    tickBox!.checked = visible;
    tickLine.style.display = any ? '' : 'none';
  }

  const M = new Matrix4(), inv = new Matrix4(), pos = new Vector3(), quat = new Quaternion(), scl = new Vector3();
  /** Each hung model's matrix from its box now (R5, R6), in the box's own frame. */
  function place(): void {
    if (!hung.size) return;
    const flips = st.edits().modelChoices?.flips ?? {};
    for (const [id, h] of hung) {
      const p = h.item, m = byKey.get(h.key);
      if (!m) continue;
      const f = modelFrame({
        drawn: p.d, now: p.e, offset, placement: placements.get(id) ?? null,
        origin: m.origin === 'insertion' ? 'insertion' : 'centre', flipped: flips[id] === true,
      });
      pos.set(f.at[0] - offset[0], p.fl.modelLevel + p.z0mm / 1000, -(f.at[1] - offset[1]));   // plan (x, y) -> (x, z = -y)
      quat.setFromAxisAngle(UP, f.turn * D2R);
      scl.set(f.mx, 1, f.my);                                                                  // plan y is three's -z
      M.compose(pos, quat, scl);
      p.mesh.updateMatrix();
      h.wrap.matrix.copy(inv.copy(p.mesh.matrix).invert()).multiply(M);
      h.wrap.matrixWorldNeedsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- the close-up copies (Walk and Ghost)
  const eye = new Vector3(), local = new Vector3(), world = new Vector3(), invWorld = new Matrix4();
  function nearNow(): Set<string> {
    const out = new Set<string>();
    const mode = ctx.modes?.mode;
    if (!visible || (mode !== 'walk' && mode !== 'ghost')) return out;
    ctx.camera.getWorldPosition(eye);
    for (const p of st.items) {
      if (p.removed || !p.mesh.visible || !modelOf(p.e.id)?.copies.close) continue;
      invWorld.copy(p.mesh.matrixWorld).invert();
      local.copy(eye).applyMatrix4(invWorld);                                                 // the unit box: x, z in +-0.5, y 0 - 1
      local.set(clamp(local.x, -0.5, 0.5), clamp(local.y, 0, 1), clamp(local.z, -0.5, 0.5));
      world.copy(local).applyMatrix4(p.mesh.matrixWorld);
      if (world.distanceTo(eye) <= NEAR_M) out.add(p.e.id);
    }
    return out;
  }
  const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(x => b.has(x));
  function checkNear(): void {
    const next = nearNow();
    if (!sameSet(near, next)) { near = next; refresh(); }
  }

  st.onEdit(() => refresh());
  st.onPlaced(() => place());
  ctx.disposer.add(ctx.bus.on('replayPhase', () => {
    refresh();                                                       // off while it runs, back at its end
    files.restoreLooks();
  }));
  ctx.disposer.add(ctx.bus.on('mode', () => checkNear()));
  refresh();

  const api: ModelsApi = {
    setLibrary(lib) {
      byKey = modelsOf(lib);
      const keep = new Set<string>();
      for (const m of byKey.values()) { keep.add(m.copies.piece.url); if (m.copies.close) keep.add(m.copies.close.url); }
      for (const [id, h] of [...hung]) if (!keep.has(h.url)) unhang(id);
      files.keepOnly(keep);
      refresh();
    },
    shown() {
      const per = new Map<string, number>();
      let triangles = 0;
      if (visible) for (const p of st.items) {
        if (p.removed || !p.kind.visible) continue;
        const m = modelOf(p.e.id);
        if (!m || (files.has(m.copies.piece.url) && files.get(m.copies.piece.url).state === 'failed')) continue;
        const n = finite(m.copies.piece.triangles) && m.copies.piece.triangles > 0 ? Math.round(m.copies.piece.triangles) : 0;
        triangles += n;
        per.set(m.key, (per.get(m.key) ?? 0) + n);
      }
      let heaviest: { name: string; triangles: number } | null = null;
      for (const [key, n] of per) if (!heaviest || n > heaviest.triangles) heaviest = { name: String(byKey.get(key)?.name ?? key), triangles: n };
      return { triangles, heaviest };
    },
    files(): ModelFiles {
      const keys = new Set<string>();
      for (const p of st.items) {
        const m = p.removed ? undefined : modelOf(p.e.id);
        if (m) keys.add(m.key);
      }
      const size = (v: unknown) => (finite(v) && v > 0 ? Math.round(v) : 0);
      let bytes = 0, closeBytes = 0;
      for (const key of keys) {
        const m = byKey.get(key)!;
        bytes += size(m.copies.piece.bytes);
        if (m.copies.close) closeBytes += size(m.copies.close.bytes);
      }
      return { models: keys.size, bytes, closeBytes };
    },
    tick() {
      if (gone || ++frames % NEAR_EVERY) return;
      checkNear();
    },
    setVisible(on) {
      if (visible === !!on) return;
      visible = !!on;
      if (!visible) near = new Set();
      refresh();
    },
    get visible() { return visible; },
    library: () => [...byKey.values()],
    drawnLike(id) {
      const p = st.itemOf.get(id);
      const form = p && !p.removed ? familyForm(p.e.family) : '';
      if (!p || !form) return [];
      // the same way: the same block variant and INSERT mirror (none: drawn like the family's first piece); boxes without
      // a placement are one way of their own
      const way = (q: ItemState) => { const pl = placements.get(q.e.id); return pl ? `${pl.variant ?? ''}/${pl.flip ?? ''}` : 'box'; };
      const mine = way(p);
      return st.items.filter(q => !q.removed && familyForm(q.e.family) === form && way(q) === mine).map(q => q.e.id);
    },
    infoOf(id): ModelInfo | null {
      const p = st.itemOf.get(id);
      if (!p || p.removed) return null;
      const key = res.models.get(id) ?? BOX, from = res.from.get(id) ?? 'none';
      const flipped = st.edits().modelChoices?.flips?.[id] === true;
      const m = modelOf(id);
      if (!m) return { key: BOX, name: null, from, by: null, state: res.missing.has(id) ? 'gone' : 'box', flipped };
      const pieceFile = files.has(m.copies.piece.url) ? files.get(m.copies.piece.url) : null;
      // FVR R2-3: with the Models tick off (or the replay running) nothing is hung and nothing is asked for: the box shows, and
      // that is not "loading" ('box' says so; the card adds that the tick is off). Only a file wanted now can be on its way.
      const state = hung.has(id) ? 'shown' : pieceFile?.state === 'failed' ? 'failed' : !visible || running() ? 'box' : 'loading';
      return { key, name: String(m.name ?? key), from, by: placements.has(id) ? 'insert' : 'box', state, flipped };
    },
  };
  return api;
}

export const installModels: InstallModels = ctx => {
  const st = furnitureHooks.get(ctx);
  return st ? makeModels(ctx, st) : null;
};
