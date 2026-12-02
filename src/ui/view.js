import { renderFretboard } from './fretboard-diagram.js';
import { buildChordSymbol, getTensionOptions, selectionFromChord, supportsFifthOmission } from '../core/chord-builder.js';
import { SEQUENCE_STEPS_PER_BAR } from '../core/sequence.js';
import { ARPEGGIO_LABELS } from '../core/arpeggio.js';

const SLOT_COLORS = ['#e7b44a', '#9fc3af', '#9bb9c9', '#d6a08c', '#b8a8cf', '#d3c47f', '#8fb8b1', '#c3a17a'];

/** @param {string} tag @param {string} [className] @param {string} [text] */
function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** @param {number} index */
function slotLetter(index) {
  return String.fromCharCode(65 + index);
}

export class ChordView {
  constructor() {
    const ids = [
      'chord-form', 'chord-root', 'chord-base', 'chord-tension', 'built-chord',
      'active-slot-label', 'chord-error', 'position-mode', 'root-badge', 'fifth-badge', 'omit-fifth', 'bass-tone', 'fifth-option-hint',
      'tempo-range', 'tempo-number', 'tempo-output', 'tempo-error', 'gate-ratio',
      'gate-output', 'note-duration', 'arpeggio-direction', 'repeats', 'timing-summary', 'single-timing-summary', 'preview-button',
      'single-preview-button', 'export-button', 'export-musicxml-button', 'export-tab-button',
      'quality-label', 'chord-title', 'voicing-count', 'custom-badge', 'reset-voicing-button', 'chord-slots', 'add-slot-button',
      'pattern-preset', 'clear-sequence-button', 'sequence-bars', 'sequence-length-label',
      'sequence-rows', 'sequence-summary',
      'sequence-error', 'fretboard', 'position-title', 'note-strip', 'voicing-list',
      'midi-details', 'midi-summary', 'midi-description', 'midi-json',
      'copy-midi-button', 'toast', 'control-rail', 'control-rail-home', 'control-dialog',
      'control-dialog-content', 'control-dialog-close', 'close-control-sheet', 'done-control-sheet',
      'advanced-settings', 'mobile-edit-button', 'mobile-chord-label', 'mobile-preview-button',
      'mobile-save-button', 'save-dialog', 'mobile-save-midi', 'mobile-save-musicxml',
      'mobile-save-tab', 'mobile-save-cancel',
    ];
    /** @type {Record<string, HTMLElement>} */
    this.refs = {};
    for (const id of ids) {
      const found = document.getElementById(id);
      if (!found) throw new Error(`Required UI element not found: ${id}`);
      this.refs[id] = found;
    }
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    this.toastTimer = undefined;
    this.mobileMedia = matchMedia('(max-width: 780px)');
    this.handleMobileMediaChange = () => this.syncMobileControls();
    this.mobileMedia.addEventListener('change', this.handleMobileMediaChange);
    this.syncMobileControls();
  }

  syncMobileControls() {
    const mobile = this.mobileMedia.matches;
    const rail = this.refs['control-rail'];
    const home = this.refs['control-rail-home'];
    const content = this.refs['control-dialog-content'];
    const dialog = /** @type {HTMLDialogElement} */ (this.refs['control-dialog']);
    const saveDialog = /** @type {HTMLDialogElement} */ (this.refs['save-dialog']);
    const advanced = /** @type {HTMLDetailsElement} */ (this.refs['advanced-settings']);

    if (mobile) {
      if (rail.parentElement !== content) content.append(rail);
      home.hidden = true;
      advanced.open = false;
    } else {
      if (rail.parentElement !== home) home.append(rail);
      home.hidden = false;
      advanced.open = true;
      if (dialog.open) dialog.close();
      if (saveDialog.open) saveDialog.close();
    }
  }

  openControlSheet() {
    if (!this.mobileMedia.matches) return;
    /** @type {HTMLDialogElement} */ (this.refs['control-dialog']).showModal();
  }

  closeControlSheet() {
    /** @type {HTMLDialogElement} */ (this.refs['control-dialog']).close();
  }

  openSaveDialog() {
    if (!this.mobileMedia.matches) return;
    /** @type {HTMLDialogElement} */ (this.refs['save-dialog']).showModal();
  }

