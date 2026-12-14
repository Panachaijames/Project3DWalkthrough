// @vitest-environment happy-dom
// Step FV2 (docs/fv/FV-DESIGN.md FV-4, FV-5): the scene module in happy-dom on the shared test context with the real modes:
// ModesApi.view / goToView (the drawing frame, Orbit, Walk, Ghost, a spot taken now, refusals), the pure helpers of the
// views, the Views slot for staff (save, rename, reorder, delete, go) and for clients (names only), the Save buttons of the
// Camera panel and the Walk bar, scenechange and setEdits, Present (the flag, the bar, the keys, the end), and the
// structure colours' legend and palette. Written by the main session, 14 Dec 2026.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import type { BuiltModel, SavedView, SceneEdits, ViewerProject, ViewPose } from '../../../src/contracts';
import { installModes, VIEW_FREE_WITHIN } from '../../../src/modes/index';
import { LOOK_RUNS } from '../../../src/model/looks';
import { installScene } from '../../../src/scene/index';
import { freeName, goNote, MAX_VIEWS, nextViewId, poseOf, viewName, viewOf, viewsOf } from '../../../src/scene/views';
import { makeTestContext, type TestContext } from '../../harness/context';
import { room } from '../modes/synthetic';

const mounted: TestContext[] = [];
interface MountOptions { staff?: boolean; model?: BuiltModel; project?: Partial<ViewerProject>; colourMesh?: boolean }
function mount(o: MountOptions = {}) {
  const ctx = makeTestContext({ model: o.model ?? room(), options: { editBoxes: o.staff ?? true } });
  mounted.push(ctx);
  if (o.project) (ctx as { project: ViewerProject }).project = { ...ctx.project, ...o.project };
  if (o.colourMesh) {                                     // one merged mesh of walls and glass, as core/build.ts leaves it
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(18), 3));
    const mesh = new Mesh(g, new MeshStandardMaterial({ color: '#e3ddd3' }));
    mesh.userData[LOOK_RUNS] = Int32Array.from([0, 0, 3, 1, 3, 3]);
    ctx.floors[0]!.group.add(mesh);
  }
  const modes = installModes(ctx);
  ctx.modes = modes;
  const events: { type: string; payload: unknown }[] = [];
  ctx.events.on('scenechange', p => events.push({ type: 'scenechange', payload: JSON.parse(JSON.stringify(p)) }));
  ctx.events.on('presentchange', p => events.push({ type: 'presentchange', payload: p }));
  const scene = installScene(ctx)!;
  ctx.scenery = scene;
  const q = <T extends Element = HTMLElement>(wt: string) => ctx.ui.root.querySelector(`[data-wt=${wt}]`) as T | null;
  const qa = (wt: string) => [...ctx.ui.root.querySelectorAll(`[data-wt=${wt}]`)] as HTMLElement[];
  const names = () => qa('view-go').map(b => b.textContent);
  return { ctx, modes, s: modes.state, scene, events, q, qa, names };
}
afterEach(() => { for (const ctx of mounted.splice(0)) ctx.disposer.dispose(); vi.restoreAllMocks(); });

const key = (code: string, target: EventTarget = document.body) => {
  const e = new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
};
const click = (e: Element | null) => { expect(e).not.toBeNull(); (e as HTMLElement).click(); };
const scenes = (events: { type: string; payload: unknown }[]) => events.filter(e => e.type === 'scenechange').map(e => (e.payload as { edits: SceneEdits }).edits);
const near = (a: readonly number[], b: readonly number[], eps = 2e-3) => a.every((v, i) => Math.abs(v - b[i]!) <= eps);
const view = (over: Partial<SavedView> = {}): SavedView => ({
  id: 'v1', name: 'Lobby', mode: 'orbit', floor: 'L1', floors: 'all', at: [10, -12, 8], yaw: 30, pitch: -20, target: [0, 0, 0], lens: 33, ...over,
});

