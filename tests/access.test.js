'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { issueCookie, authenticated } = require('../lib/access');
const api = require('../api/counter');
const store = require('../lib/store');

const key = randomBytes(32).toString('base64url');
async function call({ method = 'GET', body, headers = {} } = {}) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } };
  await api({ method, body, headers: { host: 'example.com', 'content-type': 'application/json', ...headers } }, res);
  return res;
}

test('opaque session expires, rejects tampering and becomes invalid after key rotation', () => {
  const cookie = issueCookie(key, 1_000_000);
  for (const attr of ['; HttpOnly', '; Secure', '; SameSite=Strict', '; Path=/']) assert.ok(cookie.includes(attr));
  assert.ok(!cookie.includes(key));
  const token = cookie.split(';')[0];
  assert.equal(authenticated('other=x; ' + token, key, 1_000_000), true);
  assert.equal(authenticated(token, key, 1_000_000 + 30 * 86400 * 1000), false);
  assert.equal(authenticated(token, randomUUID(), 1_000_000), false);
  const altered = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
  assert.equal(authenticated(altered, key, 1_000_000), false);
});

test('GET and writes require a valid session; all API responses disable caching', async t => {
  const original = process.env.COUNTER_ACCESS_KEY;
  process.env.COUNTER_ACCESS_KEY = key;
  t.after(() => original === undefined ? delete process.env.COUNTER_ACCESS_KEY : process.env.COUNTER_ACCESS_KEY = original);
  const get = t.mock.method(store, 'getState', async () => ({ count: 12 }));
  const mutation = t.mock.method(store, 'mutate', async () => ({ count: 13 }));

  const deny = await call();
  assert.equal(deny.code, 401);
  assert.match(deny.headers['Cache-Control'], /no-store/);
  assert.equal((await call({ method: 'POST', body: { action: 'increment' } })).code, 401);
  const unlock = cfg => call({ method: 'POST', body: { action: 'unlock', key }, ...cfg });
  assert.equal((await unlock({ body: { action: 'unlock', key: 'wrong' } })).code, 401);
  assert.equal((await unlock({ headers: { origin: 'https://elsewhere.example' } })).code, 403);
  assert.equal((await unlock({ headers: { 'sec-fetch-site': 'cross-site' } })).code, 403);
  assert.equal((await unlock({ headers: { 'content-type': 'text/plain' } })).code, 415);
  assert.equal((await unlock({ body: '{' })).code, 400);
  assert.equal((await unlock({ headers: { 'content-length': '3000' } })).code, 413);
  assert.equal((await call({ method: 'DELETE' })).code, 405);
  assert.equal(get.mock.callCount(), 0);
  assert.equal(mutation.mock.callCount(), 0);

  const ok = await unlock({ headers: { origin: 'https://example.com' } });
  assert.deepEqual(ok.body, { ok: true });
  const headers = { cookie: ok.headers['Set-Cookie'].split(';')[0] };
  assert.deepEqual((await call({ headers })).body, { count: 12 });
  assert.deepEqual((await call({ method: 'POST', headers, body: { action: 'increment', requestId: randomUUID() } })).body, { count: 13 });
  assert.equal((await call({ method: 'POST', headers, body: { action: 'undo', requestId: randomUUID(), count: 7 } })).code, 400);
  assert.equal(mutation.mock.callCount(), 1);
  get.mock.mockImplementation(() => { throw Error('internal database detail'); });
  const unavailable = await call({ headers });
  assert.equal(unavailable.code, 503);
  assert.ok(!unavailable.body.error.includes('database detail'));
  delete process.env.COUNTER_ACCESS_KEY;
  assert.equal((await call({ headers })).code, 503);
});
