import { useEffect } from 'react';
import Button from '@/shared/ui/Button.jsx';
import { reportFetchError } from '@/shared/api/errorSink';

export default function BriefingError({ what, error, onRetry }) {
  useEffect(() => {
    if (error) reportFetchError(`briefings-${what}`, error instanceof Error ? error : new Error(String(error)));
  }, [what, error]);
  return (
    <div className="bm-error" role="alert">
      <p>The {what} brief could not be loaded: the request to the server failed.</p>
      {onRetry && <Button compact onClick={onRetry}>Try again</Button>}
    </div>
  );
}
