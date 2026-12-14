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
// The finishes' and name rules' writes answer 501 not_implemented until their own order (M3d). A write whose If-Match
// names another revision answers 412 revision_conflict (details.revision) before any other check; without the header it is
// made against the revision there is. Hooks for tests: `seed` (models saved "earlier"), `bumpRevision` (the library was
// changed elsewhere: the page's revision is stale), `models`, `index`, `hasBlob`, `knownFamilies`.
import { createHash } from 'node:crypto';
import type {
  KnownFamily, LibraryIndex, LibraryMaterial, LibraryModel, LibraryModelCreate, LibraryModelUpdate, NameRule,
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

  /** The blobs a model's entry names that are served (its two copies). */
  const served = (): Set<string> => new Set(models.flatMap(m => [m.copies.piece.sha1, m.copies.close.sha1]));
  const named = (): Set<string> => new Set(models.flatMap(m => [m.original.sha1, m.copies.piece.sha1, m.copies.close.sha1]));

  /** The If-Match revision: undefined without the header; a 412 for what is no revision. */
  function expected(req: MockRequest): number | undefined | MockResponse {
    const raw = req.headers?.['if-match'];
    if (raw === undefined) return undefined;
    const m = IF_MATCH.exec(raw);
    return m ? Number(m[1]) : error(412, 'revision_conflict', `If-Match '${raw}' does not name a revision of the library`);
  }
  const conflict = (): MockResponse =>
    error(412, 'revision_conflict', `the library is at revision ${revision}, not the one If-Match names: it was changed elsewhere`, { revision });

  /** Saves new models; the blobs the old entries named and the new ones do not are dropped (as the store sweeps them). */
  function save(next: LibraryModel[]): void {
    const before = named();
    models = next;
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
    return { status: 200, headers: { 'content-type': 'model/gltf-binary', 'cache-control': 'private, max-age=31536000, immutable', etag: `"${sha1}"` }, body: bytes };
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
    if (a === 'materials' || a === 'name-rules') return error(501, 'not_implemented', `${a} is not implemented yet`);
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
