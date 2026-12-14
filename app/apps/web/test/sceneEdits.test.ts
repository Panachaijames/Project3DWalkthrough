// The scene edits of a version (step FV, docs/fv/FV-DESIGN.md FV-3.4, FV-4, FV-5; work orders M2b, M3c and M6b; lib/sceneEdits.ts): the
// lenient read, the PUT's scene members (sceneBody), the 412 merge (mergeScene: looks per group, views per id, finishes' `on` and
// room entries by (floor, at) and face entries by (floor, at, n), light whole, light-kind edits per kind key), the canonical
// comparison and the viewer's edits with this module's five members replaced.
import type { FaceFinish, Finishes, LightKindEdit, LightSetting, RoomFinish, SavedView } from '@walkthrough/viewer';
import { describe, expect, it } from 'vitest';
import { faceKeyOf, hasScene, LOOK_GROUPS, mergeScene, overScene, roomKeyOf, sameScene, sceneBody, sceneEditsOf, viewOf } from '@/lib/sceneEdits';

const V = (id: string, over: Record<string, unknown> = {}): SavedView =>
  ({ id, name: `View ${id}`, mode: 'orbit', floor: 'L1', floors: 'all', at: [1, 2, 3], yaw: 10, pitch: -5, lens: 35, ...over }) as SavedView;

