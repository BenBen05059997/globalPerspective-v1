'use strict';

// The home page's first screen (the lead story card and the one list under it, decision 0058: the builder stamps, pages display): per story
// card of index/today.json `read`, `move`, `stepDates`, `watchDated`, and the view's `firstScreen {leadId, order}`. Pure: no I/O, no clock (the
// build day comes in). Everything here depends on the build day or on the newest read of any story, so it lives ONLY in index/today.json: a
// story view, an index row or analyses.json that carried it would change bytes every day and be rewritten (README, "Only changed views are written").
const {byKey} = require('./_shared/placement');
const {addDays} = require('./_shared/world');
const {tierFromScore} = require('./_shared/world/tier');

const RECENT_DAYS = 7; // a move is recent when its day is the build day or one of the 6 before
const OLD_ID_CAP = 50; // newsThreadAnalysis cut entryTopicIds to 50 before 416bc044: a note with exactly 50 may not hold them all
const PAST_REFERENCE_DAYS = 92; // a date without a year up to this far before the read names that past day ('the October 7 inquiry'), not next year's
const TIER_RANK = {high: 0, elevated: 1, moderate: 2, low: 3};

const dayOf = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : null);
const scoreOf = (p) => (p && p.riskScore !== null && p.riskScore !== undefined && p.riskScore !== '' && Number.isFinite(Number(p.riskScore)) ? Number(p.riskScore) : null);
const newestFirst = (iso) => -(Date.parse(iso || '') || 0); // a missing time sorts last

/**
 * story_analysis notes (every daily read) and story_history notes (decision 0053: backfill copies of the reads of days with no analysis note) ->
 * storyId -> its reads, oldest first, as [{at, score}] (reads without a numeric score are left out). Only the thread id that wrote the story's
 * newest analysis is read: a merged story's sibling threads had reads of their own, and interleaving them would invent moves. A history copy
 * counts only on a day that has no analysis note of that thread.
 */
function readHistoryBy(noteLines, aliases = new Map()) {
  const isRead = (n) => n && n.subject && n.subject.kind === 'story' && n.payload && (n.subtype === 'story_analysis' || n.subtype === 'story_history');
  const writer = new Map(); // storyId -> its newest analysis note
  for (const n of noteLines) {
    if (!isRead(n) || n.subtype !== 'story_analysis') continue;
    const id = aliases.get(n.subject.id) || n.subject.id;
    if (!writer.has(id) || n.at > writer.get(id).at) writer.set(id, n);
  }
  const storyOfWriter = new Map([...writer].map(([id, n]) => [n.subject.id, id]));
  const notes = new Map(); // storyId -> its writer thread's read notes
  for (const n of noteLines) if (isRead(n) && storyOfWriter.has(n.subject.id)) (notes.get(storyOfWriter.get(n.subject.id)) || notes.set(storyOfWriter.get(n.subject.id), []).get(storyOfWriter.get(n.subject.id))).push(n);
  const out = new Map();
  for (const [id, list] of notes) {
    const analysed = new Set(list.filter((n) => n.subtype === 'story_analysis').map((n) => n.date));
    const seen = new Set();
    out.set(id, list.filter((n) => (n.subtype === 'story_analysis' || !analysed.has(n.payload.dateKey || n.date)) && scoreOf(n.payload) !== null && !seen.has(n.noteId) && seen.add(n.noteId))
      .sort(byKey((n) => n.at, (n) => n.noteId)).map((n) => ({at: n.at, score: scoreOf(n.payload)})));
  }
  return out;
}

/** Story drift notes (newsDriftCorrector threadConclusionMoved: the score or one axis moved 8 or more, or the title or trajectory was reworded) -> storyId -> notes. */
function changeNotesBy(noteLines, aliases = new Map()) {
  const out = new Map();
  for (const n of noteLines) {
    if (!n || n.subtype !== 'drift' || !n.subject || n.subject.kind !== 'story' || !n.payload) continue;
    const id = aliases.get(n.subject.id) || n.subject.id;
    (out.get(id) || out.set(id, []).get(id)).push(n);
  }
  return out;
}

/**
 * The story's read: null without one. `stepsSince` = the story's steps the read does not cover. When the read's note holds every entry id it was
 * built from (`entryTopicIds`, unless exactly OLD_ID_CAP), a step is not covered when its topicId is not among them and it was archived on or after
 * the read's day (older steps were before the read: out of its 30-day window, or merged in from another thread). Otherwise a step is not covered
 * when its time (`at`, the earliest source's publish time) is after the read. `behind` = a later daily read ran after an uncovered step and did not
 * re-read the story: `lastRun` (the newest read of any story) falls on a later UTC day than the archive day of the earliest uncovered step. (Not
 * the newest: a step that came after the last run would otherwise hide a read the runs have skipped for days.) A step archived on the day of a
 * run may have come after it (archive times are not kept), so a same-day run does not count: behind is never claimed early.
 */
