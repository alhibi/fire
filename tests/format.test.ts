import assert from 'node:assert/strict';
import test from 'node:test';
import { minutesLabel, minutesShort, relativeArabic } from '../lib/format';

function ago(ms: number): string {
  return new Date(Date.now() - ms).toISOString();
}

test('relative Arabic counts follow the 1 / 2 / 3-10 / 11+ rules', () => {
  assert.equal(relativeArabic(ago(5 * 60_000)), 'قبل قليل');
  assert.equal(relativeArabic(ago(3 * 3_600_000)), 'قبل 3 ساعات');
  assert.equal(relativeArabic(ago(15 * 3_600_000)), 'قبل 15 ساعة');
  assert.equal(relativeArabic(ago(30 * 3_600_000)), 'أمس');
  assert.equal(relativeArabic(ago(48 * 3_600_000)), 'قبل يومين');
  assert.equal(relativeArabic(ago(5 * 86_400_000)), 'قبل 5 أيام');
  assert.equal(relativeArabic(ago(20 * 86_400_000)), 'قبل 20 يومًا');
});

test('reading time uses the right plural at every count', () => {
  assert.equal(minutesLabel(1), 'دقيقة قراءة');
  assert.equal(minutesLabel(2), 'دقيقتان');
  assert.equal(minutesLabel(7), '7 دقائق');
  assert.equal(minutesLabel(14), '14 دقيقة');
  assert.equal(minutesShort(2), 'دقيقتان');
  assert.equal(minutesShort(14), '14 دقيقة');
});
