// Presentation mode (step FV2, docs/fv/FV-DESIGN.md FV-5). Owner: FV2 (the main session).
//   On: the root's flag `present` (scene/css.ts hides the panel, the hint and top bar, the box card, the palettes and the
//   Camera panel), the Camera tool closed, full screen asked for (the root; a refusal is no error: it presents in the
//   window), and a bar "◀ 3 / 8 Lobby ▶ ✕". With views it starts at the view last gone to, else the first.
//   Keys while presenting: Page Down / Page Up step (in every mode: modes/input.ts pauses the floor keys then); → / ← too in
//   Orbit (Walk and Ghost move with them); Esc outside the pointer lock ends it (modes/input.ts then leaves Esc alone).
//   Leaving full screen (the browser's Esc) ends it too. Each change is one `presentchange`.
import type { ViewerContext } from '../contracts';
import { ours, typing } from '../modes/input';
import { el } from '../ui/dom';
import type { ViewsPart } from './views';

export interface PresentPart {
  set(on: boolean): void;
  readonly on: boolean;
  /** The bar follows the views (the list or the view gone to changed). */
  refresh(): void;
}

export function createPresent(ctx: ViewerContext, views: () => ViewsPart | null): PresentPart {
  let on = false, full = false;
  const prev = el('button', { wt: 'present-prev', attrs: { type: 'button', 'aria-label': 'The view before' }, text: '◀' });
  const where = el('span', { wt: 'present-where' });
  const next = el('button', { wt: 'present-next', attrs: { type: 'button', 'aria-label': 'The next view' }, text: '▶' });
  const end = el('button', { wt: 'present-end', attrs: { type: 'button', 'aria-label': 'End the presentation' }, title: 'End (Esc)', text: '✕' });
  const bar = el('div', { wt: 'present-bar', attrs: { role: 'toolbar', 'aria-label': 'Presentation' } }, [prev, where, next, end]);
  ctx.ui.root.append(bar);

  function show(): void {
    const v = views(), list = v ? v.list() : [], i = v ? v.current() : -1;
    const many = list.length > 0;
    prev.style.display = next.style.display = many ? '' : 'none';
    prev.disabled = i <= 0;
    next.disabled = i >= list.length - 1;
    where.textContent = many ? (i >= 0 ? `${i + 1} / ${list.length}  ${list[i]!.name}` : `${list.length} views`) : 'Presenting · Esc to end';
  }
  function step(by: -1 | 1): void {
    const v = views();
    if (!v) return;
    const n = v.list().length, i = v.current();
    if (!n) return;
    const j = i < 0 ? 0 : Math.max(0, Math.min(n - 1, i + by));
    if (j !== i) v.goTo(j);
    show();
  }
  const doc = typeof document !== 'undefined' ? document : null;
  function set(want: boolean): void {
    want = !!want;
    if (want === on) return;
    on = want;
    ctx.ui.setFlag('present', on);
    if (on) {
      if (ctx.modes.state.camOpen) ctx.modes.openCam(false);
      const root = ctx.ui.root as HTMLElement & { requestFullscreen?: () => Promise<void> };
      if (doc && typeof root.requestFullscreen === 'function' && doc.fullscreenElement !== root) {
        try { root.requestFullscreen().catch(() => undefined); } catch { /* not allowed here: present in the window */ }
      }
      const v = views();
      if (v && v.list().length) v.goTo(v.current() >= 0 ? v.current() : 0);
    } else if (doc && full && doc.fullscreenElement === ctx.ui.root && typeof doc.exitFullscreen === 'function') {
      try { doc.exitFullscreen().catch(() => undefined); } catch { /* gone already */ }
    }
    if (!on) full = false;
    show();
    ctx.events.emit('presentchange', { on });
  }

  ctx.disposer.listen(prev, 'click', () => step(-1));
  ctx.disposer.listen(next, 'click', () => step(1));
  ctx.disposer.listen(end, 'click', () => set(false));
  ctx.disposer.listen(window, 'keydown', e => {
    const k = e as KeyboardEvent;
    if (!on || !ours(k, ctx.ui.root) || typing(k) || k.ctrlKey || k.metaKey || k.altKey) return;
    const orbit = ctx.modes.mode === 'orbit';
    if (k.code === 'PageDown' || (orbit && k.code === 'ArrowRight')) { k.preventDefault(); step(1); }
    else if (k.code === 'PageUp' || (orbit && k.code === 'ArrowLeft')) { k.preventDefault(); step(-1); }
    else if (k.code === 'Escape' && !(doc && doc.pointerLockElement === ctx.canvas)) set(false);
  });
  if (doc) {
    ctx.disposer.listen(doc, 'fullscreenchange', () => {
      if (doc.fullscreenElement === ctx.ui.root) { if (on) full = true; return; }
      if (on && full) set(false);                          // full screen left (the browser's Esc): the presentation ends
    });
  }
  ctx.disposer.add(() => {
    if (on && full && doc && doc.fullscreenElement === ctx.ui.root && typeof doc.exitFullscreen === 'function') {
      try { doc.exitFullscreen().catch(() => undefined); } catch { /* gone already */ }
    }
  });
  show();
  return { set, get on() { return on; }, refresh: show };
}
