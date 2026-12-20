#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ZONE_ID = '6d4c0f4dc951584468d1df02f4161d3b';
const DEFAULT_HOST = 'globalperspective.net';
const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';
const ROW_LIMIT = 10000;

export const VISITORS = [
  { name: 'ExaUser', group: 'assistant', pattern: /exauser/i },
  { name: 'Claude-User', group: 'assistant', pattern: /claude-user/i },
  { name: 'ChatGPT-User', group: 'assistant', pattern: /chatgpt-user/i },
  { name: 'Perplexity-User', group: 'assistant', pattern: /perplexity-user/i },
  { name: 'claude-web', group: 'assistant', pattern: /claude-web/i },
  { name: 'meta-externalfetcher', group: 'assistant', pattern: /meta-externalfetcher/i },
  { name: 'ExaSearchBot', group: 'crawler', pattern: /exasearchbot/i },
  { name: 'GPTBot', group: 'crawler', pattern: /gptbot/i },
  { name: 'bingbot', group: 'crawler', pattern: /bingbot/i },
  { name: 'Googlebot', group: 'crawler', pattern: /googlebot/i },
  { name: 'meta-externalagent', group: 'crawler', pattern: /meta-externalagent/i },
  { name: 'Applebot', group: 'crawler', pattern: /applebot/i },
  { name: 'Amazonbot', group: 'crawler', pattern: /amazonbot/i },
  { name: 'ClaudeBot', group: 'crawler', pattern: /claudebot/i },
  { name: 'meta-webindexer', group: 'crawler', pattern: /meta-webindexer/i },
  { name: 'PerplexityBot', group: 'crawler', pattern: /perplexitybot/i },
  { name: 'OAI-SearchBot', group: 'crawler', pattern: /oai-searchbot/i },
  { name: 'DuckAssistBot', group: 'crawler', pattern: /duckassistbot/i },
  { name: 'Claude-SearchBot', group: 'crawler', pattern: /claude-searchbot/i },
  { name: 'Google-Extended', group: 'crawler', pattern: /google-extended/i },
  { name: 'MistralAI', group: 'crawler', pattern: /mistralai/i },
  { name: 'CCBot', group: 'crawler', pattern: /ccbot/i },
  { name: 'Bytespider', group: 'crawler', pattern: /bytespider/i },
  { name: 'cohere-ai', group: 'crawler', pattern: /cohere-ai/i },
];

const DISCOVERY_PATHS = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt']);
const ASSET_PREFIXES = ['/assets/', '/cdn-cgi/', '/api/errors', '/favicon', '/manifest'];
const ASSET_EXACT = new Set(['/config.js', '/index.html', '/version.json']);
const STATIC_EXT_RE = /\.(?:js|mjs|css|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|eot|xml|json|txt)$/i;

export function matchVisitor(userAgent) {
  if (typeof userAgent !== 'string' || !userAgent) return null;
  for (const v of VISITORS) {
    if (v.pattern.test(userAgent)) return v;
  }
  return null;
}

export function classifyRequest(rawPath, status) {
  const cleanPath = String(rawPath || '/').split('?')[0];
  if (Number(status) === 404) return 'not_found';
  if (cleanPath.startsWith('/data/')) return 'data';
  if (DISCOVERY_PATHS.has(cleanPath) || cleanPath.startsWith('/.well-known/')) return 'discovery';
  if (ASSET_EXACT.has(cleanPath) || ASSET_PREFIXES.some((p) => cleanPath.startsWith(p))) return 'assets';
  if (cleanPath !== '/WHITEPAPER.md' && STATIC_EXT_RE.test(cleanPath)) return 'assets';
  return 'pages';
}

export function aggregateRows(rows) {
  const table = new Map(
    VISITORS.map((v) => [
      v.name,
      { visitor: v.name, group: v.group, pages: 0, data: 0, discovery: 0, not_found: 0, assets: 0, total: 0 },
    ]),
  );
  let totalEyeball = 0;
  for (const r of rows) {
    const n = Number(r.count) || 0;
    totalEyeball += n;
    const d = r.dimensions || {};
    const v = matchVisitor(d.userAgent);
    if (!v) continue;
    const bucket = classifyRequest(d.clientRequestPath, d.edgeResponseStatus);
    const entry = table.get(v.name);
    entry[bucket] += n;
    entry.total += n;
  }
  return { rows: [...table.values()], totalEyeball };
}

export function formatTsv({ windowStart, windowEnd, host = DEFAULT_HOST, totalEyeball, rows, note = '' }) {
  const lines = [
    `# window: ${windowStart} to ${windowEnd}`,
    `# host: ${host}`,
    `# source: cloudflare httpRequestsAdaptiveGroups (eyeball)`,
    `# total_eyeball_requests: ${totalEyeball}`,
  ];
  if (note) lines.push(`# note: ${note}`);
  lines.push('visitor\tgroup\tpages\tdata\tdiscovery\t404s\tassets\ttotal');
  for (const r of rows) {
    lines.push([r.visitor, r.group, r.pages, r.data, r.discovery, r.not_found, r.assets, r.total].join('\t'));
  }
  return `${lines.join('\n')}\n`;
}

export function parseWranglerToken(tomlText) {
  const tok = /^\s*oauth_token\s*=\s*"([^"]+)"/m.exec(tomlText);
  const exp = /^\s*expiration_time\s*=\s*"([^"]+)"/m.exec(tomlText);
  return {
    token: tok ? tok[1] : null,
    expiresAt: exp && Number.isFinite(Date.parse(exp[1])) ? Date.parse(exp[1]) : 0,
  };
}

