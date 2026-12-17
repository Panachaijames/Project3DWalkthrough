// The box card's Model row (docs/fv/FV-DESIGN.md FV-2.1 items 4 and 5, FV-2.4, FV-2.5). Step FV1, written by the main
// session on 11 Dec 2026. card.ts puts it on the card of one box and of several; select.ts takes its changes and clicks.
//   One box   box-model-line ("Model: Mollie chair · by its family (the library's)"); box-model-target (This box / Its
//             family (19) / Its kind (75)) and box-model-select (Automatic, Box, the models of the box's kind, the other
//             models): the choice AT the level the target names, so "Automatic" takes that level's choice away and the next
//             level decides (FV-2.5); box-model-note (placed by its box, the chosen model gone, its file failed, loading);
//             box-mirror (Mirror; pressed while flipped) and box-mirror-like ("Mirror like this one (N)": the other boxes of
//             its family drawn the same way whose mirror differs take this one's).
//   Several   box-model-line ("Models: Mollie chair 5, Box 2"); box-model-target (These 7 boxes / Their family (N) / Their
//             kind (N), the last two only when every box shares it); box-model-select ("Mixed…" while the boxes differ);
//             box-model-note; box-mirror (all of those showing a model).
//   Only with the model layer (ctx.models, read here inside the card's handlers) and a library holding a model, or a choice
//   already made; otherwise nothing, and the card is as before step FV.
// Library names and kind labels are staff or drawing text: textContent and attribute values only (ui/dom.ts el()).
import type { LibraryModelView, ModelInfo, ViewerContext } from '../contracts';
import { el } from '../ui/dom';
import { BOX, familyForm } from '../models/resolve';
import type { FurnitureState, ItemState } from './types';

/** The model select's "Automatic": no choice at this level (the next level decides). */
export const AUTO_MODEL = '\u0000auto';
/** The model select's "Mixed…": the boxes' own choices differ. */
export const MIXED_MODEL = '';
/** The level a choice of the card is written at. */
export type ModelTarget = 'pieces' | 'family' | 'kind';

const FROM: Record<ModelInfo['from'], string> = {
  piece: 'chosen for this box', family: 'chosen for its family', library: "by its family (the library's)",
  kind: 'chosen for its kind', none: '',
};
const AUTO_TEXT: Record<ModelTarget, string> = {
  pieces: 'Automatic (its family or kind decides)', family: 'Automatic (the library, then its kind)', kind: 'Automatic (the box)',
};
export const PLACED_BY_BOX = "Placed by its box: the drawing's block turn is not known for this version.";
export const PLACED_BY_ADDED_BOX = 'Placed by its box (an added box has no block in the drawing).';
export const GONE_NOTE = 'The chosen model is gone from the library: the box shows.';
export const FAILED_NOTE = 'Its model file did not load: the box shows.';
export const LOADING_NOTE = 'Loading its model…';
/** FVR R2-3: the legend's Models tick is off: a model that is loaded shows as its box (infoOf answers state 'box' with the model's name). */
export const HIDDEN_NOTE = 'Models are hidden (the legend’s Models tick): the box shows.';
export const HIDDEN_MANY_NOTE = 'Models are hidden (the legend’s Models tick): the boxes show.';
/** A box whose model is resolved but whose box is what shows: the Models tick is off, or the replay runs. */
const hiddenModel = (i: ModelInfo) => i.key !== BOX && i.state === 'box';

interface Facts { lib: readonly LibraryModelView[]; infos: ModelInfo[] }

/** What the row reads, or null when it has nothing to say (no model layer, no library model and no choice). */
function factsOf(ctx: ViewerContext, sel: readonly ItemState[]): Facts | null {
  const layer = ctx.models;
  if (!layer?.infoOf || !sel.length) return null;
  const infos: ModelInfo[] = [];
  for (const p of sel) {
    const i = layer.infoOf(p.e.id);
    if (!i) return null;
    infos.push(i);
  }
  const lib = layer.library?.() ?? [];
  if (!lib.length && infos.every(i => i.from === 'none' && i.state !== 'gone')) return null;
  return { lib, infos };
}

const nameOf = (i: ModelInfo) => (i.key === BOX ? 'Box' : (i.name ?? i.key));

