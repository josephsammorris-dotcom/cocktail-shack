// Copies the browser libraries into public/vendor (they are committed, so a deploy needs no build step).
import { copyFileSync, mkdirSync } from 'node:fs';
import { buildSync } from 'esbuild';         // comes with wrangler
const T = 'node_modules/three/', J = T + 'examples/jsm/', V = 'public/vendor/';
for (const d of ['', 'addons/loaders', 'addons/utils', 'addons/libs']) mkdirSync(V + d, { recursive: true });
buildSync({ entryPoints: [T + 'build/three.module.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: V + 'three.module.min.js', legalComments: 'inline' });
for (const f of ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js', 'libs/meshopt_decoder.module.js']) copyFileSync(J + f, V + 'addons/' + f);
copyFileSync('node_modules/qrcode-generator/qrcode.js', V + 'qrcode.js');
console.log('vendor files copied');
