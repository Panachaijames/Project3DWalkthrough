// O3 (docs/doors/DESIGN.md DR-3.5, DRA-15's web part): a room fix remembers its room. The memory (`of`: area, names by
// the names rule, the centre of the polygon, the floor's source); setRoomFix keeps it; the room panel's fixes and "It is
// outdoors" carry it (a room, an unfloored area; none on plate in no room or a point with nothing); the moved card's
// buttons Keep it here, Move it to and Remove the fix find their fix by floor and point (1 mm), never by ref.fix, also
// after another fix was removed, and are off when there is none. Over the mock API's reference building, which holds back
// a fix whose memory names another source and raises its card (test/mock-api/rooms.ts movedKitchenFix).
import { describe, expect, it } from 'vitest';
import {
  addedOpeningsOf, cleanNames, keepRoomFix, memoryOf, moveRoomFix, polygonCentre, removeRoomFix, roomFixAt, roomFixesOf, setRoomFix,
} from '@/build/settingsEdit';
import { keepHereMemory, memoryAt, movedCardState, onPlate, outdoorsFix, pointIn, spaceHolding } from '@/build/roomsFixes';
import type { BuildSettings, Flag, RoomFix } from '@/upload/contracts';
import { draftOf } from '../build/app';
import { createMockApi } from '../mock-api/core';
import { insideOf, movedKitchenFix, referenceOverlay, referenceSettings, roomsOverlayFor } from '../mock-api/rooms';

const REF = referenceSettings();
const OV = referenceOverlay();
const ground = OV.floors[0]!;
const SRC = ground.source;
const living = ground.spaces!.find(s => s.id === 'ground-R001')!;
const kitchen = ground.spaces!.find(s => s.id === 'ground-R002')!;
const garage = ground.unfloored![0]!;
const withRooms = (rooms: RoomFix[]): BuildSettings => ({ ...REF, fixes: { ...REF.fixes, rooms } });
/** The mock's "rebuild" of the reference building with these settings (its floors keyed as the settings'). */
const rebuilt = (s: BuildSettings) => roomsOverlayFor(s, sha => REF.sources.findIndex(x => x.sha1 === sha));

