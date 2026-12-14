// @vitest-environment happy-dom
// Step FV2 (docs/fv/FV-DESIGN.md FV-3.7; decisions docs/contract-issues/FV5.md part 2): the light fittings. The model's
// `lights` / `lightKinds` against the shared cases (fixtures/fv/lights-model.cases.json: parseBuiltModel and ajv), the
// lenient read of the record's lightKindEdits, the hanging heights, and on the shared test context the shapes per floor and
// kind, the ceiling and Build settings, the legend (staff edits, clients read), the replay, and the night lamps at the
// fittings. Written by the main session, 14 Dec 2026.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import { InstancedMesh, Matrix4, PointLight, Quaternion, Vector3, type Group, type Mesh } from 'three';
import type { BuiltModel, LightFitting, LightKind, ModelIssue, Part, ViewerProject } from '../../../src/contracts';
import { ModelError, parseBuiltModel } from '../../../src/model/parse';
import { installModes } from '../../../src/modes/index';
import { ceilingAt, FIT, FITTINGS_FORMAT, lightKindEditsOf, placeOf, shapeOf } from '../../../src/scene/fittings';
import { installScene } from '../../../src/scene/index';
import { NIGHT } from '../../../src/scene/light';
import { makeTestContext, type TestContext } from '../../harness/context';
import { rect, room } from '../modes/synthetic';

const ROOT = resolve(__dirname, '../../../../..');
const json = (rel: string): unknown => JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8'));

// ------------------------------------------------------------------------------------------------ the shared cases
interface Case { name: string; why: string; kind: 'schema' | 'rules'; remove?: string[]; set?: Record<string, unknown>; expect: string[] }
const cases = json('fixtures/fv/lights-model.cases.json') as { base: string; add: Record<string, unknown>; cases: Case[] };
const ajv = new Ajv2020({ strict: true, allErrors: true }).compile(json('docs/built-model.schema.json') as object);

const unescape = (s: string) => s.replace(/~1/g, '/').replace(/~0/g, '~');
function walk(doc: unknown, pointer: string): { parent: Record<string, unknown> | unknown[]; key: string } {
  const parts = pointer.split('/').slice(1).map(unescape);
  let at = doc as Record<string, unknown>;
  for (const p of parts.slice(0, -1)) at = at[p] as Record<string, unknown>;
  return { parent: at, key: parts[parts.length - 1]! };
}
function modelOf(c: Case): Record<string, unknown> {
  const m = { ...(json(cases.base) as Record<string, unknown>), ...JSON.parse(JSON.stringify(cases.add)) as Record<string, unknown> };
  for (const p of c.remove ?? []) {
    const { parent, key } = walk(m, p);
    if (Array.isArray(parent)) parent.splice(Number(key), 1); else delete parent[key];
  }
  for (const [p, v] of Object.entries(c.set ?? {})) {
    const { parent, key } = walk(m, p);
    (parent as Record<string, unknown>)[key] = v;
  }
  return m;
}
const issuesOf = (m: unknown): ModelIssue[] => {
  try { parseBuiltModel(m); return []; } catch (err) { if (err instanceof ModelError) return err.issues; throw err; }
};

describe('fixtures/fv/lights-model.cases.json', () => {
  it.each(cases.cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    const m = modelOf(c);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect([...new Set(issuesOf(m).map(i => i.path))].sort()).toEqual([...c.expect].sort());
    const ok = ajv(m);
    if (c.kind === 'schema') {
      expect(ok).toBe(false);
      expect([...new Set((ajv.errors ?? []).map(e => e.instancePath))].sort()).toEqual([...c.expect].sort());
    } else {
      expect(ok, JSON.stringify(ajv.errors)).toBe(true);                // the rules are the parsers', not the schema's
    }
    warn.mockRestore();
  });
});

// ------------------------------------------------------------------------------------------------ the pure parts
describe('the lenient read of lightKindEdits', () => {
  it('keeps the good members, drops the bad ones, an entry left empty, and (with keys) another key', () => {
    expect(lightKindEditsOf({
      downlight: { label: '  Recessed  ', colour: '#aabbcc', z: 120, model: 'm0123456789ab', extra: 1 },
      pendant: { label: '', colour: '#AABBCC', z: -1, model: 'x' },
      strip: { colour: '#ff2bd6', z: 5001 },
      spot: { label: 'x'.repeat(41) },
      wall: { label: 'a\u0007b', z: 5000 },
      light: 'no',
    })).toStrictEqual({
      downlight: { label: 'Recessed', colour: '#aabbcc', z: 120, model: 'm0123456789ab' },
      wall: { z: 5000 },
    });
    expect(lightKindEditsOf({ downlight: { z: 1 }, chandelier: { z: 2 } }, new Set(['downlight']))).toStrictEqual({ downlight: { z: 1 } });
    for (const raw of [null, undefined, [], 'x', 3]) expect(lightKindEditsOf(raw)).toStrictEqual({});
  });
  it('the shapes by kind; a kind the builder may add later is a disc', () => {
    expect(['downlight', 'ceiling-light', 'spot', 'light', 'pendant', 'chandelier', 'wall-light', 'floor-lamp', 'strip', 'later'].map(shapeOf))
      .toEqual(['disc', 'disc', 'disc', 'disc', 'ball', 'ball', 'ball', 'ball', 'bar', 'disc']);
  });
});

