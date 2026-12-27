import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Clapperboard, Clock3, Download, FileVideo, Film, LoaderCircle, Scissors, Sparkles, Upload, Youtube } from "lucide-react";
import { supabase } from "../lib/supabase";
import "../clip-studio.css";

type ChannelVideo = { youtube_video_id: string; title: string; duration_seconds?: number | null; thumbnail_url?: string | null };
type Clip = { start: number; end: number; title: string; hook: string; reason: string; score: number; caption: string; storagePath?: string; downloadUrl?: string };
type ClipJob = { id: string; status: "queued" | "processing" | "completed" | "failed"; source_title: string; source_type: "upload" | "youtube"; transcript?: string | null; video_duration_seconds?: number | null; clips: Clip[]; summary?: string | null; error_message?: string | null; created_at: string };

const apiBase = () => (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
const timecode = (seconds: number) => { const s=Math.max(0,Math.floor(seconds)); return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0"); };

export default function ClipStudio({ session, videos }: { session: Session; videos: ChannelVideo[] }) {
  const [sourceType,setSourceType]=useState<"upload"|"youtube">("upload");
  const [selectedVideo,setSelectedVideo]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [title,setTitle]=useState("");
  const [job,setJob]=useState<ClipJob|null>(null);
  const [history,setHistory]=useState<ClipJob[]>([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const selected=useMemo(()=>videos.find(v=>v.youtube_video_id===selectedVideo),[videos,selectedVideo]);

  async function refreshJobs() {
    const api=apiBase(); if(!api)return;
    const response=await fetch(api+"/clips/jobs",{headers:{Authorization:"Bearer "+session.access_token}});
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(body.error??"Could not load clipping jobs.");
    setHistory(body.jobs??[]);
    if(job){const current=(body.jobs??[]).find((item:ClipJob)=>item.id===job.id);if(current)setJob(current);}
  }
  useEffect(()=>{void refreshJobs().catch(e=>setError(e instanceof Error?e.message:"Could not load clip history."));},[session.access_token]);
  useEffect(()=>{
    if(!job||job.status==="completed"||job.status==="failed")return;
    const timer=window.setInterval(()=>{void refreshJobs().catch(()=>undefined);},5000);
    return()=>window.clearInterval(timer);
  },[job?.id,job?.status,session.access_token]);

  async function createJob(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setError("");setNotice("");
    if(!supabase){setError("Storage is not configured.");return;}
    if(!file){setError("Choose the original video file to analyse and render.");return;}
    if(!file.type.startsWith("video/")){setError("Choose a supported video file.");return;}
    if(file.size>2*1024*1024*1024){setError("The current source upload limit is 2 GB.");return;}
    if(sourceType==="youtube"&&!selected){setError("Choose a video from your connected channel.");return;}
    const sourceTitle=sourceType==="youtube"?(selected?.title??"YouTube video"):(title.trim()||file.name);
    setBusy(true);
    try{
      setNotice("Uploading your source video securely…");
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const path=session.user.id+"/"+crypto.randomUUID()+"-"+safeName;
      const upload=await supabase.storage.from("clip-sources").upload(path,file,{contentType:file.type,upsert:false});
      if(upload.error)throw upload.error;
      const api=apiBase();if(!api)throw new Error("The clipping API URL is not configured.");
      const response=await fetch(api+"/clips/jobs",{
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
        body:JSON.stringify({sourceType,sourceTitle,sourceStoragePath:path,sourceFilename:file.name,sourceMimeType:file.type,sourceSizeBytes:file.size,sourceYoutubeVideoId:sourceType==="youtube"?selectedVideo:null})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok||!body.job)throw new Error(body.error??"Could not create the clipping job.");
      setJob(body.job);setNotice("Video received. MetroSchedule is transcribing it and finding clip-worthy moments.");
      setFile(null);setTitle("");
    }catch(e){setError(e instanceof Error?e.message:"Could not start clipping.");}
    finally{setBusy(false);}
  }
  async function openJob(item:ClipJob){setJob(item);setError("");}
  const statusLabel=job?.status==="queued"?"Waiting in queue":job?.status==="processing"?"Analysing and rendering":job?.status==="completed"?"Clips ready":job?.status==="failed"?"Processing failed":"";

  return <div className="clip-studio">
    <div className="clip-hero">
      <div className="clip-hero-icon"><Scissors size={22}/></div>
      <div><span className="clip-kicker">METROSCHEDULE AI · CREATOR TOOLS</span><h2>Clip Studio</h2><p>Find the strongest moments in a long video and turn them into ready-to-review vertical clips.</p></div>
    </div>
    <div className="clip-grid">
      <section className="ms-panel clip-source-panel">
        <div className="clip-section-title"><div><span className="clip-step">01</span><h3>Choose your source</h3></div><span className="clip-private"><span/> PRIVATE UPLOAD</span></div>
        <div className="clip-source-tabs">
          <button type="button" className={sourceType==="upload"?"active":""} onClick={()=>setSourceType("upload")}><Upload size={15}/> Upload a video</button>
          <button type="button" className={sourceType==="youtube"?"active":""} onClick={()=>setSourceType("youtube")}><Youtube size={15}/> My YouTube videos</button>
        </div>
        {sourceType==="youtube"&&<label className="clip-field">Connected channel video<select value={selectedVideo} onChange={e=>setSelectedVideo(e.target.value)}><option value="">Choose a synced video</option>{videos.map(v=><option key={v.youtube_video_id} value={v.youtube_video_id}>{v.title}</option>)}</select><small>Choose a video from your connected channel, then provide its original source file below. YouTube does not provide a general-purpose video download endpoint.</small></label>}
        {sourceType==="upload"&&<label className="clip-field">Video name (optional)<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. My latest podcast episode"/></label>}
        <form onSubmit={e=>void createJob(e)}>
          <label className="clip-drop">
            <FileVideo size={27}/>
            <strong>{file?file.name:"Choose your original video file"}</strong>
            <span>{file?(file.size/1024/1024).toFixed(1)+" MB · "+(file.type||"video"):"MP4, MOV, WebM and other browser-supported video files · Max 2 GB"}</span>
            <input type="file" accept="video/*" onChange={e=>setFile(e.target.files?.[0]??null)}/>
          </label>
          <div className="clip-processing-note"><Sparkles size={15}/><span>AI transcribes the audio, scores moments for standalone value and renders selected clips in vertical format.</span></div>
          <button className="ms-primary clip-start" type="submit" disabled={busy||!file||(sourceType==="youtube"&&!selected)}><Scissors size={16}/>{busy?"Uploading…":"Find my best clips"}</button>
        </form>
      </section>
      <section className="ms-panel clip-how-panel">
        <div className="clip-section-title"><div><span className="clip-step">02</span><h3>What the AI looks for</h3></div></div>
        <div className="clip-signal"><span><Sparkles size={16}/></span><div><b>Strong opening hooks</b><small>Moments that make sense quickly and create curiosity.</small></div></div>
        <div className="clip-signal"><span><Film size={16}/></span><div><b>Complete ideas</b><small>Self-contained stories, explanations, reactions and insights.</small></div></div>
        <div className="clip-signal"><span><Clock3 size={16}/></span><div><b>Clean boundaries</b><small>Natural starts and endings without cutting off context.</small></div></div>
        <div className="clip-signal"><span><Clapperboard size={16}/></span><div><b>Short-form suitability</b><small>Clear value in a vertical 15–90 second edit.</small></div></div>
        <p className="clip-disclaimer">Clip scores are AI estimates of editorial strength, not predictions of views or virality.</p>
      </section>
    </div>
    {notice&&<div className="ms-notice">{notice}</div>}{error&&<div className="ms-notice error">{error}</div>}
    {job&&<section className="ms-panel clip-results">
      <div className="clip-results-head"><div><span className="clip-kicker">CURRENT PROJECT</span><h3>{job.source_title}</h3><p>{statusLabel}{job.video_duration_seconds?" · "+Math.round(job.video_duration_seconds/60)+" min source":""}</p></div><span className={"clip-status "+job.status}>{job.status}</span></div>
      {job.status==="queued"||job.status==="processing"?<div className="clip-progress"><LoaderCircle size={19}/><span>{job.status==="queued"?"Your video is queued for processing.":"Transcribing, evaluating highlights and rendering your clips. This can take a few minutes."}</span></div>:null}
      {job.error_message&&<div className="clip-error">{job.error_message}</div>}
      {job.summary&&<p className="clip-summary">{job.summary}</p>}
      {!!job.clips?.length&&<div className="clip-card-grid">{job.clips.map((clip,index)=><article className="clip-card" key={job.id+"-"+index}>
        <div className="clip-card-top"><span>CLIP {String(index+1).padStart(2,"0")}</span><b>{clip.score}/100</b></div>
        <h4>{clip.title}</h4><p className="clip-hook">“{clip.hook}”</p>
        <div className="clip-time"><Clock3 size={13}/>{timecode(clip.start)} – {timecode(clip.end)} · {Math.round(clip.end-clip.start)} sec</div>
        <p className="clip-reason">{clip.reason}</p><div className="clip-caption">{clip.caption}</div>
        {clip.downloadUrl&&<a className="clip-download" href={clip.downloadUrl} target="_blank" rel="noreferrer"><Download size={14}/> Download MP4</a>}
      </article>)}</div>}
    </section>}
    <section className="ms-panel clip-history"><div className="clip-section-title"><div><span className="clip-step">03</span><h3>Recent clipping projects</h3></div><button type="button" onClick={()=>void refreshJobs().catch(e=>setError(e instanceof Error?e.message:"Refresh failed."))}>Refresh</button></div>
      {history.length?history.map(item=><button type="button" className="clip-history-row" key={item.id} onClick={()=>void openJob(item)}><span className="clip-history-icon"><Film size={16}/></span><span><b>{item.source_title}</b><small>{new Date(item.created_at).toLocaleString()}</small></span><span className={"clip-status "+item.status}>{item.status}</span></button>):<p className="clip-empty">Your clipping projects will appear here.</p>}
    </section>
    <p className="clip-rights-note">Only upload videos you own or have permission to edit. Your source and exported clips are stored privately in your account.</p>
  </div>;
}
