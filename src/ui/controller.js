import { MandolinChordError } from '../core/errors.js';
import { selectionFromChord } from '../core/chord-builder.js';
import { recognizeChord } from '../core/chord-recognizer.js';
import { createCustomVoicing } from '../core/mandolin-voicings.js';
import { SEQUENCE_STEPS_PER_BAR } from '../core/sequence.js';
import { isArpeggioDirection } from '../core/arpeggio.js';

/**
 * Default pattern: the Japanese pop/bocador "royal road" (IVmaj7-V7-iii7-vi7)
 * progression in C. Known for a bittersweet, cute/emotional character.
 */
const DEFAULT_PROGRESSION = Object.freeze([
  { id: 'slot-1', chordName: 'Fmaj7' },
  { id: 'slot-2', chordName: 'G7' },
  { id: 'slot-3', chordName: 'Em7' },
  { id: 'slot-4', chordName: 'Am7' },
]);

const PATTERN_STEPS = Object.freeze({
  quarter: [0, 4, 8, 12],
  eighth: [0, 2, 4, 6, 8, 10, 12, 14],
  sixteenth: Array.from({ length: SEQUENCE_STEPS_PER_BAR }, (_, index) => index),
  offbeat: [2, 6, 10, 14],
});

/** @param {number} index */
function slotLetter(index) {
  return String.fromCharCode(65 + index);
}

export class ChordController {
  /**
   * @param {object} dependencies
   * @param {import('./view.js').ChordView} dependencies.view
   * @param {import('../application/chord-service.js').ChordService} dependencies.service
   * @param {import('../ports/audio-preview.js').AudioPreviewPort} dependencies.audio
   * @param {import('../ports/midi-file-sink.js').MidiFileSink} dependencies.midiSink
   * @param {import('../ports/sheet-data-sink.js').SheetDataSink} dependencies.sheetSink
   * @param {{copy(text: string): Promise<void>}} dependencies.clipboard
   */
  constructor({ view, service, audio, midiSink, sheetSink, clipboard }) {
    this.view = view;
    this.service = service;
    this.audio = audio;
    this.midiSink = midiSink;
    this.sheetSink = sheetSink;
    this.clipboard = clipboard;
    /** @type {{id: string, symbol: string, request: {chordName: string, includeRoot: boolean, omitFifth: boolean, bassTone: 'any' | 'root' | 'third' | 'fifth', positionMode: string}, generation: ReturnType<import('../application/chord-service.js').ChordService['generate']> | null, voicingId: string | null, customVoicing: import('../core/mandolin-voicings.js').Voicing | null, error: {message: string, symbol: string, qualityLabel: string} | null}[]} */
    this.slots = DEFAULT_PROGRESSION.map((slot) => ({
      id: slot.id,
      symbol: slot.chordName,
      request: {
        chordName: slot.chordName,
        includeRoot: true,
        omitFifth: false,
        bassTone: 'any',
        positionMode: 'all',
      },
      generation: null,
      voicingId: null,
      customVoicing: null,
      error: null,
    }));
    this.nextSlotNumber = DEFAULT_PROGRESSION.length + 1;
    this.activeSlotId = DEFAULT_PROGRESSION[0].id;
    /** @type {'single' | 'sequence'} */
    this.currentPage = 'single';
    this.bars = 1;
    /** @type {(string | null)[]} */
    this.assignments = Array(SEQUENCE_STEPS_PER_BAR).fill(null);
    const beatsInBar = SEQUENCE_STEPS_PER_BAR / 4;
    DEFAULT_PROGRESSION.forEach((slot, index) => {
      this.assignments[index * beatsInBar] = slot.id;
    });
    /** @type {'none' | 'up' | 'down' | 'updown'} */
    this.arpeggioDirection = 'none';
    /** @type {(string | null)[]} null means the step follows the global default. */
    this.stepArpeggio = Array(this.assignments.length).fill(null);
    /** @type {ReturnType<import('../application/chord-service.js').ChordService['generate']> | null} */
    this.generation = null;
    /** @type {string | null} */
    this.selectedId = null;
    /** @type {import('../core/midi-composition.js').MidiComposition | null} */
    this.composition = null;
    this.playing = false;
    /** @type {'sequence' | 'single' | null} */
    this.playbackMode = null;
    this.playbackToken = 0;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    this.playTimer = undefined;

    this.view.bind({
      refreshChord: () => this.refreshChord(),
      pageChange: (page) => this.handlePageChange(page),
      submit: () => this.submit(),
      tempoRange: () => this.handleTempoRange(),
      tempoNumber: () => this.handleTempoNumber(),
      timingChange: () => {
        this.stopPlayback();
        this.refreshTiming(true);
      },
      barsChange: () => this.handleBarsChange(),
      arpeggioChange: () => this.handleArpeggioChange(),
      stepArpeggioChange: (index, direction) => this.handleStepArpeggioChange(index, direction),
      voicingChange: (event) => this.handleVoicingChange(event),
      fretEdit: (stringIndex, fret) => this.handleFretEdit(stringIndex, fret),
      resetVoicing: () => this.resetVoicing(),
      preview: () => this.preview(),
      previewSingle: () => this.previewSingle(),
      mobilePreview: () => this.mobilePreview(),
      exportMidi: () => this.exportMidi(),
      exportMusicXml: () => this.exportSheet('musicxml'),
      exportTab: () => this.exportSheet('tab'),
      copyMidi: () => this.copyMidi(),
      slotAdd: () => this.addSlot(),
      slotRemove: (id) => this.removeSlot(id),
      slotSelect: (id) => this.selectAndAuditionSlot(id),
      stepToggle: (index) => this.toggleStep(index),
      patternChange: (preset) => this.applyPattern(preset),
      sequenceClear: () => this.clearSequence(),
    });
  }

