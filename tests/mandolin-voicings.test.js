import test from 'node:test';
import assert from 'node:assert/strict';
import { CHORD_QUALITIES, parseChord } from '../src/core/chord-parser.js';
import { generateVoicings } from '../src/core/mandolin-voicings.js';
import { TUNING } from '../src/core/constants.js';
import { MandolinChordError } from '../src/core/errors.js';

test('uses standard G3-D4-A4-E5 tuning and finds a common open G shape', () => {
  assert.deepEqual(TUNING.map((string) => string.midi), [55, 62, 69, 76]);
  const result = generateVoicings(parseChord('G'), { limit: 32 });
  const shape = result.voicings.find((voicing) => voicing.id === '0-0-2-3');
  assert.ok(shape);
  assert.deepEqual([...shape.midiNotes], [55, 62, 71, 79]);
  assert.equal(shape.rootIncluded, true);
  assert.equal(shape.rootIsBass, true);
});

test('rootless voicings contain no root pitch class in any octave', () => {
  const chord = parseChord('Cmaj7');
  const result = generateVoicings(chord, { includeRoot: false, limit: 32 });
  assert.ok(result.voicings.length > 0);
  for (const voicing of result.voicings) {
    assert.equal(voicing.rootIncluded, false);
    assert.ok(voicing.midiNotes.every((note) => note % 12 !== chord.root.pitchClass));
    for (const required of [4, 7, 11]) {
      assert.ok(voicing.midiNotes.some((note) => note % 12 === required));
    }
  }
});

test('rooted voicings always retain the requested root', () => {
  for (const symbol of ['G', 'D7', 'Am7', 'Bbmaj7', 'F#m7b5']) {
    const chord = parseChord(symbol);
    const result = generateVoicings(chord, { includeRoot: true, limit: 16 });
    assert.ok(result.voicings.length > 0, symbol);
    for (const voicing of result.voicings) {
      assert.equal(voicing.rootIncluded, true, symbol);
      assert.ok(voicing.midiNotes.some((note) => note % 12 === chord.root.pitchClass), symbol);
    }
  }
});

test('offers multiple distinct positions rather than only octave duplicates', () => {
  const result = generateVoicings(parseChord('Cmaj7'), { includeRoot: false });
  const positions = new Set(result.voicings.map((voicing) => `${voicing.position.kind}:${voicing.position.start}:${voicing.position.end}`));
  assert.ok(result.voicings.length >= 3);
  assert.ok(positions.size >= 3);
});

test('open and closed filters are exact', () => {
  const chord = parseChord('Cmaj7');
  const open = generateVoicings(chord, { includeRoot: false, positionMode: 'open', limit: 16 });
  const closed = generateVoicings(chord, { includeRoot: false, positionMode: 'closed', limit: 16 });
  assert.ok(open.voicings.length > 0);
  assert.ok(closed.voicings.length > 0);
  assert.ok(open.voicings.every((voicing) => voicing.hasOpenStrings));
  assert.ok(closed.voicings.every((voicing) => !voicing.hasOpenStrings));
});

test('slash chord constrains the lowest sounding course', () => {
  const chord = parseChord('G/B');
  const result = generateVoicings(chord, { includeRoot: true, limit: 32 });
  assert.ok(result.voicings.length > 0);
  for (const voicing of result.voicings) {
    assert.equal(voicing.midiNotes[0] % 12, 11);
    assert.equal(voicing.rootIncluded, true);
  }
});

test('does not silently violate a rootless slash-bass request', () => {
  const result = generateVoicings(parseChord('C/C'), { includeRoot: false, limit: 32 });
  assert.equal(result.voicings.length, 0);
});

test('bass tone selection constrains the lowest sounding course', () => {
  for (const [bassTone, interval] of [['root', 'R'], ['third', '3'], ['fifth', '5']]) {
    const result = generateVoicings(parseChord('G'), { includeRoot: true, bassTone, limit: 16 });
    assert.ok(result.voicings.length > 0, bassTone);
    for (const voicing of result.voicings) {
      assert.equal(voicing.notes[0].interval, interval, bassTone);
    }
  }
});

