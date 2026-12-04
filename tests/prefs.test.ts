import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_PREFS, sanitizePrefs } from '../lib/store';

test('sanitizePrefs clamps out-of-range reading settings', () => {
  const prefs = sanitizePrefs({
    size: 100,
    measure: 10,
    leading: 9,
    theme: 'night',
    lang: 'en',
  });
  assert.deepEqual(prefs, { size: 28, measure: 520, leading: 2.2, theme: 'night', lang: 'en' });
});

test('sanitizePrefs falls back for missing or malformed values', () => {
  assert.deepEqual(sanitizePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(sanitizePrefs({ size: Number.NaN, measure: '700' }), DEFAULT_PREFS);
  assert.deepEqual(sanitizePrefs({ theme: 'neon', lang: 'fr' }), DEFAULT_PREFS);
});