describe('sceneEditsOf: the lenient read', () => {
  it('looks: only the seven groups with a lower-case #rrggbb that is not the selection colour', () => {
    expect(LOOK_GROUPS).toEqual(['walls', 'glass', 'columns', 'lintels', 'slabs', 'railings', 'stairs']);
    const all = Object.fromEntries(LOOK_GROUPS.map((g, i) => [g, `#0${i}0${i}0${i}`]));
    expect(sceneEditsOf({ looks: all })).toEqual({ looks: all });
    expect(sceneEditsOf({
      looks: {
        walls: '#AABBCC', glass: '#ff2bd6', columns: '#abc', lintels: 12, slabs: '#aabbccdd', railings: null, stairs: '#00ff00',
        single: '#112233', ceiling: '#112233', floor: '#112233',
      },
    })).toEqual({ looks: { stairs: '#00ff00' } });
  });

  it('each key present only when not empty; anything that is not an object gives {}; the heights are not read', () => {
    expect(sceneEditsOf({ looks: {}, views: [] })).toStrictEqual({});
    expect(sceneEditsOf({ looks: { walls: 'red' }, views: [{}] })).toStrictEqual({});
    for (const odd of [null, undefined, 3, 'x', [], [V('v1')]]) expect(sceneEditsOf(odd)).toStrictEqual({});
    // M3c: finishes and light are read (through the viewer package's finishesOf and lightOf); M6b: lightKindEdits too (lightKindEditsOf,
    // it was left to the viewer alone before: the light fittings' legend is saved now); the heights are still not this module's
    expect(sceneEditsOf({ finishes: { on: true }, light: { mode: 'day', north: 0, hour: 12 }, lightKindEdits: { a: { label: 'x' } }, heights: { a: 1 } }))
      .toStrictEqual({ finishes: { on: true }, light: { mode: 'day', north: 0, hour: 12 }, lightKindEdits: { a: { label: 'x' } } });
    expect(sceneEditsOf({ lightKindEdits: { a: { label: 'x' } }, heights: { a: 1 } })).toStrictEqual({ lightKindEdits: { a: { label: 'x' } } });
    expect(sceneEditsOf({ heights: { a: 1 } })).toStrictEqual({});
    expect(sceneEditsOf({ looks: { walls: '#112233' } })).toStrictEqual({ looks: { walls: '#112233' } });
    expect(sceneEditsOf({ looks: null, views: null })).toStrictEqual({});
    expect([hasScene({}), hasScene({ looks: { walls: '#112233' } }), hasScene({ views: [V('v1')] }), hasScene({ views: [] })]).toEqual([false, true, true, false]);
    expect([hasScene({ finishes: { on: true } }), hasScene({ light: { mode: 'night', north: 1, hour: 12 } }), hasScene({ lightKindEdits: { a: { label: 'x' } } })]).toEqual([true, true, true]);   // M6b: lightKindEdits counts
    expect([hasScene({ lightKindEdits: {} }), hasScene({ lightKindEdits: { a: {} } }), hasScene({ lightKindEdits: { a: { label: '' } } })]).toEqual([false, false, false]);
  });

  it('a view: the SavedView shape; the name trimmed; a deep copy', () => {
    const full = V('v7', { name: '  Lobby from the door ', mode: 'walk', floors: 'L2', target: [4, 5, 6], eye: 1.6, straight: true });
    const read = sceneEditsOf({ views: [full] });
    expect(read.views).toEqual([{ ...full, name: 'Lobby from the door' }]);
    expect(read.views![0]).not.toBe(full);
    expect(read.views![0]!.at).not.toBe(full.at);
    expect(read.views![0]!.target).not.toBe(full.target);
    const looks = { walls: '#112233' };
    expect(sceneEditsOf({ looks }).looks).not.toBe(looks);
  });

  it('a view: an id v1 - v999999999 (no zero, no leading zero, at most 9 digits)', () => {
    const ids = ['v1', 'v12', 'v999999999', 'v0', 'v01', 'v1234567890', 'V1', 'v', 'v-1', 'w1', 'v1a', ' v1', 5, null];
    expect(sceneEditsOf({ views: ids.map(id => V('x', { id })) }).views?.map(v => v.id)).toEqual(['v1', 'v12', 'v999999999']);
  });

  it('a view: the name is a text of 1 - 60 characters after trimming; the mode one of the three; floor and floors texts', () => {
    const ok = (over: Record<string, unknown>) => viewOf(V('v1', over)) !== null;
    expect([ok({ name: 'x' }), ok({ name: 'a'.repeat(60) }), ok({ name: `  ${'a'.repeat(60)}  ` })]).toEqual([true, true, true]);
    expect([ok({ name: '' }), ok({ name: '   ' }), ok({ name: 'a'.repeat(61) }), ok({ name: 7 }), ok({ name: undefined })]).toEqual([false, false, false, false, false]);
    expect([ok({ mode: 'orbit' }), ok({ mode: 'walk' }), ok({ mode: 'ghost' })]).toEqual([true, true, true]);
    expect([ok({ mode: 'fly' }), ok({ mode: 'Orbit' }), ok({ mode: undefined })]).toEqual([false, false, false]);
    expect([ok({ floor: '' }), ok({ floor: 1 }), ok({ floor: undefined }), ok({ floors: '' }), ok({ floors: 2 }), ok({ floors: undefined })]).toEqual([false, false, false, false, false, false]);
    expect([ok({ floors: 'all' }), ok({ floors: 'L2' })]).toEqual([true, true]);
  });

  it('a view: at, yaw, pitch and lens finite numbers; target and eye finite when present (null is absent); straight only true', () => {
    const ok = (over: Record<string, unknown>) => viewOf(V('v1', over)) !== null;
    expect([ok({ at: [1, 2] }), ok({ at: [1, 2, 3, 4] }), ok({ at: [1, 2, Number.NaN] }), ok({ at: [1, Infinity, 3] }), ok({ at: ['1', 2, 3] }), ok({ at: undefined })])
      .toEqual([false, false, false, false, false, false]);
    expect([ok({ yaw: Number.NaN }), ok({ pitch: Infinity }), ok({ lens: '35' }), ok({ yaw: undefined }), ok({ lens: undefined })]).toEqual([false, false, false, false, false]);
    expect([ok({ yaw: 0 }), ok({ yaw: -20 }), ok({ pitch: 91 }), ok({ lens: 200 })]).toEqual([true, true, true, true]);   // ranges are the API's (it refuses them)
    expect([ok({ target: [1, 2] }), ok({ target: [1, 2, 'z'] }), ok({ target: 'x' })]).toEqual([false, false, false]);
    expect([ok({ target: [4, 5, 6] }), ok({ target: null }), ok({ target: undefined })]).toEqual([true, true, true]);
    expect([ok({ eye: Number.NaN }), ok({ eye: '1.6' })]).toEqual([false, false]);
    expect([ok({ eye: 1.6 }), ok({ eye: null })]).toEqual([true, true]);
    expect([ok({ straight: false }), ok({ straight: 1 }), ok({ straight: 'true' })]).toEqual([false, false, false]);
    expect([ok({ straight: true }), ok({ straight: null })]).toEqual([true, true]);
    expect(viewOf(V('v1', { target: null, eye: null, straight: null }))).toEqual(V('v1'));       // the optional members stay absent
    expect(Object.keys(viewOf(V('v1', { target: null, eye: null, straight: null }))!)).not.toContain('eye');
    expect([viewOf(null), viewOf([]), viewOf('v1'), viewOf(5)]).toEqual([null, null, null, null]);
  });

  it('views: a repeated id keeps the first, at most 50, the order kept, odd entries dropped', () => {
    const list = [V('v2', { name: 'first' }), 'odd', V('v1'), V('v2', { name: 'second' }), null, V('v3')];
    expect(sceneEditsOf({ views: list }).views?.map(v => [v.id, v.name])).toEqual([['v2', 'first'], ['v1', 'View v1'], ['v3', 'View v3']]);
    const many = Array.from({ length: 60 }, (_, i) => V(`v${i + 1}`));
    expect(sceneEditsOf({ views: many }).views).toHaveLength(50);
    expect(sceneEditsOf({ views: many }).views!.at(-1)!.id).toBe('v50');
    // 50 that pass, whatever is dropped on the way
    const mixed = [...Array.from({ length: 10 }, (_, i) => V(`v${i + 1}`, { mode: 'bad' })), ...many];
    expect(sceneEditsOf({ views: mixed }).views).toHaveLength(50);
    expect(sceneEditsOf({ views: 'x' })).toStrictEqual({});
  });
});

describe('sceneBody: the scene members of the PUT', () => {
  const looks = { walls: '#112233' };
  it('neither key when neither the tab nor the saved record has any (a body without scene edits stays what it was)', () => {
    expect(sceneBody({}, {})).toStrictEqual({});
    expect(sceneBody({ looks: {}, views: [] }, undefined)).toStrictEqual({});
    expect(sceneBody(undefined)).toStrictEqual({});
  });

  it('looks when the tab or the saved record has some; {} clears them; likewise views and []', () => {
    expect(sceneBody({ looks }, {})).toEqual({ looks });
    expect(sceneBody({}, { looks })).toEqual({ looks: {} });                       // taken away here: clears
    expect(sceneBody({ looks }, { looks: { glass: '#445566' } })).toEqual({ looks });
    expect(sceneBody({ views: [V('v1')] }, {})).toEqual({ views: [V('v1')] });
    expect(sceneBody({}, { views: [V('v1')] })).toEqual({ views: [] });
    expect(sceneBody({ looks }, { views: [V('v1')] })).toEqual({ looks, views: [] });
    expect(sceneBody({ looks, views: [V('v2')] }, { looks, views: [V('v1')] })).toEqual({ looks, views: [V('v2')] });
  });

  it('reads both leniently (odd entries are not sent)', () => {
    expect(sceneBody({ looks: { walls: '#ABCDEF', glass: '#112233' }, views: [V('v1', { mode: 'x' })] }, {})).toEqual({ looks: { glass: '#112233' } });
  });
});

