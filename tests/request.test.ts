import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canStartWarm, isSameOrigin } from '../lib/request';

const at = (origin?: string, token?: string) =>
  new Request('https://reader.example/api/translate/warm', {
    method: 'POST',
    headers: {
      ...(origin ? { origin } : {}),
      ...(token ? { 'x-warm-token': token } : {}),
    },
  });

test('isSameOrigin allows same-host requests and command-line callers', () => {
  assert.equal(isSameOrigin(at('https://reader.example')), true);
  assert.equal(isSameOrigin(at()), true);
  assert.equal(isSameOrigin(at('https://evil.example')), false);
  assert.equal(isSameOrigin(at('null')), false);
});

test('canStartWarm honors the optional token', () => {
  const previous = process.env.FF_WARM_TOKEN;
  delete process.env.FF_WARM_TOKEN;
  assert.equal(canStartWarm(at('https://reader.example')), true);
  assert.equal(canStartWarm(at('https://evil.example')), false);

  process.env.FF_WARM_TOKEN = 'secret-token';
  assert.equal(canStartWarm(at('https://evil.example')), false);
  assert.equal(canStartWarm(at('https://evil.example', 'secret-token')), true);
  assert.equal(canStartWarm(at('https://reader.example')), true);

  if (previous === undefined) delete process.env.FF_WARM_TOKEN;
  else process.env.FF_WARM_TOKEN = previous;
});
