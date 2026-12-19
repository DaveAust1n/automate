import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Sparkles, Youtube } from "lucide-react";

type Video = { videoId: string; title: string; channelTitle: string; videoUrl: string; thumbnailUrl?: string | null; viewCount?: number | null; publishedAt?: string | null };
type Turn = { role: "user" | "assistant"; content: string; videos?: Video[] };
type SharedData = { version: 1; mode: "general" | "channel"; turns: Turn[] };

function decodeLegacyShare(): SharedData | null {
  try {
    const encoded = window.location.hash.slice(1).replace(/-/g, "+").replace(/_/g, "/");
    if (!encoded || encoded.length > 60000) return null;
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const value = JSON.parse(new TextDecoder().decode(bytes)) as SharedData;
    if (value.version !== 1 || !Array.isArray(value.turns) || value.turns.length > 100) return null;
    const turns = value.turns.filter(turn => turn && (turn.role === "user" || turn.role === "assistant") && typeof turn.content === "string" && turn.content.length <= 20000);
    if (!turns.length) return null;
    return { version: 1, mode: value.mode === "channel" ? "channel" : "general", turns };
  } catch { return null; }
}

export default function SharedConversation() {
  const [data, setData] = useState<SharedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const shareId = window.location.pathname.match(/^\/share\/([A-Za-z0-9_-]{8})\/?$/)?.[1];

  useEffect(() => {
    if (!shareId) {
      setData(decodeLegacyShare());
      setLoading(false);
      return;
    }
    const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
    if (!apiUrl) { setInvalid(true); setLoading(false); return; }
    fetch(`${apiUrl}/share/${shareId}`)
      .then(async response => {
        const value = await response.json().catch(() => null) as SharedData | null;
        if (!response.ok || !value || value.version !== 1 || !Array.isArray(value.turns)) throw new Error("Invalid share");
        setData(value);
      })
      .catch(() => setInvalid(true))
      .finally(() => setLoading(false));
  }, [shareId]);

  const view = useMemo(() => data, [data]);
  return <main className="shared-chat-page">
    <header className="shared-chat-header"><a href="/" className="shared-chat-brand"><span className="brand-mark">M</span><span>metro<strong>schedule</strong></span></a><span>SHARED AI CONVERSATION</span></header>
    {loading ? <section className="shared-chat-invalid"><h1>Loading conversation…</h1></section> : view ? <section className="shared-chat-card">
      <div className="shared-chat-title"><div><small>METROSCHEDULE AI · {view.mode === "channel" ? "MY CHANNEL" : "GENERAL YOUTUBE"}</small><h1>Shared conversation</h1><p>Read-only view. Anyone with this link can view this conversation.</p></div><a href="/" className="shared-chat-back"><ArrowLeft size={15}/> Open MetroSchedule</a></div>
      <div className="shared-chat-transcript">{view.turns.map((turn, index) => <article className={turn.role === "user" ? "shared-turn shared-user" : "shared-turn shared-assistant"} key={index}>
        <span className="shared-turn-avatar">{turn.role === "user" ? "YOU" : <Sparkles size={15}/>}</span>
        <div className="shared-turn-body"><div className="shared-turn-content">{turn.content}</div>
          {turn.role === "assistant" && !!turn.videos?.length && <div className="ai-research-results ai-research-results-featured">
            {turn.videos.filter(video => typeof video.videoUrl === "string" && (video.videoUrl.startsWith("https://www.youtube.com/watch?v=") || video.videoUrl.startsWith("https://youtube.com/watch?v="))).map((video, videoIndex) => <a className={videoIndex === 0 ? "ai-research-card ai-research-card-featured" : "ai-research-card"} href={video.videoUrl} target="_blank" rel="noreferrer" key={video.videoId} style={videoIndex === 0 ? { display: "block", width: "100%", overflow: "hidden", borderRadius: 14 } : undefined}>
              {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy" style={videoIndex === 0 ? { width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block" } : undefined}/>}
              <span className="ai-research-card-copy" style={videoIndex === 0 ? { display: "block", padding: "12px 14px" } : undefined}>{videoIndex === 0 && <small style={{ display: "block", marginBottom: 6, fontWeight: 700 }}>MAIN VIDEO REFERENCE</small>}<strong>{video.title}</strong><small>{video.channelTitle}{video.viewCount != null ? " · " + Number(video.viewCount).toLocaleString() + " views" : ""}</small></span><span className="ai-research-open"><Youtube size={14}/> Watch</span></a>)}
          </div>}
          {turn.role === "assistant" && <small className="shared-ai-label">MetroSchedule AI</small>}
        </div>
      </article>)}</div>
      <p className="shared-chat-disclaimer">This is a shared, read-only copy. It does not include account credentials or allow the viewer to continue the original chat.</p>
    </section> : <section className="shared-chat-invalid"><h1>{invalid ? "This share link is invalid or unavailable." : "This share link is invalid or incomplete."}</h1><p>Ask the person who shared it to create a new conversation link.</p><a href="/">Go to MetroSchedule <ArrowLeft size={14}/></a></section>}
  </main>;
}