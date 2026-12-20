'use strict';

const AXES = ['conflict', 'political', 'economic', 'humanitarian'];

const WORSE_WORDS = /\b(worse|worsen(?:s|ing|ed)?|deteriorat\w*|(?<!de-?)escalat\w*|higher risk|increased risk|more dangerous|intensif\w*|heighten\w*|disrupt\w*|undermin\w*|casualties|instability)\b/i;
const BETTER_WORDS = /\b(better|improv\w*|de-?escalat\w*|lower risk|decreased risk|reduced risk|calmer|eas(?:e|es|ed|ing)|receding|stabili[sz](?:e|es|ed|ing)|hopes? for (?:a )?(?:deal|de-?escalation|peace))\b/i;

const DOWN_RE = /\b(?:(?:score|risk)\s+(?:down|lower|lowered|fell|falls|dropped|drops|declined|declines)|(?:lower(?:s|ing|ed)?|reduc(?:e|es|ing|ed)|decreas(?:e|es|ing|ed)|cut(?:s|ting)?|driv(?:e|es|ing)\s+(?:\w+\s+){0,3}(?:score|risk)\s+down)\s+(?:the\s+)?(?:\w+\s+){0,2}(?:score|risk))\b/i;
const UP_RE = /\b(?:(?:score|risk)\s+(?:up|higher|rose|rises|increased|increases)|(?:rais(?:e|es|ing|ed)|increas(?:e|es|ing|ed)|push(?:es|ing|ed)|lift(?:s|ing|ed)?)\s+(?:the\s+)?(?:\w+\s+){0,2}(?:score|risk)|driv(?:e|es|ing)\s+(?:the\s+)?(?:\w+\s+){0,2}(?:score|risk)\s+up)\b/i;
const CLAUSE_SPLIT = /[.;]+|,?\s+\b(?:while|whereas|but)\b\s+|,?\s+and\s+(?=the\s+\w+\s+(?:score|risk)\b)/i;
const NEGATED_WORSE = /\b(?:reduc\w*|lower\w*|eas(?:e|es|ed|ing)|calm\w*|defus\w*|prevent\w*|avert\w*|curb\w*|mitigat\w*|cut(?:s|ting)?|halt\w*|stop\w*|end(?:s|ed|ing)?)\b(?:\s+\w+){0,4}?\s+(?:escalat\w*|tension\w*|risk|toll|casualties|instability|disrupt\w*|violence|intensif\w*)\b/gi;

function clausesOf(text) {
  return String(text || '').split(CLAUSE_SPLIT).map((c) => c.trim()).filter(Boolean);
}

function checkProseDirection(text) {
  const out = [];
  for (const clause of clausesOf(text)) {
    const down = DOWN_RE.test(clause); const up = UP_RE.test(clause);
    if (down === up) continue;
    const negated = clause.match(NEGATED_WORSE) || [];
    const stripped = clause.replace(NEGATED_WORSE, ' ');
    const worse = WORSE_WORDS.test(stripped); const better = BETTER_WORDS.test(stripped) || negated.length > 0;
    if (worse === better) continue;
    if (down && worse) out.push({ direction: 'down', clause, reason: 'says a score went down (an improvement) but describes it as worsening' });
    else if (up && better) out.push({ direction: 'up', clause, reason: 'says a score went up (a worsening) but describes it as improving' });
  }
  return out;
}

function checkAxisClaims(text, changeDimensions) {
  const out = [];
  const dims = changeDimensions || {};
  for (const clause of clausesOf(text)) {
    const words = clause.split(/\s+/);
    for (const axis of AXES) {
      const d = dims[axis] && Number(dims[axis].delta);
      if (!Number.isFinite(d) || d === 0) continue;
      words.forEach((w, i) => {
        if (!new RegExp(`^${axis}\\b`, 'i').test(w.replace(/^[^a-z]+/i, ''))) return;
        const win = words.slice(Math.max(0, i - 5), i + 6).join(' ');
        const down = DOWN_RE.test(win); const up = UP_RE.test(win);
        if (down === up) return;
        if ((up && d < 0) || (down && d > 0)) out.push({ axis, said: up ? 'up' : 'down', actual: d > 0 ? 'up' : 'down', clause });
      });
    }
  }
  return out;
}

function checkAxisEffects(axisEffects, axisMovesArr) {
  const out = [];
  const eff = axisEffects && typeof axisEffects === 'object' ? axisEffects : {};
  for (const m of Array.isArray(axisMovesArr) ? axisMovesArr : []) {
    const said = String(eff[m.axis] || '').toLowerCase();
    if ((said === 'worsens' && m.delta < 0) || (said === 'improves' && m.delta > 0)) out.push({ axis: m.axis, said, actual: m.delta > 0 ? 'rose' : 'fell' });
  }
  return out;
}

function checkDrift(note, { axisMovesArr = [], changeDimensions } = {}) {
  const problems = [];
  if (!note || typeof note.whyChanged !== 'string') return { ok: true, problems };
  for (const p of checkAxisEffects(note.axisEffects, axisMovesArr)) problems.push({ kind: 'axisEffect', ...p });
  for (const p of checkAxisClaims(note.whyChanged, changeDimensions)) problems.push({ kind: 'axisClaim', ...p });
  for (const p of checkProseDirection(note.whyChanged)) problems.push({ kind: 'prose', ...p });
  return { ok: problems.length === 0, problems };
}

function describeProblems(problems) {
  return problems.map((p) => {
    if (p.kind === 'axisEffect') return `you said the cited event ${p.said} the ${p.axis} axis, but its score ${p.actual}`;
    if (p.kind === 'axisClaim') return `you wrote that the ${p.axis} score went ${p.said}, but it went ${p.actual}`;
    return `this clause ${p.reason}: "${p.clause}"`;
  }).join('; ');
}

function numbersOnlyText(drift) {
  const moved = drift && drift.moved; const dims = moved && moved.axisMoves ? moved.axisMoves : [];
  const parts = dims.map((m) => `${m.axis.charAt(0).toUpperCase()}${m.axis.slice(1)} risk ${m.delta > 0 ? 'rose' : 'fell'} ${Math.abs(m.delta)} points (${m.from} to ${m.to})`);
  if (!parts.length) {
    const a = Number(drift && drift.prior && drift.prior.riskScore); const b = Number(drift && drift.current && drift.current.riskScore);
    if (Number.isFinite(a) && Number.isFinite(b) && a !== b) parts.push(`Overall risk score ${b > a ? 'rose' : 'fell'} ${Math.abs(b - a)} points (${a} to ${b})`);
  }
  const head = parts.length ? `${parts.join('; ')}.` : 'The overall read moved.';
  return `${head} No listed event explains a move in this direction.`;
}

module.exports = { checkDrift, checkAxisClaims, checkAxisEffects, describeProblems, numbersOnlyText };
