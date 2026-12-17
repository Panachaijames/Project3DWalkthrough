// The mock API's finishes, light and finish surfaces (step FV, work order M3c; mock-api/core.ts and edits.ts), as the API's
// fv_scene.canonical_finishes / canonical_light and getFinishSurfaces answer (M3b): a member left out keeps, an object replaces,
// an explicit null removes; the request model's own 422s first, then invalid_furniture_edits {problems, count} after looks and views;
// a version without furniture takes finishes and light alone; the 412's details carry them (strictIfMatch); the surfaces route.
import { describe, expect, it } from 'vitest';
import { createMockApi, type MockApi } from '../mock-api/core';
import { SURFACES } from './finish-fixtures';

const BANK = '/api/projects/bank-sampeng/versions/2';
const ROOM = { floor: 'L1', at: [3, 1.5], floorFinish: 'oak' };
const FINISHES = { on: true, rooms: [ROOM], faces: [{ floor: 'L1', at: [3, 0.003], n: [0, 1], finish: 'grey-tile' }] };
const LIGHT = { mode: 'day', north: 30, hour: 9.25, shadows: true };

const put = (mock: MockApi, body: unknown, path = BANK, headers: Record<string, string> = {}) =>
  mock.handle({ method: 'PUT', path: `${path}/furniture-heights`, body: JSON.stringify(body), headers });
const json = (r: { body: Buffer }) => JSON.parse(r.body.toString('utf8')) as Record<string, unknown>;
/** The first problem type of FastAPI's own 422. */
const shape = (r: { status: number; body: Buffer }) => {
  expect(r.status).toBe(422);
  const j = json(r) as { detail?: { type: string; loc: (string | number)[] }[]; error?: unknown };
  expect(j.error).toBeUndefined();
  return `${j.detail?.[0]?.type} ${j.detail?.[0]?.loc.join('.')}`;
};
const refusal = (r: { status: number; body: Buffer }) => {
  const e = (json(r) as { error: { code: string; message: string; details: { problems: string[]; count: number } } }).error;
  return { status: r.status, code: e.code, message: e.message, problems: e.details.problems, count: e.details.count };
};

describe("the mock API's finishes and light: the body rule", () => {
  it('left out keeps, an object replaces, an explicit null removes; the version detail and the offline stand-in carry them', () => {
    const mock = createMockApi();
    expect(put(mock, { heights: {}, finishes: FINISHES, light: LIGHT }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ finishes: FINISHES, light: LIGHT, revision: 1 });
    expect(put(mock, { heights: {} }).status).toBe(200);                         // a heights-only body keeps both
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ finishes: FINISHES, light: LIGHT, revision: 2 });
    expect(mock.version('bank-sampeng', 2)!.overrides).toMatchObject({ finishes: FINISHES, light: LIGHT });
    expect(json(put(mock, { heights: {}, looks: { walls: '#aabbcc' } }))).toMatchObject({ finishes: FINISHES, light: LIGHT });   // another member: both kept
    const offline = mock.handle({ method: 'GET', path: `${BANK}/downloads/offline-html` }).body.toString('utf8');
    expect(offline).toContain('"finishes":{"on":true');
    expect(offline).toContain('"light":{"mode":"day"');
    expect(put(mock, { heights: {}, light: { mode: 'night', north: 0, hour: 12 } }).status).toBe(200);   // an object replaces
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ finishes: FINISHES, light: { mode: 'night', north: 0, hour: 12 } });
    expect(mock.saved('bank-sampeng', 2).light).not.toHaveProperty('shadows');
    expect(put(mock, { heights: {}, finishes: null }).status).toBe(200);          // null REMOVES (looks and views treat null as left out)
    expect(mock.saved('bank-sampeng', 2)).not.toHaveProperty('finishes');
    expect(mock.saved('bank-sampeng', 2).light).toBeDefined();
    expect(json(put(mock, { heights: {}, light: null }))).not.toHaveProperty('light');
    expect(mock.saved('bank-sampeng', 2)).not.toHaveProperty('light');
    expect(mock.version('bank-sampeng', 2)!.overrides).not.toHaveProperty('finishes');
    expect(mock.saved('bank-sampeng', 2).looks).toEqual({ walls: '#aabbcc' });     // the looks stay
  });

  it('stored as the API stores them: rooms and faces left out when empty, the members in the contract\'s order', () => {
    const mock = createMockApi();
    put(mock, { heights: {}, finishes: { on: true, rooms: [], faces: [] }, light: { shadows: true, hour: 8, north: 359.99, mode: 'day' } });
    expect(mock.saved('bank-sampeng', 2).finishes).toEqual({ on: true });
    expect(Object.keys(mock.saved('bank-sampeng', 2).light!)).toEqual(['mode', 'north', 'hour', 'shadows']);
    put(mock, { heights: {}, light: { mode: 'night', north: 0, hour: 12, shadows: null } });
    expect(mock.saved('bank-sampeng', 2).light).toEqual({ mode: 'night', north: 0, hour: 12 });
  });

  it('setScene sets them directly, checked as a PUT checks them', () => {
    const mock = createMockApi();
    mock.setScene('bank-sampeng', 2, { finishes: FINISHES as never, light: LIGHT as never });
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ finishes: FINISHES, light: LIGHT, revision: 1 });
    expect(() => mock.setScene('bank-sampeng', 2, { light: { mode: 'day', north: 361, hour: 12 } })).toThrow(/light\.north/);
    expect(() => mock.setScene('bank-sampeng', 2, { finishes: { on: true, rooms: [{ floor: 'L1', at: [0, 0], floorFinish: 'nope' }] } as never })).toThrow(/not a finish of the library/);
  });
});

