import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderStandalone } from '../tools/build.mjs';

test('built HTML is self-contained and matches the current source', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const copy = await readFile(new URL('../dist/chopline.html', import.meta.url), 'utf8');
  const fresh = await renderStandalone();
  assert.equal(html, copy);
  assert.equal(html, fresh, 'built HTML must match the current source');
  assert.ok(html.length > 20_000);
  assert.doesNotMatch(html, /\/\* APP_(?:STYLES|SCRIPT) \*\//);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /<link[^>]+rel=["']stylesheet/i);
  assert.ok(html.includes('Chopline'), 'app title must be embedded');
  assert.ok(html.includes('dataset.ready'), 'bootstrap marker must be embedded');
});

test('structured chord builder and 16-step sequencer replace free chord input', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="chord-root"'));
  assert.ok(html.includes('id="chord-base"'));
  assert.ok(html.includes('id="chord-tension"'));
  assert.ok(html.includes('id="sequence-rows"'));
  assert.ok(html.includes('id="sequence-bars"'));
  assert.ok(html.includes('id="note-duration"'));
  assert.ok(html.includes('id="arpeggio-direction"'));
  assert.ok(html.includes('data-step-arpeggio'));
  assert.ok(html.includes('id="single-preview-button"'));
  assert.ok(html.includes('data-page="single"'));
  assert.ok(html.includes('data-page="sequence"'));
  assert.ok(html.includes('id="omit-fifth"'));
  assert.ok(html.includes('id="bass-tone"'));
  assert.ok(html.includes('id="reset-voicing-button"'));
  assert.ok(html.includes('fret-hit-area'));
  assert.ok(html.includes('id="export-musicxml-button"'));
  assert.ok(html.includes('id="export-tab-button"'));
  assert.ok(html.includes('id="control-dialog"'));
  assert.ok(html.includes('id="mobile-preview-button"'));
  assert.ok(html.includes('id="advanced-settings"'));
  assert.ok(html.includes('id="save-dialog"'));
  assert.ok(html.includes('class="mobile-actionbar"'));
  assert.ok(!html.includes('id="chord-name"'));
});
