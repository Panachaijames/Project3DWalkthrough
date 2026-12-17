// The mock API's furniture library (step FV, docs/fv/FV-DESIGN.md FV-2.2, FV-2.7; the routes of
// services/api/walkthrough_api/routes/library.py, their codes and sentences), in memory:
//   GET    /api/library                the index (format walkthrough-library/1, revision from 0, updatedAt null until a write,
//                                      models, no finishes or name rules, a small fixed knownFamilies list)
//   PUT    /api/library/blobs/{sha1}   the bytes; their sha1 must equal the path (422 blob_mismatch); {sha1, bytes, created}
//   GET    /api/library/blobs/{sha1}   a model's copy only (an original, a blob nobody names: 404 blob_not_found)
//   POST   /api/library/models         If-Match; key 'm' + the original's first 12 hex; 409 already_in_library {key, name},
//                                      409 family_taken, 422 invalid_library_entry (problems, count: also a file that was not
//                                      put); review 'new'; revision + 1; 201 {model, revision}
//   PUT    /api/library/models/{key}   If-Match; 404 model_not_found; a member left out stays; family_taken except its own;
//                                      reviewNote '' takes the note away; reviewedAt when the review is set
//   DELETE /api/library/models/{key}   If-Match; 200 {revision}; the blobs no entry names any more are dropped
// The index carries the API's ten seeded finishes and seven seeded name rules (library/finishes.py SEEDED_MATERIALS /
// SEEDED_NAME_RULES, work order M3a; the main session, 14 Dec 2026): `materials` and `nameRules` hooks set them.
// The finishes' and name rules' routes (work order M3d; routes/library.py and library/finishes.py as M3a built them):
//   POST   /api/library/materials       If-Match; 201 {material, revision}; the key is the slug of the name (made unique with
//                                       -2, -3 ...); 422 invalid_library_entry (problems, count) for the name, the colour (#rrggbb
//                                       lower case, never #ff2bd6), the roughness (0 - 1) and a texture (its blob put first, at most
//                                       2 MiB, a JPEG or PNG by its first bytes and the media type it says, at most 1,024 px, its
//                                       real size 0.01 - 100 m)
//   PUT    /api/library/materials/{key} If-Match; the whole finish is replaced (no texture: none); 404 material_not_found after the 422
//   DELETE /api/library/materials/{key} If-Match; 404 material_not_found; the key leaves every name rule (the rule stays)
//   PUT    /api/library/name-rules      If-Match; the whole list; 422 for the rules' faults (each names its rule by its 0-based position)
// A texture is served by GET /api/library/blobs/{sha1} with its media type while a finish names it; a blob no finish or model
// names any more is dropped by the save that stopped naming it (a blob put and not yet named stays). A write whose If-Match
// names another revision answers 412 revision_conflict (details.revision) before any other check but a malformed body (FastAPI's
// 422 comes first); without the header it is made against the revision there is. Hooks for tests: `seed` (models saved "earlier"),
// `bumpRevision` (the library was changed elsewhere: the page's revision is stale), `models`, `index`, `hasBlob`, `knownFamilies`.
import { createHash } from 'node:crypto';
import type {
  KnownFamily, LibraryIndex, LibraryMaterial, LibraryModel, LibraryModelCreate, LibraryModelUpdate, LibraryTexture, NameRule,
} from '../../src/api/generated/types.gen';
import { error, json, type MockRequest, type MockResponse, validation } from './http';

