'use strict';

const { jaccard } = require('./_shared/jaccard');

const STOP = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'and', 'to', 'as', 'at', 'for', 'amid', 'with']);
function tokens(s) {
  return new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w)));
}

const SCORE_MOVE = 8;
const TRAJ_SIM = 0.6;

const AXES = ['conflict', 'political', 'economic', 'humanitarian'];
function axisScoreOf(dims, axis) {
  const v = dims && dims[axis];
  if (v == null) return null;
  const n = Number(typeof v === 'object' ? v.score : v);
  return Number.isFinite(n) ? n : null;
}
function axisMoves(prior, current) {
  const out = [];
  for (const axis of AXES) {
    const from = axisScoreOf(prior && prior.dimensions, axis);
    const to = axisScoreOf(current && current.dimensions, axis);
    if (from == null || to == null) continue;
    const delta = to - from;
    if (Math.abs(delta) >= SCORE_MOVE) out.push({ axis, from, to, delta });
  }
  return out;
}
function changeDimensionsFrom(moved) {
  const arr = moved && Array.isArray(moved.axisMoves) ? moved.axisMoves : [];
  if (!arr.length) return undefined;
  const out = {};
  for (const m of arr) out[m.axis] = { from: m.from, to: m.to, delta: m.delta };
  return out;
}

function conclusionMoved(prior, current) {
  const levelChg = !!(prior.riskLevel && current.riskLevel && prior.riskLevel !== current.riskLevel);
  const ps = Number(prior.riskScore); const cs = Number(current.riskScore);
  const scoreChg = Number.isFinite(ps) && Number.isFinite(cs) && Math.abs(cs - ps) >= SCORE_MOVE;
  const ta = tokens(prior.trajectory); const tb = tokens(current.trajectory);
  const trajChg = ta.size > 0 && tb.size > 0 && jaccard(ta, tb) < TRAJ_SIM;
  const moves = axisMoves(prior, current);
  const axisChg = moves.length > 0;
  return { levelChg, scoreChg, trajChg, axisChg, axisMoves: moves, any: !!(levelChg || scoreChg || trajChg || axisChg) };
}

function findAllDrifts(snapshots, moved = conclusionMoved) {
  if (!Array.isArray(snapshots) || snapshots.length < 2) return [];
  const sorted = [...snapshots].sort((a, b) => String(a.dateKey || '').localeCompare(String(b.dateKey || '')));
  const out = [];
  for (let i = 1; i < sorted.length; i++) {
    const m = moved(sorted[i - 1], sorted[i]);
    if (m.any) out.push({ current: sorted[i], prior: sorted[i - 1], moved: m });
  }
  return out;
}

const TITLE_SIM = 0.5;
function threadConclusionMoved(prior, current) {
  const ps = Number(prior.riskScore); const cs = Number(current.riskScore);
  const scoreChg = Number.isFinite(ps) && Number.isFinite(cs) && Math.abs(cs - ps) >= SCORE_MOVE;
  const na = tokens(prior.threadTitle); const nb = tokens(current.threadTitle);
  const titleChg = na.size > 0 && nb.size > 0 && jaccard(na, nb) < TITLE_SIM;
  const ta = tokens(prior.trajectory); const tb = tokens(current.trajectory);
  const trajChg = ta.size > 0 && tb.size > 0 && jaccard(ta, tb) < TRAJ_SIM;
  const moves = axisMoves(prior, current);
  const axisChg = moves.length > 0;
  return { scoreChg, titleChg, trajChg, axisChg, axisMoves: moves, any: !!(scoreChg || titleChg || trajChg || axisChg) };
}

