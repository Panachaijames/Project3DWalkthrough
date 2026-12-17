// The Library page's Finishes tab (/library; docs/fv/FV-DESIGN.md FV-3.1, FV-3.8; work order M3d) over the mock API's finish routes
// (mock-api/library.ts, which answers as routes/library.py and library/finishes.py do): the tab, the ten seeded finishes, add (with
// and without a picture, the picture drawn again by a fake codec: finish-fake.ts), edit, the selection colour, delete and the name
// rules that fall back, the name rules (add, edit, reorder, save), a stale revision (412) and the API's problems (422). The last
// block pins the mock to the API's own rules. The furniture models' part of the page is in library.test.tsx and import.test.tsx.
import { createHash } from 'node:crypto';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryIndex, NameRule } from '@/api/generated/types.gen';
import {
  defaultMetres, fittedSize, prepareTexture, sniffTexture, TEXTURE_ENCODE_TEXT, TEXTURE_KIND_TEXT, TEXTURE_MAX_BYTES, TEXTURE_STILL_LARGE_TEXT,
  TEXTURE_TOO_LARGE_TEXT, TEXTURE_UNREADABLE_TEXT,
} from '@/library/finishImage';
import {
  deleteFinishText, draftOfRules, lowerAscii, moved, parseWords, RULES_COUNT_NOTE, rulesOfDraft, rulesProblems, SELECTION_COLOUR_TEXT,
  type RulesDraft,
} from '@/library/finishText';
import { STALE_TEXT } from '@/library/text';
import { closeAll, openApp, q, qa } from '../build/app';
import { choose, click, text, typeInto, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import type { MockFetchOptions } from '../mock-api/fetch';
import { SEEDED_MATERIALS, SEEDED_NAME_RULES } from '../mock-api/library';
import { fakeCodec, hooks, jpegOf, pngOf, resetFinishFakes } from './finish-fake';
import { resetPreviews } from './preview-fake';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));
vi.mock('@walkthrough/viewer/import', async orig => (await import('./preview-fake')).withFakes(await orig<Record<string, unknown>>()));
vi.mock('@/library/finishImage', async orig => (await import('./finish-fake')).withFinishFakes(await orig<Record<string, unknown>>()));

const originalConfirm = window.confirm;
const asked: string[] = [];
let answer = true;
beforeEach(() => {
  resetPreviews();
  resetFinishFakes();
  asked.length = 0;
  answer = true;
  window.confirm = (message?: string) => { asked.push(String(message)); return answer; };
});
afterEach(async () => {
  window.confirm = originalConfirm;
  await closeAll();
});

const sha1Of = (bytes: Uint8Array): string => createHash('sha1').update(bytes).digest('hex');
const t = (id: string) => q(`[data-testid=${id}]`);
const input = (id: string) => q(`[data-testid=${id}]`) as HTMLInputElement;
const button = (id: string) => q(`[data-testid=${id}]`) as HTMLButtonElement;
const within = (el: Element, id: string) => el.querySelector(`[data-testid=${id}]`);
const finishRows = () => qa('[data-testid=finish-row]');
const rowOf = (key: string) => q(`[data-testid=finish-row][data-key="${key}"]`)!;
const ruleRows = () => qa('[data-testid=rules-row]');
const defaultRow = () => q('[data-testid=rules-default]')!;
const writes = (mock: MockApi, method: string, path = '/api/library/materials') => mock.requests.filter(r => r.method === method && r.path.startsWith(path));
const rulePuts = (mock: MockApi) => writes(mock, 'PUT', '/api/library/name-rules');
const blobPuts = (mock: MockApi) => writes(mock, 'PUT', '/api/library/blobs/');
const bodyOf = (r: { body?: string | null }) => JSON.parse(r.body ?? '{}') as Record<string, unknown>;
const listReads = (mock: MockApi) => mock.requests.filter(r => r.method === 'GET' && r.path === '/api/library').length;
const fileOf = (name: string, bytes: Uint8Array, type: string) => new File([bytes as Uint8Array<ArrayBuffer>], name, { type });

async function openFinishes(mock: MockApi = createMockApi(), fetch?: MockFetchOptions) {
  const app = await openApp('/library', { mock, fetch });
  await click(await waitFor(() => t('library-tab-finishes')));
  await waitFor(() => finishRows().length > 0);
  return app;
}

async function openPanel(key: string) {
  await click(rowOf(key));
  return waitFor(() => q(`[data-testid=finish-panel][data-key="${key}"]`));
}

async function pickPicture(file: File): Promise<void> {
  const el = t('finish-texture-file')!;
  Object.defineProperty(el, 'files', { configurable: true, value: [file] });
  await act(async () => { el.dispatchEvent(new Event('change', { bubbles: true })); });
}

/** The words of a rule row's field, and its three pickers' values. */
const wordsOf = (row: Element) => (within(row, 'rule-words') as HTMLInputElement).value;
const pickersOf = (row: Element) => ['rule-floor', 'rule-walls', 'rule-ceiling'].map(id => (within(row, id) as HTMLSelectElement).value);
const rulePicker = (row: Element, id: 'rule-floor' | 'rule-walls' | 'rule-ceiling') => within(row, id) as HTMLSelectElement;

