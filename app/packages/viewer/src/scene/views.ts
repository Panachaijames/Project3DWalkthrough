// Saved views (step FV2, docs/fv/FV-DESIGN.md FV-5): the Camera tool's settings kept by name, in tour order. Owner: FV2
// (the main session).
//   The Views slot of the panel: a head ("Views" and Present), the names (a click goes there: ModesApi.goToView, a cut), and
//   for staff (editBoxes) Save view, rename (double-click a name: Enter or leaving keeps, Escape cancels; 1 - 60 characters),
//   ↑ ↓ and × (an inline "Delete?" with Delete / Keep). Clients get the names read only (and Present). The panel is hidden in
//   Walk and Ghost, so staff also find "Save view" in the Camera panel and in the Walk / Ghost top bar; what it did is said
//   in a toast there.
//   A Walk view whose spot is taken now (a box moved there): the nearest free spot within 1 m, else the saved spot and a word.
// The pure helpers (viewsOf, nextViewId, freeName) are Node-testable; the record's rules are the API's (fv_scene.py).
// Every text goes in with textContent (ui/dom.ts el()); view names are untrusted.
import type { SavedView, ViewerContext, ViewGo, ViewMode, ViewPose } from '../contracts';
import { clear, el } from '../ui/dom';

export const MAX_VIEWS = 50;
export const VIEW_NAME_MAX = 60;
const MODES: readonly ViewMode[] = ['orbit', 'walk', 'ghost'];
const ID = /^v[1-9][0-9]{0,8}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const inRange = (v: unknown, lo: number, hi: number): v is number => isNum(v) && v >= lo && v <= hi;
const pointOk = (p: unknown): p is [number, number, number] =>
  Array.isArray(p) && p.length === 3 && inRange(p[0], -1e7, 1e7) && inRange(p[1], -1e7, 1e7) && inRange(p[2], -1000, 1000);

/** A view's name as kept: trimmed, 1 - 60 characters, no control character; null when it cannot be kept. */
export function viewName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length >= 1 && t.length <= VIEW_NAME_MAX && !CONTROL.test(t) ? t : null;
}

/** One view read leniently (the API's rules, fv_scene.py), a plain copy; null when it fails one. */
export function viewOf(v: unknown, floors?: ReadonlySet<string>): SavedView | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const name = viewName(o.name);
  if (typeof o.id !== 'string' || !ID.test(o.id) || name === null) return null;
  if (!MODES.includes(o.mode as ViewMode) || typeof o.floor !== 'string' || typeof o.floors !== 'string') return null;
  if (floors && (!floors.has(o.floor) || (o.floors !== 'all' && !floors.has(o.floors)))) return null;
  if (!pointOk(o.at) || (o.target !== undefined && !pointOk(o.target))) return null;
  if (!isNum(o.yaw) || o.yaw < 0 || o.yaw >= 360 || !inRange(o.pitch, -90, 90) || !inRange(o.lens, 12, 85)) return null;
  if (o.eye !== undefined && !inRange(o.eye, 0.8, 2.2)) return null;
  if (o.straight !== undefined && o.straight !== true) return null;
  return {
    id: o.id, name, mode: o.mode as ViewMode, floor: o.floor, floors: o.floors,
    at: [o.at[0], o.at[1], o.at[2]], yaw: o.yaw, pitch: o.pitch,
    ...(o.target !== undefined ? { target: [...(o.target as [number, number, number])] as [number, number, number] } : {}),
    lens: o.lens, ...(o.eye !== undefined ? { eye: o.eye as number } : {}), ...(o.straight === true ? { straight: true as const } : {}),
  };
}

/** A view without its id and name: what ModesApi.goToView takes. */
export function poseOf(v: SavedView): ViewPose {
  return {
    mode: v.mode, floor: v.floor, floors: v.floors, at: [...v.at] as SavedView['at'], yaw: v.yaw, pitch: v.pitch,
    ...(v.target ? { target: [...v.target] as SavedView['at'] } : {}), lens: v.lens,
    ...(v.eye !== undefined ? { eye: v.eye } : {}), ...(v.straight ? { straight: true as const } : {}),
  };
}

