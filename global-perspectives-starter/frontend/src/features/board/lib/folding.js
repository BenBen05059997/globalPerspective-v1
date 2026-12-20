export const FOLD_AFTER_DAYS = 28;
export const DEAD_BRANCH_P = 20;
export const ARRIVALS_SHOWN = 5;
import { branchPercent } from '@/features/board/lib/branchView.js';
const DAY = 86400000;
const STRENGTH_RANK = { strong: 3, medium: 2, weak: 1 };

export function isOldNode(date, now = Date.now()) {
  const t = Date.parse(date);
  return Number.isFinite(t) && now - t > FOLD_AFTER_DAYS * DAY;
}

export function isDeadBranch(branch) {
  const p = branchPercent(branch);
  return p != null && p < DEAD_BRANCH_P;
}

export function strongestArrivals(arrivals = []) {
  const ranked = arrivals.map((a, i) => ({ a, i }))
    .sort((x, y) => (STRENGTH_RANK[y.a.strength] || 0) - (STRENGTH_RANK[x.a.strength] || 0) || x.i - y.i)
    .map((r) => r.a);
  return { shown: ranked.slice(0, ARRIVALS_SHOWN) };
}