describe('the picture module (finishImage.ts, with a fake codec)', () => {
  it('knows a JPEG and a PNG by their first bytes, and nothing else', () => {
    expect(sniffTexture(jpegOf(10, 10))).toBe('image/jpeg');
    expect(sniffTexture(pngOf(10, 10))).toBe('image/png');
    expect(sniffTexture(new TextEncoder().encode('GIF89a......'))).toBeNull();
    expect(sniffTexture(new TextEncoder().encode('RIFF....WEBPVP8 '))).toBeNull();
    expect(sniffTexture(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(sniffTexture(new Uint8Array())).toBeNull();
  });

  it('brings the long side to at most 1,024 px, keeping the shape and at least 1 px', () => {
    expect(fittedSize(2048, 1024)).toEqual({ width: 1024, height: 512 });
    expect(fittedSize(1000, 3000)).toEqual({ width: 341, height: 1024 });
    expect(fittedSize(1024, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(fittedSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fittedSize(1, 4000)).toEqual({ width: 1, height: 1024 });
    expect(fittedSize(4000, 1)).toEqual({ width: 1024, height: 1 });
  });

  it('draws a big PNG again at 1,024 px as a PNG; the file it returns is the one to upload, with its sha1', async () => {
    const out = await prepareTexture(fileOf('big.png', pngOf(2048, 1024, 3000), 'image/png'), fakeCodec);
    expect(hooks.decoded).toEqual([{ width: 2048, height: 1024, type: 'image/png' }]);
    expect(hooks.encoded).toEqual([{ width: 1024, height: 512, type: 'image/png', quality: 0.85 }]);
    expect(out).toMatchObject({ mediaType: 'image/png', width: 1024, height: 512 });
    expect(Buffer.compare(Buffer.from(out.bytes), Buffer.from(pngOf(1024, 512)))).toBe(0);
    expect(out.sha1).toBe(sha1Of(pngOf(1024, 512)));
    expect(hooks.closed).toBe(1);
  });

  it('keeps a JPEG a JPEG at quality 0.85, and draws a small picture again at its own size (the picture is always re-encoded)', async () => {
    const jpeg = await prepareTexture(fileOf('wall.jpg', jpegOf(1600, 1200, 500), 'image/jpeg'), fakeCodec);
    expect(hooks.encoded).toEqual([{ width: 1024, height: 768, type: 'image/jpeg', quality: 0.85 }]);
    expect(jpeg).toMatchObject({ mediaType: 'image/jpeg', width: 1024, height: 768 });
    const small = await prepareTexture(fileOf('tile.png', pngOf(256, 128), 'image/png'), fakeCodec);
    expect(hooks.encoded[1]).toEqual({ width: 256, height: 128, type: 'image/png', quality: 0.85 });
    expect(small).toMatchObject({ width: 256, height: 128 });
  });

  it('trusts the first bytes, not the file name or type', async () => {
    const out = await prepareTexture(fileOf('it.png', jpegOf(64, 64), 'image/png'), fakeCodec);
    expect(out.mediaType).toBe('image/jpeg');
  });

  it('refuses with a sentence: over 2 MiB (not read), a GIF, a picture that cannot be decoded or drawn again, one still over 2 MiB', async () => {
    const big = fileOf('big.png', pngOf(100, 100), 'image/png');
    Object.defineProperty(big, 'size', { value: TEXTURE_MAX_BYTES + 1 });
    const read = vi.spyOn(big, 'arrayBuffer');
    await expect(prepareTexture(big, fakeCodec)).rejects.toThrow(TEXTURE_TOO_LARGE_TEXT);
    expect(read).not.toHaveBeenCalled();
    await expect(prepareTexture(fileOf('a.gif', new TextEncoder().encode('GIF89a.........'), 'image/gif'), fakeCodec)).rejects.toThrow(TEXTURE_KIND_TEXT);
    hooks.decodeError = true;
    await expect(prepareTexture(fileOf('a.png', pngOf(10, 10), 'image/png'), fakeCodec)).rejects.toThrow(TEXTURE_UNREADABLE_TEXT);
    hooks.decodeError = false;
    hooks.encodeError = true;
    await expect(prepareTexture(fileOf('a.png', pngOf(10, 10), 'image/png'), fakeCodec)).rejects.toThrow(TEXTURE_ENCODE_TEXT);
    expect(hooks.closed).toBe(1);                                      // the decoded picture is let go on a failed draw too
    hooks.encodeError = false;
    hooks.extraBytes = TEXTURE_MAX_BYTES;
    await expect(prepareTexture(fileOf('a.png', pngOf(10, 10), 'image/png'), fakeCodec)).rejects.toThrow(TEXTURE_STILL_LARGE_TEXT);
  });

  it('starts the real size at 0.6 m wide, the height in the picture\'s own shape (0.6 x 0.6 for a square)', () => {
    expect(defaultMetres(512, 512)).toEqual({ width: 0.6, height: 0.6 });
    expect(defaultMetres(1024, 512)).toEqual({ width: 0.6, height: 0.3 });
    expect(defaultMetres(100, 20000)).toEqual({ width: 0.6, height: 100 });
  });
});

describe('the name rules\' words and checks (finishText.ts)', () => {
  const keys = new Set(SEEDED_MATERIALS.map(m => m.key));
  const draft = (rows: string[]): RulesDraft => ({ rows: rows.map((words, id) => ({ id, words, floor: '', walls: '', ceiling: '' })), fallback: { floor: '', walls: '', ceiling: '' } });

  it('splits at commas and white space and lower-cases A-Z only (as the viewer reads a room\'s name)', () => {
    expect(parseWords('Bath, TOILET  wc,,shower\n')).toEqual(['bath', 'toilet', 'wc', 'shower']);
    expect(parseWords('  ')).toEqual([]);
    expect(lowerAscii('École ABC')).toBe('École abc');             // a capital outside ASCII stays as typed
  });

  it('names a fault by its row from 1: no words, not one word, twice, too many, too long, too many rows', () => {
    expect(rulesProblems(draft(['bath, wc']))).toEqual([]);
    expect(rulesProblems(draft(['  ']))).toEqual(['Row 1 has no words: add some, or remove the row.']);
    expect(rulesProblems(draft(['ok', 'bath-room, a.b']))).toEqual([
      "Row 2: the word 'bath-room' may hold only a-z, 0-9 and letters outside ASCII (no hyphen, dot or other sign).",
      "Row 2: the word 'a.b' may hold only a-z, 0-9 and letters outside ASCII (no hyphen, dot or other sign).",
    ]);
    expect(rulesProblems(draft(['wc, WC']))).toEqual(["Row 1: the word 'wc' is there twice."]);
    expect(rulesProblems(draft([Array.from({ length: 21 }, (_, i) => `w${i}`).join(' ')]))).toEqual(['Row 1 has 21 words: at most 20 are allowed.']);
    expect(rulesProblems(draft(['a'.repeat(41)]))).toEqual([`Row 1: the word '${'a'.repeat(30)}' is longer than 40 characters.`]);
    expect(rulesProblems(draft(['école', 'zoé2']))).toEqual([]);   // letters outside ASCII are words
    expect(rulesProblems(draft(Array.from({ length: 30 }, (_, i) => `w${i}`)))).toEqual(['There can be at most 30 rows, the default row included (there are 31).']);
  });

  it('reads the saved rules as rows (the default apart) and writes them back with only the keys of existing finishes', () => {
    let id = 0;
    const saved: NameRule[] = [{ words: ['bath', 'wc'], floor: 'grey-tile', walls: 'gone' }, { words: [], floor: 'oak', ceiling: 'white-paint' }];
    const read = draftOfRules(saved, keys, () => ++id);
    expect(read.rows.map(r => [r.words, r.floor, r.walls, r.ceiling])).toEqual([['bath, wc', 'grey-tile', '', '']]);   // 'gone' is no finish: As built
    expect(read.fallback).toEqual({ floor: 'oak', walls: '', ceiling: 'white-paint' });
    expect(rulesOfDraft(read, keys)).toEqual([{ words: ['bath', 'wc'], floor: 'grey-tile' }, { words: [], floor: 'oak', ceiling: 'white-paint' }]);
    expect(draftOfRules([], keys, () => ++id)).toMatchObject({ rows: [], fallback: { floor: '', walls: '', ceiling: '' } });
  });

  it('moves a row; a move out of the rows changes nothing', () => {
    const rows = ['a', 'b', 'c'];
    expect(moved(rows, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moved(rows, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moved(rows, 0, -1)).toBe(rows);
    expect(moved(rows, 2, 3)).toBe(rows);
  });
});

describe('the tab', () => {
  it('/library opens on Models; the Finishes tab is made when first chosen, and Models comes back as it was', async () => {
    const mock = createMockApi();
    const [chair] = mock.library.seed([{ name: 'Visitor chair' }]);
    await openApp('/library', { mock });
    await waitFor(() => q('[data-testid=library-row]'));
    expect(t('library-tab-models')!.getAttribute('aria-selected')).toBe('true');
    expect(t('library-tab-finishes')!.getAttribute('aria-selected')).toBe('false');
    expect(text(t('library-tab-models'))).toBe('Models');
    expect(text(t('library-tab-finishes'))).toBe('Finishes');
    expect(t('library-finishes')).toBeNull();
    await click(q(`[data-testid=library-row][data-key="${chair!.key}"]`));
    await waitFor(() => t('model-panel'));
    await click(t('library-tab-finishes'));
    await waitFor(() => finishRows().length === 10);
    expect(t('library-tab-finishes')!.getAttribute('aria-selected')).toBe('true');
    expect((t('library-models') as HTMLElement).hidden).toBe(true);
    expect((t('library-finishes') as HTMLElement).hidden).toBe(false);
    await click(t('library-tab-models'));
    expect((t('library-models') as HTMLElement).hidden).toBe(false);
    expect((t('library-finishes') as HTMLElement).hidden).toBe(true);
    expect(t('model-panel')!.getAttribute('data-key')).toBe(chair!.key);   // the model stays chosen
    expect(text(t('library-count'))).toBe('1 model');
    expect(t('library-add')).not.toBeNull();
  });

  it('a half-made edit of a finish is still there after a look at Models', async () => {
    await openFinishes();
    await openPanel('oak');
    await typeInto(t('finish-name'), 'Oak, half made');
    await click(t('library-tab-models'));
    await click(t('library-tab-finishes'));
    expect(input('finish-name').value).toBe('Oak, half made');
    expect(t('finish-panel')!.getAttribute('data-key')).toBe('oak');
  });
});

describe('the list of finishes', () => {
  it('shows the ten seeded finishes in the API\'s order: a swatch in its colour, the name and the roughness', async () => {
    await openFinishes();
    expect(text(t('finish-count'))).toBe('10 finishes');
    expect(finishRows().map(r => r.getAttribute('data-key'))).toEqual(SEEDED_MATERIALS.map(m => m.key));
    expect(finishRows().map(r => text(within(r, 'finish-row-name')))).toEqual(SEEDED_MATERIALS.map(m => m.name));
    expect(finishRows().map(r => text(within(r, 'finish-row-roughness')))).toEqual(['roughness 0.9', 'roughness 0.9', 'roughness 0.85', 'roughness 0.6', 'roughness 0.6',
      'roughness 0.55', 'roughness 0.5', 'roughness 0.35', 'roughness 0.3', 'roughness 1']);
    const oak = within(rowOf('oak'), 'finish-swatch') as HTMLElement;
    expect(oak.getAttribute('data-colour')).toBe('#b48a5a');
    expect(oak.style.backgroundColor).not.toBe('');
    expect(within(rowOf('oak'), 'finish-row-texture')).toBeNull();
    expect(t('finish-hint')).not.toBeNull();                          // nothing chosen yet
    expect(t('finish-panel')).toBeNull();
  });

  it('shows a finish\'s name as literal text', async () => {
    const mock = createMockApi();
    mock.library.materials([{ ...SEEDED_MATERIALS[0]!, key: 'evil', name: '<img src=x onerror=alert(1)>' }]);
    await openFinishes(mock);
    expect(text(within(rowOf('evil'), 'finish-row-name'))).toBe('<img src=x onerror=alert(1)>');
    await openPanel('evil');
    expect(text(t('finish-title'))).toBe('<img src=x onerror=alert(1)>');
    expect(input('finish-name').value).toBe('<img src=x onerror=alert(1)>');
    expect(document.body.querySelector('img')).toBeNull();
    expect(document.body.querySelector('[onerror]')).toBeNull();
  });

  it('a library with no finishes says so; Add a finish still works', async () => {
    const mock = createMockApi();
    mock.library.materials([]);
    mock.library.nameRules([{ words: [] }]);
    await openApp('/library', { mock });
    await click(await waitFor(() => t('library-tab-finishes')));
    await waitFor(() => t('finish-empty'));
    expect(text(t('finish-empty'))).toBe('The library has no finishes: add the first one with Add a finish.');
    expect(text(t('finish-count'))).toBe('0 finishes');
    await click(t('finish-add'));
    expect(t('finish-panel')).not.toBeNull();
  });

  it('selecting a finish shows its name, colour, roughness and no picture; the row is marked', async () => {
    await openFinishes();
    await openPanel('walnut');
    expect(rowOf('walnut').getAttribute('aria-current')).toBe('true');
    expect(text(t('finish-title'))).toBe('Walnut');
    expect(input('finish-name').value).toBe('Walnut');
    expect(input('finish-colour').value).toBe('#6b4a33');
    expect(text(t('finish-colour-hex'))).toBe('#6b4a33');
    expect(input('finish-roughness').value).toBe('0.5');
    expect(text(t('finish-roughness-value'))).toBe('0.5');
    expect(t('finish-texture-current')).toBeNull();
    expect(t('finish-texture-remove')).toBeNull();
    expect(t('finish-texture-width')).toBeNull();
    expect(button('finish-save').disabled).toBe(true);                 // nothing changed
    expect(t('finish-delete')).not.toBeNull();
  });
});

describe('add a finish', () => {
  it('without a picture: the name, a colour and a roughness; the entry is sent with If-Match, no blob is put, the new finish is chosen', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await waitFor(() => t('finish-panel'));
    expect(text(t('finish-title'))).toBe('New finish');
    expect(button('finish-add').disabled).toBe(true);
    expect(button('finish-save').disabled).toBe(true);                 // no name yet
    expect(text(button('finish-save'))).toBe('Add finish');
    await typeInto(t('finish-name'), '  Teal tile ');
    await typeInto(t('finish-colour'), '#008080');
    await typeInto(t('finish-roughness'), '0.25');
    expect(button('finish-save').disabled).toBe(false);
    await click(button('finish-save'));
    await waitFor(() => finishRows().length === 11);
    const [post] = writes(mock, 'POST');
    expect(post!.path).toBe('/api/library/materials');
    expect(bodyOf(post!)).toEqual({ name: 'Teal tile', colour: '#008080', roughness: 0.25 });
    expect(post!.headers?.['if-match']).toBe('"0"');
    expect(blobPuts(mock)).toEqual([]);
    expect(mock.library.revision).toBe(1);
    const added = mock.library.materials().at(-1)!;
    expect(added).toMatchObject({ key: 'teal-tile', name: 'Teal tile', colour: '#008080', roughness: 0.25 });
    expect(added.texture).toBeUndefined();
    expect(finishRows().at(-1)!.getAttribute('data-key')).toBe('teal-tile');
    expect(text(t('finish-count'))).toBe('11 finishes');
    await waitFor(() => q('[data-testid=finish-panel][data-key="teal-tile"]'));
    expect(rowOf('teal-tile').getAttribute('aria-current')).toBe('true');
    expect(button('finish-add').disabled).toBe(false);
    expect(input('finish-name').value).toBe('Teal tile');
    expect(listReads(mock)).toBe(1);                                    // no extra read: the answer updated the cached library
  });

  it('with a picture: it is drawn again at 1,024 px, put as a blob, and saved with its real size in metres (two fields, 0.6 x 0.3 to start)', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await waitFor(() => t('finish-panel'));
    await typeInto(t('finish-name'), 'Terrazzo');
    expect(t('finish-texture-width')).toBeNull();                      // no picture, no size
    await pickPicture(fileOf('terrazzo.png', pngOf(2048, 1024, 3000), 'image/png'));
    await waitFor(() => t('finish-texture-current'));
    expect(hooks.encoded).toEqual([{ width: 1024, height: 512, type: 'image/png', quality: 0.85 }]);
    expect(text(t('finish-texture-facts'))).toBe('PNG · 1024 × 512 px · 1 KiB · not saved yet');
    expect(t('finish-texture-current')!.getAttribute('data-kind')).toBe('new');
    expect(input('finish-texture-width').value).toBe('0.6');
    expect(input('finish-texture-height').value).toBe('0.3');
    await typeInto(t('finish-texture-width'), '1.2');
    await typeInto(t('finish-texture-height'), '0.6');
    await click(button('finish-save'));
    await waitFor(() => finishRows().length === 11);
    const sent = pngOf(1024, 512);
    const sha = sha1Of(sent);
    const [put] = blobPuts(mock);
    expect(put!.path).toBe(`/api/library/blobs/${sha}`);
    expect(Buffer.compare(put!.bytes!, Buffer.from(sent))).toBe(0);
    const [post] = writes(mock, 'POST');
    expect(bodyOf(post!)).toEqual({
      name: 'Terrazzo', colour: '#c9c6bf', roughness: 0.8,
      texture: { sha1: sha, bytes: sent.length, mediaType: 'image/png', width: 1.2, height: 0.6 },
    });
    expect(mock.requests.indexOf(put!)).toBeLessThan(mock.requests.indexOf(post!));   // the blob first
    expect(mock.library.hasBlob(sha)).toBe(true);
    expect(mock.library.materials().at(-1)!.texture).toEqual({ sha1: sha, bytes: sent.length, mediaType: 'image/png', width: 1.2, height: 0.6 });
    const swatch = within(rowOf('terrazzo'), 'finish-swatch') as HTMLImageElement;
    expect(swatch.tagName).toBe('IMG');
    expect(swatch.getAttribute('data-texture')).toBe(sha);
    expect(swatch.getAttribute('src')!.endsWith(`/api/library/blobs/${sha}`)).toBe(true);
    expect(text(within(rowOf('terrazzo'), 'finish-row-texture'))).toBe('picture 1.2 × 0.6 m');
    await waitFor(() => t('finish-texture-current')!.getAttribute('data-kind') === 'saved');
    expect(text(t('finish-texture-facts'))).toBe('PNG · 1 KiB');
    expect(input('finish-texture-width').value).toBe('1.2');
    expect(button('finish-save').disabled).toBe(true);
  });

  it('a JPEG stays a JPEG', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Plaster');
    await pickPicture(fileOf('plaster.jpg', jpegOf(1600, 1200, 400), 'image/jpeg'));
    await waitFor(() => t('finish-texture-current'));
    expect(hooks.encoded).toEqual([{ width: 1024, height: 768, type: 'image/jpeg', quality: 0.85 }]);
    expect(input('finish-texture-height').value).toBe('0.45');
    await click(button('finish-save'));
    await waitFor(() => finishRows().length === 11);
    expect(bodyOf(writes(mock, 'POST')[0]!).texture).toMatchObject({ mediaType: 'image/jpeg', width: 0.6, height: 0.45, bytes: jpegOf(1024, 768).length });
  });

  it('a picture that is refused says why and changes nothing; a good one afterwards replaces the message', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Plaster');
    await pickPicture(fileOf('a.gif', new TextEncoder().encode('GIF89a.........'), 'image/gif'));
    expect(text(await waitFor(() => t('finish-texture-error')))).toBe(TEXTURE_KIND_TEXT);
    expect(t('finish-texture-current')).toBeNull();
    const big = fileOf('big.png', pngOf(100, 100), 'image/png');
    Object.defineProperty(big, 'size', { value: TEXTURE_MAX_BYTES + 1 });
    await pickPicture(big);
    expect(text(await waitFor(() => t('finish-texture-error')))).toBe(TEXTURE_TOO_LARGE_TEXT);
    hooks.decodeError = true;
    await pickPicture(fileOf('b.png', pngOf(100, 100), 'image/png'));
    expect(text(await waitFor(() => t('finish-texture-error')))).toBe(TEXTURE_UNREADABLE_TEXT);
    hooks.decodeError = false;
    await pickPicture(fileOf('c.png', pngOf(100, 100), 'image/png'));
    await waitFor(() => t('finish-texture-current'));
    expect(t('finish-texture-error')).toBeNull();
    expect(writes(mock, 'POST')).toEqual([]);
    expect(blobPuts(mock)).toEqual([]);
  });

  it('the real size must be 0.01 to 100 m: a note, and Save waits', async () => {
    await openFinishes();
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Plaster');
    await pickPicture(fileOf('c.png', pngOf(512, 512), 'image/png'));
    await waitFor(() => t('finish-texture-current'));
    expect(input('finish-texture-width').value).toBe('0.6');
    expect(input('finish-texture-height').value).toBe('0.6');
    expect(button('finish-save').disabled).toBe(false);
    for (const bad of ['0', '0.001', '100.5', '', '-1']) {
      await typeInto(t('finish-texture-width'), bad);
      expect(text(t('finish-metres-note'))).toBe('The real size must be from 0.01 to 100 metres.');
      expect(button('finish-save').disabled).toBe(true);
    }
    await typeInto(t('finish-texture-width'), '100');
    await typeInto(t('finish-texture-height'), '0.01');
    expect(t('finish-metres-note')).toBeNull();
    expect(button('finish-save').disabled).toBe(false);
  });

  it('Remove texture takes the picture away (a new one before Save, or a saved one: Save then sends the finish with no texture and the picture is swept)', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Terrazzo');
    await pickPicture(fileOf('c.png', pngOf(512, 512), 'image/png'));
    await click(await waitFor(() => t('finish-texture-remove')));
    expect(t('finish-texture-current')).toBeNull();
    expect(t('finish-texture-width')).toBeNull();
    await pickPicture(fileOf('c.png', pngOf(512, 512), 'image/png'));
    await waitFor(() => t('finish-texture-current'));
    await click(button('finish-save'));
    await waitFor(() => finishRows().length === 11);
    const sha = sha1Of(pngOf(512, 512));
    expect(mock.library.hasBlob(sha)).toBe(true);
    await waitFor(() => t('finish-texture-remove'));
    await click(t('finish-texture-remove'));
    expect(button('finish-save').disabled).toBe(false);                // a change from the saved finish
    await click(button('finish-save'));
    await waitFor(() => !within(rowOf('terrazzo'), 'finish-row-texture'));
    const [put] = writes(mock, 'PUT');
    expect(put!.path).toBe('/api/library/materials/terrazzo');
    expect(bodyOf(put!)).toEqual({ name: 'Terrazzo', colour: '#c9c6bf', roughness: 0.8 });
    expect(mock.library.materials().at(-1)!.texture).toBeUndefined();
    expect(mock.library.hasBlob(sha)).toBe(false);                     // no finish names it any more
    expect((within(rowOf('terrazzo'), 'finish-swatch') as HTMLElement).tagName).toBe('SPAN');
  });

  it('Close drops the form of a new finish', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Something');
    await click(t('finish-close'));
    expect(t('finish-panel')).toBeNull();
    expect(t('finish-hint')).not.toBeNull();
    expect(writes(mock, 'POST')).toEqual([]);
    expect(button('finish-add').disabled).toBe(false);
  });
});

