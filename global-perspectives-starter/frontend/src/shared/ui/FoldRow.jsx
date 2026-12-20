import '@/shared/ui/blocks.css';

export default function FoldRow({ title, hint = null, className = '', hintBelow = false, defaultOpen = false, children }) {
  return (
    <details className={`gp-fold${hintBelow ? ' gp-fold--hint-below' : ''} ${className}`.trim()} open={defaultOpen || undefined}>
      <summary className="gp-fold__sum">
        <span className="gp-fold__title">{title}</span>
        {hint ? <span className="gp-fold__hint">{hint}</span> : null}
        <span className="gp-fold__mark" aria-hidden="true">▸</span>
      </summary>
      <div className="gp-fold__body">{children}</div>
    </details>
  );
}
