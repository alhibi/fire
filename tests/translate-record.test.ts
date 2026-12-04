import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRANSLATION_VERSION, isTranslation } from '../lib/translate';

const record = {
  v: TRANSLATION_VERSION,
  id: 'psyche:ideas/x',
  source: 'psyche',
  url: 'https://psyche.co/ideas/x',
  title: 'عنوان عربي',
  html: '<p>نص عربي</p>',
  words: 2,
  minutes: 1,
  translatedAt: 1_700_000_000_000,
  engine: 'bing',
  sourceDigest: 'a'.repeat(40),
  blocks: 1,
};

test('isTranslation accepts a complete current record', () => {
  assert.equal(isTranslation(record), true);
  assert.equal(isTranslation(record, record.url), true);
});

test('isTranslation rejects stale, corrupt and file-mismatched records', () => {
  assert.equal(isTranslation({ ...record, v: TRANSLATION_VERSION - 1 }), false);
  assert.equal(isTranslation({ ...record, html: '' }), false);
  assert.equal(isTranslation({ ...record, words: 0 }), false);
  assert.equal(isTranslation({ ...record, sourceDigest: 'abc' }), false);
  assert.equal(isTranslation({ ...record, source: 'other' }), false);
  assert.equal(isTranslation({ ...record, engine: 'google' }), false);
  assert.equal(isTranslation(record, 'https://psyche.co/ideas/other'), false);
  assert.equal(isTranslation(null), false);
  assert.equal(isTranslation('record'), false);
});
