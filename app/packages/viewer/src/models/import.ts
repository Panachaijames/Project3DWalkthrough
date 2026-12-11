// Step FV1 (docs/fv/FV-DESIGN.md FV-2.3; FVA-4, FVA-5): the model import, in the staff browser. Main session, 11 Dec 2026.
// The staff app's Library page reaches it through the package's './import' entry (so three's loaders, the simplifier and the
// bounds tree stay out of every other page and out of the offline file):
//
//   const src = await readModelFile(file.name, bytes);          // 1. read (GLB, FBX), every transform baked
//   let framed = frameModel(src);                               // 2. frame: scale, square up, origin, base (re-run with
//                                                               //    { scale, quarterTurns } when staff change them)
//   const made = await makeCopies(framed, { kind, plain });     // 3-8. plain colour, merge, slim, check, textures, write
//   const body = libraryEntry(src, framed, made, { name, kind, families });
//   // 9. PUT each of blobsToSend(src, made) to /api/library/blobs/{sha1}, then POST body to /api/library/models
//
// Every refusal is an ImportRefused with plain sentences; every remark that stays with the model is a note (plain sentence,
// no full stop: they are joined and shown as a list). Texts from the file (names) are untrusted: DOM text only.
import { BUILTIN_KINDS } from '../furniture/builtin';
import { familyForm } from './resolve';
import { type GlbImage, type GlbMaterial, type GlbPart, writeGlb } from './glb-writer';
import {
  boundsOf, checkShape, compareShapes, disposeShape, footprintAngle, mergeParts, moveParts, nodeAngle, sidesOf, slimParts,
  triangleCount,
  type CheckNumbers, type CheckShape,
} from './import-geometry';
import { ImportRefused, readModel, type ModelFormat, type SourceImage, type SourceMaterial, type SourcePart } from './import-read';

export { ImportRefused };
export type { ModelFormat, SourceImage, SourceMaterial, SourcePart };
export { createModelPreview, type ModelPreview, type ModelPreviewOptions, type PreviewInfo, type PreviewRenderer } from './preview';

/** The most a model file may weigh (FV-2.1 item 1; the API's blob limit). */
export const IMPORT_MAX_BYTES = 64 * 1024 * 1024;

/**
 * The every-piece copy's triangle number per built-in kind (FV-2.2; services/api/walkthrough_api/library/rules.py
 * KIND_BUDGETS, which a test of this module reads and compares). The close-up copy has CLOSE_MULTIPLE times it.
 */
export const KIND_BUDGETS: Readonly<Record<string, number>> = Object.freeze({
  seat: 5000, sofa: 5000, bed: 5000, table: 2000, 'coffee-table': 2000, 'bar-table': 2000, counter: 2000,
  computer: 2500, printer: 2500, phone: 2500, appliance: 2500, cabinet: 2000, 'tall-cabinet': 2000,
  plant: 5000, sanitary: 2500, atm: 5000, tv: 500, lamp: 2500, partition: 2000, curtain: 2000,
  'seat-back': 2000, other: 2500,
});
export const CLOSE_MULTIPLE = 2;
/** What a copy may need to pass its check: 1, 1.5, 2 or 3 times its number (FV-2.3 step 6). */
export const FACTORS: readonly number[] = [1, 1.5, 2, 3];
/** The check's limits (FV-2.3 step 6): the gap's 99.5th percentile in mm per copy, sides and area in per cent. */
export const GAP_MM = { piece: 3, close: 1.5 } as const;
export const SIZE_PCT = 2;
export const AREA_PCT = 2;
/** The scale list (FV-2.3 step 2): metres per file unit. */
export const SCALES: readonly number[] = [1, 0.001, 0.01, 0.0254, 0.3048];
/** A side within these (metres) looks like furniture: the largest 0.1 - 6 m, the smallest at least 0.5 mm. */
const LARGEST = [0.1, 6] as const;
const SMALLEST = 0.0005;
/** Squared up only when the footprint is more than this off the axes (degrees, modulo 90). */
const SQUARE_MIN_DEG = 1;
/** The origin is the insertion point when (0, 0) lies within the footprint grown by this (metres). */
const ORIGIN_SLACK_M = 0.5;
/** The base is put on y = 0 when it is more than this off (metres). */
const BASE_SLACK_M = 0.01;
/** Textures: the long side at most this many pixels (phones, computers and printers: the small number). */
export const TEXTURE_PX = 1024;
export const TEXTURE_PX_SMALL = 512;
const SMALL_TEXTURE_KINDS = new Set(['phone', 'computer', 'printer']);
const GENERATOR = 'walkthrough model import (packages/viewer/src/models/import.ts)';

