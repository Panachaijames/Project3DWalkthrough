// The light fittings (step FV2, docs/fv/FV-DESIGN.md FV-3.1 item 4, FV-3.6, FV-3.7). Owner: FV2 (the main session, 14 Dec
// 2026; the decisions are docs/contract-issues/FV5.md part 2, "Light fittings").
//   Drawn  one shape per fitting, by its kind: a flat disc (downlight, ceiling light, spot, light), a ball (pendant,
//          chandelier, wall light, floor lamp) or a bar (strip), at the fitting's plan size, in the kind's colour, unlit (they glow in
//          every light mode). One InstancedMesh per floor and kind, in the floor's group under `<floor> light fittings`; a
//          thin cord from the ceiling when a ceiling fitting hangs. Never colliders, walkables, late or pickable (raycast
//          off), never shadow casters (userData.fittings: light.ts leaves them alone); hidden while the build replay is in
//          its settings or plays.
//   Height a ceiling fitting hangs `z` mm below the underside (z0) of its floor's ceiling part containing it, else below the
//          wall height (Build settings followed: ctx.heights), and never above the wall height; a wall fitting stands `z` mm
//          above its floor's level. `z` is the kind's, or staff's edit.
//   Legend the panel's `lights` slot (after the furniture's), only when the model has fittings: one row per kind (the
//          model's order) with a show tick (view state, never saved), the colour, the name, the count and the height in mm.
//          Staff (editBoxes) change the colour, the name (1 - 40 characters) and the height (0 - 5,000 mm); each change is one
//          `scenechange` (index.ts). A member equal to the model's is dropped; "As drawn" drops every edit. Clients read.
//   Night  spots(): the fittings of the shown kinds feed light.ts's pool of 4 lamps (null when the model has none: the rooms
//          then, as before). onChange tells light.ts the spots moved (a tick, a height, Build settings).
//   Not drawn: a kind's library model (`model`, FV-3.7's "or the kind's library model"): read, kept and saved, deferred.
// lightKindEditsOf is the record's lenient reader (the API's fv_lights.py keeps the same rules; the staff app imports this one).
// Every text goes in with textContent (ui/dom.ts el()); kind labels are untrusted.
import {
  BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3,
  type BufferGeometry, type Raycaster,
} from 'three';
import type { FloorRecord, LightFitting, LightKind, LightKindEdit, Part, ViewerContext } from '../contracts';
import { el } from '../ui/dom';

/** The word an offline template's viewer must hold to draw the fittings (the API's offline.py checks it). */
export const FITTINGS_FORMAT = 'light-fittings/1';
export const LIGHT_LABEL_MAX = 40;
export const LIGHT_Z_MAX = 5000;
const MAGENTA = '#ff2bd6';
const COLOUR = /^#[0-9a-f]{6}$/;
const MODEL_KEY = /^m[0-9a-f]{12}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A kind's label as kept: trimmed, 1 - 40 characters, no control character; null when it cannot be kept. */
export function lightLabel(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length >= 1 && t.length <= LIGHT_LABEL_MAX && !CONTROL.test(t) ? t : null;
}

/** One kind's edit read leniently: each member kept only when good; null when nothing is left. Members in the contract's order. */
export function lightKindEditOf(raw: unknown): LightKindEdit | null {
  if (!isObj(raw)) return null;
  const out: LightKindEdit = {};
  const label = lightLabel(raw.label);
  if (label !== null) out.label = label;
  if (typeof raw.colour === 'string' && COLOUR.test(raw.colour) && raw.colour !== MAGENTA) out.colour = raw.colour;
  if (num(raw.z) && raw.z >= 0 && raw.z <= LIGHT_Z_MAX) out.z = raw.z;
  if (typeof raw.model === 'string' && MODEL_KEY.test(raw.model)) out.model = raw.model;
  return Object.keys(out).length ? out : null;
}

/**
 * The record's `lightKindEdits` read leniently (FV-3.4): an object of kind key -> edit; a bad member is dropped, an entry left
 * empty is dropped, and with `keys` (the model's lightKinds) an entry of another key is dropped. Anything else gives {}.
 */
export function lightKindEditsOf(raw: unknown, keys?: ReadonlySet<string>): Record<string, LightKindEdit> {
  const out: Record<string, LightKindEdit> = {};
  if (!isObj(raw)) return out;
  for (const [key, v] of Object.entries(raw)) {
    if (keys && !keys.has(key)) continue;
    const e = lightKindEditOf(v);
    if (e) out[key] = e;
  }
  return out;
}

