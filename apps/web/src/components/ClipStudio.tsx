import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Clapperboard, Clock3, Download, Eye, FileVideo, Film, LoaderCircle, Scissors, Sparkles, Upload, Youtube, Mic, Pause, AudioLines } from "lucide-react";
import { Upload as TusUpload } from "tus-js-client";
import "../clip-studio.css";

type ChannelVideo = { youtube_video_id?: string; title?: string; duration_seconds?: number | null; thumbnail_url?: string | null };
type Clip = { start: number; end: number; title: string; hook: string; reason: string; score: number; caption: string; storagePath?: string; downloadUrl?: string; feedback?: "keep" | "reject" };
type ClipJob = { analysis_metadata?: { visual_status?: string; visual_frames_analysed?: number }; id: string; status: "queued" | "processing" | "completed" | "failed"; source_title: string; source_type: "upload" | "youtube"; transcript?: string | null; video_duration_seconds?: number | null; clips: Clip[]; summary?: string | null; error_message?: string | null; created_at: string };
type CreatorEditingPreferences = {
  preferredDuration: "auto" | "15-30" | "30-45" | "45-60" | "60-90";
  pacing: "relaxed" | "balanced" | "fast";
  hookStyle: "auto" | "cold-open" | "context-first" | "question" | "surprise";
};
const defaultEditingPreferences: CreatorEditingPreferences = {
  preferredDuration: "auto", pacing: "balanced", hookStyle: "auto",
};

