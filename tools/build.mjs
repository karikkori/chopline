import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Renders the standalone HTML without writing files. Shared by build and tests. */
export async function renderStandalone() {
  const result = await build({
    entryPoints: [path.join(root, 'src/main.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
    outfile: 'mandolin-chord.js',
  });

  const template = await readFile(path.join(root, 'src/template.html'), 'utf8');
  const css = (await readFile(path.join(root, 'src/styles.css'), 'utf8')).replace(/<\/style/gi, '<\\/style');
  const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  return template
    .replace('/* APP_STYLES */', () => css)
    .replace('/* APP_SCRIPT */', () => script);
}

async function writeStandalone() {
  const html = await renderStandalone();
  await mkdir(path.join(root, 'dist'), { recursive: true });
  await Promise.all([
    writeFile(path.join(root, 'index.html'), html),
    writeFile(path.join(root, 'dist/mandolin-chord.html'), html),
  ]);

  console.log('Built standalone files:');
  console.log('  index.html');
  console.log('  dist/mandolin-chord.html');
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) await writeStandalone();
