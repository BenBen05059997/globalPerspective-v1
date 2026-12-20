const PCT_RE = /\b\d{1,3}(?:\.\d+)?\s?%/g;

function normPct(s) {
  return s.replace(/\s+/g, '');
}

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
function extractDates(text) {
  const out = new Set();
  const s = text || '';
  const reMD = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi;
  const reDM = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi;
  const reISO = /\b\d{4}-(\d{2})-(\d{2})\b/g;
  let m;
  while ((m = reMD.exec(s))) out.add(`${MONTHS[m[1].slice(0, 3).toLowerCase()]}-${Number(m[2])}`);
  while ((m = reDM.exec(s))) out.add(`${MONTHS[m[2].slice(0, 3).toLowerCase()]}-${Number(m[1])}`);
  while ((m = reISO.exec(s))) out.add(`${Number(m[1])}-${Number(m[2])}`);
  return out;
}

const ESTIMATIVE_RE = /(probab|likelihood|likely|chance|odds|estimat|scenario|roughly|around|about|approx|~|≈)/i;

export function extractCitedNumbers(text) {
  const out = [];
  const seen = new Set();
  const re = /\[(\d{1,2})\]/g;
  let m;
  while ((m = re.exec(text || ''))) {
    const n = Number(m[1]);
    if (!seen.has(n)) { seen.add(n); out.push(n); }
  }
  return out;
}

export function extractCitedWebNumbers(text) {
  const out = [];
  const seen = new Set();
  const re = /\[W(\d{1,3})\]/g;
  let m;
  while ((m = re.exec(text || ''))) {
    const n = Number(m[1]);
    if (!seen.has(n)) { seen.add(n); out.push(n); }
  }
  return out;
}

function stripCode(text) {
  return (text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ');
}

export function validateAnalysis(text, {
  citations = [],
  context = '',
  thinInput = false,
  webSources = [],
  requiresStruct = false,
  structOk = true,
} = {}) {
  const warnings = [];
  const raw = (text || '').trim();
  const body = stripCode(raw);
  const maxN = citations.length;
  const cited = extractCitedNumbers(body);

  if (maxN > 0) {
    const phantom = cited.filter((n) => n < 1 || n > maxN);
    if (phantom.length) {
      warnings.push({
        code: 'phantom_citation',
        severity: 'error',
        message:
          `Cites ${phantom.map((n) => `[${n}]`).join(', ')} but only ` +
          `${maxN} source${maxN === 1 ? ' was' : 's were'} provided — that source does not exist.`,
      });
    }
  }

  if (Array.isArray(webSources) && webSources.length > 0) {
    const maxW = webSources.length;
    const citedW = extractCitedWebNumbers(body);
    const phantomW = citedW.filter((n) => n < 1 || n > maxW);
    if (phantomW.length) {
      warnings.push({
        code: 'phantom_web_citation',
        severity: 'error',
        message:
          `Cites ${phantomW.map((n) => `[W${n}]`).join(', ')} but only ` +
          `${maxW} web source${maxW === 1 ? ' was' : 's were'} returned — that source does not exist.`,
      });
    }
  }

  const looksSubstantive = body.length > 400;
  const isLimits = /limits of this analysis/i.test(raw);
  if (looksSubstantive && cited.length === 0 && !isLimits) {
    warnings.push({
      code: 'no_citations',
      severity: 'error',
      message: 'The analysis makes claims at length but cites no sources with [n] — none of it can be checked against the material.',
    });
  }

  if (context) {
    const ctxPcts = new Set((context.match(PCT_RE) || []).map(normPct));
    const invented = new Set();
    const re = new RegExp(PCT_RE.source, 'g');
    let pm;
    while ((pm = re.exec(body))) {
      const pct = normPct(pm[0]);
      if (ctxPcts.has(pct)) continue;
      const justBefore = body.slice(Math.max(0, pm.index - 3), pm.index);
      if (/[(~≈<>≥≤]\s*$/.test(justBefore)) continue;
      const around = body.slice(Math.max(0, pm.index - 48), pm.index + pm[0].length + 14);
      if (ESTIMATIVE_RE.test(around)) continue;
      invented.add(pct);
    }
    if (invented.size) {
      const list = [...invented];
      warnings.push({
        code: 'invented_figure',
        severity: 'warn',
        message:
          `Figure${list.length > 1 ? 's' : ''} stated as fact but not found in the source material: ` +
          `${list.join(', ')}. Verify before relying on ${list.length > 1 ? 'them' : 'it'}.`,
      });
    }
  }

  if (context) {
    const ctxDates = extractDates(context);
    const invented = [...extractDates(body)].filter((d) => !ctxDates.has(d));
    if (invented.length) {
      warnings.push({
        code: 'invented_date',
        severity: 'warn',
        message:
          `Specific date${invented.length > 1 ? 's' : ''} not found in the source material — ` +
          'verify this is not a fabricated timeline (use a relative horizon if undated).',
      });
    }
  }

  if (maxN > 0 && cited.length > 0) {
    const unused = [];
    for (let n = 1; n <= maxN; n++) if (!cited.includes(n)) unused.push(n);
    if (unused.length) {
      warnings.push({
        code: 'unused_source',
        severity: 'info',
        message:
          `Provided source${unused.length === 1 ? '' : 's'} ` +
          `${unused.map((n) => `[${n}]`).join(', ')} not referenced in the analysis.`,
      });
    }
  }

  if (thinInput) {
    warnings.push({
      code: 'thin_input',
      severity: 'info',
      message: 'Limited source material backed this analysis — treat scenario specifics as lightly supported.',
    });
  }

  if (requiresStruct && !structOk) {
    warnings.push({
      code: 'schema_invalid',
      severity: 'error',
      message: 'This lens requires a structured summary block, but none was returned (missing, truncated, or invalid) — the output does not match the required schema.',
    });
  }

  const hasError = warnings.some((w) => w.severity === 'error');
  return { ok: warnings.length === 0, hasError, shareable: !hasError, warnings };
}