  closeSaveDialog() {
    /** @type {HTMLDialogElement} */ (this.refs['save-dialog']).close();
  }

  /** @param {Record<string, (...args: any[]) => void>} handlers */
  bind(handlers) {
    const refs = this.refs;
    document.querySelectorAll('.page-tab[data-page]').forEach((button) => {
      button.addEventListener('click', () => handlers.pageChange(button.getAttribute('data-page')));
    });
    refs['chord-form'].addEventListener('submit', (event) => {
      event.preventDefault();
      handlers.submit();
    });
    refs['chord-root'].addEventListener('change', handlers.refreshChord);
    refs['chord-base'].addEventListener('change', () => {
      this.renderTensionOptions(/** @type {HTMLSelectElement} */ (refs['chord-base']).value);
      handlers.refreshChord();
    });
    refs['chord-tension'].addEventListener('change', () => {
      this.updateFifthOmissionAvailability();
      handlers.refreshChord();
    });
    refs['chord-form'].querySelectorAll('input[name="rootMode"]').forEach((input) => {
      input.addEventListener('change', () => {
        this.updateBassToneAvailability();
        handlers.refreshChord();
      });
    });
    refs['bass-tone'].addEventListener('change', handlers.refreshChord);
    refs['omit-fifth'].addEventListener('change', handlers.refreshChord);
    refs['position-mode'].addEventListener('change', handlers.refreshChord);
    refs['tempo-range'].addEventListener('input', handlers.tempoRange);
    refs['tempo-number'].addEventListener('change', handlers.tempoNumber);
    refs['gate-ratio'].addEventListener('input', handlers.timingChange);
    refs['note-duration'].addEventListener('change', handlers.timingChange);
    refs['arpeggio-direction'].addEventListener('change', handlers.arpeggioChange);
    refs.repeats.addEventListener('change', handlers.timingChange);
    refs['sequence-bars'].addEventListener('change', handlers.barsChange);
    refs['preview-button'].addEventListener('click', handlers.preview);
    refs['single-preview-button'].addEventListener('click', handlers.previewSingle);
    refs['mobile-preview-button'].addEventListener('click', handlers.mobilePreview);
    refs['mobile-edit-button'].addEventListener('click', () => this.openControlSheet());
    refs['close-control-sheet'].addEventListener('click', () => this.closeControlSheet());
    refs['done-control-sheet'].addEventListener('click', () => this.closeControlSheet());
    refs['control-dialog-close'].addEventListener('click', () => this.closeControlSheet());
    refs['control-dialog'].addEventListener('click', (event) => {
      if (event.target === refs['control-dialog']) this.closeControlSheet();
    });
    refs['mobile-save-button'].addEventListener('click', () => this.openSaveDialog());
    refs['mobile-save-cancel'].addEventListener('click', () => this.closeSaveDialog());
    refs['export-button'].addEventListener('click', handlers.exportMidi);
    refs['export-musicxml-button'].addEventListener('click', handlers.exportMusicXml);
    refs['export-tab-button'].addEventListener('click', handlers.exportTab);
    refs['mobile-save-midi'].addEventListener('click', () => { handlers.exportMidi(); this.closeSaveDialog(); });
    refs['mobile-save-musicxml'].addEventListener('click', () => { handlers.exportMusicXml(); this.closeSaveDialog(); });
    refs['mobile-save-tab'].addEventListener('click', () => { handlers.exportTab(); this.closeSaveDialog(); });
    refs['copy-midi-button'].addEventListener('click', handlers.copyMidi);
    refs['voicing-list'].addEventListener('change', handlers.voicingChange);
    refs['reset-voicing-button'].addEventListener('click', handlers.resetVoicing);
    refs.fretboard.addEventListener('click', (event) => {
      const target = /** @type {Element} */ (event.target).closest('.fret-hit-area');
      if (!target) return;
      handlers.fretEdit(Number(target.getAttribute('data-string')), Number(target.getAttribute('data-fret')));
    });
    refs.fretboard.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = /** @type {Element} */ (event.target).closest('.fret-hit-area');
      if (!target) return;
      event.preventDefault();
      handlers.fretEdit(Number(target.getAttribute('data-string')), Number(target.getAttribute('data-fret')));
    });
    refs['add-slot-button'].addEventListener('click', handlers.slotAdd);
    refs['pattern-preset'].addEventListener('change', (event) => {
      handlers.patternChange(/** @type {HTMLSelectElement} */ (event.target).value);
    });
    refs['clear-sequence-button'].addEventListener('click', handlers.sequenceClear);

    refs['chord-slots'].addEventListener('click', (event) => {
      const target = /** @type {HTMLElement} */ (event.target).closest('[data-slot-action]');
      if (!target) return;
      const id = target.getAttribute('data-slot-id');
      if (!id) return;
      if (target.getAttribute('data-slot-action') === 'remove') handlers.slotRemove(id);
      else handlers.slotSelect(id);
    });

    refs['sequence-rows'].addEventListener('click', (event) => {
      if (/** @type {Element} */ (event.target).closest('[data-step-arpeggio]')) return;
      const target = /** @type {HTMLElement} */ (event.target).closest('[data-step]');
      if (!target) return;
      handlers.stepToggle(Number(target.getAttribute('data-step')));
    });

    refs['sequence-rows'].addEventListener('change', (event) => {
      const target = /** @type {HTMLElement} */ (event.target).closest('[data-step-arpeggio]');
      if (!target) return;
      handlers.stepArpeggioChange(
        Number(target.getAttribute('data-step-arpeggio')),
        /** @type {HTMLSelectElement} */ (target).value,
      );
    });

    refs['chord-form'].querySelectorAll('[data-chord]').forEach((button) => {
      button.addEventListener('click', () => {
        const symbol = button.getAttribute('data-chord') ?? 'G';
        this.setChordSelection(selectionFromChord(symbol));
        handlers.refreshChord();
      });
    });
  }

  readChordRequest() {
    const selected = this.refs['chord-form'].querySelector('input[name="rootMode"]:checked');
    return {
      chordName: buildChordSymbol(
        /** @type {HTMLSelectElement} */ (this.refs['chord-root']).value,
        /** @type {HTMLSelectElement} */ (this.refs['chord-base']).value,
        /** @type {HTMLSelectElement} */ (this.refs['chord-tension']).value,
      ),
      includeRoot: selected?.getAttribute('value') === 'include',
      omitFifth: /** @type {HTMLInputElement} */ (this.refs['omit-fifth']).checked,
      bassTone: /** @type {HTMLSelectElement} */ (this.refs['bass-tone']).value,
      positionMode: /** @type {HTMLSelectElement} */ (this.refs['position-mode']).value,
    };
  }

  readTiming() {
    return {
      bpm: Number(/** @type {HTMLInputElement} */ (this.refs['tempo-number']).value),
      durationBeats: Number(/** @type {HTMLSelectElement} */ (this.refs['note-duration']).value),
      bars: Number(/** @type {HTMLSelectElement} */ (this.refs['sequence-bars']).value),
      repeats: Number(/** @type {HTMLSelectElement} */ (this.refs.repeats).value),
      gateRatio: Number(/** @type {HTMLInputElement} */ (this.refs['gate-ratio']).value) / 100,
      arpeggioDirection: /** @type {HTMLSelectElement} */ (this.refs['arpeggio-direction']).value,
    };
  }

  /** @param {'single' | 'sequence'} page */
  setPage(page) {
    document.body.dataset.page = page;
    document.querySelectorAll('.page-tab').forEach((button) => {
      const active = button.getAttribute('data-page') === page;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-page-panel]').forEach((panel) => {
      panel.hidden = panel.getAttribute('data-page-panel') !== page;
    });
    this.refs['mobile-save-midi'].hidden = page !== 'sequence';
  }

  /** @param {number} bpm @param {number} durationBeats @param {number} gateRatio */
  renderSingleTimingSummary(bpm, durationBeats, gateRatio) {
    const seconds = durationBeats * 60 / bpm;
    this.refs['single-timing-summary'].textContent = `1音 ${seconds.toFixed(2)} 秒 ／ 発音 ${(seconds * gateRatio).toFixed(2)} 秒`;
  }

  /** @param {{root: string, base: string, tension: string}} selection */
  setChordSelection(selection) {
    /** @type {HTMLSelectElement} */ (this.refs['chord-root']).value = selection.root;
    /** @type {HTMLSelectElement} */ (this.refs['chord-base']).value = selection.base;
    this.renderTensionOptions(selection.base, selection.tension);
  }

  /** @param {string} baseId @param {string} [preferredTension] */
  renderTensionOptions(baseId, preferredTension = 'none') {
    const select = /** @type {HTMLSelectElement} */ (this.refs['chord-tension']);
    const options = getTensionOptions(baseId);
    select.replaceChildren();
    for (const option of options) {
      const node = element('option', '', option.label);
      node.value = option.id;
      select.append(node);
    }
    select.value = options.some((option) => option.id === preferredTension) ? preferredTension : 'none';
    this.updateFifthOmissionAvailability();
  }

  updateFifthOmissionAvailability() {
    const base = /** @type {HTMLSelectElement} */ (this.refs['chord-base']).value;
    const tension = /** @type {HTMLSelectElement} */ (this.refs['chord-tension']).value;
    const checkbox = /** @type {HTMLInputElement} */ (this.refs['omit-fifth']);
    const supported = supportsFifthOmission(base, tension);
    checkbox.disabled = !supported;
    if (!supported) checkbox.checked = false;
    this.refs['fifth-option-hint'].textContent = supported
      ? '選択中スロットに適用します。Cmaj7(9)ならC・E・B・Dを優先できます。'
      : 'このコードには通常の5度がないため、5度省略は選択できません。';
  }

  /** @param {{includeRoot: boolean, omitFifth?: boolean, bassTone?: string, positionMode: string}} options */
  setChordOptions(options) {
    const radio = /** @type {HTMLInputElement | null} */ (this.refs['chord-form'].querySelector(`input[name="rootMode"][value="${options.includeRoot ? 'include' : 'omit'}"]`));
    if (radio) radio.checked = true;
    /** @type {HTMLInputElement} */ (this.refs['omit-fifth']).checked = options.omitFifth ?? false;
    /** @type {HTMLSelectElement} */ (this.refs['bass-tone']).value = options.bassTone ?? 'any';
    /** @type {HTMLSelectElement} */ (this.refs['position-mode']).value = options.positionMode;
    this.updateBassToneAvailability();
    this.updateFifthOmissionAvailability();
  }

  updateBassToneAvailability() {
    const selectedRoot = this.refs['chord-form'].querySelector('input[name="rootMode"]:checked');
    const includeRoot = selectedRoot?.getAttribute('value') === 'include';
    const select = /** @type {HTMLSelectElement} */ (this.refs['bass-tone']);
    const rootOption = /** @type {HTMLOptionElement} */ (select.querySelector('option[value="root"]'));
    rootOption.disabled = !includeRoot;
    if (!includeRoot && select.value === 'root') select.value = 'any';
  }

  /** @param {string} label */
  setActiveSlot(label) {
    this.refs['active-slot-label'].textContent = `コードスロット ${label} を編集`;
  }

  /** @param {string} symbol */
  setBuiltChord(symbol) {
    this.refs['built-chord'].textContent = symbol;
    this.refs['mobile-chord-label'].textContent = symbol;
  }

  /** @param {boolean} active */
  setCustomMode(active) {
    this.refs['custom-badge'].hidden = !active;
    this.refs['reset-voicing-button'].hidden = !active;
  }

  /** @param {number} bpm */
  setTempo(bpm) {
    /** @type {HTMLInputElement} */ (this.refs['tempo-number']).value = String(bpm);
    /** @type {HTMLInputElement} */ (this.refs['tempo-range']).value = String(bpm);
    this.refs['tempo-output'].textContent = `${bpm} BPM`;
    this.setTempoError('');
  }

  /** @param {string} message */
  setTempoError(message) {
    this.refs['tempo-error'].textContent = message;
    const input = /** @type {HTMLInputElement} */ (this.refs['tempo-number']);
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  /** @param {string} message @param {boolean} [tempoInvalid] */
  renderTimingError(message, tempoInvalid = false) {
    this.setTempoError(tempoInvalid ? message : '');
    if (tempoInvalid) this.refs['tempo-output'].textContent = '— BPM';
    this.refs['timing-summary'].textContent = 'タイミングを確認してください';
    this.refs['single-timing-summary'].textContent = 'タイミングを確認してください';
    this.refs['midi-summary'].textContent = 'MIDIは未生成です';
    this.refs['midi-description'].textContent = 'テンポ・ゲート長・繰り返しを確認してください。';
    this.refs['midi-json'].textContent = '';
  }

  /** @param {number} bpm @param {number} repeats @param {number} [totalSeconds] @param {number} [bars] */
  renderTimingSummary(bpm, repeats, totalSeconds, bars = 1) {
    const barSeconds = 240_000 / bpm / 1000;
    const patternSeconds = barSeconds * bars;
    const actualTotal = totalSeconds ?? patternSeconds * repeats;
    this.refs['timing-summary'].textContent = `${bars}小節 ${patternSeconds.toFixed(2)} 秒 ／ 全体 ${actualTotal.toFixed(2)} 秒`;
  }

  /** @param {string} message */
  setChordError(message) {
    this.refs['chord-error'].textContent = message;
    const input = /** @type {HTMLSelectElement} */ (this.refs['chord-root']);
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  /**
   * @param {ReturnType<import('../application/chord-service.js').ChordService['generate']>} generation
   * @param {string} selectedId
   */
  renderGeneration(generation, selectedId) {
    this.setChordError('');
    this.setBuiltChord(generation.chord.symbol);
    this.refs['chord-title'].textContent = generation.chord.symbol;
    this.refs['quality-label'].textContent = generation.chord.quality.label;
    this.refs['root-badge'].textContent = generation.options.includeRoot ? 'ルートあり' : 'ルートなし';
    this.refs['root-badge'].classList.toggle('is-rootless', !generation.options.includeRoot);
    this.refs['fifth-badge'].hidden = !generation.options.omitFifth;
    this.refs['voicing-count'].textContent = `${generation.voicings.length}候補`;

    const list = this.refs['voicing-list'];
    list.replaceChildren();
    for (const voicing of generation.voicings) {
      const label = element('label', `voicing-option${voicing.id === selectedId ? ' is-selected' : ''}`);
      const radio = element('input');
      radio.type = 'radio';
      radio.name = 'voicing';
      radio.value = voicing.id;
      radio.checked = voicing.id === selectedId;

      const copy = element('span', 'voicing-copy');
      copy.append(element('span', 'voicing-position', voicing.position.label));
      const details = [
        voicing.notes.map((note) => note.name).join(' · '),
        `最低音 ${voicing.notes[0].name}`,
        voicing.rootIsBass ? 'ルート最低音' : '',
        voicing.omittedTones.length ? `${voicing.omittedTones.join('/')}省略` : '',
      ].filter(Boolean).join(' ／ ');
      copy.append(element('span', 'voicing-notes', details));

      const mini = element('span', 'mini-frets');
      mini.setAttribute('aria-hidden', 'true');
      for (const fret of voicing.frets) mini.append(element('span', '', fret === 0 ? 'o' : String(fret)));

      label.append(radio, copy, mini);
      list.append(label);
    }
  }

  /** @param {import('../core/mandolin-voicings.js').Voicing} voicing */
  renderSelection(voicing) {
    renderFretboard(/** @type {SVGSVGElement} */ (this.refs.fretboard), voicing);
    this.refs['position-title'].textContent = `${voicing.position.label} ／ ${voicing.frets.join(' · ')}`;

    const strip = this.refs['note-strip'];
    strip.replaceChildren();
    voicing.notes.forEach((note) => {
      const cell = element('div', `note-cell${note.isRoot ? ' is-root' : ''}`);
      cell.append(element('span', 'note-course', `${note.stringName}コース · Ch ${note.stringIndex + 1}`));
      cell.append(element('span', 'note-fret', note.fret === 0 ? '開放' : `${note.fret}F`));
      cell.append(element('span', 'note-name', `${note.name} · ${note.interval}`));
      strip.append(cell);
    });
  }

  /**
   * @param {{id: string, symbol: string}[]} slots
   * @param {readonly (string | null)[]} assignments
   * @param {string} activeSlotId
   * @param {{defaultDirection?: string, stepDirections?: readonly (string | null)[]}} [arpeggio]
   */
  renderSequence(slots, assignments, activeSlotId, arpeggio = {}) {
    this.refs['sequence-error'].textContent = '';
    const rows = this.refs['sequence-rows'];
    const scrollPositions = new Map();
    rows.querySelectorAll('.sequence-row-scroll').forEach((scroller, index) => {
      scrollPositions.set(scroller.getAttribute('data-bar') ?? String(index), scroller.scrollLeft);
    });
    const activeElement = document.activeElement;
    const focusedStep = activeElement instanceof Element && rows.contains(activeElement)
      ? activeElement.closest('[data-step]')?.getAttribute('data-step') ?? null
      : null;
    const focusedArpeggio = activeElement instanceof Element && rows.contains(activeElement)
      ? activeElement.closest('[data-step-arpeggio]')?.getAttribute('data-step-arpeggio') ?? null
      : null;
    const defaultDirection = arpeggio.defaultDirection ?? 'none';
    const stepDirections = arpeggio.stepDirections ?? [];
    const slotMap = new Map(slots.map((slot, index) => [slot.id, { slot, index }]));
    const strip = this.refs['chord-slots'];
    strip.replaceChildren();

    slots.forEach((slot, index) => {
      const letter = slotLetter(index);
      const chip = element('div', `slot-chip${slot.id === activeSlotId ? ' is-active' : ''}`);
      chip.style.setProperty('--slot-color', SLOT_COLORS[index % SLOT_COLORS.length]);
      const select = element('button', 'slot-button');
      select.type = 'button';
      select.dataset.slotAction = 'select';
      select.dataset.slotId = slot.id;
      select.setAttribute('aria-pressed', String(slot.id === activeSlotId));
      select.title = `スロット${letter} ${slot.symbol}を選択して試聴`;
      select.append(
        element('span', 'slot-letter', letter),
        element('span', 'slot-symbol', slot.symbol),
        element('span', 'slot-audition-icon', '▶'),
      );
      chip.append(select);
      if (slots.length > 1) {
        const remove = element('button', 'slot-remove');
        remove.type = 'button';
        remove.dataset.slotAction = 'remove';
        remove.dataset.slotId = slot.id;
        remove.setAttribute('aria-label', `スロット${letter}を削除`);
        remove.textContent = '×';
        chip.append(remove);
      }
      strip.append(chip);
    });

    const stepCount = assignments.length;
    const bars = Math.max(1, Math.round(stepCount / SEQUENCE_STEPS_PER_BAR));
    rows.replaceChildren();
    let activeSteps = 0;

    for (let bar = 0; bar < bars; bar += 1) {
      const row = element('div', 'sequence-row');
      const label = element('div', 'sequence-row-label', `${bar + 1}小節目`);
      const scroll = element('div', 'sequence-row-scroll');
      scroll.dataset.bar = String(bar);
      const grid = element('div', 'sequence-grid');
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', `${bar + 1}小節のステップ`);
      grid.style.minWidth = '880px';
      grid.style.gridTemplateColumns = `repeat(${SEQUENCE_STEPS_PER_BAR}, minmax(50px, 1fr))`;

      const beatRuler = element('div', 'beat-ruler');
      beatRuler.setAttribute('aria-hidden', 'true');
      beatRuler.style.minWidth = '880px';
      beatRuler.style.gridTemplateColumns = `repeat(${SEQUENCE_STEPS_PER_BAR}, 55px)`;
      for (let stepInBar = 0; stepInBar < SEQUENCE_STEPS_PER_BAR; stepInBar += 1) {
        const beat = Math.floor(stepInBar / 4);
        beatRuler.append(element('span', '', stepInBar % 4 === 0 ? `${bar + 1}.${beat + 1}` : ''));

        const stepIndex = bar * SEQUENCE_STEPS_PER_BAR + stepInBar;
        const slotId = assignments[stepIndex];
        const entry = slotId ? slotMap.get(slotId) : undefined;
        const cell = element('div', `sequence-step${entry ? ' is-active' : ''}${stepInBar === 0 ? ' is-bar-start' : ''}${stepInBar % 4 === 0 ? ' is-beat-start' : ''}`);
        if (entry) {
          activeSteps += 1;
          cell.style.setProperty('--slot-color', SLOT_COLORS[entry.index % SLOT_COLORS.length]);
        }
        const step = element('button', 'step-main');
        step.type = 'button';
        step.dataset.step = String(stepIndex);
        step.setAttribute('aria-pressed', String(Boolean(entry)));
        step.title = `${bar + 1}小節${stepInBar + 1}ステップ ${entry?.slot.symbol ?? '休符'}`;
        step.append(
          element('span', 'step-number', `${bar + 1}.${stepInBar + 1}`),
          element('span', 'step-slot', entry ? slotLetter(entry.index) : '—'),
          element('span', 'step-chord', entry?.slot.symbol ?? '休符'),
        );

        const arpeggioSelect = element('select', 'step-arpeggio');
        arpeggioSelect.dataset.stepArpeggio = String(stepIndex);
        arpeggioSelect.setAttribute('aria-label', `${bar + 1}小節${stepInBar + 1}ステップのアルペジオ`);
        for (const [value, label] of [
          ['inherit', '既定'],
          ['none', '同時'],
          ['up', '↑'],
          ['down', '↓'],
          ['updown', '↕'],
        ]) {
          const option = element('option', '', label);
          option.value = value;
          arpeggioSelect.append(option);
        }
        const override = stepDirections[stepIndex] ?? null;
        arpeggioSelect.value = override ?? 'inherit';
        arpeggioSelect.disabled = !entry;
        const effective = override ?? defaultDirection;
        arpeggioSelect.title = `アルペジオ ${ARPEGGIO_LABELS[effective] ?? '同時'}（${override ? 'ステップ個別' : '既定に従う'}）`;
        cell.append(step, arpeggioSelect);
        grid.append(cell);
      }

      scroll.append(grid, beatRuler);
      row.append(label, scroll);
      rows.append(row);
    }

    rows.querySelectorAll('.sequence-row-scroll').forEach((scroller) => {
      scroller.scrollLeft = scrollPositions.get(scroller.getAttribute('data-bar')) ?? 0;
    });
    if (focusedStep !== null) {
      rows.querySelector(`[data-step="${focusedStep}"]`)?.focus({ preventScroll: true });
    } else if (focusedArpeggio !== null) {
      rows.querySelector(`[data-step-arpeggio="${focusedArpeggio}"]`)?.focus({ preventScroll: true });
    }
    this.refs['sequence-length-label'].textContent = `16分音符 ／ 4/4 ／ ${bars}小節・${stepCount}ステップ`;
    this.refs['sequence-summary'].textContent = `${activeSteps}ステップ ／ ${bars}小節 ／ ${slots.length}コードスロット`;
    /** @type {HTMLButtonElement} */ (this.refs['add-slot-button']).disabled = slots.length >= 8;
  }

  /** @param {string} message */
  renderSequenceError(message) {
    this.refs['sequence-error'].textContent = message;
    this.refs['sequence-summary'].textContent = 'シーケンスを確認してください';
    this.refs['midi-summary'].textContent = 'MIDIは未生成です';
    this.refs['midi-description'].textContent = '未生成のコードがシーケンスに含まれています。';
    this.refs['midi-json'].textContent = '';
    this.refs['timing-summary'].textContent = 'シーケンスを確認してください';
  }

  renderSequenceIdle() {
    this.refs['sequence-error'].textContent = '';
    this.refs['sequence-summary'].textContent = 'ステップをクリックしてコードを配置してください';
    this.refs['midi-summary'].textContent = 'MIDIは未生成です';
    this.refs['midi-description'].textContent = 'シーケンサーにコードを配置してください。';
    this.refs['midi-json'].textContent = '';
    this.refs['timing-summary'].textContent = 'ステップを配置すると全体時間を表示します';
  }

  /** @param {import('../core/midi-composition.js').MidiComposition} composition */
  renderMidi(composition) {
    const seconds = composition.totalTicks * composition.microsecondsPerQuarter / composition.ppq / 1_000_000;
    const noteOnCount = composition.tracks.reduce(
      (sum, track) => sum + track.events.filter((event) => event.type === 'noteOn').length,
      0,
    );
    this.refs['sequence-error'].textContent = '';
    const arpeggio = (composition.arpeggio?.directions ?? [])
      .map((direction) => ARPEGGIO_LABELS[direction] ?? direction)
      .filter((label) => label !== '同時')
      .join(' / ');
    this.refs['midi-summary'].textContent = `${composition.bpm} BPM ／ ${composition.duration.beats}拍 ／ ${composition.sequenceBars ?? 1}小節 ／ ${composition.sequenceSteps ?? 1} steps ／ ${composition.totalTicks} ticks`;
    this.refs['midi-description'].textContent = `Format ${composition.format} · PPQ ${composition.ppq} · ゲート ${composition.duration.gateTicks} ticks · 全体 ${seconds.toFixed(2)}秒 · Note On ${noteOnCount}${arpeggio ? ` · アルペジオ ${arpeggio}` : ''}`;
    this.refs['midi-json'].textContent = JSON.stringify(composition, null, 2);
    /** @type {HTMLInputElement} */ (this.refs['gate-ratio']).value = String(Math.round(composition.duration.gateRatio * 100));
    this.refs['gate-output'].textContent = `${Math.round(composition.duration.gateRatio * 100)}%`;
    this.renderTimingSummary(composition.bpm, composition.repeats, seconds, composition.sequenceBars ?? 1);
    this.renderSingleTimingSummary(composition.bpm, composition.duration.beats, composition.duration.gateRatio);
  }

  /**
   * @param {string} message
   * @param {string} [symbol]
   * @param {boolean} [includeRoot]
   * @param {boolean} [omitFifth]
   * @param {string} [qualityLabel]
   */
  renderEmpty(message, symbol = '—', includeRoot = true, omitFifth = false, qualityLabel = 'コードを確認してください') {
    this.setChordError(message);
    this.setBuiltChord(symbol);
    this.refs['chord-title'].textContent = symbol;
    this.refs['quality-label'].textContent = qualityLabel;
    this.refs['root-badge'].textContent = includeRoot ? 'ルートあり' : 'ルートなし';
    this.refs['root-badge'].classList.toggle('is-rootless', !includeRoot);
    this.refs['fifth-badge'].hidden = !omitFifth;
    this.refs['voicing-count'].textContent = '候補なし';
    this.refs['position-title'].textContent = '—';
    this.refs.fretboard.replaceChildren();
    this.refs['note-strip'].replaceChildren();
    this.refs['voicing-list'].replaceChildren(element('p', 'empty-state', message));
  }

  /** @param {boolean} enabled */
  setActionsEnabled(enabled) {
    /** @type {HTMLButtonElement} */ (this.refs['preview-button']).disabled = !enabled;
    /** @type {HTMLButtonElement} */ (this.refs['export-button']).disabled = !enabled;
    /** @type {HTMLButtonElement} */ (this.refs['copy-midi-button']).disabled = !enabled;
  }

  /** @param {boolean} enabled */
  setSinglePreviewEnabled(enabled) {
    /** @type {HTMLButtonElement} */ (this.refs['single-preview-button']).disabled = !enabled;
  }

  /** @param {boolean} playing @param {'sequence' | 'single'} [mode] */
  setPlaying(playing, mode = 'sequence') {
    const update = (id, activeLabel, idleLabel) => {
      const button = /** @type {HTMLButtonElement} */ (this.refs[id]);
      button.classList.toggle('is-playing', playing);
      const label = button.querySelector('span');
      if (label) label.textContent = playing ? activeLabel : idleLabel;
    };
    if (mode === 'sequence' || !playing) update('preview-button', '停止する', '試聴する');
    if (mode === 'single' || !playing) update('single-preview-button', '停止する', 'このコードを試聴');
    update('mobile-preview-button', '停止', '試聴');
  }

  /** @param {string} message @param {'info' | 'error'} [type] */
  showToast(message, type = 'info') {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    const toast = this.refs.toast;
    toast.textContent = message;
    toast.classList.toggle('is-error', type === 'error');
    toast.classList.add('is-visible');
    this.toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
  }
}
