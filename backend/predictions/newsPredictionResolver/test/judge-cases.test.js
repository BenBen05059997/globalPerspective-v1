'use strict';
// Judge regression cases (test/fixtures/judgeCases.json): real questions the judge got wrong, with the items it was shown and the verdict
// those items support. No model is called here: the tests fix what the prompt says and that the right answer passes the code rules.
// Whether a model reads them right is checked by sending the same items to the `replay` action (no writes), before a prompt or model change is released.
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../src/lib');
const { buildPrompt, draftQuestion } = require('../src/draft');
const { run } = require('../src/index');
const { fakeStore } = require('./helpers');
const { cases } = require('./fixtures/judgeCases.json');

const NOW = '2026-10-28T10:30:00.000Z'; // the night the first case was judged wrong

test('every case is a replay item whose expected verdict rests on an item of its own bundle', () => {
  assert.ok(cases.length >= 1);
  for (const c of cases) {
    assert.ok(c.item.qid && c.item.question && c.item.issuedAt && c.item.deadline && c.item.bundle.entries.length, c.name);
    assert.ok(lib.VOID_REASONS.concat('yes', 'no').includes(c.expect.verdict), c.name);
    assert.equal(c.item.p, undefined); // the judge never sees a probability
    for (const id of c.expect.eventIds || []) assert.ok(c.item.bundle.entries.some((e) => e.eventId === id), `${c.name}: ${id}`);
  }
});

test('date inside a named period (qid 1663c3b79af0be700855): the prompt states how "late 2026" is read, and the right answer is accepted as yes', async () => {
  const c = cases.find((x) => x.item.qid === '1663c3b79af0be700855');
  assert.equal(c.was.verdict, 'no'); // what deepseek-v4-pro answered on 2026-10-28: "November 29, 2026, which is not late 2026"
  const prompt = buildPrompt(c.item, c.item.bundle.entries, NOW.slice(0, 10));
  assert.match(prompt, /Question: "Pedro Sánchez calls snap elections for late 2026 or early 2027"/);
  assert.match(prompt, /Issued at: 2026-10-02T20:25:59\.423Z \(UTC\)\. Deadline: 2026-10-12\./);
  assert.match(prompt, /\[1bbf437c56b50de90c969cc9d6454b780824167e\] Spain's PM Sánchez Calls Snap Election for November 29 Amid Housing Crisis \(2026-10-05\)/);
  assert.match(prompt, /"late" September to December/);
  const answer = { verdict: c.expect.verdict, quote: c.expect.quote, event_id: c.expect.eventIds[0], why: 'called on 5 October for 29 November, which is late 2026' };
  const d = await draftQuestion(c.item, { now: () => NOW, llm: async () => answer });
  assert.equal(d.verdict, 'yes');
  assert.deepEqual(d.evidence, { eventId: c.expect.eventIds[0], quote: c.expect.quote, date: '2026-10-05' });
  // the same item through the replay action: nothing is written
  const store = fakeStore();
  const out = await run({ action: 'replay', items: [c.item] }, { store, now: () => NOW, llm: async () => answer });
  assert.equal(out.results[0].verdict, 'yes');
  assert.equal(store.rows.size, 0);
});
