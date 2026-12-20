import { Navigate, useParams, useSearchParams } from 'react-router';
import { useBreakingAlert } from '@/features/breaking';
import { ROUTE, briefingHref, storyHref } from '@/shared/lib/links.js';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';

export function DailyRedirect() {
  const { dateKey } = useParams();
  return <Navigate replace to={briefingHref({ mode: 'read', date: dateKey })} />;
}

export function WeeklyBriefRedirect() {
  return <Navigate replace to={briefingHref({ mode: 'weekly' })} />;
}

export function WeeklyRoute({ children }) {
  const [searchParams] = useSearchParams();
  if (searchParams.get('section') === 'countries') return <Navigate replace to={ROUTE.countries} />;
  return children;
}

export function SpiderDemoRedirect() {
  return <Navigate replace to="/weekly?view=web" />;
}

export function BreakingDetailRedirect() {
  const { id } = useParams();
  const { alert, loading } = useBreakingAlert(id);
  if (loading) return <BootLoader variant="inline" label="Opening the story" text="Opening the story" />;
  const to = alert && alert.hasArc && alert.threadId ? storyHref(alert.threadId) : ROUTE.map;
  return <Navigate replace to={to} />;
}

export function AnalyzeRedirect() {
  const [searchParams] = useSearchParams();
  const first = (searchParams.get('stories') || '').split(',')[0].trim();
  return <Navigate replace to={/^thread-/.test(first) ? storyHref(first) : ROUTE.countries} />;
}
