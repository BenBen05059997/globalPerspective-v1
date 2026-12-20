import { branchStatus } from '@/shared/lib/branchWording.js';
import { isoWeekEnd } from '@/features/board/lib/recordViews.js';

const day = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '');

export const todayUTC = (now = new Date()) => now.toISOString().slice(0, 10);

export const isOpen = (b) => Boolean(b) && branchStatus(b).kind === 'open';
export const isLate = (b, today) => isOpen(b) && Boolean(day(b.due)) && day(b.due) < today;
export const isLive = (b, today) => isOpen(b) && !isLate(b, today);
export const isDueThisWeek = (b, today) => isLive(b, today) && Boolean(day(b.due)) && day(b.due) <= isoWeekEnd(today);

export function uniqueStories(stories) {
  const seen = new Set();
  const out = [];
  for (const [key, story] of Object.entries(stories || {})) {
    if (!story) continue;
    const id = story.threadId || key;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ key, story });
  }
  return out;
}

export const branchesOf = (story) => (story?.forks || []).flatMap((f) => (f.branches || []).map((b) => ({ ...b, forkId: f.forkId })));

export function branchCounts(forks, today) {
  const all = (forks || []).flatMap((f) => f.branches || []);
  return { live: all.filter((b) => isLive(b, today)).length, late: all.filter((b) => isLate(b, today)).length };
}

export function branchCountText({ live, late }) {
  return [live && `${live} live ${live === 1 ? 'branch' : 'branches'}`, late && `${late} late`].filter(Boolean).join(' · ');
}

export function dueCounts(stories, today) {
  const all = uniqueStories(stories).flatMap(({ story }) => branchesOf(story));
  return { dueThisWeek: all.filter((b) => isDueThisWeek(b, today)).length, late: all.filter((b) => isLate(b, today)).length };
}