describe('mergeScene: the 412 merge, three-way', () => {
  describe('looks, per group', () => {
    const base = { looks: { walls: '#111111', glass: '#222222', stairs: '#333333' } };
    it("this tab's value when it differs from the base (a removal and an addition included), else theirs", () => {
      const mine = { looks: { walls: '#aaaaaa', glass: '#222222', columns: '#bbbbbb' } };         // walls changed, stairs removed, columns added, glass untouched
      const theirs = { looks: { walls: '#999999', glass: '#888888', stairs: '#777777', slabs: '#666666' } };
      expect(mergeScene(base, mine, theirs)).toEqual({ looks: { walls: '#aaaaaa', glass: '#888888', columns: '#bbbbbb', slabs: '#666666' } });
    });
    it('a group removed here stays removed whatever theirs say; a group removed there goes when this tab did not touch it', () => {
      expect(mergeScene(base, { looks: { glass: '#222222', stairs: '#333333' } }, { looks: { walls: '#999999', glass: '#222222', stairs: '#333333' } }))
        .toEqual({ looks: { glass: '#222222', stairs: '#333333' } });
      expect(mergeScene(base, base, { looks: { walls: '#111111' } })).toEqual({ looks: { walls: '#111111' } });
    });
    it('nothing left: no key', () => {
      expect(mergeScene(base, {}, {})).toStrictEqual({});
      expect(mergeScene({}, {}, {})).toStrictEqual({});
    });
  });

  describe('views, per id', () => {
    const b = [V('v1'), V('v2'), V('v3')];
    it('an id this tab changed, or added, takes this tab\'s entry', () => {
      const mine = [V('v1', { name: 'Mine' }), V('v2'), V('v3'), V('v4', { name: 'New here' })];
      const theirs = [V('v1', { name: 'Theirs' }), V('v2'), V('v3')];
      expect(mergeScene({ views: b }, { views: mine }, { views: theirs }).views).toEqual(mine);
    });
    it('an id this tab removed is removed, whatever theirs have', () => {
      const merged = mergeScene({ views: b }, { views: [V('v1'), V('v3')] }, { views: [V('v1'), V('v2', { name: 'Changed there' }), V('v3')] });
      expect(merged.views?.map(v => v.id)).toEqual(['v1', 'v3']);
    });
    it('an id only theirs have (added elsewhere) is kept, after this tab\'s list, in their order', () => {
      const merged = mergeScene({ views: b }, { views: [V('v1'), V('v2'), V('v3'), V('v4')] }, { views: [V('v7'), V('v1'), V('v2'), V('v3'), V('v6')] });
      expect(merged.views?.map(v => v.id)).toEqual(['v1', 'v2', 'v3', 'v4', 'v7', 'v6']);
    });
    it('an id theirs removed and this tab did not change is removed; changed here, it stays', () => {
      const merged = mergeScene({ views: b }, { views: [V('v1'), V('v2', { name: 'Mine' }), V('v3')] }, { views: [V('v1')] });
      expect(merged.views).toEqual([V('v1'), V('v2', { name: 'Mine' })]);
    });
    it("any other id takes theirs' entry (this tab did not touch it)", () => {
      const merged = mergeScene({ views: b }, { views: b }, { views: [V('v1', { name: 'Theirs' }), V('v2'), V('v3', { yaw: 90 })] });
      expect(merged.views).toEqual([V('v1', { name: 'Theirs' }), V('v2'), V('v3', { yaw: 90 })]);
    });
    it("the order is this tab's for its own ids (a reorder here wins), then theirs' additions", () => {
      const merged = mergeScene({ views: b }, { views: [V('v3'), V('v1'), V('v2')] }, { views: [V('v2'), V('v1'), V('v3'), V('v9')] });
      expect(merged.views?.map(v => v.id)).toEqual(['v3', 'v1', 'v2', 'v9']);
    });
    it('a change below the canonical form (1e-7) is no change; one above it is', () => {
      const same = mergeScene({ views: b }, { views: [V('v1', { yaw: 10.0000001 }), V('v2'), V('v3')] }, { views: [V('v1', { name: 'Theirs' }), V('v2'), V('v3')] });
      expect(same.views![0]!.name).toBe('Theirs');
      const moved = mergeScene({ views: b }, { views: [V('v1', { yaw: 10.001 }), V('v2'), V('v3')] }, { views: [V('v1', { name: 'Theirs' }), V('v2'), V('v3')] });
      expect(moved.views![0]).toEqual(V('v1', { yaw: 10.001 }));
    });
    it('at most 50: the extra is dropped from the end', () => {
      const mine = Array.from({ length: 48 }, (_, i) => V(`v${i + 1}`));
      const theirs = [...mine, V('v100'), V('v101'), V('v102')];
      const merged = mergeScene({ views: mine }, { views: mine }, { views: theirs }).views!;
      expect(merged).toHaveLength(50);
      expect(merged.map(v => v.id).slice(-2)).toEqual(['v100', 'v101']);
    });
    it('every view removed here leaves no key', () => {
      expect(mergeScene({ views: b }, {}, { views: b })).toStrictEqual({});
    });
  });

  it('nothing changed anywhere: the record as it is; the inputs are not touched', () => {
    const rec = { looks: { walls: '#112233' }, views: [V('v1'), V('v2')] };
    const before = JSON.stringify(rec);
    const merged = mergeScene(rec, rec, rec);
    expect(merged).toEqual(rec);
    expect(merged.views![0]).not.toBe(rec.views[0]);
    expect(JSON.stringify(rec)).toBe(before);
  });
});

