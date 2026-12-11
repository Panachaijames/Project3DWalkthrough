// Step FV1 (docs/fv/FV-DESIGN.md FV-2.3; FVA-4, FVA-5): the model import (src/models/import*.ts) in Node, no browser:
// FV0b's synthetic files (made at test time by tools/fv/make-test-glb.mjs and make-test-fbx.mjs), refusals with the API's
// sentences, squaring up, quarter turns, the origin and base rules, plain colour, merging, slimming within the number, the
// check's factor steps, the entry body, the family proposal, the kind budgets against the API's table; and, as acceptance
// (skipped when absent, failing under WT_INTEGRATION=1), PROJECT/Chair.glb and the 3D team's eight files in PROJECT/banquet.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  blobsToSend, frameModel, ImportRefused, IMPORT_MAX_BYTES, KIND_BUDGETS, libraryEntry, makeCopies, proposeFamilies,
  previewGlb, readModelFile, type ImageCodec, type ImportSource, type MadeCopies,
} from '../../../src/models/import';
import { boundsOf, checkShape, compareShapes, footprintAngle, moveParts, shareOut, sidesOf } from '../../../src/models/import-geometry';
import type { SourcePart } from '../../../src/models/import-read';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../../../../..');
const PROJECT = path.resolve(APP, '..');
const INTEGRATION = process.env.WT_INTEGRATION === '1';
const dir = path.join(process.env.WT_TMP || os.tmpdir(), `wt-fv1-import-${process.pid}`);
const POINTS = 4000;                                        // the check's points per direction in tests (20,000 in use)

beforeAll(async () => {
  mkdirSync(dir, { recursive: true });
  const glb = await import(path.join(APP, 'tools/fv/make-test-glb.mjs')) as { makeAll(d: string): unknown };
  const fbx = await import(path.join(APP, 'tools/fv/make-test-fbx.mjs')) as { makeAll(d: string): unknown };
  glb.makeAll(dir);
  fbx.makeAll(dir);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const bytesOf = (name: string): Uint8Array => new Uint8Array(readFileSync(path.join(dir, name)));
const facts = (name: string): Record<string, any> => {
  const all = JSON.parse(readFileSync(path.join(dir, 'glb-facts.json'), 'utf8')) as { files: Record<string, any>[] };
  return all.files.find(f => f.file === name)!;
};
const sha1 = (b: Uint8Array): string => createHash('sha1').update(b).digest('hex');

/** A codec that records what it was asked and gives the image back as it is. */
function fakeCodec(): ImageCodec & { calls: number[] } {
  const calls: number[] = [];
  return { calls, async reencode(img, max) { calls.push(max); return { ...img, width: Math.min(img.width, max), height: Math.min(img.height, max) }; } };
}

/** A GLB read back by three (textures answered empty): its triangles and its meshes' world bounds. */
async function readBack(bytes: Uint8Array): Promise<{ triangles: number; sizeMm: number[]; nodesPlain: boolean; materials: number }> {
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'no-images', loadTexture: () => Promise.resolve(new Texture()) }) as never);
  const gltf = await loader.parseAsync(bytes.slice().buffer, '');
  let triangles = 0;
  const mats = new Set<unknown>();
  gltf.scene.traverse(o => {
    const m = o as unknown as { isMesh?: boolean; geometry: { index: { count: number } | null }; material: unknown };
    if (!m.isMesh) return;
    triangles += m.geometry.index!.count / 3;
    mats.add(m.material);
  });
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true))));
  const nodesPlain = (json.nodes as Record<string, unknown>[]).every(n => !('matrix' in n || 'translation' in n || 'rotation' in n || 'scale' in n));
  const { Box3 } = await import('three');
  const box = new Box3().setFromObject(gltf.scene, true);
  return { triangles, sizeMm: [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z].map(v => v * 1000), nodesPlain, materials: mats.size };
}

