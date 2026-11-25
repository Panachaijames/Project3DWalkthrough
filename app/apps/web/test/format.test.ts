// Card, picker and status texts (DESIGN.md 15.2, 15.3, 17.2 "card formatting"), and the client's error mapping.
import { describe, expect, it } from 'vitest';
import { ApiError, apiUrl, conflictOf, isUnreachable, toApiError } from '@/api/client';
import {
  APPLY_MY_EDIT,
  boxesEditedText,
  boxesEditedTitle,
  carriedEditsHead,
  carryTickLabel,
  isEditsNote,
  isKeptRow,
  MAX_SEND_OPEN,
  MAX_SEND_REREAD,
  maxSendAppliedText,
  maxSendCountsText,
  maxSendHeightText,
  maxSendKeptText,
  maxSendReadAsText,
  maxSendSummaryText,
  maxSendTime,
  maxSendUndoneText,
  MY_EDIT_APPLIED,
  NOT_A_SEND_FILE,
  notCarriedEditText,
  notCarriedWhat,
  previewEditsText,
  boxesDeletedText,
  carriedEditsLines,
  carriedEditsText,
  EDITS_PENDING_TITLE,
  editsNotSavedTitle,
  errorReason,
  formatDate,
  formatFloors,
  formatFurniture,
  formatNumber,
  formatOpenings,
  formatVersions,
  heightsNotSaved,
  heightsNotSavedTitle,
  HEIGHTS_PENDING_TITLE,
  HEIGHTS_SAVED,
  HEIGHTS_SAVING,
  previewDeletedBoxesText,
  NO_PROJECTS,
  projectsTitle,
  sourceKindLabel,
  versionLabel,
  versionTitle,
} from '@/lib/format';

describe('dates', () => {
  it('formats as 29 Oct 2026, the day it was in the given time zone', () => {
    expect(formatDate('2026-10-29T03:24:53Z', 'UTC')).toBe('29 Oct 2026');
    expect(formatDate('2026-10-29T03:24:53Z', 'Asia/Bangkok')).toBe('29 Oct 2026');
    expect(formatDate('2026-10-28T20:00:00Z', 'Asia/Bangkok')).toBe('29 Oct 2026');
    expect(formatDate('2026-10-28T20:00:00Z', 'UTC')).toBe('28 Oct 2026');
    expect(formatDate('2026-09-03T12:00:00Z', 'UTC')).toBe('3 Sep 2026');
    expect(formatDate('2026-11-02T11:56:02Z')).toBe('2 Nov 2026');   // midday: the same day in any zone from -11 to +12
  });
  it('gives nothing for a missing or unreadable time', () => {
    expect(formatDate(null)).toBe('');
    expect(formatDate('')).toBe('');
    expect(formatDate('not a date')).toBe('');
    expect(formatDate(undefined)).toBe('');
  });
});

describe('card texts', () => {
  it('floors', () => {
    expect(formatFloors([{ name: 'Level 1' }, { name: 'Level 2' }])).toBe('2 floors: Level 1, Level 2');
    expect(formatFloors([{ name: 'Suite (FL-01)' }])).toBe('1 floor: Suite (FL-01)');
    expect(formatFloors([])).toBe('No floors');
  });
  it('counts', () => {
    expect(formatFurniture(185)).toBe('185 furniture pieces');
    expect(formatFurniture(1)).toBe('1 furniture piece');
    expect(formatFurniture(0)).toBe('No furniture');
    expect(formatFurniture(12345)).toBe('12,345 furniture pieces');
    expect(formatOpenings(49)).toBe('49 openings');
    expect(formatOpenings(1)).toBe('1 opening');
    expect(formatOpenings(0)).toBe('No openings');
    expect(formatVersions(2)).toBe('2 versions');
    expect(formatVersions(1)).toBe('1 version');
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber(-1000)).toBe('-1,000');
    expect(formatNumber(999)).toBe('999');
  });
  it('the source badge', () => {
    expect(sourceKindLabel('cad')).toBe('CAD');
    expect(sourceKindLabel('pictures')).toBe('Pictures');
  });
});