describe("the mock API's finishes and light: what is refused", () => {
  it('the request model first (FastAPI\'s 422): `on` must be true, no other member, the types, the light\'s mode and tick', () => {
    const mock = createMockApi();
    expect(shape(put(mock, { heights: {}, finishes: { on: false } }))).toBe('literal_error body.finishes.on');
    expect(shape(put(mock, { heights: {}, finishes: {} }))).toBe('missing body.finishes.on');
    expect(shape(put(mock, { heights: {}, finishes: { on: true, extra: 1 } }))).toBe('extra_forbidden body.finishes.extra');
    expect(shape(put(mock, { heights: {}, finishes: { on: true, rooms: [{ floor: 'L1', at: [1] }] } }))).toBe('missing body.finishes.rooms.0.at');
    expect(shape(put(mock, { heights: {}, finishes: { on: true, rooms: [{ floor: 'L1', at: [1, 2], wall: 'oak' }] } }))).toBe('extra_forbidden body.finishes.rooms.0.wall');
    expect(shape(put(mock, { heights: {}, finishes: { on: true, faces: [{ floor: 'L1', at: [1, 2], n: [0, 1] }] } }))).toBe('missing body.finishes.faces.0.finish');
    expect(shape(put(mock, { heights: {}, finishes: 'on' }))).toBe('model_type body.finishes');
    expect(shape(put(mock, { heights: {}, light: { mode: 'dusk', north: 0, hour: 12 } }))).toBe('literal_error body.light.mode');
    expect(shape(put(mock, { heights: {}, light: { mode: 'day', north: 0 } }))).toBe('missing body.light.hour');
    expect(shape(put(mock, { heights: {}, light: { mode: 'day', north: '0', hour: 12 } }))).toBe('float_type body.light.north');
    expect(shape(put(mock, { heights: {}, light: { mode: 'day', north: 0, hour: 12, shadows: false } }))).toBe('literal_error body.light.shadows');
    expect(shape(put(mock, { heights: {}, light: { mode: 'day', north: 0, hour: 12, sky: 'blue' } }))).toBe('extra_forbidden body.light.sky');
    expect(mock.saved('bank-sampeng', 2).revision).toBe(0);
  });

  it('finishes: a key the library lacks, an entry naming no finish, a floor the version lacks, a normal that is not unit length: invalid_furniture_edits with every problem counted', () => {
    const mock = createMockApi();
    const r = refusal(put(mock, {
      heights: {},
      finishes: {
        on: true,
        rooms: [{ floor: 'L1', at: [1, 1], floorFinish: 'nope' }, { floor: 'L1', at: [1, 1] }, { floor: 'L9', at: [1, 1], wallFinish: 'oak' }],
        faces: [{ floor: 'L1', at: [1, 1], n: [0, 3], finish: 'oak' }, { floor: 'L1', at: [1, 1], n: [0, 1], finish: 'nope' }],
      },
    }));
    expect(r).toMatchObject({ status: 422, code: 'invalid_furniture_edits', count: 5 });
    expect(r.message).toMatch(/^the finishes do not pass: /);
    expect(r.problems).toEqual([
      'finishes.rooms[0].floorFinish: not a finish of the library',
      'finishes.rooms[1]: names no finish: leave the entry out',
      'finishes.rooms[2].floor: not a floor of this version',
      'finishes.faces[0].n: not a normal of length 0.9 - 1.1',
      'finishes.faces[1].finish: not a finish of the library',
    ]);
    expect(mock.saved('bank-sampeng', 2).revision).toBe(0);                      // nothing was stored
  });

  it('at most 500 room entries and 1,000 feature walls; exactly that many pass', () => {
    const mock = createMockApi();
    const rooms = (n: number) => Array.from({ length: n }, (_, i) => ({ floor: 'L1', at: [i, 0], floorFinish: 'oak' }));
    const faces = (n: number) => Array.from({ length: n }, (_, i) => ({ floor: 'L1', at: [i, 0], n: [0, 1], finish: 'oak' }));
    expect(refusal(put(mock, { heights: {}, finishes: { on: true, rooms: rooms(501) } })).problems).toEqual(['finishes.rooms: more than 500 rooms (501)']);
    expect(refusal(put(mock, { heights: {}, finishes: { on: true, faces: faces(1001) } })).problems).toEqual(['finishes.faces: more than 1,000 faces (1,001)']);
    expect(put(mock, { heights: {}, finishes: { on: true, rooms: rooms(500), faces: faces(1000) } }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2).finishes!.rooms).toHaveLength(500);
  });

  it('light: north 0 up to 360, hour 6 to 18 in whole quarters; the edges pass', () => {
    const mock = createMockApi();
    const bad = (over: Record<string, unknown>) => refusal(put(mock, { heights: {}, light: { mode: 'day', north: 0, hour: 12, ...over } }));
    for (const [over, fragment] of [
      [{ north: 360 }, 'light.north'], [{ north: -0.01 }, 'light.north'], [{ hour: 5.75 }, 'light.hour'], [{ hour: 18.25 }, 'light.hour'], [{ hour: 9.1 }, 'light.hour'],
    ] as [Record<string, unknown>, string][]) {
      const r = bad(over);
      expect(r, JSON.stringify(over)).toMatchObject({ status: 422, code: 'invalid_furniture_edits' });
      expect(r.message, JSON.stringify(over)).toMatch(/^the light values do not pass/);
      expect(r.problems.join(' | '), JSON.stringify(over)).toContain(fragment);
    }
    expect(put(mock, { heights: {}, light: { mode: 'night', north: 359.99, hour: 6 } }).status).toBe(200);
    expect(put(mock, { heights: {}, light: { mode: 'day', north: 0, hour: 18, shadows: true } }).status).toBe(200);
  });

  it('looks, then views, then finishes, then light are raised; the furniture record is checked before all of them', () => {
    const mock = createMockApi();
    const both = (extra: Record<string, unknown>) => refusal(put(mock, { heights: {}, finishes: { on: true, rooms: [{ floor: 'L1', at: [1, 1], floorFinish: 'nope' }] }, light: { mode: 'day', north: 400, hour: 12 }, ...extra }));
    expect(both({}).message).toMatch(/^the finishes do not pass/);
    expect(both({ looks: { walls: 'red' } }).message).toMatch(/^the looks do not pass/);
    const fine = refusal(put(mock, { heights: {}, light: { mode: 'day', north: 400, hour: 12 } }));
    expect(fine.message).toMatch(/^the light values do not pass/);
    const kind = refusal(put(mock, { heights: {}, pieceEdits: {}, kindEdits: { nope: { label: 'x' } }, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {}, light: { mode: 'day', north: 400, hour: 12 } }));
    expect(kind.message).toMatch(/^The furniture edits are not valid/);
  });

  it('the finish keys are the library\'s NOW: a finish deleted from the library is refused as a NEW key, but the saved record is not rechecked by a PUT that does not send it', () => {
    const mock = createMockApi();
    expect(put(mock, { heights: {}, finishes: { on: true, rooms: [ROOM] } }).status).toBe(200);
    mock.library.materials(mock.library.materials().filter(m => m.key !== 'oak'));
    expect(put(mock, { heights: {} }).status).toBe(200);                         // left out: kept as it is
    expect(mock.saved('bank-sampeng', 2).finishes).toEqual({ on: true, rooms: [ROOM] });
    expect(put(mock, { heights: {}, finishes: { on: true, rooms: [ROOM] } }).status).toBe(200);   // FVR R3-6: sent again as saved: kept (it was a 422)
    const fresh = { ...ROOM, floorFinish: 'walnut', at: [8, 8] };                                // a finish the library has lost that the record does not hold
    mock.library.materials(mock.library.materials().filter(m => m.key !== 'walnut'));
    expect(refusal(put(mock, { heights: {}, finishes: { on: true, rooms: [ROOM, fresh] } })).problems).toEqual(['finishes.rooms[1].floorFinish: not a finish of the library']);
  });

  // FVR R3-6 (mirrors the API's FVR R1-3: fv_scene.canonical_finishes `kept_keys`): a version that holds a finish the library has
  // lost since keeps saving: a PUT may name a key the version's saved finishes already name, so a PUT after a light change, a new
  // view or one more room does not 422. A new unknown key is still refused.
  it('FVR R3-6: a PUT may keep a finish key the library no longer has when the version\'s saved finishes already name it; a new unknown key is still refused', () => {
    const mock = createMockApi();
    const FACE = FINISHES.faces[0]!;
    expect(put(mock, { heights: {}, finishes: FINISHES }).status).toBe(200);
    mock.library.materials(mock.library.materials().filter(m => m.key !== 'oak' && m.key !== 'grey-tile'));
    expect(put(mock, { heights: {}, finishes: FINISHES, light: LIGHT }).status).toBe(200);          // the same finishes and a light change
    const more = { ...FINISHES, rooms: [ROOM, { floor: 'L1', at: [9, 9], floorFinish: 'oak' }] };     // one more room with a kept key
    expect(put(mock, { heights: {}, finishes: more }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2).finishes!.rooms).toHaveLength(2);
    const bad = refusal(put(mock, { heights: {}, finishes: { ...more, faces: [FACE, { ...FACE, at: [4, 0.003], finish: 'never-existed' }] } }));
    expect(bad.problems).toEqual(['finishes.faces[1].finish: not a finish of the library']);          // the kept keys do not open the library to others
    expect(refusal(put(mock, { heights: {}, finishes: { on: true, rooms: [ROOM] } }, '/api/projects/bank-sampeng/versions/1')).count).toBe(1);   // another version's saved keys do not count
    const fresh = createMockApi();
    expect(put(fresh, { heights: {}, finishes: FINISHES }).status).toBe(200);                          // a key the version never held, deleted since: refused
    fresh.library.materials(fresh.library.materials().filter(m => m.key !== 'walnut'));
    expect(refusal(put(fresh, { heights: {}, finishes: { ...FINISHES, rooms: [{ ...ROOM, floorFinish: 'walnut' }] } })).count).toBe(1);
  });
});

