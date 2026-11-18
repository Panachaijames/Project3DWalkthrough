// O3 (docs/doors/DESIGN.md DR-3.3, DRA-13): picking on the plan, measured through the real controller at the Check step's
// canvas on a 1366 px laptop (769 x 560, CheckStep.tsx and BuildPage.tsx) at the zoom the plan opens at (the floor's home
// box, controller.ts homeBoxOf), with aims within 2 px of a point on the aimed line (area-uniform, as C3's):
// * the Revit suite's 15 lines drawn across its doorways (M1 2a; C3's list): the exact entry, or a coincident duplicate,
//   at least 94 % (C3: 88.6 % before, 94.1 % with the rule);
// * the bank's L1: the exact entry reported against the rule of before (C3: 37 %), the share of clicks on wall lines that
//   take a structure line at least 96 %, and the clicks on door and on furniture lines within 3 points of before;
// * a flag marker takes a click on its dot (5 px), in the rest of its ring only with no line in reach; Alt takes the line;
// * a One-item box over a doorway returns no door item; a box of door items only returns them.
// The suite's plan is the shared reference WT_REF_R0 (%TEMP%\wt-r0\ref, read only; never put in git, as drawings are not):
// its part is skipped when that file is missing, unless WT_INTEGRATION=1 (then it fails).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodePlan, type PlanCanvasProps } from '@/plan';
import { PlanController, PICK_PX } from '@/plan/controller';
import { coveredBox, planData, type PlanData } from '@/plan/decode';
import { boxKeys, buildGrid, nearest, tierOfRole } from '@/plan/hit';
import { boxFromScreen } from '@/plan/view';
import type { BuildOverlay, BuildSettings, Flag, LayerRole, OverlayFloor, PlanGeometry } from '@/upload/contracts';
import { FIXTURES_DIR } from '../mock-api/fixtures';
import { makePlan, type Item } from '../plan/kit';

const W = 769, H = 560;
const json = <T>(...p: string[]) => JSON.parse(readFileSync(path.join(FIXTURES_DIR, ...p), 'utf8')) as T;
const gz = (file: string) => JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as PlanGeometry;

/** The suite's reader cache in the shared reference (rooms milestone: WT_REF_R0; tools/rooms/make-suite-cache.py). */
const SUITE_SHA1 = '9e84e27fef67773b73ec8ef42bc25f65a5f1c52c';
const SUITE_PLAN = path.join(process.env.WT_REF_R0 ?? path.join(os.tmpdir(), 'wt-r0', 'ref'), 'suite-revit', SUITE_SHA1, 'read-1-mm', 'plan.json.gz');
const HAVE_SUITE = existsSync(SUITE_PLAN);
if (!HAVE_SUITE && process.env.WT_INTEGRATION === '1') throw new Error(`pick.test.ts: the suite's plan ${SUITE_PLAN} is missing (WT_INTEGRATION=1)`);
/** The 15 lines drawn across the suite's doorways (M1 2a, as C3 listed them: c3/pick_exact.py). */
const SUITE_CROSSING = ['4E93', '4EB9', '4EBA', '4EE6', '4E95', '4EE7', '4F08', '4FA4', '4F07', '4FA2', '4F03', '54BD', '54C0', '54C9', '54CC'];
/** The suite floor's home box: the extents of the slabs, parts and stairs of its L1 overlay with the rooms rules
 *  (%TEMP%\wt-ri\acc\out\suite-revit-rooms\build1\overlay.json, the RI acceptance build; C3's copy is the same). */
const SUITE_HOME: [number, number, number, number] = [1.532, -0.021, 25.109, 13.168];

/** A controller on a plan at the Check step's laptop size, opened as the Check step opens it (no drawing context). */
function controllerOn(plan: PlanGeometry, roles: Record<string, LayerRole>, overlay: OverlayFloor, extra: Partial<PlanCanvasProps> = {}) {
  const decoded = decodePlan(plan);
  const picks: string[][] = [];
  const props: PlanCanvasProps = {
    plan: decoded, roleOf: i => roles[decoded.layers[i]!] ?? 'other', selected: new Set(), setAside: new Set(), tool: 'select', overlay,
    onSelect: keys => picks.push(keys), ...extra,
  };
  const ctl = new PlanController(document.createElement('canvas'), null, props, null);
  ctl.resize(W, H, 1);
  return { ctl, d: planData(decoded), picks, props };
}

