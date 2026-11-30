import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChord } from '../src/core/chord-parser.js';
import { spellMidiNote, spellPitchClass } from '../src/core/note-spelling.js';
import { generateVoicings } from '../src/core/mandolin-voicings.js';

test('spells ordinary chord tones relative to the root', () => {
  const chord = parseChord('Bb');
  assert.deepEqual([58, 62, 65].map((note) => spellMidiNote(note, chord)), ['Bb3', 'D4', 'F4']);
  const sharpChord = parseChord('F#');
  assert.deepEqual([54, 58, 61].map((note) => spellMidiNote(note, sharpChord)), ['F#3', 'A#3', 'C#4']);
});

test('preserves theoretical enharmonic roots with double accidentals', () => {
  const bSharp = parseChord('B#');
  assert.equal(bSharp.root.letter, 'B');
  assert.equal(bSharp.root.alteration, 1);
  assert.deepEqual([60, 64, 67].map((note) => spellMidiNote(note, bSharp)), ['B#3', 'D##4', 'F##4']);

  const cFlat = parseChord('Cb');
  assert.equal(cFlat.root.letter, 'C');
  assert.equal(cFlat.root.alteration, -1);
  assert.deepEqual([59, 63, 66].map((note) => spellMidiNote(note, cFlat)), ['Cb4', 'Eb4', 'Gb4']);
});

test('spells altered and extended tensions', () => {
  assert.equal(spellMidiNote(61, parseChord('C7b9')), 'Db4');
  assert.equal(spellMidiNote(63, parseChord('C7#9')), 'D#4');
  assert.equal(spellMidiNote(68, parseChord('C7b13')), 'Ab4');
  assert.equal(spellMidiNote(66, parseChord('Cmaj7#11')), 'F#4');
  assert.equal(spellMidiNote(69, parseChord('C13')), 'A4');
});

test('spells omitted tones and generated voicing notes consistently', () => {
  const chord = parseChord('B#');
  assert.equal(spellPitchClass(7, chord), 'F##');
  const result = generateVoicings(chord, { includeRoot: true, limit: 1 });
  assert.ok(result.voicings[0].notes.some((note) => note.name.startsWith('B#')));
});
