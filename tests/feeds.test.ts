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

test('parseItems ignores entries without a usable link', () => {
  const items = parseItems(
    'aeon',
    '<rss><channel><item><title>No link</title></item><item><title>Bad</title><link>ftp://x</link></item></channel></rss>',
  );
  assert.deepEqual(items, []);
});