/** A floor overlay that only gives the floor's home box (one slab), with no opening to take a click. */
function homeOnly(key: string, source: string, box: [number, number, number, number]): OverlayFloor {
  const [x0, y0, x1, y1] = box;
  return {
    key, source, toSheet: [0, 0], area: { kind: 'wholeFile' }, parts: [], openings: [], furniture: [], rooms: [], setAside: [],
    slabs: [{ o: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], h: [] }],
  };
}

/** An entry's segments (quanta), as the grid has them: a closed line or a fill loop also from its last point to its first. */
function segmentsOf(d: PlanData, e: number): [number, number, number, number][] {
  const f = d.first[e]!, c = d.count[e]!, t = d.type[e]!;
  const P = (k: number): [number, number] => [d.pts[2 * k]!, d.pts[2 * k + 1]!];
  const out: [number, number, number, number][] = [];
  for (let k = f; k + 1 < f + c; k++) out.push([...P(k), ...P(k + 1)]);
  if ((t === 1 || t === 2 || t === 3) && c >= 3) out.push([...P(f + c - 1), ...P(f)]);
  return out;
}

/** The aims at an entry, within 2 px of a point on it, area-uniform as C3's random ones (deterministic): 21 points, along
 *  the middle 80 % of a line of one segment, else spread over its segments as C3's random segment choice, each with 32
 *  offsets on a sunflower lattice inside 2 px, the lattice turned by the golden ratio from one point to the next so the
 *  points do not share their offsets. Screen px. (On the suite this gives 94.14 %; the value it estimates, 772,000 such
 *  clicks, is 94.28 %; a fixed grid of 1 and 2 px offsets weighs the 2 px rim too much and gave 93.8 %.) */
function aimsAt(ctl: PlanController, d: PlanData, e: number): [number, number][] {
  const out: [number, number][] = [];
  const segs = segmentsOf(d, e);
  let turn = 0;
  for (let i = 0; i < 21 && segs.length; i++) {
    const one = segs.length === 1;
    const [ax, ay, bx, by] = segs[one ? 0 : Math.floor(((i + 0.5) / 21) * segs.length)]!;
    const t = 0.1 + 0.8 * (one ? (i + 0.5) / 21 : (i * 0.6180339887498949) % 1);
    const [x, y] = d.toSheet(ax + (bx - ax) * t, ay + (by - ay) * t);
    const [px, py] = ctl.sheetToScreen(x, y)!;
    turn += 0.7548776662466927;
    for (let j = 0; j < 32; j++) {
      const r = 2 * Math.sqrt((j + 0.5) / 32), a = j * 2.399963229728653 + turn * 2 * Math.PI;   // the golden angle
      out.push([px + r * Math.cos(a), py + r * Math.sin(a)]);
    }
  }
  return out;
}

/** Both ends of one of entry b's segments lie within 1 cm (one quantum) of entry a's segments: a coincident duplicate. */
function coincident(d: PlanData, a: number, b: number): boolean {
  const dl = (x: number, y: number, s: number[]) => {
    const dx = s[2]! - s[0]!, dy = s[3]! - s[1]!, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - s[0]!) * dx + (y - s[1]!) * dy) / l2)) : 0;
    return Math.hypot(s[0]! + t * dx - x, s[1]! + t * dy - y);
  };
  return segmentsOf(d, b).some(sb => segmentsOf(d, a).some(sa => dl(sb[0], sb[1], sa) <= 1 && dl(sb[2], sb[3], sa) <= 1));
}

interface Measure { n: number; exact: number; exactOrDup: number; structure: number; sameRole: number; before: { exact: number; structure: number; sameRole: number } }

/** Clicks at every aim of every target entry, with the rule (the controller's click) and the rule of before (the
 *  nearest drawn entry within 6 px, U-12.1). */
