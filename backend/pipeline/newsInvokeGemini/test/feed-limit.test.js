'use strict';
// The time limit of a feed fetch covers the whole call. A feed that answers its headers and then never sends its body ends at the limit:
// it gives no articles, and the run goes on with the other feeds. Before, the limit stopped at the headers and such a feed held the run.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runHandler } = require('./fakes');
const { shortTimeouts } = require('../../../shared/test/hangingFetch');

test('a feed whose body stalls after the headers ends at the 10 s limit: no articles from that feed, the other feeds are read and the run completes', { timeout: 5000 }, async (t) => {
  const limits = shortTimeouts(t);
  t.mock.method(console, 'warn', () => {});
  let stalled = null;
  const feedReply = (feed, opts) => {
    stalled = stalled || feed.name;
    if (feed.name !== stalled) return undefined;
    return { ok: true, status: 200, text: () => new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(opts.signal.reason), { once: true })) };
  };
  const { result, s3 } = await runHandler({ feedReply });
  assert.equal(result.count, 1);
  const captured = s3.keys().filter((k) => k.startsWith('record/inbox/articles/')).flatMap((k) => s3.lines(k));
  assert.ok(captured.length > 0);
  assert.ok(stalled && captured.every((l) => l.feed !== stalled), `articles of the stalled feed ${stalled} were captured`);
  assert.ok(limits.length > 1 && limits.every((ms) => ms === 10000), `every feed fetch carries the 10 s limit: ${limits}`);
});
