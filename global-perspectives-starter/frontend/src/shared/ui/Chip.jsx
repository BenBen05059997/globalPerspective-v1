import '@/shared/ui/primitives.css';

export default function Chip({ selected = false, onClick, count = null, dot = null, className = '', children, ...rest }) {
  return (
    <button
      type="button"
      className={`gp-chip${selected ? ' gp-chip--selected' : ''} ${className}`.trim()}
      aria-pressed={!!selected}
      onClick={onClick}
      style={dot ? { '--chip-dot': dot } : undefined}
      {...rest}
    >
      {dot ? <span className="gp-chip__dot" aria-hidden="true" /> : null}
      {children}
      {count != null ? <span className="gp-chip__count">{count}</span> : null}
    </button>
  );
}
