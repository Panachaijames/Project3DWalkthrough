// O3 (docs/doors/DESIGN.md DR-3.1, DR-3.7; DRA-3, DRA-4 and DRA-18's web parts): the option.
// * finderOf / setFinder; setRules writes both pairs (the earlier way is the earlier way).
// * The mock API as the API: a new draft gets NEW_RULES + NEW_FINDER; a draft from a version or a build takes its finder
//   by DR-3.1.2's table from the raw stored settings; a missing `openings` is saved as null; the result names its finder.
// * The Layers step's tick "Also holds loose furniture" on a wall-role row only (and in the picked layer's panel), saved
//   as wallsWithFurniture with the review; a layer leaving the wall role leaves the list; what the API refuses of it is
//   said before the save, and the mock answers 422 as the API does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAYER_DETAIL_FURNITURE, LAYER_FURNITURE } from '@/build/LayersStep';
import {
  doorsIssues, finderOf, holdsFurniture, LOOSE_FURNITURE_HELP, LOOSE_FURNITURE_TEXT, setFinder, setHoldsFurniture, setRoles, setRules,
  wallsWithFurnitureOf,
} from '@/build/settingsEdit';
import { checklist } from '@/build/steps';
import { setUploadOptionsForTests } from '@/pages/UploadPage';
import { NEW_FINDER, NEW_RULES, OLD_FINDER, OLD_RULES, type BuildDetail, type BuildSettings } from '@/upload/contracts';
import { click, text, waitFor } from '../helpers';
import { finderFor } from '../mock-api/builds';
import { createMockApi } from '../mock-api/core';
import { readJson, FIXTURES_DIR } from '../mock-api/fixtures';
import { closeAll, draftOf, fastClocks, openApp, q, qa, settingsPuts, waitForPut } from '../build/app';
import { fakePlan } from '../build/fake-plan';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));
vi.mock('@/plan', async importOriginal => {
  const real = await importOriginal<typeof import('@/plan')>();
  const fake = await import('../build/fake-plan');
  return { ...real, PlanCanvas: fake.FakePlanCanvas, nearLayers: fake.fakeNearLayers, proposeAreas: fake.fakeProposeAreas };
});
vi.setConfig({ testTimeout: 60_000 });

let restoreClocks = () => undefined as void;
beforeEach(() => { restoreClocks = fastClocks(); fakePlan.reset(); setUploadOptionsForTests({ sleep: async () => undefined, storage: () => null }); });
afterEach(async () => { restoreClocks(); setUploadOptionsForTests(null); await closeAll(); });

const PID = 'bank-sampeng';
const REF_FILES = ['rooms-reference-ground.dxf', 'rooms-reference-upper.dxf'];
const load = (name: string) => readJson(`${FIXTURES_DIR}/upload/settings/${name}`) as BuildSettings;
const BANK = load('bank.json');
const BANK_ROOMS = load('bank-rooms.json');
const BANK_DOORS = load('bank-doors.json');
const SUITE_REVIT_DOORS = load('suite-revit-doors.json');

describe('the door finder in the settings (DR-3.1.1, DR-3.1.3)', () => {
  it('finderOf: v2 only when the settings say so; setFinder writes the finder alone; setRules both pairs', () => {
    expect(finderOf(BANK)).toBe('v1');
    expect(finderOf(BANK_ROOMS)).toBe('v1');
    expect(finderOf(BANK_DOORS)).toBe('v2');
    expect(finderOf({ options: { ...BANK.options, openings: null } })).toBe('v1');
    const v1 = setFinder('v1')(BANK_ROOMS);
    expect(v1.options).toEqual({ ...BANK_ROOMS.options, ...OLD_FINDER });             // a key written over a missing one
    expect(setFinder('v1')(v1)).toBe(v1);
    expect(setFinder('v2')(BANK_ROOMS).options).toEqual(BANK_DOORS.options);
    expect(setRules('new')(BANK).options).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    expect(setRules('earlier')(BANK_DOORS).options).toMatchObject({ ...OLD_RULES, ...OLD_FINDER });
    // the mix (the new rules with the first finder) is legal; "as built now" puts the finder back to door finder 2 too
    expect(setRules('new')(setFinder('v1')(BANK_DOORS)).options.openings).toBe('v2');
  });
});

