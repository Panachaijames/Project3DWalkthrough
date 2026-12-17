// The Light panel (step FV, work order M3c; components/LightPanel.tsx, lib/finishesPanel.ts; docs/fv/FV-DESIGN.md FV-3.1 item 3,
// FV-3.6): the panel itself over a stub viewer and a stub saver (modes, the dial, the number, the hour, the shadows, the save after
// about 400 ms of quiet or at once on release), the pure helpers, then the version page over the mock API and the fake viewer.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LightSetting, SceneEdits, Viewer } from '@walkthrough/viewer';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { getFurnitureHeightsQueryKey } from '@/api/generated/@tanstack/react-query.gen';
import { BASE_CSS } from '../../../../packages/viewer/src/ui/css';
import { LIGHT_PANEL_PX, LIGHT_SAVE_MS, LightPanel, type LightPanelProps } from '@/components/LightPanel';
import { hourText, lightWith, northAt, parseNorth, quarterHour, turnNorth, wrapNorth } from '@/lib/finishesPanel';
import { createRoutes } from '@/router';
import { fakeViewerLog, resetFakeViewer } from '../fake-viewer';
import { click, render, settle, stubWebGL, text, typeInto, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { mockFetch } from '../mock-api/fetch';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));

const q = (selector: string) => document.body.querySelector(selector);
const mode = (m: 'asbuilt' | 'day' | 'night') => q(`[data-testid=light-mode][data-mode=${m}]`);
const dial = () => q('[data-testid=light-dial]')!;
const panel = () => q('[data-testid=light-panel]')!;

function stubViewer(initial: SceneEdits = {}) {
  let edits: SceneEdits = JSON.parse(JSON.stringify(initial)) as SceneEdits;
  const set = vi.fn((e: SceneEdits) => { edits = JSON.parse(JSON.stringify(e)) as SceneEdits; });
  const viewer = { getSceneEdits: () => JSON.parse(JSON.stringify(edits)) as SceneEdits, setSceneEdits: set } as unknown as Viewer;
  return { viewer, set, edits: () => edits, put: (e: SceneEdits) => { edits = JSON.parse(JSON.stringify(e)) as SceneEdits; } };
}

function setup(initial: SceneEdits = {}) {
  const v = stubViewer(initial);
  const changeScene = vi.fn();
  const onClose = vi.fn();
  const props = (extra: Partial<LightPanelProps> = {}): LightPanelProps => ({ top: 48, viewer: () => v.viewer, saver: { changeScene }, tick: 0, onClose, ...extra });
  return { v, changeScene, onClose, props };
}

