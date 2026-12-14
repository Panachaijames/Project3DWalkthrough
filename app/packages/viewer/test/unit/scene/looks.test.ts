// Step FV2 (docs/fv/FV-DESIGN.md FV-4): the wall looks. The kind -> group table and the lenient read (model/looks.ts), the
// look runs core/build.ts leaves on every merged mesh (on the bank, suite, house, hotel and stairs fixtures), and the
// colouring (scene/looks.ts applyLooks): nothing changes without a look; a look colours its group's vertices only, the
// others keep the drawing's colour; the slabs' plates; back to the built material when the looks go. Main session, 14 Dec.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Color, Mesh, MeshStandardMaterial, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import type { BuiltModel, BuiltScene, Presentation } from '../../../src/contracts';
import { buildScene } from '../../../src/core/build';
import { isLookColour, LOOK_GROUPS, LOOK_RUNS, lookGroupOf, lookRuns, looksOf } from '../../../src/model/looks';
import { parsePresentation, resolvePresentation } from '../../../src/model/presentation';
import { applyLooks, lookTargets } from '../../../src/scene/looks';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const json = (rel: string): any => JSON.parse(readFileSync(path.join(APP, rel), 'utf8'));
const model = (name: string): BuiltModel => json(`fixtures/models/${name}.model.json`);
const PRES: Record<string, string> = { 'bank-v2': 'bank-sampeng-v2', house: 'sukhumvit-house', hotel: 'hotel-lobby', 'rooms-reference': 'rooms-reference' };
function build(name: string): { m: BuiltModel; built: BuiltScene } {
  const m = model(name);
  const pres = PRES[name] ? json(`fixtures/presentation/${PRES[name]}.json`) as Presentation
    : { documentTitle: 't', heading: 'h', intro: [], accent: '#2f6f8f', legend: { layout: 'inline', items: [] }, camera: { kind: 'fixed', position: [1, 1, 1], target: [0, 0, 0] } } satisfies Presentation;
  return { m, built: buildScene(m, resolvePresentation(parsePresentation(pres), m)) };
}
const meshesOf = (built: BuiltScene) => built.floors.flatMap(f => f.group.children.filter((o): o is Mesh => (o as Mesh).isMesh));

describe('the groups (model/looks.ts)', () => {
  it('maps every kind of the seven groups, and single and ceiling to none', () => {
    expect(['wall', 'sill', 'parapet', 'low', 'builtin'].map(lookGroupOf)).toEqual(Array(5).fill('walls'));
    expect(['glass', 'pane'].map(lookGroupOf)).toEqual(['glass', 'glass']);
    expect(['column', 'post', 'mullion'].map(lookGroupOf)).toEqual(['columns', 'columns', 'columns']);
    expect(lookGroupOf('lintel')).toBe('lintels');
    expect(['slab', 'deck'].map(lookGroupOf)).toEqual(['slabs', 'slabs']);
    expect(['railing', 'balustrade'].map(lookGroupOf)).toEqual(['railings', 'railings']);
    expect(['step', 'tread', 'landing'].map(lookGroupOf)).toEqual(['stairs', 'stairs', 'stairs']);
    expect([lookGroupOf('single'), lookGroupOf('ceiling'), lookGroupOf('toString'), lookGroupOf('')]).toEqual([null, null, null, null]);
  });
  it('colours: #rrggbb in lower case, never the selection magenta; the lenient read keeps the seven groups in order', () => {
    expect(['#a1b2c3', '#A1B2C3', '#ff2bd6', 'red', '#abc', 7].map(isLookColour)).toEqual([true, false, false, false, false, false]);
    expect(looksOf({ stairs: '#000000', walls: '#ffffff', glass: '#FF0000', columns: '#ff2bd6', roof: '#111111' }))
      .toEqual({ walls: '#ffffff', stairs: '#000000' });
    expect(Object.keys(looksOf({ stairs: '#000000', walls: '#ffffff' }))).toEqual(['walls', 'stairs']);
    expect([looksOf(null), looksOf([]), looksOf('x')]).toEqual([{}, {}, {}]);
  });
  it('runs: consecutive parts of one group make one run', () => {
    expect([...lookRuns([0, 0, 2, -1, -1, 0], [3, 3, 6, 2, 2, 4])]).toEqual([0, 0, 6, 2, 6, 6, -1, 12, 4, 0, 16, 4]);
    expect([...lookRuns([], [])]).toEqual([]);
  });
});

