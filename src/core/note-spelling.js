import { midiNoteName } from './constants.js';

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL_PITCH_CLASSES = [0, 2, 4, 5, 7, 9, 11];
const INTERVAL_STEPS = new Map([
  [0, 0],
  [2, 1],
  [4, 2],
  [5, 3],
  [6, 4],
  [7, 4],
  [8, 5],
  [9, 5],
  [10, 6],
  [11, 6],
  [13, 8],
  [14, 8],
  [15, 8],
  [18, 10],
  [20, 12],
  [21, 12],
]);

/**
 * Spells a chord tone relative to the requested root, including double
 * accidentals for theoretical roots such as B# and Cb.
 *
 * @param {number} midiNote
 * @param {ReturnType<import('./chord-parser.js').parseChord>} chord
 */
export function spellMidiNote(midiNote, chord) {
  const pitchClass = ((midiNote % 12) + 12) % 12;
  const interval = chord.quality.intervals.find(
    (candidate) => (chord.root.pitchClass + candidate) % 12 === pitchClass,
  );
  const steps = interval === undefined ? undefined : INTERVAL_STEPS.get(interval);
  if (steps === undefined || !LETTERS.includes(chord.root.letter)) {
    return midiNoteName(midiNote, chord.root.preferFlats);
  }

  const letter = LETTERS[(LETTERS.indexOf(chord.root.letter) + steps) % LETTERS.length];
  const naturalPitchClass = NATURAL_PITCH_CLASSES[LETTERS.indexOf(letter)];
  let naturalMidi = Math.floor(midiNote / 12) * 12 + naturalPitchClass;
  if (naturalMidi < midiNote - 6) naturalMidi += 12;
  if (naturalMidi > midiNote + 6) naturalMidi -= 12;

  const alteration = midiNote - naturalMidi;
  const accidental = alteration > 0 ? '#'.repeat(alteration) : 'b'.repeat(-alteration);
  const octave = Math.floor(naturalMidi / 12) - 1;
  return `${letter}${accidental}${octave}`;
}

/** @param {number} pitchClass @param {ReturnType<import('./chord-parser.js').parseChord>} chord */
export function spellPitchClass(pitchClass, chord) {
  return spellMidiNote(60 + (((pitchClass % 12) + 12) % 12), chord).replace(/-?\d+$/, '');
}