/** Views read leniently: odd entries dropped, a repeated id keeps the first, at most 50. */
export function viewsOf(v: unknown, floors?: ReadonlySet<string>): SavedView[] {
  if (!Array.isArray(v)) return [];
  const out: SavedView[] = [], seen = new Set<string>();
  for (const e of v) {
    const view = viewOf(e, floors);
    if (!view || seen.has(view.id)) continue;
    seen.add(view.id);
    out.push(view);
    if (out.length === MAX_VIEWS) break;
  }
  return out;
}

/** The next id: v<one more than the highest>. */
export function nextViewId(list: readonly SavedView[]): string {
  let n = 0;
  for (const v of list) n = Math.max(n, Number(v.id.slice(1)) || 0);
  return `v${n + 1}`;
}

/** "View <k>", the first k from the list's length + 1 that no view is named. */
export function freeName(list: readonly SavedView[]): string {
  const names = new Set(list.map(v => v.name));
  for (let k = list.length + 1; ; k++) if (!names.has(`View ${k}`)) return `View ${k}`;
}

/** What the slot tells when a view was gone to (null: nothing to say). */
export function goNote(r: ViewGo | null, name: string): string | null {
  if (r === null) return `“${name}” cannot be shown now (the build replay plays, or its floor is gone).`;
  if (r === 'blocked') return `“${name}”: its spot is taken now; you stand where it was saved.`;
  if (r === 'moved') return `“${name}”: its spot is taken now; you stand next to it.`;
  return null;
}

export interface ViewsPart {
  list(): SavedView[];
  /** Replaces the views (no event). */
  set(v: SavedView[]): void;
  /** Goes to the i-th view (marks it current); null when refused. */
  goTo(i: number): ViewGo | null;
  /** The view last gone to, or -1. */
  current(): number;
  /** Called when the list or the current view changed (Present's bar follows). */
  onChange(fn: () => void): void;
}

