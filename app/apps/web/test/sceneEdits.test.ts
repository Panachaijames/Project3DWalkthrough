// The scene edits of a version (step FV, docs/fv/FV-DESIGN.md FV-4, FV-5; work order M2b; lib/sceneEdits.ts): the lenient
// read, the PUT's scene members (sceneBody), the 412 merge (mergeScene: looks per group, views per id), the canonical
// comparison and the viewer's edits with this module's two members replaced.
import type { SavedView } from '@walkthrough/viewer';
import { describe, expect, it } from 'vitest';
import { hasScene, LOOK_GROUPS, mergeScene, overScene, sameScene, sceneBody, sceneEditsOf, viewOf } from '@/lib/sceneEdits';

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

  it('each key present only when not empty; anything that is not an object gives {}; the other members are not read', () => {
    expect(sceneEditsOf({ looks: {}, views: [] })).toStrictEqual({});
    expect(sceneEditsOf({ looks: { walls: 'red' }, views: [{}] })).toStrictEqual({});
    for (const odd of [null, undefined, 3, 'x', [], [V('v1')]]) expect(sceneEditsOf(odd)).toStrictEqual({});
    expect(sceneEditsOf({ finishes: { on: true }, light: { mode: 'day', north: 0, hour: 12 }, lightKindEdits: { a: { label: 'x' } }, heights: { a: 1 } })).toStrictEqual({});
    expect(sceneEditsOf({ looks: { walls: '#112233' } })).toStrictEqual({ looks: { walls: '#112233' } });
    expect(sceneEditsOf({ looks: null, views: null })).toStrictEqual({});
    expect([hasScene({}), hasScene({ looks: { walls: '#112233' } }), hasScene({ views: [V('v1')] }), hasScene({ views: [] })]).toEqual([false, true, true, false]);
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
    expect(sameScene({ finishes: { on: true } }, {})).toBe(true);                                      // not this module's members
  });

  it("overScene: the viewer's own members other than looks and views stay; looks and views are replaced (or taken away)", () => {
    const viewer = { looks: { walls: '#111111' }, views: [V('v1')], finishes: { on: true }, light: { mode: 'night', north: 0, hour: 12 } };
    expect(overScene(viewer, { looks: { glass: '#222222' } })).toEqual({ finishes: { on: true }, light: { mode: 'night', north: 0, hour: 12 }, looks: { glass: '#222222' } });
    expect(overScene(viewer, {})).toEqual({ finishes: { on: true }, light: { mode: 'night', north: 0, hour: 12 } });
    expect(overScene(undefined, { views: [V('v1')] })).toEqual({ views: [V('v1')] });
    expect(overScene(null, {})).toEqual({});
  });
});
