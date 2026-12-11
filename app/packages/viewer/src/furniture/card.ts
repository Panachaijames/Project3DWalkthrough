// The box card's lines (docs/boxes/DESIGN.md 2.3; docs/boxes/BE-DESIGN.md BE-2.2 - 2.6, BE-9.3). Owner: the viewer step BE1.
// select.ts shows the card and takes its clicks and keys; this file only makes its lines, every text with textContent
// (ui/dom.ts el(): kind labels, names, families, floor names and ids are drawing or staff text, untrusted).
//   One box:      [box-title: box-kind (the label, text) + box-kind-select] box-name (placeholder: the family; a line when
//                 3ds Max cannot write it) box-family box-size (long x short x h m · floor) box-note box-id box-on (what it
//                 stands on / moves with) box-cascade (BX: what goes with it) box-support (what a change would do: asked
//                 first) box-place [Move (M) · Turn -90 · +90 · direction · Back to the drawing] box-dims [long x short mm]
//                 box-fold (a folded size said so) box-model (step FV1: card-model.ts, only with a library) box-buttons
//                 [Delete box (Del)] box-close.
//   Several:      box-many ("7 boxes · Chair / stool 5, Table / desk 2") box-kind-select box-support box-place [Move (M)]
//                 box-model box-buttons [Delete 7 boxes (Del)] box-close.
//   The kind select lists the version's kinds in legend order, then "Other kinds" (the built-in kinds the version does
//   not use), then "New kind…" (a small form: name and colour).
import type { ViewerContext } from '../contracts';
import { el } from '../ui/dom';
import { BUILTIN_KINDS } from './builtin';
import { modelBlock, type ModelTarget } from './card-model';
import { PALETTE } from './legend';
import type { DryRun, FurnitureState, ItemState } from './types';

/** A click selects only when the pointer moved less than this between down and up (px); a smaller drag is a click. */
export const CLICK_SLOP = 4;
/** The card's Delete button: "(Del)" only while the Delete key is armed. */
export const DELETE_ARMED = 'Delete box (Del)', DELETE_DISARMED = 'Delete box';
export const deleteText = (n: number, armed: boolean) => (n <= 1 ? (armed ? DELETE_ARMED : DELETE_DISARMED) : `Delete ${n} boxes${armed ? ' (Del)' : ''}`);
/** The value of the kind select's "New kind…" option. */
export const NEW_KIND = '\u0000new';
export const MOVE_TEXT = 'Move (M)', MOVING_TEXT = 'Moving… (M)';
export const THAI_NOTE = '3ds Max shows the family for names it cannot write';

/** The ASCII form 3ds Max writes (furniture_max.py ascii_name): '' when nothing of the name is ASCII. */
export function asciiName(s: string): string {
  const t = s.replace(/²/g, '2').replace(/·/g, '-').replace(/Đ/g, 'D').replace(/đ/g, 'd').normalize('NFKD').replace(/[^\u0000-\u007f]/g, '');
  return t.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/"/g, "'").replace(/\\/g, '/').split(/\s+/).filter(Boolean).join(' ');
}

const floorName = (p: ItemState) => p.fl.name || p.e.floor;
const label = (st: FurnitureState, kind: string) => st.kindOf.get(kind)?.label ?? kind;
/** "Table / desk L1-table-005" of a piece id. */
export const pieceName = (st: FurnitureState, id: string) => { const q = st.itemOf.get(id); return q ? `${q.kind.label} ${id}` : id; };
const mm = (m: number) => Math.round(m * 1000);

