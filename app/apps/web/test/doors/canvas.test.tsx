// O3 (docs/doors/DESIGN.md DR-3.3.2, DR-3.2.6, DRA-13): the plan canvas in happy-dom with a recording 2D context and
// Path2D: the item a click would take is outlined under the pointer (2 px, the selection blue at half strength) and the
// outline follows "wall lines first"; the tooltip names the same item and the next click selects it; a flag's ring with
// a line in reach outlines the line, its dot outlines nothing; Alt moves the outline to the line under a marker or an
// opening; the doors and windows added by hand that the last build does not show are drawn dashed in their colour and a
// click on one reports 'added:<index>'; the Layers step's hover (the pan tool) is the nearest item, as before.
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decodePlan, PlanCanvas, type PlanCanvasProps } from '@/plan';
import { HOVER, OPENING_COLOUR } from '@/plan/colours';
import { controllerOf, type PlanController } from '@/plan/controller';
import { NO_MARKS, withMarks } from '@/plan/marks';
import type { Flag, OverlayFloor } from '@/upload/contracts';
import { FakeCtx, FakePath, makePlan, type Item } from '../plan/kit';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A recording context that keeps, for every stroke, its style, alpha, width, dash and the path stroked. */
class StrokeCtx extends FakeCtx {
  strokes: { style: unknown; alpha: number; width: number; dash: unknown; path: FakePath | null }[] = [];
  private dashNow: unknown = [];
  override setLineDash = (...a: unknown[]) => { this.dashNow = a[0]; this.calls.push(['setLineDash', ...a]); };
  override stroke = (...a: unknown[]) => {
    this.strokes.push({ style: this.strokeStyle, alpha: this.globalAlpha, width: this.lineWidth, dash: this.dashNow, path: a[0] instanceof FakePath ? a[0] : null });
    this.calls.push(['stroke', ...a]);
  };
  override reset() { super.reset(); this.strokes = []; }
}

// a wall line and a door line 5 cm above it; a furniture line far off; an INSERT with a text
const items: Item[] = [
  { key: 'W', layer: 'WALL', type: 0, pts: [[0, 0], [20, 0]] },
  { key: 'D', layer: 'DOOR', type: 0, pts: [[0, 0.05], [20, 0.05]] },
  { key: 'F', layer: 'FURN', type: 0, pts: [[5, 6], [8, 6]] },
  { key: 'T', layer: 'NAME', type: 4, pts: [[12, 6]] },
];
const roles: Record<string, PlanCanvasProps extends { roleOf: (i: number) => infer R } ? R : never> = {
  WALL: 'wall', DOOR: 'door', FURN: 'furniture', NAME: 'room-name',
};
/** The floor: 3.5 m of the walls in view (about 220 px per metre on the 1000 px test canvas). */
const overlay: OverlayFloor = {
  key: 'L1', source: 'a'.repeat(40), toSheet: [0, 0], area: { kind: 'wholeFile' }, parts: [], furniture: [], rooms: [], setAside: [],
  slabs: [{ o: [[8.25, -0.5], [11.75, -0.5], [11.75, 0.5], [8.25, 0.5]], h: [] }],
  openings: [{ id: 'L1-001', kind: 'door', a: [9.6, 0], b: [10.4, 0], flagged: false, fixed: false }],
};

let restore: (() => void)[] = [];
let ctxs: StrokeCtx[] = [];
let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  ctxs = [];
  const proto = HTMLCanvasElement.prototype as unknown as { getContext: (t: string) => unknown };
  const getContext = proto.getContext;
  proto.getContext = function (t: string) { if (t !== '2d') return null; const c = new StrokeCtx(); ctxs.push(c); return c; };
  const g = globalThis as { Path2D?: unknown };
  const hadPath = 'Path2D' in g, oldPath = g.Path2D;
  g.Path2D = FakePath;
  const rect = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function () {
    const sized = this instanceof HTMLCanvasElement || (this as HTMLElement).dataset?.planCanvas === 'canvas';
    return { x: 0, y: 0, left: 0, top: 0, right: sized ? 1000 : 0, bottom: sized ? 800 : 0, width: sized ? 1000 : 0, height: sized ? 800 : 0, toJSON: () => ({}) } as DOMRect;
  };
  restore.push(() => {
    proto.getContext = getContext;
    if (hadPath) g.Path2D = oldPath; else delete g.Path2D;
    HTMLElement.prototype.getBoundingClientRect = rect;
  });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  host?.remove();
  root = null; host = null;
  for (const f of restore.splice(0)) f();
});

