// Move mode (docs/boxes/BE-DESIGN.md BE-2.6, BE-9.2). Owner: the viewer step BE1.
//   On with the card's Move button or M (Orbit, something selected); off with Esc, M, the button, an empty selection, or
//   leaving Orbit. While it is on, a drag that starts on a selected box (the left button, no Alt) slides the selection on
//   its floor's level plane: the press is taken in the capture phase on the root and `controls.enabled` is false until the
//   release, so OrbitControls never sees that drag; every other drag turns the view as always. The boxes and what follows
//   them (BE-3.7 rule 2a) move live; the card says live what the drop would stand on ("It will stand on Table / desk
//   L1-table-005"); the release writes ONE setPlace of the selection by the plan shift {dx, dy} (one undo step; the
//   followers get no place of their own). Less than 4 px was a click (select.ts takes it). A plain drag never moves a box.
import { Plane, Vector3 } from 'three';
import { CLICK_SLOP, supportText } from './card';
import type { SelectCore } from './select';
import type { ItemState } from './types';

export interface MoveApi {
  on(): boolean;
  /** Move mode on or off (on only in Orbit with a selection); whether it is on now. */
  set(on?: boolean): boolean;
  /** A box is being dragged now. */
  dragging(): boolean;
}

/** How often the live line is worked out while dragging (ms). */
export const LIVE_MS = 100;

export function installMove(core: SelectCore): MoveApi {
  const { ctx, pick, st, act } = core;
  const root = ctx.ui.root, canvas = ctx.canvas;
  let active = false;
  let drag: {
    id: number; x0: number; y0: number; moved: boolean; plane: Plane; start: Vector3; ids: string[];
    base: Map<ItemState, Vector3>; dx: number; dy: number; liveAt: number;
  } | null = null;
  const hit = new Vector3();

  function put(back: boolean): void {
    if (!drag) return;
    for (const [p, at] of drag.base) {
      p.mesh.position.set(at.x + (back ? 0 : drag.dx), at.y, at.z - (back ? 0 : drag.dy));
      p.mesh.updateWorldMatrix(true, true);
    }
  }
  function end(e: PointerEvent | null): void {
    const d = drag;
    if (!d) return;
    put(true);                                                        // the record places them (or nothing changed)
    drag = null;
    ctx.controls.enabled = true;
    canvas.style.cursor = '';
    core.live('');
    if (e && d.moved && (Math.abs(d.dx) > 1e-9 || Math.abs(d.dy) > 1e-9)) act.setPlace(d.ids, { dx: d.dx, dy: d.dy });
  }
  const api: MoveApi = {
    on: () => active,
    set(on) {
      const want = (on === undefined ? !active : on) && core.orbiting() && core.selection().length > 0;
      if (!want && drag) end(null);
      if (want !== active) { active = want; core.redraw(); }
      return active;
    },
    dragging: () => drag !== null,
  };
  ctx.disposer.listen(root, 'pointerdown', e => {
    if (!active || drag || e.target !== canvas || e.button !== 0 || e.altKey || e.pointerType === 'touch' || !core.orbiting()) return;
    const p = pick.atClient(e.clientX, e.clientY), sel = core.selection();
    if (!p || !sel.includes(p)) return;                               // a drag anywhere else turns the view
    const ray = pick.rayAt(e.clientX, e.clientY);
    if (!ray) return;
    p.mesh.updateWorldMatrix(true, false);
    const y = new Vector3().setFromMatrixPosition(p.mesh.matrixWorld).y;    // the box's underside: its floor's level plane
    const plane = new Plane(new Vector3(0, 1, 0), -y);
    const start = ray.ray.intersectPlane(plane, new Vector3());
    if (!start) return;
    ctx.controls.enabled = false;                                     // before the controls' own listener on the canvas
    const ids = sel.map(q => q.e.id), mine = new Set(ids);
    // what follows a selected support (BE-3.7 rule 2a): a drawn piece with no place of its own on its drawn support,
    // which follows it once it moves, a support with no place yet included (review R2-7)
    const followers = st.items.filter(q => !q.removed && !mine.has(q.e.id) && (q.follows !== null ? mine.has(q.follows)
      : !q.added && !q.e.placed && q.e.on !== null && mine.has(q.e.on) && q.d.on === q.e.on));
    const base = new Map<ItemState, Vector3>([...sel, ...followers].map(q => [q, q.mesh.position.clone()]));
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, plane, start, ids, base, dx: 0, dy: 0, liveAt: 0 };
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* a synthetic pointer */ }
  }, true);
  ctx.disposer.listen(window, 'pointermove', e => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < CLICK_SLOP) return;
    const ray = pick.rayAt(e.clientX, e.clientY);
    if (!ray || !ray.ray.intersectPlane(d.plane, hit)) return;
    d.moved = true;
    canvas.style.cursor = 'move';
    d.dx = hit.x - d.start.x; d.dy = -(hit.z - d.start.z);            // three.js z = -plan y
    put(false);
    const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (t - d.liveAt >= LIVE_MS) {
      d.liveAt = t;
      const next = act.plan.setPlace(d.ids, { dx: d.dx, dy: d.dy });
      core.live(next ? supportText(st, act.dryRun(next), d.ids) : '');
    }
  });
  ctx.disposer.listen(window, 'pointerup', e => { if (drag && e.pointerId === drag.id) end(e); });
  ctx.disposer.listen(window, 'pointercancel', () => { if (drag) { drag.moved = false; end(null); } });
  ctx.disposer.add(() => { if (drag) { drag = null; ctx.controls.enabled = true; } });
  return api;
}