// ------------------------------------------------------------------------------------------------ 1. read
export interface ImportOriginal { name: string; format: ModelFormat; bytes: Uint8Array; sha1: string; triangles: number }
export interface ImportSource {
  original: ImportOriginal;
  parts: SourcePart[];
  materials: SourceMaterial[];
  images: SourceImage[];
  unitScale: number | null;
  notes: string[];
}

const view = (data: ArrayBuffer | Uint8Array): Uint8Array => (data instanceof Uint8Array ? data : new Uint8Array(data));

/** 40 hex: the SHA-1 of the bytes (the library's blob names). */
export async function sha1Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** A file name as the library keeps it: control characters out, ends trimmed, at most 200 characters. */
export function cleanFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const text = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
  return text || 'model';
}

/** FV-2.3 step 1: the file read (at most 64 MiB), its parts in its own frame. */
export async function readModelFile(name: string, data: ArrayBuffer | Uint8Array): Promise<ImportSource> {
  const bytes = view(data);
  if (bytes.length > IMPORT_MAX_BYTES) {
    throw new ImportRefused(`it is ${(bytes.length / 1048576).toFixed(1)} MiB: at most 64 MiB can be imported`);
  }
  const read = await readModel(name, bytes);
  const original: ImportOriginal = {
    name: cleanFileName(name), format: read.format, bytes, sha1: await sha1Hex(bytes), triangles: read.triangles,
  };
  return { original, parts: read.parts, materials: read.materials, images: read.images, unitScale: read.unitScale, notes: read.notes };
}

// ------------------------------------------------------------------------------------------------ 2. frame
export interface FrameChoice {
  /** Metres per file unit (one of `Framed.scales`, or any positive number); left out: the proposal. */
  scale?: number;
  /** Turns of 90 degrees counter-clockwise (seen from above) after squaring up: staff's "Turn 90°". */
  quarterTurns?: number;
}

export interface Framed {
  scale: number;
  /** The scale the import proposed, and the list staff choose from. */
  proposedScale: number;
  scales: number[];
  /** The turn that squared the footprint up (degrees, counter-clockwise; 0: none), and staff's quarter turns. */
  squareTurn: number;
  quarterTurns: number;
  origin: 'insertion' | 'centre';
  /** [w, h, d] mm (w along plan x, h up, d along plan y): the copies' x, y, z extents. */
  size: [number, number, number];
  parts: SourcePart[];
  materials: SourceMaterial[];
  images: SourceImage[];
  triangles: number;
  /** Every material renders dark (near black, or fully metallic) and has no texture: one plain colour is proposed. */
  plainProposed: boolean;
  notes: string[];
}

const UNIT_NAMES: Record<string, string> = { '0.001': 'millimetres', '0.01': 'centimetres', '0.0254': 'inches', '0.3048': 'feet' };
const fmt = (v: number, digits = 1): string => (Math.round(v * 10 ** digits) / 10 ** digits).toLocaleString('en-GB');

function sensible(sides: readonly number[], s: number): boolean {
  const largest = Math.max(...sides) * s, smallest = Math.min(...sides) * s;
  return largest >= LARGEST[0] && largest <= LARGEST[1] && smallest >= SMALLEST;
}

/** The scale list for this file (FBX: its own unit first) and the proposal: the first that looks like furniture. */
export function proposeScale(sides: readonly number[], unitScale: number | null): { scales: number[]; proposed: number; sensible: boolean } {
  const list = [...SCALES];
  const own = unitScale !== null ? Math.round(unitScale * 0.01 * 1e9) / 1e9 : null;
  if (own !== null && own > 0 && !list.includes(own)) list.push(own);
  const order = [1, ...(own !== null && own > 0 ? [own] : []), ...SCALES.slice(1)];
  const hit = order.find(s => sensible(sides, s));
  return { scales: list, proposed: hit ?? 1, sensible: hit !== undefined };
}

/** Renders dark in the viewer (no environment light): near black, or fully metallic. */
function dark(m: SourceMaterial): boolean {
  const toSrgb = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  return m.image === null && (Math.max(toSrgb(m.color[0]), toSrgb(m.color[1]), toSrgb(m.color[2])) <= 0.06 || m.metallic >= 0.9);
}