describe('the pure helpers (scene/views.ts)', () => {
  it('a view read leniently: the API rules', () => {
    expect(viewOf(view())).toEqual(view());
    expect(viewOf(view({ name: '  Lobby  ' }))!.name).toBe('Lobby');
    const bad: Partial<Record<keyof SavedView, unknown>>[] = [
      { id: 'v0' }, { id: 'x1' }, { id: 'v01' }, { name: '' }, { name: ' ' }, { name: 'x'.repeat(61) }, { name: 'a\u0007b' },
      { mode: 'fly' }, { floor: 7 }, { floors: 3 }, { at: [1, 2] }, { at: [1, 2, Number.NaN] }, { at: [2e7, 0, 0] }, { at: [0, 0, 1001] },
      { target: [0, 0] }, { yaw: 360 }, { yaw: -0.5 }, { pitch: 91 }, { lens: 11 }, { lens: 86 }, { eye: 0.7 }, { eye: 2.3 }, { straight: false },
    ];
    for (const b of bad) expect(viewOf({ ...view(), ...b }), JSON.stringify(b)).toBeNull();
    expect(viewOf(view({ floor: 'L9' }), new Set(['L1', 'L2']))).toBeNull();
    expect(viewOf(view({ floors: 'L9' }), new Set(['L1', 'L2']))).toBeNull();
    expect(viewOf(view({ floors: 'L2' }), new Set(['L1', 'L2']))).not.toBeNull();
    expect([viewOf(null), viewOf([]), viewOf('v1')]).toEqual([null, null, null]);
  });
  it('the list: odd entries dropped, a repeated id keeps the first, at most 50; ids, free names, notes', () => {
    const many = Array.from({ length: 60 }, (_, i) => view({ id: `v${i + 1}`, name: `V${i + 1}` }));
    expect(viewsOf(many)).toHaveLength(MAX_VIEWS);
    expect(viewsOf([view(), view({ name: 'Other' }), { junk: 1 }, view({ id: 'v2' })]).map(v => [v.id, v.name])).toEqual([['v1', 'Lobby'], ['v2', 'Lobby']]);
    expect(viewsOf('x')).toEqual([]);
    expect(nextViewId([])).toBe('v1');
    expect(nextViewId([view({ id: 'v7' }), view({ id: 'v3' })])).toBe('v8');
    expect(freeName([])).toBe('View 1');
    expect(freeName([view({ name: 'View 2' })])).toBe('View 3');
    expect(freeName([view({ name: 'View 1' }), view({ name: 'Hall' })])).toBe('View 3');
    expect([viewName('  a '), viewName(''), viewName(5)]).toEqual(['a', null, null]);
    expect(poseOf(view())).toEqual({ mode: 'orbit', floor: 'L1', floors: 'all', at: [10, -12, 8], yaw: 30, pitch: -20, target: [0, 0, 0], lens: 33 });
    expect(goNote('ok', 'A')).toBeNull();
    expect(goNote('blocked', 'A')).toContain('you stand where it was saved');
    expect(goNote('moved', 'A')).toContain('next to it');
    expect(goNote(null, 'A')).toContain('cannot be shown now');
  });
});