describe('what a room fix is made for (DR-3.5.1)', () => {
  it('the centre of a polygon with holes, also far from the origin; no area: null', () => {
    expect(polygonCentre([[0, 0], [4, 0], [4, 4], [0, 4]])).toEqual([2, 2]);
    // a 4 x 4 square less a 2 x 2 hole in its lower left quarter: the centre moves up and right
    const c = polygonCentre([[0, 0], [4, 0], [4, 4], [0, 4]], [[[0, 0], [2, 0], [2, 2], [0, 2]]])!;
    expect(c[0]).toBeCloseTo(7 / 3, 9);
    expect(c[1]).toBeCloseTo(7 / 3, 9);
    // clockwise, and at y = -3,500 m (the suite's frame): the same centre, moved
    const far = polygonCentre([[0, -3500], [0, -3496], [4, -3496], [4, -3500]])!;
    expect(far[0]).toBeCloseTo(2, 9);
    expect(far[1]).toBeCloseTo(-3498, 9);
    expect(polygonCentre([[0, 0], [1, 1], [2, 2]])).toBeNull();
  });

  it('a room: its area, its names by the rule, its centre to the millimetre and the floor\'s source; no source or area: none', () => {
    const m = memoryOf({ area: living.area, names: living.names, o: living.o, h: living.h }, SRC)!;
    expect(m).toEqual({ area: 57.9, names: ['LIVING', 'DINING'], c: m.c, source: SRC });
    expect(m.c.every(v => Math.round(v * 1000) / 1000 === v)).toBe(true);
    expect(spaceHolding(ground, m.c)?.id).toBe('ground-R001');
    expect(memoryOf({ area: 0, names: [], o: living.o }, SRC)).toBeNull();
    expect(memoryOf({ area: 12, names: [], o: living.o }, null)).toBeNull();
    expect(memoryOf({ area: 200_000, names: [], o: living.o }, SRC)).toBeNull();     // over the API's 100,000 m2
  });

  it('memoryAt: the room holding the point, else the unfloored area (no names); plate in no room or nothing: none', () => {
    expect(memoryAt(ground, pointIn(kitchen.o, kitchen.h))).toMatchObject({ area: 19.7, names: ['KITCHEN'], source: SRC });
    const g = memoryAt(ground, pointIn(garage.o))!;
    expect(g).toMatchObject({ area: 20, names: [], source: SRC });
    expect(memoryAt(ground, [20.5, 20.25])).toBeNull();
    expect(memoryAt(null, pointIn(kitchen.o, kitchen.h))).toBeNull();
    // a point of the plate in no room (the rooms milestone's FID-3 place): no memory
    const xs = ground.slabs.flatMap(s => s.o.map(p => p[0])), ys = ground.slabs.flatMap(s => s.o.map(p => p[1]));
    let plate: [number, number] | null = null;
    for (let x = Math.min(...xs) + 0.125; x < Math.max(...xs) && !plate; x += 0.25) {
      for (let y = Math.min(...ys) + 0.125; y < Math.max(...ys) && !plate; y += 0.25) {
        const p: [number, number] = [x, y];
        if (onPlate(ground, p) && !spaceHolding(ground, p)) plate = p;
      }
    }
    expect(plate).not.toBeNull();
    expect(memoryAt(ground, plate!)).toBeNull();
  });

  it('"It is outdoors" on the slab-gap card carries the area\'s memory', () => {
    const f = OV.flags.find(x => x.kind === 'slab-gap')!;
    const fx = outdoorsFix(f, ground)!;
    expect(fx.of).toMatchObject({ area: 20, names: [], source: SRC });
    expect(outdoorsFix(f, null)!.of).toBeUndefined();
  });

  it('setRoomFix keeps the memory, cleaned as the API takes it; none given: no key; another memory alone is a change', () => {
    const at: [number, number] = [9.45, 2.3];
    const of = { area: 19.7, names: ['  KITCHEN\t'], c: [9.4512, 2.30049] as [number, number], source: SRC };
    const s1 = setRoomFix({ floor: 'ground', at, name: 'Kitchen', slab: 'auto', ceiling: 'none', of })(REF);
    expect(roomFixesOf(s1)).toEqual([{ floor: 'ground', at, name: 'Kitchen', slab: 'auto', ceiling: 'none', of: { area: 19.7, names: ['KITCHEN'], c: [9.451, 2.3], source: SRC } }]);
    expect(setRoomFix(roomFixesOf(s1)[0]!)(s1)).toBe(s1);
    const s2 = setRoomFix({ ...roomFixesOf(s1)[0]!, of: { ...of, source: 'b'.repeat(40) } })(s1);
    expect(roomFixesOf(s2)[0]!.of!.source).toBe('b'.repeat(40));
    const s3 = setRoomFix({ floor: 'ground', at: [1, 1], name: null, slab: 'floor', ceiling: 'auto' })(REF);
    expect('of' in roomFixesOf(s3)[0]!).toBe(false);
    expect(cleanNames(roomFixesOf(s1)[0]!.of!.names)).toEqual(['KITCHEN']);
    expect(addedOpeningsOf(s1)).toEqual([]);
  });
});

