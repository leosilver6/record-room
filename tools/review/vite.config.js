// A test-only build of the app (dist-review): the same source with expose.js added to main.js, so the checks can reach
// the records, the arm and the camera. The deployed build never contains it.
import {defineConfig} from 'vite';
import {readFileSync} from 'node:fs';
const extra = readFileSync(new URL('./expose.js', import.meta.url), 'utf8');
export default defineConfig({
  base: './', root: new URL('../../', import.meta.url).pathname, build: {outDir: 'dist-review', emptyOutDir: true, chunkSizeWarningLimit: 1200},
  plugins: [{name: 'expose', transform: (code, id) => id.split('?')[0].endsWith('/src/main.js') ? {code: code + '\n' + extra, map: null} : null}],
});
