import { isOldNode, isDeadBranch } from '@/features/board/lib/folding.js';
import { isOpen, isLate } from '@/features/board/lib/branchDays.js';
const day = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '');

export function factsRun(story, recordDay) {
  if (recordDay === undefined) return null;
  const record = day(recordDay);
  if (record) return { day: record, own: false };
  const own = day(story?.builtFrom?.factsThrough);
  return own ? { day: own, own: true } : null;
}

export const openFork = (forks) => [...(forks || [])].filter((f) => (f.branches || []).some(isOpen))
  .sort((a, b) => String(b.drawnAt).localeCompare(String(a.drawnAt)))[0] || null;

export const openForkBranches = (forks) => (openFork(forks)?.branches || []).filter(isOpen);

const DRAWN_BRANCHES = 6;

export function drawnBranches(forks, unfoldLow = false) {
  const open = openForkBranches(forks);
  const low = open.filter(isDeadBranch);
  const kept = unfoldLow ? open : open.filter((b) => !isDeadBranch(b));
  return { shown: kept.slice(0, DRAWN_BRANCHES), low: low.length };
}

export function forkOutcome(fork, today) {
  const out = { total: 0, open: 0, late: 0, happened: 0, notReported: 0, unchecked: 0 };
  for (const b of fork.branches || []) {
    out.total += 1;
    if (isLate(b, today)) out.late += 1;
    else if (isOpen(b)) out.open += 1;
    else if (b.verdict?.result === 'yes') out.happened += 1;
    else if (b.verdict?.result === 'no') out.notReported += 1;
    else if (b.verdict?.result === 'void') out.unchecked += 1;
  }
  return out;
}

export const forkClosed = (o) => o.open + o.late === 0;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function outcomeText(o) {
  const parts = [plural(o.total, 'branch', 'branches')];
  if (o.happened) parts.push(`${o.happened} happened`);
  if (o.notReported) parts.push(`${o.notReported} not reported`);
  if (o.unchecked) parts.push(`${o.unchecked} could not be checked`);
  if (o.late) parts.push(`${o.late} late`);
  if (o.open) parts.push(`${o.open} open`);
  return parts.join(' · ');
}

export function inChapter(story, chapter) {
  const within = (d) => !chapter || (day(d) >= day(chapter.from) && day(d) <= day(chapter.to));
  return {
    entries: (story.entries || []).filter((e) => within(e.date)),
    forks: (story.forks || []).filter((f) => within(f.drawnAt)),
  };
}

export function foldTrunk(entries, forks, present) {
  const sorted = [...entries].sort((a, b) => day(a.date).localeCompare(day(b.date)));
  const now = Date.parse(present);
  const recent = Number.isFinite(now) ? sorted.filter((e) => !isOldNode(day(e.date), now)) : sorted;
  const shown = recent.length ? recent : sorted.slice(-1);
  if (shown.length === sorted.length) return { shown: sorted, folded: null };
  const before = day(shown[0].date);
  const older = (forks || []).filter((f) => day(f.drawnAt) < before).flatMap((f) => f.branches || []);
  return { shown, folded: { before, events: sorted.length - shown.length, branches: older.length, taken: older.filter((b) => b.verdict?.result === 'yes').length } };
}
