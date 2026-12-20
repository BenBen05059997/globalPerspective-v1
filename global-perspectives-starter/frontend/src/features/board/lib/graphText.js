import { crisisDotVar, crisisTypeForCategory } from '@/shared/lib/crisisHue';
import { KIND_WORD } from '@/features/board/lib/boardOps.js';
import { tierFromScore, tierLabel } from '@/shared/lib/riskTiers.js';
import { branchCounts, branchCountText, todayUTC } from '@/features/board/lib/branchDays.js';

const DAY = 86400000;
const STRENGTH_WORD = { weak: 'Weak', medium: 'Medium', strong: 'Strong' };

export function pinTypeLine(pin, info, now = new Date()) {
  const born = pin.kind === 'thread' && typeof pin.born === 'string' ? Date.parse(pin.born) : NaN;
  const fresh = Number.isFinite(born) && now.getTime() - born >= 0 && now.getTime() - born < 7 * DAY;
  const type = pin.kind === 'thread' ? crisisTypeForCategory(info?.category) : 'neutral';
  const dot = type === 'neutral' ? undefined : crisisDotVar(info.category);
  if (fresh) return { text: 'New this week', dot };
  if (pin.kind === 'thread' && info?.category) return { text: info.category, dot, category: info.category };
  return { text: KIND_WORD[pin.kind], dot };
}

export function mapPinLine(pin, info, now = new Date()) {
  const risk = info?.risk != null ? `${tierLabel(tierFromScore(info.risk))} ${Math.round(info.risk)}` : null;
  const born = pin.kind === 'thread' && typeof pin.born === 'string' ? Date.parse(pin.born) : NaN;
  const fresh = Number.isFinite(born) && now.getTime() - born >= 0 && now.getTime() - born < 7 * DAY;
  const tail = info?.riskWas != null ? `was ${Math.round(info.riskWas)}` : fresh ? 'new' : pin.kind === 'thread' && info?.category ? String(info.category).toLowerCase() : null;
  return [risk, tail].filter(Boolean).join(' · ');
}

export function pinCountParts(pin, story = null, today = todayUTC()) {
  if (!pin.recordAvailable) return [];
  const count = (key, label) => (Number.isInteger(pin.counts?.[key]) && pin.counts[key] >= 0 ? `${pin.counts[key]} ${label}` : null);
  const branches = story?.forks ? branchCountText(branchCounts(story.forks, today)) : count('liveBranches', 'live branches');
  return [count('chapters', 'chapters'), branches, count('confirmedLinks', 'confirmed links')].filter(Boolean);
}

export function stringLabel(s) {
  if (s.owner === 'yours') {
    return { head: s.cutAt ? 'Yours · Cut' : 'Yours', body: s.line ? `“${s.line}”` : '' };
  }
  const head = ['Ours', STRENGTH_WORD[s.strength] || 'Inferred', s.cutAt ? 'Cut' : null].filter(Boolean);
  return { head: head.join(' · '), body: [s.mechanism, s.line ? `Your line: “${s.line}”` : ''].filter(Boolean).join(' ') };
}

export const shortHead = (head) => head.split(' · ').slice(0, 2).join(' · ');
