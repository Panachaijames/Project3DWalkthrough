// The furniture legend in the side panel's last slot (DESIGN.md 11.6, 12; furniture_boxes.js "the legend"). Owner: builder C;
// step BE: the viewer step BE1.
//   title "Furniture boxes" with a master show tick; the note; "Keep doorways clear" (only when a piece stands in an approach);
//   one row per kind that has pieces, in the kinds table's order: show tick, swatch, "<label> (<count>)", the height box (mm),
//   the stops tick; Reset heights and Save list (CSV).
//   Typing: the number is selected on focus (a moment later, unless a key got in first: 640 must not become 40); a valid
//   number applies as you type; Enter or leaving the box keeps a good number; anything else, and Escape, go back to the height
//   from before you typed (which also undoes the half-typed numbers applied on the way: the 999 of 9999). Junk is marked
//   (data-bad) while typed; a height that differs from the model's is marked (data-edited).
// Deleted boxes (docs/boxes/DESIGN.md 2.6, 2.7): the count in a row's label is the kind's live pieces. The client's file
//   (editBoxes off) gets a row only for a kind with a live piece, and the doorways tick only when a live box stands in an
//   approach; with nothing deleted that is the legend as it always was. The staff app (editBoxes on) keeps every row (an
//   emptied kind shows "(0)", dimmed through data-empty), and gets the edit hint under the note and, while a box is
//   deleted, the line of restore.ts between the rows and the buttons.
// Step BE (docs/boxes/BE-DESIGN.md BE-2.3, BE-9.3), staff only (editBoxes): rows follow the kinds (an added kind gets a row
//   after the model's; a kind left with no box keeps its row at 0: sync()); a double-click on a kind's name renames it in
//   place (Enter or leaving keeps, Escape cancels; '' gives back the drawing's name; 1 - 40 characters); a click on its
//   swatch opens the palette [data-wt=kind-palette] (30 swatches and the browser's picker; magenta, the selection's
//   colour, is refused with a word); "Add box" [data-wt=furniture-add] in its own line just above the deleted boxes' line
//   (add.ts). The hint names every way in. Without editBoxes none of this exists and the legend is as before.
// Every text goes in with textContent (ui/dom.ts el()); kind labels come from the model or from staff: untrusted.
import type { ViewerContext } from '../contracts';
import { clear, el } from '../ui/dom';
import { MAGENTA } from './effective';
import { MAX_H, MIN_H, parseTypedHeight } from './logic';
import { makeRestore } from './restore';
import type { FurnitureState, KindState, LegendActions } from './types';

export interface LegendApi {
  readonly el: HTMLDivElement;
  /** The row follows the kind; keepText: the box being typed in keeps its text. */
  showRow(k: KindState, keepText?: boolean): void;
  /** The doorways tick follows the module's flag, its tooltip the live boxes in an approach. */
  showKeep(): void;
  /** The line of the deleted boxes and the open Restore list follow them (editBoxes only). */
  showRemoved(): void;
  /** Step BE: the rows follow the kinds (made, taken out, in order). */
  sync(): void;
  /** Step BE: the Add box button (add.ts takes its clicks), or null without editBoxes. */
  readonly addButton: HTMLButtonElement | null;
}

interface Row { el: HTMLDivElement; label: HTMLSpanElement; swatch: HTMLElement; show: HTMLInputElement; height: HTMLInputElement; stops: HTMLInputElement }

/** The hint of the staff app's legend (BE-2.1). */
export const EDIT_HINT = 'Click a box to edit it · Shift+click: add · Alt+drag: frame · Double-click a kind to rename · Walk: aim, Delete';
/** The palette's swatches (BE-2.3): the 22 built-in kinds' colours and 8 more; never the selection's magenta. */
export const PALETTE = [
  '#c0392b', '#7b3fb5', '#8e8e8e', '#d1306a', '#34408f', '#4fb99f', '#c9a0dc', '#ffd23f', '#2e9e4f', '#17a2a2', '#b8860b', '#e377c2',
  '#e07b00', '#ffb347', '#fa8072', '#8a5a2b', '#c9a37a', '#5a3a1a', '#a0522d', '#2f7fc1', '#1b4f8a', '#6b6b6b',
  '#16a085', '#1abc9c', '#2ecc71', '#3498db', '#e74c3c', '#f39c12', '#7f8c8d', '#2c3e50',
] as const;
export const MAGENTA_REFUSED = 'Magenta marks the selected boxes: choose another colour.';