async function mount(extra: Partial<PlanCanvasProps> = {}) {
  const plan = decodePlan(makePlan(items));
  const log: unknown[][] = [];
  const props: PlanCanvasProps = {
    plan, roleOf: i => roles[plan.layers[i]!] ?? 'other', selected: new Set(), setAside: new Set(), tool: 'select', overlay,
    onSelect: (keys, mode) => log.push(['select', keys, mode]), onFlag: id => log.push(['flag', id]), onOpening: id => log.push(['opening', id]),
    onHover: info => log.push(['hover', info?.key ?? null]),
    ...extra,
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<StrictMode><PlanCanvas {...props} /></StrictMode>); });
  const canvas = host.querySelector('canvas')!;
  const ctl = controllerOf.get(canvas)!;
  const rerender = async (p: Partial<PlanCanvasProps>) => {
    Object.assign(props, p);
    await act(async () => { root!.render(<StrictMode><PlanCanvas {...props} /></StrictMode>); });
  };
  return { plan, props, log, canvas, ctl, rerender };
}

const at = (ctl: PlanController, x: number, y: number) => ctl.sheetToScreen(x, y)!;
function pointer(canvas: HTMLCanvasElement, type: string, [x, y]: [number, number], init: PointerEventInit = {}) {
  canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true, cancelable: true, ...init }));
}
const hoverAt = async (canvas: HTMLCanvasElement, p: [number, number], init: PointerEventInit = {}) => {
  pointer(canvas, 'pointermove', p, init);
  await act(async () => { await new Promise(r => setTimeout(r, 40)); });
};
const clickAt = (canvas: HTMLCanvasElement, p: [number, number], init: PointerEventInit = {}) => {
  pointer(canvas, 'pointerdown', p, init);
  pointer(canvas, 'pointerup', p, init);
};
const ctxOf = (ctl: PlanController) => ctxs.find(c => c === (ctl as unknown as { ctx: StrokeCtx }).ctx) ?? ctxs.at(-1)!;
/** The hover strokes of one frame: the HOVER colour at half strength, 2 px wide, with the path stroked. */
function hoverStrokes(ctl: PlanController) {
  const c = ctxOf(ctl);
  c.reset();
  ctl.drawNow();
  const k = ctl.view!.s * ctl.dpr;
  return c.strokes.filter(s => s.style === HOVER.colour && s.alpha === HOVER.alpha && Math.abs(s.width * k / ctl.dpr - HOVER.width) < 1e-9);
}
/** The points of a key's line in quanta, as the outline path holds them. */
const linePoints = (k: string) => {
  const it = items.find(i => i.key === k)!;
  return it.pts.flatMap(([x, y]) => [Math.round(x / 0.01), Math.round(y / 0.01)]);
};
const pathPoints = (p: FakePath | null) => (p ? p.cmds.flatMap(c => c.slice(1) as number[]) : []);

