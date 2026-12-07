import '@/shared/ui/blocks.css';

// FoldRow — a closed row that opens in place (SPEC §2: "Map summary", "Data checks"). Native <details>, so it works with keyboard
// and screen readers and needs no state. The title names it; the hint says what is inside. Nothing inside is removed, only folded.
// `hintBelow`: the hint on its own line under the title (a long mono title would squeeze it). `defaultOpen`: drawn open.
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
