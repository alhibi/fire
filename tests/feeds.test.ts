import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseItems } from '../lib/feeds';

const standfirst = 'A quiet standfirst about attention, memory and the stories we tell ourselves.';

const XML = `<rss><channel>
  <item>
    <title><![CDATA[The <em>Mind</em> at Rest]]></title>
    <link>https://psyche.co/ideas/the-mind-at-rest</link>
    <description><![CDATA[
      <p>By Dana</p>
      <p>Short note.</p>
      <p>${standfirst}</p>
      <p><img src="https://images.aeonmedia.co/mind.jpg?width=800" alt="A mind at rest"></p>
    ]]></description>
    <dc:creator>Dana Reed</dc:creator>
    <pubDate>Tue, 02 Dec 2025 10:00:00 GMT</pubDate>
  </item>
  <item>
    <title>What the Ice Remembers</title>
    <link>https://psyche.co/essays/what-the-ice-remembers</link>
    <description><![CDATA[<p>${standfirst}</p>]]></description>
    <dc:creator>Cato Lind</dc:creator>
    <pubDate>Wed, 03 Dec 2025 09:30:00 GMT</pubDate>
  </item>
  <item>
    <title>A duplicate of the first essay</title>
    <link>https://psyche.co/ideas/the-mind-at-rest</link>
    <pubDate>Mon, 01 Dec 2025 09:30:00 GMT</pubDate>
  </item>
</channel></rss>`;

test('parseItems cleans titles, excerpts, images and bylines', () => {
  const items = parseItems('psyche', XML);
  assert.equal(items.length, 2, 'the duplicate link is dropped');

  const psyche = items.find((item) => item.url.endsWith('the-mind-at-rest'));
  assert.ok(psyche);
  assert.equal(psyche.title, 'The Mind at Rest');
  assert.equal(psyche.author, 'Dana Reed');
  assert.equal(psyche.excerpt, standfirst);
  assert.equal(psyche.image, 'https://images.aeonmedia.co/mind.jpg?width=800');
  assert.equal(psyche.imageAlt, 'A mind at rest');
  assert.equal(psyche.kind, 'idea');
  assert.equal(psyche.section, 'Ideas');
  assert.equal(psyche.url, 'https://psyche.co/ideas/the-mind-at-rest');
});

test('parseItems sorts newest first', () => {
  const items = parseItems('psyche', XML);
  assert.equal(items[0].url, 'https://psyche.co/essays/what-the-ice-remembers');
  assert.equal(items[0].kind, 'essay');
});

const NOEMA_XML = `<rss><channel>
  <item>
    <title>Intellectual Debt After Generative AI</title>
    <link>https://www.noemamag.com/intellectual-debt-after-generative-ai</link>
    <description><![CDATA[<p>The post <a href="https://www.noemamag.com/intellectual-debt-after-generative-ai">Intellectual Debt After Generative AI</a> appeared first on <a href="https://www.noemamag.com">NOEMA</a>.</p>]]></description>
    <content:encoded><![CDATA[
      <p>In March 1992, a programmer wrote a report that would quietly change how we think about software.</p>
      <p>The rest of the essay.</p>
    ]]></content:encoded>
    <media:thumbnail url="https://noemamag.imgix.net/2026/12/card.jpg?fm=pjpg&amp;w=1200" />
    <dc:creator>James O'Sullivan</dc:creator>
    <pubDate>Thu, 03 Dec 2026 14:19:30 +0000</pubDate>
  </item>
</channel></rss>`;

test('parseItems reads Noema standfirsts from content:encoded and its imgix thumbnail', () => {
  const items = parseItems('noema', NOEMA_XML);
  assert.equal(items.length, 1);
  const item = items[0];
  assert.equal(item.title, 'Intellectual Debt After Generative AI');
  assert.equal(item.author, "James O'Sullivan");
  assert.match(item.excerpt ?? '', /^In March 1992/);
  assert.equal(item.image, 'https://noemamag.imgix.net/2026/12/card.jpg?fm=pjpg&w=1200');
  assert.equal(item.kind, 'essay');
  assert.equal(item.section, undefined);
  assert.equal(item.publishedAt, '2026-12-03T14:19:30.000Z');
});

test('parseItems ignores entries without a usable link', () => {
  const items = parseItems(
    'aeon',
    '<rss><channel><item><title>No link</title></item><item><title>Bad</title><link>ftp://x</link></item></channel></rss>',
  );
  assert.deepEqual(items, []);
});
