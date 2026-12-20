'use strict';

function makeStore({s3json, client, PutObjectCommand, bucket}) {
  const put = (key, text, ContentType) => client.send(new PutObjectCommand({Bucket: bucket, Key: key, Body: text, ContentType, CacheControl: 'no-cache'}));
  return {
    getJson: s3json.getJson,
    getLines: async (key) => (await s3json.getLines(key)).lines,
    putJson: (key, obj) => put(key, `${JSON.stringify(obj)}\n`, 'application/json'),
    putLines: (key, lines) => put(key, lines.map((l) => `${JSON.stringify(l)}\n`).join(''), 'application/x-ndjson'),
  };
}

module.exports = {makeStore};
