'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

process.env.TOPICS_DDB_TABLE = 'topics';
process.env.SUMMARIZE_PREDICT_TABLE = 'summary';
const items = {};
const files = {};
const reads = [];
const original = Module._load;
Module._load = function load(name, ...args) {
  if (name === '@aws-sdk/lib-dynamodb') {
    class Cmd { constructor(input) { this.input = input; } }
    return { GetCommand: Cmd, ScanCommand: Cmd, QueryCommand: Cmd, BatchGetCommand: Cmd, DynamoDBDocumentClient: { from: () => ({ send: async (c) => { reads.push(`ddb:${c.input.Key && c.input.Key.id}`); return { Item: items[c.input.Key && c.input.Key.id] }; } }) } };
  }
  if (name === '@aws-sdk/client-s3') {
    class GetObjectCommand { constructor(input) { this.input = input; } }
    class S3Client { async send(c) { reads.push(`s3:${c.input.Key}`); const v = files[c.input.Key]; if (v === undefined) { const e = new Error('nf'); e.name = 'NoSuchKey'; throw e; } return { Body: { transformToString: async () => JSON.stringify(v) } }; } }
    return { S3Client, GetObjectCommand };
  }
  if (name.startsWith('@aws-sdk/')) return new Proxy({}, { get: () => class {} });
  return original.call(this, name, ...args);
};
const { handler } = require('../src/index.js');
test.after(() => { Module._load = original; });

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const entry = (n, h) => ({
  topicId: `Topic ${n}-${n}`, threadId: `thread-t${n}`, title: `Title & ${n}`, category: 'conflict', regions: ['France', 'Spain'],
  sources: [1, 2, 3].map((k) => ({ source: `outlet${k}.com`, title: `Src ${k}`, url: `https://outlet${k}.com/${n}` })),
  archivedAt: hoursAgo(h), generationId: 'g', ai: { summary: `## Heading\n**Bold** summary ${n} <b>` },
});
const entries = [entry(1, 3), entry(2, 2), entry(3, 30)];
const event = { headers: {}, httpMethod: 'GET', queryStringParameters: { action: 'rss' }, requestContext: { domainName: 'x.example', stage: 'default' } };
const run = async (mode) => {
  process.env.RECORD_READS = mode;
  reads.length = 0;
  const res = await handler(event);
  assert.equal(res.statusCode, 200);
  return res.body;
};
const setup = ({ ddb = true, view = true, fresh = true } = {}) => {
  for (const k of Object.keys(items)) delete items[k];
  for (const k of Object.keys(files)) delete files[k];
  if (ddb) items['today-archive'] = { id: 'today-archive', entries, updatedAt: hoursAgo(2) };
  if (view) {
    files['record/views/index/today.json'] = {
      schemaVersion: 1, updatedAt: hoursAgo(2), latest: null,
      entries: entries.map((e) => ({ ...e, eventId: `ev-${e.topicId}`, sources: [...e.sources, { source: 'extra.com', url: 'https://extra.com/x' }] })),
    };
  }
  files['record/views/manifest.json'] = { builtAt: fresh ? hoursAgo(1) : hoursAgo(30) };
};

test('ddb (default): only DynamoDB is read; the feed holds the entries of the last 24 h, sorted newest first', async () => {
  setup();
  const xml = await run('ddb');
  assert.equal((xml.match(/<item>/g) || []).length, 2);
  assert.match(xml, /<title>Title &amp; 1<\/title>/);
  assert.ok(xml.indexOf('<title>Title &amp; 2</title>') < xml.indexOf('<title>Title &amp; 1</title>'), 'newer batch first');
  assert.deepEqual(reads, ['ddb:today-archive']);
});

test('record: the same XML as ddb, DynamoDB not read', async () => {
  setup();
  const fromDdb = await run('ddb');
  const fromRecord = await run('record');
  assert.equal(fromRecord, fromDdb);
  assert.ok(!reads.some((r) => r.startsWith('ddb:')), reads.join());
});

test('record with no view, or a stale one, answers from DynamoDB', async () => {
  setup({ view: false });
  const a = await run('record');
  assert.equal((a.match(/<item>/g) || []).length, 2);
  assert.ok(reads.includes('ddb:today-archive'));
  setup({ fresh: false });
  await run('record');
  assert.ok(reads.includes('ddb:today-archive'));
  assert.ok(!reads.includes('s3:record/views/index/today.json'), 'a stale manifest stops the view read');
});

