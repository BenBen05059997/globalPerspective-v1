'use strict';

const lib = require('./lib');

const MAX_CANDIDATES = 60;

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
          threadId: row.threadId || null,
        });
      }
    }
  }
  return out;
}

const questionFromSampled = (r) => ({
  qid: r.qid, pk: r.pk, sk: r.sk, triggerId: r.triggerId, question: r.question, deadline: r.deadline, resolutionSource: r.resolutionSource || null,
  storyTitle: r.storyTitle || null, issuedAt: r.issuedAt, threadId: r.threadId || null,
});

const draftDay = (d) => String(d.SK).slice(6, 16);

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
    if (!isOld && !mine.entries.length) continue;
    if (mine.failed) { unreadable++; continue; }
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
