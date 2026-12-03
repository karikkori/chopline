import { CHORD_QUALITIES, parseChord } from './chord-parser.js';
import { NOTE_NAMES_SHARP } from './constants.js';

const QUALITY_PRIORITY = new Map([
  ['maj', 0], ['m', 0], ['7', 1], ['maj7', 1], ['m7', 1], ['dim', 1],
  ['aug', 1], ['sus2', 1], ['sus4', 1], ['5', 2], ['6', 2], ['m6', 2],
  ['m7b5', 2], ['dim7', 2], ['add9', 3], ['madd9', 3], ['9', 3], ['m9', 3], ['maj9', 3],
]);

/**
 * Recognizes a playable chord from sounding pitch classes. Rootless matches
 * are allowed but ranked below rooted matches. The result is intentionally a
 * single best guess because four notes can be harmonically ambiguous.
 *
 * @param {readonly number[]} midiNotes
 * @param {ReturnType<import('./chord-parser.js').parseChord> | null} [currentChord]
 * @returns {ReturnType<import('./chord-parser.js').parseChord> | null}
 */
export function recognizeChord(midiNotes, currentChord = null) {
  const pitchClasses = [...new Set(midiNotes.map((note) => ((note % 12) + 12) % 12))];
  if (pitchClasses.length < 2) return null;
  /** @type {{root: number, quality: typeof CHORD_QUALITIES[number], score: number}[]} */
  const matches = [];

  for (let root = 0; root < 12; root += 1) {
    for (const quality of CHORD_QUALITIES) {
      const allowed = new Set(quality.intervals.map((interval) => (root + interval) % 12));
      if (pitchClasses.some((pitchClass) => !allowed.has(pitchClass))) continue;
      const rooted = pitchClasses.includes(root);
      const required = rooted
        ? quality.requiredIntervals
        : quality.requiredIntervals.filter((interval) => interval !== 0);
      if (!required.every((interval) => pitchClasses.includes((root + interval) % 12))) continue;

      const missingOptional = quality.optionalIntervals.filter(
        (interval) => !pitchClasses.includes((root + interval) % 12),
      ).length;
      const exact = allowed.size === pitchClasses.length
        && pitchClasses.every((pitchClass) => allowed.has(pitchClass));
      const rootDistance = currentChord
        ? Math.min((root - currentChord.root.pitchClass + 12) % 12, (currentChord.root.pitchClass - root + 12) % 12)
        : 0;
      const score = (rooted ? 0 : 10)
        + (exact ? -4 : 0)
        + missingOptional * 2
        + quality.intervals.length * 0.15
        + (QUALITY_PRIORITY.get(quality.id) ?? 4)
        + rootDistance * 0.2;
      matches.push({ root, quality, score });
    }
  }

  matches.sort((a, b) => a.score - b.score
    || a.quality.intervals.length - b.quality.intervals.length
    || a.root - b.root);
  const best = matches[0];
  if (!best) return null;

  const symbol = `${NOTE_NAMES_SHARP[best.root]}${best.quality.suffix}`;
  return parseChord(symbol);
}