/** FV-2.3 step 2: the model in the library's frame. Pure: re-run it with staff's choices. */
export function frameModel(src: ImportSource, choice: FrameChoice = {}): Framed {
  const notes: string[] = [];
  const raw = sidesOf(boundsOf(src.parts));
  const prop = proposeScale(raw, src.unitScale);
  const scale = choice.scale !== undefined && Number.isFinite(choice.scale) && choice.scale > 0 ? choice.scale : prop.proposed;
  if (choice.scale === undefined && !prop.sensible) {
    notes.push(`its size (${raw.map(v => fmt(v, 3)).join(' × ')} in file units) does not look like furniture at any scale: check the Scale`);
  }
  if (scale !== 1) notes.push(`drawn in ${UNIT_NAMES[String(scale)] ?? 'its own units'}: scaled by ${scale}`);
  // the footprint's smallest rectangle; the parts' own turn instead when it agrees within 3 degrees (an irregular outline,
  // Chair.glb's, puts the rectangle 1.2 degrees off the turn its exporter gave it)
  const foot = footprintAngle(src.parts);
  const own = nodeAngle(src.parts);
  const apart = own === null ? Infinity : Math.min(Math.abs(own - foot), 90 - Math.abs(own - foot));
  const alpha = own !== null && foot !== 0 && apart <= 3 ? own : foot;
  const square = Math.min(alpha, 90 - alpha) > SQUARE_MIN_DEG ? -alpha : 0;
  if (square) notes.push(`squared up: turned ${fmt(-square)}° clockwise (seen from above)`);
  const quarter = (((Math.round(choice.quarterTurns ?? 0)) % 4) + 4) % 4;
  if (quarter) notes.push(`turned ${quarter * 90}° anticlockwise by hand`);
  let parts = moveParts(src.parts, scale, square + 90 * quarter);
  const b = boundsOf(parts);
  const insertion = b.min[0] - ORIGIN_SLACK_M <= 0 && b.max[0] + ORIGIN_SLACK_M >= 0
    && b.min[2] - ORIGIN_SLACK_M <= 0 && b.max[2] + ORIGIN_SLACK_M >= 0;
  const shift: [number, number, number] = [0, 0, 0];
  if (!insertion) {
    shift[0] = -(b.min[0] + b.max[0]) / 2;
    shift[2] = -(b.min[2] + b.max[2]) / 2;
    notes.push(`exported in place, ${fmt(Math.hypot(shift[0], shift[2]))} m from the file's origin: centred`);
  }
  if (Math.abs(b.min[1]) > BASE_SLACK_M) {
    shift[1] = -b.min[1];
    notes.push(`its base was ${fmt(Math.abs(b.min[1]) * 1000, 0)} mm ${b.min[1] > 0 ? 'above' : 'below'} the floor: put on it`);
  }
  if (shift.some(v => v !== 0)) parts = moveParts(parts, 1, 0, shift);
  const sides = sidesOf(boundsOf(parts));
  const used = new Set(parts.map(p => p.material));
  const plainProposed = [...used].every(i => { const m = src.materials[i]; return !m || dark(m); });
  return {
    scale, proposedScale: prop.proposed, scales: prop.scales, squareTurn: square, quarterTurns: quarter,
    origin: insertion ? 'insertion' : 'centre',
    size: [Math.round(sides[0] * 10000) / 10, Math.round(sides[1] * 10000) / 10, Math.round(sides[2] * 10000) / 10],
    parts, materials: src.materials, images: src.images, triangles: triangleCount(parts), plainProposed,
    notes: [...src.notes, ...notes],
  };
}

// ------------------------------------------------------------------------------------------------ 3-8. the copies
/** Re-encodes an image to at most `maxSide` px on its long side, as a JPEG (opaque) or a PNG (with alpha). */
export interface ImageCodec { reencode(image: SourceImage, maxSide: number): Promise<SourceImage> }

/** The browser's codec: createImageBitmap and a canvas (an OffscreenCanvas where there is one). */
export const browserCodec: ImageCodec = {
  async reencode(image, maxSide) {
    const bitmap = await createImageBitmap(new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.mime }));
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * k)), h = Math.max(1, Math.round(bitmap.height * k));
    const canvas: OffscreenCanvas | HTMLCanvasElement = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
    if (!ctx) throw new Error('no 2D canvas to re-encode a texture');
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const data = ctx.getImageData(0, 0, w, h).data;
    let alpha = false;
    for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) { alpha = true; break; }
    const type = alpha ? 'image/png' : 'image/jpeg';
    const blob = 'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type, quality: 0.85 })
      : await new Promise<Blob>((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('the texture could not be encoded'))), type, 0.85));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: type, width: w, height: h, name: image.name };
  },
};