describe('sameScene and overScene', () => {
  it('the canonical comparison: key order, an empty key and an absent one, numbers to 1e-6', () => {
    expect(sameScene({ looks: { walls: '#112233', glass: '#445566' } }, { looks: { glass: '#445566', walls: '#112233' } })).toBe(true);
    expect(sameScene({ looks: {}, views: [] }, {})).toBe(true);
    expect(sameScene({ views: [V('v1', { yaw: 10 })] }, { views: [V('v1', { yaw: 10.0000001 })] })).toBe(true);
    expect(sameScene({ views: [V('v1', { yaw: 10 })] }, { views: [V('v1', { yaw: 10.001 })] })).toBe(false);
    expect(sameScene({ looks: { walls: '#112233' } }, {})).toBe(false);
    expect(sameScene({ views: [V('v1'), V('v2')] }, { views: [V('v2'), V('v1')] })).toBe(false);        // the order is the tour
    expect(sameScene({ lightKindEdits: { a: { label: 'x' } } }, {})).toBe(false);                      // M6b: a light-kind edit is this module's member now (before: not, so it was equal)
    expect(sameScene({ lightKindEdits: { a: { label: 'x', colour: '#112233' } } }, { lightKindEdits: { a: { colour: '#112233', label: 'x' } } })).toBe(true);
    expect(sameScene({ lightKindEdits: { a: { z: 600 } } }, { lightKindEdits: { a: { z: 600.0000001 } } })).toBe(true);
    expect(sameScene({ lightKindEdits: { a: { z: 600 } } }, { lightKindEdits: { a: { z: 601 } } })).toBe(false);
    expect(sameScene({ lightKindEdits: {} }, {})).toBe(true);
    expect(sameScene({ finishes: { on: true } }, {})).toBe(false);
  });

  it("overScene (M6b: no viewer-only member is left): all five members are replaced by the given ones (or taken away); a key this module does not know stays", () => {
    const kinds = { downlight: { label: 'Spot' } };
    const viewer = { looks: { walls: '#111111' }, views: [V('v1')], finishes: { on: true }, light: { mode: 'night', north: 0, hour: 12 }, lightKindEdits: kinds };
    // before M6b lightKindEdits stayed as the viewer had it (the saver did not carry it); now the saver's record is the whole truth
    expect(overScene(viewer, { looks: { glass: '#222222' } })).toEqual({ looks: { glass: '#222222' } });
    expect(overScene(viewer, {})).toEqual({});
    expect(overScene(viewer, { finishes: { on: true }, light: { mode: 'day', north: 90, hour: 9 }, lightKindEdits: { pendant: { z: 700 } } }))
      .toEqual({ finishes: { on: true }, light: { mode: 'day', north: 90, hour: 9 }, lightKindEdits: { pendant: { z: 700 } } });
    expect(overScene({ ...viewer, later: 1 }, { looks: { glass: '#222222' } })).toEqual({ looks: { glass: '#222222' }, later: 1 });
    expect(overScene(undefined, { views: [V('v1')] })).toEqual({ views: [V('v1')] });
    expect(overScene(null, {})).toEqual({});
  });
});


// ------------------------------------------------------------------------------------------- M3c: finishes and light
const R = (floor: string, x: number, y: number, over: Partial<RoomFinish> = {}): RoomFinish => ({ floor, at: [x, y], floorFinish: 'oak', ...over });
const F = (floor: string, x: number, y: number, nx: number, ny: number, finish = 'walnut'): FaceFinish => ({ floor, at: [x, y], n: [nx, ny], finish });
const LIGHT: LightSetting = { mode: 'day', north: 90, hour: 9.25, shadows: true };
const fin = (rooms?: RoomFinish[], faces?: FaceFinish[]): Finishes => ({ on: true, ...(rooms?.length ? { rooms } : {}), ...(faces?.length ? { faces } : {}) });