export function createViews(ctx: ViewerContext, staff: boolean, edited: () => void, present: (on: boolean) => void): ViewsPart {
  const floors = new Set(ctx.floors.map(f => f.key));
  let views: SavedView[] = [];
  let currentId: string | null = null;
  const listeners: (() => void)[] = [];
  const changed = () => { for (const fn of listeners) fn(); };

  const list = el('ol', { wt: 'views-list' });
  const note = el('div', { wt: 'views-note', attrs: { role: 'status' } });
  const presentBtn = el('button', { wt: 'present', attrs: { type: 'button' }, title: 'Full screen; Page Down / Page Up step through the views; Esc ends', text: 'Present' });
  const title = el('span', { wt: 'views-title', text: 'Views' });
  const save = staff ? el('button', { wt: 'view-save', attrs: { type: 'button' }, text: 'Save view' }) : null;
  const block = el('div', { wt: 'views' }, [el('div', { wt: 'views-head' }, [title, presentBtn]), list, save, note]);
  ctx.panel.slot('views').append(block);

  // the Camera panel's and the Walk / Ghost bar's Save view (staff), and the toast
  const camSave = staff ? el('button', { wt: 'camera-save-view', attrs: { type: 'button' }, text: 'Save as a view' }) : null;
  const hudSave = staff ? el('button', { wt: 'hud-save-view', attrs: { type: 'button' }, text: 'Save view' }) : null;
  const cam = ctx.ui.root.querySelector('[data-wt=camera-panel]'), shot = cam?.querySelector('[data-wt=shot]');
  if (camSave && cam) { if (shot?.nextSibling) cam.insertBefore(camSave, shot.nextSibling); else cam.append(camSave); }
  const hud = ctx.ui.root.querySelector('[data-wt=hud]'), exit = hud?.querySelector('[data-wt=exit]');
  if (hudSave && hud) { if (exit) hud.insertBefore(hudSave, exit); else hud.append(hudSave); }
  const toast = el('div', { wt: 'view-toast', attrs: { role: 'status' } });
  ctx.ui.root.append(toast);
  let toastTimer: (() => void) | null = null;
  function say(text: string | null): void {
    note.textContent = text ?? '';
    toastTimer?.();
    toastTimer = null;
    if (!text || ctx.modes.mode === 'orbit') { toast.removeAttribute('data-on'); return; }
    toast.textContent = text;
    toast.setAttribute('data-on', '');
    const handle = setTimeout(() => toast.removeAttribute('data-on'), 2600);
    toastTimer = () => clearTimeout(handle);
  }
  ctx.disposer.add(() => toastTimer?.());

  // ---------------------------------------------------------------- the list
  let asking: string | null = null;                     // the id whose "Delete?" shows
  let renaming: { id: string; input: HTMLInputElement } | null = null;
  function draw(): void {
    clear(list);
    for (const [i, v] of views.entries()) {
      const go = el('button', { wt: 'view-go', attrs: { type: 'button' }, title: staff ? 'Click to go there · double-click to rename' : 'Click to go there', text: v.name });
      const row = el('li', { wt: 'view-row', attrs: { 'data-id': v.id } }, [go]);
      if (v.id === currentId) row.setAttribute('data-current', '');
      if (staff && asking === v.id) {
        clear(row);
        row.append(
          el('span', { wt: 'view-ask', text: `Delete “${v.name}”?` }),
          el('button', { wt: 'view-yes', attrs: { type: 'button' }, text: 'Delete' }),
          el('button', { wt: 'view-no', attrs: { type: 'button' }, text: 'Keep' }),
        );
      } else if (staff) {
        const up = el('button', { wt: 'view-up', attrs: { type: 'button', 'aria-label': `Move ${v.name} up` }, title: 'Earlier in the tour', text: '↑' });
        const down = el('button', { wt: 'view-down', attrs: { type: 'button', 'aria-label': `Move ${v.name} down` }, title: 'Later in the tour', text: '↓' });
        const del = el('button', { wt: 'view-delete', attrs: { type: 'button', 'aria-label': `Delete ${v.name}` }, title: 'Delete this view', text: '×' });
        up.disabled = i === 0;
        down.disabled = i === views.length - 1;
        row.append(up, down, del);
      }
      list.append(row);
    }
    const full = views.length >= MAX_VIEWS;
    for (const b of [save, camSave, hudSave]) {
      if (!b) continue;
      b.disabled = full;
      b.title = full ? `At most ${MAX_VIEWS} views: delete one first` : 'Keep what you see now as a view';
    }
    title.style.display = staff || views.length ? '' : 'none';
    changed();
  }
  const indexOf = (id: string | null | undefined) => (id ? views.findIndex(v => v.id === id) : -1);
  const idOfRow = (t: EventTarget | null) =>
    (t instanceof Element ? t.closest('[data-wt=view-row]')?.getAttribute('data-id') : null) ?? null;

  function goTo(i: number): ViewGo | null {
    const v = views[i];
    if (!v) return null;
    const r = ctx.modes.goToView ? ctx.modes.goToView(poseOf(v)) : null;
    if (r !== null) currentId = v.id;
    say(goNote(r, v.name));
    // the rows stay (a double-click's second click must find the row it started on): only the mark moves
    for (const row of list.children) {
      if (row.getAttribute('data-id') === currentId) row.setAttribute('data-current', ''); else row.removeAttribute('data-current');
    }
    changed();
    return r;
  }
  function saveView(): void {
    if (views.length >= MAX_VIEWS) { say(`At most ${MAX_VIEWS} views: delete one first.`); return; }
    const pose = ctx.modes.view ? ctx.modes.view() : null;
    if (!pose) { say('This view cannot be saved.'); return; }
    const v = viewOf({ id: nextViewId(views), name: freeName(views), ...pose }, floors);
    if (!v) { say('This view cannot be saved (the camera is too far out).'); return; }
    views = [...views, v];
    currentId = v.id;
    draw();
    edited();
    say(`Saved as “${v.name}”${staff ? ' (double-click its name in the list to rename it)' : ''}.`);
  }
  function move(id: string, step: -1 | 1): void {
    const i = indexOf(id), j = i + step;
    if (i < 0 || j < 0 || j >= views.length) return;
    const next = [...views];
    [next[i], next[j]] = [next[j]!, next[i]!];
    views = next;
    draw();
    edited();
  }
  function remove(id: string): void {
    const i = indexOf(id);
    asking = null;
    if (i < 0) { draw(); return; }
    views = views.filter(v => v.id !== id);
    if (currentId === id) currentId = null;
    draw();
    edited();
  }
  function startRename(id: string): void {
    const i = indexOf(id), row = list.children[i];
    if (i < 0 || !row || renaming) return;
    const input = el('input', { wt: 'view-rename', attrs: { type: 'text', maxlength: String(VIEW_NAME_MAX), 'aria-label': 'View name', spellcheck: 'false' } });
    input.value = views[i]!.name;
    renaming = { id, input };
    const go = row.querySelector('[data-wt=view-go]');
    if (go) go.replaceWith(input); else row.prepend(input);
    input.focus();
    input.select();
  }
  function finishRename(keep: boolean): void {
    const r = renaming;
    if (!r) return;
    renaming = null;
    const i = indexOf(r.id);
    if (keep && i >= 0) {
      const name = viewName(r.input.value);
      if (name === null) say(`A view's name is 1 - ${VIEW_NAME_MAX} characters.`);
      else if (name !== views[i]!.name) {
        views = views.map(v => (v.id === r.id ? { ...v, name } : v));
        draw();
        edited();
        return;
      }
    }
    draw();
  }

  ctx.disposer.listen(presentBtn, 'click', () => present(true));
  ctx.disposer.listen(list, 'click', e => {
    const id = idOfRow(e.target), t = e.target instanceof Element ? e.target : null;
    if (!id || !t) return;
    const wt = t.closest('[data-wt]')?.getAttribute('data-wt');
    if (wt === 'view-go') goTo(indexOf(id));
    else if (!staff) return;
    else if (wt === 'view-up') move(id, -1);
    else if (wt === 'view-down') move(id, 1);
    else if (wt === 'view-delete') { asking = id; draw(); }
    else if (wt === 'view-yes') remove(id);
    else if (wt === 'view-no') { asking = null; draw(); }
  });
  if (staff) {
    ctx.disposer.listen(list, 'dblclick', e => {
      const id = idOfRow(e.target);
      if (id && e.target instanceof Element && e.target.closest('[data-wt=view-go]')) { e.preventDefault(); startRename(id); }
    });
    ctx.disposer.listen(list, 'keydown', e => {
      const k = e as KeyboardEvent;
      if (!renaming || k.target !== renaming.input) return;
      if (k.key === 'Enter') { k.preventDefault(); finishRename(true); }
      else if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); finishRename(false); }
    });
    ctx.disposer.listen(list, 'focusout', e => { if (renaming && e.target === renaming.input) finishRename(true); });
    for (const b of [save, camSave, hudSave]) if (b) ctx.disposer.listen(b, 'click', () => saveView());
  }

  draw();
  return {
    list: () => views.map(v => ({ id: v.id, name: v.name, ...poseOf(v) })),
    set(next) {
      views = viewsOf(next, floors);
      if (indexOf(currentId) < 0) currentId = null;
      if (asking && indexOf(asking) < 0) asking = null;
      renaming = null;
      draw();
    },
    goTo,
    current: () => indexOf(currentId),
    onChange(fn) { listeners.push(fn); },
  };
}
