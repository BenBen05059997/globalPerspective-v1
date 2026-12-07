import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import LastChange, { ReadSince, lastChangeText } from '@/shared/ui/LastChange.jsx';
import { READ_NOTE, SCORE_NOTE } from '@/shared/ui/JudgmentTip.jsx';
import FIX from './fixtures/firstScreenStories.json';

// The card's kicker: "Last change of our read · " then the move, kept on one line in its own span.
const kicker = (move) => (_, el) => el?.classList?.contains('gp-lc__k') && el.textContent === `Last change of our read · ${move}`;

// Every state of first screen SPEC §2c (card) and §3c (row), with real stamps from the builder's 6 Dec output.
const { hormuz, houthi, ukraine, eisenkot, straitConf, congo, usIran } = FIX.stories;
const withMove = (s, patch) => ({ ...s, move: { ...s.move, ...patch } });
const without = (s, key) => { const c = { ...s }; delete c[key]; return c; };
const card = (story, props = {}) => render(<MemoryRouter><LastChange story={story} {...props} /></MemoryRouter>);
const row = (story, opts) => lastChangeText(story, opts)?.row ?? null;

describe('LastChange, a recent move', () => {
  it('a note that names no single cause: kicker, the plain sentence, and a "Read the note" disclosure (Hormuz)', () => {
    const { container } = card(hormuz);
    expect(screen.getByText(kicker('84 → 80 on Dec 6'))).toBeInTheDocument();
    expect(document.querySelector('.gp-lc__k .gp-lc__span').textContent).toBe('84 → 80 on Dec 6'); // one unbreakable span
    expect(screen.getByText(/^Our note names no single cause\./)).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: 'Read the note' });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    const note = container.querySelector(`#${CSS.escape(btn.getAttribute('aria-controls'))}`);
    expect(note).not.toBeVisible();
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(note).toBeVisible();
    expect(note).toHaveTextContent(hormuz.move.note.why);
    expect(screen.getByRole('button', { name: `Model judgment: ${READ_NOTE}` })).toBeInTheDocument();
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(row(hormuz)).toBe('Our read: 84 → 80 on Dec 6 · no single cause named');
  });

  it('the scores "84 → 80" open what our read is (SCORE_NOTE), in the kicker\'s own words and width', () => {
    card(hormuz);
    const btn = screen.getByRole('button', { name: `84 → 80: ${SCORE_NOTE}` });
    expect(btn.textContent).toBe('84 → 80');
    expect(btn.closest('.gp-lc__span')).not.toBeNull();
    expect(btn).toHaveClass('gp-jtip--text', 'gp-hit');
    fireEvent.click(btn);
    expect(screen.getByRole('tooltip')).toHaveTextContent(SCORE_NOTE);
    expect(SCORE_NOTE).toBe('Our read is our model’s risk score for this story, from 0 to 100, written when it re-reads the story. 75 and up is High.');
  });

  it('no change note for this move: says so plainly, no button (Houthi–Saudi, Russia–Ukraine)', () => {
    card(houthi);
    expect(screen.getByText(kicker('88 → 82 on Dec 6'))).toBeInTheDocument();
    expect(screen.getByText('No change note was written for this move.')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['88 → 82']); // only the score's popover, no note toggle
    expect(row(houthi)).toBe('Our read: 88 → 82 on Dec 6 · no change note');
    expect(row(ukraine)).toBe('Our read: 88 → 84 on Dec 6 · no change note');
  });

  it('a cause: the note as written with its MODEL JUDGMENT tag, then the named event (Eisenkot)', () => {
    const { container } = card(eisenkot);
    expect(screen.getByText(kicker('62 → 68 on Dec 5'))).toBeInTheDocument();
    const why = container.querySelector('.gp-lc__line');
    expect(why).toHaveTextContent(eisenkot.move.note.why);
    expect(why).toHaveClass('gp-lc__line--clamp');
    expect(screen.getByRole('button', { name: `Model judgment: ${READ_NOTE}` })).toBeInTheDocument();
    expect(screen.getByText('Named cause, Dec 5:')).toBeInTheDocument();
    expect(container.querySelector('.gp-lc__event')).toHaveTextContent(
      "Named cause, Dec 5: Israel's December 6 Government Deadline Looms as Eisenkot Prepares to Tell President He Has a Government",
    );
    // The clamp cuts nothing in jsdom (no layout): no "Whole note" button.
    expect(screen.queryByRole('button', { name: 'Whole note' })).toBeNull();
    expect(row(eisenkot)).toBe('Our read: 62 → 68 on Dec 5');
  });

  it('a note whose cause explains an axis that moved against the score (otherWay): the plain sentence and "Read the note", no named cause', () => {
    // Live 30 Nov: DR Congo Ebola fell 92 → 88 while the political axis rose on a rising death toll; the builder stamps event null.
    const ow = withMove(eisenkot, { from: 82, to: 70, tierFrom: 'high', tierTo: 'elevated', note: { ...eisenkot.move.note, otherWay: true } });
    const { container } = card(ow);
    expect(screen.getByText(/^Fell from High to Elevated\. Our note does not explain this move\./)).toBeInTheDocument();
    expect(container.querySelector('.gp-lc__event')).toBeNull(); // even with an event left in the stamp
    expect(container.textContent).not.toMatch(/Named cause/);
    const btn = screen.getByRole('button', { name: 'Read the note' });
    const note = container.querySelector(`#${CSS.escape(btn.getAttribute('aria-controls'))}`);
    expect(note).not.toBeVisible();
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(note).toHaveTextContent(eisenkot.move.note.why);
    expect(row(ow)).toBe('Our read: High to Elevated, 82 → 70 on Dec 5 · move not explained');
    expect(row(withMove(eisenkot, { note: { ...eisenkot.move.note, otherWay: true, event: null } }))).toBe('Our read: 62 → 68 on Dec 5 · move not explained');
    // A stamp without the key (an older file) reads as false: the cause state.
    const old = withMove(eisenkot, { note: without(eisenkot.move.note, 'otherWay') });
    expect(lastChangeText(old).move.cause).toBe('why');
    expect(row(old)).toBe('Our read: 62 → 68 on Dec 5');
  });

  it('a cause with no event date reads "Named cause:"; no event: no line', () => {
    const { container, unmount } = card(withMove(eisenkot, { note: { ...eisenkot.move.note, event: { title: 'X', date: null } } }));
    expect(container.querySelector('.gp-lc__event')).toHaveTextContent('Named cause: X');
    unmount();
    const r = card(withMove(eisenkot, { note: { ...eisenkot.move.note, event: null } }));
    expect(r.container.querySelector('.gp-lc__event')).toBeNull();
  });

  describe('"Whole note" when the clamp cuts text', () => {
    const desc = {
      scrollHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight'),
      clientHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
    };
    afterEach(() => {
      for (const [k, d] of Object.entries(desc)) if (d) Object.defineProperty(HTMLElement.prototype, k, d); else delete HTMLElement.prototype[k];
    });
    it('shows the button, and opening it lifts the clamp', () => {
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return 120; } });
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 63; } });
      const { container } = card(eisenkot);
      const btn = screen.getByRole('button', { name: 'Whole note' });
      expect(btn).toHaveAttribute('aria-expanded', 'false');
      expect(btn).toHaveClass('gp-hit');
      const why = container.querySelector(`#${CSS.escape(btn.getAttribute('aria-controls'))}`);
      expect(why).toHaveClass('gp-lc__line--clamp');
      fireEvent.click(btn);
      expect(btn).toHaveAttribute('aria-expanded', 'true');
      expect(why).not.toHaveClass('gp-lc__line--clamp');
    });
  });

  it('a level change leads with the direction word, then the state sentence (card and row)', () => {
    const rose = withMove(hormuz, { from: 58, to: 66, tierFrom: 'elevated', tierTo: 'high' });
    card(rose);
    expect(screen.getByText(/^Rose from Elevated to High\. Our note names no single cause\./)).toBeInTheDocument();
    expect(row(rose)).toBe('Our read: Elevated to High, 58 → 66 on Dec 6 · no single cause named');
    const fell = withMove(houthi, { from: 82, to: 70, tierFrom: 'high', tierTo: 'elevated' });
    expect(lastChangeText(fell).move.level).toBe('Fell from High to Elevated.');
    expect(row(fell)).toBe('Our read: High to Elevated, 82 → 70 on Dec 6 · no change note');
    const cause = withMove(eisenkot, { from: 62, to: 76, tierFrom: 'elevated', tierTo: 'high' });
    expect(row(cause)).toBe('Our read: Elevated to High, 62 → 76 on Dec 5');
  });

  it('a move with no note key writes no cause line: never "no change note"', () => {
    const s = withMove(ukraine, {});
    delete s.move.note;
    const { container } = card(s);
    expect(screen.getByText(kicker('88 → 84 on Dec 6'))).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/change note/);
    expect(row(s)).toBe('Our read: 88 → 84 on Dec 6');
  });
});

