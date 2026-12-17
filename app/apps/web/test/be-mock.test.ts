// Step BE (docs/boxes/BE-DESIGN.md BE-7, BE-11.3 "Doubles"; the staff-app step BE3): the mock API stands for the API's
// furniture PUT, its 3ds Max download and readMaxSend closely enough for the page flow: the Send additions B are the API's
// own (the bank's v2 download with nothing saved is the early script the 3D team has, byte for byte), the PUT keeps every
// furniture edit with the body rule of an older tab, refuses what the API refuses, and the Send reader reads the
// fixtures of fixtures/boxes/max-send/.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MaxSendAnswer } from '@/api/generated/types.gen';
import { createMockApi, type MockApi } from './mock-api/core';
import { APP_DIR, FIXTURES_DIR } from './mock-api/fixtures';

const BANK = '/api/projects/bank-sampeng/versions/2';
const sendFile = (name: string) => JSON.parse(readFileSync(path.join(FIXTURES_DIR, 'boxes', 'max-send', name), 'utf8')) as Record<string, unknown>;
const put = (mock: MockApi, body: unknown) => mock.handle({ method: 'PUT', path: `${BANK}/furniture-heights`, body: JSON.stringify(body) });
const post = (mock: MockApi, body: unknown) => mock.handle({ method: 'POST', path: `${BANK}/furniture-max-send`, body: JSON.stringify(body) });
const jsonOf = <T>(r: { body: Buffer }) => JSON.parse(r.body.toString('utf8')) as T;
const R = { removed: true } as const;

describe('the mock API: the 3ds Max download carries the Send additions (B)', () => {
  it("the bank's v2 with nothing saved is the early script for the 3D team, byte for byte (docs/boxes/for-3d-team)", () => {
    const mock = createMockApi();
    const r = mock.handle({ method: 'GET', path: `${BANK}/downloads/max-script` });
    expect(r.status).toBe(200);
    const early = readFileSync(path.join(APP_DIR, 'docs', 'boxes', 'for-3d-team', 'Bangkok_Bank_Sampeng_v2_SEND_TEST.ms'));
    expect(r.body.equals(early)).toBe(true);
    // every stored line kept, in order
    const stored = readFileSync(mock.source('bank-sampeng', 2)!.maxScript!.file, 'latin1').split('\r\n');
    const got = r.body.toString('latin1').split('\r\n');
    let i = 0;
    for (const line of got) if (line === stored[i]) i++;
    expect(i).toBe(stored.length);
  });

  it('every seeded version with furniture and a 3ds Max script gets B (its identity, ASCII, CRLF); one without furniture does not', () => {
    const mock = createMockApi();
    let n = 0;
    for (const p of mock.list()) {
      for (const v of mock.project(p.id)!.versions) {
        const d = mock.version(p.id, v.version)!;
        if (!d.downloads.maxScript) continue;
        const r = mock.handle({ method: 'GET', path: d.downloads.maxScript.url });
        expect(r.status, `${p.id} v${v.version}`).toBe(200);
        const t = r.body.toString('latin1');
        expect(t.includes('button wtSend "Send to walkthrough..." width:300'), `${p.id} v${v.version}`).toBe(d.hasFurniture);
        if (!d.hasFurniture) continue;
        n++;
        expect(t).toContain(`#("${p.id}", ${v.version}, "${d.modelSha1}", "${d.stamp}")`);
        expect(/[^\x00-\x7f]/.test(t), p.id).toBe(false);
        expect(t.replace(/\r\n/g, '').includes('\n'), p.id).toBe(false);
      }
    }
    expect(n).toBe(3);                                                  // the bank's v2, the suite, the hotel
  });

  it('with deleted boxes: B, then BX\'s filter; with any other edit or a saved height: no golden (500)', () => {
    const mock = createMockApi();
    mock.setSaved('bank-sampeng', 2, {}, { 'L1-table-005': R });
    const r = mock.handle({ method: 'GET', path: `${BANK}/downloads/max-script` });
    expect(r.status).toBe(200);
    const text = r.body.toString('latin1');
    expect(text.split('\r\n')[2]).toMatch(/^-- 2 furniture boxes deleted in the walkthrough app are left out: /);
    expect(text).toContain('button wtSend "Send to walkthrough..." width:300');
    mock.setSaved('bank-sampeng', 2, { table: 600 });
    expect(mock.handle({ method: 'GET', path: `${BANK}/downloads/max-script` }).status).toBe(500);
    mock.setSaved('bank-sampeng', 2, {}, {}, { kindEdits: { seat: { label: 'Seat back' } } });
    expect(jsonOf<{ error: { code: string } }>(mock.handle({ method: 'GET', path: `${BANK}/downloads/max-script` })).error.code).toBe('mock_no_golden');
    expect(mock.handle({ method: 'GET', path: `${BANK}/downloads/furniture-csv` }).status).toBe(500);
    // a version without furniture: as stored
    const v1 = mock.handle({ method: 'GET', path: '/api/projects/bank-sampeng/versions/1/downloads/max-script' });
    expect(v1.body.equals(readFileSync(mock.source('bank-sampeng', 1)!.maxScript!.file))).toBe(true);
  });
});

