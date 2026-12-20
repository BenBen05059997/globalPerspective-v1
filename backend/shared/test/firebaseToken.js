'use strict';
const { generateKeyPairSync, createSign } = require('node:crypto');

const PROJECT = 'gp-test';
const goodKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = (k) => k.publicKey.export({ type: 'spki', format: 'pem' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const nowS = () => Math.floor(Date.now() / 1000);

function token(claims = {}, { key = goodKey, kid = 'k1' } = {}) {
  const head = b64({ alg: 'RS256', kid });
  const body = b64({ aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, sub: 'u1', exp: nowS() + 600, ...claims });
  const sig = createSign('SHA256').update(`${head}.${body}`).sign(key.privateKey).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const bearer = (claims, opts) => `Bearer ${token(claims, opts)}`;

let realFetch;
function installCerts() {
  realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ k1: pem(goodKey) }) });
}
function restoreFetch() { globalThis.fetch = realFetch; }

module.exports = { PROJECT, otherKey, token, bearer, installCerts, restoreFetch, nowS };