describe('sceneEditsOf: finishes and light (the viewer package\'s own readers)', () => {
  it('finishes: only while on is true; an odd entry dropped; keys the library lacks kept; members in the contract\'s order; a deep copy', () => {
    expect(sceneEditsOf({ finishes: { on: false, rooms: [R('L1', 1, 2)] } })).toStrictEqual({});
    expect(sceneEditsOf({ finishes: { rooms: [R('L1', 1, 2)] } })).toStrictEqual({});
    expect(sceneEditsOf({ finishes: null, light: null })).toStrictEqual({});
    expect(sceneEditsOf({ finishes: { on: true } })).toStrictEqual({ finishes: { on: true } });
    const raw = {
      on: true,
      rooms: [R('L1', 1, 2, { wallFinish: 'gone-finish' }), { floor: 'L1', at: [3, 4] }, { floor: 'L1', at: [3] }, R('', 1, 2), 'x', R('L2', 5, 6, { floorFinish: undefined, ceilingFinish: 'white-paint' })],
      faces: [F('L1', 1, 2, 0, 1), F('L1', 1, 2, 0, 0), { floor: 'L1', at: [1, 2], n: [0, 1] }],
      extra: 1,
    };
    const read = sceneEditsOf({ finishes: raw }).finishes!;
    expect(read).toEqual({
      on: true,
      rooms: [{ floor: 'L1', at: [1, 2], floorFinish: 'oak', wallFinish: 'gone-finish' }, { floor: 'L2', at: [5, 6], ceilingFinish: 'white-paint' }],
      faces: [F('L1', 1, 2, 0, 1)],
    });
    expect(read).not.toHaveProperty('extra');
    expect(read.rooms![0]!.at).not.toBe(raw.rooms[0]!.at);
  });

  it('finishes: at most 500 room entries and 1,000 face entries (the first ones kept)', () => {
    const rooms = Array.from({ length: 520 }, (_, i) => R('L1', i, 0));
    const faces = Array.from({ length: 1010 }, (_, i) => F('L1', i, 0, 0, 1));
    const read = sceneEditsOf({ finishes: { on: true, rooms, faces } }).finishes!;
    expect([read.rooms!.length, read.faces!.length]).toEqual([500, 1000]);
    expect(read.rooms![499]!.at).toEqual([499, 0]);
  });

  it('light: the mode day or night; north into [0, 360); the hour to quarters in 6 - 18; shadows only when true', () => {
    expect(sceneEditsOf({ light: LIGHT })).toEqual({ light: LIGHT });
    expect(sceneEditsOf({ light: { mode: 'dusk', north: 0, hour: 12 } })).toStrictEqual({});
    expect(sceneEditsOf({ light: 'day' })).toStrictEqual({});
    expect(sceneEditsOf({ light: { mode: 'night', north: -90, hour: 3 } }).light).toEqual({ mode: 'night', north: 270, hour: 6 });
    expect(sceneEditsOf({ light: { mode: 'day', north: 360, hour: 20 } }).light).toEqual({ mode: 'day', north: 0, hour: 18 });
    expect(sceneEditsOf({ light: { mode: 'day', north: 10, hour: 9.1, shadows: false } }).light).toStrictEqual({ mode: 'day', north: 10, hour: 9 });
    expect(sceneEditsOf({ light: LIGHT }).light).not.toBe(LIGHT);
  });
});

describe('sceneBody: finishes and light (an object, an explicit null, or the key left out)', () => {
  it('the tab has them: the object; the tab has none and the saved record has them: null (the removal); neither: no key', () => {
    expect(sceneBody({ finishes: fin([R('L1', 1, 2)]), light: LIGHT })).toStrictEqual({ finishes: fin([R('L1', 1, 2)]), light: LIGHT });
    expect(sceneBody({}, { finishes: { on: true }, light: LIGHT })).toStrictEqual({ finishes: null, light: null });
    expect(sceneBody({ light: LIGHT }, { finishes: { on: true } })).toStrictEqual({ finishes: null, light: LIGHT });
    expect(sceneBody({ finishes: { on: true } }, { light: LIGHT })).toStrictEqual({ finishes: { on: true }, light: null });
    expect(sceneBody({}, {})).toStrictEqual({});
    expect(sceneBody(undefined, undefined)).toStrictEqual({});
  });

  it('a body without finishes or light stays what it was (the same keys as before, looks and views as M2b gave them)', () => {
    expect(sceneBody({ looks: { walls: '#112233' } })).toStrictEqual({ looks: { walls: '#112233' } });
    expect(sceneBody({}, { looks: { walls: '#112233' }, views: [V('v1')] })).toStrictEqual({ looks: {}, views: [] });
    const body = sceneBody({ looks: { walls: '#112233' }, views: [V('v1')] }, { looks: { glass: '#445566' } });
    expect(Object.keys(body)).toEqual(['looks', 'views']);
    expect(JSON.stringify(body)).not.toMatch(/finishes|light/);
  });

  it('the object is the lenient read of the tab (odd entries gone, a deep copy), also the saved one counts through it', () => {
    const tab = { finishes: { on: true, rooms: [R('L1', 1, 2), { floor: 'L1', at: [1, 2] }] } };
    const body = sceneBody(tab);
    expect(body.finishes).toEqual(fin([R('L1', 1, 2)]));
    expect(body.finishes).not.toBe(tab.finishes);
    expect(sceneBody({}, { finishes: { on: false } })).toStrictEqual({});         // an off record is none
    expect(sceneBody({}, { light: { mode: 'dusk' } })).toStrictEqual({});
  });
});

