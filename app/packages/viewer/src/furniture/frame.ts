// Alt+drag draws a frame and selects the boxes in it (docs/boxes/BE-DESIGN.md BE-2.2, BE-9.2). Owner: the viewer step BE1.
//   Orbit only (the replay not running, the Camera panel closed), the left button, Alt held at the press. OrbitControls
//   ignores Alt but would turn the view, so `controls.enabled` is false from the press to the release (the press is taken
//   in the capture phase on the root, before the controls' own listener on the canvas). A 1 px dashed frame
//   [data-wt=box-frame] (in the root, z 7, no pointer events) follows the pointer. On release every showing box (floor shown,
//   kind ticked, not deleted, not under a shown upper floor's plate: pick.ts coverOf) whose centre is inside the frame on the
//   screen is selected; with Shift too they are added to the selection. Less than 4 px is no frame.
import { Vector3 } from 'three';
import { el } from '../ui/dom';
import { showing } from './pick';
import { CLICK_SLOP } from './card';
import type { SelectCore } from './select';
import type { ItemState } from './types';

export interface FrameApi {
  /** The click that ends a frame (it is not a click on a box): true once, then false until the next frame. */
  tookClick(): boolean;
}

export function installFrame(core: SelectCore): FrameApi {
  const { ctx, pick, st } = core;
  const root = ctx.ui.root, canvas = ctx.canvas;
  const rect = el('div', { wt: 'box-frame', style: { display: 'none' } });
  root.append(rect);
  ctx.disposer.add(() => rect.remove());
  let drag: { x0: number; y0: number; x1: number; y1: number; shift: boolean; id: number } | null = null;
  // the click that follows a frame's release is the frame's, not a click on a box; the next press forgets it
  let swallow = false;

  function draw(): void {
    if (!drag) return;
    const a = pick.rootPoint(drag.x0, drag.y0), b = pick.rootPoint(drag.x1, drag.y1);
    Object.assign(rect.style, {
      display: 'block', left: `${Math.min(a.x, b.x)}px`, top: `${Math.min(a.y, b.y)}px`,
      width: `${Math.abs(b.x - a.x)}px`, height: `${Math.abs(b.y - a.y)}px`,
    });
  }
  function end(e: PointerEvent | null): void {
    const d = drag;
    if (!d) return;
    drag = null;
    rect.style.display = 'none';
    ctx.controls.enabled = true;
    if (!e || Math.hypot(d.x1 - d.x0, d.y1 - d.y0) < CLICK_SLOP) return;
    const a = pick.rootPoint(d.x0, d.y0), b = pick.rootPoint(d.x1, d.y1);
    const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
    const mid = new Vector3(), inside: ItemState[] = [];
    for (const p of st.items) {
      if (p.removed || !showing(p.mesh)) continue;
      p.mesh.updateWorldMatrix(true, false);
      const at = pick.screenOf(mid.set(0, 0.5, 0).applyMatrix4(p.mesh.matrixWorld));
      if (!at || at.x < left || at.x > right || at.y < top || at.y > bottom) continue;
      if (pick.coverOf(p)) continue;                                  // under a shown upper floor's plate: not seen
      inside.push(p);
    }
    swallow = true;
    const sel = core.selection();
    core.setSelection(d.shift ? [...sel, ...inside.filter(p => !sel.includes(p))] : inside);
  }
  ctx.disposer.listen(root, 'pointerdown', e => {
    swallow = false;
    if (e.target !== canvas || e.button !== 0 || !e.altKey || e.pointerType === 'touch' || !core.orbiting()) return;
    ctx.controls.enabled = false;                                     // before the controls' own listener on the canvas
    drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, shift: e.shiftKey, id: e.pointerId };
    e.preventDefault();
  }, true);
  ctx.disposer.listen(window, 'pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x1 = e.clientX; drag.y1 = e.clientY;
    if (Math.hypot(drag.x1 - drag.x0, drag.y1 - drag.y0) >= CLICK_SLOP) draw();
  });
  ctx.disposer.listen(window, 'pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x1 = e.clientX; drag.y1 = e.clientY;
    end(e);
  });
  ctx.disposer.listen(window, 'pointercancel', () => end(null));
  ctx.disposer.add(() => { if (drag) { drag = null; ctx.controls.enabled = true; } });
  return { tookClick: () => { const was = swallow; swallow = false; return was; } };
}
