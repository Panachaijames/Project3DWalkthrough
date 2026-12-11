// The Library page's import panel (docs/fv/FV-DESIGN.md FV-2.1 item 1, FV-2.3, FV-2.8) with the REAL import module of the viewer
// package on FV0's synthetic files (made at test time into a temp folder by tools/fv/make-test-glb.mjs; tiny.glb has no
// texture, so no image codec is needed), over the mock API's library. Only createModelPreview is a fake (preview-fake.ts), and
// makeCopies can be replaced by a slow one for Stop. The model panel and the other writes are in library.test.tsx.
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { blobsToSend, frameModel, IMPORT_MAX_BYTES, libraryEntry, readModelFile } from '@walkthrough/viewer/import';
import { closeAll, openApp, q, qa } from '../build/app';
import { choose, click, settle, text, typeInto, waitFor } from '../helpers';
import { createMockApi, type MockApi, type MockRequest } from '../mock-api/core';
import type { MockFetchOptions } from '../mock-api/fetch';
import { hooks, live, resetPreviews, type Source } from './preview-fake';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));
vi.mock('@walkthrough/viewer/import', async orig => (await import('./preview-fake')).withFakes(await orig<Record<string, unknown>>()));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../../../..');
const dir = path.join(process.env.WT_TMP || os.tmpdir(), `wt-fv-library-import-${process.pid}`);
let tiny: Uint8Array;
let chair: Uint8Array;
beforeAll(async () => {
  mkdirSync(dir, { recursive: true });
  const glb = await import(path.join(APP, 'tools/fv/make-test-glb.mjs')) as { makeAll(d: string): unknown };
  glb.makeAll(dir);
  tiny = new Uint8Array(readFileSync(path.join(dir, 'tiny.glb')));
  chair = new Uint8Array(readFileSync(path.join(dir, 'chair-12k.glb')));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

beforeEach(() => resetPreviews());
afterEach(async () => { await closeAll(); });

const rows = () => qa('[data-testid=library-row]');
const input = (id: string) => q(`[data-testid=${id}]`) as HTMLInputElement | HTMLSelectElement | HTMLButtonElement;
const fileOf = (name: string, bytes: Uint8Array = tiny) => new File([bytes as Uint8Array<ArrayBuffer>], name);

/** Chooses a file in the panel's file input as the browser would (the input's files, then a change event). */
async function pick(file: File): Promise<void> {
  const el = q('[data-testid=import-file]')!;
  Object.defineProperty(el, 'files', { configurable: true, value: [file] });
  await act(async () => { el.dispatchEvent(new Event('change', { bubbles: true })); });
}

async function openImport(mock: MockApi = createMockApi(), fetch?: MockFetchOptions) {
  const app = await openApp('/library', { mock, fetch });
  await click(await waitFor(() => q('[data-testid=library-add]')));
  await waitFor(() => q('[data-testid=import-panel]'));
  return app;
}

/** The file read and framed (the panel's controls are there). */
async function loaded(file: File) {
  await pick(file);
  await waitFor(() => q('[data-testid=import-size]'));
}

async function made() {
  await click(input('import-make'));
  await waitFor(() => q('[data-testid=import-previews]'));
}

/** What the import makes of `bytes` with the panel's own defaults: the body the POST must carry. */
async function expectedEntry(name: string, bytes: Uint8Array, meta: { name: string; kind: string; families: string[] }) {
  const actual = await vi.importActual<typeof import('@walkthrough/viewer/import')>('@walkthrough/viewer/import');   // not the page's (hookable) makeCopies
  const src = await readModelFile(name, bytes);
  const framed = frameModel(src);
  const copies = await actual.makeCopies(framed, { kind: meta.kind, plain: framed.plainProposed });
  return { src, framed, copies, body: JSON.parse(JSON.stringify(libraryEntry(src, framed, copies, meta))) as Record<string, unknown> };
}

const puts = (mock: MockApi): MockRequest[] => mock.requests.filter(r => r.method === 'PUT' && r.path.startsWith('/api/library/blobs/'));
const posts = (mock: MockApi): MockRequest[] => mock.requests.filter(r => r.method === 'POST' && r.path === '/api/library/models');
const same = (a: Source | undefined, b: Uint8Array) => a instanceof Uint8Array && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

describe('the file', () => {
  it('Add a model opens the panel in place of the right column; Close drops it', async () => {
    const mock = createMockApi();
    mock.library.seed([{ name: 'Chair' }]);
    await openApp('/library', { mock });
    await click(await waitFor(() => q('[data-testid=library-add]')));
    await waitFor(() => q('[data-testid=import-panel]'));
    expect(q('[data-testid=library-hint]')).toBeNull();
    expect(q('[data-testid=import-file]')!.getAttribute('accept')).toBe('.glb,.fbx');
    expect((q('[data-testid=library-add]') as HTMLButtonElement).disabled).toBe(true);
    expect(q('[data-testid=import-size]')).toBeNull();                      // nothing to frame before a file
    await click(q('[data-testid=import-close]'));
    expect(q('[data-testid=import-panel]')).toBeNull();
    expect(q('[data-testid=library-hint]')).not.toBeNull();
  });

  it('a file over 64 MiB is refused without being read', async () => {
    await openImport();
    const big = fileOf('big.glb');
    Object.defineProperty(big, 'size', { value: IMPORT_MAX_BYTES + 1 });
    const read = vi.spyOn(big, 'arrayBuffer');
    await pick(big);
    expect(text(q('[data-testid=import-error]'))).toBe('The file is larger than 64 MiB.');
    expect(read).not.toHaveBeenCalled();
    expect(q('[data-testid=import-size]')).toBeNull();
  });

  it('a file of a kind that cannot be imported shows the import\'s own sentence after "Can\'t import this file: "', async () => {
    await openImport();
    const bytes = new TextEncoder().encode('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
    let message = '';
    await readModelFile('chair.obj', bytes).catch((e: Error) => { message = e.message; });
    expect(message.length).toBeGreaterThan(0);
    await pick(fileOf('chair.obj', bytes));
    expect(text(await waitFor(() => q('[data-testid=import-error]')))).toBe(`Can't import this file: ${message}`);
    expect(message).toBe('only a .glb or an .fbx file can be imported');
    expect(q('[data-testid=import-size]')).toBeNull();
  });

  it('a .glb that is no GLB is refused with the import\'s sentence too; a later good file replaces the error', async () => {
    await openImport();
    const bad = new Uint8Array(readFileSync(path.join(dir, 'refused-not-a-glb.glb')));
    let message = '';
    await readModelFile('refused-not-a-glb.glb', bad).catch((e: Error) => { message = e.message; });
    await pick(fileOf('refused-not-a-glb.glb', bad));
    await waitFor(() => q('[data-testid=import-error]'));
    expect(text(q('[data-testid=import-error]'))).toMatch(/^Can't (import|read) this file: /);
    expect(text(q('[data-testid=import-error]'))).toContain(message);
    await loaded(fileOf('tiny.glb'));
    expect(q('[data-testid=import-error]')).toBeNull();
  });
});

describe('the defaults and the frame controls', () => {
  it('proposes the name from the file, the kind "other", no family; the size, the budget and the plain-colour default', async () => {
    await openImport();
    await loaded(fileOf('tiny.glb'));
    expect(input('import-name').value).toBe('tiny');
    expect(input('import-kind').value).toBe('other');
    expect(text(q('[data-testid=import-budget]'))).toBe('Every piece / close up: 2,500 / 5,000 triangles');
    expect(qa('[data-testid=import-families] [data-testid=family-chip]')).toEqual([]);
    expect(text(q('[data-testid=import-size]'))).toBe('Size 300 × 300 × 300 mm');
    const framed = frameModel(await readModelFile('tiny.glb', tiny));
    expect((input('import-plain') as HTMLInputElement).checked).toBe(framed.plainProposed);
    expect(text(q('[data-testid=import-panel]'))).toContain("Shows the model in its kind's colour (used when the file's materials came through black).");
    expect(input('import-scale').value).toBe('1');
    expect(qa('[data-testid=import-scale] option').map(o => text(o))).toEqual(['1 (metres)', '0.001 (millimetres)', '0.01 (centimetres)', '0.0254 (inches)', '0.3048 (feet)']);
    expect(text(q('[data-testid=import-panel]'))).toContain('Turn 90° left');
    expect(text(q('[data-testid=import-panel]'))).toContain('Turn 90° right');
    expect((input('import-add') as HTMLButtonElement).disabled).toBe(true);        // no copies yet
    expect(text(q('[data-testid=import-panel]'))).toContain('Make the copies first.');
  });

  it('proposes the families and the kind from the file name against the known families', async () => {
    await openImport();
    await loaded(fileOf('Banquet Sofa.glb'));
    expect(input('import-name').value).toBe('Banquet Sofa');
    expect(qa('[data-testid=import-families] [data-testid=family-chip]').map(c => text(c))).toEqual(['Banquet Sofa']);
    expect(input('import-kind').value).toBe('sofa');
    expect(text(q('[data-testid=import-budget]'))).toBe('Every piece / close up: 5,000 / 10,000 triangles');
    // the families editor works in the panel (no write: it is a draft)
    await typeInto(q('[data-testid=import-families] [data-testid=family-input]'), 'Working Table');
    await click(q('[data-testid=import-families] [data-testid=family-add]'));
    expect(qa('[data-testid=import-families] [data-testid=family-chip]').map(c => text(c))).toEqual(['Banquet Sofa', 'Working Table']);
    await click(q('[data-testid=import-families] [data-testid=family-remove]'));
    expect(qa('[data-testid=import-families] [data-testid=family-chip]').map(c => text(c))).toEqual(['Working Table']);
  });

  it('the name is trimmed to 60 characters from the file name; Add needs a name', async () => {
    await openImport();
    await loaded(fileOf(`${'a'.repeat(70)}.glb`));
    expect(input('import-name').value).toBe('a'.repeat(60));
    await made();
    expect((input('import-add') as HTMLButtonElement).disabled).toBe(false);
    await typeInto(input('import-name'), '   ');
    expect((input('import-add') as HTMLButtonElement).disabled).toBe(true);
    await typeInto(input('import-name'), 'Short name');
    expect((input('import-add') as HTMLButtonElement).disabled).toBe(false);
  });

  it('Scale and Turn frame the model again: the size and the notes change, made copies are thrown away', async () => {
    await openImport();
    await loaded(fileOf('chair-12k.glb', chair));
    const sizeOf = () => text(q('[data-testid=import-size]'));
    const first = sizeOf();
    expect(first).toMatch(/^Size [\d,.]+ × [\d,.]+ × [\d,.]+ mm$/);
    const [w, h, d] = first.replace(/^Size /, '').replace(' mm', '').split(' × ');
    await click(input('import-turn-left'));
    expect(sizeOf()).toBe(`Size ${d} × ${h} × ${w} mm`);                          // a quarter turn swaps width and depth
    expect(text(q('[data-testid=import-frame-notes]'))).toContain('turned 90° anticlockwise by hand');
    await click(input('import-turn-right'));
    expect(sizeOf()).toBe(first);
    expect(q('[data-testid=import-frame-notes]')?.textContent ?? '').not.toContain('by hand');
    await click(input('import-turn-right'));
    expect(text(q('[data-testid=import-frame-notes]'))).toContain('turned 270° anticlockwise by hand');
    await choose(input('import-scale'), '0.01');
    expect(input('import-scale').value).toBe('0.01');
    expect(text(q('[data-testid=import-frame-notes]'))).toContain('scaled by 0.01');
    expect(sizeOf()).not.toBe(first);
  });

  it('any change of scale, turn, kind or plain colour throws the made copies away (Add is off until they are made again)', async () => {
    await openImport();
    await loaded(fileOf('tiny.glb'));
    const changes: [string, () => Promise<void>][] = [
      ['scale', () => choose(input('import-scale'), '0.01')],
      ['turn', () => click(input('import-turn-left'))],
      ['kind', () => choose(input('import-kind'), 'seat')],
      ['plain', () => click(input('import-plain'))],
    ];
    for (const [what, change] of changes) {
      await made();
      expect((input('import-add') as HTMLButtonElement).disabled, `${what}: made`).toBe(false);
      await change();
      expect(q('[data-testid=import-previews]'), `${what}: previews`).toBeNull();
      expect((input('import-add') as HTMLButtonElement).disabled, `${what}: add`).toBe(true);
      expect(input('import-make'), `${what}: make`).not.toBeNull();
    }
    // the name and the families are not part of the copies
    await made();
    await typeInto(input('import-name'), 'Another name');
    expect(q('[data-testid=import-previews]')).not.toBeNull();
  });
});

describe('the copies', () => {
  it('Make the copies shows three previews side by side with their triangles and checks, and the notes', async () => {
    await openImport();
    await loaded(fileOf('tiny.glb'));
    const calls: { kind: string; plain: boolean }[] = [];
    const actual = await vi.importActual<typeof import('@walkthrough/viewer/import')>('@walkthrough/viewer/import');
    hooks.makeCopies = (framed, choice) => { calls.push({ kind: (choice as { kind: string }).kind, plain: (choice as { plain: boolean }).plain }); return actual.makeCopies(framed as Parameters<typeof actual.makeCopies>[0], choice as Parameters<typeof actual.makeCopies>[1]); };
    await made();
    expect(calls).toEqual([{ kind: 'other', plain: (input('import-plain') as HTMLInputElement).checked }]);
    expect(qa('[data-testid=import-previews] figure').map(f => text(f.querySelector('figcaption span')))).toEqual(['Original', 'Every piece', 'Close up']);
    expect(qa('[data-testid=import-previews] [data-testid=preview-triangles]').map(t => text(t))).toEqual(['12 triangles', '12 triangles', '12 triangles']);
    expect(text(q('[data-testid=import-preview-original]')!.querySelector('[data-testid=preview-check]'))).toBe('');
    expect(text(q('[data-testid=import-preview-piece] [data-testid=preview-check]'))).toBe('kept as it is');
    expect(text(q('[data-testid=import-preview-close] [data-testid=preview-check]'))).toBe('kept as it is');
    // three live previews (StrictMode's first three were disposed), each showing its own bytes
    expect(live().length).toBe(3);
    const real = await expectedEntry('tiny.glb', tiny, { name: 'tiny', kind: 'other', families: [] });
    const shown = live().map(p => p.shown.at(-1));
    expect(shown.every(s => s instanceof Uint8Array)).toBe(true);
    expect(same(shown[1], real.copies.piece.bytes)).toBe(true);
    expect(same(shown[2], real.copies.close.bytes)).toBe(true);
    expect(same(shown[0], new Uint8Array(0))).toBe(false);
    expect(q('[data-testid=import-make]')).toBeNull();
  });

  it('shows the copies\' check numbers when they were slimmed (the check of a copy that needed more than its number)', async () => {
    await openImport();
    await loaded(fileOf('tiny.glb'));
    hooks.makeCopies = async (framed) => {
      const real = await expectedEntry('tiny.glb', tiny, { name: 'tiny', kind: 'other', families: [] });
      const copies = real.copies;
      void framed;
      return {
        ...copies,
        piece: { ...copies.piece, triangles: 7000, check: { gapMm: 1.234, sizePct: 0.5, areaPct: 1.5, factor: 1.5, passed: true } },
        notes: ['the every-piece copy needed 1.5 times its number (3,750 triangles) to pass the check'],
      };
    };
    await made();
    expect(text(q('[data-testid=import-preview-piece] [data-testid=preview-triangles]'))).toBe('7,000 triangles');
    expect(text(q('[data-testid=import-preview-piece] [data-testid=preview-check]'))).toBe('gap 1.234 mm · sides 0.5 % · area 1.5 % · factor 1.5x');
    expect(text(q('[data-testid=import-preview-close] [data-testid=preview-check]'))).toBe('kept as it is');
    expect(qa('[data-testid=import-copy-notes] li').map(li => text(li))).toEqual(['the every-piece copy needed 1.5 times its number (3,750 triangles) to pass the check']);
  });

  it('shows progress while it runs; Stop returns to the controls quietly', async () => {
    await openImport();
    await loaded(fileOf('tiny.glb'));
    hooks.makeCopies = (_framed, choice) => new Promise((_resolve, reject) => {
      const { onStep, signal } = choice as { onStep: (s: string) => void; signal: AbortSignal };
      onStep('Slimming the every-piece copy to 2,500 triangles');
      signal.addEventListener('abort', () => reject(signal.reason));
    });
    await click(input('import-make'));
    await waitFor(() => q('[data-testid=import-progress]'));
    expect(text(q('[data-testid=import-progress]'))).toBe('Slimming the every-piece copy to 2,500 triangles…');
    expect(input('import-scale').disabled).toBe(true);                               // nothing changes while it runs
    expect((input('import-add') as HTMLButtonElement).disabled).toBe(true);
    await click(input('import-stop'));
    await waitFor(() => !q('[data-testid=import-progress]'));
    expect(q('[data-testid=import-make-error]')).toBeNull();
    expect(q('[data-testid=import-previews]')).toBeNull();
    expect(input('import-make')).not.toBeNull();                                      // back to the controls
    expect(input('import-scale').disabled).toBe(false);
    // and it can be made again
    hooks.makeCopies = null;
    await made();
  });

  it('a refusal while making shows its sentence', async () => {
    await openImport();
    await loaded(fileOf('tiny.glb'));
    const actual = await vi.importActual<typeof import('@walkthrough/viewer/import')>('@walkthrough/viewer/import');
    hooks.makeCopies = () => Promise.reject(new actual.ImportRefused('the file is too fragmented (for the 3D team)'));
    await click(input('import-make'));
    expect(text(await waitFor(() => q('[data-testid=import-make-error]')))).toBe("Can't make the copies: the file is too fragmented (for the 3D team)");
    expect(input('import-make')).not.toBeNull();
  });

  it('closing the panel while the copies are made stops them and drops everything', async () => {
    await openImport();
    await loaded(fileOf('tiny.glb'));
    let aborted = false;
    hooks.makeCopies = (_framed, choice) => new Promise((_resolve, reject) => {
      const { signal } = choice as { signal: AbortSignal };
      signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); });
    });
    await click(input('import-make'));
    await waitFor(() => q('[data-testid=import-progress]'));
    await click(q('[data-testid=import-close]'));
    expect(q('[data-testid=import-panel]')).toBeNull();
    expect(aborted).toBe(true);
  });
});

describe('adding it', () => {
  it('puts every file one after another, then the entry; the entry is the import\'s libraryEntry; the new model is selected', async () => {
    const mock = createMockApi();
    mock.library.seed([{ name: 'Existing chair' }]);
    const gate: { release: () => void } = { release: () => undefined };
    const second = new Promise<void>(r => { gate.release = r; });
    let seen = 0;
    await openImport(mock, { intercept: async (method, p) => { if (method === 'PUT' && p.startsWith('/api/library/blobs/') && ++seen === 2) await second; return undefined; } });
    await loaded(fileOf('tiny.glb'));
    await typeInto(input('import-name'), '  Tiny box  ');
    await choose(input('import-kind'), 'table');
    await typeInto(q('[data-testid=import-families] [data-testid=family-input]'), 'TF 2092');
    await click(q('[data-testid=import-families] [data-testid=family-add]'));
    await made();
    const real = await expectedEntry('tiny.glb', tiny, { name: 'Tiny box', kind: 'table', families: ['TF 2092'] });
    const sends = blobsToSend(real.src, real.copies);
    expect(sends.length).toBe(2);                                                    // the copies are one file: the original and that
    const revision = mock.library.revision;
    await click(input('import-add'));
    await waitFor(() => q('[data-testid=import-sending]'));
    await waitFor(() => /Sending 2 of 2 files/.test(text(q('[data-testid=import-sending]'))));
    expect(text(q('[data-testid=import-sending]'))).toBe('Sending 2 of 2 files…');
    expect((input('import-add') as HTMLButtonElement).disabled).toBe(true);          // buttons are off while it is sent
    expect(input('import-file').disabled).toBe(true);
    expect(posts(mock)).toEqual([]);                                                 // the entry waits for the files
    expect(puts(mock).length).toBe(1);                                               // the first is done; the second is held at the gate
    gate.release();
    await waitFor(() => !q('[data-testid=import-panel]'));
    // the blobs went first, each once, then the entry
    expect(puts(mock).map(r => r.path.split('/').pop())).toEqual(sends.map(s => s.sha1));
    expect(puts(mock).map(r => r.headers?.['content-type'])).toEqual(['application/octet-stream', 'application/octet-stream']);
    const all = mock.requests.map(r => `${r.method} ${r.path}`);
    expect(all.lastIndexOf(`PUT /api/library/blobs/${sends[1]!.sha1}`)).toBeLessThan(all.indexOf('POST /api/library/models'));
    expect(posts(mock).length).toBe(1);
    expect(JSON.parse(posts(mock)[0]!.body!)).toEqual(real.body);
    expect(posts(mock)[0]!.headers?.['if-match']).toBe(`"${revision}"`);
    const saved = mock.library.models().find(m => m.name === 'Tiny box')!;
    expect(saved).toMatchObject({ kind: 'table', families: ['TF 2092'], review: 'new', origin: 'insertion', key: `m${real.src.original.sha1.slice(0, 12)}` });
    // the list has it, selected, and its panel is shown
    await waitFor(() => rows().length === 2);
    const row = q(`[data-testid=library-row][data-key="${saved.key}"]`)!;
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(text(q('[data-testid=model-title]'))).toBe('Tiny box');
    expect(text(q('[data-testid=library-count]'))).toBe('2 models');
    expect(text(q('[data-testid=model-review]'))).toBe('Not looked at yet');
  });

  it('into an empty library: the first model is added and selected', async () => {
    const mock = createMockApi();
    await openImport(mock);
    await loaded(fileOf('tiny.glb'));
    await made();
    await click(input('import-add'));
    await waitFor(() => !q('[data-testid=import-panel]'));
    await waitFor(() => q('[data-testid=model-panel]'));
    expect(rows().length).toBe(1);
    expect(text(q('[data-testid=model-title]'))).toBe('tiny');
    expect(mock.library.revision).toBe(1);
  });

  it('a stale revision: the library is read again and the entry is sent once more with the new revision', async () => {
    const mock = createMockApi();
    mock.library.seed([{ name: 'Existing chair' }]);
    await openImport(mock);
    await loaded(fileOf('tiny.glb'));
    await made();
    mock.library.bumpRevision();                                                    // someone else saved meanwhile
    await click(input('import-add'));
    await waitFor(() => !q('[data-testid=import-panel]'));
    expect(posts(mock).map(r => r.headers?.['if-match'])).toEqual(['"1"', '"2"']);
    expect(puts(mock).length).toBe(2);                                              // the files went once
    expect(mock.library.models().map(m => m.name).sort()).toEqual(['Existing chair', 'tiny']);
    await waitFor(() => q('[data-testid=model-panel]'));
    expect(text(q('[data-testid=model-title]'))).toBe('tiny');
  });

  it('a file already in the library: the sentence, the model selected, and Show it closes the panel on it', async () => {
    const mock = createMockApi();
    const real = await expectedEntry('tiny.glb', tiny, { name: 'tiny', kind: 'other', families: [] });
    mock.library.seed([
      { name: 'Zeta chair' },
      { name: 'Same file', original: { sha1: real.src.original.sha1, bytes: tiny.length, format: 'glb', name: 'tiny.glb', triangles: 12 } },
    ]);
    await openImport(mock);
    await loaded(fileOf('tiny.glb'));
    await made();
    await click(input('import-add'));
    const note = await waitFor(() => q('[data-testid=import-existing]'));
    expect(text(note)).toContain('This file is already in the library: Same file');
    const key = `m${real.src.original.sha1.slice(0, 12)}`;
    expect(q(`[data-testid=library-row][data-key="${key}"]`)!.getAttribute('aria-current')).toBe('true');
    expect(q('[data-testid=import-panel]')).not.toBeNull();                         // the panel stays until Show it
    expect(mock.library.models().length).toBe(2);
    await click(q('[data-testid=show-existing]'));
    expect(q('[data-testid=import-panel]')).toBeNull();
    await waitFor(() => q(`[data-testid=model-panel][data-key="${key}"]`));
    expect(text(q('[data-testid=model-title]'))).toBe('Same file');
  });

  it('a family another model holds: the API\'s sentence is shown, the panel stays, and fixing the family adds it', async () => {
    const mock = createMockApi();
    const [holder] = mock.library.seed([{ name: 'Sofa model', kind: 'sofa', families: ['Banquet Sofa'] }]);
    await openImport(mock);
    await loaded(fileOf('Banquet Sofa.glb'));
    expect(qa('[data-testid=import-families] [data-testid=family-chip]').map(c => text(c))).toEqual(['Banquet Sofa']);
    await made();
    await click(input('import-add'));
    const note = await waitFor(() => q('[data-testid=import-failure-message]'));
    expect(text(note)).toBe(`the family 'Banquet Sofa' already belongs to the model 'Sofa model' (${holder!.key}): a family belongs to at most one model`);
    expect(q('[data-testid=import-panel]')).not.toBeNull();
    expect(input('import-add').disabled).toBe(false);
    await click(q('[data-testid=import-families] [data-testid=family-remove]'));
    expect(q('[data-testid=import-failure]')).toBeNull();                            // a changed family drops the old refusal
    await click(input('import-add'));
    await waitFor(() => !q('[data-testid=import-panel]'));
    expect(mock.library.models().find(m => m.name === 'Banquet Sofa')!.families).toEqual([]);
    expect(posts(mock).length).toBe(2);
    expect(puts(mock).length).toBe(4);                                              // the files were put again (the same bytes: nothing changes)
  });

  it('a refused entry shows the API\'s problems as a list', async () => {
    const mock = createMockApi();
    await openImport(mock, {
      intercept: (m, p) => (m === 'POST' && p === '/api/library/models'
        ? new Response(JSON.stringify({ error: { code: 'invalid_library_entry', message: 'the every-piece copy: the triangle count is wrong (and 1 more: see details.problems)', details: { problems: ['the every-piece copy: the triangle count is wrong', 'the close-up copy: the size is not the claim'], count: 22 } } }), { status: 422, headers: { 'content-type': 'application/json' } })
        : undefined),
    });
    await loaded(fileOf('tiny.glb'));
    await made();
    await click(input('import-add'));
    await waitFor(() => q('[data-testid=import-failure-problems]'));
    expect(qa('[data-testid=import-failure-problems] li').map(li => text(li))).toEqual(['the every-piece copy: the triangle count is wrong', 'the close-up copy: the size is not the claim']);
    expect(text(q('[data-testid=import-failure]'))).toContain('and 20 more');
    expect(q('[data-testid=import-panel]')).not.toBeNull();
  });

  it('a file the library did not take: the files are not lost, the message is shown', async () => {
    const mock = createMockApi();
    await openImport(mock, {
      intercept: (m, p) => (m === 'PUT' && p.startsWith('/api/library/blobs/')
        ? new Response(JSON.stringify({ error: { code: 'blob_mismatch', message: 'the bytes hash to abc, not to the def in the path', details: null } }), { status: 422, headers: { 'content-type': 'application/json' } })
        : undefined),
    });
    await loaded(fileOf('tiny.glb'));
    await made();
    await click(input('import-add'));
    expect(text(await waitFor(() => q('[data-testid=import-failure-message]')))).toBe('the bytes hash to abc, not to the def in the path');
    expect(posts(mock)).toEqual([]);
    expect(q('[data-testid=import-previews]')).not.toBeNull();                      // what was made stays
    expect(input('import-add').disabled).toBe(false);
  });

  it('closing while it is sent stops the upload: no entry is made', async () => {
    const mock = createMockApi();
    const gate: { release: () => void } = { release: () => undefined };
    const held = new Promise<void>(r => { gate.release = r; });
    await openImport(mock, { intercept: async (method, p) => { if (method === 'PUT' && p.startsWith('/api/library/blobs/')) await held; return undefined; } });
    await loaded(fileOf('tiny.glb'));
    await made();
    await click(input('import-add'));
    await waitFor(() => q('[data-testid=import-sending]'));
    await click(q('[data-testid=import-close]'));
    gate.release();
    await settle(50);
    expect(q('[data-testid=import-panel]')).toBeNull();
    expect(posts(mock)).toEqual([]);
    expect(mock.library.models()).toEqual([]);
  });
});