const key = async (el: Element, k: string, init: KeyboardEventInit = {}, type: 'keydown' | 'keyup' = 'keydown') => {
  await act(async () => { el.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init })); });
};
const press = async (el: Element, k: string, init: KeyboardEventInit = {}) => { await key(el, k, init, 'keydown'); await key(el, k, init, 'keyup'); };
const pointer = async (el: Element, type: 'pointerdown' | 'pointermove' | 'pointerup', x = 0, y = 0) => {
  await act(async () => { el.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true })); });
};
const blur = async (el: Element) => { await act(async () => { el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); };
const DAY: LightSetting = { mode: 'day', north: 0, hour: 12 };

describe('the pure helpers', () => {
  it('wrapNorth: into [0, 360) to 0.01; the dial\'s keys: arrows 1 degree, Shift 15, any other key none', () => {
    expect([wrapNorth(0), wrapNorth(360), wrapNorth(-1), wrapNorth(725.126), wrapNorth(359.999), wrapNorth(Number.NaN)]).toEqual([0, 0, 359, 5.13, 0, 0]);
    expect([turnNorth(0, 'ArrowRight', false), turnNorth(0, 'ArrowUp', false), turnNorth(0, 'ArrowLeft', false), turnNorth(0, 'ArrowDown', false)]).toEqual([1, 1, 359, 359]);
    expect([turnNorth(350, 'ArrowRight', true), turnNorth(10, 'ArrowLeft', true)]).toEqual([5, 355]);
    expect([turnNorth(10, 'a', false), turnNorth(10, 'Tab', true)]).toEqual([null, null]);
  });
  it('parseNorth: 0 to 359.99 to 0.01 degree; a comma is the decimal point; anything else is none', () => {
    expect([parseNorth('0'), parseNorth('359.99'), parseNorth(' 45,5 '), parseNorth('12.345')]).toEqual([0, 359.99, 45.5, 12.35]);
    expect([parseNorth('360'), parseNorth('-1'), parseNorth(''), parseNorth('abc'), parseNorth('1e2'), parseNorth('359.999')]).toEqual([null, null, null, null, null, null]);
  });
  it('northAt: the bearing of a point from the dial\'s centre, 0 at the top, clockwise', () => {
    expect([northAt(0, -10), northAt(10, 0), northAt(0, 10), northAt(-10, 0), northAt(10, -10)]).toEqual([0, 90, 180, 270, 45]);
  });
  it('hours: quarters from 6 to 18, written 9:15; lightWith keeps what was set and starts at north 0, 12:00', () => {
    expect([quarterHour(9.3), quarterHour(3), quarterHour(30), quarterHour(Number.NaN)]).toEqual([9.25, 6, 18, 12]);
    expect([hourText(9.25), hourText(12), hourText(6), hourText(18), hourText(17.75)]).toEqual(['9:15', '12:00', '6:00', '18:00', '17:45']);
    expect(lightWith(null, { mode: 'day' })).toEqual(DAY);
    expect(lightWith({ mode: 'day', north: 30, hour: 9.25, shadows: true }, { mode: 'night' })).toEqual({ mode: 'night', north: 30, hour: 9.25, shadows: true });
    expect(lightWith({ mode: 'day', north: 30, hour: 9.25, shadows: true }, { shadows: false })).toEqual({ mode: 'day', north: 30, hour: 9.25 });
  });
});

describe('Light panel: the modes', () => {
  it('as built (no light saved): the note, no dial, hour or shadows', async () => {
    const { props } = setup();
    const m = await render(<LightPanel {...props()} />);
    expect(panel().getAttribute('data-choice')).toBe('asbuilt');
    expect(mode('asbuilt')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('[data-testid=light-asbuilt-note]')).not.toBeNull();
    for (const id of ['light-dial', 'light-north', 'light-hour', 'light-shadows']) expect(q(`[data-testid=${id}]`), id).toBeNull();
    await m.unmount();
  });

  it('Daylight starts at north 0 and 12:00, shows the dial, the number, the hour and the shadows tick; the viewer and the saver are told at once', async () => {
    const { v, changeScene, props } = setup({ looks: { walls: '#aabbcc' } });
    const m = await render(<LightPanel {...props()} />);
    await click(mode('day'));
    expect(v.set).toHaveBeenLastCalledWith({ looks: { walls: '#aabbcc' }, light: DAY });      // the other members as they were
    expect(changeScene).toHaveBeenCalledTimes(1);
    expect(changeScene).toHaveBeenLastCalledWith({ looks: { walls: '#aabbcc' }, light: DAY });
    expect(panel().getAttribute('data-choice')).toBe('day');
    expect(dial().getAttribute('data-north')).toBe('0');
    expect((q('[data-testid=light-north]') as HTMLInputElement).value).toBe('0');
    expect(text(q('[data-testid=light-hour-text]'))).toBe('12:00');
    expect((q('[data-testid=light-shadows]') as HTMLInputElement).checked).toBe(false);
    await m.unmount();
  });

  it('Night: the dial and the number stay, the hour and the shadows tick are Daylight only; north, hour and shadows are kept across the modes', async () => {
    const { v, props } = setup({ light: { mode: 'day', north: 30, hour: 9.25, shadows: true } });
    const m = await render(<LightPanel {...props()} />);
    await click(mode('night'));
    expect(v.edits().light).toEqual({ mode: 'night', north: 30, hour: 9.25, shadows: true });
    expect(q('[data-testid=light-dial]')).not.toBeNull();
    expect(q('[data-testid=light-hour]')).toBeNull();
    expect(q('[data-testid=light-shadows]')).toBeNull();
    await click(mode('day'));
    expect(v.edits().light).toEqual({ mode: 'day', north: 30, hour: 9.25, shadows: true });
    expect((q('[data-testid=light-shadows]') as HTMLInputElement).checked).toBe(true);
    await m.unmount();
  });

  it('As built takes the light away: the viewer and the saver get the scene without the key', async () => {
    const { v, changeScene, props } = setup({ light: { mode: 'night', north: 90, hour: 12 }, finishes: { on: true } });
    const m = await render(<LightPanel {...props()} />);
    await click(mode('asbuilt'));
    expect(v.edits()).toEqual({ finishes: { on: true } });
    expect(v.edits()).not.toHaveProperty('light');
    expect(changeScene).toHaveBeenLastCalledWith({ finishes: { on: true } });
    expect(q('[data-testid=light-dial]')).toBeNull();
    await click(mode('asbuilt'));                                                           // already so: nothing
    expect(changeScene).toHaveBeenCalledTimes(1);
    await m.unmount();
  });

  it('Esc and the close button close it', async () => {
    const { onClose, props } = setup();
    const m = await render(<LightPanel {...props()} />);
    await click(q('[data-testid=light-close]'));
    await act(async () => { panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(2);
    await m.unmount();
  });
});

describe('Light panel: north', () => {
  it('the needle turns with the bearing', async () => {
    const { props } = setup({ light: { mode: 'day', north: 90, hour: 12 } });
    const m = await render(<LightPanel {...props()} />);
    expect(q('[data-testid=light-needle]')!.getAttribute('transform')).toBe('rotate(90)');
    expect(dial().getAttribute('role')).toBe('slider');
    expect(dial().getAttribute('aria-valuenow')).toBe('90');
    await m.unmount();
  });

  it('arrow keys on the dial turn it 1 degree, Shift 15; a key up sends it at once; the left arrow wraps below 0', async () => {
    const { v, changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    await press(dial(), 'ArrowRight');
    expect(v.edits().light).toEqual({ ...DAY, north: 1 });
    expect(changeScene).toHaveBeenCalledTimes(1);                                           // the key up: at once
    await press(dial(), 'ArrowRight', { shiftKey: true });
    expect(v.edits().light).toEqual({ ...DAY, north: 16 });
    await press(dial(), 'ArrowUp');
    await press(dial(), 'ArrowDown', { shiftKey: true });
    expect(v.edits().light).toEqual({ ...DAY, north: 2 });
    await press(dial(), 'ArrowLeft', { shiftKey: true });                                   // 2 - 15
    expect(v.edits().light).toEqual({ ...DAY, north: 347 });
    expect(dial().getAttribute('data-north')).toBe('347');
    expect((q('[data-testid=light-north]') as HTMLInputElement).value).toBe('347');
    await press(dial(), 'a');                                                               // not a dial key
    expect(changeScene).toHaveBeenCalledTimes(5);
    await m.unmount();
  });

  it('dragging the dial turns it to the pointer\'s bearing and sends on release', async () => {
    const { v, changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    await pointer(dial(), 'pointerdown', 100, 0);                                           // happy-dom: the dial's centre is (0, 0): due east
    expect(v.edits().light).toMatchObject({ north: 90 });
    await pointer(dial(), 'pointermove', 0, 100);
    expect(v.edits().light).toMatchObject({ north: 180 });
    await pointer(dial(), 'pointermove', -100, -100);
    expect(v.edits().light).toMatchObject({ north: 315 });
    expect(changeScene).not.toHaveBeenCalled();                                             // still dragging
    await pointer(dial(), 'pointerup');
    expect(changeScene).toHaveBeenCalledTimes(1);
    expect(changeScene).toHaveBeenLastCalledWith({ light: { ...DAY, north: 315 } });
    await pointer(dial(), 'pointermove', 100, 0);                                           // not dragging any more
    expect(v.edits().light).toMatchObject({ north: 315 });
    await m.unmount();
  });

  it('the number: 0 - 359.99 turns the dial; a comma works; out of range or odd text is marked and changes nothing; leaving the field shows the real value', async () => {
    const { v, changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    const field = () => q('[data-testid=light-north]') as HTMLInputElement;
    await typeInto(field(), '45.5');
    expect(v.edits().light).toMatchObject({ north: 45.5 });
    expect(dial().getAttribute('data-north')).toBe('45.5');
    await typeInto(field(), '359.99');
    expect(v.edits().light).toMatchObject({ north: 359.99 });
    await typeInto(field(), '400');
    expect(v.edits().light).toMatchObject({ north: 359.99 });
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(field().value).toBe('400');                                                      // what was typed stays while typing
    await blur(field());
    expect(field().value).toBe('359.99');
    expect(field().hasAttribute('aria-invalid')).toBe(false);
    expect(changeScene).toHaveBeenCalledTimes(1);                                           // the blur sent what was pending, once
    expect(changeScene).toHaveBeenLastCalledWith({ light: { ...DAY, north: 359.99 } });
    await m.unmount();
  });
});

describe('Light panel: the hour and the shadows', () => {
  it('the slider: 6:00 to 18:00 by quarters, shown as 9:15; the viewer follows, the save waits', async () => {
    const { v, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    const slider = () => q('[data-testid=light-hour]') as HTMLInputElement;
    expect([slider().min, slider().max, slider().step]).toEqual(['6', '18', '0.25']);
    await typeInto(slider(), '9.25');
    expect(text(q('[data-testid=light-hour-text]'))).toBe('9:15');
    expect(v.edits().light).toEqual({ ...DAY, hour: 9.25 });
    await typeInto(slider(), '17.75');
    expect(text(q('[data-testid=light-hour-text]'))).toBe('17:45');
    await typeInto(slider(), '6');
    expect(text(q('[data-testid=light-hour-text]'))).toBe('6:00');
    expect(v.edits().light).toEqual({ ...DAY, hour: 6 });
    await m.unmount();
  });

  it('Sun shadows: a tick writes shadows: true at once; taking it away leaves the key out', async () => {
    const { v, changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    await click(q('[data-testid=light-shadows]'));
    expect(v.edits().light).toEqual({ ...DAY, shadows: true });
    expect(changeScene).toHaveBeenLastCalledWith({ light: { ...DAY, shadows: true } });
    await click(q('[data-testid=light-shadows]'));
    expect(v.edits().light).toEqual(DAY);
    expect(v.edits().light).not.toHaveProperty('shadows');
    expect(changeScene).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('a change made elsewhere shows when the page moves `tick`', async () => {
    const { v, props } = setup();
    const m = await render(<LightPanel {...props()} />);
    v.put({ light: { mode: 'day', north: 120, hour: 15, shadows: true } });
    await m.rerender(<LightPanel {...props({ tick: 1 })} />);
    expect(panel().getAttribute('data-choice')).toBe('day');
    expect(dial().getAttribute('data-north')).toBe('120');
    expect(text(q('[data-testid=light-hour-text]'))).toBe('15:00');
    v.put({});
    await m.rerender(<LightPanel {...props({ tick: 2 })} />);
    expect(panel().getAttribute('data-choice')).toBe('asbuilt');
    await m.unmount();
  });
});

describe('Light panel: the save waits about 400 ms of quiet, or goes at once on release', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const advance = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); };

  it('LIGHT_SAVE_MS is 400; a held key tells the saver once, with the last value, after the quiet', async () => {
    expect(LIGHT_SAVE_MS).toBe(400);
    const { v, changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    await key(dial(), 'ArrowRight');
    await advance(300);
    await key(dial(), 'ArrowRight');                                                        // key repeat: the wait starts again
    await advance(300);
    await key(dial(), 'ArrowRight', { shiftKey: true });
    expect(v.edits().light).toEqual({ ...DAY, north: 17 });                                 // the viewer followed every one
    await advance(399);
    expect(changeScene).not.toHaveBeenCalled();
    await advance(1);
    expect(changeScene).toHaveBeenCalledTimes(1);
    expect(changeScene).toHaveBeenLastCalledWith({ light: { ...DAY, north: 17 } });
    await advance(2_000);
    expect(changeScene).toHaveBeenCalledTimes(1);
    await m.unmount();
  });

  it('the slider is told after the quiet; letting go (a key up) tells it at once and the timer then has nothing left', async () => {
    const { changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    const slider = q('[data-testid=light-hour]') as HTMLInputElement;
    await typeInto(slider, '8');
    await typeInto(slider, '8.5');
    expect(changeScene).not.toHaveBeenCalled();
    await key(slider, 'ArrowRight', {}, 'keyup');
    expect(changeScene).toHaveBeenCalledTimes(1);
    expect(changeScene).toHaveBeenLastCalledWith({ light: { ...DAY, hour: 8.5 } });
    await advance(1_000);
    expect(changeScene).toHaveBeenCalledTimes(1);
    await m.unmount();
  });

  it('the panel going away sends what is pending', async () => {
    const { changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    await key(dial(), 'ArrowLeft');
    expect(changeScene).not.toHaveBeenCalled();
    await m.unmount();
    expect(changeScene).toHaveBeenCalledTimes(1);
    expect(changeScene).toHaveBeenLastCalledWith({ light: { ...DAY, north: 359 } });
  });

  it('a mode button flushes a pending change first and is saved at once', async () => {
    const { changeScene, props } = setup({ light: DAY });
    const m = await render(<LightPanel {...props()} />);
    await key(dial(), 'ArrowRight');
    await click(mode('night'));
    expect(changeScene).toHaveBeenCalledTimes(1);                                           // the north change and the mode went together
    expect(changeScene).toHaveBeenLastCalledWith({ light: { mode: 'night', north: 1, hour: 12 } });
    await m.unmount();
  });
});

// --------------------------------------------------------------------------------------------------------- the version page
const BANK = '/api/projects/bank-sampeng/versions/2';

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

async function openPage(mock: MockApi, page = '/projects/bank-sampeng/v/2') {
  vi.stubGlobal('fetch', mockFetch(mock));
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [page] });
  const v = await render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
  opened.push(v);
  await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
  return { v, mock, queryClient };
}
const viewer = () => window.__fakeViewer!.viewers.at(-1)!;
const puts = (mock: MockApi, path = BANK) => mock.requests
  .filter(r => r.method === 'PUT' && r.path === `${path}/furniture-heights`).map(r => JSON.parse(r.body ?? '') as Record<string, unknown>);
const openLight = async () => { await click(q('[data-testid=light-open]')); await waitFor(() => q('[data-testid=light-panel]')); };

describe('the version page: the light is saved', () => {
  it('Daylight, the hour and the shadows go to the viewer and, after the debounce, in one PUT: {heights: {}, light}; As built sends null', async () => {
    const mock = createMockApi();
    await openPage(mock);                                                                   // a version without rooms still has Light
    await openLight();
    await click(mode('day'));
    await typeInto(q('[data-testid=light-hour]'), '9.25');
    await click(q('[data-testid=light-shadows]'));
    expect(viewer().getSceneEdits!().light).toEqual({ mode: 'day', north: 0, hour: 9.25, shadows: true });
    await waitFor(() => mock.saved('bank-sampeng', 2).light?.shadows === true);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, light: { mode: 'day', north: 0, hour: 9.25, shadows: true } });
    expect(Object.keys(puts(mock).at(-1)!).sort()).toEqual(['heights', 'light']);
    await click(mode('asbuilt'));
    await waitFor(() => mock.saved('bank-sampeng', 2).light === undefined);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, light: null });
    expect(mock.version('bank-sampeng', 2)!.overrides).not.toHaveProperty('light');
  });

  it('a turn of the dial is saved once after it settles (the 400 ms, then the saver\'s own 600 ms)', async () => {
    const mock = createMockApi();
    await openPage(mock);
    await openLight();
    await click(mode('night'));
    await waitFor(() => mock.saved('bank-sampeng', 2).light?.mode === 'night');
    const before = puts(mock).length;
    for (let i = 0; i < 5; i += 1) await key(dial(), 'ArrowRight', { shiftKey: true });
    expect(viewer().getSceneEdits!().light).toMatchObject({ north: 75 });
    await waitFor(() => mock.saved('bank-sampeng', 2).light?.north === 75);
    expect(puts(mock)).toHaveLength(before + 1);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, light: { mode: 'night', north: 75, hour: 12 } });
  });

  it('the saved light starts the viewer and the panel; one saved elsewhere reaches the panel on a takeover', async () => {
    const mock = createMockApi();
    mock.setScene('bank-sampeng', 2, { light: { mode: 'day', north: 40, hour: 7.5 } });
    const { queryClient } = await openPage(mock);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.scene).toEqual({ light: { mode: 'day', north: 40, hour: 7.5 } });
    await openLight();
    expect(panel().getAttribute('data-choice')).toBe('day');
    expect(text(q('[data-testid=light-hour-text]'))).toBe('7:30');
    mock.setScene('bank-sampeng', 2, { light: { mode: 'night', north: 200, hour: 12 } });
    await act(async () => { await queryClient.invalidateQueries({ queryKey: getFurnitureHeightsQueryKey({ path: { projectId: 'bank-sampeng', version: 2 } }) }); });
    await waitFor(() => panel().getAttribute('data-choice') === 'night');
    expect(dial().getAttribute('data-north')).toBe('200');
    expect(puts(mock)).toEqual([]);                                                         // a takeover is not a save
    await settle(50);
  });

  it('a version without furniture saves the light alone: {heights: {}, light}', async () => {
    const mock = createMockApi();
    expect(mock.version('bank-sampeng', 1)!.hasFurniture).toBe(false);
    await openPage(mock, '/projects/bank-sampeng/v/1');
    await openLight();
    await click(mode('day'));
    await waitFor(() => mock.saved('bank-sampeng', 1).light?.mode === 'day');
    expect(puts(mock, '/api/projects/bank-sampeng/versions/1')).toEqual([{ heights: {}, light: DAY }]);
  });
});

// FVR R5-3: the Light panel is a fixed column at the left edge over the viewer; the viewer's own left panel (the legend, the
// modes: .wtv-panel, absolute at left 12 px) is wider than 320 px, so its last 40 - 50 px showed beside the Light panel.
describe('the Light panel covers the viewer\'s left panel (FVR R5-3)', () => {
  it('is at least as wide as the right edge of the viewer\'s .wtv-panel: its left, width, padding and border from the viewer\'s CSS', () => {
    const rule = /\.wtv \.wtv-panel \{[^}]*\}/.exec(BASE_CSS)![0];
    const left = Number(/left: (\d+)px/.exec(rule)![1]);
    const width = Number(/width: min\((\d+)px/.exec(rule)![1]);
    const padX = Number(/padding: \d+px (\d+)px/.exec(rule)![1]);
    const border = Number(/border: (\d+)px/.exec(rule)![1]);
    const edge = left + width + 2 * padX + 2 * border;             // content-box: the width is the content's
    expect(edge).toBe(372);                                        // the number the panel's width is read against
    expect(LIGHT_PANEL_PX).toBeGreaterThanOrEqual(edge);
  });

  it('draws the panel at that width', async () => {
    const { props } = setup();
    const view = await render(<LightPanel {...props()} />);
    expect((panel() as HTMLElement).style.width).toBe(`${LIGHT_PANEL_PX}px`);
    await view.unmount();
  });
});
