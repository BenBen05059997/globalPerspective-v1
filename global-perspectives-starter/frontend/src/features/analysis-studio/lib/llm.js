import { getProvider } from '../../../shared/lib/llmProviders.js';

export function openAIUsage(body, fallbackModel) {
  const u = body?.usage;
  const inputTokens = u?.prompt_tokens ?? null;
  const outputTokens = u?.completion_tokens ?? null;
  if (inputTokens == null && outputTokens == null) return null;
  return { inputTokens, outputTokens, model: body?.model || fallbackModel || null };
}

export function anthropicUsage(body, fallbackModel) {
  const u = body?.usage;
  const inputTokens = u?.input_tokens ?? null;
  const outputTokens = u?.output_tokens ?? null;
  if (inputTokens == null && outputTokens == null) return null;
  return { inputTokens, outputTokens, model: body?.model || fallbackModel || null };
}

function openAIWebSources(body) {
  if (Array.isArray(body?.search_results) && body.search_results.length) {
    return body.search_results
      .map((r) => ({ title: r.title || r.url, url: r.url }))
      .filter((r) => r.url);
  }
  if (Array.isArray(body?.citations) && body.citations.length) {
    return body.citations.filter(Boolean).map((u) => ({ title: u, url: u }));
  }
  return [];
}

async function runOpenAICompat(provider, { model, apiKey, system, user, maxTokens, temperature, baseUrl }) {
  const base = baseUrl || provider.baseUrl;
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      ...(provider.extraBody || {}),
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = body?.error?.message || body?.message || JSON.stringify(body) || res.statusText;
    throw new Error(`${provider.label} ${res.status}: ${msg}`);
  }
  const text = body?.choices?.[0]?.message?.content;
  if (!text) throw new Error(`${provider.label}: empty response`);
  return { text, webSources: openAIWebSources(body), usage: openAIUsage(body, model) };
}

async function runAnthropic(provider, { model, apiKey, system, user, maxTokens, temperature, webResearch }) {
  const payload = {
    model,
    max_tokens: maxTokens,
    temperature,
    system,
    messages: [{ role: 'user', content: user }],
  };
  if (webResearch) {
    payload.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }];
  }
  const res = await fetch(`${provider.baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = body?.error?.message || body?.message || JSON.stringify(body) || res.statusText;
    throw new Error(`${provider.label} ${res.status}: ${msg}`);
  }
  const blocks = Array.isArray(body?.content) ? body.content : [];
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  if (!text) throw new Error(`${provider.label}: empty response`);
  const webSources = [];
  const seen = new Set();
  for (const b of blocks) {
    for (const c of b.citations || []) {
      if (c.url && !seen.has(c.url)) {
        seen.add(c.url);
        webSources.push({ title: c.title || c.url, url: c.url });
      }
    }
  }
  return { text, webSources, usage: anthropicUsage(body, model) };
}

export async function runChat({ provider, model, apiKey, system, user, maxTokens = 1600, temperature = 0.3, webResearch = false, baseUrl }) {
  const p = getProvider(provider);
  if (!p) throw new Error(`Unknown provider: ${provider}`);
  if (!apiKey) throw new Error('No API key set');
  if (webResearch && !p.webSearch) {
    throw new Error(`${p.label} cannot search the web from its API. Pick Perplexity or Anthropic for Deep research.`);
  }
  const args = { model, apiKey, system, user, maxTokens, temperature, webResearch, baseUrl };
  return p.type === 'anthropic' ? runAnthropic(p, args) : runOpenAICompat(p, args);
}