export interface CopyChoice {
  /** A built-in kind key: its triangle number (KIND_BUDGETS). */
  kind: string;
  /** One material of the kind's colour for every part (FV-2.3 step 3). */
  plain: boolean;
  /** How textures are re-encoded (default: the browser's). */
  codec?: ImageCodec;
  /** Called before each step with a short sentence ("Slimming the close-up copy to 10,000 triangles"). */
  onStep?: (text: string) => void;
  signal?: AbortSignal;
  /** Points per direction of the check (default 20,000; tests use fewer). */
  points?: number;
}

export interface MadeCopy {
  bytes: Uint8Array;
  sha1: string;
  triangles: number;
  /** The number it was slimmed to: the kind's (twice it for the close-up) times its factor. */
  budget: number;
  check: CheckNumbers & { factor: number; passed: boolean };
  /** True when the model was at or under the number and kept as it is. */
  kept: boolean;
  parts: GlbPart[];
}
export interface MadeCopies {
  piece: MadeCopy;
  close: MadeCopy;
  notes: string[];
  /** The framed original's parts with the copies' look (not merged, not slimmed): `previewGlb` gives its bytes for a preview. */
  originalParts: GlbPart[];
}

/** A GLB of parts (an import's original for its preview; never sent: the library keeps the file as it came). */
export const previewGlb = (parts: readonly GlbPart[]): Uint8Array => writeGlb(parts, GENERATOR);

const hexToLinear = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  const lin = (c: number): number => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
};
const round4 = (v: number): number => Math.round(v * 1e4) / 1e4;

function aborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new DOMException('The import was stopped', 'AbortError');
}

/** Gives way to the page between heavy steps (so a progress line can paint). */
const breathe = (): Promise<void> => new Promise(r => setTimeout(r, 0));

