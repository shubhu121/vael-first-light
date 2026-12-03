import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Bundles the game and the title art into one self-contained file: dist/vael.html.
 * No server is needed to play it: open the file in Chrome or Edge.
 */
const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, 'dist');
await mkdir(out, { recursive: true });

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  write: false,
  legalComments: 'none',
  logLevel: 'warning'
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(path.join(root, 'src/style.css'), 'utf8');
const art = await readFile(path.join(root, 'assets/vael-title.jpg'));
const dataUri = 'data:image/jpeg;base64,' + art.toString('base64');

let html = await readFile(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<!--BUILD:CSS-->[\s\S]*?<!--\/BUILD:CSS-->/, () => '<style>\n' + css + '\n</style>');
html = html.replace('src="assets/vael-title.jpg"', () => 'src="' + dataUri + '"');
html = html.replace(/<!--BUILD:SCRIPT-->[\s\S]*?<!--\/BUILD:SCRIPT-->/, () => '<script>\n' + js + '\n</script>');

const file = path.join(out, 'vael.html');
await writeFile(file, html);
console.log('Built ' + file + ' (' + (html.length / 1048576).toFixed(1) + ' MB)');
