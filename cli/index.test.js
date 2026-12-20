'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fixtures = require('./test/fixtures/sample-views.json');
const { cmdThread, cmdCountriesJson, loadStory, loadCountries } = require('./index.js');

const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');

function makeFetch(routes) {
  return async (url) => {
    if (Object.prototype.hasOwnProperty.call(routes, url)) {
      const body = routes[url];
      if (body === null) return { ok: false, status: 404, json: async () => null };
      return { ok: true, status: 200, json: async () => body };
    }
    return { ok: false, status: 404, json: async () => null };
  };
}

const BASE = 'https://globalperspective.net/data/record/views';

const mockFetch = makeFetch({
  [`${BASE}/stories/thread-trump-tells-south-korean-presi-34d688.json`]: fixtures.unanalysedStory,
  [`${BASE}/stories/thread-israeli-artillery-hits-un-faci-b680f9.json`]: fixtures.writtenLateStory,
  [`${BASE}/stories/thread-iranian-navy-reports-tanker-on-efc81f.json`]: fixtures.analysedStory,
  [`${BASE}/stories/thread-saudi-arabia-and-yemen-call-fo-4e946d.json`]: fixtures.aliasStory,
  [`${BASE}/index/countries.json`]: fixtures.countriesIndex,
});

test('gp thread prints steps, dates, sources, and no-analysis notice for an unanalysed story', async () => {
  const lines = [];
  await cmdThread('thread-trump-tells-south-korean-presi-34d688', {
    fetchImpl: mockFetch,
    log: (s = '') => lines.push(stripAnsi(s)),
    errLog: () => {},
    exit: () => { throw new Error('unexpected exit'); },
  });
  const out = lines.join('\n');

  assert.match(out, /No analysis yet for this story\./);
  assert.match(out, /2026-12-18 \[start\]/);
  assert.match(out, /2026-12-19 \[move\]/);
  assert.match(out, /- BBC: Trump tells South Korean president/);
  assert.match(out, /https:\/\/www\.bbc\.co\.uk\/news\/articles\/example\?at_medium=RSS&at_campaign=rss/);
  assert.doesNotMatch(out, /&amp;/);
  assert.match(out, /- Euronews \(2026-12-19\): Trump threatens to withdraw US troops/);
  assert.doesNotMatch(out, /BBC \(2026-12-18\)/);
  assert.doesNotMatch(out, /SENTINEL_EXCERPT_DO_NOT_EMIT/);
  assert.doesNotMatch(out, /Placed article row should be skipped/);
  assert.ok(out.indexOf('- BBC:') < out.indexOf('- Bangkok Post:'));
});

test('gp thread --json returns public story steps and sources without snippets for an unanalysed story', async () => {
  const lines = [];
  await cmdThread('thread-trump-tells-south-korean-presi-34d688', {
    json: true,
    fetchImpl: mockFetch,
    log: (s = '') => lines.push(s),
    errLog: () => {},
    exit: () => { throw new Error('unexpected exit'); },
  });
  const parsed = JSON.parse(lines.join('\n'));

  assert.equal(parsed.threadId, 'thread-trump-tells-south-korean-presi-34d688');
  assert.equal(parsed.analysis, null);
  assert.equal(parsed.entries.length, 2);
  assert.equal(parsed.entries[0].sources[0].outlet, 'BBC');
  assert.equal(parsed.entries[0].sources[0].url, 'https://www.bbc.co.uk/news/articles/example?at_medium=RSS&at_campaign=rss');
  assert.equal('snippet' in parsed.entries[0].sources[0], false);
  assert.equal('publishedAt' in parsed.entries[0].sources[0], false);
  assert.equal(parsed.entries[1].sources[0].publishedAt, '2026-12-19T01:17:07.000Z');
  assert.doesNotMatch(lines.join('\n'), /SENTINEL_EXCERPT_DO_NOT_EMIT/);
});