describe('a fix the drawing moved: held back and its card (DR-3.5.2 - 3.5.5, as the mock API does it)', () => {
  const moved = movedKitchenFix();
  const s = withRooms([moved]);
  const o = rebuilt(s);
  const card = o.flags.find(f => f.kind === 'room-fix-moved')!;

  it('the mock holds it back (LIVING keeps no ceiling) and raises its card where it stands, with the room it lands in and the KITCHEN', () => {
    expect(card).toMatchObject({ floor: 'ground', severity: 'check', at: moved.at, ref: { room: 'ground-R001' } });
    expect(card.ref.a).toBeTruthy();
    expect(spaceHolding(o.floors[0], card.ref.a!)?.id).toBe('ground-R002');
    expect(o.floors[0]!.spaces!.find(x => x.id === 'ground-R001')!.ceiling).not.toBe(false);   // not applied
    // the same fix made on this file (its own source) is applied and raises nothing
    const own = withRooms([{ ...moved, of: { ...moved.of!, source: s.floors[0]!.source } }]);
    expect(rebuilt(own).flags.some(f => f.kind === 'room-fix-moved')).toBe(false);
    expect(rebuilt(own).floors[0]!.spaces!.find(x => x.id === 'ground-R001')!.ceiling).toBe(false);
  });

  it('the card\'s state: its fix by floor and point, the room it lands in, "Move it to KITCHEN (19.7 m²)"', () => {
    const st = movedCardState(card, s, o.floors[0]!, false);
    expect(st.fix).toEqual(moved);
    expect(st.here?.id).toBe('ground-R001');
    expect(st.to?.label).toBe('KITCHEN (19.7 m²)');
    expect(st.answer).toBeNull();
    expect(st.waiting).toBe(false);
  });

  it('Keep it here: the memory of the room it lands in, with this build\'s source; Move it to: the point and the KITCHEN\'s memory', () => {
    const of = o.floors[0]!;
    const st = movedCardState(card, s, of, false);
    const kept = keepRoomFix('ground', card.at!, keepHereMemory(st, card, of))(s);
    expect(roomFixesOf(kept)[0]!.of).toMatchObject({ area: 57.9, names: ['LIVING', 'DINING'], source: of.source });
    expect(movedCardState(card, kept, of, true)).toMatchObject({ answer: 'kept', waiting: true });
    const to = st.to!;
    const went = moveRoomFix('ground', card.at!, to.at, memoryAt(of, to.at, to.space))(s);
    expect(roomFixesOf(went)[0]).toMatchObject({ at: [Math.round(to.at[0] * 1000) / 1000, Math.round(to.at[1] * 1000) / 1000], of: { area: 19.7, names: ['KITCHEN'], source: of.source } });
    expect(movedCardState(card, went, of, true)).toMatchObject({ fix: null, answer: 'moved', waiting: true });
    const gone = removeRoomFix({ floor: 'ground', at: card.at! })(s);
    expect(roomFixesOf(gone)).toEqual([]);
    expect(movedCardState(card, gone, of, true)).toMatchObject({ fix: null, answer: 'removed' });
    // the mock's rebuild after Keep: applied (no card); after Move: applied in the kitchen
    expect(rebuilt(kept).flags.some(f => f.kind === 'room-fix-moved')).toBe(false);
    expect(rebuilt(went).floors[0]!.spaces!.find(x => x.id === 'ground-R002')!.ceiling).toBe(false);
  });

  it('the buttons find their fix by its point after another fix was removed (never by ref.fix, the build\'s index)', () => {
    const other: RoomFix = { floor: 'ground', at: insideOf(garage.o).map(v => Math.round(v * 1000) / 1000) as [number, number], name: null, slab: 'none', ceiling: 'auto' };
    const two = withRooms([other, moved]);
    const flag: Flag = { ...rebuilt(two).flags.find(f => f.kind === 'room-fix-moved')!, ref: { ...card.ref, fix: 1 } };
    const after = removeRoomFix(other)(two);                                        // the list is [moved] now: index 0
    expect(roomFixAt(after, 'ground', flag.at!)).toEqual(moved);
    const of = rebuilt(two).floors[0]!;
    const kept = keepRoomFix('ground', flag.at!, keepHereMemory(movedCardState(flag, after, of, true), flag, of))(after);
    expect(roomFixesOf(kept)).toEqual([{ ...moved, of: expect.objectContaining({ source: of.source, names: ['LIVING', 'DINING'] }) }]);
    // no fix at the point (removed in another tab): the state has none, so the card's buttons are off; nothing is written
    const none = removeRoomFix(moved)(after);
    expect(movedCardState(flag, none, of, true).fix).toBeNull();
    expect(keepRoomFix('ground', flag.at!, null)(none)).toBe(none);
    expect(moveRoomFix('ground', flag.at!, [9, 2], null)(none)).toBe(none);
  });

  it('a units change scales a memory as the API does: the area by the ratio squared, the centre by the ratio (the mock API\'s save)', () => {
    const mock = createMockApi();
    const { build } = draftOf(mock, 'bank-sampeng', ['rooms-reference-ground.dxf', 'rooms-reference-upper.dxf'], { reviewed: true });
    const fix: RoomFix = { ...moved, of: { ...moved.of!, source: build.settings.floors[0]!.source } };
    const next = { ...build.settings, sources: build.settings.sources.map((x, i) => (i === 0 ? { ...x, units: 'cm' as const } : x)),
      fixes: { ...build.settings.fixes, rooms: [fix] } };
    const res = mock.handle({ method: 'PUT', path: `/api/projects/bank-sampeng/builds/${build.id}/settings`, headers: { 'if-match': `"${build.revision}"` },
      body: JSON.stringify({ settings: next }) });
    expect(res?.status).toBe(200);
    const of = mock.uploads.build('bank-sampeng', build.id)!.settings.fixes.rooms![0]!.of!;
    expect(of.area).toBeCloseTo(fix.of!.area * 100, 6);
    expect(of.c[0]).toBeCloseTo(fix.of!.c[0] * 10, 6);
    expect(of.c[1]).toBeCloseTo(fix.of!.c[1] * 10, 6);
  });
});
