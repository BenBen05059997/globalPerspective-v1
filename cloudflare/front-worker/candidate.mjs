import baseline from './baseline/worker2.mjs';

const CANDIDATE_HOST = 'next.globalperspective.net';
const NOINDEX = 'noindex';

function withNoindex(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', NOINDEX);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isBlogPath(pathname) {
  return pathname === '/blog' || pathname.startsWith('/blog/');
}

function candidateError() {
  return new Response('Candidate Worker error', {
    status: 502,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': NOINDEX,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.hostname !== CANDIDATE_HOST) {
      return baseline.fetch(request, env, ctx);
    }

    try {
      if (isBlogPath(url.pathname) && (request.method === 'GET' || request.method === 'HEAD')) {
        return withNoindex(await fetch(request));
      }

      return withNoindex(await baseline.fetch(request, env, ctx));
    } catch (_error) {
      return candidateError();
    }
  },
};