describe('the mock API as the API (DR-3.1.2\'s table)', () => {
  it('the finder a draft starts from: none (a proposal) v2; rooms keys none v2; network + absent or null v2; closed-rooms v1; given: kept', () => {
    expect(finderFor(null)).toBe('v2');
    expect(finderFor(BANK)).toBe('v2');
    expect(finderFor(BANK_ROOMS)).toBe('v2');
    expect(finderFor({ ...BANK_ROOMS, options: { ...BANK_ROOMS.options, openings: null } })).toBe('v2');
    expect(finderFor({ ...BANK, options: { ...BANK.options, ...OLD_RULES } })).toBe('v1');
    expect(finderFor({ ...BANK, options: { ...BANK.options, ...OLD_RULES, openings: 'v2' } })).toBe('v2');
    expect(finderFor({ ...BANK_ROOMS, options: { ...BANK_ROOMS.options, openings: 'v1' } })).toBe('v1');
  });

  it('a new draft is proposed with both new pairs; its result names door finder 2; a draft with no key saves null and builds v1', () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { built: true });
    expect(build.settings.options).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
    const res = mock.handle({ method: 'GET', path: `/api/projects/${PID}/builds/${build.id}` })!;
    expect((JSON.parse(res.body.toString('utf8')) as BuildDetail).result!.doorFinder).toBe('v2');
    // a settings document of before the round (no key) saved: the mock writes null, as the API's model does
    const old = { ...build.settings, options: { ...build.settings.options } };
    delete old.options.openings;
    const put = mock.handle({ method: 'PUT', path: `/api/projects/${PID}/builds/${build.id}/settings`, headers: { 'if-match': `"${build.revision}"` }, body: JSON.stringify({ settings: old }) })!;
    expect(put.status).toBe(200);
    expect(mock.uploads.build(PID, build.id)!.settings.options.openings).toBeNull();
    mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds/${build.id}/run`, body: '{}' });
    mock.uploads.finishRuns(PID, build.id);
    const again = JSON.parse(mock.handle({ method: 'GET', path: `/api/projects/${PID}/builds/${build.id}` })!.body.toString('utf8')) as BuildDetail;
    expect(again.result!.doorFinder).toBe('v1');
  });

  it('a draft from another build takes that build\'s finder; one put back to the earlier way gets the first finder', () => {
    const mock = createMockApi();
    const { build, sources } = draftOf(mock, PID, REF_FILES, { built: true });
    const make = (from: string) => JSON.parse(mock.handle({ method: 'POST', path: `/api/projects/${PID}/builds`, body: JSON.stringify({ sources: sources.map(x => x.sha1), from: { kind: 'build', build: from } }) })!.body.toString('utf8')) as BuildDetail;
    expect(make(build.id).settings!.options.openings).toBe('v2');
    build.settings = { ...build.settings, options: { ...build.settings.options, ...OLD_RULES, openings: null } };
    const later = make(build.id);
    expect(later.settings!.options).toMatchObject({ ...OLD_RULES, ...OLD_FINDER });
    // and once its reading ends, the settings it adopts (revision 1) are the same
    mock.uploads.finishRuns(PID, later.id);
    expect(mock.uploads.build(PID, later.id)!.settings.options).toMatchObject({ ...OLD_RULES, ...OLD_FINDER });
    const v2 = make(draftOf(mock, PID, REF_FILES, { built: true }).build.id);
    mock.uploads.finishRuns(PID, v2.id);
    expect(mock.uploads.build(PID, v2.id)!.settings.options).toMatchObject({ ...NEW_RULES, ...NEW_FINDER });
  });
});

describe('the Layers step\'s tick "Also holds loose furniture" (DR-3.7.1)', () => {
  it('on a wall layer only; never ticked by itself; a layer leaving the wall role leaves the list', () => {
    expect(wallsWithFurnitureOf(BANK)).toEqual([]);
    expect(SUITE_REVIT_DOORS.wallsWithFurniture).toEqual(['0']);
    const s1 = setHoldsFurniture('A-WALL', true)(BANK);
    expect(s1.wallsWithFurniture).toEqual(['A-WALL']);
    expect(holdsFurniture(s1, 'A-WALL')).toBe(true);
    expect(setHoldsFurniture('A-WALL', true)(s1)).toBe(s1);
    expect(setHoldsFurniture('A-DOOR', true)(BANK)).toBe(BANK);                     // a door layer: no
    expect(setHoldsFurniture('A-WALL', false)(s1).wallsWithFurniture).toEqual([]);
    expect(setRoles(['A-WALL'], 'other')(s1).wallsWithFurniture).toEqual([]);
    expect(setRoles(['A-WALL'], 'wall')(s1).wallsWithFurniture).toEqual(['A-WALL']);
    expect(setRoles(['A-DOOR'], 'other')(s1).wallsWithFurniture).toEqual(['A-WALL']);
  });

  it('what the API refuses is said before the save: a layer that is not wall, twice, more than 50; the checklist blocks', () => {
    expect(doorsIssues(SUITE_REVIT_DOORS)).toEqual([]);
    const bad = { ...BANK, wallsWithFurniture: ['A-DOOR', 'A-WALL', 'A-WALL'] };
    expect(doorsIssues(bad).map(i => i.path)).toEqual(['wallsWithFurniture/0', 'wallsWithFurniture/2']);
    const many = { ...BANK, layers: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`W${i}`, 'wall' as const])), wallsWithFurniture: Array.from({ length: 51 }, (_, i) => `W${i}`) };
    expect(doorsIssues(many).map(i => i.path)).toEqual(['wallsWithFurniture']);
    const detail = { status: 'open', settingsRevision: 2, layersReviewedAt: 'x', sources: [], run: null, result: null } as unknown as BuildDetail;
    expect(checklist(detail, bad).filter(i => i.level === 'block').map(i => i.id)).toEqual(['issue:wallsWithFurniture/0', 'issue:wallsWithFurniture/2']);
  });

  it('the mock answers 422 for a declared layer that is not a wall layer, as the API', () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
    const put = (wallsWithFurniture: string[]) => mock.handle({ method: 'PUT', path: `/api/projects/${PID}/builds/${build.id}/settings`, headers: { 'if-match': `"${mock.uploads.build(PID, build.id)!.revision}"` }, body: JSON.stringify({ settings: { ...mock.uploads.build(PID, build.id)!.settings, wallsWithFurniture } }) })!;
    expect(put(['A-DOOR']).status).toBe(422);
    expect(put(['A-WALL']).status).toBe(200);
  });

  it('on the screen: each wall row has the tick (and the picked layer\'s panel, with the help); a tick saves the list with the review', async () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, PID, REF_FILES, { reviewed: true });
    await openApp(`/projects/${PID}/builds/${build.id}?step=layers`, { mock });
    await waitFor(() => qa('[data-testid=layer-row]').length > 0 && q('[data-testid=layer-row] [data-testid=role-select]:not([disabled])'));
    const row = (name: string) => q(`[data-testid=layer-row][data-layer="${name}"]`)!;
    expect(row('A-WALL').querySelector(`[data-testid=${LAYER_FURNITURE}]`)).not.toBeNull();
    expect(row('A-DOOR').querySelector(`[data-testid=${LAYER_FURNITURE}]`)).toBeNull();
    const tick = row('A-WALL').querySelector<HTMLElement>(`[data-testid=${LAYER_FURNITURE}]`)!;
    expect(tick.getAttribute('aria-label')).toBe(`${LOOSE_FURNITURE_TEXT}: A-WALL`);
    expect(tick.getAttribute('aria-checked')).toBe('false');
    await click(tick);
    const put = await waitForPut(mock, s => (s.wallsWithFurniture ?? []).includes('A-WALL'));
    expect(put.layersReviewed).toBe(true);
    expect(put.settings.wallsWithFurniture).toEqual(['A-WALL']);
    // the picked layer's panel says what it is for
    await click(row('A-WALL'));
    const panel = await waitFor(() => q('[data-testid=layer-detail]'));
    expect(text(panel)).toContain(LOOSE_FURNITURE_TEXT);
    expect(text(panel)).toContain(LOOSE_FURNITURE_HELP);
    await waitFor(() => panel.querySelector(`[data-testid=${LAYER_DETAIL_FURNITURE}]`)?.getAttribute('aria-checked') === 'true');
    await waitFor(() => q('[data-testid=settings-status]')?.dataset.status === 'saved');
    await click(panel.querySelector(`[data-testid=${LAYER_DETAIL_FURNITURE}]`));
    await waitFor(() => settingsPuts(mock).at(-1)!.settings.wallsWithFurniture?.length === 0);
  });
});
