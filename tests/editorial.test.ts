import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EDITORIAL_BADGE,
  editorialArticleMeta,
  editorialCounts,
  editorialEdition,
  editorialEditions,
  editorialMeta,
  isEditorialEdition,
} from '../lib/editorial';
import { sanitize } from '../lib/markup';
import { isTranslation } from '../lib/translate';

test('the curated collection holds at least ten editions per source', async () => {
  const editions = await editorialEditions();
  assert.equal(editions.length, 84);

  const counts = await editorialCounts();
  assert.deepEqual(counts, { total: 84, psyche: 30, aeon: 30, noema: 24 });
  assert.ok(counts.psyche >= 10);
  assert.ok(counts.aeon >= 10);
  assert.ok(counts.noema >= 10);
  assert.equal(EDITORIAL_BADGE, 'ترجمة تحريرية موثّقة');
});

test('every curated edition is complete, Arabic and permanently marked', async () => {
  const urls = new Set<string>();
  for (const edition of await editorialEditions()) {
    assert.equal(isEditorialEdition(edition), true);
    assert.equal(isTranslation(edition), true);
    assert.equal(edition.engine, 'editorial');
    assert.equal(edition.editorial, true);
    assert.equal(urls.has(edition.url), false);
    urls.add(edition.url);

    assert.match(edition.url, /^https:\/\/(psyche\.co|aeon\.co|www\.noemamag\.com)\//);
    assert.match(edition.title, /[\u0600-\u06FF]/);
    assert.match(edition.html, /[\u0600-\u06FF]/);
    assert.ok(edition.words >= 100, `${edition.url} has ${edition.words} words`);
    assert.ok(edition.blocks >= 2, `${edition.url} has ${edition.blocks} blocks`);
    assert.equal(edition.v, 4);
    assert.match(edition.sourceDigest, /^[0-9a-f]{40}$/);
  }
});

test('every edition keeps the English metadata its header needs when the source is gone', async () => {
  for (const edition of await editorialEditions()) {
    const meta = editorialMeta(edition.url);
    assert.ok(meta, `${edition.url} has no manifest entry`);
    assert.equal(meta.url, edition.url);
    assert.equal(meta.source, edition.source);
    assert.match(meta.title, /[A-Za-z]/);
    assert.ok(meta.author.trim());
    assert.ok(!Number.isNaN(Date.parse(meta.publishedAt)));

    const header = editorialArticleMeta(edition.url, edition.source);
    assert.ok(header);
    assert.equal(header.id, edition.id);
    assert.equal(header.url, edition.url);
    assert.equal(header.title, meta.title);
    assert.equal(header.author, meta.author);
  }

  assert.equal(editorialMeta('https://psyche.co/ideas/does-not-exist'), null);
  assert.equal(editorialArticleMeta('https://psyche.co/ideas/does-not-exist', 'psyche'), null);
});

test('the serializer escapes bare ampersands in links and images', () => {
  const html = sanitize(
    '<p><a href="https://example.test/?a=1&b=2">x</a><img src="https://example.test/i.jpg?w=10&q=80" alt=""></p>',
  );
  assert.match(html, /a=1&amp;b=2/);
  assert.match(html, /w=10&amp;q=80/);
  assert.equal(html, sanitize(html));
});

test('an editorial edition is found by its exact URL only', async () => {
  const edition = (await editorialEditions())[0];
  assert.equal((await editorialEdition(edition.url))?.url, edition.url);
  assert.equal(await editorialEdition(`${edition.url}?other=1`), null);
  assert.equal(await editorialEdition('https://psyche.co/ideas/does-not-exist'), null);
});