/** FV-2.3 steps 3 - 8: the every-piece copy and the close-up copy, each slimmed, checked, written. */
export async function makeCopies(framed: Framed, choice: CopyChoice): Promise<MadeCopies> {
  const budget = KIND_BUDGETS[choice.kind];
  if (budget === undefined) throw new ImportRefused(`the kind ${JSON.stringify(choice.kind)} is not one of the ${Object.keys(KIND_BUDGETS).length} kinds`);
  const notes: string[] = [];
  const step = (text: string): void => { aborted(choice.signal); choice.onStep?.(text); };

  // 3. the look: one plain material, or the file's materials with their textures
  const glbOf = new Map<number, GlbMaterial>();
  const bare = new Map<GlbMaterial, GlbMaterial>();
  let plainMaterial: GlbMaterial | null = null;
  if (choice.plain) {
    const kind = BUILTIN_KINDS.find(k => k.key === choice.kind);
    const [r, g, b] = hexToLinear(kind?.colour ?? '#9a9a9a');
    plainMaterial = { name: `${kind?.label ?? choice.kind} colour`, color: [round4(r), round4(g), round4(b), 1], metallic: 0, roughness: 0.8, doubleSided: true };
    if (framed.plainProposed) notes.push("materials came through black: shown in the kind's colour");
    else notes.push("shown in the kind's colour (the file's materials were set aside)");
  } else {
    const codec = choice.codec ?? browserCodec;
    const maxSide = SMALL_TEXTURE_KINDS.has(choice.kind) ? TEXTURE_PX_SMALL : TEXTURE_PX;
    const imageOf = new Map<number, GlbImage | null>();
    for (const [i, m] of framed.materials.entries()) {
      let map: GlbImage | null = null;
      if (m.image !== null) {
        if (!imageOf.has(m.image)) {
          const src = framed.images[m.image]!;
          let img: SourceImage | null = src;
          const tooBig = Math.max(src.width, src.height) > maxSide;
          if (src.mime === 'image/webp' || tooBig || !src.width) {
            step(`Re-encoding the texture "${src.name}"`);
            try {
              img = await codec.reencode(src, maxSide);
              if (tooBig) notes.push(`texture "${src.name}" scaled from ${src.width} × ${src.height} to ${img.width} × ${img.height} px`);
            } catch {
              img = null;
              notes.push(`texture "${src.name}" could not be read: left out`);
            }
          }
          imageOf.set(m.image, img && img.mime !== 'image/webp' ? { bytes: img.bytes, mime: img.mime } : null);
        }
        map = imageOf.get(m.image) ?? null;
      }
      glbOf.set(i, {
        name: m.name, color: [round4(m.color[0]), round4(m.color[1]), round4(m.color[2]), round4(m.color[3])],
        metallic: round4(m.metallic), roughness: round4(m.roughness), map,
        doubleSided: m.doubleSided, alpha: m.alpha, alphaCutoff: m.alpha === 'MASK' ? round4(m.alphaCutoff) : undefined,
      });
    }
  }
  const materialOf = (p: SourcePart): GlbMaterial => {
    const m = plainMaterial ?? glbOf.get(p.material)!;
    if (!m.map || p.uvs) return m;
    let b = bare.get(m);                       // a part without uvs cannot take the texture: the same look without it
    if (!b) { b = { ...m, map: null }; bare.set(m, b); }
    return b;
  };

  // 4. merge parts that look the same
  const keyOf = (p: SourcePart): string => {
    if (plainMaterial) return 'plain';
    const m = glbOf.get(p.material)!;
    return JSON.stringify([m.color, m.metallic, m.roughness, framed.materials[p.material]?.image ?? null, m.doubleSided ?? false, m.alpha ?? 'OPAQUE', m.alphaCutoff ?? null]);
  };
  step('Merging the parts that share a material');
  const merged = mergeParts(framed.parts, keyOf);

  // 5 - 6. slim and check, stepping the number up until the check passes
  step('Measuring the original');
  await breathe();
  const original = checkShape(framed.parts);
  try {
    const piece = await bestCopy('piece', merged, budget, original, choice, step, notes);
    const close = await bestCopy('close', merged, budget * CLOSE_MULTIPLE, original, choice, step, notes);
    // 8. write
    step('Writing the copies');
    const write = async (got: Made): Promise<MadeCopy> => {
      const parts: GlbPart[] = got.parts.map((p, i) => {
        const material = materialOf(p);
        return { name: p.name || `part ${i + 1}`, positions: p.positions, normals: p.normals, uvs: material.map ? p.uvs : null, indices: p.indices, material };
      });
      const bytes = writeGlb(parts, GENERATOR);             // one text for both: a model kept as it is gives one blob
      return { bytes, sha1: await sha1Hex(bytes), triangles: triangleCount(got.parts), budget: got.budget, check: got.check, kept: got.kept, parts };
    };
    const originalParts: GlbPart[] = framed.parts.map((p, i) => {
      const material = materialOf(p);
      return { name: p.name || `part ${i + 1}`, positions: p.positions, normals: p.normals, uvs: material.map ? p.uvs : null, indices: p.indices, material };
    });
    return { piece: await write(piece), close: await write(close), notes, originalParts };
  } finally {
    disposeShape(original);
  }
}

interface Made { parts: SourcePart[]; budget: number; kept: boolean; check: CheckNumbers & { factor: number; passed: boolean } }

async function bestCopy(which: 'piece' | 'close', merged: SourcePart[], base: number, original: CheckShape, choice: CopyChoice,
  step: (text: string) => void, notes: string[]): Promise<Made> {
  const label = which === 'piece' ? 'every-piece' : 'close-up';
  const total = triangleCount(merged);
  let last: Made | null = null;
  for (const factor of FACTORS) {
    const budget = Math.floor(base * factor);
    if (total <= budget) {
      last = { parts: merged, budget, kept: true, check: { gapMm: 0, sizePct: 0, areaPct: 0, factor, passed: true } };
      break;
    }
    step(`Slimming the ${label} copy to ${budget.toLocaleString('en-GB')} triangles`);
    await breathe();
    const parts = await slimParts(merged, budget);
    if (triangleCount(parts) > budget) continue;              // it cannot go that low: the next number
    step(`Checking the ${label} copy against the original`);
    await breathe();
    const shape = checkShape(parts);
    const numbers = compareShapes(original, shape, choice.points);
    disposeShape(shape);
    const passed = numbers.gapMm <= GAP_MM[which] && numbers.sizePct <= SIZE_PCT && numbers.areaPct <= AREA_PCT;
    last = { parts, budget, kept: false, check: { ...numbers, factor, passed } };
    if (passed) break;
  }
  if (!last) throw new ImportRefused(`the ${label} copy cannot be brought down to ${Math.floor(base * 3).toLocaleString('en-GB')} triangles: the file is too fragmented (for the 3D team)`);
  const f = last.check.factor;
  if (!last.check.passed) {
    notes.push(`3 times its number still fails the check for the ${label} copy (gap ${last.check.gapMm} mm, sides ${last.check.sizePct} %, area ${last.check.areaPct} %): for the 3D team`);
    if (last.check.sizePct > SIZE_PCT) {
      throw new ImportRefused(`the ${label} copy's size moved by ${last.check.sizePct} % when slimmed (at most ${SIZE_PCT} % can be added): send the file to the 3D team`);
    }
  } else if (f > 1 && !last.kept) {
    notes.push(`the ${label} copy needed ${f} times its number (${last.budget.toLocaleString('en-GB')} triangles) to pass the check`);
  }
  return last;
}

