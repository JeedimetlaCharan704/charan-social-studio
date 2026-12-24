import { decrypt } from '@/lib/crypto';
import { getSafetySettings, recordAudit } from '@/lib/safety';

export type CommentIntent = 'LINK' | 'PRICE' | 'DETAILS' | 'GREETING' | 'SPAM' | 'OTHER';

export interface ClassificationResult {
  intent: CommentIntent;
  confidence: number;
  provider: 'xai' | 'groq' | 'rules';
  model: string;
  reason: string;
}

const VALID_INTENTS: CommentIntent[] = [
  'LINK',
  'PRICE',
  'DETAILS',
  'GREETING',
  'SPAM',
  'OTHER',
];

/**
 * Deterministic rule-based classifier used as instant fallback when no AI key is configured
 * or if the AI provider times out/errors.
 */
export function classifyWithRules(text: string): ClassificationResult {
  const normalized = text.trim().toLowerCase();
  if (!normalized) {
    return {
      intent: 'OTHER',
      confidence: 0.5,
      provider: 'rules',
      model: 'deterministic-rules',
      reason: 'Empty comment',
    };
  }

  const spamPatterns = [
    /dm me for promo/i,
    /crypto.*profit/i,
    /whatsapp.*\+\d+/i,
    /earn \$\d+/i,
    /follow back fast/i,
    /check my bio for free/i,
  ];
  if (spamPatterns.some((re) => re.test(normalized))) {
    return {
      intent: 'SPAM',
      confidence: 0.9,
      provider: 'rules',
      model: 'deterministic-rules',
      reason: 'Matched spam signature',
    };
  }

  if (
    /\b(link|url|register|registration|apply|send|google|form|resource|template|code|github|repo|notes|pdf|guide|access)\b/i.test(
      normalized
    )
  ) {
    return {
      intent: 'LINK',
      confidence: 0.85,
      provider: 'rules',
      model: 'deterministic-rules',
      reason: 'Matched resource/link intent keywords',
    };
  }

  if (/\b(price|cost|fee|fees|how much|paid|free|charge|pricing|rupees|inr|usd|\$)\b/i.test(normalized)) {
    return {
      intent: 'PRICE',
      confidence: 0.85,
      provider: 'rules',
      model: 'deterministic-rules',
      reason: 'Matched pricing inquiry keywords',
    };
  }

  if (/\b(detail|details|info|information|how|when|where|eligibility|explain|what is|tell me more)\b/i.test(normalized)) {
    return {
      intent: 'DETAILS',
      confidence: 0.82,
      provider: 'rules',
      model: 'deterministic-rules',
      reason: 'Matched information request keywords',
    };
  }

  if (/^((hi+|hey+|hello+|bro+|bhai+|yo+|namaste|gm|good morning|nice|fire|awesome|super|sir|mate|🔥+|❤️+|🙌+)[\s!.,]*){1,4}$/i.test(normalized)) {
    return {
      intent: 'GREETING',
      confidence: 0.8,
      provider: 'rules',
      model: 'deterministic-rules',
      reason: 'Matched greeting/reaction pattern',
    };
  }

  return {
    intent: 'OTHER',
    confidence: 0.55,
    provider: 'rules',
    model: 'deterministic-rules',
    reason: 'No specific rule matched',
  };
}

function resolveAiCredentials(settings: {
  ai_provider: string;
  ai_model: string;
  encrypted_ai_api_key: string | null;
}): {
  provider: 'xai' | 'groq' | 'rules';
  apiKey: string | null;
  endpoint: string;
  model: string;
} {
  let apiKey: string | null = null;
  if (settings.encrypted_ai_api_key) {
    try {
      apiKey = decrypt(settings.encrypted_ai_api_key);
    } catch {
      apiKey = null;
    }
  }

  if (!apiKey) {
    const envXai = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
    const envGroq = process.env.GROQ_API_KEY;
    if (envXai && envXai.length > 15) {
      apiKey = envXai;
    } else if (envGroq && envGroq.length > 15) {
      apiKey = envGroq;
    }
  }

  if (!apiKey || settings.ai_provider === 'rules') {
    return {
      provider: 'rules',
      apiKey: null,
      endpoint: '',
      model: 'deterministic-rules',
    };
  }

  const isGroq =
    apiKey.startsWith('gsk_') || settings.ai_provider === 'groq';

  if (isGroq) {
    return {
      provider: 'groq',
      apiKey,
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      model:
        settings.ai_model && !settings.ai_model.startsWith('grok')
          ? settings.ai_model
          : process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
    };
  }

  return {
    provider: 'xai',
    apiKey,
    endpoint: 'https://api.x.ai/v1/chat/completions',
    model: settings.ai_model || process.env.XAI_MODEL || 'grok-3-mini',
  };
}

/**
 * Classifies an Instagram comment or DM using Grok (xAI) or Groq, falling back cleanly
 * to deterministic rules. Only returns structured intent categories — never generates raw DMs.
 */
export async function classifyCommentIntent(
  text: string
): Promise<ClassificationResult> {
  const settings = await getSafetySettings();
  const resolved = resolveAiCredentials(settings);

  if (resolved.provider === 'rules' || !resolved.apiKey) {
    return classifyWithRules(text);
  }

  try {
    const res = await fetch(resolved.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resolved.apiKey}`,
      },
      body: JSON.stringify({
        model: resolved.model,
        temperature: 0,
        max_tokens: 120,
        messages: [
          {
            role: 'system',
            content:
              'Classify the Instagram comment/DM into exactly one intent: LINK, PRICE, DETAILS, GREETING, SPAM, or OTHER. Return ONLY JSON: {"intent":"LINK|PRICE|DETAILS|GREETING|SPAM|OTHER","confidence":0.0-1.0,"reason":"short reason"}. Never output conversational text.',
          },
          {
            role: 'user',
            content: text.slice(0, 500),
          },
        ],
      }),
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      const errBody = await res.text();
      await recordAudit('ai', 'warn', 'AI provider returned non-200; using rule fallback', {
        provider: resolved.provider,
        status: res.status,
        snippet: errBody.slice(0, 180),
      });
      return classifyWithRules(text);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content?.trim() || '';
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as {
      intent?: string;
      confidence?: number;
      reason?: string;
    };

    const intentCandidate = String(parsed.intent || '').toUpperCase() as CommentIntent;
    const intent = VALID_INTENTS.includes(intentCandidate)
      ? intentCandidate
      : classifyWithRules(text).intent;

    return {
      intent,
      confidence:
        typeof parsed.confidence === 'number'
          ? Math.min(1, Math.max(0, parsed.confidence))
          : 0.85,
      provider: resolved.provider,
      model: resolved.model,
      reason: String(parsed.reason || 'Classified by AI'),
    };
  } catch (err) {
    await recordAudit('ai', 'warn', 'AI classification error; using rule fallback', {
      provider: resolved.provider,
      error: err instanceof Error ? err.message : String(err),
    });
    return classifyWithRules(text);
  }
}