export type FittingShape = 'disc' | 'ball' | 'bar';
const SHAPES: Record<string, FittingShape> = {
  downlight: 'disc', 'ceiling-light': 'disc', spot: 'disc', light: 'disc',
  pendant: 'ball', chandelier: 'ball', 'wall-light': 'ball', 'floor-lamp': 'ball', strip: 'bar',
};
/** The shape a kind is drawn as (a kind the builder may add later: a disc). */
export const shapeOf = (key: string): FittingShape => SHAPES[key] ?? 'disc';

/** Thicknesses and the limits of a shape's size (m). */
export const FIT = { disc: 0.03, bar: 0.04, cord: 0.006, minSize: 0.05, maxDisc: 3, maxBall: 1.2, minBall: 0.08, maxBar: 8, lampBelow: 0.25, lampMin: 0.5 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Even-odd test of a point in a ring (model frame). */
function inRing(x: number, y: number, ring: readonly (readonly number[])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number], [xj, yj] = ring[j] as [number, number];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** The underside of the lowest ceiling part of `parts` containing (x, y), above the floor's level; null when none does. */
export function ceilingAt(parts: readonly Part[], x: number, y: number): number | null {
  let best: number | null = null;
  for (const p of parts) {
    if (!inRing(x, y, p.o) || p.h.some(h => inRing(x, y, h))) continue;
    if (best === null || p.z0 < best) best = p.z0;
  }
  return best;
}

/** Where one fitting's shape sits: its centre's height above the floor's level, its scale, and the cord (null: none). */
export interface FittingPlace { y: number; sx: number; sy: number; sz: number; cord: { y: number; length: number } | null }
/**
 * The place of a fitting (pure, for the tests): `ceiling` the underside above the floor's level where it stands (null: none),
 * `height` the wall height now, `z` mm (below the ceiling, or above the floor for mount 'wall').
 */
export function placeOf(fit: Pick<LightFitting, 'w' | 'd'>, shape: FittingShape, mount: LightKind['mount'], z: number,
  ceiling: number | null, height: number): FittingPlace {
  const drop = z / 1000;
  const size = shape === 'ball'
    ? (() => { const s = clamp(Math.min(fit.w, fit.d), FIT.minBall, FIT.maxBall); return { sx: s, sy: s, sz: s }; })()
    : shape === 'bar'
      ? { sx: clamp(fit.w, FIT.minSize, FIT.maxBar), sy: FIT.bar, sz: clamp(fit.d, FIT.minSize, FIT.maxBar) }
      : { sx: clamp(fit.w, FIT.minSize, FIT.maxDisc), sy: FIT.disc, sz: clamp(fit.d, FIT.minSize, FIT.maxDisc) };
  if (mount === 'wall') return { y: drop, ...size, cord: null };
  const under = Math.min(ceiling ?? height, height);
  const top = under - drop;
  return { y: top - size.sy / 2, ...size, cord: drop > 0 ? { y: under - drop / 2, length: drop } : null };
}

/** A night lamp's spot (light.ts): model frame x, y and the height above its floor's level. */
export interface FittingSpot { floor: string; x: number; y: number; z: number }

export interface FittingsPart {
  /** The record's member, read leniently against the model's kinds; draws it. No event. */
  set(raw: unknown): void;
  /** The edits now: a plain copy, entries never empty ({} when none). */
  get(): Record<string, LightKindEdit>;
  /** The lamp spots of the shown kinds; null when the model has no fitting (light.ts then lights the rooms). */
  spots(): FittingSpot[] | null;
  /** Called when the spots move (a show tick, a height, Build settings). */
  onChange(fn: () => void): void;
  /** The legend's block (null when the model has no fitting). */
  readonly el: HTMLElement | null;
}

interface KindState { kind: LightKind; shape: FittingShape; mat: MeshBasicMaterial; shown: boolean; count: number }
interface Row { el: HTMLElement; show: HTMLInputElement; colour: HTMLInputElement | HTMLElement; label: HTMLInputElement | HTMLElement; z: HTMLInputElement | HTMLElement }
interface FloorBatch { f: FloorRecord; group: Group; ceilings: Part[]; byKind: Map<string, { fits: LightFitting[]; mesh: InstancedMesh; cords: InstancedMesh | null }> }

const noRaycast = (_r: Raycaster, _i: unknown[]): void => {};

export function createFittings(ctx: ViewerContext, staff: boolean, edited: () => void): FittingsPart {
  const fittings = ctx.model.lights ?? [];
  const kindList = ctx.model.lightKinds ?? [];
  const keys = new Set(kindList.map(k => k.key));
  let edits: Record<string, LightKindEdit> = {};
  const listeners: (() => void)[] = [];
  const changed = () => { for (const fn of listeners) fn(); };

  const heightNow = (f: FloorRecord): number => { const H = ctx.heights?.settings[f.key]?.height; return num(H) && H > 0 ? H : f.wallHeight; };
  const kinds = new Map<string, KindState>();
  for (const k of kindList) {
    if (kinds.has(k.key)) continue;
    const mat = ctx.disposer.track(new MeshBasicMaterial({ color: k.colour }));
    kinds.set(k.key, { kind: k, shape: shapeOf(k.key), mat, shown: true, count: fittings.filter(f => f.kind === k.key).length });
  }
  const zOf = (s: KindState) => edits[s.kind.key]?.z ?? s.kind.z;
  const colourOf = (s: KindState) => edits[s.kind.key]?.colour ?? s.kind.colour;
  const labelOf = (s: KindState) => edits[s.kind.key]?.label ?? s.kind.label;

  // ---- the meshes
  const geometry: Record<FittingShape | 'cord', BufferGeometry> | null = fittings.length ? {
    disc: ctx.disposer.track(new CylinderGeometry(0.5, 0.5, 1, 24)),
    ball: ctx.disposer.track(new SphereGeometry(0.5, 16, 12)),
    bar: ctx.disposer.track(new BoxGeometry(1, 1, 1)),
    cord: ctx.disposer.track(new CylinderGeometry(1, 1, 1, 6)),
  } : null;
  const cordMat = fittings.length ? ctx.disposer.track(new MeshBasicMaterial({ color: '#4a4a4a' })) : null;
  const batches: FloorBatch[] = [];
  if (geometry && cordMat) {
    for (const f of ctx.floors) {
      const mine = fittings.filter(x => x.floor === f.key && kinds.has(x.kind));
      if (!mine.length) continue;
      const group = new Group();
      group.name = `${f.key} light fittings`;
      group.userData.fittings = true;
      f.group.add(group);
      const ceilings = ctx.model.parts.filter(p => p.floor === f.key && p.kind === 'ceiling');
      const byKind = new Map<string, { fits: LightFitting[]; mesh: InstancedMesh; cords: InstancedMesh | null }>();
      for (const [key, s] of kinds) {
        const fits = mine.filter(x => x.kind === key);
        if (!fits.length) continue;
        const mesh = new InstancedMesh(geometry[s.shape], s.mat, fits.length);
        mesh.name = `light ${key}`;
        mesh.userData.fittings = true;
        mesh.frustumCulled = false;
        mesh.raycast = noRaycast;
        group.add(mesh);
        const cords = s.kind.mount === 'ceiling' ? new InstancedMesh(geometry.cord, cordMat, fits.length) : null;
        if (cords) {
          cords.name = `light ${key} cords`;
          cords.userData.fittings = true;
          cords.frustumCulled = false;
          cords.raycast = noRaycast;
          group.add(cords);
        }
        byKind.set(key, { fits, mesh, cords });
      }
      batches.push({ f, group, ceilings, byKind });
    }
  }
  ctx.disposer.add(() => {
    for (const b of batches) {
      b.group.removeFromParent();
      for (const k of b.byKind.values()) { k.mesh.dispose(); k.cords?.dispose(); }
    }
  });

  const m4 = new Matrix4(), q = new Quaternion(), pos = new Vector3(), scale = new Vector3(), UP = new Vector3(0, 1, 0);
  const zero = new Matrix4().makeScale(0, 0, 0);
  function placeAll(): void {
    for (const b of batches) {
      const H = heightNow(b.f);
      for (const [key, k] of b.byKind) {
        const s = kinds.get(key)!;
        const z = zOf(s);
        k.fits.forEach((fit, i) => {
          const p = placeOf(fit, s.shape, s.kind.mount, z, s.kind.mount === 'ceiling' ? ceilingAt(b.ceilings, fit.x, fit.y) : null, H);
          q.setFromAxisAngle(UP, (fit.rot * Math.PI) / 180);
          k.mesh.setMatrixAt(i, m4.compose(pos.set(fit.x, b.f.modelLevel + p.y, -fit.y), q, scale.set(p.sx, p.sy, p.sz)));
          if (k.cords) {
            k.cords.setMatrixAt(i, p.cord
              ? m4.compose(pos.set(fit.x, b.f.modelLevel + p.cord.y, -fit.y), q.identity(), scale.set(FIT.cord, p.cord.length, FIT.cord))
              : zero);
          }
        });
        k.mesh.instanceMatrix.needsUpdate = true;
        if (k.cords) k.cords.instanceMatrix.needsUpdate = true;
      }
    }
  }

  const running = () => { const phase = ctx.replay?.phase; return phase === 'settings' || phase === 'play'; };
  function sync(): void {
    const off = running();
    for (const b of batches) {
      b.group.visible = !off;
      for (const [key, k] of b.byKind) {
        const on = kinds.get(key)?.shown ?? false;
        k.mesh.visible = on;
        if (k.cords) k.cords.visible = on;
      }
    }
  }
  ctx.disposer.add(ctx.bus.on('replayPhase', () => sync()));
  ctx.disposer.add(ctx.bus.on('settings', () => { placeAll(); changed(); }));

  // ---- the legend
  const rows = new Map<string, Row>();
  let block: HTMLElement | null = null;
  let master: HTMLInputElement | null = null;
  let resetBtn: HTMLButtonElement | null = null;
  let note: HTMLElement | null = null;
  if (fittings.length) {
    master = el('input', { wt: 'lights-all', attrs: { type: 'checkbox', 'aria-label': 'Show the light fittings' } });
    master.checked = true;
    for (const s of kinds.values()) {
      const key = s.kind.key, name = s.kind.label;
      const show = el('input', { wt: 'light-show', title: 'Show these fittings', attrs: { type: 'checkbox', 'aria-label': `Show ${name}` } });
      show.checked = true;
      const colour = staff
        ? el('input', { wt: 'light-colour', title: 'The colour', attrs: { type: 'color', 'aria-label': `${name}: colour` } })
        : el('i', { wt: 'light-swatch' });
      const label = staff
        ? el('input', { wt: 'light-label', title: `A name, 1 - ${LIGHT_LABEL_MAX} characters`, attrs: { type: 'text', maxlength: String(LIGHT_LABEL_MAX), autocomplete: 'off', spellcheck: 'false', 'aria-label': `${name}: name` } })
        : el('span', { wt: 'light-label' });
      const count = el('span', { wt: 'light-count', text: String(s.count) });
      const zTitle = s.kind.mount === 'wall' ? 'mm above the floor' : 'mm below the ceiling';
      const z = staff
        ? el('input', { wt: 'light-z', title: `${zTitle}, 0 to ${LIGHT_Z_MAX}`, attrs: { type: 'text', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false', 'aria-label': `${name}: ${zTitle}` } })
        : el('span', { wt: 'light-z', title: zTitle });
      const row = el('div', { wt: 'light-row', attrs: { 'data-kind': key, 'data-mount': s.kind.mount } }, [show, colour, label, count, z]);
      rows.set(key, { el: row, show, colour, label, z });
    }
    resetBtn = staff ? el('button', { wt: 'lights-reset', attrs: { type: 'button' }, title: 'Every kind as the drawing gave it', text: 'As drawn' }) : null;
    note = el('div', { wt: 'lights-note', attrs: { role: 'status' } });
    block = el('div', { wt: 'lights', attrs: { 'data-fittings': FITTINGS_FORMAT } }, [
      el('div', { wt: 'lights-titlebar' }, [el('span', { wt: 'lights-title', text: 'Light fittings' }), el('label', {}, [master, ' show'])]),
      el('div', { wt: 'lights-hint', text: 'Height in mm below the ceiling (wall lights: above the floor).' }),
      el('div', { wt: 'lights-head' }, [el('span'), el('span'), el('span', { text: 'Kind' }), el('span', { text: 'n' }), el('span', { text: 'mm' })]),
      ...[...rows.values()].map(r => r.el),
      resetBtn,
      note,
    ]);
    if (staff) block.setAttribute('data-editable', '');
    ctx.panel.slot('lights').append(block);
    ctx.disposer.add(() => block?.remove());
  }

  function showRows(): void {
    for (const [key, r] of rows) {
      const s = kinds.get(key)!;
      const e = edits[key];
      const c = colourOf(s), l = labelOf(s), z = zOf(s);
      if (r.colour instanceof HTMLInputElement) r.colour.value = c; else r.colour.style.background = c;
      if (r.label instanceof HTMLInputElement) { if (document.activeElement !== r.label) r.label.value = l; } else r.label.textContent = l;
      if (r.z instanceof HTMLInputElement) { if (document.activeElement !== r.z) { r.z.value = String(z); r.z.removeAttribute('data-bad'); } } else r.z.textContent = String(z);
      if (e) r.el.setAttribute('data-edited', ''); else r.el.removeAttribute('data-edited');
      r.show.checked = s.shown;
    }
    if (master) {
      const list = [...kinds.values()];
      master.checked = list.every(s => s.shown);
      master.indeterminate = !master.checked && list.some(s => s.shown);
    }
    if (resetBtn) resetBtn.disabled = !Object.keys(edits).length;
  }
  function paint(): void { for (const s of kinds.values()) s.mat.color.set(colourOf(s)); }

  /** Staff's change of one member: equal to the model's (or undefined) drops it; an entry left empty is dropped. */
  function editKind(key: string, member: keyof LightKindEdit, value: string | number | undefined): void {
    const s = kinds.get(key);
    if (!s) return;
    const e: LightKindEdit = { ...(edits[key] ?? {}) };
    const model = member === 'label' ? s.kind.label : member === 'colour' ? s.kind.colour : member === 'z' ? s.kind.z : undefined;
    if (value === undefined || value === model) delete e[member];
    else (e as Record<string, unknown>)[member] = value;
    const next = { ...edits };
    if (Object.keys(e).length) next[key] = lightKindEditOf(e) ?? e; else delete next[key];
    edits = next;
    paint();
    placeAll();
    showRows();
    changed();
    edited();
  }

  if (block) {
    const say = (text: string) => { if (note) note.textContent = text; };
    const rowOf = (t: EventTarget | null): string | null => {
      const r = t instanceof Element ? t.closest('[data-wt=light-row]') : null;
      return r?.getAttribute('data-kind') ?? null;
    };
    ctx.disposer.listen(block, 'change', e => {
      const t = e.target;
      if (t === master) {
        for (const s of kinds.values()) s.shown = master!.checked;
        sync(); showRows(); changed();
        return;
      }
      const key = rowOf(t);
      const s = key ? kinds.get(key) : undefined;
      const r = key ? rows.get(key) : undefined;
      if (!key || !s || !r || !(t instanceof HTMLInputElement)) return;
      say('');
      if (t === r.show) {
        s.shown = t.checked;
        sync(); showRows(); changed();
      } else if (t === r.colour) {
        const c = t.value.trim().toLowerCase();
        if (c === MAGENTA) { say('Magenta marks the selected boxes: choose another colour.'); showRows(); return; }
        if (!COLOUR.test(c)) { showRows(); return; }
        editKind(key, 'colour', c);
      } else if (t === r.label) {
        const v = t.value.trim();
        if (!v) { showRows(); return; }                                         // empty: no change
        const l = lightLabel(v);
        if (l === null) { say(`A name is 1 - ${LIGHT_LABEL_MAX} characters.`); showRows(); return; }
        editKind(key, 'label', l);
      } else if (t === r.z) {
        const v = t.value.trim();
        const n = /^[0-9]{1,4}$/.test(v) ? Number(v) : NaN;
        if (!(n >= 0 && n <= LIGHT_Z_MAX)) { t.setAttribute('data-bad', ''); say(`A height is 0 to ${LIGHT_Z_MAX} mm.`); return; }
        editKind(key, 'z', n);
      }
    });
    ctx.disposer.listen(block, 'keydown', e => {
      const k = e as KeyboardEvent, t = k.target;
      if (!(t instanceof HTMLInputElement) || (t.getAttribute('data-wt') !== 'light-label' && t.getAttribute('data-wt') !== 'light-z')) return;
      k.stopPropagation();                                                     // typing is not a walk key
      if (k.key === 'Enter') t.blur();
      else if (k.key === 'Escape') { t.blur(); showRows(); }
    });
    if (resetBtn) ctx.disposer.listen(resetBtn, 'click', () => {
      if (!Object.keys(edits).length) return;
      edits = {};
      paint(); placeAll(); showRows(); changed(); edited();
    });
  }

  paint();
  placeAll();
  sync();
  showRows();

  return {
    set(raw) {
      edits = lightKindEditsOf(raw, keys);
      paint(); placeAll(); showRows(); changed();
    },
    get: () => JSON.parse(JSON.stringify(edits)) as Record<string, LightKindEdit>,
    spots() {
      if (!batches.length) return null;
      const out: FittingSpot[] = [];
      for (const b of batches) {
        const H = heightNow(b.f);
        for (const [key, k] of b.byKind) {
          const s = kinds.get(key)!;
          if (!s.shown) continue;
          const z = zOf(s);
          for (const fit of k.fits) {
            const p = placeOf(fit, s.shape, s.kind.mount, z, s.kind.mount === 'ceiling' ? ceilingAt(b.ceilings, fit.x, fit.y) : null, H);
            const lamp = s.kind.mount === 'wall' ? p.y : p.y - p.sy / 2 - FIT.lampBelow;
            out.push({ floor: b.f.key, x: fit.x, y: fit.y, z: Math.max(FIT.lampMin, lamp) });
          }
        }
      }
      return out;
    },
    onChange(fn) { listeners.push(fn); },
    get el() { return block; },
  };
}
