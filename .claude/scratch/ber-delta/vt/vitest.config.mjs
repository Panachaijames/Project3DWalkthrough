// Scratch vitest config for the delta check (BER). Runs the test files of this folder against the viewer's sources of
// the working tree, or (DELTA_VIEWER=<dir>) of a HEAD copy; nothing is written under PROJECT (the cache is here).
const APP = 'C:/Users/DWP2/Desktop/Project walkthrough/app';
const VIEWER = process.env.DELTA_VIEWER || `${APP}/packages/viewer`;

export default {
  cacheDir: 'C:/Users/DWP2/AppData/Local/Temp/wt-ber/delta/vite-vitest-scratch',
  resolve: {
    alias: [
      { find: /^three$/, replacement: `${APP}/node_modules/three/build/three.module.js` },
      { find: /^three\/addons\/(.*)$/, replacement: `${APP}/node_modules/three/examples/jsm/$1` },
      { find: /^three-mesh-bvh$/, replacement: `${APP}/node_modules/three-mesh-bvh/src/index.js` },
      { find: /^@viewer\//, replacement: `${VIEWER}/` },
    ],
  },
  server: { fs: { strict: false } },
  test: {
    root: VIEWER,
    dir: 'C:/Users/DWP2/AppData/Local/Temp/wt-ber/delta/vt',
    include: ['C:/Users/DWP2/AppData/Local/Temp/wt-ber/delta/vt/*.test.ts'],
    globals: true,
    environment: 'happy-dom',
  },
};
