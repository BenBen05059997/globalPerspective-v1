import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './BootLoader.css';
import './BootLoaderInline.css';
import { removeStaticBoot, bootWaitedMs } from './staticBoot.js';

export const SWEEP_MS = 2600;
const STATE_TEXT = { wait: 'CONNECTING', ok: '✓ READY', fail: 'NOT LOADED' };

function joinNames(names) {
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function failureLine(sensors) {
  const failed = sensors.filter((s) => s.state === 'fail').map((s) => s.label);
  const ok = sensors.filter((s) => s.state === 'ok').map((s) => s.label);
  if (!failed.length) return '';
  let line = `${joinNames(failed)} didn't load.`;
  if (ok.length) line += ` ${joinNames(ok)} ${ok.length > 1 ? 'are' : 'is'} ready.`;
  return line;
}

function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

function Globe() {
  return (
    <svg className="gp-boot__svg" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <circle className="gp-boot__disc" cx="100" cy="100" r="96" />
      <g className="gp-boot__lines">
        <ellipse cx="100" cy="100" rx="48" ry="96" />
        <ellipse cx="100" cy="100" rx="80" ry="96" />
        <line x1="4" y1="100" x2="196" y2="100" />
        <line x1="100" y1="4" x2="100" y2="196" />
        <line x1="12.7" y1="60" x2="187.3" y2="60" />
        <line x1="12.7" y1="140" x2="187.3" y2="140" />
        <circle className="gp-boot__ring" cx="100" cy="100" r="72" />
      </g>
    </svg>
  );
}

export default function BootLoader({
  sensors = null, variant = 'full', ready, onDone, onRetry, onContinue,
  slowAfterMs = 8000, label = 'Loading Global Perspectives', text = null, className = '',
}) {
  const list = Array.isArray(sensors) ? sensors : [];
  const pending = list.length === 0 || list.some((s) => s.state === 'wait');
  const failedAny = list.some((s) => s.state === 'fail');
  const isReady = ready ?? (list.length > 0 && list.every((s) => s.state === 'ok'));
  const showFailure = !isReady && !pending && failedAny;

  const [slow, setSlow] = useState(false);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const retryRef = useRef(null);
  const [phase] = useState(() => -Math.round(performance.now() % SWEEP_MS));

  const waitedRef = useRef(0);
  useLayoutEffect(() => { removeStaticBoot(); waitedRef.current = bootWaitedMs(); }, []);

  useEffect(() => {
    if (!pending || isReady) return undefined;
    setSlow(false);
    const t = setTimeout(() => setSlow(true), Math.max(0, slowAfterMs - waitedRef.current));
    return () => clearTimeout(t);
  }, [pending, isReady, slowAfterMs]);

  useEffect(() => {
    if (isReady && prefersReducedMotion() && !doneRef.current) { doneRef.current = true; onDoneRef.current?.(); }
  }, [isReady]);

  useEffect(() => { if (showFailure) retryRef.current?.focus(); }, [showFailure]);

  const finish = (e) => {
    if (e.target !== e.currentTarget || e.propertyName !== 'opacity' || !isReady || doneRef.current) return;
    doneRef.current = true;
    onDoneRef.current?.();
  };

  const cls = [
    'gp-boot', `gp-boot--${variant}`, 'gp-boot--dark', 'gp-console',
    isReady ? 'gp-boot--ready gp-boot--done' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={cls} role="status" aria-label={label} onTransitionEnd={finish}>
      <div className="gp-boot__inner">
        <div className="gp-boot__globe">
          <Globe />
          <div className="gp-boot__sweep" style={{ animationDelay: `${phase}ms` }} />
        </div>
        <div className="gp-boot__panel">
          <div className="gp-boot__title">GLOBAL PERSPECTIVES</div>
          {text ? <p className="gp-boot__text">{text}</p> : null}
          {list.length ? (
            <>
              <div className="gp-boot__label">SENSOR STATUS</div>
              <ul className="gp-boot__sensors">
                {list.map((s) => (
                  <li key={s.id} className="gp-boot__row">
                    <span className="gp-boot__name">{s.label}</span>
                    <span className="gp-boot__st" data-state={s.state}>{STATE_TEXT[s.state] || STATE_TEXT.wait}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {showFailure ? <p className="gp-boot__note gp-boot__note--fail">{failureLine(list)}</p> : null}
          {slow && pending && !isReady ? <p className="gp-boot__note">Still connecting: slow network</p> : null}
          {showFailure && (onRetry || onContinue) ? (
            <div className="gp-boot__actions">
              {onRetry ? <button type="button" className="gp-boot__btn" ref={retryRef} onClick={onRetry}>RETRY</button> : null}
              {onContinue ? <button type="button" className="gp-boot__btn gp-boot__btn--quiet" onClick={onContinue}>OPEN ANYWAY</button> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
