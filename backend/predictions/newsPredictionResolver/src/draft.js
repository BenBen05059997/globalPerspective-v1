'use strict';

const lib = require('./lib');

// The drafter (JUDGE). It sees ONLY: the question, its deadline, the issue time, the named source and the evidence
// bundle (the story's own entries since the draw and the articles of all feeds that match the question, see gather.js). It never
// receives the question's probability or any scenario probability: buildPrompt picks its fields explicitly, so a stray `p` on the
// input object cannot leak.
// The bundle comes in pages (gather.js). A `no` stands only when the judge has read every page and each said `no`: an article it was
// not shown can never be counted as silence.

const marks = (e) => [
  e.picked && 'feed article',
  e.before && 'before issue',
  e.recovered && 'recovered headline, no text',
].filter(Boolean).map((m) => ` [${m}]`).join('');

// part = { n, of }: which page of the bundle these items are; a bundle of one page has no part line.
function buildPrompt(q, entries, today, part) {
  const ctx = entries.length
    ? entries.map((e) => `[${e.eventId}] ${e.title} (${e.date})${marks(e)}\n${e.summary}`.trimEnd()).join('\n\n')
    : '(no items)';
  return [
    'You verify whether a specific forecast question came true, using ONLY the items below. Each item is from our own record: a news entry of the question\'s story written since the forecast was issued, or an article from one of our news feeds that shares words with the question. Respond with ONLY valid JSON, no markdown.',
    '',
    `Today: ${today}`,
    `Question: "${q.question}"`,
    `It concerned the story: ${q.storyTitle || '(unknown)'}`,
    `Issued at: ${q.issuedAt} (UTC). Deadline: ${q.deadline}.`,
    `Named resolution source: ${q.resolutionSource || '(none named)'}`,
    '',
    ...(part && part.of > 1 ? [`The items below are part ${part.n} of ${part.of} of what our record holds on the question. The other parts are judged separately: answer for these items only.`, ''] : []),
    'ITEMS (each starts with its id in brackets; the date is the day it was published):',
    ctx,
    '',
    'Rules:',
    '- "yes": an item reports that the event happened after the forecast was issued and on or before the deadline. You MUST give "quote" (an exact, verbatim passage copied from the title or text of ONE item above, at least 12 characters) and "event_id" (that item\'s id).',
    '- "no": none of the items below reports that the event happened by the deadline.',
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

// q.bundle = { entries, more, complete } from gather.buildBundle (replay items may pass the entries array alone).
const bundleOf = (q) => (Array.isArray(q.bundle) ? { entries: q.bundle, complete: false } : q.bundle || { entries: [], complete: false });

// One page before the judge -> the page's draft. An answer that rests on a quote gets a second independent pass: the same items in the
// opposite order. A model that could not be asked is `needs_human` with an "llm error" note (not a judgment).
async function judgePage(q, items, part, today, guard, deps) {
  let raw1;
  try { raw1 = await deps.llm(buildPrompt(q, items, today, part), q.qid); } catch (e) { return { verdict: 'needs_human', note: `llm error: ${String(e.message).slice(0, 120)}` }; }
  const d1 = lib.validateDraft(raw1, items, today, q.deadline, guard);
  if (!lib.needsSecondPass(d1)) return d1;
  const rev = items.slice().reverse();
  let d2 = null;
  try { d2 = lib.validateDraft(await deps.llm(buildPrompt(q, rev, today, part), q.qid), rev, today, q.deadline, guard); } catch { d2 = null; }
  return lib.combinePasses(d1, d2);
}

/**
 * Draft one verdict. deps: { llm(prompt, qid)->object, now()->ISO, outOfTime?()->boolean }. Never writes.
 * Returns the draft record fields (without keys): nEntries, nPicked and eventIds are what the judge was shown, nUnread the
 * candidates it was not shown (0 for every `no`). Returns null when the run is out of time before a further page is read: half a
 * reading is no draft, the question is read again the next night.
 */
async function draftQuestion(q, deps) {
  const today = String(deps.now()).slice(0, 10);
  const { entries, more = [], complete, coverageGaps = [] } = bundleOf(q);
  const pages = [entries, ...more].filter((p) => p.length);
  const guard = { complete, coverageGaps };
  const count = (shown) => ({ nEntries: shown.length, nPicked: shown.filter((e) => e.picked).length, eventIds: shown.map((e) => e.eventId), nUnread: pages.reduce((n, p) => n + p.length, 0) - shown.length });
  if (!pages.length) {
    // nothing to judge on any page: after due + GRACE_DAYS on a complete bundle that is a `no` decided by rule (no model call)
    const d = lib.validateDraft({ verdict: 'no', why: NOTHING_FOUND }, [], today, q.deadline, guard);
    if (d.reason === lib.COVERAGE_GAP) return { ...d, ...count([]) };
    return d.verdict === 'no' ? { ...d, model: NOTHING_FOUND_MODEL, ...count([]) } : { verdict: 'not_yet', why: NOTHING_FOUND, ...count([]) };
  }
  // Only a `no` needs every page: a candidate the judge has not read can never count as silence. So the next page is read as long as
  // the answer is `no` (also one that only our own record gap blocks), and any other answer ends the reading. Before due + GRACE_DAYS
  // a `no` is not accepted (validateDraft), so the first page is then the only one read.
  const shown = [];
  let final;
  for (const [i, items] of pages.entries()) {
    if (i && deps.outOfTime && deps.outOfTime()) return null;
    final = await judgePage(q, items, { n: i + 1, of: pages.length }, today, guard, deps);
    shown.push(...items);
    if (!lib.saysNo(final)) break;
  }
  // the cited item, kept as the verdict's evidence (looked up by eventId in what the judge was shown)
  const cited = final.verdict === 'yes' ? shown.find((e) => e.eventId === final.eventId) : null;
  const evidence = cited ? { eventId: cited.eventId, quote: final.quote, date: cited.date, ...(cited.picked ? { url: cited.url } : {}) } : undefined;
  return { ...final, ...(evidence ? { evidence } : {}), ...count(shown) };
}

module.exports = { buildPrompt, draftQuestion };