describe('ModesApi.view and goToView (modes/index.ts)', () => {
  it('Orbit: the eye and the orbit point in the drawing frame (model + offset), z above the floor; a cut back to it', () => {
    const m = room();
    m.offset = [100, 200];
    const { ctx, modes, s } = mount({ model: m });
    ctx.camera.position.set(4, 9, -6);                       // three (x, y, z) = drawing (x + 100, -z + 200, y - level)
    ctx.controls.target.set(1, 0.5, -2);
    s.orbitLens = 35;
    const v = modes.view!();
    expect(v).toMatchObject({ mode: 'orbit', floor: 'L1', floors: 'all', at: [104, 206, 9], target: [101, 202, 0.5], lens: 35 });
    const dir = ctx.controls.target.clone().sub(ctx.camera.position).normalize();
    expect(v.yaw).toBeCloseTo(((Math.atan2(-dir.x, -dir.z) * 180 / Math.PI) + 360) % 360, 2);
    expect(v.pitch).toBeCloseTo(Math.asin(dir.y) * 180 / Math.PI, 2);
    expect(v.eye).toBeUndefined();
    ctx.camera.position.set(0, 30, 0); ctx.controls.target.set(0, 0, 0); s.orbitLens = 20;
    expect(modes.goToView!(v)).toBe('ok');
    expect(near(ctx.camera.position.toArray(), [4, 9, -6])).toBe(true);
    expect(near(ctx.controls.target.toArray(), [1, 0.5, -2])).toBe(true);
    expect(s.orbitLens).toBe(35);
  });

  it('Orbit with one floor shown: that floor and its level; going there shows that floor alone again', () => {
    const { ctx, modes } = mount();
    ctx.visibility.setFloorMode('L2');
    ctx.camera.position.set(0, 10, 5); ctx.controls.target.set(0, 3.5, 0);
    const v = modes.view!();
    expect(v).toMatchObject({ floor: 'L2', floors: 'L2', at: [0, -5, 6.5], target: [0, 0, 0] });
    ctx.visibility.setFloorMode('all');
    modes.goToView!(v);
    expect(ctx.visibility.floorMode).toBe('L2');
  });

  it('Ghost: exactly where it was, yaw, pitch, lens, straight verticals', () => {
    const { modes, s } = mount();
    modes.setMode('ghost');
    s.pos.set(-1, 5.2, 2); s.yaw = 1; s.pitch = -0.3; s.lens = 50;
    const v = modes.view!();
    expect(v).toMatchObject({ mode: 'ghost', at: [-1, -2, 1.7], lens: 50, floor: 'L2' });    // 5.2 m: on L2 (3.5 + 0.3)
    expect(v.yaw).toBeCloseTo(57.3, 1);
    modes.setMode('orbit');
    s.straight = true;
    expect(modes.goToView!(v)).toBe('ok');
    expect(s.mode).toBe('ghost');
    expect(near(s.pos.toArray(), [-1, 5.2, 2])).toBe(true);
    expect(s.yaw).toBeCloseTo(1, 3);
    expect(s.pitch).toBeCloseTo(-0.3, 3);
    expect(s.straight).toBe(false);
    expect(s.lens).toBe(50);
  });

  it('Walk on a free spot: there, at its eye height; a spot taken now: the nearest free one within 1 m, else the saved spot', () => {
    const { modes, s } = mount();
    modes.setMode('walk', { floor: modes.state.floor, point: { x: -2.5, z: 1 } });
    s.pos.set(-2.5, s.pos.y, 1); s.eye = 1.5; s.yaw = 2; s.pitch = 0.1;
    const free: ViewPose = { ...modes.view!(), at: [-2.5, -1, 1.5] };
    expect(free).toMatchObject({ mode: 'walk', floor: 'L1', eye: 1.5 });
    modes.setMode('orbit');
    s.eye = 1.6;
    expect(modes.goToView!(free)).toBe('ok');
    expect(s.mode).toBe('walk');
    expect(near([s.pos.x, s.pos.z], [-2.5, 1])).toBe(true);
    expect(s.eye).toBe(1.5);
    expect(s.yaw).toBeCloseTo(2, 3);
    // inside the 7 cm partition (x = 0, y -4 .. 1): moved to a free spot nearby
    const inWall: ViewPose = { ...free, at: [0, -2, 1.5] };
    expect(modes.goToView!(inWall)).toBe('moved');
    const d = Math.hypot(s.pos.x, s.pos.z - 2);
    expect(d).toBeGreaterThan(0.005);
    expect(d).toBeLessThanOrEqual(VIEW_FREE_WITHIN + 1e-9);
    // far out of the building: no free spot within 1 m, so the saved spot
    const out: ViewPose = { ...free, at: [40, 0, 1.5] };
    expect(modes.goToView!(out)).toBe('blocked');
    expect(near([s.pos.x, s.pos.z], [40, 0])).toBe(true);
  });

  it('refused: while the replay plays, an unknown floor, odd numbers', () => {
    const { modes } = mount();
    const v = modes.view!();
    expect(modes.goToView!({ ...v, floor: 'L9' })).toBeNull();
    expect(modes.goToView!({ ...v, yaw: Number.NaN })).toBeNull();
    expect(modes.goToView!({ ...v, at: [1, 2] as unknown as ViewPose['at'] })).toBeNull();
    expect(modes.goToView!({ ...v, mode: 'fly' as ViewPose['mode'] })).toBeNull();
    modes.lock(true);
    expect(modes.goToView!(v)).toBeNull();
    modes.lock(false);
    expect(modes.goToView!(v)).toBe('ok');
  });
});

