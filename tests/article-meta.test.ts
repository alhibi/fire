import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeArticleMeta } from '../lib/article-meta';
import type { Article, ArticleMeta } from '../lib/types';

const base: ArticleMeta = {
  id: 'aeon:essays/a',
  source: 'aeon',
  url: 'https://aeon.co/essays/a',
  title: 'Essays A',
  kind: 'essay',
  section: 'Essays',
};

const article: Article = {
  ...base,
  title: 'The Real Headline',
  author: 'A Writer',
  dek: 'A standfirst.',
  heroImage: 'https://images.aeonmedia.co/x.jpg',
  html: '<p>text</p>',
  minutes: 7,
  words: 1600,
  fetchedAt: 1,
};

test('the extracted article replaces a slug placeholder', () => {
  const shown = mergeArticleMeta(base, article);
  assert.equal(shown.title, 'The Real Headline');
  assert.equal(shown.author, 'A Writer');
  assert.equal(shown.dek, 'A standfirst.');
  assert.equal(shown.heroImage, 'https://images.aeonmedia.co/x.jpg');
  assert.equal(shown.id, base.id);
  assert.equal(shown.url, base.url);
});

test('missing article fields fall back to the server copy', () => {
  const partial: Article = { ...article, author: undefined, dek: undefined, heroImage: undefined };
  const shown = mergeArticleMeta(base, partial);
  assert.equal(shown.section, 'Essays');
  assert.equal(shown.author, undefined);
});

test('no article means the server metadata is used unchanged', () => {
  assert.deepEqual(mergeArticleMeta(base, null), base);
});
