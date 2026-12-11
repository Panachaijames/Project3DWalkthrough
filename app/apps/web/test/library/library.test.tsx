// The Library page (/library; docs/fv/FV-DESIGN.md FV-2.8) over the mock API's library (mock-api/library.ts): the list, the
// selected model's panel and its preview (a fake of the viewer package's createModelPreview), the review buttons, the families
// editor, name and kind, the stale revision, and Delete. Every write is checked as the mock saw it (its If-Match). The import
// is in import.test.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeAll, openApp, q, qa } from '../build/app';
import { choose, click, settle, text, typeInto, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { hooks, lastShown, live, previews, resetPreviews } from './preview-fake';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));
vi.mock('@walkthrough/viewer/import', async orig => (await import('./preview-fake')).withFakes(await orig<Record<string, unknown>>()));

const originalConfirm = window.confirm;
const asked: string[] = [];
let answer = true;
beforeEach(() => {
  resetPreviews();
  asked.length = 0;
  answer = true;
  window.confirm = (message?: string) => { asked.push(String(message)); return answer; };
});
afterEach(async () => {
  window.confirm = originalConfirm;
  await closeAll();
});

const EVIL = '<img src=x onerror=alert(1)>';

/** A mock with three models: a flagged sofa that needed 1.5x, a chair with a family, and one named with HTML. */
function seeded(): { mock: MockApi; ids: Record<string, string> } {
  const mock = createMockApi();
  const [chair, sofa, evil] = mock.library.seed([
    { name: 'Visitor chair', kind: 'seat', families: ['Visitor Chair 02', 'Visitor Chair 03'], notes: ['exported in place, 24.7 m from the file\'s origin: centred'], origin: 'centre' },
    {
      name: 'Banquet sofa', kind: 'sofa', review: 'flagged', reviewNote: 'The back is open', reviewedAt: '2026-12-11T09:00:00Z',
      check: { piece: { gapMm: 1.2, sizePct: 0.5, areaPct: 1.1, factor: 1.5 }, close: { gapMm: 0.6, sizePct: 0.3, areaPct: 0.8, factor: 1 } },
    },
    { name: EVIL, kind: 'other', families: [EVIL], review: 'ok' },
  ]);
  return { mock, ids: { chair: chair!.key, sofa: sofa!.key, evil: evil!.key } };
}

const rows = () => qa('[data-testid=library-row]');
const rowOf = (key: string) => q(`[data-testid=library-row][data-key="${key}"]`)!;
const byTestId = (el: Element, id: string) => el.querySelector(`[data-testid=${id}]`);
const writes = (mock: MockApi, method: string, prefix = '/api/library/models') =>
  mock.requests.filter(r => r.method === method && r.path.startsWith(prefix));
const bodyOf = (r: { body?: string | null }) => JSON.parse(r.body ?? '{}') as Record<string, unknown>;

async function openPanel(app: Awaited<ReturnType<typeof openApp>>, key: string) {
  await waitFor(() => rowOf(key));
  await click(rowOf(key));
  return waitFor(() => q(`[data-testid=model-panel][data-key="${key}"]`));
}

