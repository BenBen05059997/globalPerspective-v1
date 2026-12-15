'use strict';

const lib = require('./lib');

// The drafter (JUDGE). It sees ONLY: the question, its deadline, the issue time, the named source and the evidence
// bundle (the story's own entries since the draw and the articles of all feeds that match the question, see gather.js). It never
// receives the question's probability or any scenario probability: buildPrompt picks its fields explicitly, so a stray `p` on the
// input object cannot leak.

const marks = (e) => [
  e.picked && 'feed article',
  e.before && 'before issue',
  e.recovered && 'recovered headline, no text',
].filter(Boolean).map((m) => ` [${m}]`).join('');

function buildPrompt(q, entries, today) {
  const ctx = entries.length
    ? entries.map((e) => `[${e.eventId}] ${e.title} (${e.date})${marks(e)}\n${e.summary}`.trimEnd()).join('\n\n')
    : '(no items)';
  return [
    'You verify whether a specific forecast question came true, using ONLY the items below. They are all from our own record: the news entries of the question\'s story written since the forecast was issued, and articles from all our news feeds that share words with the question. Respond with ONLY valid JSON, no markdown.',
    '',
    `Today: ${today}`,
    `Question: "${q.question}"`,
    `It concerned the story: ${q.storyTitle || '(unknown)'}`,
    `Issued at: ${q.issuedAt} (UTC). Deadline: ${q.deadline}.`,
    `Named resolution source: ${q.resolutionSource || '(none named)'}`,
    '',
    'ITEMS (each starts with its id in brackets; the date is the day it was published):',
    ctx,
    '',
    'Rules:',
    '- "yes": an item reports that the event happened after the forecast was issued and on or before the deadline. You MUST give "quote" (an exact, verbatim passage copied from the title or text of ONE item above, at least 12 characters) and "event_id" (that item\'s id).',
    '- "no": none of the items reports that the event happened by the deadline (the items are all our record holds on it).',
    '- "not_yet": the items do not settle it either way.',
    `- "void": the question cannot be judged; give "void_reason" as one of ${lib.VOID_REASONS.join(', ')}. Use criterion_met_at_issue when an item shows that the event had already happened before the forecast was issued, and give "quote" and "event_id" for it as for "yes".`,
    '- An item marked "before issue" was published before the forecast was issued. It can never support "yes"; it is shown only so that you can tell whether the event had already happened.',
    '- An item marked "feed article" was picked because it shares words with the question. Many are about something else: use one only when it is about the same event, the same actor and the same place as the question.',
    '- Dates: work out the date an item gives for the event and compare it with the question by the calendar. "Early" in a year means January to April, "mid" May to August, "late" September to December. A period or a deadline includes its first and its last day.',
    '- An item marked "recovered headline, no text" is a headline only; it may support a "yes" by its title, but silence in such items never supports a "no".',
    '- Never use memory; never guess. If unsure, answer "not_yet".',
    '',
    'JSON: {"verdict":"yes|no|not_yet|void","void_reason":"","quote":"","event_id":"","why":"one sentence"}',
  ].join('\n');
}

const NOTHING_FOUND_MODEL = 'rule:no_entry_no_article'; // decidedBy of a `no` that needed no model: the bundle was empty
const NOTHING_FOUND = 'no entry of the story since the draw and no article of any feed that matches the question';

// q.bundle = { entries, complete } from gather.buildBundle (replay items may pass the entries array alone).
const bundleOf = (q) => (Array.isArray(q.bundle) ? { entries: q.bundle, complete: false } : q.bundle || { entries: [], complete: false });

/**
 * Draft one verdict. deps: { llm(prompt, qid)->object, now()->ISO }. Never writes.
 * Returns the draft record fields (without keys).
 */
async function draftQuestion(q, deps) {
  const today = String(deps.now()).slice(0, 10);
  const { entries, complete, coverageGaps = [] } = bundleOf(q);
  const base = { nEntries: entries.length, nPicked: entries.filter((e) => e.picked).length, eventIds: entries.map((e) => e.eventId) };
  if (!entries.length) {
    // nothing to judge: after due + GRACE_DAYS on a complete bundle that is a `no` decided by rule (no model call)
    const d = lib.validateDraft({ verdict: 'no', why: NOTHING_FOUND }, entries, today, q.deadline, { complete, coverageGaps });
    if (d.reason === lib.COVERAGE_GAP) return { ...d, ...base };
    return d.verdict === 'no' ? { ...d, model: NOTHING_FOUND_MODEL, ...base } : { verdict: 'not_yet', why: NOTHING_FOUND, ...base };
  }
  let raw1;
  try { raw1 = await deps.llm(buildPrompt(q, entries, today), q.qid); } catch (e) { return { verdict: 'needs_human', note: `llm error: ${String(e.message).slice(0, 120)}`, ...base }; }
  const d1 = lib.validateDraft(raw1, entries, today, q.deadline, { complete, coverageGaps });
  let final = d1;
  if (lib.needsSecondPass(d1)) {
    // second independent pass: the same bundle in the opposite order
    const rev = entries.slice().reverse();
    let d2 = null;
    try { d2 = lib.validateDraft(await deps.llm(buildPrompt(q, rev, today), q.qid), rev, today, q.deadline, { complete, coverageGaps }); } catch { d2 = null; }
    final = lib.combinePasses(d1, d2);
  }
  // the cited item, kept as the verdict's evidence (looked up by eventId in what the judge was shown)
  const cited = final.verdict === 'yes' ? entries.find((e) => e.eventId === final.eventId) : null;
  const evidence = cited ? { eventId: cited.eventId, quote: final.quote, date: cited.date, ...(cited.picked ? { url: cited.url } : {}) } : undefined;
  return { ...final, ...(evidence ? { evidence } : {}), ...base };
}

module.exports = { buildPrompt, draftQuestion };