/** A box part (min..max, metres), 12 triangles, outward winding, one material. */
function boxPart(min: [number, number, number], max: [number, number, number], material = 0, name = 'box'): SourcePart {
  const [x0, y0, z0] = min, [x1, y1, z1] = max;
  const faces: [number[][], number[]][] = [
    [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]],
    [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]],
    [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]],
    [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]],
    [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]],
    [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]],
  ];
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const [quad, n] of faces) {
    const b = pos.length / 3;
    for (const v of quad) { pos.push(...v); nor.push(...n); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { name, positions: Float32Array.from(pos), normals: Float32Array.from(nor), uvs: null, indices: Uint32Array.from(idx), material };
}

/** A UV sphere of `seg` x `rings` (2 seg (rings - 1) triangles), radius r, standing on y = 0 at (cx, cz). */
function spherePart(r: number, seg: number, rings: number, cx = 0, cz = 0): SourcePart {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const th = (j / rings) * Math.PI;
    for (let i = 0; i <= seg; i++) {
      const ph = (i / seg) * 2 * Math.PI;
      const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      pos.push(cx + r * n[0]!, r + r * n[1]!, cz + r * n[2]!);
      nor.push(...n);
    }
  }
  const at = (i: number, j: number): number => j * (seg + 1) + i;
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < seg; i++) {
      if (j > 0) idx.push(at(i, j), at(i + 1, j), at(i, j + 1));
      if (j < rings - 1) idx.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
    }
  }
  return { name: 'sphere', positions: Float32Array.from(pos), normals: Float32Array.from(nor), uvs: null, indices: Uint32Array.from(idx), material: 0 };
}

const grey = { name: 'grey', color: [0.5, 0.5, 0.5, 1] as [number, number, number, number], metallic: 0, roughness: 0.6, image: null, doubleSided: false, alpha: 'OPAQUE' as const, alphaCutoff: 0.5 };
const black = { ...grey, name: 'fallback Material', color: [0, 0, 0, 1] as [number, number, number, number], metallic: 1, roughness: 1 };

/** An ImportSource made of parts by hand (no file). */
function source(parts: SourcePart[], materials = [grey]): ImportSource {
  const triangles = parts.reduce((a, p) => a + p.indices.length / 3, 0);
  return { original: { name: 'hand.glb', format: 'glb', bytes: new Uint8Array(4), sha1: '0'.repeat(40), triangles }, parts, materials, images: [], unitScale: null, notes: [] };
}

/** Share of triangles whose winding agrees with their vertex normals (a mirrored part turned round right: all of them). */
function windingAgreement(parts: readonly SourcePart[]): number {
  let ok = 0, all = 0;
  for (const p of parts) {
    const a = p.positions, n = p.normals;
    for (let t = 0; t < p.indices.length; t += 3) {
      const i = 3 * p.indices[t]!, j = 3 * p.indices[t + 1]!, k = 3 * p.indices[t + 2]!;
      const ux = a[j]! - a[i]!, uy = a[j + 1]! - a[i + 1]!, uz = a[j + 2]! - a[i + 2]!;
      const vx = a[k]! - a[i]!, vy = a[k + 1]! - a[i + 1]!, vz = a[k + 2]! - a[i + 2]!;
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const dot = cx * (n[i]! + n[j]! + n[k]!) + cy * (n[i + 1]! + n[j + 1]! + n[k + 1]!) + cz * (n[i + 2]! + n[j + 2]! + n[k + 2]!);
      if (Math.hypot(cx, cy, cz) < 1e-12) continue;
      all++;
      if (dot > 0) ok++;
    }
  }
  return ok / all;
}

