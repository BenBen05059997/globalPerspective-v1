import { createElement } from 'react';
import '@/shared/ui/primitives.css';

export default function Card({ level = 1, selected = false, pad = 'md', as = 'div', className = '', children, ...rest }) {
  const cls = [
    'gp-card', `gp-card--${level}`, pad !== 'md' ? `gp-card--pad-${pad}` : '', selected ? 'gp-card--selected' : '', className,
  ].filter(Boolean).join(' ');
  return createElement(as, { className: cls, ...rest }, children);
}
