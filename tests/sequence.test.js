import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChord } from '../src/core/chord-parser.js';
import { generateVoicings } from '../src/core/mandolin-voicings.js';
import { createSequenceComposition, SEQUENCE_STEPS_PER_BAR } from '../src/core/sequence.js';
import { encodeMidiFile } from '../src/core/midi-file.js';
import { MandolinChordError } from '../src/core/errors.js';

function step(symbol, includeRoot = true) {
  const chord = parseChord(symbol);
  const generation = generateVoicings(chord, { includeRoot, limit: 1 });
  return { chord, voicing: generation.voicings[0] };
}

test('builds a one-bar 16th-note sequence with exact step timing', () => {
  const g = step('G');
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  [0, 4, 8, 12].forEach((index) => { steps[index] = g; });
  const composition = createSequenceComposition(steps, { bpm: 120, repeats: 1, gateRatio: 0.9 });

  assert.equal(composition.sequenceSteps, 16);
  assert.equal(composition.stepTicks, 120);
  assert.equal(composition.duration.beats, 0.25);
  assert.equal(composition.duration.ticks, 120);
  assert.equal(composition.duration.gateTicks, 108);
  assert.equal(composition.sequenceBeats, 4);
  assert.equal(composition.sequenceTicks, 1920);
  assert.equal(composition.totalTicks, 1920);
  assert.equal(composition.tracks.length, 4);
  assert.deepEqual(composition.markers.map((marker) => marker.tick), [0, 480, 960, 1440]);
  for (const track of composition.tracks) {
    assert.equal(track.events.length, 8);
    assert.deepEqual(track.events.filter((event) => event.type === 'noteOn').map((event) => event.tick), [0, 480, 960, 1440]);
    assert.deepEqual(track.events.filter((event) => event.type === 'noteOff').map((event) => event.tick), [108, 588, 1068, 1548]);
  }
});

test('shared note value extends sequence notes and clamps same-pitch retriggers', () => {
  const g = step('G');
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  [0, 4, 8, 12].forEach((index) => { steps[index] = g; });
  const composition = createSequenceComposition(steps, { bpm: 120, durationBeats: 2, gateRatio: 1 });
  assert.equal(composition.duration.beats, 2);
  assert.equal(composition.duration.ticks, 960);
  assert.equal(composition.duration.gateTicks, 960);
  assert.equal(composition.sequenceTicks, 1920);
  assert.equal(composition.totalTicks, 2400);
  assert.deepEqual(
    composition.tracks[0].events.filter((event) => event.type === 'noteOff').map((event) => event.tick),
    [480, 960, 1440, 2400],
  );
});

test('a long final note extends the MIDI end-of-track beyond the bar', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[15] = step('D7');
  const composition = createSequenceComposition(steps, { durationBeats: 4, gateRatio: 1 });
  assert.equal(composition.sequenceTicks, 1920);
  assert.equal(composition.totalTicks, 3720);
  assert.equal(composition.tracks[0].events.at(-1).tick, 3720);
});

test('supports multi-bar patterns with bar-aware markers and timing', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR * 4).fill(null);
  for (let bar = 0; bar < 4; bar += 1) steps[bar * SEQUENCE_STEPS_PER_BAR] = step(bar % 2 === 0 ? 'G' : 'D7');
  const composition = createSequenceComposition(steps, { bpm: 120, bars: 4, repeats: 2 });
  assert.equal(composition.sequenceBars, 4);
  assert.equal(composition.sequenceSteps, 64);
  assert.equal(composition.sequenceBeats, 16);
  assert.equal(composition.sequenceTicks, 7680);
  assert.equal(composition.totalTicks, 15360);
  assert.equal(composition.markers.length, 8);
  assert.equal(composition.markers[0].text, '01.01: G (rooted)');
  assert.equal(composition.markers[1].text, '02.01: D7 (rooted)');
});

test('rejects mismatched step counts and invalid bar lengths', () => {
  assert.throws(() => createSequenceComposition(Array(16).fill(step('G')), { bars: 2 }), MandolinChordError);
  assert.throws(() => createSequenceComposition(Array(16).fill(step('G')), { bars: 0 }), MandolinChordError);
  assert.throws(() => createSequenceComposition(Array(16).fill(step('G')), { bars: 17 }), MandolinChordError);
});

