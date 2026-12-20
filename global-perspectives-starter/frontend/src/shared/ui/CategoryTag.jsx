import { crisisDotVar } from '@/shared/lib/crisisHue';
import '@/shared/ui/blocks.css';

export default function CategoryTag({ category, className = '' }) {
  if (!category) return null;
  const dot = crisisDotVar(category);
  return (
    <span className={`gp-cat ${className}`.trim()} data-dot={dot ? 'on' : 'off'} style={{ '--cat-dot': dot }}>
      {category}
    </span>
  );
}