describe('the mock API: the furniture PUT (step BE)', () => {
  it('keeps every edit, normalised, each key only when not empty; heights of added kinds are taken', () => {
    const mock = createMockApi();
    const r = put(mock, {
      heights: { 'custom-1': 1100 },
      pieceEdits: { 'L1-seat-004': { kind: 'custom-1', name: '  Manager\'s chair ', place: { x: 5.6124, y: -4.98, rot: 270, w: 0.6, d: 0.62 } }, 'L1-atm-001': { kind: 'atm' } },
      kindEdits: { computer: { label: 'Seat back' }, seat: { colour: '#c0392b' } },
      addedKinds: [{ key: 'custom-1', label: "Manager's chair", colour: '#16a085', height: 1000, base: 0, onTop: false, support: false, blocks: true }],
      addedBoxes: [{ id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7.1, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' }],
      lastAdded: {}, maxScenes: {},
    });
    expect(r.status).toBe(200);
    const a = jsonOf<Record<string, unknown>>(r);
    expect(a.heights).toEqual({ 'custom-1': 1100 });
    expect(a.pieceEdits).toEqual({ 'L1-seat-004': { kind: 'custom-1', name: "Manager's chair", place: { x: 5.612, y: -4.98, rot: 0, w: 0.62, d: 0.6 } } });
    expect(a.kindEdits).toEqual({ computer: { label: 'Seat back' }, seat: { colour: '#c0392b' } });
    expect(a.lastAdded).toEqual({ 'L1-seat': 901, custom: 1 });
    expect(a).not.toHaveProperty('maxScenes');
    expect(JSON.stringify(a)).not.toContain('null,');                // no nulls in the record
  });

  it("the body rule: an older tab's {heights, pieceEdits} sets and clears removed only; kinds, names, places and the five keys stay", () => {
    const mock = createMockApi();
    mock.setSaved('bank-sampeng', 2, {}, { 'L1-seat-004': { name: 'Mollie', removed: true } }, { addedBoxes: [{ id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' }] });
    const r = put(mock, { heights: {}, pieceEdits: { 'L1-atm-001': R } });
    const a = jsonOf<Record<string, unknown>>(r);
    expect(a.pieceEdits).toEqual({ 'L1-atm-001': R, 'L1-seat-004': { name: 'Mollie' } });
    expect((a.addedBoxes as unknown[]).length).toBe(1);
  });

  it("refuses as the API refuses: an unknown kind, a reused added id, a magenta colour; an odd member as FastAPI's 422", () => {
    const mock = createMockApi();
    const code = (body: unknown) => { const r = put(mock, body); return [r.status, (jsonOf<{ error?: { code: string } }>(r).error?.code ?? 'validation')]; };
    expect(code({ heights: {}, pieceEdits: { 'L1-seat-004': { kind: 'nope' } }, kindEdits: {} })).toEqual([422, 'invalid_furniture_edits']);
    expect(code({ heights: {}, pieceEdits: {}, kindEdits: { seat: { colour: '#ff2bd6' } } })).toEqual([422, 'invalid_furniture_edits']);
    expect(code({ heights: {}, pieceEdits: { 'L1-seat-004': { colour: 'red' } } })).toEqual([422, 'validation']);
    expect(code({ heights: {}, pieceEdits: { 'no-such-box': R } })).toEqual([422, 'invalid_piece_edits']);
    // an added id at or below lastAdded that is not saved is never handed out again
    expect(put(mock, { heights: {}, pieceEdits: {}, addedBoxes: [{ id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' }] }).status).toBe(200);
    expect(put(mock, { heights: {}, pieceEdits: {}, addedBoxes: [] }).status).toBe(200);
    expect(code({ heights: {}, pieceEdits: {}, addedBoxes: [{ id: 'L1-seat-901', floor: 'L1', kind: 'seat', x: 7, y: -2, rot: 0, w: 0.6, d: 0.6, by: 'app' }] })).toEqual([422, 'invalid_furniture_edits']);
  });

  it('a custom kind key too is never handed out again; a height of a kind the record lacks is refused (invalid_heights)', () => {
    const mock = createMockApi();
    const code = (body: unknown) => { const r = put(mock, body); return [r.status, jsonOf<{ error?: { code: string } }>(r).error?.code ?? 'ok']; };
    const bar = { key: 'custom-1', label: 'Bar', colour: '#16a085', height: 1000, base: 0, onTop: false, support: false, blocks: true };
    expect(code({ heights: { 'custom-1': 1100 }, pieceEdits: {}, addedKinds: [bar] })).toEqual([200, 'ok']);
    expect(code({ heights: { 'custom-1': 1100 }, pieceEdits: {}, addedKinds: [] })).toEqual([422, 'invalid_heights']);   // the kind gone, its height not
    expect(code({ heights: {}, pieceEdits: {}, addedKinds: [] })).toEqual([200, 'ok']);
    expect(mock.saved('bank-sampeng', 2).lastAdded).toEqual({ custom: 1 });
    expect(code({ heights: {}, pieceEdits: {}, addedKinds: [bar] })).toEqual([422, 'invalid_furniture_edits']);
    expect(code({ heights: {}, pieceEdits: {}, addedKinds: [{ ...bar, key: 'custom-2' }] })).toEqual([200, 'ok']);
  });
});

// Step FV (docs/fv/FV-DESIGN.md FV-2.5; the API's fv_choices.canonical_choices): the PUT keeps the model choices.
describe('the mock API: the model choices (step FV)', () => {
  const M1 = 'm0123456789ab';
  const BE = { kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {} };
  it("keeps them canonical (left out: kept; {} clears them); refuses what the API refuses", () => {
    const mock = createMockApi();
    const choices = { pieces: { 'L1-seat-004': M1 }, families: { tf2092p: 'box' }, kinds: { seat: M1 }, flips: { 'L1-seat-004': true } };
    const r = put(mock, { heights: {}, pieceEdits: {}, ...BE, modelChoices: { flips: choices.flips, kinds: choices.kinds, pieces: choices.pieces, families: choices.families } });
    expect(r.status).toBe(200);
    expect(JSON.stringify(jsonOf<Record<string, unknown>>(r).modelChoices)).toBe(JSON.stringify(choices));
    expect(jsonOf<Record<string, unknown>>(put(mock, { heights: {}, pieceEdits: { 'L1-atm-001': R } })).modelChoices).toEqual(choices);
    expect(jsonOf<Record<string, unknown>>(put(mock, { heights: {}, pieceEdits: {}, ...BE })).modelChoices).toEqual(choices);
    expect(jsonOf<Record<string, unknown>>(put(mock, { heights: {}, pieceEdits: {}, ...BE, modelChoices: {} }))).not.toHaveProperty('modelChoices');
    const code = (modelChoices: unknown) => {
      const a = put(mock, { heights: {}, pieceEdits: {}, ...BE, modelChoices });
      return [a.status, jsonOf<{ error?: { code: string } }>(a).error?.code ?? (a.status === 200 ? 'ok' : 'validation')];
    };
    expect(code({ pieces: { 'no-such-box': M1 } })).toEqual([422, 'invalid_furniture_edits']);
    expect(code({ families: { 'TF2092 P': M1 } })).toEqual([422, 'invalid_furniture_edits']);
    expect(code({ kinds: { nope: M1 } })).toEqual([422, 'invalid_furniture_edits']);
    expect(code({ kinds: { seat: 'M0123456789AB' } })).toEqual([422, 'invalid_furniture_edits']);
    expect(code({ flips: { 'L1-seat-004': false } })).toEqual([422, 'validation']);
    expect(code({ other: {} })).toEqual([422, 'validation']);
    expect(code({ pieces: { 'L1-seat-004': 'box' } })).toEqual([200, 'ok']);
  });
});

describe('the mock API: readMaxSend over the Send fixtures (a simple reader)', () => {
  it('moved: one change with its place in the proposed record and the scene entry; nothing is written', () => {
    const mock = createMockApi();
    const r = post(mock, { file: sendFile('moved.json') });
    expect(r.status).toBe(200);
    const a = jsonOf<MaxSendAnswer>(r);
    expect(a.counts).toMatchObject({ moved: 1, turned: 0, deleted: 0, added: 0, conflicts: 0 });
    expect(a.rows.map(x => [x.group, x.id, x.what])).toEqual([['change', 'L1-seat-004', ['moved']]]);
    expect(a.proposed.pieceEdits?.['L1-seat-004']?.place).toMatchObject({ x: -1.147, y: 1.668 });
    expect(Object.keys(a.proposed.maxScenes ?? {})).toEqual(['k5f3a9c2e1b7d4']);
    expect(a.readAs).toMatchObject({ version: 2, identity: 'point' });
    expect(mock.saved('bank-sampeng', 2).revision).toBe(0);
  });

  // FVR R3-6: the mock copied the whole saved record into `proposed`, so it carried modelChoices; the API's MaxSendProposed
  // (models.py: heights and the six BE members) never does, and tests passed that hid R3-1
  it("the proposed record has the members of the API's MaxSendProposed only: never modelChoices, never a scene member", () => {
    const mock = createMockApi();
    const M1 = 'm0123456789ab';
    expect(put(mock, { heights: {}, pieceEdits: {}, kindEdits: {}, addedKinds: [], addedBoxes: [], lastAdded: {}, maxScenes: {}, modelChoices: { kinds: { seat: M1 } },
      looks: { walls: '#aabbcc' }, light: { mode: 'night', north: 0, hour: 12 } }).status).toBe(200);
    expect(mock.saved('bank-sampeng', 2).modelChoices).toEqual({ kinds: { seat: M1 } });
    const a = jsonOf<MaxSendAnswer>(post(mock, { file: sendFile('moved.json') }));
    expect(Object.keys(a.proposed).sort()).toEqual(['maxScenes', 'pieceEdits']);      // a move: the place and the scene's entry
    expect(a.proposed).not.toHaveProperty('modelChoices');
  });

  it('deleted, copies, a conflict with its tick, heights; the refusals with their reasons', () => {
    const mock = createMockApi();
    const one = (name: string, extra: Record<string, unknown> = {}) => jsonOf<MaxSendAnswer>(post(mock, { file: sendFile(name), ...extra }));
    expect(one('deleted.json').counts).toMatchObject({ deleted: 1 });
    const copies = one('copied-twice.json');
    expect(copies.counts).toMatchObject({ added: 2, copies: 2 });
    expect(copies.proposed.addedBoxes?.map(b => [b.id, b.copyOf, b.by])).toEqual([['L1-seat-901', 'L1-seat-004', 'max'], ['L1-seat-902', 'L1-seat-004', 'max']]);
    const h = one('height-changed.json');
    expect(h.heights.map(x => [x.kind, x.maxMm, x.appMm, x.take])).toEqual([['seat', 480, 450, false]]);
    expect(one('height-changed.json', { takeHeights: ['seat'] }).proposed.heights).toEqual({ seat: 480 });
    mock.setSaved('bank-sampeng', 2, {}, { 'L1-seat-004': { place: { x: -2, y: 2, rot: 90, w: 0.613, d: 0.535 } } }, {});
    const c = one('app-moved-max-deleted.json');
    expect(c.rows.filter(x => x.group === 'conflict').map(x => [x.id, x.keepApp])).toEqual([['L1-seat-004', false]]);
    expect(c.proposed.pieceEdits?.['L1-seat-004']?.removed).toBe(true);
    expect(one('app-moved-max-deleted.json', { keepApp: ['L1-seat-004'] }).proposed.pieceEdits?.['L1-seat-004']).toEqual({ place: { x: -2, y: 2, rot: 90, w: 0.613, d: 0.535 } });
    const refused = (name: string) => { const r = post(mock, { file: sendFile(name) }); return [r.status, jsonOf<{ error: { code: string; details: { reason: string; version?: number } } }>(r).error] as const; };
    // the mock's bank has no v3: a file of v3 names a version this project does not have (the API's test makes a v3)
    expect(refused('later-version.json')[1]).toMatchObject({ code: 'max_send_refused', details: { reason: 'no-version', version: 3 } });
    expect(refused('other-project.json')[1]).toMatchObject({ code: 'max_send_refused', details: { reason: 'other-project' } });
    expect(refused('units-cm.json')[1]).toMatchObject({ code: 'max_send_refused', details: { reason: 'not-metres' } });
    expect(refused('scene-moved.json')[1]).toMatchObject({ code: 'max_send_refused', details: { reason: 'scene-moved' } });
    expect(refused('not-a-send-file.json')).toEqual([422, expect.objectContaining({ code: 'invalid_max_send' })]);
  });
});
