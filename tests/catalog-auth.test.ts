import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogAuth } from '../lib/catalog-auth';

function request(headers: Record<string, string> = {}): Request {
  return new Request('https://art.freebuff.site/api/catalog/sync', {
    method: 'POST',
    headers,
  });
}

test('catalog routes refuse to run without a configured secret', () => {
  const before = process.env.CATALOG_SYNC_TOKEN;
  delete process.env.CATALOG_SYNC_TOKEN;
  try {
    assert.equal(catalogAuth(request()), 'unconfigured');
  } finally {
    if (before === undefined) delete process.env.CATALOG_SYNC_TOKEN;
    else process.env.CATALOG_SYNC_TOKEN = before;
  }
});

test('catalog routes accept only the configured bearer token', () => {
  const before = process.env.CATALOG_SYNC_TOKEN;
  process.env.CATALOG_SYNC_TOKEN = 'test-secret';
  try {
    assert.equal(catalogAuth(request()), 'unauthorized');
    assert.equal(catalogAuth(request({ authorization: 'Bearer wrong' })), 'unauthorized');
    assert.equal(catalogAuth(request({ authorization: 'Bearer test-secret' })), 'ok');
    assert.equal(catalogAuth(request({ 'x-catalog-token': 'test-secret' })), 'ok');
  } finally {
    if (before === undefined) delete process.env.CATALOG_SYNC_TOKEN;
    else process.env.CATALOG_SYNC_TOKEN = before;
  }
});