/** The kind select: the version's kinds (legend order), then "Other kinds", then "New kind…". `value` '' = mixed. */
export function kindSelect(st: FurnitureState, value: string): HTMLSelectElement {
  const s = el('select', { wt: 'box-kind-select', attrs: { 'aria-label': 'Kind of the box' }, title: 'Move to another kind' });
  if (value === '') s.append(el('option', { attrs: { value: '' }, text: 'Kind…' }));
  const have = new Set<string>();
  for (const k of st.kinds) { have.add(k.key); s.append(el('option', { attrs: { value: k.key }, text: k.label })); }
  const others = BUILTIN_KINDS.filter(k => !have.has(k.key));             // a model kind no box uses is offered here too
  if (others.length) s.append(el('optgroup', { attrs: { label: 'Other kinds' } }, others.map(k => el('option', { attrs: { value: k.key }, text: k.label }))));
  s.append(el('option', { attrs: { value: NEW_KIND }, text: 'New kind…' }));
  s.value = value;
  return s;
}

/** The "New kind…" form under the select: a name and a colour (a palette colour no kind uses yet). */
export function newKindForm(st: FurnitureState): HTMLDivElement {
  const used = new Set(st.kinds.map(k => k.colour));
  const colour = PALETTE.find(c => !used.has(c)) ?? PALETTE[0];
  const name = el('input', { wt: 'box-newkind-name', attrs: { type: 'text', maxlength: '40', placeholder: 'Name of the new kind', autocomplete: 'off', 'aria-label': 'Name of the new kind' } });
  const pick = el('input', { wt: 'box-newkind-colour', attrs: { type: 'color', 'aria-label': 'Colour of the new kind' } });
  pick.value = colour;
  return el('div', { wt: 'box-newkind' }, [
    name, pick,
    el('button', { wt: 'box-newkind-ok', attrs: { type: 'button' }, text: 'Make' }),
    el('button', { wt: 'box-newkind-cancel', attrs: { type: 'button' }, text: 'Cancel' }),
    el('div', { wt: 'box-newkind-note', attrs: { role: 'status' } }),
  ]);
}

/** What a change would do to what stands on what, in words (BE-2.2: the card says so first); '' when nothing. */
export function supportText(st: FurnitureState, dry: DryRun, ids: readonly string[]): string {
  const mine = new Set(ids), parts: string[] = [];
  let toFloor = 0;
  const onto = new Map<string, number>();
  for (const [id, [, then]] of dry.supports) {
    if (mine.has(id)) continue;
    if (then === null) toFloor++; else onto.set(then, (onto.get(then) ?? 0) + 1);
  }
  const pieces = (n: number) => (n === 1 ? '1 piece' : `${n} pieces`);
  if (toFloor) parts.push(`${pieces(toFloor)} on ${ids.length === 1 ? 'it' : 'them'} will stand on the floor`);
  for (const [s, n] of onto) parts.push(`${pieces(n)} on ${ids.length === 1 ? 'it' : 'them'} will stand on ${pieceName(st, s)}`);
  if (ids.length === 1) {
    const own = dry.supports.get(ids[0]!), goes = dry.goesWith.get(ids[0]!);
    if (own) parts.push(own[1] === null ? 'It will stand on the floor' : `It will stand on ${pieceName(st, own[1])}`);
    // "Back to the drawing" of a box whose drawn support is deleted: it goes with it (BE-3.7 R7)
    if (goes) parts.push(`It will be deleted with ${pieceName(st, goes)}, which is deleted`);
  } else {
    const own = ids.map(id => dry.supports.get(id)).filter(Boolean) as [string | null, string | null][];
    const floor = own.filter(x => x[1] === null).length, on = own.length - floor;
    if (floor) parts.push(`${pieces(floor)} will stand on the floor`);
    if (on) parts.push(`${pieces(on)} will stand on another piece`);
  }
  const gone = dry.removed.filter(id => !mine.has(id)).length;
  if (gone) parts.push(`${pieces(gone)} will be deleted with ${ids.length === 1 ? 'it' : 'them'}`);
  return parts.join(' · ');
}

