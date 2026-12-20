import EntryRole from '@/shared/ui/EntryRole.jsx';
import '@/shared/ui/blocks.css';

const LINE = {
  move: 'a new step in a story we already follow.',
  start: 'the first step of a new story.',
  measure: 'an official figure or a major study.',
};

export default function KindKey({ kinds = ['move', 'start'], className = '', oneLine = false }) {
  return (
    <p className={`gp-kindkey${oneLine ? ' gp-kindkey--line' : ''} ${className}`.trim()}>
      {kinds.map((k, i) => (
        <span key={k} className="gp-kindkey__item">
          <EntryRole role={k} />{oneLine ? LINE[k].replace(/\.$/, '') : LINE[k]}
          {oneLine && i < kinds.length - 1 ? <span className="gp-kindkey__sep" aria-hidden="true">·</span> : null}
        </span>
      ))}
    </p>
  );
}
