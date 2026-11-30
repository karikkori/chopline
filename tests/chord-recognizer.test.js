import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeChord } from '../src/core/chord-recognizer.js';
import { createCustomVoicing } from '../src/core/mandolin-voicings.js';
import { parseChord } from '../src/core/chord-parser.js';
import { MandolinChordError } from '../src/core/errors.js';

test('recognizes rooted chords from directly edited frets', () => {
  assert.equal(recognizeChord([55, 62, 71, 79]).symbol, 'G');
  assert.equal(recognizeChord([55, 62, 71, 78]).symbol, 'Gmaj7');
  assert.equal(recognizeChord([60, 64, 67, 71]).symbol, 'Cmaj7');
});

test('allows rootless matches but rejects single-pitch shapes', () => {
  const rootless = recognizeChord([64, 67, 71]);
  assert.ok(rootless);
  for (const interval of rootless.quality.intervals) {
    const pitchClass = (rootless.root.pitchClass + interval) % 12;
    if ([64, 67, 71].some((note) => note % 12 === pitchClass)) continue;
  }
  assert.equal(recognizeChord([60, 72, 72, 84]), null);
});

test('creates a custom voicing with string, fret, pitch, and interval data', () => {
  const voicing = createCustomVoicing([0, 0, 2, 3], parseChord('G'));
  assert.equal(voicing.id, 'custom-0-0-2-3');
  assert.deepEqual([...voicing.midiNotes], [55, 62, 71, 79]);
  assert.deepEqual(voicing.notes.map((note) => note.name), ['G3', 'D4', 'B4', 'G5']);
  assert.equal(voicing.rootIncluded, true);
  assert.equal(voicing.position.label, '開放ポジション');
});

test('validates directly edited frets', () => {
  assert.throws(() => createCustomVoicing([0, 0, 2]), MandolinChordError);
  assert.throws(() => createCustomVoicing([0, 0, 2, 25]), MandolinChordError);
  assert.throws(() => createCustomVoicing([0, 0, 2, 1.5]), MandolinChordError);
});