const KINDS = [
  'seat', 'sofa', 'bed', 'table', 'coffee-table', 'bar-table', 'counter', 'computer', 'printer', 'phone', 'appliance', 'cabinet',
  'tall-cabinet', 'plant', 'sanitary', 'atm', 'tv', 'lamp', 'partition', 'curtain', 'seat-back', 'other',
];
const BUDGETS: Record<string, number> = {
  seat: 5000, sofa: 5000, bed: 5000, table: 2000, 'coffee-table': 2000, 'bar-table': 2000, counter: 2000, computer: 2500, printer: 2500,
  phone: 2500, appliance: 2500, cabinet: 2000, 'tall-cabinet': 2000, plant: 5000, sanitary: 2500, atm: 5000, tv: 500, lamp: 2500,
  partition: 2000, curtain: 2000, 'seat-back': 2000, other: 2500,
};
const NAME_MAX = 60;
const SEEDED_AT = '2026-12-14T00:00:00Z';
const seed = (key: string, name: string, colour: string, roughness: number): LibraryMaterial => ({ key, name, colour, roughness, added: SEEDED_AT, updated: SEEDED_AT });
/** The API's seeded finishes (library/finishes.py SEEDED_MATERIALS), in its order. */
export const SEEDED_MATERIALS: readonly LibraryMaterial[] = [
  seed('white-paint', 'White paint', '#f2f0eb', 0.9), seed('warm-white-paint', 'Warm white paint', '#efe6d6', 0.9),
  seed('light-concrete', 'Light concrete', '#c9c6bf', 0.85), seed('grey-stone', 'Grey stone', '#9a9893', 0.6),
  seed('beige-stone', 'Beige stone', '#d8cbb3', 0.6), seed('oak', 'Oak', '#b48a5a', 0.55), seed('walnut', 'Walnut', '#6b4a33', 0.5),
  seed('grey-tile', 'Grey tile', '#a7aaa9', 0.35), seed('white-tile', 'White tile', '#eef0ee', 0.3), seed('grey-carpet', 'Grey carpet', '#85878a', 1.0),
];
const rule = (words: string[], floor: string, walls: string, ceiling: string): NameRule => ({ words, floor, walls, ceiling });
/** The API's seeded name rules (library/finishes.py SEEDED_NAME_RULES), the default (no words) last. */
export const SEEDED_NAME_RULES: readonly NameRule[] = [
  rule(['bath', 'toilet', 'wc', 'shower'], 'grey-tile', 'white-tile', 'white-paint'),
  rule(['kitchen', 'pantry'], 'grey-stone', 'white-tile', 'white-paint'),
  rule(['bed', 'bedroom'], 'oak', 'warm-white-paint', 'white-paint'),
  rule(['living', 'lounge', 'lobby', 'reception'], 'beige-stone', 'warm-white-paint', 'white-paint'),
  rule(['corridor', 'hall', 'lift'], 'grey-stone', 'white-paint', 'white-paint'),
  rule(['office', 'meeting', 'work'], 'grey-carpet', 'white-paint', 'white-paint'),
  rule([], 'light-concrete', 'white-paint', 'white-paint'),
];
const FAMILY_MAX = 200;
const REVIEW_NOTE_MAX = 500;
const SHA1 = /^[0-9a-f]{40}$/;
const IF_MATCH = /^\s*(?:W\/)?"?(\d{1,9})"?\s*$/;

export const KNOWN_FAMILIES: KnownFamily[] = [
  { family: 'Visitor Chair 02', kind: 'seat', count: 40 },
  { family: 'Banquet Sofa', kind: 'sofa', count: 6 },
  { family: 'Working Table', kind: 'table', count: 12 },
];

export interface LibraryMock {
  /** A /api/library route's answer; null for any other path (the core goes on). */
  handle(req: MockRequest, method: string, parts: string[]): MockResponse | null;
  /** The saved revision (0 before any write). */
  readonly revision: number;
  index(): LibraryIndex;
  models(): LibraryModel[];
  hasBlob(sha1: string): boolean;
  /** The families the import proposes from (a copy; the list is replaced by `knownFamilies = ...`). */
  knownFamilies: KnownFamily[];
  /** Saves models as if made earlier (one revision for the call); each is a whole fixture model with its three files stored. */
  seed(models: ModelSeed[]): LibraryModel[];
  /** The library was changed elsewhere: the revision goes up by one, the models stay. */
  bumpRevision(): void;
  /** The finishes (a copy); with `next`, replaces them as if saved earlier (the revision goes up by one). Seeded at first. */
  materials(next?: LibraryMaterial[]): LibraryMaterial[];
  /** The name rules, the same way (the seeded seven at first). */
  nameRules(next?: NameRule[]): NameRule[];
}

/** What a test says of a seeded model; the rest is a fixture (4,998 / 9,996 triangles, a clean check). */
export type ModelSeed = Partial<Omit<LibraryModel, 'key'>> & { name: string };

const sha1Of = (b: Buffer | string): string => createHash('sha1').update(b).digest('hex');
const now = (): string => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const hasControl = (t: string): boolean => [...t].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
/** The one form a family is compared in (the API's family_form): white space out, lower case. */
const familyForm = (name: string): string => name.split(/\s+/).join('').toLowerCase();
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function refuse(problems: string[]): MockResponse {
  const shown = problems.slice(0, 20);
  const message = problems.length === 1 ? shown[0]! : `${shown[0]} (and ${problems.length - 1} more: see details.problems)`;
  return error(422, 'invalid_library_entry', message, { problems: shown, count: problems.length });
}

const cleanName = (name: string): [string, string[]] => {
  const text = name.trim();
  if (text.length < 1 || text.length > NAME_MAX) return [text, [`the name must be 1 to ${NAME_MAX} characters (it has ${text.length})`]];
  return hasControl(text) ? [text, ['the name must not hold a control character']] : [text, []];
};
const cleanKind = (kind: string): string[] =>
  KINDS.includes(kind) ? [] : [`the kind '${kind.slice(0, 40)}' is not one of the ${KINDS.length} kinds (${KINDS.join(', ')})`];
function cleanFamilies(families: string[]): [string[], string[]] {
  const out: string[] = [];
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const fam of families) {
    const text = fam.trim();
    if (!text || text.length > FAMILY_MAX || hasControl(text)) {
      problems.push(`a family must be 1 to ${FAMILY_MAX} characters with no control character ('${fam.slice(0, 30)}')`);
      continue;
    }
    const form = familyForm(text);
    if (!seen.has(form)) { seen.add(form); out.push(text); }
  }
  return [out, problems];
}

