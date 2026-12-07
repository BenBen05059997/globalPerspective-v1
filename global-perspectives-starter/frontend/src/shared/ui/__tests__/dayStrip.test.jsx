import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import DayStrip from '@/shared/ui/DayStrip.jsx';
import FIX from './fixtures/firstScreenStories.json';

// Real stamps from the builder's 6 Dec output; the edition day is the day of `updatedAt` (BOARD decision 2f).
const UNTIL = FIX.updatedAt.slice(0, 10);
const { hormuz, houthi, rekoDiq, mangione, russiaSpring } = FIX.stories;
const strip = (s, extra = {}) => (
  <DayStrip born={s.born} dates={s.stepDates} until={UNTIL} stepCount={s.stepCount} firstRole={s.firstStep.role} hue="var(--hue-conflict)" {...extra} />
);
const bars = (c) => [...c.querySelectorAll('.gp-days__bar')];

describe('DayStrip', () => {
  it('runs from born to the edition day, one unit per day, a bar on each step day (Hormuz: 12 of 32)', () => {
    expect(UNTIL).toBe('2026-12-06');
    const { container } = render(strip(hormuz));
    const img = screen.getByRole('img', { name: 'Began Nov 5, newest step Dec 5: steps on 12 of 32 days.' });
    expect(img.getAttribute('viewBox')).toBe('0 0 32 1');
    expect(img.getAttribute('preserveAspectRatio')).toBe('none');
    const b = bars(container);
    expect(b).toHaveLength(12);
    // Up to 60 days each bar keeps a gap: 0.8 of a day, centred in its unit.
    expect(b.map((r) => Number(r.getAttribute('width')))).toEqual(Array(12).fill(0.8));
    expect(Number(b[0].getAttribute('x'))).toBeCloseTo(0.1); // Nov 5 = day 0
    expect(Number(b[11].getAttribute('x'))).toBeCloseTo(30.1); // Dec 5 = day 30; Dec 6 (day 31) is an empty day
    expect(b.every((r) => r.getAttribute('height') === '1')).toBe(true);
    // Every day has the baseline; the bars are hidden from assistive tech (the image's name carries the count).
    expect(container.querySelector('.gp-days__base').getAttribute('width')).toBe('32');
    expect(b.every((r) => r.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(container.querySelector('.gp-days').style.getPropertyValue('--days-hue')).toBe('var(--hue-conflict)');
  });

  it('labels the ends: "Began <born>" at the left, "Newest step <last date>" at the right', () => {
    const { container } = render(strip(hormuz));
    const ends = [...container.querySelectorAll('.gp-days__ends span')].map((s) => s.textContent);
    expect(ends).toEqual(['Began Nov 5', 'Newest step Dec 5']);
  });

  it('ends at the newest step when the edition day is missing or earlier', () => {
    const { rerender } = render(strip(hormuz, { until: undefined }));
    expect(screen.getByRole('img', { name: 'Began Nov 5, newest step Dec 5: steps on 12 of 31 days.' })).toBeInTheDocument();
    rerender(strip(hormuz, { until: '2026-11-30' }));
    expect(screen.getByRole('img', { name: 'Began Nov 5, newest step Dec 5: steps on 12 of 31 days.' })).toBeInTheDocument();
  });

  it('a long story (Houthi–Saudi, 90 days) draws runs of consecutive days as one bar, no gaps, no grouping', () => {
    const { container } = render(strip(houthi));
    const img = screen.getByRole('img', { name: 'Began Sep 8, newest step Dec 5: steps on 48 of 90 days.' });
    expect(img.getAttribute('viewBox')).toBe('0 0 90 1');
    const b = bars(container);
    const widths = b.map((r) => Number(r.getAttribute('width')));
    expect(widths.every(Number.isInteger)).toBe(true); // no gap past 60 days
    expect(widths.reduce((a, w) => a + w, 0)).toBe(48); // every step day drawn, each once
    expect(b.length).toBeLessThan(48); // consecutive days merged into runs
    // Runs never touch: a single empty day between two runs stays a notch.
    const xs = b.map((r) => [Number(r.getAttribute('x')), Number(r.getAttribute('width'))]);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i][0]).toBeGreaterThan(xs[i - 1][0] + xs[i - 1][1]);
  });

  it('says "In our record since" when the first step is not a start or a measure (the sinceWord rule)', () => {
    render(strip(houthi, { firstRole: 'step' }));
    expect(screen.getByRole('img', { name: 'In our record since Sep 8, newest step Dec 5: steps on 48 of 90 days.' })).toBeInTheDocument();
    expect(screen.getByText('In our record since Sep 8')).toBeInTheDocument();
  });

  it('keeps "Began" for a measured first step and when the role is not stamped', () => {
    const { rerender } = render(strip(hormuz, { firstRole: 'measure' }));
    expect(screen.getByText('Began Nov 5')).toBeInTheDocument();
    rerender(strip(hormuz, { firstRole: undefined }));
    expect(screen.getByText('Began Nov 5')).toBeInTheDocument();
  });

  it('one step day: no strip, one line with the step count', () => {
    const { container, rerender } = render(strip(russiaSpring));
    expect(container.textContent).toBe('Began Dec 6 · 1 step');
    expect(container.querySelector('svg')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    rerender(strip(mangione));
    expect(container.textContent).toBe('Began Dec 5 · 2 steps on 1 day');
    rerender(strip(rekoDiq));
    expect(container.textContent).toBe('Began Dec 5 · 4 steps on 1 day');
    rerender(strip(rekoDiq, { stepCount: undefined }));
    expect(container.textContent).toBe('Began Dec 5'); // no count stamped: none is written
  });

  it('renders nothing with no dates', () => {
    for (const dates of [[], undefined, null, ['not a day']]) {
      const { container, unmount } = render(<DayStrip born="2026-11-05" dates={dates} until={UNTIL} stepCount={3} firstRole="start" />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});
