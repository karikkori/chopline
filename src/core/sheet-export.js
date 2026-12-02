import { TUNING, midiNoteName } from './constants.js';
import { parseChord } from './chord-parser.js';
import { spellMidiNote } from './note-spelling.js';
import { ARPEGGIO_LABELS } from './arpeggio.js';

/** @param {string} value */
function xmlEscape(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** @param {string} text */
function markerSymbol(text) {
  return text.replace(/^\d+(?:\.\d+)?:\s*/, '').replace(/\s+\((?:rooted|rootless)\)$/, '');
}

/** @param {import('./midi-composition.js').MidiComposition} composition */
function arpeggioLabel(composition) {
  const directions = (composition.arpeggio?.directions ?? [])
    .filter((direction) => direction !== 'none')
    .map((direction) => ARPEGGIO_LABELS[direction] ?? direction);
  return directions.join(' / ');
}

/**
 * @param {number} tick
 * @param {import('./midi-composition.js').MidiComposition} composition
 */
function chordAt(tick, composition) {
  const marker = [...composition.markers].reverse().find((candidate) => candidate.tick <= tick);
  if (!marker) return null;
  try {
    return parseChord(markerSymbol(marker.text));
  } catch {
    return null;
  }
}

/**
 * @param {number} ticks
 * @param {number} ppq
 */
function noteType(ticks, ppq) {
  const quarters = ticks / ppq;
  const types = [
    ['maxima', 32], ['long', 16], ['breve', 8], ['whole', 4], ['half', 2],
    ['quarter', 1], ['eighth', 0.5], ['16th', 0.25], ['32nd', 0.125],
    ['64th', 0.0625], ['128th', 0.03125],
  ];
  for (const [type, base] of types) {
    for (let dots = 0; dots <= 3; dots += 1) {
      const multiplier = dots === 0 ? 1 : 2 - 2 ** -dots;
      if (Math.abs(quarters - base * multiplier) < 1e-9) return { type, dots };
    }
  }
  return null;
}

/** @param {number} midiNote @param {ReturnType<import('./chord-parser.js').parseChord> | null} chord */
function pitchParts(midiNote, chord) {
  const spelled = chord ? spellMidiNote(midiNote, chord) : midiNoteName(midiNote, false);
  const match = /^([A-G])([#b]*)(-?\d+)$/.exec(spelled);
  if (!match) return { step: 'C', alter: 0, octave: 4 };
  const sharps = (match[2].match(/#/g) ?? []).length;
  const flats = (match[2].match(/b/g) ?? []).length;
  return { step: match[1], alter: sharps - flats, octave: Number(match[3]) };
}

/**
 * @param {import('./midi-composition.js').MidiTrack} track
 */
function noteIntervals(track) {
  /** @type {{start: number, end: number, note: number}[]} */
  const intervals = [];
  /** @type {{tick: number, note: number} | null} */
  let active = null;
  for (const event of track.events) {
    if (event.type === 'noteOn') {
      active = { tick: event.tick, note: event.note };
    } else if (active && active.note === event.note) {
      intervals.push({ start: active.tick, end: event.tick, note: active.note });
      active = null;
    }
  }
  return intervals.sort((a, b) => a.start - b.start || a.note - b.note);
}

/**
 * @param {number} duration
 * @param {number} voice
 * @param {number} ppq
 */
function restXml(duration, voice, ppq) {
  const type = noteType(duration, ppq);
  return [
    '<note>',
    '<rest/>',
    `<duration>${duration}</duration>`,
    `<voice>${voice}</voice>`,
    type ? `<type>${type.type}</type>${'<dot/>'.repeat(type.dots)}` : '',
    '</note>',
  ].filter(Boolean).join('');
}

/**
 * @param {{start: number, end: number, note: number}} interval
 * @param {number} segmentStart
 * @param {number} segmentEnd
 * @param {number} courseIndex
 * @param {import('./midi-composition.js').MidiComposition} composition
 */
function noteXml(interval, segmentStart, segmentEnd, courseIndex, composition) {
  const duration = segmentEnd - segmentStart;
  const voice = courseIndex + 1;
  const tieStop = interval.start < segmentStart;
  const tieStart = interval.end > segmentEnd;
  const pitch = pitchParts(interval.note, chordAt(segmentStart, composition));
  const type = noteType(duration, composition.ppq);
  const fret = interval.note - TUNING[courseIndex].midi;
  const stringNumber = 4 - courseIndex;

  return [
    '<note>',
    `<pitch><step>${pitch.step}</step>${pitch.alter ? `<alter>${pitch.alter}</alter>` : ''}<octave>${pitch.octave}</octave></pitch>`,
    `<duration>${duration}</duration>`,
    tieStop ? '<tie type="stop"/>' : '',
    tieStart ? '<tie type="start"/>' : '',
    `<voice>${voice}</voice>`,
    type ? `<type>${type.type}</type>${'<dot/>'.repeat(type.dots)}` : '',
    '<staff>1</staff>',
    '<notations>',
    tieStop ? '<tied type="stop"/>' : '',
    tieStart ? '<tied type="start"/>' : '',
    `<technical><string>${stringNumber}</string><fret>${fret}</fret></technical>`,
    '</notations>',
    '</note>',
  ].filter(Boolean).join('');
}

/**
 * @param {{start: number, end: number, note: number}[]} intervals
 * @param {number} measureStart
 * @param {number} measureEnd
 * @param {number} courseIndex
 * @param {import('./midi-composition.js').MidiComposition} composition
 */
function voiceXml(intervals, measureStart, measureEnd, courseIndex, composition) {
  /** @type {string[]} */
  const output = [];
  let cursor = measureStart;
  for (const interval of intervals) {
    if (interval.end <= measureStart || interval.start >= measureEnd) continue;
    const segmentStart = Math.max(interval.start, measureStart);
    const segmentEnd = Math.min(interval.end, measureEnd);
    if (segmentStart > cursor) output.push(restXml(segmentStart - cursor, courseIndex + 1, composition.ppq));
    output.push(noteXml(interval, segmentStart, segmentEnd, courseIndex, composition));
    cursor = segmentEnd;
  }
  if (cursor < measureEnd) output.push(restXml(measureEnd - cursor, courseIndex + 1, composition.ppq));
  return output.join('');
}

/**
 * Exports both sounding pitch and tablature technical data in MusicXML 4.0.
 * Four voices preserve the four independent courses and exact note durations.
 *
 * @param {import('./midi-composition.js').MidiComposition} composition
 */
export function createMusicXml(composition) {
  const ppq = composition.ppq;
  const measureTicks = 4 * ppq;
  const measureCount = Math.ceil(composition.totalTicks / measureTicks);
  const intervals = composition.tracks.map(noteIntervals);
  const arpeggioWords = arpeggioLabel(composition);
  const tuning = [...TUNING].reverse().map((string) => (
    `<string-tuning><line>${string.course}</line><tuning-step>${string.name[0]}</tuning-step><tuning-octave>${Math.floor(string.midi / 12) - 1}</tuning-octave></string-tuning>`
  )).join('');

  /** @type {string[]} */
  const measures = [];
  for (let measureIndex = 0; measureIndex < measureCount; measureIndex += 1) {
    const measureStart = measureIndex * measureTicks;
    const measureEnd = measureStart + measureTicks;
    const lines = [`<measure number="${measureIndex + 1}">`];
    if (measureIndex === 0) {
      lines.push(
        '<attributes>',
        `<divisions>${ppq}</divisions>`,
        '<time><beats>4</beats><beat-type>4</beat-type></time>',
        '<clef><sign>G</sign><line>2</line></clef>',
        `<staff-details><staff-lines>4</staff-lines>${tuning}</staff-details>`,
        '</attributes>',
      );
      if (arpeggioWords) {
        lines.push(
          '<direction placement="above">',
          '<direction-type>',
          `<words>${xmlEscape(`アルペジオ ${arpeggioWords}`)}</words>`,
          '</direction-type>',
          '</direction>',
        );
      }
    }

    for (const marker of composition.markers) {
      if (marker.tick < measureStart || marker.tick >= measureEnd) continue;
      lines.push(
        '<direction placement="above">',
        '<direction-type>',
        `<words>${xmlEscape(markerSymbol(marker.text))}</words>`,
        '</direction-type>',
        `<offset>${marker.tick - measureStart}</offset>`,
        '</direction>',
      );
    }

    intervals.forEach((trackIntervals, courseIndex) => {
      lines.push(voiceXml(trackIntervals, measureStart, measureEnd, courseIndex, composition));
      if (courseIndex < intervals.length - 1) lines.push(`<backup><duration>${measureTicks}</duration></backup>`);
    });

    if (measureIndex === measureCount - 1) {
      lines.push('<barline location="right"><bar-style>light-heavy</bar-style></barline>');
    }
    lines.push('</measure>');
    measures.push(lines.join(''));
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="4.0">',
    `<work><work-title>${xmlEscape(composition.title)}</work-title></work>`,
    '<identification><encoding><software>Chopline</software></encoding></identification>',
    '<part-list><score-part id="P1"><part-name>Mandolin (G-D-A-E)</part-name><part-abbreviation>Mdn.</part-abbreviation></score-part></part-list>',
    '<part id="P1">',
    ...measures,
    '</part>',
    '</score-partwise>',
    '',
  ].join('\n');
}

/** @param {string} text @param {number} width */
function formatCell(text, width) {
  if (text.length > width) return text.slice(0, width);
  const left = Math.floor((width - text.length) / 2);
  return `${' '.repeat(left)}${text}${' '.repeat(width - text.length - left)}`;
}

/**
 * Exports a compact 16th-note-grid ASCII tablature. Four rows correspond to
 * G-D-A-E from low to high. Sustains are shown with hyphens.
 *
 * @param {import('./midi-composition.js').MidiComposition} composition
 */
export function createAsciiTab(composition) {
  const stepTicks = composition.stepTicks ?? composition.ppq / 4;
  const columns = Math.max(1, Math.ceil(composition.totalTicks / stepTicks));
  const intervals = composition.tracks.map(noteIntervals);
  const maxFret = Math.max(0, ...intervals.flatMap((track, courseIndex) => (
    track.map((interval) => interval.note - TUNING[courseIndex].midi)
  )));
  const fretDigits = Math.max(1, String(maxFret).length);
  const cellWidth = Math.max(4, fretDigits + 2);

  /** @param {string[]} cells */
  const timeline = (cells) => {
    const groups = [];
    for (let index = 0; index < cells.length; index += 4) {
      groups.push(cells.slice(index, index + 4).map((cell) => formatCell(cell, cellWidth)).join(''));
    }
    return groups.join('|');
  };

  const ruler = Array.from({ length: columns }, (_, index) => index % 4 === 0 ? String(Math.floor(index / 4) + 1) : '');
  const lines = [
    `Chopline — ${composition.title}`,
    `Tempo: ${composition.bpm} BPM / Note value: ${composition.duration.beats} beat / Gate: ${Math.round(composition.duration.gateRatio * 100)}%`,
    'Tuning: G3-D4-A4-E5',
    ...(arpeggioLabel(composition) ? [`Arpeggio: ${arpeggioLabel(composition)}`] : []),
    '',
    `      ${timeline(ruler)}`,
  ];

  intervals.forEach((trackIntervals, courseIndex) => {
    const cells = Array.from({ length: columns }, () => '-');
    for (const interval of trackIntervals) {
      const startColumn = Math.min(columns - 1, Math.max(0, Math.floor(interval.start / stepTicks)));
      const endColumn = Math.min(columns, Math.max(startColumn + 1, Math.ceil(interval.end / stepTicks)));
      const fret = interval.note - TUNING[courseIndex].midi;
      cells[startColumn] = String(fret);
      for (let column = startColumn + 1; column < endColumn; column += 1) cells[column] = '-';
    }
    lines.push(`${TUNING[courseIndex].name} | ${timeline(cells)}`);
  });

  if (composition.markers.length) {
    lines.push('', `Chords: ${composition.markers.map((marker) => markerSymbol(marker.text)).join(' | ')}`);
  }
  lines.push('');
  return lines.join('\n');
}
