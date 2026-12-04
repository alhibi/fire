import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCloudTranslation, writeCloudTranslation } from '../lib/translation-cloud';

test('the cloud store is inert without a Workers binding', async () => {
  assert.equal(await readCloudTranslation('missing', 'https://psyche.co/ideas/x'), null);

  const written = await writeCloudTranslation('missing', {
    v: 4,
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
  });
  assert.equal(written, false);
});
