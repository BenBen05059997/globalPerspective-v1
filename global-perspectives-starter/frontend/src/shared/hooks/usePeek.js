import { useCallback, useEffect, useRef, useState } from 'react';

const HOVER_DELAY_MS = 150;

function hasNoHoverCapability() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: none)').matches;
  } catch { return false; }
}

export function usePeek({ delayMs = HOVER_DELAY_MS, peekWidth = 280, peekHeight = 140 } = {}) {
  const [openId, setOpenId] = useState(null);
  const [style, setStyle] = useState(null);
  const timerRef = useRef(null);

  const clearTimer = () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  };

  const placeFor = useCallback((anchorEl) => {
    if (!anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') return null;
    const r = anchorEl.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const M = 8;
    const below = r.bottom + 6 + peekHeight <= vh;
    const above = r.top - 6 - peekHeight >= 0;
    const top = below ? r.bottom + 6 : (above ? r.top - 6 - peekHeight : Math.min(Math.max(r.top, M), vh - peekHeight - M));
    let left = r.left;
    if (left + peekWidth > vw - M) left = Math.max(M, vw - peekWidth - M);
    if (left < M) left = M;
    return { position: 'fixed', top, left, width: peekWidth };
  }, [peekHeight, peekWidth]);

  const openNow = useCallback((id, anchorEl) => {
    clearTimer();
    setOpenId(id);
    setStyle(placeFor(anchorEl));
  }, [placeFor]);

  const openOnHover = useCallback((id, anchorEl) => {
    if (hasNoHoverCapability()) return;
    clearTimer();
    timerRef.current = setTimeout(() => openNow(id, anchorEl), delayMs);
  }, [delayMs, openNow]);

  const openOnFocus = useCallback((id, anchorEl) => {
    if (hasNoHoverCapability()) return;
    openNow(id, anchorEl);
  }, [openNow]);

  const close = useCallback(() => {
    clearTimer();
    setOpenId(null);
    setStyle(null);
  }, []);

  useEffect(() => {
    if (!openId) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId, close]);

  useEffect(() => () => clearTimer(), []);

  return { openId, style, openOnHover, openOnFocus, openNow, close };
}

export default usePeek;
