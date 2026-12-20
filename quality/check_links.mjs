import { run, isMain } from './ratchet.mjs';

export const ROUTES = [
  '/weekly/thread', '/weekly/country', '/track-record', '/daily', '/weekly-brief', '/briefings', '/analyze', '/today',
  '/?focus', '/?story', '/?country',
];

const ALLOWED = new Set(['shared/lib/links.js', 'app/App.jsx', 'app/LegacyRedirects.jsx', 'backend/shared/src/links.js']);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = ROUTES.map((r) => [r, new RegExp(`(?:(?<![\\w.\\-/])|(?<=globalperspective\\.net))${escape(r)}(?![\\w-])`, 'g')]);

export function stripJsComments(text) {
  return text
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => (m.includes('\n') || /^\/\*\*?\s/.test(m) ? '' : m))
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .map((line) => line.replace(/\s\/\/\s.*$/, ''))
    .join('\n');
}

export function countRoutes(text, file = '') {
  if (file.endsWith('.css')) return {};
  const code = stripJsComments(text);
  return Object.fromEntries(PATTERNS.map(([r, re]) => [r, (code.match(re) || []).length]));
}

export const skipAllowed = (rel) => ALLOWED.has(rel) || /(^|\/)(test|tests|__tests__)\//.test(rel) || /(^|\/)test-[^/]*$/.test(rel);

if (isMain(import.meta.url)) {
  process.exitCode = run({
    name: 'links',
    title: 'hand-built page addresses',
    count: countRoutes,
    skip: skipAllowed,
    dirs: ['backend'],
    note: 'Per-file count of hand-built route strings outside shared/lib/links.js and backend/shared/src/links.js (see quality/check_links.mjs). Counts may only fall; lower them with --lower after switching a caller to links.js.',
    advice: 'build the address with storyHref / countryHref / mapHref / briefingHref / forecastHref / todayHref (or <EntityLink>) from shared/lib/links.js; emails use backend/shared/src/links.js',
  });
}
