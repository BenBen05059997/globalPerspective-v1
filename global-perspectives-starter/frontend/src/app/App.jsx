// global-perspectives-starter/frontend/src/app/App.jsx
import { BrowserRouter, Routes, Route, useLocation } from 'react-router';
import '@/shared/ui/atoms.css';
import Layout from '@/app/layout/Layout';
// Home (the old topics page, now at /today since the 2026-10-01 S6 swap) stays an eager import
// from when it was the most common first paint. `/` is now the
// lazy SituationHome console; revisit whether /today should be lazy too.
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

// Route-level code splitting: every other page is its own chunk,
// fetched on first navigation instead of bundled into the main chunk every visitor downloads.
// `lazyPage`: a split page that, once its code is here, renders directly instead of through React.lazy. URL changes render
// at once, outside a transition (see BrowserRouter below), and React.lazy suspends on first render even when the code is
// already loaded, so the old page gave way to the loading mark. A mounted page keeps the component it mounted with.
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

// The pages the nav, the tab bar and story links reach: their code loads once the first page is idle, so moving between them
// never shows the loading mark. A failed preload is ignored; the page's own load reports it.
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

// Deliberate render crash — the deterministic trigger the smoke-test ERROR
// BOUNDARY leg drives (and a quick manual /__boom check). Not linked anywhere in
// nav; harmless in prod unless explicitly navigated to.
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
    // Only use path-based basename on GitHub Pages subdirectory hosting.
    // On a custom domain all paths are React routes, not a subdirectory basename.
    if (window.location.hostname.endsWith('github.io')) {
      const segments = window.location.pathname.split('/').filter(Boolean);
      if (segments.length > 0) return `/${segments[0]}`;
    }
  }

  return undefined;
}

// Wires Firebase getIdToken into restProxy so gated requests use JWT automatically
function AuthBridge() {
  const { getIdToken } = useAuth();
  useEffect(() => {
    setAuthProvider(getIdToken);
  }, [getIdToken]);
  return null;
}

// Suspense fallback while a lazy page chunk loads: the shared boot loader, never bare loading text.
// The `/` console is dark and opens with the sensor list (all waiting: nothing has arrived yet, and
// SituationHome's own loader then takes over with the real states); every other page gets the
// compact dark mark + sweep, in flow where the page will appear.
function RouteFallback() {
  const { pathname } = useLocation();
  return pathname === '/'
    ? <BootLoader variant="full" sensors={WAITING_SENSORS} ready={false} />
    : <BootLoader variant="inline" />;
}

export default function App() {
  const basename = resolveBasename();
  // Hand off from the pre-JS boot screen in index.html on the very first React commit, before paint.
  useLayoutEffect(() => { removeStaticBoot(); }, []);
  usePreloadNavPages();

  return (
    <AuthProvider>
      {/* useTransitions={false}: a URL change renders at once. Inside a transition, the map's constant animation updates kept
          interrupting the heavy re-render, so a same-page change (a Map row's ?focus=, "?") showed nothing for seconds. */}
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