describe('edit a finish', () => {
  it('changes the name, colour and roughness with PUT and If-Match; added stays, the cache takes the answer, the next write sends the new revision', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await openPanel('oak');
    await typeInto(t('finish-name'), 'Oak, natural');
    await typeInto(t('finish-colour'), '#336699');
    await typeInto(t('finish-roughness'), '0.4');
    expect(text(t('finish-roughness-value'))).toBe('0.4');
    expect(button('finish-save').disabled).toBe(false);
    await click(button('finish-save'));
    await waitFor(() => text(within(rowOf('oak'), 'finish-row-name')) === 'Oak, natural');
    const [put] = writes(mock, 'PUT');
    expect(put!.path).toBe('/api/library/materials/oak');
    expect(bodyOf(put!)).toEqual({ name: 'Oak, natural', colour: '#336699', roughness: 0.4 });
    expect(put!.headers?.['if-match']).toBe('"0"');
    const saved = mock.library.materials().find(m => m.key === 'oak')!;
    expect(saved).toMatchObject({ name: 'Oak, natural', colour: '#336699', roughness: 0.4, added: '2026-12-14T00:00:00Z' });
    expect(saved.updated).not.toBe('2026-12-14T00:00:00Z');
    expect(text(within(rowOf('oak'), 'finish-row-roughness'))).toBe('roughness 0.4');
    expect(button('finish-save').disabled).toBe(true);
    expect(text(t('finish-title'))).toBe('Oak, natural');
    await typeInto(t('finish-name'), 'Oak');
    await click(button('finish-save'));
    await waitFor(() => writes(mock, 'PUT').length === 2);
    expect(writes(mock, 'PUT')[1]!.headers?.['if-match']).toBe('"1"');
    expect(listReads(mock)).toBe(1);
  });

  it('choosing another finish shows that one\'s own fields', async () => {
    await openFinishes();
    await openPanel('oak');
    await typeInto(t('finish-name'), 'half made');
    await openPanel('walnut');
    expect(input('finish-name').value).toBe('Walnut');
    expect(input('finish-colour').value).toBe('#6b4a33');
  });

  it('a name of 1 to 60 characters: Save waits for one; a space-only name is no name', async () => {
    await openFinishes();
    await openPanel('oak');
    expect(input('finish-name').maxLength).toBe(60);
    await typeInto(t('finish-name'), '   ');
    expect(button('finish-save').disabled).toBe(true);
    expect(t('finish-name')!.getAttribute('aria-invalid')).toBe('true');
    await typeInto(t('finish-name'), 'Oak 2');
    expect(button('finish-save').disabled).toBe(false);
  });

  it('the selection colour #ff2bd6 is refused with a sentence, before any call', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await openPanel('oak');
    expect(t('finish-colour-note')).toBeNull();
    await typeInto(t('finish-colour'), '#ff2bd6');
    expect(text(t('finish-colour-note'))).toBe(SELECTION_COLOUR_TEXT);
    expect(SELECTION_COLOUR_TEXT).toBe('#ff2bd6 is the selection colour in the viewer: choose another colour.');
    expect(button('finish-save').disabled).toBe(true);
    await click(button('finish-save'));
    expect(writes(mock, 'PUT')).toEqual([]);
    await typeInto(t('finish-colour'), '#ff2bd7');
    expect(t('finish-colour-note')).toBeNull();
    expect(button('finish-save').disabled).toBe(false);
    // and the API refuses it as well (the same sentence the viewer's users would otherwise meet in a 422)
    const res = mock.handle({ method: 'PUT', path: '/api/library/materials/oak', headers: {}, body: JSON.stringify({ name: 'Oak', colour: '#ff2bd6', roughness: 0.5 }) });
    expect(res.status).toBe(422);
    expect(JSON.parse(res.body.toString('utf8'))).toMatchObject({ error: { code: 'invalid_library_entry', details: { problems: ['the colour #ff2bd6 is the selection colour: choose another'], count: 1 } } });
  });
});