describe('reading a GLB (FV-2.3 step 1)', () => {
  it('chair-12k.glb: every triangle and instance counted, the root and the mirrored node baked, the texture kept as bytes', async () => {
    const bytes = bytesOf('chair-12k.glb');
    const src = await readModelFile('chair-12k.glb', bytes);
    expect(src.original).toMatchObject({ name: 'chair-12k.glb', format: 'glb', triangles: 12000, sha1: sha1(bytes) });
    expect(src.original.sha1).toBe(facts('chair-12k.glb').sha1);
    expect(src.materials.map(m => m.name).sort()).toEqual([...facts('chair-12k.glb').materials].sort());
    expect(src.images).toHaveLength(1);
    expect(src.images[0]).toMatchObject({ mime: 'image/png', width: 256, height: 256 });
    expect(src.materials.find(m => m.name === 'Seat fabric')!.image).toBe(0);
    expect(windingAgreement(src.parts)).toBeGreaterThan(0.999);           // the mirrored armrest's triangles turned round
    const b = boundsOf(src.parts);
    const f = facts('chair-12k.glb');
    for (let c = 0; c < 3; c++) {
      expect(b.min[c]).toBeCloseTo(f.boundsM.min[c], 4);
      expect(b.max[c]).toBeCloseTo(f.boundsM.max[c], 4);
    }
  });

  it('refuses with the reasons the API gives (FVA-5)', async () => {
    await expect(readModelFile('refused-external-uri.glb', bytesOf('refused-external-uri.glb'))).rejects.toThrow(/image 0 names a uri: nothing outside the file may be read/);
    await expect(readModelFile('refused-external-buffer.glb', bytesOf('refused-external-buffer.glb'))).rejects.toThrow(/buffer 1 names a uri/);
    await expect(readModelFile('refused-draco.glb', bytesOf('refused-draco.glb'))).rejects.toThrow(/requires the extension KHR_draco_mesh_compression/);
    await expect(readModelFile('refused-not-a-glb.glb', bytesOf('refused-not-a-glb.glb'))).rejects.toThrow(/does not start with 'glTF'/);
    await expect(readModelFile('chair.obj', new TextEncoder().encode('v 0 0 0'))).rejects.toThrow(/only a \.glb or an \.fbx/);
    await expect(readModelFile('big.glb', new Uint8Array(IMPORT_MAX_BYTES + 1))).rejects.toThrow(/at most 64 MiB/);
    const err = await readModelFile('refused-draco.glb', bytesOf('refused-draco.glb')).catch(e => e);
    expect(err).toBeInstanceOf(ImportRefused);
  });
});

describe('reading an FBX (FV-2.3 step 1)', () => {
  it('cube-2mat.fbx: two materials, its unit (centimetres) proposes 0.01, a 400 mm cube at the insertion point', async () => {
    const src = await readModelFile('cube-2mat.fbx', bytesOf('cube-2mat.fbx'));
    expect(src.original).toMatchObject({ format: 'fbx', triangles: 12 });
    expect(src.materials.map(m => m.name).sort()).toEqual(['Blue paint', 'Red paint']);
    expect(src.unitScale).toBe(1);
    const framed = frameModel(src);
    expect(framed.proposedScale).toBe(0.01);
    expect(framed.scale).toBe(0.01);
    expect(framed.size).toEqual([400, 400, 400]);
    expect(framed.origin).toBe('insertion');
    expect(framed.notes).toContain('drawn in centimetres: scaled by 0.01');
    const made = await makeCopies(framed, { kind: 'cabinet', plain: false, codec: fakeCodec(), points: POINTS });
    expect(made.piece.kept).toBe(true);
    const back = await readBack(made.piece.bytes);
    expect(back.triangles).toBe(12);
    expect(back.materials).toBe(2);
    back.sizeMm.forEach(v => expect(v).toBeCloseTo(400, 1));
  });

  it('refuses a file that is no FBX with the API\'s sentence', async () => {
    await expect(readModelFile('notes.fbx', new TextEncoder().encode('just text'))).rejects.toThrow(/neither starts with 'Kaydara FBX Binary' nor holds an FBXHeaderExtension/);
  });
});

