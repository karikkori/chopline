export const PPQ = 480;

export const NOTE_NAMES_SHARP = Object.freeze([
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
]);

export const NOTE_NAMES_FLAT = Object.freeze([
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B',
]);

/** Standard mandolin: four doubled courses, low to high. */
export const TUNING = Object.freeze([
  Object.freeze({ index: 0, course: 4, name: 'G', midi: 55, pitchClass: 7 }),
  Object.freeze({ index: 1, course: 3, name: 'D', midi: 62, pitchClass: 2 }),
  Object.freeze({ index: 2, course: 2, name: 'A', midi: 69, pitchClass: 9 }),
  Object.freeze({ index: 3, course: 1, name: 'E', midi: 76, pitchClass: 4 }),
]);

export const DEFAULT_VOICING_OPTIONS = Object.freeze({
  includeRoot: true,
  omitFifth: false,
  bassTone: 'any',
  positionMode: 'all',
  maxFret: 12,
  maxStretch: 4,
  limit: 8,
});

export const DEFAULT_TIMING = Object.freeze({
  bpm: 120,
  durationBeats: 4,
  repeats: 1,
  gateRatio: 0.9,
  velocity: 96,
  ppq: PPQ,
  arpeggioDirection: 'none',
});

/**
 * @param {number} pitchClass
 * @param {boolean} [preferFlats]
 */
export function pitchClassName(pitchClass, preferFlats = false) {
  const normalized = ((pitchClass % 12) + 12) % 12;
  return (preferFlats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[normalized];
}

/**
 * @param {number} midiNote
 * @param {boolean} [preferFlats]
 */
export function midiNoteName(midiNote, preferFlats = false) {
  const octave = Math.floor(midiNote / 12) - 1;
  return `${pitchClassName(midiNote, preferFlats)}${octave}`;
}

/**
 * @param {number} interval
 * @param {string} qualityId
 */
export function intervalLabel(interval, qualityId) {
  const extendedLabels = { 13: 'b9', 14: '9', 15: '#9', 18: '#11', 20: 'b13', 21: '13' };
  if (extendedLabels[interval]) return extendedLabels[interval];
  if (interval === 5 && qualityId.includes('11')) return '11';
  const normalized = ((interval % 12) + 12) % 12;
  const labels = {
    0: 'R',
    2: '9',
    4: '3',
    5: '4',
    6: 'b5',
    7: '5',
    8: '#5',
    9: qualityId === '6' || qualityId === 'm6' ? '6' : '13',
    10: 'b7',
    11: '7',
  };
  return labels[normalized] ?? String(interval);
}