function wranglerConfigPath() {
  const home = os.homedir();
  const candidates = [
    path.join(home, 'Library/Preferences/.wrangler/config/default.toml'),
    path.join(home, '.config/.wrangler/config/default.toml'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function refreshWranglerToken() {
  try {
    execFileSync('wrangler', ['whoami'], { stdio: 'ignore', timeout: 20000 });
    return;
  } catch { /* fallback to npx */ }
  execFileSync('npx', ['--no-install', 'wrangler', 'whoami'], { stdio: 'ignore', timeout: 30000 });
}

function readToken({ allowRefresh = true } = {}) {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  const cfgPath = wranglerConfigPath();
  if (!cfgPath) throw new Error('No CLOUDFLARE_API_TOKEN and no local Wrangler OAuth config found');
  const parsed = parseWranglerToken(fs.readFileSync(cfgPath, 'utf8'));
  if (parsed.token && (!parsed.expiresAt || parsed.expiresAt > Date.now() + 60000)) return parsed.token;
  if (!allowRefresh) throw new Error('Wrangler OAuth token is expired');
  refreshWranglerToken();
  const refreshed = parseWranglerToken(fs.readFileSync(cfgPath, 'utf8'));
  if (!refreshed.token) throw new Error('Wrangler OAuth token missing after refresh');
  return refreshed.token;
}

const QUERY = `query AiVisits($zoneTag: string!, $since: Time!, $until: Time!, $host: string!, $limit: Int!) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequestsAdaptiveGroups(
        limit: $limit,
        filter: {
          datetime_geq: $since,
          datetime_lt: $until,
          requestSource: "eyeball",
          clientRequestHTTPHost: $host
        }
      ) {
        count
        dimensions {
          userAgent
          clientRequestPath
          edgeResponseStatus
        }
      }
    }
  }
}`;

async function queryRange({ token, zoneId, host, since, until }) {
  const res = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: QUERY,
      variables: { zoneTag: zoneId, since, until, host, limit: ROW_LIMIT },
    }),
  });
  if (res.status === 401 || res.status === 403) {
    const err = new Error(`Cloudflare GraphQL auth error: HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  if (!res.ok) throw new Error(`Cloudflare GraphQL HTTP ${res.status}`);
  const body = await res.json();
  if (Array.isArray(body.errors) && body.errors.length) {
    throw new Error(`Cloudflare GraphQL error: ${body.errors.map((e) => e.message).join('; ')}`);
  }
  const groups = body?.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
  if (!Array.isArray(groups)) throw new Error('Cloudflare GraphQL returned no zone data');
  if (groups.length >= ROW_LIMIT) {
    const startMs = Date.parse(since);
    const endMs = Date.parse(until);
    if (endMs - startMs > 60000) {
      const midIso = new Date(Math.floor((startMs + endMs) / 2)).toISOString();
      const left = await queryRange({ token, zoneId, host, since, until: midIso });
      const right = await queryRange({ token, zoneId, host, since: midIso, until });
      return [...left, ...right];
    }
  }
  return groups;
}

function addUtcDays(day, delta) {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function resolveMainRepoRoot() {
  try {
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim();
    const absCommon = path.resolve(common);
    if (path.basename(absCommon) === '.git') return path.dirname(absCommon);
  } catch { /* fallback to relative */ }
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

function parseArgs(argv) {
  const args = { date: null, today: false, from: null, to: null, out: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date') args.date = argv[++i];
    else if (a === '--today') args.today = true;
    else if (a === '--from') args.from = argv[++i];
    else if (a === '--to') args.to = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--dry-run') args.dryRun = true;
    else throw new Error(`Unknown flag: ${a}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const now = new Date();
  const todayUtc = now.toISOString().slice(0, 10);
  let since;
  let until;
  let label;
  let note = '';

  if (args.from && args.to) {
    since = args.from;
    until = args.to;
    label = `${since.slice(0, 10)}_to_${until.slice(0, 10)}`;
  } else if (args.today) {
    since = `${todayUtc}T00:00:00.000Z`;
    until = now.toISOString();
    label = todayUtc;
    note = 'partial UTC day';
  } else {
    const day = args.date || addUtcDays(todayUtc, -1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Invalid --date: ${day}`);
    since = `${day}T00:00:00.000Z`;
    until = `${addUtcDays(day, 1)}T00:00:00.000Z`;
    label = day;
  }

  const zoneId = process.env.CF_ZONE_ID || DEFAULT_ZONE_ID;
  const host = process.env.CF_HOST || DEFAULT_HOST;
  let token = readToken();
  let rawRows;
  try {
    rawRows = await queryRange({ token, zoneId, host, since, until });
  } catch (err) {
    if ((err.status === 401 || err.status === 403) && !process.env.CLOUDFLARE_API_TOKEN) {
      refreshWranglerToken();
      token = readToken({ allowRefresh: false });
      rawRows = await queryRange({ token, zoneId, host, since, until });
    } else {
      throw err;
    }
  }

  const { rows, totalEyeball } = aggregateRows(rawRows);
  const tsv = formatTsv({ windowStart: since, windowEnd: until, host, totalEyeball, rows, note });

  if (args.dryRun) {
    process.stdout.write(tsv);
    return;
  }

  const outPath = args.out
    ? path.resolve(args.out)
    : path.join(resolveMainRepoRoot(), '.board/ai-access/visits', `${label}.tsv`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, tsv, 'utf8');
  console.log(`Wrote ${outPath} (${totalEyeball} eyeball requests)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