describe('the frame (FV-2.3 step 2)', () => {
  it('chair-12k.glb: centred (exported in place), base on 0, its size, no squaring (drawn square)', async () => {
    const src = await readModelFile('chair-12k.glb', bytesOf('chair-12k.glb'));
    const framed = frameModel(src);
    const f = facts('chair-12k.glb');
    expect(framed.scale).toBe(1);
    expect(framed.squareTurn).toBe(0);
    expect(framed.origin).toBe('centre');
    expect(framed.size[0]).toBeCloseTo(f.sizeMm.x, 0);
    expect(framed.size[1]).toBeCloseTo(f.sizeMm.y, 0);
    expect(framed.size[2]).toBeCloseTo(f.sizeMm.z, 0);
    const b = boundsOf(framed.parts);
    expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(0, 6);
    expect((b.min[2] + b.max[2]) / 2).toBeCloseTo(0, 6);
    expect(b.min[1]).toBeCloseTo(0, 6);
    expect(framed.notes.some(n => n.startsWith('exported in place, 4.7 m from'))).toBe(true);
    expect(framed.plainProposed).toBe(false);
  });

  it('squares a turned footprint up, keeps a round one as it is, and turns by hand in quarters', () => {
    const turned = moveParts([boxPart([-0.3, 0, -0.2], [0.3, 0.75, 0.2])], 1, 30, [5, 0.2, 5]);
    expect(footprintAngle(turned)).toBeCloseTo(30, 4);
    const framed = frameModel(source(turned));
    expect(framed.squareTurn).toBeCloseTo(-30, 4);
    expect(framed.size).toEqual([600, 750, 400]);
    expect(framed.origin).toBe('centre');
    expect(framed.notes).toContain('squared up: turned 30° clockwise (seen from above)');
    expect(framed.notes).toContain('its base was 200 mm above the floor: put on it');
    const quarter = frameModel(source(turned), { quarterTurns: 1 });
    expect(quarter.size).toEqual([400, 750, 600]);
    expect(quarter.notes).toContain('turned 90° anticlockwise by hand');
    const round = frameModel(source([spherePart(0.4, 32, 12)]));
    expect(round.squareTurn).toBe(0);
  });

  it('keeps the insertion point when (0, 0) is within the footprint grown by 0.5 m, a base under 1 cm as it is', () => {
    const near = frameModel(source([boxPart([0.2, 0.005, 0.1], [0.8, 0.5, 0.5])]));
    expect(near.origin).toBe('insertion');
    expect(boundsOf(near.parts).min[1]).toBeCloseTo(0.005, 6);
    const far = frameModel(source([boxPart([0.6, 0, 0.1], [1.2, 0.5, 0.5])]));
    expect(far.origin).toBe('centre');
  });

  it('proposes a scale for a model drawn in millimetres, and takes the one staff choose', () => {
    const mm = frameModel(source([boxPart([-300, 0, -250], [300, 800, 250])]));
    expect(mm.proposedScale).toBe(0.001);
    expect(mm.size).toEqual([600, 800, 500]);
    expect(mm.scales).toEqual([1, 0.001, 0.01, 0.0254, 0.3048]);
    const chosen = frameModel(source([boxPart([-300, 0, -250], [300, 800, 250])]), { scale: 0.0254 });
    expect(chosen.size[0]).toBeCloseTo(15240, 1);
    const odd = frameModel(source([boxPart([0, 0, 0], [0.01, 0.001, 0.01])]));
    expect(odd.notes.some(n => n.includes('does not look like furniture at any scale'))).toBe(true);
  });

  it('proposes one plain colour when every material renders dark (black, or fully metallic), with no texture', () => {
    expect(frameModel(source([boxPart([0, 0, 0], [0.5, 0.5, 0.5])], [black])).plainProposed).toBe(true);
    expect(frameModel(source([boxPart([0, 0, 0], [0.5, 0.5, 0.5])], [{ ...grey, metallic: 1 }])).plainProposed).toBe(true);
    expect(frameModel(source([boxPart([0, 0, 0], [0.5, 0.5, 0.5])], [grey])).plainProposed).toBe(false);
  });
});

