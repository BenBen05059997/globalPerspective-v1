const API_BASE = 'https://ba4q3fnwq6.execute-api.ap-northeast-1.amazonaws.com/default/proxy';
const SITE_URL = 'https://globalperspective.net';

const CLIENT_ERRORS_URL = 'https://ooi55v2xlsgwyphl4bpyc7gwpu0lhhcq.lambda-url.ap-northeast-1.on.aws/';
const DATA_CENTRE_ASNS = new Set([8075]);

const S3_BUCKET = 'globalperspective-world-280362093938';
const S3_REGION = 'ap-northeast-1';
const DATA_ALLOWED = [/^world\/[\w./-]+\.json$/, /^situations\/state\/[\w.#:@+-]+\.json$/, /^record\/views\/[\w./-]+\.json$/];

const _enc = new TextEncoder();
const _hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function _sha256(str) { return _hex(await crypto.subtle.digest('SHA-256', _enc.encode(str))); }
async function _hmac(key, str) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, _enc.encode(str)));
}
async function s3Get(key, env) {
  const host = `${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com`;
  const canonicalUri = '/' + key.split('/').map(encodeURIComponent).join('/');
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await _sha256('');
  const headers = { host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const signedHeaders = Object.keys(headers).sort().join(';');
  const canonicalHeaders = Object.keys(headers).sort().map((h) => `${h}:${headers[h]}\n`).join('');
  const canonicalRequest = `GET\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/${S3_REGION}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${await _sha256(canonicalRequest)}`;
  let signingKey = _enc.encode('AWS4' + env.S3_SECRET_ACCESS_KEY);
  for (const part of [dateStamp, S3_REGION, 's3', 'aws4_request']) signingKey = await _hmac(signingKey, part);
  const signature = _hex((await _hmac(signingKey, stringToSign)).buffer);
  const authorization = `AWS4-HMAC-SHA256 Credential=${env.S3_ACCESS_KEY_ID}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return fetch(`https://${host}${canonicalUri}`, { headers: { ...headers, Authorization: authorization } });
}

async function isMemberAuthorized(_request, _env) { return false; }

const BOT_PATTERNS = [
  'twitterbot', 'facebookexternalhit', 'linkedinbot', 'slackbot',
  'discordbot', 'whatsapp', 'telegrambot', 'pinterest',
  'googlemessages', 'snap url preview service',
  'gptbot', 'chatgpt-user', 'oai-searchbot',
  'claude-web', 'claudebot', 'claude-user', 'claude-searchbot', 'anthropic',
  'perplexitybot', 'perplexity-user', 'google-extended', 'google-gemininotebook', 'ccbot',
  'bytespider', 'cohere-ai',
  'mistralai-user', 'mistralai-index', 'mistralai-training',
  'meta-externalagent', 'meta-externalfetcher', 'meta-webindexer',
  'duckassistbot', 'amazonbot', 'amzn-searchbot', 'amzn-user',
  'exasearchbot', 'exauser',
  'googlebot', 'google-inspectiontool', 'bingbot', 'duckduckbot', 'yandexbot', 'baiduspider', 'applebot',
];

const ISO3_NAMES = {"USA":"United States","GBR":"United Kingdom","FRA":"France","DEU":"Germany","ITA":"Italy","ESP":"Spain","PRT":"Portugal","NLD":"Netherlands","BEL":"Belgium","CHE":"Switzerland","AUT":"Austria","SWE":"Sweden","NOR":"Norway","DNK":"Denmark","FIN":"Finland","POL":"Poland","CZE":"Czechia","GRC":"Greece","IRL":"Ireland","ROU":"Romania","HUN":"Hungary","UKR":"Ukraine","SRB":"Serbia","HRV":"Croatia","BGR":"Bulgaria","SVK":"Slovakia","SVN":"Slovenia","ALB":"Albania","BIH":"Bosnia","XKX":"Kosovo","MKD":"North Macedonia","MDA":"Moldova","BLR":"Belarus","RUS":"Russia","ISR":"Israel","PSE":"Palestine","IRN":"Iran","IRQ":"Iraq","SAU":"Saudi Arabia","ARE":"UAE","TUR":"Turkey","SYR":"Syria","LBN":"Lebanon","JOR":"Jordan","YEM":"Yemen","OMN":"Oman","QAT":"Qatar","KWT":"Kuwait","BHR":"Bahrain","EGY":"Egypt","LBY":"Libya","TUN":"Tunisia","MAR":"Morocco","DZA":"Algeria","SDN":"Sudan","SSD":"South Sudan","SOM":"Somalia","ETH":"Ethiopia","ERI":"Eritrea","KEN":"Kenya","TZA":"Tanzania","UGA":"Uganda","RWA":"Rwanda","COD":"DR Congo","COG":"Congo","NGA":"Nigeria","NER":"Niger","MLI":"Mali","BFA":"Burkina Faso","TCD":"Chad","SEN":"Senegal","GHA":"Ghana","CIV":"Côte d'Ivoire","CMR":"Cameroon","CAF":"Central African Rep.","MOZ":"Mozambique","ZWE":"Zimbabwe","ZMB":"Zambia","AGO":"Angola","ZAF":"South Africa","MWI":"Malawi","MDG":"Madagascar","SLE":"Sierra Leone","LBR":"Liberia","GIN":"Guinea","CHN":"China","JPN":"Japan","KOR":"South Korea","PRK":"North Korea","TWN":"Taiwan","MNG":"Mongolia","IND":"India","PAK":"Pakistan","BGD":"Bangladesh","LKA":"Sri Lanka","NPL":"Nepal","AFG":"Afghanistan","MMR":"Myanmar","THA":"Thailand","VNM":"Vietnam","PHL":"Philippines","IDN":"Indonesia","MYS":"Malaysia","SGP":"Singapore","KHM":"Cambodia","LAO":"Laos","KAZ":"Kazakhstan","UZB":"Uzbekistan","KGZ":"Kyrgyzstan","TJK":"Tajikistan","TKM":"Turkmenistan","AZE":"Azerbaijan","ARM":"Armenia","GEO":"Georgia","BRA":"Brazil","MEX":"Mexico","ARG":"Argentina","COL":"Colombia","CHL":"Chile","PER":"Peru","VEN":"Venezuela","ECU":"Ecuador","BOL":"Bolivia","PRY":"Paraguay","URY":"Uruguay","CUB":"Cuba","HTI":"Haiti","DOM":"Dominican Rep.","GTM":"Guatemala","HND":"Honduras","SLV":"El Salvador","NIC":"Nicaragua","PAN":"Panama","CAN":"Canada","AUS":"Australia","NZL":"New Zealand","PNG":"Papua New Guinea","FJI":"Fiji","ABW":"Aruba","AIA":"Anguilla","ALA":"Åland Islands","AND":"Andorra","ASM":"American Samoa","ATF":"French Southern Territories","ATG":"Antigua and Barbuda","BDI":"Burundi","BEN":"Benin","BES":"Caribbean Netherlands","BHS":"Bahamas","BLM":"Saint Barthélemy","BLZ":"Belize","BMU":"Bermuda","BRB":"Barbados","BRN":"Brunei","BTN":"Bhutan","BVT":"Bouvet Island","BWA":"Botswana","CCK":"Cocos (Keeling) Islands","COK":"Cook Islands","COM":"Comoros","CPV":"Cape Verde","CRI":"Costa Rica","CUW":"Curaçao","CXR":"Christmas Island","CYM":"Cayman Islands","CYP":"Cyprus","DJI":"Djibouti","DMA":"Dominica","ESH":"Western Sahara","EST":"Estonia","FLK":"Falkland Islands","FRO":"Faroe Islands","FSM":"Micronesia","GAB":"Gabon","GGY":"Guernsey","GIB":"Gibraltar","GLP":"Guadeloupe","GMB":"Gambia","GNB":"Guinea-Bissau","GNQ":"Equatorial Guinea","GRD":"Grenada","GRL":"Greenland","GUF":"French Guiana","GUM":"Guam","GUY":"Guyana","HKG":"Hong Kong","HMD":"Heard and McDonald Islands","IMN":"Isle of Man","IOT":"British Indian Ocean Territory","ISL":"Iceland","JAM":"Jamaica","JEY":"Jersey","KIR":"Kiribati","KNA":"Saint Kitts and Nevis","LCA":"Saint Lucia","LIE":"Liechtenstein","LSO":"Lesotho","LTU":"Lithuania","LUX":"Luxembourg","LVA":"Latvia","MAC":"Macau","MAF":"Saint Martin","MCO":"Monaco","MDV":"Maldives","MHL":"Marshall Islands","MLT":"Malta","MNE":"Montenegro","MNP":"Northern Mariana Islands","MRT":"Mauritania","MSR":"Montserrat","MTQ":"Martinique","MUS":"Mauritius","MYT":"Mayotte","NAM":"Namibia","NCL":"New Caledonia","NFK":"Norfolk Island","NIU":"Niue","NRU":"Nauru","PCN":"Pitcairn Islands","PLW":"Palau","PRI":"Puerto Rico","PYF":"French Polynesia","REU":"Réunion","SGS":"South Georgia and the South Sandwich Islands","SHN":"Saint Helena","SJM":"Svalbard and Jan Mayen","SLB":"Solomon Islands","SMR":"San Marino","SPM":"Saint Pierre and Miquelon","STP":"São Tomé and Príncipe","SUR":"Suriname","SWZ":"Eswatini","SXM":"Sint Maarten","SYC":"Seychelles","TCA":"Turks and Caicos Islands","TGO":"Togo","TKL":"Tokelau","TLS":"Timor-Leste","TON":"Tonga","TTO":"Trinidad and Tobago","TUV":"Tuvalu","UMI":"U.S. Outlying Islands","VAT":"Vatican City","VCT":"Saint Vincent and the Grenadines","VGB":"British Virgin Islands","VIR":"U.S. Virgin Islands","VUT":"Vanuatu","WLF":"Wallis and Futuna","WSM":"Samoa"};
const ISO3_ALIASES = {"usa":"USA","us":"USA","u s":"USA","u s a":"USA","united states of america":"USA","america":"USA","alabama":"USA","florida":"USA","uk":"GBR","u k":"GBR","great britain":"GBR","britain":"GBR","england":"GBR","scotland":"GBR","wales":"GBR","northern ireland":"GBR","the netherlands":"NLD","holland":"NLD","czech republic":"CZE","bosnia and herzegovina":"BIH","bosnia and herz":"BIH","macedonia":"MKD","russian federation":"RUS","palestinian territories":"PSE","state of palestine":"PSE","palestinian territory":"PSE","gaza":"PSE","gaza strip":"PSE","west bank":"PSE","iran islamic republic of":"IRN","islamic republic of iran":"IRN","united arab emirates":"ARE","turkiye":"TUR","syrian arab republic":"SYR","s sudan":"SSD","puntland":"SOM","somaliland":"SOM","congo kinshasa":"COD","democratic republic of the congo":"COD","democratic republic of congo":"COD","drc":"COD","dem rep congo":"COD","congo brazzaville":"COG","republic of the congo":"COG","ivory coast":"CIV","central african republic":"CAF","republic of korea":"KOR","korea south":"KOR","korea":"KOR","dprk":"PRK","democratic people s republic of korea":"PRK","korea north":"PRK","taiwan province of china":"TWN","republic of china":"TWN","myanmar burma":"MMR","burma":"MMR","viet nam":"VNM","lao pdr":"LAO","dominican republic":"DOM","fr s antarctic lands":"ATF","st barthelemy":"BLM","cabo verde":"CPV","northern cyprus":"CYP","w sahara":"ESH","falkland is":"FLK","federated states of micronesia":"FSM","sark":"GGY","eq guinea":"GNQ","hong kong sar china":"HKG","st kitts and nevis":"KNA","st lucia":"LCA","macao sar china":"MAC","macao":"MAC","st martin":"MAF","south georgia and south sandwich islands":"SGS","st helena":"SHN","solomon is":"SLB","st pierre and miquelon":"SPM","swaziland":"SWZ","east timor":"TLS","holy see":"VAT","st vincent and grenadines":"VCT"};

const SITEMAP_FIXED_PATHS = [
  '/', '/today', '/privacy', '/about', '/disclosures', '/contact', '/track-record', '/track-record/text',
  '/briefings?mode=read', '/briefings?mode=weekly', '/weekly', '/weekly/countries', '/whitepaper',
  '/blog/', '/blog/ai-news-aggregation-guide/', '/blog/building-animated-loading-screens/',
  '/blog/country-risk-analysis-ai/', '/blog/geopolitical-intelligence-for-ai-agents/',
  '/blog/google-news-vs-ai-news/', '/blog/pair-intelligence/', '/blog/thread-and-country-intelligence/',
];

function normCountryKey(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const ISO3_BY_KEY = new Map(Object.entries(ISO3_ALIASES));
for (const [code, name] of Object.entries(ISO3_NAMES)) {
  const k = normCountryKey(name);
  if (k && !ISO3_BY_KEY.has(k)) ISO3_BY_KEY.set(k, code);
}

function isBotRequest(userAgent) {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  return BOT_PATTERNS.some(pattern => ua.includes(pattern));
}

const NO_PRERENDER = [/^\/analyze\/s(\/|$)/];

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function escapeXml(str) {
  return String(str || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[c]));
}

function cleanUrl(u) {
  return String(u || '').trim().replace(/&amp;/gi, '&');
}

function safeHttpUrl(u) {
  const cleaned = cleanUrl(u);
  return /^https?:\/\//i.test(cleaned) ? cleaned : '';
}

function hostOf(url) {
  try { return new URL(cleanUrl(url)).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function buildBotHtml({ title, description, url, heading, bodyHtml, ogType }) {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const u = escapeHtml(url);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${t}</title>
<meta name="description" content="${d}">
<link rel="canonical" href="${u}">
<link rel="alternate" type="application/rss+xml" title="Global Perspectives" href="${SITE_URL}/rss">
<meta property="og:type" content="${ogType || 'article'}">
<meta property="og:url" content="${u}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${SITE_URL}/logo_no_grey_bg.png">
<meta property="og:site_name" content="Global Perspectives">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${SITE_URL}/logo_no_grey_bg.png">
</head>
<body>
<header><h1>${escapeHtml(heading || title)}</h1></header>
<main>${bodyHtml || `<p>${d}</p>`}</main>
<footer><p><a href="${u}">Read the full briefing at Global Perspectives</a></p></footer>
</body>
</html>`;
}

function renderRootPage() {
  const bodyHtml = `
<p>Global Perspectives is an AI-powered global news intelligence platform that <strong>shows its work</strong>:
forecasts are logged with dated, falsifiable triggers when they are made, and a sample drawn each week is
checked in public and counts toward the score (the others are published but not scored); every revised conclusion is recorded in an open corrections ledger with the real event that
changed the read — never silently overwritten. No accuracy figure is shown before ${ACCURACY_UNLOCK_AT} sampled questions
are resolved. The running record is published at <a href="${SITE_URL}/track-record">${SITE_URL}/track-record</a>.</p>
<h2>Briefings</h2>
<ul>
<li><a href="${SITE_URL}/today">Today's Topics</a> — today's global stories by region, with on-demand AI summary, forecast, and root-cause for any story</li>
<li><a href="${SITE_URL}/briefings?mode=read">Daily Brief</a> — the end-of-day intelligence brief: one synthesised read of what mattered today</li>
<li><a href="${SITE_URL}/briefings?mode=weekly">Weekly Brief</a> — Sunday signals digest: the week's discrete signals with fact kept separate from judgment; also delivered by email</li>
</ul>
<h2>Intelligence</h2>
<ul>
<li><a href="${SITE_URL}/weekly">Story Threads</a> — ongoing story arcs ranked by risk, each with a living forecast board</li>
<li><a href="${SITE_URL}/weekly/countries">Countries</a> — every covered country ranked by risk tier, with a standing intelligence briefing; each read self-corrects as news arrives</li>
<li><a href="${SITE_URL}/">World Map (this home page)</a> — the live situation map: open situations, disaster alerts and the stories behind them on a globe, with a click-through story card</li>
</ul>
<h2>Accountability</h2>
<ul>
<li><a href="${SITE_URL}/track-record">Track Record</a> — forecasts checked in public in weekly samples, every revised conclusion logged, methodology published</li>
</ul>`;
  return buildBotHtml({
    title: 'Global Perspectives™ — AI news intelligence that shows its work',
    description: 'AI-powered global news intelligence: forecasts checked in public in weekly samples, revised conclusions logged in an open corrections ledger. Story arcs, country risk, narrative analysis.',
    url: `${SITE_URL}/`,
    heading: 'Global Perspectives — AI news intelligence that shows its work',
    bodyHtml,
    ogType: 'website',
  });
}

const MAX_VIEW_AGE_MS = 9 * 60 * 60 * 1000;
const MS_DAY = 86400000;
const ARCHIVE_DAYS = 30;
const COUNTRY_OLDER_AFTER_DAYS = 14;
const VIEW_ID = /^[A-Za-z0-9_-]{1,200}$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KIND_WORD = { start: 'Starts a story', move: 'Moves a story', measure: 'Measured change' };
const NAME_NOTE = 'This name is our model’s summary of the story.';
const MEASURE_NOTE = 'The figure is official. That it belongs to this story is our model’s judgment.';
const READ_NOTE = 'This note is our model’s judgment of why our read moved.';
const SCORE_NOTE = 'Our read is our model’s risk score for this story, from 0 to 100, written when it re-reads the story. 75 and up is High.';
const HEADLINE_NOTE = 'our headline, written by AI from the sources below';

const dateKeyOrNull = (v) => (typeof v === 'string' && DATE_KEY.test(v) ? v : null);
function addDaysKey(dateKey, days) {
  const d = new Date(dateKey + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function validIsoDay(v) {
  if (typeof v !== 'string') return '';
  const m = v.match(/^(\d{4}-\d{2}-\d{2})/);
  return m && Number.isFinite(Date.parse(v)) ? m[1] : '';
}
function shortDay(s) {
  const m = String(s || '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${MONTHS[+m[1] - 1]} ${+m[2]}` : '';
}
function dayMonth(iso) {
  const m = String(iso || '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${+m[2]} ${MONTHS[+m[1] - 1]}` : '';
}
function writtenLateText(entry) {
  const m = entry?.writtenLate;
  if (!m || typeof m !== 'object') return null;
  const t1 = Date.parse(m.writtenAt);
  const t2 = Date.parse(m.slot);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return null;
  const w = dayMonth(new Date(t1).toISOString());
  const sl = dayMonth(new Date(t2).toISOString());
  return w && sl ? `Written ${w} from articles saved on ${sl}` : null;
}
function tierFromScore(score) {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  if (score >= 75) return 'High';
  if (score >= 50) return 'Elevated';
  if (score >= 25) return 'Moderate';
  return 'Low';
}
function tierKeyFromIntel(intel) {
  const n = intel?.riskScore == null || intel.riskScore === '' ? NaN : Number(intel.riskScore);
  if (Number.isFinite(n)) {
    if (n >= 75) return 'high';
    if (n >= 50) return 'elevated';
    if (n >= 25) return 'moderate';
    return 'low';
  }
  const lvl = String(intel?.riskLevel || '').trim().toLowerCase();
  return ['high', 'elevated', 'moderate', 'low'].includes(lvl) ? lvl : null;
}
const normTitle = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function storyNameOf(name, headline) {
  const n = typeof name === 'string' ? name.trim() : '';
  return n && normTitle(n) !== normTitle(headline) ? n : null;
}
function firstStepLabel(role) {
  if (role === 'start') return 'Began:';
  if (role === 'measure') return 'First step:';
  return 'Earliest step in our record:';
}
function sinceWord(story) {
  return (story?.firstStep && story.firstStep.role !== 'start' && story.firstStep.role !== 'measure')
    ? 'in our record since'
    : 'since';
}
function sinceLine(story) {
  if (!story?.born) return null;
  const n = Number(story.stepCount) || 0;
  const d = Number(story.stepDays) || 0;
  const sw = sinceWord(story);
  const parts = [`${sw === 'since' ? 'A story we follow ' : 'A story '}${sw} ${shortDay(story.born)}`];
  if (n) parts.push(d ? `${n} ${n === 1 ? 'step' : 'steps'} on ${d} ${d === 1 ? 'day' : 'days'}` : `${n} ${n === 1 ? 'step' : 'steps'}`);
  return parts.join(' · ');
}
function primaryFirst(sources) {
  const list = Array.isArray(sources) ? sources : [];
  return [...list.filter((s) => s && s.tier !== 'secondary'), ...list.filter((s) => s && s.tier === 'secondary')];
}
function cleanChangeNote({ why, noSingleDriver = false, otherWay = false } = {}) {
  if (noSingleDriver === true) return 'Our note names no single cause.';
  if (otherWay === true) return 'Our note does not explain this move.';
  const raw = typeof why === 'string' ? why.trim() : '';
  if (!raw) return '';
  const sentences = raw.split(/(?<=[.!?])\s+/).filter(Boolean);
  return sentences
    .filter((s) => !/\b(?:event\s*\[?\d+\]?|listed\s+(?:driver|event)|cited\s+event|airtight\s+link|weak\s+fit)\b/i.test(s))
    .map((s) => s.replace(/,?\s*(?:which|that)\s+fits\s+the\s+['\u2018\u2019][^'\u2018\u2019]+['\u2018\u2019]\s+framing(?=[.,;]|$)/gi, '').trim())
    .filter(Boolean)
    .join(' ');
}
function parseBranchId(branchId) {
  const m = String(branchId || '').match(/^PRED#(.+)\/\d{4}-\d{2}-\d{2}\/(\d+)-(.+)$/);
  return m ? { topicId: m[1], scenario: Number(m[2]), id: `${m[2]}-${m[3]}` } : null;
}
function forecastOfThread(view) {
  const forks = Array.isArray(view?.forks) ? view.forks : [];
  if (!forks.length) return null;
  const topicIds = [];
  for (const f of forks) {
    const t = parseBranchId(f.branches?.[0]?.branchId)?.topicId;
    if (t && !topicIds.includes(t)) topicIds.push(t);
  }
  const asked = topicIds.slice(0, 25);
  if (Array.isArray(view.entries) && view.entries.length) {
    const known = new Set(view.entries.map((e) => e.topicId).filter(Boolean));
    if (asked.some((t) => !known.has(t))) return null;
  }
  const want = new Set(asked);
  const newest = new Map();
  for (const f of forks) {
    const topic = parseBranchId(f.branches?.[0]?.branchId)?.topicId;
    if (!topic || !want.has(topic)) continue;
    if (!newest.has(topic) || String(f.drawnAt) > String(newest.get(topic).drawnAt)) newest.set(topic, f);
  }
  let fork = null;
  for (const f of newest.values()) {
    if (!Array.isArray(f.branches) || !f.branches.some((b) => b.qid)) continue;
    if (!fork || String(f.drawnAt) > String(fork.drawnAt)) fork = f;
  }
  if (!fork) return null;
  const triggers = [];
  for (const b of fork.branches) {
    if (!b.due || !b.trigger) continue;
    const state = b.state || null;
    const verdict = state === 'yes' ? 'fired' : state === 'no' ? 'not_fired' : null;
    triggers.push({
      qid: b.question === true ? b.qid : null,
      text: b.trigger,
      deadline: b.due,
      p: typeof b.p === 'number' ? b.p : null,
      scoring: b.scoring ?? null,
      state,
      verdict,
    });
  }
  return triggers.length ? { drawnAt: fork.drawnAt, triggers } : null;
}
function triggerState(t, todayKey) {
  if (t.state === 'yes' || t.verdict === 'fired') return 'fired';
  if (t.state === 'no' || t.verdict === 'not_fired') return 'notfired';
  if (t.state === 'void' || t.verdict === 'unclear') return 'unclear';
  if (t.state === 'past_deadline_unchecked' || (t.deadline && t.deadline < todayKey)) return 'awaiting';
  return 'pending';
}
const OUTCOME_TAG = { fired: 'happened', notfired: 'not reported', unclear: 'could not be checked', awaiting: 'awaiting check', pending: 'open' };
const SCORING_LABEL = { sampled: 'drawn into weekly sample', awaiting_draw: 'awaiting weekly sample draw', not_sampled: 'published, not drawn into weekly sample' };

const threadLink = (threadId, text) => (typeof threadId === 'string' && /^thread-/.test(threadId)
  ? `<a href="${SITE_URL}/weekly/thread/${encodeURIComponent(threadId)}">${escapeHtml(text)}</a>`
  : escapeHtml(text));
const countryLink = (name) => `<a href="${SITE_URL}/weekly/country/${encodeURIComponent(name)}">${escapeHtml(name)}</a>`;

function resolveRegionIso3(text, countriesMap) {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  if (/^[A-Z]{3}$/.test(t) && (ISO3_NAMES[t] || countriesMap?.[t])) return t;
  const k = normCountryKey(t);
  if (ISO3_BY_KEY.has(k)) return ISO3_BY_KEY.get(k);
  if (countriesMap) {
    for (const [code, c] of Object.entries(countriesMap)) {
      if (normCountryKey(c?.countryName) === k) return code;
    }
  }
  return null;
}

function renderGatedPlace(text, countriesMap) {
  const label = String(text || '').trim();
  if (!label) return '';
  const iso = resolveRegionIso3(label, countriesMap);
  const briefed = iso && typeof countriesMap?.[iso]?.countryName === 'string' ? countriesMap[iso].countryName.trim() : '';
  return briefed ? `<a href="${SITE_URL}/weekly/country/${encodeURIComponent(briefed)}">${escapeHtml(label)}</a>` : escapeHtml(label);
}

function renderGatedIso3(iso, countriesMap) {
  if (iso === 'EUU') return escapeHtml('European Union');
  const briefed = typeof countriesMap?.[iso]?.countryName === 'string' ? countriesMap[iso].countryName.trim() : '';
  const label = ISO3_NAMES[iso] || briefed;
  if (!label) return '';
  return briefed ? `<a href="${SITE_URL}/weekly/country/${encodeURIComponent(briefed)}">${escapeHtml(label)}</a>` : escapeHtml(label);
}

async function viewJson(path, env) {
  try {
    const res = await s3Get(`record/views/${path}`, env);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    return null;
  }
}

async function viewsFresh(env) {
  const built = Date.parse((await viewJson('manifest.json', env))?.builtAt);
  return Number.isFinite(built) && Date.now() - built <= MAX_VIEW_AGE_MS;
}

async function viewCountriesMap(env) {
  const c = (await viewJson('index/countries.json', env))?.countries;
  return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
}

async function viewDailyBrief(dateKey, env) {
  let key = dateKey;
  if (!key) {
    if (!(await viewsFresh(env))) return null;
    key = (await viewJson('index/briefs.json', env))?.daily?.[0]?.dateKey;
  }
  if (!dateKeyOrNull(key)) return null;
  const brief = (await viewJson(`briefs/daily/${key}.json`, env))?.brief;
  return brief && brief.dateKey === key ? brief : null;
}

async function viewWeeklyBrief(week, env) {
  let key = week;
  if (!key) {
    if (!(await viewsFresh(env))) return null;
    key = (await viewJson('index/briefs.json', env))?.weekly?.[0]?.weekOf;
  }
  if (!dateKeyOrNull(key)) return null;
  const brief = (await viewJson(`briefs/weekly/${key}.json`, env))?.brief;
  return brief && brief.weekOf === key && brief.status === 'published' ? brief : null;
}

async function viewCountryPreview(countryName, env) {
  if (!(await viewsFresh(env))) return null;
  const countries = (await viewJson('index/countries.json', env))?.countries;
  const want = String(countryName).trim().toLowerCase();
  const iso3 = Object.keys(countries || {}).find((k) => String(countries[k].countryName || '').trim().toLowerCase() === want);
  if (!iso3) return null;
  const i = (await viewJson(`countries/${iso3}.json`, env))?.intelligence;
  return i?.headline ? {
    headline: i.headline || null, bluf: i.bluf || null, keyDevelopments: i.keyDevelopments || [], riskLevel: i.riskLevel || null,
    trajectory: i.trajectory || null, totalArticles: i.totalArticles || 0, dayCount: i.dayCount || 0, generatedAt: i.generatedAt || null,
  } : null;
}

function renderStoryTimelineHtml(view, threadId, countriesMap, trackView) {
  const url = `${SITE_URL}/weekly/thread/${encodeURIComponent(threadId)}`;
  const rawEntries = dropRedatedRepeats((Array.isArray(view.entries) ? view.entries : []).filter((e) => e && e.kind !== 'article' && e.title));
  const rows = [...rawEntries];
  const pull = (id) => {
    const i = id ? rows.findIndex((r) => r.eventId === id) : -1;
    return i < 0 ? null : rows.splice(i, 1)[0];
  };
  const firstRow = pull(view.firstStep?.eventId);
  const newestRow = view.newestStep?.eventId !== view.firstStep?.eventId ? pull(view.newestStep?.eventId) : null;
  if (firstRow) rows.unshift(firstRow);
  if (newestRow) rows.push(newestRow);

  const displayTitle = view.title || rows[rows.length - 1]?.title || threadId;
  const sName = storyNameOf(view.name, displayTitle);
  const headTitle = sName || displayTitle;
  const pageTitle = `${headTitle} — Story | Global Perspectives`;
  const since = sinceLine(view);
  const a = view.analysis || null;
  const fc = forecastOfThread(view);
  const todayKey = new Date().toISOString().slice(0, 10);

  const descParts = [since, sName ? `Newest step: ${displayTitle}` : null].filter(Boolean);
  const description = (descParts.join(' — ') || displayTitle).slice(0, 240);

  const metaItems = [];
  if (sName) {
    metaItems.push(`<li><strong>Story name (Model judgment):</strong> ${escapeHtml(sName)} — <em>${escapeHtml(NAME_NOTE)}</em></li>`);
    metaItems.push(`<li><strong>Newest step (${HEADLINE_NOTE}):</strong> ${escapeHtml(displayTitle)}</li>`);
  } else {
    metaItems.push(`<li><strong>Headline note:</strong> Step headlines on this page are written by our AI from the cited outlet articles below; outlet names and links are the outlets&#39; own.</li>`);
  }
  if (since) metaItems.push(`<li><strong>Continuity:</strong> ${escapeHtml(since)}</li>`);
  if (view.category) metaItems.push(`<li><strong>Category:</strong> ${escapeHtml(view.category)}</li>`);
  const placeItems = [...new Set((Array.isArray(view.iso3) ? view.iso3 : []).map((iso) => renderGatedIso3(iso, countriesMap)).filter(Boolean))];
  if (placeItems.length) metaItems.push(`<li><strong>Countries:</strong> ${placeItems.join(', ')}</li>`);

  const stepLis = rows.map((entry, idx) => {
    const isFirst = idx === 0 && view.firstStep?.eventId && view.firstStep.eventId === entry.eventId;
    const kind = KIND_WORD[entry.role] || null;
    const kindBadge = kind ? ` [${escapeHtml(kind)}${entry.role === 'measure' ? ` — Model judgment: ${escapeHtml(MEASURE_NOTE)}` : ''}]` : '';
    const leadLabel = isFirst && rows.length > 1 ? `<strong>${escapeHtml(firstStepLabel(entry.role))}</strong> ` : '';
    const lateLine = writtenLateText(entry);
    const lateHtml = lateLine ? `<p><em>Note: ${escapeHtml(lateLine)}.</em></p>` : '';
    const allSources = Array.isArray(entry.sources) ? entry.sources : [];
    const shownSources = primaryFirst(allSources).slice(0, 6);
    const moreCount = allSources.length - shownSources.length;
    const srcItems = shownSources.map((s) => {
      const outlet = s.outlet || s.source || hostOf(s.url) || 'Source';
      const pubDay = validIsoDay(s.publishedAt);
      const datePart = pubDay ? ` (${escapeHtml(pubDay)})` : '';
      const href = safeHttpUrl(s.url);
      const link = href ? `<a href="${escapeHtml(href)}">${escapeHtml(outlet)}</a>` : escapeHtml(outlet);
      return `<li>${link}${datePart}</li>`;
    });
    if (moreCount > 0) srcItems.push(`<li><em>+${moreCount} additional ${moreCount === 1 ? 'source' : 'sources'} on the story page</em></li>`);
    const srcsHtml = srcItems.length ? `<p>Outlets (${allSources.length}):</p><ul>${srcItems.join('')}</ul>` : '';
    const stepDay = dateKeyOrNull(entry.date);
    const dateHtml = stepDay
      ? `Step date (earliest cited article): <time datetime="${escapeHtml(stepDay)}">${escapeHtml(stepDay)}</time>${kindBadge} — `
      : (kind ? `${escapeHtml(kind)} — ` : '');
    return `<li><p>${dateHtml}${leadLabel}${escapeHtml(entry.title)} <em>(${HEADLINE_NOTE})</em></p>${lateHtml}${srcsHtml}</li>`;
  });

  const judgmentBlocks = [];
  const score = a?.riskScore ?? view.riskScore;
  const tier = tierFromScore(score);
  if (score != null && tier) {
    judgmentBlocks.push(`<p><strong>Risk assessment:</strong> ${escapeHtml(tier)} (${score} / 100). <em>${escapeHtml(SCORE_NOTE)}</em></p>`);
  } else {
    judgmentBlocks.push('<p><strong>Risk assessment:</strong> Not scored yet (this story has no daily synthesis read yet).</p>');
  }

  if (a?.driftNote?.whyChanged || a?.driftNote?.noSingleDriver || a?.driftNote?.otherWay) {
    const dn = a.driftNote;
    const cleaned = cleanChangeNote({ why: dn.whyChanged, noSingleDriver: dn.noSingleDriver === true, otherWay: dn.otherWay === true });
    if (cleaned) {
      const moveSpan = dn.changeScore && dn.changeScore.from != null && dn.changeScore.to != null
        ? ` (${dn.changeScore.from} → ${dn.changeScore.to}${dn.since ? ` since ${escapeHtml(dn.since)}` : ''})`
        : (dn.since ? ` (since ${escapeHtml(dn.since)})` : '');
      judgmentBlocks.push(`<h3>What changed in our read${moveSpan}</h3><p>${escapeHtml(cleaned)}</p><p><em>${escapeHtml(READ_NOTE)}</em></p>`);
    }
  }

  if (a?.storyArc) {
    const asOf = validIsoDay(a.generatedAt);
    judgmentBlocks.push(`<h3>Bottom line${asOf ? ` (as of ${escapeHtml(asOf)})` : ''}</h3><p>${escapeHtml(a.storyArc)}</p>`);
  }
  if (a?.trajectory) judgmentBlocks.push(`<h3>What&#39;s next</h3><p>${escapeHtml(a.trajectory)}</p>`);
  if (typeof a?.rootCauseChain === 'string' && a.rootCauseChain.trim()) {
    const paras = a.rootCauseChain.trim().split(/\n\s*\n/).map((p) => `<p>${escapeHtml(p.trim())}</p>`).join('');
    judgmentBlocks.push(`<h3>Root cause</h3>${paras}`);
  }
  if (Array.isArray(a?.watchQuestions) && a.watchQuestions.length) {
    const wLis = a.watchQuestions.filter((q) => typeof q === 'string' && q.trim()).map((q) => `<li>${escapeHtml(q.trim())}</li>`).join('');
    if (wLis) judgmentBlocks.push(`<h3>What we watch next</h3><ul>${wLis}</ul>`);
  }

  if (fc && fc.triggers.length) {
    const resolvedN = fc.triggers.filter((t) => ['fired', 'notfired'].includes(triggerState(t, todayKey))).length;
    const totalN = fc.triggers.length;
    const fLis = fc.triggers.map((t) => {
      const st = triggerState(t, todayKey);
      const statusWord = OUTCOME_TAG[st] || 'open';
      const pct = t.p != null ? `${t.p}% — ` : '';
      const sampleTag = SCORING_LABEL[t.scoring] ? ` (${SCORING_LABEL[t.scoring]})` : '';
      const linkOpen = t.qid && t.scoring === 'sampled' ? `<a href="${SITE_URL}/track-record?q=${encodeURIComponent(t.qid)}">` : '';
      const linkClose = linkOpen ? '</a>' : '';
      return `<li>${pct}${linkOpen}${escapeHtml(t.text)}${linkClose} — by ${escapeHtml(t.deadline)} · status: ${escapeHtml(statusWord)}${escapeHtml(sampleTag)}</li>`;
    }).join('');
    const drawnDay = validIsoDay(fc.drawnAt);
    const c = trackView?.schemaVersion === 1 && trackView.legacy ? trackView.questions?.counts : null;
    const resolvedGlobal = Number.isFinite(c?.resolved) ? c.resolved : null;
    const scoreNote = resolvedGlobal === null
      ? `(an accuracy score appears from ${ACCURACY_UNLOCK_AT} settled sampled questions; see the <a href="${SITE_URL}/track-record">Track record</a>).`
      : resolvedGlobal < ACCURACY_UNLOCK_AT
        ? `and <strong>not enough settled forecasts yet</strong> to publish an accuracy score (${resolvedGlobal} of ${ACCURACY_UNLOCK_AT} needed; see the <a href="${SITE_URL}/track-record">Track record</a>).`
        : `(${resolvedGlobal} sampled questions settled; see the <a href="${SITE_URL}/track-record">Track record</a>).`;
    judgmentBlocks.push(
      `<h3>Living forecast${drawnDay ? ` (logged ${escapeHtml(drawnDay)})` : ''}</h3>`
      + `<p>Dated, falsifiable triggers logged when the forecast was made (${resolvedN} of ${totalN} settled on this story so far). `
      + `Only questions drawn into a weekly sample count toward our accuracy score ${scoreNote}</p>`
      + `<ul>${fLis}</ul>`,
    );
  }

  const totalSteps = Number.isFinite(Number(view.stepCount)) && Number(view.stepCount) > 0 ? Number(view.stepCount) : rows.length;
  const stepHeading = totalSteps !== rows.length
    ? `Story timeline (${totalSteps} ${totalSteps === 1 ? 'step' : 'steps'}; ${rows.length} shown)`
    : `Story timeline (${totalSteps} ${totalSteps === 1 ? 'step' : 'steps'})`;
  const bodyHtml = `<section aria-label="Story overview"><ul>${metaItems.join('')}</ul></section>`
    + `<section aria-label="Story timeline"><h2>${escapeHtml(stepHeading)}</h2>`
    + `<p>Each step date is the date of its earliest cited article. Outlet names, links, and per-source publish dates (shown where stored) are the outlets&#39; own; no outlet excerpts are reproduced.</p>`
    + `<ol>${stepLis.join('')}</ol></section>`
    + `<section aria-label="Model judgment"><h2>Model judgment</h2>`
    + `<p><em>Everything in this section is our AI model&#39;s synthesis or forecast, kept separate from the story timeline above.</em></p>`
    + `${judgmentBlocks.join('')}</section>`;

  return buildBotHtml({ title: pageTitle, description, url, heading: headTitle, bodyHtml });
}

function renderThreadPreviewHtml(data, threadId) {
  if (!data || !data.threadTitle) return null;
  const title = data.threadTitle;
  const entries = Array.isArray(data.entryShortTitles) ? data.entryShortTitles : [];
  const description = entries.slice(0, 3).map(e => e.shortTitle || '').filter(Boolean).join(' • ')
    || 'Narrative intelligence thread from Global Perspectives';
  const url = `${SITE_URL}/weekly/thread/${encodeURIComponent(threadId)}`;
  const entriesHtml = entries.length
    ? `<h2>Story Timeline</h2><ul>${entries.map(e => `<li>${escapeHtml(e.shortTitle || '')}</li>`).join('')}</ul>`
    : '';
  return buildBotHtml({ title, description, url, heading: title, bodyHtml: `<p>${escapeHtml(description)}</p>${entriesHtml}` });
}

async function renderThreadPage(threadId, env) {
  try {
    if (VIEW_ID.test(threadId) && (await viewsFresh(env))) {
      let id = threadId;
      let view = await viewJson(`stories/${id}.json`, env);
      for (let hop = 0; view && view.aliasOf && hop < 5; hop++) {
        id = view.aliasOf;
        view = VIEW_ID.test(id) ? await viewJson(`stories/${id}.json`, env) : null;
      }
      if (view && !view.aliasOf) {
        const hasEntries = Array.isArray(view.entries) && view.entries.some((e) => e && e.kind !== 'article' && e.title);
        if (hasEntries) {
          const needTrack = Array.isArray(view.forks) && view.forks.length > 0;
          const [countriesMap, trackView] = await Promise.all([
            viewCountriesMap(env),
            needTrack ? viewJson('track-record.json', env) : Promise.resolve(null),
          ]);
          return renderStoryTimelineHtml(view, id, countriesMap, trackView);
        }
        if (view.analysis?.threadTitle) {
          return renderThreadPreviewHtml({
            threadTitle: view.analysis.threadTitle,
            entryShortTitles: view.analysis.entryShortTitles || [],
            generatedAt: view.analysis.generatedAt || null,
          }, id);
        }
      }
    }
    const fallback = await proxyData('thread_preview', { threadId });
    return renderThreadPreviewHtml(fallback, threadId);
  } catch (err) {
    return null;
  }
}

async function renderCountryPage(countryName, env) {
  try {
    const data = (await viewCountryPreview(countryName, env)) || (await proxyData('country_preview', { countryName }));
    if (!data || !data.headline) return null;

    const title = `${data.headline} — ${countryName}`;
    const description = data.bluf || `Intelligence briefing for ${countryName} — risk level: ${data.riskLevel || 'moderate'}`;
    const url = `${SITE_URL}/weekly/country/${encodeURIComponent(countryName)}`;
    const keyDevs = (Array.isArray(data.keyDevelopments) ? data.keyDevelopments : []).filter(d => d && typeof d.text === 'string' && d.text.trim());
    const devsHtml = keyDevs.length
      ? `<h2>Key Developments</h2><ul>${keyDevs.map(d => `<li>${dateKeyOrNull(d.date) ? `${escapeHtml(d.date)} — ` : ''}${escapeHtml(d.text)}</li>`).join('')}</ul>`
      : '';
    const trajectoryHtml = data.trajectory ? `<h2>Trajectory</h2><p>${escapeHtml(data.trajectory)}</p>` : '';

    return buildBotHtml({
      title, description, url, heading: data.headline,
      bodyHtml: `<p><strong>Risk level:</strong> ${escapeHtml(data.riskLevel || 'moderate')}</p><p>${escapeHtml(description)}</p>${devsHtml}${trajectoryHtml}`,
    });
  } catch (err) {
    return null;
  }
}

async function proxyData(action, payload) {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, payload }),
    cf: { cacheTtl: 1800, cacheEverything: true },
  });
  const json = await res.json();
  return json?.data || null;
}

async function renderDailyBrief(dateParam, env) {
  let data = null;
  if (dateParam) {
    for (let back = 0; back <= 7 && !data; back++) {
      const key = addDaysKey(dateParam, -back);
      const d = (await viewDailyBrief(key, env)) || (await proxyData('daily_brief', { dateKey: key }));
      if (d && d.headline) data = d;
    }
  } else {
    data = (await viewDailyBrief(null, env)) || (await proxyData('latest_daily_brief', {}));
  }
  if (!data || !data.headline || !dateKeyOrNull(data.dateKey)) return null;

  const served = data.dateKey;
  const title = `${data.headline} — Daily Brief, ${data.displayDate || served}`;
  const description = data.summary
    ? String(data.summary).replace(/\*\*/g, '').substring(0, 200).trim() + '…'
    : `Global intelligence briefing for ${data.displayDate || served}`;
  const stats = data.stats || {};
  const statsHtml = (stats.totalArticles || stats.countriesCovered || stats.sourceOutlets)
    ? `<p>${escapeHtml(String(stats.totalArticles || 0))} articles · ${escapeHtml(String(stats.countriesCovered || 0))} countries · ${escapeHtml(String(stats.sourceOutlets || 0))} outlets</p>`
    : '';
  const stories = Array.isArray(data.topStories) ? data.topStories.filter(s => s && s.title) : [];
  const storiesHtml = stories.length
    ? `<h2>Top Stories</h2><ul>${stories.map(s => `<li><strong>${threadLink(s.threadId, s.title)}</strong>${(s.regions || []).length ? ` (${s.regions.map(countryLink).join(', ')})` : ''}${s.prediction ? ` — ${escapeHtml(s.prediction)}` : ''}</li>`).join('')}</ul>`
    : '';
  const rising = data.risingThread && data.risingThread.title
    ? `<h2>Story to watch</h2><p>${threadLink(data.risingThread.threadId, data.risingThread.title)}${data.risingThread.oneLiner ? ` — ${escapeHtml(data.risingThread.oneLiner)}` : ''}</p>`
    : '';
  const watch = data.countryToWatch && data.countryToWatch.countryName
    ? `<h2>Country to watch</h2><p>${countryLink(data.countryToWatch.countryName)}${data.countryToWatch.headline ? ` — ${escapeHtml(data.countryToWatch.headline)}` : ''}</p>`
    : '';
  return buildBotHtml({
    title, description, url: `${SITE_URL}/briefings?mode=read&date=${served}`, heading: data.headline,
    bodyHtml: `${statsHtml}<p>${escapeHtml(description)}</p>${storiesHtml}${rising}${watch}`,
  });
}

async function renderWeeklyBrief(weekParam, env) {
  const data = (await viewWeeklyBrief(weekParam, env)) || (await proxyData('weekly_brief', weekParam ? { week: weekParam } : {}));
  const signals = Array.isArray(data?.signals) ? data.signals.filter(s => s && (s.lede || s.fact)) : [];
  if (!data || !dateKeyOrNull(data.weekOf) || !signals.length) return null;
  const title = `Weekly Signals Brief — week of ${data.weekOf}`;
  const description = signals.slice(0, 3).map(s => s.lede || '').filter(Boolean).join(' • ')
    || `Weekly signals brief for the week of ${data.weekOf}`;
  const signalsHtml = `<h2>Signals</h2><ul>${signals.map(s => {
    const link = typeof s.threadId === 'string' && /^thread-/.test(s.threadId)
      ? ` <a href="${SITE_URL}/weekly/thread/${encodeURIComponent(s.threadId)}">Story arc</a>` : '';
    return `<li><strong>${escapeHtml(s.lede || '')}</strong>${s.region ? ` (${escapeHtml(s.region)})` : ''}${s.fact ? ` — ${escapeHtml(s.fact)}` : ''}${s.soWhat ? ` <em>${escapeHtml(s.soWhat)}</em>` : ''}${link}</li>`;
  }).join('')}</ul>`;
  const watch = Array.isArray(data.watch) ? data.watch.filter(w => w && w.event) : [];
  const watchHtml = watch.length
    ? `<h2>Next week</h2><ul>${watch.map(w => `<li><strong>${escapeHtml(w.event)}</strong>${w.stake ? ` — ${escapeHtml(w.stake)}` : ''}</li>`).join('')}</ul>`
    : '';
  return buildBotHtml({
    title, description, url: `${SITE_URL}/briefings?mode=weekly&week=${data.weekOf}`, heading: title,
    bodyHtml: `<p>${escapeHtml(description)}</p>${signalsHtml}${watchHtml}`,
  });
}

async function renderBriefingsPage(searchParams, env) {
  try {
    const mode = searchParams.get('mode');
    const weekly = mode === 'weekly' || (mode === 'present' && searchParams.get('deck') === 'weekly');
    return weekly
      ? await renderWeeklyBrief(dateKeyOrNull(searchParams.get('week')), env)
      : await renderDailyBrief(dateKeyOrNull(searchParams.get('date')), env);
  } catch (err) {
    return null;
  }
}

function renderTodaySourceList(sources, limit = 3) {
  const all = Array.isArray(sources) ? sources : [];
  const shown = primaryFirst(all).slice(0, limit);
  if (!shown.length) return '';
  const items = shown.map((s) => {
    const outlet = s.outlet || s.source || hostOf(s.url) || 'Source';
    const title = s.title || outlet;
    const pubDay = validIsoDay(s.publishedAt);
    const datePart = pubDay ? ` (${escapeHtml(pubDay)})` : '';
    const href = safeHttpUrl(s.url);
    const link = href ? `<a href="${escapeHtml(href)}">${escapeHtml(title)}</a>` : escapeHtml(title);
    return `<li>${escapeHtml(outlet)}${datePart}: ${link}</li>`;
  });
  return `<ul>${items.join('')}</ul>`;
}

function renderTodayFromView(view, countriesMap, trackView) {
  const byId = new Map(view.entries.map((e) => [e.topicId, e]));
  const latestTopics = view.latest.topicIds.map((id) => byId.get(id));
  if (!latestTopics.length || latestTopics.some((t) => !t || !t.title)) return null;

  const when = view.latest.generatedDate || validIsoDay(view.latest.updatedAt);
  const title = `Today's Topics${when ? ` — ${when}` : ''}`;
  const description = latestTopics.slice(0, 3).map((t) => t.title).join(' • ');
  const storiesObj = view.stories && typeof view.stories === 'object' ? view.stories : null;

  const cards = [];
  const byStory = new Map();
  for (const t of latestTopics) {
    const sid = t.storyId || t.threadId || '';
    const st = (sid && storiesObj && storiesObj[sid]) || null;
    if (!sid || !byStory.has(sid)) {
      if (sid) byStory.set(sid, cards.length);
      cards.push({ sid, primary: t, extra: [], story: st });
    } else {
      const card = cards[byStory.get(sid)];
      if (st?.newestStep?.title && t.title === st.newestStep.title) {
        card.extra.push(card.primary);
        card.primary = t;
      } else {
        card.extra.push(t);
      }
    }
  }

  let hasRoles = false;
  for (const card of cards) {
    const role = (card.story && 'editionRole' in card.story)
      ? card.story.editionRole
      : (card.story?.newestStep?.role ?? card.primary?.role ?? null);
    card.role = role;
    if (role) hasRoles = true;
  }

  const renderCard = (card) => {
    const { sid, primary, extra, story, role } = card;
    const sName = storyNameOf(story?.name, primary.title);
    const allRegions = [...new Set([...(primary.regions || []), ...extra.flatMap((x) => x.regions || [])])];
    const places = allRegions.map((r) => renderGatedPlace(r, countriesMap)).filter(Boolean);
    const kind = KIND_WORD[role] || '';
    const kindPart = kind ? ` · ${escapeHtml(kind)}${role === 'measure' ? ` (Model judgment: ${escapeHtml(MEASURE_NOTE)})` : ''}` : '';
    const late = writtenLateText(primary);
    const since = story?.stepCount > 1 ? sinceLine(story) : null;
    const parts = [
      `<p><strong>${threadLink(sid, primary.title)}</strong> <em>(${HEADLINE_NOTE})</em>${places.length ? ` (${places.join(', ')})` : ''}${kindPart}</p>`,
    ];
    if (sName) parts.push(`<p><strong>Story name (Model judgment):</strong> ${escapeHtml(sName)} — <em>${escapeHtml(NAME_NOTE)}</em></p>`);
    if (late) parts.push(`<p><em>Note: ${escapeHtml(late)}.</em></p>`);
    if (since) {
      const fs = story?.firstStep?.title ? ` · ${escapeHtml(firstStepLabel(story.firstStep.role))} ${escapeHtml(story.firstStep.date || '')} ${escapeHtml(story.firstStep.title)}` : '';
      parts.push(`<p>Continuity: ${escapeHtml(since)}${fs}</p>`);
    }
    const srcHtml = renderTodaySourceList(primary.sources, 3);
    if (srcHtml) parts.push(srcHtml);
    for (const ex of extra) {
      const exLate = writtenLateText(ex);
      parts.push(`<p><strong>Also in this edition:</strong> ${escapeHtml(ex.title)} <em>(${HEADLINE_NOTE})</em>${exLate ? ` — <em>${escapeHtml(exLate)}</em>` : ''}</p>`);
      const exSrc = renderTodaySourceList(ex.sources, 2);
      if (exSrc) parts.push(exSrc);
    }
    const judgments = [];
    if (story?.riskScore != null) {
      const tierWord = tierFromScore(story.riskScore) || story.tier || '';
      let r = `Risk: ${tierWord ? `${tierWord} ` : ''}(${story.riskScore}/100)`;
      if (story.move && story.move.from != null && story.move.to != null) {
        r += `; moved ${story.move.from} → ${story.move.to}${story.move.on ? ` on ${story.move.on}` : ''}`;
        const cleaned = cleanChangeNote(story.move.note || {});
        if (cleaned) r += ` — ${cleaned}`;
      }
      judgments.push(r);
    }
    const watchList = story?.watchDated?.length ? story.watchDated : (story?.watch || []);
    if (watchList.length) {
      const q0 = typeof watchList[0] === 'string' ? watchList[0] : `${watchList[0].q}${watchList[0].by ? ` (by ${watchList[0].by})` : ''}`;
      if (q0) judgments.push(`Watch next: ${q0}`);
    }
    if (judgments.length) parts.push(`<p><strong>Model judgment:</strong> ${escapeHtml(judgments.join(' · '))}</p>`);
    return `<li>${parts.join('')}</li>`;
  };

  let latestSectionHtml = '';
  if (hasRoles) {
    const groups = { move: [], start: [], measure: [], other: [] };
    for (const card of cards) (groups[card.role] || groups.other).push(card);
    const defs = [
      ['move', `Stories that moved (${groups.move.length})`],
      ['start', `New stories that began (${groups.start.length})`],
      ['measure', `Measured changes (${groups.measure.length})`],
      ['other', `Other stories (${groups.other.length})`],
    ];
    latestSectionHtml = defs
      .filter(([k]) => groups[k].length > 0)
      .map(([k, h]) => `<h2>${escapeHtml(h)}</h2><ul>${groups[k].map(renderCard).join('')}</ul>`)
      .join('');
  } else {
    latestSectionHtml = `<ul>${cards.map(renderCard).join('')}</ul>`;
  }

  const c = trackView?.schemaVersion === 1 && trackView.legacy ? trackView.questions?.counts : null;
  const trustHtml = c && allFinite(c.locked, c.resolved, c.yes, c.no, c.void, c.awaiting, c.pastDeadlineUnchecked)
    ? `<p><strong>Forecast record:</strong> ${c.locked} questions locked in weekly samples (${c.resolved} settled: ${c.yes} happened, ${c.no} not reported; ${c.void} void; ${c.awaiting} open; ${c.pastDeadlineUnchecked} awaiting check)`
      + `${c.resolved < ACCURACY_UNLOCK_AT ? ` — <strong>not enough settled forecasts yet</strong> for an accuracy score (${c.resolved} of ${ACCURACY_UNLOCK_AT} needed; see <a href="${SITE_URL}/track-record">Track Record</a>)` : ''}.</p>`
    : '';

  const latestSet = new Set(view.latest.topicIds);
  const anchorMs = Date.parse(view.latest.updatedAt || view.updatedAt);
  const earlier = Number.isFinite(anchorMs)
    ? view.entries
      .filter((e) => e && e.title && !latestSet.has(e.topicId))
      .map((e) => ({ e, ms: Date.parse(e.archivedAt) }))
      .filter(({ ms }) => Number.isFinite(ms) && anchorMs - ms >= 0 && anchorMs - ms <= MS_DAY)
      .sort((a, b) => b.ms - a.ms)
      .map(({ e }) => e)
    : [];

  const earlierHtml = earlier.length
    ? `<h2>Earlier today (last 24 hours)</h2><ul>${earlier.map((e) => {
      const sid = e.storyId || e.threadId || '';
      const places = (e.regions || []).map((r) => renderGatedPlace(r, countriesMap)).filter(Boolean);
      const late = writtenLateText(e);
      const srcHtml = renderTodaySourceList(e.sources, 2);
      return `<li><p><strong>${threadLink(sid, e.title)}</strong> <em>(${HEADLINE_NOTE})</em>${places.length ? ` (${places.join(', ')})` : ''}${late ? ` — <em>${escapeHtml(late)}</em>` : ''}</p>${srcHtml}</li>`;
    }).join('')}</ul>`
    : '';

  return buildBotHtml({
    title,
    description,
    url: `${SITE_URL}/today`,
    heading: title,
    bodyHtml: `<p>We follow the world&#39;s stories day by day: how each began, what moved it today, and what to watch next. Source titles, outlet names, links, and publish dates are the outlets&#39; own (no excerpts reproduced); step headlines and separated model judgments are our AI&#39;s.</p>${trustHtml}${latestSectionHtml}${earlierHtml}`,
    ogType: 'website',
  });
}

async function renderTodayPage(env) {
  try {
    if (await viewsFresh(env)) {
      const view = await viewJson('index/today.json', env);
      if (view && view.schemaVersion === 1 && Array.isArray(view.entries) && Array.isArray(view.latest?.topicIds)) {
        const [countriesMap, trackView] = await Promise.all([viewCountriesMap(env), viewJson('track-record.json', env)]);
        const html = renderTodayFromView(view, countriesMap, trackView);
        if (html) return html;
      }
    }
    const data = await proxyData('topics', {});
    const topics = Array.isArray(data?.topics) ? data.topics.filter(t => t && t.title) : [];
    if (!topics.length) return null;
    const when = data.generatedDate || (data.updatedAt ? String(data.updatedAt).slice(0, 10) : '');
    const title = `Today's Topics${when ? ` — ${when}` : ''}`;
    const description = topics.slice(0, 3).map(t => t.title).join(' • ');
    const listHtml = `<ul>${topics.map(t => `<li><strong>${threadLink(t.threadId, t.title)}</strong>${(t.regions || []).length ? ` (${t.regions.map(escapeHtml).join(', ')})` : ''}</li>`).join('')}</ul>`;
    return buildBotHtml({
      title, description, url: `${SITE_URL}/today`, heading: title,
      bodyHtml: `<p>Today&#39;s global stories by region, with on-demand AI summary, forecast and root cause for each.</p>${listHtml}`,
      ogType: 'website',
    });
  } catch (err) {
    return null;
  }
}

function dropRedatedRepeats(entries) {
  const earliest = new Map();
  for (const e of entries) {
    const key = String(e?.title || '').trim().toLowerCase();
    if (!key) continue;
    const prev = earliest.get(key);
    if (!prev || String(e.date || '') < String(prev.date || '')) earliest.set(key, e);
  }
  return entries.filter((e) => {
    const key = String(e?.title || '').trim().toLowerCase();
    return !key || earliest.get(key) === e;
  });
}

function extractWeeklyWindow(weekly) {
  if (!weekly || !weekly.days || typeof weekly.days !== 'object' || Array.isArray(weekly.days)) return null;
  const allDays = Object.keys(weekly.days).filter((k) => DATE_KEY.test(k) && Array.isArray(weekly.days[k]?.entries)).sort();
  if (!allDays.length) return null;
  const newest = allDays[allDays.length - 1];
  const from = addDaysKey(newest, -(ARCHIVE_DAYS - 1));
  const dates = allDays.filter((d) => d >= from);
  return dates.length ? { dates, newest } : null;
}

async function renderWeeklyPage(env) {
  try {
    if (!(await viewsFresh(env))) return null;
    const [weekly, countriesMap] = await Promise.all([viewJson('index/weekly.json', env), viewCountriesMap(env)]);
    const win = extractWeeklyWindow(weekly);
    if (!win) return null;
    const titles = weekly.titles && typeof weekly.titles === 'object' && !Array.isArray(weekly.titles) ? weekly.titles : {};
    const byThread = new Map();
    for (const date of win.dates) {
      const entries = weekly.days[date].entries;
      for (const e of entries) {
        if (!e || typeof e.threadId !== 'string' || !/^thread-/.test(e.threadId) || !e.title) continue;
        let arr = byThread.get(e.threadId);
        if (!arr) { arr = []; byThread.set(e.threadId, arr); }
        arr.push({ ...e, date });
      }
    }
    if (!byThread.size) return null;

    const now = Date.now();
    const anchorMs = Date.parse(weekly.days[win.newest]?.updatedAt) || Date.parse(`${win.newest}T23:59:59Z`) || now;
    const refMs = Math.min(now, anchorMs + MS_DAY);
    const groups = { moving: [], week: [], older: [] };
    const singleStep = [];

    for (const [threadId, all] of byThread.entries()) {
      const entries = dropRedatedRepeats(all).sort((a, b) => b.date.localeCompare(a.date));
      const articleCount = entries.length;
      const daySet = new Set(entries.map((e) => e.date));
      const dayCount = daySet.size;
      const to = entries[0].date;
      const isoSet = new Set();
      for (const e of entries) for (const iso of (e.iso3 || [])) isoSet.add(iso);
      const latestTitle = titles[threadId] || entries[0].title;
      const updatedMs = Date.parse(weekly.days[to]?.updatedAt);
      const ageDays = Number.isFinite(updatedMs)
        ? Math.max(0, refMs - updatedMs) / MS_DAY
        : Math.max(0, (Math.floor(refMs / MS_DAY) - Math.floor(Date.parse(`${to}T00:00:00Z`) / MS_DAY)));
      const item = { threadId, latestTitle, articleCount, dayCount, to, iso3: [...isoSet], category: entries[0].category || '' };
      if (articleCount < 2) {
        singleStep.push(item);
      } else if (ageDays < 1) {
        groups.moving.push(item);
      } else if (ageDays <= 7) {
        groups.week.push(item);
      } else {
        groups.older.push(item);
      }
    }

    const sortStories = (list) => list.sort((a, b) => b.articleCount - a.articleCount || b.to.localeCompare(a.to));
    sortStories(groups.moving);
    sortStories(groups.week);
    sortStories(groups.older);
    singleStep.sort((a, b) => b.to.localeCompare(a.to));

    const multiTotal = groups.moving.length + groups.week.length + groups.older.length;
    const renderItem = (t) => {
      const places = t.iso3.map((iso) => renderGatedIso3(iso, countriesMap)).filter(Boolean);
      const counts = `In ${ARCHIVE_DAYS} days: ${t.articleCount} ${t.articleCount === 1 ? 'step' : 'steps'}, ${t.dayCount} ${t.dayCount === 1 ? 'day' : 'days'} with news`;
      return `<li><strong>${threadLink(t.threadId, t.latestTitle)}</strong>${places.length ? ` (${places.join(', ')})` : ''} — ${escapeHtml(counts)} · last updated ${escapeHtml(t.to)}</li>`;
    };

    const groupDefs = [
      ['moving', 'Moving now (changed in the last 24 hours)'],
      ['week', 'This week (1 to 7 days ago)'],
      ['older', 'Older (7 to 30 days ago)'],
    ];
    const sections = groupDefs
      .filter(([k]) => groups[k].length > 0)
      .map(([k, label]) => `<h2>${escapeHtml(`${label} — ${groups[k].length}`)}</h2><ul>${groups[k].map(renderItem).join('')}</ul>`);

    if (singleStep.length) {
      sections.push(`<p><em>Also tracked in the 30-day archive: ${singleStep.length} single-step ${singleStep.length === 1 ? 'item' : 'items'} that appeared on one day so far (today&#39;s new items are listed on <a href="${SITE_URL}/today">Today</a>).</em></p>`);
    }

    const title = 'Story Intelligence — Active Stories (Last 30 Days) | Global Perspectives';
    const description = multiTotal
      ? `${multiTotal} multi-step stories tracked across ${win.dates.length} days (${singleStep.length} single-step items omitted from list).`
      : `${singleStep.length} single-step stories tracked across ${win.dates.length} days.`;
    return buildBotHtml({
      title,
      description,
      url: `${SITE_URL}/weekly`,
      heading: 'Story Intelligence — Active Stories (Last 30 Days)',
      bodyHtml: `<p>${escapeHtml(description)} Story headlines below are written by our AI from the outlets cited on each story page; open any story link for its step timeline, outlet links, and separated model judgment.</p>${sections.join('')}`,
      ogType: 'website',
    });
  } catch (err) {
    return null;
  }
}

async function renderCountriesListPage(env) {
  try {
    if (!(await viewsFresh(env))) return null;
    const [countriesView, weekly] = await Promise.all([viewJson('index/countries.json', env), viewJson('index/weekly.json', env)]);
    const countriesMap = countriesView?.countries;
    const win = extractWeeklyWindow(weekly);
    if (!countriesMap || typeof countriesMap !== 'object' || Array.isArray(countriesMap) || !win) return null;

    const coverage = new Map();
    for (const date of win.dates) {
      for (const e of weekly.days[date].entries) {
        if (!e || !Array.isArray(e.iso3)) continue;
        for (const iso of new Set(e.iso3)) {
          if (iso === 'EUU' || (!ISO3_NAMES[iso] && !countriesMap[iso])) continue;
          let c = coverage.get(iso);
          if (!c) { c = { iso, articles: 0, threads: new Map() }; coverage.set(iso, c); }
          c.articles += 1;
          if (e.threadId) c.threads.set(e.threadId, (c.threads.get(e.threadId) || 0) + 1);
        }
      }
    }

    const now = Date.now();
    const bands = { high: [], elevated: [], moderate: [], low: [] };
    const others = [];
    const seen = new Set();

    for (const [iso, cov] of coverage.entries()) {
      if (cov.articles < 2 && !countriesMap[iso]) continue;
      seen.add(iso);
      const intel = countriesMap[iso] || null;
      const briefedName = typeof intel?.countryName === 'string' ? intel.countryName.trim() : '';
      const displayName = briefedName || ISO3_NAMES[iso] || iso;
      const arcCount = [...cov.threads.values()].filter((n) => n >= 2).length;
      const genMs = Date.parse(intel?.generatedAt);
      const ageDays = Number.isFinite(genMs) ? Math.max(0, now - genMs) / MS_DAY : Infinity;
      const activeBriefing = briefedName && ageDays < 30;
      const tierKey = activeBriefing ? tierKeyFromIntel(intel) : null;
      const row = { iso, briefedName, displayName, articles: cov.articles, arcCount, intel, older: ageDays >= COUNTRY_OLDER_AFTER_DAYS && ageDays < 30 };
      if (tierKey && bands[tierKey]) bands[tierKey].push(row);
      else if (cov.articles >= 2) others.push(row);
    }

    for (const [iso, intel] of Object.entries(countriesMap)) {
      if (seen.has(iso)) continue;
      const briefedName = typeof intel?.countryName === 'string' ? intel.countryName.trim() : '';
      const genMs = Date.parse(intel?.generatedAt);
      const ageDays = Number.isFinite(genMs) ? Math.max(0, now - genMs) / MS_DAY : Infinity;
      if (!briefedName || ageDays >= 30) continue;
      const tierKey = tierKeyFromIntel(intel);
      if (tierKey && bands[tierKey]) {
        bands[tierKey].push({ iso, briefedName, displayName: briefedName, articles: 0, arcCount: 0, intel, older: ageDays >= COUNTRY_OLDER_AFTER_DAYS });
      }
    }

    const scoreNum = (x) => (Number.isFinite(Number(x?.intel?.riskScore)) ? Number(x.intel.riskScore) : -1);
    for (const list of Object.values(bands)) list.sort((a, b) => scoreNum(b) - scoreNum(a) || b.articles - a.articles);
    others.sort((a, b) => b.articles - a.articles || a.displayName.localeCompare(b.displayName));

    const bandDefs = [
      ['high', 'High risk', 'High'],
      ['elevated', 'Elevated', 'Elevated'],
      ['moderate', 'Moderate', 'Moderate'],
      ['low', 'Low', 'Low'],
    ];
    const activeCount = Object.values(bands).reduce((s, l) => s + l.length, 0);
    if (!activeCount && !others.length) return null;

    const sections = bandDefs
      .filter(([k]) => bands[k].length > 0)
      .map(([k, label, word]) => {
        const items = bands[k].map((c) => {
          const score = Number.isFinite(Number(c.intel?.riskScore)) ? ` (${Number(c.intel.riskScore)}/100)` : '';
          const traj = c.intel?.trajectory ? ` · trajectory: ${c.intel.trajectory}` : '';
          const older = c.older ? ' · older briefing' : '';
          const headline = c.intel?.headline ? ` — ${c.intel.headline}` : '';
          const sig = c.intel?.riskSignals?.[0] ? ` · Watch signal: ${c.intel.riskSignals[0]}` : '';
          return `<li><p><strong>${countryLink(c.briefedName)}</strong> — 30-day coverage: ${c.articles} ${c.articles === 1 ? 'step' : 'steps'}, ${c.arcCount} story ${c.arcCount === 1 ? 'arc' : 'arcs'}</p>`
            + `<p><strong>Model judgment:</strong> Risk: ${escapeHtml(word)}${escapeHtml(score)}${escapeHtml(traj)}${escapeHtml(older)}${escapeHtml(headline)}${escapeHtml(sig)}</p></li>`;
        }).join('');
        return `<h2>${escapeHtml(`${label} (${bands[k].length})`)}</h2><ul>${items}</ul>`;
      });

    if (others.length) {
      const otherItems = others.map((c) => {
        const nameHtml = c.briefedName ? countryLink(c.briefedName) : escapeHtml(c.displayName);
        return `<li>${nameHtml} — 30-day coverage: ${c.articles} steps, ${c.arcCount} story ${c.arcCount === 1 ? 'arc' : 'arcs'}${c.briefedName ? ' (briefing over 30 days old)' : ''}</li>`;
      }).join('');
      sections.push(`<h2>Other countries in recent coverage (${others.length})</h2><ul>${otherItems}</ul>`);
    }

    const title = 'Countries — Global Risk & Coverage | Global Perspectives';
    const description = `${activeCount} countries with active intelligence briefings (updated within 30 days) and ${others.length} additional countries in recent 30-day coverage.`;
    return buildBotHtml({
      title,
      description,
      url: `${SITE_URL}/weekly/countries`,
      heading: 'Countries — Global Risk & Coverage',
      bodyHtml: `<p>${escapeHtml(description)} Coverage counts come from the 30-day story archive; risk tiers, scores, trajectories, and briefings are our AI model&#39;s judgment (briefings older than 30 days are moved out of the active risk tiers below).</p>${sections.join('')}`,
      ogType: 'website',
    });
  } catch (err) {
    return null;
  }
}

async function renderSitemapXml(env) {
  try {
    if (!(await viewsFresh(env))) return null;
    const [active, countriesView] = await Promise.all([viewJson('index/active.json', env), viewJson('index/countries.json', env)]);
    const countries = countriesView?.countries;
    if (!active || active.schemaVersion !== 1 || !Array.isArray(active.stories)
      || !countries || typeof countries !== 'object' || Array.isArray(countries)) {
      return null;
    }
    const countryPaths = Object.values(countries)
      .map((c) => (typeof c?.countryName === 'string' ? c.countryName.trim() : ''))
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => `/weekly/country/${encodeURIComponent(name)}`);
    const storyPaths = active.stories
      .filter((s) => s && !s.aliasOf && typeof s.threadId === 'string' && /^thread-[A-Za-z0-9_-]{1,200}$/.test(s.threadId) && Number(s.stepDays) >= 2)
      .map((s) => `/weekly/thread/${encodeURIComponent(s.threadId)}`);
    const urls = [...new Set([...SITEMAP_FIXED_PATHS, ...countryPaths, ...storyPaths])];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
      urls.map((u) => `  <url><loc>${escapeXml(`${SITE_URL}${u}`)}</loc></url>\n`).join('')}</urlset>\n`;
  } catch (err) {
    return null;
  }
}

const ACCURACY_UNLOCK_AT = 150;
const TRACK_RECORD_INTRO = "We keep score on ourselves. Every forecast is logged the moment it's made with dated, falsifiable triggers; "
  + 'every read that changes is corrected in the open with the event that moved it.';
const TRACK_RECORD_SCORED = 'Only the questions drawn into a weekly sample count toward the score; the others are published but not scored.';
const allFinite = (...values) => values.every(Number.isFinite);

async function renderTrackRecordPage(env) {
  try {
    if (!(await viewsFresh(env))) return null;
    const view = await viewJson('track-record.json', env);
    const c = view?.schemaVersion === 1 && view.legacy ? view.questions?.counts : null;
    if (!c || !allFinite(c.locked, c.resolved, c.yes, c.no, c.void, c.awaiting, c.pastDeadlineUnchecked)) return null;

    const s = view.questions.scoring;
    const accuracy = [];
    if (c.resolved < ACCURACY_UNLOCK_AT) {
      accuracy.push(`${c.resolved} resolved of ${ACCURACY_UNLOCK_AT} needed.`,
        `Accuracy score: not ready yet. It appears after ${ACCURACY_UNLOCK_AT} questions are resolved (now ${c.resolved}, void ${c.void}, open ${c.awaiting}, awaiting check ${c.pastDeadlineUnchecked}).`);
    } else if (s) {
      if (!allFinite(s.brier, s.n, s.baseRate, s.brierRef, s.skill, s.voidRate) || (s.ci && !allFinite(s.ci.lo, s.ci.hi))) return null;
      accuracy.push(`Brier score ${s.brier} across ${s.n} resolved questions; guessing the base rate (${Math.round(s.baseRate * 100)}% yes) every time scores ${s.brierRef}. `
        + `Skill ${s.skill}${s.ci ? ` (95% interval ${s.ci.lo} to ${s.ci.hi}, resampled by story)` : ''}. Voided: ${Math.round(s.voidRate * 1000) / 10}%.`);
    }
    const rows = [
      `Questions locked in samples: ${c.locked}`,
      `Resolved (${c.yes} happened, ${c.no} not reported): ${c.resolved}`,
      `Could not be checked (void): ${c.void}`,
      ...(Number.isFinite(c.voidRecordGap) ? [`Void — gap in our record: ${c.voidRecordGap}`] : []),
      `Open, deadline still ahead: ${c.awaiting}`,
      `Awaiting check, deadline passed: ${c.pastDeadlineUnchecked}`,
    ];
    const each = (tag, texts) => texts.map(t => `<${tag}>${escapeHtml(t)}</${tag}>`).join('');
    return buildBotHtml({
      title: 'Track Record | Global Perspectives', description: TRACK_RECORD_INTRO, url: `${SITE_URL}/track-record`, heading: 'Accountability', ogType: 'website',
      bodyHtml: `<p>${escapeHtml(TRACK_RECORD_INTRO)}</p><p>${escapeHtml(TRACK_RECORD_SCORED)}</p>${accuracy.length ? `<h2>Accuracy</h2>${each('p', accuracy)}` : ''}<h2>Forecast record</h2><ul>${each('li', rows)}</ul>`,
    });
  } catch (err) {
    return null;
  }
}

function legacyTarget(url) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/daily') return '/briefings?mode=read';
  if (path.startsWith('/daily/')) {
    const date = dateKeyOrNull(path.slice('/daily/'.length));
    return date ? `/briefings?mode=read&date=${date}` : '/briefings?mode=read';
  }
  if (path === '/weekly-brief') return '/briefings?mode=weekly';
  if (path === '/spider-demo') return '/weekly?view=web';
  if (path === '/map') return '/';
  if (path === '/weekly' && url.searchParams.get('section') === 'countries') return '/weekly/countries';
  if (path === '/analyze') {
    const first = (url.searchParams.get('stories') || '').split(',')[0].trim();
    return /^thread-[^/?#]+$/.test(first) ? `/weekly/thread/${encodeURIComponent(first)}` : '/weekly/countries';
  }
  return null;
}

function legacyRedirect(url) {
  const target = legacyTarget(url);
  if (!target) return null;
  const out = new URL(target, url.origin);
  const path = url.pathname.replace(/\/+$/, '');
  const dropped = path === '/weekly' ? 'section' : path === '/analyze' ? 'stories' : null;
  for (const [k, v] of url.searchParams) {
    if (k === dropped) continue;
    if (!out.searchParams.has(k)) out.searchParams.append(k, v);
  }
  return new Response(null, {
    status: 301,
    headers: { Location: out.toString(), 'Cache-Control': 'public, max-age=86400', 'X-Rendered-By': 'cf-worker-redirect' },
  });
}

function botHtmlResponse(html) {
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
      'X-Rendered-By': 'cf-worker-bot',
    },
  });
}

const APP_ROUTES = [
  '/', '/today', '/map', '/privacy', '/about', '/disclosures', '/contact', '/daily', '/daily/:dateKey', '/analyze', '/analyze/s/:id',
  '/membership', '/track-record', '/track-record/text', '/weekly-brief', '/briefings', '/board', '/board/:boardId', '/ops',
  '/breaking', '/breaking/:id', '/weekly', '/weekly/thread/:threadId', '/weekly/countries', '/weekly/country/:countryName',
  '/signin', '/auth/callback', '/account', '/whitepaper', '/spider-demo', '/__boom',
];
const APP_ROUTE_RES = APP_ROUTES.map((p) => new RegExp(`^${p.split('/').map((seg) => (seg.startsWith(':') ? '[^/]+' : seg)).join('/')}$`));
const isAppRoute = (pathname) => APP_ROUTE_RES.some((re) => re.test(pathname.replace(/\/+$/, '') || '/'));

const HASHED_ASSET = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$/;

async function forwardClientError(request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  if (DATA_CENTRE_ASNS.has(request.cf?.asn)) return new Response(null, { status: 204, headers });
  try {
    const upstream = await fetch(CLIENT_ERRORS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': request.headers.get('Content-Type') || 'application/json',
        'User-Agent': request.headers.get('User-Agent') || '',
      },
      body: await request.arrayBuffer(),
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...headers, 'Content-Type': upstream.headers.get('Content-Type') || 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'upstream' }), { status: 502, headers: { ...headers, 'Content-Type': 'application/json' } });
  }
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const userAgent = request.headers.get('User-Agent') || '';

    if (url.pathname.startsWith('/data/')) {
      const key = decodeURIComponent(url.pathname.slice('/data/'.length));
      const dataErr = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
      if (!DATA_ALLOWED.some((re) => re.test(key))) {
        return dataErr({ error: 'not found' }, 404);
      }
      const isMember = key.includes('.member.');
      if (isMember && !(await isMemberAuthorized(request, env))) {
        return dataErr({ error: 'unauthorized' }, 401);
      }
      try {
        const upstream = await s3Get(key, env);
        if (upstream.status === 404 || upstream.status === 403) {
          return dataErr({ error: 'not generated yet' }, 404);
        }
        if (!upstream.ok) {
          return dataErr({ error: 'upstream', status: upstream.status }, 502);
        }
        const cacheControl = isMember
          ? 'private, no-store'
          : 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
        return new Response(upstream.body, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': cacheControl,
            'Access-Control-Allow-Origin': '*',
            'X-Rendered-By': 'cf-worker-data',
            ...(upstream.headers.get('etag') ? { ETag: upstream.headers.get('etag') } : {}),
          },
        });
      } catch (err) {
        return dataErr({ error: 'fetch failed' }, 502);
      }
    }

    if (url.pathname === '/api/errors') return forwardClientError(request);

    if (url.pathname === '/rss' || url.pathname === '/rss/') {
      const upstream = await fetch(`${API_BASE}?action=rss`, {
        cf: { cacheTtl: 1800, cacheEverything: true },
      });
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          'Content-Type': 'application/rss+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=1800',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    if (request.method === 'GET' && url.pathname === '/sitemap.xml') {
      const xml = await renderSitemapXml(env);
      if (xml) {
        return new Response(xml, {
          status: 200,
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=1800',
            'X-Rendered-By': 'cf-worker-sitemap',
          },
        });
      }
    }

    if (request.method === 'GET') {
      const redirect = legacyRedirect(url);
      if (redirect) return redirect;
    }

    const skipPrerender = NO_PRERENDER.some((re) => re.test(url.pathname));
    if (isBotRequest(userAgent) && !skipPrerender) {
      if (url.pathname === '/') {
        return new Response(renderRootPage(), {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
            'X-Rendered-By': 'cf-worker-bot',
          },
        });
      }

      const threadMatch = url.pathname.match(/^\/weekly\/thread\/([^/]+)\/?$/);
      if (threadMatch) {
        const html = await renderThreadPage(decodeURIComponent(threadMatch[1]), env);
        if (html) return botHtmlResponse(html);
      }

      const countryMatch = url.pathname.match(/^\/weekly\/country\/([^/]+)\/?$/);
      if (countryMatch) {
        const html = await renderCountryPage(decodeURIComponent(countryMatch[1]), env);
        if (html) return botHtmlResponse(html);
      }

      if (/^\/weekly\/?$/.test(url.pathname)) {
        const html = await renderWeeklyPage(env);
        if (html) return botHtmlResponse(html);
      }

      if (/^\/weekly\/countries\/?$/.test(url.pathname)) {
        const html = await renderCountriesListPage(env);
        if (html) return botHtmlResponse(html);
      }

      if (/^\/briefings\/?$/.test(url.pathname)) {
        const html = await renderBriefingsPage(url.searchParams, env);
        if (html) return botHtmlResponse(html);
      }

      if (/^\/today\/?$/.test(url.pathname)) {
        const html = await renderTodayPage(env);
        if (html) return botHtmlResponse(html);
      }

      if (/^\/track-record\/?$/.test(url.pathname)) {
        const html = await renderTrackRecordPage(env);
        if (html) return botHtmlResponse(html);
      }
    }

    if (request.method === 'GET' && (url.pathname === '/blog' || url.pathname.startsWith('/blog/'))) {
      return fetch(request);
    }

    const lastSegment = url.pathname.split('/').pop() || '';
    const looksLikeAsset = lastSegment.includes('.');
    if (request.method === 'GET' && !looksLikeAsset) {
      const shellUrl = new URL('/index.html', url.origin);
      const shellRes = await fetch(shellUrl.toString(), request);
      if (shellRes.ok) {
        return new Response(shellRes.body, {
          status: isAppRoute(url.pathname) ? 200 : 404,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=0, must-revalidate',
            'X-Rendered-By': 'cf-worker-spa-fallback',
          },
        });
      }
    }

    const origin = await fetch(request);
    if (HASHED_ASSET.test(url.pathname) && origin.status === 200) {
      const asset = new Response(origin.body, origin);
      asset.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return asset;
    }
    return origin;
  },
};

export default {
  async fetch(request, env) {
    if (request.method !== 'HEAD') return worker.fetch(request, env);
    const res = await worker.fetch(new Request(request, { method: 'GET' }), env);
    await res.body?.cancel();
    return new Response(null, res);
  },
};
