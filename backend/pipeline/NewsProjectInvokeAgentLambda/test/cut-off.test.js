'use strict';
// The story agent never stores an answer that was cut off at the token limit, nor a cause chain that is not JSON: the topic fails for the run through
// the handler's own per-topic catch (counted as failed, later steps of the topic not run, nothing written). Handler-level, with the fake clock of
// run-guard.test.js; DynamoDB answers the reads and records every other command, so a stored half answer would show as a write.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const now = new Date('2026-10-20T04:25:00Z');
const staging = {
  id: 'staging', generationId: `gen-${Date.parse('2026-10-20T04:15:00Z')}`, updatedAt: '2026-10-20T04:15:00Z',
  topics: [{ id: 'one', title: 'Test event', regions: [], sources: [{ url: 'https://example.com/news', source: 'example.com', snippet: 'Something happened.' }] }],
};

/** `answer(opts)` -> what the fake chat returns for a call ({ content, finishReason?, usage? }). */
function harness(t, answer) {
  const calls = [];
  const logs = [];
  const steps = [];
  const warned = [];
  // llm.js and story-text.js are the real modules (only `chat` is replaced), so the cut-off line goes to the real console.
  t.mock.method(console, 'warn', (...a) => warned.push(a.join(' ')));
  const saved = process.env.AWS_LAMBDA_FUNCTION_NAME;
  process.env.AWS_LAMBDA_FUNCTION_NAME = 'newsAgent';
  t.after(() => { if (saved === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME; else process.env.AWS_LAMBDA_FUNCTION_NAME = saved; });

  const client = { send: async (command) => {
    calls.push(command);
    if (command.kind !== 'GetCommand') return {};
    return command.input.Key.id === 'staging' ? { Item: staging } : {};
  } };
  const commands = Object.fromEntries(['PutCommand', 'GetCommand', 'ScanCommand', 'BatchWriteCommand', 'BatchGetCommand', 'QueryCommand', 'UpdateCommand'].map((kind) => [kind, class { constructor(input) { this.kind = kind; this.input = input; } }]));
  const realRequire = createRequire(require.resolve('../src/index.js'));
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now.toISOString()])); } static now() { return now.getTime(); } }
  const clocked = (file) => { const m = { exports: {} }; vm.runInNewContext(fs.readFileSync(require.resolve(file), 'utf8'), { module: m, exports: m.exports, require: realRequire, Date: Clock }); return m.exports; };
  const chat = async (opts) => { steps.push(opts.step); return { model: 'fake-model', latencyMs: 1, finishReason: 'stop', ...answer(opts) }; };
  const sandbox = {
    exports: {},
    require: (name) => {
      if (name === './run-guard') return clocked('../src/run-guard.js');
      if (name === './_shared/llm') return { ...realRequire(name), chat };
      if (name === '@aws-sdk/client-dynamodb') return { DynamoDBClient: class {} };
      if (name === '@aws-sdk/lib-dynamodb') return { ...commands, DynamoDBDocumentClient: { from: () => client } };
      return realRequire(name);
    },
    process: { env: { TOPICS_DDB_TABLE: 'NewsCache', SUMMARIZE_PREDICT_TABLE: 'SummarizeAndPredict', CACHE_CLEANUP_ENABLED: 'false' } },
    Date: Clock,
    console: Object.fromEntries(['log', 'warn', 'error', 'info'].map((k) => [k, (...args) => logs.push(args.join(' '))])),
    setTimeout, clearTimeout,
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/index.js'), 'utf8'), sandbox);
  return { handler: sandbox.exports.handler, calls, logs, steps, warned };
}

/** The run ended as "nothing generated, one topic failed" and DynamoDB saw reads only. */
function assertNothingStored(h, r) {
  const body = JSON.parse(r.body);
  assert.equal(r.statusCode, 503);
  assert.deepEqual([body.reason, body.generated, body.failed], ['zero-generated', 0, 1]);
  assert.deepEqual(h.calls.filter((c) => c.kind !== 'GetCommand').map((c) => c.kind), []);
}

