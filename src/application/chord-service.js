import { parseChord } from '../core/chord-parser.js';
import { generateVoicings } from '../core/mandolin-voicings.js';
import { createMidiComposition } from '../core/midi-composition.js';
import { encodeMidiFile } from '../core/midi-file.js';
import { createSequenceComposition } from '../core/sequence.js';
import { createAsciiTab, createMusicXml } from '../core/sheet-export.js';
import { MandolinChordError } from '../core/errors.js';

/**
 * Application boundary used by both the browser UI and a future native host.
 * UI state, Web Audio, downloads, and DAW APIs are deliberately absent here.
 */
export class ChordService {
  /**
   * @param {object} [ports]
   * @param {(symbol: string) => ReturnType<typeof parseChord>} [ports.parseChord]
   * @param {typeof generateVoicings} [ports.generateVoicings]
   * @param {typeof createMidiComposition} [ports.createMidiComposition]
   * @param {typeof encodeMidiFile} [ports.encodeMidiFile]
   * @param {typeof createSequenceComposition} [ports.createSequenceComposition]
   * @param {typeof createMusicXml} [ports.createMusicXml]
   * @param {typeof createAsciiTab} [ports.createAsciiTab]
   */
  constructor(ports = {}) {
    this.parseChord = ports.parseChord ?? parseChord;
    this.generateVoicings = ports.generateVoicings ?? generateVoicings;
    this.createMidiComposition = ports.createMidiComposition ?? createMidiComposition;
    this.createSequenceComposition = ports.createSequenceComposition ?? createSequenceComposition;
    this.encodeMidiFile = ports.encodeMidiFile ?? encodeMidiFile;
    this.createMusicXml = ports.createMusicXml ?? createMusicXml;
    this.createAsciiTab = ports.createAsciiTab ?? createAsciiTab;
  }

  /**
   * @param {{chordName: string, includeRoot: boolean, omitFifth?: boolean, bassTone?: 'any' | 'root' | 'third' | 'fifth', positionMode?: 'all' | 'open' | 'closed'}} request
   */
  generate(request) {
    const chord = this.parseChord(request.chordName);
    if (!request.includeRoot && chord.bass?.pitchClass === chord.root.pitchClass) {
      throw new MandolinChordError(
        'ROOTLESS_BASS_CONFLICT',
        'ルートなしでは、最低音にルートを指定するコードは演奏できません。',
        { symbol: chord.symbol, includeRoot: request.includeRoot, qualityLabel: chord.quality.label },
      );
    }
    const baseOptions = {
      includeRoot: request.includeRoot,
      omitFifth: Boolean(request.omitFifth && chord.quality.intervals.includes(7)),
      bassTone: request.bassTone ?? 'any',
      positionMode: request.positionMode ?? 'all',
    };

    /**
     * Five identifying tones cannot all sound on four courses. Try dropping
     * the root first, then the perfect fifth where one exists, and only when
     * the chord actually has more identifying tones than courses.
     */
    const identifyingTones = new Set(
      chord.quality.requiredIntervals.map((interval) => (chord.root.pitchClass + interval) % 12),
    ).size;
    /** @type {{options: typeof baseOptions, omissions: string[]}[]} */
    const attempts = [{ options: baseOptions, omissions: [] }];
    if (identifyingTones > 4) {
      const canOmitRoot = baseOptions.includeRoot
        && baseOptions.bassTone !== 'root'
        && chord.bass?.pitchClass !== chord.root.pitchClass;
      const canOmitFifth = chord.quality.intervals.includes(7)
        && !baseOptions.omitFifth
        && baseOptions.bassTone !== 'fifth';
      if (canOmitRoot) {
        attempts.push({ options: { ...baseOptions, includeRoot: false }, omissions: ['ルート'] });
      }
      if (canOmitFifth) {
        attempts.push({ options: { ...baseOptions, omitFifth: true }, omissions: ['5度'] });
      }
      if (canOmitRoot && canOmitFifth) {
        attempts.push({
          options: { ...baseOptions, includeRoot: false, omitFifth: true },
          omissions: ['ルート', '5度'],
        });
      }
    }

    /** @type {unknown} */
    let firstError = null;
    for (const attempt of attempts) {
      let result;
      try {
        result = this.generateVoicings(chord, attempt.options);
      } catch (error) {
        firstError ??= error;
        continue;
      }
      if (result.voicings.length > 0) {
        return {
          chord,
          options: result.options,
          voicings: result.voicings,
          autoOmissions: attempt.omissions,
        };
      }
      firstError ??= new MandolinChordError(
        'NO_VOICING',
        '条件に合うポジションが見つかりません。ルート音やポジションの条件を変えてください。',
        { symbol: chord.symbol, includeRoot: attempt.options.includeRoot, qualityLabel: chord.quality.label },
      );
    }

    if (firstError instanceof MandolinChordError) throw firstError;
    throw new MandolinChordError('NO_VOICING', '条件に合うポジションが見つかりません。', {
      symbol: chord.symbol,
      includeRoot: request.includeRoot,
      qualityLabel: chord.quality.label,
    });
  }

