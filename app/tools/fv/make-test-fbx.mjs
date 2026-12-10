#!/usr/bin/env node
// FV0b: the synthetic FBX of the model library's import tests (docs/fv/FV-DESIGN.md FV-9.1, FV-2.3).
//   node tools/fv/make-test-fbx.mjs --out <dir>      writes cube-2mat.fbx and fbx-facts.json into <dir> (made at test time,
//                                                    never committed: fixtures/fv/made/ is ignored by app/.gitignore)
//   node tools/fv/make-test-fbx.mjs --check          makes them twice into two temporary folders and compares them byte
//                                                    for byte (determinism)
// cube-2mat.fbx is an ASCII FBX 7.4 (FBXHeaderExtension / FBXVersion 7400): one mesh, a cube of 40 x 40 x 40 FILE UNITS
// standing on y = 0, six quads, two materials ("Red paint" on the four sides, "Blue paint" on top and bottom), normals per
// polygon vertex. GlobalSettings say Y up and UnitScaleFactor 1 (centimetres, as 3ds Max and Revit write them), so it is a
// 40 cm cube whose numbers read as 40 m: the import's unit rule (every side 0.02 - 6 m, else a scale from 0.001, 0.01,
// 0.0254, 0.3048) has to propose 0.01. No clock, no random numbers: the same bytes on every run.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from '../lib.mjs';
import { determinismCheck, sha1 } from './lib.mjs';

const H = 20;          // half a side, in file units (cm)
const V = [            // 8 corners: y from 0 to 2H
  [-H, 0, -H], [H, 0, -H], [H, 2 * H, -H], [-H, 2 * H, -H],
  [-H, 0, H], [H, 0, H], [H, 2 * H, H], [-H, 2 * H, H],
];
// six quads, counter-clockwise seen from outside: +Z, -Z, +X, -X, +Y (top), -Y (bottom)
const QUADS = [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]];
const NORMALS = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
const MATERIAL_OF_FACE = [0, 0, 0, 0, 1, 1];

const MATERIALS = [
  { id: 100003, name: 'Red paint', diffuse: [0.8, 0.1, 0.1] },
  { id: 100004, name: 'Blue paint', diffuse: [0.1, 0.2, 0.8] },
];

