import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, relativeTime } from '../../web/src/lib/api.js';

test('date formatters preserve invalid timestamps instead of displaying invalid dates', () => {
  assert.equal(formatDate('not a date'), 'not a date');
  assert.equal(relativeTime('not a date'), 'not a date');
  assert.equal(formatDate(null), '—');
  assert.equal(relativeTime(null), '');
});
