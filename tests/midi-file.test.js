import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChord } from '../src/core/chord-parser.js';
import { generateVoicings } from '../src/core/mandolin-voicings.js';
import { createMidiComposition } from '../src/core/midi-composition.js';
import { encodeMidiFile, encodeVlq } from '../src/core/midi-file.js';
import { MandolinChordError } from '../src/core/errors.js';

function readVlq(bytes, state) {
  let value = 0;
  let count = 0;
  while (true) {
    const byte = bytes[state.offset++];
    value = value * 128 + (byte & 0x7f);
    count += 1;
    if (!(byte & 0x80)) return value;
    assert.ok(count <= 4, 'VLQ must be at most four bytes');
  }
}

function readChunk(bytes, state) {
  const id = String.fromCharCode(...bytes.slice(state.offset, state.offset + 4));
  state.offset += 4;
  const length = bytes[state.offset] * 0x1000000
    + bytes[state.offset + 1] * 0x10000
    + bytes[state.offset + 2] * 0x100
    + bytes[state.offset + 3];
  state.offset += 4;
  const data = bytes.slice(state.offset, state.offset + length);
  state.offset += length;
  return { id, data };
}

function decodeMidi(bytes) {
  const state = { offset: 0 };
  const header = readChunk(bytes, state);
  assert.equal(header.id, 'MThd');
  assert.equal(header.data.length, 6);
  const format = header.data[0] * 256 + header.data[1];
  const trackCount = header.data[2] * 256 + header.data[3];
  const ppq = header.data[4] * 256 + header.data[5];
  const tracks = [];
  for (let index = 0; index < trackCount; index += 1) {
    const chunk = readChunk(bytes, state);
    assert.equal(chunk.id, 'MTrk');
    const trackState = { offset: 0 };
    const events = [];
    let tick = 0;
    while (trackState.offset < chunk.data.length) {
      tick += readVlq(chunk.data, trackState);
      const status = chunk.data[trackState.offset++];
      if (status === 0xff) {
        const type = chunk.data[trackState.offset++];
        const length = readVlq(chunk.data, trackState);
        const data = [...chunk.data.slice(trackState.offset, trackState.offset + length)];
        trackState.offset += length;
        events.push({ tick, status, type, data });
        if (type === 0x2f) break;
      } else {
        const data = [chunk.data[trackState.offset++], chunk.data[trackState.offset++]];
        events.push({ tick, status, data });
      }
    }
    assert.equal(trackState.offset, chunk.data.length);
    tracks.push({ events, endTick: tick });
  }
  assert.equal(state.offset, bytes.length);
  return { format, trackCount, ppq, tracks };
}

function fixture(symbol = 'G', timing = {}) {
  const chord = parseChord(symbol);
  const { voicings } = generateVoicings(chord, { includeRoot: true, limit: 1 });
  return createMidiComposition(voicings[0], chord, timing);
}

test('encodes VLQ boundary values according to the MIDI specification', () => {
  assert.deepEqual(encodeVlq(0), [0x00]);
  assert.deepEqual(encodeVlq(127), [0x7f]);
  assert.deepEqual(encodeVlq(128), [0x81, 0x00]);
  assert.deepEqual(encodeVlq(0x2000), [0xc0, 0x00]);
  assert.deepEqual(encodeVlq(0x0fffffff), [0xff, 0xff, 0xff, 0x7f]);
  assert.throws(() => encodeVlq(-1), MandolinChordError);
  assert.throws(() => encodeVlq(0x10000000), MandolinChordError);
});

test('writes a valid Format 1 file with conductor plus four course tracks', () => {
  const composition = fixture('G', { bpm: 120, durationBeats: 4, repeats: 1 });
  assert.equal(composition.rootMode, 'rooted');
  const decoded = decodeMidi(encodeMidiFile(composition));
  assert.equal(decoded.format, 1);
  assert.equal(decoded.trackCount, 5);
  assert.equal(decoded.ppq, 480);

  const conductor = decoded.tracks[0].events;
  const tempo = conductor.find((event) => event.type === 0x51);
  assert.deepEqual(tempo.data, [0x07, 0xa1, 0x20]);
  assert.ok(conductor.some((event) => event.type === 0x58));
  assert.ok(conductor.some((event) => event.type === 0x06));
  assert.equal(decoded.tracks[0].endTick, 1920);

  for (let course = 0; course < 4; course += 1) {
    const events = decoded.tracks[course + 1].events;
    const noteOn = events.find((event) => event.status === 0x90 + course);
    const noteOff = events.find((event) => event.status === 0x80 + course);
    assert.ok(noteOn);
    assert.ok(noteOff);
    assert.equal(noteOn.tick, 0);
    assert.equal(noteOff.tick, 1728);
    assert.equal(noteOn.data[0], composition.tracks[course].events[0].note);
    assert.equal(noteOn.data[1], 96);
    assert.equal(noteOff.data[1], 0);
  }
});

