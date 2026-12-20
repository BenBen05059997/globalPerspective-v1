'use strict';

const PROVIDERS = {
  deepseek: {
    url: () => process.env.GROK_API_URL || 'https://api.deepseek.com',
    key: () => process.env.XAI_API_KEY,
    noThinking: { thinking: { type: 'disabled' } },
  },
  anthropic: {
    format: 'anthropic',
    url: () => 'https://api.anthropic.com/v1/messages',
    key: () => process.env.ANTHROPIC_API_KEY,
    version: '2026-10-21',
    defaultMaxTokens: 4096,
    noThinking: (model) => ({ thinking: { type: /^claude-sonnet-5-5/.test(model) ? 'between_tools' : 'disabled' } }),
    jsonSystem: 'Reply with a single JSON value only: no code fences and no commentary before or after it.',
  },
  openrouter: {
    url: () => 'https://openrouter.ai/api/v1',
    key: () => process.env.OPENROUTER_API_KEY,
  },
  gemini: {
    noThinking: { extra_body: { google: { thinking_config: { thinking_budget: 0 } } } },
  },
  other: {},
};

function completionsUrl(url) {
  if (/\/chat\/completions\/?$/.test(url)) return url;
  return `${url.replace(/\/$/, '')}/chat/completions`;
}

function resolveProvider({ provider = 'deepseek', model }) {
  const m = typeof model === 'string' ? /^([a-z]+):(.+)$/.exec(model) : null;
  return m && PROVIDERS[m[1]] ? { provider: m[1], model: m[2] } : { provider, model };
}

function providerKey(model, { provider = 'deepseek', env = process.env } = {}) {
  const resolved = resolveProvider({ provider, model }).provider;
  const varName = resolved === 'anthropic' ? 'ANTHROPIC_API_KEY'
    : resolved === 'openrouter' ? 'OPENROUTER_API_KEY'
    : 'XAI_API_KEY';
  return { provider: resolved, varName, key: env[varName] || '' };
}

function buildRequest(opts) {
  const {
    system, user, messages, maxTokens, temperature, topP, json = false, thinking = false, url, apiKey, extraBody,
  } = opts;
  const { provider, model } = resolveProvider(opts);
  const p = PROVIDERS[provider];
  if (!p) throw new Error(`llm: unknown provider ${provider}`);
  const key = apiKey !== undefined ? apiKey : p.key && p.key();
  if (p.format === 'anthropic') {
    if (!key) throw new Error('llm: ANTHROPIC_API_KEY is not set');
    const msgs = messages || [{ role: 'user', content: user }];
    const sys = [
      ...(messages ? [] : [system]),
      ...msgs.filter((m) => m.role === 'system').map((m) => m.content),
      ...(json ? [p.jsonSystem] : []),
    ].filter((x) => x !== undefined && x !== '').join('\n\n');
    const body = { model, max_tokens: maxTokens !== undefined ? maxTokens : p.defaultMaxTokens };
    if (sys) body.system = sys;
    body.messages = msgs.filter((m) => m.role !== 'system');
    if (!thinking) Object.assign(body, p.noThinking(model));
    if (extraBody) Object.assign(body, extraBody);
    return {
      provider,
      model,
      url: p.url(),
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': p.version },
      body,
    };
  }
  const base = url || (p.url && p.url());
  if (!base) throw new Error(`llm: no url for provider ${provider}`);
  const msgs = messages || [
    ...(system !== undefined ? [{ role: 'system', content: system }] : []),
    { role: 'user', content: user },
  ];
  const body = { model, messages: msgs };
  if (maxTokens !== undefined) body.max_tokens = maxTokens;
  if (temperature !== undefined) body.temperature = temperature;
  if (topP !== undefined) body.top_p = topP;
  if (json) body.response_format = { type: 'json_object' };
  if (!thinking && p.noThinking) Object.assign(body, p.noThinking);
  if (extraBody) Object.assign(body, extraBody);
  return {
    provider,
    model,
    url: completionsUrl(base),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body,
  };
}

function messageText(data) {
  const c = data?.choices?.[0]?.message?.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  return '';
}

function readOpenAi(data) {
  return { content: messageText(data), usage: data.usage, finishReason: data.choices?.[0]?.finish_reason };
}

const ANTHROPIC_FINISH = { end_turn: 'stop', stop_sequence: 'stop', max_tokens: 'length', model_context_window_exceeded: 'length' };

