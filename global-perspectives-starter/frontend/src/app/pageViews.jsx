import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router';
import { SITE_TITLE } from '@/shared/lib/siteTitle.js';

const TITLE_WAIT_MS = 1500;

let pending = null;

function send() {
  if (!pending) return;
  const { href, stop } = pending;
  pending = null;
  stop();
  window.gtag?.('event', 'page_view', { page_title: document.title, page_location: href });
}

function trackPageView(href) {
  if (pending?.href === href) return;
  send();
  const watcher = new MutationObserver(() => { if (document.title !== SITE_TITLE) send(); });
  watcher.observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
  const timer = setTimeout(send, TITLE_WAIT_MS);
  pending = { href, stop: () => { watcher.disconnect(); clearTimeout(timer); } };
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', send);

export function PageViewBridge() {
  const { pathname } = useLocation();
  useLayoutEffect(() => { trackPageView(window.location.href); }, [pathname]);
  return null;
}
