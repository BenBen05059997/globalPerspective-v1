import { useEffect, useState } from 'react';
import { useAuth } from '@/shared/contexts/AuthContext';
import { fetchOps } from '@/shared/api/restProxy';
import { devOps } from '@/features/ops/lib/opsApi.js';

const answered = new Map();

export function rememberOps(uid, ok) { if (uid) answered.set(uid, ok); }

export function useOpsAccess() {
  const { user, loading } = useAuth();
  const uid = !loading && user && !user.isAnonymous ? user.uid : null;
  const [, bump] = useState(0);

  useEffect(() => {
    if (!uid || answered.has(uid)) return undefined;
    let live = true;
    fetchOps().then(({ status }) => { answered.set(uid, status === 200); }, () => {}).finally(() => { if (live) bump((n) => n + 1); });
    return () => { live = false; };
  }, [uid]);

  if (devOps()) return devOps() === 'operator';
  return Boolean(uid && answered.get(uid));
}

export function resetOpsAccess() { answered.clear(); }
