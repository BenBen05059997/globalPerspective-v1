import ClaimTag from '@/shared/ui/ClaimTag.jsx';
import { AXES } from '@/shared/lib/riskTiers.js';
import { pinCountParts } from '@/features/board/lib/graphText.js';
const leadText = (lead) => (AXES.includes(String(lead).toLowerCase()) ? `Most serious for: ${String(lead).toLowerCase()}` : lead);

export default function RecordPinDetails({ pin, story, today }) {
  const parts = pinCountParts(pin, story, today);
  const line = pin.recordAvailable ? pin.line : null;
  return <>{line ? <p className="board-line"><ClaimTag kind="judgment" /> {line}</p> : pin.lead ? <p className="board-line">{leadText(pin.lead)}</p> : null}
    {parts.length ? <p className="board-note">{parts.join(' · ')}</p> : null}</>;
}
