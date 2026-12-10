// Scratch vitest config for the delta check (BER): the staff app's page over the mock API and the fake viewer, as the
// web project's own config sets it up (happy-dom, React, the @ alias, the fake viewer); the cache stays in scratch.
import react from '@vitejs/plugin-react';

const APP = 'C:/Users/DWP2/Desktop/Project walkthrough/app';
const WEB = `${APP}/apps/web`;

export default {
  cacheDir: 'C:/Users/DWP2/AppData/Local/Temp/wt-ber/delta/vite-vitest-web',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${WEB}/src/` },
      { find: /^@webtest\//, replacement: `${WEB}/test/` },
    ],
  },
  test: {
    root: WEB,
    dir: 'C:/Users/DWP2/AppData/Local/Temp/wt-ber/delta/vtweb',
    include: ['C:/Users/DWP2/AppData/Local/Temp/wt-ber/delta/vtweb/*.test.tsx'],
    environment: 'happy-dom',
  },
};
