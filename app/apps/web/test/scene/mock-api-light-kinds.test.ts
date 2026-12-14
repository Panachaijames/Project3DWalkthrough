// The mock API's lightKindEdits (step FV, work order M6b; mock-api/core.ts and edits.ts), as the API's fv_lights answers (M6a): a member left
// out keeps, an object replaces, an explicit null removes; the request model's own 422s first, then invalid_furniture_edits {problems, count}
// after looks, views, finishes and light (the keys against the model's `lightKinds`: a version without fittings refuses any entry); a version
// without furniture takes lightKindEdits alone; the 412's details and the offline stand-in carry them (strictIfMatch); setModelFile serves a
// model with fittings.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMockApi, type MockApi } from '../mock-api/core';
import { lightsModelFile } from './light-fixtures';

const BANK = '/api/projects/bank-sampeng/versions/2';
const SPOT = { label: 'Warm spots', colour: '#ffd98a', z: 300 };

const put = (mock: MockApi, body: unknown, path = BANK, headers: Record<string, string> = {}) =>
  mock.handle({ method: 'PUT', path: `${path}/furniture-heights`, body: JSON.stringify(body), headers });
const json = (r: { body: Buffer }) => JSON.parse(r.body.toString('utf8')) as Record<string, unknown>;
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

let model: ReturnType<typeof lightsModelFile>;
beforeAll(() => { model = lightsModelFile(); });
afterAll(() => model.remove());
const withLights = () => { const mock = createMockApi(); mock.setModelFile('bank-sampeng', 2, model.file); return mock; };

