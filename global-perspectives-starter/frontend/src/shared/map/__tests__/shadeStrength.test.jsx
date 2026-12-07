// Lead lighting (first-screen decision 6, SPEC 11.3) and the short phone map (SPEC 11.4).
// Both maps draw a country wash's `strength` as intensity of the same hue: 'strong' = the wash doubled
// plus a 2 px outline (on the radar also drawn above the pin halos, below the pin dots); 'faint' = an
// outline only. No strength draws exactly as before; `dim` and the focus outline keep working.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const deck = { props: null };
vi.mock('@deck.gl/react', () => ({ default: (props) => { deck.props = props; return null; } }));
vi.mock('@deck.gl/core', () => ({
  LayerExtension: class {}, FlyToInterpolator: class {}, _GlobeView: class {}, _GlobeController: class {},
}));
vi.mock('@deck.gl/layers', () => {
  const L = class { constructor(p) { this.props = p; } };
  return { GeoJsonLayer: L, ScatterplotLayer: L, ArcLayer: L, BitmapLayer: L, PathLayer: L, IconLayer: L };
});

import RadarMap from '@/shared/map/RadarMap.jsx';
import SituationMap3D from '@/shared/map/SituationMap3D.jsx';
import { shadeStrength } from '@/shared/map/legend.js';
import { SHORT_MAP_PX } from '@/shared/map/mapLabels.js';
import { CRISIS_HUE } from '@/shared/lib/crisisHue.js';

afterEach(() => { vi.restoreAllMocks(); });

const H = CRISIS_HUE.conflict;
const entry = (iso3, over = {}) => ({
  iso3, count: 1, stories: [], top: { threadId: `t-${iso3}`, title: iso3 }, crisisType: 'conflict', hue: H, ...over,
});
const SHADING = [
  entry('UKR'),                                     // ordinary wash, as today
  entry('DEU', { dim: true }),                      // ordinary wash, dimmed while the lead is lit
  entry('AUS', { strength: 'faint', lead: true }),
  entry('PAK', { strength: 'strong', lead: true }),
  entry('ZZZ', { strength: 'strong', lead: true }), // no polygon: skipped, nothing breaks
];
const recent = new Date().toISOString();
const SIT = {
  id: 'a', source: 'news', verb_label: 'Strikes hit the port', axis: 'conflict', tier: 'high', state: 'peak', escalating: false,
  centroid: { lat: 30, lon: 69 }, iso3_affected: ['PAK'], affected_names: [], opened_at: recent, last_change_at: recent,
};

describe('legend.shadeStrength', () => {
  it('strong: fill x2, outline alpha x1.8, 2 px; faint: no fill, today\'s alpha, 1.5 px; none: as today', () => {
    expect(shadeStrength('strong')).toEqual({ fill: 2, line: 1.8, width: 2 });
    expect(shadeStrength('faint')).toEqual({ fill: 0, line: 1, width: 1.5 });
    expect(shadeStrength(undefined)).toEqual({ fill: 1, line: 1, width: null });
  });
});

