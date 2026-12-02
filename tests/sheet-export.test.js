import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChord } from '../src/core/chord-parser.js';
import { generateVoicings } from '../src/core/mandolin-voicings.js';
import { createMidiComposition } from '../src/core/midi-composition.js';
import { createSequenceComposition } from '../src/core/sequence.js';
import { createAsciiTab, createMusicXml } from '../src/core/sheet-export.js';

function single(symbol = 'Cmaj7(9)', options = {}) {
  const chord = parseChord(symbol);
  const generation = generateVoicings(chord, { includeRoot: true, omitFifth: true, limit: 1 });
  return createMidiComposition(generation.voicings[0], chord, { bpm: 120, durationBeats: 4, repeats: 1, gateRatio: 1, ...options });
}

test('MusicXML contains standard pitch, duration, voice, and tablature data', () => {
  const xml = createMusicXml(single());
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<score-partwise version="4\.0">/);
  assert.match(xml, /<part-name>Mandolin \(G-D-A-E\)<\/part-name>/);
  assert.match(xml, /<words>Cmaj7\(9\)<\/words>/);
  assert.match(xml, /<pitch><step>C<\/step><octave>\d+<\/octave><\/pitch>/);
  assert.match(xml, /<pitch><step>E<\/step><octave>\d+<\/octave><\/pitch>/);
  assert.match(xml, /<pitch><step>B<\/step><octave>\d+<\/octave><\/pitch>/);
  assert.match(xml, /<pitch><step>D<\/step><octave>\d+<\/octave><\/pitch>/);
  assert.doesNotMatch(xml, /<pitch><step>G<\/step>/);
  assert.match(xml, /<technical><string>4<\/string><fret>\d+<\/fret><\/technical>/);
  assert.match(xml, /<voice>1<\/voice>/);
  assert.match(xml, /<duration>1920<\/duration>/);
});

test('MusicXML splits long notes across measures with ties', () => {
  const xml = createMusicXml(single('G', { durationBeats: 8 }));
  assert.equal((xml.match(/<measure number=/g) ?? []).length, 2);
  assert.match(xml, /<tie type="start"\/>/);
  assert.match(xml, /<tie type="stop"\/>/);
  assert.match(xml, /<tied type="start"\/>/);
  assert.match(xml, /<tied type="stop"\/>/);
});

test('MusicXML represents a multi-chord sequence with all four voices', () => {
  const makeStep = (symbol) => {
    const chord = parseChord(symbol);
    const generation = generateVoicings(chord, { includeRoot: true, limit: 1 });
    return { chord, voicing: generation.voicings[0] };
  };
  const steps = Array(16).fill(null);
  steps[0] = makeStep('G');
  steps[8] = makeStep('D7');
  const composition = createSequenceComposition(steps, { bpm: 110, durationBeats: 1, gateRatio: 0.8 });
  const xml = createMusicXml(composition);
  assert.match(xml, /<words>G<\/words>/);
  assert.match(xml, /<words>D7<\/words>/);
  for (const voice of [1, 2, 3, 4]) assert.match(xml, new RegExp(`<voice>${voice}<\\/voice>`));
  assert.match(xml, /<backup><duration>1920<\/duration><\/backup>/);
});

test('MusicXML keeps multi-bar measure structure and clean chord directions', () => {
  const makeStep = (symbol) => {
    const chord = parseChord(symbol);
    const generation = generateVoicings(chord, { includeRoot: true, limit: 1 });
    return { chord, voicing: generation.voicings[0] };
  };
  const steps = Array(32).fill(null);
  steps[0] = makeStep('G');
  steps[16] = makeStep('D7');
  const composition = createSequenceComposition(steps, { bars: 2, bpm: 120 });
  const xml = createMusicXml(composition);
  assert.equal((xml.match(/<measure number=/g) ?? []).length, 2);
  assert.match(xml, /<words>G<\/words>/);
  assert.match(xml, /<words>D7<\/words>/);
  assert.doesNotMatch(xml, /<words>0\d\.\d+:/);
});

test('arpeggio direction is annotated in sheet exports', () => {
  const xml = createMusicXml(single('G', { durationBeats: 2, arpeggioDirection: 'updown' }));
  assert.match(xml, /<words>アルペジオ 往復<\/words>/);
  const tab = createAsciiTab(single('G', { durationBeats: 2, arpeggioDirection: 'down' }));
  assert.match(tab, /^Arpeggio: 下行$/m);
  assert.doesNotMatch(createMusicXml(single()), /アルペジオ/);
});

test('ASCII TAB outputs four string lines, fret numbers, and chord names', () => {
  const tab = createAsciiTab(single());
  assert.match(tab, /^Chopline — Cmaj7\(9\) \/ rooted/);
  assert.match(tab, /Tempo: 120 BPM/);
  assert.match(tab, /^G \|/m);
  assert.match(tab, /^D \|/m);
  assert.match(tab, /^A \|/m);
  assert.match(tab, /^E \|/m);
  assert.match(tab, /Chords: Cmaj7\(9\)/);
  assert.doesNotMatch(tab, /G3-D4-A4-E5.*\n.*undefined/);
});
