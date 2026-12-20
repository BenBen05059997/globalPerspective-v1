const FENCE_RE = /```gp-struct\s*\n?([\s\S]*?)```/;
const OPEN_FENCE_RE = /```gp-struct[^\n]*\n?/;

export function extractStruct(text) {
  const raw = typeof text === 'string' ? text : '';
  const m = raw.match(FENCE_RE);
  if (!m) {
    const open = raw.match(OPEN_FENCE_RE);
    if (open) return { struct: null, prose: raw.slice(0, open.index).trim() };
    return { struct: null, prose: raw };
  }

  const prose = (raw.slice(0, m.index) + raw.slice(m.index + m[0].length)).trim();

  let parsed;
  try {
    parsed = JSON.parse(m[1]);
  } catch {
    return { struct: null, prose };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { struct: null, prose };
  }
  return { struct: parsed, prose };
}

const DIRECTIONS = new Set(['up', 'down', 'mixed']);
const MAGNITUDES = new Set(['small', 'moderate', 'large']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidByDate(by) {
  return typeof by === 'string' && ISO_DATE_RE.test(by);
}

function numsInProse(nums, prose) {
  const p = prose || '';
  return nums.every((n) => p.includes(String(n)));
}

function isPct(n) {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
}

export function validateStruct(struct, prose) {
  if (!struct || typeof struct !== 'object') return null;
  const p = typeof prose === 'string' ? prose : '';

  const scenarios = (Array.isArray(struct.scenarios) ? struct.scenarios : [])
    .filter((s) => s && typeof s.name === 'string' && s.name.trim())
    .filter((s) => isPct(s.pLow) && isPct(s.pHigh) && s.pLow <= s.pHigh)
    .filter((s) => numsInProse([s.pLow, s.pHigh], p))
    .map((s) => {
      const out = { name: s.name.trim(), pLow: s.pLow, pHigh: s.pHigh };
      if (isValidByDate(s.by) && numsInProse([Number(s.by.slice(8, 10))], p)) {
        out.by = s.by;
      }
      if (Array.isArray(s.places)) {
        const cleaned = s.places.filter((pl) => typeof pl === 'string' && pl.trim()).map((pl) => pl.trim());
        const uniq = [...new Set(cleaned)].slice(0, 6);
        if (uniq.length) out.places = uniq;
      }
      return out;
    });

  const indicators = (Array.isArray(struct.indicators) ? struct.indicators : [])
    .filter((i) => i && typeof i.signal === 'string' && i.signal.trim())
    .filter((i) => typeof i.confirms === 'string' && i.confirms.trim())
    .map((i) => ({
      signal: i.signal.trim(),
      confirms: i.confirms.trim(),
      kills: typeof i.kills === 'string' ? i.kills.trim() : '',
    }));

  const ripples = (Array.isArray(struct.ripples) ? struct.ripples : [])
    .filter((r) => r && typeof r.instrument === 'string' && r.instrument.trim())
    .filter((r) => DIRECTIONS.has(r.direction) && MAGNITUDES.has(r.magnitude))
    .map((r) => ({ instrument: r.instrument.trim(), direction: r.direction, magnitude: r.magnitude }));

  const out = {};
  if (scenarios.length) out.scenarios = scenarios;
  if (indicators.length) out.indicators = indicators;
  if (ripples.length) out.ripples = ripples;
  return Object.keys(out).length ? out : null;
}
