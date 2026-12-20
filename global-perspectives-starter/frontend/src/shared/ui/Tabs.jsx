import '@/shared/ui/primitives.css';

export function tabIds(idBase, key) {
  return { tab: `${idBase}-tab-${key}`, panel: `${idBase}-panel-${key}` };
}

export function tabPanelProps(idBase, key) {
  const ids = tabIds(idBase, key);
  return { id: ids.panel, role: 'tabpanel', 'aria-labelledby': ids.tab, tabIndex: 0 };
}

const NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);

export default function Tabs({ tabs, active, onChange, label, idBase, variant = 'line', className = '' }) {
  const radio = variant === 'segmented';
  const onKeyDown = (e) => {
    if (!NAV_KEYS.has(e.key)) return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.key === active);
    const n = tabs.length;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowLeft' ? (i - 1 + n) % n : (i + 1) % n;
    onChange(tabs[next].key);
    requestAnimationFrame(() => document.getElementById(tabIds(idBase, tabs[next].key).tab)?.focus());
  };
  return (
    <div
      className={`gp-tabs gp-tabs--${variant} ${className}`.trim()}
      role={radio ? 'radiogroup' : 'tablist'}
      aria-label={label}
      style={variant === 'phone' ? { '--tabs-n': tabs.length } : undefined}
      onKeyDown={onKeyDown}
    >
      {tabs.map((t) => {
        const ids = tabIds(idBase, t.key);
        const on = active === t.key;
        const state = radio
          ? { role: 'radio', 'aria-checked': on }
          : { role: 'tab', 'aria-selected': on, 'aria-controls': ids.panel };
        return (
          <button
            key={t.key}
            type="button"
            id={ids.tab}
            {...state}
            tabIndex={on ? 0 : -1}
            className="gp-tabs__tab"
            onClick={() => onChange(t.key)}
          >
            {t.label}
            {t.count != null ? <span className="gp-tabs__count">{t.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
