// The mock API's readMaxSend (step BE, docs/boxes/BE-DESIGN.md BE-7.2, BE-10.4; the staff-app step BE3): a SIMPLE reader of
// a "Send to walkthrough" file, enough for the staff app's page flow (the From 3ds Max panel: summary, sections, ticks,
// Apply, Undo, refusals) over the fixtures in fixtures/boxes/max-send/. It is not the API's max_send.py (BE2's): it writes
// nothing and answers MaxSendAnswer, but
//   * ids are read as they are on the page's model (no matcher between versions: a file of an earlier version is read on
//     the page's ids; an id the page's model lacks is "not applied");
//   * geometry from `tm` and `wlh` only (a Box; anything else is "not applied"), tilted and skewed boxes not applied,
//     mirrored ones applied with a note; the floor from `floorNow` and the file's levels;
//   * the base of a box: the scene's saved maxScenes entry, else its build mark, else the model's place; a conflict when
//     3ds Max and the app both changed a box's place (or one deleted it) since the base; no support rule (no follow rows):
//     a deletion takes what stands on it in the model (BX's closure);
//   * new boxes and copies get ids '<floor>-<kind>-<n>' above 900 and lastAdded; the scene's maxScenes entry is written;
//   * heights: per kind the most common box height in 3ds Max against the app's; takeHeights takes it;
//   * the refusals of BE-2.9 step 5 (another project, prefix, units, a version that does not exist, a later version, a
//     model that matches no version, a scene moved as a whole) with their sentences; a file that is not a Send file: 422
//     invalid_max_send.
// Its sentences are the mock's (the API's are BE2's): the panel shows whatever message the API gives.
import type { BuiltModel, FurnitureEdits, HeightMap, MaxScene, MaxScenePlace, PiecePlace } from '../../../../packages/viewer/src/contracts';
import type { MaxSendAnswer, MaxSendHeight, MaxSendRow } from '../../src/api/generated/types.gen';
import { modelPlaceOf, normalisePlace, samePlace, type MockRecord } from './edits';
import { error, json, type MockResponse } from './http';

export interface SendVersion { version: number; model: BuiltModel; modelSha1: string }

export interface SendInput {
  projectId: string;
  /** The page's version (P). */
  page: SendVersion;
  /** Every version of the project (the identity checks). */
  versions: readonly SendVersion[];
  /** P's saved record, heights and revision. */
  record: MockRecord;
  heights: HeightMap;
  revision: number;
  body: unknown;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
type V3 = [number, number, number];
const v3 = (v: unknown): V3 | null => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(isNum) ? [v[0], v[1], v[2]] as V3 : null);
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const deg = (r: number) => (r * 180) / Math.PI;
const SIN_HALF = Math.sin(Math.PI / 360), COS_ONE = Math.cos(Math.PI / 180);
const mmText = (m: number) => String(Math.round(m * 1000));
const refuse = (reason: string, message: string, version?: number) =>
  error(422, 'max_send_refused', message, { reason, ...(version !== undefined ? { version } : {}) });
const invalid = (reason: string) => error(422, 'invalid_max_send', `This is not a Send to walkthrough file (${reason})`, { reason });

type Place = Omit<PiecePlace, 'floor'> & { floor: string };

interface Read {
  row: Record<string, unknown>;
  place: Place | null;
  why: string | null;        // not applied: why
  mirrored: boolean;
  heightMm: number | null;
}

function readRow(r: Record<string, unknown>, datum: V3, floorOf: (r: Record<string, unknown>) => string | null): Read {
  const tm = Array.isArray(r.tm) ? r.tm.map(v3) : [];
  const wlh = v3(r.wlh);
  if (tm.length !== 4 || tm.some(x => !x) || !wlh) return { row: r, place: null, why: 'not a Box (the mock reads Boxes only)', mirrored: false, heightMm: null };
  const [r1, r2, r3, r4] = tm as V3[];
  const n1 = unit(r1!), n2 = unit(r2!), n3 = unit(r3!);
  if (n3[2] < COS_ONE) return { row: r, place: null, why: 'tilted: stand it upright in 3ds Max', mirrored: false, heightMm: null };
  if (Math.abs(dot(n1, n2)) > SIN_HALF) return { row: r, place: null, why: 'skewed: scale it in Local coordinates or use the Modify panel', mirrored: false, heightMm: null };
  const floor = floorOf(r);
  if (!floor) return { row: r, place: null, why: 'below every floor', mirrored: false, heightMm: null };
  const p = normalisePlace(r4![0] - datum[0], r4![1] - datum[1], deg(Math.atan2(r1![1], r1![0])), wlh[0] * len(r1!), wlh[1] * len(r2!));
  return { row: r, place: { ...p, floor }, why: null, mirrored: dot(cross(r1!, r2!), r3!) < 0, heightMm: Math.round(wlh[2] * len(r3!) * 1000) };
}

