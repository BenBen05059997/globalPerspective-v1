import { useId } from 'react';
import { createPortal } from 'react-dom';
import ClaimTag from '@/shared/ui/ClaimTag.jsx';
import Tooltip from '@/shared/ui/Tooltip.jsx';
import { usePeek } from '@/shared/hooks/usePeek.js';
import '@/shared/ui/primitives.css';
import '@/shared/ui/blocks.css';

export const NAME_NOTE = 'This name is our model’s summary of the story. The headlines are the reporting.';
export const MEASURE_NOTE = 'The figure is official. That it belongs to this story is our model’s judgment.';
export const READ_NOTE = 'This note is our model’s judgment of why our read moved. The headlines are the reporting.';
export const SCORE_NOTE = 'Our read is our model’s risk score for this story, from 0 to 100, written when it re-reads the story. 75 and up is High.';

export default function JudgmentTip({ text, interactive = true, small = false, children = null, label = '' }) {
  const id = useId();
  const peek = usePeek();
  const cls = `gp-jtip${small ? ' gp-jtip--sm' : ''}${children ? ' gp-jtip--text gp-hit' : ''}`;
  if (!interactive) return <span className={cls} title={text} aria-label={`Model judgment: ${text}`}><ClaimTag kind="judgment" /></span>;
  const open = peek.openId === id;
  return (
    <>
      <button
        type="button"
        className={cls}
        aria-describedby={open ? `tip-${id}` : undefined}
        aria-expanded={open}
        aria-label={children ? `${label}: ${text}` : `Model judgment: ${text}`}
        onMouseEnter={(e) => peek.openOnHover(id, e.currentTarget)}
        onMouseLeave={peek.close}
        onFocus={(e) => peek.openOnFocus(id, e.currentTarget)}
        onBlur={peek.close}
        onClick={(e) => (open ? peek.close() : peek.openNow(id, e.currentTarget))}
      >
        {children || <ClaimTag kind="judgment" />}
      </button>
      {open && typeof document !== 'undefined'
        ? createPortal(<Tooltip id={`tip-${id}`} title={text} style={peek.style} />, document.body)
        : null}
    </>
  );
}
