import { readFile } from "node:fs/promises";

type ProviderName = "gemini" | "groq" | "openai";
type VisionRequest = { prompt: string; imagePaths: string[]; legacyGeminiModel?: string; task?: string };
type ProviderConfig = { name: ProviderName; apiKey: string; model: string; baseUrl?: string };

function env(name: string) { return process.env[name]?.trim() ?? ""; }

function configuredProviders(task: "vision" | "text", legacyGeminiModel?: string): ProviderConfig[] {
  const order = (env(task === "vision" ? "CAPTION_VISION_PROVIDER_ORDER" : "CAPTION_TEXT_PROVIDER_ORDER") || "gemini,groq,openai")
    .split(",").map(value => value.trim().toLowerCase()).filter(Boolean) as ProviderName[];
  const providers: ProviderConfig[] = [];
  for (const name of order) {
    if (name === "gemini") {
      const apiKey = env("GEMINI_API_KEY");
      const model = (task === "vision" && legacyGeminiModel) || env(task === "vision" ? "GEMINI_CAPTION_VISION_MODEL" : "GEMINI_CAPTION_TEXT_MODEL") || (task === "vision" ? env("CLIP_VISION_MODEL") : "") || "gemini-2.5-flash";
      if (apiKey && model) providers.push({ name, apiKey, model });
      continue;
    }
    if (name === "groq") {
      const apiKey = env("GROQ_API_KEY");
      const model = env(task === "vision" ? "GROQ_CAPTION_VISION_MODEL" : "GROQ_CAPTION_TEXT_MODEL");
      if (apiKey && model) providers.push({ name, apiKey, model, baseUrl: env("GROQ_API_BASE_URL") || "https://api.groq.com/openai/v1" });
      continue;
    }
    if (name === "openai") {
      const apiKey = env("OPENAI_API_KEY");
      const model = env(task === "vision" ? "OPENAI_CAPTION_VISION_MODEL" : "OPENAI_CAPTION_TEXT_MODEL");
      if (apiKey && model) providers.push({ name, apiKey, model, baseUrl: env("OPENAI_API_BASE_URL") || "https://api.openai.com/v1" });
    }
  }
  return providers;
}

function extractJson(raw: string): unknown {
  const cleaned = raw.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first < 0 || last <= first) throw new Error("Provider returned no JSON object.");
  return JSON.parse(cleaned.slice(first, last + 1));
}

async function callGemini(config: ProviderConfig, prompt: string, images: Array<{ mimeType: string; data: string }>) {
  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  for (const image of images) parts.push({ inline_data: { mime_type: image.mimeType, data: image.data } });
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(config.model) + ":generateContent?key=" + encodeURIComponent(config.apiKey),
    {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { temperature: 0.2, responseMimeType: "application/json", maxOutputTokens: 700 } }),
      signal: AbortSignal.timeout(60000),
    },
  );
  const payload = await response.json().catch(() => ({})) as any;
  if (!response.ok) throw new Error("Gemini request failed (HTTP " + response.status + "): " + String(payload.error?.message ?? "Unknown error").slice(0, 300));
  const raw = payload.candidates?.[0]?.content?.parts?.map((part: any) => part.text ?? "").join("\n") ?? "";
  if (!raw) throw new Error("Gemini returned an empty response.");
  return raw;
}

async function callOpenAiCompatible(config: ProviderConfig, prompt: string, images: Array<{ mimeType: string; data: string }>) {
  const content: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
  for (const image of images) content.push({ type: "image_url", image_url: { url: "data:" + image.mimeType + ";base64," + image.data } });
  const response = await fetch((config.baseUrl ?? "").replace(/\/$/, "") + "/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: "user", content }],
      temperature: 0.2,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(60000),
  });
  const payload = await response.json().catch(() => ({})) as any;
  if (!response.ok) throw new Error(config.name + " request failed (HTTP " + response.status + "): " + String(payload.error?.message ?? "Unknown error").slice(0, 300));
  const raw = payload.choices?.[0]?.message?.content;
  if (typeof raw !== "string" || !raw.trim()) throw new Error(config.name + " returned an empty response.");
  return raw;
}

export async function generateVisionJson(request: VisionRequest): Promise<{ value: unknown; provider: ProviderName; model: string }> {
  const images = await Promise.all(request.imagePaths.map(async imagePath => ({
    mimeType: "image/jpeg",
    data: (await readFile(imagePath)).toString("base64"),
  })));
  const providers = configuredProviders("vision", request.legacyGeminiModel);
  if (!providers.length) throw new Error("No caption vision provider is configured. Set GEMINI_API_KEY, or configure a compatible provider key and model.");
  const failures: string[] = [];
  for (const provider of providers) {
    try {
      const raw = provider.name === "gemini"
        ? await callGemini(provider, request.prompt, images)
        : await callOpenAiCompatible(provider, request.prompt, images);
      const value = extractJson(raw);
      console.info("[metroschedule-ai-providers] " + (request.task ?? "vision") + " completed with " + provider.name + "/" + provider.model);
      return { value, provider: provider.name, model: provider.model };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown provider error";
      failures.push(provider.name + ": " + message);
      console.warn("[metroschedule-ai-providers] " + provider.name + " failed for " + (request.task ?? "vision") + "; trying next configured provider.");
    }
  }
  throw new Error("All caption vision providers failed. " + failures.join(" | ").slice(0, 900));
}

