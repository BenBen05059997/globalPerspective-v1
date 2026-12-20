'use strict';

const status = (e) => (e && e.$metadata && e.$metadata.httpStatusCode) || 0;
const named = (e, ...names) => e && (names.includes(e.name) || names.includes(e.Code) || names.includes(e.code));

function makeS3Json({ client, GetObjectCommand, PutObjectCommand, bucket }) {
  const body = (obj) => `${JSON.stringify(obj)}\n`;

  async function getJson(key) {
    try {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const text = typeof res.Body.transformToString === 'function' ? await res.Body.transformToString() : String(res.Body);
      return JSON.parse(text);
    } catch (e) {
      if (named(e, 'NoSuchKey', 'NotFound') || status(e) === 404) return null;
      throw e;
    }
  }

  async function getJsonEtag(key) {
    try {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const text = typeof res.Body.transformToString === 'function' ? await res.Body.transformToString() : String(res.Body);
      return { obj: JSON.parse(text), etag: res.ETag || null };
    } catch (e) {
      if (named(e, 'NoSuchKey', 'NotFound') || status(e) === 404) return { obj: null, etag: null };
      throw e;
    }
  }

  async function putJsonIf(key, obj, etag) {
    try {
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: body(obj), ContentType: 'application/json', CacheControl: 'no-cache',
        ...(etag ? { IfMatch: etag } : { IfNoneMatch: '*' }),
      }));
      return true;
    } catch (e) {
      if (named(e, 'PreconditionFailed') || status(e) === 412) return false;
      throw e;
    }
  }

  async function putOnce(key, obj) {
    try {
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: body(obj), ContentType: 'application/json', IfNoneMatch: '*',
      }));
      return true;
    } catch (e) {
      if (named(e, 'PreconditionFailed') || status(e) === 412) return false;
      throw e;
    }
  }

  async function putLatest(key, obj) {
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: key, Body: body(obj), ContentType: 'application/json', CacheControl: 'no-cache',
    }));
  }

  const lineBody = (events) => events.map((e) => `${JSON.stringify(e)}\n`).join('');

  async function getLines(key) {
    let res;
    try {
      res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    } catch (e) {
      if (named(e, 'NoSuchKey', 'NotFound') || status(e) === 404) return { lines: [], etag: null };
      throw e;
    }
    const text = typeof res.Body.transformToString === 'function' ? await res.Body.transformToString() : String(res.Body);
    const lines = text.split('\n').filter((l) => l.trim()).map((l, i) => {
      try { return JSON.parse(l); } catch (e) { throw new Error(`s3json: ${key} line ${i + 1} is not JSON`); }
    });
    return { lines, etag: res.ETag || null };
  }

  async function appendLines(key, events, { idKey = 'eventId', retries = 3 } = {}) {
    const incoming = Array.isArray(events) ? events : [];
    incoming.forEach((e) => { if (!e || e[idKey] === undefined || e[idKey] === null || e[idKey] === '') throw new Error(`s3json: appendLines needs a ${idKey} on every event`); });
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const { lines, etag } = await getLines(key);
      const seen = new Set(lines.map((l) => l && l[idKey]));
      const fresh = [];
      for (const e of incoming) { if (!seen.has(e[idKey])) { seen.add(e[idKey]); fresh.push(e); } }
      if (!fresh.length) return { stored: lines, appended: 0, skipped: incoming.length };
      const stored = lines.concat(fresh);
      try {
        await client.send(new PutObjectCommand({
          Bucket: bucket, Key: key, Body: lineBody(stored), ContentType: 'application/x-ndjson',
          ...(etag ? { IfMatch: etag } : { IfNoneMatch: '*' }),
        }));
        return { stored, appended: fresh.length, skipped: incoming.length - fresh.length };
      } catch (e) {
        if (!(named(e, 'PreconditionFailed') || status(e) === 412)) throw e;
      }
    }
    throw new Error(`s3json: appendLines(${key}) lost the write race ${retries + 1} times (412); nothing was written by this call`);
  }

  return { getJson, getJsonEtag, putJsonIf, putOnce, putLatest, getLines, appendLines };
}

module.exports = { makeS3Json };
