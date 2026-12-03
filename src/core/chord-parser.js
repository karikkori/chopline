import { MandolinChordError } from './errors.js';

/**
 * requiredIntervals are protected from omission.
 * optionalIntervals may be omitted to prioritize identifying tones and position diversity.
 * Interval 14 is kept as 14 in the definition so its "9" identity stays clear.
 */
export const CHORD_QUALITIES = Object.freeze([
  { id: 'maj', suffix: '', label: 'メジャー', intervals: [0, 4, 7], requiredIntervals: [0, 4, 7], optionalIntervals: [], aliases: ['', 'maj', 'major'] },
  { id: 'm', suffix: 'm', label: 'マイナー', intervals: [0, 3, 7], requiredIntervals: [0, 3, 7], optionalIntervals: [], aliases: ['m', 'min', 'minor', '-'] },
  { id: 'dim', suffix: 'dim', label: 'ディミニッシュ', intervals: [0, 3, 6], requiredIntervals: [0, 3, 6], optionalIntervals: [], aliases: ['dim', 'o'] },
  { id: 'aug', suffix: 'aug', label: 'オーギュメント', intervals: [0, 4, 8], requiredIntervals: [0, 4, 8], optionalIntervals: [], aliases: ['aug', '+'] },
  { id: 'sus2', suffix: 'sus2', label: 'サス2', intervals: [0, 2, 7], requiredIntervals: [0, 2, 7], optionalIntervals: [], aliases: ['sus2'] },
  { id: 'sus4', suffix: 'sus4', label: 'サス4', intervals: [0, 5, 7], requiredIntervals: [0, 5, 7], optionalIntervals: [], aliases: ['sus4'] },
  { id: '5', suffix: '5', label: 'パワーコード', intervals: [0, 7], requiredIntervals: [0, 7], optionalIntervals: [], aliases: ['5'] },
  { id: '6', suffix: '6', label: 'メジャー6', intervals: [0, 4, 7, 9], requiredIntervals: [0, 4, 7, 9], optionalIntervals: [], aliases: ['6'] },
  { id: 'm6', suffix: 'm6', label: 'マイナー6', intervals: [0, 3, 7, 9], requiredIntervals: [0, 3, 7, 9], optionalIntervals: [], aliases: ['m6', 'min6', 'minor6'] },
  { id: '7', suffix: '7', label: 'ドミナント7', intervals: [0, 4, 7, 10], requiredIntervals: [0, 4, 10], optionalIntervals: [7], aliases: ['7', 'dom7'] },
  { id: 'maj7', suffix: 'maj7', label: 'メジャー7', intervals: [0, 4, 7, 11], requiredIntervals: [0, 4, 7, 11], optionalIntervals: [], aliases: ['maj7', 'major7', 'Δ7', 'triangle7'] },
  { id: 'm7', suffix: 'm7', label: 'マイナー7', intervals: [0, 3, 7, 10], requiredIntervals: [0, 3, 7, 10], optionalIntervals: [], aliases: ['m7', 'min7', 'minor7'] },
  { id: 'm7b5', suffix: 'm7b5', label: 'ハーフディミニッシュ', intervals: [0, 3, 6, 10], requiredIntervals: [0, 3, 6, 10], optionalIntervals: [], aliases: ['m7b5', 'min7b5', 'minor7b5', 'ø', 'ø7', 'halfdim', 'halfdim7'] },
  { id: 'dim7', suffix: 'dim7', label: 'ディミニッシュ7', intervals: [0, 3, 6, 9], requiredIntervals: [0, 3, 6, 9], optionalIntervals: [], aliases: ['dim7', 'o7', '°7'] },
  { id: 'add9', suffix: 'add9', label: 'アド9', intervals: [0, 4, 7, 14], requiredIntervals: [0, 4, 7, 14], optionalIntervals: [], aliases: ['add9'] },
  { id: 'madd9', suffix: 'madd9', label: 'マイナー・アド9', intervals: [0, 3, 7, 14], requiredIntervals: [0, 3, 7, 14], optionalIntervals: [], aliases: ['madd9', 'minadd9', 'minoradd9'] },
  { id: '9', suffix: '9', label: 'ドミナント9', intervals: [0, 4, 7, 10, 14], requiredIntervals: [0, 4, 10, 14], optionalIntervals: [7], aliases: ['9'] },
  { id: 'm9', suffix: 'm9', label: 'マイナー9', intervals: [0, 3, 7, 10, 14], requiredIntervals: [0, 3, 10, 14], optionalIntervals: [7], aliases: ['m9', 'min9', 'minor9'] },
  { id: 'maj9', suffix: 'maj7(9)', label: 'メジャー7(9)', intervals: [0, 4, 7, 11, 14], requiredIntervals: [0, 4, 11, 14], optionalIntervals: [7], aliases: ['maj9', 'maj7(9)', 'maj79', 'major9', 'M9'] },
  { id: '7sus4', suffix: '7sus4', label: '7サス4', intervals: [0, 5, 7, 10], requiredIntervals: [0, 5, 10], optionalIntervals: [7], aliases: ['7sus4', 'dom7sus4'] },
  { id: 'add11', suffix: 'add11', label: 'アド11', intervals: [0, 4, 5, 7], requiredIntervals: [0, 4, 5, 7], optionalIntervals: [], aliases: ['add11'] },
  { id: 'madd11', suffix: 'madd11', label: 'マイナー・アド11', intervals: [0, 3, 5, 7], requiredIntervals: [0, 3, 5, 7], optionalIntervals: [], aliases: ['madd11', 'minadd11', 'minoradd11'] },
  { id: '11', suffix: '11', label: 'ドミナント11', intervals: [0, 4, 7, 10, 14, 5], requiredIntervals: [0, 4, 10, 5], optionalIntervals: [7, 14], aliases: ['11'] },
  { id: 'm11', suffix: 'm11', label: 'マイナー11', intervals: [0, 3, 7, 10, 14, 5], requiredIntervals: [0, 3, 10, 5], optionalIntervals: [7, 14], aliases: ['m11', 'min11', 'minor11'] },
  { id: 'maj11', suffix: 'maj11', label: 'メジャー11', intervals: [0, 4, 7, 11, 14, 5], requiredIntervals: [0, 4, 11, 5], optionalIntervals: [7, 14], aliases: ['maj11', 'major11', 'M11'] },
  { id: '13', suffix: '13', label: 'ドミナント13', intervals: [0, 4, 7, 10, 21, 14], requiredIntervals: [0, 4, 10, 21], optionalIntervals: [7, 14], aliases: ['13'] },
  { id: 'm13', suffix: 'm13', label: 'マイナー13', intervals: [0, 3, 7, 10, 21, 14], requiredIntervals: [0, 3, 10, 21], optionalIntervals: [7, 14], aliases: ['m13', 'min13', 'minor13'] },
  { id: 'maj13', suffix: 'maj13', label: 'メジャー13', intervals: [0, 4, 7, 11, 21, 14], requiredIntervals: [0, 4, 11, 21], optionalIntervals: [7, 14], aliases: ['maj13', 'major13', 'M13'] },
  { id: '7b9', suffix: '7b9', label: '7♭9', intervals: [0, 4, 7, 10, 13], requiredIntervals: [0, 4, 10, 13], optionalIntervals: [7], aliases: ['7b9', '7(b9)'] },
  { id: '7#9', suffix: '7#9', label: '7♯9', intervals: [0, 4, 7, 10, 15], requiredIntervals: [0, 4, 10, 15], optionalIntervals: [7], aliases: ['7#9', '7(#9)'] },
  { id: '7b5', suffix: '7b5', label: '7♭5', intervals: [0, 4, 6, 10], requiredIntervals: [0, 4, 6, 10], optionalIntervals: [], aliases: ['7b5', '7(b5)'] },
  { id: '7#5', suffix: '7#5', label: '7♯5', intervals: [0, 4, 8, 10], requiredIntervals: [0, 4, 8, 10], optionalIntervals: [], aliases: ['7#5', '7(#5)', '7+'] },
  { id: '7b13', suffix: '7b13', label: '7♭13', intervals: [0, 4, 7, 10, 20], requiredIntervals: [0, 4, 10, 20], optionalIntervals: [7], aliases: ['7b13', '7(b13)'] },
  { id: '7#11', suffix: '7#11', label: '7♯11', intervals: [0, 4, 7, 10, 18], requiredIntervals: [0, 4, 10, 18], optionalIntervals: [7], aliases: ['7#11', '7(#11)'] },
  { id: '9b5', suffix: '9b5', label: '9♭5', intervals: [0, 4, 6, 10, 14], requiredIntervals: [0, 4, 6, 10, 14], optionalIntervals: [], aliases: ['9b5', '9(b5)'] },
  { id: '9#5', suffix: '9#5', label: '9♯5', intervals: [0, 4, 8, 10, 14], requiredIntervals: [0, 4, 8, 10, 14], optionalIntervals: [], aliases: ['9#5', '9(#5)'] },
  { id: 'aug7', suffix: 'aug7', label: 'オーギュメント7', intervals: [0, 4, 8, 10], requiredIntervals: [0, 4, 8, 10], optionalIntervals: [], aliases: ['aug7', '+7', '7+'] },
  { id: 'augmaj7', suffix: 'augmaj7', label: 'オーギュメント・メジャー7', intervals: [0, 4, 8, 11], requiredIntervals: [0, 4, 8, 11], optionalIntervals: [], aliases: ['augmaj7', '+maj7', 'maj7+', 'maj7#5'] },
  { id: 'augadd9', suffix: 'augadd9', label: 'オーギュメント・アド9', intervals: [0, 4, 8, 14], requiredIntervals: [0, 4, 8, 14], optionalIntervals: [], aliases: ['augadd9', '+add9'] },
  { id: 'aug9', suffix: 'aug9', label: 'オーギュメント9', intervals: [0, 4, 8, 10, 14], requiredIntervals: [0, 4, 8, 10, 14], optionalIntervals: [], aliases: ['aug9', '+9'] },
  { id: 'maj7#11', suffix: 'maj7#11', label: 'メジャー7♯11', intervals: [0, 4, 7, 11, 18], requiredIntervals: [0, 4, 11, 18], optionalIntervals: [7], aliases: ['maj7#11', 'maj7(#11)'] },
  { id: 'm7#11', suffix: 'm7#11', label: 'マイナー7♯11', intervals: [0, 3, 7, 10, 18], requiredIntervals: [0, 3, 10, 18], optionalIntervals: [7], aliases: ['m7#11', 'm7(#11)'] },
]);

