import { trajectoryOf } from '@/shared/lib/trajectory';
import DirectionArrow from '@/shared/ui/DirectionArrow';

export default function Trajectory({ value, className }) {
  const t = trajectoryOf(value);
  if (!t) return null;
  return <span className={className}><DirectionArrow dir={t.dir} /> {t.label}</span>;
}
