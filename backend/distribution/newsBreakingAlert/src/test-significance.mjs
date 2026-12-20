import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { scoreStory, isBreaking, effectiveThreshold, SIGNIFICANCE_THRESHOLD, CONTINUATION_THRESHOLD_MULT, axisForCategory, regionRiskScore, _internals } = require('./significance.js');
const { risk } = _internals;
const { renderAlert } = require('./render.js');

let pass = 0;
let fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}`); }
}

console.log('significance.scoreStory');

const ordinary = scoreStory({ sourceCount: 2, topicCount: 1, riskScore: 10 });
ok('ordinary story stays below threshold', !isBreaking(ordinary));

ok('risk(88) caps at 0.5', risk(88) === 0.5);
ok('risk(100) caps at 0.5', risk(100) === 0.5);
ok('risk(40) is uncapped (0.4)', risk(40) === 0.4);

const highRiskRoutine = scoreStory({ sourceCount: 2, topicCount: 1, riskScore: 88 });
ok('high-risk routine story stays below threshold', !isBreaking(highRiskRoutine));

const multiSignal = scoreStory({ sourceCount: 9, topicCount: 4, riskScore: 30 });
ok('genuine multi-signal story still clears', isBreaking(multiSignal));

const crisis = scoreStory({ sourceCount: 8, topicCount: 4, riskScore: 85 });
ok('high-risk crisis with real signals clears threshold', isBreaking(crisis));

console.log('significance.regionRiskScore — category-aware (dominance fix)');
const warCountry = { riskScore: 90, dimensions: { conflict: 90, economic: 30, political: 60, humanitarian: 80 } };
ok('category → axis mapping', axisForCategory('economy') === 'economic' && axisForCategory('conflict') === 'conflict' && axisForCategory('diplomacy') === 'political');
ok('unknown category → null (blended fallback)', axisForCategory('sports') === null);
ok('economic story uses economic axis, not blended max', regionRiskScore(warCountry, 'economy') === 30);
ok('conflict story still uses conflict axis', regionRiskScore(warCountry, 'conflict') === 90);
ok('scalar-only record falls back to blended riskScore', regionRiskScore({ riskScore: 72 }, 'economy') === 72);
ok('axis selection lowers an economic story\'s risk input', regionRiskScore(warCountry, 'economy') < regionRiskScore(warCountry, 'conflict'));
ok('crisis reasons mention country risk', crisis.reasons.some((r) => r.includes('risk')));

const a = scoreStory({ sourceCount: 3, topicCount: 1, riskScore: 0 });
const b = scoreStory({ sourceCount: 8, topicCount: 1, riskScore: 0 });
ok('more sources → higher (or equal) score', b.score >= a.score);

const empty = scoreStory({});
ok('empty signals → 0-ish, not breaking', empty.score >= 0 && !isBreaking(empty));

console.log('\nnovelty / velocity / continuation');

const flat = scoreStory({ sourceCount: 6, topicCount: 4, riskScore: 20, velocity: 0 });
const accelerating = scoreStory({ sourceCount: 6, topicCount: 4, riskScore: 20, velocity: 5 });
ok('velocity raises score', accelerating.score > flat.score);
ok('high velocity shows in reasons', accelerating.reasons.some((r) => r.includes('accelerating')));

ok('continuation threshold is higher', effectiveThreshold(2.0, true) === 2.0 * CONTINUATION_THRESHOLD_MULT);
ok('new-event threshold is the base', effectiveThreshold(2.0, false) === 2.0);

const modest = scoreStory({ sourceCount: 8, topicCount: 4, riskScore: 40, velocity: 0 });
ok('modest story clears as new event', modest.score >= effectiveThreshold(SIGNIFICANCE_THRESHOLD, false));
ok('same story suppressed as a flat continuation', modest.score < effectiveThreshold(SIGNIFICANCE_THRESHOLD, true));
const escalating = scoreStory({ sourceCount: 9, topicCount: 6, riskScore: 70, velocity: 6 });
ok('escalating continuation still clears the raised bar', escalating.score >= effectiveThreshold(SIGNIFICANCE_THRESHOLD, true));

console.log(`\nthreshold = ${SIGNIFICANCE_THRESHOLD}`);
console.log('  ordinary:', ordinary.score, '| crisis:', crisis.score);

console.log('\nrender.renderAlert');

const full = renderAlert({
  title: 'Strait of Hormuz closure threatens oil supply',
  category: 'conflict',
  regions: ['Iran', 'United States'],
  threadUrl: 'https://globalperspective.net/weekly/thread/thread-hormuz-abc',
  summary: '- Iran announced a partial closure.\n- Brent jumped on the open.',
  prediction: 'Expect coordinated naval response within days.',
  traceCause: {
    proximate: { what: 'New sanctions took effect', when: 'this week' },
    contributing: [{ factor: 'Talks stalled', evidence: 'Vienna lapsed' }],
    structural: { factor: 'Chokepoint with no substitute', depth: 'decades' },
    alternativePerspective: 'Tehran calls it defensive.',
    signalVsNoise: { verdict: 'True Signal', confidence: 'High' },
  },
  sources: [{ title: 'Reuters', url: 'https://reuters.com/x' }],
  editorNote: 'This is the story to watch this week.',
});
ok('subject is prefixed Breaking:', full.subject.startsWith('Breaking:'));
ok('body includes editor note', full.text.includes('story to watch'));
ok('body includes WHAT HAPPENED', full.text.includes('WHAT HAPPENED'));
ok('body includes OUR READ', full.text.includes('OUR READ'));
ok('body includes source link', full.text.includes('reuters.com/x'));
ok('text includes HOW WE GOT HERE (trace)', full.text.includes('HOW WE GOT HERE'));
ok('text trace shows root cause', full.text.includes('Root cause:') && full.text.includes('no substitute'));
ok('text trace shows signal verdict', full.text.includes('Signal vs noise: True Signal'));
ok('html includes How we got here', full.html.includes('How we got here'));
ok('html trace shows underreported angle', full.html.includes('Underreported angle') && full.html.includes('defensive'));

const noTrace = renderAlert({ title: 'No trace', summary: '- a thing happened' });
ok('no trace section when traceCause missing', !noTrace.text.includes('HOW WE GOT HERE') && !noTrace.html.includes('How we got here'));
const emptyTrace = renderAlert({ title: 'Empty trace', traceCause: { contributing: [] } });
ok('unusable trace omitted', !emptyTrace.text.includes('HOW WE GOT HERE'));

const sparse = renderAlert({ title: 'Quiet development', sources: [] });
ok('sparse: no WHAT HAPPENED section', !sparse.text.includes('WHAT HAPPENED'));
ok('sparse: no SOURCES section', !sparse.text.includes('SOURCES'));
ok('sparse: no empty placeholder text', !/undefined|null|\[object/.test(sparse.text));

console.log('\nrender HTML');
ok('html is a full document', full.html.startsWith('<!doctype html>'));
ok('html carries brand masthead', full.html.includes('Global Perspectives'));
ok('html has a CTA to the thread', full.html.includes('Read the full analysis') && full.html.includes('thread-hormuz-abc'));
ok('html uses table layout (email-safe)', full.html.includes('role="presentation"'));
ok('html has no undefined/null leakage', !/>(\s*)(undefined|null)(\s*)</.test(full.html));
const evil = renderAlert({ title: 'Hack <script>alert(1)</script>', summary: 'a & b < c' });
ok('html escapes <script> in title', !evil.html.includes('<script>alert(1)</script>') && evil.html.includes('&lt;script&gt;'));
ok('html escapes ampersand in body', evil.html.includes('a &amp; b &lt; c'));
ok('sparse html omits Sources section', !sparse.html.includes('>Sources<') && !sparse.html.toLowerCase().includes('what happened'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