// ------------------------------------------------------------------------------------------------ 9. the entry
export interface LibraryEntryBody {
  name: string;
  kind: string;
  families: string[];
  origin: 'insertion' | 'centre';
  size: [number, number, number];
  original: { sha1: string; bytes: number; format: ModelFormat; name: string; triangles: number };
  copies: { piece: { sha1: string; bytes: number; triangles: number; budget: number }; close: { sha1: string; bytes: number; triangles: number; budget: number } };
  check: { piece: { gapMm: number; sizePct: number; areaPct: number; factor: number }; close: { gapMm: number; sizePct: number; areaPct: number; factor: number } };
  notes: string[];
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** createLibraryModel's body (FV-2.7) from what the import made and what staff typed. */
export function libraryEntry(src: ImportSource, framed: Framed, made: MadeCopies,
  meta: { name: string; kind: string; families: readonly string[] }): LibraryEntryBody {
  const copy = (c: MadeCopy) => ({ sha1: c.sha1, bytes: c.bytes.length, triangles: c.triangles, budget: c.budget });
  const check = (c: MadeCopy) => ({ gapMm: c.check.gapMm, sizePct: c.check.sizePct, areaPct: c.check.areaPct, factor: c.check.factor });
  const notes = [...framed.notes, ...made.notes].map(n => n.replace(CONTROL, ' ').slice(0, 500)).slice(0, 50);
  const seen = new Set<string>();
  const families: string[] = [];
  for (const f of meta.families) {
    const text = f.replace(CONTROL, '').trim().slice(0, 200);
    const form = familyForm(text);
    if (text && form && !seen.has(form)) { seen.add(form); families.push(text); }
  }
  return {
    name: meta.name.replace(CONTROL, '').trim().slice(0, 60), kind: meta.kind, families, origin: framed.origin, size: framed.size,
    original: { sha1: src.original.sha1, bytes: src.original.bytes.length, format: src.original.format, name: src.original.name, triangles: src.original.triangles },
    copies: { piece: copy(made.piece), close: copy(made.close) },
    check: { piece: check(made.piece), close: check(made.close) },
    notes,
  };
}

/** The blobs to PUT before the entry (each once): the original, the every-piece copy, the close-up copy. */
export function blobsToSend(src: ImportSource, made: MadeCopies): { sha1: string; bytes: Uint8Array; what: string }[] {
  const out = [
    { sha1: src.original.sha1, bytes: src.original.bytes, what: 'the original file' },
    { sha1: made.piece.sha1, bytes: made.piece.bytes, what: 'the every-piece copy' },
    { sha1: made.close.sha1, bytes: made.close.bytes, what: 'the close-up copy' },
  ];
  return out.filter((b, i) => out.findIndex(o => o.sha1 === b.sha1) === i);
}

// ------------------------------------------------------------------------------------------------ the proposal of families
export interface KnownFamily { family: string; kind: string; count: number }

/**
 * Families proposed for a new model from its file name (FV-2.1 item 1): every known family (each project's latest version,
 * listLibrary's `knownFamilies`) whose one form holds the file name's form or is held by it (at least 4 characters), most
 * boxes first; and the kind most of their boxes have. Staff confirm or change both.
 */
export function proposeFamilies(fileName: string, known: readonly KnownFamily[]): { families: string[]; kind: string | null } {
  const stem = familyForm(fileName.replace(/\.[a-z0-9]+$/i, ''));
  if (stem.length < 4) return { families: [], kind: null };
  const hits = known.filter(k => { const f = familyForm(k.family); return f.length >= 4 && (f.includes(stem) || stem.includes(f)); })
    .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family));
  const byKind = new Map<string, number>();
  for (const h of hits) byKind.set(h.kind, (byKind.get(h.kind) ?? 0) + h.count);
  const kind = [...byKind.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  return { families: hits.map(h => h.family), kind: kind && kind in KIND_BUDGETS ? kind : null };
}