type Held = { family: string; holder: LibraryModel };
function familyHolders(models: LibraryModel[], families: string[], own?: string): Held[] {
  const wanted = new Map(families.map(f => [familyForm(f), f]));
  const out: Held[] = [];
  for (const m of models) {
    if (m.key === own) continue;
    for (const fam of m.families) {
      const form = familyForm(fam);
      const asked = wanted.get(form);
      if (asked !== undefined) { out.push({ family: asked, holder: m }); wanted.delete(form); }
    }
  }
  return out;
}
const familyTaken = (held: Held[]): MockResponse => {
  const { family, holder } = held[0]!;
  return error(409, 'family_taken', `the family '${family}' already belongs to the model '${holder.name}' (${holder.key}): a family belongs to at most one model`, {
    family, holder: holder.key, holderName: holder.name,
    conflicts: held.map(h => ({ family: h.family, holder: h.holder.key, holderName: h.holder.name })),
  });
};

// ---------------------------------------------------------------------------------------------------------- finishes (M3d)
const SELECTION_COLOUR = '#ff2bd6';
const COLOUR = /^#[0-9a-f]{6}$/;
const TEXTURE_BYTES_MAX = 2 * 1024 * 1024;
const TEXTURE_PIXELS_MAX = 1024;
const TEXTURE_METRES: [number, number] = [0.01, 100];
const RULES_MAX = 30;
const WORDS_MAX = 20;
const WORD_MAX = 40;
/** One word of a name rule: a-z, 0-9 and characters outside ASCII (no lone surrogate), nothing else (library/finishes.py _WORD). */
const WORD = /^(?:[a-z0-9]|[\u0080-\ud7ff\ue000-\u{10ffff}])+$/u;
const MATERIAL_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
const SURFACES = ['floor', 'walls', 'ceiling'] as const;
type MediaType = 'image/jpeg' | 'image/png';

/**
 * The finish's key: the slug of its name, made unique with -2, -3 ... (library/finishes.py material_key). A name with no ASCII
 * letter or digit has no slug: 'finish-' and the first 8 hex of the sha1 of the name (UTF-8), so two such names differ and a new
 * finish never takes the key of a deleted one that a saved record still names (FVR, R1-4).
 */
export function materialKey(name: string, taken: Iterable<string>): string {
  const lower = [...name].map(c => (c.charCodeAt(0) < 128 ? c.toLowerCase() : '-')).join('');
  const slug = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36).replace(/^-+|-+$/g, '')
    || `finish-${createHash('sha1').update(name, 'utf8').digest('hex').slice(0, 8)}`;
  const used = new Set(taken);
  if (!used.has(slug)) return slug;
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const key = slug.slice(0, 40 - suffix.length).replace(/-+$/, '') + suffix;
    if (!used.has(key)) return key;
  }
}

/** A picture's kind by its first bytes (JPEG FF D8 FF, PNG 89 50 4E 47 0D 0A 1A 0A); null for anything else. */
function sniffImage(b: Buffer): MediaType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/** [width, height] in pixels from a PNG's IHDR or the first SOF0 / SOF1 / SOF2 of a JPEG's segments; null when unreadable. */
function imageSize(b: Buffer, type: MediaType): [number, number] | null {
  if (type === 'image/png') {
    if (b.length < 24 || b.toString('latin1', 12, 16) !== 'IHDR') return null;
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  }
  let pos = 2;
  while (pos < b.length) {
    if (b[pos] !== 0xff) return null;
    while (pos < b.length && b[pos] === 0xff) pos += 1;
    if (pos >= b.length) return null;
    const marker = b[pos]!;
    pos += 1;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0x00 || marker === 0xd8 || marker === 0xd9 || marker === 0xda) return null;
    if (pos + 2 > b.length) return null;
    const length = b.readUInt16BE(pos);
    if (length < 2) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (length < 8 || pos + 7 > b.length) return null;
      return [b.readUInt16BE(pos + 5), b.readUInt16BE(pos + 3)];
    }
    pos += length;
  }
  return null;
}

interface TextureBody { sha1: string; bytes: number; mediaType: MediaType; width: number; height: number }
interface MaterialBody { name: string; colour: string; roughness: number; texture?: TextureBody | null }
const inRange = (v: number, [low, high]: [number, number]): boolean => Number.isFinite(v) && v >= low && v <= high;

