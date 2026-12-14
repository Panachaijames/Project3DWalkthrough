// Building the ViewerProject and the options (DESIGN.md 15.3): parse* on the API's JSON, pictures by floor -> asset URLs,
// heights = the saved overrides, stamp, ids; options from the address with build 'skip', furnitureHeights 'host'.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildViewerProject, issueLines, modelHasRooms, picturesByFloor, toViewerProject, viewerOptions } from '@/lib/viewerProject';
import { createMockApi } from './mock-api/core';
import { readJson } from './mock-api/fixtures';
import { SURFACES } from './scene/finish-fixtures';
import { lightsModelFile } from './scene/light-fixtures';

vi.mock('@walkthrough/viewer', async () => vi.importActual('./fake-viewer'));

const mock = createMockApi();

describe('toViewerProject', () => {
  it('the hotel: pictures by floor, no stages, heights from the saved overrides', () => {
    mock.setSaved('hotel-lobby', 1, { table: 600 });
    const detail = mock.version('hotel-lobby', 1)!;
    const model = readJson(mock.source('hotel-lobby', 1)!.model);
    const p = toViewerProject(detail, model, null);
    expect(p.model).toBe(model);
    expect(p.presentation).toEqual(detail.presentation);
    expect(p.stages).toBeNull();
    expect(p.pictures).toEqual({
      F1: '/api/projects/hotel-lobby/versions/1/assets/floor1_plan.png',
      F2: '/api/projects/hotel-lobby/versions/1/assets/floor2_plan.png',
    });
    expect(p.heights).toEqual({ table: 600 });
    expect(p.heights).not.toBe(detail.overrides.heights);
    expect(p.stamp).toBe('6ab030750886');
    expect(p.ids).toEqual({ projectId: 'hotel-lobby', version: 1 });
  });

  it('the bank v2: stages when the version has them, no pictures (the thumbnail is not a plan picture)', () => {
    const detail = mock.version('bank-sampeng', 2)!;
    const src = mock.source('bank-sampeng', 2)!;
    const stages = readJson(src.stages!);
    const p = toViewerProject(detail, readJson(src.model), stages);
    expect(p.stages).toBe(stages);
    expect(p.pictures).toEqual({});
    expect(p.heights).toEqual({});
    expect(p.stamp).toBe('c3a9408304a2');
    // stages are ignored when the version says it has none
    expect(toViewerProject({ ...detail, hasStages: false }, readJson(src.model), stages).stages).toBeNull();
  });

  it('a model that does not parse: buildViewerProject reports the ModelError', () => {
    const detail = mock.version('bank-sampeng', 1)!;
    const built = buildViewerProject(detail, [1, 2, 3], null);
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect((built.error as Error).name).toBe('ModelError');
    expect(issueLines(built.error)).toEqual(['/: must be an object']);
  });

  it('the first plan picture of a floor wins; thumbnails are not pictures', () => {
    expect(picturesByFloor([
      { name: 'a.png', role: 'plan-picture', floor: 'F1', mediaType: 'image/png', bytes: 1, sha1: 'x', url: '/api/a.png' },
      { name: 'b.png', role: 'plan-picture', floor: 'F1', mediaType: 'image/png', bytes: 1, sha1: 'x', url: '/api/b.png' },
      { name: 'topview.png', role: 'thumbnail', floor: null, mediaType: 'image/png', bytes: 1, sha1: 'x', url: '/api/t.png' },
    ])).toEqual({ F1: '/api/a.png' });
  });

  it('issue lines: at most five, then a count', () => {
    const issues = Array.from({ length: 7 }, (_, i) => ({ path: `/parts/${i}/z1`, message: 'must be > z0' }));
    expect(issueLines({ issues })).toEqual([
      '/parts/0/z1: must be > z0', '/parts/1/z1: must be > z0', '/parts/2/z1: must be > z0', '/parts/3/z1: must be > z0',
      '/parts/4/z1: must be > z0', '… and 2 more',
    ]);
    expect(issueLines(new Error('x'))).toEqual([]);
  });
});

