'use strict';

const RETRIES = 5;

function makeManifest(s3json) {
  async function addDays(key, dates) {
    for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
      const {obj, etag} = await s3json.getJsonEtag(key);
      const old = obj && Array.isArray(obj.days) ? obj.days : [];
      const days = [...new Set([...old, ...dates])].sort();
      if (obj && days.length === old.length) return old;
      if (await s3json.putJsonIf(key, {schemaVersion: 1, days}, etag)) return days;
    }
    throw new Error(`manifest: ${key} lost the write race ${RETRIES + 1} times (412)`);
  }
  return {addDays};
}

module.exports = {makeManifest};
