import { CHORD_QUALITIES, parseChord } from './chord-parser.js';
import { pitchClassName } from './constants.js';
import { MandolinChordError } from './errors.js';

export const CHORD_BASES = Object.freeze([
  Object.freeze({ id: 'maj', label: 'メジャー' }),
  Object.freeze({ id: 'm', label: 'マイナー' }),
  Object.freeze({ id: 'dim', label: 'ディミニッシュ' }),
  Object.freeze({ id: 'aug', label: 'オーギュメント' }),
  Object.freeze({ id: 'sus2', label: 'サス2' }),
  Object.freeze({ id: 'sus4', label: 'サス4' }),
  Object.freeze({ id: '5', label: 'パワーコード' }),
]);

/** @type {Record<string, readonly {id: string, label: string, quality: string}[]>} */
export const CHORD_TENSIONS = Object.freeze({
  maj: Object.freeze([
    Object.freeze({ id: 'none', label: 'なし', quality: 'maj' }),
    Object.freeze({ id: '6', label: '6', quality: '6' }),
    Object.freeze({ id: '7', label: '7', quality: '7' }),
    Object.freeze({ id: 'maj7', label: 'maj7', quality: 'maj7' }),
    Object.freeze({ id: 'add9', label: 'add9', quality: 'add9' }),
    Object.freeze({ id: '9', label: '9', quality: '9' }),
    Object.freeze({ id: 'maj9', label: 'maj7(9)', quality: 'maj9' }),
    Object.freeze({ id: 'add11', label: 'add11', quality: 'add11' }),
    Object.freeze({ id: '11', label: '11', quality: '11' }),
    Object.freeze({ id: 'maj11', label: 'maj11', quality: 'maj11' }),
    Object.freeze({ id: '13', label: '13', quality: '13' }),
    Object.freeze({ id: 'maj13', label: 'maj13', quality: 'maj13' }),
    Object.freeze({ id: '7b9', label: '7(♭9)', quality: '7b9' }),
    Object.freeze({ id: '7#9', label: '7(♯9)', quality: '7#9' }),
    Object.freeze({ id: '7b5', label: '7(♭5)', quality: '7b5' }),
    Object.freeze({ id: '7#5', label: '7(♯5)', quality: '7#5' }),
    Object.freeze({ id: '7b13', label: '7(♭13)', quality: '7b13' }),
    Object.freeze({ id: '7#11', label: '7(♯11)', quality: '7#11' }),
    Object.freeze({ id: '9b5', label: '9(♭5)', quality: '9b5' }),
    Object.freeze({ id: '9#5', label: '9(♯5)', quality: '9#5' }),
    Object.freeze({ id: 'maj7#11', label: 'maj7(♯11)', quality: 'maj7#11' }),
  ]),
  m: Object.freeze([
    Object.freeze({ id: 'none', label: 'なし', quality: 'm' }),
    Object.freeze({ id: 'm6', label: 'm6', quality: 'm6' }),
    Object.freeze({ id: 'm7', label: 'm7', quality: 'm7' }),
    Object.freeze({ id: 'add9', label: 'madd9', quality: 'madd9' }),
    Object.freeze({ id: 'm9', label: 'm9', quality: 'm9' }),
    Object.freeze({ id: 'm7b5', label: 'm7♭5', quality: 'm7b5' }),
    Object.freeze({ id: 'madd11', label: 'm(add11)', quality: 'madd11' }),
    Object.freeze({ id: 'm11', label: 'm11', quality: 'm11' }),
    Object.freeze({ id: 'm13', label: 'm13', quality: 'm13' }),
    Object.freeze({ id: 'm7#11', label: 'm7(♯11)', quality: 'm7#11' }),
  ]),
  dim: Object.freeze([
    Object.freeze({ id: 'none', label: 'なし', quality: 'dim' }),
    Object.freeze({ id: 'dim7', label: 'dim7', quality: 'dim7' }),
  ]),
  aug: Object.freeze([
    Object.freeze({ id: 'none', label: 'なし', quality: 'aug' }),
    Object.freeze({ id: 'aug7', label: 'aug7', quality: 'aug7' }),
    Object.freeze({ id: 'augmaj7', label: 'augmaj7', quality: 'augmaj7' }),
    Object.freeze({ id: 'augadd9', label: 'augadd9', quality: 'augadd9' }),
    Object.freeze({ id: 'aug9', label: 'aug9', quality: 'aug9' }),
  ]),
  sus2: Object.freeze([
    Object.freeze({ id: 'none', label: 'なし', quality: 'sus2' }),
  ]),
  sus4: Object.freeze([
    Object.freeze({ id: 'none', label: 'なし', quality: 'sus4' }),
    Object.freeze({ id: '7sus4', label: '7sus4', quality: '7sus4' }),
  ]),
  5: Object.freeze([
    Object.freeze({ id: 'none', label: 'なし', quality: '5' }),
  ]),
});

const QUALITY_SELECTION = new Map();
for (const base of CHORD_BASES) {
  for (const tension of CHORD_TENSIONS[base.id]) {
    QUALITY_SELECTION.set(tension.quality, { base: base.id, tension: tension.id });
  }
}

/** @param {string} baseId */
export function getTensionOptions(baseId) {
  const options = CHORD_TENSIONS[baseId];
  if (!options) throw new MandolinChordError('INVALID_CHORD_BASE', 'コードのベース種別が不正です。', { baseId });
  return options;
}

/**
 * @param {string} root
 * @param {string} baseId
 * @param {string} tensionId
 */
export function buildChordSymbol(root, baseId, tensionId) {
  const tension = getTensionOptions(baseId).find((option) => option.id === tensionId);
  if (!tension) {
    throw new MandolinChordError('INVALID_CHORD_TENSION', '選択したテンションはベース種別と組み合わせられません。', { baseId, tensionId });
  }
  const quality = CHORD_QUALITIES.find((candidate) => candidate.id === tension.quality);
  const symbol = `${root}${quality.suffix}`;
  parseChord(symbol);
  return symbol;
}

/** @param {string} baseId @param {string} tensionId */
export function supportsFifthOmission(baseId, tensionId) {
  const tension = getTensionOptions(baseId).find((option) => option.id === tensionId);
  const quality = CHORD_QUALITIES.find((candidate) => candidate.id === tension?.quality);
  return Boolean(quality?.intervals.includes(7));
}

/** @param {string | ReturnType<typeof parseChord>} input */
export function selectionFromChord(input) {
  const chord = typeof input === 'string' ? parseChord(input) : input;
  const selection = QUALITY_SELECTION.get(chord.quality.id);
  if (!selection) {
    throw new MandolinChordError('UNSUPPORTED_CHORD_SELECTION', 'このコードは選択式UIに対応していません。', { symbol: chord.symbol });
  }
  return {
    root: pitchClassName(chord.root.pitchClass, false),
    base: selection.base,
    tension: selection.tension,
  };
}