  /**
   * @param {ReturnType<ChordService['generate']>} generation
   * @param {string} voicingId
   * @param {{bpm: number, durationBeats: number, repeats: number, gateRatio?: number, arpeggioDirection?: 'none' | 'up' | 'down' | 'updown'}} timing
   */
  compose(generation, voicingId, timing) {
    const voicing = generation.voicings.find((candidate) => candidate.id === voicingId);
    if (!voicing) {
      throw new MandolinChordError('UNKNOWN_VOICING', '選択したポジションが見つかりません。');
    }
    return this.createMidiComposition(voicing, generation.chord, {
      ...timing,
      arpeggioDirection: timing.arpeggioDirection ?? 'none',
    });
  }

  /**
   * @param {{id: string, generation: ReturnType<ChordService['generate']>, voicingId: string}[]} slots
   * @param {readonly (string | null)[]} assignments
   * @param {{bpm: number, durationBeats: number, bars: number, repeats: number, gateRatio: number}} timing
   * @param {readonly ('none' | 'up' | 'down' | 'updown')[]} [arpeggioByStep] Resolved direction per step.
   */
  composeSequence(slots, assignments, timing, arpeggioByStep = []) {
    if (!Array.isArray(assignments)) {
      throw new MandolinChordError('INVALID_SEQUENCE', 'シーケンスはステップ配列で指定してください。');
    }
    const slotMap = new Map(slots.map((slot) => [slot.id, slot]));
    const steps = assignments.map((slotId, index) => {
      if (slotId === null) return null;
      const slot = slotMap.get(slotId);
      const voicing = slot?.generation?.voicings.find((candidate) => candidate.id === slot.voicingId);
      if (!slot || !voicing) {
        throw new MandolinChordError('INVALID_SEQUENCE_SLOT', 'シーケンスに未生成のコードが含まれています。', { slotId });
      }
      return {
        chord: slot.generation.chord,
        voicing,
        arpeggio: arpeggioByStep[index] ?? 'none',
      };
    });
    return this.createSequenceComposition(steps, timing);
  }

  /** @param {ReturnType<ChordService['composeSequence']>} composition */
  exportMusicXml(composition) {
    const safeTitle = composition.title.replace(/[^A-Za-z0-9#b+-]+/g, '_');
    return {
      content: this.createMusicXml(composition),
      filename: `chopline_${safeTitle}_${composition.bpm}bpm.musicxml`,
      mime: 'application/vnd.recordare.musicxml+xml',
    };
  }

  /** @param {ReturnType<ChordService['composeSequence']>} composition */
  exportTab(composition) {
    const safeTitle = composition.title.replace(/[^A-Za-z0-9#b+-]+/g, '_');
    return {
      content: this.createAsciiTab(composition),
      filename: `chopline_${safeTitle}_${composition.bpm}bpm.tab.txt`,
      mime: 'text/plain;charset=utf-8',
    };
  }

  /** @param {ReturnType<ChordService['composeSequence']>} composition */
  exportSequence(composition) {
    const bytes = this.encodeMidiFile(composition);
    return { bytes, filename: `mandolin-sequence_${composition.rootMode}_${composition.bpm}bpm.mid` };
  }

  /**
   * @param {ReturnType<ChordService['compose']>} composition
   * @param {ReturnType<ChordService['generate']>} generation
   */
  export(composition, generation) {
    const bytes = this.encodeMidiFile(composition);
    const rootMode = composition.rootMode;
    const safeSymbol = generation.chord.symbol.replace(/\//g, '_');
    const filename = `${safeSymbol}_${rootMode}_${composition.bpm}bpm.mid`;
    return { bytes, filename };
  }
}