function buildDriftPrompt(subject, prior, current, events, correction) {
  const evLines = events.map((e, i) => `  [${i + 1}] (${e.date || '?'}) ${e.title}`).join('\n');
  const riskStr = (s) => `${s.riskLevel ? `${s.riskLevel}/` : ''}${s.riskScore}`;
  const label = (s) => s.headline || s.threadTitle || '';
  const moves = axisMoves(prior, current);
  const axisLine = moves.length
    ? `Axes that moved (0-100): ${moves.map((m) => `${m.axis} ${m.from}→${m.to} (${m.delta >= 0 ? '+' : ''}${m.delta})`).join(', ')}`
    : '';
  const signLines = moves.length
    ? ['Direction of each moved axis (a HIGHER score means MORE risk = conditions WORSE; a LOWER score means conditions BETTER):',
      ...moves.map((m) => `  ${m.axis}: risk ${m.delta > 0 ? 'ROSE' : 'FELL'} ${m.from}→${m.to} (conditions on this axis got ${m.delta > 0 ? 'WORSE' : 'BETTER'})`)]
    : [];
  const effectsExample = moves.length ? `,"axisEffects":{${moves.map((m) => `"${m.axis}":"worsens|improves|unclear"`).join(',')}}` : '';
  return [
    `Our automated read on ${subject} moved between two dates. Explain WHY, grounded ONLY in the real news events listed.`,
    '',
    `PRIOR (${prior.dateKey}): risk ${riskStr(prior)} — "${label(prior)}"`,
    `NOW  (${current.dateKey}): risk ${riskStr(current)} — "${label(current)}"`,
    ...(axisLine ? [axisLine] : []),
    ...signLines,
    '',
    'Real news events in the window (numbered):',
    evLines || '  (none provided)',
    '',
    'Pick the SINGLE event above (by its number) that best explains the change. Rules:',
    '- Use ONLY a number from the list. Do NOT invent events, dates, or facts.',
    '- If no single listed event clearly explains the move, set noSingleDriver=true and triggerEventNumber=0.',
    ...(moves.length ? [
      '- The cited event must push each moved axis the SAME way the score moved: if risk ROSE the event must make that axis worse; if risk FELL it must make it better. If the only listed event does the opposite, set noSingleDriver=true.',
      '- axisEffects: for EVERY moved axis, state what the CITED event does to that axis: "worsens", "improves" or "unclear".',
    ] : []),
    '- whyChanged: 1–2 sentences, grounded strictly in the cited event, describing why risk moved in the stated direction (never call a worsening the reason a score fell, or an improvement the reason it rose).',
    ...(correction ? ['', `YOUR PREVIOUS ANSWER WAS REJECTED because ${correction}. Answer again and fix exactly that.`] : []),
    `Return ONLY JSON, in this shape: {"triggerEventNumber":<n or 0>,"whyChanged":"<text>","noSingleDriver":<true|false>${effectsExample}}`,
    'The first character of your reply must be "{" and the last "}": no reasoning before or after the JSON and no code fence. Put the reasoning in whyChanged.',
  ].join('\n');
}

function parseDriftResponse(text, events) {
  let obj;
  try {
    const m = String(text || '').match(/\{[\s\S]*\}/);
    obj = m ? JSON.parse(m[0]) : null;
  } catch { obj = null; }
  if (!obj || typeof obj !== 'object') return null;
  const why = typeof obj.whyChanged === 'string' ? obj.whyChanged.trim() : '';
  if (!why) return null;
  const n = Number(obj.triggerEventNumber);
  const cited = (!obj.noSingleDriver && Number.isInteger(n) && n >= 1 && n <= events.length) ? events[n - 1] : null;
  const axisEffects = {};
  if (obj.axisEffects && typeof obj.axisEffects === 'object') {
    for (const a of AXES) {
      const w = String(obj.axisEffects[a] || '').toLowerCase().trim();
      if (w === 'worsens' || w === 'improves' || w === 'unclear') axisEffects[a] = w;
    }
  }
  const eff = Object.keys(axisEffects).length ? { axisEffects } : {};
  if (!cited) return { noSingleDriver: true, whyChanged: why, triggerEvent: null, ...eff };
  return {
    noSingleDriver: false,
    whyChanged: why,
    triggerEvent: { topicId: cited.topicId, threadId: cited.threadId || null, title: cited.title, date: cited.date || null },
    ...eff,
  };
}

module.exports = { conclusionMoved, findAllDrifts, threadConclusionMoved, buildDriftPrompt, parseDriftResponse, axisMoves, changeDimensionsFrom };
