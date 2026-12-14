// The wall looks (step FV2, docs/fv/FV-DESIGN.md FV-4): a colour per kind of structure. Owner: FV2 (the main session).
//   Colouring: core/build.ts leaves on each merged mesh of parts its look runs (model/looks.ts LOOK_RUNS: which vertices are
//   which group). A mesh none of whose groups has a look is left exactly as built. Once one of its groups has a look it gets
//   a per-vertex colour (the look, or the drawing's colour for the other groups) and its material takes white with
//   vertexColors, which draws the same colour as before for every vertex without a look; with no look left it goes back to
//   the built material (no attribute, its own colour). The slabs' plates (one mesh and material each) take the slabs' look
//   on their material. Edges, the glass's opacity and the Glass tick are untouched; the replay keeps its own fills.
//   A mesh whose runs do not add up to its vertices (never with today's build) is left as built.
//   The legend: a block in the panel's legend slot, one row per group the model has. Staff (editBoxes): always, and a click
//   on a row's swatch opens the palette (the furniture legend's 30 colours, the browser's picker, "Back to the drawing's
//   colour"; the selection's magenta refused with a word). Clients: only when some look is set, read only.
// Every text goes in with textContent (ui/dom.ts el()).
import { BufferAttribute, Color, type Material, Mesh, MeshStandardMaterial } from 'three';
import type { BuiltScene, LookGroup, Looks, ViewerContext } from '../contracts';
import { MAGENTA_REFUSED, PALETTE } from '../furniture/legend';
import { isLookColour, LOOK_GROUPS, LOOK_LABELS, LOOK_MAGENTA, LOOK_RUNS } from '../model/looks';
import { clear, el } from '../ui/dom';

interface Target {
  mesh: Mesh;
  material: MeshStandardMaterial;
  runs: Int32Array;
  /** The built colour (linear), put back when no look is left. */
  base: Color;
  /** The look groups the mesh holds. */
  groups: LookGroup[];
  coloured: boolean;
}
interface Plate { material: MeshStandardMaterial; base: Color }

export interface LooksPart {
  get(): Looks;
  /** Replaces the looks (no event). */
  set(l: Looks): void;
  /** The groups the model has, legend order. */
  readonly groups: readonly LookGroup[];
}

const standard = (m: Material | Material[]): MeshStandardMaterial | null =>
  m instanceof MeshStandardMaterial ? m : null;

/** The meshes that can take a look, found once (core/build.ts's merged meshes and the slabs' plates). */
export function lookTargets(built: Pick<BuiltScene, 'floors' | 'toggleObjects'>): { targets: Target[]; plates: Plate[]; baseHex: Partial<Record<LookGroup, string>> } {
  const targets: Target[] = [], plates: Plate[] = [], baseHex: Partial<Record<LookGroup, string>> = {};
  for (const f of built.floors) {
    f.group.traverse(o => {
      const runs = (o as Mesh).isMesh ? (o.userData[LOOK_RUNS] as Int32Array | undefined) : undefined;
      if (!runs) return;
      const mesh = o as Mesh, material = standard(mesh.material);
      const count = mesh.geometry.getAttribute('position')?.count ?? -1;
      let total = 0;
      const groups = new Set<LookGroup>();
      for (let r = 0; r < runs.length; r += 3) {
        total += runs[r + 2]!;
        const g = LOOK_GROUPS[runs[r]!];
        if (g) groups.add(g);
      }
      if (!material || total !== count || !groups.size) return;
      const base = material.color.clone();
      for (const g of groups) baseHex[g] ??= `#${base.getHexString()}`;
      targets.push({ mesh, material, runs, base, groups: [...groups], coloured: false });
    });
  }
  for (const o of built.toggleObjects.plates) {
    const material = (o as Mesh).isMesh ? standard((o as Mesh).material) : null;
    if (!material) continue;
    plates.push({ material, base: material.color.clone() });
    baseHex.slabs ??= `#${material.color.getHexString()}`;
  }
  return { targets, plates, baseHex };
}

