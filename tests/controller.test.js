import test from 'node:test';
import assert from 'node:assert/strict';
import { ChordController } from '../src/ui/controller.js';
import { ChordService } from '../src/application/chord-service.js';

function createView() {
  const calls = {
    tempoErrors: [],
    toasts: [],
    playing: [],
    actions: [],
    sequence: [],
  };
  const handlers = {};
  const view = {
    refs: {
      'tempo-range': { value: '120' },
      'pattern-preset': { value: 'custom' },
      'sequence-bars': { value: '1' },
      'midi-summary': { textContent: '' },
      'midi-json': { textContent: '' },
    },
    tempo: '120',
    gateRatio: 90,
    noteDuration: 2,
    arpeggioDirection: 'none',
    bars: 1,
    repeats: 1,
    chordName: 'G',
    includeRoot: true,
    omitFifth: false,
    bassTone: 'any',
    positionMode: 'all',
    calls,
    handlers,
    bind(value) { Object.assign(handlers, value); },
    readChordRequest() { return { chordName: view.chordName, includeRoot: view.includeRoot, omitFifth: view.omitFifth, bassTone: view.bassTone, positionMode: view.positionMode }; },
    readTiming() { return { bpm: Number(view.tempo), durationBeats: view.noteDuration, bars: view.bars, repeats: view.repeats, gateRatio: view.gateRatio / 100, arpeggioDirection: view.arpeggioDirection }; },
    renderSingleTimingSummary(bpm, durationBeats, gateRatio) { view.singleTiming = { bpm, durationBeats, gateRatio }; },
    setPage(page) { view.page = page; },
    setSinglePreviewEnabled(enabled) { view.singlePreviewEnabled = enabled; },
    setChordSelection(selection) { view.selection = selection; },
    setChordOptions(options) { view.options = options; },
    setActiveSlot(label) { view.activeSlotLabel = label; },
    setBuiltChord(symbol) { view.builtChord = symbol; },
    setCustomMode(active) { view.customMode = active; },
    renderGeneration(generation, selectedId) { view.generation = generation; view.selectedId = selectedId; },
    renderSelection() {},
    renderSequence(slots, assignments, activeSlotId) { calls.sequence.push({ slots: slots.map((slot) => slot.symbol), assignments: [...assignments], activeSlotId }); },
    renderSequenceIdle() { view.sequenceIdle = true; },
    renderSequenceError(message) { view.sequenceError = message; },
    renderMidi(composition) { view.composition = composition; },
    renderEmpty() {},
    setTempo(bpm) { view.tempo = String(bpm); },
    renderTimingError(message, tempoInvalid) { calls.tempoErrors.push({ message, tempoInvalid }); },
    setActionsEnabled(enabled) { calls.actions.push(enabled); },
    setPlaying(playing) { calls.playing.push(playing); },
    showToast(message, type) { calls.toasts.push({ message, type }); },
  };
  return view;
}

function createAudio() {
  const audio = {
    playCalls: [],
    stopCalls: 0,
    resolvePlay: null,
    play(composition) {
      audio.playCalls.push(composition);
      return new Promise((resolve) => { audio.resolvePlay = resolve; });
    },
    stop() { audio.stopCalls += 1; },
  };
  return audio;
}

function createController() {
  const view = createView();
  const audio = createAudio();
  const sheetSink = { saves: [], save(content, filename, mime) { this.saves.push({ content, filename, mime }); } };
  const controller = new ChordController({
    view,
    service: new ChordService(),
    audio,
    midiSink: { save() {} },
    sheetSink,
    clipboard: { async copy() {} },
  });
  controller.initialize();
  return { view, audio, sheetSink, controller };
}

test('initializes the cute/emo royal-road progression on four beats', () => {
  const { controller } = createController();
  assert.equal(controller.slots.length, 4);
  assert.deepEqual(controller.slots.map((slot) => slot.symbol), ['Fmaj7', 'G7', 'Em7', 'Am7']);
  assert.deepEqual(controller.assignments.filter(Boolean), ['slot-1', 'slot-2', 'slot-3', 'slot-4']);
  assert.equal(controller.composition.title, 'Fmaj7 > G7 > Em7 > Am7 / rooted');
  assert.equal(controller.composition.totalTicks, 2304);
  assert.equal(controller.composition.tracks[0].events.length, 8);
});

