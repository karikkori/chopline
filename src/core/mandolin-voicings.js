import {
  DEFAULT_VOICING_OPTIONS,
  TUNING,
  intervalLabel,
  midiNoteName,
} from './constants.js';
import { spellMidiNote, spellPitchClass } from './note-spelling.js';
import { analyzeFingering } from './fingering.js';
import { MandolinChordError } from './errors.js';

/**
 * @typedef {object} VoicingOptions
 * @property {boolean} includeRoot
 * @property {boolean} omitFifth
 * @property {'any' | 'root' | 'third' | 'fifth'} bassTone
 * @property {'all' | 'open' | 'closed'} positionMode
 * @property {number} maxFret
 * @property {number} maxStretch
 * @property {number} limit
 */

/**
 * @typedef {object} VoicingNote
 * @property {number} stringIndex
 * @property {number} course
 * @property {string} stringName
 * @property {number} fret
 * @property {number} midi
 * @property {number} pitchClass
 * @property {string} name
 * @property {string} interval
 * @property {boolean} isRoot
 */

/**
 * @typedef {object} Voicing
 * @property {string} id
 * @property {number[]} frets
 * @property {VoicingNote[]} notes
 * @property {number[]} midiNotes
 * @property {boolean} hasOpenStrings
 * @property {boolean} rootIncluded
 * @property {boolean} rootIsBass
 * @property {number} span Reach from the hand position (kept as `span` for compatibility).
 * @property {number} handPosition Fret of the index finger.
 * @property {number[]} fingers Finger number per course (0 = open).
 * @property {boolean} feasible Whether a playable finger assignment exists.
 * @property {number} score
 * @property {{kind: 'open' | 'closed', start: number, end: number, label: string}} position
 * @property {string[]} omittedTones
 */

/**
 * @param {unknown} value
 * @param {string} name
 */
function assertInteger(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new MandolinChordError(
      'INVALID_VOICING_OPTION',
      `${name}は${min}～${max}の整数で指定してください。`,
      { name, value },
    );
  }
}

/**
 * @param {VoicingOptions} options
 */
function validateOptions(options) {
  if (typeof options.includeRoot !== 'boolean') {
    throw new MandolinChordError('INVALID_VOICING_OPTION', 'includeRoot は true / false で指定してください。');
  }
  if (typeof options.omitFifth !== 'boolean') {
    throw new MandolinChordError('INVALID_VOICING_OPTION', 'omitFifth は true / false で指定してください。');
  }
  if (!['any', 'root', 'third', 'fifth'].includes(options.bassTone)) {
    throw new MandolinChordError('INVALID_VOICING_OPTION', 'bassTone は any / root / third / fifth のいずれかを指定してください。');
  }
  if (!['all', 'open', 'closed'].includes(options.positionMode)) {
    throw new MandolinChordError('INVALID_VOICING_OPTION', 'positionMode は all / open / closed のいずれかを指定してください。');
  }
  assertInteger(options.maxFret, 'maxFret', 1, 24);
  assertInteger(options.maxStretch, 'maxStretch', 1, 6);
  assertInteger(options.limit, 'limit', 1, 32);
}

/**
 * @param {number[]} midiNotes
 * @param {number[]} frets
 * @param {ReturnType<import('./chord-parser.js').parseChord>} chord
 * @param {boolean} includeRoot
 * @param {boolean} omitFifth
 */
function createVoicing(midiNotes, frets, chord, includeRoot, omitFifth) {
  const notes = midiNotes.map((midi, stringIndex) => {
    const pitchClass = ((midi % 12) + 12) % 12;
    const interval = chord.quality.intervals.find(
      (candidate) => (chord.root.pitchClass + candidate) % 12 === pitchClass,
    ) ?? (pitchClass - chord.root.pitchClass + 12) % 12;
    return Object.freeze({
      stringIndex,
      course: TUNING[stringIndex].course,
      stringName: TUNING[stringIndex].name,
      fret: frets[stringIndex],
      midi,
      pitchClass,
      name: spellMidiNote(midi, chord),
      interval: intervalLabel(interval, chord.quality.id),
      isRoot: pitchClass === chord.root.pitchClass,
    });
  });

  const fingering = analyzeFingering(frets);
  const frettedFrets = frets.filter((fret) => fret > 0);
  const start = fingering.handPosition;
  const end = frettedFrets.length ? Math.max(...frettedFrets) : 0;
  const hasOpenStrings = frets.some((fret) => fret === 0);
  const span = fingering.reach;
  const position = hasOpenStrings
    ? { kind: 'open', start, end, label: '開放ポジション' }
    : { kind: 'closed', start, end, label: `${start}–${end}フレット` };

  const soundedPitchClasses = new Set(notes.map((note) => note.pitchClass));
  const optionalMissing = chord.quality.optionalIntervals
    .filter((tone) => tone !== 0 && (!omitFifth || tone !== 7))
    .map((tone) => (chord.root.pitchClass + tone) % 12)
    .filter((pitchClass) => !soundedPitchClasses.has(pitchClass));
  const duplicateCount = notes.length - soundedPitchClasses.size;
  const rootIsBass = notes[0].isRoot;

  // Lower is better. Reach is measured from the wrist (index finger), and the
  // fingering cost accounts for finger order, barres and offset deviations.
  const score = optionalMissing.length * 8
    + span
    + start * 0.55
    + duplicateCount * 1.2
    + (includeRoot && !rootIsBass ? 2.5 : 0)
    + fingering.cost
    + (hasOpenStrings ? 0 : 0.3);

  return Object.freeze({
    id: frets.join('-'),
    frets: Object.freeze([...frets]),
    notes: Object.freeze(notes),
    midiNotes: Object.freeze([...midiNotes]),
    hasOpenStrings,
    rootIncluded: notes.some((note) => note.isRoot),
    rootIsBass,
    span,
    handPosition: fingering.handPosition,
    fingers: Object.freeze([...fingering.fingers]),
    feasible: fingering.feasible,
    score: Math.round(score * 100) / 100,
    position: Object.freeze(position),
    omittedTones: Object.freeze(optionalMissing.map((pitchClass) => spellPitchClass(pitchClass, chord))),
  });
}