export interface CardState {
  armed: boolean;
  /** A change waiting for its OK (the kind select's): the words and what OK does. */
  confirm: { text: string } | null;
  /** The move mode is on. */
  moving: boolean;
  /** The live line while a box is dragged ("It will stand on ..."), or ''. */
  live: string;
  /** The "New kind…" form is open. */
  newKind: boolean;
  /** The last typed size was folded: the words, until the next change. */
  fold: string;
  /** Step FV1: the level the Model row's choice goes to (This box, its family, its kind), until the selection changes. */
  modelTarget: ModelTarget;
}

/**
 * What the one-box card says about OTHER boxes: BX's cascade (the live pieces that go with it, its followers; the ones
 * placed or added on it stay) and what it stands on / moves with. select.ts's card signature reads this too, so the card
 * is drawn again when any of it changes (the review's fix R2-6 draws the card only when its signature changes; F3).
 */
export function boxAround(st: FurnitureState, p: ItemState): { goes: ItemState[]; stays: ItemState[]; onText: string | null } {
  const e = p.e;
  const on = st.items.filter(q => q.e.on === e.id && !q.removed && q !== p);
  const goes = on.filter(q => !q.e.placed && !q.added), stays = on.filter(q => q.e.placed || q.added);
  const onText = e.follows ? `Moves with ${pieceName(st, e.follows)}` : e.on ? `Stands on ${pieceName(st, e.on)}` : null;
  return { goes, stays, onText };
}

