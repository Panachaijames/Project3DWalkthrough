// Add box (docs/boxes/BE-DESIGN.md BE-2.5, BE-9.3). Owner: the viewer step BE1. Staff only (the legend's [data-wt=
// furniture-add] button).
//   The button turns add mode on for one box (Orbit: from Walk or Ghost it goes to Orbit first); a line at the bottom
//   [data-wt=box-add-hint] names the kind ("Click a floor to place a Chair / stool box · drag for its size · Shift+click to
//   place more · Esc to stop") and the cursor is a crosshair. A press whose first hit (the boxes, walls and plates, as
//   pick.ts) is a floor plate places a box of the last kind used (else "Other furniture") there: a click, 600 x 600 mm
//   turned 0; a drag on the plate draws it (100 mm - 30 m a side), the controls off while it does and a dashed outline
//   following the pointer. A press on a box is a click on it (select.ts selects it); on a wall or the sky the view turns
//   as always. The new box is selected with its card. Add mode ends after the box unless Shift was held; Esc, the button
//   again, leaving Orbit and the replay end it too.
import { BoxGeometry, EdgesGeometry, LineDashedMaterial, LineSegments, Plane, Vector3 } from 'three';
import type { FloorRecord } from '../contracts';
import { el } from '../ui/dom';
import { builtinKind } from './builtin';
import { CLICK_SLOP } from './card';
import type { SelectCore } from './select';

export interface AddApi {
  on(): boolean;
  set(on: boolean): void;
  /** Add mode placed a box at the click that follows its press (select.ts leaves that click alone). */
  tookClick(): boolean;
}

/** A clicked box's sides (m); a drawn one's limits (m). */
export const ADD_SIDE = 0.6, DRAW_MIN = 0.1, DRAW_MAX = 30;

export function addHint(kindLabel: string): string {
  return `Click a floor to place a ${kindLabel} box · drag for its size · Shift+click to place more · Esc to stop`;
}

export function installAdd(core: SelectCore, button: HTMLButtonElement): AddApi {
  const { ctx, pick, st, act } = core;
  const root = ctx.ui.root, canvas = ctx.canvas;
  const [ox, oy] = ctx.model.offset ?? [0, 0];
  const hint = el('div', { wt: 'box-add-hint', attrs: { role: 'status' }, style: { display: 'none' } });
  root.append(hint);
  ctx.disposer.add(() => hint.remove());
  // the click that follows a placing release is add mode's, not a click on a box; the next press forgets it
  let active = false, swallow = false;
  let drag: { id: number; x0: number; y0: number; floor: FloorRecord; start: Vector3; end: Vector3; plane: Plane; moved: boolean } | null = null;
  let outline: LineSegments | null = null;
  const kindLabel = () => { const k = st.lastKind(); return st.kindOf.get(k)?.label ?? builtinKind(k)?.label ?? k; };

  function set(on: boolean): void {
    if (on && ctx.modes.mode !== 'orbit') ctx.modes.setMode('orbit');
    const want = on && core.orbiting();
    if (!want && drag) stopDrawing();
    active = want;
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (active) button.setAttribute('data-on', ''); else button.removeAttribute('data-on');
    hint.textContent = active ? addHint(kindLabel()) : '';
    hint.style.display = active ? 'block' : 'none';
    canvas.style.cursor = active ? 'crosshair' : '';
  }
  function stopDrawing(): void {
    drag = null;
    ctx.controls.enabled = true;
    if (outline) { outline.removeFromParent(); outline.visible = false; }
  }
  /** The dashed outline of the box being drawn (made once, in the floor's group while drawing). */
  function showOutline(f: FloorRecord, a: Vector3, b: Vector3): void {
    if (!outline) {
      const unit = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      const geo = ctx.disposer.track(new EdgesGeometry(unit));
      unit.dispose();
      const mat = ctx.disposer.track(new LineDashedMaterial({ color: '#ff2bd6', dashSize: 0.08, gapSize: 0.06, depthTest: false, transparent: true }));
      outline = new LineSegments(geo, mat);
      outline.computeLineDistances();
      outline.raycast = () => {};
      outline.renderOrder = 10;
      outline.name = 'furniture-add-outline';
    }
    if (outline.parent !== f.group) f.group.add(outline);
    const local = f.group.worldToLocal(a.clone()), far = f.group.worldToLocal(b.clone());
    outline.visible = true;
    outline.position.set((local.x + far.x) / 2, local.y + 0.005, (local.z + far.z) / 2);
    outline.scale.set(Math.max(0.01, Math.abs(far.x - local.x)), 0.75, Math.max(0.01, Math.abs(far.z - local.z)));
  }
  /** A world point on a floor's plate -> the drawing frame (the floor group moves up and down only). */
  const plan = (f: FloorRecord, w: Vector3) => { const l = f.group.worldToLocal(w.clone()); return { x: l.x + ox, y: -l.z + oy }; };

  ctx.disposer.listen(button, 'click', () => set(!active));
  ctx.disposer.listen(root, 'pointerdown', e => {
    swallow = false;
    if (!active || drag || e.target !== canvas || e.button !== 0 || e.altKey || e.pointerType === 'touch' || !core.orbiting()) return;
    const h = pick.hitAt(e.clientX, e.clientY);
    if (!h || !('plate' in h)) return;                                // a box: a click selects it; a wall or the sky: the view turns
    ctx.controls.enabled = false;                                     // before the controls' own listener on the canvas
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, floor: h.plate, start: h.point.clone(), end: h.point.clone(), plane: new Plane(new Vector3(0, 1, 0), -h.point.y), moved: false };
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* a synthetic pointer */ }
  }, true);
  ctx.disposer.listen(window, 'pointermove', e => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < CLICK_SLOP) return;
    const ray = pick.rayAt(e.clientX, e.clientY);
    if (!ray || !ray.ray.intersectPlane(d.plane, d.end)) return;
    d.moved = true;
    showOutline(d.floor, d.start, d.end);
  });
  ctx.disposer.listen(window, 'pointerup', e => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    stopDrawing();
    const a = plan(d.floor, d.start), b = plan(d.floor, d.end);
    const clampSide = (v: number) => Math.min(DRAW_MAX, Math.max(DRAW_MIN, v));
    const box = d.moved
      ? { floor: d.floor.key, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: clampSide(Math.abs(b.x - a.x)), d: clampSide(Math.abs(b.y - a.y)), rot: 0 }
      : { floor: d.floor.key, x: a.x, y: a.y, w: ADD_SIDE, d: ADD_SIDE, rot: 0 };
    swallow = true;
    const id = act.addBox(box);
    if (id !== null && !e.shiftKey) set(false);                       // one box, unless Shift was held
    else if (active) hint.textContent = addHint(kindLabel());
  });
  ctx.disposer.listen(window, 'pointercancel', () => { if (drag) stopDrawing(); });
  ctx.disposer.add(ctx.bus.on('mode', () => { if (active && !core.orbiting()) set(false); }));
  ctx.disposer.add(() => { if (drag) stopDrawing(); outline?.removeFromParent(); });
  return { on: () => active, set, tookClick: () => { const was = swallow; swallow = false; return was; } };
}