function fbxText() {
  const verts = V.flat();
  const polys = QUADS.flatMap(q => [q[0], q[1], q[2], -q[3] - 1]);
  const normals = NORMALS.flatMap(n => [n, n, n, n]).flat();
  const T = '\t';
  const lines = [];
  const push = (depth, s) => lines.push(T.repeat(depth) + s);
  lines.push('; FBX 7.4.0 project file', '; ------------------------------------------------------------------', '');
  push(0, 'FBXHeaderExtension:  {');
  push(1, 'FBXHeaderVersion: 1003');
  push(1, 'FBXVersion: 7400');
  push(1, 'Creator: "walkthrough tools/fv/make-test-fbx.mjs"');
  push(0, '}');
  push(0, 'GlobalSettings:  {');
  push(1, 'Version: 1000');
  push(1, 'Properties70:  {');
  for (const p of [['UpAxis', 'int', 'Integer', 1], ['UpAxisSign', 'int', 'Integer', 1], ['FrontAxis', 'int', 'Integer', 2],
    ['FrontAxisSign', 'int', 'Integer', 1], ['CoordAxis', 'int', 'Integer', 0], ['CoordAxisSign', 'int', 'Integer', 1],
    ['UnitScaleFactor', 'double', 'Number', 1]]) push(2, `P: "${p[0]}", "${p[1]}", "${p[2]}", "",${p[3]}`);
  push(1, '}');
  push(0, '}');
  push(0, 'Definitions:  {');
  push(1, 'Version: 100');
  push(1, 'Count: 4');
  for (const [t, n] of [['Model', 1], ['Geometry', 1], ['Material', 2]]) { push(1, `ObjectType: "${t}" {`); push(2, `Count: ${n}`); push(1, '}'); }
  push(0, '}');
  push(0, 'Objects:  {');
  push(1, 'Geometry: 100001, "Geometry::Cube", "Mesh" {');
  push(2, `Vertices: *${verts.length} {`); push(3, `a: ${verts.join(',')}`); push(2, '}');
  push(2, `PolygonVertexIndex: *${polys.length} {`); push(3, `a: ${polys.join(',')}`); push(2, '}');
  push(2, 'GeometryVersion: 124');
  push(2, 'LayerElementNormal: 0 {');
  push(3, 'Version: 101'); push(3, 'Name: ""'); push(3, 'MappingInformationType: "ByPolygonVertex"'); push(3, 'ReferenceInformationType: "Direct"');
  push(3, `Normals: *${normals.length} {`); push(4, `a: ${normals.join(',')}`); push(3, '}');
  push(2, '}');
  push(2, 'LayerElementMaterial: 0 {');
  push(3, 'Version: 101'); push(3, 'Name: ""'); push(3, 'MappingInformationType: "ByPolygon"'); push(3, 'ReferenceInformationType: "IndexToDirect"');
  push(3, `Materials: *${MATERIAL_OF_FACE.length} {`); push(4, `a: ${MATERIAL_OF_FACE.join(',')}`); push(3, '}');
  push(2, '}');
  push(2, 'Layer: 0 {');
  push(3, 'Version: 100');
  for (const type of ['LayerElementNormal', 'LayerElementMaterial']) { push(3, 'LayerElement:  {'); push(4, `Type: "${type}"`); push(4, 'TypedIndex: 0'); push(3, '}'); }
  push(2, '}');
  push(1, '}');
  push(1, 'Model: 100002, "Model::Cube", "Mesh" {');
  push(2, 'Version: 232');
  push(2, 'Properties70:  {');
  push(3, 'P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0');
  push(3, 'P: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0');
  push(3, 'P: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1');
  push(2, '}');
  push(2, 'Shading: Y');
  push(2, 'Culling: "CullingOff"');
  push(1, '}');
  for (const m of MATERIALS) {
    push(1, `Material: ${m.id}, "Material::${m.name}", "" {`);
    push(2, 'Version: 102');
    push(2, 'ShadingModel: "phong"');
    push(2, 'MultiLayer: 0');
    push(2, 'Properties70:  {');
    push(3, `P: "DiffuseColor", "Color", "", "A",${m.diffuse.join(',')}`);
    push(3, 'P: "Shininess", "Number", "", "A",30');
    push(2, '}');
    push(1, '}');
  }
  push(0, '}');
  push(0, 'Connections:  {');
  push(1, 'C: "OO",100002,0');
  push(1, 'C: "OO",100001,100002');
  for (const m of MATERIALS) push(1, `C: "OO",${m.id},100002`);      // the order of these lines is the materials' indices
  push(0, '}');
  return lines.join('\n') + '\n';
}

/** Writes cube-2mat.fbx and fbx-facts.json into `dir`; returns the facts. */
export function makeAll(dir) {
  mkdirSync(dir, { recursive: true });
  const bytes = Buffer.from(fbxText(), 'utf8');
  writeFileSync(path.join(dir, 'cube-2mat.fbx'), bytes);
  const facts = {
    format: 'fv-fbx-facts/1',
    files: [{
      file: 'cube-2mat.fbx', bytes: bytes.length, sha1: sha1(bytes),
      what: 'ASCII FBX 7.4, one mesh, a cube of 40 file units (centimetres: UnitScaleFactor 1) on y = 0, two materials',
      header: 'FBXHeaderExtension / FBXVersion 7400 (no "Kaydara FBX Binary" magic)',
      triangles: 12, polygons: 6, materials: MATERIALS.map(m => m.name), materialOfFace: MATERIAL_OF_FACE,
      sizeInFileUnits: [2 * H, 2 * H, 2 * H], unitScaleFactor: 1, upAxis: 'y',
      expectedScaleProposal: 0.01, expectedSizeMm: [400, 400, 400],
    }],
  };
  writeFileSync(path.join(dir, 'fbx-facts.json'), JSON.stringify(facts, null, 2) + '\n');
  return facts;
}

function main() {
  const args = parseArgs(process.argv.slice(2), { flags: ['out'], switches: ['check'] });
  if (args.check) process.exit(determinismCheck('fv-fbx', makeAll));
  if (!args.out) { console.error('make-test-fbx: give --out <dir>'); process.exit(2); }
  const out = path.resolve(args.out);
  const f = makeAll(out).files[0];
  console.log(`make-test-fbx: ${f.file}  ${f.bytes} B  sha1 ${f.sha1.slice(0, 12)}  ${f.triangles} triangles, ${f.materials.length} materials`);
  console.log(`make-test-fbx: wrote fbx-facts.json and ${f.file} into ${out}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
