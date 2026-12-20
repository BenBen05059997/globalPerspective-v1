import { boardAction, boardConfigured } from '@/shared/api/restProxy';

const DEV_MEMBER_KEY = 'gp_dev_board';

export function devMember() {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('devBoard') === '1') sessionStorage.setItem(DEV_MEMBER_KEY, '1');
    return sessionStorage.getItem(DEV_MEMBER_KEY) === '1';
  } catch { return false; }
}

export function boardAvailable() {
  return boardConfigured() || !!import.meta.env.DEV;
}

export async function callBoard(action, body = {}, opts = {}) {
  if (boardConfigured()) return boardAction(action, body, opts);
  if (import.meta.env.DEV) {
    const fake = await import('../dev/fakeBoardApi.js');
    return fake.fakeBoardAction(action, body);
  }
  throw new Error('The board is not available yet.');
}