  initialize() {
    for (const slot of this.slots) this.generateSlot(slot, slot.request);
    this.activateSlot(this.activeSlotId);
    this.view.setPage(this.currentPage);
  }

  /** @param {string} page */
  handlePageChange(page) {
    if (page !== 'single' && page !== 'sequence') return;
    this.stopPlayback();
    this.currentPage = page;
    this.view.setPage(page);
  }

  submit() {
    this.refreshChord();
    if (!this.composition && this.assignments.some(Boolean)) this.refreshTiming(true);
  }

  stopPlayback() {
    this.playbackToken += 1;
    this.playing = false;
    this.playbackMode = null;
    if (this.playTimer) clearTimeout(this.playTimer);
    this.playTimer = undefined;
    this.audio.stop();
    this.view.setPlaying(false);
  }

  /** @param {string} [id] */
  activeSlot(id = this.activeSlotId) {
    return this.slots.find((slot) => slot.id === id);
  }

  /** @param {string} id */
  activeSlotIndex(id) {
    return this.slots.findIndex((slot) => slot.id === id);
  }

  /** @param {number} index */
  effectiveArpeggio(index) {
    return this.stepArpeggio[index] ?? this.arpeggioDirection;
  }

  renderSequenceView() {
    this.view.renderSequence(this.slots, this.assignments, this.activeSlotId, {
      defaultDirection: this.arpeggioDirection,
      stepDirections: this.stepArpeggio,
    });
  }

