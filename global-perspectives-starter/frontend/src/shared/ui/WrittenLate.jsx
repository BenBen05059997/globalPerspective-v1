import { writtenLateText } from '@/shared/lib/writtenLate.js';
import '@/shared/ui/blocks.css';

export default function WrittenLate({ entry, className }) {
  const text = writtenLateText(entry);
  return text ? <p className={['gp-late', className].filter(Boolean).join(' ')}>{text}</p> : null;
}
