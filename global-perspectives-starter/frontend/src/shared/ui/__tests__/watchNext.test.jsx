import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { WatchNext } from '@/shared/ui/StoryCard.jsx';
import FIX from './fixtures/firstScreenStories.json';

const draw = (props) => render(<MemoryRouter><WatchNext {...props} /></MemoryRouter>);

describe('WatchNext', () => {
  it('a dated question {q, by} prints the question as written, then " · by Dec 31" (Hormuz watchDated)', () => {
    const { container } = draw({ questions: FIX.stories.hormuz.watchDated, all: true });
    const items = container.querySelectorAll('.gp-watch__list li');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toBe(
      'Will Oman or Qatar host direct US-Iran talks to ease the naval blockade before the end of December? · by Dec 31',
    );
    expect(items[0].querySelector('.gp-scard__date').textContent).toBe(' · by Dec 31');
    expect(screen.getByRole('link', { name: 'Track record →' })).toBeInTheDocument();
  });

  it('the first only without `all`, with its date; plain strings unchanged beside it', () => {
    const { container } = draw({ questions: FIX.stories.eisenkot.watchDated });
    expect(container.querySelector('.gp-watch__q').textContent).toMatch(/within the 14-day extension\? · by Dec 6$/);
    const mixed = draw({ questions: ['Plain question?', { q: 'Dated?', by: '2026-12-31' }], all: true });
    expect([...mixed.container.querySelectorAll('.gp-watch__list li')].map((li) => li.textContent)).toEqual(['Plain question?', 'Dated? · by Dec 31']);
  });

  it('drops empty items and a dated item with no question; a bad date leaves the question alone', () => {
    const { container } = draw({ questions: [{ q: ' ', by: '2026-12-31' }, { by: '2026-12-31' }, { q: 'Kept?', by: 'soon' }], all: true });
    expect([...container.querySelectorAll('.gp-watch__list li')].map((li) => li.textContent)).toEqual(['Kept?']);
    const none = draw({ questions: [] });
    expect(none.container).toBeEmptyDOMElement();
  });
});