function readOf(analysis, steps, refs, lastRun) {
  const at = analysis && analysis.generatedAt;
  if (!at) return null;
  const ids = Array.isArray(analysis.entryTopicIds) && analysis.entryTopicIds.length !== OLD_ID_CAP ? new Set(analysis.entryTopicIds) : null;
  const archiveDay = (e) => (refs.get(e.eventId) || {day: e.date}).day;
  const since = steps.filter((e) => (ids ? !ids.has(e.topicId) && archiveDay(e) >= dayOf(at) : Date.parse(e.at) > Date.parse(at)));
  const earliest = since.map(archiveDay).sort()[0];
  return {at, stepsSince: since.length, behind: Boolean(earliest && lastRun && dayOf(lastRun) > earliest)};
}

/**
 * The last time the read's score changed between two consecutive reads (a reworded headline with the same score is not a change), with the change
 * note that describes that same move: a drift note of the story with the same from and to whose `asOf` is the later read's day (the newest
 * such). null when the score never moved in the reads held. A drift note is written when the score OR one axis moved, and its cause explains the
 * moved axes (`changeDimensions`): `otherWay` = the note names a cause and every moved axis went against the score, so that cause is not this
 * move's: its event is dropped and the note is kept as written. Mixed axes are not otherWay: the cause can be that of the axis that went with the score.
 */
