export const STATUS = {
  ok: { glyph: '✓', label: 'ok' },
  thin: { glyph: '~', label: 'thin' },
  recovered: { glyph: '↺', label: 'recovered' },
  late: { glyph: '◷', label: 'written late' },
  missing: { glyph: '✕', label: 'missing' },
  failed: { glyph: '!', label: 'failed' },
  nodata: { glyph: '·', label: 'no data' },
};

export const statusOf = (status) => STATUS[status] || STATUS.nodata;

export function pivot(health) {
  const stages = Array.isArray(health?.stages) ? health.stages : [];
  const days = Array.isArray(health?.days) ? health.days : [];
  return stages.map((s) => ({
    id: s.id,
    label: s.label,
    cells: days.map((d) => ({ date: d.date, row: (d.rows || []).find((r) => r.stage === s.id) || null })),
  }));
}

export function noRun(cells) {
  const empty = cells.every((c) => !c.row || c.row.status === 'nodata');
  if (!empty) return { noRun: false, error: null };
  const withError = cells.find((c) => c.row && c.row.error);
  return { noRun: true, error: withError ? withError.row.error : null };
}

const scalar = (v) => (Array.isArray(v) ? v.map(scalar).join(', ') : v && typeof v === 'object' ? flatText(v) : String(v));
function flatText(obj) {
  return Object.entries(obj).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k} ${scalar(v)}`).join(', ');
}

export function factLines(facts) {
  if (!facts || typeof facts !== 'object') return [];
  return Object.entries(facts)
    .filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length))
    .map(([k, v]) => [k, scalar(v)]);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayParts(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  if (!m) return { day: '', month: '', long: date || '' };
  const month = MONTHS[Number(m[2]) - 1];
  return { day: String(Number(m[3])), month, long: `${Number(m[3])} ${month}` };
}