const flag = (e: Element, name: string, on: boolean) => { if (on) e.setAttribute(name, ''); else e.removeAttribute(name); };
const is = (t: EventTarget | null, wt: string): t is HTMLInputElement =>
  !!t && typeof (t as Element).getAttribute === 'function' && (t as Element).getAttribute('data-wt') === wt;

export function makeLegend(ctx: ViewerContext, st: FurnitureState, act: LegendActions): LegendApi {
  const staff = st.editBoxes;
  const checkbox = (wt: string, title?: string, label?: string) => {
    const b = el('input', { wt, attrs: { type: 'checkbox', ...(label ? { 'aria-label': label } : {}) }, ...(title ? { title } : {}) });
    b.checked = true;
    return b;
  };
  const master = checkbox('furniture-all');
  const nApproach = () => st.inApproach().filter(p => !p.removed).length;
  const keepTitle = () => `${nApproach()} of the boxes stand in front of a door or a passage. Ticked: Walk is not stopped by them (they stay drawn), so every doorway can be walked through. Unticked: they stop you like any other box.`;
  // none when no piece stands in an approach (the client's file: no live piece; the staff app keeps the tick while it deletes)
  const keep = (staff ? st.inApproach().length : nApproach()) ? checkbox('furniture-keep') : null;
  const keepLabel = keep ? el('label', { wt: 'furniture-door', title: keepTitle() }, [keep, ' Keep doorways clear']) : null;
  const rows = new Map<string, Row>();
  const labelOf = (k: KindState) => `${k.label} (${st.liveCount(k)})`;
  function makeRow(k: KindState): Row {
    const show = checkbox('kind-show', 'Show these boxes', `Show ${k.label}`);
    const height = el('input', {
      wt: 'kind-height', title: `Height in mm, ${MIN_H} to ${MAX_H}`,
      attrs: { type: 'text', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false', 'aria-label': `${k.label}: height in mm` },
    });
    const stops = checkbox('kind-stops', 'Walk stops you at these boxes', `${k.label}: Walk stops you`);
    // the staff app: the name and the swatch say what a double-click and a click do (BE-2.3); the plain legend is as before
    const label = el('span', { wt: 'kind-label', title: staff ? 'Double-click to rename' : k.label, text: labelOf(k) });
    const swatch = el('i', { wt: 'kind-swatch', style: { background: k.colour }, ...(staff ? { title: 'Click to change the colour' } : {}) });
    const row = el('div', { wt: 'furniture-row', attrs: { 'data-kind': k.key } }, [show, swatch, label, height, stops]);
    if (staff) flag(row, 'data-editable', true);
    if (k.added) flag(row, 'data-added', true);
    const r: Row = { el: row, label, swatch, show, height, stops };
    rows.set(k.key, r);
    return r;
  }
  for (const k of st.legendKinds()) makeRow(k);
  const resetBtn = el('button', { wt: 'furniture-reset', attrs: { type: 'button' }, text: 'Reset heights' });
  const saveBtn = el('button', { wt: 'furniture-save', attrs: { type: 'button' }, text: 'Save list (CSV)' });
  const buttons = el('div', { wt: 'furniture-buttons' }, [resetBtn, saveBtn]);
  const addButton = staff ? el('button', { wt: 'furniture-add', attrs: { type: 'button' }, title: 'Add a box where the drawing has none: click a floor, or drag for its size', text: 'Add box' }) : null;
  const addLine = addButton ? el('div', { wt: 'furniture-add-line' }, [addButton]) : null;
  const block = el('div', { wt: 'furniture' }, [
    el('div', { wt: 'furniture-titlebar' }, [el('span', { wt: 'furniture-title', text: 'Furniture boxes' }), el('label', {}, [master, ' show'])]),
    el('div', { wt: 'furniture-note', text: 'Type a height in mm for each kind. Walk: boxes stop you; Ghost passes through.' }),
    staff ? el('div', { wt: 'furniture-edit-hint', text: EDIT_HINT }) : null,
    keepLabel,
    el('div', { wt: 'furniture-head' }, [el('span'), el('span'), el('span', { text: 'Kind' }), el('span', { text: 'mm' }),
      el('span', { title: 'Walk stops you at these boxes', text: 'stops' })]),
    ...[...rows.values()].map(r => r.el),
    addLine,
    buttons,
  ]);
  // the line of the deleted boxes: in the legend only while there is something to say (restore.ts), after Add box
  const restore = staff ? makeRestore(ctx, st, act, (line, on) => {
    if (on && line.parentElement !== block) block.insertBefore(line, buttons);
    else if (!on) line.remove();
  }) : null;

  const api: LegendApi = {
    el: block,
    addButton,
    showRow(k, keepText) {
      const r = rows.get(k.key);
      if (!r) return;
      r.show.checked = k.visible;
      r.stops.checked = k.blocks;
      if (!keepText) { r.height.value = String(k.height); flag(r.height, 'data-bad', false); }
      flag(r.height, 'data-edited', k.height !== k.defaultHeight);
      if (renaming?.key !== k.key) {
        const label = labelOf(k);
        if (r.label.textContent !== label) r.label.textContent = label;
      }
      if (r.swatch.style.background !== k.colour) r.swatch.style.background = k.colour;
      if (!staff && r.label.title !== k.label) r.label.title = k.label;
      flag(r.el, 'data-empty', st.liveCount(k) === 0);
      const kinds = st.legendKinds();
      master.checked = kinds.every(x => x.visible);
      master.indeterminate = !master.checked && kinds.some(x => x.visible);
    },
    showKeep() {
      if (!keep || !keepLabel) return;
      keep.checked = st.keepDoorways();
      keepLabel.title = keepTitle();
    },
    showRemoved() { restore?.refresh(); },
    sync() {
      if (!staff) return;                                            // the client's rows are fixed when the file loads
      const want = st.legendKinds(), keys = new Set(want.map(k => k.key));
      for (const [key, r] of rows) if (!keys.has(key)) { r.el.remove(); rows.delete(key); if (renaming?.key === key) renaming = null; }
      // in the kinds' order, just above Add box; a row already in its place is not moved (moving it would take the focus
      // from a rename being typed in it: review R2-6); a row made here gets its height too (review R4-8)
      let next: Element = addLine ?? buttons;
      const made = new Set<string>();
      for (const k of [...want].reverse()) {
        let r = rows.get(k.key);
        if (!r) { r = makeRow(k); made.add(k.key); }
        if (r.el.parentElement !== block || r.el.nextElementSibling !== next) block.insertBefore(r.el, next);
        next = r.el;
      }
      for (const k of want) api.showRow(k, !made.has(k.key));
      if (palette.key && !keys.has(palette.key)) closePalette();
    },
  };

  // ---------------------------------------------------------------- typing a height
  const kindOfRow = (t: Element) => st.kindOf.get(t.closest('[data-wt=furniture-row]')?.getAttribute('data-kind') ?? '\u0000');
  const before = new Map<string, number>();                         // a kind's height when you clicked into its box
  ctx.disposer.listen(block, 'focusin', e => {
    const t = e.target;
    if (!is(t, 'kind-height')) return;
    const k = kindOfRow(t);
    if (!k) return;
    before.set(k.key, k.height);
    const v0 = t.value;                                             // the number is selected, so typing replaces it (after the click's own caret) - unless a key got in first
    const focused = () => (t.getRootNode() as Document | ShadowRoot).activeElement === t;      // the document's, or the shadow root's when the viewer lives in one
    ctx.disposer.timeout(() => { if (focused() && t.value === v0) t.select(); }, 0);
  });
  ctx.disposer.listen(block, 'input', e => {
    const t = e.target;
    if (!is(t, 'kind-height')) return;
    const k = kindOfRow(t);
    if (!k) return;
    const v = parseTypedHeight(t.value);
    flag(t, 'data-bad', v === null && t.value.trim() !== '');
    if (v !== null && v !== k.height) act.setHeight(k.key, v, true);       // applies as you type a valid number
  });
  // Enter or leaving the box keeps a good number; anything else (and Escape) goes back to the height from before you typed.
  const commit = (t: HTMLInputElement, cancel: boolean) => {
    const k = kindOfRow(t);
    if (!k) return;
    const v = cancel ? null : parseTypedHeight(t.value);
    const to = v !== null ? v : before.has(k.key) ? before.get(k.key)! : k.height;
    if (to !== k.height) act.setHeight(k.key, to); else api.showRow(k);
  };
  ctx.disposer.listen(block, 'focusout', e => {
    if (is(e.target, 'kind-height')) commit(e.target, false);
    else if (is(e.target, 'kind-rename')) finishRename(false);
  });
  ctx.disposer.listen(block, 'keydown', e => {
    const t = e.target;
    if (is(t, 'kind-rename')) {
      if (e.key === 'Enter') { e.preventDefault(); finishRename(false); }
      else if (e.key === 'Escape') { e.preventDefault(); finishRename(true); }
      return;
    }
    if (!is(t, 'kind-height')) return;
    if (e.key === 'Enter') { commit(t, false); t.blur(); }
    else if (e.key === 'Escape') { commit(t, true); t.blur(); }
  });

  // ---------------------------------------------------------------- the ticks and the buttons
  ctx.disposer.listen(block, 'change', e => {
    const t = e.target;
    if (is(t, 'furniture-all')) act.setAllVisible(t.checked);
    else if (is(t, 'kind-show')) { const k = kindOfRow(t); if (k) act.setVisible(k.key, t.checked); }
    else if (is(t, 'kind-stops')) { const k = kindOfRow(t); if (k) act.setBlocks(k.key, t.checked); }
    else if (is(t, 'furniture-keep')) act.setKeepDoorways(t.checked);
  });
  ctx.disposer.listen(resetBtn, 'click', () => act.reset());
  ctx.disposer.listen(saveBtn, 'click', () => { act.saveCsv(); });

  // ---------------------------------------------------------------- step BE: rename in place (staff only)
  let renaming: { key: string; input: HTMLInputElement } | null = null;
  function startRename(k: KindState): void {
    const r = rows.get(k.key);
    if (!r || renaming) return;
    const input = el('input', { wt: 'kind-rename', attrs: { type: 'text', maxlength: '40', autocomplete: 'off', spellcheck: 'false', 'aria-label': `New name for ${k.label}` } });
    input.value = k.label;
    clear(r.label);
    r.label.append(input);
    renaming = { key: k.key, input };
    input.focus();
    input.select();
  }
  function finishRename(cancel: boolean): void {
    const was = renaming;
    if (!was) return;
    renaming = null;
    const k = st.kindOf.get(was.key);
    if (!cancel && k && was.input.value !== k.label) act.editKind(was.key, { label: was.input.value });
    const r = rows.get(was.key);
    if (r) { clear(r.label); if (k) r.label.textContent = labelOf(k); }
  }
  // ---------------------------------------------------------------- step BE: the palette (staff only)
  const palette = { key: null as string | null };
  const palNote = el('div', { wt: 'palette-note', attrs: { role: 'status' } });
  const palTitle = el('b');
  const picker = el('input', { wt: 'palette-input', attrs: { type: 'color', 'aria-label': 'Any colour' } });
  const palClose = el('button', { wt: 'palette-close', attrs: { type: 'button', 'aria-label': 'Close the colours' }, text: '×' });
  const swatches = el('div', { wt: 'palette-swatches' }, PALETTE.map(c => el('button', {
    wt: 'palette-swatch', attrs: { type: 'button', 'data-colour': c, 'aria-label': c }, title: c, style: { background: c },
  })));
  const pal = staff ? el('div', { wt: 'kind-palette', attrs: { role: 'dialog', 'aria-label': 'Colour of a kind' }, style: { display: 'none' } }, [
    el('div', { wt: 'palette-head' }, [palTitle, palClose]),
    swatches,
    el('label', { wt: 'palette-any' }, [picker, ' Any colour…']),
    palNote,
  ]) : null;
  if (pal) { ctx.ui.root.append(pal); ctx.disposer.add(() => pal.remove()); }
  function placePalette(): void {
    if (!pal) return;
    const size = ctx.size(), panel = ctx.rectOf(ctx.panel.el), hint = ctx.rectOf(ctx.ui.hint);
    pal.style.bottom = (hint.height > 0 ? Math.max(12, size.height - hint.top + 8) : 12) + 'px';
    if (panel.width > 0 && panel.left + panel.width / 2 > size.width / 2) {
      pal.style.left = 'auto'; pal.style.right = Math.max(12, size.width - panel.left + 8) + 'px';
    } else {
      pal.style.right = 'auto'; pal.style.left = (panel.width > 0 ? panel.right + 8 : 12) + 'px';
    }
  }
  function openPalette(k: KindState): void {
    if (!pal) return;
    palette.key = k.key;
    palTitle.textContent = `Colour of ${k.label}`;
    palNote.textContent = '';
    picker.value = /^#[0-9a-f]{6}$/i.test(k.colour) ? k.colour.toLowerCase() : '#6b6b6b';
    for (const b of swatches.children) flag(b, 'data-current', (b as HTMLElement).getAttribute('data-colour') === k.colour);
    pal.style.display = 'block';
    placePalette();
  }
  function closePalette(): void {
    palette.key = null;
    if (pal) pal.style.display = 'none';
  }
  /** A colour chosen: magenta is refused with a word; another is the kind's (then the palette closes). */
  function choose(colour: string): void {
    const key = palette.key;
    if (!key) return;
    const c = colour.trim().toLowerCase();
    if (c === MAGENTA) { palNote.textContent = MAGENTA_REFUSED; return; }
    if (act.editKind(key, { colour: c })) closePalette();
    else palNote.textContent = 'That is not a colour this can keep.';
  }
  if (staff) {
    ctx.disposer.listen(block, 'dblclick', e => {
      const t = e.target instanceof Element ? e.target.closest('[data-wt=kind-label]') : null;
      if (!t || renaming) return;
      const k = kindOfRow(t);
      if (k) { e.preventDefault(); startRename(k); }
    });
    ctx.disposer.listen(block, 'click', e => {
      const t = e.target instanceof Element ? e.target.closest('[data-wt=kind-swatch]') : null;
      if (!t) return;
      const k = kindOfRow(t);
      if (!k) return;
      if (palette.key === k.key) closePalette(); else openPalette(k);
    });
    ctx.disposer.listen(swatches, 'click', e => {
      const b = e.target instanceof Element ? e.target.closest('[data-wt=palette-swatch]') : null;
      const c = b?.getAttribute('data-colour');
      if (c) choose(c);
    });
    ctx.disposer.listen(picker, 'change', () => choose(picker.value));
    ctx.disposer.listen(palClose, 'click', closePalette);
    ctx.disposer.add(ctx.bus.on('resize', () => { if (palette.key) placePalette(); }));
    ctx.disposer.add(ctx.bus.on('replayPhase', ({ phase }) => { if (phase === 'settings' || phase === 'play') { closePalette(); finishRename(true); } }));
  }

  return api;
}