function measure(ctl: PlanController, d: PlanData, picks: string[][], roles: (layer: number) => LayerRole, targets: number[]): Measure {
  const grid = buildGrid(d);
  const m: Measure = { n: 0, exact: 0, exactOrDup: 0, structure: 0, sameRole: 0, before: { exact: 0, structure: 0, sameRole: 0 } };
  const r = PICK_PX / ctl.view!.s;
  for (const e of targets) {
    const role = roles(d.layer[e]!);
    for (const [px, py] of aimsAt(ctl, d, e)) {
      m.n++;
      picks.length = 0;
      ctl.click(px, py);
      const key = picks.at(-1)?.[0];
      const got = key !== undefined ? d.byKey.get(key)! : -1;
      if (got >= 0) {
        if (d.keys[got] === d.keys[e]) { m.exact++; m.exactOrDup++; } else if (coincident(d, e, got)) m.exactOrDup++;
        if (tierOfRole(roles(d.layer[got]!)) === 0) m.structure++;
        if (roles(d.layer[got]!) === role) m.sameRole++;
      }
      const [qx, qy] = [ctl.view!.cx + (px - W / 2) / ctl.view!.s, ctl.view!.cy - (py - H / 2) / ctl.view!.s];
      const old = nearest(d, grid, qx, qy, r)?.entry ?? -1;
      if (old >= 0) {
        if (d.keys[old] === d.keys[e]) m.before.exact++;
        if (tierOfRole(roles(d.layer[old]!)) === 0) m.before.structure++;
        if (roles(d.layer[old]!) === role) m.before.sameRole++;
      }
    }
  }
  return m;
}
const pct = (v: number, n: number) => Math.round((1000 * v) / n) / 10;
/** A seeded choice of k of the entries (Park - Miller, as the walk checks'). */
function sample(list: number[], k: number, seed: number): number[] {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pool = list.slice(), out: number[] = [];
  while (out.length < k && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!);
  return out;
}
/** C3's sample of the bank (c3/pick_exact.py): an entry of the role with a segment over 0.2 m (|dx| + |dy|), of any drawn
 *  kind but a text (a fill's loop too: its edges lie on the outline lines, so a click there takes a coincident line). */
const longEntry = (d: PlanData, e: number) => d.type[e]! <= 3 && segmentsOf(d, e).some(([ax, ay, bx, by]) => Math.abs(bx - ax) + Math.abs(by - ay) > 20);

/** The figures, for the step's record (docs/doors/contract-issues/O3.md). */
const FIGURES: Record<string, unknown> = {};

describe.skipIf(!HAVE_SUITE)('the Revit suite: the 15 lines drawn across its doorways (DRA-13)', () => {
  it('at 769 x 560 and the opening zoom, the exact line or a coincident duplicate takes at least 94 % of the clicks', () => {
    const roles = json<BuildSettings>('upload', 'settings', 'suite-revit-rooms.json').layers;
    const plan = gz(SUITE_PLAN);
    const { ctl, d, picks } = controllerOn(plan, roles, homeOnly('L1', SUITE_SHA1, SUITE_HOME));
    const pxPerM = ctl.view!.s * 100;
    expect(pxPerM).toBeGreaterThan(27);                                            // C3: 28.3 px/m at 1366 px
    expect(pxPerM).toBeLessThan(30);
    const targets = SUITE_CROSSING.map(k => d.byKey.get(k)!);
    expect(targets.every(e => e !== undefined)).toBe(true);
    const m = measure(ctl, d, picks, l => roles[d.layerNames[l]!] ?? 'other', targets);
    FIGURES.suite = { pxPerM: Math.round(pxPerM * 10) / 10, clicks: m.n, exactOrDup: pct(m.exactOrDup, m.n), exact: pct(m.exact, m.n), beforeExact: pct(m.before.exact, m.n) };
    console.log('O3 pick: suite', JSON.stringify(FIGURES.suite));
    expect(m.exactOrDup / m.n).toBeGreaterThanOrEqual(0.94);
    expect(m.exact).toBeGreaterThanOrEqual(m.before.exact);
  });
});