describe('the version picker, titles and statuses', () => {
  it('v2 · 29 Oct 2026 · c3a9408304a2', () => {
    expect(versionLabel({ version: 2, createdAt: '2026-10-29T03:24:53Z', stamp: 'c3a9408304a2' }, 'UTC')).toBe('v2 · 29 Oct 2026 · c3a9408304a2');
    expect(versionLabel({ version: 1, createdAt: 'bad', stamp: '4b02dc17f286' })).toBe('v1 · 4b02dc17f286');
  });
  it('document titles', () => {
    expect(projectsTitle()).toBe('Projects · Walkthrough');
    expect(versionTitle('Bangkok Bank, Sampeng Branch', 2)).toBe('Bangkok Bank, Sampeng Branch · v2 · Walkthrough');
  });
  it('status and empty texts word for word', () => {
    expect(HEIGHTS_SAVED).toBe('Furniture saved');   // was 'Heights saved' (step BX: the status covers the deleted boxes too)
    expect(HEIGHTS_SAVING).toBe('Saving…');
    expect(heightsNotSaved('the API did not answer')).toBe('Not saved: the API did not answer');
    expect(NO_PROJECTS).toBe('No projects yet: make one with New project');   // changed on purpose (docs/upload/DESIGN.md U-14.1)
  });
});

describe('step BX: the deleted boxes', () => {
  it('the app bar count, the carried-over note and the download tooltips, word for word', () => {
    expect(boxesDeletedText(3)).toBe('· 3 boxes deleted');
    expect(boxesDeletedText(1)).toBe('· 1 box deleted');
    expect(boxesDeletedText(1234)).toBe('· 1,234 boxes deleted');
    expect(carriedEditsText(2, 2)).toBe('2 deleted boxes of v2 are back');
    expect(carriedEditsText(1, 4)).toBe('1 deleted box of v4 is back');
    expect(HEIGHTS_PENDING_TITLE).toBe('Waiting for the furniture changes (heights, deleted boxes) to be saved');
    expect(heightsNotSavedTitle('x')).toBe('The furniture changes on screen are not saved (x): the file would not carry them');
    expect(EDITS_PENDING_TITLE).toBe('Waiting for the deleted boxes to be saved');
    expect(editsNotSavedTitle('x')).toBe('The deleted boxes on screen are not saved (x): the script would still build them');
  });

  // fixes after the review (17 Nov 2026): the note names the boxes and why; the draft's preview says what a save applies
  it('the carried-over note names each box (kind, family, floor, reason): one line, or at most 5 then "and N more"', () => {
    const box = (i: number, reason = 'not found in the new drawing') =>
      ({ kind: 'Other furniture', family: `Fritz-Hansen_SH20${i}`, floor: 'Level 2', reason });
    expect(carriedEditsLines({ from: 2, notCarried: 1, boxes: [box(0)] })).toEqual([
      '1 deleted box of v2 is back: Other furniture (Fritz-Hansen_SH200) on Level 2: not found in the new drawing']);
    expect(carriedEditsLines({ from: 2, notCarried: 2, boxes: [box(0), box(1, 'its floor changed')] })).toEqual([
      '2 deleted boxes of v2 are back:',
      'Other furniture (Fritz-Hansen_SH200) on Level 2: not found in the new drawing',
      'Other furniture (Fritz-Hansen_SH201) on Level 2: its floor changed']);
    const seven = Array.from({ length: 7 }, (_, i) => box(i));
    expect(carriedEditsLines({ from: 3, notCarried: 7, boxes: seven })).toEqual([
      '7 deleted boxes of v3 are back:', ...seven.slice(0, 5).map(b => `Other furniture (${b.family}) on Level 2: not found in the new drawing`),
      'and 2 more']);
    expect(carriedEditsLines({ from: 3, notCarried: 2 })).toEqual(['2 deleted boxes of v3 are back']);   // no list
    expect(carriedEditsLines({ from: 3, notCarried: 1, boxes: [{ ...box(0), family: '' }] })).toEqual([
      '1 deleted box of v3 is back: Other furniture on Level 2: not found in the new drawing']);
    expect(previewDeletedBoxesText(3, 2)).toBe("v2's 3 deleted boxes are applied when you save, where the same box is in the same place.");
    expect(previewDeletedBoxesText(1, 4)).toBe("v4's 1 deleted box is applied when you save, where the same box is in the same place.");
  });
});

