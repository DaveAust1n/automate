import { createClient } from "@supabase/supabase-js";
import { analyseCaptionStyleFromFrames, buildAssSubtitles, type TranscriptSegment } from "./captions.js";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ffmpegPath = require("ffmpeg-static") as string | null;
const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const groqKey = process.env.GROQ_API_KEY;
const transcriptionModel = process.env.GROQ_TRANSCRIPTION_MODEL ?? "whisper-large-v3-turbo";
const workerId = "caption-worker-" + (process.env.HOSTNAME ?? randomBytes(6).toString("hex"));
const pollMs = Math.max(5000, Number(process.env.CAPTION_WORKER_POLL_MS ?? 12000));
const db = supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } }) : null;

type CaptionJob = {
  id: string; user_id: string; source_title: string; source_storage_path: string;
  voiceover_storage_path: string | null; audio_mode: "original" | "voiceover";
  original_audio_volume: number; attempt_count: number; max_attempts: number; transcript_segments?: TranscriptSegment[] | null;
};
function ffmpeg(args: string[]) {
  if (!ffmpegPath) throw new Error("FFmpeg is not installed in the caption worker.");
  return new Promise<{ stderr: string }>((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", chunk => stderr += chunk.toString());
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve({ stderr }) : reject(new Error("FFmpeg failed: " + stderr.slice(-1400))));
  });
}
function durationFrom(stderr: string) {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}
async function download(pathname: string, destination: string) {
  const { data, error } = await db!.storage.from("caption-sources").createSignedUrl(pathname, 900);
  if (error || !data?.signedUrl) throw new Error("Could not create a secure media download link.");
  const response = await fetch(data.signedUrl);
  if (!response.ok || !response.body) throw new Error("Could not download uploaded media (HTTP " + response.status + ").");
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(destination, bytes);
}
async function transcribe(audioPath: string, workDir: string): Promise<TranscriptSegment[]> {
  if (!groqKey) throw new Error("GROQ_API_KEY is required for speech transcription.");
  const pattern = path.join(workDir, "speech-%03d.mp3");
  await ffmpeg(["-y","-i",audioPath,"-vn","-ac","1","-ar","16000","-c:a","libmp3lame","-b:a","48k","-f","segment","-segment_time","420","-reset_timestamps","1",pattern]);
  const files = (await readdir(workDir)).filter(name => /^speech-\d{3}\.mp3$/.test(name)).sort();
  if (!files.length) throw new Error("No usable speech audio was found.");
  const all: TranscriptSegment[] = [];
  for (let i=0;i<files.length;i++) {
    const filename = path.join(workDir,files[i]!);
    const bytes = await readFile(filename);
    const form = new FormData();
    form.set("file",new Blob([new Uint8Array(bytes)]),files[i]!);
    form.set("model",transcriptionModel);
    form.set("response_format","verbose_json");
    form.append("timestamp_granularities[]","segment");
    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions",{
      method:"POST",headers:{Authorization:"Bearer "+groqKey},body:form,signal:AbortSignal.timeout(120000),
    });
    const body = await response.json().catch(()=>({})) as {segments?:Array<{start:number;end:number;text:string}>;text?:string;error?:{message?:string}};
    if (!response.ok) throw new Error("Speech transcription failed (HTTP "+response.status+"): "+String(body.error?.message??"Unknown error").slice(0,250));
    const offset=i*420;
    if (Array.isArray(body.segments)) {
      all.push(...body.segments.map(s=>({start:offset+Number(s.start),end:offset+Number(s.end),text:String(s.text??"").trim()})).filter(s=>s.text&&s.end>s.start));
    } else if (body.text?.trim()) all.push({start:offset,end:offset+420,text:body.text.trim()});
  }
  if (!all.length) throw new Error("No speech was detected in the selected audio track.");
  return all;
}
async function analyseFrames(source: string, workDir: string, duration: number) {
  const folder=path.join(workDir,"frames");
  await mkdir(folder,{recursive:true});
  const count=Math.max(8,Math.min(24,Number(process.env.CLIP_MAX_VISUAL_FRAMES??18)));
  const interval=Math.max(8,Math.ceil(duration/count));
  await ffmpeg(["-y","-i",source,"-vf","fps=1/"+interval+",scale=768:-1:force_original_aspect_ratio=decrease","-q:v","5","-frames:v",String(count),path.join(folder,"frame-%03d.jpg")]);
  return (await readdir(folder)).filter(name=>/^frame-\d{3}\.jpg$/.test(name)).sort().map(name=>path.join(folder,name));
}
async function processJob(job: CaptionJob) {
  const workDir=await mkdtemp(path.join(tmpdir(),"metroschedule-caption-"));
  try {
    const source=path.join(workDir,"source-video");
    await download(job.source_storage_path,source);
    const probe=await ffmpeg(["-i",source,"-t","0.1","-f","null","-"]);
    const duration=durationFrom(probe.stderr);
    if (!duration || duration<1) throw new Error("Could not read the uploaded video's duration.");
    const audioPath=job.audio_mode==="voiceover" ? path.join(workDir,"voiceover-audio") : source;
    if (job.audio_mode==="voiceover") {
      if (!job.voiceover_storage_path) throw new Error("Record or upload a voice-over before processing.");
      await download(job.voiceover_storage_path,audioPath);
    }
    const savedSegments=Array.isArray(job.transcript_segments) ? job.transcript_segments : [];
    const segments=savedSegments.length ? savedSegments : await transcribe(audioPath,workDir);
    const frames=await analyseFrames(source,workDir,duration).catch(error=>{
      console.warn("[caption-worker] Frame sampling unavailable; using default caption style.",error);
      return [] as string[];
    });
    const style=await analyseCaptionStyleFromFrames(frames);
    const ass=buildAssSubtitles(segments,style);
    const assPath=path.join(workDir,"captions.ass");
    await writeFile(assPath,ass.content,"utf8");
    const output=path.join(workDir,"captioned-video.mp4");
    const subtitleFilter="subtitles="+assPath.replace(/\\/g,"/");
    const base=["-y","-i",source];
    if (job.audio_mode==="voiceover") {
      base.push("-i",audioPath);
      const volume=Math.max(0,Math.min(100,Number(job.original_audio_volume??20)))/100;
      if (volume>0) {
        base.push("-filter_complex","[0:a]volume="+volume+"[original];[1:a]volume=1[voice];[original][voice]amix=inputs=2:duration=first:dropout_transition=2[aout]","-map","0:v:0","-map","[aout]");
      } else {
        base.push("-map","0:v:0","-map","1:a:0");
      }
    } else {
      base.push("-map","0:v:0","-map","0:a?");
    }
    base.push("-vf",subtitleFilter,"-c:v","libx264","-preset","veryfast","-crf","22","-c:a","aac","-b:a","160k","-movflags","+faststart",output);
    await ffmpeg(base);
    const bytes=await readFile(output);
    const exportPath=job.user_id+"/"+job.id+"/captioned-video.mp4";
    const {error:uploadError}=await db!.storage.from("caption-exports").upload(exportPath,bytes,{contentType:"video/mp4",upsert:true});
    if(uploadError)throw uploadError;
    const transcript=segments.map(s=>"["+s.start.toFixed(2)+"-"+s.end.toFixed(2)+"] "+s.text).join("\n").slice(0,250000);
    const {error:updateError}=await db!.from("caption_jobs").update({
      status:"completed",transcript,transcript_segments:segments,caption_style:style,
      export_storage_path:exportPath,video_duration_seconds:Math.round(duration),
      completed_at:new Date().toISOString(),worker_lock_id:null,updated_at:new Date().toISOString(),error_message:null,
    }).eq("id",job.id).eq("worker_lock_id",workerId);
    if(updateError)throw updateError;
    console.info("[caption-worker] Completed caption job "+job.id+" with "+segments.length+" transcript segments.");
  } catch(error) {
    const message=error instanceof Error?error.message:"Unknown caption processing error";
    const retry=job.attempt_count<job.max_attempts;
    const {error:updateError}=await db!.from("caption_jobs").update({
      status:retry?"queued":"failed",error_message:message.slice(0,1200),worker_lock_id:null,updated_at:new Date().toISOString(),
    }).eq("id",job.id).eq("worker_lock_id",workerId);
    if(updateError)console.error("[caption-worker] Could not update failed job",updateError);
    console.error("[caption-worker] Job "+job.id+" failed:",message);
  } finally {
    await rm(workDir,{recursive:true,force:true}).catch(()=>undefined);
  }
}
async function main() {
  console.info("[caption-worker] Started; polling every "+pollMs+"ms.");
  while(true) {
    const {data:jobs,error}=await db!.rpc("claim_due_caption_jobs",{p_worker_id:workerId,p_limit:1});
    if(error)console.error("[caption-worker] Queue poll failed",error);
    for(const job of (jobs??[]) as CaptionJob[]) await processJob(job);
    await new Promise(resolve=>setTimeout(resolve,pollMs));
  }
}
if (db && ffmpegPath) void main();
else console.warn("[caption-worker] Caption Studio processing is disabled until Supabase and FFmpeg are configured.");
