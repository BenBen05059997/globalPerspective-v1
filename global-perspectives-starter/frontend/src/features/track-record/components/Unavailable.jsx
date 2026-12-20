import Button from '@/shared/ui/Button.jsx';

export default function Unavailable({ children, onRetry, className }) {
  return (
    <div className={className}>
      <p>{children}</p>
      {onRetry && <Button compact onClick={onRetry}>Retry</Button>}
    </div>
  );
}