describe('RadarMap country wash strength', () => {
  const radar = (over = {}) => render(<MemoryRouter><RadarMap situations={[]} focusId={null} height={300} onSelect={() => {}} onScan={() => {}}
    shading={SHADING} linkArcs={[]} countryRisk={[]} storyFocusIso3={null} onSelectCountry={() => {}} {...over} /></MemoryRouter>);
  const shades = (container) => Object.fromEntries([...container.querySelectorAll('path.rd-shade')]
    .map((p) => [p.getAttribute('aria-label').split(',')[0], p]));
  const attrs = (p) => ['fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width'].map((a) => Number(p.getAttribute(a)) || p.getAttribute(a));

  it('draws ordinary and dimmed entries exactly as today; faint is an outline only; strong is filled with a 2 px outline', () => {
    const p = shades(radar().container);
    expect(Object.keys(p).sort()).toEqual(['AUS', 'DEU', 'PAK', 'UKR']);
    expect(attrs(p.UKR)).toEqual([H, 0.2, H, 0.5, 0.8]);
    expect(attrs(p.DEU)).toEqual([H, 0.1, H, 0.5, 0.8]);
    expect(p.AUS.getAttribute('fill-opacity')).toBe('0');
    expect(attrs(p.AUS).slice(2)).toEqual([H, 0.5, 1.5]);
    expect(attrs(p.PAK)).toEqual([H, 0.4, H, 0.9, 2]);
  });

  it('a faint (unfilled) country stays a click target', () => {
    const onSelectCountry = vi.fn();
    const p = shades(radar({ onSelectCountry }).container);
    expect(p.AUS.getAttribute('fill')).toBe(H);
    p.AUS.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onSelectCountry).toHaveBeenCalledWith('AUS');
  });

  it('draws the strong outline above the pin halos and below the pin dots', () => {
    const { container } = radar({ situations: [SIT] });
    const root = container.querySelector('g.rd-root');
    const kids = [...root.children];
    const halos = container.querySelector('g.rd-halos');
    const edge = container.querySelector('g.rd-lead-edge');
    const marker = container.querySelector('g.rd-marker');
    expect(halos.querySelector('.rd-soft')).toBeTruthy();
    expect(marker.querySelector('.rd-soft')).toBeNull();
    expect(marker.querySelector('.rd-core')).toBeTruthy();
    expect(kids.indexOf(halos)).toBeLessThan(kids.indexOf(edge));
    expect(kids.indexOf(edge)).toBeLessThan(kids.indexOf(marker.parentNode));
    const lines = [...edge.querySelectorAll('path')];
    expect(lines).toHaveLength(1); // PAK only: faint, ordinary and polygon-less entries get none
    expect(['fill', 'stroke', 'stroke-opacity', 'stroke-width'].map((a) => lines[0].getAttribute(a))).toEqual(['none', H, '0.9', '2']);
  });

  it('names the lead in the accessible label', () => {
    const p = shades(radar().container);
    expect(p.PAK.getAttribute('aria-label')).toBe('PAK, lead story, newest step here');
    expect(p.AUS.getAttribute('aria-label')).toBe('AUS, lead story');
    expect(p.UKR.getAttribute('aria-label')).toBe('UKR');
  });

  it('the focus outline still wins over strength (no hue edge over it), and dim still halves a strong fill', () => {
    const { container } = radar({ storyFocusIso3: 'PAK' });
    const p = shades(container);
    expect(p.PAK.getAttribute('stroke')).not.toBe(H);
    expect(p.PAK.getAttribute('stroke-opacity')).toBe('0.9');
    expect(p.PAK.getAttribute('stroke-width')).toBe('2');
    expect(p.PAK.getAttribute('fill-opacity')).toBe('0.4');
    expect(container.querySelectorAll('g.rd-lead-edge path')).toHaveLength(0);
    const d = shades(radar({ shading: [entry('PAK', { strength: 'strong', dim: true })] }).container);
    expect(d.PAK.getAttribute('fill-opacity')).toBe('0.2');
  });
});

