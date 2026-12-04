import assert from 'node:assert/strict';
import { test } from 'node:test';
import { translateLabel } from '../lib/translate';

/**
 * This one talks to the public provider, so it only runs when asked:
 *   npm run test:live
 * The rest of the suite stays deterministic and network-free.
 */
const live = process.env.FF_LIVE === '1';

test(
  'the provider returns Arabic for an English sentence',
  { skip: !live, timeout: 90_000 },
  async () => {
    const output = await translateLabel(
      'The mind is a strange machine, and memory is stranger still.',
    );
    assert.match(output, /[\u0600-\u06FF]{3,}/, `expected Arabic, got: ${output}`);
    assert.doesNotMatch(output, /<[^>]+>/, `expected no markup, got: ${output}`);
  },
);
