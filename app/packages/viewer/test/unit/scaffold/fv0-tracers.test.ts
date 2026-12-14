// @vitest-environment happy-dom
// The scaffold FV0's tracers (docs/fv/FV-DESIGN.md FV-8 "Tracers"; docs/contract-issues/FV0.md): the two module stubs answer
// null; the offline entry passes the new payload and record members only when the file carries them (a file without them makes
// the project it always made, key for key); the test hook exposes both modules; guardFurniture answers the budget.
import { describe, expect, it } from 'vitest';
import type { BuiltModel, FurnitureApi, ModelsApi, OfflinePayload, Presentation, SceneApi, Viewer } from '../../../src/contracts';
import { installModels } from '../../../src/models/index';
import { projectOf } from '../../../src/offline/entry';
import { installScene } from '../../../src/scene/index';
import { installTestHook } from '../../../src/testhook/hook';
import { guardFurniture } from '../../../src/viewer';
import { json, kitContext } from '../core/kit';
import { makeTestContext } from '../../harness/context';
import { fixtureModel } from '../modes/synthetic';

const PRESENTATION: Presentation = {
  documentTitle: 't', heading: 'h', intro: [], accent: '#2f6f8f', legend: { layout: 'inline', items: [] },
  camera: { kind: 'fixed', position: [24, 27, 29], target: [0, 2.5, 0] },
};

function payload(extra: Partial<OfflinePayload> = {}, overrides: OfflinePayload['overrides'] = null): OfflinePayload {
  return {
    format: 'walkthrough-offline/1',
    project: { format: 'walkthrough-project/1', id: 'p', name: 'P', shortName: 'P', projectNo: null, sourceKind: 'cad', createdAt: 't', updatedAt: 't', latestVersion: 1, versions: [1] },
    version: { stamp: 'abcdef012345', version: 1, presentation: PRESENTATION } as unknown as OfflinePayload['version'],
    model: json('fixtures/models/mini.model.json') as BuiltModel,
    stages: null, pictures: {}, overrides, ...extra,
  };
}
const REC = { format: 'walkthrough-overrides/1' as const, heights: {}, revision: 1, updatedAt: 't' };

describe('the two modules (the stubs of FV0, written since)', () => {
  // step FV2 (a pin changed on purpose): the scene module answers an API on every viewer (Views and Present for clients
  // too); the model layer still answers null on a model without furniture (FV1)
  it('the model layer answers null without furniture; the scene module answers its API', () => {
    const ctx = kitContext('mini');
    expect(installModels(ctx)).toBeNull();
    const dom = makeTestContext({ model: fixtureModel('mini') });  // the scene module needs a DOM root (the kit's is a stand-in)
    const scene = installScene(dom);
    dom.disposer.dispose();
    expect(scene).not.toBeNull();
    expect(scene!.edits()).toEqual({});
    expect(scene!.presenting).toBe(false);
  });
});

describe('the offline entry', () => {
  const BEFORE = ['heights', 'ids', 'model', 'pictures', 'presentation', 'stages', 'stamp'];

  it('makes the project it always made when the file carries no FV member', () => {
    expect(Object.keys(projectOf(payload())).sort()).toEqual(BEFORE);
    expect(Object.keys(projectOf(payload({}, REC))).sort()).toEqual(BEFORE);
    // every FV key null or absent counts as absent
    const nulls = { ...REC, modelChoices: null, looks: null, finishes: null, light: null, lightKindEdits: null, views: null } as unknown as OfflinePayload['overrides'];
    expect(Object.keys(projectOf(payload({}, nulls))).sort()).toEqual(BEFORE);
  });

  it('passes each new member of the record, and the library, placements and surfaces, only when present', () => {
    const modelChoices = { kinds: { seat: 'box' } };
    const looks = { walls: '#d0c8b8' };
    const finishes = { on: true as const, rooms: [{ floor: 'L1', at: [1, 2] as [number, number], wallFinish: 'oak' }] };
    const light = { mode: 'day' as const, north: 15, hour: 9.5 };
    const lightKindEdits = { downlight: { z: 100 } };
    const views = [{ id: 'v1', name: 'Lobby', mode: 'orbit' as const, floor: 'L1', floors: 'all', at: [0, 0, 1] as [number, number, number], yaw: 0, pitch: 0, lens: 24 }];
    const library = { models: [], materials: [], nameRules: [] };
    const placements = { 'L1-seat-001': { x: 1, y: 2, turn: 90 } };
    const surfaces = { format: 'finish-surfaces/1' as const, rooms: [] };
    const p = projectOf(payload({ library, placements, surfaces }, { ...REC, modelChoices, looks, finishes, light, lightKindEdits, views }));
    expect(p.modelChoices).toBe(modelChoices);
    expect(p.looks).toBe(looks);
    expect(p.finishes).toBe(finishes);
    expect(p.light).toBe(light);
    expect(p.lightKindEdits).toBe(lightKindEdits);
    expect(p.views).toBe(views);
    expect(p.library).toBe(library);
    expect(p.placements).toBe(placements);
    expect(p.surfaces).toBe(surfaces);
    // one member alone brings only that key
    expect(Object.keys(projectOf(payload({}, { ...REC, looks }))).sort()).toEqual([...BEFORE, 'looks'].sort());
    expect(Object.keys(projectOf(payload({ placements }))).sort()).toEqual([...BEFORE, 'placements'].sort());
  });
});

describe('the test hook', () => {
  it('exposes both modules live: null before FV1 / FV2 write them, whatever the context holds after', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const ctx = kitContext('mini', { root });
    const viewer = { dispose: () => ctx.disposer.dispose() } as unknown as Viewer;
    (ctx as unknown as Record<string, unknown>).modes = { mode: 'orbit', state: {}, probe: {}, setMode: () => {}, goToFloor: () => {}, takePhoto: () => Promise.resolve(null), lock: () => {} };
    installTestHook(ctx, viewer);
    expect(window.__host!.models).toBeNull();
    expect(window.__host!.scenery).toBeNull();
    const models = { setLibrary: () => {}, shown: () => ({ triangles: 0, heaviest: null }) } as ModelsApi;
    const scenery = { edits: () => ({}), setEdits: () => {}, view: () => null, goToView: () => false, present: () => {}, presenting: false } as SceneApi;
    ctx.models = models;
    ctx.scenery = scenery;
    expect(window.__host!.models).toBe(models);
    expect(window.__host!.scenery).toBe(scenery);
    viewer.dispose();
  });
});

describe('guardFurniture', () => {
  it('answers the budget line: the furniture module\'s own numbers when it has them, else zeros at 2,000,000', () => {
    const base = { pieces: () => [] } as unknown as FurnitureApi;
    expect(guardFurniture(base, () => false)!.budget!()).toEqual({ structure: 0, furniture: 0, limit: 2_000_000, heaviest: null });
    const budget = { structure: 60_000, furniture: 710_000, limit: 2_000_000, heaviest: { name: 'Mollie chair', triangles: 5000 } };
    expect(guardFurniture({ ...base, budget: () => budget }, () => false)!.budget!()).toBe(budget);
  });
});