describe('the outline under the pointer (DR-3.3.2): what the next click takes', () => {
  it('a wall line is outlined, 2 px in the selection blue at half strength; the tooltip names it; the click takes it', async () => {
    const { canvas, ctl, log } = await mount();
    const [x, y] = at(ctl, 9, 0);
    await hoverAt(canvas, [x, y]);
    expect(ctl.outlinedKey).toBe('W');
    const strokes = hoverStrokes(ctl);
    expect(strokes.length).toBe(1);
    expect(pathPoints(strokes[0]!.path)).toEqual(linePoints('W'));
    const tip = host!.querySelector<HTMLElement>('[data-plan-tip]')!;
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toBe('WALL\nline · W');
    clickAt(canvas, [x, y]);
    expect(log.at(-1)).toEqual(['select', ['W'], 'replace']);
  });

  it('wall lines first: half way to the door line the wall is outlined; more than 1 px nearer the door line, the door line', async () => {
    const { canvas, ctl, log } = await mount();
    const [x, yW] = at(ctl, 9, 0);
    const yD = at(ctl, 9, 0.05)[1];
    const gap = yW - yD;
    expect(gap).toBeGreaterThan(6);
    await hoverAt(canvas, [x, yW - gap / 2]);
    expect(ctl.outlinedKey).toBe('W');
    expect(pathPoints(hoverStrokes(ctl)[0]!.path)).toEqual(linePoints('W'));
    clickAt(canvas, [x, yW - gap / 2]);
    expect(log.at(-1)).toEqual(['select', ['W'], 'replace']);
    const nearDoor = yW - gap / 2 - 1.2;
    await hoverAt(canvas, [x, nearDoor]);
    expect(ctl.outlinedKey).toBe('D');
    expect(pathPoints(hoverStrokes(ctl)[0]!.path)).toEqual(linePoints('D'));
    expect(host!.querySelector<HTMLElement>('[data-plan-tip]')!.textContent).toBe('DOOR\nline · D');
    clickAt(canvas, [x, nearDoor]);
    expect(log.at(-1)).toEqual(['select', ['D'], 'replace']);
  });

  it('a text is outlined as a small square at its point; nothing under the pointer outlines nothing', async () => {
    const { canvas, ctl } = await mount();
    await hoverAt(canvas, at(ctl, 12, 6));
    expect(ctl.outlinedKey).toBe('T');
    const sq = hoverStrokes(ctl);
    expect(sq.length).toBe(1);
    expect(sq[0]!.path).toBeNull();                                                 // a rect, not a path
    await hoverAt(canvas, at(ctl, 15, 3));
    expect(ctl.outlinedKey).toBe('');
    expect(hoverStrokes(ctl)).toEqual([]);
  });

  it('a flag\'s dot outlines nothing (a click takes the marker); its ring with a line in reach outlines the line', async () => {
    const { canvas, ctl, rerender } = await mount();
    const px = ctl.view!.s * 100;
    const flags: Flag[] = [{ id: 'A', kind: 'door-symbol', floor: 'L1', severity: 'check', title: 'A door symbol got no opening', detail: '', at: [9, -8 / px], bbox: null, ref: {} }];
    await rerender({ flags });
    const [fx, fy] = at(ctl, 9, -8 / px);
    await hoverAt(canvas, [fx, fy]);
    expect(ctl.outlinedKey).toBe('');
    expect(host!.querySelector<HTMLElement>('[data-plan-tip]')!.textContent).toBe('A door symbol got no opening');
    await hoverAt(canvas, [fx, fy - 6]);                                            // 6 px from the dot, 2 px from the wall line
    expect(ctl.outlinedKey).toBe('W');
    // Alt on the dot: never the marker; the wall line 8 px away is not in reach
    await hoverAt(canvas, [fx, fy], { altKey: true });
    expect(ctl.outlinedKey).toBe('');
  });

  it('Alt over an opening outlines the line under it, and the Alt click takes that line', async () => {
    const { canvas, ctl, log } = await mount();
    const p = at(ctl, 10, 0);
    await hoverAt(canvas, p);
    expect(ctl.outlinedKey).toBe('');                                               // the opening takes the click
    expect(host!.querySelector<HTMLElement>('[data-plan-tip]')!.textContent).toBe('L1-001 (door)');
    await hoverAt(canvas, p, { altKey: true });
    expect(ctl.outlinedKey).toBe('W');
    clickAt(canvas, p, { altKey: true });
    expect(log.at(-1)).toEqual(['select', ['W'], 'replace']);
    clickAt(canvas, p);
    expect(log.at(-1)).toEqual(['opening', 'L1-001']);
  });

  it('the pan tool (the Layers step) outlines nothing and hovers the nearest item as before', async () => {
    const { canvas, ctl, log } = await mount({ tool: 'pan', overlay: null });
    const [x, yW] = at(ctl, 9, 0);
    const yD = at(ctl, 9, 0.05)[1];
    await hoverAt(canvas, [x, yD + 1]);                                             // nearer the door line: the door line, as before
    expect(ctl.outlinedKey).toBe('');
    expect(log.filter(l => l[0] === 'hover').at(-1)).toEqual(['hover', 'D']);
    void yW;
  });
});

describe('the doors and windows added by hand (DR-3.2.6): dashed in their colour; a click opens their editor', () => {
  it('a mark is drawn dashed in the door colour; a click on it reports added:<index>; a built one is an opening as any', async () => {
    const marks = { ...NO_MARKS, added: [{ a: [8.6, 0.0] as [number, number], b: [9.4, 0.0] as [number, number], kind: 'door' as const, index: 2 }] };
    const { canvas, ctl, log } = await mount({ overlay: withMarks(overlay, marks) });
    const c = ctxOf(ctl);
    c.reset();
    ctl.drawNow();
    const dashed = c.strokes.filter(s => s.style === OPENING_COLOUR.door && Array.isArray(s.dash) && (s.dash as number[]).length === 2);
    expect(dashed.length).toBe(1);
    clickAt(canvas, at(ctl, 9, 0));
    expect(log.at(-1)).toEqual(['opening', 'added:2']);
    await hoverAt(canvas, at(ctl, 9, 0));
    expect(host!.querySelector<HTMLElement>('[data-plan-tip]')!.textContent).toBe('A door added by hand (not built yet)');
  });
});
