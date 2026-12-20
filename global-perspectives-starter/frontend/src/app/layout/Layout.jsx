import { useCallback, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '@/shared/contexts/AuthContext';
import { LoadTopBar } from '@/shared/ui/boot';
import { usePausedSince, useGdacsStatus, HudStatusLine } from '@/features/map';
import { useIsPhone } from '@/shared/hooks/useIsPhone.js';
import { ROUTE } from '@/shared/lib/links.js';
import { boardAvailable } from '@/features/board';
import { useOpsAccess, OPS_ROUTE } from '@/features/ops';
import { APP_VERSION } from '@/shared/lib/appVersion.js';
import '@/app/layout/Layout.css';
import HelpPanel from '@/app/layout/HelpPanel.jsx';

function IconMap() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M2 5.5l5-2 6 2 5-2v11l-5 2-6-2-5 2z" />
      <path d="M7 3.5v11M13 5.5v11" />
    </svg>
  );
}
function IconToday() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <rect x="3" y="4" width="14" height="13" rx="1.5" />
      <path d="M3 8h14M7 2.5v3M13 2.5v3" strokeLinecap="round" />
    </svg>
  );
}
function IconStories() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M3 5.5h14M3 10h14M3 14.5h9" />
    </svg>
  );
}
function IconBriefs() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M5.5 2.5h6l3 3v11.5h-9z" />
      <path d="M11.5 2.5v3h3" />
      <path d="M7.5 10.5h5M7.5 13h5" strokeLinecap="round" />
    </svg>
  );
}
function IconRecord() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="7" />
      <path d="M6.6 10.2l2.3 2.3 4.6-5" />
    </svg>
  );
}

const _date = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : '';
const BUILD_LABEL = `v${APP_VERSION}${_date ? ` · ${_date}` : ''}`;