/** The problems of a finish's fields, one sentence each (library/finishes.py material_problems); `bytes`: the stored file of its texture. */
function materialProblems(body: MaterialBody, bytes: Buffer | undefined): string[] {
  const out = [...cleanName(body.name)[1]];
  if (!COLOUR.test(body.colour)) out.push(`the colour must be #rrggbb in lower-case hex (it is '${body.colour.slice(0, 20)}')`);
  else if (body.colour === SELECTION_COLOUR) out.push(`the colour ${SELECTION_COLOUR} is the selection colour: choose another`);
  if (!inRange(body.roughness, [0, 1])) out.push(`the roughness must be a number from 0 to 1 (it is ${body.roughness})`);
  const t = body.texture;
  if (t) {
    if (!SHA1.test(t.sha1)) out.push("the texture's sha1 is not 40 lower-case hex characters");
    else if (!bytes) out.push("the texture's file is not stored: put it with putLibraryBlob first");
    else {
      if (bytes.length > TEXTURE_BYTES_MAX) out.push(`the texture's file has ${bytes.length.toLocaleString('en-US')} bytes: at most 2 MiB (${TEXTURE_BYTES_MAX.toLocaleString('en-US')} bytes) are allowed`);
      if (bytes.length !== t.bytes) out.push(`the texture says ${t.bytes} bytes but the stored file has ${bytes.length}`);
      const sniffed = sniffImage(bytes);
      if (!sniffed) out.push("the texture's file is neither a JPEG nor a PNG picture (by its first bytes)");
      else {
        if (sniffed !== t.mediaType) out.push(`the texture says ${t.mediaType} but its bytes are ${sniffed}`);
        const size = imageSize(bytes, sniffed);
        if (!size || size[0] < 1 || size[1] < 1) out.push(`the texture's pixel size cannot be read from its ${sniffed.slice(6).toUpperCase()} header`);
        else if (Math.max(...size) > TEXTURE_PIXELS_MAX) out.push(`the texture is ${size[0]} x ${size[1]} px: at most ${TEXTURE_PIXELS_MAX.toLocaleString('en-US')} px on the long side are allowed`);
      }
    }
    for (const [label, value] of [['width', t.width], ['height', t.height]] as const) {
      if (!inRange(value, TEXTURE_METRES)) out.push(`the texture's real ${label} must be between ${TEXTURE_METRES[0]} and ${TEXTURE_METRES[1]} metres`);
    }
  }
  return out;
}

/** The problems of a whole list of name rules; a rule is named by its 0-based position (library/finishes.py rules_problems). */
function rulesProblems(rules: NameRule[], keys: Iterable<string>): string[] {
  const known = new Set(keys);
  const out: string[] = [];
  if (rules.length > RULES_MAX) out.push(`there can be at most ${RULES_MAX} rules (there are ${rules.length})`);
  if (rules.length === 0) return ['the rules need a last rule with no words, the default: the list is empty'];
  rules.forEach((rule, i) => {
    const words = rule.words;
    if (words.length > WORDS_MAX) out.push(`rule ${i} has ${words.length} words: at most ${WORDS_MAX} are allowed`);
    const seen = new Set<string>();
    for (const word of words) {
      const text = word.trim();
      const shown = `'${[...text].slice(0, 30).join('')}'`;
      let bad = false;
      const length = [...text].length;
      if (length < 1 || length > WORD_MAX) { out.push(`rule ${i}: a word must be 1 to ${WORD_MAX} characters (the word ${shown} has ${length})`); bad = true; }
      if (text && !WORD.test(text)) {
        out.push(`rule ${i}: the word ${shown} must be ONE word of only a-z, 0-9 and letters outside ASCII (no space, capital letter or other ASCII character)`);
        bad = true;
      }
      if (bad) continue;
      if (seen.has(text)) out.push(`rule ${i}: the word ${shown} is there twice`);
      seen.add(text);
    }
    if (words.length === 0 && i !== rules.length - 1) out.push(`rule ${i} has no words but is not the last rule: only the last rule, the default, has none`);
    for (const slot of SURFACES) {
      const value = rule[slot];
      if (value != null && !known.has(value)) out.push(`rule ${i}: the ${slot} finish '${value.slice(0, 40)}' is not a finish of the library`);
    }
  });
  if (rules[rules.length - 1]!.words.length > 0) out.push(`the last rule (rule ${rules.length - 1}) must have no words: it is the default`);
  return out;
}

/** The rules as saved: each word trimmed; floor, walls and ceiling only when present (never a null). */
const trimmedRules = (rules: NameRule[]): NameRule[] => rules.map(rule => {
  const next: NameRule = { words: rule.words.map(w => w.trim()) };
  for (const slot of SURFACES) if (rule[slot] != null) next[slot] = rule[slot];
  return next;
});

/** The rules with that finish taken out of each floor, walls and ceiling (the member removed; the rule stays). */
const withoutMaterial = (rules: NameRule[], key: string): NameRule[] => rules.map(rule => {
  const next: NameRule = { words: [...rule.words] };
  for (const slot of SURFACES) if (rule[slot] != null && rule[slot] !== key) next[slot] = rule[slot];
  return next;
});

