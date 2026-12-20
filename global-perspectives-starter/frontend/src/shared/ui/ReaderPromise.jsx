import { createElement } from 'react';
import '@/shared/ui/blocks.css';

export const PROMISE = 'We follow the world’s stories day by day: how each began, what moved it today, and what to watch next.';

export default function ReaderPromise({ as: Tag = 'p', className = '' }) {
  return createElement(Tag, { className: `gp-promise ${className}`.trim() }, PROMISE);
}