describe('errors', () => {
  const res = (status: number, statusText = '') => new Response(null, { status, statusText });
  it("the API's ErrorResponse body", () => {
    const e = toApiError({ error: { code: 'project_not_found', message: 'There is no project x.', details: { id: 'x' } } }, res(404));
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.code, e.message, e.details]).toEqual([404, 'project_not_found', 'There is no project x.', { id: 'x' }]);
  });
  it("FastAPI's 422, other answers and no answer", () => {
    const v = toApiError({ detail: [{ loc: ['path', 'version'], msg: 'Input should be greater than or equal to 1', type: 'x' }] }, res(422));
    expect([v.status, v.code, v.message]).toEqual([422, 'validation_error', 'Input should be greater than or equal to 1']);
    const t = toApiError('Internal Server Error', res(500));
    expect([t.status, t.code, t.message]).toEqual([500, 'http_500', 'Internal Server Error']);
    // the dev / preview proxy's empty 502 / 504 (and a bare 503) when the API is not running: "did not answer" (fix step)
    for (const status of [502, 503, 504]) {
      const empty = toApiError(status === 503 ? '' : {}, res(status, 'Bad Gateway'));
      expect([empty.status, empty.code, empty.message], String(status)).toEqual([status, 'network_error', 'the API did not answer (is it running?)']);
      expect(isUnreachable(empty)).toBe(true);
    }
    const busy = toApiError({ error: { code: 'offline_template_missing', message: 'run npm run build:offline:template' } }, res(503));
    expect([busy.code, isUnreachable(busy)]).toEqual(['offline_template_missing', false]);   // the API's own 503 stays its own
    const other = toApiError({}, res(501, 'Not Implemented'));
    expect([other.code, other.message]).toEqual(['http_501', 'Not Implemented']);
    const n = toApiError(new TypeError('Failed to fetch'), undefined);
    expect([n.status, n.code, n.message]).toEqual([0, 'network_error', 'the API did not answer (is it running?)']);
    const same = new ApiError(418, 'teapot', 'short and stout');
    expect(toApiError(same, res(500))).toBe(same);
  });
  it('step BX: conflictOf reads the deleted boxes of a 412 leniently (missing: none); other errors are no conflict', () => {
    const c = (details: Record<string, unknown>) => new ApiError(412, 'revision_conflict', 'changed elsewhere', details);
    expect(conflictOf(c({ revision: 3, heights: { table: 600 }, updatedAt: null }))).toEqual({ revision: 3, heights: { table: 600 }, pieceEdits: {} });
    expect(conflictOf(c({ revision: 4, heights: {}, updatedAt: null, pieceEdits: { a: { removed: true }, b: { removed: 'yes' }, c: 1 } })))
      .toEqual({ revision: 4, heights: {}, pieceEdits: { a: { removed: true } } });
    expect(conflictOf(new ApiError(422, 'invalid_piece_edits', 'not a furniture piece of the model: q', { unknownIds: ['q'], count: 1 }))).toBeNull();
  });
  it('a reason for any error', () => {
    expect(errorReason(new ApiError(422, 'invalid_heights', 'bad kinds'))).toBe('bad kinds');
    expect(errorReason({ error: { message: 'from a body' } })).toBe('from a body');
    expect(errorReason('plain')).toBe('plain');
    expect(errorReason(null)).toBe('unknown error');
    expect(errorReason({})).toBe('unknown error');
  });
  it('apiUrl keeps root-relative URLs on this origin and absolute ones as they are', () => {
    expect(apiUrl('/api/projects/x/thumbnail')).toBe('/api/projects/x/thumbnail');
    expect(apiUrl('https://example.test/a.png')).toBe('https://example.test/a.png');
    expect(apiUrl('data:image/png;base64,AA==')).toBe('data:image/png;base64,AA==');
  });
});

