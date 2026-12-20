export const GOLDEN = [
  {
    name: 'clean_pass — both sources cited, no stray figures',
    text:
      '## Read\nThe escalation in [1] raises supply risk, while the talks in [2] cap the downside.\n\n' +
      '## So what\nWatch whether [2] holds; if it fails, [1] dominates the tape.',
    citations: [{ n: 1, title: 'A' }, { n: 2, title: 'B' }],
    context: 'STORIES\n[1] A\nSummary: tensions rose.\n[2] B\nSummary: talks resumed.',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'phantom_citation — cites [3] when only 2 stories provided',
    text: '## Read\nDrivers in [1] and [2] compound, and [3] confirms the trend across the board here.',
    citations: [{ n: 1, title: 'A' }, { n: 2, title: 'B' }],
    context: 'STORIES\n[1] A\n[2] B',
    expect: { codes: ['phantom_citation'], hasError: true },
  },
  {
    name: 'invented_figure — 30% appears nowhere in the material',
    text: '## Read\nEnergy exposure in [1] is the swing factor; prices could climb 30% on a supply shock.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: output fell about 12% after the strike.',
    expect: { codes: ['invented_figure'], hasError: false },
  },
  {
    name: 'threshold_criterion — ">50%" in an indicators-table row is a watch criterion, not a fact',
    text:
      '## Read\nEscalation risk is elevated per [1].\n\n' +
      '| Indicator to watch | Confirms | Kills |\n|---|---|---|\n' +
      '| Strait transits recover to >50% of pre-crisis levels | De-escalation | Tit-for-tat |',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: strikes resumed and traffic plunged.',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'scenario_heading_range — "(Downside tail, 25–35%)" in a scenario heading is estimative',
    text:
      '## Read\nEscalation risk is rising per [1].\n\n' +
      '### Scenario 2: Accidental war (Downside tail, 25–35%)\nA miscalculation spirals.\n\n' +
      '### Scenario 3: Face-saving truce (Optimistic, 5–15%)\nA brokered freeze holds.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: strikes resumed.',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'no_citations — long answer anchoring nothing',
    text:
      'The situation is broadly destabilising and the implications ripple across markets and ' +
      'alliances. Energy, shipping, and insurance all feel the strain, and the political class ' +
      'will respond with the usual mix of statements and quiet hedging over the coming weeks as ' +
      'the dust settles and the real costs become apparent to everyone involved in the region. ' +
      'Expect hedging in commodities, a firmer safe-haven bid, and a wider risk premium priced ' +
      'into the affected corridor until the political picture clarifies and confidence returns.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A',
    expect: { codes: ['no_citations'], hasError: true },
  },
  {
    name: 'limits_ok — honest refusal is not penalised for missing citations',
    text:
      '## Limits of this analysis\nThe provided material is too thin to support a confident read. ' +
      'It notes the event but gives no figures, timeline, or counter-party detail, so any scenario ' +
      'forecast would be speculation rather than analysis grounded in the supplied stories here today.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'unused_source — [2] provided but never referenced',
    text: '## Read\nThe core driver sits entirely in [1]; it sets the direction for the week ahead.',
    citations: [{ n: 1, title: 'A' }, { n: 2, title: 'B' }],
    context: 'STORIES\n[1] A\n[2] B',
    expect: { codes: ['unused_source'], hasError: false },
  },
  {
    name: 'rounded_pct_accepted — "about 12%" of a sourced 12.3% is not a fabrication',
    text: '## Read\nOutput in [1] is down about 12% — a meaningful but not catastrophic hit.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: output fell 12.3% after the strike.',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'scenario_probabilities_accepted — analyst probabilities are not "invented figures"',
    text:
      '## Scenarios\n- Standoff persists (~60% probability): patrols continue, no shots [1].\n' +
      '- Limited incident (25% likelihood): a collision forces a climbdown [1].\n' +
      '- Framework holds (15%): talks in [2] produce a de-escalation deal.',
    citations: [{ n: 1, title: 'A' }, { n: 2, title: 'B' }],
    context: 'STORIES\n[1] A\nSummary: navies traded warnings.\n[2] B\nSummary: talks reopened.',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'thin_input — coverage caveat surfaces when material was thin',
    text: '## Read\nThe core driver sits in [1]; little can be concluded from the limited material.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A',
    thinInput: true,
    expect: { codes: ['thin_input'], hasError: false },
  },
  {
    name: 'invented_date — a fabricated trigger date not in the material',
    text: '## Scenario\n- Escalation (~25%): a clash by June 15 breaks the talks [1].',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: talks continue with no timeline given.',
    expect: { codes: ['invented_date'], hasError: false },
  },
  {
    name: 'date_in_context_ok — a date present in the material is not flagged',
    text: '## Scenario\n- The June 30 deadline [1] is the key trigger to watch.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: the parties set a June 30 deadline for the framework.',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'relative_horizon_ok — "within weeks" is not a fabricated date',
    text: '## Scenario\n- A limited incident within weeks remains plausible; timing unclear [1].',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: tensions persist.',
    expect: { codes: [], hasError: false },
  },
  {
    name: 'schema_invalid — scenario lens requires gp-struct, none returned',
    text: '## Read\nEscalation risk is elevated per [1]; a ceasefire is roughly even odds.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: strikes resumed.',
    requiresStruct: true,
    structOk: false,
    expect: { codes: ['schema_invalid'], hasError: true },
  },
  {
    name: 'schema_ok — scenario lens with a valid gp-struct is not flagged',
    text: '## Read\nEscalation risk is elevated per [1]; a ceasefire is roughly even odds.',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A\nSummary: strikes resumed.',
    requiresStruct: true,
    structOk: true,
    expect: { codes: [], hasError: false },
  },
  {
    name: 'phantom_web_citation — cites [W2] when only 1 web source was returned',
    text: '## Read\nDrivers in [1] compound with new reporting [W1] and a follow-up wire [W2].',
    citations: [{ n: 1, title: 'A' }],
    context: 'STORIES\n[1] A',
    webSources: [{ n: 1, title: 'Wire', url: 'https://example.com/wire' }],
    expect: { codes: ['phantom_web_citation'], hasError: true },
  },
];