describe('the Views slot, staff', () => {
  it('Save view: a row, one scenechange with every view; ids and names follow; the Camera panel and the Walk bar save too', () => {
    const { q, qa, names, events, scene, modes } = mount();
    expect(q('views-title')!.textContent).toBe('Views');
    expect(q('present')!.textContent).toBe('Present');
    click(q('view-save'));
    expect(names()).toEqual(['View 1']);
    expect(scenes(events)).toHaveLength(1);
    expect(scenes(events)[0]!.views).toEqual([{ id: 'v1', name: 'View 1', ...modes.view!() }]);
    expect(scene.edits().views).toEqual(scenes(events)[0]!.views);
    expect(q('view-row')!.hasAttribute('data-current')).toBe(true);
    click(q('camera-save-view'));
    expect(names()).toEqual(['View 1', 'View 2']);
    modes.setMode('walk');
    click(q('hud-save-view'));
    expect(names()).toEqual(['View 1', 'View 2', 'View 3']);
    expect(scenes(events).at(-1)!.views!.at(-1)).toMatchObject({ id: 'v3', mode: 'walk', eye: 1.6 });
    expect(q('view-toast')!.hasAttribute('data-on')).toBe(true);
    expect(q('view-toast')!.textContent).toContain('Saved as “View 3”');
    expect(qa('view-up')[0]!.hasAttribute('disabled')).toBe(true);
    expect(qa('view-down')[2]!.hasAttribute('disabled')).toBe(true);
  });

  it('↑ ↓ reorder, × asks then deletes (Keep keeps), each one scenechange', () => {
    const { q, qa, names, events, scene } = mount({ project: { views: [view(), view({ id: 'v2', name: 'Hall' }), view({ id: 'v5', name: 'Roof' })] } });
    expect(names()).toEqual(['Lobby', 'Hall', 'Roof']);
    expect(events).toHaveLength(0);                            // the project's views: no event
    click(qa('view-down')[0]!);
    expect(names()).toEqual(['Hall', 'Lobby', 'Roof']);
    click(qa('view-up')[2]!);
    expect(names()).toEqual(['Hall', 'Roof', 'Lobby']);
    expect(scenes(events).map(e => e.views!.map(v => v.id))).toEqual([['v2', 'v1', 'v5'], ['v2', 'v5', 'v1']]);
    click(qa('view-delete')[1]!);
    expect(q('view-ask')!.textContent).toBe('Delete “Roof”?');
    click(q('view-no'));
    expect(names()).toEqual(['Hall', 'Roof', 'Lobby']);
    click(qa('view-delete')[1]!);
    click(q('view-yes'));
    expect(names()).toEqual(['Hall', 'Lobby']);
    expect(scene.edits().views!.map(v => v.id)).toEqual(['v2', 'v1']);
    expect(scenes(events)).toHaveLength(3);
    click(q('view-save'));
    expect(scene.edits().views!.at(-1)!.id).toBe('v3');           // one more than the highest left
  });

  it('rename: double-click, Enter keeps (trimmed), Escape cancels, a bad name is said and not kept', () => {
    const { q, names, events, ctx } = mount({ project: { views: [view()] } });
    const rename = () => {
      q('view-go')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      return q<HTMLInputElement>('view-rename')!;
    };
    let input = rename();
    expect(input.value).toBe('Lobby');
    input.value = '  Main lobby ';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(names()).toEqual(['Main lobby']);
    expect(scenes(events).at(-1)!.views![0]!.name).toBe('Main lobby');
    input = rename();
    input.value = 'Nope';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(names()).toEqual(['Main lobby']);
    input = rename();
    input.value = '   ';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(names()).toEqual(['Main lobby']);
    expect(q('views-note')!.textContent).toContain('1 - 60 characters');
    expect(scenes(events)).toHaveLength(1);
    expect(ctx.ui.root.querySelector('[data-wt=view-rename]')).toBeNull();
  });

  it('a click goes there and marks it; a spot taken now is said', () => {
    const { q, qa, ctx, s } = mount({ project: { views: [view(), view({ id: 'v2', name: 'Inside the wall', mode: 'walk', at: [40, 0, 1.6], eye: 1.6, target: undefined })] } });
    click(qa('view-go')[0]!);
    expect(near(ctx.camera.position.toArray(), [10, 8, 12])).toBe(true);
    expect(qa('view-row')[0]!.hasAttribute('data-current')).toBe(true);
    click(qa('view-go')[1]!);
    expect(s.mode).toBe('walk');
    expect(qa('view-row')[1]!.hasAttribute('data-current')).toBe(true);
    expect(qa('view-row')[0]!.hasAttribute('data-current')).toBe(false);
    expect(q('views-note')!.textContent).toContain('its spot is taken now');
  });

  it('setEdits replaces (no event), drops odd views and views of floors this version lacks; finishes and light carried as given; 50 disables Save', () => {
    const { scene, names, events, q } = mount();
    const finishes = { on: true as const, rooms: [{ floor: 'L1', at: [1, 2] as [number, number], floorFinish: 'oak' }] };
    scene.setEdits({ views: [view(), view({ id: 'v2', floor: 'L9' }), { junk: true } as unknown as SavedView], finishes, light: { mode: 'night', north: 10, hour: 18 } });
    expect(names()).toEqual(['Lobby']);
    expect(events).toHaveLength(0);
    expect(scene.edits()).toEqual({ finishes, light: { mode: 'night', north: 10, hour: 18 }, views: [view()] });
    scene.setEdits({});
    expect(scene.edits()).toEqual({});
    scene.setEdits({ views: Array.from({ length: 50 }, (_, i) => view({ id: `v${i + 1}` })) });
    expect(q('view-save')!.hasAttribute('disabled')).toBe(true);
    expect(q('camera-save-view')!.hasAttribute('disabled')).toBe(true);
  });
});

