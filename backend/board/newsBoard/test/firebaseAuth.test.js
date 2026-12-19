'use strict';
// newsBoard uses the shared Firebase token verifier (src/_shared/firebaseAuth.js): valid token, 10 s timeout,
// non-200 certs not cached, RS256 and numeric exp enforced.
const test = require('node:test');
const assert = require('node:assert/strict');
const fb = require('../../../shared/test/firebaseToken');
const { hangingFetch, shortTimeouts } = require('../../../shared/test/hangingFetch');

const FILE = require.resolve('../src/_shared/firebaseAuth');
function load() {
  delete require.cache[FILE]; // fresh cert cache per test
  return require(FILE).makeFirebaseVerifier({ projectId: fb.PROJECT, logLabel: 'verifyFirebaseToken: parse/verify failed' });
}

test.afterEach(() => fb.restoreFetch());

test('a valid token returns its payload', async () => {
  fb.installCerts();
  const payload = await load()(fb.bearer({ sub: 'u1' }));
  assert.equal(payload.sub, 'u1');
});

test('a certs fetch that hangs ends at the 10 s limit, below the 15 s function limit: the token is refused and the reason logged', async (t) => {
  fb.installCerts(); // keeps the real fetch for restoreFetch
  const warns = [];
  t.mock.method(console, 'warn', (...a) => warns.push(a.join(' ')));
  const asked = shortTimeouts(t);
  const verify = load();
  globalThis.fetch = hangingFetch();
  assert.equal(await verify(fb.bearer({ sub: 'u1' })), null);
  assert.deepEqual(asked, [10000]);
  assert.match(warns[0], /verifyFirebaseToken: parse\/verify failed .*timeout/i);
});