/** The levels the card offers for these boxes, with their counts of live boxes. */
export function targetsOf(st: FurnitureState, sel: readonly ItemState[]): { key: ModelTarget; text: string }[] {
  const live = st.items.filter(q => !q.removed);
  const one = sel.length === 1;
  const out: { key: ModelTarget; text: string }[] = [{ key: 'pieces', text: one ? 'This box' : `These ${sel.length} boxes` }];
  const forms = new Set(sel.map(p => familyForm(p.e.family)));
  const form = forms.size === 1 ? [...forms][0]! : '';
  if (form) out.push({ key: 'family', text: `${one ? 'Its' : 'Their'} family (${live.filter(q => familyForm(q.e.family) === form).length})` });
  const kinds = new Set(sel.map(p => p.e.kind));
  if (kinds.size === 1) {
    const kind = sel[0]!.e.kind;
    out.push({ key: 'kind', text: `${one ? 'Its' : 'Their'} kind (${live.filter(q => q.e.kind === kind).length})` });
  }
  return out;
}

/** The level the card's choice goes to: the one asked for when these boxes have it, else the boxes themselves. */
export function targetFor(st: FurnitureState, sel: readonly ItemState[], wanted: ModelTarget): ModelTarget {
  return targetsOf(st, sel).some(t => t.key === wanted) ? wanted : 'pieces';
}

/** The choice saved at that level (AUTO_MODEL: none; MIXED_MODEL: the boxes' own choices differ). */
export function choiceAt(st: FurnitureState, sel: readonly ItemState[], target: ModelTarget): string {
  const mc = st.edits().modelChoices ?? {};
  if (target === 'family') return mc.families?.[familyForm(sel[0]!.e.family)] ?? AUTO_MODEL;
  if (target === 'kind') return mc.kinds?.[sel[0]!.e.kind] ?? AUTO_MODEL;
  const values = new Set(sel.map(p => mc.pieces?.[p.e.id] ?? AUTO_MODEL));
  return values.size === 1 ? [...values][0]! : MIXED_MODEL;
}

function modelSelect(st: FurnitureState, lib: readonly LibraryModelView[], kind: string, value: string, target: ModelTarget): HTMLSelectElement {
  const s = el('select', { wt: 'box-model-select', attrs: { 'aria-label': 'Model of the box' }, title: 'The model this level chooses' });
  if (value === MIXED_MODEL) s.append(el('option', { attrs: { value: MIXED_MODEL }, text: 'Mixed…' }));
  s.append(el('option', { attrs: { value: AUTO_MODEL }, text: AUTO_TEXT[target] }));
  s.append(el('option', { attrs: { value: BOX }, text: 'Box' }));
  const byName = (a: LibraryModelView, b: LibraryModelView) => String(a.name).localeCompare(String(b.name), 'en') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const option = (m: LibraryModelView) => el('option', { attrs: { value: m.key }, text: String(m.name) });
  const mine = lib.filter(m => m.kind === kind).sort(byName), rest = lib.filter(m => m.kind !== kind).sort(byName);
  const kindLabel = st.kindOf.get(kind)?.label ?? kind;
  if (mine.length) s.append(el('optgroup', { attrs: { label: `${kindLabel} models` } }, mine.map(option)));
  if (rest.length) s.append(el('optgroup', { attrs: { label: mine.length ? 'Other models' : 'Models' } }, rest.map(option)));
  if (value !== MIXED_MODEL && value !== AUTO_MODEL && value !== BOX && !lib.some(m => m.key === value)) {
    s.append(el('option', { attrs: { value }, text: `${value} (gone from the library)` }));
  }
  s.value = value;
  return s;
}

function targetSelect(st: FurnitureState, sel: readonly ItemState[], target: ModelTarget): HTMLSelectElement {
  const s = el('select', { wt: 'box-model-target', attrs: { 'aria-label': 'Choose the model for' }, title: 'Choose the model for' },
    targetsOf(st, sel).map(t => el('option', { attrs: { value: t.key }, text: t.text })));
  s.value = target;
  return s;
}

/** The ids of the other boxes "Mirror like this one" changes (their mirror differs from this one's). */
export function likeThis(ctx: ViewerContext, st: FurnitureState, p: ItemState, flipped: boolean): string[] {
  const flips = st.edits().modelChoices?.flips ?? {};
  return (ctx.models?.drawnLike?.(p.e.id) ?? []).filter(id => id !== p.e.id && (flips[id] === true) !== flipped);
}

