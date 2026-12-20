import { branchStatus, VOID_REASON_WORDS } from '@/shared/lib/branchWording.js';
import { branchLine, branchScenario } from '@/features/board/lib/branchView.js';
import { uniqueStories } from '@/features/board/lib/branchDays.js';
import { isoWeekStart } from '@/features/board/lib/recordViews.js';
export function isoWeekOf(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}
export function boardWeek(board, stories, links = {}, now = new Date()) {
  const end = now.toISOString().slice(0, 10);
  const start = isoWeekStart(end);
  const isoWeek = isoWeekOf(now);
  const inWeek = (s) => s && s.slice(0, 10) >= start && s.slice(0, 10) <= end;
  return {
    moved: board.pins.filter((p) => !p.retiredAt && inWeek(p.lastMoved)),
    strings: board.strings.flatMap((s) => ['keptAt', 'cutAt'].filter((k) => inWeek(s[k])).map((k) => ({ ...s, change: k === 'cutAt' ? 'cut' : 'kept', date: s[k] }))),
    branches: uniqueStories(stories).flatMap(({ story: s }) => (s.forks || []).flatMap((f) => (f.branches || []).filter((b) => inWeek(b.verdict?.at)).map((b) => ({ branchId: b.branchId, line: branchLine(b), scenario: branchScenario(b), threadId: s.threadId, date: b.verdict.at.slice(0, 10), result: b.verdict.result, kind: branchStatus(b).kind, why: VOID_REASON_WORDS[b.verdict.voidReason] || null, status: branchStatus(b).text })))),
    links: Object.entries(links).flatMap(([threadId, v]) => (v?.confirmedLinks || []).filter((l) => l.week === isoWeek).map((l) => ({ ...l, threadId }))),
  };
}

export function sumCounts(byDate, dates, ids) {
  const total = { newEntries: 0, branchesDue: 0, verdicts: 0 };
  for (const d of dates) for (const id of ids) {
    const c = byDate[d]?.byStory?.[id];
    for (const k of Object.keys(total)) total[k] += Number.isInteger(c?.[k]) ? c[k] : 0;
  }
  return total;
}