/** The one-box card's lines. */
export function pieceLines(ctx: ViewerContext, st: FurnitureState, p: ItemState, c: CardState): (Node | null)[] {
  const e = p.e, h = p.kind.height / 1000, z0 = p.z0mm / 1000;
  const long = Math.max(e.w, e.d), short = Math.min(e.w, e.d);
  const { goes, stays, onText } = boxAround(st, p);
  const kinds = (list: ItemState[]) => [...new Set(list.map(q => q.kind.label))].join(', ');
  const name = el('input', { wt: 'box-name', attrs: { type: 'text', maxlength: '60', autocomplete: 'off', spellcheck: 'false', placeholder: e.family || 'Name', 'aria-label': 'Name of the box' } });
  name.value = e.name ?? '';
  const rot = el('input', { wt: 'box-rot', attrs: { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Direction of the long side in degrees, 0 to 359' }, title: 'Direction of the long side, 0 - 359°' });
  rot.value = String(Math.round(e.rot * 100) / 100);
  const longIn = el('input', { wt: 'box-long', attrs: { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Long side in mm' }, title: 'Long side in mm' });
  const shortIn = el('input', { wt: 'box-short', attrs: { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Short side in mm' }, title: 'Short side in mm' });
  longIn.value = String(mm(long)); shortIn.value = String(mm(short));
  const support = c.confirm?.text || c.live;
  const added = p.added ? (p.added === 'app' ? 'Added by hand' : 'Added in 3ds Max') : null;
  return [
    el('div', { wt: 'box-title' }, [el('span', { wt: 'box-kind', text: p.kind.label }), kindSelect(st, e.kind)]),
    c.newKind ? newKindForm(st) : null,
    name,
    e.name && !asciiName(e.name) ? el('div', { wt: 'box-name-note', text: THAI_NOTE }) : null,
    el('div', { wt: 'box-family', text: e.family || added || '' }),
    el('div', { wt: 'box-size', text: `${long.toFixed(2)} × ${short.toFixed(2)} × ${h.toFixed(2)} m · ${floorName(p)}${z0 > 0 ? ', from ' + z0.toFixed(2) + ' m' : ''}` }),
    e.note ? el('div', { wt: 'box-note', text: e.note }) : null,
    el('div', { wt: 'box-id', text: e.id }),
    onText ? el('div', { wt: 'box-on', text: onText }) : null,
    goes.length ? el('div', {
      wt: 'box-cascade',
      text: `${goes.length === 1 ? '1 piece stands' : `${goes.length} pieces stand`} on it (${kinds(goes)}): ${goes.length === 1 ? 'it is' : 'they are'} deleted with it.`,
    }) : null,
    stays.length ? el('div', { wt: 'box-stays', text: `${stays.length === 1 ? '1 piece placed on it stays' : `${stays.length} pieces placed on it stay`} (${kinds(stays)}) when it is deleted.` }) : null,
    support ? el('div', { wt: 'box-support', attrs: { role: 'status' } }, [
      el('span', { wt: 'box-support-text', text: support }),
      ...(c.confirm ? [el('button', { wt: 'box-support-ok', attrs: { type: 'button' }, text: 'Change it' }),
        el('button', { wt: 'box-support-cancel', attrs: { type: 'button' }, text: 'Cancel' })] : []),
    ]) : null,
    el('div', { wt: 'box-place' }, [
      el('button', { wt: 'box-move', attrs: { type: 'button', 'aria-pressed': c.moving ? 'true' : 'false' }, title: 'Then drag the box on its floor; Esc or M ends it', text: c.moving ? MOVING_TEXT : MOVE_TEXT }),
      el('button', { wt: 'box-turn-left', attrs: { type: 'button', 'aria-label': 'Turn 90 degrees one way' }, text: 'Turn −90°' }),
      el('button', { wt: 'box-turn-right', attrs: { type: 'button', 'aria-label': 'Turn 90 degrees the other way' }, text: '+90°' }),
      rot, el('span', { text: '°' }),
      e.placed ? el('button', { wt: 'box-back', attrs: { type: 'button' }, title: 'Put the box back where the drawing has it', text: 'Back to the drawing' }) : null,
    ]),
    el('div', { wt: 'box-dims' }, [el('span', { text: 'Long side ' }), longIn, el('span', { text: ' × short side ' }), shortIn, el('span', { text: ' mm' })]),
    c.fold ? el('div', { wt: 'box-fold', text: c.fold }) : null,
    modelBlock(ctx, st, [p], c.modelTarget),
    el('div', { wt: 'box-buttons' }, [el('button', { wt: 'box-delete', attrs: { type: 'button' }, text: deleteText(1, c.armed) })]),
    closeButton(),
  ];
}

/** The card of several boxes. */
export function manyLines(ctx: ViewerContext, st: FurnitureState, sel: readonly ItemState[], c: CardState): (Node | null)[] {
  const count = new Map<string, number>();
  for (const p of sel) count.set(p.kind.key, (count.get(p.kind.key) ?? 0) + 1);
  const parts = [...count].map(([k, n]) => `${label(st, k)} ${n}`).join(', ');
  const common = count.size === 1 ? sel[0]!.kind.key : '';
  const support = c.confirm?.text || c.live;
  return [
    el('div', { wt: 'box-many', text: `${sel.length} boxes · ${parts}` }),
    el('div', { wt: 'box-title' }, [kindSelect(st, common)]),
    c.newKind ? newKindForm(st) : null,
    support ? el('div', { wt: 'box-support', attrs: { role: 'status' } }, [
      el('span', { wt: 'box-support-text', text: support }),
      ...(c.confirm ? [el('button', { wt: 'box-support-ok', attrs: { type: 'button' }, text: 'Change it' }),
        el('button', { wt: 'box-support-cancel', attrs: { type: 'button' }, text: 'Cancel' })] : []),
    ]) : null,
    el('div', { wt: 'box-place' }, [
      el('button', { wt: 'box-move', attrs: { type: 'button', 'aria-pressed': c.moving ? 'true' : 'false' }, title: 'Then drag one of the boxes on its floor; Esc or M ends it', text: c.moving ? MOVING_TEXT : MOVE_TEXT }),
    ]),
    modelBlock(ctx, st, sel, c.modelTarget),
    el('div', { wt: 'box-buttons' }, [el('button', { wt: 'box-delete', attrs: { type: 'button' }, text: deleteText(sel.length, c.armed) })]),
    closeButton(),
  ];
}

export const closeButton = () => el('button', { wt: 'box-close', attrs: { type: 'button', 'aria-label': 'Close' }, text: '×' });