describe('delete a finish', () => {
  it('asks first and says what the name rules do; Cancel sends nothing', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await openPanel('grey-tile');
    answer = false;
    await click(t('finish-delete'));
    expect(asked).toEqual([deleteFinishText('Grey tile', 1)]);
    expect(asked[0]).toBe("Delete Grey tile from the library? The name rule that uses it will fall back to As built for that surface. Rooms that chose it will show their name rule's finish. This cannot be undone.");
    expect(writes(mock, 'DELETE')).toEqual([]);
    expect(finishRows().length).toBe(10);
    expect(t('finish-panel')).not.toBeNull();
  });

  it('the text counts the rules (white paint is in all seven); a finish no rule uses says so', async () => {
    expect(deleteFinishText('White paint', 7)).toBe("Delete White paint from the library? The 7 name rules that use it will fall back to As built for that surface. Rooms that chose it will show their name rule's finish. This cannot be undone.");
    expect(deleteFinishText('Walnut', 0)).toBe("Delete Walnut from the library? No name rule uses it. Rooms that chose it will show their name rule's finish. This cannot be undone.");
    const mock = createMockApi();
    await openFinishes(mock);
    await openPanel('white-paint');
    answer = false;
    await click(t('finish-delete'));
    expect(asked[0]).toContain('The 7 name rules that use it will fall back to As built');
    await openPanel('walnut');
    await click(t('finish-delete'));
    expect(asked[1]).toContain('No name rule uses it.');
  });

  it('deletes with If-Match; the list loses it, the panel goes, and the rules that used it fall back to "As built" (their rows stay)', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    expect(pickersOf(ruleRows()[0]!)).toEqual(['grey-tile', 'white-tile', 'white-paint']);
    await openPanel('grey-tile');
    await click(t('finish-delete'));
    await waitFor(() => finishRows().length === 9);
    const [del] = writes(mock, 'DELETE');
    expect(del!.path).toBe('/api/library/materials/grey-tile');
    expect(del!.headers?.['if-match']).toBe('"0"');
    expect(t('finish-panel')).toBeNull();
    expect(t('finish-hint')).not.toBeNull();
    expect(text(t('finish-count'))).toBe('9 finishes');
    // the rules: the bath row's floor is As built now, the other pickers as they were; the corridor row's grey stone is not grey tile
    expect(pickersOf(ruleRows()[0]!)).toEqual(['', 'white-tile', 'white-paint']);
    expect(ruleRows().length).toBe(6);
    expect(mock.library.nameRules()[0]).toEqual({ words: ['bath', 'toilet', 'wc', 'shower'], walls: 'white-tile', ceiling: 'white-paint' });
    expect(mock.library.nameRules().length).toBe(7);
    expect(mock.library.materials().some(m => m.key === 'grey-tile')).toBe(false);
    expect(mock.library.revision).toBe(1);
    // the finish is no option of any picker; the rules can be saved without a call about it (nothing changed)
    expect(qa('[data-testid=rule-floor]')[0]!.querySelectorAll('option[value=grey-tile]').length).toBe(0);
    expect(button('rules-save').disabled).toBe(true);
  });
});

