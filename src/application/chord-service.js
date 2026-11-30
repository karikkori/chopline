import { parseChord } from '../core/chord-parser.js';
import { generateVoicings } from '../core/mandolin-voicings.js';
import { createMidiComposition } from '../core/midi-composition.js';
import { encodeMidiFile } from '../core/midi-file.js';
import { createSequenceComposition, SEQUENCE_STEP_COUNT } from '../core/sequence.js';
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
   */
  constructor(ports = {}) {
    this.parseChord = ports.parseChord ?? parseChord;
    this.generateVoicings = ports.generateVoicings ?? generateVoicings;
    this.createMidiComposition = ports.createMidiComposition ?? createMidiComposition;
    this.createSequenceComposition = ports.createSequenceComposition ?? createSequenceComposition;
    this.encodeMidiFile = ports.encodeMidiFile ?? encodeMidiFile;
  }

  /**
   * @param {{chordName: string, includeRoot: boolean, omitFifth?: boolean, positionMode?: 'all' | 'open' | 'closed'}} request
   */
  generate(request) {
    const chord = this.parseChord(request.chordName);
    const result = this.generateVoicings(chord, {
      includeRoot: request.includeRoot,
      omitFifth: Boolean(request.omitFifth && chord.quality.intervals.includes(7)),
      positionMode: request.positionMode ?? 'all',
    });

    if (result.voicings.length === 0) {
      const rootlessConflict = !request.includeRoot && chord.bass?.pitchClass === chord.root.pitchClass;
      throw new MandolinChordError(
        rootlessConflict ? 'ROOTLESS_BASS_CONFLICT' : 'NO_VOICING',
        rootlessConflict
          ? 'ルートなしでは、最低音にルートを指定するコードは演奏できません。'
          : '条件に合うポジションが見つかりません。ルート音やポジションの条件を変えてください。',
        { symbol: chord.symbol, includeRoot: request.includeRoot, qualityLabel: chord.quality.label },
      );
    }

    return {
      chord,
      options: result.options,
      voicings: result.voicings,
    };
  }

  /**
   * @param {ReturnType<ChordService['generate']>} generation
   * @param {string} voicingId
   * @param {{bpm: number, durationBeats: number, repeats: number}} timing
   */
  compose(generation, voicingId, timing) {
    const voicing = generation.voicings.find((candidate) => candidate.id === voicingId);
    if (!voicing) {
      throw new MandolinChordError('UNKNOWN_VOICING', '選択したポジションが見つかりません。');
    }
    return this.createMidiComposition(voicing, generation.chord, timing);
  }

  /**
   * @param {{id: string, generation: ReturnType<ChordService['generate']>, voicingId: string}[]} slots
   * @param {readonly (string | null)[]} assignments
   * @param {{bpm: number, durationBeats: number, repeats: number, gateRatio: number}} timing
   */
  composeSequence(slots, assignments, timing) {
    if (!Array.isArray(assignments) || assignments.length !== SEQUENCE_STEP_COUNT) {
      throw new MandolinChordError('INVALID_SEQUENCE', `シーケンスは${SEQUENCE_STEP_COUNT}ステップで指定してください。`);
    }
    const slotMap = new Map(slots.map((slot) => [slot.id, slot]));
    const steps = assignments.map((slotId) => {
      if (slotId === null) return null;
      const slot = slotMap.get(slotId);
      const voicing = slot?.generation?.voicings.find((candidate) => candidate.id === slot.voicingId);
      if (!slot || !voicing) {
        throw new MandolinChordError('INVALID_SEQUENCE_SLOT', 'シーケンスに未生成のコードが含まれています。', { slotId });
      }
      return { chord: slot.generation.chord, voicing };
    });
    return this.createSequenceComposition(steps, timing);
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