describe('mergeScene: finishes and light', () => {
  const A = R('L1', 1, 1, { floorFinish: 'oak' }), B = R('L1', 2, 2, { wallFinish: 'white-tile' }), C = R('L2', 3, 3, { ceilingFinish: 'white-paint' });

  describe("the switch: this tab's change of `on`, else theirs'", () => {
    it('turned on here (off in the base): on, even when theirs is off; their entries are merged in', () => {
      expect(mergeScene({}, { finishes: fin() }, {}).finishes).toEqual({ on: true });
      expect(mergeScene({}, { finishes: fin([A]) }, { finishes: fin([B]) }).finishes).toEqual(fin([B, A]));
    });
    it('turned off here: off, whatever theirs has', () => {
      expect(mergeScene({ finishes: fin([A]) }, {}, { finishes: fin([A, B]) })).toStrictEqual({});
    });
    it('not changed here: theirs\' (turned off there: off; turned on there: on with their entries)', () => {
      expect(mergeScene({ finishes: fin([A]) }, { finishes: fin([A, C]) }, {})).toStrictEqual({});
      expect(mergeScene({}, {}, { finishes: fin([B]) }).finishes).toEqual(fin([B]));
    });
  });

  describe('room entries by (floor, at)', () => {
    it("the key this tab changed takes this tab's entry, the others theirs'; an entry only theirs added is kept", () => {
      const mine = { finishes: fin([{ ...A, floorFinish: 'walnut' }, B]) };           // A changed here, B as the base has it
      const theirs = { finishes: fin([A, { ...B, wallFinish: 'grey-tile' }, C]) };     // B changed there, C added there
      const merged = mergeScene({ finishes: fin([A, B]) }, mine, theirs).finishes!;
      expect(merged.rooms).toEqual([{ ...A, floorFinish: 'walnut' }, { ...B, wallFinish: 'grey-tile' }, C]);
    });
    it('removed here: removed; removed there and not touched here: removed; added in both tabs: both, theirs first (the later entry wins)', () => {
      const base = { finishes: fin([A, B]) };
      expect(mergeScene(base, { finishes: fin([B]) }, { finishes: fin([A, B, C]) }).finishes!.rooms).toEqual([B, C]);
      expect(mergeScene(base, { finishes: fin([A, B]) }, { finishes: fin([A]) }).finishes!.rooms).toEqual([A]);
      const D = R('L1', 4, 4), E = R('L2', 5, 5);
      expect(mergeScene(base, { finishes: fin([A, B, E]) }, { finishes: fin([A, B, D]) }).finishes!.rooms).toEqual([A, B, D, E]);
    });
    it('the same floor and point read twice is one key (to 1e-6); another floor or point is another', () => {
      expect(roomKeyOf(R('L1', 1, 2))).toBe(roomKeyOf(R('L1', 1.0000001, 2)));
      expect(roomKeyOf(R('L1', 1, 2))).not.toBe(roomKeyOf(R('L2', 1, 2)));
      expect(roomKeyOf(R('L1', 1, 2))).not.toBe(roomKeyOf(R('L1', 1, 2.001)));
      const merged = mergeScene({ finishes: fin([A]) }, { finishes: fin([{ ...A, at: [1.0000001, 1], floorFinish: 'walnut' }]) }, { finishes: fin([A, B]) }).finishes!;
      expect(merged.rooms).toEqual([{ ...A, at: [1.0000001, 1], floorFinish: 'walnut' }, B]);
    });
    it('at most 500 room entries, the extra dropped from the end', () => {
      const theirs = Array.from({ length: 499 }, (_, i) => R('L1', i, 0));
      const merged = mergeScene({ finishes: fin([]) }, { finishes: fin([R('L2', 0, 0), R('L2', 1, 1)]) }, { finishes: fin(theirs) }).finishes!;
      expect(merged.rooms).toHaveLength(500);
      expect(merged.rooms![499]).toEqual(R('L2', 0, 0));
    });
  });

  describe('face entries by (floor, at, n)', () => {
    const f1 = F('L1', 1, 1, 0, 1), f2 = F('L1', 1, 1, 1, 0), f3 = F('L1', 5, 5, 0, -1);
    it('the normal is part of the key: the same point with another normal is another entry', () => {
      expect(faceKeyOf(f1)).not.toBe(faceKeyOf(f2));
      expect(faceKeyOf(f1)).toBe(faceKeyOf(F('L1', 1, 1, 0.0000001, 1)));
      const merged = mergeScene({ finishes: fin([], [f1]) }, { finishes: fin([], [{ ...f1, finish: 'oak' }]) }, { finishes: fin([], [f1, f2]) }).finishes!;
      expect(merged.faces).toEqual([{ ...f1, finish: 'oak' }, f2]);
    });
    it("changed here takes this tab's, removed here is removed, added there stays, added here goes last", () => {
      const base = { finishes: fin([], [f1, f2]) };
      expect(mergeScene(base, { finishes: fin([], [f2]) }, { finishes: fin([], [f1, f2, f3]) }).finishes!.faces).toEqual([f2, f3]);
      expect(mergeScene(base, { finishes: fin([], [f1, f2, f3]) }, { finishes: fin([], [f1, f2]) }).finishes!.faces).toEqual([f1, f2, f3]);
      expect(mergeScene(base, { finishes: fin([], []) }, { finishes: fin([], [f1, f2]) }).finishes).toEqual({ on: true });
    });
    it('rooms and faces merge on their own', () => {
      const merged = mergeScene({ finishes: fin([A], [f1]) }, { finishes: fin([A, B], [f1]) }, { finishes: fin([A], [f1, f3]) }).finishes!;
      expect(merged).toEqual(fin([A, B], [f1, f3]));
    });
  });

  describe("light, whole: this tab's when it changed it, else theirs'", () => {
    const night: LightSetting = { mode: 'night', north: 10, hour: 12 };
    it("changed here: this tab's light, even when theirs changed too", () => {
      expect(mergeScene({ light: LIGHT }, { light: night }, { light: { ...LIGHT, hour: 15 } }).light).toEqual(night);
      expect(mergeScene({}, { light: night }, { light: LIGHT }).light).toEqual(night);
    });
    it("removed here (as built): none, even when theirs has one; set here with nothing there: this tab's", () => {
      expect(mergeScene({ light: LIGHT }, {}, { light: { ...LIGHT, hour: 15 } })).toStrictEqual({});
      expect(mergeScene({}, { light: night }, {}).light).toEqual(night);
    });
    it("not changed here: theirs' (changed there, set there, removed there)", () => {
      expect(mergeScene({ light: LIGHT }, { light: LIGHT }, { light: night }).light).toEqual(night);
      expect(mergeScene({}, {}, { light: night }).light).toEqual(night);
      expect(mergeScene({ light: LIGHT }, { light: LIGHT }, {})).toStrictEqual({});
    });
    it('a change below the canonical form (1e-7) is no change', () => {
      expect(mergeScene({ light: LIGHT }, { light: { ...LIGHT, north: 90.0000001 } }, { light: night }).light).toEqual(night);
    });
  });

  it('looks, views, finishes and light merge independently; nothing changed anywhere: the record as it is, the inputs not touched', () => {
    const rec = { looks: { walls: '#112233' }, views: [V('v1')], finishes: fin([A], [F('L1', 1, 1, 0, 1)]), light: LIGHT };
    const before = JSON.stringify(rec);
    const merged = mergeScene(rec, rec, rec);
    expect(merged).toEqual(rec);
    expect(merged.finishes).not.toBe(rec.finishes);
    expect(JSON.stringify(rec)).toBe(before);
    const mixed = mergeScene({ looks: { walls: '#112233' } }, { looks: { walls: '#999999' }, light: night() }, { views: [V('v1')], finishes: fin([B]) });
    expect(mixed).toEqual({ looks: { walls: '#999999' }, views: [V('v1')], finishes: fin([B]), light: night() });
    function night(): LightSetting { return { mode: 'night', north: 0, hour: 12 }; }
  });
});