const apiBase = () => (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const timecode = (seconds: number) => { const s=Math.max(0,Math.floor(seconds)); return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0"); };

export default function ClipStudio({ session, videos }: { session: Session; videos: ChannelVideo[] }) {
  const [sourceType,setSourceType]=useState<"upload"|"youtube">("upload");
  const [selectedVideo,setSelectedVideo]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [title,setTitle]=useState("");
  const [job,setJob]=useState<ClipJob|null>(null);
  const [history,setHistory]=useState<ClipJob[]>([]);
  const [busy,setBusy]=useState(false);
  const [uploadProgress,setUploadProgress]=useState(0);
  const [pendingUpload,setPendingUpload]=useState<{fingerprint:string;path:string}|null>(null);
  const [feedbackBusy,setFeedbackBusy]=useState<number|null>(null);
  const [notice,setNotice]=useState("");
  const [audioMode,setAudioMode]=useState<"original"|"voiceover">("original");
  const [voiceover,setVoiceover]=useState<Blob|null>(null);
  const [voiceUrl,setVoiceUrl]=useState("");
  const [previewUrl,setPreviewUrl]=useState("");
  const [recording,setRecording]=useState(false);
  const [recordingSeconds,setRecordingSeconds]=useState(0);
  const [originalVolume,setOriginalVolume]=useState(20);
  const recorder=useRef<MediaRecorder|null>(null);
  const recorderStream=useRef<MediaStream|null>(null);
  const recorderChunks=useRef<Blob[]>([]);
  const recordingTimer=useRef<number|null>(null);
  const [error,setError]=useState("");
  const [editingPreferences,setEditingPreferences]=useState<CreatorEditingPreferences>(defaultEditingPreferences);
  const [feedbackCount,setFeedbackCount]=useState(0);
  const [preferencesBusy,setPreferencesBusy]=useState(false);
  const [preferencesLoading,setPreferencesLoading]=useState(true);
  const selected=useMemo(()=>videos.find(v=>v.youtube_video_id===selectedVideo),[videos,selectedVideo]);
  useEffect(()=>{if(!file){setPreviewUrl("");return;}const url=URL.createObjectURL(file);setPreviewUrl(url);return()=>URL.revokeObjectURL(url);},[file]);
  useEffect(()=>{if(!voiceUrl)return;return()=>URL.revokeObjectURL(voiceUrl);},[voiceUrl]);
  useEffect(()=>()=>{recorderStream.current?.getTracks().forEach(track=>track.stop());if(recordingTimer.current)window.clearInterval(recordingTimer.current);},[]);
  async function startVoiceRecording(){
    setError("");setNotice("");
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){setError("This browser does not support in-app recording. Use a current Chrome or Edge browser.");return;}
    try{
      const media=await navigator.mediaDevices.getUserMedia({audio:true});
      recorderStream.current=media;recorderChunks.current=[];
      const mimeType=MediaRecorder.isTypeSupported("audio/webm;codecs=opus")?"audio/webm;codecs=opus":MediaRecorder.isTypeSupported("audio/mp4")?"audio/mp4":"";
      const instance=new MediaRecorder(media,mimeType?{mimeType}:undefined);recorder.current=instance;
      instance.ondataavailable=e=>{if(e.data.size)recorderChunks.current.push(e.data);};
      instance.onstop=()=>{
        const type=instance.mimeType.includes("mp4")?"audio/mp4":"audio/webm";
        const blob=new Blob(recorderChunks.current,{type});setVoiceover(blob);
        setVoiceUrl(old=>{if(old)URL.revokeObjectURL(old);return URL.createObjectURL(blob);});
        media.getTracks().forEach(track=>track.stop());recorderStream.current=null;setRecording(false);
        if(recordingTimer.current)window.clearInterval(recordingTimer.current);recordingTimer.current=null;
        setNotice("Voice-over saved. BOOMIN will transcribe this recording instead of the video's original speech.");
      };
      instance.start(1000);setRecording(true);setRecordingSeconds(0);
      recordingTimer.current=window.setInterval(()=>setRecordingSeconds(value=>value+1),1000);
    }catch(e){setError(e instanceof Error?e.message:"Microphone permission was not granted.");}
  }
  function stopVoiceRecording(){if(recorder.current?.state==="recording")recorder.current.stop();}
  function elapsedLabel(value:number){return String(Math.floor(value/60)).padStart(2,"0")+":"+String(value%60).padStart(2,"0");}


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
    const api=apiBase();if(!api){setPreferencesLoading(false);return;}
    void fetch(api+"/clips/preferences",{headers:{Authorization:"Bearer "+session.access_token}})
      .then(async response=>{const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error??"Could not load editing preferences.");return body;})
      .then(body=>{setEditingPreferences({...defaultEditingPreferences,...body.preferences});setFeedbackCount(Number(body.feedbackCount??0));})
      .catch(e=>setError(e instanceof Error?e.message:"Could not load editing preferences."))
      .finally(()=>setPreferencesLoading(false));
  },[session.access_token]);
  useEffect(()=>{
    if(!job||job.status==="completed"||job.status==="failed")return;
    const timer=window.setInterval(()=>{void refreshJobs().catch(()=>undefined);},5000);
    return()=>window.clearInterval(timer);
  },[job?.id,job?.status,session.access_token]);

  async function createJob(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setError("");setNotice("");
    if(!supabaseUrl||!publishableKey){setError("Storage is not configured.");return;}
    if(!file){setError("Choose the original video file to analyse and render.");return;}
    if(!file.type.startsWith("video/")){setError("Choose a supported video file.");return;}
    if(file.size>2*1024*1024*1024){setError("The current source upload limit is 2 GB.");return;}
    if(sourceType==="youtube"&&!selected){setError("Choose a video from your connected channel.");return;}
    const sourceTitle=sourceType==="youtube"?(selected?.title??"YouTube video"):(title.trim()||file.name);
    // Supabase bucket allows the registered x-matroska MIME alias; browsers may report video/matroska.
    const uploadMimeType=file.type==="video/matroska"?"video/x-matroska":file.type;
    setBusy(true);
    try{
      setNotice("Uploading your source video securely…");setUploadProgress(0);
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      const fingerprint=file.name+"|"+file.size+"|"+file.lastModified;
      const path=pendingUpload?.fingerprint===fingerprint?pendingUpload.path:session.user.id+"/"+crypto.randomUUID()+"-"+safeName;
      setPendingUpload({fingerprint,path});
      const projectRef=new URL(supabaseUrl).hostname.split(".")[0];
      await new Promise<void>((resolve,reject)=>{
        const upload=new TusUpload(file,{
          endpoint:"https://"+projectRef+".storage.supabase.co/storage/v1/upload/resumable",
          retryDelays:[0,3000,5000,10000,20000],
          headers:{authorization:"Bearer "+session.access_token,apikey:publishableKey},
          uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
          metadata:{bucketName:"clip-sources",objectName:path,contentType:uploadMimeType,cacheControl:"3600"},
          onError:reject,
          onProgress:(uploaded,total)=>setUploadProgress(Math.round(uploaded/total*100)),
          onSuccess:()=>resolve(),
        });
        void upload.findPreviousUploads().then(previous=>{
          if(previous.length)upload.resumeFromPreviousUpload(previous[0]!);
          upload.start();
        }).catch(reject);
      });
      let voicePath:string|null=null,voiceMime:string|null=null,voiceFilename:string|null=null;
      if(audioMode==="voiceover"&&voiceover){
        voiceMime=voiceover.type.startsWith("audio/mp4")?"audio/mp4":"audio/webm";
        voiceFilename="voiceover."+(voiceMime==="audio/mp4"?"m4a":"webm");
        voicePath=session.user.id+"/"+crypto.randomUUID()+"-"+voiceFilename;
        setNotice("Uploading your voice-over recording…");
        await new Promise<void>((resolve,reject)=>{
          const upload=new TusUpload(voiceover,{
            endpoint:"https://"+projectRef+".storage.supabase.co/storage/v1/upload/resumable",
            retryDelays:[0,3000,5000,10000,20000],
            headers:{authorization:"Bearer "+session.access_token,apikey:publishableKey},
            uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:2*1024*1024,
            metadata:{bucketName:"clip-sources",objectName:voicePath!,contentType:voiceMime!,cacheControl:"3600"},
            onError:reject,onProgress:(uploaded,total)=>setUploadProgress(Math.round(uploaded/total*100)),onSuccess:()=>resolve(),
          });
          void upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]!);upload.start();}).catch(reject);
        });
      }
      const api=apiBase();if(!api)throw new Error("The clipping API URL is not configured.");
      const response=await fetch(api+"/clips/jobs",{
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
        body:JSON.stringify({sourceType,sourceTitle,sourceStoragePath:path,sourceFilename:file.name,sourceMimeType:uploadMimeType,sourceSizeBytes:file.size,sourceYoutubeVideoId:sourceType==="youtube"?selectedVideo:null,voiceoverStoragePath:voicePath,voiceoverFilename:voiceFilename,voiceoverMimeType:voiceMime,voiceoverSizeBytes:voiceover?.size??null,originalAudioVolume:originalVolume})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok||!body.job)throw new Error(body.error??"Could not create the clipping job.");
      setJob(body.job);setNotice("Video received. BOOMIN is transcribing it and finding clip-worthy moments.");setUploadProgress(100);setPendingUpload(null);
      setFile(null);setTitle("");setVoiceover(null);setVoiceUrl("");
    }catch(e){setError(e instanceof Error?e.message:"Could not start clipping.");}
    finally{setBusy(false);}
  }
  async function submitFeedback(index:number,decision:"keep"|"reject") {
    if(!job)return;
    const api=apiBase();if(!api){setError("The clipping API URL is not configured.");return;}
    setFeedbackBusy(index);setError("");
    try{
      const response=await fetch(api+"/clips/jobs/"+job.id+"/feedback",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
        body:JSON.stringify({clipIndex:index,decision})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok||!body.job)throw new Error(body.error??"Could not save your feedback.");
      setJob(body.job);setNotice(decision==="keep"?"Feedback saved. BOOMIN will use this preference in future clip selections.":"Feedback saved. BOOMIN will use this preference in future clip selections.");
      void refreshJobs();
    }catch(e){setError(e instanceof Error?e.message:"Could not save feedback.");}
    finally{setFeedbackBusy(null);}
  }
  async function saveEditingPreferences(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();const api=apiBase();if(!api)return;
    setPreferencesBusy(true);setError("");setNotice("");
    try{
      const response=await fetch(api+"/clips/preferences",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},
        body:JSON.stringify({preferences:editingPreferences})
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok||!body.saved)throw new Error(body.error??"Could not save editing preferences.");
      setNotice("Editing preferences saved. Future clip selections will use them alongside your feedback.");
    }catch(e){setError(e instanceof Error?e.message:"Could not save editing preferences.");}
    finally{setPreferencesBusy(false);}
  }
    async function openJob(item:ClipJob){setJob(item);setError("");}
  const statusLabel=job?.status==="queued"?"Waiting in queue":job?.status==="processing"?"Analysing and rendering":job?.status==="completed"?"Clips ready":job?.status==="failed"?"Processing failed":"";

  return <div className="clip-studio">
    <div className="clip-hero">
      <div className="clip-hero-icon"><Scissors size={22}/></div>
      <div><span className="clip-kicker">BOOMIN AI · CREATOR TOOLS</span><h2>Clip Studio</h2><p>Find the strongest moments in a long video and turn them into ready-to-review vertical clips.</p></div>
    </div>
    <div className="clip-grid">
      <section className="ms-panel clip-source-panel">
        <div className="clip-section-title"><div><span className="clip-step">01</span><h3>Choose your source</h3></div><span className="clip-private"><span/> PRIVATE UPLOAD</span></div>
        <div className="clip-source-tabs">
          <button type="button" className={sourceType==="upload"?"active":""} onClick={()=>setSourceType("upload")}><Upload size={15}/> Upload a video</button>
          <button type="button" className={sourceType==="youtube"?"active":""} onClick={()=>setSourceType("youtube")}><Youtube size={15}/> My YouTube videos</button>
        </div>
        {sourceType==="youtube"&&<label className="clip-field">Connected channel video<select value={selectedVideo} onChange={e=>setSelectedVideo(e.target.value)}><option value="">Choose a synced video</option>{videos.map(v=><option key={v.youtube_video_id??v.title??"video"} value={v.youtube_video_id??""}>{v.title??"Untitled video"}</option>)}</select><small>Choose a video from your connected channel, then provide its original source file below. YouTube does not provide a general-purpose video download endpoint.</small></label>}
        {sourceType==="upload"&&<label className="clip-field">Video name (optional)<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. My latest podcast episode"/></label>}
        <form onSubmit={e=>void createJob(e)}>
          <label className="clip-drop">
            <FileVideo size={27}/>
            <strong>{file?file.name:"Choose your original video file"}</strong>
            <span>{file?(file.size/1024/1024).toFixed(1)+" MB · "+(file.type||"video"):"MP4, MOV, WebM and other browser-supported video files · Max 2 GB"}</span>
            <input type="file" accept="video/*" onChange={e=>setFile(e.target.files?.[0]??null)}/>
          </label>
          {previewUrl&&<video className="clip-source-preview" controls src={previewUrl}/>}
          <div className="clip-audio-mode">
            <div><b>Caption audio source</b><small>Choose which speech BOOMIN should transcribe.</small></div>
            <div className="clip-source-tabs">
              <button type="button" className={audioMode==="original"?"active":""} onClick={()=>setAudioMode("original")}><AudioLines size={14}/> Original audio</button>
              <button type="button" className={audioMode==="voiceover"?"active":""} onClick={()=>setAudioMode("voiceover")}><Mic size={14}/> My voice-over</button>
            </div>
            {audioMode==="voiceover"&&<div className="clip-voice-recorder">
              <div><b>{recording?"Recording voice-over":voiceover?"Voice-over ready":"Record while previewing your video"}</b><small>{recording?elapsedLabel(recordingSeconds):voiceover?Math.round(voiceover.size/1024)+" KB saved":"Start the video preview at 00:00, then record while it plays so your voice-over stays aligned."}</small></div>
              {recording?<button type="button" onClick={stopVoiceRecording}><Pause size={14}/> Stop</button>:<button type="button" onClick={()=>void startVoiceRecording()}><Mic size={14}/> {voiceover?"Record again":"Start recording"}</button>}
              {voiceUrl&&<audio controls src={voiceUrl}/>}
              <label>Original video audio underneath <b>{originalVolume}%</b><input type="range" min="0" max="100" value={originalVolume} onChange={e=>setOriginalVolume(Number(e.target.value))}/><small>Set to 0% to use only your voice-over.</small></label>
            </div>}
          </div>
          <div className="clip-processing-note"><Sparkles size={15}/><span>AI transcribes the audio, scores moments for standalone value and renders selected clips in vertical format. Large uploads can resume after network interruptions.</span></div>
          {busy&&<div className="clip-upload-progress"><span>Secure upload</span><b>{uploadProgress}%</b><i><span style={{width:uploadProgress+"%"}}/></i></div>}
          <button className="ms-primary clip-start" type="submit" disabled={busy||!file||(sourceType==="youtube"&&!selected)||(audioMode==="voiceover"&&!voiceover)}><Scissors size={16}/>{busy?"Uploading…":"Find my best clips"}</button>
        </form>
      </section>
      <section className="ms-panel clip-how-panel">
        <div className="clip-section-title"><div><span className="clip-step">02</span><h3>What the AI looks for</h3></div></div>
        <div className="clip-signal"><span><Sparkles size={16}/></span><div><b>Strong opening hooks</b><small>Moments that make sense quickly and create curiosity.</small></div></div>
        <div className="clip-signal"><span><Film size={16}/></span><div><b>Complete ideas</b><small>Self-contained stories, explanations, reactions and insights.</small></div></div>
        <div className="clip-signal"><span><Clock3 size={16}/></span><div><b>Clean boundaries</b><small>Natural starts and endings without cutting off context.</small></div></div>
        <div className="clip-signal"><span><Eye size={16}/></span><div><b>Visual understanding</b><small>Samples video frames to recognise demonstrations, scene changes and visible reactions when vision analysis is configured.</small></div></div>
        <div className="clip-signal"><span><Clapperboard size={16}/></span><div><b>Short-form suitability</b><small>Clear value in a vertical 15–90 second edit.</small></div></div>
        <p className="clip-disclaimer">Clip scores are AI estimates of editorial strength, not predictions of views or virality.</p>
      </section>
    </div>
    <section className="ms-panel clip-preferences">
      <div className="clip-section-title"><div><span className="clip-step">03</span><h3>Your editing style</h3></div><span className="clip-preference-learning">{feedbackCount} feedback signals</span></div>
      <p className="clip-preferences-intro">Set your starting style. BOOMIN also learns from the clips you keep or reject, so recommendations become more aligned with your choices over time.</p>
      <form className="clip-preferences-grid" onSubmit={e=>void saveEditingPreferences(e)}>
        <label className="clip-field">Preferred clip length
          <select value={editingPreferences.preferredDuration} onChange={e=>setEditingPreferences(p=>({...p,preferredDuration:e.target.value as CreatorEditingPreferences["preferredDuration"]}))}>
            <option value="auto">Let BOOMIN decide</option><option value="15-30">15–30 seconds</option><option value="30-45">30–45 seconds</option><option value="45-60">45–60 seconds</option><option value="60-90">60–90 seconds</option>
          </select>
        </label>
        <label className="clip-field">Pacing
          <select value={editingPreferences.pacing} onChange={e=>setEditingPreferences(p=>({...p,pacing:e.target.value as CreatorEditingPreferences["pacing"]}))}>
            <option value="relaxed">Relaxed · more breathing room</option><option value="balanced">Balanced · natural rhythm</option><option value="fast">Fast · tighter moments</option>
          </select>
        </label>
        <label className="clip-field">Opening style
          <select value={editingPreferences.hookStyle} onChange={e=>setEditingPreferences(p=>({...p,hookStyle:e.target.value as CreatorEditingPreferences["hookStyle"]}))}>
            <option value="auto">Let BOOMIN choose</option><option value="cold-open">Cold open · strongest moment first</option><option value="context-first">Context first</option><option value="question">Question-led hook</option><option value="surprise">Surprise or reveal</option>
          </select>
        </label>
        <div className="clip-preferences-save"><button className="ms-primary" type="submit" disabled={preferencesBusy||preferencesLoading}>{preferencesLoading?"Loading…":preferencesBusy?"Saving…":"Save editing style"}</button></div>
      </form>
      <p className="clip-disclaimer">Your profile is private to your account. Feedback guides future recommendations; it does not fine-tune a shared AI model.</p>
    </section>
    {notice&&<div className="ms-notice">{notice}</div>}{error&&<div className="ms-notice error">{error}</div>}
    {job&&<section className="ms-panel clip-results">
      <div className="clip-results-head"><div><span className="clip-kicker">CURRENT PROJECT</span><h3>{job.source_title}</h3><p>{statusLabel}{job.video_duration_seconds?" · "+Math.round(job.video_duration_seconds/60)+" min source":""}</p></div><span className={"clip-status "+job.status}>{job.status}</span></div>
      {job.status==="queued"||job.status==="processing"?<div className="clip-progress"><LoaderCircle size={19}/><span>{job.status==="queued"?"Your video is queued for processing.":"Transcribing, evaluating highlights and rendering your clips. This can take a few minutes."}</span></div>:null}
      {job.error_message&&<div className="clip-error">{job.error_message}</div>}
      {job.summary&&<p className="clip-summary">{job.summary}</p>}
      {job.analysis_metadata&&<p className="clip-disclaimer">{job.analysis_metadata.visual_status==="complete"?"Visual analysis reviewed "+(job.analysis_metadata.visual_frames_analysed??0)+" sampled frames.": "Visual analysis was unavailable for this run; clip selection used transcript analysis."}</p>}
      {!!job.clips?.length&&<div className="clip-card-grid">{job.clips.map((clip,index)=><article className="clip-card" key={job.id+"-"+index}>
        <div className="clip-card-top"><span>CLIP {String(index+1).padStart(2,"0")}</span><b>{clip.score}/100</b></div>
        <h4>{clip.title}</h4><p className="clip-hook">“{clip.hook}”</p>
        <div className="clip-time"><Clock3 size={13}/>{timecode(clip.start)} – {timecode(clip.end)} · {Math.round(clip.end-clip.start)} sec</div>
        <p className="clip-reason">{clip.reason}</p><div className="clip-caption">{clip.caption}</div>
        <div className="clip-feedback-actions"><button type="button" className={clip.feedback==="keep"?"selected":""} disabled={feedbackBusy===index} onClick={()=>void submitFeedback(index,"keep")}>Good suggestion</button><button type="button" className={clip.feedback==="reject"?"selected":""} disabled={feedbackBusy===index} onClick={()=>void submitFeedback(index,"reject")}>Not a fit</button></div>
        {clip.downloadUrl&&<a className="clip-download" href={clip.downloadUrl} target="_blank" rel="noreferrer"><Download size={14}/> Download MP4</a>}
      </article>)}</div>}
    </section>}
    <section className="ms-panel clip-history"><div className="clip-section-title"><div><span className="clip-step">03</span><h3>Recent clipping projects</h3></div><button type="button" onClick={()=>void refreshJobs().catch(e=>setError(e instanceof Error?e.message:"Refresh failed."))}>Refresh</button></div>
      {history.length?history.map(item=><button type="button" className="clip-history-row" key={item.id} onClick={()=>void openJob(item)}><span className="clip-history-icon"><Film size={16}/></span><span><b>{item.source_title}</b><small>{new Date(item.created_at).toLocaleString()}</small></span><span className={"clip-status "+item.status}>{item.status}</span></button>):<p className="clip-empty">Your clipping projects will appear here.</p>}
    </section>
    <p className="clip-rights-note">Only upload videos you own or have permission to edit. Your source and exported clips are stored privately in your account.</p>
  </div>;
}