describe('the bank\'s L1 at 769 x 560 and the opening zoom (DRA-13)', () => {
  const roles = json<BuildSettings>('upload', 'settings', 'bank.json').layers;
  const overlay = json<BuildOverlay>('upload', 'overlay', 'bank.overlay.json').floors.find(f => f.key === 'L1')!;
  const plan = gz(path.join(FIXTURES_DIR, 'upload', 'plan', 'bank1.plan.json.gz'));
  const setup = () => controllerOn(plan, roles, { ...overlay, openings: [] });
  const roleOf = (d: PlanData) => (l: number): LayerRole => roles[d.layerNames[l]!] ?? 'other';

  it('wall lines: a structure line at least 96 % of the clicks; the exact line reported against the rule of before', () => {
    const { ctl, d, picks } = setup();
    const walls = [...Array(d.n).keys()].filter(e => roleOf(d)(d.layer[e]!) === 'wall' && longEntry(d, e));
    const m = measure(ctl, d, picks, roleOf(d), sample(walls, 80, 11));
    FIGURES.bankWalls = {
      pxPerM: Math.round(ctl.view!.s * 1000) / 10, clicks: m.n, exact: pct(m.exact, m.n), exactOrDup: pct(m.exactOrDup, m.n), beforeExact: pct(m.before.exact, m.n),
      structure: pct(m.structure, m.n), beforeStructure: pct(m.before.structure, m.n),
    };
    console.log('O3 pick: bank walls', JSON.stringify(FIGURES.bankWalls));
    expect(m.structure / m.n).toBeGreaterThanOrEqual(0.96);
    expect(m.exact).toBeGreaterThanOrEqual(m.before.exact);
  });

  for (const role of ['door', 'furniture'] as const) {
    it(`${role} lines: the clicks that take a ${role} line stay within 3 points of the rule of before`, () => {
      const { ctl, d, picks } = setup();
      const lines = [...Array(d.n).keys()].filter(e => roleOf(d)(d.layer[e]!) === role && longEntry(d, e));
      expect(lines.length).toBeGreaterThan(20);
      const m = measure(ctl, d, picks, roleOf(d), sample(lines, 80, 13));
      FIGURES[`bank-${role}`] = {
        clicks: m.n, sameRole: pct(m.sameRole, m.n), beforeSameRole: pct(m.before.sameRole, m.n), exact: pct(m.exact, m.n), beforeExact: pct(m.before.exact, m.n),
        counts: { sameRole: m.sameRole, beforeSameRole: m.before.sameRole },
      };
      console.log(`O3 pick: bank ${role}`, JSON.stringify(FIGURES[`bank-${role}`]));
      expect(100 * m.sameRole).toBeGreaterThanOrEqual(100 * m.before.sameRole - 3 * m.n);           // within 3 points, in whole counts
    });
  }

  it('a One-item box over a doorway returns no door item; a box of door items only returns them (DR-3.3.4)', () => {
    const { ctl, d, picks } = setup();
    // the block a doorway's box holds (C3's boxcheck: the first anchor with 6 or more items, 0.6 - 2.5 m across, BA/6E0:
    // 17 door-role items wholly inside, 3 wall, 2 other)
    const isDoor = (k: string) => roleOf(d)(d.layer[d.byKey.get(k)!]!) === 'door';
    const box = coveredBox(d, 'BA/6E0')!;
    expect(box).not.toBeNull();
    const grid = buildGrid(d);
    const before = boxKeys(d, grid, box, 'inside', 'item', null);
    expect(before.filter(isDoor).length).toBe(17);
    const [ax, ay] = ctl.sheetToScreen(...d.toSheet(box[0], box[1]))!, [bx, by] = ctl.sheetToScreen(...d.toSheet(box[2], box[3]))!;
    picks.length = 0;
    ctl.boxAt(ax - 1, ay + 1, bx + 1, by - 1);
    const got = picks.at(-1)!;
    expect(got.length).toBeGreaterThan(0);
    expect(got.filter(isDoor)).toEqual([]);
    expect(got).toEqual(before.filter(k => !isDoor(k)));
    // a box holding door items only: the first door-role line whose own box (grown 1 cm) holds nothing else
    let only: string[] | null = null;
    for (let e = 0; e < d.n && !only; e++) {
      if (!isDoor(d.keys[e]!) || d.count[e]! < 2) continue;
      const o = 4 * e;
      const [cx, cy] = ctl.sheetToScreen(...d.toSheet(d.box[o]! - 1, d.box[o + 1]! - 1))!;
      const [dx, dy] = ctl.sheetToScreen(...d.toSheet(d.box[o + 2]! + 1, d.box[o + 3]! + 1))!;
      const want = boxKeys(d, grid, boxFromScreen(ctl.view!, ctl.size, cx, cy, dx, dy), 'inside', 'item', null);
      if (!want.length || !want.every(isDoor)) continue;
      picks.length = 0;
      ctl.boxAt(cx, cy, dx, dy);
      only = picks.at(-1)!;
      expect(only).toEqual(want);
    }
    expect(only?.length).toBeGreaterThan(0);
    // the Alt box (touching) leaves them out as well, and a box with nothing but doors still takes them
    picks.length = 0;
    ctl.boxAt(ax - 1, ay + 1, bx + 1, by - 1, { alt: true });
    expect(picks.at(-1)!.filter(isDoor)).toEqual([]);
  });
});