describe('viewerOptions', () => {
  it('opens on the finished model, heights kept by the host', () => {
    expect(viewerOptions('', false)).toEqual({ address: {}, build: 'skip', furnitureHeights: 'host', testHook: false });
  });
  it('the address still decides the replay start-up (any mode key skips, even with build=play)', () => {
    expect(viewerOptions('?build=play', false).build).toBe('play');
    expect(viewerOptions('?build=play&mode=walk', false).build).toBe('skip');
    expect(viewerOptions('?mode=walk&floor=L2&x=1&z=2', true)).toEqual({
      address: { build: 'skip', mode: 'walk', floor: 'L2', point: { x: 1, y: null, z: 2 } },
      build: 'skip', furnitureHeights: 'host', testHook: true,
    });
  });
  it('the test hook follows VITE_WTV_TEST_HOOK by default', () => {
    expect(viewerOptions('').testHook).toBe(import.meta.env.VITE_WTV_TEST_HOOK === '1');
  });
  it('step BX: editBoxes only when the version page asks for it (the key is absent otherwise)', () => {
    expect(viewerOptions('', false, true)).toEqual({ address: {}, build: 'skip', furnitureHeights: 'host', testHook: false, editBoxes: true });
    expect(viewerOptions('', false, false)).not.toHaveProperty('editBoxes');
    expect(viewerOptions('?mode=walk', true)).not.toHaveProperty('editBoxes');
  });
});

describe('step BX: the deleted boxes in the project', () => {
  const R = { removed: true } as const;
  it('the saved deleted boxes (read leniently); none: no pieceEdits key; an unsent map (even {}) wins', () => {
    const m = createMockApi();
    const src = m.source('bank-sampeng', 2)!;
    const model = readJson(src.model);
    expect(toViewerProject(m.version('bank-sampeng', 2)!, model, null)).not.toHaveProperty('pieceEdits');
    m.setSaved('bank-sampeng', 2, {}, { 'L1-table-005': R });
    const detail = m.version('bank-sampeng', 2)!;
    expect(detail.overrides.pieceEdits).toEqual({ 'L1-computer-001': R, 'L1-table-005': R });   // closed by the mock, as the API does
    expect(toViewerProject(detail, model, null).pieceEdits).toEqual({ 'L1-computer-001': R, 'L1-table-005': R });
    expect(toViewerProject(detail, model, null, null, { 'L1-seat-001': R }).pieceEdits).toEqual({ 'L1-seat-001': R });
    expect(toViewerProject(detail, model, null, null, {})).not.toHaveProperty('pieceEdits');   // every box restored, unsent
    const odd = { ...detail, overrides: { ...detail.overrides, pieceEdits: { a: { removed: false }, b: { removed: null }, c: R } } };
    expect(toViewerProject(odd, model, null).pieceEdits).toEqual({ c: R });
  });
});

