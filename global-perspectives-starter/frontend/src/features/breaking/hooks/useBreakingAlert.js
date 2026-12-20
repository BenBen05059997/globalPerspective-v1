import { useState, useEffect } from 'react';
import { fetchAlert } from '@/shared/api/restProxy';

export function useBreakingAlert(id) {
  const [alert, setAlert] = useState(null);
  const [loading, setLoading] = useState(true);

  const endpointMissing = typeof window !== 'undefined' && !window.USER_PREFS_ENDPOINT;

  useEffect(() => {
    let live = true;
    if (!id || endpointMissing) { setLoading(false); return; }
    setLoading(true);
    fetchAlert(id)
      .then((res) => { if (live) setAlert(res?.alert || null); })
      .catch(() => { if (live) setAlert(null); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, endpointMissing]);

  return { alert, loading, endpointMissing };
}
