import { createClient } from "@supabase/supabase-js";
import { createR2PresignedUrl } from "./lib/r2.js";
import { analyseCaptionStyleFromFrames, buildAssSubtitles, type TranscriptSegment } from "./captions.js";
import { transcribeAudioWithFallback } from "./ai-providers.js";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ffmpegPath = require("ffmpeg-static") as string | null;
const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const workerId = "caption-worker-" + (process.env.HOSTNAME ?? randomBytes(6).toString("hex"));
const pollMs = Math.max(5000, Number(process.env.CAPTION_WORKER_POLL_MS ?? 12000));
const concurrency = Math.max(1, Math.min(3, Math.floor(Number(process.env.CAPTION_WORKER_CONCURRENCY ?? 1)) || 1));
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
  const isR2Object = pathname.includes("/source/") || pathname.includes("/voiceover/");
  const signedUrl = isR2Object
    ? createR2PresignedUrl("GET", pathname, 900)
    : (await db!.storage.from("caption-sources").createSignedUrl(pathname, 900)).data?.signedUrl;
  if (!signedUrl) throw new Error("Could not create a secure media download link.");
  const response = await fetch(signedUrl);
  if (!response.ok || !response.body) throw new Error("Could not download uploaded media from Cloudflare R2 (HTTP " + response.status + ").");
  await pipeline(Readable.fromWeb(response.body as any), createWriteStream(destination));
}
async function transcribe(audioPath: string, workDir: string): Promise<TranscriptSegment[]> {
  const pattern = path.join(workDir, "speech-%03d.mp3");
  await ffmpeg(["-y","-i",audioPath,"-vn","-ac","1","-ar","16000","-c:a","libmp3lame","-b:a","48k","-f","segment","-segment_time","420","-reset_timestamps","1",pattern]);
  const files=(await readdir(workDir)).filter(name=>/^speech-\d{3}\.mp3$/.test(name)).sort();
  if(!files.length)throw new Error("No usable speech audio was found.");
  const all:TranscriptSegment[]=[];
  for(let i=0;i<files.length;i++){
    const result=await transcribeAudioWithFallback(path.join(workDir,files[i]!),i*420);
    all.push(...result.segments);
  }
  if(!all.length)throw new Error("No speech was detected in the selected audio track.");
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
    const dimensions=probe.stderr.match(/Video:.*?(\\d{2,5})x(\\d{2,5})/s);
    const resolution=dimensions?{width:Number(dimensions[1]),height:Number(dimensions[2])}:{width:1080,height:1920};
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
    const ass=buildAssSubtitles(segments,style,0,Number.POSITIVE_INFINITY,resolution);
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
    const exportPath=job.user_id+"/caption-exports/"+job.id+"/captioned-video.mp4";
    const uploadUrl = createR2PresignedUrl("PUT", exportPath, 900);
    const uploadResponse = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: bytes });
    if (!uploadResponse.ok) throw new Error("Could not store the captioned video in Cloudflare R2 (HTTP " + uploadResponse.status + ").");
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
let stopping = false;
const stop = (signal: string) => { console.info("[caption-worker] Received "+signal+"; stopping."); stopping = true; };
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
async function main() {
  console.info("[caption-worker] Started as "+workerId+"; concurrency="+concurrency+"; polling every "+pollMs+"ms.");
  while(!stopping) {
    try {
      const {data:jobs,error}=await db!.rpc("claim_due_caption_jobs",{p_worker_id:workerId,p_limit:concurrency});
      if(error) throw error;
      const claimed=(jobs??[]) as CaptionJob[];
      if(claimed.length)console.info("[caption-worker] Claimed "+claimed.length+"/"+concurrency+" caption jobs.");
      await Promise.all(claimed.map(job=>processJob(job)));
    } catch(error) { console.error("[caption-worker] Queue poll failed",error); }
    if(!stopping) await new Promise(resolve=>setTimeout(resolve,pollMs));
  }
}
if (db && ffmpegPath) void main();
else console.warn("[caption-worker] Caption Studio processing is disabled until Supabase and FFmpeg are configured.");