// ---------------------------------------------------------------------------------- M6b: light-kind edits (the fittings' legend)
const K = (over: LightKindEdit = {}): LightKindEdit => ({ label: 'Spot', ...over });
const kinds = (o: Record<string, LightKindEdit>) => ({ lightKindEdits: o });

describe('sceneEditsOf: lightKindEdits (the viewer package\'s lightKindEditsOf)', () => {
  it('a kind key -> its edit, members label, colour, z and model in the contract\'s order; present only when a kind keeps a member', () => {
    expect(sceneEditsOf(kinds({ downlight: { z: 600, model: 'm0123456789ab', colour: '#aabbcc', label: 'Spot' } })).lightKindEdits)
      .toStrictEqual({ downlight: { label: 'Spot', colour: '#aabbcc', z: 600, model: 'm0123456789ab' } });
    expect(Object.keys(sceneEditsOf(kinds({ downlight: { z: 600, model: 'm0123456789ab', colour: '#aabbcc', label: 'Spot' } })).lightKindEdits!.downlight!))
      .toEqual(['label', 'colour', 'z', 'model']);
    for (const none of [{}, { downlight: {} }, { downlight: null }, { downlight: 'Spot' }, { downlight: [] }, { downlight: { label: '' } }]) {
      expect(sceneEditsOf(kinds(none as never))).toStrictEqual({});
    }
    for (const odd of [null, [], 'x', 5, [{ downlight: K() }]]) expect(sceneEditsOf({ lightKindEdits: odd })).toStrictEqual({});
  });

  it('a bad member is dropped and the rest kept; an entry left empty is dropped', () => {
    const raw = {
      downlight: { label: '  Warm spots  ', colour: '#AABBCC', z: 600 },                 // the colour is not lower case: dropped; the label is trimmed
      pendant: { label: 'x'.repeat(41), colour: '#ff2bd6', z: 5001 },                    // the three are bad: the entry goes
      strip: { label: 'Tape\u0007', colour: '#00ff00', z: -1 },                          // a control character; a negative height
      spot: { label: 'Spots', z: Number.NaN, model: 'm0123456789AB', extra: 1 },          // not finite; the model key not lower case; no other member
      chandelier: { label: 'x'.repeat(40), colour: '#112233', z: 5000, model: 'm0123456789ab' },   // all at their limits
      light: { z: 0 },                                                                    // 0 is a height
    };
    expect(sceneEditsOf(kinds(raw)).lightKindEdits).toStrictEqual({
      downlight: { label: 'Warm spots', z: 600 },
      strip: { colour: '#00ff00' },
      spot: { label: 'Spots' },
      chandelier: { label: 'x'.repeat(40), colour: '#112233', z: 5000, model: 'm0123456789ab' },
      light: { z: 0 },
    });
  });

  it('a deep copy, and the kind keys are not checked here (no model: the API checks what is sent)', () => {
    const raw = kinds({ downlight: { label: 'Spot' }, 'a-kind-the-model-lacks': { z: 100 } });
    const read = sceneEditsOf(raw).lightKindEdits!;
    expect(Object.keys(read)).toEqual(['downlight', 'a-kind-the-model-lacks']);
    expect(read.downlight).not.toBe(raw.lightKindEdits.downlight);
    expect(sceneEditsOf({ ...raw, looks: { walls: '#112233' }, views: [V('v1')] })).toEqual({ looks: { walls: '#112233' }, lightKindEdits: raw.lightKindEdits, views: [V('v1')] });
  });
});

describe('sceneBody: lightKindEdits (an object, an explicit null, or the key left out)', () => {
  it('the tab has some: the object; the tab has none and the saved record has some: null (the removal); neither: no key', () => {
    expect(sceneBody(kinds({ downlight: K() }))).toStrictEqual(kinds({ downlight: K() }));
    expect(sceneBody({}, kinds({ downlight: K() }))).toStrictEqual({ lightKindEdits: null });
    expect(sceneBody(kinds({ pendant: K({ z: 700 }) }), kinds({ downlight: K() }))).toStrictEqual(kinds({ pendant: K({ z: 700 }) }));   // replaces: the saved record's other kind goes with it
    expect(sceneBody({}, {})).toStrictEqual({});
    expect(sceneBody(undefined, undefined)).toStrictEqual({});
    expect(sceneBody(kinds({}), kinds({}))).toStrictEqual({});
  });

  it('it never sends {} (an empty map reads as none): the removal is the null', () => {
    expect(JSON.stringify(sceneBody(kinds({}), kinds({ downlight: K() })))).toBe('{"lightKindEdits":null}');
    expect(JSON.stringify(sceneBody(kinds({ downlight: { label: '' } }), kinds({ downlight: K() })))).toBe('{"lightKindEdits":null}');
  });

  it('with the other members: the keys in the body\'s order, and only the ones with something to say', () => {
    const body = sceneBody({ looks: { walls: '#112233' }, light: LIGHT, ...kinds({ downlight: K() }) }, { finishes: { on: true } });
    expect(Object.keys(body)).toEqual(['looks', 'finishes', 'light', 'lightKindEdits']);
    expect(body.finishes).toBeNull();
    expect(JSON.stringify(sceneBody({ looks: { walls: '#112233' } }))).not.toMatch(/lightKindEdits/);          // a body of before stays what it was
  });

  it('the object is the lenient read of the tab (a bad member and an odd entry are not sent), a deep copy', () => {
    const tab = kinds({ downlight: { label: ' Spot ', colour: 'red', z: 99999 }, pendant: { colour: '#ff2bd6' }, strip: { z: 50 } });
    const body = sceneBody(tab);
    expect(body.lightKindEdits).toStrictEqual({ downlight: { label: 'Spot' }, strip: { z: 50 } });
    expect(body.lightKindEdits!.strip).not.toBe(tab.lightKindEdits.strip);
  });
});

