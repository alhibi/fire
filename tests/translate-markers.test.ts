import assert from 'node:assert/strict';
import test from 'node:test';
import { partsFromMarked } from '../lib/translate';

test('a plain response is split back into its pieces', () => {
  const raw = '@@FF2_0@@كيف حالك\n@@FF2_1@@هذا نصٌّ آخر';
  assert.deepEqual(partsFromMarked(raw, 2, 2), ['كيف حالك', 'هذا نصٌّ آخر']);
});

test('fullwidth at-signs and Arabic-Indic digits still match', () => {
  const raw = '＠＠FF３_０＠＠نص أول\n＠＠FF３_１＠＠نص ثانٍ';
  assert.deepEqual(partsFromMarked(raw, 3, 2), ['نص أول', 'نص ثانٍ']);
});

test('spaces and zero-width marks inside a marker do not break it', () => {
  const raw = '@ @ F F 4 _ 0 @ @\u200bالجملة الأولى\n@ @ F F 4 _ 1 @ @\u200bالجملة الثانية';
  assert.deepEqual(partsFromMarked(raw, 4, 2), ['الجملة الأولى', 'الجملة الثانية']);
});

test('markers from a different batch are ignored', () => {
  const raw = '@@FF0_0@@أ\n@@FF5_0@@ب\n@@FF5_1@@ج';
  assert.deepEqual(partsFromMarked(raw, 5, 2), ['ب', 'ج']);
});

test('a missing marker is a failed batch, not a half translation', () => {
  const raw = '@@FF6_0@@واحد فقط';
  assert.equal(partsFromMarked(raw, 6, 2), null);
});
