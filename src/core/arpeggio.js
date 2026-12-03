import { MandolinChordError } from './errors.js';

export const ARPEGGIO_DIRECTIONS = Object.freeze(['none', 'up', 'down', 'updown']);

export const ARPEGGIO_LABELS = Object.freeze({
  none: '同時',
  up: '上行',
  down: '下行',
  updown: '往復',
});

/** @param {unknown} value @returns {value is 'none' | 'up' | 'down' | 'updown'} */
export function isArpeggioDirection(value) {
  return ARPEGGIO_DIRECTIONS.includes(/** @type {string} */ (value));
}

/**
 * @param {unknown} value
 * @returns {'none' | 'up' | 'down' | 'updown'}
 */
export function assertArpeggioDirection(value) {
  if (!isArpeggioDirection(value)) {
    throw new MandolinChordError(
      'INVALID_ARPEGGIO',
      'アルペジオは none / up / down / updown のいずれかで指定してください。',
      { value },
    );
  }
  return value;
}

/**
 * Course indices in strike order. `updown` returns to the highest course
 * without repeating it, e.g. G-D-A-E-A-D for four courses.
 *
 * @param {number} courseCount
 * @param {'none' | 'up' | 'down' | 'updown'} direction
 * @returns {number[]}
 */
export function arpeggioCourseOrder(courseCount, direction) {
  assertArpeggioDirection(direction);
  const ascending = Array.from({ length: courseCount }, (_, index) => index);
  if (direction === 'down') return ascending.slice().reverse();
  if (direction === 'updown') return [...ascending, ...ascending.slice(1, -1).reverse()];
  return ascending;
}

/**
 * Arpeggio notes are short plucks spread over the available time slot. The
 * last onset and its release both land before that slot ends, so a sequence
 * step never spills into the next chord even with a long shared note value.
 *
 * @param {number} noteTicks
 * @param {number} orderLength
 * @param {number} gateRatio
 */
export function arpeggioNoteTiming(noteTicks, orderLength, gateRatio) {
  const strideTicks = Math.max(1, Math.floor(noteTicks / (orderLength + 1)));
  const lengthTicks = Math.max(1, Math.min(strideTicks, Math.round(strideTicks * gateRatio)));
  return { strideTicks, lengthTicks };
}

/**
 * Builds one pluck per course (or per arpeggio step) for a single chord.
 * `none` keeps the original simultaneous strum with the full gate length.
 *
 * @param {readonly number[]} midiNotes
 * @param {'none' | 'up' | 'down' | 'updown'} direction
 * @param {number} startTick
 * @param {number} noteTicks
 * @param {number} gateRatio
 * @param {number} velocity
 * @param {number} [windowTicks] Maximum time available before the next chord.
 * @returns {{tick: number, offTick: number, note: number, velocity: number}[][]}
 */
export function chordPlucks(midiNotes, direction, startTick, noteTicks, gateRatio, velocity, windowTicks = noteTicks) {
  assertArpeggioDirection(direction);
  /** @type {{tick: number, offTick: number, note: number, velocity: number}[][]} */
  const plucks = midiNotes.map(() => []);
  const gateTicks = Math.max(1, Math.min(noteTicks, Math.round(noteTicks * gateRatio)));

  if (direction === 'none') {
    midiNotes.forEach((note, courseIndex) => {
      plucks[courseIndex].push({ tick: startTick, offTick: startTick + gateTicks, note, velocity });
    });
    return plucks;
  }

  const order = arpeggioCourseOrder(midiNotes.length, direction);
  const { strideTicks, lengthTicks } = arpeggioNoteTiming(windowTicks, order.length, gateRatio);
  order.forEach((courseIndex, position) => {
    const tick = startTick + position * strideTicks;
    plucks[courseIndex].push({ tick, offTick: tick + lengthTicks, note: midiNotes[courseIndex], velocity });
  });
  return plucks;
}

/**
 * Converts plucks to sorted MIDI events. Each course stays monophonic: a new
 * onset ends the previous note, while a note off on the same tick as the next
 * onset is emitted first.
 *
 * @param {{tick: number, offTick: number, note: number, velocity: number}[]} plucks
 * @returns {import('./midi-composition.js').MidiNoteEvent[]}
 */
export function plucksToNoteEvents(plucks) {
  const sorted = [...plucks].sort((a, b) => a.tick - b.tick || a.note - b.note);
  /** @type {import('./midi-composition.js').MidiNoteEvent[]} */
  const events = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const pluck = sorted[index];
    const nextOn = sorted[index + 1]?.tick;
    const clamped = Math.min(pluck.offTick, nextOn ?? pluck.offTick);
    const offTick = clamped > pluck.tick ? clamped : pluck.tick + 1;
    events.push({ tick: pluck.tick, type: 'noteOn', note: pluck.note, velocity: pluck.velocity });
    events.push({ tick: offTick, type: 'noteOff', note: pluck.note, velocity: 0 });
  }
  events.sort((a, b) => a.tick - b.tick || (a.type === 'noteOff' ? -1 : 1));
  return events;
}

/**
 * @param {readonly string[]} directions
 * @returns {{directions: readonly string[]}}
 */
export function arpeggioSummary(directions) {
  const unique = [...new Set(directions.map((direction) => direction ?? 'none'))];
  return Object.freeze({ directions: Object.freeze(unique) });
}
