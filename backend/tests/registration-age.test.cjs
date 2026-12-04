const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isRegistrationAgeAllowed } = require('../src/utils/registrationAge');

test('date picker and API agree at both birthdays, leap day and midnight in India', async () => {
  const { birthDateBounds } = await import('../../frontend/src/utils/birthDateBounds.ts');
  for (const [instant, min, max] of [
    ['2026-12-05T08:00:00Z','1925-12-06','2008-12-05'],
    ['2024-02-29T08:00:00Z','1923-03-01','2006-02-28'],
    ['2026-02-28T18:29:59Z','1925-03-01','2008-02-28'],
    ['2026-02-28T18:30:00Z','1925-03-02','2008-03-01'],
  ]) {
    const now = new Date(instant);
    assert.deepEqual(birthDateBounds(now), { min, max });
    for (const boundary of [min, max]) {
      for (const offset of [-1, 0, 1]) {
        const candidate = new Date(boundary);
        candidate.setUTCDate(candidate.getUTCDate() + offset);
        const dob = candidate.toISOString().slice(0,10);
        assert.equal(isRegistrationAgeAllowed(dob, now), dob >= min && dob <= max, dob);
      }
    }
  }
});