describe('the route and the list', () => {
  it('/library lists the models by name, with their kind, families, triangle counts, needs and review states', async () => {
    const { mock, ids } = seeded();
    await openApp('/library', { mock });
    await waitFor(() => rows().length === 3);
    expect(rows().map(r => text(byTestId(r, 'row-name')))).toEqual([EVIL, 'Banquet sofa', 'Visitor chair']);   // 'en' collation: punctuation sorts first
    expect(text(q('[data-testid=library-count]'))).toBe('3 models');
    const chair = rowOf(ids.chair!);
    expect(text(byTestId(chair, 'row-kind'))).toBe('Chair / stool');
    expect(text(byTestId(chair, 'row-families'))).toBe('Visitor Chair 02, Visitor Chair 03');
    expect(text(byTestId(chair, 'row-triangles'))).toBe('4,998 / 9,996');
    expect(text(byTestId(chair, 'row-review'))).toBe('Not looked at yet');
    expect(byTestId(chair, 'row-needed')).toBeNull();
    const sofa = rowOf(ids.sofa!);
    expect(text(byTestId(sofa, 'row-needed'))).toBe('needed 1.5x');
    expect(text(byTestId(sofa, 'row-review'))).toBe('Flagged');
    expect(text(byTestId(rowOf(ids.evil!), 'row-review'))).toBe('Looks right');
    expect(document.title).toBe('Library · Walkthrough');
    expect(q('[data-testid=app-bar-title]')!.textContent).toBe('Library');
    expect(q('[data-testid=back-to-projects]')).not.toBeNull();
  });

  it('sorts by name with the en collation, whatever the order the API gave', async () => {
    const mock = createMockApi();
    mock.library.seed([{ name: 'zebra stool' }, { name: 'Äpfel bench' }, { name: 'apple table' }, { name: 'Bar stool' }]);
    await openApp('/library', { mock });
    await waitFor(() => rows().length === 4);
    expect(rows().map(r => text(byTestId(r, 'row-name')))).toEqual(['Äpfel bench', 'apple table', 'Bar stool', 'zebra stool'].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('shows names, families and notes as literal text: an HTML-looking name makes no element', async () => {
    const { mock, ids } = seeded();
    await openApp('/library', { mock });
    await waitFor(() => rows().length === 3);
    expect(text(byTestId(rowOf(ids.evil!), 'row-name'))).toBe(EVIL);
    expect(text(byTestId(rowOf(ids.evil!), 'row-families'))).toBe(EVIL);
    expect(document.body.querySelector('img')).toBeNull();
    await click(rowOf(ids.evil!));
    await waitFor(() => q('[data-testid=model-panel]'));
    expect(text(q('[data-testid=model-title]'))).toBe(EVIL);
    expect((q('[data-testid=model-name]') as HTMLInputElement).value).toBe(EVIL);
    expect(text(q('[data-testid=family-chip]'))).toBe(EVIL);
    expect(document.body.querySelector('img')).toBeNull();
    expect(document.body.querySelector('[onerror]')).toBeNull();
  });

  it('an empty library: a sentence and the Add button', async () => {
    await openApp('/library');
    await waitFor(() => q('[data-testid=library-empty]'));
    expect(text(q('[data-testid=library-empty]'))).toBe('The library has no models yet: add the first one with Add a model.');
    expect(text(q('[data-testid=library-add]'))).toBe('Add a model');
    expect(q('[data-testid=library-count]')).toBeNull();
    expect(q('[data-testid=library-list]')).toBeNull();
  });

  it('while the library loads: skeleton rows; when it cannot be read: the reason and Retry', async () => {
    let fail = true;
    const app = await openApp('/library', {
      fetch: { intercept: (m, p) => (fail && p === '/api/library' ? new Response(JSON.stringify({ error: { code: 'store_error', message: 'the library file is unreadable', details: null } }), { status: 500, headers: { 'content-type': 'application/json' } }) : undefined) },
    });
    const reason = await waitFor(() => q('[data-testid=library-error-reason]'));
    expect(text(reason)).toBe('the library file is unreadable');
    fail = false;
    app.mock.library.seed([{ name: 'Late chair' }]);
    await click(q('[data-testid=library-retry]'));
    await waitFor(() => rows().length === 1);
    expect(q('[data-testid=library-error]')).toBeNull();
  });

  it('the Projects page has a Library link in the app bar that goes to /library', async () => {
    const app = await openApp('/projects', { mock: seeded().mock });
    const link = await waitFor(() => q('[data-testid=app-bar] [data-testid=library-link]'));
    expect(link.getAttribute('href')).toBe('/library');
    expect(text(link)).toBe('Library');
    await click(link);
    await waitFor(() => app.router.state.location.pathname === '/library');
    await waitFor(() => rows().length === 3);
  });
});

describe('the selected model', () => {
  it('shows its numbers, origin, original, copies and notes, and one preview of the every-piece copy', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    const panel = await openPanel(app, ids.chair!);
    expect(rowOf(ids.chair!).getAttribute('aria-current')).toBe('true');
    expect(text(q('[data-testid=model-title]'))).toBe('Visitor chair');
    expect(text(q('[data-testid=model-size]'))).toBe('620 × 800 × 605 mm');
    expect(text(q('[data-testid=model-origin]'))).toBe('centred on its box (exported in place)');
    expect(text(q('[data-testid=model-original]'))).toBe('Visitor chair.glb · GLB · 41,921 triangles');
    const piece = byTestId(panel, 'copy-piece')!;
    expect(qa('[data-testid=copy-piece] [data-cell]').map(c => text(c))).toEqual(['4,998', '5,000', '0.4', '0.2', '0.9', '1x']);
    expect(qa('[data-testid=copy-close] [data-cell]').map(c => text(c))).toEqual(['9,996', '10,000', '0.4', '0.2', '0.9', '1x']);
    expect(piece).not.toBeNull();
    expect(qa('[data-testid=model-notes] li').map(li => text(li))).toEqual(["exported in place, 24.7 m from the file's origin: centred"]);
    expect(text(q('[data-testid=model-review]'))).toBe('Not looked at yet');
    expect(q('[data-testid=model-review-note]')).toBeNull();
    const sha = mock.library.models().find(m => m.key === ids.chair)!.copies.piece.sha1;
    await waitFor(() => lastShown().length === 1);
    expect(lastShown()).toEqual([`/api/library/blobs/${sha}`]);
    expect(live().length).toBe(1);                                     // StrictMode's create -> dispose -> create left one
    expect(previews.length).toBe(2);
    expect(previews[0]!.disposed).toBe(true);
  });

  it('the Every piece / Close up toggle shows the other copy in the same preview; another model keeps the preview', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    const chair = mock.library.models().find(m => m.key === ids.chair)!;
    await waitFor(() => lastShown()[0] === `/api/library/blobs/${chair.copies.piece.sha1}`);
    expect(q('[data-testid=view-piece]')!.getAttribute('aria-pressed')).toBe('true');
    await click(q('[data-testid=view-close]'));
    await waitFor(() => lastShown()[0] === `/api/library/blobs/${chair.copies.close.sha1}`);
    expect(q('[data-testid=view-close]')!.getAttribute('aria-pressed')).toBe('true');
    const made = previews.length;
    const sofa = mock.library.models().find(m => m.key === ids.sofa)!;
    await click(rowOf(ids.sofa!));
    await waitFor(() => lastShown()[0] === `/api/library/blobs/${sofa.copies.piece.sha1}`);    // back on Every piece for the new model
    expect(q('[data-testid=view-piece]')!.getAttribute('aria-pressed')).toBe('true');
    expect(previews.length).toBe(made);                                // no new preview was made
    expect(text(q('[data-testid=model-review-note]'))).toBe('Flagged for the 3D team: The back is open');
  });

  it('a preview that cannot start says so, and one that cannot show a file says why', async () => {
    const { mock, ids } = seeded();
    hooks.unavailable = true;
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    expect(text(q('[data-testid=model-preview-unavailable]'))).toBe('Preview unavailable');
    expect(text(q('[data-testid=model-title]'))).toBe('Visitor chair');   // the rest of the panel works
    await closeAll();
    resetPreviews();
    hooks.showError = 'the file is not a GLB file';
    const again = await openApp('/library', { mock });
    await openPanel(again, ids.chair!);
    expect(text(await waitFor(() => q('[data-testid=model-preview-error]')))).toBe("Can't show this model: the file is not a GLB file");
  });

  it('disposes the preview when the page is left', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    expect(live().length).toBe(1);
    await click(q('[data-testid=back-to-projects]'));
    await waitFor(() => app.router.state.location.pathname === '/projects');
    expect(live().length).toBe(0);
  });
});

