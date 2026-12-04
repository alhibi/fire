import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  imageSrcSet,
  isAllowedUrl,
  isArticleSection,
  itemId,
  kindOf,
  prettySlug,
  readHref,
  sectionOf,
  sourceOfHost,
  upgradeImage,
} from '../lib/sources';

test('isAllowedUrl accepts only the two sources over https', () => {
  assert.equal(isAllowedUrl('https://psyche.co/ideas/x'), true);
  assert.equal(isAllowedUrl('https://www.aeon.co/essays/x'), true);
  assert.equal(isAllowedUrl('https://PSYCHE.CO/ideas/x'), true);
  assert.equal(isAllowedUrl('http://psyche.co/ideas/x'), false);
  assert.equal(isAllowedUrl('https://psyche.co.evil.com/x'), false);
  assert.equal(isAllowedUrl('https://psyche.co@evil.com/x'), false);
  assert.equal(isAllowedUrl('https://evil.com/?next=psyche.co'), false);
  assert.equal(isAllowedUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedUrl('not a url'), false);
});

test('sourceOfHost normalizes the www prefix', () => {
  assert.equal(sourceOfHost('www.psyche.co'), 'psyche');
  assert.equal(sourceOfHost('AEON.CO'), 'aeon');
  assert.equal(sourceOfHost('example.com'), null);
});

test('readHref and itemId use the article path', () => {
  assert.equal(readHref('psyche', 'https://psyche.co/essays/a?x=1'), '/read/psyche/essays/a');
  assert.equal(itemId('psyche', 'https://psyche.co/essays/a/'), 'psyche:essays/a');
});

test('sectionOf and kindOf read the first path segment', () => {
  assert.equal(sectionOf('https://aeon.co/essays/a'), 'Essays');
  assert.equal(kindOf('https://psyche.co/videos/a'), 'video');
  assert.equal(kindOf('https://psyche.co/ideas/a'), 'idea');
  assert.equal(kindOf('https://psyche.co/guides/a'), 'guide');
  assert.equal(kindOf('https://psyche.co/other/a'), 'other');
});

test('only article sections are archived from sitemaps', () => {
  assert.equal(isArticleSection('psyche', 'Ideas'), true);
  assert.equal(isArticleSection('psyche', 'Notes to Self'), true);
  assert.equal(isArticleSection('psyche', 'Understand'), false);
  assert.equal(isArticleSection('aeon', 'Essays'), true);
  assert.equal(isArticleSection('aeon', 'Culture'), false);
});

test('prettySlug turns a path segment into a readable headline', () => {
  assert.equal(
    prettySlug('has-gdp-reached-its-limits-as-a-useful-measure'),
    'Has GDP Reached Its Limits as a Useful Measure',
  );
  assert.equal(prettySlug('notes-to-self'), 'Notes to Self');
});

test('image helpers keep the CDN crop and change its width', () => {
  const upgraded = upgradeImage('https://images.aeonmedia.co/x.jpg?width=600&quality=90', 1800);
  assert.match(upgraded ?? '', /width=1800/);
  assert.match(upgraded ?? '', /quality=82/);

  const srcset = imageSrcSet('https://images.aeonmedia.co/x.jpg?width=600', [400, 800]);
  assert.match(srcset ?? '', /width=400&quality=78 400w/);
  assert.match(srcset ?? '', /width=800&quality=78 800w/);

  assert.equal(imageSrcSet('https://images.aeonmedia.co/x.jpg', [400]), undefined);
  assert.equal(upgradeImage(undefined), undefined);
});