test('structured chord changes update the active slot and sequence', () => {
  const { view, controller } = createController();
  view.chordName = 'Am7';
  view.includeRoot = false;
  controller.refreshChord();
  assert.equal(controller.slots[0].symbol, 'Am7');
  assert.equal(controller.slots[0].generation.options.includeRoot, false);
  assert.equal(controller.composition.title, 'Am7 > G7 > Em7 / mixed');
  assert.equal(view.builtChord, 'Am7');
});

test('five-tone chords auto-omit the root and keep the attempted selection', () => {
  const { view, controller } = createController();
  view.chordName = 'C9b5';
  controller.refreshChord();
  assert.equal(controller.slots[0].symbol, 'C9b5');
  assert.equal(controller.slots[0].generation.options.includeRoot, false);
  assert.equal(controller.slots[0].request.includeRoot, false);
  assert.ok(controller.slots[0].generation.voicings.every((voicing) => !voicing.rootIncluded));
  assert.deepEqual(view.selection, { root: 'C', base: 'maj', tension: '9b5' });
  assert.equal(view.options.includeRoot, false);
  assert.equal(view.builtChord, 'C9b5');

  view.chordName = 'Caug9';
  controller.refreshChord();
  assert.equal(controller.slots[0].generation.options.includeRoot, false);
  assert.deepEqual(view.selection, { root: 'C', base: 'aug', tension: 'aug9' });

  view.chordName = 'Cadd9';
  controller.refreshChord();
  assert.equal(controller.slots[0].generation.chord.symbol, 'Cadd9');
  assert.equal(controller.slots[0].generation.options.includeRoot, true);
  assert.deepEqual(view.selection, { root: 'C', base: 'maj', tension: 'add9' });
});

test('fifth omission is stored per slot and applied to generated voicings', () => {
  const { view, controller } = createController();
  view.chordName = 'Cmaj7(9)';
  view.omitFifth = true;
  controller.refreshChord();
  assert.equal(controller.slots[0].generation.options.omitFifth, true);
  assert.ok(controller.slots[0].generation.voicings.every((voicing) => voicing.midiNotes.every((note) => note % 12 !== 7)));
});

test('bass tone is stored per slot and applied to generated voicings', () => {
  const { view, controller } = createController();
  view.bassTone = 'root';
  controller.refreshChord();
  assert.equal(controller.slots[0].request.bassTone, 'root');
  assert.ok(controller.slots[0].generation.voicings.every((voicing) => voicing.rootIsBass));
});

test('direct fret editing recognizes the new chord and can reset to generated voicings', () => {
  const { view, controller } = createController();
  view.chordName = 'G';
  view.includeRoot = true;
  view.omitFifth = false;
  view.bassTone = 'any';
  view.positionMode = 'all';
  controller.refreshChord();
  controller.handleFretEdit(3, 2);
  assert.equal(controller.slots[0].customVoicing.frets[3], 2);
  assert.equal(controller.slots[0].symbol, 'Gmaj7');
  assert.equal(view.customMode, true);
  assert.equal(controller.composition.title, 'Gmaj7 > G7 > Em7 > Am7 / rooted');

  controller.resetVoicing();
  assert.equal(controller.slots[0].customVoicing, null);
  assert.equal(controller.slots[0].symbol, 'Gmaj7');
  assert.equal(view.customMode, false);
  assert.ok(controller.slots[0].generation.voicings.length > 1);
});

