// @vitest-environment happy-dom
// Delta check of the BER fixes (R2-6): the card of a selected desk after a change of what stands on it, made by Ctrl+Z
// or by a record from elsewhere. The helpers are select.test.ts's, copied.
import { Vector3 } from 'three';
import type { BuiltModel, FurnitureApi, ResolvedOptions } from '@viewer/src/contracts';
import { installFurniture } from '@viewer/src/furniture/index';
import { makeTestContext, type TestContext } from '@viewer/test/harness/context';
import { loadModel } from '@viewer/test/unit/furniture/util';

let live: TestContext[] = [];
function mount(model: BuiltModel, options: Partial<ResolvedOptions> = { editBoxes: true }) {
  const ctx = makeTestContext({ model, stamp: 'abcdef123456', options });
  const F = installFurniture(ctx)!;
  ctx.furniture = F;
  live.push(ctx);
  const rect = { left: 0, top: 0, right: 1400, bottom: 880, width: 1400, height: 880, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  vi.spyOn(ctx.canvas, 'getBoundingClientRect').mockReturnValue(rect);
  vi.spyOn(ctx.ui.root, 'getBoundingClientRect').mockReturnValue(rect);
  ctx.camera.position.set(0, 40, 8);
  ctx.camera.lookAt(0, 0, 0);
  ctx.scene.updateMatrixWorld(true);
  ctx.camera.updateMatrixWorld();
  return { ctx, F };
}
beforeEach(() => { localStorage.clear(); });
afterEach(() => { for (const c of live) c.disposer.dispose(); live = []; localStorage.clear(); vi.restoreAllMocks(); });

const mini = () => loadModel('mini');
const q = <T extends Element = HTMLElement>(ctx: TestContext, sel: string) => ctx.ui.root.querySelector<T & Element>(sel) as unknown as T;
const card = (ctx: TestContext) => q(ctx, '[data-wt=box-card]');
const text = (ctx: TestContext, wt: string) => card(ctx).querySelector(`[data-wt=${wt}]`)?.textContent ?? null;
const screen = (ctx: TestContext, x: number, y: number, z: number) => {
  const v = new Vector3(x, y, z).project(ctx.camera);
  return [(v.x + 1) / 2 * 1400, (1 - v.y) / 2 * 880] as const;
};
const top = (ctx: TestContext, F: FurnitureApi, id: string, along = 0) => {
  const p = F.pieces().find(x => x.id === id)!, r = p.rot * Math.PI / 180;
  return screen(ctx, p.x + along * Math.cos(r), ctx.floorByKey.get(p.floor)!.modelLevel + p.z1, -(p.y + along * Math.sin(r)));
};
function click(ctx: TestContext, at: readonly [number, number]): void {
  const [x, y] = at, c = ctx.canvas;
  c.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, button: 0, buttons: 1, pointerType: 'mouse', bubbles: true }));
  c.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, button: 0, pointerType: 'mouse', bubbles: true }));
  c.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, button: 0, detail: 1, bubbles: true }));
}
const key = (code: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init }));
const be = (F: FurnitureApi) => F as Required<FurnitureApi>;
const T2 = 'L2-table-001', EDGE = -0.55, PC = 'L2-computer-001';
const ON = '1 piece stands on it (Computer / monitor): it is deleted with it.';

describe('delta: the card of a selected desk follows what stands on it', () => {
  it('Ctrl+Z brings the computer back onto the selected desk: the card says it is deleted with it', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-cascade')).toBe(ON);
    be(F).setPlace([PC], { dx: 3, dy: 0 });                           // the computer moved off the desk (one step)
    click(ctx, top(ctx, F, T2, EDGE));
    expect(be(F).selected()).toEqual([T2]);
    console.log('after the move, desk card cascade:', text(ctx, 'box-cascade'));
    key('KeyZ', { ctrlKey: true });                                     // its move undone: it stands on the desk again
    expect(F.pieces().find(p => p.id === PC)!.on).toBe(T2);
    expect(be(F).selected()).toEqual([T2]);
    console.log('after Ctrl+Z, desk card cascade:', text(ctx, 'box-cascade'));
    expect(text(ctx, 'box-cascade')).toBe(ON);
  });

  it('a record from elsewhere moves the computer off the selected desk: the card no longer says it goes with it', () => {
    const { ctx, F } = mount(mini());
    click(ctx, top(ctx, F, T2, EDGE));
    expect(text(ctx, 'box-cascade')).toBe(ON);
    const pc = F.pieces().find(p => p.id === PC)!;
    const [ox, oy] = (loadModel('mini').offset ?? [0, 0]) as [number, number];
    be(F).setEdits({ pieceEdits: { [PC]: { place: { x: pc.x + ox + 3, y: pc.y + oy, rot: pc.rot, w: pc.w, d: pc.d } } } });
    expect(F.pieces().find(p => p.id === PC)!.on ?? null).toBeNull();
    console.log('after the plain set, desk card cascade:', text(ctx, 'box-cascade'));
    expect(text(ctx, 'box-cascade')).toBeNull();
  });
});