/** FastAPI's 422 for a body that is not the model (extra members are forbidden, strict types). */
function badBody(loc: string, msg: string): MockResponse {
  return validation(loc ? ['body', ...loc.split('.')] : ['body'], msg, 'value_error');
}
const noExtra = (o: Record<string, unknown>, allowed: string[]): string | null => Object.keys(o).find(k => !allowed.includes(k)) ?? null;

function parseMaterialBody(text: string | null | undefined): MaterialBody | MockResponse {
  let raw: unknown;
  try { raw = JSON.parse(text ?? ''); } catch { return validation(['body'], 'JSON decode error', 'json_invalid'); }
  if (!isObj(raw)) return badBody('', 'Input should be a valid dictionary or object to extract fields from');
  const extra = noExtra(raw, ['name', 'colour', 'roughness', 'texture']);
  if (extra) return badBody(extra, 'Extra inputs are not permitted');
  if (typeof raw.name !== 'string') return badBody('name', 'Input should be a valid string');
  if (typeof raw.colour !== 'string') return badBody('colour', 'Input should be a valid string');
  if (typeof raw.roughness !== 'number') return badBody('roughness', 'Input should be a valid number');
  const t = raw.texture;
  if (t !== undefined && t !== null) {
    if (!isObj(t)) return badBody('texture', 'Input should be a valid dictionary or object to extract fields from');
    const bad = noExtra(t, ['sha1', 'bytes', 'mediaType', 'width', 'height']);
    if (bad) return badBody(`texture.${bad}`, 'Extra inputs are not permitted');
    if (typeof t.sha1 !== 'string') return badBody('texture.sha1', 'Input should be a valid string');
    if (typeof t.bytes !== 'number' || !Number.isInteger(t.bytes)) return badBody('texture.bytes', 'Input should be a valid integer');
    if (t.mediaType !== 'image/jpeg' && t.mediaType !== 'image/png') return badBody('texture.mediaType', "Input should be 'image/jpeg' or 'image/png'");
    if (typeof t.width !== 'number') return badBody('texture.width', 'Input should be a valid number');
    if (typeof t.height !== 'number') return badBody('texture.height', 'Input should be a valid number');
  }
  return raw as unknown as MaterialBody;
}

function parseRulesBody(text: string | null | undefined): NameRule[] | MockResponse {
  let raw: unknown;
  try { raw = JSON.parse(text ?? ''); } catch { return validation(['body'], 'JSON decode error', 'json_invalid'); }
  if (!isObj(raw)) return badBody('', 'Input should be a valid dictionary or object to extract fields from');
  const extra = noExtra(raw, ['rules']);
  if (extra) return badBody(extra, 'Extra inputs are not permitted');
  if (!Array.isArray(raw.rules)) return badBody('rules', 'Input should be a valid list');
  for (const [i, rule] of raw.rules.entries()) {
    if (!isObj(rule)) return badBody(`rules.${i}`, 'Input should be a valid dictionary or object to extract fields from');
    const bad = noExtra(rule, ['words', 'floor', 'walls', 'ceiling']);
    if (bad) return badBody(`rules.${i}.${bad}`, 'Extra inputs are not permitted');
    if (!Array.isArray(rule.words) || rule.words.some(w => typeof w !== 'string')) return badBody(`rules.${i}.words`, 'Input should be a valid list of strings');
    for (const slot of SURFACES) {
      if (rule[slot] !== undefined && rule[slot] !== null && typeof rule[slot] !== 'string') return badBody(`rules.${i}.${slot}`, 'Input should be a valid string');
    }
  }
  return raw.rules as NameRule[];
}