describe('step BE: every furniture edit in the project', () => {
  const R = { removed: true } as const;
  const ADDED = { id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7.1, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' as const };
  it('the saved record (each key only when not empty); an unsent record wins as a whole', () => {
    const m = createMockApi();
    const model = readJson(m.source('bank-sampeng', 2)!.model);
    m.setSaved('bank-sampeng', 2, {}, { 'L1-seat-004': { name: 'Mollie' } }, { kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [ADDED] });
    const detail = m.version('bank-sampeng', 2)!;
    const p = toViewerProject(detail, model, null);
    expect([p.pieceEdits, p.kindEdits, p.addedBoxes, p.lastAdded]).toEqual([{ 'L1-seat-004': { name: 'Mollie' } }, { seat: { label: 'Stool' } }, [ADDED], { 'L1-seat': 901 }]);
    expect(p).not.toHaveProperty('addedKinds');
    expect(p).not.toHaveProperty('maxScenes');
    // the unsent record of this browser: its piece edits and its five keys (a key it lacks is none, not the saved one)
    const u = toViewerProject(detail, model, null, null, { a: R }, { addedKinds: [] });
    expect([u.pieceEdits, u.kindEdits, u.addedBoxes]).toEqual([{ a: R }, undefined, undefined]);
  });
});

// Step FV, work order M3c (FV-3.4, FV-3.8): the record's finishes and light, and the version's finish surfaces, in the project.
describe('step FV (M3c): finishes, light and the finish surfaces in the project', () => {
  const FIN = { on: true as const, rooms: [{ floor: 'L1', at: [3, 1.5] as [number, number], floorFinish: 'oak' }] };
  const LIGHT = { mode: 'day' as const, north: 30, hour: 9.25, shadows: true as const };

  it('the saved finishes and light go to the project, each key only when there is one', () => {
    const m = createMockApi();
    const model = readJson(m.source('bank-sampeng', 2)!.model);
    const bare = toViewerProject(m.version('bank-sampeng', 2)!, model, null);
    expect(bare).not.toHaveProperty('finishes');
    expect(bare).not.toHaveProperty('light');
    expect(bare).not.toHaveProperty('surfaces');
    m.setScene('bank-sampeng', 2, { finishes: FIN, light: LIGHT });
    const p = toViewerProject(m.version('bank-sampeng', 2)!, model, null);
    expect([p.finishes, p.light]).toEqual([FIN, LIGHT]);
    m.setScene('bank-sampeng', 2, { light: { mode: 'night', north: 0, hour: 12 } });
    const only = toViewerProject(m.version('bank-sampeng', 2)!, model, null);
    expect(only).not.toHaveProperty('finishes');
    expect(only.light).toEqual({ mode: 'night', north: 0, hour: 12 });
  });

  it('an unsent scene of this browser wins as a whole (finishes taken away there are none, not the saved ones); odd values are read as none', () => {
    const m = createMockApi();
    const model = readJson(m.source('bank-sampeng', 2)!.model);
    m.setScene('bank-sampeng', 2, { finishes: FIN, light: LIGHT });
    const detail = m.version('bank-sampeng', 2)!;
    const unsent = toViewerProject(detail, model, null, null, null, undefined, {}, { light: { mode: 'night', north: 5, hour: 7 } });
    expect(unsent).not.toHaveProperty('finishes');
    expect(unsent.light).toEqual({ mode: 'night', north: 5, hour: 7 });
    expect(toViewerProject(detail, model, null, null, null, undefined, {}, {})).not.toHaveProperty('light');
    const odd = toViewerProject(detail, model, null, null, null, undefined, {}, { finishes: { on: false }, light: { mode: 'dusk' } });
    expect(odd).not.toHaveProperty('finishes');
    expect(odd).not.toHaveProperty('light');
  });

  it('the surfaces are set only when they hold a room; left out, null or empty: no key', () => {
    const m = createMockApi();
    const model = readJson(m.source('bank-sampeng', 2)!.model);
    const detail = m.version('bank-sampeng', 2)!;
    expect(toViewerProject(detail, model, null, null, null, undefined, { surfaces: SURFACES }).surfaces).toBe(SURFACES);
    for (const surfaces of [null, undefined, { format: 'finish-surfaces/1' as const, rooms: [] }]) {
      expect(toViewerProject(detail, model, null, null, null, undefined, { surfaces })).not.toHaveProperty('surfaces');
    }
    expect(buildViewerProject(detail, model, null, null, null, undefined, { surfaces: SURFACES })).toMatchObject({ ok: true, project: { surfaces: SURFACES } });
  });

  it('modelHasRooms: a model with spaces; none, an empty list or anything else is no', () => {
    expect(modelHasRooms({ spaces: [{ id: 'a' }] })).toBe(true);
    expect([modelHasRooms({}), modelHasRooms({ spaces: [] }), modelHasRooms({ spaces: 'x' }), modelHasRooms(null), modelHasRooms(3), modelHasRooms(undefined)]).toEqual([false, false, false, false, false, false]);
    expect(modelHasRooms(readJson(createMockApi().source('bank-sampeng', 2)!.model))).toBe(false);                 // built before 11 Nov
  });
});

// Step FV, work order M6b (FV-3.4, FV-3.7): the record's lightKindEdits (staff's colour, name and height of a kind of light fitting) in the project.
describe('step FV (M6b): lightKindEdits in the project', () => {
  const KINDS = { downlight: { label: 'Warm spots', colour: '#ffd98a', z: 300 }, pendant: { z: 700 } };
  let file: ReturnType<typeof lightsModelFile>;
  beforeAll(() => { file = lightsModelFile(); });
  afterAll(() => file.remove());
  const made = () => {
    const m = createMockApi();
    m.setModelFile('bank-sampeng', 2, file.file);
    return { m, model: readJson(m.source('bank-sampeng', 2)!.model) };
  };

  it('the saved lightKindEdits go to the project (the viewer reads them), the key only when there is one', () => {
    const { m, model } = made();
    expect(toViewerProject(m.version('bank-sampeng', 2)!, model, null)).not.toHaveProperty('lightKindEdits');
    m.setScene('bank-sampeng', 2, { lightKindEdits: KINDS });
    const p = toViewerProject(m.version('bank-sampeng', 2)!, model, null);
    expect(p.lightKindEdits).toEqual(KINDS);
    expect(p.lightKindEdits).not.toBe(m.version('bank-sampeng', 2)!.overrides.lightKindEdits);              // a copy
    expect(p.model.lights).toHaveLength(5);                                                                  // and the model's fittings are the viewer's to draw
    m.setScene('bank-sampeng', 2, { looks: { walls: '#aabbcc' } });                                          // another member only: no key
    expect(toViewerProject(m.version('bank-sampeng', 2)!, model, null)).not.toHaveProperty('lightKindEdits');
  });

  it("an unsent scene of this browser wins as a whole (edits taken away there are none, not the saved ones); odd values are read as none", () => {
    const { m, model } = made();
    m.setScene('bank-sampeng', 2, { lightKindEdits: KINDS });
    const detail = m.version('bank-sampeng', 2)!;
    const unsent = toViewerProject(detail, model, null, null, null, undefined, {}, { lightKindEdits: { strip: { z: 20 } } });
    expect(unsent.lightKindEdits).toEqual({ strip: { z: 20 } });
    expect(toViewerProject(detail, model, null, null, null, undefined, {}, {})).not.toHaveProperty('lightKindEdits');
    const odd = toViewerProject(detail, model, null, null, null, undefined, {}, { lightKindEdits: { downlight: { label: '', colour: 'red', z: 99999 }, pendant: 'x' } });
    expect(odd).not.toHaveProperty('lightKindEdits');
    const part = toViewerProject(detail, model, null, null, null, undefined, {}, { lightKindEdits: { downlight: { label: ' Spot ', z: 99999 } } });
    expect(part.lightKindEdits).toEqual({ downlight: { label: 'Spot' } });
    expect(buildViewerProject(detail, model, null, null, null, undefined, {}, { lightKindEdits: KINDS })).toMatchObject({ ok: true, project: { lightKindEdits: KINDS } });
  });

  it('it sits beside looks, views, finishes and light, each key only when there is one', () => {
    const { m, model } = made();
    m.setScene('bank-sampeng', 2, { lightKindEdits: KINDS, light: { mode: 'night', north: 0, hour: 12 }, looks: { glass: '#112233' } });
    const p = toViewerProject(m.version('bank-sampeng', 2)!, model, null);
    expect([p.lightKindEdits, p.light, p.looks]).toEqual([KINDS, { mode: 'night', north: 0, hour: 12 }, { glass: '#112233' }]);
    expect(p).not.toHaveProperty('views');
    expect(p).not.toHaveProperty('finishes');
  });
});
