import { useEffect, useRef, useState } from "react";
import { Upload as TusUpload } from "tus-js-client";
import type { FormEvent, KeyboardEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import FormattedMessage from "./FormattedMessage";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
import { Bot, Send, Sparkles, Youtube, Lightbulb, FileText, WandSparkles, Plus, Copy, Check, Share2, ArrowUpRight, BarChart3, RefreshCw, Bookmark, Clock3, ChevronRight, X, Upload } from "lucide-react";

type Mode = "general" | "channel";
type ResearchVideo = { videoId: string; title: string; channelTitle: string; publishedAt: string | null; thumbnailUrl: string | null; videoUrl: string; viewCount: number | null; likeCount: number | null; commentCount: number | null; duration: string | null; viewsPerHour?: number | null; outlierScore?: number | null; engagementRate?: number | null; researchScore?: number | null };
type Turn = { role: "user" | "assistant"; content: string; videos?: ResearchVideo[] };
type ChatResponse = { answer?: string; error?: string; videos?: ResearchVideo[]; researchStatus?: string; researchError?: string | null };

const suggestions = [
  { icon: Lightbulb, title: "Find video ideas", prompt: "Help me come up with YouTube video ideas. Ask me about my niche or audience if you need to." },
  { icon: WandSparkles, title: "Improve my titles", prompt: "Help me come up with a stronger title for my YouTube video. Ask me for the topic or current title if you need it." },
  { icon: FileText, title: "Build a video script", prompt: "Help me write a YouTube video script. First, ask me what topic the video is about." }
];


const creatorTools = [
  { id: "ideas", title: "Video ideas", description: "Find follow-up ideas using your channel's measured performance.", mode: "channel" as Mode, icon: Lightbulb, prompt: "Analyse my connected channel's available video and performance data. Suggest 10 specific follow-up YouTube video ideas that fit the channel. Explain the evidence behind each idea, distinguish data from interpretation, and state clearly when the data is insufficient. If no channel data is available, ask me to sync my channel." },
  { id: "script", title: "Video script", description: "Build a structured script for a video.", mode: "general" as Mode, icon: FileText, prompt: "Help me create a complete YouTube video script. First ask me for the topic, target audience and intended video length, one question at a time. Then create a structured script with a strong opening, clear sections, transitions and a natural closing." },
  { id: "hook", title: "Opening hooks", description: "Generate stronger openings that earn attention.", mode: "general" as Mode, icon: Sparkles, prompt: "Help me create 10 distinct opening hooks for my YouTube video. Ask for the topic and audience if missing. Make the hooks specific, truthful and natural; explain briefly what makes each one effective." },
  { id: "title", title: "Title workshop", description: "Generate accurate, compelling title options.", mode: "general" as Mode, icon: WandSparkles, prompt: "Act as my YouTube title editor. Ask for the video topic or draft if missing, then generate 10 distinct, compelling and accurate title options. Explain the angle behind the strongest three and avoid misleading clickbait." },
  { id: "thumbnail", title: "Thumbnail concepts", description: "Develop visual directions and concise thumbnail text.", mode: "general" as Mode, icon: Youtube, prompt: "Develop three distinct YouTube thumbnail concepts for my video. Ask for the topic and target audience if missing. For each concept, describe the focal subject, composition, visual contrast, emotion or curiosity angle, and 2–4 words of optional thumbnail text. Do not claim to have generated an image." },
  { id: "shorts", title: "Shorts planner", description: "Turn a script or transcript into short-form concepts.", mode: "general" as Mode, icon: WandSparkles, prompt: "Help me repurpose my long-form YouTube content into YouTube Shorts. Ask me to provide the script or transcript if I have not supplied it. Identify suitable standalone moments, propose concise opening hooks, draft short scripts and suggest captions. Do not claim to have edited or exported video clips." },
  { id: "seo", title: "YouTube SEO", description: "Prepare descriptions, tags and chapters.", mode: "general" as Mode, icon: FileText, prompt: "Prepare YouTube metadata for my video: a clear search-friendly description, relevant tags, suggested chapters with timestamps only when I provide enough timing information, and a concise pinned-comment idea. Ask for the topic or transcript if missing. Never invent timestamps or claim rankings are guaranteed." },
  { id: "reply", title: "Comment replies", description: "Draft thoughtful replies in your channel's voice.", mode: "general" as Mode, icon: Bot, prompt: "Help me draft natural, respectful replies to YouTube comments. Ask me to paste the comment(s) and describe my preferred channel voice if they are missing. Provide concise reply options; do not post anything or claim to have replied." },
  { id: "retention", title: "Retention analysis", description: "Interpret retention data returned for your videos.", mode: "channel" as Mode, icon: Youtube, prompt: "Analyse the audience-retention information available for my connected YouTube channel. Identify measured drop-off or strong-retention points only where the supplied data supports them, explain possible interpretations as hypotheses, and suggest specific improvements. If retention rows are unavailable in the connected-channel context, tell me exactly what data is missing instead of inventing a retention curve." },
  { id: "stats", title: "Channel stats", description: "Explain performance using synced channel metrics.", mode: "channel" as Mode, icon: Lightbulb, prompt: "Summarise my connected YouTube channel's available statistics for the latest period in the supplied data. Highlight changes, strongest videos and practical implications. Clearly label unavailable metrics and do not invent revenue, demographics, CTR, traffic sources or retention." },
  { id: "plan", title: "Publishing plan", description: "Create a realistic content calendar.", mode: "general" as Mode, icon: Sparkles, prompt: "Build a practical YouTube publishing plan for me. Ask about my niche, publishing capacity and preferred frequency if missing. Create a realistic calendar with video topics, formats, preparation steps and repurposing opportunities. Do not assume I can publish more often than I say." },
  { id: "humanize", title: "Humanise writing", description: "Make scripts and descriptions sound natural.", mode: "general" as Mode, icon: WandSparkles, prompt: "Act as my YouTube script editor. Ask me to paste the script, description or voiceover text if it is missing. Rewrite it to sound natural, clear and engaging while preserving the original meaning, facts and personality. Do not add unsupported claims." }
];

export default function AiStudio({ session }: { session: Session }) {
  const [mode, setMode] = useState<Mode>("general");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [attachedVideo, setAttachedVideo] = useState<File | null>(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [pendingSchedule, setPendingSchedule] = useState<{ title: string; scheduledFor: string; timezone: string; storagePath: string; filename: string; mimeType: string; sizeBytes: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);
  const [savedItems, setSavedItems] = useState<Array<{ title: string; content: string; savedAt: number }>>([]);
  const transcriptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, loading]);

  async function sendMessage(event?: FormEvent<HTMLFormElement>, preset?: string, modeOverride?: Mode) {
    event?.preventDefault();
    const message = (preset ?? input).trim();
    if (!message || loading) return;
    const requestMode = modeOverride ?? mode;
    const previous = requestMode === mode ? turns : [];
    if (requestMode !== mode) setMode(requestMode);
    const next: Turn[] = [...previous, { role: "user", content: message }];
    setTurns(next);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
      if (!apiUrl) throw new Error("The AI API URL is not configured. Check the frontend VITE_API_URL setting.");
      if (pendingSchedule && /^(confirm|yes|confirm schedule|go ahead|proceed)$/i.test(message.trim())) {
        const response = await fetch(apiUrl + "/ai/actions/schedule", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
          body: JSON.stringify(pendingSchedule),
        });
        const result = await response.json().catch(() => ({})) as { job?: { id: string; title: string; scheduled_for: string; status: string }; error?: string };
        if (!response.ok || !result.job) throw new Error(result.error ?? "The video could not be added to the publishing queue.");
        setPendingSchedule(null);
        setTurns([...next, { role: "assistant", content: "## Video added to the publishing queue\n\n**Title:** " + result.job.title + "\n\n**Scheduled for:** " + new Date(result.job.scheduled_for).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) + "\n\n**Job ID:** " + result.job.id + "\n\nThe upload is queued as private. MetroSchedule will process it ahead of the scheduled time." }]);
        return;
      }
      if (pendingSchedule && /^(cancel|cancel schedule|no)$/i.test(message.trim())) {
        setPendingSchedule(null);
        setTurns([...next, { role: "assistant", content: "The pending schedule was cancelled. The uploaded source remains private in storage and was not added to the publishing queue." }]);
        return;
      }

      const scheduleIntent = /\b(schedule|queue|set up|upload)\b.{0,50}\b(video|upload|publish)\b/i.test(message) || /\b(schedule|queue)\b/i.test(message);
      const captionIntent = /\b(caption|captions|subtitle|subtitles)\b/i.test(message);
      const clipIntent = /\b(clip|clips|shorts|short-form)\b/i.test(message) && /\b(make|create|cut|generate|turn|extract|find)\b/i.test(message);
      const actionKind = scheduleIntent ? "schedule" : captionIntent ? "caption" : clipIntent ? "clip" : null;

      if (actionKind) {
        if (!attachedVideo) {
          setTurns([...next, { role: "assistant", content: "## Video needed\n\nAttach the original video file using **Attach video** below, then repeat your instruction. I need the source file before I can create a real job." }]);
          return;
        }
        if (!supabaseUrl || !publishableKey) throw new Error("Secure video storage is not configured.");
        if (!attachedVideo.type.startsWith("video/") || attachedVideo.size < 1 || attachedVideo.size > 2 * 1024 * 1024 * 1024) {
          throw new Error("Attach a supported video file up to 2 GB.");
        }
        const scheduleMatch = message.match(/\b(20\\d{2}-\\d{2}-\\d{2})[ T](\\d{1,2}:\\d{2})\b/);
        if (actionKind === "schedule" && !scheduleMatch) {
          setTurns([...next, { role: "assistant", content: "## Scheduling details needed\n\nProvide the exact date and time in this format: **2027-01-05 14:30**. I will use your account timezone (Africa/Lagos by default) and keep the video private when it is uploaded to the publishing queue." }]);
          return;
        }
        const apiRoot = apiUrl;
        const bucket = actionKind === "schedule" ? "youtube-uploads" : actionKind === "caption" ? "caption-sources" : "clip-sources";
        const mime = attachedVideo.type === "video/matroska" ? "video/x-matroska" : attachedVideo.type || "video/mp4";
        const safeName = attachedVideo.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = session.user.id + "/" + crypto.randomUUID() + "-" + safeName;
        setUploadingVideo(true);
        await new Promise<void>((resolve, reject) => {
          const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
          const upload = new TusUpload(attachedVideo, {
            endpoint: "https://" + projectRef + ".storage.supabase.co/storage/v1/upload/resumable",
            retryDelays: [0, 3000, 5000, 10000, 20000],
            headers: { authorization: "Bearer " + session.access_token, apikey: publishableKey },
            uploadDataDuringCreation: true, removeFingerprintOnSuccess: true, chunkSize: 6 * 1024 * 1024,
            metadata: { bucketName: bucket, objectName: storagePath, contentType: mime, cacheControl: "3600", filename: attachedVideo.name },
            onError: reject, onSuccess: () => resolve(),
          });
          void upload.findPreviousUploads().then(previous => { if (previous.length) upload.resumeFromPreviousUpload(previous[0]!); upload.start(); }).catch(reject);
        });
        let actionResponse: Response;
        if (actionKind === "caption") {
          actionResponse = await fetch(apiRoot + "/captions/jobs", {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
            body: JSON.stringify({ sourceTitle: attachedVideo.name, sourceStoragePath: storagePath, sourceFilename: attachedVideo.name, sourceMimeType: mime, sourceSizeBytes: attachedVideo.size, audioMode: "original", originalAudioVolume: 20 }),
          });
        } else if (actionKind === "clip") {
          actionResponse = await fetch(apiRoot + "/clips/jobs", {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
            body: JSON.stringify({ sourceType: "upload", sourceTitle: attachedVideo.name, sourceStoragePath: storagePath, sourceFilename: attachedVideo.name, sourceMimeType: mime, sourceSizeBytes: attachedVideo.size, originalAudioVolume: 20 }),
          });
        } else {
          const date = scheduleMatch![1], time = scheduleMatch![2];
          const [hour, minute] = time.split(":").map(Number);
          if (hour > 23 || minute > 59) throw new Error("Enter a valid 24-hour time, for example 14:30.");
          const scheduledFor = new Date(date + "T" + time + ":00+01:00");
          if (Number.isNaN(scheduledFor.getTime()) || scheduledFor.toISOString().slice(0, 10) !== date) throw new Error("Enter a valid calendar date.");
          const titleMatch = message.match(/\b(?:titled|called)\s+["“]?(.+?)["”]?(?=\s+(?:for|on|at)\s+20\d{2}|$)/i);
          const title = titleMatch?.[1]?.trim() || attachedVideo.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
          setPendingSchedule({ title, scheduledFor: scheduledFor.toISOString(), timezone: "Africa/Lagos", storagePath, filename: attachedVideo.name, mimeType: mime, sizeBytes: attachedVideo.size });
          setAttachedVideo(null);
          if (fileInputRef.current) fileInputRef.current.value = "";
          setTurns([...next, { role: "assistant", content: "## Confirm video schedule\n\n**Video:** " + title + "\n\n**Date and time:** " + scheduledFor.toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) + " (Africa/Lagos)\n\nThe video has been uploaded to private storage but has **not** been queued yet. Confirm below to add it to your publishing schedule." }]);
          return;
        }
        const action = await actionResponse.json().catch(() => ({})) as { job?: { id: string; title?: string; source_title?: string; status: string; scheduled_for?: string }; error?: string };
        if (!actionResponse.ok || !action.job) throw new Error(action.error ?? "The video action could not be started.");
        const label = actionKind === "caption" ? "Caption Studio job" : actionKind === "clip" ? "Clip Studio job" : "Publishing schedule";
        const detail = actionKind === "schedule" ? "**Scheduled for:** " + new Date(action.job.scheduled_for ?? "").toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) : "**Status:** " + action.job.status;
        setTurns([...next, { role: "assistant", content: "## " + label + " created\n\n**Video:** " + (action.job.title ?? action.job.source_title ?? attachedVideo.name) + "\n\n**Job ID:** " + action.job.id + "\n\n" + detail + "\n\nThe operation was accepted by MetroSchedule. You can track its progress in the relevant workspace." }]);
        setAttachedVideo(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      }

      const syncIntent = /\b(sync|refresh|import)\b.{0,45}\b(youtube|channel|videos?)\b|\b(sync|refresh)\s+(my\s+)?(youtube|channel)\b/i.test(message);
      const analysisIntent =
        /\b(analy[sz]e|review|audit|check|summari[sz]e)\b.{0,55}\b(channel|performance|analytics|stats|growth)\b|\b(channel|performance|analytics)\b.{0,35}\b(analy[sz]e|review|audit)\b/i.test(message);

      // These are real authenticated operations, not AI-generated claims.
      if (syncIntent) {
        const actionResponse = await fetch(`${apiUrl}/youtube/sync`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const action = await actionResponse.json().catch(() => ({})) as {
          success?: boolean; channel?: string; videosImported?: number; analyticsDaysSynced?: number;
          analyticsStatus?: string; error?: string;
        };
        if (!actionResponse.ok || !action.success) {
          throw new Error(action.error ?? "Could not sync your YouTube channel.");
        }
        const answer = `## YouTube channel synced

**Channel:** ${action.channel ?? "Connected channel"}

**Videos imported:** ${action.videosImported ?? 0}

**Analytics days synced:** ${action.analyticsDaysSynced ?? 0}

**Analytics status:** ${action.analyticsStatus === "synced" ? "Updated" : action.analyticsStatus === "error" ? "Video library synced, but analytics could not be updated." : "No new analytics rows were returned."}

Your channel library and available data have been refreshed.`;
        setTurns([...next, { role: "assistant", content: answer }]);
        return;
      }

      if (analysisIntent) {
        const daysMatch = message.match(/\b(7|28|90|365)\s*days?\b/i);
        const days = daysMatch ? Number(daysMatch[1]) : 28;
        const actionResponse = await fetch(`${apiUrl}/youtube/analysis`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ days }),
        });
        const action = await actionResponse.json().catch(() => ({})) as { analysis?: string; error?: string };
        if (!actionResponse.ok || !action.analysis) {
          throw new Error(action.error ?? "Could not analyse your YouTube channel.");
        }
        setTurns([...next, { role: "assistant", content: action.analysis }]);
        return;
      }

      const response = await fetch(`${apiUrl}/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          mode: requestMode,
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
      setUploadingVideo(false);
      setLoading(false);
    }
  }

  const selectedTool = creatorTools.find((tool) => tool.id === selectedToolId) ?? null;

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
    setAttachedVideo(null);
    setPendingSchedule(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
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
      <section className="creator-hub">
        <div className="creator-hub-heading">
          <div>
            <div className="creator-kicker"><Sparkles size={13}/> YOUR YOUTUBE WORKSPACE</div>
            <h2>Creator command centre</h2>
            <p>Choose a workflow, give it direction, and build your next piece of content.</p>
          </div>
          <span className="creator-tool-count"><span/> 12 CREATOR TOOLS</span>
        </div>
        <div className="creator-tool-grid">
          {creatorTools.map((tool) => {
            const Icon = tool.icon;
            const selected = selectedToolId === tool.id;
            return <button key={tool.id} type="button" disabled={loading} aria-pressed={selected}
              className={`creator-tool-card ${selected ? "selected" : ""}`}
              onClick={() => setSelectedToolId(selected ? null : tool.id)}>
              <span className="creator-tool-icon"><Icon size={19}/></span>
              <span className="creator-tool-card-copy"><strong>{tool.title}</strong><small>{tool.description}</small></span>
              <ChevronRight className="creator-tool-arrow" size={16}/>
              {tool.mode === "channel" && <span className="creator-tool-tag">CHANNEL DATA</span>}
            </button>;
          })}
        </div>
        {selectedTool && <div className="creator-workspace">
          <div className="creator-workspace-top">
            <div className="creator-workspace-title">
              <span className="creator-tool-icon"><selectedTool.icon size={19}/></span>
              <div><small>SELECTED WORKFLOW</small><h3>{selectedTool.title}</h3></div>
            </div>
            <button className="creator-close" type="button" onClick={() => setSelectedToolId(null)} aria-label="Close selected tool"><X size={17}/></button>
          </div>
          <p>{selectedTool.description}</p>
          {selectedTool.mode === "channel" && <div className="creator-data-note"><BarChart3 size={15}/> Uses information available from your connected YouTube channel. Sync your channel for the best results.</div>}
          <div className="creator-workspace-actions">
            <button className="creator-run-button" type="button" disabled={loading} onClick={() => void sendMessage(undefined, selectedTool.prompt, selectedTool.mode)}>
              <Sparkles size={15}/> {loading ? "Working…" : "Start with this tool"} <ArrowUpRight size={15}/>
            </button>
            <span>MetroSchedule AI will guide you through any details it needs.</span>
          </div>
        </div>}
        {savedItems.length > 0 && <div className="creator-saved">
          <div className="creator-saved-heading"><span><Bookmark size={14}/> Saved work</span><small>{savedItems.length} saved</small></div>
          {savedItems.slice(0,3).map((item,index)=><button type="button" key={item.savedAt} onClick={()=>{setTurns([{role:"assistant",content:item.content}]);setMode("general");}}><span>{item.title}</span><small><Clock3 size={11}/> {new Date(item.savedAt).toLocaleString()}</small><ChevronRight size={14}/></button>)}
        </div>}
      </section>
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
                  <div className="turn-content"><FormattedMessage content={turn.content}/></div>
                  {turn.role === "assistant" && !!turn.videos?.length && turn.videos.length > 1 && <div className="ai-research-results ai-research-results-supporting" aria-label="Supporting YouTube references">{turn.videos.slice(1).map((video) => (
                    <a className="ai-research-card" href={video.videoUrl} target="_blank" rel="noreferrer" key={video.videoId}>
                      {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy"/>}
                      <span className="ai-research-card-copy"><strong>{video.title}</strong><small>{video.channelTitle}{video.viewCount !== null ? " · " + video.viewCount.toLocaleString() + " views" : ""}{video.publishedAt ? " · " + new Date(video.publishedAt).toLocaleDateString() : ""}</small></span>
                      <span className="ai-research-open">Watch ↗</span>
                    </a>
                  ))}</div>}
                  {turn.role === "assistant" && <div className="turn-meta"><span>MetroSchedule AI</span><div className="turn-actions"><button type="button" onClick={() => void copyAnswer(turn.content, index)} aria-label="Copy response">{copiedIndex === index ? <Check size={13}/> : <Copy size={13}/>} {copiedIndex === index ? "Copied" : "Copy"}</button><button type="button" onClick={() => setSavedItems(items => [{title: turns[index-1]?.content.slice(0,54) || "Creator output",content:turn.content,savedAt:Date.now()},...items.filter(item=>item.content!==turn.content)])}><Bookmark size={13}/> Save</button>{index > 0 && <button type="button" onClick={() => void sendMessage(undefined, turns[index-1]?.content || "")}><RefreshCw size={13}/> Regenerate</button>}</div></div>}
                </div>
              </article>
            ))}
            {loading && <div className="ai-thinking"><span/><span/><span/> MetroSchedule AI is thinking…</div>}
          </div>
        )}
        {error && turns.length > 0 && <p className="ai-error" role="alert">{error}</p>}
        <form className="ai-composer" onSubmit={(event) => void sendMessage(event)}>
          <input ref={fileInputRef} type="file" accept="video/*" hidden onChange={(event) => setAttachedVideo(event.target.files?.[0] ?? null)} />
          {attachedVideo && <div className="ai-attached-video"><span>{attachedVideo.name}</span><button type="button" onClick={() => { setAttachedVideo(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}>Remove</button></div>}
          <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={handleComposerKey} placeholder={mode === "general" ? "Ask about YouTube, content ideas, titles or scripts…" : "Ask a question about your channel…"} rows={2} maxLength={4000} disabled={loading} aria-label="Message MetroSchedule AI"/>
          <div className="ai-composer-footer"><span>Enter to send · Shift + Enter for a new line · AI can make mistakes.</span><div className="ai-composer-actions">{pendingSchedule && <><button className="ai-attach-button" type="button" disabled={loading} onClick={() => void sendMessage(undefined, "Confirm schedule")}>Confirm schedule</button><button className="ai-attach-button" type="button" disabled={loading} onClick={() => void sendMessage(undefined, "Cancel schedule")}>Cancel</button></>}<button className="ai-attach-button" type="button" onClick={() => fileInputRef.current?.click()} disabled={loading || uploadingVideo}><Upload size={15}/> Attach video</button><button className="button" type="submit" disabled={loading || (!input.trim() && !attachedVideo)}>{uploadingVideo ? "Uploading…" : loading ? "Working…" : "Send"} <Send size={15}/></button></div></div>
        </form>
      </div>
    </div>
  );
}
