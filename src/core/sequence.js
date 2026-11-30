import { DEFAULT_TIMING, TUNING } from './constants.js';
import { MandolinChordError } from './errors.js';

export const SEQUENCE_STEPS_PER_BAR = 16;

/**
 * @typedef {object} SequenceStep
 * @property {ReturnType<import('./chord-parser.js').parseChord>} chord
 * @property {import('./mandolin-voicings.js').Voicing} voicing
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
  }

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

  const tracks = TUNING.map((string, courseIndex) => {
    /** @type {{tick: number, note: number}[]} */
    const noteOns = [];
    for (let repeat = 0; repeat < timing.repeats; repeat += 1) {
      for (let stepIndex = 0; stepIndex < steps.length; stepIndex += 1) {
        const step = steps[stepIndex];
        if (!step) continue;
        noteOns.push({
          tick: (repeat * steps.length + stepIndex) * stepTicks,
          note: step.voicing.midiNotes[courseIndex],
        });
      }
    }
    noteOns.sort((a, b) => a.tick - b.tick || a.note - b.note);

    /** @type {import('./midi-composition.js').MidiNoteEvent[]} */
    const events = [];
    for (let index = 0; index < noteOns.length; index += 1) {
      const noteOn = noteOns[index];
      const nextNote = noteOns[index + 1];
      const desiredOffTick = noteOn.tick + gateTicks;
      // Each course is monophonic. The next fret change ends the previous note,
      // which keeps MIDI, playback, and tablature physically consistent.
      const offTick = nextNote ? Math.min(desiredOffTick, nextNote.tick) : desiredOffTick;
      events.push({ tick: noteOn.tick, type: 'noteOn', note: noteOn.note, velocity: timing.velocity });
      events.push({ tick: offTick, type: 'noteOff', note: noteOn.note, velocity: 0 });
    }
    events.sort((a, b) => a.tick - b.tick || (a.type === 'noteOff' ? -1 : 1));
    return { name: `${string.name} Course`, channel: courseIndex, events };
  });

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
    totalTicks,
    markers,
    tracks,
  };
}
