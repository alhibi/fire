import assert from 'node:assert/strict';
import test from 'node:test';
import { TRANSLATION_VERSION } from '../lib/translation-version';
import { mergeArchive, readPayload, usableRecord } from '../scripts/lib/archive-merge';

function edition(url: string, html = '<p>نص</p>') {
  return {
    v: TRANSLATION_VERSION,
    id: `aeon:${url}`,
    source: 'aeon',
    url,
    title: 'عنوان',
    html,
    words: 120,
    minutes: 1,
    translatedAt: 1,
    engine: 'bing',
    sourceDigest: 'a'.repeat(40),
    blocks: 3,
  };
}

test('an empty build never wipes the embedded archive', () => {
  const existing = { records: { a: edition('https://aeon.co/essays/a') } };
  const merged = mergeArchive(existing, { records: {} });
  assert.equal(merged.changed, false);
  assert.equal(Object.keys(merged.records).length, 1);
});

test('a build adds new editions and refreshes changed ones', () => {
  const old = edition('https://aeon.co/essays/a', '<p>قديم</p>');
  const fresh = edition('https://aeon.co/essays/a', '<p>جديد</p>');
  const added = edition('https://aeon.co/essays/b');
  const merged = mergeArchive({ records: { a: old } }, { records: { a: fresh, b: added } });
  assert.equal(merged.changed, true);
  assert.equal(merged.added, 1);
  assert.equal(merged.updated, 1);
  assert.equal(Object.keys(merged.records).length, 2);
});

test('unusable or stale records are ignored on both sides', () => {
  assert.equal(usableRecord({ url: 'x' }), false);
  assert.equal(usableRecord({ ...edition('https://aeon.co/essays/a'), v: TRANSLATION_VERSION - 1 }), false);

  const payload = readPayload({
    generatedAt: 5,
    records: {
      good: edition('https://aeon.co/essays/a'),
      bad: { v: 1, url: 'https://aeon.co/essays/b' },
    },
  });
  assert.deepEqual(Object.keys(payload.records), ['good']);
  assert.equal(payload.generatedAt, 5);
});