describe('the name rules', () => {
  it('show the seeded seven: six rows of words with their three pickers, and the default row last (no words)', async () => {
    await openFinishes();
    expect(ruleRows().map(wordsOf)).toEqual(['bath, toilet, wc, shower', 'kitchen, pantry', 'bed, bedroom', 'living, lounge, lobby, reception', 'corridor, hall, lift', 'office, meeting, work']);
    expect(ruleRows().map(pickersOf)).toEqual(SEEDED_NAME_RULES.slice(0, 6).map(r => [r.floor, r.walls, r.ceiling]));
    expect(pickersOf(defaultRow())).toEqual(['light-concrete', 'white-paint', 'white-paint']);
    expect(within(defaultRow(), 'rule-words')).toBeNull();
    expect(within(defaultRow(), 'rule-up')).toBeNull();
    expect(within(defaultRow(), 'rule-down')).toBeNull();
    expect(within(defaultRow(), 'rule-remove')).toBeNull();
    expect(text(defaultRow())).toContain('Any other room (the default row)');
    expect(ruleRows().map(r => text(within(r, 'rule-number')))).toEqual(['1', '2', '3', '4', '5', '6']);
    const options = [...rulePicker(ruleRows()[0]!, 'rule-floor').options].map(o => [o.value, o.textContent]);
    expect(options).toEqual([['', 'As built'], ...SEEDED_MATERIALS.map(m => [m.key, m.name])]);
    expect(button('rules-save').disabled).toBe(true);
    expect(button('rules-undo').disabled).toBe(true);
    expect(button('rules-add').disabled).toBe(false);
    expect(t('rules-problems')).toBeNull();
  });

  it('a name used twice shows its key beside it in the pickers', async () => {
    const mock = createMockApi();
    mock.library.materials([...SEEDED_MATERIALS, { ...SEEDED_MATERIALS[5]!, key: 'oak-2' }]);
    await openFinishes(mock);
    const labels = [...rulePicker(ruleRows()[0]!, 'rule-floor').options].map(o => o.textContent);
    expect(labels).toContain('Oak (oak)');
    expect(labels).toContain('Oak (oak-2)');
  });

  it('add a row (words lower-cased, comma or space apart), pick finishes, Save sends the whole list with If-Match; the default stays last', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('rules-add'));
    await waitFor(() => ruleRows().length === 7);
    const row = ruleRows()[6]!;
    expect(wordsOf(row)).toBe('');
    expect(pickersOf(row)).toEqual(['', '', '']);
    expect(text(t('rules-problems'))).toBe('Row 7 has no words: add some, or remove the row.');
    expect(button('rules-save').disabled).toBe(true);
    await typeInto(within(row, 'rule-words'), 'Spa, SAUNA  steam');
    expect(t('rules-problems')).toBeNull();
    await choose(rulePicker(row, 'rule-floor'), 'walnut');
    await choose(rulePicker(row, 'rule-ceiling'), 'white-paint');
    expect(button('rules-save').disabled).toBe(false);
    expect(button('rules-undo').disabled).toBe(false);
    await click(button('rules-save'));
    await waitFor(() => t('rules-saved'));
    const [put] = rulePuts(mock);
    expect(put!.headers?.['if-match']).toBe('"0"');
    const rules = (bodyOf(put!).rules as NameRule[]);
    expect(rules.length).toBe(8);
    expect(rules.slice(0, 6)).toEqual(SEEDED_NAME_RULES.slice(0, 6));
    expect(rules[6]).toEqual({ words: ['spa', 'sauna', 'steam'], floor: 'walnut', ceiling: 'white-paint' });   // walls: As built, no member
    expect(rules[7]).toEqual({ words: [], floor: 'light-concrete', walls: 'white-paint', ceiling: 'white-paint' });
    expect(mock.library.nameRules()).toEqual(rules);
    expect(mock.library.revision).toBe(1);
    expect(button('rules-save').disabled).toBe(true);
    expect(button('rules-undo').disabled).toBe(true);
    expect(ruleRows().length).toBe(7);
    expect(wordsOf(ruleRows()[6]!)).toBe('spa, sauna, steam');
    expect(listReads(mock)).toBe(1);
    // the next save sends the revision of the answer
    await typeInto(within(ruleRows()[6]!, 'rule-words'), 'spa');
    await click(button('rules-save'));
    await waitFor(() => rulePuts(mock).length === 2);
    expect(rulePuts(mock)[1]!.headers?.['if-match']).toBe('"1"');
  });

  it('edits the words and the pickers of an existing row, and the default row\'s pickers', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await typeInto(within(ruleRows()[1]!, 'rule-words'), 'kitchen pantry scullery');
    await choose(rulePicker(ruleRows()[1]!, 'rule-floor'), '');
    await choose(rulePicker(defaultRow(), 'rule-walls'), 'warm-white-paint');
    await click(button('rules-save'));
    await waitFor(() => rulePuts(mock).length === 1);
    const rules = bodyOf(rulePuts(mock)[0]!).rules as NameRule[];
    expect(rules[1]).toEqual({ words: ['kitchen', 'pantry', 'scullery'], walls: 'white-tile', ceiling: 'white-paint' });   // floor: As built, no member
    expect(rules[6]).toEqual({ words: [], floor: 'light-concrete', walls: 'warm-white-paint', ceiling: 'white-paint' });
    expect(mock.library.nameRules()).toEqual(rules);
  });

  it('moves rows up and down (the first cannot go up, the last cannot go down) and removes one; the default stays last', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    expect((within(ruleRows()[0]!, 'rule-up') as HTMLButtonElement).disabled).toBe(true);
    expect((within(ruleRows()[5]!, 'rule-down') as HTMLButtonElement).disabled).toBe(true);
    expect((within(ruleRows()[0]!, 'rule-down') as HTMLButtonElement).disabled).toBe(false);
    await click(within(ruleRows()[2]!, 'rule-up'));                   // bed, bedroom goes above kitchen
    expect(ruleRows().map(wordsOf).slice(0, 3)).toEqual(['bath, toilet, wc, shower', 'bed, bedroom', 'kitchen, pantry']);
    await click(within(ruleRows()[0]!, 'rule-down'));                 // bath goes below bed
    expect(ruleRows().map(wordsOf).slice(0, 3)).toEqual(['bed, bedroom', 'bath, toilet, wc, shower', 'kitchen, pantry']);
    expect(pickersOf(ruleRows()[1]!)).toEqual(['grey-tile', 'white-tile', 'white-paint']);   // the pickers move with their row
    await click(within(ruleRows()[5]!, 'rule-remove'));               // office, meeting, work
    expect(ruleRows().length).toBe(5);
    expect(ruleRows().map(r => text(within(r, 'rule-number')))).toEqual(['1', '2', '3', '4', '5']);
    await click(button('rules-save'));
    await waitFor(() => rulePuts(mock).length === 1);
    const rules = bodyOf(rulePuts(mock)[0]!).rules as NameRule[];
    expect(rules.map(r => r.words.join(' '))).toEqual(['bed bedroom', 'bath toilet wc shower', 'kitchen pantry', 'living lounge lobby reception', 'corridor hall lift', '']);
    expect(rules.at(-1)).toEqual({ words: [], floor: 'light-concrete', walls: 'white-paint', ceiling: 'white-paint' });
  });

  it('holds Save back with a sentence for a word that is not one word, a word twice, a row without words; Undo changes puts the saved rows back', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await typeInto(within(ruleRows()[0]!, 'rule-words'), 'bath-room, bath');
    expect(qa('[data-testid=rules-problems] li').map(li => text(li))).toEqual([
      "Row 1: the word 'bath-room' may hold only a-z, 0-9 and letters outside ASCII (no hyphen, dot or other sign).",
    ]);
    expect(button('rules-save').disabled).toBe(true);
    await typeInto(within(ruleRows()[1]!, 'rule-words'), 'kitchen, KITCHEN');
    await typeInto(within(ruleRows()[2]!, 'rule-words'), ' , ');
    expect(qa('[data-testid=rules-problems] li').map(li => text(li))).toEqual([
      "Row 1: the word 'bath-room' may hold only a-z, 0-9 and letters outside ASCII (no hyphen, dot or other sign).",
      "Row 2: the word 'kitchen' is there twice.",
      'Row 3 has no words: add some, or remove the row.',
    ]);
    await click(button('rules-save'));
    expect(rulePuts(mock)).toEqual([]);
    await click(button('rules-undo'));
    expect(ruleRows().map(wordsOf)).toEqual(['bath, toilet, wc, shower', 'kitchen, pantry', 'bed, bedroom', 'living, lounge, lobby, reception', 'corridor, hall, lift', 'office, meeting, work']);
    expect(t('rules-problems')).toBeNull();
    expect(button('rules-save').disabled).toBe(true);
  });

  it('at most 30 rows, the default included: Add a row waits at 30', async () => {
    await openFinishes();
    for (let i = 0; i < 23; i += 1) await click(t('rules-add'));      // 6 + 23 rows and the default = 30
    expect(ruleRows().length).toBe(29);
    expect(button('rules-add').disabled).toBe(true);
  });

  it('a rule that names a finish deleted at once is shown as "As built" and saved without the key', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await typeInto(within(ruleRows()[0]!, 'rule-words'), 'bath');   // an edit in hand (a draft)
    await openPanel('white-tile');
    await click(t('finish-delete'));
    await waitFor(() => finishRows().length === 9);
    expect(pickersOf(ruleRows()[0]!)).toEqual(['grey-tile', '', 'white-paint']);
    expect(wordsOf(ruleRows()[0]!)).toBe('bath');                       // the edit in hand is kept
    await click(button('rules-save'));
    await waitFor(() => rulePuts(mock).length === 1);
    expect((bodyOf(rulePuts(mock)[0]!).rules as NameRule[])[0]).toEqual({ words: ['bath'], floor: 'grey-tile', ceiling: 'white-paint' });
    expect(rulePuts(mock)[0]!.headers?.['if-match']).toBe('"1"');
  });
});

