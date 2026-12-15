'use strict';
// Proof for decision 0069, no model call: for every question whose first verdict was `no`, build the evidence bundle with the Lambda's
// own gather.js from the real record and print what the judge would be shown, as draft.js writes it into the prompt: every page of
// the bundle (a `no` stands only when the judge has answered `no` to each of them).
// It reads a local copy of the record and writes nothing. Copy first (read-only):
//   aws s3 sync s3://$WORLD_BUCKET/record/facts/ DIR/facts/ --exclude "*" --include "2026-09-2*" --include "2026-09-30*" --include "2026-1*"
//   aws s3 sync s3://$WORLD_BUCKET/record/runs/  DIR/runs/  --exclude "*" --include "2026-09-2*" --include "2026-09-30*" --include "2026-1*"
//   node no-verdict-proof.js DIR [--until 2026-12-14] [--qid <qid>] [--prompt | --replay]
// --until: only verdicts decided on or before that day (default 2026-12-14, the day of the check). --prompt prints the whole prompt.
// --replay prints only JSON: the questions with their bundles as `replay` items (index.js action `replay`, test/fixtures/judgeCases.json).
const fs = require('node:fs');
const path = require('node:path');
const gather = require('../src/gather');
const lib = require('../src/lib');
const { buildPrompt } = require('../src/draft');
const { recordSource } = require('../src/questions');

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] || true; };
const dir = args[0];
if (!dir || dir.startsWith('--')) { console.error('usage: node no-verdict-proof.js DIR [--until DAY] [--qid QID] [--prompt | --replay]'); process.exit(2); }
const until = flag('--until') || '2026-12-14';
const only = flag('--qid');

// The record reader the Lambda is given (s3json: getLines, getJson), over the local copy. A missing file is an empty day / no Run.
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
const facts = {
  async getLines(key) { const text = read(path.join(dir, key.replace(/^record\//, ''))); return { lines: text ? text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [] }; },
  async getJson(key) { const text = read(path.join(dir, key.replace(/^record\//, ''))); return text ? JSON.parse(text) : null; },
};

(async () => {
  const days = fs.readdirSync(path.join(dir, 'facts')).map((f) => f.slice(0, 10)).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && d <= until).sort();
  const first = new Map(); // qid -> its first verdict fact
  for (const d of days) for (const f of (await facts.getLines(gather.factsKey(d))).lines) if (f.kind === 'verdict' && (f.payload.revision || 1) === 1) first.set(f.payload.qid, f);
  const noQids = [...first.values()].filter((f) => f.payload.result === 'no' && (!only || f.payload.qid === only)).map((f) => f.payload.qid);
  const all = await recordSource(facts, { today: until }).all();
  const questions = noQids.map((qid) => all.find((q) => q.qid === qid)).filter(Boolean);
  const loaded = await gather.loadEntries(facts, questions, until);
  if (flag('--replay')) {
    const item = (q) => {
      const { entries, more } = gather.buildBundle(q, loaded, first.get(q.qid).at.slice(0, 10));
      return { qid: q.qid, question: q.question, storyTitle: q.storyTitle, issuedAt: q.issuedAt, deadline: q.deadline, resolutionSource: q.resolutionSource, bundle: { entries, more, complete: true } };
    };
    console.log(JSON.stringify({ items: questions.map(item) }, null, 1));
    return;
  }
  console.log(`${noQids.length} first verdicts "no" up to ${until}; ${questions.length} questions found in the facts; ${loaded.articles.length} articles in the pick\n`);
  let judged = 0;
  let calls = 0;
  for (const q of questions.sort((a, b) => String(a.issuedAt).localeCompare(String(b.issuedAt)))) {
    const v = first.get(q.qid);
    const today = v.at.slice(0, 10); // the night the old verdict was written
    const b = gather.buildBundle(q, loaded, today);
    const pages = [b.entries, ...b.more];
    const items = pages.flat();
    const own = items.filter((e) => !e.picked);
    const before = items.filter((e) => e.before);
    if (b.entries.length) { judged++; calls += pages.length; }
    console.log(`=== ${q.qid}  drawn ${q.issuedAt}  due ${q.deadline}  old verdict: no on ${today} by ${v.payload.decidedBy}`);
    console.log(`Q: ${q.question}`);
    console.log(`story: ${q.storyTitle}`);
    console.log(`new bundle: ${items.length} items on ${pages.length} page${pages.length > 1 ? 's' : ''} (${own.length} of the story since the draw, ${items.length - own.length - before.length} feed articles since the draw, ${before.length} from before the draw)`
      + `; coverage gaps: ${b.coverageGaps.length ? b.coverageGaps.map((g) => `${g.day} ${g.why}`).join(', ') : 'none'}`);
    console.log(b.entries.length ? `-> the judge is called${pages.length > 1 ? `; a "no" needs its "no" to each of the ${pages.length} pages` : ''}${b.coverageGaps.length ? ' (a "no" would be blocked by the gap; "yes" and void stay possible)' : ''}`
      : `-> nothing to judge: ${lib.validateDraft({ verdict: 'no' }, [], today, q.deadline, b).verdict} by rule, no model call`);
    for (const [i, page] of (b.entries.length ? pages : []).entries()) {
      const prompt = buildPrompt(q, page, today, { n: i + 1, of: pages.length });
      if (pages.length > 1) console.log(`--- page ${i + 1} of ${pages.length} ---`);
      console.log(flag('--prompt') ? `\n${prompt}` : prompt.split('ITEMS (')[1].split('\n\nRules:')[0].split('\n').slice(1).join('\n'));
    }
    console.log('');
  }
  console.log(`${judged} of ${questions.length} would go to the judge; ${questions.length - judged} have an empty bundle; a "no" to every one of them takes ${calls} model calls`);
})().catch((e) => { console.error(e); process.exit(1); });
