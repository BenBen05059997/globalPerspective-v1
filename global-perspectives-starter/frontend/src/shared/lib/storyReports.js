import { isCalendarDate } from '@/shared/lib/dateUtils.js';

export function reportTime(value) {
  if (isCalendarDate(value)) return value;
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

// Keep only public citation fields when carrying a Today card into the story.
export function reportFields(source) {
  let url = null;
  let host;
  try {
    const link = typeof source.url === 'string' ? source.url.replace(/&amp;/g, '&') : '';
    const parsed = new URL(link);
    if (['http:', 'https:'].includes(parsed.protocol)) {
      url = link;
      host = parsed.hostname.replace(/^www\./, '');
    }
  } catch { /* Older reports can lack a usable link. */ }
  return {
    url, title: source.title || null,
    source: source.outlet || source.source || host || 'Unnamed source',
    outletCountry: source.outletCountry || null,
    publishedAt: source.publishedAt || null,
  };
}

export function reportByline(report) {
  return [report.source, report.outletCountry && `Outlet country ${report.outletCountry}`,
    reportTime(report.publishedAt) || 'Publication time unknown'].filter(Boolean).join(' · ');
}

export function todaySelection(storyId, topic, updatedAt, stamp) {
  if (!storyId || !topic.sources?.length) return undefined;
  const date = topic.date || (stamp?.title === topic.title ? stamp?.date : null);
  return { todayStep: {
    storyId, title: topic.title, date, updatedAt,
    sources: topic.sources.map(reportFields),
  } };
}

export function differsFromStep(today, step) {
  if (!today) return false;
  if (!step || today.title !== step.title || today.date !== step.date) return true;
  const keys = (row) => (row.sources || []).map((s) => JSON.stringify(reportFields(s))).sort();
  const a = keys(today);
  const b = keys(step);
  return a.length !== b.length || a.some((key, i) => key !== b[i]);
}
