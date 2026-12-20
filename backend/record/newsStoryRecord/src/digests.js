'use strict';

const crypto = require('crypto');

const DIGESTS_KEY = 'digests.json';

const bodyOf = (obj) => `${JSON.stringify(obj)}\n`;
const md5Of = (obj) => {
  const {builtFrom, ...content} = obj;
  return crypto.createHash('md5').update(bodyOf(content)).digest('hex');
};

async function readDigests(s3json, prefix) {
  try {
    const d = await s3json.getJson(`${prefix}views/${DIGESTS_KEY}`);
    if (d && d.files && typeof d.files === 'object' && !Array.isArray(d.files)) return {files: d.files, state: 'read'};
  } catch (e) { /* unreadable: treated as missing */ }
  return {files: {}, state: 'missing'};
}

module.exports = {DIGESTS_KEY, bodyOf, md5Of, readDigests};
