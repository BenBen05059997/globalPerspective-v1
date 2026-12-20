import { fetchOps } from '@/shared/api/restProxy';
import { fetchRecordView } from '@/shared/api/recordViews';

const DEV_KEY = 'gp_dev_ops';
const DEV_MODES = { 1: 'operator', nc: 'notConnected', cferr: 'cfError', 403: 'forbidden' };

export function devOps() {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  try {
    const asked = new URLSearchParams(window.location.search).get('devOps');
    if (asked && Object.hasOwn(DEV_MODES, asked)) sessionStorage.setItem(DEV_KEY, asked);
    return DEV_MODES[sessionStorage.getItem(DEV_KEY)] || null;
  } catch { return null; }
}

export async function loadOps() {
  const mode = devOps();
  if (mode) return (await import('../dev/fixtures.js')).devOpsReply(mode);
  return fetchOps();
}

export async function loadHealth() {
  if (devOps()) return (await import('../dev/fixtures.js')).devHealth();
  return fetchRecordView('health.json');
}
