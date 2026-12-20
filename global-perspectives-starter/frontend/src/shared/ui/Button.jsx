import { Link } from 'react-router';
import '@/shared/ui/primitives.css';

export default function Button({
  variant = 'quiet', selected, compact = false, to = null, href = null, label,
  type = 'button', className = '', children, ...rest
}) {
  const cls = [
    'gp-btn', `gp-btn--${variant}`, compact ? 'gp-btn--compact' : '', selected ? 'gp-btn--selected' : '', className,
  ].filter(Boolean).join(' ');
  const a11y = { 'aria-label': label };
  if (to) return <Link to={to} className={cls} {...a11y} {...rest}>{children}</Link>;
  if (href) return <a href={href} className={cls} {...a11y} {...rest}>{children}</a>;
  return (
    <button type={type} className={cls} aria-pressed={selected === undefined ? undefined : !!selected} {...a11y} {...rest}>
      {children}
    </button>
  );
}
