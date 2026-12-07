'use strict';

// Firebase JWT verification without firebase-admin. A local copy of the logic in backend/shared/src/firebaseAuth.js
// (makeFirebaseVerifier), which the read-api Lambdas use; newsBoard is the one Lambda still on its own copy.
// verifyFirebaseToken('Bearer <jwt>') -> payload | null. The project id comes from FIREBASE_PROJECT_ID.

const { createVerify } = require('crypto');

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
// Time limit of the certs fetch, below the Lambda timeout (15 s). A fetch past it throws inside verifyFirebaseToken's try: the token is refused (null).
const CERT_TIMEOUT_MS = 10000;

let _certCache = null;
let _certCacheExpiry = 0;

async function getGoogleCerts() {
  const now = Date.now();
  if (_certCache && now < _certCacheExpiry) return _certCache;
  const res = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com', { signal: AbortSignal.timeout(CERT_TIMEOUT_MS) });
  _certCache = await res.json();
  _certCacheExpiry = now + 3600 * 1000;
  return _certCache;
}

async function verifyFirebaseToken(authHeader) {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) return null;
    if (FIREBASE_PROJECT_ID && payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (FIREBASE_PROJECT_ID && payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    const certs = await getGoogleCerts();
    const cert = certs[header.kid];
    if (!cert) return null;
    const verifier = createVerify('SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    return verifier.verify(cert, parts[2], 'base64url') ? payload : null;
  } catch (err) {
    console.warn('verifyFirebaseToken: parse/verify failed', err.message);
    return null;
  }
}

module.exports = { verifyFirebaseToken };