describe('core/build.ts leaves the look runs on every merged mesh', () => {
  for (const name of ['bank-v2', 'house', 'hotel', 'rooms-reference', 'stairs-U']) {
    it(name, () => {
      const { m, built } = build(name);
      let merged = 0;
      for (const mesh of meshesOf(built)) {
        const runs = mesh.userData[LOOK_RUNS] as Int32Array | undefined;
        if (!runs) continue;
        merged++;
        let total = 0;
        for (let r = 0; r < runs.length; r += 3) total += runs[r + 2]!;
        expect(total, mesh.name).toBe(mesh.geometry.getAttribute('position').count);
      }
      // every mesh of parts (not the plates, skins, ceilings, stair lines) has them
      const kinds = new Set(m.parts.filter(p => p.kind !== 'slab' && p.kind !== 'ceiling').map(p => p.kind));
      expect(merged).toBeGreaterThanOrEqual(kinds.size ? 1 : 0);
      const { targets } = lookTargets(built);
      const groups = new Set(targets.flatMap(t => t.groups));
      for (const k of kinds) if (lookGroupOf(k)) expect(groups.has(lookGroupOf(k)!), k).toBe(true);
    });
  }
});

describe('scene/looks.ts applyLooks', () => {
  const colourAt = (mesh: Mesh, i: number) => {
    const a = mesh.geometry.getAttribute('color') as BufferAttribute;
    return [a.getX(i), a.getY(i), a.getZ(i)];
  };
  const rgb = (c: Color) => [c.r, c.g, c.b].map(v => Math.fround(v));

  it('no look: every mesh and material exactly as built', () => {
    const { built } = build('bank-v2');
    const before = meshesOf(built).map(m => [m.name, (m.material as MeshStandardMaterial).color.getHex(), (m.material as MeshStandardMaterial).vertexColors]);
    const { targets, plates } = lookTargets(built);
    applyLooks(targets, plates, {});
    expect(meshesOf(built).map(m => [m.name, (m.material as MeshStandardMaterial).color.getHex(), (m.material as MeshStandardMaterial).vertexColors])).toEqual(before);
    expect(meshesOf(built).some(m => m.geometry.getAttribute('color'))).toBe(false);
  });

  it('a walls look colours the walls group only; the other runs of a shared mesh keep the drawing colour; clearing puts the built material back', () => {
    const { built } = build('bank-v2');
    const { targets, plates } = lookTargets(built);
    const solid = targets.find(t => t.groups.includes('walls') && t.groups.length > 1) ?? targets.find(t => t.groups.includes('walls'))!;
    const base = solid.material.color.clone();
    const glass = targets.find(t => t.groups.length === 1 && t.groups[0] === 'glass');
    const glassBase = glass?.material.color.getHex();
    applyLooks(targets, plates, { walls: '#204060' });
    expect(solid.material.vertexColors).toBe(true);
    expect(solid.material.color.getHex()).toBe(0xffffff);
    const look = new Color('#204060');
    for (let r = 0; r < solid.runs.length; r += 3) {
      const g = LOOK_GROUPS[solid.runs[r]!];
      const want = g === 'walls' ? look : base;
      expect(colourAt(solid.mesh, solid.runs[r + 1]!)).toEqual(rgb(want));
      expect(colourAt(solid.mesh, solid.runs[r + 1]! + solid.runs[r + 2]! - 1)).toEqual(rgb(want));
    }
    if (glass) {                                                  // a mesh without the group: untouched
      expect(glass.material.vertexColors).toBe(false);
      expect(glass.material.color.getHex()).toBe(glassBase);
      expect(glass.mesh.geometry.getAttribute('color')).toBeUndefined();
    }
    applyLooks(targets, plates, { walls: '#406080' });            // a change rewrites the colours, the attribute stays
    expect(colourAt(solid.mesh, solid.runs[1]!)).toEqual(rgb(LOOK_GROUPS[solid.runs[0]!] === 'walls' ? new Color('#406080') : base));
    applyLooks(targets, plates, {});
    expect(solid.material.vertexColors).toBe(false);
    expect(solid.material.color.getHex()).toBe(base.getHex());
    expect(solid.mesh.geometry.getAttribute('color')).toBeUndefined();
  });

  it('the slabs: the plates take the look on their material, and back', () => {
    const { built } = build('bank-v2');
    const { targets, plates, baseHex } = lookTargets(built);
    expect(plates.length).toBe(built.toggleObjects.plates.length);
    expect(baseHex.slabs).toMatch(/^#[0-9a-f]{6}$/);
    const before = plates.map(p => p.material.color.getHex());
    applyLooks(targets, plates, { slabs: '#334455' });
    expect(new Set(plates.map(p => p.material.color.getHex()))).toEqual(new Set([new Color('#334455').getHex()]));
    applyLooks(targets, plates, {});
    expect(plates.map(p => p.material.color.getHex())).toEqual(before);
  });

  it('a mesh whose runs do not add up to its vertices is left alone', () => {
    const { built } = build('bank-v2');
    const mesh = meshesOf(built).find(m => m.userData[LOOK_RUNS])!;
    mesh.userData[LOOK_RUNS] = Int32Array.from([0, 0, 3]);
    const { targets } = lookTargets(built);
    expect(targets.some(t => t.mesh === mesh)).toBe(false);
  });
});