test('compare: the DynamoDB feed is returned and both sources are read', async () => {
  setup();
  const xml = await run('compare');
  assert.equal((xml.match(/<item>/g) || []).length, 2);
  assert.ok(reads.includes('ddb:today-archive') && reads.includes('s3:record/views/index/today.json'));
});

test('record with the latest-run fallback: no today-archive entries -> topics of the run, same feed as the latest item', async () => {
  setup({ ddb: false });
  const topic = (n) => ({ topicId: `Topic ${n}-${n}`, id: `Topic ${n}-${n}`, title: `Title ${n}`, category: 'politics', regions: ['France'], sources: [{ source: 's.com', url: 'https://s.com/a' }], threadId: null });
  const upd = hoursAgo(2);
  items.latest = { id: 'latest', topics: [topic(1), topic(2)], updatedAt: upd };
  files['record/views/index/today.json'] = {
    schemaVersion: 1, updatedAt: upd,
    latest: { updatedAt: upd, topicIds: ['Topic 1-1', 'Topic 2-2'], model: 'm', limit: 13, generationId: 'g', generatedDate: 'd', generatedYear: 2026 },
    entries: [1, 2].map((n) => ({ ...topic(n), eventId: `e${n}`, archivedAt: hoursAgo(40), generationId: 'g', ai: null })),
  };
  const fromDdb = await run('ddb');
  const fromRecord = await run('record');
  assert.equal(fromRecord, fromDdb);
  assert.equal((fromRecord.match(/<item>/g) || []).length, 2);
});

test('story items link to their page, others keep the publisher link; guid is the topic id; self link is the public /rss', async () => {
  setup();
  const batchAt = hoursAgo(1);
  const at = (i) => ({ ...entry(i, 1), archivedAt: batchAt, sources: [{ url: `https://pub${i}.com/a` }] });
  const list = [
    { ...at(1), threadId: 'thread-a' },
    { ...at(2), threadId: null },
    { ...at(3), threadId: '   ' },
    { ...at(4), threadId: 42 },
    { ...at(5), threadId: null, sources: [] },
    { ...at(6), threadId: ' thread-b ' },
    { ...at(7), threadId: 'thread-b' },
    { ...at(8), threadId: null, topicId: undefined, title: 'No id' },
  ];
  items['today-archive'] = { id: 'today-archive', entries: list, updatedAt: hoursAgo(2) };
  const xml = await run('ddb');
  const rendered = xml.match(/<item>[\s\S]*?<\/item>/g);
  assert.equal(rendered.length, 8);
  const linkOf = (n) => rendered[n].match(/<link>(.*?)<\/link>/)[1];
  const guidOf = (n) => rendered[n].match(/<guid isPermaLink="false">(.*?)<\/guid>/)[1];
  assert.equal(linkOf(0), 'https://globalperspective.net/weekly/thread/thread-a');
  assert.equal(linkOf(1), 'https://pub2.com/a');
  assert.equal(linkOf(2), 'https://pub3.com/a');
  assert.equal(linkOf(3), 'https://pub4.com/a');
  assert.equal(linkOf(4), 'https://globalperspective.net');
  assert.equal(linkOf(5), 'https://globalperspective.net/weekly/thread/thread-b');
  assert.equal(linkOf(6), linkOf(5));
  assert.notEqual(guidOf(5), guidOf(6));
  assert.equal(guidOf(0), 'Topic 1-1');
  assert.equal(guidOf(7), 'No id');
  assert.match(xml, /<atom:link href="https:\/\/globalperspective\.net\/rss" rel="self"/);
  items['today-archive'].entries.reverse();
  assert.ok((await run('ddb')).includes('<guid isPermaLink="false">Topic 1-1</guid>'));
});

test('the latest-run fallback links story topics to their page too', async () => {
  setup({ ddb: false, view: false });
  items.latest = { id: 'latest', updatedAt: hoursAgo(2), topics: [
    { topicId: 'T-1', title: 'One', category: 'politics', sources: [{ url: 'https://s.com/a' }], threadId: 'thread-z' },
    { topicId: 'T-2', title: 'Two', category: 'politics', sources: [{ url: 'https://s.com/b' }], threadId: null },
  ] };
  const rendered = (await run('ddb')).match(/<item>[\s\S]*?<\/item>/g);
  assert.match(rendered[0], /<link>https:\/\/globalperspective\.net\/weekly\/thread\/thread-z<\/link>[\s\S]*<guid isPermaLink="false">T-1<\/guid>/);
  assert.match(rendered[1], /<link>https:\/\/s\.com\/b<\/link>/);
});

