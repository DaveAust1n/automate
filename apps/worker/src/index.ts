import { createClient } from "@supabase/supabase-js";
import { createDecipheriv, createCipheriv, randomBytes } from "node:crypto";

const service = "metroschedule-worker";
const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const encryptionKeyHex = process.env.TOKEN_ENCRYPTION_KEY;
const clientId = process.env.YOUTUBE_CLIENT_ID;
const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
const pollMs = Math.max(5000, Number(process.env.WORKER_POLL_MS ?? 15000));
const chunkSize = 8 * 1024 * 1024;

if (!supabaseUrl || !serviceKey || !encryptionKeyHex || !clientId || !clientSecret) {
  throw new Error("Worker configuration is incomplete. Set SUPABASE_URL, SUPABASE_SECRET_KEY, TOKEN_ENCRYPTION_KEY, YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET.");
}
if (!/^[a-fA-F0-9]{64}$/.test(encryptionKeyHex)) {
  throw new Error("TOKEN_ENCRYPTION_KEY must be a 32-byte hex value.");
}
const key = Buffer.from(encryptionKeyHex, "hex");
const db = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});
const workerId = `worker-${process.env.HOSTNAME ?? randomBytes(6).toString("hex")}`;
let stopping = false;

type Job = {
  id: string; user_id: string; channel_id: string; title: string; description: string | null;
  scheduled_for: string; timezone: string; video_storage_path: string | null;
  video_filename: string | null; video_mime_type: string | null; video_size_bytes: number | null;
  tags: string[] | null; category_id: string | null; privacy_status: string | null;
  attempt_count: number; max_attempts: number; youtube_upload_session_url: string | null;
  upload_offset: number; worker_lock_id: string | null;
};

