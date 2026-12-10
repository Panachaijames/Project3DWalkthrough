// FV0b (scaffold step FV, 10 Dec 2026; docs/fv/FV-DESIGN.md FVA-1): the scene summary of today's viewer for each fixture version,
// built headless: the real `buildScene` (core/build.ts: the merge groups, the materials), the real `installFurniture` (the boxes)
// on the shared test context, and the two lights of core/context.ts read from its SOURCE (the real context needs a WebGL
// renderer, which Node and happy-dom do not have; the browser check of FV2 compares the live lights).
// `fixtures/fv/scene-before.json` holds what this makes for the two copies of `fixtures/fv/versions/`, recorded BEFORE any FV
// change to the viewer; `scene-before.test.ts` makes it again and compares. A change that moves it on purpose is named in its
// step's note and re-records it with `node tools/fv/scene-summary.mjs --write`; a change that moves it by accident is the bug.
// Owner: FV0 (new files; FV1 and FV2 read, never edit, except to re-record on purpose).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material, Mesh, Object3D, LineSegments, MeshStandardMaterial } from 'three';
import type { BuiltModel, ResolvedPresentation } from '../../../src/contracts';
import { buildScene } from '../../../src/core/build';
import { installFurniture } from '../../../src/furniture/index';
import { parseBuiltModel } from '../../../src/model/parse';
import { parsePresentation, resolvePresentation } from '../../../src/model/presentation';
import { makeTestContext } from '../../harness/context';

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
export const FV_DIR = path.join(APP, 'fixtures', 'fv');
export const SCENE_BEFORE = path.join(FV_DIR, 'scene-before.json');
export const FIXTURES = ['test-bank-v2', 'presidential-suite-layout-v1'] as const;

export interface Fixture { name: string; model: BuiltModel; presentation: ResolvedPresentation; modelSha1: string }

const readJson = (p: string): any => JSON.parse(readFileSync(p, 'utf8'));

export function loadFixture(name: string): Fixture {
  const dir = path.join(FV_DIR, 'versions', name);
  const model = parseBuiltModel(readJson(path.join(dir, 'model.json')));
  const version = readJson(path.join(dir, 'version.json'));
  const manifest = readJson(path.join(FV_DIR, 'versions', 'manifest.json'));
  return { name, model, presentation: resolvePresentation(parsePresentation(version.presentation), model), modelSha1: manifest.versions[name].files['model.json'].sha1 };
}

// ------------------------------------------------------------------------------------------------ objects
const mats = (m: Material | Material[]): Material[] => (Array.isArray(m) ? m : [m]);
const hex = (c: { getHexString(): string } | undefined): string | null => (c ? `#${c.getHexString()}` : null);
const SIDE = ['front', 'back', 'double'];

function materialOf(m: Material): Record<string, unknown> {
  const a = m as unknown as { color?: { getHexString(): string }; roughness?: number; metalness?: number };
  const out: Record<string, unknown> = { type: m.type, colour: hex(a.color), opacity: m.opacity, transparent: m.transparent, side: SIDE[m.side] ?? m.side };
  if (a.roughness !== undefined) out.roughness = a.roughness;
  if (a.metalness !== undefined) out.metalness = a.metalness;
  if (m.polygonOffset) out.polygonOffset = [m.polygonOffsetFactor, m.polygonOffsetUnits];
  return out;
}

/** One object as the summary knows it: its name, type, vertices and triangles, materials and a few flags. */
function describeObject(o: Object3D): Record<string, unknown> {
  const g = (o as Mesh).geometry;
  const out: Record<string, unknown> = { name: o.name, type: o.type };
  if (g) {
    const pos = g.getAttribute('position');
    out.vertices = pos ? pos.count : 0;
    out.triangles = g.index ? g.index.count / 3 : (pos ? pos.count / 3 : 0);
  }
  const m = (o as Mesh).material as Material | Material[] | undefined;
  if (m) out.materials = mats(m).map(materialOf);
  if (!o.visible) out.visible = false;
  if (o.renderOrder) out.renderOrder = o.renderOrder;
  if (o.children.length) out.children = o.children.length;
  return out;
}

/** The objects of a list grouped by identical description, in the order each first occurs, with a count. */
function grouped(list: Object3D[]): Record<string, unknown>[] {
  const order: string[] = [];
  const byKey = new Map<string, { entry: Record<string, unknown>; count: number }>();
  for (const o of list) {
    const entry = describeObject(o);
    const key = JSON.stringify(entry);
    const hit = byKey.get(key);
    if (hit) hit.count++;
    else { byKey.set(key, { entry, count: 1 }); order.push(key); }
  }
  return order.map(k => ({ ...byKey.get(k)!.entry, count: byKey.get(k)!.count }));
}

const names = (list: Object3D[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const o of list) out[o.name] = (out[o.name] ?? 0) + 1;
  return out;
};