function Layout({ children }) {
  const location = useLocation();
  const { user, loading: authLoading } = useAuth();
  const opsAccess = useOpsAccess();
  const isPhone = useIsPhone();
  const member = !authLoading && !!user && !user.isAnonymous;
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef(null);
  const closeHelp = useCallback(() => { setHelpOpen(false); helpRef.current?.focus(); }, []);

  const { paused } = usePausedSince();
  const gdacs = useGdacsStatus(Boolean(paused));

  const signInHref = (() => {
    const path = location.pathname;
    if (/^\/(signin|auth|account)\b/.test(path)) return '/signin';
    const origin = path + location.search;
    return `/signin?returnTo=${encodeURIComponent(origin)}`;
  })();

  const navLinks = [
    { to: ROUTE.map, exact: true, label: 'Map', short: 'Map', icon: IconMap, title: 'Where events happen, from the latest stories and live disaster alerts.' },
    { to: ROUTE.today, label: 'Today', short: 'Today', icon: IconToday, title: 'Today’s stories from the latest news run, with their sources.' },
    { to: ROUTE.stories, label: 'Stories', short: 'Stories', icon: IconStories, title: 'Every story we follow, as board, table, map or web.' },
    { to: ROUTE.briefings, label: 'Briefings', short: 'Briefs', icon: IconBriefs, title: 'The daily and weekly briefings, with every past edition.' },
    { to: ROUTE.trackRecord, label: 'Track record', short: 'Record', icon: IconRecord, title: 'How our forecasts are logged, and how weekly samples are checked.' },
  ];

  const consoleShell = location.pathname === ROUTE.map && !isPhone;

  const helpTo = (() => {
    const n = new URLSearchParams(location.pathname === ROUTE.map ? location.search : '');
    n.set('about', '1');
    return { pathname: ROUTE.map, search: `?${n.toString()}` };
  })();

  const isActive = (to, exact) => {
    if (exact) return location.pathname === to;
    return location.pathname === to || location.pathname.startsWith(to + '/');
  };

  return (
    <div className={`gp-app${isPhone ? ' gp-app-tabbar' : ''}${consoleShell ? ' gp-app-console' : ''}`}>
      <LoadTopBar />

      <nav className="gp-nav gp-console">
        <div className="gp-brand">
          <Link to={ROUTE.map} className="gp-brand-link">
            <span className="gp-logo">G</span>
            <span className="gp-name">
              Global Perspectives<sup className="gp-tm">™</sup>
            </span>
          </Link>
        </div>

        <div className="gp-nav-links">
          {navLinks.map(({ to, label, exact, title }) => (
            <Link
              key={to}
              to={to}
              title={title}
              className={`gp-nav-link${isActive(to, exact) ? ' active' : ''}`}
            >
              {label}
            </Link>
          ))}
        </div>

        {consoleShell ? <div id="gp-console-status" className="gp-nav-status" /> : null}

        <div className="gp-nav-right">
          <Link
            ref={helpRef}
            to={helpTo}
            onClick={(e) => { e.preventDefault(); setHelpOpen(true); }}
            className="gp-help"
            aria-label="How this site works"
            aria-haspopup="dialog"
            aria-expanded={helpOpen}
            title="How this site works"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="8" cy="8" r="6.5" />
              <path d="M6.2 6.1a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4" strokeLinecap="round" />
              <circle cx="8" cy="11.6" r="0.6" fill="currentColor" stroke="none" />
            </svg>
          </Link>

          {boardAvailable() && (!isPhone || member) ? (
            <Link
              to={ROUTE.board}
              className={`gp-nav-link${isActive(ROUTE.board) ? ' active' : ''}`}
              title={member ? 'Your board: pins, strings and the tests between them.' : 'Region boards anyone can read. Sign in to build your own.'}
            >
              Board
            </Link>
          ) : null}
          {opsAccess ? (
            <Link to={OPS_ROUTE} className={`gp-nav-link${isActive(OPS_ROUTE) ? ' active' : ''}`} title="Health and cost of the pipeline.">Ops</Link>
          ) : null}

          {!authLoading && (
            user && !user.isAnonymous ? (
              <Link to="/account" className="gp-btn gp-btn-account" aria-label={`Account: ${user.email?.split('@')[0] || 'Account'}`}>
                <span className="gp-btn-account-name">{user.email?.split('@')[0] || 'Account'}</span>
                <span className="gp-btn-account-initial" aria-hidden="true">{(user.email?.[0] || 'A').toUpperCase()}</span>
              </Link>
            ) : (
              <Link to={signInHref} className="gp-btn gp-btn-primary">Sign in</Link>
            )
          )}
        </div>
      </nav>

      {location.pathname !== ROUTE.map && paused && (
        <div className="gp-strip gp-console">
          <HudStatusLine paused={paused} gdacs={gdacs} />
        </div>
      )}

      <main className={`gp-main${location.pathname === ROUTE.map && isPhone ? ' gp-main--phonemap' : ''}`}>
        <div className="container">
          {children}
        </div>
      </main>

      {consoleShell ? null : (
      <footer className="gp-footer">
        <span>Global Perspectives™ — AI news intelligence</span>
        <div className="gp-footer-links">
          <Link to="/about">About</Link>
          <Link to="/membership">Membership</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/disclosures">Disclosures</Link>
          <Link to="/contact">Contact</Link>
        </div>
        <span className="gp-footer-ver" title="Deployed build">{BUILD_LABEL}</span>
      </footer>
      )}

      {isPhone && (
        <nav className="gp-tabbar gp-console" aria-label="Primary, phone">
          {navLinks.map((item) => {
            const { to, exact, short, icon: TabIcon } = item;
            const active = isActive(to, exact);
            return (
              <Link
                key={to}
                to={to}
                className={`gp-tabbar-link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <TabIcon />
                <span className="gp-tabbar-label">{short}</span>
              </Link>
            );
          })}
        </nav>
      )}
      {helpOpen ? <HelpPanel onClose={closeHelp} aboutTo={helpTo} board={boardAvailable()} /> : null}
    </div>
  );
}

export default Layout;
