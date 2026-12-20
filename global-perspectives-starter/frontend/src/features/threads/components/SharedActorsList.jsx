import { useState } from 'react';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import { shortDate } from '@/features/threads/lib/storyMode.js';
import Button from '@/shared/ui/Button.jsx';
import ClaimTag from '@/shared/ui/ClaimTag.jsx';

export default function SharedActorsList({ rows }) {
  const [showWeak, setShowWeak] = useState(false);
  if (!rows?.length) return null;
  const strong = rows.filter((r) => r.weight >= 2);
  const weak = rows.filter((r) => r.weight < 2);
  const shown = showWeak ? [...strong, ...weak] : strong;
  return (
    <div className="sa" data-testid="shared-actors">
      <p className="sa-caption">
        <ClaimTag kind="fact" /> named actors that both stories&apos; analyses list. Shared actors do not mean one
        story caused the other.
      </p>
      {shown.length > 0 ? (
        <ul className="sa-list">
          {shown.map((r) => (
            <li key={r.otherThreadId} className="sa-row" data-thread={r.otherThreadId}>
              <EntityLink className="sa-story" kind="story" id={r.otherThreadId} topic={r.otherTitle ? { title: r.otherTitle } : null} target="_blank" rel="noreferrer" hint="Open in a new tab">
                {r.otherTitle || r.otherThreadId}
              </EntityLink>
              <span className="sa-actors">{r.actors.join(' · ')}</span>
              <span className="sa-meta">
                {r.weight} shared {r.weight === 1 ? 'actor' : 'actors'}
                {r.webs.length ? ` · ${r.webs.map((w) => `${w.country || 'analysis'}${w.generatedAt ? `, ${shortDate(w.generatedAt)}` : ''}`).join(' · ')}` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {weak.length > 0 ? (
        <Button compact className="sa-more" aria-expanded={showWeak} onClick={() => setShowWeak((v) => !v)}>
          {showWeak ? 'Hide' : 'Show'} {weak.length} weaker {weak.length === 1 ? 'overlap' : 'overlaps'} (one shared actor)
        </Button>
      ) : null}
    </div>
  );
}
