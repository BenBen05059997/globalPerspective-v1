import { useEffect } from 'react';
import { reportFetchError } from '@/shared/api/errorSink';
import Button from '@/shared/ui/Button.jsx';
import '@/features/home/AIComponents.css';

export default function AiUnavailable({ containerRef, what, onRetry, onClear, error }) {
  const slug = String(what).toLowerCase().replace(/[^a-z]+/g, '-');
  useEffect(() => {
    if (error) reportFetchError(`today-${slug}`, error instanceof Error ? error : new Error(String(error)));
  }, [error, what, slug]);
  return (
    <div ref={containerRef} className="ai-result-card ai-unavailable" role="status" data-testid={`ai-unavailable-${slug}`}>
      <div className="ai-unavailable-row">
        <span className="ai-unavailable-text">{what} unavailable right now</span>
        <span className="ai-result-actions">
          <Button compact onClick={onRetry}>Retry</Button>
          <Button compact onClick={onClear}>Close</Button>
        </span>
      </div>
    </div>
  );
}
