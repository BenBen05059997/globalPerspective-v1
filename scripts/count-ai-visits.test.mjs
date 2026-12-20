import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateRows, classifyRequest, formatTsv, matchVisitor, parseWranglerToken, VISITORS } from './count-ai-visits.mjs';

test('matchVisitor identifies assistants and crawlers without cross-matching', () => {
  assert.equal(matchVisitor('Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://exa.ai)')?.name, 'ExaSearchBot');
  assert.equal(matchVisitor('ExaUser/1.0')?.name, 'ExaUser');
  assert.equal(matchVisitor('Mozilla/5.0 AppleWebKit/537.36 (compatible; GPTBot/1.2)')?.name, 'GPTBot');
  assert.equal(matchVisitor('ChatGPT-User/1.0')?.name, 'ChatGPT-User');
  assert.equal(matchVisitor('Claude-User/1.0')?.name, 'Claude-User');
  assert.equal(matchVisitor('ClaudeBot/1.0')?.name, 'ClaudeBot');
  assert.equal(matchVisitor('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0'), null);
});

test('classifyRequest separates pages, /data/*, discovery, 404s, and assets', () => {
  assert.equal(classifyRequest('/weekly/thread/thread-abc', 200), 'pages');
  assert.equal(classifyRequest('/today', 200), 'pages');
  assert.equal(classifyRequest('/rss', 200), 'pages');
  assert.equal(classifyRequest('/WHITEPAPER.md', 200), 'pages');
  assert.equal(classifyRequest('/data/record/views/index/today.json', 200), 'data');
  assert.equal(classifyRequest('/robots.txt', 200), 'discovery');
  assert.equal(classifyRequest('/sitemap.xml', 200), 'discovery');
  assert.equal(classifyRequest('/llms.txt', 200), 'discovery');
  assert.equal(classifyRequest('/.git/config', 404), 'not_found');
  assert.equal(classifyRequest('/weekly/thread/missing', 404), 'not_found');
  assert.equal(classifyRequest('/assets/index-fukSSR49.js', 200), 'assets');
  assert.equal(classifyRequest('/config.js', 200), 'assets');
  assert.equal(classifyRequest('/api/errors', 204), 'assets');
  assert.equal(classifyRequest('/cdn-cgi/speculation', 200), 'assets');
});

test('aggregateRows and formatTsv output one visitor per line with exact totals', () => {
  const sample = [
    { count: 10, dimensions: { userAgent: 'ExaUser/1.0', clientRequestPath: '/briefings', edgeResponseStatus: 200 } },
    { count: 4, dimensions: { userAgent: 'ExaUser/1.0', clientRequestPath: '/data/world/latest.json', edgeResponseStatus: 200 } },
    { count: 2, dimensions: { userAgent: 'ChatGPT-User/1.0', clientRequestPath: '/.git/config', edgeResponseStatus: 404 } },
    { count: 3, dimensions: { userAgent: 'Claude-User/1.0', clientRequestPath: '/robots.txt', edgeResponseStatus: 200 } },
    { count: 7, dimensions: { userAgent: 'ExaSearchBot/1.0', clientRequestPath: '/assets/app.js', edgeResponseStatus: 200 } },
    { count: 50, dimensions: { userAgent: 'Mozilla/5.0 Safari/605.1', clientRequestPath: '/', edgeResponseStatus: 200 } },
  ];
  const { rows, totalEyeball } = aggregateRows(sample);
  assert.equal(totalEyeball, 76);
  assert.equal(rows.length, VISITORS.length);
  const exaUser = rows.find((r) => r.visitor === 'ExaUser');
  assert.deepEqual(exaUser, { visitor: 'ExaUser', group: 'assistant', pages: 10, data: 4, discovery: 0, not_found: 0, assets: 0, total: 14 });
  const chatgpt = rows.find((r) => r.visitor === 'ChatGPT-User');
  assert.deepEqual(chatgpt, { visitor: 'ChatGPT-User', group: 'assistant', pages: 0, data: 0, discovery: 0, not_found: 2, assets: 0, total: 2 });

  const tsv = formatTsv({ windowStart: '2026-12-19T00:00:00.000Z', windowEnd: '2026-12-20T00:00:00.000Z', totalEyeball, rows });
  const dataLines = tsv.trim().split('\n').filter((l) => !l.startsWith('#'));
  assert.equal(dataLines.length, VISITORS.length + 1);
  assert.equal(dataLines[0], 'visitor\tgroup\tpages\tdata\tdiscovery\t404s\tassets\ttotal');
  assert.ok(dataLines.includes('ExaUser\tassistant\t10\t4\t0\t0\t0\t14'));
});

test('parseWranglerToken extracts oauth_token and expiration_time', () => {
  const parsed = parseWranglerToken('oauth_token = "tok123"\nexpiration_time = "2026-12-20T12:00:00.000Z"\n');
  assert.equal(parsed.token, 'tok123');
  assert.equal(parsed.expiresAt, Date.parse('2026-12-20T12:00:00.000Z'));
});