/** Colours the targets for these looks (see the header). */
export function applyLooks(targets: Target[], plates: Plate[], looks: Looks): void {
  const colours: (Color | null)[] = LOOK_GROUPS.map(g => (isLookColour(looks[g]) ? new Color(looks[g]) : null));
  for (const t of targets) {
    const geometry = t.mesh.geometry;
    if (!t.groups.some(g => colours[LOOK_GROUPS.indexOf(g)])) {
      if (t.coloured) {
        geometry.deleteAttribute('color');
        t.material.vertexColors = false;
        t.material.color.copy(t.base);
        t.material.needsUpdate = true;
        t.coloured = false;
      }
      continue;
    }
    let attr = geometry.getAttribute('color') as BufferAttribute | undefined;
    if (!t.coloured || !attr) {
      attr = new BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3);
      geometry.setAttribute('color', attr);
      t.material.vertexColors = true;
      t.material.color.setRGB(1, 1, 1);
      t.material.needsUpdate = true;
      t.coloured = true;
    }
    const a = attr.array as Float32Array;
    for (let r = 0; r < t.runs.length; r += 3) {
      const c = (t.runs[r]! >= 0 ? colours[t.runs[r]!] : null) ?? t.base;
      const from = t.runs[r + 1]!, to = from + t.runs[r + 2]!;
      for (let i = from; i < to; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    }
    attr.needsUpdate = true;
  }
  const slabs = colours[LOOK_GROUPS.indexOf('slabs')];
  for (const p of plates) p.material.color.copy(slabs ?? p.base);
}