describe('review', () => {
  it('"Looks right" saves review ok and an empty note, with If-Match of the revision it has', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.sofa!);
    const before = mock.library.revision;
    await click(q('[data-testid=review-ok]'));
    await waitFor(() => text(byTestId(rowOf(ids.sofa!), 'row-review')) === 'Looks right');
    const [put] = writes(mock, 'PUT');
    expect(put!.path).toBe(`/api/library/models/${ids.sofa}`);
    expect(bodyOf(put!)).toEqual({ review: 'ok', reviewNote: '' });
    expect(put!.headers?.['if-match']).toBe(`"${before}"`);
    expect(mock.library.revision).toBe(before + 1);
    expect(mock.library.models().find(m => m.key === ids.sofa)).toMatchObject({ review: 'ok' });
    expect(mock.library.models().find(m => m.key === ids.sofa)).not.toHaveProperty('reviewNote');
    expect(q('[data-testid=model-review-note]')).toBeNull();
    // a second write sends the revision of the first answer
    await click(q('[data-testid=review-ok]'));
    await waitFor(() => writes(mock, 'PUT').length === 2);
    expect(writes(mock, 'PUT')[1]!.headers?.['if-match']).toBe(`"${before + 1}"`);
  });

  it('"Flag for the 3D team" needs a sentence (1 to 500 characters, trimmed); Flag saves it', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    expect(q('[data-testid=flag-form]')).toBeNull();
    await click(q('[data-testid=review-flag]'));
    const submit = await waitFor(() => q('[data-testid=flag-submit]') as HTMLButtonElement | null);
    expect(submit.disabled).toBe(true);
    await typeInto(q('[data-testid=flag-note]'), '   ');
    expect(submit.disabled).toBe(true);
    await typeInto(q('[data-testid=flag-note]'), 'x'.repeat(501));
    expect(submit.disabled).toBe(true);
    await typeInto(q('[data-testid=flag-note]'), '  The seat is too thin.  ');
    expect(submit.disabled).toBe(false);
    await click(submit);
    await waitFor(() => text(q('[data-testid=model-review]')) === 'Flagged');
    expect(bodyOf(writes(mock, 'PUT')[0]!)).toEqual({ review: 'flagged', reviewNote: 'The seat is too thin.' });
    expect(text(q('[data-testid=model-review-note]'))).toBe('Flagged for the 3D team: The seat is too thin.');
    expect(q('[data-testid=flag-form]')).toBeNull();
    expect(text(byTestId(rowOf(ids.chair!), 'row-review'))).toBe('Flagged');
  });

  it('Cancel closes the flag box and sends nothing', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    await click(q('[data-testid=review-flag]'));
    await typeInto(await waitFor(() => q('[data-testid=flag-note]')), 'Something');
    await click(q('[data-testid=flag-cancel]'));
    expect(q('[data-testid=flag-form]')).toBeNull();
    expect(writes(mock, 'PUT')).toEqual([]);
  });

  it('a 422 shows the API\'s problems as a list', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', {
      mock,
      fetch: {
        intercept: (m) => (m === 'PUT' ? new Response(JSON.stringify({ error: { code: 'invalid_library_entry', message: 'the name must be 1 to 60 characters (it has 0) (and 1 more: see details.problems)', details: { problems: ['the name must be 1 to 60 characters (it has 0)', 'the kind is not one of the 22 kinds'], count: 2 } } }), { status: 422, headers: { 'content-type': 'application/json' } }) : undefined),
      },
    });
    await openPanel(app, ids.chair!);
    await click(q('[data-testid=review-ok]'));
    await waitFor(() => q('[data-testid=model-failure-problems]'));
    expect(qa('[data-testid=model-failure-problems] li').map(li => text(li))).toEqual(['the name must be 1 to 60 characters (it has 0)', 'the kind is not one of the 22 kinds']);
  });
});

