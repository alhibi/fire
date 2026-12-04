import assert from 'node:assert/strict';
import { test } from 'node:test';
import { absolute, cleanText, decodeEntities, wordsIn } from '../lib/html';

test('decodeEntities handles named, decimal and hex entities', () => {
  assert.equal(decodeEntities('&amp; &#65; &#x1F600; &hellip; &unknown;'), '& A 😀 … &unknown;');
  assert.equal(decodeEntities('&lt;p&gt;'), '<p>');
});

test('cleanText strips markup and collapses whitespace', () => {
  assert.equal(cleanText('<p>Hello&nbsp;<em>world</em>\n  again</p>'), 'Hello world again');
});

test('absolute resolves relative links against the article URL', () => {
  assert.equal(absolute('/ideas/x', 'https://psyche.co/essays/a'), 'https://psyche.co/ideas/x');
  assert.equal(absolute('https://aeon.co/x', 'https://psyche.co/'), 'https://aeon.co/x');
  assert.equal(absolute('http://[bad', 'https://psyche.co/'), null);
});

test('wordsIn counts Arabic with tashkeel as one word', () => {
  assert.equal(wordsIn('مرحبا بالعالم'), 2);
  assert.equal(wordsIn('مُحَمَّد'), 1);
  assert.equal(wordsIn("don't stop-me now 3"), 4);
  assert.equal(wordsIn('   '), 0);
});
