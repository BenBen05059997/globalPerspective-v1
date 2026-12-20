'use strict';

const { createVerify } = require('crypto');

const CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const CERT_TIMEOUT_MS = 10000;

let _certCache = null;
let _certCacheExpiry = 0;

async function getGoogleCerts() {
  const now = Date.now();
  if (_certCache && now < _certCacheExpiry) return _certCache;
  const res = await fetch(CERT_URL, { signal: AbortSignal.timeout(CERT_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Google certs HTTP ${res.status}`);
  const certs = await res.json();
  if (!certs || typeof certs !== 'object') throw new Error('Google certs reply is not an object');
  _certCache = certs;
  _certCacheExpiry = now + 3600 * 1000;
  return _certCache;
}

function makeFirebaseVerifier({ projectId, logLabel } = {}) {
  return async function verifyFirebaseToken(authHeader) {
    if (!authHeader?.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7);
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (header.alg !== 'RS256') return null;
      const now = Math.floor(Date.now() / 1000);
      if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp < now) return null;
      if (projectId && payload.aud !== projectId) return null;
      if (projectId && payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
      const certs = await getGoogleCerts();
      const cert = certs[header.kid];
      if (!cert) return null;
      const verifier = createVerify('SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      return verifier.verify(cert, parts[2], 'base64url') ? payload : null;
    } catch (err) {
      if (logLabel) console.warn(logLabel, err.message);
      return null;
    }
  };
}

module.exports = { makeFirebaseVerifier };