/** The build mark `<PX>_wtBuilt` (15 numbers: objectTransform's 12, then width, length, height): its place, or null. */
function markPlace(mark: unknown, datum: V3, floor: string): Place | null {
  if (typeof mark !== 'string') return null;
  const n = mark.trim().split(/\s+/).map(Number);
  if (n.length !== 15 || !n.every(Number.isFinite)) return null;
  const r1: V3 = [n[0]!, n[1]!, n[2]!], r2: V3 = [n[3]!, n[4]!, n[5]!];
  return { ...normalisePlace(n[9]! - datum[0], n[10]! - datum[1], deg(Math.atan2(r1[1], r1[0])), n[12]! * len(r1), n[13]! * len(r2)), floor };
}

const placeOfScene = (p: MaxScenePlace): Place => ({ x: p[0], y: p[1], rot: p[2], w: p[3], d: p[4], floor: p[5] });
const sceneOfPlace = (p: Place): MaxScenePlace => [p.x, p.y, p.rot, p.w, p.d, p.floor];
const samePlaces = (a: Place, b: Place) => a.floor === b.floor && samePlace(a, b, 0.005, 0.5);

/** What changed from `a` to `b`, in words: ['moved', 'turned', 'resized', 'floor'] and the row's text. */
function changeWords(a: Place, b: Place, floorName: (k: string) => string): { what: string[]; detail: string[] } {
  const what: string[] = [], detail: string[] = [];
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  if (dist > 0.005) { what.push('moved'); detail.push(`moved ${dist.toFixed(2)} m`); }
  const span = b.w - b.d < 0.001 ? 90 : 180;
  const dr = (((b.rot - a.rot) % span) + span) % span;
  if (Math.min(dr, span - dr) > 0.5) { what.push('turned'); detail.push(`turned ${Math.round(Math.min(dr, span - dr))}°`); }
  if (Math.abs(a.w - b.w) > 0.005 || Math.abs(a.d - b.d) > 0.005) {
    what.push('resized');
    detail.push(`${mmText(a.w)} × ${mmText(a.d)} → ${mmText(b.w)} × ${mmText(b.d)}`);
  }
  if (a.floor !== b.floor) { what.push('floor'); detail.push(`to ${floorName(b.floor)}`); }
  return { what, detail };
}

