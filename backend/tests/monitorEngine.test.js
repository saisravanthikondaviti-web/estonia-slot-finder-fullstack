const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

test('SHA-256 fingerprint normalization produces deterministic hashes', () => {
  const makeHash = (rep, svc, date) =>
    crypto
      .createHash('sha256')
      .update(`${rep.trim().toLowerCase()}|${svc.trim().toLowerCase()}|${date.trim()}`)
      .digest('hex');

  const h1 = makeHash('Estonian Embassy in New Delhi, India', 'Long-stay D-visa application', '2026-12-18 10:30 EET');
  const h2 = makeHash('  estonian embassy in new delhi, india ', 'LONG-STAY D-VISA APPLICATION', '2026-12-18 10:30 EET');
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
});

test('Exponential backoff doubles wait time and respects 3600s cap', () => {
  const computeBackoff = (baseSeconds, consecutive429) => {
    const exp = Math.min(consecutive429, 6);
    return Math.min(3600, baseSeconds * Math.pow(2, exp));
  };
  assert.equal(computeBackoff(60, 1), 120);
  assert.equal(computeBackoff(60, 2), 240);
  assert.equal(computeBackoff(60, 3), 480);
  assert.equal(computeBackoff(300, 6), 3600);
});
