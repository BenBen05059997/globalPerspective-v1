'use strict';

const crypto = require('crypto');
const { SAMPLE_K, sha256hex, eligibleQuestions, draw, day, addDays, weekStart, weekEnd } = require('./_shared/questionPool');
const { isoWeekOfDay: weekOf } = require('./_shared/questionState');

const RULE = 'v1';
const GRACE_DAYS = 3;
const NO_REASON = 'not_reported_by_due';
const COVERAGE_GAP = 'coverage_gap';
const RECORD_GAP = 'record gap';
const MET_AT_ISSUE = 'criterion_met_at_issue';
const VOID_REASONS = ['ambiguous_criterion', 'source_unavailable', 'event_moot', 'duplicate', MET_AT_ISSUE];

const addWeeks = (weekId, n) => weekOf(addDays(weekStart(weekId), 7 * n));

const newSeed = () => crypto.randomBytes(32).toString('hex');
const commitOf = (seedHex) => sha256hex(seedHex);

const canConcludeNo = (deadline, today) => day(today) >= addDays(deadline, GRACE_DAYS);
const isDue = (deadline, today) => day(deadline) <= day(today);

const norm = (s) => String(s || '').toLowerCase().replace(/[‘’“”"']/g, '').replace(/\s+/g, ' ').trim();

function quotedItem(quote, entries, eventId) {
  const q = norm(quote);
  if (q.length < 12) return null;
  const e = (entries || []).find((x) => x.eventId && x.eventId === eventId);
  return e && norm(`${e.title} ${e.summary}`).includes(q) ? e : null;
}
const quoteInEntry = (quote, entries, eventId) => Boolean(quotedItem(quote, entries, eventId));

function validateDraft(raw, entries, today, deadline, { complete = true, coverageGaps = [] } = {}) {
  const v = raw && typeof raw === 'object' ? raw : {};
  const verdict = String(v.verdict || '').toLowerCase();
  const why = String(v.why || '').slice(0, 300);
  if (verdict === 'yes') {
    const cited = quotedItem(v.quote, entries, v.event_id);
    if (!cited) return { verdict: 'needs_human', why, note: 'yes without a quote found in a cited entry' };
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
    if (!quotedItem(v.quote, entries, v.event_id)) return { verdict: 'needs_human', why, note: `${MET_AT_ISSUE} without a quote found in a cited entry` };
    return { verdict: 'void', voidReason: reason, quote: String(v.quote).trim(), eventId: v.event_id, why };
  }
  if (verdict === 'not_yet') return { verdict: 'not_yet', why };
  return { verdict: 'needs_human', why, note: 'unparseable verdict' };
}

const saysNo = (d) => d.verdict === 'no' || (d.reason === COVERAGE_GAP && d.bundleComplete === true);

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
