/**
 * Wrist-relative fingering analysis for four-course fretted instruments.
 *
 * The hand position is the fret of the index finger. Every fretted note is
 * checked against the reach of the finger that would have to play it. The
 * pinky gets a tighter ceiling on the bass courses (G/D) than on the treble
 * courses (A/E). This rejects shapes that look compact on paper but force the
 * pinky to sit below the ring finger, while still allowing open strings at
 * high positions.
 */

/** @typedef {{course: number, fret: number}} FrettedNote */

/**
 * @typedef {object} FingeringAnalysis
 * @property {boolean} feasible
 * @property {number} handPosition
 * @property {number[]} fingers Finger number per course (0 = open).
 * @property {number} reach Largest offset from the hand position.
 * @property {number} cost Ergonomic cost of the best assignment (lower is better).
 */

const FINGER_MIN_OFFSET = Object.freeze([0, 0, 0, 0]);
const FINGER_MAX_OFFSET = Object.freeze([0, 3, 4, 4]);
const PINKY_BASS_MAX_OFFSET = 3;
const IDEAL_OFFSET = Object.freeze([0, 1, 2, 3]);
const BASS_COURSE_LIMIT = 1;
const ABSOLUTE_MAX_OFFSET = 4;

/**
 * Selects a playable finger assignment, if one exists, for a set of frets.
 *
 * The search is exhaustive but tiny: four courses, four fingers. Fingers are
 * assigned in ascending fret order, so an inverted order (pinky below ring)
 * can never be produced. Notes at the same fret may share a finger only when
 * their courses are contiguous (a real barre).
 *
 * @param {readonly number[]} frets
 * @param {{maxReach?: number}} [options]
 * @returns {FingeringAnalysis}
 */
export function analyzeFingering(frets, options = {}) {
  const requested = Number.isInteger(options.maxReach) ? options.maxReach : ABSOLUTE_MAX_OFFSET;
  const maxReach = Math.max(0, Math.min(requested, ABSOLUTE_MAX_OFFSET));

  /** @type {FrettedNote[]} */
  const notes = [];
  for (let course = 0; course < frets.length; course += 1) {
    if (frets[course] > 0) notes.push({ course, fret: frets[course] });
  }

  if (notes.length === 0) {
    return {
      feasible: true,
      handPosition: 0,
      fingers: frets.map(() => 0),
      reach: 0,
      cost: 0,
    };
  }

  const handPosition = Math.min(...notes.map((note) => note.fret));
  const sorted = [...notes].sort((a, b) => a.fret - b.fret || a.course - b.course);
  const reach = Math.max(...notes.map((note) => note.fret - handPosition));
  const fingers = new Array(frets.length).fill(0);
  /** @type {FingeringAnalysis | null} */
  let best = null;

  const evaluate = () => {
    const groups = new Map();
    for (const note of notes) {
      const key = `${fingers[note.course]}:${note.fret}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(note.course);
    }
    for (const courses of groups.values()) {
      courses.sort((a, b) => a - b);
      for (let index = 1; index < courses.length; index += 1) {
        if (courses[index] !== courses[index - 1] + 1) return;
      }
    }

    let cost = 0;
    const used = new Set();
    for (const note of notes) {
      const finger = fingers[note.course];
      used.add(finger);
      const offset = note.fret - handPosition;
      cost += Math.abs(offset - IDEAL_OFFSET[finger - 1]) * 0.25;
    }
    cost += used.size * 0.15;
    cost += [...groups.values()].filter((courses) => courses.length > 1).length * 0.35;

    const analysis = {
      feasible: true,
      handPosition,
      fingers: fingers.slice(),
      reach,
      cost: Math.round(cost * 100) / 100,
    };
    if (!best || analysis.cost < best.cost) best = analysis;
  };

  const assign = (index, firstFinger) => {
    if (index === sorted.length) {
      evaluate();
      return;
    }
    const note = sorted[index];
    const offset = note.fret - handPosition;
    const bassCourse = note.course <= BASS_COURSE_LIMIT;
    for (let finger = firstFinger; finger <= fingers.length; finger += 1) {
      if (offset < FINGER_MIN_OFFSET[finger - 1] || offset > FINGER_MAX_OFFSET[finger - 1]) continue;
      if (offset > maxReach) continue;
      // The pinky cannot stretch four frets on the bass courses. When that
      // would be required, the note falls to the ring finger and the remaining
      // treble note ends up on the pinky - an inverted, painful finger order.
      if (bassCourse && finger === 4 && offset > PINKY_BASS_MAX_OFFSET) continue;
      fingers[note.course] = finger;
      const sameFret = index + 1 < sorted.length && sorted[index + 1].fret === note.fret;
      assign(index + 1, sameFret ? finger : finger + 1);
      fingers[note.course] = 0;
    }
  };

  assign(0, 1);
  if (best) return best;
  return {
    feasible: false,
    handPosition,
    fingers: frets.map(() => 0),
    reach,
    cost: Number.POSITIVE_INFINITY,
  };
}
