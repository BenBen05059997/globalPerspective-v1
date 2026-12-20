'use strict';
const fs = require('node:fs');

globalThis.fetch = async (url, opts = {}) => {
  fs.appendFileSync(process.env.FAKE_FETCH_LOG, `${JSON.stringify({ url, method: opts.method, headers: opts.headers, body: JSON.parse(opts.body || 'null') })}\n`);
  const status = Number(process.env.FAKE_FETCH_STATUS || 200);
  const ok = status >= 200 && status < 300;
  return { ok, status, text: async () => JSON.stringify(ok ? { id: 'em_fake_1' } : { message: 'fake failure' }) };
};
