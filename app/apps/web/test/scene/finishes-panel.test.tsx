// The Finishes panel (step FV, work order M3c; components/FinishesPanel.tsx, lib/finishesPanel.ts; docs/fv/FV-DESIGN.md FV-3.1 item 2,
// FV-3.4): the panel itself over a stub viewer and a stub saver, then the version page over the mock API and the fake viewer (the
// loader's library and surfaces, the button, a roompick, the save, a 412 merge, a version without furniture).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Finishes, SceneEdits, Vec2, Viewer } from '@walkthrough/viewer';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { FinishesPanel, type FinishesPanelProps, type RoomPick } from '@/components/FinishesPanel';
import { NO_ROOMS_TEXT, nameSays, TOO_MANY_TEXT, unmatchedText } from '@/lib/finishesPanel';
import { createRoutes } from '@/router';
import { fakeViewerLog, resetFakeViewer } from '../fake-viewer';
import { click, render, settle, stubWebGL, text, waitFor } from '../helpers';
import { createMockApi, type MockApi } from '../mock-api/core';
import { mockFetch } from '../mock-api/fetch';
import { BATH, faceKey, LIBRARY, MEETING, OFFSET, SPACES, SURFACES, UNNAMED } from './finish-fixtures';

vi.mock('@walkthrough/viewer', async () => vi.importActual('../fake-viewer'));

const FLOORS = [{ key: 'L1', name: 'Level 1' }, { key: 'L2', name: 'Level 2' }];
const q = (selector: string, root: ParentNode = document.body) => root.querySelector(selector);
const qa = (selector: string, root: ParentNode = document.body) => [...root.querySelectorAll(selector)];
const pick = (room: string, member: string) => q(`[data-testid=finishes-pick][data-room="${room}"][data-member=${member}]`);
const option = (value: string) => q(`[data-testid=finishes-option][data-value="${value}"]`);
const row = (room: string) => q(`[data-testid=finishes-room][data-room="${room}"]`);

/** A viewer reduced to the two scene members the panel uses; `edits` is what it shows now. */
function stubViewer(initial: SceneEdits = {}) {
  let edits: SceneEdits = JSON.parse(JSON.stringify(initial)) as SceneEdits;
  const set = vi.fn((e: SceneEdits) => { edits = JSON.parse(JSON.stringify(e)) as SceneEdits; });
  const viewer = { getSceneEdits: () => JSON.parse(JSON.stringify(edits)) as SceneEdits, setSceneEdits: set } as unknown as Viewer;
  return { viewer, set, edits: () => edits, put: (e: SceneEdits) => { edits = JSON.parse(JSON.stringify(e)) as SceneEdits; } };
}

function setup(initial: SceneEdits = {}, over: Partial<FinishesPanelProps> = {}) {
  const v = stubViewer(initial);
  const changeScene = vi.fn();
  const onClose = vi.fn();
  const props = (extra: Partial<FinishesPanelProps> = {}): FinishesPanelProps => ({
    top: 48, viewer: () => v.viewer, saver: { changeScene }, rooms: SURFACES.rooms, floors: FLOORS, offset: OFFSET, library: LIBRARY,
    pick: null, tick: 0, onClose, ...over, ...extra,
  });
  return { v, changeScene, onClose, props };
}

const on = (extra: Partial<Finishes> = {}): SceneEdits => ({ finishes: { on: true, ...extra } });
const finishesOf = (v: ReturnType<typeof stubViewer>) => v.edits().finishes;

