// Step FV1: types for the meshoptimizer simplifier that three 0.186.1 bundles (three/examples/jsm/libs/
// meshopt_simplifier.module.js, the WASM build three's own SimplifyModifier uses). @types/three has none for it. Only what
// the model import (src/models/import-geometry.ts) calls; the signatures follow the module's own asserts.
declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  type SimplifyFlag = 'LockBorder' | 'Sparse' | 'ErrorAbsolute' | 'Prune' | 'Regularize' | 'Permissive' | 'RegularizeLight';
  export const MeshoptSimplifier: {
    readonly ready: Promise<void>;
    readonly supported: boolean;
    /** Rewrites `indices` in place to the used vertices in first-use order; [old vertex -> new (0xffffffff: unused), count]. */
    compactMesh(indices: Uint32Array): [Uint32Array, number];
    /** [the kept triangles' indices, the relative error reached]. */
    simplify(indices: Uint32Array, positions: Float32Array, stride: number, targetIndexCount: number, targetError: number,
      flags?: SimplifyFlag[]): [Uint32Array, number];
    simplifyWithAttributes(indices: Uint32Array, positions: Float32Array, stride: number, attributes: Float32Array,
      attributeStride: number, weights: number[], lock: Uint8Array | null, targetIndexCount: number, targetError: number,
      flags?: SimplifyFlag[]): [Uint32Array, number];
    simplifySloppy(indices: Uint32Array, positions: Float32Array, stride: number, lock: Uint8Array | null,
      targetIndexCount: number, targetError: number): [Uint32Array, number];
  };
}