describe("the mock API's finishes and light: a version without furniture", () => {
  const NONE = '/api/projects/bank-sampeng/versions/1';
  const code = (r: { body: Buffer }) => (json(r) as { error?: { code: string } }).error?.code;

  it('takes a body whose only scene members are finishes or light (an object, or an explicit null); any other body is 404 no_furniture', () => {
    const mock = createMockApi();
    expect(mock.version('bank-sampeng', 1)!.hasFurniture).toBe(false);
    for (const body of [{ heights: {} }, { heights: { table: 600 }, light: LIGHT }, { heights: {}, pieceEdits: { x: { removed: true } }, finishes: FINISHES },
      { heights: {}, kindEdits: { a: { label: 'x' } }, light: LIGHT }, { heights: {}, modelChoices: { kinds: { seat: 'box' } }, light: LIGHT }]) {
      expect(code(put(mock, body, NONE)), JSON.stringify(body)).toBe('no_furniture');
    }
    expect(mock.saved('bank-sampeng', 1).revision).toBe(0);
    expect(put(mock, { heights: {}, light: LIGHT }, NONE).status).toBe(200);
    expect(put(mock, { heights: {}, finishes: FINISHES }, NONE).status).toBe(200);
    expect(mock.version('bank-sampeng', 1)!.overrides).toMatchObject({ finishes: FINISHES, light: LIGHT, revision: 2 });
    expect(put(mock, { heights: {}, finishes: null }, NONE).status).toBe(200);          // the null forms are scene-only bodies too
    expect(put(mock, { heights: {}, light: null }, NONE).status).toBe(200);
    expect(mock.saved('bank-sampeng', 1)).not.toHaveProperty('finishes');
    expect(mock.saved('bank-sampeng', 1)).not.toHaveProperty('light');
    expect(put(mock, { heights: {}, pieceEdits: {}, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {}, light: LIGHT }, NONE).status).toBe(200);
    expect(put(mock, { heights: {}, light: { mode: 'day', north: 361, hour: 12 } }, NONE).status).toBe(422);
    expect(put(mock, { heights: {}, finishes: { on: true, rooms: [{ floor: 'nowhere', at: [0, 0], floorFinish: 'oak' }] } }, NONE).status).toBe(422);
  });
});