test('RSS cuts summaries on whole sentences or words (never mid-word), links sources with &amp; cleaned, prints dates only when stored, shows writtenLate, and never leaks excerpts', async () => {
  setup({ view: false });
  const s1 = 'First complete sentence about maritime patrols in the Red Sea and diplomatic talks in Muscat over transit safety for tankers and cargo crews across the corridor.';
  const s2 = 'Second complete sentence adding verified ministerial statements and official port authority notices issued after the emergency meeting.';
  const s3 = `${' Verylongword'.repeat(45)} trailing sentence that pushes the summary well past seven hundred characters so it must be cut cleanly.`;
  const longNoPunct = `Opening clause without sentence punctuation${' supercalifragilisticexpialidocious'.repeat(25)}`;

  const newerBatch = hoursAgo(1);
  const olderBatch = hoursAgo(4);
  items['today-archive'] = {
    id: 'today-archive',
    updatedAt: newerBatch,
    entries: [
      {
        topicId: 'Older-1', threadId: 'thread-old', title: 'Older batch item', category: 'conflict', regions: ['Oman'],
        archivedAt: olderBatch,
        writtenLate: { slot: '2026-12-16T20:15:00Z', writtenAt: '2026-12-18T01:00:00Z' },
        ai: { summary: longNoPunct },
        sources: [
          { outlet: 'Secondary Outlet', url: 'https://sec.example/1', tier: 'secondary', snippet: 'SECRET_RSS_SNIPPET_SEC' },
          { outlet: 'BBC', url: 'https://www.bbc.com/news/1?at_medium=RSS&amp;at_campaign=rss', publishedAt: '2026-12-20T01:00:00Z', tier: 'primary', snippet: 'SECRET_RSS_SNIPPET_PRI' },
          { outlet: 'NoDateWire', url: 'https://nodate.example/2', tier: 'primary', snippet: 'SECRET_RSS_SNIPPET_NODATE' },
        ],
      },
      {
        topicId: 'Newer-A', threadId: 'thread-new-a', title: 'Newer batch rank 1', category: 'politics', regions: ['Iran'],
        archivedAt: newerBatch,
        ai: { summary: `${s1} ${s2} ${s3}` },
        sources: [{ outlet: 'Reuters', url: 'https://reuters.com/a' }],
      },
      {
        topicId: 'Newer-B', threadId: null, title: 'Newer batch rank 2', category: 'politics', regions: ['Iran'],
        archivedAt: newerBatch,
        ai: { summary: 'Short complete sentence.' },
        sources: [{ outlet: 'BBC', url: 'https://www.bbc.com/news/2?a=1&amp;b=2' }],
      },
    ],
  };

  const xml = await run('ddb');
  const rendered = xml.match(/<item>[\s\S]*?<\/item>/g);
  assert.equal(rendered.length, 3);
  assert.match(rendered[0], /<title>Newer batch rank 1<\/title>/, 'newest batch first, intra-batch rank 1 preserved');
  assert.match(rendered[1], /<title>Newer batch rank 2<\/title>/, 'newest batch intra-batch rank 2 preserved');
  assert.match(rendered[2], /<title>Older batch item<\/title>/, 'older batch last');

  assert.match(rendered[0], /our headline, written by AI from the sources below/);
  assert.match(rendered[0], /official port authority notices issued after the emergency meeting\.<\/p>/, 'cut cleanly at end of complete sentence');
  assert.doesNotMatch(rendered[0], /Verylongword/);

  assert.match(rendered[1], /<link>https:\/\/www\.bbc\.com\/news\/2\?a=1&amp;b=2<\/link>/, 'publisher fallback URL has normalized &amp;');

  assert.match(rendered[2], /Written 18 Dec from articles saved on 16 Dec/);
  assert.match(rendered[2], /supercalifragilisticexpialidocious…<\/p>/, 'long unpunctuated text cuts at whole word boundary, never mid-word');
  assert.ok(
    rendered[2].indexOf('<a href="https://www.bbc.com/news/1?at_medium=RSS&amp;at_campaign=rss">BBC</a> (2026-12-20)')
      < rendered[2].indexOf('Secondary Outlet'),
    'primary source listed before secondary with clean link and stored date',
  );
  assert.match(rendered[2], /<a href="https:\/\/nodate\.example\/2">NoDateWire<\/a>,/, 'no date printed when publishedAt is absent');
  assert.doesNotMatch(rendered[2], /&amp;amp;|SECRET_RSS_SNIPPET/);
});
