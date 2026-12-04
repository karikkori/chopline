import test from 'node:test';
import assert from 'node:assert/strict';
import { ChordService } from '../src/application/chord-service.js';
import { MandolinChordError } from '../src/core/errors.js';

test('orchestrates generation, composition, and MIDI export through one boundary', () => {
  const service = new ChordService();
  const generation = service.generate({ chordName: 'Am7', includeRoot: false, positionMode: 'all' });
  assert.ok(generation.voicings.length > 0);
  assert.ok(generation.voicings.every((voicing) => !voicing.rootIncluded));

  const composition = service.compose(generation, generation.voicings[0].id, {
    bpm: 132,
    durationBeats: 2,
    repeats: 4,
  });
  assert.equal(composition.bpm, 132);
  assert.equal(composition.rootMode, 'rootless');
  assert.equal(composition.totalTicks, 3840);
  assert.equal(composition.tracks.length, 4);

  const output = service.export(composition, generation);
  assert.equal(output.filename, 'Am7_rootless_132bpm.mid');
  assert.deepEqual([...output.bytes.slice(0, 4)], [0x4d, 0x54, 0x68, 0x64]);
});

test('auto-omits the root when five identifying tones cannot fit four courses', () => {
  const service = new ChordService();
  for (const symbol of ['C9b5', 'C9#5', 'Caug9']) {
    const generation = service.generate({ chordName: symbol, includeRoot: true });
    assert.equal(generation.options.includeRoot, false, symbol);
    assert.deepEqual(generation.autoOmissions, ['ルート'], symbol);
    assert.ok(generation.voicings.length > 0, symbol);
    assert.ok(generation.voicings.every((voicing) => !voicing.rootIncluded), symbol);
    const composition = service.compose(generation, generation.voicings[0].id, { durationBeats: 2 });
    assert.equal(composition.rootMode, 'rootless');
  }

  const normal = service.generate({ chordName: 'Cmaj7', includeRoot: true });
  assert.equal(normal.options.includeRoot, true);
  assert.deepEqual(normal.autoOmissions, []);
});

test('does not auto-omit the root when a bass tone explicitly requires it', () => {
  const service = new ChordService();
  assert.throws(
    () => service.generate({ chordName: 'C9b5', includeRoot: true, bassTone: 'root' }),
    MandolinChordError,
  );
});

test('reports an impossible rootless slash bass instead of changing the request', () => {
  const service = new ChordService();
  assert.throws(
    () => service.generate({ chordName: 'C/C', includeRoot: false }),
    (error) => error instanceof MandolinChordError && error.code === 'ROOTLESS_BASS_CONFLICT',
  );
});

test('composes and exports a multi-chord sequence through the application boundary', () => {
  const service = new ChordService();
  const makeSlot = (id, chordName, includeRoot) => {
    const generation = service.generate({ chordName, includeRoot });
    return { id, generation, voicingId: generation.voicings[0].id };
  };
  const slots = [makeSlot('a', 'G', true), makeSlot('b', 'Am7', false)];
  const assignments = Array(16).fill(null);
  [0, 4, 8, 12].forEach((index) => { assignments[index] = index < 8 ? 'a' : 'b'; });
  const composition = service.composeSequence(slots, assignments, { bpm: 110, repeats: 2, gateRatio: 0.8 });
  assert.equal(composition.rootMode, 'mixed');
  assert.equal(composition.totalTicks, 3840);
  const output = service.exportSequence(composition);
  assert.equal(output.filename, 'mandolin-sequence_mixed_110bpm.mid');
  assert.equal(Buffer.from(output.bytes.slice(0, 4)).toString('ascii'), 'MThd');
});

test('does not apply fifth omission to altered fifths', () => {
  const service = new ChordService();
  const generation = service.generate({ chordName: 'Caug', includeRoot: true, omitFifth: true });
  assert.equal(generation.options.omitFifth, false);
  assert.ok(generation.voicings.every((voicing) => voicing.midiNotes.some((note) => note % 12 === 8)));
});

test('exports MusicXML and ASCII TAB through the application boundary', () => {
  const service = new ChordService();
  const generation = service.generate({ chordName: 'G', includeRoot: true });
  const composition = service.compose(generation, generation.voicings[0].id, { bpm: 120, durationBeats: 4, repeats: 1 });
  const musicXml = service.exportMusicXml(composition);
  const tab = service.exportTab(composition);
  assert.match(musicXml.filename, /^chopline_G_rooted_120bpm\.musicxml$/);
  assert.match(musicXml.content, /<score-partwise version="4\.0">/);
  assert.match(tab.filename, /^chopline_G_rooted_120bpm\.tab\.txt$/);
  assert.match(tab.content, /^Chopline — G \/ rooted/);
});

test('passes arpeggio directions through the application boundary', () => {
  const service = new ChordService();
  const generation = service.generate({ chordName: 'G', includeRoot: true });
  const single = service.compose(generation, generation.voicings[0].id, {
    durationBeats: 2,
    arpeggioDirection: 'down',
  });
  assert.deepEqual([...single.arpeggio.directions], ['down']);
  assert.deepEqual(single.tracks.map((track) => track.events[0].tick), [576, 384, 192, 0]);

  const slots = [{ id: 'a', generation, voicingId: generation.voicings[0].id }];
  const assignments = Array(16).fill(null);
  [0, 4].forEach((index) => { assignments[index] = 'a'; });
  const sequence = service.composeSequence(
    slots,
    assignments,
    { durationBeats: 1 },
    ['up', 'none'],
  );
  assert.deepEqual([...sequence.arpeggio.directions], ['up', 'none']);
  assert.equal(sequence.tracks[0].events[0].tick, 0);
  assert.equal(sequence.tracks[0].events[2].tick, 480);
});

test('supports dependency injection for a future native host', () => {
  let parseCalls = 0;
  const service = new ChordService({
    parseChord: (symbol) => {
      parseCalls += 1;
      return new ChordService().parseChord(symbol);
    },
  });
  service.generate({ chordName: 'G', includeRoot: true });
  assert.equal(parseCalls, 1);
});