test('bass selection handles rootless, suspended, and altered-fifth chords explicitly', () => {
  assert.throws(
    () => generateVoicings(parseChord('G'), { includeRoot: false, bassTone: 'root' }),
    (error) => error instanceof MandolinChordError && error.code === 'ROOTLESS_BASS_CONFLICT',
  );
  assert.throws(
    () => generateVoicings(parseChord('Gsus2'), { includeRoot: true, bassTone: 'third' }),
    (error) => error instanceof MandolinChordError && error.code === 'INVALID_BASS_TONE',
  );
  const diminished = generateVoicings(parseChord('Cdim'), { includeRoot: true, bassTone: 'fifth', limit: 8 });
  assert.ok(diminished.voicings.length > 0);
  assert.ok(diminished.voicings.every((voicing) => voicing.notes[0].interval === 'b5'));
  assert.throws(
    () => generateVoicings(parseChord('C'), { includeRoot: true, omitFifth: true, bassTone: 'fifth' }),
    (error) => error instanceof MandolinChordError && error.code === 'FIFTH_OMISSION_BASS_CONFLICT',
  );
});

test('open strings are allowed at high positions when the hand can reach', () => {
  const playable = [
    ['G', '0-5-5-7'],
    ['C', '0-5-3-0'],
    ['C', '0-5-7-8'],
    ['Am7', '0-2-3-5'],
    ['D7', '5-0-0-2'],
  ];
  for (const [symbol, id] of playable) {
    const result = generateVoicings(parseChord(symbol), { includeRoot: true, limit: 32 });
    const voicing = result.voicings.find((candidate) => candidate.id === id);
    assert.ok(voicing, `${symbol} should offer ${id}`);
    assert.equal(voicing.feasible, true);
    assert.ok(voicing.handPosition > 0);
    assert.ok(voicing.fingers.some((finger) => finger > 0));
  }
});

test('rejects voicings with an inverted finger order', () => {
  const result = generateVoicings(parseChord('D7'), { includeRoot: true, limit: 32 });
  assert.ok(!result.voicings.some((voicing) => voicing.id === '7-4-3-5'));
});

test('reports the hand position and finger assignment on generated voicings', () => {
  const result = generateVoicings(parseChord('G'), { limit: 32 });
  const shape = result.voicings.find((voicing) => voicing.id === '0-0-2-3');
  assert.ok(shape);
  assert.equal(shape.handPosition, 2);
  assert.deepEqual([...shape.fingers], [0, 0, 1, 2]);
  assert.equal(shape.feasible, true);
});

test('fretted reach never exceeds the configured maximum', () => {
  const result = generateVoicings(parseChord('Cmaj7'), { includeRoot: false, maxStretch: 2, limit: 32 });
  assert.ok(result.voicings.length > 0);
  for (const voicing of result.voicings) assert.ok(voicing.span <= 2);
});

test('never emits invalid candidates across all supported qualities and 12 keys', () => {
  for (const quality of CHORD_QUALITIES) {
    for (let root = 0; root < 12; root += 1) {
      const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
      const chord = parseChord(`${names[root]}${quality.suffix}`);
      for (const includeRoot of [true, false]) {
        const result = generateVoicings(chord, { includeRoot, limit: 2 });
        const requiredPitchClasses = new Set(
          (includeRoot ? [0, ...quality.requiredIntervals] : quality.requiredIntervals.filter((interval) => interval !== 0))
            .map((interval) => (root + interval) % 12),
        );
        if (includeRoot && requiredPitchClasses.size <= 4) assert.ok(result.voicings.length > 0, chord.symbol);
        if (includeRoot && requiredPitchClasses.size > 4) assert.equal(result.voicings.length, 0, `${chord.symbol} cannot fit all required rooted tones`);
        for (const voicing of result.voicings) {
          assert.equal(voicing.frets.length, 4);
          assert.ok(voicing.frets.every((fret) => fret >= 0 && fret <= 12));
          assert.equal(voicing.rootIncluded, includeRoot);
          const allowed = new Set(quality.intervals.map((interval) => (root + interval) % 12));
          assert.ok(voicing.midiNotes.every((note) => allowed.has(note % 12)));
          const requiredIntervals = includeRoot
            ? [...new Set([0, ...quality.requiredIntervals])]
            : quality.requiredIntervals.filter((interval) => interval !== 0);
          for (const interval of requiredIntervals) {
            const requiredPitchClass = (root + interval) % 12;
            assert.ok(voicing.midiNotes.some((note) => note % 12 === requiredPitchClass), `${chord.symbol} must retain interval ${interval}`);
          }
        }
      }
    }
  }
});

