export default function SourceRobustness({ outlets, sources, regions, size = 'sm' }) {
  const n = Number.isFinite(outlets) && outlets > 0
    ? outlets
    : (Number.isFinite(sources) && sources > 0 ? sources : null);
  if (n == null) return null;

  const single = n < 2;
  const cls = `srb srb-${size} ${single ? 'srb-warn' : 'srb-ok'}`;
  const countryTail = !single && Number.isFinite(regions) && regions >= 1 ? ` from ${regions} ${regions === 1 ? 'country' : 'countries'}` : '';

  if (single) {
    return (
      <span
        className={cls}
        title="Built on a single outlet — treat as unverified until a second source corroborates it."
      >
        Only one outlet so far
      </span>
    );
  }

  return (
    <span
      className={cls}
      title={`Reported by ${n} distinct outlets${countryTail}.`}
    >
      Reported by {n} outlets{countryTail}
    </span>
  );
}