describe('the copies (FV-2.3 steps 3 - 8)', () => {
  it('chair-12k.glb as a seat: two copies within their numbers, passed, the texture kept, written plain (FVA-5)', async () => {
    const src = await readModelFile('chair-12k.glb', bytesOf('chair-12k.glb'));
    const framed = frameModel(src);
    const codec = fakeCodec();
    const steps: string[] = [];
    const made = await makeCopies(framed, { kind: 'seat', plain: false, codec, points: POINTS, onStep: s => steps.push(s) });
    expect(made.piece.triangles).toBeLessThanOrEqual(made.piece.budget);
    expect(made.close.triangles).toBeLessThanOrEqual(made.close.budget);
    expect(made.piece.budget).toBe(5000 * made.piece.check.factor);
    expect(made.close.budget).toBe(10000 * made.close.check.factor);
    expect(made.piece.check.passed && made.close.check.passed).toBe(true);
    expect(codec.calls).toEqual([]);                                    // 256 px: within 1,024, kept as it is
    const textured = made.piece.parts.find(p => p.material.map)!;
    expect(textured.material.map!.bytes).toEqual(src.images[0]!.bytes);
    expect(textured.uvs).not.toBeNull();
    for (const copy of [made.piece, made.close]) {
      const back = await readBack(copy.bytes);
      expect(back.triangles).toBe(copy.triangles);
      expect(back.nodesPlain).toBe(true);
      expect(back.materials).toBeLessThanOrEqual(3);                   // one part per look
      back.sizeMm.forEach((v, c) => expect(Math.abs(v - framed.size[c]!)).toBeLessThanOrEqual(framed.size[c]! * 0.02 + 0.5));
      expect(copy.sha1).toBe(sha1(copy.bytes));
    }
    expect(steps[0]).toBe('Merging the parts that share a material');
    expect(steps.some(s => s.startsWith('Slimming the every-piece copy to 5,000 triangles'))).toBe(true);
    // the original for the panel's preview: every triangle, framed, with the copies' look
    const original = await readBack(previewGlb(made.originalParts));
    expect(original.triangles).toBe(framed.triangles);
    expect(original.nodesPlain).toBe(true);
    original.sizeMm.forEach((v, c) => expect(Math.abs(v - framed.size[c]!)).toBeLessThanOrEqual(0.5));
  }, 60_000);

  it('tiny.glb: under every number, both copies kept as they are and sent once', async () => {
    const src = await readModelFile('tiny.glb', bytesOf('tiny.glb'));
    const framed = frameModel(src);
    expect(framed.origin).toBe('insertion');
    expect(framed.size).toEqual([300, 300, 300]);
    const made = await makeCopies(framed, { kind: 'tv', plain: false, codec: fakeCodec(), points: POINTS });
    expect(made.piece).toMatchObject({ kept: true, triangles: 12, budget: 500 });
    expect(made.close).toMatchObject({ kept: true, triangles: 12, budget: 1000 });
    expect(made.piece.sha1).toBe(made.close.sha1);
    expect(blobsToSend(src, made).map(b => b.what)).toEqual(['the original file', 'the every-piece copy']);
  });

  it('plain colour: one part in the kind\'s colour, double-sided, with its note', async () => {
    const parts = [boxPart([-0.3, 0, -0.3], [0.3, 0.4, 0.3], 0, 'seat'), boxPart([-0.3, 0.4, 0.2], [0.3, 0.9, 0.3], 1, 'back')];
    const framed = frameModel(source(parts, [black, { ...black, name: 'fallback Material 2' }]));
    expect(framed.plainProposed).toBe(true);
    const made = await makeCopies(framed, { kind: 'seat', plain: true, codec: fakeCodec(), points: POINTS });
    expect(made.piece.parts).toHaveLength(1);
    const m = made.piece.parts[0]!.material;
    expect(m).toMatchObject({ metallic: 0, roughness: 0.8, doubleSided: true });
    expect(m.color[0]).toBeCloseTo(0.7454, 3);                          // #e07b00 (the seat colour) in linear terms
    expect(made.notes).toContain("materials came through black: shown in the kind's colour");
  });

  it('merges parts of the same look, keeps different looks apart', async () => {
    const red = { ...grey, name: 'red', color: [0.8, 0.05, 0.05, 1] as [number, number, number, number] };
    const parts = [boxPart([0, 0, 0], [0.2, 0.2, 0.2], 0), boxPart([0.3, 0, 0], [0.5, 0.2, 0.2], 1), boxPart([0.6, 0, 0], [0.8, 0.2, 0.2], 2)];
    const framed = frameModel(source(parts, [grey, { ...grey, name: 'grey again' }, red]));
    const made = await makeCopies(framed, { kind: 'other', plain: false, codec: fakeCodec(), points: POINTS });
    expect(made.piece.parts).toHaveLength(2);
    expect(made.piece.parts.map(p => p.indices.length / 3).sort()).toEqual([12, 24]);
  });

  it('a big texture is re-encoded to 1,024 px (512 for a phone) with a note', async () => {
    const src = await readModelFile('chair-12k.glb', bytesOf('chair-12k.glb'));
    src.images[0] = { ...src.images[0]!, width: 4096, height: 2048 };
    const framed = frameModel(src);
    const codec = fakeCodec();
    const made = await makeCopies(framed, { kind: 'seat', plain: false, codec, points: POINTS });
    expect(codec.calls).toEqual([1024]);
    expect(made.notes).toContain('texture "weave 256" scaled from 4096 × 2048 to 1024 × 1024 px');
    const phone = fakeCodec();
    await makeCopies(framed, { kind: 'phone', plain: false, codec: phone, points: POINTS });
    expect(phone.calls).toEqual([512]);
  }, 60_000);

  it('steps the number up (1.5, 2, 3 times) until the check passes, and says so', async () => {
    const framed = frameModel(source([spherePart(0.9, 96, 64)]));
    expect(framed.triangles).toBe(2 * 96 * 63);
    const made = await makeCopies(framed, { kind: 'tv', plain: false, codec: fakeCodec(), points: POINTS });
    expect(made.piece.check.factor).toBeGreaterThan(1);
    expect(made.piece.triangles).toBeLessThanOrEqual(Math.floor(500 * made.piece.check.factor));
    expect(made.notes.some(n => /the every-piece copy needed (1\.5|2|3) times its number|still fails the check for the every-piece copy/.test(n))).toBe(true);
  }, 60_000);

  it('the check: a copy against itself has no gap; a stretched copy shows its size and area', () => {
    const a = checkShape([boxPart([0, 0, 0], [1, 1, 1])]);
    expect(compareShapes(a, a, 2000)).toEqual({ gapMm: 0, sizePct: 0, areaPct: 0 });
    const b = checkShape(moveParts([boxPart([0, 0, 0], [1, 1, 1])], 1.05, 0));
    const n = compareShapes(a, b, 2000);
    expect(n.sizePct).toBeCloseTo(5, 1);
    expect(n.areaPct).toBeCloseTo(10.25, 1);
    expect(n.gapMm).toBeGreaterThan(10);
  });

  it('shares the number out by part size, keeping small parts whole', () => {
    expect(shareOut([10, 1000, 3000], 2000)).toEqual([10, 497, 1492]);
    expect(shareOut([100, 200], 1000)).toEqual([100, 200]);
  });
});

