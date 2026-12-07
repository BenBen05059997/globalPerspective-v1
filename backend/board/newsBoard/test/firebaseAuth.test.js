'use strict';
// newsBoard's own copy of the Firebase token check (src/firebaseAuth.js): the certs fetch has a time limit. No network: tokens are signed
// with the throwaway key of the shared test helper and global fetch is replaced.
const test = require('node:test');
const assert = require('node:assert/strict');
const fb = require('../../../shared/test/firebaseToken');
const { hangingFetch, shortTimeouts } = require('../../../shared/test/hangingFetch');

const FILE = require.resolve('../src/firebaseAuth');
function load() {
  delete require.cache[FILE]; // the project id is read, and the certs kept, at module level
  const saved = process.env.FIREBASE_PROJECT_ID;
  process.env.FIREBASE_PROJECT_ID = fb.PROJECT;
  try { return require(FILE); } finally { if (saved === undefined) delete process.env.FIREBASE_PROJECT_ID; else process.env.FIREBASE_PROJECT_ID = saved; }
}

test.afterEach(() => fb.restoreFetch());

test('a valid token returns its payload', async () => {
  fb.installCerts();
  const payload = await load().verifyFirebaseToken(fb.bearer({ sub: 'u1' }));
  assert.equal(payload.sub, 'u1');
});

test('a certs fetch that hangs ends at the 10 s limit, below the 15 s function limit: the token is refused and the reason logged', async (t) => {
  fb.installCerts(); // keeps the real fetch for restoreFetch
  const warns = [];
  t.mock.method(console, 'warn', (...a) => warns.push(a.join(' ')));
  const asked = shortTimeouts(t);
  const { verifyFirebaseToken } = load();
  globalThis.fetch = hangingFetch();
  assert.equal(await verifyFirebaseToken(fb.bearer({ sub: 'u1' })), null);
  assert.deepEqual(asked, [10000]);
  assert.match(warns[0], /verifyFirebaseToken: parse\/verify failed .*timeout/i);
});