test('gp thread orders start step first and prints writtenLate markers', async () => {
  const lines = [];
  await cmdThread('thread-israeli-artillery-hits-un-faci-b680f9', {
    fetchImpl: mockFetch,
    log: (s = '') => lines.push(stripAnsi(s)),
    errLog: () => {},
    exit: () => { throw new Error('unexpected exit'); },
  });
  const out = lines.join('\n');

  assert.ok(out.indexOf('[start]') < out.indexOf('[move]'));
  assert.match(out, /Written 2026-12-18 from articles saved on 2026-12-16/);
  assert.match(out, /Written 2026-12-18 from articles saved on 2026-12-17/);
  assert.doesNotMatch(out, /&amp;/);
});

test('gp thread prints analysis judgment header, uses view stepCount, drops redated repeats, and follows aliasOf', async () => {
  const story = await loadStory('thread-saudi-arabia-and-yemen-call-fo-4e946d', mockFetch);
  assert.equal(story.threadId, 'thread-iranian-navy-reports-tanker-on-efc81f');
  assert.equal(story.stepCount, 24);
  assert.equal(story.entries.length, 1);
  assert.equal(story.entries[0].date, '2026-12-20');

  const lines = [];
  await cmdThread('thread-saudi-arabia-and-yemen-call-fo-4e946d', {
    fetchImpl: mockFetch,
    log: (s = '') => lines.push(stripAnsi(s)),
    errLog: () => {},
    exit: () => { throw new Error('unexpected exit'); },
  });
  const out = lines.join('\n');

  assert.match(out, /Tanker fires in the Strait of Hormuz/);
  assert.match(out, /24 steps · 18 days/);
  assert.match(out, /ANALYSIS \(our model's judgment\)/);
  assert.match(out, /HIGH \(84\/100\)/);
  assert.match(out, /First paragraph summary of the maritime escalation\./);
  assert.doesNotMatch(out, /2026-12-21/);
  assert.match(out, /Full story at https:\/\/globalperspective\.net\/weekly\/thread\/thread-iranian-navy-reports-tanker-on-efc81f/);
});

test('gp thread exits 1 on missing id and handles unknown story cleanly', async () => {
  let exitCode = null;
  const errs = [];
  await cmdThread(undefined, {
    json: true,
    fetchImpl: mockFetch,
    log: () => {},
    errLog: (s = '') => errs.push(stripAnsi(s)),
    exit: (code) => { exitCode = code; },
  });
  assert.equal(exitCode, 1);
  assert.match(errs.join('\n'), /Usage: gp thread <threadId>/);

  const lines = [];
  await cmdThread('thread-does-not-exist-000000', {
    fetchImpl: mockFetch,
    log: (s = '') => lines.push(stripAnsi(s)),
    errLog: () => {},
    exit: () => { throw new Error('unexpected exit'); },
  });
  assert.match(lines.join('\n'), /No story found for "thread-does-not-exist-000000"\./);
});

test('gp countries --json returns countries from index/countries.json sorted by riskScore', async () => {
  const lines = [];
  await cmdCountriesJson({
    fetchImpl: mockFetch,
    log: (s = '') => lines.push(s),
  });
  const parsed = JSON.parse(lines.join('\n'));

  assert.equal(parsed.count, 3);
  assert.equal('entries' in parsed, false);
  assert.deepEqual(
    parsed.countries.map((c) => c.iso3),
    ['ISR', 'ARE', 'USA'],
  );
  assert.equal(parsed.countries[0].countryName, 'Israel');
  assert.equal(parsed.countries[0].riskScore, 82);
  assert.equal(parsed.countries[1].url, 'https://globalperspective.net/weekly/country/UAE');
  assert.equal(parsed.countries[2].url, 'https://globalperspective.net/weekly/country/United%20States');

  const loaded = await loadCountries(mockFetch);
  assert.equal(loaded.count, 3);
});