describe('a flag marker takes a click on its dot; in its ring only with no line in reach; Alt takes the line (DR-3.3.3)', () => {
  // a wall line at y = 0, a door line at y = 3; a flag 8 px above the wall line, one far from any line; an opening on the
  // wall line
  const items: Item[] = [
    { key: 'W', layer: 'WALL', type: 0, pts: [[0, 0], [20, 0]] },
    { key: 'D', layer: 'DOOR', type: 0, pts: [[0, 3], [20, 3]] },
    { key: 'Z', layer: 'FAR', type: 0, pts: [[0, 19], [1, 19]] },
  ];
  const roles: Record<string, LayerRole> = { WALL: 'wall', DOOR: 'door', FAR: 'other' };
  function setup() {
    const plan = makePlan(items);
    const overlay: OverlayFloor = {
      key: 'L1', source: 'a'.repeat(40), toSheet: [0, 0], area: { kind: 'wholeFile' }, parts: [], furniture: [], rooms: [], setAside: [],
      slabs: [{ o: [[0, -1], [20, -1], [20, 20], [0, 20]], h: [] }],
      openings: [{ id: 'L1-001', kind: 'door', a: [14, 0], b: [15, 0], flagged: false, fixed: false }],
    };
    const log: unknown[][] = [];
    const s = controllerOn(plan, roles, overlay, {
      onFlag: id => log.push(['flag', id]), onOpening: id => log.push(['opening', id]), onSelect: keys => log.push(['select', keys]),
    });
    const px = s.ctl.view!.s * 100;                                                 // px per metre
    const flag = (id: string, at: [number, number]): Flag => ({ id, kind: 'door-symbol', floor: 'L1', severity: 'check', title: id, detail: '', at, bbox: null, ref: {} });
    // flag A: 8 px above the wall line at x = 5; flag B: far from any line
    s.ctl.setProps({ ...s.props, flags: [flag('A', [5, 8 / px]), flag('B', [10, 10])] });
    return { ...s, log, px };
  }

  it('within 5 px of the centre: the marker; 6 - 13 px with a line in reach: the line; in the ring with no line: the marker', () => {
    const { ctl, log, px } = setup();
    const at = (x: number, y: number) => ctl.sheetToScreen(x, y)!;
    const [fx, fy] = at(5, 8 / px);
    ctl.click(fx, fy - 3);                                                         // 3 px from the centre, 11 px from the line
    expect(log.at(-1)).toEqual(['flag', 'A']);
    ctl.click(fx, fy + 6);                                                         // 6 px from the centre, 2 px from the line
    expect(log.at(-1)).toEqual(['select', ['W']]);
    ctl.click(fx + 7, fy + 4);                                                     // 8.1 px from the centre, 4 px from the line
    expect(log.at(-1)).toEqual(['select', ['W']]);
    const [bx, by] = at(10, 10);
    ctl.click(bx + 9, by);                                                         // 9 px, no line within 6 px
    expect(log.at(-1)).toEqual(['flag', 'B']);
    ctl.click(bx + 14, by);                                                        // outside the ring
    expect(log.filter(l => l[0] === 'flag').length).toBe(2);
    // the pan tool takes no line: the whole ring is the marker's, as before
    ctl.setProps({ ...ctl.props, tool: 'pan' });
    ctl.click(fx, fy + 6);
    expect(log.at(-1)).toEqual(['flag', 'A']);
  });

  it('Alt+click never takes a marker or an opening: the line under it', () => {
    const { ctl, log, px } = setup();
    const [fx, fy] = ctl.sheetToScreen(5, 8 / px)!;
    ctl.click(fx, fy + 8, { alt: true });                                          // on the wall line, in the marker's ring
    expect(log.at(-1)).toEqual(['select', ['W']]);
    ctl.click(fx, fy, { alt: true });                                              // on the dot: no marker with Alt, and no line within 6 px
    expect(log.filter(l => l[0] === 'flag')).toEqual([]);
    const [ox, oy] = ctl.sheetToScreen(14.5, 0)!;
    ctl.click(ox, oy);
    expect(log.at(-1)).toEqual(['opening', 'L1-001']);
    ctl.click(ox, oy, { alt: true });
    expect(log.at(-1)).toEqual(['select', ['W']]);
  });

  it('wall lines first: the wall line wins unless the other line is more than 1 px nearer; faint lines only alone', () => {
    const plan = makePlan([
      { key: 'W', layer: 'WALL', type: 0, pts: [[0, 0], [20, 0]] },
      { key: 'D', layer: 'DOOR', type: 0, pts: [[0, 0.05], [20, 0.05]] },
      { key: 'G', layer: 'GRID', type: 0, pts: [[0, -0.03], [20, -0.03]] },
    ]);
    // a 3.5 m floor: about 160 px per metre, so the 5 cm between the two lines is about 8 px
    const { ctl, picks } = controllerOn(plan, { WALL: 'wall', DOOR: 'door', GRID: 'grid' }, {
      key: 'L1', source: 'a'.repeat(40), toSheet: [0, 0], area: { kind: 'wholeFile' }, parts: [], furniture: [], rooms: [], setAside: [], openings: [],
      slabs: [{ o: [[8.25, -0.5], [11.75, -0.5], [11.75, 0.5], [8.25, 0.5]], h: [] }],
    });
    const s = ctl.view!.s * 100;                                                    // px per metre
    const [x, yWall] = ctl.sheetToScreen(10, 0)!;
    const yDoor = ctl.sheetToScreen(10, 0.05)![1];
    const gap = yWall - yDoor;                                                      // px between the two lines
    expect(gap).toBeGreaterThan(6);
    expect(gap).toBeLessThan(12);
    const click = (py: number) => { picks.length = 0; ctl.click(x, py); return picks.at(-1)?.[0]; };
    expect(click(yWall)).toBe('W');
    expect(click(yWall - gap / 2)).toBe('W');                                      // half way: the wall line
    expect(click(yWall - (gap + 0.9) / 2)).toBe('W');                              // the door line 0.9 px nearer: still the wall
    expect(click(yWall - (gap + 1.2) / 2 - 0.1)).toBe('D');                        // more than 1 px nearer: the door line
    expect(click(yDoor)).toBe('D');
    // the grid line just below the wall line is never taken while the wall line is in reach
    const yGrid = ctl.sheetToScreen(10, -0.03)![1];
    expect(click(yGrid)).toBe('W');
    expect(s).toBeGreaterThan(0);
  });
});

describe('the figures', () => {
  it('are written for the record (into WT_TMP, when it is set)', () => {
    if (process.env.WT_TMP) writeFileSync(path.join(process.env.WT_TMP, 'pick-figures.json'), `${JSON.stringify(FIGURES, null, 1)}
`, 'utf8');
    expect(Object.keys(FIGURES).length).toBeGreaterThanOrEqual(3);
  });
});
