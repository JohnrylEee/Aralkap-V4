const test = require('node:test');
const assert = require('node:assert/strict');
const { getTomorrowManilaDate } = require('./task-reminder-date');

test('uses the next Manila calendar day before midnight', () => {
  assert.equal(getTomorrowManilaDate(new Date('2026-12-08T15:59:00Z')), '2026-12-09');
});

test('uses the next Manila calendar day after midnight', () => {
  assert.equal(getTomorrowManilaDate(new Date('2026-12-08T16:00:00Z')), '2026-12-10');
});