test('a summary cut off at the token limit is not stored: the topic fails, its cause chain and forecast are not asked for', async (t) => {
  const h = harness(t, () => ({ content: '- Something happened in the cap', finishReason: 'length', usage: { completion_tokens: 600 } }));
  assertNothingStored(h, await h.handler({}));
  assert.deepEqual(h.steps, ['summary']);
  assert.deepEqual(h.warned, ['[llm] cut-off job=newsAgent item=one']);
  assert.ok(h.logs.some((l) => /Generation failed for topic "Test event": answer cut off at the token limit \(600 tokens\)/.test(l)), h.logs.join('\n'));
});

test('a cause chain cut off at the token limit is not stored either, although half a JSON object came back', async (t) => {
  const h = harness(t, () => ({ content: '{"proximate":{"what":"Something happened","when":"mid-Oct', finishReason: 'length', usage: { completion_tokens: 600 } }));
  assertNothingStored(h, await h.handler({ action: 'trace_cause' }));
  assert.deepEqual(h.steps, ['trace_cause']);
  assert.deepEqual(h.warned, ['[llm] cut-off job=newsAgent item=one']);
});

test('a summary already stored stays stored when the cause chain of the same topic is cut off: no cause chain row, the forecast is not asked for, the topic counts as failed', async (t) => {
  const h = harness(t, (o) => (o.step === 'summary'
    ? { content: '- Something happened.' }
    : { content: '{"proximate":{"what":"Something happened","when":"mid-Oct', finishReason: 'length', usage: { completion_tokens: 600 } }));
  await h.handler({});
  assert.deepEqual(h.steps, ['summary', 'trace_cause']);
  const rows = h.calls.filter((c) => c.kind === 'PutCommand' && c.input.TableName === 'SummarizeAndPredict' && c.input.Item.PK === 'TOPIC#one').map((c) => c.input.Item);
  assert.deepEqual(rows.map((i) => [i.SK, i.contentFormat, i.content]), [['SUMMARY', 'markdown', '- Something happened.']]);
  assert.ok(!h.calls.some((c) => JSON.stringify(c.input).includes('"proximate')), 'no part of the half cause chain reached DynamoDB');
  assert.deepEqual(h.calls.filter((c) => !['GetCommand', 'PutCommand'].includes(c.kind) && JSON.stringify(c.input).includes('TOPIC#one')).map((c) => c.kind), [], 'the stored summary row is not deleted or changed afterwards');
  assert.deepEqual(h.warned, ['[llm] cut-off job=newsAgent item=one']);
  assert.ok(h.logs.some((l) => /Generation failed for topic "Test event": answer cut off at the token limit \(600 tokens\)/.test(l)), h.logs.join('\n'));
  assert.ok(h.logs.some((l) => /Generation complete: 1 generated, 0 reused, 1 failed/.test(l)), h.logs.join('\n'));
});

test('a complete cause chain answer that is not JSON is not stored as raw text: the topic fails', async (t) => {
  const h = harness(t, () => ({ content: 'The proximate cause was a quake; the structural cause is older.' }));
  assertNothingStored(h, await h.handler({ action: 'trace_cause' }));
  assert.deepEqual(h.warned, []);
  assert.ok(h.logs.some((l) => /Generation failed for topic "Test event": trace_cause answer is not valid JSON/.test(l)), h.logs.join('\n'));
});

test('complete answers are stored as before: the summary as text, the cause chain as JSON', async (t) => {
  const h = harness(t, (o) => ({ content: o.step === 'summary' ? '- Something happened.' : '```json\n{"proximate":{"what":"w","when":"now"}}\n```' }));
  await h.handler({ action: 'summary' });
  await h.handler({ action: 'trace_cause' });
  const stored = h.calls.filter((c) => c.kind === 'PutCommand' && c.input.TableName === 'SummarizeAndPredict' && c.input.Item.PK === 'TOPIC#one').map((c) => c.input.Item);
  assert.deepEqual(stored.map((i) => [i.SK, i.contentFormat, i.content]), [['SUMMARY', 'markdown', '- Something happened.'], ['TRACE_CAUSE', 'json', '{"proximate":{"what":"w","when":"now"}}']]);
  assert.deepEqual(h.warned, []);
});