/** The Model row of the card of these boxes, or null when it has nothing to say. */
export function modelBlock(ctx: ViewerContext, st: FurnitureState, sel: readonly ItemState[], wanted: ModelTarget): HTMLDivElement | null {
  const facts = factsOf(ctx, sel);
  if (!facts) return null;
  const { lib, infos } = facts;
  const target = targetFor(st, sel, wanted);
  const kinds = new Set(sel.map(p => p.e.kind));
  const kind = kinds.size === 1 ? sel[0]!.e.kind : '';
  const choose = el('div', { wt: 'box-model-choose' }, [targetSelect(st, sel, target), modelSelect(st, lib, kind, choiceAt(st, sel, target), target)]);
  const buttons: HTMLButtonElement[] = [];
  let line: string, note = '';
  if (sel.length === 1) {
    const p = sel[0]!, i = infos[0]!;
    line = `Model: ${nameOf(i)}${FROM[i.from] ? ` · ${FROM[i.from]}` : ''}`;
    if (i.state === 'gone') note = GONE_NOTE;
    else if (i.state === 'failed') note = FAILED_NOTE;
    else {
      const parts: string[] = [];
      if (i.state === 'loading') parts.push(LOADING_NOTE);
      else if (hiddenModel(i)) parts.push(HIDDEN_NOTE);
      if (i.by === 'box') parts.push(p.added ? PLACED_BY_ADDED_BOX : PLACED_BY_BOX);
      note = parts.join(' ');
    }
    if (i.key !== BOX) {
      buttons.push(el('button', {
        wt: 'box-mirror', attrs: { type: 'button', 'aria-pressed': i.flipped ? 'true' : 'false' },
        title: 'Mirror this box’s model, as a mirrored block would be', text: 'Mirror',
      }));
      const like = likeThis(ctx, st, p, i.flipped);
      if (like.length) {
        buttons.push(el('button', {
          wt: 'box-mirror-like', attrs: { type: 'button' },
          title: 'The other boxes of its family drawn the same way take this one’s mirror', text: `Mirror like this one (${like.length})`,
        }));
      }
    }
  } else {
    const count = new Map<string, number>();
    for (const i of infos) count.set(nameOf(i), (count.get(nameOf(i)) ?? 0) + 1);
    line = `Models: ${[...count].sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} ${k}`).join(', ')}`;
    const off = infos.filter(i => i.state === 'gone' || i.state === 'failed').length;
    if (off) note = `${off === 1 ? '1 of them shows' : `${off} of them show`} the box: the chosen model is gone or its file did not load.`;
    else if (infos.some(hiddenModel)) note = HIDDEN_MANY_NOTE;
    const shown = infos.filter(i => i.key !== BOX);
    if (shown.length) {
      buttons.push(el('button', {
        wt: 'box-mirror', attrs: { type: 'button', 'aria-pressed': shown.every(i => i.flipped) ? 'true' : 'false' },
        title: 'Mirror the models of these boxes', text: 'Mirror',
      }));
    }
  }
  return el('div', { wt: 'box-model' }, [
    el('div', { wt: 'box-model-line', text: line }),
    choose,
    note ? el('div', { wt: 'box-model-note', text: note }) : null,
    buttons.length ? el('div', { wt: 'box-model-buttons' }, buttons) : null,
  ]);
}

/** What the row shows, for the card's signature (select.ts draws the card again when it changes). */
export function modelSig(ctx: ViewerContext, st: FurnitureState, sel: readonly ItemState[], wanted: ModelTarget): unknown {
  const facts = factsOf(ctx, sel);
  if (!facts) return null;
  const like = sel.length === 1 && facts.infos[0]!.key !== BOX ? likeThis(ctx, st, sel[0]!, facts.infos[0]!.flipped).length : 0;
  return [facts.lib.map(m => [m.key, m.name, m.kind]), facts.infos, st.edits().modelChoices ?? null, targetFor(st, sel, wanted), like,
    targetsOf(st, sel)];
}

/** What a choice on the card writes: the level and its argument for FurnitureApi.chooseModel, and the value. */
export function chooseArgs(st: FurnitureState, sel: readonly ItemState[], wanted: ModelTarget, picked: string):
  { target: { pieces: string[] } | { family: string } | { kind: string }; value: string | null } | null {
  if (!sel.length || picked === MIXED_MODEL) return null;
  const value = picked === AUTO_MODEL ? null : picked;
  const target = targetFor(st, sel, wanted);
  if (target === 'family') return { target: { family: sel[0]!.e.family ?? '' }, value };
  if (target === 'kind') return { target: { kind: sel[0]!.e.kind }, value };
  return { target: { pieces: sel.map(p => p.e.id) }, value };
}

/** The ids "Mirror" changes and what it sets them to (several: all on unless every one is on already). */
export function mirrorArgs(ctx: ViewerContext, sel: readonly ItemState[]): { ids: string[]; on: boolean } | null {
  const layer = ctx.models;
  if (!layer?.infoOf) return null;
  const shown = sel.map(p => ({ p, i: layer.infoOf!(p.e.id) })).filter(x => x.i && x.i.key !== BOX);
  if (!shown.length) return null;
  return { ids: shown.map(x => x.p.e.id), on: !shown.every(x => x.i!.flipped) };
}