test('fifth omission keeps maj7(9) to C-E-B-D on four courses', () => {
  const chord = parseChord('Cmaj7(9)');
  for (const includeRoot of [true, false]) {
    const result = generateVoicings(chord, { includeRoot, omitFifth: true, limit: 8 });
    assert.ok(result.voicings.length > 0);
    for (const voicing of result.voicings) {
      assert.ok(voicing.midiNotes.every((note) => note % 12 !== 7), 'G must be omitted');
      if (includeRoot) assert.ok(voicing.midiNotes.some((note) => note % 12 === 0));
      else assert.ok(voicing.midiNotes.every((note) => note % 12 !== 0));
      for (const pitchClass of [4, 11, 2]) {
        assert.ok(voicing.midiNotes.some((note) => note % 12 === pitchClass));
      }
    }
  }
});

test('fifth omission never removes altered fifths', () => {
  for (const [symbol, alteredPitchClass] of [['C7b5', 6], ['C7#5', 8], ['Caug', 8], ['Cm7b5', 6]]) {
    const result = generateVoicings(parseChord(symbol), { includeRoot: true, omitFifth: true, limit: 8 });
    assert.ok(result.voicings.length > 0, symbol);
    for (const voicing of result.voicings) {
      assert.ok(voicing.midiNotes.some((note) => note % 12 === alteredPitchClass), symbol);
      assert.ok(voicing.midiNotes.every((note) => note % 12 !== 7), symbol);
    }
  }
});

test('fifth omission removes the perfect fifth but retains #11', () => {
  const result = generateVoicings(parseChord('Cmaj7#11'), { includeRoot: false, omitFifth: true, limit: 8 });
  assert.ok(result.voicings.length > 0);
  for (const voicing of result.voicings) {
    assert.ok(voicing.midiNotes.every((note) => note % 12 !== 7));
    assert.ok(voicing.midiNotes.some((note) => note % 12 === 6));
  }
});

test('complex altered chords fit four courses when the root is omitted', () => {
  for (const symbol of ['C9b5', 'C9#5', 'Caug9']) {
    const chord = parseChord(symbol);
    const rooted = generateVoicings(chord, { includeRoot: true, limit: 8 });
    const rootless = generateVoicings(chord, { includeRoot: false, limit: 8 });
    assert.equal(rooted.voicings.length, 0, `${symbol} needs five distinct rooted tones`);
    assert.ok(rootless.voicings.length > 0, symbol);
    for (const voicing of rootless.voicings) {
      assert.equal(voicing.rootIncluded, false);
      for (const interval of chord.quality.requiredIntervals.filter((tone) => tone !== 0)) {
        assert.ok(voicing.midiNotes.some((note) => note % 12 === (chord.root.pitchClass + interval) % 12));
      }
    }
  }
});

test('validates generator options', () => {
  assert.throws(
    () => generateVoicings(parseChord('G'), { maxStretch: 0 }),
    (error) => error instanceof MandolinChordError && error.code === 'INVALID_VOICING_OPTION',
  );
  assert.throws(() => generateVoicings(parseChord('G'), { positionMode: 'unknown' }), MandolinChordError);
  assert.throws(() => generateVoicings(parseChord('G'), { omitFifth: 'yes' }), MandolinChordError);
});