describe('families', () => {
  it('chips, a datalist of the known families with their kind and boxes; Add saves the new list', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    expect(qa('[data-testid=family-chip]').map(c => text(c))).toEqual(['Visitor Chair 02', 'Visitor Chair 03']);
    const options = qa('[data-testid=known-families] option');
    expect(options.map(o => o.getAttribute('value'))).toEqual(['Visitor Chair 02', 'Banquet Sofa', 'Working Table']);
    expect(options.map(o => o.getAttribute('label'))).toEqual([
      'Visitor Chair 02 (Chair / stool, 40 boxes)', 'Banquet Sofa (Sofa / armchair, 6 boxes)', 'Working Table (Table / desk, 12 boxes)',
    ]);
    expect((q('[data-testid=family-input]') as HTMLInputElement).getAttribute('list')).toBe(q('[data-testid=known-families]')!.id);
    const add = q('[data-testid=family-add]') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    await typeInto(q('[data-testid=family-input]'), '  Working Table ');
    expect(add.disabled).toBe(false);
    await click(add);
    await waitFor(() => qa('[data-testid=family-chip]').length === 3);
    expect(bodyOf(writes(mock, 'PUT')[0]!)).toEqual({ families: ['Visitor Chair 02', 'Visitor Chair 03', 'Working Table'] });
    expect(writes(mock, 'PUT')[0]!.headers?.['if-match']).toBe('"1"');
    expect((q('[data-testid=family-input]') as HTMLInputElement).value).toBe('');
    expect(text(byTestId(rowOf(ids.chair!), 'row-families'))).toBe('Visitor Chair 02, Visitor Chair 03, Working Table');
  });

  it('a family already there (in the one family form) is ignored: nothing is sent', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    await typeInto(q('[data-testid=family-input]'), 'visitorchair02');
    await click(q('[data-testid=family-add]'));
    await settle(20);
    expect(writes(mock, 'PUT')).toEqual([]);
    expect(qa('[data-testid=family-chip]').length).toBe(2);
    expect((q('[data-testid=family-input]') as HTMLInputElement).value).toBe('');
  });

  it('the remove button saves the list without that family', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    expect(q('[data-testid=family-remove]')!.getAttribute('aria-label')).toBe('Remove Visitor Chair 02');
    await click(q('[data-testid=family-remove]'));
    await waitFor(() => qa('[data-testid=family-chip]').length === 1);
    expect(bodyOf(writes(mock, 'PUT')[0]!)).toEqual({ families: ['Visitor Chair 03'] });
    await click(q('[data-testid=family-remove]'));
    await waitFor(() => q('[data-testid=families-none]'));
    expect(bodyOf(writes(mock, 'PUT')[1]!)).toEqual({ families: [] });
  });

  it('a family another model holds: 409 family_taken shows the API\'s sentence and keeps the typed family', async () => {
    const { mock, ids } = seeded();
    mock.library.seed([{ name: 'Working table', kind: 'table', families: ['Working Table'] }]);
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    await typeInto(q('[data-testid=family-input]'), 'working  table');
    await click(q('[data-testid=family-add]'));
    const note = await waitFor(() => q('[data-testid=model-failure-message]'));
    const holder = mock.library.models().find(m => m.name === 'Working table')!;
    expect(note.textContent).toBe(`the family 'working  table' already belongs to the model 'Working table' (${holder.key}): a family belongs to at most one model`);
    expect(qa('[data-testid=family-chip]').length).toBe(2);
    expect((q('[data-testid=family-input]') as HTMLInputElement).value).toBe('working  table');
    expect((q('[data-testid=family-add]') as HTMLButtonElement).disabled).toBe(false);          // the write is over: buttons are back
  });
});