describe('a stale revision (412) and the API\'s problems (422)', () => {
  it('a change of a finish after the library changed elsewhere: the library is read again, the form shows the library\'s own finish, the message says to try once more; the second try goes through', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await openPanel('oak');
    mock.library.bumpRevision();
    await typeInto(t('finish-name'), 'Oak, mine');
    await click(button('finish-save'));
    await waitFor(() => t('finish-failure'));
    expect(text(t('finish-failure-message'))).toBe(STALE_TEXT);
    expect(t('finish-failure')!.getAttribute('data-code')).toBe('revision_conflict');
    expect(writes(mock, 'PUT')[0]!.headers?.['if-match']).toBe('"0"');
    expect(listReads(mock)).toBe(2);                                    // read again
    expect(input('finish-name').value).toBe('Oak');                     // the library's own finish is back in the form
    expect(mock.library.materials().find(m => m.key === 'oak')!.name).toBe('Oak');
    await typeInto(t('finish-name'), 'Oak, mine');
    await click(button('finish-save'));
    await waitFor(() => text(within(rowOf('oak'), 'finish-row-name')) === 'Oak, mine');
    expect(writes(mock, 'PUT')[1]!.headers?.['if-match']).toBe('"1"');
    expect(t('finish-failure')).toBeNull();
  });

  it('adding a finish after the library changed elsewhere: the entry is sent once more with the new revision (the picture is up already)', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Terrazzo');
    await pickPicture(fileOf('c.png', pngOf(512, 512), 'image/png'));
    await waitFor(() => t('finish-texture-current'));
    mock.library.bumpRevision();
    await click(button('finish-save'));
    await waitFor(() => finishRows().length === 11);
    expect(writes(mock, 'POST').map(r => r.headers?.['if-match'])).toEqual(['"0"', '"1"']);
    expect(blobPuts(mock).length).toBe(1);
    expect(t('finish-failure')).toBeNull();
  });

  it('a delete after the library changed elsewhere: nothing is deleted, the message says to try once more', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await openPanel('oak');
    mock.library.bumpRevision();
    await click(t('finish-delete'));
    await waitFor(() => t('finish-failure'));
    expect(text(t('finish-failure-message'))).toBe(STALE_TEXT);
    expect(finishRows().length).toBe(10);
    expect(mock.library.materials().some(m => m.key === 'oak')).toBe(true);
  });

  it('the name rules after the library changed elsewhere: the rows are the library\'s own again, the message says to try once more', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    mock.library.bumpRevision();
    await typeInto(within(ruleRows()[0]!, 'rule-words'), 'bath');
    await click(button('rules-save'));
    await waitFor(() => t('rules-failure'));
    expect(text(t('rules-failure-message'))).toBe(STALE_TEXT);
    expect(t('rules-count-note')).toBeNull();
    expect(wordsOf(ruleRows()[0]!)).toBe('bath, toilet, wc, shower');
    expect(button('rules-save').disabled).toBe(true);
    expect(mock.library.nameRules()).toEqual(SEEDED_NAME_RULES.map(r => ({ ...r })));
    await typeInto(within(ruleRows()[0]!, 'rule-words'), 'bath');
    await click(button('rules-save'));
    await waitFor(() => rulePuts(mock).length === 2);
    await waitFor(() => t('rules-saved'));
    expect(rulePuts(mock)[1]!.headers?.['if-match']).toBe('"1"');
    expect(t('rules-failure')).toBeNull();
  });

  it('a 422 lists the API\'s problems and keeps the form: a name with a control character', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Bad\u0001name');
    await click(button('finish-save'));
    await waitFor(() => t('finish-failure'));
    expect(t('finish-failure')!.getAttribute('data-code')).toBe('invalid_library_entry');
    expect(qa('[data-testid=finish-failure-problems] li').map(li => text(li))).toEqual(['the name must not hold a control character']);
    expect(finishRows().length).toBe(10);
    expect(input('finish-name').value).toBe('Bad\u0001name');
    expect(mock.library.revision).toBe(0);
  });

  it('a 422 about the picture (a codec that wrote a bigger picture than asked): the API\'s sentence, nothing saved', async () => {
    const mock = createMockApi();
    await openFinishes(mock);
    await click(t('finish-add'));
    await typeInto(await waitFor(() => t('finish-name')), 'Terrazzo');
    hooks.encodeSize = [2000, 1000];
    await pickPicture(fileOf('c.png', pngOf(512, 512), 'image/png'));
    await waitFor(() => t('finish-texture-current'));
    await click(button('finish-save'));
    await waitFor(() => t('finish-failure'));
    expect(qa('[data-testid=finish-failure-problems] li').map(li => text(li))).toEqual(['the texture is 2000 x 1000 px: at most 1,024 px on the long side are allowed']);
    expect(finishRows().length).toBe(10);
    expect(mock.library.materials().length).toBe(10);
  });

  it('a 422 on the name rules lists the problems and says the API counts the rules from 0; the rows stay for another try', async () => {
    const problems = ["rule 0: the word 'x' is there twice", "rule 6: the bath finish 'gone' is not a finish of the library"];
    await openFinishes(undefined, {
      intercept: (method, path) => (method === 'PUT' && path === '/api/library/name-rules'
        ? new Response(JSON.stringify({ error: { code: 'invalid_library_entry', message: `${problems[0]} (and 2 more: see details.problems)`, details: { problems, count: 4 } } }), { status: 422, headers: { 'content-type': 'application/json' } })
        : undefined),
    });
    await typeInto(within(ruleRows()[0]!, 'rule-words'), 'bath');
    await click(button('rules-save'));
    await waitFor(() => t('rules-failure'));
    expect(qa('[data-testid=rules-failure-problems] li').map(li => text(li))).toEqual(problems);
    expect(text(q('[data-testid=rules-failure] p:last-of-type'))).not.toBe('');
    expect(text(t('rules-count-note'))).toBe(RULES_COUNT_NOTE);
    expect(wordsOf(ruleRows()[0]!)).toBe('bath');
    expect(text(q('[data-testid=rules-failure]')!)).toContain('and 2 more');
  });
});