const QUALITY_BY_ID = new Map(CHORD_QUALITIES.map((quality) => [quality.id, quality]));
const QUALITY_ALIASES = new Map();

for (const quality of CHORD_QUALITIES) {
  for (const alias of quality.aliases) {
    // Uppercase M7 / M9 mean major; lowercase m7 / m9 mean minor.
    if (/^M\d+$/.test(alias)) continue;
    QUALITY_ALIASES.set(alias.toLowerCase(), quality.id);
  }
}

/** Case-sensitive aliases are checked before the case-insensitive table. */
const EXACT_QUALITY_ALIASES = new Map([
  ['M7', 'maj7'],
  ['M9', 'maj9'],
  ['M11', 'maj11'],
  ['M13', 'maj13'],
]);

const ROOT_PATTERN = /^([A-Ga-g])([#b♯♭]?)(.*)$/;
const BASS_PATTERN = /^([A-Ga-g])([#b♯♭]?)$/;

/**
 * @param {string} value
 */
function normalizeSymbols(value) {
  return value
    .trim()
    .replace(/[♯]/g, '#')
    .replace(/[♭]/g, 'b')
    .replace(/[△Δ]/g, 'Δ')
    .replace(/[−–—]/g, '-')
    .replace(/[°º]/g, '°')
    .replace(/[()]/g, '')
    .replace(/\s+/g, '');
}

/**
 * @param {string} token
 * @param {'root' | 'bass'} role
 */
function parsePitchToken(token, role) {
  const match = role === 'root' ? ROOT_PATTERN.exec(token) : BASS_PATTERN.exec(token);
  if (!match) {
    throw new MandolinChordError(
      'INVALID_PITCH',
      role === 'root'
        ? 'コード名は C、F#、Bb のような音名から始めてください。'
        : 'スラッシュ後の音名は C、F#、Bb の形式で指定してください。',
      { token, role },
    );
  }

  const natural = match[1].toUpperCase();
  const accidental = match[2] ?? '';
  const naturalPitchClass = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[natural];
  const alteration = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  const name = `${natural}${accidental}`;

  return {
    name,
    letter: natural,
    alteration,
    pitchClass: (naturalPitchClass + alteration + 12) % 12,
    preferFlats: accidental === 'b',
  };
}

/**
 * @param {string} rawSuffix
 */
function resolveQuality(rawSuffix) {
  const normalized = rawSuffix
    .replace(/ø7/g, 'm7b5')
    .replace(/°/g, 'dim')
    .replace(/ø/g, 'm7b5')
    .replace(/Δ7/g, 'maj7')
    .replace(/Δ/g, 'maj7');

  if (EXACT_QUALITY_ALIASES.has(rawSuffix)) {
    return QUALITY_BY_ID.get(EXACT_QUALITY_ALIASES.get(rawSuffix));
  }

  const id = QUALITY_ALIASES.get(normalized.toLowerCase());
  return id ? QUALITY_BY_ID.get(id) : undefined;
}

/**
 * Parses a chord symbol without touching the DOM or any audio/MIDI API.
 * Examples: G, Cm7, Bbmaj7, F#7, CΔ7, Em7b5, G/B.
 *
 * @param {string} input
 */
export function parseChord(input) {
  if (typeof input !== 'string') {
    throw new MandolinChordError('INVALID_CHORD_TYPE', 'コード名を文字列で指定してください。');
  }

  const normalized = normalizeSymbols(input);
  if (!normalized) {
    throw new MandolinChordError('EMPTY_CHORD', 'コード名を入力してください。');
  }

  const segments = normalized.split('/');
  if (segments.length > 2) {
    throw new MandolinChordError('INVALID_SLASH_CHORD', 'スラッシュは1つだけ使用してください。');
  }

  const rootMatch = ROOT_PATTERN.exec(segments[0]);
  if (!rootMatch) {
    throw new MandolinChordError('INVALID_CHORD', '対応しているコード名を入力してください。');
  }

  const rootToken = `${rootMatch[1]}${rootMatch[2] ?? ''}`;
  const rawSuffix = rootMatch[3] ?? '';
  const quality = resolveQuality(rawSuffix);
  if (!quality) {
    throw new MandolinChordError(
      'UNKNOWN_QUALITY',
      `「${rawSuffix || segments[0]}」は未対応のコード種別です。G、Cm7、Bbmaj7 などを試してください。`,
      { suffix: rawSuffix },
    );
  }

  const root = parsePitchToken(rootToken, 'root');
  const bass = segments.length === 2 ? parsePitchToken(segments[1], 'bass') : null;
  const symbol = `${root.name}${quality.suffix}${bass ? `/${bass.name}` : ''}`;

  return Object.freeze({
    symbol,
    root: Object.freeze(root),
    bass: bass ? Object.freeze(bass) : null,
    quality: Object.freeze({
      id: quality.id,
      suffix: quality.suffix,
      label: quality.label,
      intervals: Object.freeze([...quality.intervals]),
      requiredIntervals: Object.freeze([...quality.requiredIntervals]),
      optionalIntervals: Object.freeze([...quality.optionalIntervals]),
    }),
  });
}
