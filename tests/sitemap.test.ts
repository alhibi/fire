import assert from 'node:assert/strict';
import test from 'node:test';
import { childSitemaps, isSitemapIndex, sitemapArticleItems } from '../lib/sitemap';

const urlset = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url><loc>https://aeon.co/essays</loc><lastmod>2026-01-01T00:00:00Z</lastmod></url>
  <url><loc>https://aeon.co/essays/why-the-sea-remembers</loc><lastmod>2025-06-02T10:00:00Z</lastmod>
    <image:loc>https://images.aeonmedia.co/x.jpg</image:loc>
  </url>
  <url><loc>https://aeon.co/philosophy/death</loc></url>
  <url><loc>https://aeon.co/videos/a-film</loc></url>
  <url><loc>https://aeon.co/essays/why-the-sea-remembers</loc></url>
</urlset>`;

test('a urlset yields article URLs only, once each', () => {
  const items = sitemapArticleItems('aeon', urlset);
  assert.deepEqual(
    items.map((item) => item.url),
    ['https://aeon.co/essays/why-the-sea-remembers'],
  );
  assert.equal(items[0].section, 'Essays');
  assert.equal(items[0].publishedAt, '2025-06-02T10:00:00.000Z');
  assert.equal(items[0].image, 'https://images.aeonmedia.co/x.jpg');
});

test('a sitemap index is recognised and its children are listed', () => {
  const index = `<sitemapindex><sitemap><loc>https://assets.aeon.co/sitemaps/aeon/1.xml</loc></sitemap>
    <sitemap><loc>https://assets.aeon.co/sitemaps/aeon/2.xml</loc></sitemap>
    <sitemap><loc>https://assets.aeon.co/sitemaps/aeon/1.xml</loc></sitemap></sitemapindex>`;
  assert.equal(isSitemapIndex(index), true);
  assert.deepEqual(childSitemaps(index), [
    'https://assets.aeon.co/sitemaps/aeon/1.xml',
    'https://assets.aeon.co/sitemaps/aeon/2.xml',
  ]);
  assert.equal(isSitemapIndex(urlset), false);
  assert.equal(sitemapArticleItems('aeon', index).length, 0);
});

test('Noema articles live at the root and keep their slug', () => {
  const xml = `<urlset><url><loc>https://www.noemamag.com/why-ai-is-a-philosophical-rupture</loc></url></urlset>`;
  const [item] = sitemapArticleItems('noema', xml);
  assert.equal(item.kind, 'essay');
  assert.equal(item.section, undefined);
  assert.match(item.title, /Why AI is a Philosophical Rupture/);
});
