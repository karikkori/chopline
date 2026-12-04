import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFingering } from '../src/core/fingering.js';

test('uses the lowest fretted course as the hand position', () => {
  const result = analyzeFingering([0, 5, 5, 7]);
  assert.equal(result.feasible, true);
  assert.equal(result.handPosition, 5);
  assert.equal(result.reach, 2);
  assert.deepEqual(result.fingers, [0, 1, 1, 3]);
});

test('allows an open string beside a high fret when notes stay in reach', () => {
  for (const frets of [[0, 5, 5, 7], [0, 5, 3, 0], [0, 5, 7, 8], [0, 2, 3, 5], [5, 0, 0, 2], [8, 6, 6, 4]]) {
    const result = analyzeFingering(frets);
    assert.equal(result.feasible, true, frets.join('-'));
  }
});

test('rejects an inverted finger order on the bass courses', () => {
  const result = analyzeFingering([7, 4, 3, 5]);
  assert.equal(result.feasible, false);
  assert.equal(result.handPosition, 3);
  assert.equal(result.reach, 4);
});

test('accepts a four-fret bass reach when the ring finger can take it', () => {
  const result = analyzeFingering([8, 6, 6, 4]);
  assert.equal(result.feasible, true);
  assert.equal(result.fingers[0], 3);
});

test('only bars contiguous courses at the same fret', () => {
  const contiguous = analyzeFingering([5, 5, 7, 7]);
  assert.equal(contiguous.feasible, true);
  assert.equal(contiguous.fingers[0], contiguous.fingers[1]);
  assert.equal(contiguous.fingers[2], contiguous.fingers[3]);

  const split = analyzeFingering([7, 10, 9, 10]);
  assert.equal(split.feasible, true);
  assert.notEqual(split.fingers[1], split.fingers[3]);
});

test('honors the configured reach limit', () => {
  assert.equal(analyzeFingering([8, 6, 6, 4], { maxReach: 3 }).feasible, false);
  assert.equal(analyzeFingering([0, 5, 5, 7], { maxReach: 2 }).feasible, true);
});

test('treats fully open strings as reachable with no fingers', () => {
  const result = analyzeFingering([0, 0, 0, 0]);
  assert.deepEqual(result, {
    feasible: true,
    handPosition: 0,
    fingers: [0, 0, 0, 0],
    reach: 0,
    cost: 0,
  });
});