describe('the hanging height', () => {
  const sq = { w: 0.2, d: 0.2 };
  it('a ceiling fitting hangs below the ceiling part, else below the wall height, never above the wall height', () => {
    expect(placeOf(sq, 'disc', 'ceiling', 0, 2.68, 3)).toEqual({ y: 2.68 - FIT.disc / 2, sx: 0.2, sy: FIT.disc, sz: 0.2, cord: null });
    expect(placeOf(sq, 'disc', 'ceiling', 0, null, 3).y).toBeCloseTo(3 - FIT.disc / 2, 12);
    expect(placeOf(sq, 'disc', 'ceiling', 0, 3.2, 2.4).y).toBeCloseTo(2.4 - FIT.disc / 2, 12);
    const p = placeOf({ w: 0.4, d: 0.5 }, 'ball', 'ceiling', 600, 2.7, 3);
    expect([p.sx, p.sy, p.sz]).toEqual([0.4, 0.4, 0.4]);
    expect(p.y).toBeCloseTo(2.7 - 0.6 - 0.2, 12);
    expect(p.cord!.length).toBeCloseTo(0.6, 12);
    expect(p.cord!.y).toBeCloseTo(2.7 - 0.3, 12);
  });
  it('a wall fitting stands z above the floor; sizes are kept within limits', () => {
    expect(placeOf(sq, 'ball', 'wall', 1800, 2.7, 3)).toEqual({ y: 1.8, sx: 0.2, sy: 0.2, sz: 0.2, cord: null });
    expect(placeOf({ w: 0.01, d: 12 }, 'bar', 'ceiling', 0, null, 3)).toMatchObject({ sx: FIT.minSize, sy: FIT.bar, sz: FIT.maxBar });
    expect(placeOf({ w: 5, d: 5 }, 'ball', 'ceiling', 0, null, 3).sx).toBe(FIT.maxBall);
  });
  it('ceilingAt: the lowest ceiling part containing the point, holes left out', () => {
    const parts = [
      { floor: 'L1', kind: 'ceiling', z0: 2.68, z1: 2.7, follow: false, o: rect(0, 0, 4, 4), h: [rect(1, 1, 2, 2)] },
      { floor: 'L1', kind: 'ceiling', z0: 2.4, z1: 2.42, follow: false, o: rect(3, 0, 6, 4), h: [] },
    ] as Part[];
    expect([ceilingAt(parts, 0.5, 0.5), ceilingAt(parts, 1.5, 1.5), ceilingAt(parts, 3.5, 1), ceilingAt(parts, 9, 9)]).toEqual([2.68, null, 2.4, null]);
  });
});

// ------------------------------------------------------------------------------------------------ in the viewer
const KINDS: LightKind[] = [
  { key: 'downlight', label: 'Downlights', colour: '#fff1c8', mount: 'ceiling', z: 0, count: 2 },
  { key: 'pendant', label: 'Pendants', colour: '#ffd98a', mount: 'ceiling', z: 600, count: 1 },
  { key: 'wall-light', label: 'Wall lights', colour: '#ffc58a', mount: 'wall', z: 1800, count: 1 },
];
const fit = (id: string, floor: string, kind: string, x: number, y: number, w = 0.15, rot = 0): LightFitting =>
  ({ id, floor, kind, x, y, w, d: w, rot, block: '', layer: 'E-LITE', handle: id, n: 1 });
/** The synthetic room (L1 at 0, L2 at 3.5, walls 3 m) with a 2.68 m ceiling over the east half of L1 and four fittings. */
function lit(): BuiltModel {
  const m = room();
  m.parts.push({ floor: 'L1', kind: 'ceiling', z0: 2.68, z1: 2.7, follow: false, o: rect(0, -4, 5, 4), h: [] });
  m.lights = [
    fit('L1-downlight-001', 'L1', 'downlight', 2.5, 2),
    fit('L1-downlight-002', 'L1', 'downlight', -2.5, 0),
    fit('L1-pendant-001', 'L1', 'pendant', 2.5, -2, 0.4, 30),
    fit('L2-wall-light-001', 'L2', 'wall-light', -4.9, 0, 0.2),
  ];
  m.lightKinds = KINDS.map(k => ({ ...k }));
  return m;
}