describe('RadarMap on a short map, and the scan props', () => {
  const radar = (over = {}) => (
    <MemoryRouter><RadarMap situations={[SIT]} focusId={null} height={300} onSelect={() => {}} onScan={() => {}}
      shading={[]} linkArcs={[]} countryRisk={[]} onSelectCountry={() => {}} {...over} /></MemoryRouter>
  );
  const noFrames = () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  };

  it(`draws pin labels and the credit at ${SHORT_MAP_PX} px and taller, neither below`, () => {
    noFrames();
    const tall = render(radar({ height: SHORT_MAP_PX }));
    expect(tall.container.querySelectorAll('text.sm-label').length).toBeGreaterThan(0);
    expect(tall.container.textContent).toContain('Radar · real coastlines');
    tall.unmount();
    const short = render(radar({ height: SHORT_MAP_PX - 80 }));
    expect(short.container.querySelectorAll('text.sm-label')).toHaveLength(0);
    expect(short.container.textContent).not.toContain('Radar · real coastlines');
    expect(short.container.querySelector('g.rd-marker')).toBeTruthy(); // the pins stay
  });

  it('shows the on-map scan control by default and hides it with scanControl={false}', () => {
    noFrames();
    expect(render(radar()).container.querySelector('.rd-scan-ctl')).toBeTruthy();
    expect(render(radar({ scanControl: false })).container.querySelector('.rd-scan-ctl')).toBeNull();
  });

  it('runs one sweep when scanSignal changes, none for its value on mount', () => {
    noFrames();
    const { container, rerender } = render(radar({ situations: [], scanSignal: 3, scanControl: false }));
    expect(container.querySelector('.rd-beam')).toBeNull();
    act(() => { rerender(radar({ situations: [], scanSignal: 4, scanControl: false })); });
    expect(container.querySelector('.rd-beam')).toBeTruthy();
  });
});

describe('SituationMap3D country wash strength', () => {
  const layer = (focus = null, shading = SHADING) => {
    render(<SituationMap3D situations={[]} shading={shading} storyFocusIso3={focus} height={300} width={400} />);
    const l = deck.props.layers.find((x) => x?.props.id === 'story-shade');
    return { l, byIso: Object.fromEntries(l.props.data.map((f) => [f.properties.__iso3, f])) };
  };

  it('draws ordinary and dimmed entries exactly as today; faint is an outline only; strong is filled with a 2 px outline', () => {
    const { l, byIso } = layer();
    expect(Object.keys(byIso).sort()).toEqual(['AUS', 'DEU', 'PAK', 'UKR']);
    const look = (iso) => [l.props.getFillColor(byIso[iso])[3], l.props.getLineColor(byIso[iso])[3], l.props.getLineWidth(byIso[iso])];
    expect(look('UKR')).toEqual([46, 130, 1]);
    expect(look('DEU')).toEqual([26, 130, 1]);
    expect(look('AUS')).toEqual([0, 130, 1.5]);
    expect(look('PAK')).toEqual([92, 234, 2]);
    // the same hue: strength is intensity only
    expect(l.props.getFillColor(byIso.PAK).slice(0, 3)).toEqual(l.props.getFillColor(byIso.UKR).slice(0, 3));
    expect(l.props.getLineColor(byIso.AUS).slice(0, 3)).toEqual(l.props.getFillColor(byIso.UKR).slice(0, 3));
  });

  it('the focus outline still wins over strength', () => {
    const { l, byIso } = layer('PAK');
    expect(l.props.getLineWidth(byIso.PAK)).toBe(2.5);
    expect(l.props.getLineColor(byIso.PAK)[3]).toBe(230);
    expect(l.props.getFillColor(byIso.PAK)[3]).toBe(92);
  });
});

describe('SituationMap3D imagery credit', () => {
  const credit = 'Earth at night: NASA Black Marble';
  it(`sits on the map at ${SHORT_MAP_PX} px and taller`, () => {
    const { container } = render(<SituationMap3D situations={[]} height={SHORT_MAP_PX} width={400} />);
    expect(container.querySelector('.sm-globe-foot').textContent).toContain(credit);
    expect(container.querySelector('.sm-attrib-under')).toBeNull();
  });
  it('goes on one line under a short map, never over it', () => {
    const { container } = render(<SituationMap3D situations={[]} height={160} width={360} />);
    expect(container.querySelector('.sm-globe-foot').textContent).not.toContain(credit);
    const under = container.querySelector('.sm-attrib-under');
    expect(under.textContent).toBe(credit);
    expect(container.querySelector('.sm-wrap').contains(under)).toBe(false);
    expect(under.previousElementSibling).toBe(container.querySelector('.sm-wrap'));
  });
});
