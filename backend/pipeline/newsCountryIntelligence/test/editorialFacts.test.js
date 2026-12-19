'use strict';
// Editorial facts gating: only country_facts.json entries with verified === true get the OPERATOR-VERIFIED
// heading; unverified entries (such as Israel) are never injected, and auto-fetched Wikidata/ACLED facts
// carry an honest auto-fetched heading and refresh cleanly on warm containers.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadWithFacts(ddbRecord) {
  const original = Module._load;
  Module._load = function (name, ...args) {
    if (name === '@aws-sdk/client-dynamodb') return { DynamoDBClient: class {} };
    if (name === '@aws-sdk/lib-dynamodb') {
      const cmd = class { constructor(input) { this.input = input; } };
      return {
        DynamoDBDocumentClient: { from: () => ({ send: async () => ({ Item: ddbRecord }) }) },
        GetCommand: cmd, QueryCommand: cmd, PutCommand: cmd,
      };
    }
    return original.call(this, name, ...args);
  };
  process.env.NOTES_READS = 'ddb';
  process.env.SUMMARIZE_PREDICT_TABLE = 'T';
  delete require.cache[require.resolve('../src/index.js')];
  try {
    return require('../src/index.js').reads;
  } finally {
    Module._load = original;
  }
}

test('unverified country_facts.json entries (e.g. Israel, United States) are never injected', () => {
  const reads = loadWithFacts(null);
  assert.equal(reads.buildEditorialBlock('Israel'), '');
  assert.equal(reads.buildEditorialBlock('United States'), '');
  assert.equal(reads.editorialFacts().Israel, undefined);
});

test('verified: true country_facts.json entry (Iran) keeps the OPERATOR-VERIFIED heading', () => {
  const reads = loadWithFacts(null);
  const block = reads.buildEditorialBlock('Iran');
  assert.match(block, /OPERATOR-VERIFIED, HIGHEST AUTHORITY/);
  assert.match(block, /Mojtaba Khamenei/);
});

test('auto-fetched Wikidata/ACLED facts are never labelled OPERATOR-VERIFIED and do not leak unverified JSON fields', async () => {
  const reads = loadWithFacts({
    PK: 'FACTS#Israel',
    SK: 'COUNTRY_FACTS',
    leadershipString: 'Leader X (PM)',
    lastUpdatedAt: '2026-12-18T00:00:00Z',
    acledData: { eventCount30d: 12, retrievedAt: '2026-12-18T00:00:00Z', latestEventSummary: 'Border clash' },
  });
  await reads.loadAndMergeDDBFacts('Israel');
  const block = reads.buildEditorialBlock('Israel');
  assert.doesNotMatch(block, /OPERATOR-VERIFIED/);
  assert.match(block, /auto-fetched from Wikidata \/ ACLED, not operator-verified/);
  assert.match(block, /Leader X \(PM\)/);
  assert.match(block, /12 conflict events/);
  assert.doesNotMatch(block, /Iran-Israel War/); // Israel's unverified activeConflicts must NOT be injected
});

test('warm container second call refreshes auto-fetched leadership instead of sticking to the first run', async () => {
  let current = { PK: 'FACTS#Japan', SK: 'COUNTRY_FACTS', leadershipString: 'Old PM', lastUpdatedAt: '2026-12-01T00:00:00Z' };
  const original = Module._load;
  Module._load = function (name, ...args) {
    if (name === '@aws-sdk/client-dynamodb') return { DynamoDBClient: class {} };
    if (name === '@aws-sdk/lib-dynamodb') {
      const cmd = class { constructor(input) { this.input = input; } };
      return {
        DynamoDBDocumentClient: { from: () => ({ send: async () => ({ Item: current }) }) },
        GetCommand: cmd, QueryCommand: cmd, PutCommand: cmd,
      };
    }
    return original.call(this, name, ...args);
  };
  process.env.NOTES_READS = 'ddb';
  process.env.SUMMARIZE_PREDICT_TABLE = 'T';
  delete require.cache[require.resolve('../src/index.js')];
  const reads = require('../src/index.js').reads;
  Module._load = original;

  await reads.loadAndMergeDDBFacts('Japan');
  assert.match(reads.buildEditorialBlock('Japan'), /Old PM/);
  current = { PK: 'FACTS#Japan', SK: 'COUNTRY_FACTS', leadershipString: 'New PM', lastUpdatedAt: '2026-12-19T00:00:00Z' };
  await reads.loadAndMergeDDBFacts('Japan');
  const second = reads.buildEditorialBlock('Japan');
  assert.match(second, /New PM/);
  assert.doesNotMatch(second, /Old PM/);
});
