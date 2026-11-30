/**
 * Small Karplus-Strong style preview. It renders the neutral MIDI event model
 * rather than a separate approximation: note-on ticks, note-off ticks, and
 * velocity all come from the composition. The doubled-course detune is only
 * a timbre choice; it does not change event timing.
 */
export class WebAudioPreview {
  constructor() {
    /** @type {AudioContext | null} */
    this.context = null;
    /** @type {GainNode | null} */
    this.master = null;
    /** @type {Set<AudioScheduledSourceNode>} */
    this.sources = new Set();
    this.playbackId = 0;
  }

  async ensureContext() {
    if (!this.context) {
      const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!AudioContextClass) throw new Error('このブラウザはWeb Audioに対応していません。');
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.master.gain.value = 0.42;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') await this.context.resume();
    return this.context;
  }

  stop() {
    this.playbackId += 1;
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // A source that already ended needs no further action.
      }
    }
    this.sources.clear();
  }

  /**
   * @param {AudioContext} context
   * @param {number} midiNote
   */
  createPluckBuffer(context, midiNote) {
    const sampleRate = context.sampleRate;
    const frequency = 440 * 2 ** ((midiNote - 69) / 12);
    const period = Math.max(2, Math.round(sampleRate / frequency));
    const length = Math.floor(sampleRate * 1.8);
    const buffer = context.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    for (let index = 0; index < period; index += 1) {
      data[index] = (Math.random() * 2 - 1) * 0.9;
    }
    for (let index = period; index < length; index += 1) {
      const previous = data[index - period];
      const next = data[index - period + 1] ?? previous;
      data[index] = 0.996 * 0.5 * (previous + next);
    }
    return buffer;
  }

  /**
   * @param {AudioContext} context
   * @param {AudioBuffer} buffer
   * @param {number} startTime
   * @param {number} duration
   * @param {number} gainValue
   * @param {number} playbackRate
   */
  schedulePluck(context, buffer, startTime, duration, gainValue, playbackRate) {
    const source = context.createBufferSource();
    const highpass = context.createBiquadFilter();
    const lowpass = context.createBiquadFilter();
    const gain = context.createGain();
    const panner = context.createStereoPanner();

    source.buffer = buffer;
    source.playbackRate.value = playbackRate;
    highpass.type = 'highpass';
    highpass.frequency.value = 1200;
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 7200;
    panner.pan.value = (playbackRate - 1) * 45;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainValue, startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.08);

    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(panner);
    panner.connect(this.master ?? context.destination);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    source.start(startTime);
    source.stop(startTime + duration + 0.11);
  }

  /**
   * @param {import('../core/midi-composition.js').MidiComposition} composition
   * @returns {Promise<number>}
   */
  async play(composition) {
    this.stop();
    const playbackId = this.playbackId;
    const context = await this.ensureContext();
    if (playbackId !== this.playbackId) return 0;

    const secondsPerTick = composition.microsecondsPerQuarter / composition.ppq / 1_000_000;
    const startTime = context.currentTime + 0.06;
    /** @type {Map<number, AudioBuffer>} */
    const buffers = new Map();

    for (const track of composition.tracks) {
      for (let index = 0; index < track.events.length; index += 1) {
        const event = track.events[index];
        if (event.type !== 'noteOn') continue;
        const noteOff = track.events.slice(index + 1)
          .find((candidate) => candidate.type === 'noteOff' && candidate.note === event.note && candidate.tick > event.tick);
        if (!noteOff) throw new Error('試聴用MIDIイベントにNote Offがありません。');

        if (!buffers.has(event.note)) buffers.set(event.note, this.createPluckBuffer(context, event.note));
        const buffer = buffers.get(event.note);
        const noteTime = startTime + event.tick * secondsPerTick;
        const duration = (noteOff.tick - event.tick) * secondsPerTick;
        const gainValue = 0.23 * (event.velocity / 127) ** 1.5;

        this.schedulePluck(context, buffer, noteTime, duration, gainValue, 1);
        // A quiet, slightly sharp second string suggests the doubled course.
        this.schedulePluck(context, buffer, noteTime, duration, gainValue * 0.28, 2 ** (4 / 1200));
      }
    }

    return composition.totalTicks * secondsPerTick;
  }
}