function moveOf(reads, notes, today, steps = []) {
  const list = reads || [];
  let i = list.length - 1;
  while (i > 0 && list[i].score === list[i - 1].score) i -= 1;
  if (i < 1) return null;
  const from = list[i - 1].score;
  const to = list[i].score;
  const on = dayOf(list[i].at);
  const note = (notes || []).filter((n) => n.payload.asOf === on && n.payload.changeScore && Number(n.payload.changeScore.from) === from && Number(n.payload.changeScore.to) === to)
    .sort(byKey((n) => n.at)).pop();
  const p = note && note.payload;
  const noSingleDriver = Boolean(p && p.noSingleDriver === true);
  const moved = p ? Object.values(p.changeDimensions || {}).filter((d) => d && Number.isFinite(d.delta) && d.delta !== 0) : [];
  const otherWay = !noSingleDriver && moved.length > 0 && moved.every((d) => Math.sign(d.delta) !== Math.sign(to - from));
  const t = p && !otherWay && p.triggerEvent;
  // Drift notes carry the archive day of the cited event; prefer the step's record date (publish day) so Today matches the story view.
  const matched = t && ((t.topicId && (steps || []).find((e) => e.topicId === t.topicId)) || (t.title && (steps || []).find((e) => e.title === t.title)));
  const eventDate = matched ? matched.date : (t && t.date ? t.date : null);
  return {
    from, to, on, tierFrom: tierFromScore(from), tierTo: tierFromScore(to), recent: on >= addDays(today, 1 - RECENT_DAYS) && on <= today,
    note: p ? {why: p.whyChanged ?? null, noSingleDriver, otherWay, event: t && t.title ? {title: t.title, date: eventDate} : null} : null,
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH = '(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)(?![A-Za-z])\\.?';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)';
// "6 December [2026]", "December 6[, 2026]", "December [of] 2026", "December": month names are matched with their capital (not "may", "march")
const MONTH_DATE = new RegExp(`\\b(?:${DAY}\\s+(?:of\\s+)?${MONTH}|${MONTH}(?:\\s+${DAY})?)(?:,?\\s+(?:of\\s+)?(\\d{4})(?!\\d))?`, 'g');
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const YEAR_END = /\bend of (?:(?:the|this) year|(\d{4})(?!\d))/gi;

const iso = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

/**
 * The calendar dates a question names, each as the day it runs to: a named day; the last day of a named month or year ("end of the year",
 * "end of 2026"); an ISO date. A date without a year takes the first such date on or after the read's day, unless it falls in the
 * PAST_REFERENCE_DAYS before the read (in the read's year): then it names that past day ("after the December 5 execution", "the October 7
 * inquiry bill"), which has passed. Questions look weeks or months ahead, so a yearless date a few months back is a reference, not next year's.
 * Relative wording ("next month", "in the coming weeks") names no date. Month abbreviations count only with a day or a year.
 */
function datesIn(q, readDay) {
  const out = [];
  const year = Number(readDay.slice(0, 4));
  const resolve = (make) => {
    const here = make(year);
    if (!here || here >= readDay || here >= addDays(readDay, -PAST_REFERENCE_DAYS)) return here;
    return make(year + 1);
  };
  for (const m of q.matchAll(ISO_DATE)) { const d = iso(Number(m[1]), Number(m[2]), Number(m[3])); if (d) out.push(d); }
  for (const m of q.matchAll(YEAR_END)) out.push(m[1] ? `${m[1]}-12-31` : `${year}-12-31`);
  for (const m of q.matchAll(MONTH_DATE)) {
    const name = m[2] || m[3];
    const day = m[1] || m[4];
    const full = MONTHS.indexOf(name) + 1;
    if (!full && !day && !m[5]) continue; // an abbreviation alone ("Mar-a-Lago") is not a date
    const month = full || MONTHS.findIndex((x) => x.startsWith(name.slice(0, 3))) + 1;
    const make = (y) => (day ? iso(y, month, Number(day)) : lastDay(y, month));
    const d = m[5] ? make(Number(m[5])) : resolve(make);
    if (d) out.push(d);
  }
  return out;
}

/** The questions of `watch` that name a calendar date not passed on the build day: [{q, by}], `q` as written, `by` the latest date it names. */
function datedQuestions(watch, readAt, today) {
  const readDay = dayOf(readAt);
  if (!readDay) return [];
  return (watch || []).map((q) => ({q, by: datesIn(q, readDay).sort().pop()})).filter((x) => x.by && x.by >= today);
}

/**
 * firstScreen {leadId, order} over the cards of the view (the board's order rule). First the stories whose tier is high or elevated: a recent
 * move first, then high before elevated, then the newest step (its time), then the higher score, then the id. The lead is the first of those
 * with a read that is not behind (null when none) and is moved to the front; a behind story keeps its place. Then every other story: by level
 * (moderate, low, none), then the newest step, then the id. `newestAt`: storyId -> the time of its newest step (or null).
 */
function orderOf(cards, newestAt) {
  const ids = Object.keys(cards);
  const rank = (id) => TIER_RANK[cards[id].tier] ?? 4;
  const top = ids.filter((id) => rank(id) <= 1)
    .sort(byKey((id) => (cards[id].move && cards[id].move.recent ? 0 : 1), rank, (id) => newestFirst(newestAt(id)), (id) => -cards[id].riskScore, (id) => id));
  const rest = ids.filter((id) => rank(id) > 1).sort(byKey(rank, (id) => newestFirst(newestAt(id)), (id) => id));
  const leadId = top.find((id) => cards[id].read && !cards[id].read.behind) ?? null;
  return {leadId, order: [...(leadId ? [leadId] : []), ...top.filter((id) => id !== leadId), ...rest]};
}

/**
 * index/today.json with the first-screen stamps (withStories' view in, null in null out). `stories`: the story views; `screen`: {today, steps
 * (storyId -> the story's steps as the page counts them: its shown non-article rows, every one), refs (eventId -> archive {day, index}), reads
 * (readHistoryBy), changes (changeNotesBy), lastRun (the newest read time of any story)}. Each card gains read, move, stepDates (the distinct
 * days of its steps, oldest first: as many as stepDays) and watchDated; the view gains firstScreen.
 */
function withFirstScreen(view, stories, {today, steps, refs, reads, changes, lastRun}) {
  if (!view) return null;
  const cards = {};
  for (const [id, card] of Object.entries(view.stories)) {
    const s = stories.get(id);
    const analysis = (s && s.analysis) || null;
    const storySteps = steps.get(id) || [];
    cards[id] = {
      ...card, read: readOf(analysis, storySteps, refs, lastRun), move: moveOf(reads.get(id), changes.get(id), today, storySteps),
      stepDates: [...new Set(storySteps.map((e) => e.date))].sort(), watchDated: datedQuestions(card.watch, card.watchAt, today),
    };
  }
  const newestAt = (id) => { const n = cards[id].newestStep; const row = n && (steps.get(id) || []).find((e) => e.eventId === n.eventId); return row ? row.at : null; };
  return {...view, stories: cards, firstScreen: orderOf(cards, newestAt)};
}

module.exports = {readHistoryBy, changeNotesBy, readOf, moveOf, datesIn, datedQuestions, orderOf, withFirstScreen};
