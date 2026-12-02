import { DEFAULT_TIMING, TUNING } from './constants.js';
import { MandolinChordError } from './errors.js';
import { arpeggioSummary, assertArpeggioDirection, chordPlucks, plucksToNoteEvents } from './arpeggio.js';

/**
 * @typedef {object} MidiNoteEvent
 * @property {number} tick
 * @property {'noteOn' | 'noteOff'} type
 * @property {number} note
 * @property {number} velocity
 */

/**
 * @typedef {object} MidiTrack
 * @property {string} name
 * @property {number} channel Zero-based MIDI channel.
 * @property {MidiNoteEvent[]} events
 */

/**
 * @typedef {object} MidiComposition
 * @property {1} format
 * @property {number} ppq
 * @property {string} title
 * @property {'rooted' | 'rootless' | 'mixed'} rootMode
 * @property {number} bpm
 * @property {number} microsecondsPerQuarter
 * @property {{numerator: number, denominator: number}} timeSignature
 * @property {{beats: number, ticks: number, gateTicks: number, gateRatio: number}} duration
 * @property {number} [sequenceSteps]
 * @property {number} [sequenceBars]
 * @property {number} [sequenceBeats]
 * @property {number} [sequenceTicks]
 * @property {number} [stepTicks]
 * @property {number} repeats
 * @property {number} velocity
 * @property {{directions: readonly string[]}} arpeggio
 * @property {number} totalTicks
 * @property {{tick: number, text: string}[]} markers
 * @property {MidiTrack[]} tracks
 */

/**
 * @param {unknown} value
 * @param {string} name
 * @param {number} min
 * @param {number} max
 */
function assertRange(value, name, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new MandolinChordError('INVALID_TIMING', `${name}は${min}～${max}の数値で指定してください。`, { name, value });
  }
}

/** @param {unknown} value @param {string} name @param {number} min @param {number} max */
function assertIntegerRange(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new MandolinChordError('INVALID_TIMING', `${name}は${min}～${max}の整数で指定してください。`, { name, value });
  }
}

/**
 * Creates a transport-neutral MIDI event model. No browser types are used.
 * One track/channel per course preserves doubled pitches and course identity.
 *
 * @param {import('./mandolin-voicings.js').Voicing} voicing
 * @param {ReturnType<import('./chord-parser.js').parseChord>} chord
 * @param {Partial<typeof DEFAULT_TIMING>} [rawTiming]
 * @returns {MidiComposition}
 */
export function createMidiComposition(voicing, chord, rawTiming = {}) {
  const timing = { ...DEFAULT_TIMING, ...rawTiming };
  assertRange(timing.bpm, 'テンポ', 20, 300);
  assertRange(timing.durationBeats, '音価', 0.25, 16);
  assertRange(timing.gateRatio, 'ゲート長', 0.1, 1);
  assertIntegerRange(timing.velocity, 'ベロシティ', 1, 127);
  if (!Number.isInteger(timing.repeats) || timing.repeats < 1 || timing.repeats > 16) {
    throw new MandolinChordError('INVALID_TIMING', '繰り返しは1～16回の整数で指定してください。');
  }
  if (![96, 192, 480, 960].includes(timing.ppq)) {
    throw new MandolinChordError('INVALID_TIMING', 'PPQは96 / 192 / 480 / 960のいずれかを指定してください。');
  }
  assertArpeggioDirection(timing.arpeggioDirection);
  if (!Array.isArray(voicing.midiNotes) || voicing.midiNotes.length !== TUNING.length
      || voicing.midiNotes.some((note) => !Number.isInteger(note) || note < 0 || note > 127)) {
    throw new MandolinChordError('INVALID_VOICING', 'MIDIノートは4音の0～127の整数で指定してください。');
  }

  const durationTicks = Math.round(timing.durationBeats * timing.ppq);
  const gateTicks = Math.max(1, Math.min(durationTicks, Math.round(durationTicks * timing.gateRatio)));
  const totalTicks = durationTicks * timing.repeats;
  const rootMode = voicing.rootIncluded ? 'rooted' : 'rootless';
  const title = `${chord.symbol} / ${rootMode}`;
  const markers = [];

  for (let repeat = 0; repeat < timing.repeats; repeat += 1) {
    markers.push({
      tick: repeat * durationTicks,
      text: `${chord.symbol} (${rootMode})`,
    });
  }

  /** @type {{tick: number, offTick: number, note: number, velocity: number}[][]} */
  const plucksByCourse = TUNING.map(() => []);
  for (let repeat = 0; repeat < timing.repeats; repeat += 1) {
    const coursePlucks = chordPlucks(
      voicing.midiNotes,
      timing.arpeggioDirection,
      repeat * durationTicks,
      durationTicks,
      timing.gateRatio,
      timing.velocity,
    );
    coursePlucks.forEach((plucks, courseIndex) => plucksByCourse[courseIndex].push(...plucks));
  }

  const tracks = plucksByCourse.map((plucks, courseIndex) => ({
    name: `${TUNING[courseIndex].name} Course`,
    channel: courseIndex,
    events: plucksToNoteEvents(plucks),
  }));

  return {
    format: 1,
    ppq: timing.ppq,
    title,
    rootMode,
    bpm: timing.bpm,
    microsecondsPerQuarter: Math.round(60_000_000 / timing.bpm),
    timeSignature: { numerator: 4, denominator: 4 },
    duration: {
      beats: timing.durationBeats,
      ticks: durationTicks,
      gateTicks,
      gateRatio: timing.gateRatio,
    },
    repeats: timing.repeats,
    velocity: timing.velocity,
    arpeggio: arpeggioSummary([timing.arpeggioDirection]),
    totalTicks,
    markers,
    tracks,
  };
}