/** readMaxSend over the mock's data (see the head of this file). */
export function readMaxSendMock(input: SendInput): MockResponse {
  const { body, page } = input;
  if (!isObj(body) || !isObj(body.file)) return json(422, { detail: [{ loc: ['body', 'file'], msg: 'Field required', type: 'missing' }] });
  const keepApp = new Set(Array.isArray(body.keepApp) ? body.keepApp.filter((x): x is string => typeof x === 'string') : []);
  const takeHeights = new Set(Array.isArray(body.takeHeights) ? body.takeHeights.filter((x): x is string => typeof x === 'string') : []);
  const asVersion = typeof body.asVersion === 'number' && Number.isInteger(body.asVersion) ? body.asVersion : null;
  const f = body.file;
  if (f.format !== 'walkthrough-max-send/1') return invalid('not a Send file');
  if (!Array.isArray(f.rows) || typeof f.prefix !== 'string' || typeof f.units !== 'string' || !isObj(f.script)) return invalid('a field missing or of the wrong type');
  const point = isObj(f.point) ? f.point : null;
  const ident = point ?? f.script;
  const m = page.model;
  if (ident.project !== input.projectId) return refuse('other-project', `This file is from another project (${String(ident.project)}): open that project's page`);
  if (f.prefix !== m.maxPrefix) return refuse('other-prefix', `This file's boxes have the 3ds Max prefix ${f.prefix}; this version's have ${m.maxPrefix}`);
  if (f.units !== 'meters') return refuse('not-metres', `The scene's units are ${f.units}, not metres: set the System Unit Setup to metres in 3ds Max and send again`);
  const named = typeof ident.version === 'number' ? ident.version : NaN;
  const fv = asVersion ?? named;
  const from = input.versions.find(v => v.version === fv);
  if (!from) return refuse('no-version', `This file is from v${fv}, which this project does not have (or no longer has)`, fv);
  if (fv > page.version) return refuse('later-version', `This file is from v${fv}: open v${fv}`, fv);
  if (asVersion === null && from.modelSha1 !== ident.modelSha1) return refuse('model', "This file's model matches no version of this project");
  const datum = v3(f.datum) ?? [0, 0, 0];
  const levels = (Array.isArray(f.levels) ? f.levels : []).filter(isObj);
  const floorOfIndex = (i: unknown) => levels.find(l => l.index === i)?.floor;
  const layerFloor = (layer: unknown) => {
    const mm = typeof layer === 'string' ? new RegExp(`^${m.maxPrefix}_([A-Za-z0-9]+)_Furn_`).exec(layer) : null;
    return mm && m.floors.some(fl => fl.key === mm[1]) ? mm[1]! : null;
  };
  const floorOf = (r: Record<string, unknown>) => {
    const k = floorOfIndex(r.floorNow) ?? layerFloor(r.layer);
    return typeof k === 'string' && m.floors.some(fl => fl.key === k) ? k : null;
  };
  const floorName = (k: string) => m.floors.find(fl => fl.key === k)?.name ?? k;
  const pieces = new Map((m.furniture ?? []).map(p => [p.id, p]));
  const record = input.record;
  const kindLabel = (k: string) => record.kindEdits?.[k]?.label ?? m.furnitureKinds?.find(x => x.key === k)?.label
    ?? record.addedKinds?.find(x => x.key === k)?.label ?? k;
  const sceneKey = typeof point?.sceneKey === 'string' ? point.sceneKey : null;
  const savedScene: MaxScene | undefined = sceneKey ? record.maxScenes?.[sceneKey] : undefined;
  const reads = (f.rows as unknown[]).filter(isObj).map(r => readRow(r, datum, floorOf));
  const notes: string[] = [];
  const marks = reads.some(x => typeof x.row.built === 'string');
  if (!point || !marks) notes.push('read as v' + fv + ' because the scene was built before the Send button: changes made in the app since cannot be told from 3ds Max\'s');
  if (!v3(f.datum)) notes.push('the scene has no datum: its coordinates are taken as the drawing\'s');
  if (Array.isArray(f.skipped) && f.skipped.length) notes.push(`Boxes the button skipped (not on a furniture layer): ${f.skipped.filter(x => typeof x === 'string').join(', ')}`);
  if (fv !== page.version) notes.push(`a file of v${fv}: the mock reads its ids on v${page.version} as they are`);

  // a scene moved as a whole: most marked boxes moved by one shift
  const shifts = reads.filter(x => x.place && typeof x.row.built === 'string' && typeof x.row.id === 'string')
    .map(x => { const b = markPlace(x.row.built, datum, x.place!.floor); return b ? [x.place!.x - b.x, x.place!.y - b.y] as const : null; })
    .filter((s): s is readonly [number, number] => !!s);
  if (shifts.length >= 10) {
    const [sx, sy] = shifts[Math.floor(shifts.length / 2)]!;
    const same = shifts.filter(([x, y]) => Math.abs(x - sx) <= 0.005 && Math.abs(y - sy) <= 0.005).length;
    if (same >= 0.8 * shifts.length && Math.hypot(sx, sy) > 0.005) {
      return refuse('scene-moved', `Every box has moved by ${sx.toFixed(2)}, ${sy.toFixed(2)} m since the build: move ${m.maxPrefix}_ORIGIN_DWG (hidden, layer ${m.maxPrefix}_Datums) with it and send again`);
    }
  }

  // FVR R3-6 (the cause of R3-1 not showing): the API's MaxSendProposed (models.py) holds the six members of step BE and heights,
  // never modelChoices or a scene member, so the proposed record starts from those of the saved record only
  const proposed: FurnitureEdits = JSON.parse(JSON.stringify({
    pieceEdits: record.pieceEdits, kindEdits: record.kindEdits, addedKinds: record.addedKinds, addedBoxes: record.addedBoxes,
    lastAdded: record.lastAdded, maxScenes: record.maxScenes,
  })) as FurnitureEdits;
  const pe = (proposed.pieceEdits ??= {});
  const added = (proposed.addedBoxes ??= []);
  const lastAdded = (proposed.lastAdded ??= {});
  const scene: MaxScene = { sent: `${String(f.sentAt ?? '')}Z`, boxes: {}, gone: [], keys: {} };
  const rows: MaxSendRow[] = [];
  const appPlace = (id: string): Place | null => {
    const p = pieces.get(id)!;
    const e = record.pieceEdits?.[id];
    return e?.place ? { ...e.place, floor: e.place.floor ?? p.floor } : { ...modelPlaceOf(m, p), floor: p.floor };
  };
  const seen = new Set<string>();
  const heightRows = new Map<string, number[]>();
  for (const x of reads) {
    const r = x.row;
    const key = typeof r.key === 'string' ? r.key : null;
    const id = typeof r.id === 'string' ? r.id : null;
    if (x.mirrored) notes.push(`${String(r.name ?? id ?? key)} is mirrored in 3ds Max: its place is applied, the mirror is not`);
    const knownAdded = key ? (record.addedBoxes ?? []).find(b => b.maxKey === key || savedScene?.keys[key] === b.id) : undefined;
    const isNew = !knownAdded && !!key && (r.keyNew === true || !!r.copyOf || !id);
    if (isNew) {
      if (!x.place) { rows.push({ key: key!, group: 'not-applied', what: ['not-applied'], kindLabel: '', family: '', floorName: '', detail: x.why ?? '' }); continue; }
      const copyOf = typeof r.copyOf === 'string' ? r.copyOf : null;
      const orig = copyOf ? pieces.get(copyOf) ?? (record.addedBoxes ?? []).find(b => b.id === copyOf) : undefined;
      const layerKind = typeof r.layer === 'string' ? /_Furn_([A-Za-z0-9]+)$/.exec(r.layer)?.[1]?.toLowerCase() : undefined;
      const kind = (orig ? (record.pieceEdits?.[orig.id]?.kind ?? orig.kind) : null)
        ?? (m.furnitureKinds ?? []).find(k => k.key.replace(/[^a-z0-9]/g, '') === layerKind)?.key ?? 'other';
      const prefix = `${x.place.floor}-${kind}`;
      const n = Math.max(900, lastAdded[prefix] ?? 0, ...added.map(b => /^(.+)-(\d+)$/.exec(b.id)).filter(mm => mm?.[1] === prefix).map(mm => Number(mm![2]))) + 1;
      lastAdded[prefix] = n;
      const newId = `${prefix}-${String(n).padStart(3, '0')}`;
      const family = orig && 'family' in orig && typeof orig.family === 'string' ? orig.family : undefined;
      added.push({ id: newId, floor: x.place.floor, kind, x: x.place.x, y: x.place.y, rot: x.place.rot, w: x.place.w, d: x.place.d, by: 'max', maxKey: key!,
        ...(copyOf ? { copyOf } : {}), ...(family ? { family } : {}) });
      scene.boxes[key!] = sceneOfPlace(x.place);
      scene.keys[key!] = newId;
      rows.push({ key: key!, newId, group: 'change', what: copyOf ? ['added', 'copied'] : ['added'], kindLabel: kindLabel(kind), family: family ?? '',
        floorName: floorName(x.place.floor), detail: copyOf ? `copied from ${copyOf}` : 'added' });
      continue;
    }
    if (knownAdded) {
      seen.add(knownAdded.id);
      if (!x.place) continue;
      const base = savedScene?.boxes[key!] ? placeOfScene(savedScene.boxes[key!]!) : { ...knownAdded, floor: knownAdded.floor };
      scene.keys[key!] = knownAdded.id;
      scene.boxes[key!] = sceneOfPlace(x.place);
      if (samePlaces(base, x.place)) continue;
      const w = changeWords(base, x.place, floorName);
      const b = added.find(y => y.id === knownAdded.id)!;
      Object.assign(b, { x: x.place.x, y: x.place.y, rot: x.place.rot, w: x.place.w, d: x.place.d, floor: x.place.floor });
      rows.push({ key: key!, id: knownAdded.id, group: 'change', what: w.what, kindLabel: kindLabel(knownAdded.kind), family: knownAdded.family ?? '',
        ...(knownAdded.name ? { name: knownAdded.name } : {}), floorName: floorName(x.place.floor), detail: w.detail.join(', ') });
      continue;
    }
    if (!id) continue;
    const p = pieces.get(id);
    if (!p) { rows.push({ key: id, id, group: 'not-applied', what: ['not-applied'], kindLabel: '', family: String(r.family ?? ''), floorName: '', detail: `not found in v${page.version}` }); continue; }
    seen.add(id);
    const kind = record.pieceEdits?.[id]?.kind ?? p.kind;
    const name = record.pieceEdits?.[id]?.name;
    const common = { key: id, id, kindLabel: kindLabel(kind), family: p.family, ...(name ? { name } : {}), floorName: floorName(x.place?.floor ?? p.floor) };
    if (!x.place) { rows.push({ ...common, group: 'not-applied', what: ['not-applied'], detail: x.why ?? '' }); continue; }
    if (x.heightMm !== null) heightRows.set(kind, [...(heightRows.get(kind) ?? []), x.heightMm]);
    const sceneBase = savedScene?.boxes[id];
    const base: Place = sceneBase ? placeOfScene(sceneBase) : markPlace(r.built, datum, p.floor) ?? { ...modelPlaceOf(m, p), floor: p.floor };
    const maxChanged = !samePlaces(base, x.place);
    // the scene entry lists every box that differs from its build (BE-3.6), so a file read again gives the same entry
    const buildPlace = markPlace(r.built, datum, p.floor) ?? { ...modelPlaceOf(m, p), floor: p.floor };
    if (!samePlaces(buildPlace, x.place)) scene.boxes[id] = sceneOfPlace(x.place);
    const now = appPlace(id);
    const appRemoved = record.pieceEdits?.[id]?.removed === true;
    const appChanged = appRemoved || !samePlaces(base, now!);
    if (!maxChanged && !appChanged) continue;
    const w = changeWords(base, maxChanged ? x.place : now!, floorName);
    if (maxChanged && appChanged && !(appRemoved === false && samePlaces(now!, x.place))) {
      const keep = keepApp.has(id);
      rows.push({ ...common, group: 'conflict', what: w.what, detail: `${appRemoved ? 'deleted in the app' : 'changed in the app'}; ${w.detail.join(', ')} in 3ds Max`, keepApp: keep });
      if (!keep) {
        const { removed: _r, ...rest } = pe[id] ?? {};
        pe[id] = { ...rest, place: x.place.floor !== p.floor ? { ...stripFloor(x.place), floor: x.place.floor } : stripFloor(x.place) };
      }
      continue;
    }
    if (maxChanged) {
      rows.push({ ...common, group: 'change', what: w.what, detail: w.detail.join(', ') });
      pe[id] = { ...(pe[id] ?? {}), place: x.place.floor !== p.floor ? { ...stripFloor(x.place), floor: x.place.floor } : stripFloor(x.place) };
    } else rows.push({ ...common, group: 'kept', what: ['kept'], detail: appRemoved ? 'deleted in the app since' : 'changed in the app since' });
  }
  // deleted in 3ds Max: built (or this scene's) boxes with no row now
  const built = Array.isArray(point?.built) && (point.built as unknown[]).length ? (point.built as unknown[]).filter((x): x is string => typeof x === 'string')
    : marks ? [] : [...pieces.keys()].filter(id => !record.pieceEdits?.[id]?.removed);
  for (const id of built) {
    const p = pieces.get(id);
    if (!p || seen.has(id)) continue;
    scene.gone.push(id);                                             // every built box the scene has deleted (BE-3.6)
    if (savedScene?.gone.includes(id)) continue;                     // deleted at an earlier Send: nothing new
    const kind = record.pieceEdits?.[id]?.kind ?? p.kind;
    const common = { key: id, id, kindLabel: kindLabel(kind), family: p.family, floorName: floorName(p.floor) };
    if (record.pieceEdits?.[id]?.removed) continue;                 // deleted in both: nothing to do
    if (record.pieceEdits?.[id]?.place) {
      const keep = keepApp.has(id);
      rows.push({ ...common, group: 'conflict', what: ['deleted'], detail: 'changed in the app; deleted in 3ds Max', keepApp: keep });
      if (keep) continue;
    } else rows.push({ ...common, group: 'change', what: ['deleted'], detail: 'deleted' });
    pe[id] = { ...(pe[id] ?? {}), removed: true };
  }
  for (const b of record.addedBoxes ?? []) {                          // an added box of this scene with no row now
    if (b.by !== 'max' || seen.has(b.id) || !b.maxKey || !sceneKey || !b.maxKey.startsWith(`${sceneKey}-`) || savedScene?.gone.includes(b.maxKey)) continue;
    rows.push({ key: b.maxKey, id: b.id, group: 'change', what: ['deleted'], kindLabel: kindLabel(b.kind), family: b.family ?? '', floorName: floorName(b.floor), detail: 'deleted' });
    proposed.addedBoxes = (proposed.addedBoxes ?? []).filter(y => y.id !== b.id);
    scene.gone.push(b.maxKey);
  }
  // the closure of what 3ds Max deleted (BX's: what stands on a deleted piece goes with it)
  const standing = new Map<string, string[]>();
  for (const p of m.furniture ?? []) if (p.on) standing.set(p.on, [...(standing.get(p.on) ?? []), p.id]);
  const todo = Object.keys(pe).filter(id => pe[id]!.removed);
  while (todo.length) for (const c of standing.get(todo.pop()!) ?? []) if (!pe[c]?.removed) { pe[c] = { ...(pe[c] ?? {}), removed: true }; todo.push(c); }
  // heights per kind
  const heights: MaxSendHeight[] = [];
  const takenHeights: HeightMap = { ...input.heights };
  for (const [kind, list] of heightRows) {
    const counts = new Map<number, number>();
    for (const h of list) counts.set(h, (counts.get(h) ?? 0) + 1);
    const maxMm = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
    const appMm = input.heights[kind] ?? Math.floor((m.furnitureKinds?.find(k => k.key === kind)?.height ?? 0) + 0.5);
    if (Math.abs(maxMm - appMm) <= 5) continue;
    const take = takeHeights.has(kind);
    heights.push({ kind, label: kindLabel(kind), maxMm, appMm, take });
    if (take) takenHeights[kind] = maxMm;
  }
  // the proposed record: the scene's entry (the oldest of more than 8 dropped)
  if (sceneKey) {
    const scenes = { ...(proposed.maxScenes ?? {}), [sceneKey]: scene };
    const keys = Object.keys(scenes).sort((a, b) => (scenes[a]!.sent < scenes[b]!.sent ? -1 : 1));
    while (keys.length > 8) delete scenes[keys.shift()!];
    proposed.maxScenes = scenes;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(proposed)) if (v && (Array.isArray(v) ? v.length : Object.keys(v).length)) clean[k] = v;
  if (heights.some(h => h.take)) clean.heights = takenHeights;
  const order = { conflict: 0, change: 1, follow: 2, kept: 3, 'not-applied': 4 } as const;
  rows.sort((a, b) => order[a.group] - order[b.group]);
  const by = (g: MaxSendRow['group'], w?: string) => rows.filter(r => r.group === g && (!w || r.what.includes(w))).length;
  const answer: MaxSendAnswer = {
    revision: input.revision,
    sent: { at: String(f.sentAt ?? ''), scene: String(f.scene ?? ''), maxVersion: String(f.maxVersion ?? '') },
    readAs: point
      ? { version: fv, identity: 'point', why: asVersion !== null ? `chosen on this panel` : `the scene's hidden point names v${fv}` }
      : { version: fv, identity: 'script', why: asVersion !== null ? 'chosen on this panel' : `a scene built before the Send button: read as v${fv}, the version of its script` },
    counts: {
      moved: by('change', 'moved'), turned: by('change', 'turned'), resized: by('change', 'resized'), deleted: by('change', 'deleted'),
      added: by('change', 'added'), copies: by('change', 'copied'), otherFloor: by('change', 'floor'), conflicts: by('conflict'), kept: by('kept'),
      follows: by('follow'), notApplied: by('not-applied'), heights: heights.length,
    },
    rows,
    heights,
    notes,
    proposed: clean as MaxSendAnswer['proposed'],
  };
  return json(200, answer);
}

function stripFloor(p: Place): Omit<PiecePlace, 'floor'> {
  return { x: p.x, y: p.y, rot: p.rot, w: p.w, d: p.d };
}