const mounted: TestContext[] = [];
function mount(o: { staff?: boolean; model?: BuiltModel; project?: Partial<ViewerProject> } = {}) {
  const ctx = makeTestContext({ model: o.model ?? lit(), options: { editBoxes: o.staff ?? true } });
  mounted.push(ctx);
  (ctx as { project: ViewerProject }).project = { ...ctx.project, ...o.project };
  ctx.modes = installModes(ctx);
  const changes: { edits: Record<string, unknown> }[] = [];
  ctx.events.on('scenechange', p => changes.push(JSON.parse(JSON.stringify(p))));
  const scene = installScene(ctx);
  ctx.scenery = scene;
  const group = (floor: string) => ctx.floorByKey.get(floor)!.group.children.find(c => c.name === `${floor} light fittings`) as Group | undefined;
  const mesh = (floor: string, kind: string, cords = false) =>
    group(floor)?.children.find(c => c.name === `light ${kind}${cords ? ' cords' : ''}`) as InstancedMesh | undefined;
  /** Instance i's centre (three's frame, in its floor group) and scale. */
  const at = (m: InstancedMesh, i: number) => {
    const t = new Matrix4(), p = new Vector3(), q = new Quaternion(), s = new Vector3();
    m.getMatrixAt(i, t);
    t.decompose(p, q, s);
    const r = (v: Vector3) => v.toArray().map(n => +n.toFixed(4));
    return { p: r(p), s: r(s), q };
  };
  const legend = () => ctx.panel.slot('lights').querySelector('[data-wt=lights]') as HTMLElement | null;
  const row = (kind: string) => legend()!.querySelector(`[data-kind="${kind}"]`) as HTMLElement;
  const input = (kind: string, wt: string) => row(kind).querySelector(`[data-wt=${wt}]`) as HTMLInputElement;
  const change = (i: HTMLInputElement, v: string | boolean) => {
    if (typeof v === 'boolean') i.checked = v; else i.value = v;
    i.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { ctx, scene, changes, group, mesh, at, legend, row, input, change };
}
afterEach(() => { for (const ctx of mounted.splice(0)) ctx.disposer.dispose(); vi.restoreAllMocks(); });

describe('the fittings drawn', () => {
  it('one instanced shape per floor and kind, at the plan place (x, -y), hanging below the ceiling part or the wall height', () => {
    const { mesh, at, group } = mount();
    expect(group('L1')!.children.map(c => c.name).sort()).toEqual(['light downlight', 'light downlight cords', 'light pendant', 'light pendant cords']);
    expect(group('L2')!.children.map(c => c.name)).toEqual(['light wall-light']);
    const down = mesh('L1', 'downlight')!;
    expect(down.count).toBe(2);
    expect(at(down, 0)).toMatchObject({ p: [2.5, +(2.68 - FIT.disc / 2).toFixed(4), -2], s: [0.15, FIT.disc, 0.15] });   // under the ceiling part
    expect(at(down, 1).p).toEqual([-2.5, +(3 - FIT.disc / 2).toFixed(4), 0]);                                            // no ceiling: the wall height
    const pend = at(mesh('L1', 'pendant')!, 0);
    expect(pend.p).toEqual([2.5, +(2.68 - 0.6 - 0.2).toFixed(4), 2]);
    expect(new Vector3(1, 0, 0).applyQuaternion(pend.q).toArray().map(n => +n.toFixed(4))).toEqual([+Math.cos(Math.PI / 6).toFixed(4), 0, -0.5]);
    expect(at(mesh('L1', 'pendant', true)!, 0)).toMatchObject({ p: [2.5, +(2.68 - 0.3).toFixed(4), 2], s: [FIT.cord, 0.6, FIT.cord] });
    const cord = new Matrix4();
    mesh('L1', 'downlight', true)!.getMatrixAt(0, cord);
    expect(cord.elements.slice(0, 15).every(n => n === 0)).toBe(true);                                                               // no drop: no cord (scaled to nothing)
    expect(at(mesh('L2', 'wall-light')!, 0).p).toEqual([-4.9, 3.5 + 1.8, 0]);                                           // the floor's level + 1.8 m
  });
  it('never colliders, walkables, late or pickable; never shadow casters; unlit in the kind colour', () => {
    const { ctx, mesh, scene } = mount();
    const m = mesh('L1', 'downlight')!;
    const f = ctx.floorByKey.get('L1')!;
    expect([f.colliders.includes(m as unknown as Mesh), f.walkables.includes(m as unknown as Mesh), f.late.includes(m)]).toEqual([false, false, false]);
    const hits: Parameters<typeof m.raycast>[1] = [];
    m.raycast({} as never, hits);
    expect(hits).toEqual([]);
    expect((m.material as { type: string }).type).toBe('MeshBasicMaterial');
    expect(`#${(m.material as unknown as { color: { getHexString(): string } }).color.getHexString()}`).toBe('#fff1c8');
    scene.setEdits({ light: { mode: 'day', north: 0, hour: 12, shadows: true } });
    expect([m.castShadow, m.receiveShadow]).toEqual([false, false]);
  });
  it('follows Build settings: a lower wall height lowers what hangs from it (not what hangs from the ceiling part)', () => {
    const { ctx, mesh, at } = mount();
    ctx.heights.apply({ L1: { level: 0, height: 2.4 } });
    expect(at(mesh('L1', 'downlight')!, 1).p[1]).toBeCloseTo(2.4 - FIT.disc / 2, 4);
    expect(at(mesh('L1', 'downlight')!, 0).p[1]).toBeCloseTo(2.4 - FIT.disc / 2, 4);                // cut at the wall height
    ctx.heights.apply({ L1: { level: 0, height: 4 } });
    expect(at(mesh('L1', 'downlight')!, 0).p[1]).toBeCloseTo(2.68 - FIT.disc / 2, 4);
    expect(at(mesh('L1', 'downlight')!, 1).p[1]).toBeCloseTo(4 - FIT.disc / 2, 4);
  });
  it('hidden while the build replay is in its settings or plays', () => {
    const { ctx, group } = mount();
    (ctx as { replay: unknown }).replay = { phase: 'play' };
    ctx.bus.emit('replayPhase', { phase: 'play' });
    expect([group('L1')!.visible, group('L2')!.visible]).toEqual([false, false]);
    (ctx as { replay: unknown }).replay = { phase: 'done' };
    ctx.bus.emit('replayPhase', { phase: 'done' });
    expect([group('L1')!.visible, group('L2')!.visible]).toEqual([true, true]);
  });
  it('a model without fittings: no group, no legend, the edits dropped', () => {
    const { group, legend, scene } = mount({ model: room(), project: { lightKindEdits: { downlight: { z: 100 } } } });
    expect([group('L1'), legend()]).toEqual([undefined, null]);
    expect(scene.edits()).toStrictEqual({});
  });
});

describe('the legend', () => {
  it('one row per kind with its count; the offline marker word; clients read only', () => {
    const { legend, row } = mount({ staff: false });
    expect(legend()!.getAttribute('data-fittings')).toBe(FITTINGS_FORMAT);
    expect([...legend()!.querySelectorAll('[data-wt=light-row]')].map(r => r.getAttribute('data-kind'))).toEqual(['downlight', 'pendant', 'wall-light']);
    expect(row('pendant').querySelector('[data-wt=light-label]')!.textContent).toBe('Pendants');
    expect(row('pendant').querySelector('[data-wt=light-count]')!.textContent).toBe('1');
    expect(row('pendant').querySelector('[data-wt=light-z]')!.textContent).toBe('600');
    expect(legend()!.querySelectorAll('input:not([type=checkbox])').length).toBe(0);
    expect(legend()!.querySelector('[data-wt=lights-reset]')).toBeNull();
  });
  it('staff: a colour, a name and a height are each one scenechange; the model\'s value drops the member; "As drawn" drops all', () => {
    const { input, change, changes, mesh, at, legend, scene, row } = mount();
    change(input('downlight', 'light-colour'), '#AABBCC');
    expect(changes.at(-1)).toEqual({ edits: { lightKindEdits: { downlight: { colour: '#aabbcc' } } } });
    expect(`#${(mesh('L1', 'downlight')!.material as unknown as { color: { getHexString(): string } }).color.getHexString()}`).toBe('#aabbcc');
    change(input('downlight', 'light-label'), '  Recessed  ');
    change(input('pendant', 'light-z'), '900');
    expect(changes.at(-1)).toEqual({ edits: { lightKindEdits: { downlight: { colour: '#aabbcc', label: 'Recessed' }, pendant: { z: 900 } } } });
    expect(at(mesh('L1', 'pendant')!, 0).p[1]).toBeCloseTo(2.68 - 0.9 - 0.2, 4);
    expect(row('downlight').hasAttribute('data-edited')).toBe(true);
    change(input('pendant', 'light-z'), '600');                                   // the model's: dropped, and the entry with it
    expect(changes.at(-1)!.edits.lightKindEdits).toEqual({ downlight: { colour: '#aabbcc', label: 'Recessed' } });
    const n = changes.length;
    change(input('pendant', 'light-z'), '5001');
    change(input('pendant', 'light-z'), 'abc');
    expect(input('pendant', 'light-z').hasAttribute('data-bad')).toBe(true);
    change(input('downlight', 'light-label'), '   ');
    change(input('downlight', 'light-colour'), '#ff2bd6');
    expect(changes.length).toBe(n);                                               // refused: no event
    expect(legend()!.querySelector('[data-wt=lights-note]')!.textContent).toMatch(/Magenta/);
    (legend()!.querySelector('[data-wt=lights-reset]') as HTMLButtonElement).click();
    expect(changes.at(-1)).toEqual({ edits: {} });
    expect(scene.edits()).toStrictEqual({});
  });
  it('setEdits reads the record leniently, with no event; edits() gives it back in the contract\'s place', () => {
    const { scene, changes, input, mesh, at } = mount();
    scene.setEdits({ light: { mode: 'night', north: 0, hour: 12 }, lightKindEdits: { pendant: { z: 0, label: 'Big' }, chandelier: { z: 9 }, downlight: { colour: 'red' } } as never, views: [] });
    expect(changes).toEqual([]);
    expect(Object.keys(scene.edits())).toEqual(['light', 'lightKindEdits']);
    expect(scene.edits().lightKindEdits).toStrictEqual({ pendant: { label: 'Big', z: 0 } });
    expect(input('pendant', 'light-label').value).toBe('Big');
    expect(at(mesh('L1', 'pendant')!, 0).p[1]).toBeCloseTo(2.68 - 0.2, 4);
    const fresh = mount({ project: { lightKindEdits: { downlight: { z: 50 } } } });
    expect(fresh.scene.edits()).toStrictEqual({ lightKindEdits: { downlight: { z: 50 } } });
  });
  it('the show ticks hide a kind (view state: no event); the master tick hides them all', () => {
    const { input, change, changes, mesh, legend } = mount();
    change(input('downlight', 'light-show'), false);
    expect([mesh('L1', 'downlight')!.visible, mesh('L1', 'downlight', true)!.visible, mesh('L1', 'pendant')!.visible]).toEqual([false, false, true]);
    const master = legend()!.querySelector('[data-wt=lights-all]') as HTMLInputElement;
    expect([master.checked, master.indeterminate]).toEqual([false, true]);
    change(master, false);
    expect([mesh('L1', 'pendant')!.visible, mesh('L2', 'wall-light')!.visible]).toEqual([false, false]);
    change(master, true);
    expect([mesh('L1', 'downlight')!.visible, mesh('L1', 'pendant')!.visible, master.checked]).toEqual([true, true, true]);
    expect(changes).toEqual([]);
  });
});

describe('the night lamps at the fittings', () => {
  const lamps = (ctx: TestContext) => ctx.scene.children.filter(o => (o as PointLight).isPointLight) as PointLight[];
  const lit3 = (ctx: TestContext) => lamps(ctx).filter(l => l.intensity > 0).map(l => l.position.toArray().map(n => +n.toFixed(3)));
  it('the 4 lamps go to the fittings nearest the orbit target, under them; a hidden kind gives none; a height moves them', () => {
    const { ctx, scene, input, change } = mount();
    ctx.controls.target.set(2.5, 0, -2);                                           // at the downlight under the ceiling part
    scene.setEdits({ light: { mode: 'night', north: 0, hour: 12 } });
    expect(lamps(ctx).length).toBe(NIGHT.lamps);
    const under = +(2.68 - FIT.disc - FIT.lampBelow).toFixed(3);
    expect(lit3(ctx)[0]).toEqual([2.5, under, -2]);
    expect(lit3(ctx).length).toBe(4);
    change(input('downlight', 'light-show'), false);
    expect(lit3(ctx).some(p => p[0] === 2.5 && p[2] === -2)).toBe(false);
    expect(lit3(ctx).length).toBe(2);                                              // the pendant and the wall light
    change(input('downlight', 'light-show'), true);
    change(input('downlight', 'light-z'), '500');
    expect(lit3(ctx)[0]).toEqual([2.5, +(2.68 - 0.5 - FIT.disc - FIT.lampBelow).toFixed(3), -2]);
  });
});