describe('name and kind', () => {
  it('Save sends what changed; after a kind change the copies sentence is shown', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    const save = q('[data-testid=model-save]') as HTMLButtonElement;
    expect(save.disabled).toBe(true);                                    // nothing changed
    expect((q('[data-testid=model-kind]') as HTMLSelectElement).options.length).toBe(22);
    await typeInto(q('[data-testid=model-name]'), '   ');
    expect(save.disabled).toBe(true);                                    // not 1 - 60 characters once trimmed
    await typeInto(q('[data-testid=model-name]'), '  Visitor armchair  ');
    await choose(q('[data-testid=model-kind]'), 'sofa');
    expect(save.disabled).toBe(false);
    expect(q('[data-testid=kind-note]')).toBeNull();
    await click(save);
    await waitFor(() => text(q('[data-testid=model-title]')) === 'Visitor armchair');
    expect(bodyOf(writes(mock, 'PUT')[0]!)).toEqual({ name: 'Visitor armchair', kind: 'sofa' });
    expect(text(q('[data-testid=kind-note]'))).toBe('The copies keep the triangles they were made with; import the file again to slim it for the new kind.');
    expect(text(byTestId(rowOf(ids.chair!), 'row-kind'))).toBe('Sofa / armchair');
    expect(save.disabled).toBe(true);
    // a name alone: no kind in the body, no sentence
    await typeInto(q('[data-testid=model-name]'), 'Armchair');
    await click(save);
    await waitFor(() => text(q('[data-testid=model-title]')) === 'Armchair');
    expect(bodyOf(writes(mock, 'PUT')[1]!)).toEqual({ name: 'Armchair' });
    expect(q('[data-testid=kind-note]')).toBeNull();
  });
});

