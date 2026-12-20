'use strict';

const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-northeast-1';
const BUCKET = process.env.WORLD_BUCKET || 'globalperspective-world-280362093938';

const KEYS = {
  health: 'record/views/health.json',
  ops: 'monitoring/ops.json',
  manifest: 'record/views/manifest.json',
  heartbeat: 'record/views/health/settle-tick.json',
  world: 'world/latest.json',
  storyIndex: 'record/views/index/all.json',
  mergesPrefix: 'situations/merges/',
  healPrefix: 'monitoring/heal/',
};

const CONFIG = {
  days: 14,
  retainOpsDays: 62,
  closeAfterUtcHour: 1,
  entries: { thin: 20, normalLow: 25, normalHigh: 47 },
  viewsStaleHours: 9,
  situations: { thinAfterHours: 2, failedAfterHours: 6 },
  resolver: { functionName: 'newsPredictionResolver' },
  errors: { thinAt: 1, failedAt: 5 },
  compare: { thinAt: 1, failedAt: Infinity },
  compareFunctions: ['newsThreadAnalysis', 'newsSystemsAnalysis', 'newsCountryIntelligence', 'newsDriftCorrector', 'newsWeeklyBrief', 'newsAgent', 'newsEmailSender'],
  logGroupPrefix: '/aws/lambda/news',
  metricPrefix: 'news',
  queryMaxWaitMs: 60000,
  queryPollMs: 1000,
  units: {
    entry: { label: 'per story entry', fn: ['newsAgent'], steps: ['summary', 'trace_cause'], count: 'entry' },
    forecast: { label: 'per forecast question', fn: ['newsAgent'], steps: ['forecast'], count: 'forecast_drawn' },
    countryNote: { label: 'per country briefing', fn: ['newsCountryIntelligence'], steps: null, count: 'country_notes' },
    dailyBrief: { label: 'per daily brief', fn: null, steps: ['daily_brief'], count: 'daily_brief' },
  },
  weeklyReview: { fn: ['newsRecordReview'] },
};

const READERS = {
  accountId: process.env.CF_ACCOUNT_ID || '45efe64168fc55da3937e2c01b1ca43a',
  siteHost: 'globalperspective.net',
  graphqlUrl: 'https://api.cloudflare.com/client/v4/graphql',
  topN: 10,
  rowLimit: 10000,
  ...require('./pageFamilies.json'),
  lambdaFeatures: {
    newsAnalyze: ['analysis-studio'],
    newsBoard: ['board'],
    newsBreakingAlert: ['breaking'],
    newsCountryFactsUpdater: ['countries'],
    newsCountryIntelligence: ['countries', 'map'],
    newsDriftCorrector: ['countries', 'account', 'analysis-studio'],
    newsEmailSender: ['briefings', 'breaking', 'account'],
    newsGdacsIngest: ['map'],
    newsIngest: ['home', 'threads', 'map'],
    newsPolarBilling: ['account'],
    newsDailyBrief: ['briefings'],
    newsPredictionResolver: ['track-record'],
    newsAgent: ['home', 'threads', 'map', 'countries', 'analysis-studio', 'briefings', 'track-record'],
    newsRecommend: ['account', 'breaking'],
    newsSavedItems: ['account'],
    newsReadApi: ['home', 'threads', 'map', 'countries', 'briefings', 'analysis-studio', 'track-record', 'account'],
    newsSharedAnalysis: ['analysis-studio'],
    newsSituationIngest: ['map'],
    newsSituationTracker: ['map', 'threads'],
    newsStoryRecord: ['board', 'threads'],
    newsRecordReview: ['threads'],
    newsSystemsAnalysis: ['countries', 'threads'],
    newsThreadAnalysis: ['threads', 'map', 'analysis-studio'],
    newsWeeklyBrief: ['briefings'],
  },
  tables: { users: 'GlobalPerspectiveUserTable', saved: 'GlobalPerspectiveSavedItems', shares: 'GlobalPerspectiveShares' },
};

const QUALITY = {
  examples: 5,
  selfReference: String.raw`\b(?:according to the (?:provided |given |available )?(?:articles?|sources?|snippets?)|the (?:provided |given |available )?(?:snippets?|sources?)|the headlines?)\b`,
  coverageDays: 14,
  auditGroup: '/aws/lambda/newsSourceAudit',
  auditWindowDays: 7,
  auditMaxWaitMs: 30000,
  errorsTable: 'GlobalPerspectiveClientErrors',
  errorsBaselineDays: 14,
  errorsTopPages: 8,
};

const HEAL = {
  mode: process.env.HEAL || 'off',
  lookbackDays: 2,
  agentFromMin: 21 * 60,
  agentToMin: 23 * 60,
  quiet: [[4 * 60 + 10, 4 * 60 + 55], [12 * 60 + 10, 12 * 60 + 55], [20 * 60 + 10, 20 * 60 + 55], [23 * 60 + 40, 10]],
  inflightMin: 20,
  recoverFromMin: 30,
  recoverUntilHours: 48,
  recoverAttempts: 3,
  recordAttempts: 2,
  minArticles: 300,
  functions: { agent: 'newsAgent', ingest: 'newsIngest', record: 'newsStoryRecord', recover: 'newsRecover' },
  stagingTable: 'NewsCache',
};

const STAGES = [
  { id: 'ingest', label: 'Ingest ran' },
  { id: 'agent', label: 'Agent wrote the archive' },
  { id: 'record', label: 'Record run' },
  { id: 'views', label: 'Views refreshed' },
  { id: 'resolver', label: 'Resolver' },
  { id: 'situations', label: 'Situations' },
  { id: 'briefs', label: 'Briefs' },
  { id: 'errors', label: 'Lambda errors' },
  { id: 'compare', label: 'Compare switches' },
];

module.exports = { REGION, BUCKET, KEYS, CONFIG, STAGES, READERS, QUALITY, HEAL };