// step BE (docs/boxes/BE-DESIGN.md BE-2.7, BE-2.9, BE-4, BE-8.2; BEA-9, BEA-19): the texts, word for word
describe('step BE: box editing and the 3ds Max round trip', () => {
  it('the app bar count of the edited boxes: "· 5 changed · 2 added", nothing at 0', () => {
    expect(boxesEditedText(5, 2)).toBe('· 5 changed · 2 added');
    expect(boxesEditedText(1, 0)).toBe('· 1 changed');
    expect(boxesEditedText(0, 1234)).toBe('· 1,234 added');
    expect(boxesEditedText(0, 0)).toBe('');
    expect(boxesEditedTitle(1, 2)).toBe('In this version 1 furniture box of the drawing has a new kind, name or place, and 2 boxes were added (in the app or in 3ds Max): Ctrl+Z in the viewer undoes the edits of this visit');
  });

  it("the new version's note: each box with its edit, the head; BX's note (deleted boxes only) as before", () => {
    const b = { kind: 'Chair / stool', family: 'HermanMiller', floor: 'Level 1', reason: 'not found in the new drawing' };
    expect(notCarriedEditText({ ...b, what: ['place'], edit: { name: 'Mollie chair' } })).toBe('Chair / stool · Mollie chair · Level 1: its move did not carry (not found in the new drawing)');
    expect(notCarriedEditText({ ...b, what: ['kind', 'name', 'place'] })).toBe('Chair / stool · HermanMiller · Level 1: its move, kind and name did not carry (not found in the new drawing)');
    expect(notCarriedEditText({ ...b, family: '', what: ['added'] })).toBe('Chair / stool · Level 1: the box added here did not carry (not found in the new drawing)');
    expect(notCarriedEditText(b)).toBe('Chair / stool · HermanMiller · Level 1: its deletion did not carry (not found in the new drawing)');
    expect(notCarriedWhat(['name'])).toBe('its name');
    expect(isEditsNote([b])).toBe(false);
    expect(isEditsNote([b, { ...b, what: ['kind'] }])).toBe(true);
    expect(carriedEditsHead(3, 2)).toBe('The edits of 3 boxes of v2 did not carry over');
    expect(carriedEditsHead(1, 2)).toBe('The edits of 1 box of v2 did not carry over');
    expect([APPLY_MY_EDIT, MY_EDIT_APPLIED]).toEqual(['Apply my edit to it', 'applied']);
  });

  it('a box added by hand that the new version kept with a note (what added and a newId: BE2.md 3.4) reads as kept, counted apart', () => {
    const kept = { kind: 'Other furniture', family: '', floor: 'Level 2', what: ['added'], newId: 'L2-other-901', edit: { name: 'Bar stool' },
      reason: "kept; its floor's level changed from 3.70 to 3.90 m: check it" };
    expect(isKeptRow(kept)).toBe(true);
    expect(notCarriedEditText(kept)).toBe("Other furniture · Bar stool · Level 2: the box added here is kept as L2-other-901 (its floor's level changed from 3.70 to 3.90 m: check it)");
    const lost = { ...kept, newId: null, reason: 'no floor of its stack is left' };     // not kept: it did not carry
    expect(isKeptRow(lost)).toBe(false);
    expect(notCarriedEditText(lost)).toBe('Other furniture · Bar stool · Level 2: the box added here did not carry (no floor of its stack is left)');
    expect(isKeptRow({ kind: 'Chair / stool', family: '', floor: 'Level 1', reason: 'x', newId: 'L1-seat-004' })).toBe(false);   // BX's row: a deleted box back
    expect(carriedEditsHead(3, 2, 2)).toBe('The edits of 1 box of v2 did not carry over; 2 boxes added by hand are kept with a note');
    expect(carriedEditsHead(2, 2, 2)).toBe('2 boxes added by hand in v2 are kept with a note');
    expect(carriedEditsHead(1, 4, 1)).toBe('1 box added by hand in v4 is kept with a note');
  });

  it("the draft preview's line counts every edit; BX's sentence with deleted boxes only; the Save step's tick", () => {
    expect(previewEditsText({ deleted: 3, changed: 5, added: 2 }, 2)).toBe('v2 has 3 deleted boxes, 5 changed, 2 added; they are carried where the same box stands in the same place, and boxes added by hand are kept.');
    expect(previewEditsText({ deleted: 0, changed: 1, added: 0 }, 4)).toBe('v4 has 1 changed; they are carried where the same box stands in the same place.');
    expect(previewEditsText({ deleted: 3, changed: 0, added: 0 }, 2)).toBe(previewDeletedBoxesText(3, 2));
    expect(carryTickLabel(2)).toBe('Carry the furniture heights and edits of v2 (deleted, moved, renamed and added boxes) where the new drawing has the same box in the same place; boxes added by hand are kept');
  });

  it('From 3ds Max: the summary, the time as 3ds Max wrote it, the read-as line, a height row, the applied line and its Undo', () => {
    const c = { moved: 12, turned: 3, resized: 2, deleted: 4, added: 5, copies: 2, otherFloor: 1, conflicts: 1, notApplied: 3, heights: 0 };
    expect(maxSendSummaryText({ at: '2026-11-25T14:03:00', scene: 'bank_furn.max' }, 2, c))
      .toBe('From 3ds Max, sent 25 Nov 14:03, scene bank_furn.max, read as v2: 12 moved · 3 turned · 2 resized · 4 deleted · 5 added (2 copies) · 1 to another floor · 1 conflict · 3 not applied');
    expect(maxSendCountsText({ ...c, moved: 0, turned: 0, resized: 0, deleted: 0, added: 1, copies: 1, otherFloor: 0, conflicts: 2, notApplied: 0, heights: 1 }))
      .toBe('1 added (1 copy) · 2 conflicts · 1 height differs');
    expect(maxSendCountsText({ moved: 0, turned: 0, resized: 0, deleted: 0, added: 0, copies: 0, otherFloor: 0, conflicts: 0, notApplied: 0, heights: 0 })).toBe('no changes');
    expect(maxSendSummaryText({ at: 'soon', scene: '' }, 3, { ...c, moved: 1, turned: 0, resized: 0, deleted: 0, added: 0, copies: 0, otherFloor: 0, conflicts: 0, notApplied: 0 }))
      .toBe('From 3ds Max, sent soon, a scene not saved yet, read as v3: 1 moved');
    expect(maxSendTime('2026-01-05T07:09:59')).toBe('5 Jan 07:09');
    expect(maxSendReadAsText(2, "the scene's hidden point names v2")).toBe("Read as v2: the scene's hidden point names v2");
    expect(maxSendHeightText({ label: 'Chair / stool', maxMm: 800, appMm: 820 })).toBe('Chair / stool: 800 mm in 3ds Max, 820 mm in the app');
    expect(maxSendAppliedText('2026-11-25T14:03:00', 26)).toBe('Applied the 3ds Max file of 25 Nov 14:03: 26 changes');
    expect(maxSendUndoneText('2026-11-25T14:03:00')).toBe('The 3ds Max file of 25 Nov 14:03 is undone');
    expect(maxSendKeptText(3)).toBe('3 boxes changed since: kept');
    expect([MAX_SEND_OPEN, NOT_A_SEND_FILE, MAX_SEND_REREAD]).toEqual(['From 3ds Max…', 'This is not a Send to walkthrough file', 'The furniture changed while this was open: read again']);
  });

  it('conflictOf reads the five keys of a 412 too, each only when not empty', () => {
    const e = new ApiError(412, 'revision_conflict', 'x', { revision: 5, heights: {}, updatedAt: null, kindEdits: { seat: { label: 'Stool' } }, addedBoxes: [], lastAdded: { custom: 1 } });
    expect(conflictOf(e)).toEqual({ revision: 5, heights: {}, pieceEdits: {}, kindEdits: { seat: { label: 'Stool' } }, lastAdded: { custom: 1 } });
  });
});