describe('the entry (FV-2.3 step 9, FV-2.7)', () => {
  it('createLibraryModel\'s body: the original, the copies, the check, the notes; families once by their form', async () => {
    const src = await readModelFile('chair-12k.glb', bytesOf('chair-12k.glb'));
    const framed = frameModel(src);
    const made: MadeCopies = await makeCopies(framed, { kind: 'seat', plain: false, codec: fakeCodec(), points: POINTS });
    const body = libraryEntry(src, framed, made, { name: '  Visitor chair\u0007 ', kind: 'seat', families: ['MOLLIE_CHAIR A685', 'mollie_chair  a685', ' ', 'Other one'] });
    expect(body).toMatchObject({
      name: 'Visitor chair', kind: 'seat', families: ['MOLLIE_CHAIR A685', 'Other one'], origin: 'centre', size: framed.size,
      original: { sha1: src.original.sha1, bytes: src.original.bytes.length, format: 'glb', name: 'chair-12k.glb', triangles: 12000 },
      copies: { piece: { sha1: made.piece.sha1, bytes: made.piece.bytes.length, triangles: made.piece.triangles, budget: made.piece.budget } },
      check: { close: { gapMm: made.close.check.gapMm, factor: made.close.check.factor } },
    });
    expect(body.notes).toEqual([...framed.notes, ...made.notes]);
    expect(Object.keys(body.check.piece).sort()).toEqual(['areaPct', 'factor', 'gapMm', 'sizePct']);
  }, 60_000);

  it('proposes families from the file name and the kind most of their boxes have', () => {
    const known = [
      { family: 'Visitor Chair01', kind: 'seat', count: 12 },
      { family: 'VISITOR_CHAIR01 - Revit', kind: 'seat', count: 3 },
      { family: 'Visitor Chair 02', kind: 'sofa', count: 40 },
      { family: 'Desk', kind: 'table', count: 9 },
    ];
    expect(proposeFamilies('visitor chair01.glb', known)).toEqual({ families: ['Visitor Chair01'], kind: 'seat' });
    expect(proposeFamilies('VISITOR_CHAIR01.fbx', known)).toEqual({ families: ['VISITOR_CHAIR01 - Revit'], kind: 'seat' });
    expect(proposeFamilies('abc.glb', known)).toEqual({ families: [], kind: null });
  });

  it('the kind budgets are the API\'s (services/api/walkthrough_api/library/rules.py)', () => {
    const text = readFileSync(path.join(APP, 'services/api/walkthrough_api/library/rules.py'), 'utf8');
    const block = /KIND_BUDGETS: dict\[str, int\] = \{([\s\S]*?)\}/.exec(text)![1]!;
    const api = Object.fromEntries([...block.matchAll(/'([a-z-]+)': (\d+)/g)].map(m => [m[1]!, Number(m[2])]));
    expect(api).toEqual({ ...KIND_BUDGETS });
  });
});

