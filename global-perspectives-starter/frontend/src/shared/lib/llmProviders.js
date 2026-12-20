const PROVIDERS = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    type: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    keyHint: 'sk-…',
    models: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'],
    modelLabels: {
      'deepseek-v4-flash': 'DeepSeek V4 Flash — fast',
      'deepseek-v4-pro': 'DeepSeek V4 Pro — strongest (best for analysis)',
      'deepseek-chat': 'deepseek-chat (legacy → V4 Flash, retires Jul 24 2026)',
      'deepseek-reasoner': 'deepseek-reasoner (legacy → V4 Flash thinking, retires Jul 24 2026)',
    },
    extraBody: { thinking: { type: 'disabled' } },
  },
  {
    id: 'perplexity',
    label: 'Perplexity (built-in web search)',
    type: 'openai',
    baseUrl: 'https://api.perplexity.ai',
    keyHint: 'pplx-…',
    models: ['sonar-pro', 'sonar', 'sonar-reasoning-pro', 'sonar-deep-research'],
    webSearch: 'always',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyHint: 'sk-…',
    models: ['gpt-5.6', 'gpt-5.6-terra', 'gpt-5.6-luna'],
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    type: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyHint: 'AIza…',
    models: ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'],
  },
  {
    id: 'qwen',
    label: 'Alibaba Qwen',
    type: 'openai',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    keyHint: 'sk-… (workspace keys: sk-ws-…)',
    models: ['qwen3.7-max', 'qwen3-max', 'qwen3.7-plus'],
    allowBaseUrlOverride: true,
    modelLabels: {
      'qwen3.7-max': 'Qwen3.7-Max — flagship (strongest for analysis)',
      'qwen3-max': 'Qwen3-Max — prior-gen flagship',
      'qwen3.7-plus': 'Qwen3.7-Plus — low-cost',
    },
    extraBody: { enable_thinking: false },
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    keyHint: 'sk-ant-…',
    models: ['claude-sonnet-5', 'claude-opus-4-8', 'claude-haiku-4-5-20251001', 'claude-fable-5'],
    webSearch: 'tool',
  },
];

export function getProvider(id) {
  return PROVIDERS.find((p) => p.id === id) || null;
}
