import { DEFAULT_TIMING, TUNING } from './constants.js';
import { MandolinChordError } from './errors.js';
import { arpeggioSummary, assertArpeggioDirection, chordPlucks, plucksToNoteEvents } from './arpeggio.js';

export const SEQUENCE_STEPS_PER_BAR = 16;

/**
 * @typedef {object} SequenceStep
 * @property {ReturnType<import('./chord-parser.js').parseChord>} chord
 * @property {import('./mandolin-voicings.js').Voicing} voicing
 * @property {'none' | 'up' | 'down' | 'updown'} [arpeggio] Per-step arpeggio direction.
 */

/** @param {unknown} value @param {string} name @param {number} min @param {number} max */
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
 * Creates a configurable-length, 16th-note chord sequence as a neutral MIDI
 * event model. Every non-null step produces four simultaneous course notes.
 * Rest steps produce no events. Repeats duplicate the complete pattern.
 *
 * @param {readonly (SequenceStep | null)[]} steps
 * @param {Partial<typeof DEFAULT_TIMING>} [rawTiming]
 * @returns {import('./midi-composition.js').MidiComposition}
 */
export function createSequenceComposition(steps, rawTiming = {}) {
  const timing = { ...DEFAULT_TIMING, durationBeats: 0.25, bars: 1, ...rawTiming };
  assertIntegerRange(timing.bars, '小節数', 1, 16);
  const expectedSteps = SEQUENCE_STEPS_PER_BAR * timing.bars;
  if (!Array.isArray(steps) || steps.length !== expectedSteps) {
    throw new MandolinChordError('INVALID_SEQUENCE', `${timing.bars}小節のシーケンスは${expectedSteps}ステップで指定してください。`);
  }
  if (!steps.some(Boolean)) {
    throw new MandolinChordError('EMPTY_SEQUENCE', 'シーケンサーにコードを配置してください。');
  }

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

  const stepTicks = timing.ppq / 4;
  if (!Number.isInteger(stepTicks)) {
    throw new MandolinChordError('INVALID_TIMING', 'PPQは16分音符を整数ティックにできる値にしてください。');
  }
  const sequenceTicks = stepTicks * steps.length;
  const noteTicks = Math.max(1, Math.round(timing.durationBeats * timing.ppq));
  const gateTicks = Math.max(1, Math.min(noteTicks, Math.round(noteTicks * timing.gateRatio)));

  for (const step of steps) {
    if (!step) continue;
    if (!step.chord || typeof step.chord.symbol !== 'string'
        || !Array.isArray(step.voicing?.midiNotes) || step.voicing.midiNotes.length !== TUNING.length
        || step.voicing.midiNotes.some((note) => !Number.isInteger(note) || note < 0 || note > 127)) {
      throw new MandolinChordError('INVALID_SEQUENCE_STEP', 'シーケンスのコードまたはボイシングが不正です。');
    }
    assertArpeggioDirection(step.arpeggio ?? 'none');
  }

  // An arpeggio must finish before the next chord, regardless of how long the
  // shared note value is. The gap wraps at the end of the pattern for repeats.
  const activeIndices = steps.flatMap((step, index) => step ? [index] : []);
  /** @type {Map<number, number>} */
  const windowByStep = new Map();
  activeIndices.forEach((index, position) => {
    const nextIndex = activeIndices[(position + 1) % activeIndices.length];
    const distance = nextIndex > index ? nextIndex - index : steps.length - index + nextIndex;
    windowByStep.set(index, distance * stepTicks);
  });

  const rootModes = new Set(steps.filter(Boolean).map((step) => step.voicing.rootIncluded ? 'rooted' : 'rootless'));
  const rootMode = rootModes.size === 1 ? [...rootModes][0] : 'mixed';
  const uniqueSymbols = [...new Set(steps.filter(Boolean).map((step) => step.chord.symbol))];
  const title = `${uniqueSymbols.join(' > ')} / ${rootMode}`;
  const markers = [];

  for (let repeat = 0; repeat < timing.repeats; repeat += 1) {
    for (let stepIndex = 0; stepIndex < steps.length; stepIndex += 1) {
      const step = steps[stepIndex];
      if (!step) continue;
      markers.push({
        tick: (repeat * steps.length + stepIndex) * stepTicks,
        text: `${String(Math.floor(stepIndex / SEQUENCE_STEPS_PER_BAR) + 1).padStart(2, '0')}.${String(stepIndex % SEQUENCE_STEPS_PER_BAR + 1).padStart(2, '0')}: ${step.chord.symbol} (${step.voicing.rootIncluded ? 'rooted' : 'rootless'})`,
      });
    }
  }

  /** @type {{tick: number, offTick: number, note: number, velocity: number}[][]} */
  const plucksByCourse = TUNING.map(() => []);
  for (let repeat = 0; repeat < timing.repeats; repeat += 1) {
    for (let stepIndex = 0; stepIndex < steps.length; stepIndex += 1) {
      const step = steps[stepIndex];
      if (!step) continue;
      const coursePlucks = chordPlucks(
        step.voicing.midiNotes,
        step.arpeggio ?? 'none',
        (repeat * steps.length + stepIndex) * stepTicks,
        noteTicks,
        timing.gateRatio,
        timing.velocity,
        Math.min(noteTicks, windowByStep.get(stepIndex) ?? noteTicks),
      );
      coursePlucks.forEach((plucks, courseIndex) => plucksByCourse[courseIndex].push(...plucks));
    }
  }

  const tracks = TUNING.map((string, courseIndex) => ({
    name: `${string.name} Course`,
    channel: courseIndex,
    // Each course is monophonic: a new onset ends the previous note, which
    // keeps MIDI, playback, and tablature physically consistent.
    events: plucksToNoteEvents(plucksByCourse[courseIndex]),
  }));

  const totalTicks = Math.max(
    sequenceTicks * timing.repeats,
    ...tracks.flatMap((track) => track.events.map((event) => event.tick)),
  );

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
      ticks: noteTicks,
      gateTicks,
      gateRatio: timing.gateRatio,
    },
    sequenceSteps: steps.length,
    sequenceBars: timing.bars,
    sequenceBeats: 4 * timing.bars,
    sequenceTicks,
    stepTicks,
    repeats: timing.repeats,
    velocity: timing.velocity,
    arpeggio: arpeggioSummary(steps.filter(Boolean).map((step) => step.arpeggio ?? 'none')),
    totalTicks,
    markers,
    tracks,
  };
}