describe('mergeScene: lightKindEdits, per kind key (a kind\'s entry whole)', () => {
  const D = (over: LightKindEdit = {}) => K(over);
  const base = kinds({ downlight: D(), pendant: { z: 700 }, strip: { colour: '#112233' } });

  it("a kind this tab changed against the base takes this tab's entry whole, over theirs' (the later change wins within a kind)", () => {
    const mine = kinds({ downlight: D({ label: 'Mine' }), pendant: { z: 700 }, strip: { colour: '#112233' } });
    const theirs = kinds({ downlight: { colour: '#445566' }, pendant: { z: 700 }, strip: { colour: '#112233' } });
    expect(mergeScene(base, mine, theirs).lightKindEdits).toEqual({ downlight: { label: 'Mine' }, pendant: { z: 700 }, strip: { colour: '#112233' } });   // theirs' colour of the same kind is not mixed in
  });

  it("a kind this tab did not touch is theirs' (changed there, removed there, added there)", () => {
    const theirs = kinds({ downlight: D({ label: 'Theirs' }), strip: { colour: '#112233' }, spot: { z: 200 } });   // pendant removed, spot added, downlight changed
    expect(mergeScene(base, base, theirs).lightKindEdits).toEqual({ downlight: { label: 'Theirs' }, strip: { colour: '#112233' }, spot: { z: 200 } });
  });

  it('the kinds merge independently: one changed here, another elsewhere, both kept', () => {
    const mine = kinds({ downlight: D({ label: 'Mine' }), pendant: { z: 700 }, strip: { colour: '#112233' } });
    const theirs = kinds({ downlight: D(), pendant: { z: 900 }, strip: { colour: '#112233' } });
    expect(mergeScene(base, mine, theirs).lightKindEdits).toEqual({ downlight: { label: 'Mine' }, pendant: { z: 900 }, strip: { colour: '#112233' } });
  });

  it('removed here (as drawn) stays removed whatever theirs say; added here with nothing there is kept', () => {
    const mine = kinds({ pendant: { z: 700 }, strip: { colour: '#112233' }, spot: { colour: '#445566' } });      // downlight removed, spot added
    const theirs = kinds({ downlight: D({ label: 'Theirs' }), pendant: { z: 700 }, strip: { colour: '#112233' } });
    expect(mergeScene(base, mine, theirs).lightKindEdits).toEqual({ pendant: { z: 700 }, strip: { colour: '#112233' }, spot: { colour: '#445566' } });
  });

  it("every kind removed here and in theirs': no key; this tab removed all and theirs added one: theirs' one stays", () => {
    expect(mergeScene(base, {}, base)).toStrictEqual({});
    expect(mergeScene(base, {}, kinds({ ...base.lightKindEdits, spot: { z: 1 } })).lightKindEdits).toEqual({ spot: { z: 1 } });
  });

  it('a change below the canonical form (1e-7 mm) is no change; the order of the members is none', () => {
    const mine = kinds({ pendant: { z: 700.0000001 } });
    expect(mergeScene(kinds({ pendant: { z: 700 } }), mine, kinds({ pendant: { z: 900 } })).lightKindEdits).toEqual({ pendant: { z: 900 } });
    expect(mergeScene(kinds({ a: { label: 'x', z: 1 } }), kinds({ a: { z: 1, label: 'x' } }), kinds({ a: { z: 2 } })).lightKindEdits).toEqual({ a: { z: 2 } });
  });

  it('it merges beside the other members, and a kind entry is read leniently on every side (a bad member is gone)', () => {
    const merged = mergeScene(
      { ...base, looks: { walls: '#111111' } },
      { ...kinds({ downlight: { label: 'Mine', colour: 'BAD' }, pendant: { z: 700 }, strip: { colour: '#112233' } }), looks: { walls: '#999999' } },
      { ...kinds({ downlight: D(), pendant: { z: 900 }, strip: { colour: '#112233' } }), views: [V('v1')] },
    );
    expect(merged).toEqual({ looks: { walls: '#999999' }, lightKindEdits: { downlight: { label: 'Mine' }, pendant: { z: 900 }, strip: { colour: '#112233' } }, views: [V('v1')] });
  });

  it('the inputs are not touched and the result is a copy', () => {
    const rec = kinds({ downlight: D(), pendant: { z: 700 } });
    const before = JSON.stringify(rec);
    const merged = mergeScene(rec, rec, rec);
    expect(merged).toEqual(rec);
    expect(merged.lightKindEdits!.downlight).not.toBe(rec.lightKindEdits.downlight);
    expect(JSON.stringify(rec)).toBe(before);
  });
});