test('step toggles, presets, and clear operate on the 16-step grid', () => {
  const { view, controller } = createController();
  controller.toggleStep(0);
  assert.equal(controller.assignments[0], null);
  controller.toggleStep(1);
  assert.equal(controller.assignments[1], 'slot-1');

  controller.applyPattern('eighth');
  assert.equal(controller.assignments.filter(Boolean).length, 8);
  assert.equal(view.refs['pattern-preset'].value, 'custom');

  controller.clearSequence();
  assert.equal(controller.assignments.filter(Boolean).length, 0);
  assert.equal(controller.composition, null);
  assert.equal(view.sequenceIdle, true);
});

test('clicking a colored slot selects and auditions that chord', async () => {
  const { view, audio, controller } = createController();
  const pending = view.handlers.slotSelect('slot-2');
  assert.equal(controller.activeSlotId, 'slot-2');
  assert.equal(audio.playCalls[0].title, 'G7 / rooted');
  controller.stopPlayback();
  audio.resolvePlay(1);
  await pending;
});

test('bar count resizes the grid and presets fill every bar', () => {
  const { view, controller } = createController();
  view.refs['sequence-bars'].value = '4';
  view.bars = 4;
  controller.handleBarsChange();
  assert.equal(controller.bars, 4);
  assert.equal(controller.assignments.length, 64);
  assert.equal(controller.composition.sequenceBars, 4);
  assert.equal(controller.composition.sequenceTicks, 7680);

  controller.applyPattern('quarter');
  assert.equal(controller.assignments.filter(Boolean).length, 16);
  assert.equal(controller.assignments[48], 'slot-1');
  controller.clearSequence();
  assert.equal(controller.assignments.length, 64);
});

test('adds and removes chord slots without leaving dangling step assignments', () => {
  const { controller } = createController();
  controller.addSlot();
  assert.equal(controller.slots.length, 5);
  const addedId = controller.activeSlotId;
  controller.toggleStep(2);
  assert.equal(controller.assignments[2], addedId);
  controller.removeSlot(addedId);
  assert.equal(controller.slots.length, 4);
  assert.equal(controller.assignments[2], null);
});

test('page switching stops playback without changing the sequence', () => {
  const { view, audio, controller } = createController();
  const composition = controller.composition;
  controller.handlePageChange('sequence');
  assert.equal(view.page, 'sequence');
  assert.equal(controller.currentPage, 'sequence');
  assert.equal(controller.composition, composition);
  assert.ok(audio.stopCalls >= 1);
});

test('sheet export uses the single chord on the single page and the sequence on the sequencer page', () => {
  const { sheetSink, controller } = createController();
  controller.exportSheet('musicxml');
  assert.match(sheetSink.saves[0].filename, /^chopline_Fmaj7_rooted_120bpm\.musicxml$/);
  assert.match(sheetSink.saves[0].content, /<work-title>Fmaj7 \/ rooted<\/work-title>/);

  controller.handlePageChange('sequence');
  controller.exportSheet('tab');
  assert.match(sheetSink.saves[1].filename, /^chopline_Fmaj7_G7_Em7_Am7_rooted_120bpm\.tab\.txt$/);
  assert.match(sheetSink.saves[1].content, /^Chopline — Fmaj7 > G7 > Em7 > Am7 \/ rooted/);
});

test('invalid tempo disables sequence export and exposes an error state', () => {
  const { view, controller } = createController();
  view.tempo = '';
  controller.refreshTiming(true);
  assert.equal(controller.composition, null);
  assert.equal(view.calls.actions.at(-1), false);
  assert.equal(view.calls.tempoErrors.at(-1).tempoInvalid, true);
  assert.equal(view.calls.toasts.at(-1).type, 'error');

  view.tempo = '300';
  controller.refreshTiming(true);
  assert.equal(controller.composition.bpm, 300);
  assert.equal(view.calls.actions.at(-1), true);
});

test('shared note value recomposes the sequence and extends its tail', () => {
  const { view, controller } = createController();
  view.noteDuration = 2;
  view.gateRatio = 100;
  controller.refreshTiming(false);
  assert.equal(controller.composition.duration.beats, 2);
  assert.equal(controller.composition.sequenceTicks, 1920);
  assert.equal(controller.composition.totalTicks, 2400);
});