test('repeats without stuck notes and places note-off before same-tick note-on', () => {
  const composition = fixture('D7', { bpm: 140, durationBeats: 1, repeats: 2 });
  const decoded = decodeMidi(encodeMidiFile(composition));
  assert.equal(decoded.tracks[0].endTick, 960);
  for (let course = 0; course < 4; course += 1) {
    const channelEvents = decoded.tracks[course + 1].events.filter((event) => event.status !== 0xff);
    assert.deepEqual(channelEvents.map((event) => [event.tick, event.status]), [
      [0, 0x90 + course],
      [432, 0x80 + course],
      [480, 0x90 + course],
      [912, 0x80 + course],
    ]);
  }
});

test('supports long delta times and ends every track at totalTicks', () => {
  const composition = fixture('G', { bpm: 120, durationBeats: 16, repeats: 8 });
  const decoded = decodeMidi(encodeMidiFile(composition));
  assert.equal(composition.totalTicks, 61440);
  assert.ok(decoded.tracks.every((track) => track.endTick === 61440));
});

test('tempo conversion and timing validation are deterministic', () => {
  assert.equal(fixture('G', { bpm: 90 }).microsecondsPerQuarter, 666667);
  assert.equal(fixture('G', { bpm: 150 }).microsecondsPerQuarter, 400000);
  assert.throws(() => fixture('G', { bpm: 0 }), MandolinChordError);
  assert.throws(() => fixture('G', { repeats: 0 }), MandolinChordError);
  assert.throws(() => fixture('G', { durationBeats: 0.1 }), MandolinChordError);
});

test('rejects fractional and out-of-range velocity instead of coercing bytes', () => {
  for (const velocity of [96.5, 300, -1, Number.NaN]) {
    assert.throws(() => fixture('G', { velocity }), MandolinChordError);
  }

  const invalidVelocity = fixture('G');
  invalidVelocity.tracks[0].events[0].velocity = 300;
  assert.throws(() => encodeMidiFile(invalidVelocity), MandolinChordError);

  const fractionalVelocity = fixture('G');
  fractionalVelocity.tracks[0].events[0].velocity = 96.5;
  assert.throws(() => encodeMidiFile(fractionalVelocity), MandolinChordError);
});

test('rejects unknown MIDI event types instead of treating them as note-off', () => {
  const composition = fixture('G');
  composition.tracks[0].events[0].type = 'controlChange';
  assert.throws(() => encodeMidiFile(composition), MandolinChordError);
});

test('arpeggio staggers course onsets and keeps them inside the chord', () => {
  const composition = fixture('G', { durationBeats: 2, gateRatio: 1, arpeggioDirection: 'up' });
  assert.deepEqual([...composition.arpeggio.directions], ['up']);
  assert.deepEqual(composition.tracks.map((track) => track.events[0].tick), [0, 192, 384, 576]);
  for (const track of composition.tracks) {
    assert.equal(track.events[0].type, 'noteOn');
    assert.equal(track.events[1].type, 'noteOff');
    assert.ok(track.events[1].tick > track.events[0].tick);
  }
  const decoded = decodeMidi(encodeMidiFile(composition));
  const onsets = decoded.tracks.slice(1).map((track) => track.events.find((event) => event.status >= 0x90 && event.status <= 0x9f && event.data[1] > 0).tick);
  assert.deepEqual(onsets, [0, 192, 384, 576]);
});

test('rejects an unknown arpeggio direction', () => {
  assert.throws(() => fixture('G', { arpeggioDirection: 'sideways' }), MandolinChordError);
});
