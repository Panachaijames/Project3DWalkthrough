// Selecting furniture boxes and acting on them (docs/boxes/DESIGN.md 2.2 - 2.6; docs/boxes/BE-DESIGN.md BE-2.2 - 2.7,
// BE-9.2, BE-9.3). Owner: builder C; step BE: the viewer step BE1. editBoxes only: without the option this module is not
// installed (no marker, no card, no listener).
//   Orbit      a click on a box (left button, not touch, less than 4 px from where the button went down, the replay not
//              running, the Camera panel closed) selects it; Shift+click adds a box or takes it out (OrbitControls pans
//              on Shift+drag, not on a click); Alt+drag draws a frame (frame.ts); a click on anything else, a second click
//              (detail >= 2: the double-click to walk follows) and Esc clear the selection.
//   Walk,      the box under the crosshair, at most 6 m from the eye, is aimed at (looked for 10 times a second and again
//   Ghost      on the key press itself); Delete removes it, a line at the bottom says so. After such a delete nothing new is
//              aimed at until the view moves (the eye 2 cm, its direction 1°) or AIM_HOLD_MS has passed: a quick second
//              Delete, meant for the same box, never takes the box behind it (review of 17 Nov).
//   Markers    one Group 'furniture-selection' in the scene for the first selected box (BX's marker), and one marker
//              each for the others (up to MAX_MARKERS) in the Group 'furniture-selection-more'; never in a floor group or
//              a 'late' list (the replay's fade never reaches them): the unit box 2 cm larger on each side than the box,
//              a translucent magenta fill and an outline drawn over everything. Each copies its box's world matrix on
//              select, on every change that moves or resizes the box, and before each frame it is drawn in
//              (onBeforeRender). They are the viewer's, not the model's: no photo shows them (below).
//   Card       [data-wt=box-card] at the top right (the Camera panel's place; never both): one box (card.ts pieceLines:
//              kind and the kind select, name, family, size, floor, note, id, support, Move / turn / direction / Back
//              to the drawing, long and short side, the Model row of step FV1 (card-model.ts: the model, the level its
//              choice goes to, Mirror, Mirror like this one), Delete box (Del), ×), several boxes (card.ts manyLines), "Deleted: ..."
//              with Undo after a delete, where a restored box is when it is not showing. A re-kind that changes what stands
//              on what says so first (box-support with Change it / Cancel); a drag in Move mode says it live.
//   Keys       Delete (armed only while the last pointerdown was on the canvas or the card), Ctrl+Z (undo), Esc (add
//              mode, move mode, then the selection), M (Move mode); never while typing, in a field of the card, or for
//              another part of the page (modes/input.ts typing(), ours()).
// Every drawing or staff text goes in with textContent (ui/dom.ts el()).
import { BoxGeometry, Box3, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import type { FloorRecord, ViewerContext } from '../contracts';
import { ours, typing } from '../modes/input';
import { clear, el } from '../ui/dom';
import { installAdd, type AddApi } from './add';
import { boxAround, CLICK_SLOP, closeButton, deleteText, manyLines, NEW_KIND, pieceLines, supportText, type CardState } from './card';
import { chooseArgs, likeThis, mirrorArgs, modelBlock, modelSig, type ModelTarget } from './card-model';
import { normalisePlace } from './effective';
import { installFrame } from './frame';
import type { HoverApi } from './hover';
import { installMove, type MoveApi } from './move';
import { showing, type Picker } from './pick';
import type { EditEvent, FurnitureState, ItemState, LegendActions, UndoEntry } from './types';

/** The marker's colour: no furniture kind uses it (select.test.ts checks the kinds tables). */
export const MARKER_COLOUR = '#ff2bd6';
/** The marker is this much larger than the box on each side (m). */
export const MARKER_GROW = 0.02;
/** A click selects only when the pointer moved less than this between down and up (px). */
export { CLICK_SLOP } from './card';
/** Walk / Ghost: the aimed box is at most this far from the eye (m). */
export const AIM_REACH = 6;
/** Walk / Ghost: the aim is looked for this often (ms). */
export const AIM_MS = 100;
/** Walk / Ghost: after a delete nothing new is aimed at for this long (ms), unless the view moves first. */
export const AIM_HOLD_MS = 500;
/** ... the view has moved: the eye by this much (m), or its direction by this angle (rad). */
export const HOLD_MOVE = 0.02, HOLD_TURN = Math.PI / 180;
/** The card's Delete button: "(Del)" only while the Delete key is armed. */
export { DELETE_ARMED, DELETE_DISARMED } from './card';
/** The line at the bottom stays this long (ms), or until the next delete, restore or undo. */
export const TOAST_MS = 6000;
/** At most this many markers are drawn (the first selected box's and 399 more). */
export const MAX_MARKERS = 400;

export interface SelectApi {
  /** The id of the selected (Orbit: the first) or aimed (Walk, Ghost) box, or null. */
  selected(): string | null;
  readonly marker: Group;
}

/** What frame.ts, move.ts and add.ts share with the selection. */
export interface SelectCore {
  ctx: ViewerContext;
  st: FurnitureState;
  act: LegendActions;
  pick: Picker;
  /** Orbit, the replay not running, the Camera panel closed. */
  orbiting(): boolean;
  selection(): ItemState[];
  /** The selection becomes these boxes (the showing ones), with its card. */
  setSelection(list: ItemState[]): void;
  /** The card's live line while a box is dragged ('' clears it). */
  live(text: string): void;
  /** The card again (the move mode's button). */
  redraw(): void;
  /** Esc and the add or move mode: who takes it first. */
  readonly modes: { move: MoveApi | null; add: AddApi | null };
}

export function installSelect(ctx: ViewerContext, st: FurnitureState, act: LegendActions, pick: Picker, hover: HoverApi,
  addButton: HTMLButtonElement | null = null): SelectApi {
  const root = ctx.ui.root, canvas = ctx.canvas, modes = () => ctx.modes;
  /**
   * Presenting (step FV, FV-5; FVR R2-2): scene/present.ts sets the root's flag `present`. Box editing is off meanwhile, as
   * while the replay runs: no aim, no click selects, no key acts on a box, no marker. (The card is hidden by the flag's CSS;
   * nothing else on screen would say a Delete had happened.)
   */
  const presenting = () => root.hasAttribute('data-present');
  /** A click may select and a card may show: Orbit, the replay not running, the Camera panel closed, not presenting. */
  const orbiting = () => modes().mode === 'orbit' && !modes().state.locked && !modes().state.camOpen && !presenting();
  /** The crosshair aims: Walk or Ghost, the replay not running, the Camera panel closed, not presenting. */
  const aiming = () => modes().mode !== 'orbit' && !modes().state.locked && !modes().state.camOpen && !presenting();

  // ---------------------------------------------------------------- the markers
  const unit = ctx.disposer.track(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const edges = ctx.disposer.track(new EdgesGeometry(unit));
  const fillMat = ctx.disposer.track(new MeshBasicMaterial({ color: MARKER_COLOUR, transparent: true, opacity: 0.35, depthWrite: false }));
  const lineMat = ctx.disposer.track(new LineBasicMaterial({ color: MARKER_COLOUR, depthTest: false }));
  /** A marker: a group with the fill and the outline; `at` follows its box before each frame. */
  function makeMarker(name: string, at: () => ItemState | null): Group {
    const fill = new Mesh(unit, fillMat), outline = new LineSegments(edges, lineMat);
    const g = new Group();
    g.name = name;
    g.visible = false;
    g.matrixAutoUpdate = false;
    outline.renderOrder = 10;
    for (const part of [fill, outline]) {
      part.frustumCulled = false;                                    // its matrix is set late (below): never culled by an old one
      part.raycast = () => {};                                       // no ray ever meets a marker
      part.onBeforeRender = () => { const p = at(); if (p) follow(g, p, false); };
    }
    g.add(fill, outline);
    return g;
  }
  let sel: ItemState[] = [];
  const marker = makeMarker('furniture-selection', () => sel[0] ?? null);
  const more = new Group();
  more.name = 'furniture-selection-more';
  more.visible = false;
  const extra: Group[] = [];                                          // the markers of sel[1 ...], made as needed, kept
  ctx.scene.add(marker, more);
  ctx.disposer.add(() => { ctx.scene.remove(marker, more); });

  // No photo shows the markers. A photo (modes/photo.ts, whatever started it: P, the shutter, the API, ?shot=1) draws the
  // scene itself, tile by tile, and first sets the drawing buffer's pixel ratio; nothing else does but a resize. So the
  // markers hide from that call until the next turn of the event loop (the photo is drawn within the call that takes it),
  // and the next frame shows them again.
  let hush = false, hushTimer = 0;
  const renderer = ctx.renderer, setPixelRatio = renderer.setPixelRatio;
  renderer.setPixelRatio = (value: number) => {
    hush = true;
    marker.visible = false; more.visible = false;
    if (!hushTimer) hushTimer = ctx.disposer.timeout(() => { hushTimer = 0; hush = false; showMarkers(); }, 0);
    setPixelRatio.call(renderer, value);
  };
  ctx.disposer.add(() => { renderer.setPixelRatio = setPixelRatio; });
  const grow = new Matrix4();
  /** A marker on its box: the box's world matrix, 2 cm larger on each side. `fresh`: the box may just have moved. */
  function follow(g: Group, p: ItemState, fresh: boolean): void {
    const m = p.mesh, s = m.scale;
    if (fresh) m.updateWorldMatrix(true, false);
    const sx = s.x > 0 ? 1 + 2 * MARKER_GROW / s.x : 1, sy = s.y > 0 ? 1 + 2 * MARKER_GROW / s.y : 1, sz = s.z > 0 ? 1 + 2 * MARKER_GROW / s.z : 1;
    grow.makeScale(sx, sy, sz).setPosition(0, 0.5 - 0.5 * sy, 0);     // the unit box stands on y = 0: grown about its middle
    g.matrix.multiplyMatrices(m.matrixWorld, grow);
    g.matrixWorld.copy(g.matrix);
    for (const c of g.children) c.matrixWorld.copy(g.matrix);
    g.matrixWorldNeedsUpdate = true;
  }
  function showMarkers(): void {
    marker.visible = !!sel[0] && !hush;
    more.visible = sel.length > 1 && !hush;
    if (sel[0]) follow(marker, sel[0], true);
    const n = Math.min(sel.length, MAX_MARKERS) - 1;
    while (extra.length < n) { const i = extra.length; const g = makeMarker('furniture-selection-extra', () => sel[i + 1] ?? null); extra.push(g); more.add(g); }
    extra.forEach((g, i) => {
      const p = sel[i + 1];
      g.visible = !!p && i < n;
      if (p && i < n) follow(g, p, true);
    });
  }
  /** The selection becomes `list` (the showing, live boxes; each once), with its markers. */
  function mark(list: (ItemState | null)[]): void {
    const seen = new Set<ItemState>();
    sel = list.filter((p): p is ItemState => !!p && !p.removed && showing(p.mesh) && !seen.has(p) && !!seen.add(p));
    showMarkers();
  }

  // ---------------------------------------------------------------- the card and the line at the bottom
  const card = el('div', { wt: 'box-card', attrs: { role: 'status' }, style: { display: 'none' } });
  const toast = el('div', { wt: 'box-toast', attrs: { role: 'status' }, style: { display: 'none' } });
  root.append(card, toast);
  ctx.disposer.add(() => { card.remove(); toast.remove(); });
  /** What the card shows: one box, several, a delete just made (with its undo step), or where a restored box is. */
  let shown: 'piece' | 'many' | 'deleted' | 'back' | null = null, shownEntry: UndoEntry | null = null;
  // Delete is armed only while the last pointerdown was on the canvas or the card (the listener below)
  let armed = false;
  const cs: CardState = { armed: false, confirm: null, moving: false, live: '', newKind: false, fold: '', modelTarget: 'pieces' };
  /** The change waiting for "Change it" (a re-kind that changes what stands on what). */
  let pending: (() => void) | null = null;
  /** The card's Delete button says "(Del)" only while the key would act; the button itself always works. */
  function showArmed(): void {
    const b = card.querySelector<HTMLElement>('[data-wt=box-delete]');
    if (b && (shown === 'piece' || shown === 'many')) b.textContent = deleteText(shown === 'many' ? sel.length : 1, armed);
  }
  const floorName = (p: ItemState) => p.fl.name || p.e.floor;
  /** The card is being drawn again: a field it takes away (Chrome sends it a focusout) keeps nothing. */
  let redrawing = false;
  function showCard(what: typeof shown, lines: (Node | null)[]): void {
    // a field of the card keeps its focus across a redraw (the same data-wt)
    const focused = card.contains(document.activeElement) ? document.activeElement?.getAttribute('data-wt') ?? null : null;
    shown = what;
    redrawing = true;
    try {
      clear(card);
      for (const line of lines) if (line) card.append(line);
      card.style.display = 'block';
      hover.hide();                                                  // no label under a card
      if (focused) card.querySelector<HTMLElement>(`[data-wt=${focused}]`)?.focus();
    } finally { redrawing = false; }
  }
  function hideCard(): void {
    shown = null; shownEntry = null;
    resetCardState();
    card.style.display = 'none';
  }
  function resetCardState(): void { cs.confirm = null; cs.live = ''; cs.newKind = false; cs.fold = ''; cs.modelTarget = 'pieces'; pending = null; }
  /** The card of the selection now: one box, several, or none. */
  function drawSelection(): void {
    cs.armed = armed;
    cs.moving = moveApi?.on() ?? false;
    if (sel.length === 1) showCard('piece', pieceLines(ctx, st, sel[0]!, cs));
    else if (sel.length > 1) showCard('many', manyLines(ctx, st, sel, cs));
    else if (shown === 'piece' || shown === 'many') hideCard();
    drawnSig = cardSig(); drawnModel = modelNow();
  }
  /**
   * What the card of the selection shows (its boxes, their kinds, the kinds it offers, its own state): a change from
   * elsewhere that leaves it the same does not draw the card again, so text being typed on it stays (review R2-6).
   * For one box that includes what its card says about other boxes (card.ts boxAround: what goes with it, what stays,
   * what it stands on): a change of any of them from elsewhere draws the card again (F3).
   */
  let drawnSig = '', drawnModel = '';
  const aroundSig = (p: ItemState) => {
    const a = boxAround(st, p), ids = (list: ItemState[]) => list.map(q => [q.e.id, q.kind.label]);
    return [ids(a.goes), ids(a.stays), a.onText];
  };
  // FVR R2-4: the Model row's facts are kept apart from the rest of the signature. A model file arriving (loading -> shown), the
  // Models tick or the library changing alter only the row, so only the row is made again (modelRow below) and the fields
  // being typed in are never touched; a change of the rest still draws the whole card.
  const cardSig = () => JSON.stringify([shown, sel.map(p => [p.e, p.kind.key, p.kind.label, p.kind.height, p.removed]),
    st.legendKinds().map(k => [k.key, k.label]), cs.confirm?.text ?? null, cs.live, cs.newKind, cs.fold, moveApi?.on() ?? false,
    sel.length === 1 ? aroundSig(sel[0]!) : null]);
  const modelNow = () => JSON.stringify(modelSig(ctx, st, sel, cs.modelTarget));
  /** The card's Model row drawn again in its place (its focus kept); false when the row would come or go: the card is drawn again then. */
  function modelRow(): boolean {
    const old = card.querySelector<HTMLElement>('[data-wt=box-model]'), next = modelBlock(ctx, st, sel, cs.modelTarget);
    if (!old || !next) return false;
    const focused = old.contains(document.activeElement) ? document.activeElement?.getAttribute('data-wt') ?? null : null;
    redrawing = true;
    try {
      old.replaceWith(next);
      if (focused) next.querySelector<HTMLElement>(`[data-wt=${focused}]`)?.focus();
    } finally { redrawing = false; }
    return true;
  }
  function deletedCard(text: string, entry: UndoEntry | null): void {
    resetCardState();
    showCard('deleted', [
      el('div', { wt: 'box-kind', text }),
      el('div', { wt: 'box-buttons' }, [el('button', { wt: 'box-undo', attrs: { type: 'button' }, text: 'Undo' })]),
      closeButton(),
    ]);
    shownEntry = entry;
    showUndo();
  }
  /** The card's Undo is there only while its step is the top of the undo stack. */
  function showUndo(): void {
    const b = card.querySelector<HTMLElement>('[data-wt=box-undo]');
    if (b) b.style.display = shownEntry && st.undoTop() === shownEntry ? '' : 'none';
  }
  /** `under`: the shown floor above that hides the box (pick.ts coverOf), or null. */
  function backCard(p: ItemState, under: FloorRecord | null): void {
    resetCardState();
    const floor = floorName(p);
    const where = !showing(p.fl.group) ? ` (not shown: press ${floor})` : under ? ` (under ${under.name || under.key}: press ${floor} to see it)` : '';
    showCard('back', [
      el('div', { wt: 'box-kind', text: p.kind.label }),
      el('div', { wt: 'box-back', text: `Back on ${floor}${where}` }),
      p.kind.visible ? null : el('div', { wt: 'box-back-kind', text: `(${p.kind.label} is hidden: tick it to see it)` }),
      closeButton(),
    ]);
  }
  let toastTimer = 0;
  function hideToast(): void {
    if (toastTimer) { ctx.disposer.clearTimeout(toastTimer); toastTimer = 0; }
    toast.style.display = 'none';
  }
  function showToast(text: string): void {
    hideToast();
    toast.textContent = text;
    toast.style.display = 'block';
    toastTimer = ctx.disposer.timeout(() => { toastTimer = 0; toast.style.display = 'none'; }, TOAST_MS);
  }

  // ---------------------------------------------------------------- selecting
  function select(list: ItemState[]): void {
    const same = list.length === sel.length && list.every((p, i) => sel[i] === p);
    if (!same) resetCardState();
    mark(list);
    if (sel.length) drawSelection(); else hideCard();
    if (!sel.length) moveApi?.set(false);
  }
  /** Nothing selected, no card. */
  function clearAll(): void {
    mark([]);
    hideCard();
    moveApi?.set(false);
  }
  /** The selection goes; a card about something else (a delete, a restored box) stays. */
  function dropSelection(): void {
    mark([]);
    if (shown === 'piece' || shown === 'many') hideCard();
    moveApi?.set(false);
  }
  /** The selection keeps the boxes that still exist, live and showing (after a change from anywhere). */
  function prune(): void {
    const keep = sel.filter(p => st.itemOf.get(p.e.id) === p && !p.removed && showing(p.mesh));
    if (keep.length === sel.length) {
      if (sel.length) {
        showMarkers();
        if (shown === 'piece' || shown === 'many') {
          if (cardSig() !== drawnSig) drawSelection();
          else if (modelNow() !== drawnModel) { if (modelRow()) drawnModel = modelNow(); else drawSelection(); }
        }
      }
      return;
    }
    mark(keep);
    if (shown === 'piece' || shown === 'many') { resetCardState(); drawSelection(); }
    if (!sel.length) moveApi?.set(false);
  }
  /** Frames the selection from above (Orbit): the host's select (the 3ds Max panel's row click, BE-2.9). */
  function frameFromAbove(list: ItemState[]): void {
    if (!list.length || modes().mode !== 'orbit' || modes().state.locked) return;
    const box = new Box3();
    for (const p of list) { p.mesh.updateWorldMatrix(true, false); box.expandByObject(p.mesh); }
    const c = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
    const dist = Math.max(6, 2.2 * Math.max(size.x, size.z));
    ctx.controls.target.copy(c);
    ctx.camera.position.set(c.x, c.y + dist, c.z + dist * 0.25);
    ctx.camera.lookAt(c);
    ctx.controls.update();
    ctx.camera.updateMatrixWorld();
  }
  /** The host's select (FurnitureApi.select): live boxes; a box whose floor is hidden or covered shows its floor; framed. */
  function selectIds(ids: readonly string[], frame = false): string[] {
    // the card is Orbit's (BE-2.1): from Walk or Ghost the host's select goes to Orbit first, as Add box does, so the card
    // never stands beside the crosshair's aim, whose box its controls would edit (review R2-2); nothing while the
    // replay runs, the Camera panel is open or a presentation runs (FVR R2-2: it must not leave Walk either)
    if (presenting()) return [];
    if (!orbiting() && !modes().state.locked && !modes().state.camOpen && modes().mode !== 'orbit') modes().setMode('orbit');
    if (!orbiting()) return [];
    const list = ids.map(id => st.itemOf.get(id)).filter((p): p is ItemState => !!p && !p.removed && p.kind.visible);
    if (frame && list.length) {
      const p = list[0]!;
      if (!showing(p.fl.group) || pick.coverOf(p)) ctx.visibility.setFloorMode(p.fl.key);
    }
    select(list);
    if (frame) frameFromAbove(sel);
    return sel.map(p => p.e.id);
  }

  // a click: the pointer's own track, because OrbitControls captures the pointer and the modes track no drag in Orbit
  let press: { x: number; y: number; touch: boolean; moved: boolean } | null = null;
  const far = (e: PointerEvent) => !!press && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= CLICK_SLOP;
  ctx.disposer.listen(canvas, 'pointerdown', e => { press = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', moved: false }; });
  ctx.disposer.listen(canvas, 'pointermove', e => { if (press && e.buttons && far(e)) press.moved = true; });
  ctx.disposer.listen(canvas, 'pointerup', e => { if (press && far(e)) press.moved = true; });
  ctx.disposer.listen(canvas, 'click', e => {
    const was = press;
    press = null;
    if (e.detail >= 2) { clearAll(); return; }                       // the double-click to walk follows
    if (e.button !== 0 || was?.touch || was?.moved || (e as PointerEvent).pointerType === 'touch' || !orbiting()) return;
    const framed = frameApi.tookClick(), placed = addApi?.tookClick() ?? false;
    if (e.altKey || framed || placed) return;                         // the Alt frame selects on its own; add mode placed a box
    // where the button went down, in full precision: the hover tip picks at the pointer's fractional position, and the
    // click event's own position is cut to whole pixels, which can name the box beside the tip's (review R4-5)
    const p = was ? pick.atClient(was.x, was.y) : pick.atClient(e.clientX, e.clientY);
    if (e.shiftKey) {                                                 // adds the box, or takes it out
      if (!p) return;
      select(sel.includes(p) ? sel.filter(q => q !== p) : [...sel, p]);
      return;
    }
    if (p) select([p]); else clearAll();
  });

  // ---------------------------------------------------------------- Walk and Ghost: the box at the crosshair
  let aimTimer = 0, aimed = false;
  // After a delete here the aim re-picked at once, so a second Delete 0.1 s later took the box behind the deleted one too
  // (and the line named only that one). Now nothing new is aimed at until the view moves or AIM_HOLD_MS has passed.
  let hold: { eye: Vector3; dir: Vector3 } | null = null, holdTimer = 0;
  const eyeNow = new Vector3(), dirNow = new Vector3();
  function endHold(): void {
    if (holdTimer) { ctx.disposer.clearTimeout(holdTimer); holdTimer = 0; }
    hold = null;
  }
  function startHold(): void {
    endHold();
    hold = { eye: ctx.camera.getWorldPosition(new Vector3()), dir: ctx.camera.getWorldDirection(new Vector3()) };
    holdTimer = ctx.disposer.timeout(() => { holdTimer = 0; hold = null; }, AIM_HOLD_MS);
  }
  /** Still holding: no time-out yet and the view has not moved (a move ends the hold). */
  function held(): boolean {
    if (hold && (ctx.camera.getWorldPosition(eyeNow).distanceTo(hold.eye) >= HOLD_MOVE
      || ctx.camera.getWorldDirection(dirNow).angleTo(hold.dir) >= HOLD_TURN)) endHold();
    return hold !== null;
  }
  function aim(): void {
    aimed = true;
    mark([held() ? null : pick.atCentre(AIM_REACH)]);
  }
  function aimLoop(): void {
    aimTimer = 0;
    if (!aiming()) { if (aimed) { aimed = false; mark([]); } return; }
    aim();
    aimTimer = ctx.disposer.timeout(aimLoop, AIM_MS);
  }

  // ---------------------------------------------------------------- deleting, undoing, the keys
  /** "Deleted: 7 boxes" for a delete of several selected boxes (one step); else BX's line. */
  let deletingMany = 0;
  function remove(list: ItemState[]): void {
    if (!list.length) return;
    deletingMany = list.length > 1 ? list.length : 0;
    try { act.removeMany(list.map(p => p.e.id)); } finally { deletingMany = 0; }   // what is shown next: onEdit below
  }
  /** A field of the card (or any form control) has the key: Delete, M and Esc are its own. */
  const inField = (e: KeyboardEvent) => e.target instanceof Element && !!e.target.closest('input, select, textarea, button[data-wt=box-newkind-ok]') && e.target !== document.body;
  // Delete is armed only while the last pointerdown was on the canvas or the card: a press in the side panel (a height box
  // just typed in, whose Enter blurs to the body) or anywhere else on the page disarms it. The card's button follows.
  ctx.disposer.listen(window, 'pointerdown', e => {
    const t = (typeof e.composedPath === 'function' ? e.composedPath()[0] : null) ?? e.target;
    armed = t === canvas || (t instanceof Node && card.contains(t));
    showArmed();
  }, true);
  ctx.disposer.listen(window, 'keydown', e => {
    if (typing(e) || !ours(e, root)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.code === 'Delete' && !mod && !e.altKey) {
      if (!armed || e.repeat || inField(e)) return;
      if (orbiting()) { if (sel.length) { e.preventDefault(); remove(sel.slice()); } }
      else if (aiming()) { aim(); if (sel[0]) { e.preventDefault(); remove([sel[0]]); startHold(); } }
    } else if (e.code === 'KeyZ' && mod && !e.shiftKey && !e.altKey) {
      if (!modes().state.locked && !presenting() && act.undo()) e.preventDefault();
    } else if (e.code === 'Escape' && !mod) {
      if (inField(e)) return;
      if (addApi?.on()) { addApi.set(false); e.preventDefault(); return; }
      if (moveApi?.on()) { moveApi.set(false); e.preventDefault(); return; }
      if (modes().mode === 'orbit' && (sel.length || shown)) clearAll();
    } else if (e.code === 'KeyM' && !mod && !e.altKey && !e.shiftKey) {
      if (inField(e) || e.repeat || !orbiting() || !sel.length || !moveApi) return;
      e.preventDefault();
      moveApi.set(!moveApi.on());
    }
  });

  // ---------------------------------------------------------------- the card's controls
  const ids = () => sel.map(p => p.e.id);
  /** A re-kind: at once, unless what stands on what would change: then the card says so first (Change it / Cancel). */
  function chooseKind(key: string): void {
    const list = ids();
    if (!list.length) return;
    const next = act.plan.setKind(list, key);
    if (!next) { drawSelection(); return; }
    const words = supportText(st, act.dryRun(next), list);
    if (!words) { act.setKind(list, key); return; }
    pending = () => { act.setKind(list, key); };
    cs.confirm = { text: words };
    drawSelection();
  }
  function makeNewKind(): void {
    const name = card.querySelector<HTMLInputElement>('[data-wt=box-newkind-name]'), colour = card.querySelector<HTMLInputElement>('[data-wt=box-newkind-colour]');
    const note = card.querySelector<HTMLElement>('[data-wt=box-newkind-note]');
    if (!name || !colour) return;
    if (colour.value.toLowerCase() === MARKER_COLOUR) { if (note) note.textContent = 'Magenta marks the selected boxes: choose another colour.'; return; }
    const key = act.newKindFor(ids(), name.value, colour.value);
    if (key === null) { if (note) note.textContent = 'A name of 1 - 40 characters, please.'; return; }
    cs.newKind = false;
    drawSelection();
  }
  /**
   * Back to the drawing: at once, unless it would delete boxes (a box whose drawn support is deleted goes with it, BE-3.7
   * R7, where its own place kept it): then the card says so first, as a re-kind does (Change it / Cancel).
   */
  function backToDrawing(): void {
    const p = sel[0];
    if (sel.length !== 1 || !p) return;
    cs.fold = '';
    const list = [p.e.id], next = act.plan.setPlace(list, null);
    if (!next) { drawSelection(); return; }
    const dry = act.dryRun(next);
    if (!dry.removed.length) { act.setPlace(list, null); return; }
    pending = () => { act.setPlace(list, null); };
    cs.confirm = { text: supportText(st, dry, list) };
    drawSelection();
  }
  /** The one box's place now (drawing frame). */
  const placeNow = (p: ItemState) => {
    const [ox, oy] = ctx.model.offset ?? [0, 0];
    return { x: p.e.x + ox, y: p.e.y + oy, rot: p.e.rot, w: p.e.w, d: p.e.d, floor: p.e.floor };
  };
  function turn(by: number): void {
    const p = sel[0];
    if (sel.length !== 1 || !p) return;
    const now = placeNow(p);
    cs.fold = '';
    act.setPlace([p.e.id], { ...now, rot: now.rot + by });
  }
  const flagBad = (input: HTMLInputElement | null, on: boolean) => { if (input) { if (on) input.setAttribute('data-bad', ''); else input.removeAttribute('data-bad'); } };
  function commitRot(): void {
    const p = sel[0], input = card.querySelector<HTMLInputElement>('[data-wt=box-rot]');
    if (sel.length !== 1 || !p || !input) return;
    const v = Number(input.value.trim().replace(/°$/, ''));
    if (input.value.trim() === '' || !Number.isFinite(v)) { flagBad(input, true); input.value = String(Math.round(p.e.rot * 100) / 100); return; }
    flagBad(input, false);
    const now = placeNow(p);
    if (Math.abs(v - now.rot) < 0.005) return;
    cs.fold = '';
    act.setPlace([p.e.id], { ...now, rot: v });
  }
  function commitDims(): void {
    const p = sel[0];
    const longIn = card.querySelector<HTMLInputElement>('[data-wt=box-long]'), shortIn = card.querySelector<HTMLInputElement>('[data-wt=box-short]');
    if (sel.length !== 1 || !p || !longIn || !shortIn) return;
    const L = Number(longIn.value.trim()), S = Number(shortIn.value.trim());
    const ok = (v: number, s: string) => s.trim() !== '' && Number.isFinite(v) && v >= 10 && v <= 30000;
    if (!ok(L, longIn.value) || !ok(S, shortIn.value)) {
      flagBad(longIn, !ok(L, longIn.value)); flagBad(shortIn, !ok(S, shortIn.value));
      return;
    }
    const now = placeNow(p), long = Math.max(now.w, now.d), short = Math.min(now.w, now.d);
    if (Math.round(L) === Math.round(long * 1000) && Math.round(S) === Math.round(short * 1000)) { flagBad(longIn, false); flagBad(shortIn, false); return; }
    const n = normalisePlace(now.x, now.y, now.rot, L / 1000, S / 1000);
    if (!n) { flagBad(longIn, true); flagBad(shortIn, true); return; }
    cs.fold = S > L ? `Shown as ${Math.round(n.w * 1000)} × ${Math.round(n.d * 1000)}, turned 90°: the same box` : '';
    act.setPlace([p.e.id], { ...now, w: L / 1000, d: S / 1000 });
    if (cs.fold) drawSelection();
  }
  function commitName(): void {
    const p = sel[0], input = card.querySelector<HTMLInputElement>('[data-wt=box-name]');
    if (sel.length !== 1 || !p || !input) return;
    if (input.value === (p.e.name ?? '')) { flagBad(input, false); return; }
    if (!act.setName(p.e.id, input.value)) { flagBad(input, true); return; }
    flagBad(input, false);
  }
  ctx.disposer.listen(card, 'click', e => {
    const wt = e.target instanceof Element ? e.target.closest('button')?.getAttribute('data-wt') : null;
    if (wt === 'box-delete') remove(shown === 'many' ? sel.slice() : sel.slice(0, 1));
    else if (wt === 'box-undo') { if (shownEntry && st.undoTop() === shownEntry) act.undo(); }
    else if (wt === 'box-close') clearAll();
    else if (wt === 'box-move') moveApi?.set(!moveApi.on());
    else if (wt === 'box-turn-left') turn(-90);
    else if (wt === 'box-turn-right') turn(90);
    else if (wt === 'box-back') backToDrawing();
    else if (wt === 'box-support-ok') { const run = pending; pending = null; cs.confirm = null; if (run) run(); else drawSelection(); }
    else if (wt === 'box-support-cancel') { pending = null; cs.confirm = null; drawSelection(); }
    else if (wt === 'box-newkind-ok') makeNewKind();
    else if (wt === 'box-newkind-cancel') { cs.newKind = false; drawSelection(); }
    else if (wt === 'box-mirror') { const m = mirrorArgs(ctx, sel); if (m) act.flipModels(m.ids, m.on); }
    else if (wt === 'box-mirror-like') {
      const p = sel[0], i = p ? ctx.models?.infoOf?.(p.e.id) : null;
      if (sel.length === 1 && p && i) act.flipModels(likeThis(ctx, st, p, i.flipped), i.flipped);
    }
  });
  ctx.disposer.listen(card, 'change', e => {
    const t = e.target as HTMLElement | null;
    if (!t || redrawing || !card.contains(t)) return;
    const wt = t.getAttribute('data-wt');
    if (wt === 'box-kind-select') {
      const v = (t as HTMLSelectElement).value;
      pending = null; cs.confirm = null;
      if (v === NEW_KIND) { cs.newKind = true; drawSelection(); card.querySelector<HTMLInputElement>('[data-wt=box-newkind-name]')?.focus(); return; }
      if (v) chooseKind(v);
    } else if (wt === 'box-name') commitName();
    else if (wt === 'box-rot') commitRot();
    else if (wt === 'box-model-target') { cs.modelTarget = (t as HTMLSelectElement).value as ModelTarget; drawSelection(); }
    else if (wt === 'box-model-select') {
      // a pick that writes nothing (Mixed…, refused, unchanged) shows the saved choice again
      const args = chooseArgs(st, sel, cs.modelTarget, (t as HTMLSelectElement).value);
      if (!args || !act.chooseModel(args.target, args.value)) drawSelection();
    }
  });
  // the two sides are one size: kept on Enter, or when the focus leaves both (moving from one to the other keeps nothing yet)
  const isSide = (t: EventTarget | null) => t instanceof Element && /^box-(long|short)$/.test(t.getAttribute('data-wt') ?? '');
  ctx.disposer.listen(card, 'focusout', e => { if (!redrawing && isSide(e.target) && !isSide((e as FocusEvent).relatedTarget)) commitDims(); });
  ctx.disposer.listen(card, 'keydown', e => {
    const t = e.target as HTMLElement | null, wt = t?.getAttribute('data-wt');
    if (!t || !wt) return;
    if (e.key === 'Enter') {
      // the commit draws the card again and its new field takes the focus: blur whatever has it, so M, Delete and Ctrl+Z
      // reach the viewer again (review R4-4)
      if (wt === 'box-name') {
        e.preventDefault();
        commitName();
        (t as HTMLInputElement).blur();
        ((card.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null)?.blur?.();   // a shadow root's too
      }
      else if (wt === 'box-rot') { e.preventDefault(); commitRot(); }
      else if (wt === 'box-long' || wt === 'box-short') { e.preventDefault(); commitDims(); }
      else if (wt === 'box-newkind-name') { e.preventDefault(); makeNewKind(); }
    } else if (e.key === 'Escape') {
      const p = sel[0];
      if (wt === 'box-name' && p) { (t as HTMLInputElement).value = p.e.name ?? ''; flagBad(t as HTMLInputElement, false); (t as HTMLInputElement).blur(); e.preventDefault(); }
      else if (wt === 'box-newkind-name') { cs.newKind = false; drawSelection(); e.preventDefault(); }
      else if (wt === 'box-rot' || wt === 'box-long' || wt === 'box-short') { drawSelection(); (document.activeElement as HTMLElement | null)?.blur(); e.preventDefault(); }
    }
  });

  // ---------------------------------------------------------------- what a change shows
  st.onEdit((e: EditEvent) => {
    hideToast();
    if (e.source === 'api') {                                        // the stack may be gone: a card's Undo with it
      showUndo();
      // an added box whose row a record from elsewhere changed may be another box now (a 412 merge gives this tab's box
      // a new number and the old one to the other tab's box): it leaves the selection, its card with it (review R2-1)
      const changed = new Set(e.ids), keep = sel.filter(p => !(p.added && changed.has(p.e.id)));
      if (keep.length !== sel.length) {
        mark(keep);
        resetCardState();
        if (keep.length) drawSelection(); else { if (shown === 'piece' || shown === 'many') hideCard(); moveApi?.set(false); }
      }
      prune();
      return;
    }
    if (e.source === 'edited') { prune(); if (!sel.length && (shown === 'piece' || shown === 'many')) hideCard(); return; }
    if (e.source === 'restored') endHold();                          // Ctrl+Z in Walk: the box is back, aimed at again at once
    const first = e.items[0];
    if (!first) { prune(); return; }
    const more = e.ids.length - 1;
    if (e.source === 'removed') {
      const text = e.all || deletingMany ? `Deleted: ${e.ids.length} boxes` : `Deleted: ${first.kind.label}${more ? ` (+${more} on it)` : ''}`;
      if (orbiting()) { mark([]); moveApi?.set(false); deletedCard(text, e.entry); }
      else showToast(e.entry ? `${text} · Ctrl+Z to undo` : text);
    } else if (e.all) clearAll();                                    // Restore all: the legend line says it
    else if (orbiting()) {
      // under a shown floor above it (Both floors): not shown, or the marker would draw through that floor's plate
      // the tops that came back (a box and not what stands on it): one is selected as BX did; several (the undo of a
      // delete of several boxes) are selected again when every one is showing
      const back = e.items.filter(p => st.itemOf.get(p.e.id) === p && !p.removed);
      const tops = back.filter(p => !p.e.on || !back.some(q => q.e.id === p.e.on));
      const top = tops[0] ?? back[0] ?? first;
      const under = showing(top.fl.group) ? pick.coverOf(top) : null;
      if (tops.length > 1 && tops.every(p => showing(p.mesh) && !pick.coverOf(p))) select(tops);
      else if (showing(top.mesh) && !under) select([top]); else { mark([]); backCard(top, under); }
    }
    else showToast(`Back: ${first.kind.label} on ${floorName(first)}`);
  });

  // ---------------------------------------------------------------- when the selection clears
  ctx.disposer.add(ctx.bus.on('mode', () => {
    if (!orbiting() && (shown || (sel.length && !aimed))) clearAll();   // Walk, Ghost, the Camera panel: no selection, no card
    if (!orbiting()) { addApi?.set(false); moveApi?.set(false); }
    if (aiming()) { if (!aimTimer) aimTimer = ctx.disposer.timeout(aimLoop, 0); }
    else { endHold(); if (aimed) { aimed = false; mark([]); } }
  }));
  const stillShowing = () => { if (sel.some(p => !showing(p.mesh))) { const keep = sel.filter(p => showing(p.mesh)); if (keep.length) select(keep); else dropSelection(); } };
  ctx.disposer.add(ctx.bus.on('floorMode', stillShowing));
  ctx.disposer.add(ctx.bus.on('toggles', stillShowing));
  ctx.disposer.add(ctx.bus.on('furniture', ({ source }) => {
    if (source === 'tick') { stillShowing(); return; }
    if (!sel.length) return;
    showMarkers();                                                   // a typed height resized the box
    if (shown === 'piece' || shown === 'many') drawSelection();
  }));
  ctx.disposer.add(ctx.bus.on('settings', () => { if (sel.length) showMarkers(); }));
  ctx.disposer.add(ctx.bus.on('pieces', () => { if (sel.some(p => p.removed || st.itemOf.get(p.e.id) !== p)) prune(); }));
  ctx.disposer.add(ctx.bus.on('replayPhase', ({ phase }) => { if (phase === 'settings' || phase === 'play') { clearAll(); hideToast(); addApi?.set(false); } }));
  // FVR R2-2: a presentation starting clears the selection (its markers, the card, Move and Add mode) as the replay does;
  // ending it gives the aim back (orbiting() and aiming() are true again; a click selects, Delete acts as before)
  ctx.disposer.add(ctx.events.on('presentchange', ({ on }) => {
    if (on) { clearAll(); hideToast(); addApi?.set(false); endHold(); aimed = false; }
    else if (aiming() && !aimTimer) aimTimer = ctx.disposer.timeout(aimLoop, 0);
  }));

  // ---------------------------------------------------------------- the frame, Move mode, Add box
  const core: SelectCore = {
    ctx, st, act, pick, orbiting,
    selection: () => sel,
    setSelection: list => select(list),
    live: text => {
      if (cs.live === text) return;
      cs.live = text;
      const line = card.querySelector<HTMLElement>('[data-wt=box-support-text]');
      if (line && !cs.confirm && text) line.textContent = text;
      else if (shown === 'piece' || shown === 'many') drawSelection();
    },
    redraw: () => { if (shown === 'piece' || shown === 'many') drawSelection(); },
    modes: { move: null, add: null },
  };
  const frameApi = installFrame(core);
  const moveApi: MoveApi = installMove(core);
  const addApi: AddApi | null = addButton ? installAdd(core, addButton) : null;
  core.modes.move = moveApi;
  core.modes.add = addApi;

  st.select = {
    cardOpen: () => shown !== null, selectable: orbiting,
    selected: () => sel.map(p => p.e.id),
    select: (list, frame) => selectIds(list, frame),
    moveMode: on => moveApi.set(on === undefined ? !moveApi.on() : on),
    adding: () => addApi?.on() ?? false,
    refresh: () => prune(),
  };
  return { selected: () => sel[0]?.e.id ?? null, marker };
}