export function createLooks(ctx: ViewerContext, staff: boolean, edited: () => void): LooksPart {
  const { targets, plates, baseHex } = lookTargets({ floors: ctx.floors, toggleObjects: ctx.built.toggleObjects });
  const groups = LOOK_GROUPS.filter(g => baseHex[g] !== undefined);
  let looks: Looks = {};

  // ---------------------------------------------------------------- the legend block
  const rows = new Map<LookGroup, { row: HTMLDivElement; swatch: HTMLElement }>();
  const block = el('div', { wt: 'looks' }, [
    el('div', { wt: 'looks-title', text: 'Structure colours' }),
    staff ? el('div', { wt: 'looks-hint', text: 'Click a colour to change it' }) : null,
    ...groups.map(g => {
      const swatch = el('i', { wt: 'look-swatch', ...(staff ? { title: 'Click to change the colour' } : {}) });
      const row = el('div', { wt: 'look-row', attrs: { 'data-group': g } }, [swatch, el('span', { wt: 'look-label', text: LOOK_LABELS[g] })]);
      rows.set(g, { row, swatch });
      return row;
    }),
  ]);
  if (staff) block.setAttribute('data-editable', '');
  if (groups.length) ctx.panel.slot('legend').append(block);
  function showRows(): void {
    for (const [g, r] of rows) {
      r.swatch.style.background = looks[g] ?? baseHex[g] ?? '';
      if (looks[g]) r.row.setAttribute('data-edited', ''); else r.row.removeAttribute('data-edited');
    }
    block.style.display = staff || Object.keys(looks).length ? '' : 'none';
  }

  // ---------------------------------------------------------------- the palette (staff only)
  let open: LookGroup | null = null;
  const title = el('b');
  const note = el('div', { wt: 'look-note', attrs: { role: 'status' } });
  const picker = el('input', { wt: 'look-picker', attrs: { type: 'color', 'aria-label': 'Any colour' } });
  const closeBtn = el('button', { wt: 'look-palette-close', attrs: { type: 'button', 'aria-label': 'Close the colours' }, text: '×' });
  const reset = el('button', { wt: 'look-reset', attrs: { type: 'button' }, text: "Back to the drawing's colour" });
  const swatches = el('div', { wt: 'look-swatches' }, PALETTE.map(c => el('button', {
    wt: 'look-colour', attrs: { type: 'button', 'data-colour': c, 'aria-label': c }, title: c, style: { background: c },
  })));
  const palette = staff ? el('div', { wt: 'look-palette', attrs: { role: 'dialog', 'aria-label': 'Colour of a kind of structure' }, style: { display: 'none' } }, [
    el('div', { wt: 'look-palette-head' }, [title, closeBtn]),
    swatches,
    el('label', { wt: 'look-any' }, [picker, ' Any colour…']),
    reset,
    note,
  ]) : null;
  if (palette) ctx.ui.root.append(palette);
  function place(): void {
    if (!palette) return;
    const size = ctx.size(), panel = ctx.rectOf(ctx.panel.el), hint = ctx.rectOf(ctx.ui.hint);
    palette.style.bottom = (hint.height > 0 ? Math.max(12, size.height - hint.top + 8) : 12) + 'px';
    if (panel.width > 0 && panel.left + panel.width / 2 > size.width / 2) {
      palette.style.left = 'auto'; palette.style.right = Math.max(12, size.width - panel.left + 8) + 'px';
    } else {
      palette.style.right = 'auto'; palette.style.left = (panel.width > 0 ? panel.right + 8 : 12) + 'px';
    }
  }
  function openFor(g: LookGroup): void {
    if (!palette) return;
    open = g;
    clear(title);
    title.textContent = `Colour of the ${LOOK_LABELS[g].toLowerCase()}`;
    note.textContent = '';
    const now = looks[g] ?? baseHex[g] ?? '#6b6b6b';
    picker.value = /^#[0-9a-f]{6}$/i.test(now) ? now.toLowerCase() : '#6b6b6b';
    for (const b of swatches.children) {
      if ((b as HTMLElement).getAttribute('data-colour') === looks[g]) b.setAttribute('data-current', ''); else b.removeAttribute('data-current');
    }
    reset.style.display = looks[g] ? '' : 'none';
    palette.style.display = 'block';
    place();
  }
  function close(): void {
    open = null;
    if (palette) palette.style.display = 'none';
  }
  function choose(colour: string | null): void {
    const g = open;
    if (!g) return;
    if (colour === null) {
      if (!looks[g]) { close(); return; }
      const next = { ...looks };
      delete next[g];
      set(next);
      edited();
      close();
      return;
    }
    const c = colour.trim().toLowerCase();
    if (c === LOOK_MAGENTA) { note.textContent = MAGENTA_REFUSED; return; }
    if (!isLookColour(c)) { note.textContent = 'That is not a colour this can keep.'; return; }
    close();
    if (looks[g] === c) return;
    set({ ...looks, [g]: c });
    edited();
  }
  if (palette) {
    ctx.disposer.listen(block, 'click', e => {
      const t = e.target instanceof Element ? e.target.closest('[data-wt=look-swatch]') : null;
      const g = t?.closest('[data-wt=look-row]')?.getAttribute('data-group') as LookGroup | null | undefined;
      if (!g) return;
      if (open === g) close(); else openFor(g);
    });
    ctx.disposer.listen(swatches, 'click', e => {
      const b = e.target instanceof Element ? e.target.closest('[data-wt=look-colour]') : null;
      const c = b?.getAttribute('data-colour');
      if (c) choose(c);
    });
    ctx.disposer.listen(picker, 'change', () => choose(picker.value));
    ctx.disposer.listen(reset, 'click', () => choose(null));
    ctx.disposer.listen(closeBtn, 'click', close);
    ctx.disposer.add(ctx.bus.on('resize', () => { if (open) place(); }));
    ctx.disposer.add(ctx.bus.on('replayPhase', ({ phase }) => { if (phase === 'settings' || phase === 'play') close(); }));
  }

  function set(l: Looks): void {
    const next: Looks = {};
    for (const g of LOOK_GROUPS) if (isLookColour(l[g])) next[g] = l[g];
    looks = next;
    applyLooks(targets, plates, looks);
    showRows();
    if (open && palette) openFor(open);
  }
  set({});
  return { get: () => ({ ...looks }), set, groups };
}
