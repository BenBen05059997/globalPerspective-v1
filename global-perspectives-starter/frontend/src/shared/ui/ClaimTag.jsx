import '@/shared/ui/ClaimTag.css';

const WORD = { fact: 'FACT', inference: 'INFERENCE', judgment: 'MODEL JUDGMENT', yours: 'YOURS' };

export default function ClaimTag({ kind }) {
  if (!WORD[kind]) return null;
  return <span className={`claim-tag claim-tag--${kind}`}>{WORD[kind]}</span>;
}
