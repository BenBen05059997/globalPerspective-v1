import '@/features/board/panels.css';

export function OursBadge() {
  return <span className="pn-ours">Ours</span>;
}

export function StrengthBadge({ strength }) {
  if (!strength) return null;
  return <span className="pn-strength" data-strength={strength}>{strength}</span>;
}