describe('Finishes panel: no rooms, the switch', () => {
  it('a version without rooms says so in one sentence and offers nothing else', async () => {
    const { props } = setup({}, { rooms: [] });
    const m = await render(<FinishesPanel {...props()} />);
    expect(text(q('[data-testid=finishes-no-rooms]'))).toBe('This version has no rooms (built before 11 Nov): a new version from the drawing gets them.');
    expect(text(q('[data-testid=finishes-no-rooms]'))).toBe(NO_ROOMS_TEXT);
    expect(q('[data-testid=finishes-on]')).toBeNull();
    expect(q('[data-testid=finishes-off]')).toBeNull();
    expect(q('[data-testid=finishes-list]')).toBeNull();
    await m.unmount();
  });

  it('off: no room list; "By room names" writes {on: true} to the viewer and the saver; "Off" takes the member away', async () => {
    const { v, changeScene, props } = setup({ looks: { walls: '#aabbcc' } });
    const m = await render(<FinishesPanel {...props()} />);
    expect(q('[data-testid=finishes-list]')).toBeNull();
    expect(q('[data-testid=finishes-off]')!.getAttribute('aria-pressed')).toBe('true');
    await click(q('[data-testid=finishes-on]'));
    expect(v.set).toHaveBeenLastCalledWith({ looks: { walls: '#aabbcc' }, finishes: { on: true } });   // the other members are as they were
    expect(changeScene).toHaveBeenLastCalledWith({ looks: { walls: '#aabbcc' }, finishes: { on: true } });
    expect(q('[data-testid=finishes-list]')).not.toBeNull();
    expect(q('[data-testid=finishes-on]')!.getAttribute('aria-pressed')).toBe('true');
    await click(q('[data-testid=finishes-off]'));
    expect(v.set).toHaveBeenLastCalledWith({ looks: { walls: '#aabbcc' } });
    expect(changeScene).toHaveBeenLastCalledWith({ looks: { walls: '#aabbcc' } });
    expect(q('[data-testid=finishes-list]')).toBeNull();
    expect(changeScene).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('a click on the switch that is already so changes nothing', async () => {
    const { changeScene, props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    await click(q('[data-testid=finishes-on]'));
    expect(changeScene).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('Esc and the close button close it', async () => {
    const { onClose, props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    await click(q('[data-testid=finishes-close]'));
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => { q('[data-testid=finishes-panel]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(2);
    await m.unmount();
  });
});

describe('Finishes panel: the rooms and their pickers', () => {
  it('rooms by floor: the name, or "Room 9.0 m²"; the floors by their names', async () => {
    const { props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    const floors = qa('[data-testid=finishes-floor]');
    expect(floors.map(f => f.getAttribute('data-floor'))).toEqual(['L1', 'L2']);
    expect(floors.map(f => text(f.querySelector('h3')))).toEqual(['Level 1', 'Level 2']);
    expect(qa('[data-testid=finishes-room-name]', floors[0]!).map(text)).toEqual(['Meeting room 1', 'Room 9.0 m²']);
    expect(qa('[data-testid=finishes-room-name]', floors[1]!).map(text)).toEqual(['Bathroom']);
    await m.unmount();
  });

  it('Floor and Walls for every room, Ceiling only for a room with a ceiling', async () => {
    const { props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    const members = (id: string) => qa(`[data-testid=finishes-pick][data-room="${id}"]`).map(b => b.getAttribute('data-member'));
    expect(members(MEETING.id)).toEqual(['floor', 'walls', 'ceiling']);
    expect(members(UNNAMED.id)).toEqual(['floor', 'walls']);
    expect(members(BATH.id)).toEqual(['floor', 'walls', 'ceiling']);
    await m.unmount();
  });

  it('the first option says what the name gives: "As its name says (Grey carpet)", the default rule for a room with no name; then every finish with its colour', async () => {
    const { props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    expect(text(pick(MEETING.id, 'floor'))).toContain(nameSays('Grey carpet'));
    expect(text(pick(MEETING.id, 'floor'))).toContain('As its name says (Grey carpet)');
    expect(text(pick(UNNAMED.id, 'floor'))).toContain('As its name says (Light concrete)');
    expect(text(pick(BATH.id, 'walls'))).toContain('As its name says (White tile)');
    expect(text(pick(BATH.id, 'ceiling'))).toContain('As its name says (White paint)');
    await click(pick(MEETING.id, 'floor'));
    const options = qa('[data-testid=finishes-option]');
    expect(options.map(o => o.getAttribute('data-value'))).toEqual(['', ...LIBRARY.materials.map(x => x.key)]);
    expect(text(options[0])).toBe('As its name says (Grey carpet)');
    expect(options.slice(1).map(text)).toEqual(LIBRARY.materials.map(x => x.name));
    const hex = (c: string) => { const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(c); return m ? `#${[1, 2, 3].map(i => Number(m[i]).toString(16).padStart(2, '0')).join('')}` : c.toLowerCase(); };
    const swatch = (o: Element) => hex((o.querySelector('span[aria-hidden=true]') as HTMLElement).style.backgroundColor);
    expect(swatch(options[2]!)).toBe('#b48a5a');                  // Oak, #b48a5a
    expect(swatch(options[0]!)).toBe('#85878a');                 // the one the name says (Grey carpet, #85878a)
    await m.unmount();
  });

  it('a rule with no finish of the library says "as built"; with no library the pickers are off and the panel says so', async () => {
    const { props } = setup(on(), { library: { ...LIBRARY, nameRules: [] } });
    const m = await render(<FinishesPanel {...props()} />);
    expect(text(pick(MEETING.id, 'floor'))).toContain('As its name says (as built)');
    await m.rerender(<FinishesPanel {...props({ library: null })} />);
    expect(text(q('[data-testid=finishes-no-library]'))).toMatch(/could not be read/);
    expect((pick(MEETING.id, 'floor') as HTMLButtonElement).disabled).toBe(true);
    await m.unmount();
  });

  it('a choice writes ONE entry for the room; a second member joins it; "As its name says" takes a member away; the last one removes the entry', async () => {
    const { v, changeScene, props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    await click(pick(MEETING.id, 'floor'));
    await click(option('oak'));
    expect(q('[data-testid=finishes-options]')).toBeNull();                 // the list closes
    expect(finishesOf(v)).toEqual({ on: true, rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }] });
    expect(changeScene).toHaveBeenLastCalledWith(v.edits());
    expect(pick(MEETING.id, 'floor')!.getAttribute('data-value')).toBe('oak');
    expect(text(pick(MEETING.id, 'floor'))).toContain('Oak');
    await click(pick(MEETING.id, 'walls'));
    await click(option('white-tile'));
    expect(finishesOf(v)).toEqual({ on: true, rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak', wallFinish: 'white-tile' }] });
    await click(pick(BATH.id, 'ceiling'));
    await click(option('grey-tile'));
    expect(finishesOf(v)!.rooms).toEqual([
      { floor: 'L1', at: MEETING.at, floorFinish: 'oak', wallFinish: 'white-tile' },
      { floor: 'L2', at: BATH.at, ceilingFinish: 'grey-tile' },
    ]);
    await click(pick(MEETING.id, 'floor'));
    await click(option(''));                                                // "as its name says" again
    expect(finishesOf(v)!.rooms![0]).toEqual({ floor: 'L1', at: MEETING.at, wallFinish: 'white-tile' });
    await click(pick(MEETING.id, 'walls'));
    await click(option(''));
    expect(finishesOf(v)).toEqual({ on: true, rooms: [{ floor: 'L2', at: BATH.at, ceilingFinish: 'grey-tile' }] });
    expect(changeScene).toHaveBeenCalledTimes(5);
    await m.unmount();
  });

  it('a choice replaces every entry that matches the room (other points of it) with one, merged; entries of other rooms stay where they are', async () => {
    const inMeeting = (x: number, y: number): Vec2 => [x + OFFSET[0], y + OFFSET[1]];
    const { v, props } = setup(on({
      rooms: [
        { floor: 'L1', at: inMeeting(0.5, 0.5), floorFinish: 'oak', wallFinish: 'white-tile' },
        { floor: 'L2', at: BATH.at, wallFinish: 'white-paint' },
        { floor: 'L1', at: inMeeting(3, 2), wallFinish: 'grey-tile' },        // a later entry: its walls win
      ],
    }));
    const m = await render(<FinishesPanel {...props()} />);
    expect(pick(MEETING.id, 'walls')!.getAttribute('data-value')).toBe('grey-tile');
    await click(pick(MEETING.id, 'ceiling'));
    await click(option('white-paint'));
    expect(finishesOf(v)!.rooms).toEqual([
      { floor: 'L1', at: MEETING.at, floorFinish: 'oak', wallFinish: 'grey-tile', ceilingFinish: 'white-paint' },   // in the place of the first
      { floor: 'L2', at: BATH.at, wallFinish: 'white-paint' },
    ]);
    await m.unmount();
  });

  it('a library finish that was deleted shows as "(not in the library)" and can be replaced', async () => {
    const { v, props } = setup(on({ rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'gone' }] }));
    const m = await render(<FinishesPanel {...props()} />);
    expect(text(pick(MEETING.id, 'floor'))).toContain('gone (not in the library)');
    await click(pick(MEETING.id, 'floor'));
    await click(option('oak'));
    expect(finishesOf(v)!.rooms).toEqual([{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }]);
    await m.unmount();
  });

  it('the 501st room entry is not written: the panel says why and changes nothing', async () => {
    const rooms = Array.from({ length: 500 }, (_, i) => ({ floor: 'L1', at: [100 + i, 100] as Vec2, floorFinish: 'oak' }));
    const { v, changeScene, props } = setup(on({ rooms }));
    const m = await render(<FinishesPanel {...props()} />);
    await click(pick(MEETING.id, 'floor'));
    await click(option('oak'));
    expect(text(q('[data-testid=finishes-problem]'))).toBe(TOO_MANY_TEXT('rooms'));
    expect(v.set).not.toHaveBeenCalled();
    expect(changeScene).not.toHaveBeenCalled();
    expect(finishesOf(v)!.rooms).toHaveLength(500);
    await m.unmount();
  });

  it('a change made elsewhere (a merge, a takeover) shows when the page moves `tick`', async () => {
    const { v, props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    expect(pick(BATH.id, 'walls')!.getAttribute('data-value')).toBe('');
    v.put(on({ rooms: [{ floor: 'L2', at: BATH.at, wallFinish: 'oak' }] }));
    await m.rerender(<FinishesPanel {...props({ tick: 1 })} />);
    expect(pick(BATH.id, 'walls')!.getAttribute('data-value')).toBe('oak');
    v.put({});                                                              // finishes taken away elsewhere
    await m.rerender(<FinishesPanel {...props({ tick: 2 })} />);
    expect(q('[data-testid=finishes-list]')).toBeNull();
    await m.unmount();
  });

  it('drawing and library text is shown as text: a room named like markup puts no element in the page', async () => {
    const evil = '<img src=x onerror="window.__pwned=1">';
    const rooms = [{ ...MEETING, name: evil }, UNNAMED, BATH];
    const lib = { ...LIBRARY, materials: [{ key: 'oak', name: '<b id="bold">Oak</b>', colour: '#b48a5a', roughness: 0.5 }, ...LIBRARY.materials.slice(1)] };
    const { props } = setup(on({ rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }] }), { rooms, library: lib });
    const m = await render(<FinishesPanel {...props()} />);
    expect(text(q('[data-testid=finishes-room-name]'))).toBe(evil);
    expect(q('[data-testid=finishes-panel] img')).toBeNull();
    expect(text(pick(MEETING.id, 'floor'))).toContain('<b id="bold">Oak</b>');
    expect(q('#bold')).toBeNull();
    await m.unmount();
  });
});

describe('Finishes panel: a pick in the viewer, feature walls', () => {
  const scroll = vi.fn();
  let original: unknown;
  beforeEach(() => {
    scroll.mockClear();
    original = (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = scroll;
  });
  afterEach(() => { (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = original; });

  const roomPick = (room: typeof MEETING, seq: number, face?: number): RoomPick =>
    ({ floor: room.floor, at: room.at, ...(face === undefined ? {} : { face: { at: room.faces[face]!.at, n: room.faces[face]!.n } }), seq });

  it('a roompick selects the room\'s row and scrolls to it; another pick moves the selection; a pick of no room is ignored', async () => {
    const { props } = setup(on());
    const m = await render(<FinishesPanel {...props()} />);
    expect(qa('[data-testid=finishes-room][data-selected]')).toHaveLength(0);
    await m.rerender(<FinishesPanel {...props({ pick: roomPick(BATH, 1) })} />);
    expect(row(BATH.id)!.hasAttribute('data-selected')).toBe(true);
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts.at(-1)).toBe(row(BATH.id));
    await m.rerender(<FinishesPanel {...props({ pick: roomPick(UNNAMED, 2) })} />);
    expect(qa('[data-testid=finishes-room][data-selected]').map(r => r.getAttribute('data-room'))).toEqual([UNNAMED.id]);
    await m.rerender(<FinishesPanel {...props({ pick: { floor: 'L1', at: [500, 500], seq: 3 } })} />);
    expect(qa('[data-testid=finishes-room][data-selected]').map(r => r.getAttribute('data-room'))).toEqual([UNNAMED.id]);
    await m.unmount();
  });

  it('a click on a row selects it too; the same room picked again (a new seq) selects it again', async () => {
    const { props } = setup(on());
    const m = await render(<FinishesPanel {...props({ pick: roomPick(BATH, 1) })} />);
    await click(q(`[data-testid=finishes-room][data-room="${MEETING.id}"] [data-testid=finishes-room-name]`));
    expect(qa('[data-testid=finishes-room][data-selected]').map(r => r.getAttribute('data-room'))).toEqual([MEETING.id]);
    await m.rerender(<FinishesPanel {...props({ pick: roomPick(BATH, 2) })} />);
    expect(qa('[data-testid=finishes-room][data-selected]').map(r => r.getAttribute('data-room'))).toEqual([BATH.id]);
    await m.unmount();
  });

  it('a pick with a wall face shows a "Feature wall" picker under the room; a choice adds {floor, at, n, finish}; the room\'s list shows it with Remove', async () => {
    const { v, changeScene, props } = setup(on());
    const m = await render(<FinishesPanel {...props({ pick: roomPick(MEETING, 1, 2) })} />);
    expect(qa('[data-testid=finishes-feature]')).toHaveLength(1);
    expect(row(MEETING.id)!.contains(q('[data-testid=finishes-feature]'))).toBe(true);
    expect(text(pick(MEETING.id, 'feature'))).toContain('None');
    await click(pick(MEETING.id, 'feature'));
    await click(option('oak'));
    const wall = faceKey(MEETING, 2);
    expect(finishesOf(v)).toEqual({ on: true, faces: [{ floor: 'L1', at: wall.at, n: wall.n, finish: 'oak' }] });
    expect(changeScene).toHaveBeenLastCalledWith(v.edits());
    expect(text(q('[data-testid=finishes-face]'))).toContain('Feature wall (Wall 3 of 4): Oak');
    expect(pick(MEETING.id, 'feature')!.getAttribute('data-value')).toBe('oak');
    // another choice for the same wall replaces the entry; a room's own entries are not touched
    await click(pick(MEETING.id, 'floor'));
    await click(option('grey-tile'));
    await click(pick(MEETING.id, 'feature'));
    await click(option('white-tile'));
    expect(finishesOf(v)!.faces).toEqual([{ floor: 'L1', at: wall.at, n: wall.n, finish: 'white-tile' }]);
    expect(finishesOf(v)!.rooms).toEqual([{ floor: 'L1', at: MEETING.at, floorFinish: 'grey-tile' }]);
    // Remove takes the wall away, and only it
    await click(q('[data-testid=finishes-face-remove]'));
    expect(finishesOf(v)).toEqual({ on: true, rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'grey-tile' }] });
    expect(q('[data-testid=finishes-face]')).toBeNull();
    await m.unmount();
  });

  it('"None" in the Feature wall picker removes the wall; the feature walls of a room are listed in the record\'s order', async () => {
    const w0 = faceKey(MEETING, 0), w3 = faceKey(MEETING, 3);
    const { v, props } = setup(on({ faces: [{ ...w3, finish: 'oak' }, { ...w0, finish: 'grey-tile' }] }));
    const m = await render(<FinishesPanel {...props({ pick: roomPick(MEETING, 1, 0) })} />);
    expect(qa('[data-testid=finishes-face]').map(f => f.getAttribute('data-face'))).toEqual(['3', '0']);
    expect(pick(MEETING.id, 'feature')!.getAttribute('data-value')).toBe('grey-tile');
    await click(pick(MEETING.id, 'feature'));
    await click(option(''));
    expect(finishesOf(v)).toEqual({ on: true, faces: [{ ...w3, finish: 'oak' }] });
    await m.unmount();
  });

  it('the 1,001st feature wall is not written: the panel says why', async () => {
    const faces = Array.from({ length: 1000 }, (_, i) => ({ floor: 'L1', at: [100 + i, 100] as Vec2, n: [0, 1] as Vec2, finish: 'oak' }));
    const { v, changeScene, props } = setup(on({ faces }));
    const m = await render(<FinishesPanel {...props({ pick: roomPick(MEETING, 1, 1) })} />);
    await click(pick(MEETING.id, 'feature'));
    await click(option('oak'));
    expect(text(q('[data-testid=finishes-problem]'))).toBe(TOO_MANY_TEXT('faces'));
    expect(changeScene).not.toHaveBeenCalled();
    expect(finishesOf(v)!.faces).toHaveLength(1000);
    await m.unmount();
  });
});

describe('Finishes panel: saved choices that match no room', () => {
  it('listed after the rooms with their count; Remove takes that entry away and no other; the count follows', async () => {
    const wall = faceKey(MEETING, 0);
    const { v, changeScene, props } = setup(on({
      rooms: [
        { floor: 'L1', at: MEETING.at, floorFinish: 'oak' },
        { floor: 'L1', at: [500, 500], wallFinish: 'grey-tile' },            // no room there
        { floor: 'L9', at: MEETING.at, floorFinish: 'oak' },                  // a floor this version does not have
      ],
      faces: [{ ...wall, finish: 'oak' }, { floor: 'L1', at: [500, 500], n: [0, 1], finish: 'oak' }],
    }));
    const m = await render(<FinishesPanel {...props()} />);
    expect(text(q('[data-testid=finishes-unmatched-text]'))).toBe(unmatchedText(3));
    expect(text(q('[data-testid=finishes-unmatched-text]'))).toBe('3 saved choices match no room of this version');
    const items = qa('[data-testid=finishes-unmatched-item]');
    expect(items.map(i => i.getAttribute('data-kind'))).toEqual(['room', 'room', 'face']);
    expect(text(items[0])).toContain('Level 1 (500.00, 500.00): walls Grey tile');
    expect(text(items[1])).toContain('L9 (');                                 // a floor the version lacks keeps its key
    expect(text(items[2])).toContain('feature wall Oak');
    await click(qa('[data-testid=finishes-unmatched-remove]')[0]);
    expect(finishesOf(v)).toEqual({
      on: true,
      rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }, { floor: 'L9', at: MEETING.at, floorFinish: 'oak' }],
      faces: [{ ...wall, finish: 'oak' }, { floor: 'L1', at: [500, 500], n: [0, 1], finish: 'oak' }],
    });
    expect(changeScene).toHaveBeenCalledTimes(1);
    expect(text(q('[data-testid=finishes-unmatched-text]'))).toBe('2 saved choices match no room of this version');
    await click(qa('[data-testid=finishes-unmatched-remove]').at(-1));        // the unmatched wall
    expect(finishesOf(v)!.faces).toEqual([{ ...wall, finish: 'oak' }]);
    await click(qa('[data-testid=finishes-unmatched-remove]')[0]);
    expect(text(q('[data-testid=finishes-unmatched]'))).toBe('');
    expect(finishesOf(v)).toEqual({ on: true, rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }], faces: [{ ...wall, finish: 'oak' }] });
    expect(q('[data-testid=finishes-unmatched]')).toBeNull();
    await m.unmount();
  });

  it('one is said in the singular; matched entries are not listed', async () => {
    const { props } = setup(on({ rooms: [{ floor: 'L2', at: BATH.at, wallFinish: 'oak' }, { floor: 'L1', at: [90, 90], wallFinish: 'oak' }] }));
    const m = await render(<FinishesPanel {...props()} />);
    expect(text(q('[data-testid=finishes-unmatched-text]'))).toBe('1 saved choice matches no room of this version');
    expect(qa('[data-testid=finishes-unmatched-item]')).toHaveLength(1);
    await m.unmount();
  });
});

// --------------------------------------------------------------------------------------------------------- the version page
const BANK = '/api/projects/bank-sampeng/versions/2';
const BANK1 = '/api/projects/bank-sampeng/versions/1';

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

/** The page over the mock; `rooms`: versions whose model is served with `spaces` (a version built after 11 Nov), as the viewer reads it. */
async function openPage(mock: MockApi, { page = '/projects/bank-sampeng/v/2', rooms = ['bank-sampeng/2'] }: { page?: string; rooms?: string[] } = {}) {
  const real = mockFetch(mock, {
    intercept: (method, path) => {
      const m = /^\/api\/projects\/([^/]+)\/versions\/(\d+)\/model$/.exec(path);
      if (method !== 'GET' || !m || !rooms.includes(`${m[1]}/${m[2]}`)) return undefined;
      const res = mock.handle({ method, path });
      const model = JSON.parse(res.body.toString('utf8')) as Record<string, unknown>;
      return new Response(JSON.stringify({ ...model, spaces: SPACES }), { status: 200, headers: res.headers });
    },
  });
  vi.stubGlobal('fetch', real);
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
const gets = (mock: MockApi, suffix: string) => mock.requests.filter(r => r.method === 'GET' && r.path.endsWith(suffix));
const openFinishes = async () => { await click(q('[data-testid=finishes-open]')); await waitFor(() => q('[data-testid=finishes-panel]')); };

describe('the version page: the rooms, the library, the button', () => {
  it('a version with rooms reads its finish surfaces once and gives them, and the library, to the viewer', async () => {
    const mock = createMockApi();
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    await openPage(mock);
    expect(gets(mock, `${BANK}/finish-surfaces`)).toHaveLength(1);                         // StrictMode and the viewer's second start: cached, never stale
    const made = fakeViewerLog.filter(r => r.event === 'create').at(-1)!;
    expect(made.surfaces).toEqual(SURFACES);
    expect(made.library!.materials.map(x => x.key)).toContain('oak');
    expect(made.library!.nameRules.length).toBeGreaterThan(0);
  });

  it('a version without rooms (no spaces in the model) reads no surfaces and the panel says so', async () => {
    const mock = createMockApi();
    mock.setSurfaces('bank-sampeng', 2, SURFACES);                                         // set, but the model says it has no rooms
    await openPage(mock, { rooms: [] });
    expect(gets(mock, '/finish-surfaces')).toHaveLength(0);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.surfaces).toBeNull();
    await openFinishes();
    expect(text(q('[data-testid=finishes-no-rooms]'))).toBe(NO_ROOMS_TEXT);
  });

  it('surfaces that answer 404 or fail are none: the page opens, the viewer has none, the panel says there are no rooms', async () => {
    const mock = createMockApi();                                                          // spaces in the model, no surfaces set: 404 no_rooms
    await openPage(mock);
    expect(gets(mock, `${BANK}/finish-surfaces`)).toHaveLength(1);
    expect(q('[data-testid=project-page]')).not.toBeNull();
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.surfaces).toBeNull();
    await openFinishes();
    expect(text(q('[data-testid=finishes-no-rooms]'))).toBe(NO_ROOMS_TEXT);
    await opened.pop()!.unmount();
    resetFakeViewer();
    const failing = createMockApi();
    failing.setSurfaces('bank-sampeng', 2, SURFACES);
    const real = mockFetch(failing, {
      intercept: (method, path) => {
        if (method === 'GET' && path.endsWith('/model')) { const r = failing.handle({ method, path }); return new Response(JSON.stringify({ ...JSON.parse(r.body.toString('utf8')) as object, spaces: SPACES }), { status: 200, headers: r.headers }); }
        if (path.endsWith('/finish-surfaces')) return new Response(JSON.stringify({ error: { code: 'store_error', message: 'busy', details: null } }), { status: 503, headers: { 'content-type': 'application/json' } });
        return undefined;
      },
    });
    vi.stubGlobal('fetch', real);
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
    const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: ['/projects/bank-sampeng/v/2'] });
    opened.push(await render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>));
    await waitFor(() => fakeViewerLog.filter(r => r.event === 'create').length === 2);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.surfaces).toBeNull();
    await openFinishes();
    expect(text(q('[data-testid=finishes-no-rooms]'))).toBe(NO_ROOMS_TEXT);
  });

  it('"Finishes…" and "Light…" are beside Downloads; each opens its panel and closes the other; Esc closes', async () => {
    const mock = createMockApi();
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    await openPage(mock);
    expect(text(q('[data-testid=finishes-open]'))).toBe('Finishes…');
    expect(text(q('[data-testid=light-open]'))).toBe('Light…');
    await openFinishes();
    expect(q('[data-testid=light-panel]')).toBeNull();
    await click(q('[data-testid=light-open]'));
    expect(q('[data-testid=light-panel]')).not.toBeNull();
    expect(q('[data-testid=finishes-panel]')).toBeNull();
    await click(q('[data-testid=max-send-open]'));                                         // one side panel at a time
    expect(q('[data-testid=light-panel]')).toBeNull();
    await openFinishes();
    expect(q('[data-testid=max-send-panel]')).toBeNull();
    await act(async () => { q('[data-testid=finishes-panel]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(q('[data-testid=finishes-panel]')).toBeNull();
  });
});

describe('the version page: finishes are saved', () => {
  it('the switch and a choice go to the viewer and, after the debounce, in one PUT body: {heights: {}, finishes}; Off sends null', async () => {
    const mock = createMockApi();
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    await openPage(mock);
    await openFinishes();
    await click(q('[data-testid=finishes-on]'));
    await click(pick(MEETING.id, 'floor'));
    await click(option('oak'));
    expect(viewer().getSceneEdits!().finishes).toEqual({ on: true, rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }] });
    expect(viewer().scenes.length).toBeGreaterThanOrEqual(2);                              // the viewer was given each change
    await waitFor(() => mock.saved('bank-sampeng', 2).finishes?.rooms?.length === 1);
    expect(puts(mock)).toEqual([{ heights: {}, finishes: { on: true, rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }] } }]);
    expect(Object.keys(puts(mock)[0]!).sort()).toEqual(['finishes', 'heights']);           // no pieceEdits, no looks, no light
    await click(q('[data-testid=finishes-off]'));
    await waitFor(() => mock.saved('bank-sampeng', 2).finishes === undefined);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, finishes: null });
    expect(mock.version('bank-sampeng', 2)!.overrides).not.toHaveProperty('finishes');
  });

  it('the saved finishes start the viewer and the panel; a roompick selects the room and a wall adds a feature wall', async () => {
    const mock = createMockApi();
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    mock.setScene('bank-sampeng', 2, { finishes: { on: true, rooms: [{ floor: 'L2', at: BATH.at, wallFinish: 'oak' }] } });
    await openPage(mock);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.scene).toEqual({ finishes: { on: true, rooms: [{ floor: 'L2', at: BATH.at, wallFinish: 'oak' }] } });
    await openFinishes();
    expect(pick(BATH.id, 'walls')!.getAttribute('data-value')).toBe('oak');
    await act(async () => { viewer().pickRoom('L1', MEETING.at, { at: MEETING.faces[1]!.at, n: MEETING.faces[1]!.n }); });
    expect(row(MEETING.id)!.hasAttribute('data-selected')).toBe(true);
    await click(pick(MEETING.id, 'feature'));
    await click(option('white-tile'));
    const wall = faceKey(MEETING, 1);
    await waitFor(() => mock.saved('bank-sampeng', 2).finishes?.faces?.length === 1);
    expect(puts(mock).at(-1)).toEqual({
      heights: {},
      finishes: { on: true, rooms: [{ floor: 'L2', at: BATH.at, wallFinish: 'oak' }], faces: [{ floor: 'L1', at: wall.at, n: wall.n, finish: 'white-tile' }] },
    });
  });

  it('a pick made while the panel is closed is the one it opens with', async () => {
    const mock = createMockApi();
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    mock.setScene('bank-sampeng', 2, { finishes: { on: true } });
    await openPage(mock);
    await act(async () => { viewer().pickRoom('L2', BATH.at); });
    await openFinishes();
    expect(row(BATH.id)!.hasAttribute('data-selected')).toBe(true);
  });

  it('saved choices that match no room are listed; Remove saves the record without them', async () => {
    const mock = createMockApi();
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    mock.setScene('bank-sampeng', 2, { finishes: { on: true, rooms: [{ floor: 'L1', at: [500, 500], wallFinish: 'oak' }, { floor: 'L1', at: MEETING.at, floorFinish: 'oak' }] } });
    await openPage(mock);
    await openFinishes();
    expect(text(q('[data-testid=finishes-unmatched-text]'))).toBe('1 saved choice matches no room of this version');
    await click(q('[data-testid=finishes-unmatched-remove]'));
    await waitFor(() => mock.saved('bank-sampeng', 2).finishes?.rooms?.length === 1);
    expect(puts(mock).at(-1)).toEqual({ heights: {}, finishes: { on: true, rooms: [{ floor: 'L1', at: MEETING.at, floorFinish: 'oak' }] } });
  });

  it('finishes saved elsewhere: a 412 on a save keeps both (rooms by their place); the merged record is saved and shown', async () => {
    const mock = createMockApi();
    mock.strictIfMatch = true;
    mock.setSurfaces('bank-sampeng', 2, SURFACES);
    await openPage(mock);
    await openFinishes();
    await click(q('[data-testid=finishes-on]'));
    await waitFor(() => mock.saved('bank-sampeng', 2).finishes?.on === true);
    mock.setScene('bank-sampeng', 2, { finishes: { on: true, rooms: [{ floor: 'L2', at: BATH.at, wallFinish: 'oak' }] } });   // another tab, revision + 1
    await click(pick(MEETING.id, 'floor'));
    await click(option('grey-tile'));
    await waitFor(() => mock.saved('bank-sampeng', 2).finishes?.rooms?.length === 2);
    expect(mock.saved('bank-sampeng', 2).finishes).toEqual({
      on: true,
      rooms: [{ floor: 'L2', at: BATH.at, wallFinish: 'oak' }, { floor: 'L1', at: MEETING.at, floorFinish: 'grey-tile' }],
    });
    expect(puts(mock).length).toBeGreaterThanOrEqual(3);                                  // on; the refused one; the merged one
    await waitFor(() => pick(BATH.id, 'walls')?.getAttribute('data-value') === 'oak');    // theirs is shown in the panel too
    expect(viewer().getSceneEdits!().finishes!.rooms).toHaveLength(2);
  });

  it('a version without furniture but with rooms reads the library and saves finishes alone: {heights: {}, finishes}', async () => {
    const mock = createMockApi();
    expect(mock.version('bank-sampeng', 1)!.hasFurniture).toBe(false);
    mock.setSurfaces('bank-sampeng', 1, SURFACES);
    await openPage(mock, { page: '/projects/bank-sampeng/v/1', rooms: ['bank-sampeng/1'] });
    expect(gets(mock, '/api/library').length).toBeGreaterThan(0);                           // read for the finishes
    expect(gets(mock, `${BANK1}/placements`)).toHaveLength(0);
    expect(fakeViewerLog.filter(r => r.event === 'create').at(-1)!.library!.materials.length).toBeGreaterThan(0);
    await openFinishes();
    await click(q('[data-testid=finishes-on]'));
    await click(pick(MEETING.id, 'walls'));
    await click(option('oak'));
    await waitFor(() => mock.saved('bank-sampeng', 1).finishes?.rooms?.length === 1);
    expect(puts(mock, BANK1)).toEqual([{ heights: {}, finishes: { on: true, rooms: [{ floor: 'L1', at: MEETING.at, wallFinish: 'oak' }] } }]);
    expect(q('[data-testid=heights-status]')).toBeNull();                                   // no furniture: no saver status
    await click(q('[data-testid=finishes-off]'));
    await waitFor(() => mock.saved('bank-sampeng', 1).finishes === undefined);
    expect(puts(mock, BANK1).at(-1)).toEqual({ heights: {}, finishes: null });
    await settle(50);
  });
});
