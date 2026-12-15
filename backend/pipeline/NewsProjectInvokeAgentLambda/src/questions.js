'use strict';

const crypto = require('crypto');

// M2 (Batch 4, phase A): every qualifying trigger becomes a standalone binary QUESTION with its
// OWN probability `p` and a NAMED resolution source, frozen at issue (the log write is
// attribute_not_exists, so a question is never edited; a correction is a new question).
// Pure: no network, no clock, no LLM. Gates G7-G12 and G14-G18 sit AFTER the existing G1-G6 (lib.validateTrigger).

const MIN_LEAD_DAYS = 7;
const P_MIN = 2;
const P_MAX = 98;
const GENERIC_SOURCES = new Set(['news', 'media', 'reports', 'report', 'sources', 'source', 'online', 'the internet', 'internet', 'various', 'press', 'the news', 'news reports', 'media reports', 'news media']);
const FORMALITY = /\bwill hold its (?:regular|scheduled)\b|\bis scheduled to\b|\bas planned\b/i;
const STOP = new Set(['the', 'and', 'for', 'that', 'with', 'from', 'will', 'has', 'have', 'its', 'are', 'was', 'were', 'this', 'than', 'into', 'over', 'new', 'not', 'any', 'more', 'their', 'after', 'before', 'by', 'to', 'of', 'in', 'on', 'at', 'a', 'an', 'is', 'be', 'or']);

// G14 (decision 0038): an outcome is something DONE, not said (decision 0020). A statement verb with no
// action verb alongside it is a said-not-done event and is dropped; "announces" with "signs/imposes/..." stays.
// "states" counts only as a verb ("states that"): "United States", "State Department" and "a member state" are names.
const SAID = /\b(?:says?|said|announces?|announced|denies|denied|deny|(?:states?|stated|stating) that|claims?|claimed|declares?|declared|pledges?|pledged|vows?|vowed|promises?|promised|commits? to|committed to|warns?|warned|threatens?|threatened|urges?|urged|calls? (?:for|on)|condemns?|condemned|comments?|commented|suggests?|suggested|reiterates?|reaffirms?|insists?|insisted|issues? (?:a |an )?(?:statement|warning|denial)|(?:public|official) statement)\b/i;
const DONE = /\b(?:signs?|signed|passes|passed|approves?|approved|votes?|voted|adopts?|adopted|enacts?|enacted|ratif\w+|imposes?|imposed|lifts?|lifted|bans?|banned|expels?|expelled|deploys?|deployed|launch\w*|struck|seizes?|seized|arrests?|arrested|releases?|released|withdraws?|withdrew|raises?|raised|cut|ordered|filed|sanctioned|resigns?|resigned|dismisses|dismissed|appoints?|appointed|elects?|elected|suspends?|suspended|closes?|closed|reopens?|opens?|opened|invades?|invaded|captures?|captured|detonates?|detonated|default\w*|devalues?|devalued|cancels?|cancelled|canceled|delays|delayed|extends?|extended|ended|resumes?|resumed|halts?|halted|exceeds?|falls? (?:below|to)|rises? (?:above|to)|reaches|reached|meets?|met|holds?|held|convenes?|convened|publishes?|published|delivers?|delivered|completes?|completed|takes? effect|enters? into force)\b/i;

// A statement as the act itself: "issues a formal statement", "release a joint public statement", "publishes a report or statement".
// Up to four words may stand between the verb and the noun, none of them a preposition, "and" or an article, so the match stays
// inside one noun phrase ("financial statements" and an "impact statement" are documents and are left alone). What follows the noun
// is what the statement says ("confirming the arrest"), so only an action verb BEFORE the statement makes the outcome done
// ("holds a meeting and issues a statement").
const NOT_A_FILLER = '(?!(?:a|an|the|and|after|before|of|on|in|to|for|with|about|over|following|that|which|by|from|at|as|financial|impact)\\b)';
const STATEMENT_ACT = new RegExp(`\\b(?:issues?|issued|releases?|released|publish(?:es|ed)?|makes?|made|puts? out|delivers?|delivered) (?:(?:a|an|the|its|his|her|their) )?(?:${NOT_A_FILLER}[\\w'’-]+ ){0,4}(?:statements?|denials?|condemnations?)\\b`, 'i');
function saidNotDone(text) {
  const act = STATEMENT_ACT.exec(text);
  if (act) return !DONE.test(text.slice(0, act.index));
  return SAID.test(text) && !DONE.test(text);
}

// G17: all but certain and due within two weeks. That is a routine step that follows the story within hours or days (a concession,
// a certification, a docking, a posted document), often already done when the draw runs: p says so and the deadline is the nearest one.
const SURE_P = 90;
const SOON_DAYS = 14;

