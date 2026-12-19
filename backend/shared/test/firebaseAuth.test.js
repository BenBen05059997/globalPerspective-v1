'use strict';
// makeFirebaseVerifier: tokens are signed here with a throwaway RSA key; the certs fetch is replaced (global fetch).
const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, createSign } = require('node:crypto');
const { makeFirebaseVerifier } = require('../src/firebaseAuth');

const PROJECT = 'gp-test';
const good = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = (k) => k.publicKey.export({ type: 'spki', format: 'pem' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const nowS = () => Math.floor(Date.now() / 1000);

function token(payload, { key = good, kid = 'k1', alg = 'RS256' } = {}) {
  const head = b64({ alg, kid });
  const body = b64(payload);
  const sig = createSign('SHA256').update(`${head}.${body}`).sign(key.privateKey).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const claims = (extra = {}) => ({ aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, sub: 'u1', user_id: 'u1', exp: nowS() + 600, ...extra });

let fetches;
test.beforeEach(() => { fetches = 0; global.fetch = async () => { fetches++; return { ok: true, status: 200, json: async () => ({ k1: pem(good) }) }; }; });

async function withLogs(fn) {
  const warns = []; const original = console.warn; console.warn = (...a) => warns.push(a);
  try { return [await fn(), warns]; } finally { console.warn = original; }
}

test('a valid token returns its payload', async () => {
  const verify = makeFirebaseVerifier({ projectId: PROJECT });
  const c = claims();
  assert.deepEqual(await verify(`Bearer ${token(c)}`), c);
});

test('no Bearer prefix, a missing header or a token without three parts: null, no certs fetched', async () => {
  const verify = makeFirebaseVerifier({ projectId: PROJECT });
  for (const h of [undefined, null, '', token(claims()), 'Bearer a.b', 'Bearer a.b.c.d', 'bearer x.y.z']) assert.equal(await verify(h), null);
  assert.equal(fetches, 0);
});

test('expired, wrong audience, wrong issuer, wrong signature and unknown kid are all null', async () => {
  const verify = makeFirebaseVerifier({ projectId: PROJECT });
  assert.equal(await verify(`Bearer ${token(claims({ exp: nowS() - 5 }))}`), null);
  assert.equal(await verify(`Bearer ${token(claims({ aud: 'someone-else' }))}`), null);
  assert.equal(await verify(`Bearer ${token(claims({ iss: 'https://securetoken.google.com/someone-else' }))}`), null);
  assert.equal(await verify(`Bearer ${token(claims(), { key: other })}`), null);
  assert.equal(await verify(`Bearer ${token(claims(), { kid: 'nope' })}`), null);
});

test('without a projectId the aud and iss checks are skipped (exp and signature still apply)', async () => {
  const verify = makeFirebaseVerifier({});
  const c = claims({ aud: 'anything', iss: 'anywhere' });
  assert.deepEqual(await verify(`Bearer ${token(c)}`), c);
  assert.equal(await verify(`Bearer ${token(claims({ exp: nowS() - 5 }))}`), null);
  assert.equal(await verify(`Bearer ${token(claims(), { key: other })}`), null);
});

test('the certs are fetched once and kept for the next token', async () => {
  const verify = makeFirebaseVerifier({ projectId: PROJECT });
  await verify(`Bearer ${token(claims())}`);
  await verify(`Bearer ${token(claims())}`);
  assert.ok(fetches <= 1, `fetched ${fetches} times`); // 0 when an earlier test in this process already filled the cache
});

test('a malformed token logs logLabel with the error message when given, and is silent otherwise', async () => {
  const bad = `Bearer ${b64({ alg: 'RS256' })}.!!!notjson.sig`;
  const [r1, w1] = await withLogs(() => makeFirebaseVerifier({ projectId: PROJECT, logLabel: 'verifyFirebaseToken failed' })(bad));
  assert.equal(r1, null);
  assert.equal(w1.length, 1);
  assert.equal(w1[0][0], 'verifyFirebaseToken failed');
  assert.equal(typeof w1[0][1], 'string');
  const [r2, w2] = await withLogs(() => makeFirebaseVerifier({ projectId: PROJECT })(bad));
  assert.equal(r2, null);
  assert.deepEqual(w2, []);
});

test('a certs fetch that hangs ends at the 10 s limit: the token is refused, the reason is logged, and the next request fetches again', async (t) => {
  const { hangingFetch, shortTimeouts } = require('./hangingFetch');
  const asked = shortTimeouts(t);
  delete require.cache[require.resolve('../src/firebaseAuth')]; // a fresh copy: no certs kept by the tests above
  const verify = require('../src/firebaseAuth').makeFirebaseVerifier({ projectId: PROJECT, logLabel: 'verifyFirebaseToken failed' });
  global.fetch = hangingFetch();
  const [r, warns] = await withLogs(() => verify(`Bearer ${token(claims())}`));
  assert.equal(r, null);
  assert.deepEqual(asked, [10000]); // below the shortest Lambda timeout of the callers (15 s)
  assert.equal(warns[0][0], 'verifyFirebaseToken failed');
  assert.match(warns[0][1], /timeout/i);
  // nothing was kept from the failed fetch
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ k1: pem(good) }) });
  const c = claims();
  assert.deepEqual(await verify(`Bearer ${token(c)}`), c);
});

test('non-RS256 alg and missing or non-numeric exp are rejected before fetching certs', async () => {
  const verify = makeFirebaseVerifier({ projectId: PROJECT });
  assert.equal(await verify(`Bearer ${token(claims(), { alg: 'none' })}`), null);
  assert.equal(await verify(`Bearer ${token(claims(), { alg: 'HS256' })}`), null);
  const noExp = claims(); delete noExp.exp;
  assert.equal(await verify(`Bearer ${token(noExp)}`), null);
  assert.equal(await verify(`Bearer ${token(claims({ exp: String(nowS() + 600) }))}`), null);
  assert.equal(await verify(`Bearer ${token(claims({ exp: null }))}`), null);
});

test('a non-200 certs reply refuses the token and is NOT cached for the next request', async () => {
  delete require.cache[require.resolve('../src/firebaseAuth')];
  const verify = require('../src/firebaseAuth').makeFirebaseVerifier({ projectId: PROJECT, logLabel: 'verifyFirebaseToken failed' });
  global.fetch = async () => ({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) });
  const [r1, w1] = await withLogs(() => verify(`Bearer ${token(claims())}`));
  assert.equal(r1, null);
  assert.match(w1[0][1], /HTTP 503/);
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ k1: pem(good) }) });
  const c = claims();
  assert.deepEqual(await verify(`Bearer ${token(c)}`), c);
});
