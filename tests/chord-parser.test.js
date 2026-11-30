import test from 'node:test';
import assert from 'node:assert/strict';
import { CHORD_QUALITIES, parseChord } from '../src/core/chord-parser.js';
import { MandolinChordError } from '../src/core/errors.js';

test('parses common ASCII chord symbols', () => {
  const cases = [
    ['G', 'G', 'maj', 7],
    ['Cm', 'Cm', 'm', 0],
    ['F#7', 'F#7', '7', 6],
    ['Bbmaj7', 'Bbmaj7', 'maj7', 10],
    ['Em7b5', 'Em7b5', 'm7b5', 4],
    ['D9', 'D9', '9', 2],
    ['A7sus4', 'A7sus4', '7sus4', 9],
    ['C7b9', 'C7b9', '7b9', 0],
    ['C7#9', 'C7#9', '7#9', 0],
    ['Caug7', 'Caug7', 'aug7', 0],
    ['Cmaj7#11', 'Cmaj7#11', 'maj7#11', 0],
    ['C13', 'C13', '13', 0],
    ['Cmaj7(9)', 'Cmaj7(9)', 'maj9', 0],
    ['Cmaj9', 'Cmaj7(9)', 'maj9', 0],
  ];
  for (const [input, symbol, quality, pitchClass] of cases) {
    const chord = parseChord(input);
    assert.equal(chord.symbol, symbol);
    assert.equal(chord.quality.id, quality);
    assert.equal(chord.root.pitchClass, pitchClass);
  }
});

test('normalizes Unicode accidentals and quality symbols', () => {
  assert.equal(parseChord('C♯m7').symbol, 'C#m7');
  assert.equal(parseChord('B♭maj7').symbol, 'Bbmaj7');
  assert.equal(parseChord('C△7').quality.id, 'maj7');
  assert.equal(parseChord('CΔ7').quality.id, 'maj7');
  assert.equal(parseChord('Eø7').quality.id, 'm7b5');
  assert.equal(parseChord('D°7').quality.id, 'dim7');
  assert.equal(parseChord('CM7').quality.id, 'maj7');
  assert.equal(parseChord('CM9').quality.id, 'maj9');
  assert.equal(parseChord('CM11').quality.id, 'maj11');
  assert.equal(parseChord('CM13').quality.id, 'maj13');
  assert.equal(parseChord('C7(♭9)').quality.id, '7b9');
});

test('parses slash chords as a lowest-note constraint', () => {
  const chord = parseChord('G/B');
  assert.equal(chord.symbol, 'G/B');
  assert.equal(chord.root.pitchClass, 7);
  assert.equal(chord.bass.pitchClass, 11);
  assert.equal(parseChord('F#/A#').bass.pitchClass, 10);
});

test('exposes all advertised qualities', () => {
  assert.ok(CHORD_QUALITIES.length >= 40);
  for (const quality of CHORD_QUALITIES) {
    const parsed = parseChord(`C${quality.suffix}`);
    assert.equal(parsed.quality.id, quality.id);
  }
});

test('rejects malformed and unsupported symbols with stable error codes', () => {
  const cases = [
    ['', 'EMPTY_CHORD'],
    ['H', 'INVALID_CHORD'],
    ['C13b9', 'UNKNOWN_QUALITY'],
    ['C/G/B', 'INVALID_SLASH_CHORD'],
    ['C/H', 'INVALID_PITCH'],
    ['C##', 'UNKNOWN_QUALITY'],
  ];
  for (const [input, code] of cases) {
    assert.throws(
      () => parseChord(input),
      (error) => error instanceof MandolinChordError && error.code === code,
      input,
    );
  }
});