describe("the mock API's 412 (strictIfMatch) and finish surfaces", () => {
  it('a stale If-Match is 412 revision_conflict with the live record, finishes and light among its details; off by default', () => {
    const mock = createMockApi();
    put(mock, { heights: {}, finishes: FINISHES, light: LIGHT });                            // revision 1
    expect(put(mock, { heights: {} }, BANK, { 'if-match': '"0"' }).status).toBe(200);        // default: no 412 (the mock reads If-Match only for an id the record once held)
    mock.strictIfMatch = true;
    const r = put(mock, { heights: {}, light: { mode: 'night', north: 0, hour: 12 } }, BANK, { 'if-match': '"1"' });
    expect(r.status).toBe(412);
    const e = (json(r) as { error: { code: string; details: Record<string, unknown> } }).error;
    expect(e.code).toBe('revision_conflict');
    expect(e.details).toMatchObject({ revision: 2, finishes: FINISHES, light: LIGHT });
    expect(mock.saved('bank-sampeng', 2).light).toEqual(LIGHT);                              // nothing was stored
    expect(put(mock, { heights: {} }, BANK, { 'if-match': '"2"' }).status).toBe(200);        // the right one passes
    expect(put(mock, { heights: {} }).status).toBe(200);                                     // no If-Match: last write wins
    mock.strictIfMatch = false;
    expect(put(mock, { heights: {} }, BANK, { 'if-match': '"0"' }).status).toBe(200);
  });

  it('a version without furniture answers 412 too (the API checks the revision before the scene-only rule)', () => {
    const mock = createMockApi();
    mock.strictIfMatch = true;
    const NONE = '/api/projects/bank-sampeng/versions/1';
    expect(put(mock, { heights: {}, light: LIGHT }, NONE, { 'if-match': '"3"' }).status).toBe(412);
    expect(put(mock, { heights: {}, light: LIGHT }, NONE, { 'if-match': '"0"' }).status).toBe(200);
  });

  it('getFinishSurfaces: 404 no_rooms until a test sets surfaces; 200 with what was set (a copy); setSurfaces(null) takes them away', () => {
    const mock = createMockApi();
    const get = (path = BANK) => mock.handle({ method: 'GET', path: `${path}/finish-surfaces` });
    const none = get();
    expect(none.status).toBe(404);
    expect((json(none) as { error: { code: string } }).error.code).toBe('no_rooms');
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    const ok = get();
    expect(ok.status).toBe(200);
    expect(json(ok)).toEqual(SURFACES as never);
    expect(get('/api/projects/bank-sampeng/versions/1').status).toBe(404);                  // per version
    mock.setSurfaces('bank-sampeng', 2, null);
    expect(get().status).toBe(404);
  });
});