export function createLibraryMock(): LibraryMock {
  let revision = 0;
  let updatedAt: string | null = null;
  let models: LibraryModel[] = [];
  let materials: LibraryMaterial[] = SEEDED_MATERIALS.map(m => ({ ...m }));
  let nameRules: NameRule[] = SEEDED_NAME_RULES.map(r => ({ ...r, words: [...r.words] }));
  const blobs = new Map<string, Buffer>();
  const mock: LibraryMock = {
    handle, knownFamilies: KNOWN_FAMILIES.map(k => ({ ...k })),
    get revision() { return revision; },
    index: () => JSON.parse(JSON.stringify({
      format: 'walkthrough-library/1', knownFamilies: mock.knownFamilies, materials, models, nameRules, revision, updatedAt,
    })) as LibraryIndex,
    materials: (next?: LibraryMaterial[]) => {
      if (next) { materials = JSON.parse(JSON.stringify(next)) as LibraryMaterial[]; revision += 1; }
      return JSON.parse(JSON.stringify(materials)) as LibraryMaterial[];
    },
    nameRules: (next?: NameRule[]) => {
      if (next) { nameRules = JSON.parse(JSON.stringify(next)) as NameRule[]; revision += 1; }
      return JSON.parse(JSON.stringify(nameRules)) as NameRule[];
    },
    models: () => JSON.parse(JSON.stringify(models)) as LibraryModel[],
    hasBlob: sha1 => blobs.has(sha1),
    seed(seeds) {
      const made = seeds.map(s => fixtureModel(s, blobs));
      models = [...models, ...made];
      revision += 1;
      updatedAt = now();
      return JSON.parse(JSON.stringify(made)) as LibraryModel[];
    },
    bumpRevision() { revision += 1; updatedAt = now(); },
  };

  /** The textures the finishes name. */
  const textures = (): LibraryTexture[] => materials.flatMap(m => (m.texture ? [m.texture] : []));
  /** The blobs an entry names that are served: a model's two copies and a finish's texture (an original is never served). */
  const served = (): Set<string> => new Set([...models.flatMap(m => [m.copies.piece.sha1, m.copies.close.sha1]), ...textures().map(t => t.sha1)]);
  const named = (): Set<string> => new Set([...models.flatMap(m => [m.original.sha1, m.copies.piece.sha1, m.copies.close.sha1]), ...textures().map(t => t.sha1)]);

  /** The If-Match revision: undefined without the header; a 412 for what is no revision. */
  function expected(req: MockRequest): number | undefined | MockResponse {
    const raw = req.headers?.['if-match'];
    if (raw === undefined) return undefined;
    const m = IF_MATCH.exec(raw);
    return m ? Number(m[1]) : error(412, 'revision_conflict', `If-Match '${raw}' does not name a revision of the library`);
  }
  const conflict = (): MockResponse =>
    error(412, 'revision_conflict', `the library is at revision ${revision}, not the one If-Match names: it was changed elsewhere`, { revision });

  /** Saves new lists (the ones not given stay); the blobs the old entries named and the new ones do not are dropped (as the store sweeps them). */
  function save(next: LibraryModel[], lists: { materials?: LibraryMaterial[]; nameRules?: NameRule[] } = {}): void {
    const before = named();
    models = next;
    if (lists.materials) materials = lists.materials;
    if (lists.nameRules) nameRules = lists.nameRules;
    revision += 1;
    updatedAt = now();
    const after = named();
    for (const sha of before) if (!after.has(sha)) blobs.delete(sha);
  }

  function putBlob(sha1: string, req: MockRequest): MockResponse {
    const body = req.bytes ?? Buffer.from(req.body ?? '', 'utf8');
    const actual = sha1Of(body);
    if (actual !== sha1) return error(422, 'blob_mismatch', `the bytes hash to ${actual}, not to the ${sha1} in the path`);
    const created = !blobs.has(sha1);
    blobs.set(sha1, Buffer.from(body));
    return json(200, { sha1, bytes: body.length, created });
  }

  function getBlob(sha1: string): MockResponse {
    const bytes = served().has(sha1) ? blobs.get(sha1) : undefined;
    if (!bytes) return error(404, 'blob_not_found', 'no such library file');
    const texture = textures().find(t => t.sha1 === sha1);
    const type = texture ? texture.mediaType : 'model/gltf-binary';
    return { status: 200, headers: { 'content-type': type, 'cache-control': 'private, max-age=31536000, immutable', etag: `"${sha1}"` }, body: bytes };
  }

  function createModel(req: MockRequest): MockResponse {
    const want = expected(req);
    if (typeof want === 'object') return want;
    if (want !== undefined && want !== revision) return conflict();
    let raw: unknown;
    try { raw = JSON.parse(req.body ?? ''); } catch { raw = undefined; }
    if (!isObj(raw) || typeof raw.name !== 'string' || typeof raw.kind !== 'string' || !Array.isArray(raw.families)
      || !isObj(raw.original) || !isObj(raw.copies) || !isObj(raw.check) || !Array.isArray(raw.size)) {
      return validation(['body'], 'Input should be a valid library model');
    }
    const body = raw as unknown as LibraryModelCreate;
    const [name, nameProblems] = cleanName(body.name);
    const [families, familyProblems] = cleanFamilies(body.families);
    const problems = [...nameProblems, ...cleanKind(body.kind), ...familyProblems];
    if (problems.length) return refuse(problems);
    const files: [string, string, number][] = [
      ['the original', body.original.sha1, body.original.bytes],
      ['the every-piece copy', body.copies.piece.sha1, body.copies.piece.bytes],
      ['the close-up copy', body.copies.close.sha1, body.copies.close.bytes],
    ];
    for (const [label, sha, size] of files) {
      const stored = blobs.get(sha);
      if (!stored) problems.push(`${label} (sha1 ${sha.slice(0, 12)}...) was not put: put the file with putLibraryBlob first`);
      else if (stored.length !== size) problems.push(`${label}: the entry says ${size} bytes but the stored file has ${stored.length}`);
    }
    if (problems.length) return refuse(problems);
    const key = `m${body.original.sha1.slice(0, 12)}`;
    const twin = models.find(m => m.key === key || m.original.sha1 === body.original.sha1);
    if (twin) return error(409, 'already_in_library', `this original file is already in the library as '${twin.name}' (${twin.key})`, { key: twin.key, name: twin.name });
    const held = familyHolders(models, families);
    if (held.length) return familyTaken(held);
    const at = now();
    const model: LibraryModel = {
      key, name, kind: body.kind, families, origin: body.origin, size: body.size, original: body.original, copies: body.copies,
      check: body.check, notes: [...(body.notes ?? [])], review: 'new', added: at, updated: at,
    };
    save([...models, model]);
    return json(201, { model: JSON.parse(JSON.stringify(model)) as LibraryModel, revision });
  }

  function putModel(key: string, req: MockRequest): MockResponse {
    const want = expected(req);
    if (typeof want === 'object') return want;
    if (want !== undefined && want !== revision) return conflict();
    let raw: unknown;
    try { raw = JSON.parse(req.body ?? ''); } catch { raw = undefined; }
    if (!isObj(raw)) return validation(['body'], 'Input should be a valid dictionary or object to extract fields from');
    const body = raw as LibraryModelUpdate;
    const problems: string[] = [];
    let name = body.name ?? undefined;
    let families = body.families ?? undefined;
    if (name !== undefined) { const [n, found] = cleanName(name); name = n; problems.push(...found); }
    if (body.kind != null) problems.push(...cleanKind(body.kind));
    if (families !== undefined) { const [f, found] = cleanFamilies(families); families = f; problems.push(...found); }
    const note = body.reviewNote == null ? undefined : body.reviewNote.trim();
    if (note !== undefined && (note.length > REVIEW_NOTE_MAX || hasControl(note))) {
      problems.push(`the review note must be at most ${REVIEW_NOTE_MAX} characters with no control character`);
    }
    if (problems.length) return refuse(problems);
    const at = models.findIndex(m => m.key === key);
    if (at < 0) return error(404, 'model_not_found', `no model ${key} in the library`);
    if (families !== undefined) {
      const held = familyHolders(models, families, key);
      if (held.length) return familyTaken(held);
    }
    const next: LibraryModel = { ...models[at]! };
    const when = now();
    if (name !== undefined) next.name = name;
    if (body.kind != null) next.kind = body.kind;
    if (families !== undefined) next.families = families;
    if (body.review != null) {
      next.review = body.review;
      if (body.review === 'new') delete next.reviewedAt; else next.reviewedAt = when;
    }
    if (note !== undefined) { if (note) next.reviewNote = note; else delete next.reviewNote; }
    next.updated = when;
    save([...models.slice(0, at), next, ...models.slice(at + 1)]);
    return json(200, { model: JSON.parse(JSON.stringify(next)) as LibraryModel, revision });
  }

  function deleteModel(key: string, req: MockRequest): MockResponse {
    const want = expected(req);
    if (typeof want === 'object') return want;
    if (want !== undefined && want !== revision) return conflict();
    if (!models.some(m => m.key === key)) return error(404, 'model_not_found', `no model ${key} in the library`);
    save(models.filter(m => m.key !== key));
    return json(200, { revision });
  }

  // ---------------------------------------------------------------------------------------------------- finishes (M3d)
  /** The stored bytes of a texture's blob (undefined: not stored) and the finish's checks: 422 with every problem. */
  function materialChecks(body: MaterialBody): MockResponse | null {
    const t = body.texture;
    const problems = materialProblems(body, t && SHA1.test(t.sha1) ? blobs.get(t.sha1) : undefined);
    return problems.length ? refuse(problems) : null;
  }
  const materialEntry = (key: string, name: string, body: MaterialBody, added: string, updated: string): LibraryMaterial => ({
    key, name, colour: body.colour, roughness: body.roughness, ...(body.texture ? { texture: { ...body.texture } } : {}), added, updated,
  });
  const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

  function createMaterial(req: MockRequest): MockResponse {
    const body = parseMaterialBody(req.body);
    if ('status' in body) return body;
    const want = expected(req);
    if (typeof want === 'object') return want;
    if (want !== undefined && want !== revision) return conflict();
    const refused = materialChecks(body);
    if (refused) return refused;
    const name = cleanName(body.name)[0];
    const at = now();
    const entry = materialEntry(materialKey(name, materials.map(m => m.key)), name, body, at, at);
    save(models, { materials: [...materials, entry] });
    return json(201, { material: copy(entry), revision });
  }

  function putMaterial(key: string, req: MockRequest): MockResponse {
    const body = parseMaterialBody(req.body);
    if ('status' in body) return body;
    const want = expected(req);
    if (typeof want === 'object') return want;
    if (want !== undefined && want !== revision) return conflict();
    const refused = materialChecks(body);
    if (refused) return refused;
    const at = materials.findIndex(m => m.key === key);
    if (at < 0) return error(404, 'material_not_found', `no finish ${key} in the library`);
    const entry = materialEntry(key, cleanName(body.name)[0], body, materials[at]!.added, now());     // the whole finish; key and added stay
    save(models, { materials: [...materials.slice(0, at), entry, ...materials.slice(at + 1)] });
    return json(200, { material: copy(entry), revision });
  }

  function deleteMaterial(key: string, req: MockRequest): MockResponse {
    const want = expected(req);
    if (typeof want === 'object') return want;
    if (want !== undefined && want !== revision) return conflict();
    if (!materials.some(m => m.key === key)) return error(404, 'material_not_found', `no finish ${key} in the library`);
    save(models, { materials: materials.filter(m => m.key !== key), nameRules: withoutMaterial(nameRules, key) });
    return json(200, { revision });
  }

  function putRules(req: MockRequest): MockResponse {
    const sent = parseRulesBody(req.body);
    if (!Array.isArray(sent)) return sent;
    const want = expected(req);
    if (typeof want === 'object') return want;
    if (want !== undefined && want !== revision) return conflict();
    const problems = rulesProblems(sent, materials.map(m => m.key));
    if (problems.length) return refuse(problems);
    save(models, { nameRules: trimmedRules(sent) });
    return json(200, { revision });
  }

  function handle(req: MockRequest, method: string, parts: string[]): MockResponse | null {
    if (parts[1] !== 'library') return null;
    const [, , a, b] = parts;
    const notAllowed = () => error(405, 'method_not_allowed', `${method} is not allowed here.`);
    if (parts.length === 2) return method === 'GET' ? json(200, mock.index()) : notAllowed();
    if (a === 'blobs' && parts.length === 4) {
      if (!SHA1.test(b!)) return validation(['path', 'sha1'], "String should match pattern '^[0-9a-f]{40}$'", 'string_pattern_mismatch');
      if (method === 'PUT') return putBlob(b!, req);
      return method === 'GET' ? getBlob(b!) : notAllowed();
    }
    if (a === 'models' && parts.length === 3) return method === 'POST' ? createModel(req) : notAllowed();
    if (a === 'models' && parts.length === 4) {
      if (!/^m[0-9a-f]{12}$/.test(b!)) return validation(['path', 'key'], "String should match pattern '^m[0-9a-f]{12}$'", 'string_pattern_mismatch');
      if (method === 'PUT') return putModel(b!, req);
      return method === 'DELETE' ? deleteModel(b!, req) : notAllowed();
    }
    if (a === 'materials' && parts.length === 3) return method === 'POST' ? createMaterial(req) : notAllowed();
    if (a === 'materials' && parts.length === 4) {
      if (!MATERIAL_KEY.test(b!)) return validation(['path', 'key'], "String should match pattern '^[a-z0-9][a-z0-9-]{0,39}$'", 'string_pattern_mismatch');
      if (method === 'PUT') return putMaterial(b!, req);
      return method === 'DELETE' ? deleteMaterial(b!, req) : notAllowed();
    }
    if (a === 'name-rules' && parts.length === 3) return method === 'PUT' ? putRules(req) : notAllowed();
    return error(404, 'not_found', `No route ${req.path}.`);
  }

  return mock;
}