describe('the Views slot, clients', () => {
  it('names only (no Save, no ↑ ↓ ×, no rename); without views no title, Present stays', () => {
    const { q, qa, names } = mount({ staff: false, project: { views: [view(), view({ id: 'v2', name: 'Hall' })] } });
    expect(names()).toEqual(['Lobby', 'Hall']);
    expect([q('view-save'), q('view-up'), q('view-delete'), q('camera-save-view'), q('hud-save-view')]).toEqual([null, null, null, null, null]);
    qa('view-go')[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(q('view-rename')).toBeNull();
    const none = mount({ staff: false });
    expect(none.q('views-title')!.style.display).toBe('none');
    expect(none.q('present')).not.toBeNull();
  });
});

describe('Present', () => {
  it('on: the flag, the bar at the first view, Page Down / Up and → / ← step, Esc ends; one presentchange each way', () => {
    const { ctx, q, events, scene } = mount({ project: { views: [view(), view({ id: 'v2', name: 'Hall', at: [0, -8, 5] }), view({ id: 'v3', name: 'Roof', at: [0, 0, 30] })] } });
    click(q('present'));
    expect(ctx.ui.root.hasAttribute('data-present')).toBe(true);
    expect(scene.presenting).toBe(true);
    expect(q('present-where')!.textContent).toBe('1 / 3  Lobby');
    expect(q('present-prev')!.hasAttribute('disabled')).toBe(true);
    key('PageDown');
    expect(q('present-where')!.textContent).toBe('2 / 3  Hall');
    expect(near(ctx.camera.position.toArray(), [0, 5, 8])).toBe(true);
    key('ArrowRight');
    expect(q('present-where')!.textContent).toBe('3 / 3  Roof');
    key('PageDown');                                             // the end: stays
    expect(q('present-where')!.textContent).toBe('3 / 3  Roof');
    key('ArrowLeft'); key('PageUp');
    expect(q('present-where')!.textContent).toBe('1 / 3  Lobby');
    click(q('present-next'));
    expect(q('present-where')!.textContent).toBe('2 / 3  Hall');
    key('Escape');
    expect(ctx.ui.root.hasAttribute('data-present')).toBe(false);
    expect(events.filter(e => e.type === 'presentchange').map(e => e.payload)).toEqual([{ on: true }, { on: false }]);
    expect(scenes(events)).toHaveLength(0);
  });

  it('in Walk: Page Up / Down step the views, not the floors; Esc ends the presentation and stays in Walk; ✕ ends it too', () => {
    const { modes, s, scene, q, ctx } = mount({ project: { views: [view({ mode: 'walk', at: [-2.5, -1, 1.6], eye: 1.6, target: undefined }), view({ id: 'v2', name: 'B', mode: 'walk', at: [-3, 2, 1.6], eye: 1.6, target: undefined })] } });
    scene.present(true);
    expect(s.mode).toBe('walk');
    const floor = s.floor.key;
    key('PageDown');
    expect(q('present-where')!.textContent).toBe('2 / 2  B');
    expect(s.floor.key).toBe(floor);
    key('Escape');
    expect(scene.presenting).toBe(false);
    expect(modes.mode).toBe('walk');
    scene.present(true);
    click(q('present-end'));
    expect(ctx.ui.root.hasAttribute('data-present')).toBe(false);
  });

  it('without views: the bar says how to end; the Camera panel closes; leaving full screen ends it', async () => {
    const { q, scene, modes, ctx } = mount();
    modes.openCam(true);
    const ask = vi.fn(() => Promise.resolve());
    (ctx.ui.root as unknown as { requestFullscreen: () => Promise<void> }).requestFullscreen = ask;
    scene.present(true);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(modes.state.camOpen).toBe(false);
    expect(q('present-where')!.textContent).toBe('Presenting · Esc to end');
    expect(q('present-prev')!.style.display).toBe('none');
    // the browser went full screen, then left it (its own Esc)
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => ctx.ui.root });
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(scene.presenting).toBe(true);
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(scene.presenting).toBe(false);
    Reflect.deleteProperty(document, 'fullscreenElement');
  });
});

