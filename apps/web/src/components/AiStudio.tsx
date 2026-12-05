import { useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { Bot, Send, Sparkles, Youtube, Lightbulb, FileText, WandSparkles } from "lucide-react";

type Mode = "general" | "channel";
type Turn = { role: "user" | "assistant"; content: string };

const suggestions = [
  { icon: Lightbulb, title: "Find video ideas", prompt: "Give me 10 original YouTube video ideas in a promising niche, with a hook for each." },
  { icon: WandSparkles, title: "Improve my titles", prompt: "Give me 10 compelling title options for a YouTube video about [topic], and explain the strongest three." },
  { icon: FileText, title: "Build a video script", prompt: "Create a structured YouTube video script with a strong opening hook, useful sections and a clear ending about [topic]." },
];

export default function AiStudio({ session }: { session: Session }) {
  const [mode, setMode] = useState<Mode>("general");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function sendMessage(event?: FormEvent<HTMLFormElement>, preset?: string) {
    event?.preventDefault();
    const message = (preset ?? input).trim();
    if (!message || loading) return;
    const previous = turns;
    const next = [...previous, { role: "user" as const, content: message }];
    setTurns(next);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
      if (!apiUrl) throw new Error("The AI API URL is not configured.");
      const response = await fetch(`${apiUrl}/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          mode,
          message,
          history: previous.slice(-10),
        }),
      });
      const payload = await response.json() as { answer?: string; error?: string };
      if (!response.ok || !payload.answer) throw new Error(payload.error ?? "AI request failed. Try again.");
      setTurns([...next, { role: "assistant", content: payload.answer }]);
    } catch (err) {
      setTurns(previous);
      setInput(message);
      setError(err instanceof Error ? err.message : "Could not reach MetroSchedule AI.");
    } finally {
      setLoading(false);
    }
  }

  function changeMode(next: Mode) {
    setMode(next);
    setTurns([]);
    setError("");
  }

  return (
    <div className="ai-studio">
      <div className="ai-heading">
        <div>
          <p className="eyebrow">YOUR CREATOR COPILOT</p>
          <h1>AI Studio</h1>
          <p className="muted">Plan smarter content and understand your channel with AI.</p>
        </div>
        <span className="ai-status"><span /> GROQ AI</span>
      </div>
      <div className="ai-mode-switch" role="group" aria-label="AI mode">
        <button className={mode === "general" ? "selected" : ""} onClick={() => changeMode("general")} type="button"><Sparkles size={15}/> General YouTube</button>
        <button className={mode === "channel" ? "selected" : ""} onClick={() => changeMode("channel")} type="button"><Youtube size={15}/> My Channel</button>
      </div>
      <div className="ai-mode-note">
        {mode === "general"
          ? "Ask anything about YouTube strategy, ideas, titles, scripts and content planning. No channel connection needed."
          : "AI will use analytics and videos from your connected YouTube channel. Connect a channel first if you have not already."}
      </div>
      <div className="ai-chat-panel">
        {turns.length === 0 ? (
          <div className="ai-empty">
            <div className="ai-empty-icon"><Bot size={25}/></div>
            <h2>{mode === "general" ? "What are we creating today?" : "Let's understand your channel."}</h2>
            <p>{mode === "general" ? "Ask a question or start with one of these tools." : "Ask about your recent performance, growth patterns or what to improve next."}</p>
            <div className="ai-suggestions">
              {mode === "general" ? suggestions.map(({ icon: Icon, title, prompt }) => (
                <button type="button" key={title} onClick={() => void sendMessage(undefined, prompt)}><Icon size={17}/><span>{title}</span><span className="suggestion-arrow">↗</span></button>
              )) : ["Summarise my channel's recent performance.", "Which of my recent videos deserves a follow-up?", "Give me three practical priorities to improve my channel."].map((prompt) => (
                <button type="button" key={prompt} onClick={() => void sendMessage(undefined, prompt)}><Sparkles size={16}/><span>{prompt}</span><span className="suggestion-arrow">↗</span></button>
              ))}
            </div>
          </div>
        ) : (
          <div className="ai-transcript" aria-live="polite">
            {turns.map((turn, index) => (
              <article className={turn.role === "user" ? "ai-turn user-turn" : "ai-turn assistant-turn"} key={index}>
                <span className="turn-avatar">{turn.role === "user" ? "YOU" : <Sparkles size={15}/>}</span>
                <div className="turn-content">{turn.content}</div>
              </article>
            ))}
            {loading && <div className="ai-thinking"><span/><span/><span/> MetroSchedule AI is thinking…</div>}
          </div>
        )}
        {error && <p className="ai-error" role="alert">{error}</p>}
        <form className="ai-composer" onSubmit={(event) => void sendMessage(event)}>
          <textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder={mode === "general" ? "Ask about YouTube, content ideas, titles or scripts…" : "Ask a question about your channel…"} rows={2} maxLength={4000} disabled={loading}/>
          <div className="ai-composer-footer"><span>AI can make mistakes. Verify important metrics and recommendations.</span><button className="button" type="submit" disabled={loading || !input.trim()}>{loading ? "Thinking…" : "Send"} <Send size={15}/></button></div>
        </form>
      </div>
    </div>
  );
}
