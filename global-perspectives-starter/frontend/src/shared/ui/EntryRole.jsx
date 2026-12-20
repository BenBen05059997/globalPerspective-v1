import JudgmentTip, { MEASURE_NOTE } from '@/shared/ui/JudgmentTip.jsx';
import '@/shared/ui/blocks.css';

export const KIND_WORD = { start: 'Starts a story', move: 'Moves a story', measure: 'Measured change' };

export default function EntryRole({ role, className = '', interactive = false }) {
  if (!KIND_WORD[role]) return null;
  return (
    <>
      <span className={`gp-kind ${className}`.trim()} data-kind={role}>{KIND_WORD[role]}</span>{' '}
      {role === 'measure' && <><JudgmentTip text={MEASURE_NOTE} interactive={interactive} small={!interactive} />{' '}</>}
    </>
  );
}
