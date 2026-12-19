import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { Bot, Send, Sparkles, Youtube, Lightbulb, FileText, WandSparkles, Plus, Copy, Check, Share2 } from "lucide-react";

type Mode = "general" | "channel";
type ResearchVideo = { videoId: string; title: string; channelTitle: string; publishedAt: string | null; thumbnailUrl: string | null; videoUrl: string; viewCount: number | null; likeCount: number | null; commentCount: number | null; duration: string | null; viewsPerHour?: number | null; outlierScore?: number | null; engagementRate?: number | null; researchScore?: number | null };
type Turn = { role: "user" | "assistant"; content: string; videos?: ResearchVideo[] };
type ChatResponse = { answer?: string; error?: string; videos?: ResearchVideo[]; researchStatus?: string; researchError?: string | null };

const suggestions = [
  { icon: Lightbulb, title: "Find video ideas", prompt: "Help me come up with YouTube video ideas. Ask me about my niche or audience if you need to." },
  { icon: WandSparkles, title: "Improve my titles", prompt: "Help me come up with a stronger title for my YouTube video. Ask me for the topic or current title if you need it." },
  { icon: FileText, title: "Build a video script", prompt: "Help me write a YouTube video script. First, ask me what topic the video is about." }
];

export default function AiStudio({ session }: { session: Session }) {
  const [mode, setMode] = useState<Mode>("general");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const transcriptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, loading]);

  async function sendMessage(event?: FormEvent<HTMLFormElement>, preset?: string) {
    event?.preventDefault();
    const message = (preset ?? input).trim();
    if (!message || loading) return;
    const previous = turns;
    const next: Turn[] = [...previous, { role: "user", content: message }];
    setTurns(next);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
      if (!apiUrl) throw new Error("The AI API URL is not configured. Check the frontend VITE_API_URL setting.");
      const response = await fetch(`${apiUrl}/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          mode,
          message,
          history: previous.slice(-10).map(({ role, content }) => ({ role, content })),
        }),
      });
      const payload = await response.json().catch(() => ({})) as ChatResponse;
      if (!response.ok || !payload.answer) {
        if (response.status === 401) throw new Error("Your session has expired. Sign out and sign in again.");
        throw new Error(payload.error ?? `AI request failed (HTTP ${response.status}). Please try again.`);
      }
      setTurns([...next, { role: "assistant", content: payload.answer, videos: payload.videos ?? [] }]);
    } catch (err) {
      setTurns(previous);
      setInput(message);
      setError(err instanceof Error ? err.message : "Could not reach MetroSchedule AI.");
    } finally {
      setLoading(false);
    }
  }

  function changeMode(next: Mode) {
    if (next === mode) return;
    setMode(next);
    setTurns([]);
    setError("");
    setCopiedIndex(null);
  }

  function newChat() {
    if (loading) return;
    setTurns([]);
    setInput("");
    setError("");
    setCopiedIndex(null);
  }

  function handleComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (input.trim() && !loading) void sendMessage();
    }
  }

  async function shareConversation() {
    if (!turns.length) return;
    const confirmed = window.confirm("Anyone with this link can view the messages in this conversation. Do not share sensitive or private information. Continue?");
    if (!confirmed) return;
    try {
      const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
      if (!apiUrl) throw new Error("The sharing service is not configured.");
      const response = await fetch(`${apiUrl}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ mode, turns: turns.map(({ role, content, videos }) => ({ role, content, videos: videos ?? [] })) }),
      });
      const result = await response.json().catch(() => ({})) as { id?: string; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error ?? "Could not create a share link.");
      const url = `${window.location.origin}/share/${result.id}`;
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create or copy the share link. Check your browser clipboard permissions and try again.");
    }
  }

  async function copyAnswer(content: string, index: number) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex(current => current === index ? null : current), 1600);
    } catch {
      setError("Could not copy this response. Select the text and copy it manually.");
    }
  }


  return (
    <div className="ai-studio">
      <div className="ai-heading">
        <div>
          <p className="eyebrow">YOUR CREATOR COPILOT</p>
          <h1>AI Studio</h1>
          <p className="muted">Plan smarter content and understand your channel with AI.</p>
        </div>
        <div className="ai-heading-actions">{turns.length > 0 && <button className="ai-share-chat" type="button" onClick={() => void shareConversation()} disabled={loading}><Share2 size={14}/>{shareCopied ? "Link copied" : "Share chat"}</button>}<button className="ai-new-chat" type="button" onClick={newChat} disabled={loading}><Plus size={14}/> New chat</button></div>
      </div>
      <div className="ai-mode-switch" role="group" aria-label="AI mode">
        <button className={mode === "general" ? "selected" : ""} onClick={() => changeMode("general")} type="button"><Sparkles size={15}/> General YouTube</button>
        <button className={mode === "channel" ? "selected" : ""} onClick={() => changeMode("channel")} type="button"><Youtube size={15}/> My Channel</button>
      </div>
      <div className="ai-mode-note">
        {mode === "general"
          ? "Ask about YouTube strategy, ideas, titles, scripts and content planning. No channel connection needed."
          : "AI uses the analytics and videos currently synced from your connected YouTube channel. Sync your channel first for the most useful analysis."}
      </div>
      <div className="ai-chat-panel">
        {turns.length === 0 ? (
          <div className="ai-empty">
            <div className="ai-empty-icon"><Bot size={25}/></div>
            <h2>{mode === "general" ? "What are we creating today?" : "Let's understand your channel."}</h2>
            <p>{mode === "general" ? "Ask a question or start with one of these tools." : "Ask about recent performance, growth patterns or what to improve next."}</p>
            <div className="ai-suggestions">
              {mode === "general" ? suggestions.map(({ icon: Icon, title, prompt }) => (
                <button type="button" key={title} disabled={loading} onClick={() => void sendMessage(undefined, prompt)}><Icon size={17}/><span>{title}</span><span className="suggestion-arrow">↗</span></button>
              )) : ["Summarise my channel's recent performance.", "Which of my recent videos deserves a follow-up?", "Give me three practical priorities to improve my channel."].map((prompt) => (
                <button type="button" key={prompt} disabled={loading} onClick={() => void sendMessage(undefined, prompt)}><Sparkles size={16}/><span>{prompt}</span><span className="suggestion-arrow">↗</span></button>
              ))}
            </div>
            {loading && <div className="ai-thinking ai-first-thinking"><span/><span/><span/> MetroSchedule AI is preparing your response…</div>}
            {error && <p className="ai-error ai-empty-error" role="alert">{error}</p>}
          </div>
        ) : (
          <div className="ai-transcript" ref={transcriptRef} aria-live="polite">
            {turns.map((turn, index) => (
              <article className={turn.role === "user" ? "ai-turn user-turn" : "ai-turn assistant-turn"} key={index}>
                <span className="turn-avatar">{turn.role === "user" ? "YOU" : <Sparkles size={15}/>}</span>
                <div className="turn-body">
                  {turn.role === "assistant" && !!turn.videos?.length && <div className="ai-research-results ai-research-results-featured" aria-label="Primary YouTube video reference">
                    <a className="ai-research-card ai-research-card-featured" href={turn.videos[0].videoUrl} target="_blank" rel="noreferrer" key={turn.videos[0].videoId} style={{ display: "block", width: "100%", overflow: "hidden", borderRadius: 14 }}>
                      {turn.videos[0].thumbnailUrl && <img src={turn.videos[0].thumbnailUrl} alt="" loading="lazy" style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block" }}/>}
                      <span className="ai-research-card-copy" style={{ display: "block", padding: "12px 14px" }}>
                        <small style={{ display: "block", marginBottom: 6, fontWeight: 700, letterSpacing: ".06em" }}>MAIN VIDEO REFERENCE</small>
                        <strong>{turn.videos[0].title}</strong>
                        <small>{turn.videos[0].channelTitle}{turn.videos[0].viewCount !== null ? " · " + turn.videos[0].viewCount.toLocaleString() + " views" : ""}{turn.videos[0].publishedAt ? " · " + new Date(turn.videos[0].publishedAt).toLocaleDateString() : ""}{turn.videos[0].duration ? " · " + turn.videos[0].duration : ""}</small>
                      </span>
                      <span className="ai-research-open">Watch on YouTube ↗</span>
                    </a>
                  </div>}
                  <div className="turn-content">{turn.content}</div>
                  {turn.role === "assistant" && !!turn.videos?.length && turn.videos.length > 1 && <div className="ai-research-results ai-research-results-supporting" aria-label="Supporting YouTube references">{turn.videos.slice(1).map((video) => (
                    <a className="ai-research-card" href={video.videoUrl} target="_blank" rel="noreferrer" key={video.videoId}>
                      {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy"/>}
                      <span className="ai-research-card-copy"><strong>{video.title}</strong><small>{video.channelTitle}{video.viewCount !== null ? " · " + video.viewCount.toLocaleString() + " views" : ""}{video.publishedAt ? " · " + new Date(video.publishedAt).toLocaleDateString() : ""}</small></span>
                      <span className="ai-research-open">Watch ↗</span>
                    </a>
                  ))}</div>}
                  {turn.role === "assistant" && <div className="turn-meta"><span>MetroSchedule AI</span><button type="button" onClick={() => void copyAnswer(turn.content, index)} aria-label="Copy response">{copiedIndex === index ? <Check size={13}/> : <Copy size={13}/>} {copiedIndex === index ? "Copied" : "Copy"}</button></div>}
                </div>
              </article>
            ))}
            {loading && <div className="ai-thinking"><span/><span/><span/> MetroSchedule AI is thinking…</div>}
          </div>
        )}
        {error && turns.length > 0 && <p className="ai-error" role="alert">{error}</p>}
        <form className="ai-composer" onSubmit={(event) => void sendMessage(event)}>
          <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={handleComposerKey} placeholder={mode === "general" ? "Ask about YouTube, content ideas, titles or scripts…" : "Ask a question about your channel…"} rows={2} maxLength={4000} disabled={loading} aria-label="Message MetroSchedule AI"/>
          <div className="ai-composer-footer"><span>Enter to send · Shift + Enter for a new line · AI can make mistakes.</span><button className="button" type="submit" disabled={loading || !input.trim()}>{loading ? "Thinking…" : "Send"} <Send size={15}/></button></div>
        </form>
      </div>
    </div>
  );
}
