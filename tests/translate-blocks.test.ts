import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFragment } from '../lib/markup';
import { selectTranslationTargets } from '../lib/translate';

function tags(html: string): string[] {
  const root = parseFragment(html);
  assert.ok(root);
  return selectTranslationTargets(root).map((node) => String(node.tagName).toLowerCase());
}

test('a blockquote with direct text is translated as a block', () => {
  assert.deepEqual(tags('<blockquote>My love, my love,<br>The night and its sky.</blockquote>'), [
    'blockquote',
  ]);
});

test('a blockquote with paragraphs is not translated twice', () => {
  const html = '<blockquote><p>First quote.</p><p>Second quote.</p></blockquote>';
  assert.deepEqual(tags(html), ['p', 'p']);
});

test('wrapper divs are skipped but bare-text divs are translated', () => {
  const html = '<div><p>Wrapped prose.</p></div><div>Bare prose.</div>';
  assert.deepEqual(tags(html), ['p', 'div']);
});

test('headings, list items and captions remain targets', () => {
  const html =
    '<h2>Heading</h2><ul><li>Item <em>one</em></li><li><p>Nested item</p></li></ul><figcaption>A caption.</figcaption>';
  assert.deepEqual(tags(html), ['h2', 'li', 'p', 'figcaption']);
});
