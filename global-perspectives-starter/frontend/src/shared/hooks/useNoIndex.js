import { useEffect } from 'react';

export function useNoIndex(active = true) {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return undefined;
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex,nofollow');
    meta.setAttribute('data-gp-noindex', '1');
    document.head.appendChild(meta);
    return () => { meta.remove(); };
  }, [active]);
}
