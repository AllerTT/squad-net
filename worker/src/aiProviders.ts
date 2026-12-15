export type AiProviderName = 'gemini' | 'groq' | 'openrouter';

export interface AiEnv {
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  STEAM_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  CLOUDFLARE_TURN_KEY_ID?: string;
  CLOUDFLARE_TURN_API_TOKEN?: string;
}

export interface AiRequest {
  prompt: string;
  systemPrompt?: string;
  jsonMode?: boolean;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface AiResult {
  text: string;
  provider: AiProviderName;
}

const GEMINI_MODELS = [
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-flash-latest',
  'gemma-3-27b-it',
];

async function callGemini(
  req: AiRequest,
  apiKey: string,
  fetchFn: typeof fetch,
): Promise<string> {
  const fullPrompt = req.systemPrompt
    ? `${req.systemPrompt}\n\n${req.prompt}`
    : req.prompt;

  let lastStatus = 0;
  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const isGemma = model.startsWith('gemma-');
    const parts: Array<Record<string, unknown>> = [{ text: fullPrompt }];
    if (req.imageBase64) {
      parts.push({
        inlineData: {
          mimeType: req.imageMimeType || 'image/jpeg',
          data: req.imageBase64,
        },
      });
    }

    const response = await fetchFn(url, {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig:
          req.jsonMode && !isGemma
            ? { responseMimeType: 'application/json', temperature: 0.7 }
            : { temperature: 0.7 },
      }),
    });

    if (!response.ok) {
      lastStatus = response.status;
      if ([404, 429, 500, 502, 503, 504].includes(response.status)) {
        continue;
      }
      throw new Error(`Gemini HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) {
      return text;
    }
  }

  throw new Error(lastStatus ? `Gemini HTTP ${lastStatus}` : 'Gemini returned empty text');
}

async function callOpenAiCompatible(
  url: string,
  apiKey: string,
  model: string,
  req: AiRequest,
  fetchFn: typeof fetch,
  extraHeaders?: Record<string, string>,
): Promise<string> {
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (req.systemPrompt) {
    messages.push({ role: 'system', content: req.systemPrompt });
  }
  messages.push({ role: 'user', content: req.prompt });

  const response = await fetchFn(url, {
    method: 'POST',
    signal: AbortSignal.timeout(12000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    throw new Error(`${model} HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`${model} returned empty text`);
  }
  return text;
}

/**
 * Calls free-tier AI providers sequentially in strict order:
 * Gemini -> Groq -> OpenRouter (:free).
 */
export async function callFreeAiWithFallback(
  req: AiRequest,
  env: AiEnv,
  fetchFn: typeof fetch = fetch,
): Promise<AiResult> {
  const attempts: Array<{
    name: AiProviderName;
    key?: string;
    run: (key: string) => Promise<string>;
  }> = [
    {
      name: 'gemini',
      key: env.GEMINI_API_KEY,
      run: (key) => callGemini(req, key, fetchFn),
    },
    {
      name: 'groq',
      key: env.GROQ_API_KEY,
      run: (key) =>
        callOpenAiCompatible(
          'https://api.groq.com/openai/v1/chat/completions',
          key,
          'llama-3.3-70b-versatile',
          req,
          fetchFn,
        ),
    },
    {
      name: 'openrouter',
      key: env.OPENROUTER_API_KEY,
      run: (key) =>
        callOpenAiCompatible(
          'https://openrouter.ai/api/v1/chat/completions',
          key,
          'meta-llama/llama-3.3-70b-instruct:free',
          req,
          fetchFn,
          {
            'HTTP-Referer': 'https://squad-net.app',
            'X-Title': 'SQUAD_NET',
          },
        ),
    },
  ];

  const errors: string[] = [];

  for (const provider of attempts) {
    const apiKey = provider.key?.trim();
    if (!apiKey) {
      errors.push(`${provider.name}: ключ не настроен`);
      continue;
    }

    try {
      const text = await provider.run(apiKey);
      return { text, provider: provider.name };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${provider.name}: ${msg}`);
    }
  }

  throw new Error(
    `Все бесплатные ИИ-провайдеры временно недоступны. Попробуйте позже (${errors.join('; ')})`,
  );
}