/**
 * Selects at least one strong candidate per position before adding alternates.
 * This keeps the list useful instead of filling it with near-identical low shapes.
 *
 * @param {Voicing[]} candidates
 * @param {number} limit
 */
function selectPositionDiversity(candidates, limit) {
  const sorted = [...candidates].sort((a, b) => a.score - b.score || a.position.start - b.position.start || a.id.localeCompare(b.id));
  const groups = new Map();

  for (const candidate of sorted) {
    const key = `${candidate.position.kind}:${candidate.position.start}:${candidate.position.end}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(candidate);
  }

  const orderedGroups = [...groups.values()].sort((a, b) => {
    const first = a[0];
    const second = b[0];
    return first.position.start - second.position.start
      || first.position.end - second.position.end
      || first.score - second.score;
  });

  const selected = [];
  const selectedIds = new Set();
  const add = (candidate) => {
    if (candidate && !selectedIds.has(candidate.id) && selected.length < limit) {
      selectedIds.add(candidate.id);
      selected.push(candidate);
    }
  };

  for (let depth = 0; depth < 2 && selected.length < limit; depth += 1) {
    for (const group of orderedGroups) add(group[depth]);
  }

  for (const candidate of sorted) add(candidate);
  return selected;
}

/**
 * Creates a voicing from directly edited frets. When a chord context is
 * available, note spelling and intervals follow it; otherwise the result is
 * explicitly treated as a custom, unrecognized shape.
 *
 * @param {readonly number[]} frets
 * @param {ReturnType<import('./chord-parser.js').parseChord> | null} [chord]
 * @returns {Voicing}
 */
export function createCustomVoicing(frets, chord = null) {
  if (!Array.isArray(frets) || frets.length !== TUNING.length
      || frets.some((fret) => !Number.isInteger(fret) || fret < 0 || fret > 24)) {
    throw new MandolinChordError('INVALID_CUSTOM_VOICING', 'フレットは4コース分の0～24の整数で指定してください。');
  }
  const midiNotes = frets.map((fret, index) => TUNING[index].midi + fret);
  const preferFlats = chord?.root.preferFlats ?? false;
  const notes = midiNotes.map((midi, stringIndex) => {
    const pitchClass = midi % 12;
    const interval = chord?.quality.intervals.find(
      (candidate) => (chord.root.pitchClass + candidate) % 12 === pitchClass,
    );
    return Object.freeze({
      stringIndex,
      course: TUNING[stringIndex].course,
      stringName: TUNING[stringIndex].name,
      fret: frets[stringIndex],
      midi,
      pitchClass,
      name: chord ? spellMidiNote(midi, chord) : midiNoteName(midi, preferFlats),
      interval: chord && interval !== undefined ? intervalLabel(interval, chord.quality.id) : '—',
      isRoot: chord ? pitchClass === chord.root.pitchClass : false,
    });
  });
  const fingering = analyzeFingering(frets);
  const frettedFrets = frets.filter((fret) => fret > 0);
  const start = fingering.handPosition;
  const end = frettedFrets.length ? Math.max(...frettedFrets) : 0;
  const hasOpenStrings = frets.some((fret) => fret === 0);
  const span = fingering.reach;
  const position = hasOpenStrings
    ? { kind: 'open', start, end, label: '開放ポジション' }
    : { kind: 'closed', start, end, label: `${start}–${end}フレット` };

  return Object.freeze({
    id: `custom-${frets.join('-')}`,
    frets: Object.freeze([...frets]),
    notes: Object.freeze(notes),
    midiNotes: Object.freeze(midiNotes),
    hasOpenStrings,
    rootIncluded: chord ? notes.some((note) => note.isRoot) : false,
    rootIsBass: chord ? notes[0].isRoot : false,
    span,
    handPosition: fingering.handPosition,
    fingers: Object.freeze([...fingering.fingers]),
    feasible: fingering.feasible,
    score: 0,
    position: Object.freeze(position),
    omittedTones: Object.freeze([]),
  });
}

/**
 * Generates practical four-course voicings for standard G3-D4-A4-E5 tuning.
 * This is a deterministic search, not a curated chord dictionary.
 *
 * @param {ReturnType<import('./chord-parser.js').parseChord>} chord
 * @param {Partial<VoicingOptions>} [rawOptions]
 * @returns {{options: Readonly<VoicingOptions>, voicings: readonly Voicing[]}}
 */
export function generateVoicings(chord, rawOptions = {}) {
  const options = { ...DEFAULT_VOICING_OPTIONS, ...rawOptions };
  validateOptions(options);

  const omittedFifth = options.omitFifth ? 7 : null;
  if (omittedFifth !== null && chord.quality.intervals.includes(7) && options.bassTone === 'fifth') {
    throw new MandolinChordError('FIFTH_OMISSION_BASS_CONFLICT', '5度を省略する場合、最低音を5度に指定できません。');
  }
  let requestedBassPitchClass = null;
  if (options.bassTone !== 'any') {
    if (options.bassTone === 'root' && !options.includeRoot) {
      throw new MandolinChordError('ROOTLESS_BASS_CONFLICT', 'ルートなしでは最低音をルートに指定できません。');
    }
    const intervals = chord.quality.intervals;
    const bassInterval = options.bassTone === 'root'
      ? 0
      : options.bassTone === 'third'
        ? (intervals.includes(4) ? 4 : intervals.includes(3) ? 3 : null)
        : (intervals.includes(8) && !intervals.includes(7) ? 8 : intervals.includes(6) && !intervals.includes(7) ? 6 : 7);
    if (bassInterval === null || !intervals.includes(bassInterval)) {
      throw new MandolinChordError('INVALID_BASS_TONE', 'このコードには指定した最低音のコードトーンがありません。', { bassTone: options.bassTone });
    }
    requestedBassPitchClass = (chord.root.pitchClass + bassInterval) % 12;
  }
  const availableIntervals = chord.quality.intervals.filter((interval) => interval !== omittedFifth);
  const allowedPitchClasses = new Set(
    availableIntervals.map((interval) => (chord.root.pitchClass + interval) % 12),
  );
  const requiredIntervals = options.includeRoot
    ? [...new Set([0, ...chord.quality.requiredIntervals.filter((interval) => interval !== omittedFifth)])]
    : chord.quality.requiredIntervals.filter((interval) => interval !== 0 && interval !== omittedFifth);
  const requiredPitchClasses = new Set(
    requiredIntervals.map((interval) => (chord.root.pitchClass + interval) % 12),
  );

  /** @type {Voicing[]} */
  const candidates = [];
  const frets = [0, 0, 0, 0];

  const visit = (stringIndex) => {
    if (stringIndex < TUNING.length) {
      for (let fret = 0; fret <= options.maxFret; fret += 1) {
        frets[stringIndex] = fret;
        visit(stringIndex + 1);
      }
      return;
    }

    const hasOpen = frets.some((fret) => fret === 0);
    if (options.positionMode === 'open' && !hasOpen) return;
    if (options.positionMode === 'closed' && hasOpen) return;

    const frettedFrets = frets.filter((fret) => fret > 0);
    if (frettedFrets.length
        && Math.max(...frettedFrets) - Math.min(...frettedFrets) > options.maxStretch) return;

    const midiNotes = frets.map((fret, index) => TUNING[index].midi + fret);
    const pitchClasses = midiNotes.map((midi) => midi % 12);
    if (pitchClasses.some((pitchClass) => !allowedPitchClasses.has(pitchClass))) return;
    if (!options.includeRoot && pitchClasses.includes(chord.root.pitchClass)) return;
    if (![...requiredPitchClasses].every((pitchClass) => pitchClasses.includes(pitchClass))) return;
    if (requestedBassPitchClass !== null && pitchClasses[0] !== requestedBassPitchClass) return;
    if (chord.bass && pitchClasses[0] !== chord.bass.pitchClass) return;

    // Reach is judged from the wrist, per finger and per course. Open strings
    // are allowed at any position as long as the fretted notes remain reachable.
    const fingering = analyzeFingering(frets, { maxReach: options.maxStretch });
    if (!fingering.feasible) return;

    candidates.push(createVoicing(midiNotes, frets, chord, options.includeRoot, options.omitFifth));
  };

  visit(0);

  return Object.freeze({
    options: Object.freeze({ ...options }),
    voicings: Object.freeze(selectPositionDiversity(candidates, options.limit)),
  });
}
