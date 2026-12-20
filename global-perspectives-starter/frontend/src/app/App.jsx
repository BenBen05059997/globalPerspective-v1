import { BrowserRouter, Routes, Route, useLocation } from 'react-router';
import '@/shared/ui/atoms.css';
import Layout from '@/app/layout/Layout';
import { Home } from '@/features/home';
import { ErrorBoundary } from '@/app/errors/ErrorHandling';
import { AuthProvider, useAuth } from '@/shared/contexts/AuthContext';
import { setAuthProvider } from '@/shared/api/restProxy';
import { useEffect, useLayoutEffect, useState, lazy, Suspense } from 'react';
import { Link } from 'react-router';
import MapRedirect from '@/app/MapRedirect';
import { PageViewBridge } from '@/app/pageViews';
import {
  BreakingDetailRedirect, SpiderDemoRedirect, DailyRedirect, WeeklyBriefRedirect, WeeklyRoute, AnalyzeRedirect,
} from '@/app/LegacyRedirects';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';
import { removeStaticBoot } from '@/shared/ui/boot/staticBoot.js';
import { WAITING_SENSORS } from '@/features/map';
import { ROUTE } from '@/shared/lib/links.js';
import { OPS_ROUTE } from '@/features/ops';

function lazyPage(load) {
  let loaded = null;
  const preload = () => load().then((m) => { loaded = m.default; return m; });
  const Lazy = lazy(preload);
  function Page(props) {
    const [C] = useState(() => loaded || Lazy);
    return <C {...props} />;
  }
  Page.preload = preload;
  return Page;
}

const PrivacyTerms = lazy(() => import('@/features/static/PrivacyTerms'));
const AboutContact = lazy(() => import('@/features/static/AboutContact'));
const Disclosures = lazy(() => import('@/features/static/Disclosures'));
const Contact = lazy(() => import('@/features/static/Contact'));
const SharedAnalysisPage = lazy(() => import('@/features/analysis-studio/SharedAnalysisPage'));
const WeeklyPage = lazyPage(() => import('@/features/threads/WeeklyPage'));
const ThreadPage = lazyPage(() => import('@/features/threads/ThreadPage'));
const CountryPage = lazyPage(() => import('@/features/countries/CountryPage'));
const CountryListPage = lazyPage(() => import('@/features/countries/CountryListPage'));
const SignIn = lazy(() => import('@/features/account/SignIn'));
const AuthCallback = lazy(() => import('@/features/account/AuthCallback'));
const Account = lazy(() => import('@/features/account/Account'));
const WhitepaperPage = lazy(() => import('@/features/static/WhitepaperPage'));
const SituationHome = lazyPage(() => import('@/features/map/SituationHome'));
const MembershipPage = lazy(() => import('@/features/account/MembershipPage'));
const TrackRecordPage = lazyPage(() => import('@/features/track-record/TrackRecordPage'));
const TrackRecordText = lazy(() => import('@/features/track-record/TrackRecordText'));
const BriefingsPage = lazyPage(() => import('@/features/briefings/BriefingsPage'));
const BoardPage = lazy(() => import('@/features/board/BoardPage'));
const OpsPage = lazy(() => import('@/features/ops/OpsPage'));

const NAV_PAGES = [SituationHome, WeeklyPage, ThreadPage, BriefingsPage, TrackRecordPage, CountryPage, CountryListPage];
function usePreloadNavPages() {
  useEffect(() => {
    const run = () => NAV_PAGES.forEach((Page) => Page.preload().catch(() => {}));
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(run, 1500);
    return () => clearTimeout(t);
  }, []);
}

function Boom() {
  throw new Error('BOOM: deliberate error-boundary test crash');
}

function NotFound() {
  useEffect(() => { document.title = 'Page not found | Global Perspectives'; }, []);
  return (
    <div style={{ textAlign: 'center', padding: '4rem 1rem', maxWidth: 480, margin: '0 auto' }}>
      <div style={{ fontSize: '3rem', marginBottom: 16 }}>—</div>
      <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: '0 0 12px' }}>Page not found</h2>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 24px' }}>
        That URL doesn't lead anywhere. Head back to the map or browse the stories we follow.
      </p>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
        <Link to={ROUTE.map} style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>← Map</Link>
        <Link to={ROUTE.stories} style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>Stories →</Link>
      </div>
    </div>
  );
}

function resolveBasename() {
  const rawBase = import.meta.env.BASE_URL ?? '/';

  if (rawBase && rawBase !== '/' && rawBase !== './') {
    return rawBase.replace(/\/+$/, '');
  }

  if (!import.meta.env.DEV && typeof window !== 'undefined') {
    if (window.location.hostname.endsWith('github.io')) {
      const segments = window.location.pathname.split('/').filter(Boolean);
      if (segments.length > 0) return `/${segments[0]}`;
    }
  }

  return undefined;
}

function AuthBridge() {
  const { getIdToken } = useAuth();
  useEffect(() => {
    setAuthProvider(getIdToken);
  }, [getIdToken]);
  return null;
}

function RouteFallback() {
  const { pathname } = useLocation();
  return pathname === '/'
    ? <BootLoader variant="full" sensors={WAITING_SENSORS} ready={false} />
    : <BootLoader variant="inline" />;
}

export default function App() {
  const basename = resolveBasename();
  useLayoutEffect(() => { removeStaticBoot(); }, []);
  usePreloadNavPages();

  return (
    <AuthProvider>
      <BrowserRouter basename={basename} useTransitions={false}>
        <AuthBridge />
        <PageViewBridge />
        <Layout>
          <ErrorBoundary>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<SituationHome />} />
            <Route path="/today" element={<Home />} />
            <Route path="/map" element={<MapRedirect />} />
            <Route path="/privacy" element={<PrivacyTerms />} />
            <Route path="/about" element={<AboutContact />} />
            <Route path="/disclosures" element={<Disclosures />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/daily" element={<DailyRedirect />} />
            <Route path="/daily/:dateKey" element={<DailyRedirect />} />
            <Route path="/analyze" element={<AnalyzeRedirect />} />
            <Route path="/analyze/s/:id" element={<SharedAnalysisPage />} />
            <Route path="/membership" element={<MembershipPage />} />
            <Route path="/track-record" element={<TrackRecordPage />} />
            <Route path="/track-record/text" element={<TrackRecordText />} />
            <Route path="/weekly-brief" element={<WeeklyBriefRedirect />} />
            <Route path="/briefings" element={<BriefingsPage />} />
            <Route path={ROUTE.board} element={<BoardPage />} />
            <Route path={`${ROUTE.board}/:boardId`} element={<BoardPage />} />
            <Route path={OPS_ROUTE} element={<OpsPage />} />
            <Route path="/breaking" element={<MapRedirect />} />
            <Route path="/breaking/:id" element={<BreakingDetailRedirect />} />
            <Route path="/weekly" element={<WeeklyRoute><WeeklyPage /></WeeklyRoute>} />
            <Route path="/weekly/thread/:threadId" element={<ThreadPage />} />
            <Route path="/weekly/countries" element={<CountryListPage />} />
            <Route path="/weekly/country/:countryName" element={<CountryPage />} />
            <Route path="/signin" element={<SignIn />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/account" element={<Account />} />
            <Route path="/whitepaper" element={<WhitepaperPage />} />
            <Route path="/spider-demo" element={<SpiderDemoRedirect />} />
            <Route path="/__boom" element={<Boom />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </ErrorBoundary>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  );
}