describe("the mock API's lightKindEdits: the body rule", () => {
  it('left out keeps, an object replaces, an explicit null removes; the version detail and the offline stand-in carry them', () => {
    const mock = withLights();
    expect(put(mock, { heights: {}, lightKindEdits: { downlight: SPOT } }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ lightKindEdits: { downlight: SPOT }, revision: 1 });
    expect(put(mock, { heights: {} }).status).toBe(200);                                    // a heights-only body keeps them
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toEqual({ downlight: SPOT });
    expect(json(put(mock, { heights: {}, looks: { walls: '#aabbcc' } }))).toMatchObject({ lightKindEdits: { downlight: SPOT } });   // another member: kept
    expect(mock.version('bank-sampeng', 2)!.overrides).toMatchObject({ lightKindEdits: { downlight: SPOT } });
    expect(mock.handle({ method: 'GET', path: `${BANK}/downloads/offline-html` }).body.toString('utf8')).toContain('"lightKindEdits":{"downlight":{"label":"Warm spots"');
    expect(put(mock, { heights: {}, lightKindEdits: { pendant: { z: 700 } } }).status).toBe(200);   // an object REPLACES: the downlight entry goes
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toEqual({ pendant: { z: 700 } });
    expect(json(put(mock, { heights: {}, lightKindEdits: null }))).not.toHaveProperty('lightKindEdits');   // null removes
    expect(mock.saved('bank-sampeng', 2)).not.toHaveProperty('lightKindEdits');
    expect(mock.version('bank-sampeng', 2)!.overrides).not.toHaveProperty('lightKindEdits');
    expect(mock.saved('bank-sampeng', 2).looks).toEqual({ walls: '#aabbcc' });               // the looks stay
    put(mock, { heights: {}, lightKindEdits: { strip: { z: 5 } } });
    put(mock, { heights: {}, lightKindEdits: {} });                                         // {} removes too (nothing is kept as {})
    expect(mock.saved('bank-sampeng', 2)).not.toHaveProperty('lightKindEdits');
  });

  it("stored as the API stores them: the label trimmed, the members in the contract's order, a null member left out, an entry with no member dropped", () => {
    const mock = withLights();
    expect(put(mock, {
      heights: {},
      lightKindEdits: { downlight: { z: 0, model: 'm0123456789ab', colour: '#aabbcc', label: '  Spots  ' }, pendant: { label: null, z: null }, strip: {} },
    }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toEqual({ downlight: { label: 'Spots', colour: '#aabbcc', z: 0, model: 'm0123456789ab' } });
    expect(Object.keys(mock.saved('bank-sampeng', 2).lightKindEdits!.downlight!)).toEqual(['label', 'colour', 'z', 'model']);
    expect(put(mock, { heights: {}, lightKindEdits: { pendant: {} } }).status).toBe(200);   // only empty entries: none kept
    expect(mock.saved('bank-sampeng', 2)).not.toHaveProperty('lightKindEdits');
  });

  it('setScene sets them directly, checked as a PUT checks them (the keys against the model)', () => {
    const mock = withLights();
    mock.setScene('bank-sampeng', 2, { lightKindEdits: { downlight: SPOT } });
    expect(mock.saved('bank-sampeng', 2)).toMatchObject({ lightKindEdits: { downlight: SPOT }, revision: 1 });
    expect(() => mock.setScene('bank-sampeng', 2, { lightKindEdits: { chandelier: { z: 1 } } })).toThrow(/not a kind of light fitting of this version/);
    expect(() => mock.setScene('bank-sampeng', 2, { lightKindEdits: { downlight: { z: 6000 } } })).toThrow(/lightKindEdits\.downlight\.z/);
  });
});

describe("the mock API's lightKindEdits: the request model's 422, then the rules", () => {
  it('the shape: an object of kind -> edit, an entry takes label, colour, z and model only, of the right types', () => {
    const mock = withLights();
    expect(shape(put(mock, { heights: {}, lightKindEdits: [] }))).toBe('dict_type body.lightKindEdits');
    expect(shape(put(mock, { heights: {}, lightKindEdits: 'x' }))).toBe('dict_type body.lightKindEdits');
    expect(shape(put(mock, { heights: {}, lightKindEdits: { downlight: 'Spot' } }))).toBe('model_type body.lightKindEdits.downlight');
    expect(shape(put(mock, { heights: {}, lightKindEdits: { downlight: { label: 'Spot', size: 1 } } }))).toBe('extra_forbidden body.lightKindEdits.downlight.size');
    expect(shape(put(mock, { heights: {}, lightKindEdits: { downlight: { label: 5 } } }))).toBe('string_type body.lightKindEdits.downlight.label');
    expect(shape(put(mock, { heights: {}, lightKindEdits: { downlight: { z: '5' } } }))).toBe('float_type body.lightKindEdits.downlight.z');
    expect(mock.saved('bank-sampeng', 2).revision).toBe(0);
  });

  it('the rules: label 1 - 40 characters trimmed with no control character, colour lower-case #rrggbb never the selection colour, z 0 - 5000, model m + 12 hex', () => {
    const mock = withLights();
    const bad = (e: Record<string, unknown>) => refusal(put(mock, { heights: {}, lightKindEdits: { downlight: e } }));
    expect(bad({ label: '   ' }).problems).toEqual(['lightKindEdits.downlight.label: 1 - 40 characters, no control character']);
    expect(bad({ label: 'x'.repeat(41) }).problems[0]).toMatch(/label/);
    expect(bad({ label: 'a\u0007b' }).problems[0]).toMatch(/label/);
    expect(bad({ colour: '#AABBCC' }).problems[0]).toMatch(/colour/);
    expect(bad({ colour: '#ff2bd6' }).problems[0]).toMatch(/colour/);
    expect(bad({ colour: 'red' }).problems[0]).toMatch(/colour/);
    expect(bad({ z: -1 }).problems[0]).toMatch(/\.z: not a number from 0 up to 5000 mm/);
    expect(bad({ z: 5001 }).problems[0]).toMatch(/\.z/);
    expect(bad({ model: 'm0123456789AB' }).problems[0]).toMatch(/model/);
    expect(bad({ model: 'x0123456789ab' }).problems[0]).toMatch(/model/);
    const many = refusal(put(mock, { heights: {}, lightKindEdits: { downlight: { label: '', colour: 'x', z: -2 } } }));
    expect([many.status, many.code, many.count]).toEqual([422, 'invalid_furniture_edits', 3]);
    expect(many.message).toBe('the light kind edits do not pass: lightKindEdits.downlight.label: 1 - 40 characters, no control character; '
      + 'lightKindEdits.downlight.colour: not a lower-case #rrggbb (and not the selection colour); lightKindEdits.downlight.z: not a number from 0 up to 5000 mm');
    const ok = put(mock, { heights: {}, lightKindEdits: { downlight: { label: 'x'.repeat(40), colour: '#112233', z: 5000, model: 'm0123456789ab' }, pendant: { z: 0 } } });
    expect(ok.status).toBe(200);                                                              // the limits are inclusive
    expect(mock.saved('bank-sampeng', 2).revision).toBe(1);                                    // a refusal saved nothing
  });

  it('only a key of the version model\'s lightKinds; a version without fittings refuses any entry', () => {
    const mock = withLights();
    expect(refusal(put(mock, { heights: {}, lightKindEdits: { chandelier: { z: 1 }, downlight: { z: 1 } } })).problems)
      .toEqual(['lightKindEdits.chandelier: not a kind of light fitting of this version']);
    const bank = createMockApi();                                                              // the bank model has none
    expect(refusal(put(bank, { heights: {}, lightKindEdits: { downlight: { z: 1 } } })).problems)
      .toEqual(['lightKindEdits.downlight: not a kind of light fitting of this version']);
    expect(put(bank, { heights: {}, lightKindEdits: null }).status).toBe(200);                 // a null removes what is not there: fine
    expect(put(bank, { heights: {}, lightKindEdits: {} }).status).toBe(200);
  });

  it('after looks, views, finishes and light (each its own 422); nothing is saved when one is refused', () => {
    const mock = withLights();
    const r = refusal(put(mock, { heights: {}, looks: { walls: '#abc' }, lightKindEdits: { chandelier: { z: 1 } } }));
    expect(r.message).toMatch(/^the looks do not pass/);
    const l = refusal(put(mock, { heights: {}, light: { mode: 'day', north: 400, hour: 12 }, lightKindEdits: { chandelier: { z: 1 } } }));
    expect(l.message).toMatch(/^the light values do not pass/);
    expect(mock.saved('bank-sampeng', 2).revision).toBe(0);
  });

  it('a version without furniture takes lightKindEdits alone (an object or an explicit null); any other body is still 404 no_furniture', () => {
    const NONE = '/api/projects/bank-sampeng/versions/1';
    const code = (r: { body: Buffer }) => (json(r) as { error?: { code: string } }).error?.code;
    const file = lightsModelFile({ noFurniture: true });
    try {
      const mock = createMockApi();
      mock.setModelFile('bank-sampeng', 1, file.file);
      expect(mock.version('bank-sampeng', 1)!.hasFurniture).toBe(false);
      expect(code(put(mock, { heights: {}, pieceEdits: { x: { removed: true } }, lightKindEdits: { downlight: SPOT } }, NONE))).toBe('no_furniture');
      expect(code(put(mock, { heights: { table: 600 }, lightKindEdits: { downlight: SPOT } }, NONE))).toBe('no_furniture');
      expect(mock.saved('bank-sampeng', 1).revision).toBe(0);
      expect(put(mock, { heights: {}, lightKindEdits: { downlight: SPOT } }, NONE).status).toBe(200);
      expect(mock.version('bank-sampeng', 1)!.overrides).toMatchObject({ lightKindEdits: { downlight: SPOT }, revision: 1 });
      expect(put(mock, { heights: {}, lightKindEdits: { chandelier: { z: 1 } } }, NONE).status).toBe(422);     // the keys are the model's even here
      expect(put(mock, { heights: {}, lightKindEdits: null }, NONE).status).toBe(200);                          // the null form is a scene-only body too
      expect(mock.saved('bank-sampeng', 1)).not.toHaveProperty('lightKindEdits');
    } finally { file.remove(); }
  });
});

describe("the mock API's lightKindEdits: the 412's details (strictIfMatch)", () => {
  it('a stale If-Match answers 412 with the live record, lightKindEdits included', () => {
    const mock = withLights();
    mock.strictIfMatch = true;
    mock.setScene('bank-sampeng', 2, { lightKindEdits: { downlight: SPOT } });                // revision 1
    const r = put(mock, { heights: {}, lightKindEdits: { pendant: { z: 1 } } }, BANK, { 'if-match': '"0"' });
    expect(r.status).toBe(412);
    const e = (json(r) as { error: { code: string; details: Record<string, unknown> } }).error;
    expect(e.code).toBe('revision_conflict');
    expect(e.details).toMatchObject({ revision: 1, lightKindEdits: { downlight: SPOT } });
    expect(mock.saved('bank-sampeng', 2).lightKindEdits).toEqual({ downlight: SPOT });         // nothing was saved
  });
});

describe('setModelFile', () => {
  it('serves the model with fittings (the raw route, the stamp), and null puts the fixture back', () => {
    const mock = createMockApi();
    const before = mock.version('bank-sampeng', 2)!.stamp;
    mock.setModelFile('bank-sampeng', 2, model.file);
    const served = JSON.parse(mock.handle({ method: 'GET', path: `${BANK}/model` }).body.toString('utf8')) as { lights?: unknown[]; lightKinds?: { key: string }[] };
    expect(served.lights).toHaveLength(5);
    expect(served.lightKinds?.map(k => k.key)).toEqual(['downlight', 'pendant', 'strip']);
    expect(mock.version('bank-sampeng', 2)!.stamp).not.toBe(before);
    mock.setModelFile('bank-sampeng', 2, null);
    expect(mock.version('bank-sampeng', 2)!.stamp).toBe(before);
    expect(createMockApi().version('bank-sampeng', 2)!.stamp).toBe(before);                    // another mock never saw it
  });
});
