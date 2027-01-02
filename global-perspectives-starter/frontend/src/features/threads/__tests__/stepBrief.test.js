import { describe, expect, it } from 'vitest';
import { storySteps } from '@/features/threads/lib/storySteps.js';
import { viewEntriesToThread } from '@/features/threads/lib/viewEntries.js';
import { todaySelection, differsFromStep } from '@/shared/lib/storyReports.js';
import { formatThreadBriefing, formatDailyBrief } from '@/shared/ui/CopyBriefing.jsx';

const date = '2026-11-05';
const publishedAt = '2026-11-04T23:28:00Z';
const report = { title: 'Port plan', outlet: 'Wire', outletCountry: 'JP', publishedAt, url: 'https://example.org/plan', snippet: 'discard this' };
const step = { title: 'Vote held', eventId: 'new', date, sources: [report] };
const earlier = { ...step, title: 'Proposal', eventId: 'old', sources: [{ url: 'https://example.org/old' }] };

describe('report attribution', () => {
  it('copies the stamped step on a same-day tie and separates the original Today list', () => {
    const entries = viewEntriesToThread({ entries: [earlier, step] });
    const newest = storySteps(entries, { newestStep: { eventId: 'new' } }).at(-1);
    const card = { ...step, sources: [{ ...report, url: 'https://example.org/card', publishedAt: null }] };
    const { todayStep } = todaySelection('port', card, '2026-11-05T09:00:00Z');
    expect(differsFromStep(todayStep, newest)).toBe(true);
    expect(todayStep.sources[0]).not.toHaveProperty('snippet');
    const text = formatThreadBriefing({ threadId: 'port', articleCount: 2, dayCount: 1, entries, regions: ['Japan'] },
      { storyArc: 'A vote followed' }, 'Port', newest, todayStep);
    expect(text).toContain('FROM TODAY · 2026-11-05');
    expect(text).toContain('Today updated 2026-11-05 09:00 UTC');
    expect(text).toContain('Publication time unknown\nhttps://example.org/card');
    expect(text).toContain('NEWEST STORY STEP · 2026-11-05\nVote held');
    expect(text).toContain('Wire · Outlet country JP · 2026-11-04 23:28 UTC\nhttps://example.org/plan');
    expect(text).toContain('MODEL ANALYSIS');
    expect(text).not.toMatch(/example.org\/old|discard this/);
  });

  it('ignores report order and uses only a matching Today stamp for the step date', () => {
    const topic = { title: step.title, sources: [report, ...earlier.sources] };
    const { todayStep } = todaySelection('port', topic, publishedAt, step);
    expect(differsFromStep(todayStep, { ...topic, date, sources: [...topic.sources].reverse() })).toBe(false);
    expect(todaySelection('port', topic, publishedAt, earlier).todayStep.date).toBeNull();
    expect(todaySelection('port', { title: 'No reports' })).toBeUndefined();
  });

  it('uses the served date in the copied daily link', () => {
    expect(formatDailyBrief({ displayDate: '5 Nov', dateKey: '2026-11-06' }, date)).toContain('/briefings?mode=read&date=2026-11-05');
  });
});
