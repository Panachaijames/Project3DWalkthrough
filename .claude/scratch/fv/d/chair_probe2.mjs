// Read-only: Chair.glb's footprint, turned about the vertical by 0..179 degrees: the smallest bounding rectangle.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const THREE_DIR = path.resolve(process.argv[2]);
const imp = rel => import(pathToFileURL(path.join(THREE_DIR, rel)).href);
const THREE = await imp('build/three.module.js');
const { GLTFLoader } = await imp('examples/jsm/loaders/GLTFLoader.js');
const buf = readFileSync(process.argv[3]);
const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
const root = gltf.scene; root.updateMatrixWorld(true);
const pts = []; const v = new THREE.Vector3();
root.traverse(o => { if (o.isMesh) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 1) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); pts.push([v.x, v.z, v.y]); } } });
let best = null;
for (let a = 0; a < 180; a += 0.5) {
  const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { const X = c * x - s * z, Z = s * x + c * z; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z; }
  const area = (x1 - x0) * (z1 - z0);
  if (!best || area < best.area) best = { a, area, w: Math.round((x1 - x0) * 1000), d: Math.round((z1 - z0) * 1000) };
}
let y1 = -Infinity; for (const p of pts) if (p[2] > y1) y1 = p[2];
console.log(JSON.stringify({ sampled: pts.length, best, height_mm: Math.round(y1 * 1000) }));