function readAnthropic(data, json) {
  if (data.stop_reason === 'refusal') {
    const cat = data.stop_details?.category;
    const e = new Error(`LLM refusal${cat ? ` (${cat})` : ''}: the model declined this request`);
    e.stopReason = 'refusal';
    throw e;
  }
  const text = (Array.isArray(data.content) ? data.content : []).filter((b) => b?.type === 'text').map((b) => b.text || '').join('');
  const u = data.usage;
  const usage = u && {
    prompt_tokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
    completion_tokens: u.output_tokens || 0,
    ...(u.cache_read_input_tokens !== undefined ? { prompt_cache_hit_tokens: u.cache_read_input_tokens } : {}),
  };
  return { content: json ? jsonOnly(text) : text, usage, finishReason: ANTHROPIC_FINISH[data.stop_reason] || data.stop_reason };
}

function jsonOnly(text) {
  const s = stripCodeFence(text);
  try { JSON.parse(s); return text; } catch { /* look for a span */ }
  const i = s.search(/[{[]/);
  const j = i < 0 ? -1 : s.lastIndexOf(s[i] === '{' ? '}' : ']');
  if (j > i) {
    const span = s.slice(i, j + 1);
    try { JSON.parse(span); return span; } catch { /* not JSON */ }
  }
  return text;
}

function logUsage(step, model, usage, latencyMs) {
  console.log('[usage] ' + JSON.stringify({ fn: process.env.AWS_LAMBDA_FUNCTION_NAME, step, model, ...usage, latencyMs }));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_TIMEOUT_MS = 120000;

async function chat(opts) {
  const { step, timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1 } = opts;
  if (!step) throw new Error('llm: step is required');
  const req = buildRequest(opts);
  const { provider, model } = req;
  const init = { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) };
  const started = Date.now();
  const anthropic = PROVIDERS[provider].format === 'anthropic';
  const left = () => started + timeoutMs - Date.now();
  const roomFor = (waitMs) => left() - waitMs >= timeoutMs / 2;

  async function send() {
    for (let attempt = 0; ; attempt++) {
      let res;
      let err;
      try {
        res = await fetch(req.url, { ...init, signal: AbortSignal.timeout(Math.max(1, left())) });
      } catch (e) {
        err = e.name === 'TimeoutError' ? new Error(`LLM timeout after ${timeoutMs}ms`) : e;
      }
      const transient = err || res.status === 429 || res.status >= 500;
      const wait = 1000 * 2 ** attempt;
      if (transient && attempt < retries && roomFor(wait)) {
        console.warn(`[llm] ${step}: ${err ? err.message : `HTTP ${res.status}`}; retry ${attempt + 1}/${retries}`);
        await sleep(wait);
        continue;
      }
      if (err) throw err;
      let text;
      try {
        text = await res.text();
      } catch (e) {
        throw e.name === 'TimeoutError' ? new Error(`LLM timeout after ${timeoutMs}ms`) : e;
      }
      let data = null;
      try { data = JSON.parse(text); } catch { /* non-JSON body */ }
      if (!res.ok) {
        const e = new Error(`LLM ${res.status}: ${data?.error?.message || text.slice(0, 300)}`);
        e.status = res.status;
        throw e;
      }
      if (!data) throw new Error(`LLM non-JSON response: ${text.slice(0, 200)}`);
      const out = anthropic ? readAnthropic(data, opts.json) : readOpenAi(data);
      logUsage(step, model, out.usage, Date.now() - started);
      return { out, data };
    }
  }

  let { out, data } = await send();
  if (anthropic && opts.json && out.finishReason !== 'length' && !parses(out.content)) {
    if (roomFor(0)) {
      console.warn(`[llm] ${step}: unparseable JSON; retry`);
      ({ out, data } = await send());
    } else console.warn(`[llm] ${step}: unparseable JSON; no time left to ask again`);
  }
  return {
    content: out.content,
    model: data.model || model,
    usage: out.usage,
    finishReason: out.finishReason,
    latencyMs: Date.now() - started,
    raw: data,
  };
}

function failIfCutOff(r, item, detail = `${r.usage?.completion_tokens ?? '?'} tokens`) {
  if (r.finishReason !== 'length') return;
  const id = String(item ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || '-';
  console.warn(`[llm] cut-off job=${process.env.AWS_LAMBDA_FUNCTION_NAME || '-'} item=${id}`);
  throw Object.assign(new Error(`answer cut off at the token limit (${detail})`), { cutOff: true });
}

function parses(content) {
  try { JSON.parse(stripCodeFence(content)); return true; } catch { return false; }
}

function stripCodeFence(value, { trailingCommas = false } = {}) {
  if (typeof value !== 'string') return value;
  let s = value.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '');
  if (trailingCommas) s = s.replace(/,(\s*[\]}])/g, '$1');
  return s.trim();
}

function parseJsonContent(content) {
  return JSON.parse(stripCodeFence(content) || '{}');
}

function jsonText(text) {
  return stripCodeFence(jsonOnly(text));
}

module.exports = { chat, failIfCutOff, buildRequest, resolveProvider, providerKey, stripCodeFence, parseJsonContent, jsonText };
