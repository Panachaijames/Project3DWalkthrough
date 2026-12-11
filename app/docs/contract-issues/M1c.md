# M1c: the GLB writer (11 Dec 2026)

Work order M1c of step FV (docs/fv/FV-DESIGN.md FV-2.3 step 8, FV-2.7 "Checks on create"), coded by Sonnet, not committed
(the main session reviews and commits). Nothing deployed, no contract, `index.ts` or `package.json` touched.

## Built

`packages/viewer/src/models/glb-writer.ts` (new): `writeGlb(parts, generator): Uint8Array` and the types `GlbImage`,
`GlbMaterial`, `GlbPart`. Pure bytes, no three.js import.

- glTF 2.0 binary: header `glTF`, version 2, total length; one JSON chunk padded with spaces; one BIN chunk padded with zeros.
- `asset { version: '2.0', generator }`, `scene: 0`, `scenes [{ nodes: [0..n-1] }]`; one node per part `{ name, mesh }` with
  no transform key; one mesh per part with one triangle primitive (POSITION, NORMAL, TEXCOORD_0 only with uvs, indices,
  material, mode 4).
- POSITION has `min` and `max` computed from the float32 values. Indices are UNSIGNED_SHORT for a part of at most 65,535
  vertices (never the restart value 65,535), else UNSIGNED_INT.
- One buffer; tightly packed buffer views (no byteStride) each starting at a multiple of 4; `target` 34962 for vertex
  data, 34963 for indices, none for images.
- Materials and images deduplicated by object identity, in first-use order; one sampler (9729 / 9987 / 10497 / 10497) only
  when there is an image; `textures: [{ sampler: 0, source: i }]`. `doubleSided` only when true, `alphaMode` only when
  not OPAQUE, `alphaCutoff` only with MASK.
- Deterministic: fixed key order, no clock, no randomness.
- Refuses with a plain-sentence `Error`: no parts; a part with no triangles; indices not a multiple of 3 or pointing past
  the last vertex; positions / normals / uvs of the wrong length; a number that is not finite (positions, normals, uvs,
  material numbers); a material with a map on a part without uvs. Two more, beyond the order: a material colour that is
  not four numbers, and an image whose bytes do not start with the magic bytes of its `mime` (the API's `image_problems`
  would refuse that file anyway).

## Tests

`packages/viewer/test/unit/models/glb-writer.test.ts`: 29 tests (14 `it` blocks and the refusals as one `it.each` of 15
cases), all passing. Each file is read back by a small reader in the test (header, chunks, JSON, accessors) and by three's
`GLTFLoader.parseAsync` (a `loadTexture` plugin returns an empty `Texture`, so no image is decoded in Node).

Covered: header, chunk types and the length equal to the byte length; two parts with two materials round-tripped
(positions, normals, indices, triangles, materials) by our reader and by GLTFLoader (including the bounds the loader takes
from `min` / `max`); 70,000 vertices gives 32-bit indices, a small part 16-bit, and the edge at 65,535 / 65,536 vertices;
materials and images written once when shared (and twice when only equal, not identical); PNG and JPEG embedded as buffer
views with mime type and exact bytes, no uri; TEXCOORD_0 only with uvs; every node `{ name, mesh }` only and no transform
or other key in the JSON; 4-byte alignment of every buffer view and both chunks (odd index counts and odd image sizes),
padding bytes space / zero; determinism; POSITION `min` / `max` equal to the float32 extremes; `doubleSided` / `alphaMode` /
`alphaCutoff` only when set; typed-array views with a byte offset written correctly and left unchanged; every refusal.

Run: `npx vitest run --project viewer packages/viewer/test/unit/models/glb-writer.test.ts` -> 1 file, 29 tests passed.

## Cross-check against the API's own reader (one-off, not a test)

A three-box, 36-triangle chair-like file (`.claude/scratch/fv/m1c/chair.glb`, made by `make.mjs` with the real writer)
through `walkthrough_api.library.glb` from `app/`, `size_mm=(600, 783, 609)`, `limit=5000`, `claimed=36`:

    unsafe_problems(g)  -> []
    copy_problems(...)  -> ([], CopyFacts(triangles=36, extent_mm=(600.0, 783.0, 609.0)))

Both problem lists are empty; the triangle count and the extents match exactly.

## Typecheck

`npm run typecheck`: `tsc -p packages/viewer` and my two files are clean. The chain stops at an error that is not M1c's:
`packages/viewer/test/unit/models/layer.test.ts(188,12): error TS2532: Object is possibly 'undefined'` (the main session's
FV1 test, written in parallel). The remaining projects (apps/web, tests/e2e) were not reached by the `&&` chain in that run.
