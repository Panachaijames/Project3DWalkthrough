// Delta check of the BER fixes (R2-4, R4-7): the line under the app bar follows the viewer's record (fileState). After
// the line's own Undo, staff delete by hand one box the file had deleted: does the page take the file's heights again and
// offer the file's Undo again? The helpers are MaxSendPanel.test.tsx's, copied.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { act } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { createRoutes } from '@/router';
import { fakeViewerLog, resetFakeViewer } from '@webtest/fake-viewer';
import { click, render, stubWebGL, text, waitFor } from '@webtest/helpers';
import { createMockApi, type MockApi } from '@webtest/mock-api/core';
import { mockFetch } from '@webtest/mock-api/fetch';
import { FIXTURES_DIR } from '@webtest/mock-api/fixtures';

vi.mock('@walkthrough/viewer', async () => vi.importActual('@webtest/fake-viewer'));

const PAGE = '/projects/bank-sampeng/v/2';
const SEND = '/api/projects/bank-sampeng/versions/2/furniture-max-send';
const sendText = (name: string) => readFileSync(path.join(FIXTURES_DIR, 'boxes', 'max-send', name), 'utf8');

let restoreWebGL: () => void = () => undefined;
beforeEach(() => { resetFakeViewer(); restoreWebGL = stubWebGL(); localStorage.clear(); });
const opened: { unmount(): Promise<void> }[] = [];
afterEach(async () => {
  while (opened.length) await opened.pop()!.unmount();
  restoreWebGL();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

async function openPage(mock: MockApi) {
  vi.stubGlobal('fetch', mockFetch(mock));
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [PAGE] });
  const v = await render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  opened.push(v);
  await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
}
const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);
const viewer = () => window.__fakeViewer!.viewers.at(-1)!;
const posts = (mock: MockApi) => mock.requests.filter(r => r.method === 'POST' && r.path === SEND).map(r => JSON.parse(r.body ?? '') as Record<string, unknown>);
const statusText = () => text(q('[data-testid=heights-status-text]'));
async function pick(name: string) {
  const input = q('[data-testid=max-send-file]') as HTMLInputElement;
  const file = new File([sendText(name)], name, { type: 'application/json' });
  await act(async () => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const answered = () => waitFor(() => q('[data-testid=max-send-panel]')?.getAttribute('data-phase') === 'answer');

describe('delta: the line follows the record', () => {
  it('after the line\'s Undo, a box the file deleted is deleted by hand: the file\'s heights stay out, the line stays undone', async () => {
    const mock = createMockApi();
    mock.setSaved('bank-sampeng', 2, { seat: 300 }, {}, {});            // the app's seats 300 mm; the file's boxes 450
    await openPage(mock);
    const h0 = viewer().getHeights();
    await click(q('[data-testid=max-send-open]'));
    await waitFor(() => q('[data-testid=max-send-panel]'));
    await pick('deleted.json');                                          // L1-seat-004 deleted in 3ds Max
    await answered();
    await click(q('[data-testid=max-send-take-height][data-kind=seat]'));
    await waitFor(() => posts(mock).at(-1)?.takeHeights !== undefined);
    await answered();
    await click(q('[data-testid=max-send-apply]'));
    await waitFor(() => statusText() === 'Furniture saved');
    const h1 = viewer().getHeights();
    console.log('applied: line', JSON.stringify(text(q('[data-testid=max-send-applied-text]'))), 'heights', JSON.stringify(h1), 'seat-004', JSON.stringify(viewer().getFurnitureEdits!().pieceEdits?.['L1-seat-004']));
    // the line's Undo: the chair is back, the heights as they were
    await click(q('[data-testid=max-send-undo]'));
    await waitFor(() => statusText() === 'Furniture saved');
    const undone = text(q('[data-testid=max-send-applied-text]'));
    console.log('line Undo: line', JSON.stringify(undone), 'heights', JSON.stringify(viewer().getHeights()), 'seat-004', JSON.stringify(viewer().getFurnitureEdits!().pieceEdits?.['L1-seat-004']));
    expect(viewer().getHeights()).toEqual(h0);
    // staff delete that one chair by hand (as a click on it and Delete)
    await act(async () => { viewer().furniture!.removePiece!('L1-seat-004'); });
    await waitFor(() => statusText() === 'Furniture saved');
    console.log('hand delete: line', JSON.stringify(text(q('[data-testid=max-send-applied-text]'))), 'Undo shown', !!q('[data-testid=max-send-undo]'), 'heights', JSON.stringify(viewer().getHeights()), 'saved heights', JSON.stringify(mock.saved('bank-sampeng', 2).heights));
    const heightsAfter = viewer().getHeights(), lineAfter = text(q('[data-testid=max-send-applied-text]'));
    if (q('[data-testid=max-send-undo]')) {
      await click(q('[data-testid=max-send-undo]'));
      await waitFor(() => statusText() === 'Furniture saved');
      console.log('second line Undo: seat-004', JSON.stringify(viewer().getFurnitureEdits!().pieceEdits?.['L1-seat-004'] ?? null), 'line', JSON.stringify(text(q('[data-testid=max-send-applied-text]'))));
    }
    expect(heightsAfter).toEqual(h0);                                   // nobody asked for the file's heights again
    expect(lineAfter).toBe(undone);
  });
});
