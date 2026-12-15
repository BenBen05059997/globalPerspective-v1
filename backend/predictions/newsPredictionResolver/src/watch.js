'use strict';

// WATCH (decision 0038, stage 2): no model. Which open question branches deserve a check tonight?
//   - the story moved: a new `entry` fact for its threadId in yesterday's or today's record/facts file (read by
//     gather.loadEntries), or
//   - the branch is old: its due date passed GRACE_DAYS ago (the first day a `no` is allowed).
// A moved branch whose story has no entry written since the forecast's draw (and is not yet past due + GRACE_DAYS)
// is skipped: there is nothing to judge. The articles of other feeds never make a candidate: they are read when a
// candidate is judged (gather.buildBundle).
// Nothing else is checked. Oldest due first. The pre-registered sample (Q#/SAMPLED rows) goes first and is never cut by the cap
// (operator decision 2026-11-04); the cap applies to the other questions, whose overflow is logged.

const lib = require('./lib');

const MAX_CANDIDATES = 60;

/** Every question branch (question:true, qid, deadline) in the PRED rows, once per qid. */
function questionsFromPreds(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows || []) {
    for (const s of row.scenarios || []) {
      for (const t of s.triggers || []) {
        if (!t || t.question !== true || !t.qid || !t.deadline || seen.has(t.qid)) continue;
        seen.add(t.qid);
        out.push({
          qid: t.qid, pk: row.PK, sk: row.SK, triggerId: t.id,
          question: t.text, deadline: t.deadline, resolutionSource: t.resolutionSource || null,
          storyTitle: row.title || null, issuedAt: row.generatedAt || String(row.SK || '').slice(0, 10),
          threadId: row.threadId || null, // no probability is copied, by design
        });
      }
    }
  }
  return out;
}

/** A SAMPLED row already holds the question fields (no probability). */
const questionFromSampled = (r) => ({
  qid: r.qid, pk: r.pk, sk: r.sk, triggerId: r.triggerId, question: r.question, deadline: r.deadline, resolutionSource: r.resolutionSource || null,
  storyTitle: r.storyTitle || null, issuedAt: r.issuedAt, threadId: r.threadId || null,
});

const draftDay = (d) => String(d.SK).slice(6, 16);

/**
 * Pick tonight's candidates. groups: Map(qid -> {sampled, drafts, verdicts}) from the Q# rows.
 * A question with a verdict row is never a candidate. A question already checked today is skipped; one whose
 * only reason is its age is re-checked only after redraftAfterDays (the old 5-day rule).
 * moved = Set of threadIds with a new entry fact; own = Map(qid -> gather.ownEntries result).
 * Sampled candidates are all kept, first (oldest deadline first); `cap` limits the unsampled ones (same order); overflow counts only those.
 * -> { candidates:[{...question, reason:'moved'|'grace', sampled}], total, sampled, others, overflow, unreadable }
 */
function selectCandidates({ questions, groups, moved, own = new Map(), today, redraftAfterDays, cap = MAX_CANDIDATES }) {
  const cutoff = lib.addDays(today, -redraftAfterDays);
  const picked = [];
  let unreadable = 0;
  for (const q of questions) {
    const g = groups.get(q.qid);
    if (g && g.verdicts.length) continue;
    const isMoved = Boolean(q.threadId && moved.has(q.threadId));
    const isOld = q.deadline <= lib.addDays(today, -lib.GRACE_DAYS);
    if (!isMoved && !isOld) continue;
    const days = (g ? g.drafts : []).map(draftDay);
    if (days.includes(today)) continue;
    if (!isMoved && days.some((d) => d > cutoff)) continue;
    const mine = own.get(q.qid) || { entries: [], failed: false };
    if (!isOld && !mine.entries.length) continue; // moved, but nothing of the story since the draw: nothing to judge yet
    if (mine.failed) { unreadable++; continue; } // a facts day in its window was unreadable: not judged on a partial bundle
    picked.push({ ...q, reason: isMoved ? 'moved' : 'grace', sampled: Boolean(g && g.sampled) });
  }
  picked.sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)) || String(a.qid).localeCompare(String(b.qid)));
  const sampled = picked.filter((c) => c.sampled);
  const others = picked.filter((c) => !c.sampled);
  return {
    candidates: [...sampled, ...others.slice(0, cap)], total: picked.length, sampled: sampled.length, others: others.length,
    overflow: Math.max(0, others.length - cap), unreadable,
  };
}

module.exports = { MAX_CANDIDATES, questionsFromPreds, questionFromSampled, selectCandidates };
