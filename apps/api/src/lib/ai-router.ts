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


export type MetroAiReplyTool = (args: { channelId: string; parentId: string; text: string }) => Promise<unknown>;

/**
 * Tool-enabled chat path for explicit YouTube comment-reply requests.
 * Uses native OpenAI-compatible function calling and executes only the
 * narrowly-scoped reply action supplied by the authenticated API route.
 */
export async function askWithReplyTool(
  messages: AiMessage[],
  executeReply: MetroAiReplyTool,
): Promise<ProviderResult> {
  const providers = configuredProviders().filter((provider) => provider.name === "groq" || provider.name === "openai");
  const tool = {
    type: "function",
    function: {
      name: "reply_to_youtube_comment",
      description: "Post a reply to a comment on the authenticated user's connected YouTube channel. Use only when the user explicitly asks you to send, post, or reply to comments, not when they ask for drafts or suggestions. Never invent comment IDs or channel IDs; use IDs from supplied connected-channel context.",
      parameters: {
        type: "object",
        properties: {
          channelId: { type: "string", description: "The connected channel row ID supplied in channel context." },
          parentId: { type: "string", description: "The exact top-level YouTube comment ID from the supplied comment data." },
          text: { type: "string", description: "The reply text to publish." },
        },
        required: ["channelId", "parentId", "text"],
        additionalProperties: false,
      },
    },
  };
  const errors: string[] = [];
  for (const provider of providers) {
    if ((cooldownUntil.get(provider.name) ?? 0) > Date.now()) continue;
    try {
      const endpoint = provider.name === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
      const call = async (body: Record<string, unknown>) => {
        let response = await fetch(endpoint, {
          method: "POST",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          headers: { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!response.ok && provider.name === "groq" && response.status === 404 && provider.model !== GROQ_SAFE_MODEL) {
          response = await fetch(endpoint, {
            method: "POST",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            headers: { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, model: GROQ_SAFE_MODEL }),
          });
        }
        if (!response.ok) throw Object.assign(new Error(await responseError(response)), { status: response.status });
        return await response.json() as {
          choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }>;
        };
      };
      const first = await call({ model: provider.model, messages, tools: [tool], tool_choice: "auto", temperature: 0.2 });
      const assistant = first.choices?.[0]?.message;
      const calls = assistant?.tool_calls ?? [];
      if (!calls.length) {
        const answer = assistant?.content?.trim();
        if (!answer) throw new Error("AI returned an empty response.");
        cooldownUntil.delete(provider.name);
        return { answer, provider: provider.name, model: provider.model };
      }
      const toolMessages: Array<Record<string, unknown>> = [
        ...messages.map((message) => ({ role: message.role, content: message.content })),
        { role: "assistant", content: assistant?.content ?? null, tool_calls: calls.map((item) => ({ id: item.id, type: "function", function: item.function })) },
      ];
      for (const toolCall of calls) {
        if (toolCall.function.name !== "reply_to_youtube_comment") continue;
        let args: { channelId?: string; parentId?: string; text?: string };
        try { args = JSON.parse(toolCall.function.arguments); }
        catch { throw new Error("AI returned invalid reply-tool arguments."); }
        if (!args.channelId || !args.parentId || !args.text?.trim() || args.text.length > 10000) {
          throw new Error("AI supplied incomplete or invalid comment-reply details.");
        }
        const result = await executeReply({ channelId: args.channelId, parentId: args.parentId, text: args.text.trim() });
        toolMessages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify({ success: true, result }) });
      }
      const final = await call({ model: provider.model, messages: toolMessages, temperature: 0.4 });
      const answer = final.choices?.[0]?.message?.content?.trim();
      if (!answer) throw new Error("AI did not return a final response after the YouTube action.");
      cooldownUntil.delete(provider.name);
      return { answer, provider: provider.name, model: provider.model };
    } catch (error) {
      const status = typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status: unknown }).status) : undefined;
      const message = error instanceof Error ? error.message : "Unknown tool execution error";
      errors.push(`${provider.name}: ${message}`);
      if (!shouldFailOver(status)) throw new Error(message);
      cooldownUntil.set(provider.name, Date.now() + cooldownMs(status));
    }
  }
  throw new Error(errors.length
    ? `YouTube reply tool is unavailable through the configured tool-capable AI providers. ${errors.join(" | ")}`
    : "No tool-capable AI provider is currently configured. Configure Groq or OpenAI to enable direct comment replies.");
}
