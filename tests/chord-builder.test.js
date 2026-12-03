import test from 'node:test';
import assert from 'node:assert/strict';
import { CHORD_BASES, buildChordSymbol, getTensionOptions, selectionFromChord, supportsFifthOmission } from '../src/core/chord-builder.js';
import { CHORD_QUALITIES, parseChord } from '../src/core/chord-parser.js';
import { MandolinChordError } from '../src/core/errors.js';

test('builds chord symbols from root, base, and tension selections', () => {
  assert.equal(buildChordSymbol('G', 'maj', 'none'), 'G');
  assert.equal(buildChordSymbol('D', 'maj', '7'), 'D7');
  assert.equal(buildChordSymbol('A', 'm', 'm7'), 'Am7');
  assert.equal(buildChordSymbol('C', 'maj', 'maj9'), 'Cmaj7(9)');
  assert.equal(buildChordSymbol('F#', 'm', 'm7b5'), 'F#m7b5');
  assert.equal(buildChordSymbol('C', 'maj', '7b9'), 'C7b9');
  assert.equal(buildChordSymbol('C', 'maj', '13'), 'C13');
  assert.equal(buildChordSymbol('C', 'aug', 'augmaj7'), 'Caugmaj7');
  assert.equal(buildChordSymbol('C', 'aug', 'aug9'), 'Caug9');
});

test('add9 keeps its major or minor base when converted back to a selection', () => {
  assert.equal(buildChordSymbol('C', 'maj', 'add9'), 'Cadd9');
  assert.deepEqual(selectionFromChord('Cadd9'), { root: 'C', base: 'maj', tension: 'add9' });
  assert.deepEqual([...parseChord('Cadd9').quality.intervals], [0, 4, 7, 14]);

  assert.equal(buildChordSymbol('C', 'm', 'add9'), 'Cmadd9');
  assert.deepEqual(selectionFromChord('Cmadd9'), { root: 'C', base: 'm', tension: 'add9' });
  assert.deepEqual([...parseChord('Cmadd9').quality.intervals], [0, 3, 7, 14]);
  assert.equal(parseChord('C(add9)').quality.id, 'add9');
  assert.equal(parseChord('Cm(add9)').quality.id, 'madd9');
  assert.equal(parseChord('Cminadd9').quality.id, 'madd9');
});

test('selection UI covers every supported chord quality', () => {
  const covered = CHORD_BASES.flatMap((base) => getTensionOptions(base.id).map((tension) => tension.quality));
  assert.deepEqual(new Set(covered), new Set(CHORD_QUALITIES.map((quality) => quality.id)));
  assert.equal(covered.length, new Set(covered).size, 'each quality must map to exactly one base/tension pair');
  for (const quality of CHORD_QUALITIES) {
    const selection = selectionFromChord(`C${quality.suffix}`);
    assert.equal(buildChordSymbol(selection.root, selection.base, selection.tension), `C${quality.suffix}`);
  }
});

test('every UI selection produces a distinct, reversible symbol', () => {
  const symbols = new Set();
  for (const base of CHORD_BASES) {
    for (const tension of getTensionOptions(base.id)) {
      const symbol = buildChordSymbol('C', base.id, tension.id);
      assert.equal(symbols.has(symbol), false, `${symbol} is produced by more than one selection`);
      symbols.add(symbol);
      assert.deepEqual(selectionFromChord(symbol), { root: 'C', base: base.id, tension: tension.id });
    }
  }
});

test('normalizes flat roots to the twelve-selector root names', () => {
  assert.deepEqual(selectionFromChord('Bbmaj7'), { root: 'A#', base: 'maj', tension: 'maj7' });
});

test('fifth omission is available only when a perfect fifth exists', () => {
  assert.equal(supportsFifthOmission('maj', 'maj9'), true);
  assert.equal(supportsFifthOmission('maj', 'maj7#11'), true);
  assert.equal(supportsFifthOmission('maj', '7b5'), false);
  assert.equal(supportsFifthOmission('maj', '7#5'), false);
  assert.equal(supportsFifthOmission('aug', 'none'), false);
  assert.equal(supportsFifthOmission('dim', 'none'), false);
});

test('rejects invalid base and tension combinations', () => {
  assert.throws(() => buildChordSymbol('C', 'unknown', 'none'), MandolinChordError);
  assert.throws(() => buildChordSymbol('C', 'm', 'maj7'), MandolinChordError);
});
