import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARPEGGIO_DIRECTIONS,
  arpeggioCourseOrder,
  arpeggioNoteTiming,
  arpeggioSummary,
  assertArpeggioDirection,
  chordPlucks,
  isArpeggioDirection,
  plucksToNoteEvents,
} from '../src/core/arpeggio.js';
import { MandolinChordError } from '../src/core/errors.js';

test('validates the four arpeggio directions', () => {
  assert.deepEqual([...ARPEGGIO_DIRECTIONS], ['none', 'up', 'down', 'updown']);
  assert.equal(isArpeggioDirection('updown'), true);
  assert.equal(isArpeggioDirection('sideways'), false);
  assert.equal(assertArpeggioDirection('down'), 'down');
  assert.throws(() => assertArpeggioDirection('sideways'), MandolinChordError);
});

test('maps directions to course order, with updown omitting the repeated top course', () => {
  assert.deepEqual(arpeggioCourseOrder(4, 'none'), [0, 1, 2, 3]);
  assert.deepEqual(arpeggioCourseOrder(4, 'up'), [0, 1, 2, 3]);
  assert.deepEqual(arpeggioCourseOrder(4, 'down'), [3, 2, 1, 0]);
  assert.deepEqual(arpeggioCourseOrder(4, 'updown'), [0, 1, 2, 3, 2, 1]);
});

test('keeps arpeggio onsets inside the chord gate at both extremes', () => {
  const four = arpeggioNoteTiming(960, 4, 1);
  assert.equal(four.strideTicks, 192);
  assert.equal(four.lengthTicks, 192);
  assert.ok(3 * four.strideTicks + four.lengthTicks < 960);

  const six = arpeggioNoteTiming(120, 6, 0.9);
  assert.equal(six.strideTicks, 17);
  assert.equal(six.lengthTicks, 15);
  assert.ok(5 * six.strideTicks + six.lengthTicks < 120);
});

test('simultaneous strum keeps the full gate, arpeggio staggers short plucks', () => {
  const notes = [55, 62, 69, 76];
  const strum = chordPlucks(notes, 'none', 0, 960, 0.9, 96);
  assert.deepEqual(strum.map((course) => course[0].tick), [0, 0, 0, 0]);
  assert.deepEqual(strum.map((course) => course[0].offTick), [864, 864, 864, 864]);

  const up = chordPlucks(notes, 'up', 0, 960, 0.9, 96);
  assert.deepEqual(up.map((course) => course[0].tick), [0, 192, 384, 576]);
  assert.deepEqual(up.map((course) => course[0].offTick), [173, 365, 557, 749]);

  const down = chordPlucks(notes, 'down', 0, 960, 0.9, 96);
  assert.deepEqual(down.map((course) => course[0].tick), [576, 384, 192, 0]);
});

test('updown plucks the inner courses twice without overlapping themselves', () => {
  const plucks = chordPlucks([55, 62, 69, 76], 'updown', 0, 960, 1, 96);
  assert.deepEqual(plucks.map((course) => course.map((pluck) => pluck.tick)), [
    [0],
    [137, 685],
    [274, 548],
    [411],
  ]);
  for (const course of plucks) {
    for (let index = 0; index < course.length; index += 1) {
      assert.ok(course[index].offTick > course[index].tick);
      if (course[index + 1]) assert.ok(course[index].offTick <= course[index + 1].tick);
    }
  }
});

test('note events stay sorted and end each note before the next onset on the same course', () => {
  const events = plucksToNoteEvents([{ tick: 0, offTick: 900, note: 55, velocity: 96 }, { tick: 480, offTick: 1380, note: 55, velocity: 96 }]);
  assert.deepEqual(events, [
    { tick: 0, type: 'noteOn', note: 55, velocity: 96 },
    { tick: 480, type: 'noteOff', note: 55, velocity: 0 },
    { tick: 480, type: 'noteOn', note: 55, velocity: 96 },
    { tick: 1380, type: 'noteOff', note: 55, velocity: 0 },
  ]);
});

test('summaries collapse duplicate directions and unknown values default to simultaneous', () => {
  assert.deepEqual(arpeggioSummary([]).directions, []);
  assert.deepEqual(arpeggioSummary(['up', 'up', 'down']).directions, ['up', 'down']);
  assert.deepEqual(arpeggioSummary([undefined]).directions, ['none']);
});
