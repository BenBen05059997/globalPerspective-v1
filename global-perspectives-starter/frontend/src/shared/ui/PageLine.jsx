import '@/shared/ui/blocks.css';

export default function PageLine({ children, className = '' }) {
  return <p className={`gp-pageline ${className}`.trim()}>{children}</p>;
}