// ------------------------------------------------------------------------------------------------ acceptance: real files
const CHAIR = path.join(PROJECT, 'Chair.glb');
const TEAM = ['banquet', 'monitor', 'side table', 'sofa', 'stool', 'visitor chair01', 'visitor chair02', 'working table']
  .map(n => path.join(PROJECT, 'banquet', `${n}.glb`));

describe('acceptance: the real files (FVA-4)', () => {
  it.skipIf(!existsSync(CHAIR) && !INTEGRATION)('Chair.glb: squared up by 60°, centred, base at 0, 609 × 604 × 783 mm, plain colour proposed, copies within the rule', async () => {
    expect(existsSync(CHAIR)).toBe(true);
    const t0 = performance.now();
    const src = await readModelFile('Chair.glb', new Uint8Array(readFileSync(CHAIR)));
    expect(src.original.triangles).toBe(41921);
    const framed = frameModel(src);
    expect(framed.squareTurn).toBeCloseTo(-60, 0);
    expect(framed.origin).toBe('centre');
    expect(boundsOf(framed.parts).min[1]).toBeCloseTo(0, 2);
    const [w, h, d] = framed.size;
    expect(Math.abs(w - 609)).toBeLessThanOrEqual(3);
    expect(Math.abs(d - 604)).toBeLessThanOrEqual(3);
    expect(Math.abs(h - 783)).toBeLessThanOrEqual(3);
    expect(framed.plainProposed).toBe(true);
    const made = await makeCopies(framed, { kind: 'seat', plain: true, codec: fakeCodec() });
    for (const [copy, base] of [[made.piece, 5000], [made.close, 10000]] as const) {
      expect(copy.triangles).toBeLessThanOrEqual(Math.floor(base * copy.check.factor));
      expect(copy.check.sizePct).toBeLessThanOrEqual(2);
    }
    console.log(`Chair.glb: ${((performance.now() - t0) / 1000).toFixed(1)} s; size ${framed.size.join(' x ')} mm; piece ${made.piece.triangles} tri x${made.piece.check.factor} gap ${made.piece.check.gapMm} mm sides ${made.piece.check.sizePct} % area ${made.piece.check.areaPct} %; close ${made.close.triangles} tri x${made.close.check.factor} gap ${made.close.check.gapMm} mm; notes: ${[...framed.notes, ...made.notes].join(' | ')}`);
  }, 120_000);

  it.skipIf(!TEAM.every(existsSync) && !INTEGRATION)('the 3D team\'s eight files each import within their numbers', async () => {
    const kinds: Record<string, string> = { banquet: 'sofa', monitor: 'computer', 'side table': 'coffee-table', sofa: 'sofa', stool: 'seat', 'visitor chair01': 'seat', 'visitor chair02': 'seat', 'working table': 'table' };
    for (const file of TEAM) {
      expect(existsSync(file)).toBe(true);
      const name = path.basename(file, '.glb');
      const t0 = performance.now();
      const src = await readModelFile(path.basename(file), new Uint8Array(readFileSync(file)));
      const framed = frameModel(src);
      const made = await makeCopies(framed, { kind: kinds[name]!, plain: framed.plainProposed, codec: fakeCodec() });
      const base = KIND_BUDGETS[kinds[name]!]!;
      expect(made.piece.triangles).toBeLessThanOrEqual(Math.floor(base * made.piece.check.factor));
      expect(made.close.triangles).toBeLessThanOrEqual(Math.floor(2 * base * made.close.check.factor));
      for (const copy of [made.piece, made.close]) {
        const back = sidesOf(boundsOf(copy.parts.map(p => ({ ...p, uvs: p.uvs ?? null, material: 0 }))));
        back.forEach((v, c) => expect(Math.abs(v * 1000 - framed.size[c]!)).toBeLessThanOrEqual(framed.size[c]! * 0.02 + 0.5));
      }
      console.log(`${name}: ${((performance.now() - t0) / 1000).toFixed(1)} s; ${src.original.triangles} tri; size ${framed.size.join(' x ')}; turn ${framed.squareTurn}; ${framed.origin}; piece ${made.piece.triangles} x${made.piece.check.factor} gap ${made.piece.check.gapMm}; close ${made.close.triangles} x${made.close.check.factor} gap ${made.close.check.gapMm}; notes: ${[...framed.notes, ...made.notes].join(' | ')}`);
    }
  }, 600_000);
});
