import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  escapeHtml,
  inlineCounts,
  looksBroken,
  sanitize,
  splitHtml,
  tidy,
  unwrapTranslated,
} from '../lib/markup';

test('splitHtml leaves short markup untouched', () => {
  const html = '<p>مرحبا <em>بالعالم</em>.</p>';
  assert.deepEqual(splitHtml(html), [html]);
});

test('splitHtml preserves the source and never cuts inside an inline tag', () => {
  const paragraph = Array.from(
    { length: 90 },
    (_, index) =>
      `<em>Sentence ${index} is here.</em> <a href="https://example.com/${index}">Read ${index}</a> more.`,
  ).join(' ');

  const parts = splitHtml(paragraph);
  assert.ok(parts.length > 1, 'a long paragraph must be chunked');
  assert.equal(parts.join(''), paragraph, 'chunks must reassemble to the source');

  for (const part of parts) {
    assert.ok(part.length <= 940, `chunk is ${part.length} chars`);
    assert.equal((part.match(/<em\b/g) ?? []).length, (part.match(/<\/em>/g) ?? []).length);
    assert.equal((part.match(/<a\b/g) ?? []).length, (part.match(/<\/a>/g) ?? []).length);
  }
});

test('splitHtml treats a bare less-than as text, not an opening tag', () => {
  const text = `${'a < b '.repeat(220)}end.`;
  const parts = splitHtml(text);
  assert.equal(parts.join(''), text);
  assert.ok(parts.every((part) => part.length <= 940));
});

test('sanitize removes executable markup and keeps the essay structure', () => {
  const dirty = [
    '<p onclick="alert(1)">Hello <script>alert(2)</script><span class="x">wide</span> world.</p>',
    '<p><a href="javascript:alert(3)">bad link</a> and <a href="https://psyche.co/ideas/x" target="_blank">good link</a></p>',
    '<img src="data:image/png;base64,AAAA" alt="inline">',
    '<img src="https://images.aeonmedia.co/a.jpg" alt="photo">',
    '<iframe src="https://evil.example"></iframe>',
    '<em></em><div></div>',
  ].join('');

  const clean = sanitize(dirty);
  assert.doesNotMatch(clean, /script|iframe|javascript:|data:image|onclick|class=/i);
  assert.match(clean, /Hello\s+wide world\./);
  assert.match(clean, /bad link/);
  assert.match(clean, /href="https:\/\/psyche\.co\/ideas\/x"/);
  assert.match(clean, /rel="noopener noreferrer"/);
  assert.match(clean, /src="https:\/\/images\.aeonmedia\.co\/a\.jpg"/);
  assert.doesNotMatch(clean, /<em/);
  assert.equal(inlineCounts(clean).anchors, 1);
});

test('tidy collapses prose whitespace and Arabic punctuation spacing', () => {
  assert.equal(tidy('  نص   عربي ،  ثم  نقطة .  '), 'نص عربي، ثم نقطة.');
});

test('looksBroken only flags Arabic trapped inside a tag name', () => {
  assert.equal(looksBroken('<pكيف تم هذا>'), true);
  assert.equal(looksBroken('<p>كيف تم هذا</p>'), false);
  assert.equal(looksBroken('<a href="https://example.com">مرحبا</a>'), false);
});

test('unwrapTranslated removes the provider wrapper', () => {
  assert.equal(unwrapTranslated('<p>مرحبا بالعالم</p>'), 'مرحبا بالعالم');
  assert.equal(unwrapTranslated('<p>واحد</p><p>اثنان</p>'), 'واحد اثنان');
  assert.equal(unwrapTranslated('<div>نص</div>'), 'نص');
  assert.equal(unwrapTranslated('نص بلا وسم'), 'نص بلا وسم');
});

test('escapeHtml neutralizes provider text used as HTML', () => {
  assert.equal(escapeHtml('<b>&</b>'), '&lt;b&gt;&amp;&lt;/b&gt;');
});