// G18: the outcome is the ABSENCE of something ("No outcome document is adopted", "the speech contains no reference to X"). The check
// reads what our feeds report, and silence settles as "not reported" (decision 0038), which is the wrong way round for an absence.
const ABSENCE = /^(?:no|neither|none)\s|\b(?:contains?|includes?|mentions?|makes?|carries) no\b|\bno (?:reference|mention)\b/i;

// G16 (lane Q): the acting institution must be named. Only generic labels are flagged: "the government" (not "of X"),
// bare "authorities" / "officials", and "the EU" / "the UN" with no named body after them ("the EU Commission",
// "the UN Security Council" and "the German government" are exact enough).
const VAGUE_ACTORS = [/\b[Tt]he government\b(?! of [A-Z])/, /(?:^|\b(?:[Tt]he|and|or|by|that)\s+)(?:[Aa]uthorities|[Oo]fficials)\b/, /\b[Tt]he (?:EU|UN)\b(?!\s+[A-Z])/];
const vagueActor = (text) => VAGUE_ACTORS.some((re) => re.test(String(text || '')));

// Stable id of a question: sha256(pk|sk|triggerId), first 20 hex chars.
function qidFor(pk, sk, triggerId) {
  return crypto.createHash('sha256').update(`${pk}|${sk}|${triggerId}`).digest('hex').slice(0, 20);
}

function tokens(text) {
  const out = new Set();
  for (const w of String(text || '').toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length >= 3 && !STOP.has(w)) out.add(w);
  }
  return out;
}

function jaccard(a, b) {
  const A = a instanceof Set ? a : tokens(a);
  const B = b instanceof Set ? b : tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

// "64", 64, "64%", 64.4 -> 64; anything else -> null. Range is enforced by the caller.
function parseP(raw) {
  if (raw == null || typeof raw === 'boolean') return null;
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace('%', '').trim());
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

function daysBetween(fromDay, toDay) {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86400000);
}

/**
 * @param {{text:string, deadline:string, p?:any, resolutionSource?:string}} t  a trigger that already passed G1-G6
 * @param {{generatedAtDay:string, snippets?:string[], priorTexts?:string[]}} ctx
 * @returns {{action:'keep'|'demote'|'drop', gate?:string, reason?:string, p?:number, source?:string}}
 */
function questionGate(t, ctx) {
  const p = parseP(t.p);
  if (p == null || p < P_MIN || p > P_MAX) return { action: 'demote', gate: 'G7', reason: 'no_p' };
  const source = String(t.resolutionSource == null ? '' : t.resolutionSource).replace(/\s+/g, ' ').trim();
  if (source.length < 8 || GENERIC_SOURCES.has(source.toLowerCase())) return { action: 'demote', gate: 'G8', reason: 'generic_source' };
  const lead = daysBetween(String(ctx.generatedAtDay).slice(0, 10), t.deadline);
  if (lead < MIN_LEAD_DAYS) return { action: 'drop', gate: 'G9', reason: `lead time ${lead}d is under ${MIN_LEAD_DAYS} days` };
  if (p >= SURE_P && lead <= SOON_DAYS) return { action: 'drop', gate: 'G17', reason: `p ${p} and due in ${lead}d: a routine step that follows the story, not a forecast` };
  const text = String(t.text || '');
  if (saidNotDone(text)) return { action: 'drop', gate: 'G14', reason: 'said, not done (a statement is not an outcome)' };
  if (ABSENCE.test(text)) return { action: 'drop', gate: 'G18', reason: 'the absence of something (news reports what happened; silence cannot confirm it)' };
  const tt = tokens(t.text);
  for (const s of ctx.snippets || []) {
    if (jaccard(tt, s) >= 0.6) return { action: 'drop', gate: 'G10', reason: 'restates already-reported news (criterion met at issue)' };
  }
  // G15: the outcome is already true at the draw if it closely matches an entry of the same story dated on or before the draw
  for (const e of ctx.priorEntries || []) {
    if (e && (!e.date || String(e.date).slice(0, 10) <= String(ctx.generatedAtDay).slice(0, 10)) && jaccard(tt, `${e.title || ''} ${e.summary || ''}`) >= 0.6) {
      return { action: 'drop', gate: 'G15', reason: 'already true at the draw (matches an entry of the story dated on or before it)' };
    }
  }
  if (vagueActor(text)) return { action: 'drop', gate: 'G16', reason: 'vague actor (name the exact institution)' };
  if (p >= 95 && FORMALITY.test(t.text)) return { action: 'demote', gate: 'G11', reason: 'formality' };
  for (const prior of ctx.priorTexts || []) {
    if (jaccard(tt, prior) >= 0.7) return { action: 'demote', gate: 'G12', reason: 'near_duplicate' };
  }
  return { action: 'keep', p, source };
}

module.exports = { SAID, DONE, saidNotDone, qidFor, tokens, jaccard, parseP, questionGate, daysBetween };
