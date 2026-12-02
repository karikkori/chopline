import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const browserOnlyPattern = /\b(document|window|navigator|AudioContext|Blob|localStorage|URL\.createObjectURL)\b/;

test('core and application layers do not depend on browser APIs', async () => {
  const files = [
    'src/core/constants.js',
    'src/core/errors.js',
    'src/core/arpeggio.js',
    'src/core/chord-parser.js',
    'src/core/mandolin-voicings.js',
    'src/core/midi-composition.js',
    'src/core/midi-file.js',
    'src/core/note-spelling.js',
    'src/core/chord-builder.js',
    'src/core/chord-recognizer.js',
    'src/core/sequence.js',
    'src/core/sheet-export.js',
    'src/application/chord-service.js',
  ];
  for (const file of files) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.equal(browserOnlyPattern.test(source), false, `${file} must remain browser-independent`);
  }
});

test('controller depends on ports rather than concrete browser adapters', async () => {
  const controller = await readFile(new URL('../src/ui/controller.js', import.meta.url), 'utf8');
  const view = await readFile(new URL('../src/ui/view.js', import.meta.url), 'utf8');
  const runtimeView = view.replace(/\/\*\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(controller, /adapters\/|AudioContext|Blob|document\./);
  assert.doesNotMatch(runtimeView, /from ['"]\.\.\/(?:application|core\/midi-file)/);
  assert.doesNotMatch(runtimeView, /AudioContext|Blob/);
});
