import test from 'node:test';
import assert from 'node:assert/strict';
import { Rating, validate, curve } from '../src/rating.js';

test('validation rejects malformed and overlapping data', () => {
  assert.equal(validate(10, [[0, 2, 1], [2, 10, 10]]), true);
  for (const [duration, segments] of [
    [10, [[0, 10, -1]]], [10, [[0, 10, 11]]], [0, []], [Infinity, []], ['10', []], [10, null], [10, [[-1, 2, 1]]],
    [10, [[0, 11, 1]]], [10, [[2, 2, 1]]], [10, [[0, 2, 1.5]]],
    [10, [[0, 4, 1], [3, 5, 2]]], [10, [[5, 6, 1], [0, 2, 1]]],
    [10, [[0, 1, NaN]]], [10, [[0, 1]]], [10, [null]]
  ]) assert.equal(validate(duration, segments), false);
});

test('playback weights values by seconds and ignores unrated time', () => {
  const rating = new Rating(20);
  assert.deepEqual(rating.stats(), { average: null, coverage: 0, seconds: 0 });
  rating.tick(3);
  rating.rate(3, 2);
  rating.rate(6, 8);
  rating.tick(9);
  assert.deepEqual(rating.segments, [[3, 6, 2], [6, 9, 8]]);
  assert.deepEqual(rating.stats(), { average: 5, coverage: 0.3, seconds: 6 });
});

test('seek preserves value and overwrites only replayed intervals', () => {
  const initial = [[0, 10, 1]];
  const rating = new Rating(20, initial);
  rating.rate(0, 5);
  rating.seek(3);
  rating.tick(7);
  rating.seek(15);
  rating.tick(18);
  assert.deepEqual(rating.segments, [[0, 3, 1], [3, 7, 5], [7, 10, 1], [15, 18, 5]]);
  assert.deepEqual(initial, [[0, 10, 1]]);
  rating.seek(7);
  rating.tick(10);
  assert.deepEqual(rating.segments, [[0, 3, 1], [3, 10, 5], [15, 18, 5]]);
  assert.equal(rating.value, 5);
});

test('backward ticks do not rate backwards', () => {
  const rating = new Rating(10);
  rating.rate(0, 4);
  rating.tick(5);
  rating.tick(2);
  assert.deepEqual(rating.segments, [[0, 5, 4]]);
});

test('curve averages only rated portions of bins', () => {
  assert.deepEqual(curve(10, [[1, 3, 2], [3, 4, 8], [8, 10, 7]], 2), [4, 7]);
  assert.deepEqual(curve(10, [[4, 6, 3]], 5), [null, null, 3, null, null]);
  assert.equal(curve(10, []).length, 80);
});

test('invalid inputs throw without changing rating', () => {
  assert.throws(() => new Rating(-1));
  const rating = new Rating(10);
  assert.throws(() => rating.rate(1, 2.5));
  assert.throws(() => rating.seek(-1));
  assert.throws(() => rating.tick(Infinity));
  assert.equal(rating.value, null);
  assert.deepEqual(rating.segments, []);
  assert.throws(() => curve(10, [], 0));
  assert.throws(() => curve(10, [[1, 0, 1]]));
});