export async function generateCaptionTextJson(prompt: string): Promise<{ value: unknown; provider: ProviderName; model: string }> {
  const providers = configuredProviders("text");
  if (!providers.length) throw new Error("No caption text provider is configured. Set a provider API key and caption text model.");
  const failures: string[] = [];
  for (const provider of providers) {
    try {
      const raw = provider.name === "gemini"
        ? await callGemini(provider, prompt, [])
        : await callOpenAiCompatible(provider, prompt, []);
      const value = extractJson(raw);
      console.info("[metroschedule-ai-providers] caption-text completed with " + provider.name + "/" + provider.model);
      return { value, provider: provider.name, model: provider.model };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown provider error";
      failures.push(provider.name + ": " + message);
      console.warn("[metroschedule-ai-providers] " + provider.name + " failed for caption-text; trying next configured provider.");
    }
  }
  throw new Error("All caption text providers failed. " + failures.join(" | ").slice(0, 900));
}

export async function transcribeAudioWithFallback(audioPath: string, offsetSeconds = 0): Promise<{ segments: Array<{ start: number; end: number; text: string }>; provider: ProviderName; model: string }> {
  const order=(env("CAPTION_TRANSCRIPTION_PROVIDER_ORDER")||"groq,openai").split(",").map(value=>value.trim().toLowerCase()).filter(Boolean) as ProviderName[];
  const failures:string[]=[];
  const audio=await readFile(audioPath);
  for(const name of order){
    if(name!=="groq"&&name!=="openai")continue;
    const apiKey=env(name==="groq"?"GROQ_API_KEY":"OPENAI_API_KEY");
    const model=env(name==="groq"?"GROQ_CAPTION_TRANSCRIPTION_MODEL":"OPENAI_CAPTION_TRANSCRIPTION_MODEL")||
      (name==="groq"?env("GROQ_TRANSCRIPTION_MODEL")||"whisper-large-v3-turbo":"whisper-1");
    if(!apiKey)continue;
    const baseUrl=(name==="groq"?env("GROQ_API_BASE_URL")||"https://api.groq.com/openai/v1":env("OPENAI_API_BASE_URL")||"https://api.openai.com/v1").replace(/\/$/,"");
    try{
      const form=new FormData();
      form.set("file",new Blob([new Uint8Array(audio)]),audioPath.split(/[\\/]/).pop()||"audio.mp3");
      form.set("model",model);
      form.set("response_format","verbose_json");
      form.append("timestamp_granularities[]","segment");
      const response=await fetch(baseUrl+"/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+apiKey},body:form,signal:AbortSignal.timeout(120000)});
      const payload=await response.json().catch(()=>({})) as any;
      if(!response.ok)throw new Error(name+" transcription failed (HTTP "+response.status+"): "+String(payload.error?.message??"Unknown error").slice(0,250));
      const segments=Array.isArray(payload.segments)?payload.segments.map((segment:any)=>({start:offsetSeconds+Number(segment.start),end:offsetSeconds+Number(segment.end),text:String(segment.text??"").trim()})).filter((segment:any)=>segment.text&&segment.end>segment.start):
        (typeof payload.text==="string"&&payload.text.trim()?[{start:offsetSeconds,end:offsetSeconds+420,text:payload.text.trim()}]:[]);
      if(!segments.length)throw new Error(name+" returned no transcript segments.");
      console.info("[metroschedule-ai-providers] speech transcription completed with "+name+"/"+model);
      return {segments,provider:name,model};
    }catch(error){
      const message=error instanceof Error?error.message:"Unknown transcription error";
      failures.push(message);
      console.warn("[metroschedule-ai-providers] "+name+" transcription failed; trying next provider.");
    }
  }
  throw new Error("All configured speech transcription providers failed. "+(failures.join(" | ")||"Configure GROQ_API_KEY or OPENAI_API_KEY."));
}

export function getCaptionProviderConfiguration() {
  return {
    visionOrder: env("CAPTION_VISION_PROVIDER_ORDER") || "gemini,groq,openai",
    textOrder: env("CAPTION_TEXT_PROVIDER_ORDER") || "gemini,groq,openai",
    configured: {
      gemini: Boolean(env("GEMINI_API_KEY")),
      groq: Boolean(env("GROQ_API_KEY")),
      openai: Boolean(env("OPENAI_API_KEY")),
    },
    note: "Groq and OpenAI-compatible vision providers are attempted only when their caption vision model is explicitly configured.",
  };
}