describe('a library changed elsewhere', () => {
  it('a stale revision answers 412: the library is read again, the sentence is shown, and the next try goes through', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    // someone else renames the model and saves: this page's revision is stale
    const other = mock.library.models().find(m => m.key === ids.chair)!;
    mock.handle({ method: 'PUT', path: `/api/library/models/${ids.chair}`, headers: { 'if-match': `"${mock.library.revision}"` }, body: JSON.stringify({ name: 'Renamed elsewhere' }) });
    await typeInto(q('[data-testid=model-name]'), 'My own name');
    const stale = mock.library.revision - 1;
    await click(q('[data-testid=model-save]'));
    const note = await waitFor(() => q('[data-testid=model-failure-message]'));
    expect(text(note)).toBe('The library changed meanwhile: it is shown again; try once more.');
    expect(writes(mock, 'PUT').at(-1)!.headers?.['if-match']).toBe(`"${stale}"`);
    await waitFor(() => text(byTestId(rowOf(ids.chair!), 'row-name')) === 'Renamed elsewhere');
    expect(text(q('[data-testid=model-title]'))).toBe('Renamed elsewhere');
    expect((q('[data-testid=model-name]') as HTMLInputElement).value).toBe('Renamed elsewhere');   // the fields show the library's own again
    expect(other.name).toBe('Visitor chair');
    expect(mock.library.models().find(m => m.key === ids.chair)!.name).toBe('Renamed elsewhere');
    // try once more: the new revision is sent
    await typeInto(q('[data-testid=model-name]'), 'My own name');
    await click(q('[data-testid=model-save]'));
    await waitFor(() => text(q('[data-testid=model-title]')) === 'My own name');
    expect(writes(mock, 'PUT').at(-1)!.headers?.['if-match']).toBe(`"${mock.library.revision - 1}"`);
    expect(q('[data-testid=model-failure]')).toBeNull();
  });

  it('a library changed elsewhere that no longer holds the model: the panel goes', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    mock.handle({ method: 'DELETE', path: `/api/library/models/${ids.chair}` });
    await click(q('[data-testid=review-ok]'));
    await waitFor(() => !q('[data-testid=model-panel]'));
    expect(rows().length).toBe(2);
    expect(q('[data-testid=library-hint]')).not.toBeNull();
  });
});

describe('delete', () => {
  it('asks first (Cancel sends nothing), then deletes with If-Match and the row goes', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.chair!);
    answer = false;
    await click(q('[data-testid=model-delete]'));
    expect(asked).toEqual(['Delete Visitor chair from the library? Versions that chose it show the box instead. This cannot be undone.']);
    await settle(20);
    expect(writes(mock, 'DELETE')).toEqual([]);
    expect(rows().length).toBe(3);
    answer = true;
    const before = mock.library.revision;
    const sha = mock.library.models().find(m => m.key === ids.chair)!.copies.piece.sha1;
    await click(q('[data-testid=model-delete]'));
    await waitFor(() => rows().length === 2);
    expect(writes(mock, 'DELETE').map(r => [r.path, r.headers?.['if-match']])).toEqual([[`/api/library/models/${ids.chair}`, `"${before}"`]]);
    expect(mock.library.models().map(m => m.key)).not.toContain(ids.chair);
    expect(mock.library.hasBlob(sha)).toBe(false);
    expect(q('[data-testid=model-panel]')).toBeNull();
    expect(text(q('[data-testid=library-count]'))).toBe('2 models');
  });

  it('the confirm shows an HTML-looking name as plain text', async () => {
    const { mock, ids } = seeded();
    const app = await openApp('/library', { mock });
    await openPanel(app, ids.evil!);
    answer = false;
    await click(q('[data-testid=model-delete]'));
    expect(asked[0]).toBe(`Delete ${EVIL} from the library? Versions that chose it show the box instead. This cannot be undone.`);
  });
});
