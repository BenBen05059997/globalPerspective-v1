import { fmtDay } from '@/shared/lib/trFormatDate.js';

export function weekSquare(w, now = new Date()) {
  const start = Date.parse(`${w.weekStart}T00:00:00Z`);
  const ended = new Date(now).getTime() >= start + 7 * 86400000;
  const due = w.due || 0;
  const settled = w.settled || 0;
  const of = fmtDay(w.weekStart);
  if (due === 0) {
    return settled > 0
      ? { kind: 'green', label: `Week of ${of}: nothing new fell due; ${settled} earlier question${settled === 1 ? '' : 's'} settled` }
      : { kind: ended ? 'grey' : 'open', label: ended ? `Week of ${of}: nothing due` : `Week of ${of}: in progress, nothing due yet` };
  }
  if (settled >= due) return { kind: 'green', label: `Week of ${of}: ${due} due, ${settled} settled` };
  if (settled > 0) return { kind: 'amber', label: `Week of ${of}: ${due} due, ${settled} settled so far` };
  if (!ended) return { kind: 'open', label: `Week of ${of}: ${due} due, review still to come` };
  return { kind: 'red', label: `Week of ${of}: ${due} due, none settled` };
}

export function buildWeeklySquares(weeks = [], now = new Date()) {
  return (weeks || []).map((w) => ({ weekId: w.weekId, weekStart: w.weekStart, due: w.due || 0, ...weekSquare(w, now) }));
}

export function settlingSummary(squares = []) {
  const count = (k) => squares.filter((s) => s.kind === k).length;
  const ahead = squares.filter((s) => s.kind === 'open' && s.due > 0).length;
  return { total: squares.length, red: count('red'), green: count('green'), amber: count('amber'), grey: count('grey'), open: count('open'), ahead };
}

export function settlingSentence(squares, firstWeekStart) {
  const s = settlingSummary(squares);
  return `${s.total} week${s.total === 1 ? '' : 's'} since ${fmtDay(firstWeekStart)}: ${s.green + s.amber} with settled questions, `
    + `${s.red} where something was due and nothing was settled, ${s.grey + s.open - s.ahead} with nothing due, `
    + `${s.ahead} not over yet with questions falling due.`;
}