test('single-chord preview uses the shared note value', async () => {
  const { view, audio, controller } = createController();
  view.gateRatio = 100;
  view.noteDuration = 8;
  const pending = controller.previewSingle();
  const composition = audio.playCalls[0];
  assert.equal(composition.title, 'Fmaj7 / rooted');
  assert.equal(composition.duration.beats, 8);
  assert.equal(composition.duration.gateTicks, 3840);
  assert.equal(composition.repeats, 1);
  assert.equal(composition.totalTicks, 3840);
  assert.equal(controller.playbackMode, 'single');
  controller.stopPlayback();
  audio.resolvePlay(8);
  await pending;
});

test('mobile preview follows the active page', async () => {
  const { view, audio, controller } = createController();
  const singlePending = view.handlers.mobilePreview();
  assert.equal(audio.playCalls[0].title, 'Fmaj7 / rooted');
  controller.stopPlayback();
  audio.resolvePlay(1);
  await singlePending;

  controller.handlePageChange('sequence');
  const sequencePending = view.handlers.mobilePreview();
  assert.equal(audio.playCalls[1].title, 'Fmaj7 > G7 > Em7 > Am7 / rooted');
  controller.stopPlayback();
  audio.resolvePlay(1);
  await sequencePending;
});

test('preview receives the exact sequence composition and cancellation ignores late completion', async () => {
  const { view, audio, controller } = createController();
  const composition = controller.composition;
  const pending = controller.preview();
  assert.equal(controller.playing, true);
  assert.equal(audio.playCalls[0], composition);
  controller.stopPlayback();
  audio.resolvePlay(2);
  await pending;
  assert.equal(controller.playing, false);
  assert.equal(controller.playTimer, undefined);
  assert.equal(view.calls.playing.at(-1), false);
});

test('global arpeggio applies to the sequence and single-chord preview', async () => {
  const { view, audio, controller } = createController();
  view.arpeggioDirection = 'up';
  view.handlers.arpeggioChange();
  assert.equal(controller.arpeggioDirection, 'up');
  assert.deepEqual([...controller.composition.arpeggio.directions], ['up']);
  // One chord per beat: the arpeggio fits in the 480-tick gap, not the 960-tick note value.
  assert.deepEqual(controller.composition.tracks.map((track) => track.events[0].tick), [0, 96, 192, 288]);

  const pending = controller.previewSingle();
  assert.deepEqual(audio.playCalls[0].tracks.map((track) => track.events[0].tick), [0, 192, 384, 576]);
  controller.stopPlayback();
  audio.resolvePlay(1);
  await pending;
});

test('steps can override or inherit the global arpeggio direction', async () => {
  const { view, audio, controller } = createController();
  view.arpeggioDirection = 'up';
  view.handlers.arpeggioChange();

  const pending = controller.handleStepArpeggioChange(4, 'down');
  assert.equal(controller.stepArpeggio[4], 'down');
  assert.deepEqual([...controller.composition.arpeggio.directions], ['up', 'down']);
  assert.ok(controller.composition.tracks[0].events.some((event) => event.tick === 768));
  controller.stopPlayback();
  audio.resolvePlay(1);
  await pending;

  view.arpeggioDirection = 'none';
  view.handlers.arpeggioChange();
  assert.deepEqual([...controller.composition.arpeggio.directions], ['none', 'down']);

  const reset = controller.handleStepArpeggioChange(4, 'inherit');
  assert.equal(controller.stepArpeggio[4], null);
  assert.deepEqual([...controller.composition.arpeggio.directions], ['none']);
  assert.equal(controller.composition.tracks[0].events[0].tick, 0);
  controller.stopPlayback();
  audio.resolvePlay(1);
  await reset;
});

test('clearing the sequence also clears per-step arpeggio overrides', () => {
  const { view, audio, controller } = createController();
  void controller.handleStepArpeggioChange(0, 'updown');
  controller.stopPlayback();
  audio.resolvePlay(1);
  view.handlers.sequenceClear();
  assert.ok(controller.stepArpeggio.every((value) => value === null));
  assert.equal(controller.composition, null);
});
