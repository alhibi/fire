import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeSearchResults } from '../lib/search-merge';
import type { FeedItem } from '../lib/types';

function item(id: string, title = id): FeedItem {
  return { id, source: 'aeon', title, url: `https://aeon.co/essays/${id}`, kind: 'essay' };
}

test('a catalog hit that only matches inside the prose survives the merge', () => {
  const bodyOnly = item('body-only', 'A headline without the word');
  const merged = mergeSearchResults([item('meta')], [bodyOnly]);
  assert.deepEqual(
    merged.results.map((entry) => entry.id),
    ['meta', 'body-only'],
  );
  assert.deepEqual([...merged.archiveIds], ['body-only']);
});

test('an item present in both sets is shown once, as a feed result', () => {
  const merged = mergeSearchResults([item('same')], [item('same')]);
  assert.equal(merged.results.length, 1);
  assert.equal(merged.archiveIds.size, 0);
});

test('empty inputs stay empty', () => {
  const merged = mergeSearchResults([], []);
  assert.deepEqual(merged.results, []);
});
