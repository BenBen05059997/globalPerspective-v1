'use strict';

const {byKey} = require('./_shared/placement');
const {addDays} = require('./_shared/world');
const {tierFromScore} = require('./_shared/world/tier');

const RECENT_DAYS = 7;
const OLD_ID_CAP = 50;
const PAST_REFERENCE_DAYS = 92;
const TIER_RANK = {high: 0, elevated: 1, moderate: 2, low: 3};

const dayOf = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : null);
const scoreOf = (p) => (p && p.riskScore !== null && p.riskScore !== undefined && p.riskScore !== '' && Number.isFinite(Number(p.riskScore)) ? Number(p.riskScore) : null);
const newestFirst = (iso) => -(Date.parse(iso || '') || 0);

function readHistoryBy(noteLines, aliases = new Map()) {
  const isRead = (n) => n && n.subject && n.subject.kind === 'story' && n.payload && (n.subtype === 'story_analysis' || n.subtype === 'story_history');
  const writer = new Map();
  for (const n of noteLines) {
    if (!isRead(n) || n.subtype !== 'story_analysis') continue;
    const id = aliases.get(n.subject.id) || n.subject.id;
    if (!writer.has(id) || n.at > writer.get(id).at) writer.set(id, n);
  }
  const storyOfWriter = new Map([...writer].map(([id, n]) => [n.subject.id, id]));
  const notes = new Map();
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

function changeNotesBy(noteLines, aliases = new Map()) {
  const out = new Map();
  for (const n of noteLines) {
    if (!n || n.subtype !== 'drift' || !n.subject || n.subject.kind !== 'story' || !n.payload) continue;
    const id = aliases.get(n.subject.id) || n.subject.id;
    (out.get(id) || out.set(id, []).get(id)).push(n);
  }
  return out;
}

function readOf(analysis, steps, refs, lastRun) {
  const at = analysis && analysis.generatedAt;
  if (!at) return null;
  const ids = Array.isArray(analysis.entryTopicIds) && analysis.entryTopicIds.length !== OLD_ID_CAP ? new Set(analysis.entryTopicIds) : null;
  const archiveDay = (e) => (refs.get(e.eventId) || {day: e.date}).day;
  const since = steps.filter((e) => (ids ? !ids.has(e.topicId) && archiveDay(e) >= dayOf(at) : Date.parse(e.at) > Date.parse(at)));
  const earliest = since.map(archiveDay).sort()[0];
  return {at, stepsSince: since.length, behind: Boolean(earliest && lastRun && dayOf(lastRun) > earliest)};
}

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
const MONTH_DATE = new RegExp(`\\b(?:${DAY}\\s+(?:of\\s+)?${MONTH}|${MONTH}(?:\\s+${DAY})?)(?:,?\\s+(?:of\\s+)?(\\d{4})(?!\\d))?`, 'g');
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const YEAR_END = /\bend of (?:(?:the|this) year|(\d{4})(?!\d))/gi;

const iso = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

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
    if (!full && !day && !m[5]) continue;
    const month = full || MONTHS.findIndex((x) => x.startsWith(name.slice(0, 3))) + 1;
    const make = (y) => (day ? iso(y, month, Number(day)) : lastDay(y, month));
    const d = m[5] ? make(Number(m[5])) : resolve(make);
    if (d) out.push(d);
  }
  return out;
}

function datedQuestions(watch, readAt, today) {
  const readDay = dayOf(readAt);
  if (!readDay) return [];
  return (watch || []).map((q) => ({q, by: datesIn(q, readDay).sort().pop()})).filter((x) => x.by && x.by >= today);
}

function orderOf(cards, newestAt) {
  const ids = Object.keys(cards);
  const rank = (id) => TIER_RANK[cards[id].tier] ?? 4;
  const top = ids.filter((id) => rank(id) <= 1)
    .sort(byKey((id) => (cards[id].move && cards[id].move.recent ? 0 : 1), rank, (id) => newestFirst(newestAt(id)), (id) => -cards[id].riskScore, (id) => id));
  const rest = ids.filter((id) => rank(id) > 1).sort(byKey(rank, (id) => newestFirst(newestAt(id)), (id) => id));
  const leadId = top.find((id) => cards[id].read && !cards[id].read.behind) ?? null;
  return {leadId, order: [...(leadId ? [leadId] : []), ...top.filter((id) => id !== leadId), ...rest]};
}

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
