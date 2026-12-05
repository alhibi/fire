import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readingLanguage, resolveReadView } from '../lib/read-view';
import type { Article, ArticleMeta, ExtractionResult } from '../lib/types';

const URL = 'https://psyche.co/ideas/example';
const SLUG_META: ArticleMeta = {
  id: 'psyche:ideas/example',
  source: 'psyche',
  url: URL,
  title: 'Example',
  kind: 'idea',
};
const CURATED_META: ArticleMeta = {
  ...SLUG_META,
  title: 'The real English headline',
  dek: 'The standfirst',
  author: 'A. Writer',
  publishedAt: '2025-01-02T00:00:00.000Z',
};
const ARTICLE: Article = {
  ...CURATED_META,
  html: '<p>English body</p>',
  minutes: 3,
  words: 500,
  fetchedAt: 1,
};

test('a missing source forces the Arabic edition even when English was preferred', () => {
  assert.equal(readingLanguage('en', false, true), 'ar');
  assert.equal(readingLanguage('ar', false, true), 'ar');
  assert.equal(readingLanguage('en', true, true), 'en');
  assert.equal(readingLanguage('en', false, false), 'en');
});

test('a curated edition still gets its English header when extraction fails', () => {
  const extracted: ExtractionResult = {
    ok: false,
    reason: 'unavailable',
    meta: SLUG_META,
  };

  const view = resolveReadView({
    source: 'psyche',
    url: URL,
    extracted,
    stored: null,
    curatedMeta: CURATED_META,
  });

  assert.equal(view.article, null);
  assert.equal(view.meta.title, 'The real English headline');
  assert.equal(view.meta.author, 'A. Writer');
  assert.equal(view.meta.publishedAt, '2025-01-02T00:00:00.000Z');
  assert.equal(view.meta.id, 'psyche:ideas/example');
});

test('a successful extraction wins over the fallback header', () => {
  const view = resolveReadView({
    source: 'psyche',
    url: URL,
    extracted: { ok: true, meta: CURATED_META, article: ARTICLE },
    stored: null,
    curatedMeta: { ...CURATED_META, title: 'stale manifest title' },
  });

  assert.equal(view.article, ARTICLE);
  assert.equal(view.meta, CURATED_META);
});

test('a stored English article is used when the source is unreachable', () => {
  const view = resolveReadView({
    source: 'psyche',
    url: URL,
    extracted: null,
    stored: ARTICLE,
    curatedMeta: CURATED_META,
  });

  assert.equal(view.article, ARTICLE);
  assert.equal(view.meta.title, ARTICLE.title);
});

test('with no article at all the slug still gives the page a title', () => {
  const view = resolveReadView({
    source: 'psyche',
    url: URL,
    extracted: null,
    stored: null,
    curatedMeta: null,
  });

  assert.equal(view.article, null);
  assert.equal(view.meta.title, 'Example');
  assert.equal(view.meta.url, URL);
});