test('supports multiple chords and reports mixed root modes', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[0] = step('G', true);
  steps[8] = step('Cmaj7', false);
  const composition = createSequenceComposition(steps, { bpm: 96, repeats: 2 });
  assert.equal(composition.rootMode, 'mixed');
  assert.equal(composition.title, 'G > Cmaj7 / mixed');
  assert.equal(composition.totalTicks, 3840);
  assert.equal(composition.markers.length, 4);
  assert.equal(composition.tracks[0].events.length, 8);
});

test('gate length changes note-off ticks without moving note-on ticks', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[3] = step('D7');
  const composition = createSequenceComposition(steps, { gateRatio: 0.5 });
  assert.equal(composition.duration.gateTicks, 60);
  assert.equal(composition.tracks[0].events[0].tick, 360);
  assert.equal(composition.tracks[0].events[1].tick, 420);
});

test('rejects empty, malformed, and invalid sequences', () => {
  assert.throws(() => createSequenceComposition(Array(16).fill(null)), MandolinChordError);
  assert.throws(() => createSequenceComposition([]), MandolinChordError);
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[0] = step('G');
  assert.throws(() => createSequenceComposition(steps, { velocity: 96.5 }), MandolinChordError);
  assert.throws(() => createSequenceComposition(steps, { repeats: 0 }), MandolinChordError);
  assert.throws(() => createSequenceComposition(steps, { durationBeats: 0.1 }), MandolinChordError);
});

test('per-step arpeggio directions stagger onsets without changing step positions', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[0] = { ...step('G'), arpeggio: 'up' };
  steps[4] = { ...step('D7'), arpeggio: 'down' };
  steps[8] = { ...step('Am7'), arpeggio: 'updown' };
  steps[12] = step('Fmaj7');
  const composition = createSequenceComposition(steps, { durationBeats: 1, gateRatio: 1 });

  assert.deepEqual([...composition.arpeggio.directions], ['up', 'down', 'updown', 'none']);
  assert.deepEqual(composition.markers.map((marker) => marker.tick), [0, 480, 960, 1440]);
  assert.equal(composition.sequenceTicks, 1920);
  assert.equal(composition.totalTicks, 1920);

  // G course (index 0): first in "up", last in "down", first in "updown".
  assert.deepEqual(
    composition.tracks[0].events.filter((event) => event.type === 'noteOn').map((event) => event.tick),
    [0, 768, 960, 1440],
  );
  // E course (index 3): last in "up", first in "down", middle of "updown".
  assert.deepEqual(
    composition.tracks[3].events.filter((event) => event.type === 'noteOn').map((event) => event.tick),
    [288, 480, 1164, 1440],
  );
  for (const track of composition.tracks) {
    const noteOns = track.events.filter((event) => event.type === 'noteOn');
    const noteOffs = track.events.filter((event) => event.type === 'noteOff');
    assert.equal(noteOffs.length, noteOns.length);
    assert.ok(track.events.every((event, index) => index === 0 || event.tick >= track.events[index - 1].tick));
  }
});

test('a long note value never pushes arpeggio events past the next chord', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[0] = { ...step('G'), arpeggio: 'up' };
  steps[1] = { ...step('D7'), arpeggio: 'updown' };
  steps[2] = { ...step('Am7'), arpeggio: 'down' };
  const composition = createSequenceComposition(steps, { durationBeats: 16, gateRatio: 1 });

  // Adjacent steps are 120 ticks apart, so every event of the first chord
  // (including its last release) must land before the second chord starts.
  composition.tracks.forEach((track, courseIndex) => {
    const firstChord = track.events.filter((event) => event.tick < 120);
    assert.deepEqual(firstChord.map((event) => event.tick), [courseIndex * 24, courseIndex * 24 + 24]);
  });
  assert.equal(composition.sequenceTicks, 1920);
});

test('rejects an invalid per-step arpeggio direction', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[0] = { ...step('G'), arpeggio: 'zigzag' };
  assert.throws(() => createSequenceComposition(steps), MandolinChordError);
});

test('sequence output is accepted by the Standard MIDI File encoder', () => {
  const steps = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
  steps[0] = step('G');
  steps[4] = step('D7');
  const bytes = encodeMidiFile(createSequenceComposition(steps));
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString('ascii'), 'MThd');
  const buffer = Buffer.from(bytes);
  assert.equal(buffer.readUInt16BE(8), 1);
  assert.equal(buffer.readUInt16BE(10), 5);
  assert.equal(buffer.readUInt16BE(12), 480);
});
