import { useId, useRef } from 'react';
import Button from '@/shared/ui/Button.jsx';
import { reportByline, reportFields, reportTime } from '@/shared/lib/storyReports.js';

export default function StepReports({ entry, expanded, setExpanded, onOpen }) {
  const id = useId();
  const trigger = useRef(null);
  const count = entry.sources?.length || 0;
  if (!count) return <span className="sl-note">No reports available for this step</span>;

  const open = expanded === id;
  const label = `${count} ${count === 1 ? 'report' : 'reports'}`;
  const updated = reportTime(entry.updatedAt);
  function close() {
    setExpanded(null);
    trigger.current?.focus();
  }

  return (
    <div className="sl-reports" onKeyDown={(e) => {
      if (open && e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    }}>
      <Button compact ref={trigger} aria-expanded={open} aria-controls={id}
        label={`${open ? 'Hide' : 'View'} ${label} for ${entry.title} · ${entry.date || 'date unknown'}`}
        onClick={() => {
          if (!open) onOpen?.();
          setExpanded(open ? null : id);
        }}>
        {open ? 'Hide' : 'View'} {label}
      </Button>
      <div id={id} hidden={!open}>
        {open && <>
          <p>{entry.date ? `Step dated ${entry.date}` : 'Step date unknown'}{updated && ` · Today updated ${updated}`}</p>
          <ul>
            {entry.sources.map((raw, i) => {
              const report = reportFields(raw);
              const title = report.title || report.source;
              return (
                <li key={i}>
                  {report.url ? <a href={report.url} target="_blank" rel="noopener noreferrer">{title}</a> : `${title} (no link)`}
                  <span className="sl-note">{reportByline(report)}</span>
                </li>
              );
            })}
          </ul>
          <Button compact onClick={close}>Close reports</Button>
        </>}
      </div>
    </div>
  );
}
