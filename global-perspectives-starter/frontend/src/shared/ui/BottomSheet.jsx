import { useEffect, useRef } from 'react';
import Button from '@/shared/ui/Button.jsx';
import '@/shared/ui/BottomSheet.css';

const NEXT_UP = { peek: 'half', half: 'full', full: 'full' };
const NEXT_DOWN = { full: 'half', half: 'peek', peek: 'peek' };
const DRAG_THRESHOLD_PX = 36;

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
}

export default function BottomSheet({ stop, onStopChange, onClose, title, subtitle, children }) {
  const sheetRef = useRef(null);
  const closeBtnRef = useRef(null);
  const restoreFocusEl = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    restoreFocusEl.current = document.activeElement;
    closeBtnRef.current?.focus?.();
    return () => {
      const prior = restoreFocusEl.current;
      if (prior && typeof prior.focus === 'function' && document.body.contains(prior)) {
        prior.focus();
      } else {
        document.querySelector('[role="tab"][aria-selected="true"]')?.focus();
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isFull = stop === 'full';
  useEffect(() => {
    if (!isFull) return undefined;
    const node = sheetRef.current;
    if (!node) return undefined;
    const getFocusable = () => Array.from(
      node.querySelectorAll('a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])')
    );
    const onKeyDown = (e) => {
      if (e.key !== 'Tab') return;
      const focusable = getFocusable();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!node.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, [isFull]);

  const startDrag = (clientY) => { dragRef.current = { startY: clientY, stop }; };
  const endDrag = (clientY) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || clientY == null) return;
    const dy = clientY - d.startY;
    if (dy <= -DRAG_THRESHOLD_PX) onStopChange(NEXT_UP[d.stop]);
    else if (dy >= DRAG_THRESHOLD_PX) {
      if (d.stop === 'peek') onClose();
      else onStopChange(NEXT_DOWN[d.stop]);
    }
  };

  const onHandlePointerDown = (e) => { startDrag(e.clientY); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onHandlePointerUp = (e) => endDrag(e.clientY);
  const onHandleKeyDown = (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); onStopChange(NEXT_UP[stop]); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); onStopChange(NEXT_DOWN[stop]); }
  };

  const reduced = prefersReducedMotion();

  return (
    <>
      {isFull ? <div className="sheet-scrim" onClick={onClose} aria-hidden="true" /> : null}
      <div
      ref={sheetRef}
      className={`sheet sheet-${stop}${reduced ? ' sheet-instant' : ''}`}
      role={isFull ? 'dialog' : undefined}
      aria-modal={isFull ? 'true' : undefined}
      aria-label={isFull ? (title || 'Details') : undefined}
    >
      <div
        className="sheet-handle-row"
        role="slider"
        tabIndex={0}
        aria-label="Sheet position"
        aria-valuemin={0}
        aria-valuemax={2}
        aria-valuenow={stop === 'peek' ? 0 : stop === 'half' ? 1 : 2}
        aria-valuetext={stop}
        onPointerDown={onHandlePointerDown}
        onPointerUp={onHandlePointerUp}
        onKeyDown={onHandleKeyDown}
      >
        <span className="sheet-handle" aria-hidden="true" />
      </div>

      <div className="sheet-topbar">
        <div className="sheet-titlewrap">
          {subtitle ? <span className="sheet-subtitle">{subtitle}</span> : null}
          {title ? <span className="sheet-title">{title}</span> : null}
        </div>
        <div className="sheet-btns">
          {stop !== 'peek' ? (
            <Button compact onClick={() => onStopChange(NEXT_DOWN[stop])}>Collapse</Button>
          ) : null}
          {stop !== 'full' ? (
            <Button compact onClick={() => onStopChange(NEXT_UP[stop])}>Expand</Button>
          ) : null}
          <Button ref={closeBtnRef} compact className="sheet-close" onClick={onClose} label="Close">Close</Button>
        </div>
      </div>

      {stop !== 'peek' ? <div className="sheet-body">{children}</div> : null}
      </div>
    </>
  );
}