function decryptToken(value: string) {
  const [iv, tag, ciphertext] = value.split(".");
  if (!iv || !tag || !ciphertext) throw new Error("Stored YouTube refresh token is malformed.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}
function encryptToken(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString("base64url")).join(".");
}
async function refreshAccessToken(job: Job) {
  const { data: stored, error } = await db.from("youtube_oauth_tokens")
    .select("refresh_token_ciphertext").eq("channel_id", job.channel_id).single();
  if (error || !stored?.refresh_token_ciphertext) throw new Error("YouTube refresh token is missing. Reconnect the channel.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId!, client_secret: clientSecret!,
      refresh_token: decryptToken(stored.refresh_token_ciphertext), grant_type: "refresh_token",
    }),
  });
  const body = await response.json() as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !body.access_token) throw new Error(body.error ?? "Google token refresh failed.");
  const { error: saveError } = await db.from("youtube_oauth_tokens").update({
    access_token_ciphertext: encryptToken(body.access_token),
    expires_at: new Date(Date.now() + (body.expires_in ?? 3600) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("channel_id", job.channel_id);
  if (saveError) throw saveError;
  return body.access_token;
}
async function createUploadSession(job: Job, token: string) {
  const publishAt = new Date(job.scheduled_for).toISOString();
  const metadata = {
    snippet: {
      title: job.title.slice(0, 100),
      description: (job.description ?? "").slice(0, 5000),
      tags: (job.tags ?? []).slice(0, 500),
      categoryId: job.category_id ?? "22",
    },
    status: { privacyStatus: "private", publishAt, selfDeclaredMadeForKids: false },
  };
  const response = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(job.video_size_bytes),
      "X-Upload-Content-Type": job.video_mime_type ?? "video/mp4",
    },
    body: JSON.stringify(metadata),
  });
  if (!response.ok) throw new Error(`YouTube upload session creation failed (${response.status}): ${await response.text()}`);
  const location = response.headers.get("location");
  if (!location) throw new Error("YouTube did not return a resumable upload URL.");
  const { error } = await db.from("publishing_schedule").update({
    youtube_upload_session_url: location, upload_offset: 0, updated_at: new Date().toISOString(),
  }).eq("id", job.id).eq("worker_lock_id", workerId);
  if (error) throw error;
  return location;
}
async function saveOffset(job: Job, offset: number) {
  const { error } = await db.from("publishing_schedule").update({
    upload_offset: offset, started_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", job.id).eq("worker_lock_id", workerId);
  if (error) throw error;
}
async function uploadChunks(job: Job, token: string, sessionUrl: string) {
  if (!job.video_storage_path || !job.video_size_bytes || !job.video_mime_type) {
    throw new Error("The scheduled job is missing its video file metadata.");
  }
  const { data: signed, error: signedError } = await db.storage.from("youtube-uploads")
    .createSignedUrl(job.video_storage_path, 900);
  if (signedError || !signed?.signedUrl) throw new Error("Could not create a secure download link for the video.");
  const source = await fetch(signed.signedUrl);
  if (!source.ok || !source.body) throw new Error(`Could not read the stored video (HTTP ${source.status}).`);
  const reader = source.body.getReader();
  let offset = Number(job.upload_offset ?? 0);
  let skipBytes = offset;
  let pending = Buffer.alloc(0);
  let videoId: string | null = null;

  const probe = await fetch(sessionUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Length": "0",
      "Content-Range": `bytes */${job.video_size_bytes}`,
    },
  });
  if (probe.status === 200 || probe.status === 201) {
    const payload = await probe.json() as { id?: string };
    if (payload.id) return payload.id;
  } else if (probe.status === 404 || probe.status === 410) {
    throw new Error("YouTube resumable upload session expired.");
  } else if (probe.status === 308) {
    const range = probe.headers.get("range");
    offset = range ? Number(range.match(/-(\\d+)$/)?.[1] ?? -1) + 1 : 0;
    skipBytes = offset;
    await saveOffset(job, offset);
  } else if (!probe.ok) {
    throw new Error(`Could not resume YouTube upload (${probe.status}): ${await probe.text()}`);
  }

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    let incoming = Buffer.from(value);
    if (skipBytes > 0) {
      const skipped = Math.min(skipBytes, incoming.length);
      incoming = incoming.subarray(skipped);
      skipBytes -= skipped;
      if (!incoming.length) continue;
    }
    pending = Buffer.concat([pending, incoming]);
    while (pending.length >= chunkSize) {
      const chunk = pending.subarray(0, chunkSize);
      pending = pending.subarray(chunkSize);
      const end = offset + chunk.length - 1;
      const response = await fetch(sessionUrl, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": job.video_mime_type,
          "Content-Length": String(chunk.length),
          "Content-Range": `bytes ${offset}-${end}/${job.video_size_bytes}`,
        },
        body: chunk,
      });
      if (response.status === 200 || response.status === 201) {
        const payload = await response.json() as { id?: string };
        videoId = payload.id ?? null;
        offset = end + 1;
        await saveOffset(job, offset);
        break;
      }
      if (response.status !== 308) throw new Error(`YouTube rejected an upload chunk (${response.status}): ${await response.text()}`);
      offset = end + 1;
      await saveOffset(job, offset);
    }
    if (videoId) break;
  }

  if (!videoId && pending.length) {
    const end = offset + pending.length - 1;
    const response = await fetch(sessionUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`, "Content-Type": job.video_mime_type,
        "Content-Length": String(pending.length),
        "Content-Range": `bytes ${offset}-${end}/${job.video_size_bytes}`,
      },
      body: pending,
    });
    if (response.status === 200 || response.status === 201) {
      const payload = await response.json() as { id?: string };
      videoId = payload.id ?? null;
    } else if (response.status !== 308) {
      throw new Error(`YouTube rejected the final upload chunk (${response.status}): ${await response.text()}`);
    }
    offset = end + 1;
    await saveOffset(job, offset);
  }
  if (!videoId) throw new Error("YouTube upload did not return a completed video ID. The job will resume on its next attempt.");
  return videoId;
}
async function processJob(job: Job) {
  try {
    if (!job.video_storage_path || !job.video_size_bytes) throw new Error("Upload a video file before scheduling this item.");
    const remaining = new Date(job.scheduled_for).getTime() - Date.now();
    if (remaining <= 15 * 60 * 1000) throw new Error("This job was picked too close to its scheduled time. Reschedule it at least 20 minutes ahead.");
    const token = await refreshAccessToken(job);
    let sessionUrl = job.youtube_upload_session_url ?? await createUploadSession(job, token);
    let videoId: string;
    try {
      videoId = await uploadChunks(job, token, sessionUrl);
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : String(uploadError);
      if (!message.includes("session expired")) throw uploadError;
      const { error: resetError } = await db.from("publishing_schedule").update({
        youtube_upload_session_url: null, upload_offset: 0, updated_at: new Date().toISOString(),
      }).eq("id", job.id).eq("worker_lock_id", workerId);
      if (resetError) throw resetError;
      sessionUrl = await createUploadSession({ ...job, upload_offset: 0 }, token);
      videoId = await uploadChunks({ ...job, upload_offset: 0 }, token, sessionUrl);
    }
    const { error } = await db.from("publishing_schedule").update({
      status: "scheduled", youtube_video_id: videoId, upload_offset: job.video_size_bytes,
      completed_at: new Date().toISOString(), worker_lock_id: null,
      next_attempt_at: null, error_message: null, updated_at: new Date().toISOString(),
    }).eq("id", job.id).eq("worker_lock_id", workerId);
    if (error) throw error;
    console.info(`[${service}] Scheduled YouTube video ${videoId} for ${job.scheduled_for}.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown publishing error";
    const exhausted = job.attempt_count >= job.max_attempts;
    const delayMinutes = Math.min(60, 2 ** Math.min(job.attempt_count, 5));
    const { error: updateError } = await db.from("publishing_schedule").update({
      status: exhausted ? "failed" : "queued",
      error_message: message.slice(0, 1000),
      next_attempt_at: exhausted ? null : new Date(Date.now() + delayMinutes * 60_000).toISOString(),
      worker_lock_id: null, updated_at: new Date().toISOString(),
    }).eq("id", job.id).eq("worker_lock_id", workerId);
    if (updateError) console.error(`[${service}] Could not update failed job`, updateError);
    console.error(`[${service}] Job ${job.id} failed`, message);
  }
}
async function tick() {
  const tooLate = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const { error: lateError } = await db.from("publishing_schedule").update({
    status: "failed",
    error_message: "The worker did not begin this upload at least 15 minutes before its scheduled release. Reschedule the video.",
    updated_at: new Date().toISOString(),
  }).eq("status", "queued").lte("scheduled_for", tooLate);
  if (lateError) throw lateError;
  const { data: jobs, error } = await db.rpc("claim_due_youtube_publications", {
    p_worker_id: workerId, p_limit: 2,
  });
  if (error) throw error;
  await Promise.all(((jobs ?? []) as Job[]).map(job => processJob(job)));
}
async function main() {
  console.info(`[${service}] Started as ${workerId}; polling every ${pollMs}ms.`);
  while (!stopping) {
    try { await tick(); } catch (error) { console.error(`[${service}] Queue poll failed`, error); }
    await new Promise(resolve => setTimeout(resolve, pollMs));
  }
}
const stop = (signal: string) => { console.info(`[${service}] Received ${signal}; stopping.`); stopping = true; };
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
void main();
