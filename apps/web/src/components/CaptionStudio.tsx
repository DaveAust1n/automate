import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AudioLines, Download, Film, LoaderCircle, Mic, MicOff, Pause, Play, Sparkles, Upload, WandSparkles } from "lucide-react";
import { Upload as TusUpload } from "tus-js-client";
import "../caption-studio.css";

type Segment={start:number;end:number;text:string};
type CaptionJob={id:string;source_title:string;status:"queued"|"processing"|"completed"|"failed";audio_mode:"original"|"voiceover";transcript?:string|null;transcript_segments?:Segment[];caption_style?:Record<string,unknown>|null;download_url?:string|null;error_message?:string|null;created_at:string;video_duration_seconds?:number|null};
const apiBase=()=> (import.meta.env.VITE_API_URL as string|undefined)?.replace(/\/$/,"");
const supabaseUrl=import.meta.env.VITE_SUPABASE_URL as string|undefined;
const publishableKey=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string|undefined;

export default function CaptionStudio({session}:{session:Session}) {
  const [file,setFile]=useState<File|null>(null);
  const [title,setTitle]=useState("");
  const [mode,setMode]=useState<"original"|"voiceover">("original");
  const [originalVolume,setOriginalVolume]=useState(20);
  const [recording,setRecording]=useState(false);
  const [voiceover,setVoiceover]=useState<Blob|null>(null);
  const [voiceUrl,setVoiceUrl]=useState("");
  const [elapsed,setElapsed]=useState(0);
  const [sourcePreviewUrl,setSourcePreviewUrl]=useState("");
  const [job,setJob]=useState<CaptionJob|null>(null);
  const [history,setHistory]=useState<CaptionJob[]>([]);
  const [segments,setSegments]=useState<Segment[]>([]);
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(0);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const recorder=useRef<MediaRecorder|null>(null);
  const chunks=useRef<Blob[]>([]);
  const stream=useRef<MediaStream|null>(null);
  const timer=useRef<number|null>(null);
  const sourcePreview=useRef<string>("");

  useEffect(()=>()=>{stream.current?.getTracks().forEach(track=>track.stop());if(timer.current)window.clearInterval(timer.current);if(voiceUrl)URL.revokeObjectURL(voiceUrl);if(sourcePreview.current)URL.revokeObjectURL(sourcePreview.current);},[]);
  async function refresh() {
    const api=apiBase();if(!api)return;
    const response=await fetch(api+"/captions/jobs",{headers:{Authorization:"Bearer "+session.access_token}});
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(body.error??"Could not load caption projects.");
    const rows:CaptionJob[]=body.jobs??[];setHistory(rows);
    if(job){const current=rows.find(item=>item.id===job.id);if(current){setJob(current);if(current.transcript_segments?.length)setSegments(current.transcript_segments);}}
  }
  useEffect(()=>{void refresh().catch(e=>setError(e instanceof Error?e.message:"Could not load projects."));},[session.access_token]);
  useEffect(()=>{if(!job||job.status==="completed"||job.status==="failed")return;const id=window.setInterval(()=>void refresh().catch(()=>undefined),5000);return()=>window.clearInterval(id);},[job?.id,job?.status,session.access_token]);

  async function startRecording(){
    setError("");setNotice("");
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){setError("This browser does not support in-app audio recording. Try a current version of Chrome or Edge.");return;}
    try{
      const media=await navigator.mediaDevices.getUserMedia({audio:true});
      stream.current=media;chunks.current=[];
      const mimeType=MediaRecorder.isTypeSupported("audio/webm;codecs=opus")?"audio/webm;codecs=opus":MediaRecorder.isTypeSupported("audio/mp4")?"audio/mp4":"";
      const instance=new MediaRecorder(media,mimeType?{mimeType}:undefined);
      recorder.current=instance;
      instance.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data);};
      instance.onstop=()=>{
        const type=instance.mimeType.includes("mp4")?"audio/mp4":"audio/webm";
        const blob=new Blob(chunks.current,{type});
        setVoiceover(blob);setVoiceUrl(old=>{if(old)URL.revokeObjectURL(old);return URL.createObjectURL(blob);});
        media.getTracks().forEach(track=>track.stop());stream.current=null;setRecording(false);
        if(timer.current)window.clearInterval(timer.current);timer.current=null;
        setNotice("Voice-over recording saved. It will be used as the primary caption and audio track.");
      };
      instance.start(1000);setRecording(true);setElapsed(0);
      timer.current=window.setInterval(()=>setElapsed(value=>value+1),1000);
    }catch(e){setError(e instanceof Error?e.message:"Microphone permission was not granted.");}
  }
  function stopRecording(){if(recorder.current?.state==="recording")recorder.current.stop();}
  function formatTime(value:number){return String(Math.floor(value/60)).padStart(2,"0")+":"+String(value%60).padStart(2,"0");}
  async function uploadMedia(blob:Blob,path:string,name:string,mime:string){
    if(!supabaseUrl||!publishableKey)throw new Error("Secure media storage is not configured.");
    const projectRef=new URL(supabaseUrl).hostname.split(".")[0];
    await new Promise<void>((resolve,reject)=>{
      const upload=new TusUpload(blob,{
        endpoint:"https://"+projectRef+".storage.supabase.co/storage/v1/upload/resumable",
        retryDelays:[0,3000,5000,10000,20000],headers:{authorization:"Bearer "+session.access_token,apikey:publishableKey},
        uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
        metadata:{bucketName:"caption-sources",objectName:path,contentType:mime,cacheControl:"3600",filename:name},
        onError:reject,onProgress:(sent,total)=>setProgress(Math.round(sent/total*100)),onSuccess:()=>resolve(),
      });
      void upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]!);upload.start();}).catch(reject);
    });
  }
  async function createProject(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setError("");setNotice("");
    if(!file){setError("Choose a video to caption.");return;}
    if(file.size>2*1024*1024*1024){setError("The current video upload limit is 2 GB.");return;}
    if(mode==="voiceover"&&!voiceover){setError("Record your voice-over inside Caption Studio before continuing.");return;}
    const api=apiBase();if(!api){setError("The Caption Studio API URL is not configured.");return;}
    setBusy(true);setProgress(0);
    try{
      const videoMime=file.type==="video/matroska"?"video/x-matroska":file.type||"video/mp4";
      const videoPath=session.user.id+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      setNotice("Uploading your video securely…");await uploadMedia(file,videoPath,file.name,videoMime);
      let voicePath:string|null=null,voiceMime:string|null=null,voiceName:string|null=null;
      if(mode==="voiceover"&&voiceover){
        voiceMime=voiceover.type.startsWith("audio/mp4")?"audio/mp4":"audio/webm";
        voiceName="voiceover."+ (voiceMime==="audio/mp4"?"m4a":"webm");
        voicePath=session.user.id+"/"+crypto.randomUUID()+"-"+voiceName;
        setNotice("Uploading your voice-over…");await uploadMedia(voiceover,voicePath,voiceName,voiceMime);
      }
      const response=await fetch(api+"/captions/jobs",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({
        sourceTitle:title.trim()||file.name,sourceStoragePath:videoPath,sourceFilename:file.name,sourceMimeType:videoMime,sourceSizeBytes:file.size,
        voiceoverStoragePath:voicePath,voiceoverFilename:voiceName,voiceoverMimeType:voiceMime,voiceoverSizeBytes:voiceover?.size??null,
        audioMode:mode,originalAudioVolume:originalVolume,
      })});
      const body=await response.json().catch(()=>({}));
      if(!response.ok||!body.job)throw new Error(body.error??"Could not create the caption project.");
      setJob(body.job);setSegments([]);setNotice("Project queued. MetroSchedule is transcribing your selected audio and styling the captions.");
      setFile(null);setTitle("");await refresh();
    }catch(e){setError(e instanceof Error?e.message:"Could not start Caption Studio.");}
    finally{setBusy(false);}
  }
  async function saveTranscript(){
    if(!job)return;const api=apiBase();if(!api)return;
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch(api+"/captions/jobs/"+job.id+"/transcript",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({segments})});
      const body=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(body.error??"Could not save transcript edits.");
      setJob({...job,status:"queued"});setNotice("Transcript edits saved. MetroSchedule will render a fresh export with your corrections.");
    }catch(e){setError(e instanceof Error?e.message:"Could not save transcript.");}
    finally{setBusy(false);}
  }
  const status=job?.status==="queued"?"Waiting in queue":job?.status==="processing"?"Transcribing and rendering":job?.status==="completed"?"Export ready":job?.status==="failed"?"Processing failed":"";
  return <div className="caption-studio">
    <header className="caption-hero"><span className="caption-hero-icon"><WandSparkles size={23}/></span><div><span className="caption-kicker">METROSCHEDULE AI · CREATOR TOOLS</span><h2>Caption Studio</h2><p>Turn a full video into a captioned edit with a visual style chosen for its content.</p></div></header>
    <div className="caption-layout">
      <section className="ms-panel caption-panel">
        <div className="caption-heading"><span>01</span><div><h3>Choose your video</h3><p>Upload the original video file you own or have permission to edit.</p></div></div>
        <form onSubmit={e=>void createProject(e)}>
          <label className="caption-field">Project name<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Podcast episode 12"/></label>
          <label className="caption-upload"><Upload size={25}/><b>{file?.name??"Select a video file"}</b><small>{file?(file.size/1024/1024).toFixed(1)+" MB":"MP4, MOV, WebM and other supported formats · Max 2 GB"}</small><input type="file" accept="video/*" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
          {file&&<video className="caption-source-preview" controls src={sourcePreviewUrl}/>}
          <div className="caption-heading"><span>02</span><div><h3>Choose the audio source</h3><p>Captions are generated from only the selected audio track.</p></div></div>
          <div className="caption-mode">
            <button type="button" className={mode==="original"?"active":""} onClick={()=>setMode("original")}><AudioLines size={16}/> Original video audio</button>
            <button type="button" className={mode==="voiceover"?"active":""} onClick={()=>setMode("voiceover")}><Mic size={16}/> Record a voice-over</button>
          </div>
          {mode==="voiceover"&&<div className="caption-recorder">
            <div><span className={recording?"caption-live-dot":""}/><b>{recording?"Recording voice-over":voiceover?"Voice-over recorded":"Ready to record"}</b><small>{recording?formatTime(elapsed):voiceover?Math.round(voiceover.size/1024)+" KB saved":"Start the video at 00:00 before recording and keep it playing so your voice-over stays aligned."}</small></div>
            {recording?<button type="button" className="caption-record-stop" onClick={stopRecording}><Pause size={15}/> Stop recording</button>:<button type="button" className="caption-record-start" onClick={()=>void startRecording()}><Mic size={15}/> {voiceover?"Record again":"Start recording"}</button>}
            {voiceUrl&&<audio controls src={voiceUrl}/>}
          </div>}
          {mode==="voiceover"&&<label className="caption-volume">Original video audio underneath voice-over <b>{originalVolume}%</b><input type="range" min="0" max="100" value={originalVolume} onChange={e=>setOriginalVolume(Number(e.target.value))}/><small>Set to 0% to use only your voice-over.</small></label>}
          {busy&&<div className="caption-upload-progress"><span>Secure upload</span><b>{progress}%</b><i><span style={{width:progress+"%"}}/></i></div>}
          <button className="ms-primary caption-submit" type="submit" disabled={busy||!file||(mode==="voiceover"&&!voiceover)}><Sparkles size={16}/>{busy?"Uploading…":"Generate adaptive captions"}</button>
        </form>
      </section>
      <aside className="ms-panel caption-panel caption-explainer"><div className="caption-heading"><span>03</span><div><h3>Adaptive caption engine</h3><p>One shared engine powers Caption Studio and Clip Studio.</p></div></div>
        <div className="caption-feature"><b>Visual style analysis</b><small>AI samples frames and chooses readable typography, colours, outlines and placement.</small></div>
        <div className="caption-feature"><b>Speech synchronisation</b><small>Transcribes the selected audio track and builds timed caption segments.</small></div>
        <div className="caption-feature"><b>Transcript editing</b><small>Correct words and timing, then request a fresh export.</small></div>
        <div className="caption-feature"><b>Private MP4 export</b><small>Your source and finished video stay in private storage under your account.</small></div>
      </aside>
    </div>
    {notice&&<div className="ms-notice">{notice}</div>}{error&&<div className="ms-notice error">{error}</div>}
    {job&&<section className="ms-panel caption-result">
      <div className="caption-result-head"><div><span className="caption-kicker">CURRENT PROJECT</span><h3>{job.source_title}</h3><p>{status}{job.video_duration_seconds?" · "+Math.round(job.video_duration_seconds/60)+" min":""}</p></div><span className={"caption-status "+job.status}>{job.status}</span></div>
      {(job.status==="queued"||job.status==="processing")&&<p className="caption-progress"><LoaderCircle size={17}/> Your video is being processed. This can take several minutes.</p>}
      {job.error_message&&<p className="caption-error">{job.error_message}</p>}
      {job.status==="completed"&&job.download_url&&<><video className="caption-export-preview" controls src={job.download_url}/><a className="caption-download" href={job.download_url} target="_blank" rel="noreferrer"><Download size={15}/> Download captioned MP4</a></>}
      {segments.length>0&&<div className="caption-transcript"><div className="caption-heading"><span>04</span><div><h3>Edit your transcript</h3><p>Adjust wording and timestamps. Saving will queue a new render.</p></div></div>
        {segments.map((segment,index)=><div className="caption-segment" key={index}><label>Start (sec)<input type="number" min="0" step="0.01" value={segment.start} onChange={e=>setSegments(rows=>rows.map((r,i)=>i===index?{...r,start:Number(e.target.value)}:r))}/></label><label>End (sec)<input type="number" min="0.01" step="0.01" value={segment.end} onChange={e=>setSegments(rows=>rows.map((r,i)=>i===index?{...r,end:Number(e.target.value)}:r))}/></label><label>Caption text<input value={segment.text} onChange={e=>setSegments(rows=>rows.map((r,i)=>i===index?{...r,text:e.target.value}:r))}/></label></div>)}
        <button type="button" className="ms-primary caption-save" onClick={()=>void saveTranscript()} disabled={busy}>Save edits and re-render</button>
      </div>}
    </section>}
    <section className="ms-panel caption-history"><div className="caption-heading"><span>05</span><div><h3>Recent caption projects</h3><p>Your recent full-video captioning jobs.</p></div><button type="button" onClick={()=>void refresh().catch(e=>setError(e instanceof Error?e.message:"Refresh failed."))}>Refresh</button></div>
      {history.length?history.map(item=><button type="button" className="caption-history-row" key={item.id} onClick={()=>{setJob(item);setSegments(item.transcript_segments??[]);}}><Film size={16}/><span><b>{item.source_title}</b><small>{new Date(item.created_at).toLocaleString()}</small></span><i className={"caption-status "+item.status}>{item.status}</i></button>):<p className="caption-muted">Your caption projects will appear here.</p>}
    </section>
  </div>;
}