describe('the structure colours (legend and palette)', () => {
  it('staff: a row per group the model has; a swatch opens the palette; a colour is one scenechange; magenta refused; back to the drawing', () => {
    const { q, qa, events, scene, ctx } = mount({ colourMesh: true });
    expect(qa('look-row').map(r => r.getAttribute('data-group'))).toEqual(['walls', 'glass', 'slabs']);
    expect(q('looks')!.style.display).toBe('');
    click(q('look-swatch'));
    expect(q('look-palette')!.style.display).toBe('block');
    expect(q('look-palette')!.textContent).toContain('Colour of the walls');
    click(ctx.ui.root.querySelector('[data-wt=look-colour][data-colour="#2f7fc1"]'));
    expect(q('look-palette')!.style.display).toBe('none');
    expect(scenes(events)).toEqual([{ looks: { walls: '#2f7fc1' } }]);
    expect(qa('look-row')[0]!.hasAttribute('data-edited')).toBe(true);
    expect(qa('look-swatch')[0]!.style.background).toContain('#2f7fc1'.slice(1)) ;
    const mesh = ctx.floors[0]!.group.children.find(o => o.userData[LOOK_RUNS]) as Mesh;
    expect((mesh.material as MeshStandardMaterial).vertexColors).toBe(true);
    click(qa('look-swatch')[1]!);
    const picker = q<HTMLInputElement>('look-picker')!;
    picker.value = '#ff2bd6';
    picker.dispatchEvent(new Event('change'));
    expect(q('look-note')!.textContent).toContain('Magenta');
    expect(scenes(events)).toHaveLength(1);
    click(qa('look-swatch')[0]!);
    click(q('look-reset'));
    expect(scenes(events).at(-1)).toEqual({});
    expect(scene.edits()).toEqual({});
    expect((mesh.material as MeshStandardMaterial).vertexColors).toBe(false);
  });

  it('clients: the block only while some look is set; setEdits colours without an event', () => {
    const { q, scene, events, ctx } = mount({ staff: false, colourMesh: true });
    expect(q('looks')!.style.display).toBe('none');
    expect(q('look-palette')).toBeNull();
    scene.setEdits({ looks: { glass: '#123456', walls: '#ABCDEF' } });
    expect(q('looks')!.style.display).toBe('');
    expect(scene.edits()).toEqual({ looks: { glass: '#123456' } });
    expect(events).toHaveLength(0);
    const mesh = ctx.floors[0]!.group.children.find(o => o.userData[LOOK_RUNS]) as Mesh;
    expect((mesh.material as MeshStandardMaterial).vertexColors).toBe(true);
  });

  it('the project\'s looks at start', () => {
    const { scene } = mount({ colourMesh: true, project: { looks: { walls: '#101010' } } });
    expect(scene.edits()).toEqual({ looks: { walls: '#101010' } });
  });
});
