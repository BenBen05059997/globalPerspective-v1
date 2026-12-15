'use strict';

// Pure rules for the weekly prediction settle flow (Batch 4 phase B). No AWS, no network, no clock.
// Weeks are ISO weeks (Monday 00:00 UTC to Sunday 23:59 UTC). The sample is pre-registered:
// the SHA-256 of a random seed is published before the week starts, the seed is revealed at the
// draw, and the ranking below is a deterministic function of (seed, question ids) that anyone can
// recompute (predictions/verify-draw.mjs).

const crypto = require('crypto');
// The pool and draw rules (eligibility, lead window, the draw) are shared with the record's track-record view: _shared/questionPool.js.
const { SAMPLE_K, sha256hex, eligibleQuestions, draw, day, addDays, weekStart, weekEnd } = require('./_shared/questionPool');
const { isoWeekOfDay: weekOf } = require('./_shared/questionState'); // ISO week id of a YYYY-MM-DD day, e.g. 2026-10-05 -> "2026-W41"

const RULE = 'v1';
const GRACE_DAYS = 3; // NO is only allowed after the deadline + 3 days
const NO_REASON = 'not_reported_by_due'; // the reason recorded on every `no`
const COVERAGE_GAP = 'coverage_gap'; // a `no` blocked because our own record has holes in the window (not a judgment)
const RECORD_GAP = 'record gap'; // the voidReason / reason of a question that past due + GRACE_DAYS only our own record gap kept from being a `no`
const MET_AT_ISSUE = 'criterion_met_at_issue'; // the event was already true when the question was drawn
const VOID_REASONS = ['ambiguous_criterion', 'source_unavailable', 'event_moot', 'duplicate', MET_AT_ISSUE];

const addWeeks = (weekId, n) => weekOf(addDays(weekStart(weekId), 7 * n));

const newSeed = () => crypto.randomBytes(32).toString('hex');
const commitOf = (seedHex) => sha256hex(seedHex);

// ---- verdict windows ----
const canConcludeNo = (deadline, today) => day(today) >= addDays(deadline, GRACE_DAYS);
const isDue = (deadline, today) => day(deadline) <= day(today);

// ---- drafter validation ----
const norm = (s) => String(s || '').toLowerCase().replace(/[‘’“”"']/g, '').replace(/\s+/g, ' ').trim();

// A quote is valid only if it occurs in the title or summary of the item it cites (by eventId). -> that item, or null.
function quotedItem(quote, entries, eventId) {
  const q = norm(quote);
  if (q.length < 12) return null;
  const e = (entries || []).find((x) => x.eventId && x.eventId === eventId);
  return e && norm(`${e.title} ${e.summary}`).includes(q) ? e : null;
}
const quoteInEntry = (quote, entries, eventId) => Boolean(quotedItem(quote, entries, eventId));

/**
 * Turn a raw model answer into a draft verdict, enforcing the rules.
 * @returns {{verdict:'yes'|'no'|'void'|'not_yet'|'needs_human', voidReason?, quote?, url?, why?, note?}}
 */
function validateDraft(raw, entries, today, deadline, { complete = true, coverageGaps = [] } = {}) {
  const v = raw && typeof raw === 'object' ? raw : {};
  const verdict = String(v.verdict || '').toLowerCase();
  const why = String(v.why || '').slice(0, 300);
  if (verdict === 'yes') {
    const cited = quotedItem(v.quote, entries, v.event_id);
    if (!cited) return { verdict: 'needs_human', why, note: 'yes without a quote found in a cited entry' };
    // an item written before the draw can show the event was already true, never that the forecast came true (0069)
    if (cited.before) return { verdict: 'needs_human', why, note: 'yes cites an item written before the draw' };
    return { verdict: 'yes', quote: String(v.quote).trim(), eventId: v.event_id, why };
  }
  if (verdict === 'no') {
    if (!canConcludeNo(deadline, today)) return { verdict: 'not_yet', why, note: 'NO not allowed before deadline + 3 days' };
    if (coverageGaps.length) return { verdict: 'not_yet', why, reason: COVERAGE_GAP, gapDays: coverageGaps.map((g) => g.day), bundleComplete: complete, note: 'NO needs a healthy Run on every day from the draw to the due day' };
    if (!complete) return { verdict: 'not_yet', why, note: 'NO needs the bundle computed from all entries since the draw' };
    return { verdict: 'no', why, reason: NO_REASON };
  }
  if (verdict === 'void') {
    const reason = VOID_REASONS.includes(v.void_reason) ? v.void_reason : null;
    if (!reason) return { verdict: 'needs_human', why, note: 'void without a valid reason' };
    if (reason !== MET_AT_ISSUE) return { verdict: 'void', voidReason: reason, why };
    // "already true at the draw" rests on evidence like a `yes`: the same quote rule (0069)
    if (!quotedItem(v.quote, entries, v.event_id)) return { verdict: 'needs_human', why, note: `${MET_AT_ISSUE} without a quote found in a cited entry` };
    return { verdict: 'void', voidReason: reason, quote: String(v.quote).trim(), eventId: v.event_id, why };
  }
  if (verdict === 'not_yet') return { verdict: 'not_yet', why };
  return { verdict: 'needs_human', why, note: 'unparseable verdict' };
}

// The judge answered `no` and the answer stands, or only a gap in our own record blocks it (the draft that leads to the record-gap
// void). Such an answer closes the question only when every page of the bundle gave it (draft.js).
const saysNo = (d) => d.verdict === 'no' || (d.reason === COVERAGE_GAP && d.bundleComplete === true);

// A verdict that rests on a quote (yes, or void criterion_met_at_issue) needs two independent passes that agree.
const needsSecondPass = (d) => d.verdict === 'yes' || (d.verdict === 'void' && d.voidReason === MET_AT_ISSUE);
const answerOf = (d) => (d.verdict === 'void' ? MET_AT_ISSUE : d.verdict);
function combinePasses(a, b) {
  if (!needsSecondPass(a)) return a;
  if (b && b.verdict === a.verdict && b.voidReason === a.voidReason) return { ...a, pass2: { eventId: b.eventId, quote: b.quote } };
  return { verdict: 'needs_human', why: a.why, note: `second pass did not confirm ${answerOf(a)}`, pass1: { eventId: a.eventId, quote: a.quote } };
}

module.exports = {
  RULE, SAMPLE_K, GRACE_DAYS, COVERAGE_GAP, RECORD_GAP, VOID_REASONS,
  addDays, weekOf, weekStart, weekEnd, addWeeks,
  newSeed, commitOf, eligibleQuestions, draw, canConcludeNo, isDue,
  quoteInEntry, validateDraft, needsSecondPass, combinePasses, saysNo,
};
