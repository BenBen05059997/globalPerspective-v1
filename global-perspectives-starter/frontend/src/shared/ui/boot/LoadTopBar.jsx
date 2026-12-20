import { useEffect, useRef, useState } from 'react';
import './LoadTopBar.css';

export default function LoadTopBar() {
  const [busy, setBusy] = useState(false);
  const countRef = useRef(0);
  const hideRef = useRef(null);

  useEffect(() => {
    const onStart = () => { countRef.current += 1; clearTimeout(hideRef.current); setBusy(true); };
    const onEnd = () => {
      countRef.current = Math.max(0, countRef.current - 1);
      if (countRef.current > 0) return;
      clearTimeout(hideRef.current);
      hideRef.current = setTimeout(() => setBusy(false), 250);
    };
    window.addEventListener('gp-loading-start', onStart);
    window.addEventListener('gp-loading-end', onEnd);
    return () => {
      window.removeEventListener('gp-loading-start', onStart);
      window.removeEventListener('gp-loading-end', onEnd);
      clearTimeout(hideRef.current);
    };
  }, []);

  if (!busy) return null;
  return (
    <div className="gp-topbar" role="progressbar" aria-label="Loading data" aria-busy="true">
      <div className="gp-topbar__fill" />
    </div>
  );
}