/** A whole model with its three files stored (their bytes are plain text: the mock does not read a GLB). */
function fixtureModel(seed: ModelSeed, blobs: Map<string, Buffer>): LibraryModel {
  const put = (what: string): { sha1: string; bytes: number } => {
    const bytes = Buffer.from(`mock ${what} of ${seed.name}`, 'utf8');
    const sha1 = sha1Of(bytes);
    blobs.set(sha1, bytes);
    return { sha1, bytes: bytes.length };
  };
  const original = put('original');
  const piece = put('every-piece copy');
  const close = put('close-up copy');
  const kind = seed.kind ?? 'seat';
  const at = now();
  const clean = { gapMm: 0.4, sizePct: 0.2, areaPct: 0.9, factor: 1 };
  return {
    key: `m${(seed.original?.sha1 ?? original.sha1).slice(0, 12)}`, name: seed.name, kind, families: seed.families ?? [], origin: seed.origin ?? 'insertion',
    size: seed.size ?? [620, 800, 605],
    original: seed.original ?? { ...original, format: 'glb', name: `${seed.name}.glb`, triangles: 41921 },
    copies: seed.copies ?? {
      piece: { ...piece, triangles: 4998, budget: BUDGETS[kind] ?? 2500 },
      close: { ...close, triangles: 9996, budget: (BUDGETS[kind] ?? 2500) * 2 },
    },
    check: seed.check ?? { piece: { ...clean }, close: { ...clean } },
    notes: seed.notes ?? [], review: seed.review ?? 'new', added: seed.added ?? at, updated: seed.updated ?? at,
    ...(seed.reviewNote != null ? { reviewNote: seed.reviewNote } : {}),
    ...(seed.reviewedAt != null ? { reviewedAt: seed.reviewedAt } : {}),
  };
}
