'use strict';

const OPS_KEY = 'monitoring/ops.json';

function operatorUids(value) {
  return new Set(String(value || '').split(',').map((s) => s.trim()).filter(Boolean));
}

const forbidden = { statusCode: 403, body: { success: false, error: 'The ops page is not available for this account.' } };

async function opsReply({ authHeader, verify, uids, read }) {
  if (!uids.size || !authHeader) return forbidden;
  const claims = await verify(authHeader);
  const uid = claims && (claims.user_id || claims.sub);
  if (!uid || !uids.has(uid)) return forbidden;
  return { statusCode: 200, body: { success: true, data: await read(OPS_KEY) } };
}

function s3JsonReader({ bucket, region }) {
  let client;
  return async function read(key) {
    const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
    client = client || new S3Client({ region });
    try {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return JSON.parse(await res.Body.transformToString());
    } catch (e) {
      if (e && (e.name === 'NoSuchKey' || e.name === 'NotFound' || (e.$metadata && e.$metadata.httpStatusCode === 404))) return null;
      throw e;
    }
  };
}

module.exports = { OPS_KEY, operatorUids, opsReply, s3JsonReader };
