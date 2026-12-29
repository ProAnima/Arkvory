import test from 'node:test';
import assert from 'node:assert/strict';
import { followNumbers, noNumbers } from '../apps/web/dist/privacy-install-number.js';

const [A, B] = ['a', 'b'].map((digit) => `${digit.repeat(8)}-0000-4000-8000-000000000000`);
const on = (id) => ({ statistics: true, statisticsInstallId: id });
const off = { statistics: false, statisticsInstallId: null };
const follow = (...snapshots) => snapshots.reduce(followNumbers, noNumbers);

test('a number becomes the previous one when the updater says that statistics are off', () => {
  assert.deepEqual(follow(on(A)), { known: A, previous: [] });
  assert.deepEqual(follow(on(A), on(A)), { known: A, previous: [] });
  assert.deepEqual(follow(on(A), off), { known: null, previous: [A] });
  assert.deepEqual(follow(on(A), off, off), { known: null, previous: [A] }, 'once, not every poll');
});

test('on, off, on and off again keeps every number nobody closed, the latest first', () => {
  assert.deepEqual(follow(on(A), off, on(B)), { known: B, previous: [A] });
  assert.deepEqual(follow(on(A), off, on(B), off), { known: null, previous: [B, A] });
  // Off and on between two polls of the page: the number is another one all the same.
  assert.deepEqual(follow(on(A), on(B)), { known: B, previous: [A] });
});

test('without a number there is nothing to keep: off from the start, no answer, an older updater', () => {
  assert.deepEqual(follow(off), noNumbers);
  assert.deepEqual(follow(off, off), noNumbers);
  assert.deepEqual(follow({ statistics: true }), noNumbers);
  assert.deepEqual(follow({ statistics: false }), noNumbers);
  // An older release came back while the page was open: on, it uses the number known here; off,
  // that number is the previous one, although this updater never named it.
  assert.deepEqual(follow(on(A), { statistics: true }), { known: A, previous: [] });
  assert.deepEqual(follow(on(A), { statistics: false }), { known: null, previous: [A] });
});