/** The structure of a version as the real core builds it: merge groups (`<floor> <mesh>:<fit>`), floor plates, stairs, ceilings. */
function parts(model: BuiltModel, presentation: ResolvedPresentation): Record<string, unknown> {
  const built = buildScene(model, presentation);
  return {
    floors: built.floors.map(f => ({
      key: f.key, name: f.name, level: f.level, modelLevel: f.modelLevel, wallHeight: f.wallHeight, stack: f.stack,
      children: f.group.children.length,
      objects: grouped(f.group.children),
      colliders: names(f.colliders),
      walkables: names(f.walkables),
      surfaces: names(f.surfaces),
      late: names(f.late),
      rise: f.rise.map(r => ({ mesh: r.mesh.name, scales: r.scales })),
    })),
    toggles: { plates: built.toggleObjects.plates.length, glass: built.toggleObjects.glass.length, single: built.toggleObjects.single.length },
    plinths: built.plinths.length,
    groundPlane: built.groundPlane ? describeObject(built.groundPlane) : null,
    fitted: Object.fromEntries(Object.entries(built.fitted).map(([k, v]) => [k, v.length])),
  };
}

// ------------------------------------------------------------------------------------------------ furniture boxes
/** The furniture boxes the real `installFurniture` adds on the shared test context: per floor and kind the count and the colours. */
function boxes(model: BuiltModel): Record<string, unknown> {
  const ctx = makeTestContext({ model, stamp: 'fvscenebefore' });
  try {
    const F = installFurniture(ctx);
    if (!F) return { installed: false };
    const perFloor: Record<string, Record<string, { count: number; face: string | null; edge: string | null; visible: boolean }>> = {};
    for (const f of ctx.floors) {
      const kinds: Record<string, { count: number; face: string | null; edge: string | null; visible: boolean }> = {};
      f.group.traverse(o => {
        if (!o.name.startsWith('furn:')) return;
        const mesh = o as Mesh;
        const kind = o.name.split(':')[1] ?? '';
        const edge = o.children[0] as LineSegments | undefined;
        const entry = kinds[kind] ?? (kinds[kind] = { count: 0, face: hex((mesh.material as MeshStandardMaterial).color), edge: hex((edge?.material as { color?: { getHexString(): string } } | undefined)?.color), visible: o.visible });
        entry.count++;
      });
      perFloor[f.key] = Object.fromEntries(Object.keys(kinds).sort().map(k => [k, kinds[k]!]));
    }
    return {
      installed: true,
      kinds: Object.fromEntries(Object.entries(perFloor).map(([fl, k]) => [fl, k])),
      colliders: Object.fromEntries(ctx.floors.map(f => [f.key, f.colliders.filter(m => m.name.startsWith('furn:')).length])),
      late: Object.fromEntries(ctx.floors.map(f => [f.key, f.late.filter(o => o.name.startsWith('furn:')).length])),
    };
  } finally {
    ctx.disposer.dispose();
  }
}

// ------------------------------------------------------------------------------------------------ lights (from the source)
/** Today's two lights, the sun's place and the background, read from packages/viewer/src/core/context.ts: the real context
 *  needs a WebGL renderer. Throws with a plain sentence when a line is not there any more (FV2 moved it: update this reader). */
export function lightsFromSource(): Record<string, unknown> {
  const rel = 'packages/viewer/src/core/context.ts';
  const src = readFileSync(path.join(APP, rel), 'utf8');
  const need = (re: RegExp, what: string): RegExpMatchArray => {
    const m = src.match(re);
    if (!m) throw new Error(`scene-summary: ${rel} no longer has ${what} in the form this reader knows (${re}); if the lights moved on purpose, change lightsFromSource() and say so in the step's note`);
    return m;
  };
  const hemi = need(/new HemisphereLight\((0x[0-9a-fA-F]+), (0x[0-9a-fA-F]+), ([0-9.]+)\)/, 'the hemisphere light');
  const sun = need(/new DirectionalLight\((0x[0-9a-fA-F]+), ([0-9.]+)\)/, 'the sun');
  const at = need(/sun\.position\.set\((-?[0-9.]+), (-?[0-9.]+), (-?[0-9.]+)\)/, 'the sun\'s position');
  const bg = need(/export const BACKGROUND = (0x[0-9a-fA-F]+)/, 'BACKGROUND');
  return {
    from: `${rel} (read from the source: the real context needs a WebGL renderer)`,
    hemisphere: { sky: hemi[1], ground: hemi[2], intensity: Number(hemi[3]) },
    sun: { colour: sun[1], intensity: Number(sun[2]), position: [Number(at[1]), Number(at[2]), Number(at[3])] },
    background: bg[1],
  };
}

// ------------------------------------------------------------------------------------------------ the whole file
export function sceneBefore(): Record<string, unknown> {
  const versions: Record<string, unknown> = {};
  for (const name of FIXTURES) {
    const fx = loadFixture(name);
    versions[name] = {
      modelSha1: fx.modelSha1,
      floors: fx.model.floors.map(f => f.key),
      parts: parts(fx.model, fx.presentation),
      furnitureBoxes: boxes(fx.model),
    };
  }
  return {
    format: 'fv-scene-before/1',
    about: 'The scene of today\'s viewer for each fixture version of fixtures/fv/versions/, recorded on 10 Dec 2026 BEFORE any FV change to the viewer '
      + '(docs/fv/FV-DESIGN.md FVA-1): per floor the objects by name, type, vertices, triangles and material colours with their counts '
      + '(the merge groups `<floor> <mesh>:<fit>`, floor plates, stairs, ceilings, edges), colliders, walkables, late objects and rise items; '
      + 'the furniture boxes per floor and kind; the lights. Made by packages/viewer/test/unit/fv/scene-summary.ts, checked unedited by '
      + 'scene-before.test.ts, re-recorded only on purpose with `node tools/fv/scene-summary.mjs --write`.',
    lights: lightsFromSource(),
    versions,
  };
}