  handleArpeggioChange() {
    const direction = this.view.readTiming().arpeggioDirection;
    if (!isArpeggioDirection(direction)) return;
    this.stopPlayback();
    this.arpeggioDirection = direction;
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  /**
   * @param {number} index
   * @param {string} direction
   */
  handleStepArpeggioChange(index, direction) {
    if (!Number.isInteger(index) || !this.assignments[index]) return;
    if (direction !== 'inherit' && !isArpeggioDirection(direction)) return;
    this.stopPlayback();
    this.stepArpeggio[index] = direction === 'inherit' ? null : direction;
    this.renderSequenceView();
    this.refreshTiming(false);
    return this.previewStep(index);
  }

  /**
   * @param {typeof this.slots[number]} slot
   * @param {{chordName: string, includeRoot: boolean, omitFifth: boolean, bassTone: 'any' | 'root' | 'third' | 'fifth', positionMode: string}} request
   */
  generateSlot(slot, request) {
    slot.request = { ...request };
    slot.customVoicing = null;
    try {
      const generation = this.service.generate(request);
      slot.generation = generation;
      slot.symbol = generation.chord.symbol;
      // Keep the slot's state in sync with any automatic omission so later
      // edits regenerate from the voicing the UI is actually showing.
      slot.request = {
        ...slot.request,
        includeRoot: generation.options.includeRoot,
        omitFifth: generation.options.omitFifth,
        bassTone: generation.options.bassTone,
        positionMode: generation.options.positionMode,
      };
      slot.voicingId = generation.voicings.some((voicing) => voicing.id === slot.voicingId)
        ? slot.voicingId
        : generation.voicings[0].id;
      slot.error = null;
      return true;
    } catch (error) {
      slot.generation = null;
      slot.voicingId = null;
      slot.error = {
        message: error instanceof Error ? error.message : 'コードを生成できませんでした。',
        symbol: error instanceof MandolinChordError && typeof error.details.symbol === 'string'
          ? error.details.symbol
          : request.chordName,
        qualityLabel: error instanceof MandolinChordError && typeof error.details.qualityLabel === 'string'
          ? error.details.qualityLabel
          : 'コードを確認してください',
      };
      // Keep the attempted chord in the UI so a failed generation never
      // silently reverts the selection to the previous chord.
      slot.symbol = slot.error.symbol;
      return false;
    }
  }

  syncActiveGeneration() {
    const slot = this.activeSlot();
    this.generation = slot?.generation ?? null;
    this.selectedId = slot?.voicingId ?? null;
  }

  renderActiveSlot() {
    const slot = this.activeSlot();
    if (!slot) return;
    const index = this.activeSlotIndex(slot.id);
    this.syncActiveGeneration();
    this.view.setSinglePreviewEnabled(Boolean(slot.generation && this.selectedId));
    this.view.setCustomMode(Boolean(slot.customVoicing));
    this.view.setActiveSlot(slotLetter(index));
    if (slot.symbol !== 'Custom') {
      try {
        this.view.setChordSelection(selectionFromChord(slot.symbol));
      } catch {
        // An unrepresentable symbol must not break rendering; keep the current selection.
      }
    }
    this.view.setChordOptions(slot.generation?.options ?? slot.request);
    this.view.setBuiltChord(slot.symbol);

    if (slot.generation && this.selectedId) {
      this.view.renderGeneration(slot.generation, this.selectedId);
      const selected = slot.generation.voicings.find((voicing) => voicing.id === this.selectedId);
      if (selected) this.view.renderSelection(selected);
    } else if (slot.error) {
      this.view.renderEmpty(slot.error.message, slot.error.symbol, slot.request.includeRoot, slot.request.omitFifth, slot.error.qualityLabel);
    }
  }

  refreshChord() {
    this.stopPlayback();
    const slot = this.activeSlot();
    if (!slot) return;
    let request = slot.request;
    try {
      request = this.view.readChordRequest();
      this.generateSlot(slot, request);
    } catch (error) {
      slot.generation = null;
      slot.voicingId = null;
      slot.error = {
        message: error instanceof Error ? error.message : 'コードを生成できませんでした。',
        symbol: request.chordName,
        qualityLabel: 'コードを確認してください',
      };
      slot.symbol = request.chordName;
    }
    this.renderActiveSlot();
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  /** @param {string} id */
  selectAndAuditionSlot(id) {
    if (!this.activeSlot(id)) return;
    this.activateSlot(id);
    return this.previewSingle();
  }

  /** @param {string} id */
  activateSlot(id) {
    if (!this.activeSlot(id)) return;
    this.stopPlayback();
    this.activeSlotId = id;
    this.renderActiveSlot();
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  addSlot() {
    if (this.slots.length >= 8) {
      this.view.showToast('コードスロットは最大8個です。', 'error');
      return;
    }
    const source = this.activeSlot();
    if (!source) return;
    const slot = {
      id: `slot-${this.nextSlotNumber++}`,
      symbol: source.symbol,
      request: { ...source.request },
      generation: null,
      voicingId: null,
      customVoicing: null,
      error: null,
    };
    this.slots.push(slot);
    this.generateSlot(slot, slot.request);
    this.activateSlot(slot.id);
  }

  /** @param {string} id */
  removeSlot(id) {
    if (this.slots.length <= 1) return;
    const index = this.activeSlotIndex(id);
    if (index < 0) return;
    this.stopPlayback();
    this.slots.splice(index, 1);
    this.assignments = this.assignments.map((slotId) => slotId === id ? null : slotId);
    this.stepArpeggio = this.assignments.map((_, index) => this.stepArpeggio[index] ?? null);
    if (this.activeSlotId === id) {
      this.activeSlotId = this.slots[Math.min(index, this.slots.length - 1)].id;
    }
    this.renderActiveSlot();
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  /** @param {number} stepIndex */
  toggleStep(stepIndex) {
    if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= this.assignments.length) return;
    this.stopPlayback();
    if (this.assignments[stepIndex] === this.activeSlotId) this.stepArpeggio[stepIndex] = null;
    this.assignments[stepIndex] = this.assignments[stepIndex] === this.activeSlotId ? null : this.activeSlotId;
    /** @type {HTMLSelectElement} */ (this.view.refs['pattern-preset']).value = 'custom';
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  handleBarsChange() {
    const bars = Number(/** @type {HTMLSelectElement} */ (this.view.refs['sequence-bars']).value);
    if (!Number.isInteger(bars) || bars < 1 || bars > 16) return;
    this.stopPlayback();
    this.bars = bars;
    const length = bars * SEQUENCE_STEPS_PER_BAR;
    if (length > this.assignments.length) {
      this.assignments.push(...Array(length - this.assignments.length).fill(null));
    } else if (length < this.assignments.length) {
      this.assignments = this.assignments.slice(0, length);
    }
    this.stepArpeggio = this.assignments.map((_, index) => this.stepArpeggio[index] ?? null);
    /** @type {HTMLSelectElement} */ (this.view.refs['pattern-preset']).value = 'custom';
    this.renderSequenceView();
    this.refreshTiming(true);
  }

  /** @param {string} preset */
  applyPattern(preset) {
    const indices = PATTERN_STEPS[preset];
    if (!indices) return;
    this.stopPlayback();
    this.assignments = Array(this.bars * SEQUENCE_STEPS_PER_BAR).fill(null);
    this.stepArpeggio = Array(this.assignments.length).fill(null);
    for (let bar = 0; bar < this.bars; bar += 1) {
      for (const index of indices) this.assignments[bar * SEQUENCE_STEPS_PER_BAR + index] = this.activeSlotId;
    }
    /** @type {HTMLSelectElement} */ (this.view.refs['pattern-preset']).value = 'custom';
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  clearSequence() {
    this.stopPlayback();
    this.assignments = Array(this.bars * SEQUENCE_STEPS_PER_BAR).fill(null);
    this.stepArpeggio = Array(this.assignments.length).fill(null);
    /** @type {HTMLSelectElement} */ (this.view.refs['pattern-preset']).value = 'custom';
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  refreshTiming(announceError = true) {
    const timing = this.view.readTiming();
    if (Number.isFinite(timing.bpm) && timing.bpm >= 20 && timing.bpm <= 300) {
      this.view.renderSingleTimingSummary(timing.bpm, timing.durationBeats, timing.gateRatio);
    }
    const usedIds = new Set(this.assignments.filter(Boolean));
    if (usedIds.size === 0) {
      this.composition = null;
      this.view.setActionsEnabled(false);
      this.view.renderSequenceIdle();
      return;
    }
    const usedSlots = this.slots.filter((slot) => usedIds.has(slot.id));
    try {
      this.composition = this.service.composeSequence(
        usedSlots,
        this.assignments,
        timing,
        this.assignments.map((_, index) => this.effectiveArpeggio(index)),
      );
      this.view.setTempo(timing.bpm);
      this.view.renderMidi(this.composition);
      this.view.setActionsEnabled(true);
    } catch (error) {
      this.composition = null;
      this.view.setActionsEnabled(false);
      const message = error instanceof Error ? error.message : 'シーケンスを生成できませんでした。';
      if (error instanceof MandolinChordError && error.code === 'INVALID_SEQUENCE_SLOT') {
        this.view.renderSequenceError(message);
        this.view.refs['midi-summary'].textContent = 'MIDIは未生成です';
        this.view.refs['midi-json'].textContent = '';
      } else {
        const tempoInvalid = !Number.isFinite(timing.bpm) || timing.bpm < 20 || timing.bpm > 300
          || (error instanceof MandolinChordError && error.details.name === 'テンポ');
        this.view.renderTimingError(message, tempoInvalid);
      }
      if (announceError) this.view.showToast(message, 'error');
    }
  }

  handleTempoRange() {
    const bpm = Number(/** @type {HTMLInputElement} */ (this.view.refs['tempo-range']).value);
    this.view.setTempo(bpm);
    this.stopPlayback();
    this.refreshTiming(false);
  }

  handleTempoNumber() {
    this.stopPlayback();
    this.refreshTiming(true);
  }

  /** @param {number} stringIndex @param {number} fret */
  handleFretEdit(stringIndex, fret) {
    const slot = this.activeSlot();
    if (!slot?.generation || !Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex > 3
        || !Number.isInteger(fret) || fret < 0 || fret > 24) return;
    const current = slot.customVoicing
      ?? slot.generation.voicings.find((voicing) => voicing.id === slot.voicingId);
    if (!current || current.frets[stringIndex] === fret) return;

    this.stopPlayback();
    const frets = [...current.frets];
    frets[stringIndex] = fret;
    const recognized = recognizeChord(
      frets.map((value, index) => [55, 62, 69, 76][index] + value),
      slot.generation.chord,
    );
    const chord = recognized ?? { ...slot.generation.chord, symbol: 'Custom' };
    const custom = createCustomVoicing(frets, chord);
    slot.customVoicing = custom;
    slot.symbol = chord.symbol;
    slot.request = {
      chordName: recognized?.symbol ?? slot.request.chordName,
      includeRoot: custom.rootIncluded,
      omitFifth: false,
      bassTone: 'any',
      positionMode: 'all',
    };
    slot.generation = {
      chord,
      options: { ...slot.generation.options, includeRoot: custom.rootIncluded, omitFifth: false, bassTone: 'any', positionMode: 'all' },
      voicings: [custom],
    };
    slot.voicingId = custom.id;
    slot.error = null;
    this.renderActiveSlot();
    this.renderSequenceView();
    this.refreshTiming(false);
    this.view.showToast(recognized ? `${recognized.symbol}として認識しました。` : 'Customボイシングとして保存しました。');
  }

  resetVoicing() {
    const slot = this.activeSlot();
    if (!slot) return;
    this.stopPlayback();
    slot.customVoicing = null;
    this.generateSlot(slot, slot.request);
    this.renderActiveSlot();
    this.renderSequenceView();
    this.refreshTiming(false);
  }

  /** @param {Event} event */
  handleVoicingChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.name !== 'voicing') return;
    const slot = this.activeSlot();
    if (!slot?.generation) return;
    this.stopPlayback();
    slot.voicingId = target.value;
    this.selectedId = target.value;
    const voicing = slot.generation.voicings.find((candidate) => candidate.id === this.selectedId);
    if (!voicing) return;
    this.view.refs['voicing-list'].querySelectorAll('.voicing-option').forEach((label) => {
      const input = label.querySelector('input');
      label.classList.toggle('is-selected', input?.value === this.selectedId);
    });
    this.view.renderSelection(voicing);
    this.refreshTiming(false);
  }

  mobilePreview() {
    if (this.currentPage === 'single') {
      if (!this.activeSlot()?.generation) {
        this.view.showToast('試聴できるコードを選択してください。', 'error');
        return;
      }
      return this.previewSingle();
    }
    if (!this.composition) {
      this.view.showToast('試聴できるシーケンスを配置してください。', 'error');
      return;
    }
    return this.preview();
  }

  async preview() {
    if (this.playing && this.playbackMode === 'sequence') {
      this.stopPlayback();
      return;
    }
    if (this.playing) this.stopPlayback();
    if (!this.composition) return;
    await this.playComposition(this.composition, 'sequence');
  }

  async previewSingle() {
    if (this.playing && this.playbackMode === 'single') {
      this.stopPlayback();
      return;
    }
    if (this.playing) this.stopPlayback();
    const slot = this.activeSlot();
    if (!slot?.generation || !slot.voicingId) return;
    try {
      const timing = this.view.readTiming();
      const composition = this.service.compose(slot.generation, slot.voicingId, {
        bpm: timing.bpm,
        durationBeats: timing.durationBeats,
        repeats: 1,
        gateRatio: timing.gateRatio,
        arpeggioDirection: this.arpeggioDirection,
      });
      await this.playComposition(composition, 'single');
    } catch (error) {
      this.view.showToast(error instanceof Error ? error.message : '単体コードを試聴できませんでした。', 'error');
    }
  }

  /** @param {number} index */
  async previewStep(index) {
    const slotId = this.assignments[index];
    const slot = slotId ? this.activeSlot(slotId) : null;
    if (!slot?.generation || !slot.voicingId) return;
    try {
      const timing = this.view.readTiming();
      const composition = this.service.compose(slot.generation, slot.voicingId, {
        bpm: timing.bpm,
        durationBeats: timing.durationBeats,
        repeats: 1,
        gateRatio: timing.gateRatio,
        arpeggioDirection: this.effectiveArpeggio(index),
      });
      await this.playComposition(composition, 'single');
    } catch (error) {
      this.view.showToast(error instanceof Error ? error.message : 'ステップを試聴できませんでした。', 'error');
    }
  }

  /** @param {import('../core/midi-composition.js').MidiComposition} composition @param {'sequence' | 'single'} mode */
  async playComposition(composition, mode) {
    this.stopPlayback();
    const playbackToken = this.playbackToken;
    this.playing = true;
    this.playbackMode = mode;
    this.view.setPlaying(true, mode);
    try {
      const durationSeconds = await this.audio.play(composition);
      if (playbackToken !== this.playbackToken) return;
      this.playTimer = setTimeout(() => this.stopPlayback(), durationSeconds * 1000 + 180);
    } catch (error) {
      this.stopPlayback();
      this.view.showToast(error instanceof Error ? error.message : '試聴を開始できませんでした。', 'error');
    }
  }

  sheetComposition() {
    if (this.currentPage === 'sequence') return this.composition;
    const slot = this.activeSlot();
    if (!slot?.generation || !slot.voicingId) return null;
    try {
      const timing = this.view.readTiming();
      return this.service.compose(slot.generation, slot.voicingId, {
        bpm: timing.bpm,
        durationBeats: timing.durationBeats,
        repeats: 1,
        gateRatio: timing.gateRatio,
        arpeggioDirection: this.arpeggioDirection,
      });
    } catch {
      return null;
    }
  }

  /** @param {'musicxml' | 'tab'} format */
  exportSheet(format) {
    const composition = this.sheetComposition();
    if (!composition) {
      this.view.showToast('楽譜を書き出すコードまたはシーケンスがありません。', 'error');
      return;
    }
    try {
      const output = format === 'musicxml'
        ? this.service.exportMusicXml(composition)
        : this.service.exportTab(composition);
      this.sheetSink.save(output.content, output.filename, output.mime);
      this.view.showToast(`${output.filename} を保存しました。`);
    } catch (error) {
      this.view.showToast(error instanceof Error ? error.message : '楽譜を書き出せませんでした。', 'error');
    }
  }

  exportMidi() {
    if (!this.composition) return;
    try {
      const output = this.service.exportSequence(this.composition);
      this.midiSink.save(output.bytes, output.filename);
      this.view.showToast(`${output.filename} を保存しました。`);
    } catch (error) {
      this.view.showToast(error instanceof Error ? error.message : 'MIDIを書き出せませんでした。', 'error');
    }
  }

  async copyMidi() {
    if (!this.composition) return;
    try {
      await this.clipboard.copy(JSON.stringify(this.composition, null, 2));
      this.view.showToast('MIDI情報をコピーしました。');
    } catch (error) {
      this.view.showToast(error instanceof Error ? error.message : 'コピーできませんでした。', 'error');
    }
  }
}
