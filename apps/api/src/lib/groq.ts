type GroqMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type GroqChatResponse = {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
};

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Server-side Groq client.
 * Never import this module into the browser app or expose its API key.
 */
export async function askGroq(messages: GroqMessage[]): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile";

  if (!apiKey) throw new Error("GROQ_API_KEY is not configured.");
  if (!model) throw new Error("GROQ_MODEL is not configured.");

  const response = await fetch(GROQ_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4
    })
  });

  const payload = (await response.json()) as GroqChatResponse;

  if (!response.ok) {
    throw new Error(payload.error?.message ?? `Groq request failed (${response.status}).`);
  }

  const answer = payload.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error("Groq returned an empty response.");

  return answer;
}
