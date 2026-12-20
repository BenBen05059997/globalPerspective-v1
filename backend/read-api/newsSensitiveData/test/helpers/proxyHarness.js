'use strict';
const Module = require('node:module');

const ENV_DEFAULTS = {
  TOPICS_DDB_TABLE: 'topics',
  SUMMARIZE_PREDICT_TABLE: 'summary',
  USERS_DDB_TABLE: undefined,
  FIREBASE_PROJECT_ID: undefined,
  NOTES_READS: 'ddb',
  RECORD_READS: 'ddb',
};

function loadProxy({ env = {}, send = async () => ({}), verify } = {}) {
  const calls = [];
  for (const [k, v] of Object.entries({ ...ENV_DEFAULTS, ...env })) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  const original = Module._load;
  const cmd = (name) => ({ [name]: class { constructor(input) { this.input = input; this.commandName = name; } } })[name];
  Module._load = function stubbed(request, ...rest) {
    if (request === '@aws-sdk/lib-dynamodb') {
      return {
        GetCommand: cmd('GetCommand'), BatchGetCommand: cmd('BatchGetCommand'), ScanCommand: cmd('ScanCommand'), QueryCommand: cmd('QueryCommand'),
        DynamoDBDocumentClient: { from: () => ({ send: async (c) => { calls.push({ name: c.commandName, input: c.input }); return send(c.commandName, c.input); } }) },
      };
    }
    if (request === '@aws-sdk/client-dynamodb') return { DynamoDBClient: class {} };
    if (request.startsWith('@aws-sdk/')) return new Proxy({}, { get: () => class {} });
    if (verify && request === './_shared/firebaseAuth') return { makeFirebaseVerifier: () => verify };
    return original.call(this, request, ...rest);
  };
  for (const f of ['../../src/index.js', '../../src/records.js']) delete require.cache[require.resolve(f, { paths: [__dirname] })];
  try {
    const { handler } = require('../../src/index.js');
    return { handler, calls };
  } finally { Module._load = original; }
}

async function invoke(handler, { action, payload, headers = {}, method = 'POST', qs } = {}) {
  const event = { headers, httpMethod: method, ...(qs ? { queryStringParameters: qs } : {}), ...(method === 'POST' ? { body: JSON.stringify({ action, payload }) } : {}) };
  const quiet = {};
  for (const level of ['info', 'warn', 'error']) { quiet[level] = console[level]; console[level] = () => {}; }
  try {
    const res = await handler(event);
    let body = null;
    try { body = JSON.parse(res.body); } catch { /* not JSON (rss, preflight) */ }
    return { status: res.statusCode, headers: res.headers, body, raw: res.body };
  } finally { Object.assign(console, quiet); }
}

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const dayKey = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);

module.exports = { loadProxy, invoke, hoursAgo, dayKey };