describe('LastChange, no recent move: the newest step', () => {
  it('"New <date>: <headline>" when the title shown is the story\'s name (a move not recent: Strait of Hormuz confrontation)', () => {
    const { container } = card(straitConf);
    expect(container.textContent).toBe('New Dec 5: Iran Seizes US Sea Drone That Rescued Downed F-16 Pilot in Strait of Hormuz');
    expect(container.textContent).not.toMatch(/Last change/);
  });

  it('"New <date>" alone when the title already is that headline (Congo, move: null)', () => {
    const { container } = card(congo, { titleIsHeadline: true });
    expect(container.textContent).toBe('New Dec 6');
    expect(row(congo, { titleIsHeadline: true })).toBe('New Dec 6');
    expect(row(congo)).toBe('New Dec 6: Fighting Nears Uvira in DR Congo as Families Flee to Burundi Amid Fears of Another Rebel Takeover');
  });

  it('a missing move key falls to the "New …" rule and is never read as "no change note"', () => {
    const s = without(ukraine, 'move');
    const { container } = card(s);
    expect(container.textContent).toBe('New Dec 5: Five Killed and 40 Injured in Russian Strikes on Southeastern Ukraine');
    expect(row(s)).toBe('New Dec 5: Five Killed and 40 Injured in Russian Strikes on Southeastern Ukraine');
    const e = without(eisenkot, 'move');
    expect(row(e)).toBe("New Dec 6: Eisenkot's Yashar Party Gains Six Knesset Members From Bennett's B'Yachad, Level With Likud");
  });

  it('a move missing its scores or day is not drawn as a move', () => {
    expect(row(withMove(usIran, { on: null }))).toMatch(/^New Dec 5: Iran's Foreign Minister Says/);
    expect(row(withMove(usIran, { from: undefined }))).toMatch(/^New Dec 5: /);
  });

  it('nothing to say: the card renders nothing, the row text is null', () => {
    const bare = { title: 'x', tier: null };
    const { container } = card(bare);
    expect(container).toBeEmptyDOMElement();
    expect(row(bare)).toBeNull();
    expect(lastChangeText(null)).toBeNull();
    const r = render(<LastChange story={bare} variant="row" />);
    expect(r.container).toBeEmptyDOMElement();
  });
});

describe('LastChange, the row variant (SPEC §3c)', () => {
  it('a read that is behind comes first: "Our read: <date> · N steps since" (Strait of Hormuz confrontation)', () => {
    expect(row(straitConf)).toBe('Our read: Nov 21 · 3 steps since');
    // Behind wins over a recent move too.
    expect(row({ ...houthi, read: { ...houthi.read, behind: true, stepsSince: 10 } })).toBe('Our read: Dec 6 · 10 steps since');
  });

  it('returns the same one-line text as lastChangeText, as a string StoryRow can take', () => {
    for (const s of [hormuz, houthi, ukraine, eisenkot, straitConf, congo, usIran]) {
      const { container, unmount } = render(<LastChange story={s} variant="row" />);
      expect(container.textContent).toBe(row(s));
      unmount();
    }
  });
});

describe('ReadSince (SPEC §2d)', () => {
  const read = (story) => render(<MemoryRouter><ReadSince story={story} storyId={story.id} /></MemoryRouter>);

  it('the read\'s date alone when the read covers every step (Hormuz)', () => {
    const { container } = read(hormuz);
    expect(container.textContent).toBe('Our read: Dec 6');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('"· 1 step since →" links to the story\'s Timeline tab (Russia–Ukraine)', () => {
    const { container } = read(ukraine);
    expect(container.textContent).toBe('Our read: Dec 6 · 1 step since →');
    const link = screen.getByRole('link', { name: '1 step since →' });
    expect(link).toHaveAttribute('href', `/weekly/thread/${ukraine.id}?tab=timeline`);
    expect(link).toHaveClass('gp-hit');
  });

  it('from 3 steps since, the newest headline on its own line (Strait of Hormuz confrontation)', () => {
    const { container } = read(straitConf);
    expect(screen.getByRole('link', { name: '3 steps since →' })).toBeInTheDocument();
    expect(container.querySelector('.gp-lc__newest')).toHaveTextContent(
      'Newest: Iran Seizes US Sea Drone That Rescued Downed F-16 Pilot in Strait of Hormuz',
    );
    const two = read({ ...ukraine, read: { ...ukraine.read, stepsSince: 2 } });
    expect(two.container.textContent).toBe('Our read: Dec 6 · 2 steps since →');
  });

  it('no read: nothing', () => {
    for (const s of [FIX.stories.russiaSpring, without(hormuz, 'read'), { ...hormuz, read: { stepsSince: 2 } }]) {
      const { container, unmount } = read(s);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});
