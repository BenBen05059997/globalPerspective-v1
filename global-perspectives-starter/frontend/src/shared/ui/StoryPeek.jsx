import Tooltip from '@/shared/ui/Tooltip.jsx';

export default function StoryPeek({ id, data, style }) {
  if (!data) return null;
  const { category, hue, headline, primaryCountry, sourcesLabel, updatedLabel, hint } = data;
  return (
    <Tooltip
      id={id}
      style={style}
      kicker={category}
      dot={hue || 'var(--text-dim)'}
      title={headline}
      meta={[primaryCountry, sourcesLabel]}
      note={updatedLabel}
      hint={hint}
    />
  );
}