describe('the mock API answers as the API does (routes/library.py, library/finishes.py)', () => {
  type Call = { status: number; json: any };   // eslint-disable-line @typescript-eslint/no-explicit-any
  const call = (mock: MockApi, method: string, path: string, body?: unknown, ifMatch?: string): Call => {
    const res = mock.handle({ method, path, headers: ifMatch === undefined ? {} : { 'if-match': ifMatch }, body: body === undefined ? null : JSON.stringify(body) });
    const raw = res.body.toString('utf8');
    return { status: res.status, json: raw && res.headers['content-type'] === 'application/json' ? JSON.parse(raw) : null };
  };
  const put = (mock: MockApi, bytes: Uint8Array) => {
    const sha1 = sha1Of(bytes);
    mock.handle({ method: 'PUT', path: `/api/library/blobs/${sha1}`, headers: {}, bytes: Buffer.from(bytes), body: null });
    return sha1;
  };
  const texture = (bytes: Uint8Array, over: Record<string, unknown> = {}) =>
    ({ sha1: sha1Of(bytes), bytes: bytes.length, mediaType: bytes[0] === 0x89 ? 'image/png' : 'image/jpeg', width: 0.6, height: 0.6, ...over });
  const finish = (over: Record<string, unknown> = {}) => ({ name: 'Plaster', colour: '#aabbcc', roughness: 0.5, ...over });
  const problemsOf = (c: Call): string[] => c.json.error.details.problems;

  it('lists the seeded finishes and rules; the first write saves them along (revision 1)', () => {
    const mock = createMockApi();
    const before = call(mock, 'GET', '/api/library').json as LibraryIndex;
    expect(before).toMatchObject({ revision: 0, updatedAt: null });
    expect(before.materials.map(m => m.key)).toEqual(SEEDED_MATERIALS.map(m => m.key));
    expect(before.nameRules.length).toBe(7);
    const made = call(mock, 'POST', '/api/library/materials', finish());
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ revision: 1, material: { key: 'plaster', name: 'Plaster', colour: '#aabbcc', roughness: 0.5 } });
    expect(made.json.material.added).toBe(made.json.material.updated);
    const after = call(mock, 'GET', '/api/library').json as LibraryIndex;
    expect(after.revision).toBe(1);
    expect(after.materials.length).toBe(11);
    expect(after.nameRules.length).toBe(7);
  });

  it('makes the key from the name: a slug, ASCII only, kept unique with -2, -3', () => {
    const mock = createMockApi();
    const key = (name: string) => call(mock, 'POST', '/api/library/materials', finish({ name })).json.material.key as string;
    expect(key('White paint')).toBe('white-paint-2');                  // taken by the seeded one
    expect(key('White paint')).toBe('white-paint-3');
    expect(key('Café Noir')).toBe('caf-noir');
    expect(key('!!!')).toBe('finish-9a7b006d');                         // FVR R1-4: no ASCII slug: 'finish-' + the first 8 hex of the name's sha1
    expect(key('A'.repeat(50))).toBe('a'.repeat(36));
    expect(key('Oak')).toBe('oak-2');
  });

  it('FVR R1-4: a name with no ASCII letter or digit gets its own key from the name (UTF-8 sha1), the same name -2 after it; two such names differ', () => {
    const mock = createMockApi();
    const key = (name: string) => call(mock, 'POST', '/api/library/materials', finish({ name })).json.material.key as string;
    expect(key('日本')).toBe('finish-44da6bbc');
    expect(key('日本')).toBe('finish-44da6bbc-2');
    expect(key('日本語')).not.toBe('finish-44da6bbc');
    expect(key('Café Noir')).toBe('caf-noir');                         // Latin names keep today's rule
  });

  it('refuses a stale If-Match first (412 with the revision), a malformed body before that (FastAPI\'s 422), and counts a body without the header as the revision there is', () => {
    const mock = createMockApi();
    const stale = call(mock, 'POST', '/api/library/materials', finish({ colour: 'red' }), '"5"');
    expect(stale.status).toBe(412);
    expect(stale.json.error).toMatchObject({ code: 'revision_conflict', details: { revision: 0 } });
    expect(call(mock, 'POST', '/api/library/materials', finish(), 'W/"0"').status).toBe(201);
    expect(call(mock, 'POST', '/api/library/materials', finish(), '*').status).toBe(412);
    const malformed = call(mock, 'POST', '/api/library/materials', { ...finish(), extra: 1 }, '"5"');
    expect(malformed.status).toBe(422);
    expect(malformed.json.detail).toBeDefined();
    expect(call(mock, 'POST', '/api/library/materials', finish({ roughness: 'rough' })).status).toBe(422);
    expect(call(mock, 'POST', '/api/library/materials', finish()).status).toBe(201);    // no header: made against what is there
  });

  it('422 invalid_library_entry collects every problem of the fields, one sentence each', () => {
    const mock = createMockApi();
    const bad = call(mock, 'POST', '/api/library/materials', { name: '   ', colour: '#AABBCC', roughness: 1.5 });
    expect(bad.status).toBe(422);
    expect(bad.json.error.code).toBe('invalid_library_entry');
    expect(problemsOf(bad)).toEqual([
      'the name must be 1 to 60 characters (it has 0)',
      "the colour must be #rrggbb in lower-case hex (it is '#AABBCC')",
      'the roughness must be a number from 0 to 1 (it is 1.5)',
    ]);
    expect(bad.json.error.details.count).toBe(3);
    expect(bad.json.error.message).toBe(`${problemsOf(bad)[0]} (and 2 more: see details.problems)`);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ name: 'x'.repeat(61) })))).toEqual(['the name must be 1 to 60 characters (it has 61)']);
    expect(call(mock, 'POST', '/api/library/materials', finish({ name: 'x'.repeat(60), roughness: 1, colour: '#000000' })).status).toBe(201);
    expect(call(mock, 'POST', '/api/library/materials', finish({ roughness: 0 })).status).toBe(201);
    expect(mock.library.revision).toBe(2);
  });

  it('checks a texture: its file stored, a JPEG or PNG by its first bytes and as it says, at most 2 MiB and 1,024 px, a real size of 0.01 to 100 m', () => {
    const mock = createMockApi();
    const png = pngOf(512, 256);
    const notStored = call(mock, 'POST', '/api/library/materials', finish({ texture: texture(png) }));
    expect(problemsOf(notStored)).toEqual(["the texture's file is not stored: put it with putLibraryBlob first"]);
    put(mock, png);
    expect(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(png) })).status).toBe(201);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(png, { bytes: 7 }) })))).toEqual([`the texture says 7 bytes but the stored file has ${png.length}`]);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(png, { mediaType: 'image/jpeg' }) })))).toEqual(['the texture says image/jpeg but its bytes are image/png']);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(png, { sha1: 'XYZ' }) })))).toEqual(["the texture's sha1 is not 40 lower-case hex characters"]);
    const gif = new TextEncoder().encode('GIF89a.............');
    put(mock, gif);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(gif, { mediaType: 'image/png' }) })))).toEqual(["the texture's file is neither a JPEG nor a PNG picture (by its first bytes)"]);
    const wide = pngOf(1025, 10);
    put(mock, wide);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(wide) })))).toEqual(['the texture is 1025 x 10 px: at most 1,024 px on the long side are allowed']);
    const limit = jpegOf(1024, 1024);
    put(mock, limit);
    expect(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(limit, { width: 100, height: 0.01 }) })).status).toBe(201);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(limit, { width: 100.1, height: 0 }) })))).toEqual([
      "the texture's real width must be between 0.01 and 100 metres", "the texture's real height must be between 0.01 and 100 metres",
    ]);
    const huge = pngOf(10, 10, TEXTURE_MAX_BYTES);
    put(mock, huge);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(huge) }))).join('|')).toContain('at most 2 MiB (2,097,152 bytes) are allowed');
    const exactly = pngOf(10, 10, TEXTURE_MAX_BYTES - 33);
    put(mock, exactly);
    expect(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(exactly) })).status).toBe(201);
    const blurred = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0, 0, 0]);
    put(mock, blurred);
    expect(problemsOf(call(mock, 'POST', '/api/library/materials', finish({ texture: texture(blurred) })))).toEqual(["the texture's pixel size cannot be read from its JPEG header"]);
  });

  it('serves a texture with its media type while a finish names it; a blob put and not named is not served', () => {
    const mock = createMockApi();
    const png = pngOf(64, 64);
    const sha = put(mock, png);
    expect(mock.handle({ method: 'GET', path: `/api/library/blobs/${sha}`, headers: {}, body: null }).status).toBe(404);
    call(mock, 'POST', '/api/library/materials', finish({ texture: texture(png) }));
    const got = mock.handle({ method: 'GET', path: `/api/library/blobs/${sha}`, headers: {}, body: null });
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(got.headers['cache-control']).toBe('private, max-age=31536000, immutable');
  });

  it('put replaces the whole finish (a texture left out is none; key and added stay) and sweeps a picture no finish names; one two finishes name stays', () => {
    const mock = createMockApi();
    const png = pngOf(64, 64);
    put(mock, png);
    const a = call(mock, 'POST', '/api/library/materials', finish({ name: 'A', texture: texture(png) })).json.material;
    const b = call(mock, 'POST', '/api/library/materials', finish({ name: 'B', texture: texture(png) })).json.material;
    const dropped = call(mock, 'PUT', `/api/library/materials/${a.key}`, finish({ name: 'A, plain', colour: '#010203' }), '"2"');
    expect(dropped.status).toBe(200);
    expect(dropped.json.material).toMatchObject({ key: 'a', name: 'A, plain', colour: '#010203', added: a.added });
    expect(dropped.json.material.texture).toBeUndefined();
    expect(dropped.json.revision).toBe(3);
    expect(mock.library.hasBlob(sha1Of(png))).toBe(true);              // B still names it
    call(mock, 'PUT', `/api/library/materials/${b.key}`, finish({ name: 'B' }));
    expect(mock.library.hasBlob(sha1Of(png))).toBe(false);
  });

  it('put: a stale If-Match, then the fields, then 404 material_not_found; a path that is no key is a 422', () => {
    const mock = createMockApi();
    expect(call(mock, 'PUT', '/api/library/materials/nope', finish(), '"3"').status).toBe(412);
    expect(call(mock, 'PUT', '/api/library/materials/nope', finish({ colour: 'x' })).status).toBe(422);
    const missing = call(mock, 'PUT', '/api/library/materials/nope', finish());
    expect(missing.status).toBe(404);
    expect(missing.json.error).toMatchObject({ code: 'material_not_found', message: 'no finish nope in the library' });
    expect(call(mock, 'PUT', '/api/library/materials/Bad_Key', finish()).status).toBe(422);
    expect(mock.library.revision).toBe(0);
  });

  it('delete: 412 then 404; the key leaves every name rule (the rule stays) in the same save', () => {
    const mock = createMockApi();
    expect(call(mock, 'DELETE', '/api/library/materials/oak', undefined, '"2"').status).toBe(412);
    expect(call(mock, 'DELETE', '/api/library/materials/nope').json.error.code).toBe('material_not_found');
    const gone = call(mock, 'DELETE', '/api/library/materials/white-paint', undefined, '"0"');
    expect(gone).toEqual({ status: 200, json: { revision: 1 } });
    const rules = mock.library.nameRules();
    expect(rules.length).toBe(7);
    expect(rules.every(r => r.ceiling === undefined)).toBe(true);
    expect(rules[0]).toEqual({ words: ['bath', 'toilet', 'wc', 'shower'], floor: 'grey-tile', walls: 'white-tile' });
    expect(rules[4]).toEqual({ words: ['corridor', 'hall', 'lift'], floor: 'grey-stone' });
  });

  it('name rules: saved as sent (words trimmed, absent members absent); the faults name the rule by its 0-based position', () => {
    const mock = createMockApi();
    const send = (rules: unknown, ifMatch?: string) => call(mock, 'PUT', '/api/library/name-rules', { rules }, ifMatch);
    const ok = send([{ words: [' spa ', 'sauna'], floor: 'oak' }, { words: [], ceiling: null }], '"0"');
    expect(ok).toEqual({ status: 200, json: { revision: 1 } });
    expect(mock.library.nameRules()).toEqual([{ words: ['spa', 'sauna'], floor: 'oak' }, { words: [] }]);
    expect(send([{ words: [] }], '"0"').json.error.code).toBe('revision_conflict');
    expect(problemsOf(send([]))).toEqual(['the rules need a last rule with no words, the default: the list is empty']);
    expect(problemsOf(send([{ words: ['a'] }]))).toEqual(['the last rule (rule 0) must have no words: it is the default']);
    expect(problemsOf(send([{ words: [] }, { words: [] }]))).toEqual(['rule 0 has no words but is not the last rule: only the last rule, the default, has none']);
    expect(problemsOf(send([{ words: ['bath room', 'Bath', 'a-b', 'a', 'a', ''] }, { words: [], walls: 'nope' }]))).toEqual([
      "rule 0: the word 'bath room' must be ONE word of only a-z, 0-9 and letters outside ASCII (no space, capital letter or other ASCII character)",
      "rule 0: the word 'Bath' must be ONE word of only a-z, 0-9 and letters outside ASCII (no space, capital letter or other ASCII character)",
      "rule 0: the word 'a-b' must be ONE word of only a-z, 0-9 and letters outside ASCII (no space, capital letter or other ASCII character)",
      "rule 0: the word 'a' is there twice",
      "rule 0: a word must be 1 to 40 characters (the word '' has 0)",
      "rule 1: the walls finish 'nope' is not a finish of the library",
    ]);
    expect(send([{ words: ['école', 'zoé2'] }, { words: [] }]).status).toBe(200);          // letters outside ASCII are words
    expect(problemsOf(send([...Array.from({ length: 30 }, (_, i) => ({ words: [`w${i}`] })), { words: [] }]))[0]).toBe('there can be at most 30 rules (there are 31)');
    expect(problemsOf(send([{ words: Array.from({ length: 21 }, (_, i) => `w${i}`) }, { words: [] }]))).toEqual(['rule 0 has 21 words: at most 20 are allowed']);
    expect(send([{ words: [], extra: 1 }]).json.detail).toBeDefined();
  });

  it('name rules are checked against the finishes of that moment (a finish just deleted is refused, one just added is taken)', () => {
    const mock = createMockApi();
    call(mock, 'DELETE', '/api/library/materials/oak');
    const refused = call(mock, 'PUT', '/api/library/name-rules', { rules: [{ words: ['bed'], floor: 'oak' }, { words: [] }] });
    expect(refused.status).toBe(422);
    expect(problemsOf(refused)).toEqual(["rule 0: the floor finish 'oak' is not a finish of the library"]);
    call(mock, 'POST', '/api/library/materials', finish({ name: 'Oak' }));
    expect(call(mock, 'PUT', '/api/library/name-rules', { rules: [{ words: ['bed'], floor: 'oak' }, { words: [] }] }).status).toBe(200);
  });
});
