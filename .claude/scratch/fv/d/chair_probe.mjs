// Read-only probe of PROJECT/Chair.glb: bounds after node transforms, triangles, materials. Writes nothing.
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
const box = new THREE.Box3().setFromObject(root);
let tris = 0, meshes = 0; const mats = new Set();
root.traverse(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m.name + ' ' + m.color?.getHexString() + ' map:' + !!m.map)); } });
const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
console.log(JSON.stringify({ meshes, tris, size_mm: [s.x, s.y, s.z].map(v => Math.round(v * 1000)), centre_m: [c.x, c.y, c.z].map(v => +v.toFixed(3)), minY: +box.min.y.toFixed(4), mats: [...mats], uv: (() => { let u = 0; root.traverse(o => { if (o.isMesh && o.geometry.attributes.uv) u++; }); return u; })() }));
