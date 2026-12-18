type AiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type ProviderName = "gemini" | "groq" | "openai";
type ProviderResult = { answer: string; provider: ProviderName; model: string };
type ProviderConfig = { name: ProviderName; key: string; model: string };

const cooldownUntil = new Map<ProviderName, number>();
const DEFAULT_ORDER: ProviderName[] = ["gemini", "groq", "openai"];
const GROQ_SAFE_MODEL = "openai/gpt-oss-20b";
const LEGACY_GROQ_MODEL = "llama-3.3-70b-versatile";
const REQUEST_TIMEOUT_MS = 25_000;

function configuredProviders(): ProviderConfig[] {
  const keys: Record<ProviderName, string | undefined> = {
    gemini: process.env.GEMINI_API_KEY,
    groq: process.env.GROQ_API_KEY,
    openai: process.env.OPENAI_API_KEY,
  };
  const models: Record<ProviderName, string> = {
    gemini: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
    groq: process.env.GROQ_MODEL && process.env.GROQ_MODEL !== LEGACY_GROQ_MODEL
      ? process.env.GROQ_MODEL
      : GROQ_SAFE_MODEL,
    openai: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
  };
  const requestedOrder = (process.env.AI_PROVIDER_ORDER ?? DEFAULT_ORDER.join(","))
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter((value): value is ProviderName => value === "gemini" || value === "groq" || value === "openai");
  const order = [...new Set(requestedOrder)];
  return order.flatMap((name) => keys[name] ? [{ name, key: keys[name]!, model: models[name] }] : []);
}

function shouldFailOver(status?: number) {
  return status === undefined || status === 408 || status === 429 || status === 401 ||
    status === 403 || status === 404 || status >= 500;
}

function cooldownMs(status?: number) {
  if (status === 429) return 60_000;
  if (status === 401 || status === 403 || status === 404) return 5 * 60_000;
  return 20_000;
}

async function responseError(response: Response) {
  const raw = await response.text();
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === "string") return parsed.error;
    return parsed.error?.message ?? parsed.message ?? raw.slice(0, 500);
  } catch {
    return raw.slice(0, 500) || `HTTP ${response.status}`;
  }
}

async function callOpenAiCompatible(provider: "groq" | "openai", config: ProviderConfig, messages: AiMessage[]) {
  const endpoint = provider === "groq"
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const request = (model: string) => fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, temperature: 0.4 }),
  });
  let response = await request(config.model);
  // A stale or account-inaccessible Groq model should not kill the chat.
  // Retry once with Groq's documented production fallback before provider failover.
  if (!response.ok && provider === "groq" && response.status === 404 && config.model !== GROQ_SAFE_MODEL) {
    response = await request(GROQ_SAFE_MODEL);
  }
  if (!response.ok) throw Object.assign(new Error(await responseError(response)), { status: response.status });
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string | null } }> };
  const answer = payload.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error(`${provider} returned an empty response.`);
  return answer;
}

async function callGemini(config: ProviderConfig, messages: AiMessage[]) {
  const system = messages.find((message) => message.role === "system")?.content;
  const contents = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    }));
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.key)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents,
      generationConfig: { temperature: 0.4 },
    }),
  });
  if (!response.ok) throw Object.assign(new Error(await responseError(response)), { status: response.status });
  const payload = await response.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    promptFeedback?: { blockReason?: string };
  };
  const answer = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
  if (!answer) throw new Error(payload.promptFeedback?.blockReason
    ? `Gemini blocked this request: ${payload.promptFeedback.blockReason}`
    : "Gemini returned an empty response.");
  return answer;
}

/**
 * Provider-independent AI entrypoint. Missing providers are skipped. Transient,
 * quota and provider-configuration failures trigger the next configured provider.
 * Ordinary request errors are returned immediately instead of being retried elsewhere.
 */
export async function askWithFallback(messages: AiMessage[]): Promise<ProviderResult> {
  const providers = configuredProviders();
  if (!providers.length) {
    throw new Error("No AI provider is configured. Add GEMINI_API_KEY, GROQ_API_KEY or OPENAI_API_KEY to the API environment.");
  }

  const errors: string[] = [];
  for (const provider of providers) {
    const blockedUntil = cooldownUntil.get(provider.name) ?? 0;
    if (blockedUntil > Date.now()) {
      errors.push(`${provider.name}: cooling down after a recent failure`);
      continue;
    }

    try {
      const answer = provider.name === "gemini"
        ? await callGemini(provider, messages)
        : await callOpenAiCompatible(provider.name, provider, messages);
      cooldownUntil.delete(provider.name);
      return { answer, provider: provider.name, model: provider.model };
    } catch (error) {
      const status = typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status: unknown }).status)
        : undefined;
      const message = error instanceof Error ? error.message : "Unknown provider error";
      errors.push(`${provider.name}: ${message}`);
      if (!shouldFailOver(status)) throw new Error(`${provider.name} request failed: ${message}`);
      cooldownUntil.set(provider.name, Date.now() + cooldownMs(status));
    }
  }

  throw new Error(`All configured AI providers are unavailable. ${errors.join(" | ")}`);
}
