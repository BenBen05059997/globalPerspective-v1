export const DEFAULT_ORIGINS = [
  'https://globalperspective.net',
  'https://www.globalperspective.net',
  'https://benben05059997.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

export function corsHeaders(origin, allowed = DEFAULT_ORIGINS) {
  const allow = origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin, Authorization',
  };
}