export const RICHNESS_CASES = [
  {
    name: 'rich — a stored thread analysis exists',
    material: { analysis: { text: 'x'.repeat(300), generatedAt: '2026-09-22' }, news: [] },
    expectRichness: 'RICH',
  },
  {
    name: 'rich — a forecast snapshot exists with no analysis',
    material: { forecast: { text: 'Most Likely (60%) — talks fail by Oct', generatedAt: '2026-09-04' }, news: [] },
    expectRichness: 'RICH',
  },
  {
    name: 'rich — a drift note exists with no analysis or forecast',
    material: { drift: { text: 'Risk level moderate → elevated', generatedAt: '2026-09-12' }, news: [] },
    expectRichness: 'RICH',
  },
  {
    name: 'thin — headlines/news only, no stored analysis',
    material: { news: [{ title: 'Unconfirmed reshuffle', outlet: 'wire.com', date: '2026-09-01', snippet: 'Unverified posts claim a removal.', url: 'https://wire.com/x' }] },
    expectRichness: 'THIN',
  },
  {
    name: 'thin — nothing at all',
    material: {},
    expectRichness: 'THIN',
  },
];

export const LIVE_FIXTURES = [
  {
    name: 'strait-tension + diplomacy (2 stories, both RICH)',
    stories: [
      {
        topic: { title: 'Naval standoff escalates in a contested strait', category: 'Conflict', regions: ['East Asia'] },
        analysis: {
          text:
            'Two navies traded warnings after a near-collision; one side announced expanded patrols. ' +
            'Shipping insurers flagged higher premiums on the route. No shots fired. ' +
            'Most likely a tense standoff persists; a limited incident is plausible but full conflict unlikely near-term. ' +
            'Long-running sovereignty dispute over the waterway; periodic flare-ups for years.',
          generatedAt: '2026-09-20',
        },
        news: [{ title: 'Naval standoff escalates', outlet: 'wire.com', date: '2026-09-19', snippet: 'Two navies traded warnings after a near-collision.', url: 'https://example.com/strait-1' }],
      },
      {
        topic: { title: 'Back-channel talks reopen between the two governments', category: 'Politics', regions: ['East Asia'] },
        analysis: {
          text:
            'Officials confirmed quiet talks aimed at a de-escalation framework; no agreement yet. ' +
            'Talks likely continue intermittently; a formal framework is possible within months. ' +
            'Both sides have used back channels before to cap escalation.',
          generatedAt: '2026-09-21',
        },
        news: [{ title: 'Back-channel talks reopen', outlet: 'wire.com', date: '2026-09-20', snippet: 'Officials confirmed quiet talks.', url: 'https://example.com/talks-1' }],
      },
    ],
    cases: [
      { mode: 'guided', lensId: 'scenario' },
      { mode: 'guided', lensId: 'economic' },
      { mode: 'freeform', freeform: 'What would a failure of the talks mean for shipping and energy?' },
    ],
  },
  {
    name: 'single thin story (refusal expected on a forecast)',
    stories: [
      {
        topic: { title: 'Unconfirmed reports of a leadership reshuffle', category: 'Politics', regions: ['Eurasia'] },
        news: [{ title: 'Unconfirmed reports of a leadership reshuffle', outlet: 'wire.com', date: '2026-09-01', snippet: 'Unverified social posts claim a senior official was removed; no official confirmation.', url: 'https://example.com/reshuffle' }],
      },
    ],
    cases: [
      { mode: 'guided', lensId: 'scenario' },
    ],
  },
];

export const STRUCT_CASES = [
  {
    name: 'places_by_kept — dated trigger + place both named in the prose',
    prose: 'A further escalation near Taiwan sits at 20–30% and is possible if talks fail by October 31.',
    struct: { scenarios: [{ name: 'Collapse', pLow: 20, pHigh: 30, by: '2026-10-31', places: ['Taiwan'] }] },
    expect: { by: '2026-10-31', places: ['Taiwan'] },
  },
  {
    name: 'by_dropped — a date whose digits never appear in the prose is dropped, not invented',
    prose: 'A further escalation sits at 20–30% if talks fail.',
    struct: { scenarios: [{ name: 'Collapse', pLow: 20, pHigh: 30, by: '2026-12-25' }] },
    expect: { by: undefined, places: undefined },
  },
  {
    name: 'places_dropped_downstream_is_a_separate_check — validateStruct keeps a place the prose names even if no source backs it (that gate is oursVsRun.js, not this one)',
    prose: 'A further escalation near Atlantis sits at 20–30%.',
    struct: { scenarios: [{ name: 'Collapse', pLow: 20, pHigh: 30, places: ['Atlantis'] }] },
    expect: { by: undefined, places: ['Atlantis'] },
  },
];
