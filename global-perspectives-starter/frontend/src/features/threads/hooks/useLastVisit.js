import { useEffect, useState } from 'react';
import { resolveVisit, VISIT_KEY } from '@/features/threads/lib/storyGroups';

function read() {
  try {
    const raw = localStorage.getItem(VISIT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function write(v) {
  try { localStorage.setItem(VISIT_KEY, JSON.stringify(v)); } catch { /* storage unavailable */ }
}

export function useLastVisit() {
  const [state] = useState(() => resolveVisit(read(), Date.now()));
  useEffect(() => {
    write(state.next);
    const touch = () => write({ prev: state.next.prev, last: Date.now() });
    const onHide = () => { if (document.visibilityState === 'hidden') touch(); };
    window.addEventListener('pagehide', touch);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', touch);
      document.removeEventListener('visibilitychange', onHide);
      touch();
    };
  }, [state]);
  return state.baseline;
}
