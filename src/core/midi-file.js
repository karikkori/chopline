import { MandolinChordError } from './errors.js';

const textEncoder = new TextEncoder();

/** @param {number} value */
function uint16(value) {
  return [(value >>> 8) & 0xff, value & 0xff];
}

/** @param {number} value */
function uint24(value) {
  return [(value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

/** @param {number} value */
function uint32(value) {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

/**
 * Standard MIDI variable-length quantity, maximum 0x0fffffff.
 * @param {number} value
 */
export function encodeVlq(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0x0fffffff) {
    throw new MandolinChordError('INVALID_MIDI_DELTA', 'MIDIのデルタタイムが範囲外です。', { value });
  }
  const bytes = [value & 0x7f];
  let remaining = value >>> 7;
  while (remaining > 0) {
    bytes.unshift((remaining & 0x7f) | 0x80);
    remaining >>>= 7;
  }
  return bytes;
}

/** @param {string} value */
function ascii(value) {
  return [...value].map((character) => character.charCodeAt(0) & 0xff);
}

/**
 * @param {number[]} parts
 */
function concatBytes(parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

/**
 * @param {number} type
 * @param {number[]} data
 */
function metaEvent(type, data) {
  return [0xff, type, ...encodeVlq(data.length), ...data];
}

/**
 * @param {{tick: number, bytes: number[], priority?: number}[]} events
 * @param {number} totalTicks
 */
function encodeTrack(events, totalTicks) {
  const sorted = events.map((event, order) => ({ ...event, order }))
    .sort((a, b) => a.tick - b.tick
      || (a.priority ?? 0) - (b.priority ?? 0)
      || a.order - b.order);

  /** @type {number[]} */
  const data = [];
  let previousTick = 0;
  for (const event of sorted) {
    if (!Number.isInteger(event.tick) || event.tick < previousTick || event.tick > totalTicks) {
      throw new MandolinChordError('INVALID_MIDI_EVENT', 'MIDIイベントの時刻が不正です。', { tick: event.tick });
    }
    data.push(...encodeVlq(event.tick - previousTick), ...event.bytes);
    previousTick = event.tick;
  }
  data.push(...encodeVlq(totalTicks - previousTick), 0xff, 0x2f, 0x00);
  return concatBytes([ascii('MTrk'), uint32(data.length), data]);
}

/**
 * Encodes a neutral MidiComposition as a Standard MIDI File (format 1).
 * Tempo and time signature live in the first, conductor track.
 *
 * @param {import('./midi-composition.js').MidiComposition} composition
 * @returns {Uint8Array}
 */
export function encodeMidiFile(composition) {
  if (composition.format !== 1 || !Number.isInteger(composition.ppq) || composition.ppq < 1 || composition.ppq > 0x7fff) {
    throw new MandolinChordError('INVALID_MIDI_COMPOSITION', 'Format 1と有効なPPQが必要です。');
  }
  if (!Number.isInteger(composition.totalTicks) || composition.totalTicks < 1) {
    throw new MandolinChordError('INVALID_MIDI_COMPOSITION', '総ティック数が不正です。');
  }
  if (composition.tracks.length > 16) {
    throw new MandolinChordError('INVALID_MIDI_COMPOSITION', 'トラック数は16以下にしてください。');
  }
  if (!Number.isInteger(composition.microsecondsPerQuarter)
      || composition.microsecondsPerQuarter < 1 || composition.microsecondsPerQuarter > 0xffffff) {
    throw new MandolinChordError('INVALID_MIDI_COMPOSITION', 'テンポ値がMIDIの範囲外です。');
  }
  if (!Number.isInteger(composition.timeSignature?.numerator)
      || composition.timeSignature.numerator < 1 || composition.timeSignature.numerator > 255
      || !Number.isInteger(Math.log2(composition.timeSignature?.denominator))) {
    throw new MandolinChordError('INVALID_MIDI_COMPOSITION', '拍子が不正です。');
  }

  /** @type {{tick: number, bytes: number[], priority?: number}[]} */
  const conductorEvents = [
    { tick: 0, bytes: metaEvent(0x51, uint24(composition.microsecondsPerQuarter)), priority: 0 },
    {
      tick: 0,
      bytes: metaEvent(0x58, [
        composition.timeSignature.numerator,
        Math.log2(composition.timeSignature.denominator),
        24,
        8,
      ]),
      priority: 1,
    },
  ];

  for (const marker of composition.markers) {
    conductorEvents.push({
      tick: marker.tick,
      bytes: metaEvent(0x06, [...textEncoder.encode(marker.text)]),
      priority: 2,
    });
  }

  const trackChunks = [
    encodeTrack(conductorEvents, composition.totalTicks),
    ...composition.tracks.map((track) => {
      if (!Number.isInteger(track.channel) || track.channel < 0 || track.channel > 15) {
        throw new MandolinChordError('INVALID_MIDI_COMPOSITION', 'MIDIチャンネルが範囲外です。');
      }
      const name = textEncoder.encode(track.name);
      /** @type {{tick: number, bytes: number[], priority?: number}[]} */
      const events = [{ tick: 0, bytes: metaEvent(0x03, [...name]), priority: -1 }];
      for (const event of track.events) {
        if (!Number.isInteger(event.note) || event.note < 0 || event.note > 127) {
          throw new MandolinChordError('INVALID_MIDI_COMPOSITION', 'MIDIノートが範囲外です。');
        }
        if (!Number.isInteger(event.velocity) || event.velocity < 0 || event.velocity > 127) {
          throw new MandolinChordError('INVALID_MIDI_COMPOSITION', 'MIDIベロシティは0～127の整数で指定してください。');
        }
        if (event.type !== 'noteOn' && event.type !== 'noteOff') {
          throw new MandolinChordError('INVALID_MIDI_COMPOSITION', 'MIDIイベント種別が不正です。');
        }
        const status = event.type === 'noteOn' ? 0x90 : 0x80;
        events.push({
          tick: event.tick,
          bytes: [status | track.channel, event.note, event.velocity],
          priority: event.type === 'noteOff' ? 0 : 1,
        });
      }
      return encodeTrack(events, composition.totalTicks);
    }),
  ];

  const header = concatBytes([
    ascii('MThd'),
    uint32(6),
    uint16(1),
    uint16(trackChunks.length),
    uint16(composition.ppq),
  ]);
  return concatBytes([header, ...trackChunks]);
}
